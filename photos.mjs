const commons = 'https://commons.wikimedia.org/w/api.php';
const headers = {'User-Agent':'SketchBloom/0.4 (https://github.com/1450341742-ops/ART)'};
const angles = {front:'front view',side:'side profile',upper:'top view overhead',detail:'macro close-up'};
const clean = value => String(value ?? '').replace(/<[^>]*>/g,'').trim().slice(0,240);
function fromHost(value,host) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.host === host && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
export async function findPhotos(query, angle, {fallback=false}={}) {
  if (typeof query !== 'string' || !query.trim() || query.length > 150) throw new Error('请填写 150 字以内的实物关键词。');
  const terms=query.replace(/[^\p{L}\p{N} -]/gu,' ').trim().replace(/写生|怎么画|如何观察|如何画|的真实照片|实物照片|结构图片|图片|照片|结构|给我找/g,'').trim();
  if (!terms) return [];
  const keywords=terms.replace(/郁金香/g,'tulip');
  const url=new URL(commons);
  url.search=new URLSearchParams({action:'query',format:'json',formatversion:2,generator:'search',gsrnamespace:6,gsrlimit:12,
    gsrsearch:[keywords,Object.hasOwn(angles,angle)&&!fallback?angles[angle]:'','filetype:bitmap -drawing -illustration -render'].filter(Boolean).join(' '),
    prop:'imageinfo',iiprop:'url|mime|extmetadata',iiurlwidth:1000,iiextmetadatafilter:'LicenseShortName|Artist'});
  const response=await fetch(url,{headers,signal:AbortSignal.timeout(12000),redirect:'error'});
  if (!response.ok) throw new Error('图片检索暂不可用（HTTP '+response.status+'）。');
  const data=await response.json();
  if (data.error) throw new Error('图片库未能完成检索。');
  return (data.query?.pages ?? []).sort((a,b)=>a.index-b.index).flatMap(page=>{
    const info=page.imageinfo?.[0];
    const image=fromHost(info?.thumburl,'upload.wikimedia.org');
    const source=fromHost(info?.descriptionurl,'commons.wikimedia.org');
    if (!image || !source || !['image/jpeg','image/png'].includes(info?.mime)) return [];
    return [{image,source,title:page.title.replace(/^File:/,'').replace(/\.[^.]+$/,''),
      license:clean(info.extmetadata?.LicenseShortName?.value),artist:clean(info.extmetadata?.Artist?.value),angle:fallback?'':angle}];
  }).slice(0,8);
}
export async function loadPhoto(value) {
  const url=fromHost(value,'upload.wikimedia.org');
  if (!url || !new URL(url).pathname.startsWith('/wikipedia/commons/')) throw new Error('请选择图库中的照片。');
  const response=await fetch(url,{headers,signal:AbortSignal.timeout(15000),redirect:'error'});
  const mime=response.headers.get('content-type')?.split(';')[0];
  if (!response.ok || !['image/jpeg','image/png'].includes(mime)) throw new Error('照片下载失败，请更换一张。');
  const chunks=[];
  let size=0;
  for await (const chunk of response.body) {
    size+=chunk.length;
    if (size>3_000_000) throw new Error('照片过大，请更换一张。');
    chunks.push(chunk);
  }
  const bytes=Buffer.concat(chunks);
  if (bytes.length<8 || (mime==='image/jpeg' ? bytes.readUIntBE(0,3)!==0xffd8ff : bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')) throw new Error('照片格式无效。');
  return {mime,data:bytes.toString('base64')};
}
