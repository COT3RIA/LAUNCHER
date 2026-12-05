'use strict';
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { loadManifest } = require('./src/manifest');
const { Installer } = require('./src/installer');
const { vst3Dir, platformKeys } = require('./src/paths');
const { compareVersions } = require('./src/version');

function readConfig() {
  let cfg = {};
  try {
    cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
  } catch {
    /* используем значения по умолчанию */
  }
  // Для отладки: LAUNCHER_MANIFEST_URL=путь/к/manifest.json npm start
  if (process.env.LAUNCHER_MANIFEST_URL) cfg.manifestUrl = process.env.LAUNCHER_MANIFEST_URL;
  return { appName: 'Plugin Launcher', manifestUrl: '', ...cfg };
}

const config = readConfig();
const running = new Map(); // id -> AbortController
let installer = null;
let current = null; // последний загруженный манифест
let win = null;

function describe(plugin) {
  const asset = installer.pickAsset(plugin);
  const rec = installer.getInstalled(plugin.id);
  let status = 'available';
  if (rec) status = asset && compareVersions(plugin.version, rec.version) > 0 ? 'update' : 'installed';
  else if (!asset) status = 'unsupported';
  return {
    id: plugin.id,
    name: plugin.name,
    version: plugin.version,
    vendor: plugin.vendor,
    description: plugin.description,
    changelog: plugin.changelog,
    homepage: plugin.homepage,
    icon: plugin.icon,
    size: asset ? asset.size : 0,
    status,
    installedVersion: rec ? rec.version : null,
  };
}

function createWindow() {
  win = new BrowserWindow({
    width: 900,
    height: 680,
    minWidth: 640,
    minHeight: 480,
    title: config.appName,
    backgroundColor: '#0f1114',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function registerIpc() {
  const wrap = (fn) => async (...args) => {
    try {
      return { ok: true, ...(await fn(...args)) };
    } catch (err) {
      const cancelled = err && (err.name === 'AbortError' || err.code === 'ABORT_ERR');
      return { ok: false, cancelled, error: cancelled ? 'Установка отменена' : err.message || String(err) };
    }
  };

  ipcMain.handle(
    'plugins:list',
    wrap(async () => {
      if (!config.manifestUrl) throw new Error('В config.json не указан manifestUrl');
      const { manifest, offline, error } = await loadManifest({
        source: config.manifestUrl,
        cacheFile: path.join(app.getPath('userData'), 'manifest-cache.json'),
      });
      current = manifest;
      return {
        appName: config.appName,
        vst3Dir: installer.vst3Dir,
        offline,
        offlineReason: error,
        warnings: manifest.warnings,
        plugins: manifest.plugins.map(describe),
      };
    })
  );

  ipcMain.handle(
    'plugins:install',
    wrap(async (event, id) => {
      const plugin = current && current.plugins.find((p) => p.id === id);
      if (!plugin) throw new Error('Плагин не найден в каталоге. Обновите список.');
      if (running.has(id)) throw new Error('Установка уже идёт');
      const ctrl = new AbortController();
      running.set(id, ctrl);
      try {
        await installer.install(plugin, {
          signal: ctrl.signal,
          onProgress: (p) => event.sender.send('install:progress', { id, ...p }),
        });
      } finally {
        running.delete(id);
      }
      return { plugin: describe(plugin) };
    })
  );

  ipcMain.handle(
    'plugins:uninstall',
    wrap(async (_event, id) => {
      if (running.has(id)) throw new Error('Дождитесь окончания установки');
      await installer.uninstall(id);
      const plugin = current && current.plugins.find((p) => p.id === id);
      return { plugin: plugin ? describe(plugin) : null };
    })
  );

  ipcMain.handle(
    'plugins:cancel',
    wrap(async (_event, id) => {
      const ctrl = running.get(id);
      if (ctrl) ctrl.abort();
      return {};
    })
  );

  ipcMain.handle(
    'app:openFolder',
    wrap(async () => {
      await fs.promises.mkdir(installer.vst3Dir, { recursive: true });
      const err = await shell.openPath(installer.vst3Dir);
      if (err) throw new Error(err);
      return {};
    })
  );

  ipcMain.handle(
    'app:openLink',
    wrap(async (_event, url) => {
      if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('Разрешены только https-ссылки');
      await shell.openExternal(url);
      return {};
    })
  );
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    installer = new Installer({
      vst3Dir: vst3Dir(),
      dataDir: app.getPath('userData'),
      tmpDir: path.join(app.getPath('temp'), 'plugin-launcher'),
      platformKeys: platformKeys(),
    });
    await installer.init();
    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    for (const ctrl of running.values()) ctrl.abort();
    if (process.platform !== 'darwin') app.quit();
  });
}
