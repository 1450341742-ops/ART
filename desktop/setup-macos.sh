#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=24.11.1
major=0
if command -v node >/dev/null 2>&1; then
  major="$(node -p 'Number(process.versions.node.split(".")[0])')"
fi
if ! command -v npm >/dev/null 2>&1 || [ "$major" -lt 24 ]; then
  case "$(uname -m)" in
    arm64) arch=arm64 ;;
    x86_64) arch=x64 ;;
    *) echo 'Apple Silicon or Intel Mac required.' >&2; exit 1 ;;
  esac
  name="node-v$version-darwin-$arch"
  official="https://nodejs.org/dist/v$version"
  root="$PWD/.desktop-tools"
  mkdir -p "$root"
  if [ ! -x "$root/$name/bin/npm" ]; then
    archive="$root/$name.tar.gz"
    curl --fail --silent --show-error "$official/$name.tar.gz" -o "$archive"
    expected="$(curl --fail --silent --show-error "$official/SHASUMS256.txt" | awk -v name="$name.tar.gz" '$2==name {print $1}')"
    actual="$(shasum -a 256 "$archive" | awk '{print $1}')"
    if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
      echo 'Downloaded Node.js archive failed SHA-256 verification.' >&2
      exit 1
    fi
    tar -xzf "$archive" -C "$root"
    rm "$archive"
  fi
  export PATH="$root/$name/bin:$PATH"
fi
npm install --no-audit --no-fund
if [ "${1:-}" = "--package" ]; then
  npm run dist:mac
else
  npm run desktop
fi

