const $ = id => document.getElementById(id);
const form = $('brief');
let researchContext='';
window.addEventListener('sketch-research',event=>{researchContext=event.detail||'';});
const sampleBrief = {theme:'郁金香写生',medium:'素描',level:'儿童入门',minutes:45};
const angles = {front:'正面',side:'侧面',upper:'俯视',detail:'局部特写'};
let lesson, brief, key, images = {}, photos = {}, view = 'front', busy = false, ai = false;
const db = new Promise((resolve,reject)=>{
  const req = indexedDB.open('art-lesson-studio',1);
  req.onupgradeneeded = () => req.result.createObjectStore('lessons',{keyPath:'key'});
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
db.catch(()=>{});

async function libraryRequest(mode,operation) {
  const database = await db;
  return new Promise((resolve,reject)=>{
    const tx = database.transaction('lessons',mode);
    const req = operation(tx.objectStore('lessons'));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

function status(message) { $('status').textContent = message; }

async function request(path, body) {
  const response = await fetch(path,body === undefined ? {} : {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  if (!response.ok) throw new Error((await response.json()).error);
  return response;
}

function button(label,action) {
  const el = document.createElement('button');
  el.type = 'button'; el.textContent = label; el.onclick = action;
  return el;
}

function refreshControls() {
  for (const el of form.elements) el.disabled = busy || (el.id === 'generate' && !ai);
  for (const id of ['save','export']) $(id).disabled = busy || !lesson;
  $('image').disabled = busy || !ai || !lesson;
  for (const el of $('library').querySelectorAll('button')) el.disabled = busy;
  for (const el of $('editor').querySelectorAll('button')) el.disabled = busy;
}

async function run(work,message) {
  if (busy) return;
  busy = true; refreshControls(); status(message);
  try { await work(); } catch (error) {status(error.message || '操作失败，请重试。');}
  finally {busy = false; refreshControls();}
}

function open(data) {
  ({lesson, brief, images, photos={}, key} = data);
  for (const [name,value] of Object.entries(brief)) form.elements.namedItem(name).value = value;
  view = 'front';
  renderEditor(); renderStage();
}

function field(container,label,record,property,max,multiline=true) {
  const wrapper = document.createElement('label'); wrapper.className = 'field'; wrapper.textContent = label;
  const input = document.createElement(multiline?'textarea':'input');
  input.value = record[property]; input.maxLength = max;
  input.addEventListener('input',()=>{record[property] = input.value;});
  wrapper.append(input); container.append(wrapper);
}

function renderEditor() {
  const editor = $('editor'); editor.replaceChildren();
  if (!lesson) return;
  field(editor,'课件标题',lesson,'title',80,false);
  field(editor,'教学目标',lesson,'objective',500);
  field(editor,'工具材料',lesson,'materials',350);
  field(editor,'知识与技法',lesson,'knowledge',800);
  lesson.steps.forEach((step,i)=>{
    const row = document.createElement('details'), summary = document.createElement('summary');
    summary.textContent = '步骤 '+(i+1)+' · '+step.title;
    row.append(summary);
    field(row,'步骤名称',step,'title',36,false);
    field(row,'操作说明',step,'body',550);
    row.querySelector('input').addEventListener('input',event=>{summary.textContent = '步骤 '+(i+1)+' · '+event.target.value;});
    row.append(button('查看此步骤参考图',()=>{view='step'+i; renderStage();})); editor.append(row);
  });
  field(editor,'课堂练习',lesson,'assignment',500);
  refreshControls();
}

function renderStage() {
  for (const el of $('views').children) el.setAttribute('aria-pressed',String(el.dataset.view===view));
  const photo=photos[view], data=images[view];
  const src=photo ? 'data:'+photo.mime+';base64,'+photo.data : data ? 'data:image/png;base64,'+data : '';
  $('reference').hidden=!src;
  $('photo-empty').hidden=Boolean(src);
  $('photo-empty').textContent=Object.hasOwn(angles,view) ? '打开实物写生观察，搜索照片并加入课件。' : '此步骤暂无示意图。';
  if(src) $('reference').src=src;
  else $('reference').removeAttribute('src');
  $('image').hidden=Object.hasOwn(angles,view);
  $('asset-label').textContent=photo ? '实物照片 · '+angles[view]
    : data ? 'AI 教学示意 · '+(angles[view] ?? '步骤 '+(Number(view.slice(4))+1)) : '';
  window.dispatchEvent(new CustomEvent('sketch-video-frame',{detail:photo ? {mime:photo.mime,data:photo.data} : data||''}));
}

window.addEventListener('sketch-photo',event=>{
  if(!lesson) return status('请先打开或生成一份课件。');
  const {view:angle,photo}=event.detail;
  if(!Object.hasOwn(angles,angle)) return;
  photos[angle]=photo;view=angle;renderStage();
  status('照片已加入课件，保存课件可保留照片。');
});

async function listLessons() {
  const items = await libraryRequest('readonly',store=>store.getAll());
  $('library').replaceChildren(...items.sort((a,b)=>b.updated-a.updated).map(item=>button(item.lesson.title,()=>{
    open(item); status('已打开保存的课件。');
  })));
}

for (const [name,label] of Object.entries(angles)) {
  const el=button(label,()=>{view=name;renderStage();});
  el.dataset.view=name;
  $('views').append(el);
}

async function sample() {
  const data = await (await request('/api/sample')).json();
  open({lesson:data.lesson,brief:sampleBrief,images:{},key:crypto.randomUUID()});
  status(ai?'已载入示例课件，可以编辑或开始生成新教案。':'示例模式。可编辑、保存和导出课件。');
}
$('sample').onclick = ()=>run(sample,'正在载入示例…');
form.onsubmit = event=>{
  event.preventDefault();
  const data=Object.fromEntries(new FormData(form));
  data.minutes=Number(data.minutes);
  run(async ()=>{
    const output=await (await request('/api/lesson',{brief:data})).json();
    open({lesson:output.lesson,brief:data,images:{},key:crypto.randomUUID()});status('教案已生成，可以修改后保存。');
  },'AI 正在编写课程目标、知识点和绘画步骤…');
};
$('image').onclick = ()=>{
  const current=view;
  run(async ()=>{
    const input = Object.hasOwn(angles,current) ? {brief,view:current}:{brief,step:Number(current.slice(4)),lesson};
    const output=await (await request('/api/image',{...input,research:researchContext})).json();
    images[current]=output.image;renderStage();status('参考图已生成。保存课件可保留图片。');
  },'正在生成参考图，可能需要一两分钟…');
};
$('save').onclick = ()=>run(async ()=>{
  if (!lesson.title.trim()) throw new Error('请填写课件标题。');
  await libraryRequest('readwrite',store=>store.put({key,brief,lesson,images,photos,updated:Date.now()}));
  await listLessons();status('课件已保存到当前浏览器。');
},'正在保存…');
$('export').onclick = ()=>run(async ()=>{
  const blob=await (await request('/api/pptx',{lesson,images,photos,brief})).blob();
  const url=URL.createObjectURL(blob), link=document.createElement('a');
  link.href=url;link.download=(lesson.title.replace(/[\\/:*?"<>|]/g,'_').trim()||'美术课件')+'.pptx';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);status('可编辑 PPTX 已生成。');
},'正在导出…');
run(async ()=>{
  const data=await (await request('/api/status')).json();
  ai=data.configured;
  $('mode').textContent=ai?'AI 已配置':'示例模式';
  await sample();
  try {await listLessons();} catch {status('课件库暂不可用，仍可编辑和导出。');}
},'正在连接工作台…');


window.addEventListener('sketch-model-configured',event=>{
  ai=event.detail === true;
  $('mode').textContent=ai?'AI 已配置':'示例模式';
  refreshControls();
});
