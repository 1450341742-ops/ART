param([switch]$Package)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$nodeVersion = '24.11.1'
$node = Get-Command node.exe -ErrorAction SilentlyContinue
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
$major = if ($node) { & $node.Source -p 'Number(process.versions.node.split(".")[0])' } else { 0 }
if (-not $npm -or [int]$major -lt 24) {
    $arch = [System.Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString().ToLowerInvariant()
    if ($arch -notin @('x64','arm64')) { throw 'Windows x64 or ARM64 is required.' }
    $name = "node-v$nodeVersion-win-$arch"
    $official = "https://nodejs.org/dist/v$nodeVersion"
    $cache = Join-Path (Get-Location).Path '.desktop-tools'
    $runtime = Join-Path $cache $name
    New-Item -ItemType Directory -Force -Path $cache | Out-Null
    if (-not (Test-Path -LiteralPath (Join-Path $runtime 'npm.cmd'))) {
        $zip = Join-Path $cache "$name.zip"
        Invoke-WebRequest -UseBasicParsing "$official/$name.zip" -OutFile $zip
        $checksums = (Invoke-WebRequest -UseBasicParsing "$official/SHASUMS256.txt").Content
        $line = $checksums -split "\r?\n" | Where-Object { $_ -match ("  " + [regex]::Escape("$name.zip") + '$') } | Select-Object -First 1
        if (-not $line -or (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $line.Split(' ')[0]) {
            throw 'Downloaded Node.js archive failed SHA-256 verification.'
        }
        Expand-Archive -LiteralPath $zip -DestinationPath $cache -Force
        Remove-Item -LiteralPath $zip
    }
    $env:Path = "$runtime;" + $env:Path
    $npm = Get-Command npm.cmd
}

& $npm.Source install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($Package) { & $npm.Source run dist:win }
else { & $npm.Source run desktop }
exit $LASTEXITCODE

