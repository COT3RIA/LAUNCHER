'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  platform: process.platform,
  list: () => ipcRenderer.invoke('catalog:list'),
  install: (kind, id) => ipcRenderer.invoke('items:install', kind, id),
  uninstall: (kind, id) => ipcRenderer.invoke('items:uninstall', kind, id),
  cancel: (kind, id) => ipcRenderer.invoke('items:cancel', kind, id),
  reveal: (kind, id) => ipcRenderer.invoke('items:reveal', kind, id),
  openFolder: (which) => ipcRenderer.invoke('app:openFolder', which),
  selectKitsDir: () => ipcRenderer.invoke('app:selectKitsDir'),
  openLink: (url) => ipcRenderer.invoke('app:openLink', url),
  openGuide: (kind, id, lang) => ipcRenderer.invoke('guide:open', kind, id, lang),
  setLang: (lang) => ipcRenderer.invoke('app:setLang', lang),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  applyUpdate: () => ipcRenderer.invoke('app:applyUpdate'),
  quit: () => ipcRenderer.invoke('app:quit'),
  onProgress: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('install:progress', handler);
    return () => ipcRenderer.removeListener('install:progress', handler);
  },
});
