const form = document.getElementById('agent-plan');
const results = document.getElementById('agent-results');
const message = document.getElementById('agent-status');
const names = {
  lesson:['备课 Agent','生成可编辑的教学目标、材料与绘画步骤。','生成教案'],
  image:['素材 Agent','为当前课程搜索实物写生照片。','搜索实物照片'],
  classroom:['互动写生','搜索实物照片，切换角度、播放和放大观察。','打开写生台'],
  export:['课件导出','把当前教案和参考图整理成 PowerPoint。','下载 PPTX']
};
const studioForm = document.getElementById('brief');
const planButton = document.getElementById('plan-button');

const classroom = document.getElementById('classroom-dialog');
const classroomFrame = classroom.querySelector('iframe');

function showClassroom() {
  const theme=document.querySelector('#brief [name=theme]').value;
  classroomFrame.src = '/observe?'+new URLSearchParams({theme});
  classroom.showModal();
}

document.getElementById('open-classroom').addEventListener('click',event=>{
  event.preventDefault();
  showClassroom();
});
document.getElementById('open-observation').addEventListener('click',showClassroom);
document.getElementById('close-classroom').addEventListener('click',()=>classroom.close());
classroom.addEventListener('close',()=>classroomFrame.removeAttribute('src'));

function runTool(key) {
  if (key === 'classroom' || key === 'image') {
    showClassroom();
    return;
  }
  const target = document.getElementById({lesson:'generate',image:'image',export:'export'}[key]);
  if (target.disabled) {
    message.textContent = '此工具暂不可用。请先配置模型，或等待当前任务完成。';
    return;
  }
  message.textContent = '已打开对应工具，请查看工作台反馈。';
  target.scrollIntoView({block:'center',behavior:'smooth'});
  target.click();
}

function showPlan(plan) {
  const cards = plan.map(({tool,reason})=>{
    const [title,hint,label] = names[tool];
    const card = document.createElement('article');
    const heading = document.createElement('h3');
    heading.textContent = title;
    const info = document.createElement('p');
    info.textContent = reason || hint;
    const run = document.createElement('button');
    run.type = 'button';
    run.textContent = label;
    run.addEventListener('click',()=>runTool(tool));
    card.append(heading,info,run);
    return card;
  });
  results.replaceChildren(...cards);
}

showPlan(Object.keys(names).map(tool=>({tool})));
form.addEventListener('submit',async event=>{
  event.preventDefault();
  const goal = new FormData(form).get('goal').trim();
  if (!goal) return;
  const brief = Object.fromEntries(new FormData(studioForm));
  brief.minutes = Number(brief.minutes);
  planButton.disabled = true;
  message.textContent = '正在整理备课步骤…';
  try {
    const response = await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({goal,brief})});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    showPlan(data.plan);
    message.textContent = data.source === 'model' ? '模型已推荐步骤。点击卡片确认执行。' :
      '已按本地规则整理步骤。配置模型可启用 AI 编排。';
  } catch (error) {
    message.textContent = error.message || '编排暂不可用。';
  } finally {
    planButton.disabled = false;
  }
});

if (window.sketchDesktop) {
  const settings = document.getElementById('desktop-settings');
  const form = settings.querySelector('form');
  const output = document.getElementById('model-status');
  const open = document.getElementById('open-settings');
  const clear = document.getElementById('clear-settings');
  async function update(clearSaved) {
    const controls = [...form.querySelectorAll('button')];
    for (const button of controls) button.disabled = true;
    try {
      const fields = new FormData(form);
      const result = await window.sketchDesktop.saveModel({
        key:fields.get('key'),model:fields.get('model'),provider:fields.get('provider'),
        workspace:fields.get('workspace'),retrieval:fields.get('retrieval'),clear:clearSaved
      });
      if (result.error) {output.textContent=result.error;return;}
      form.elements.key.value = '';
      form.elements.model.value = result.model;
      window.dispatchEvent(new CustomEvent('sketch-model-configured',{detail:result.configured}));
      output.textContent = clearSaved ? '已清除本机保存的设置。' :
        result.persistent ? '模型已配置，密钥已加密保存在此设备。' : '模型已配置，密钥在退出后清除。';
    } catch {
      output.textContent = '暂时无法保存模型配置。';
    } finally {for (const button of controls) button.disabled = false;}
  }
  open.hidden = false;
  function syncProvider() {
    for (const field of form.querySelectorAll('[data-bailian]')) field.hidden=form.elements.provider.value!=='bailian';
  }
  form.elements.provider.addEventListener('change',()=>{
    form.elements.model.value='';
    form.elements.key.value='';
    syncProvider();
  });
  open.addEventListener('click',async ()=>{
    try {
      const res=await fetch('/api/status');
      const config=await res.json();
      form.elements.provider.value=config.configured?config.provider:'bailian';
      form.elements.model.value=config.configured?config.model:'';
      form.elements.workspace.value=config.workspace||'';
      form.elements.retrieval.value=config.retrieval||'';
    } catch {}
    syncProvider();
    settings.showModal();
  });
  form.addEventListener('submit',event=>{event.preventDefault();void update(false);});
  clear.addEventListener('click',()=>void update(true));
  document.getElementById('close-settings').addEventListener('click',()=>settings.close());
}

