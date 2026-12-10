const form=document.getElementById('research-form');
const output=document.getElementById('research-output');
const status=document.getElementById('research-status');
const ask=document.getElementById('research-ask');
const mode=form.elements.mode;
const apply=document.getElementById('research-apply');
const reset=document.getElementById('research-reset');
let history=[], research='', generation=0;

function clear() {
  generation++;
  history=[]; research=''; output.replaceChildren(); status.textContent=''; apply.hidden=true;
  window.dispatchEvent(new CustomEvent('sketch-research',{detail:''}));
}
mode.addEventListener('change',clear);
reset.addEventListener('click',clear);
window.addEventListener('sketch-model-configured',clear);
apply.addEventListener('click',()=>{
  window.dispatchEvent(new CustomEvent('sketch-research',{detail:research}));
  status.textContent='已将联网观察要点加入步骤示意图提示词。';
});

function append(role,text,sources=[],html='') {
  const block=document.createElement('article');
  const title=document.createElement('strong');
  title.textContent=role==='user'?'你':'教研助手';
  const value=document.createElement('p');
  if(html) {
    const rendered=document.createElement('div');
    rendered.className='research-rich';rendered.innerHTML=html;
    block.append(title,rendered);
  } else {value.textContent=text;block.append(title,value);}
  const seen=new Set();
  for (const {title,url} of sources) {
    if(seen.has(url||title)) continue;
    seen.add(url||title);
    const source=document.createElement(url?'a':'span');
    source.className='research-source';
    source.textContent=title===url ? new URL(url).hostname : title;
    if(url){source.href=url;source.target='_blank';source.rel='noopener noreferrer';}
    block.append(source);
  }
  output.append(block);
  return block;
}

async function showPhotos(question,block) {
  try {
    const response=await fetch('/api/photos',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({query:question.slice(0,150)})});
    if(!response.ok || !block.isConnected) return;
    const {photos}=await response.json();
    if(!photos.length) return;
    const gallery=document.createElement('div');gallery.className='photo-gallery';
    for(const photo of photos.slice(0,4)) {
      const link=document.createElement('a');link.href=photo.source;link.target='_blank';link.rel='noopener noreferrer';
      const img=document.createElement('img');img.src=photo.image;img.alt=photo.title;img.loading='lazy';
      link.append(img,document.createTextNode(photo.title));
      gallery.append(link);
    }
    block.append(gallery);
  } catch {}
}

form.addEventListener('submit',async event=>{
  event.preventDefault();
  const question=form.elements.question.value.trim();
  if (ask.disabled || !question) return;
  const revision=generation, selected=mode.value;
  const context=history.slice(-12);
  ask.disabled=true;
  status.textContent='正在查询…';
  try {
    const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({mode:selected,history:[...context,{role:'user',content:question}]})});
    const data=await response.json();
    if (revision!==generation) return;
    if (!response.ok) throw new Error(data.error);
    history=[...context,{role:'user',content:question},{role:'assistant',content:data.answer}];
    append('user',question);
    const block=append('assistant',data.answer,data.sources,data.html);
    if(selected==='web' || /图片|照片|实拍|配图/.test(question)) void showPhotos(question,block);
    form.elements.question.value='';
    if (selected==='web') {
      research=data.answer.slice(0,1500);
      apply.hidden=!data.sources.length;
    }
    status.textContent=selected==='web'&&!data.sources.length?'本次回复未附可核验的网页链接。':'';
  } catch (error) {if(revision===generation)status.textContent=error.message;}
  finally {ask.disabled=false;}
});

