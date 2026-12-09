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
  status.textContent='已将联网观察要点加入本次参考图提示词。请在写生区点击生成。';
});

function append(role,text,sources=[]) {
  const block=document.createElement('article');
  const title=document.createElement('strong');
  title.textContent=role==='user'?'你':'教研助手';
  const value=document.createElement('p');
  value.textContent=text;
  block.append(title,value);
  for (const {title,url} of sources) {
    const source=document.createElement('div');
    source.textContent='来源 · '+title+(url ? ' · '+url : '');
    block.append(source);
  }
  output.append(block);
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
    append('assistant',data.answer,data.sources);
    form.elements.question.value='';
    if (selected==='web') {
      research=data.answer.slice(0,1500);
      apply.hidden=!data.sources.length;
    }
    status.textContent=selected==='web'&&!data.sources.length?'本次回复未附可核验的网页链接。':'';
  } catch (error) {if(revision===generation)status.textContent=error.message;}
  finally {ask.disabled=false;}
});

