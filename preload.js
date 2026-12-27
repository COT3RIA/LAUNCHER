'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  metrics: enabled=>ipcRenderer.invoke("metrics:change",enabled),
  promo: (op,data) => ipcRenderer.invoke('access:command',op,data),
  platform: process.platform,
  windowsOptions: () => ipcRenderer.invoke('windows:options'),
  changeWindowsOption: (key, enabled) => ipcRenderer.invoke('windows:change', key, enabled),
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
  winMinimize: () => ipcRenderer.invoke('win:minimize'),
  winToggleMaximize: () => ipcRenderer.invoke('win:toggleMaximize'),
  winClose: () => ipcRenderer.invoke('win:close'),
  winIsMaximized: () => ipcRenderer.invoke('win:isMaximized'),
  onWinState: (cb) => ipcRenderer.on('win:state', (_e, st) => cb(st)),
  quit: () => ipcRenderer.invoke('app:quit'),
  onProgress: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('install:progress', handler);
    return () => ipcRenderer.removeListener('install:progress', handler);
  },
});
