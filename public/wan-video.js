const form=document.getElementById('wan-video-form');
const status=document.getElementById('wan-video-status');
const task=form.elements.task;
const player=document.getElementById('wan-video-preview');
const download=document.getElementById('wan-video-download');
let currentFrame='', videoUrl='', busy=false;
window.addEventListener('sketch-video-frame',event=>{currentFrame=event.detail;});
function clearVideo(){if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl='';player.removeAttribute('src');player.hidden=true;download.hidden=true;}
window.addEventListener('sketch-model-configured',()=>{clearVideo();task.value='';status.textContent='';});
task.addEventListener('input',clearVideo);
window.addEventListener('pagehide',clearVideo);
async function call(path,body){
  const response=await fetch('/api/video/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok)throw new Error((await response.json()).error);
  return response;
}
async function run(action){
  if(busy)return;
  busy=true;
  for(const button of form.querySelectorAll('button'))button.disabled=true;
  try{await action();}catch(err){status.textContent=err.message;}
  finally{busy=false;for(const button of form.querySelectorAll('button'))button.disabled=false;}
}
form.addEventListener('submit',event=>{
  event.preventDefault();
  void run(async()=>{
    if(!currentFrame)throw new Error('请在写生区选择一张已生成的参考图。');
    if(!form.elements.confirm.checked)throw new Error('请先确认提交会消耗百炼额度。');
    form.elements.confirm.checked=false;
    status.textContent='正在提交视频任务…';
    const data=await (await call('submit',{image:currentFrame,prompt:form.elements.prompt.value})).json();
    clearVideo();task.value=data.id;
    status.textContent='任务已提交。可复制任务 ID，稍后查询。';
  });
});
document.getElementById('wan-video-check').addEventListener('click',()=>void run(async()=>{
  status.textContent='正在查询视频任务…';
  const id=task.value.trim();
  const result=await (await call('status',{id})).json();
  if(task.value.trim()!==id)return;
  status.textContent='任务状态 · '+result.status;
  if(result.status==='SUCCEEDED'){
    const blob=await (await call('download',{id})).blob();
    if(task.value.trim()!==id)return;
    clearVideo();videoUrl=URL.createObjectURL(blob);player.src=videoUrl;player.hidden=false;
    download.href=videoUrl;download.hidden=false;status.textContent='视频已就绪。';
  }
}));

