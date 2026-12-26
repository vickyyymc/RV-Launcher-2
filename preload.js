'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rv', {
  call: (method, args) => ipcRenderer.invoke('rv:call', method, args),
  on: (cb) => { ipcRenderer.on('rv:event', (_e, d) => cb(d)); }
});
