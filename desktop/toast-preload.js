const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ToastBridge', {
  size: (h) => ipcRenderer.send('toast-size', h), open: () => ipcRenderer.send('toast-open'),
  onAdd: (fn) => ipcRenderer.on('toast-add', (e, t) => fn(t)), onHold: (fn) => ipcRenderer.on('toast-hold', (e, on) => fn(on))
});
