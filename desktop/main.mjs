import {app, BrowserWindow, ipcMain, protocol, safeStorage, session} from 'electron';
import {once} from 'node:events';
import {readFile, rename, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createStudioServer} from '../server.mjs';

const scheme = 'sketch-bloom';
const home = scheme + '://studio/';
protocol.registerSchemesAsPrivileged([{scheme, privileges:{
  standard:true, secure:true, supportFetchAPI:true, corsEnabled:true, stream:true
}}]);

let window, server, bootFailed = false;
let writes = Promise.resolve();
const token = randomUUID();
const launchKey = process.env.OPENAI_API_KEY;
const launchModel = process.env.OPENAI_TEXT_MODEL;

function localPage(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === scheme + ':' && parsed.host === 'studio' &&
      !parsed.username && !parsed.password && !parsed.port;
  } catch { return false; }
}

function settingsPath() {
  return join(app.getPath('userData'),'model-config.enc');
}

async function loadSettings() {
  if (!safeStorage.isEncryptionAvailable()) return;
  try {
    const saved = JSON.parse(safeStorage.decryptString(await readFile(settingsPath())));
    if (typeof saved.key === 'string') process.env.OPENAI_API_KEY = saved.key;
    if (typeof saved.model === 'string') process.env.OPENAI_TEXT_MODEL = saved.model;
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Stored model configuration could not be opened.');
  }
}

function resetEnv(key, value) {
  if (value) process.env[key] = value;
  else delete process.env[key];
}

function registerSettings() {
  ipcMain.handle('sketch:model-config', (event, data) => {
    if (event.sender !== window?.webContents || event.senderFrame?.parent ||
        event.senderFrame?.url !== home) throw new Error('Invalid application frame');
    const job = writes.then(async () => {
      if (!data || typeof data.key !== 'string' || typeof data.model !== 'string') return {error:'请填写有效配置。'};
      const key = data.key.trim(), model = data.model.trim();
      if (key.length > 500 || (key && !/^[!-~]+$/.test(key)) ||
          (model && !/^[a-zA-Z0-9_.:-]{1,100}$/.test(model))) return {error:'请检查密钥或模型名称。'};
      if (data.clear) {
        await rm(settingsPath(),{force:true});
        resetEnv('OPENAI_API_KEY',launchKey);
        resetEnv('OPENAI_TEXT_MODEL',launchModel);
        return {configured:Boolean(launchKey),persistent:false,model:launchModel || 'gpt-4.1-mini'};
      }
      if (!key) return {error:'请输入 OpenAI API 密钥。'};
      const persistent = safeStorage.isEncryptionAvailable();
      if (persistent) {
        const temp = settingsPath() + '.' + randomUUID();
        try {
          await writeFile(temp,safeStorage.encryptString(JSON.stringify({key,model})),{mode:0o600,flag:'wx'});
          await rename(temp,settingsPath());
        } finally { await rm(temp,{force:true}); }
      }
      process.env.OPENAI_API_KEY = key;
      resetEnv('OPENAI_TEXT_MODEL',model);
      return {configured:true,persistent,model:model || 'gpt-4.1-mini'};
    });
    writes = job.catch(()=>{});
    return job.catch(()=>({error:'写入模型配置失败，请重试。'}));
  });
}

function openWindow() {
  window = new BrowserWindow({
    width:1330,height:870,minWidth:375,minHeight:600,backgroundColor:'#f4f0e8',
    title:'Sketch Bloom · 写生课间', autoHideMenuBar:true,
    webPreferences:{
      preload:join(import.meta.dirname,'preload.cjs'), contextIsolation:true,
      sandbox:true, nodeIntegration:false, webSecurity:true
    }
  });
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',(event,url)=>{if(!localPage(url))event.preventDefault();});
  window.webContents.on('will-attach-webview',event=>event.preventDefault());
  window.on('closed',()=>{window = undefined;});
  void window.loadURL(home);
}

async function start() {
  await loadSettings();
  server = createStudioServer({desktopToken:token});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  protocol.handle(scheme, async request => {
    if (!localPage(request.url)) return new Response('Forbidden',{status:403});
    const url = new URL(request.url);
    const headers = new Headers({'X-Sketch-Desktop':token});
    const contentType = request.headers.get('content-type');
    if (contentType) headers.set('Content-Type',contentType);
    const options = {method:request.method,headers,signal:request.signal,redirect:'error'};
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      options.body = request.body;
      options.duplex = 'half';
    }
    try { return await fetch(origin + url.pathname + url.search,options); }
    catch { return new Response('本地工作台暂不可用。',{status:503}); }
  });
  session.defaultSession.setPermissionCheckHandler((contents,permission,origin,details)=>
    permission === 'media' && details.mediaType === 'video' && localPage(origin) && localPage(contents?.getURL()));
  session.defaultSession.setPermissionRequestHandler((contents,permission,callback,details)=>
    callback(permission === 'media' && details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'video' &&
      localPage(contents.getURL()) && localPage(details.requestingUrl)));
  registerSettings();
  openWindow();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(start).catch(error=>{
    bootFailed = true;
    console.error(error.message);
    app.exit(1);
  });
  app.on('activate',()=>{if (!window && server && !bootFailed) openWindow();});
  app.on('window-all-closed',()=>{if (process.platform !== 'darwin') app.quit();});
  app.on('before-quit',()=>server?.close());
}

