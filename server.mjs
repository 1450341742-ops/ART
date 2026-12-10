import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readBrief, validLesson, sampleLesson, lessonAgent, imageTool, views, planWorkspace} from './agent.mjs';
import {publicConfig, studioChat, startVideo, checkVideo} from './providers.mjs';
import {makePptx} from './pptx.mjs';

const assets = {'/wan-video.js':['wan-video.js','text/javascript'],'/research.js':['research.js','text/javascript'],'/platform.js':['platform.js','text/javascript'],'/platform.css':['platform.css','text/css'],'/studio3d':['studio3d.html','text/html'],'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css']};
const configured = () => publicConfig().configured;
let activeRequests = 0;

async function jsonBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('请提交 JSON 数据。');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 12_000_000) throw new Error('请求过大，请减少图片后重试。');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks)); } catch { throw new Error('请求格式无效。'); }
}

export function createStudioServer({desktopToken} = {}) {
  return createServer(async (req,res) => {
    const path = req.url?.split('?')[0];
    function send(status, data, type = 'application/json') {
      res.writeHead(status, {'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(type === 'application/json' ? JSON.stringify(data) : data);
    }
    try {
      if (desktopToken && req.headers['x-sketch-desktop'] !== desktopToken) return send(403,{error:'仅允许桌面应用访问。'});
      if (req.method === 'GET' && Object.hasOwn(assets,path)) {
        const [name,type] = assets[path];
        return send(200,await readFile(new URL('./public/' + name,import.meta.url)),type + '; charset=utf-8');
      }
      if (req.method === 'GET' && path === '/api/status') return send(200,publicConfig());
      if (req.method === 'GET' && path === '/api/sample') return send(200,{lesson:sampleLesson()});
      if (req.method !== 'POST' || !['/api/lesson','/api/image','/api/pptx','/api/plan','/api/chat','/api/video/submit','/api/video/status','/api/video/download'].includes(path)) return send(404,{error:'页面不存在。'});
      if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return send(403,{error:'仅接受本地工作台请求。'});
      const body = await jsonBody(req);
      if (path.startsWith('/api/video/')) {
        if (activeRequests >= 2) return send(429,{error:'工作台有任务正在运行。'});
        activeRequests++;
        try {
          if (path.endsWith('/submit')) return send(200,await startVideo(body?.image,body?.prompt));
          const download=path.endsWith('/download');
          const result=await checkVideo(body?.id,download);
          return download?send(200,result,'video/mp4'):send(200,result);
        } finally {activeRequests--;}
      }
      if (path === '/api/chat') {
        if (!configured()) return send(503,{error:'请先在模型设置中配置 API 密钥。'});
        if (activeRequests >= 2) return send(429,{error:'工作台有任务正在运行。'});
        activeRequests++;
        try { return send(200,await studioChat(body?.mode,body?.history)); }
        catch(error) { return send(400,{error:error.message}); }
        finally { activeRequests--; }
      }
      if (path === '/api/plan') {
        if (configured() && activeRequests >= 2) return send(429,{error:'工作台有任务正在运行。'});
        activeRequests++;
        try { return send(200,await planWorkspace(body?.goal,body?.brief,configured())); }
        finally { activeRequests--; }
      }
      if (path === '/api/pptx') {
        if (!validLesson(body?.lesson)) return send(400,{error:'请补全课件后再导出。'});
        const images = Object.entries(body.images ?? {}).filter(([key,value]) =>
          /^(front|side|upper|step[0-3])$/.test(key) && typeof value === 'string' &&
          /^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(value));
        res.setHeader('Content-Disposition','attachment; filename="art-lesson.pptx"');
        return send(200,await makePptx(body.lesson,Object.fromEntries(images)),'application/vnd.openxmlformats-officedocument.presentationml.presentation');
      }
      const brief = readBrief(body?.brief);
      const step = body.step;
      if (path === '/api/image' && !Object.hasOwn(views,body.view) &&
          (!Number.isInteger(step) || !validLesson(body.lesson) || !body.lesson.steps[step])) {
        return send(400,{error:'请选择有效的观察视角或绘画步骤。'});
      }
      if (!configured()) return send(503,{error:'请先在服务端配置模型密钥，也可以载入示例。'});
      if (activeRequests >= 2) return send(429,{error:'正在生成内容，请稍后重试。'});
      activeRequests++;
      try {
        return path === '/api/lesson' ? send(200,{lesson:await lessonAgent(brief)})
          : send(200,{image:await imageTool(brief,body.view,body.lesson?.steps?.[step],typeof body.research==="string"?body.research.slice(0,1500):"")});
      } catch (error) {
        return send(502,{error:['TimeoutError','TypeError'].includes(error.name) ? '模型连接超时或中断，请重试。' : error.message});
      } finally { activeRequests--; }
    } catch (error) {
      if (!res.headersSent) send(400,{error:error.message});
    }
  });
}

if (import.meta.main) {
  process.loadEnvFile && await readFile('.env').then(() => process.loadEnvFile('.env')).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  const port = Number(process.env.PORT || 4317);
  createStudioServer().listen(port,'127.0.0.1',() => console.log('http://127.0.0.1:' + port));
}

