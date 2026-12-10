const form=document.getElementById('wan-video-form');
const status=document.getElementById('wan-video-status');
const task=form.elements.task;
const player=document.getElementById('wan-video-preview');
const download=document.getElementById('wan-video-download');
const taskKey='sketch-bloom-video-task';
let currentFrame='', videoUrl='', busy=false, timer;
try {task.value=localStorage.getItem(taskKey)||'';} catch {}
function remember(id){try {localStorage.setItem(taskKey,id);} catch {}}
function stopPolling(){clearTimeout(timer);}
function poll(id){stopPolling();timer=setTimeout(()=>{if(task.value.trim()===id)void run(()=>preview(id));},12000);}
if(task.value) status.textContent='已恢复上次任务 ID。点击「查询并预览」查看。';
window.addEventListener('sketch-video-frame',event=>{currentFrame=event.detail;});
function clearVideo(){if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl='';player.removeAttribute('src');player.hidden=true;download.hidden=true;}
window.addEventListener('sketch-model-configured',()=>{stopPolling();clearVideo();task.value='';remember('');status.textContent='';});
task.addEventListener('input',()=>{stopPolling();clearVideo();});
window.addEventListener('pagehide',()=>{stopPolling();clearVideo();});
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
    if(!currentFrame)throw new Error('请在写生区选择一张实物照片或步骤示意图。');
    if(!form.elements.confirm.checked)throw new Error('请先确认提交会消耗百炼额度。');
    form.elements.confirm.checked=false;
    status.textContent='正在提交视频任务…';
    const data=await (await call('submit',{image:currentFrame,prompt:form.elements.prompt.value})).json();
    clearVideo();task.value=data.id;remember(data.id);
    status.textContent='任务已提交。完成后会在这里显示播放器。';
    poll(data.id);
  });
});
document.getElementById('wan-video-check').addEventListener('click',()=>{
  stopPolling();
  void run(()=>preview(task.value.trim()));
});
async function preview(id) {
  status.textContent='正在查询视频任务…';
  const result=await (await call('status',{id})).json();
  if(task.value.trim()!==id)return;
  status.textContent='任务状态 · '+result.status;
  remember(id);
  if(['PENDING','RUNNING','SUSPENDED'].includes(result.status)) poll(id);
  if(result.status==='SUCCEEDED'){
    status.textContent='视频已生成，正在载入 MP4…';
    const blob=await (await call('download',{id})).blob();
    if(task.value.trim()!==id)return;
    clearVideo();videoUrl=URL.createObjectURL(blob);player.src=videoUrl;player.hidden=false;
    download.href=videoUrl;download.hidden=false;status.textContent='视频已就绪。点击播放器中的播放键，或下载 MP4。';
  }
}
player.addEventListener('error',()=>{
  if(videoUrl)status.textContent='当前播放器无法解码。可点击「下载 MP4」，用系统播放器打开。';
});

