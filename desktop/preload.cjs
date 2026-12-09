const {contextBridge,ipcRenderer} = require('electron');
if (process.isMainFrame && location.href === 'sketch-bloom://studio/') {
  contextBridge.exposeInMainWorld('sketchDesktop',Object.freeze({
    saveModel: data => ipcRenderer.invoke('sketch:model-config',data)
  }));
}

