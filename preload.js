'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  list: () => ipcRenderer.invoke('plugins:list'),
  install: (id) => ipcRenderer.invoke('plugins:install', id),
  uninstall: (id) => ipcRenderer.invoke('plugins:uninstall', id),
  cancel: (id) => ipcRenderer.invoke('plugins:cancel', id),
  openFolder: () => ipcRenderer.invoke('app:openFolder'),
  openLink: (url) => ipcRenderer.invoke('app:openLink', url),
  onProgress: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('install:progress', handler);
    return () => ipcRenderer.removeListener('install:progress', handler);
  },
});
