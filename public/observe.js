const $ = id=>document.getElementById(id);
const form=$('photo-form'), status=$('photo-status'), large=$('photo-large');
const labels={front:'正面',side:'侧面',upper:'俯视',detail:'局部特写'};
let angle='front', photos=[], index=0, timer, revision=0, zoom=false;
form.elements.query.value = new URLSearchParams(location.search).get('theme') ?? '';
function stop() {
  clearInterval(timer);
  timer=undefined;
  $('photo-play').textContent='播放照片';
}
function show(i) {
  index=i;
  const photo=photos[i];
  $('photo-use').textContent='确认是'+labels[angle]+'，加入课件';
  large.src=photo.image;
  large.alt=photo.title;
  large.hidden=false;
  $('photo-tools').hidden=false;
  $('photo-source').href=photo.source;
  $('photo-credit').textContent=[photo.title,photo.artist,photo.license].filter(Boolean).join(' · ');
  [...$('photo-gallery').children].forEach((button,n)=>button.setAttribute('aria-pressed',String(n===i)));
}
async function search() {
  const id=++revision;
  stop();
  zoom=false;
  large.classList.remove('zoomed');
  large.hidden=true;
  $('photo-zoom').textContent='放大细节';
  $('photo-tools').hidden=true;
  $('photo-credit').textContent='';
  $('photo-gallery').replaceChildren();
  if (!form.reportValidity()) return;
  for (const button of $('photo-angles').children) button.setAttribute('aria-pressed',String(button.dataset.angle===angle));
  const label=labels[angle];
  status.textContent='正在检索 '+label+' 照片…';
  try {
    const response=await fetch('/api/photos',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({query:form.elements.query.value,angle})});
    const data=await response.json();
    if (id!==revision) return;
    if (!response.ok) throw new Error(data.error);
    photos=data.photos;
    status.textContent=photos.length ? (data.fallback?'当前角度暂无匹配，以下为一般实物照片。':'按「'+label+'」检索。请核对照片的实际角度。')
      : '未找到照片。可试用对象的英文名或更具体的实物名称。';
    photos.forEach((photo,i)=>{
      const button=document.createElement('button');
      button.title=photo.title;
      const thumb=document.createElement('img');
      thumb.src=photo.image; thumb.alt=photo.title; thumb.loading='lazy';
      button.append(thumb); button.onclick=()=>{stop();show(i);};
      $('photo-gallery').append(button);
    });
    if (photos.length) show(0);
  } catch(error) {
    if (id===revision) status.textContent=error.message;
  }
}
form.onsubmit=event=>{event.preventDefault();void search();};
$('photo-angles').onclick=event=>{
  if (!Object.hasOwn(labels,event.target.dataset.angle)) return;
  angle=event.target.dataset.angle;
  void search();
};
$('photo-play').onclick=()=>{
  if(timer) return stop();
  if(photos.length<2) {status.textContent='至少需要两张照片才能播放。';return;}
  $('photo-play').textContent='暂停播放';
  timer=setInterval(()=>show((index+1)%photos.length),2600);
};
$('photo-zoom').onclick=()=>{
  zoom=!zoom; large.classList.toggle('zoomed',zoom);
  $('photo-zoom').textContent=zoom?'恢复大小':'放大细节';
};
$('photo-use').onclick=async()=>{
  if(parent===window) return;
  stop();
  const selected=photos[index], button=$('photo-use');
  button.disabled=true;
  try {
    const response=await fetch('/api/photos/download',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({url:selected.image})});
    const data=await response.json();
    if(!response.ok) throw new Error(data.error);
    parent.dispatchEvent(new CustomEvent('sketch-photo',{detail:{photo:{...selected,...data},view:angle}}));
    status.textContent='已加入课件。导出 PowerPoint 时会保留照片和来源。';
  } catch(error) {status.textContent=error.message;}
  finally {button.disabled=false;}
};
if(parent===window) $('photo-use').hidden=true;
if(form.elements.query.value) void search();
