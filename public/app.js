const $ = id => document.getElementById(id);
const form = $('brief');
let researchContext='';
window.addEventListener('sketch-research',event=>{researchContext=event.detail||'';});
const sampleBrief = {theme:'郁金香写生',medium:'素描',level:'儿童入门',minutes:45};
const angles = {front:['正面',0,0.12],side:['侧面',Math.PI/2,0.12],upper:['俯视',0,1.25]};
let lesson, brief, key, images = {}, view = 'front', playing = false, busy = false, ai = false, rotation = 0;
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
  ({lesson, brief, images, key} = data);
  for (const [name,value] of Object.entries(brief)) form.elements.namedItem(name).value = value;
  view = 'front'; rotation = 0;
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
  field(editor,'教学目标',lesson,'objective',260);
  field(editor,'工具材料',lesson,'materials',180);
  field(editor,'知识与技法',lesson,'knowledge',320);
  lesson.steps.forEach((step,i)=>{
    const row = document.createElement('details'), summary = document.createElement('summary');
    summary.textContent = '步骤 '+(i+1)+' · '+step.title;
    row.append(summary);
    field(row,'步骤名称',step,'title',36,false);
    field(row,'操作说明',step,'body',240);
    row.querySelector('input').addEventListener('input',event=>{summary.textContent = '步骤 '+(i+1)+' · '+event.target.value;});
    row.append(button('查看此步骤参考图',()=>{view='step'+i; renderStage();})); editor.append(row);
  });
  field(editor,'课堂练习',lesson,'assignment',260);
  refreshControls();
}

function renderStage() {
  for (const el of $('views').children) el.setAttribute('aria-pressed',String(el.dataset.view===view));
  const data = images[view], showFlower = !data && Object.hasOwn(angles,view);
  $('reference').hidden = !data;
  window.dispatchEvent(new CustomEvent('sketch-video-frame',{detail:data||''}));
  if (data) $('reference').src = 'data:image/png;base64,' + data;
  else $('reference').removeAttribute('src');
  $('flower').hidden = !showFlower;
  $('bloom-control').hidden = !showFlower;
  $('play').hidden = !showFlower;
  if (!showFlower) playing = false;
  $('play').textContent = playing ? '暂停绽放':'播放绽放';
  $('asset-label').textContent = data ? 'AI 生成 · '+(angles[view]?.[0] || '步骤 '+(Number(view.slice(4))+1))
    : showFlower ? '互动示例 · 郁金香' : '此步骤暂无参考图';
  if (showFlower) drawFlower();
}

async function listLessons() {
  const items = await libraryRequest('readonly',store=>store.getAll());
  $('library').replaceChildren(...items.sort((a,b)=>b.updated-a.updated).map(item=>button(item.lesson.title,()=>{
    open(item); status('已打开保存的课件。');
  })));
}

const canvas = $('flower'), ctx = canvas.getContext('2d');

function drawFlower() {
  if (!ctx) return;
  const [label,baseYaw,pitch] = angles[view] ?? angles.front;
  const yaw = baseYaw + rotation, opening = Number($('bloom').value)/100;
  const centerX = canvas.width/2, centerY = canvas.height*.46;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const project = ([x,y,z])=>{
    const across = x*Math.cos(yaw) - z*Math.sin(yaw), depth = x*Math.sin(yaw)+z*Math.cos(yaw);
    return [centerX+across,centerY-y*Math.cos(pitch)+depth*Math.sin(pitch),y*Math.sin(pitch)+depth*Math.cos(pitch)];
  };
  function shape(points,fill) {
    ctx.beginPath(); points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.closePath(); ctx.fillStyle=fill; ctx.fill();
  }
  shape([[-6,0,0],[6,0,0],[16,-157,0],[8,-162,0]].map(project),'#516747');
  shape([[11,-120,0],[-73,-95,17],[-101,-47,23],[-56,-71,14],[12,-106,0]].map(project),'#6e875e');
  shape([[12,-143,0],[63,-129,-8],[108,-78,-18],[74,-96,-13],[11,-126,0]].map(project),'#7d8f62');
  const petals = Array.from({length:8},(_,i)=>{
    const angle = i*Math.PI/4;
    const edge = direction=>Array.from({length:25},(_,j)=>{
      const t=j/24, radius=7+t*(23+81*opening)+(i%2)*9*t;
      const width=direction*Math.sin(Math.PI*t)**.8*(27+12*opening);
      return project([Math.cos(angle)*radius-Math.sin(angle)*width,
        t*(105-54*opening)+Math.sin(Math.PI*t)*19,
        Math.sin(angle)*radius+Math.cos(angle)*width]);
    });
    const left=edge(1),right=edge(-1);
    return {points:[...left,...right.reverse()],depth:left[13][2],i,tip:left[24]};
  }).sort((a,b)=>a.depth-b.depth);
  for (const petal of petals) {
    const gradient = ctx.createLinearGradient(centerX,centerY,petal.tip[0]+.1,petal.tip[1]+.1);
    gradient.addColorStop(0,'#862e49'); gradient.addColorStop(.58,petal.i%2?'#ca616a':'#b84a61'); gradient.addColorStop(1,'#f2a084');
    shape(petal.points,gradient);
  }
  if (view==='upper' && opening>.28) {
    ctx.fillStyle='#d99f4b';ctx.beginPath();ctx.ellipse(centerX,centerY,14,10,0,0,Math.PI*2);ctx.fill();
  }
  canvas.setAttribute('aria-label',label+'郁金香互动写生示意图');
}

for (const [name,[label]] of Object.entries(angles)) {
  const el=button(label,()=>{view=name;rotation=0;renderStage();});
  el.dataset.view=name; $('views').append(el);
}
$('bloom').oninput = drawFlower;
$('play').onclick = ()=>{
  playing=!playing; renderStage();
  if (!playing) return;
  const started = performance.now();
  function tick(now) {
    if (!playing) return;
    const progress = Math.min(1,(now-started)/2600);
    $('bloom').value=String(100*progress); drawFlower();
    if (progress<1) requestAnimationFrame(tick);
    else {playing=false;renderStage();}
  }
  requestAnimationFrame(tick);
};
let pointerX;
canvas.onpointerdown = event=>{pointerX=event.clientX;canvas.setPointerCapture(event.pointerId);};
canvas.onpointermove = event=>{
  if (pointerX===undefined) return;
  rotation+=(event.clientX-pointerX)/110; pointerX=event.clientX;drawFlower();
};
canvas.onlostpointercapture = ()=>{pointerX=undefined;};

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
  await libraryRequest('readwrite',store=>store.put({key,brief,lesson,images,updated:Date.now()}));
  await listLessons();status('课件已保存到当前浏览器。');
},'正在保存…');
$('export').onclick = ()=>run(async ()=>{
  const blob=await (await request('/api/pptx',{lesson,images})).blob();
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
