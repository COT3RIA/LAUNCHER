'use strict';
const { app, BrowserWindow, ipcMain, shell, Menu, dialog, Tray, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

// Для проверок: отдельная папка данных, чтобы не трогать настоящие настройки
if (process.env.LAUNCHER_USERDATA) app.setPath('userData', process.env.LAUNCHER_USERDATA);

const { loadManifest } = require('./src/manifest');
const { Installer, KitInstaller } = require('./src/installer');
const { vst3Dir, platformKeys } = require('./src/paths');
const { compareVersions } = require('./src/version');
const { t, setLang } = require('./src/i18n');
const { pickLocalized, isMarkdownUrl, loadGuideText } = require('./src/guide');
const { checkUpdate } = require('./src/updater');
const { Settings } = require('./src/settings');

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';
const BG = '#0d0a0b';

function readConfig() {
  let cfg = {};
  try {
    cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
  } catch {
    /* используем значения по умолчанию */
  }
  // Для отладки: LAUNCHER_MANIFEST_URL=путь/к/manifest.json npm start
  if (process.env.LAUNCHER_MANIFEST_URL) cfg.manifestUrl = process.env.LAUNCHER_MANIFEST_URL;
  return { appName: 'COTERIA HUB', manifestUrl: '', ...cfg };
}

const config = readConfig();
const KINDS = ['plugins', 'kits'];
const running = new Map(); // "kind:id" -> AbortController
const installers = {}; // plugins / kits
let settings = null;
let privateHub,analytics;
let current = null; // последний загруженный манифест
let win = null;
let tray = null;
let quitting = false;
let startHidden = isWin && process.argv.includes('--hub-background');

function windowsOptions() {
  const login = app.getLoginItemSettings({path: process.execPath, args:['--hub-background']});
  return {
    autoStart: login.openAtLogin && login.executableWillLaunchAtLogin !== false,
    closeToTray: settings.get('closeToTray') !== false,
    trayAvailable: !!tray && !tray.isDestroyed(),
    packaged: app.isPackaged
  };
}

async function changeWindowsOption(key, enabled) {
  if (!isWin || typeof enabled !== 'boolean') throw new Error('Invalid setting');
  if (key === 'autoStart' && app.isPackaged) {
    app.setLoginItemSettings({openAtLogin: enabled, path: process.execPath, args:['--hub-background']});
  } else if (key === 'closeToTray') {
    const old = settings.get(key);
    try { await settings.set(key, enabled); }
    catch (error) { settings.values[key] = old; throw error; }
  } else throw new Error('Invalid setting');
  return windowsOptions();
}

function showHub() {
  startHidden = false;
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function setTrayLanguage(lang) {
  if (!tray) return;
  const en = lang === 'en';
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: en ? 'Open COTERIA HUB' : 'Открыть COTERIA HUB', click: showHub },
    { type: 'separator' },
    { label: en ? 'Quit' : 'Выйти', click: () => app.quit() },
  ]));
}

function enableWindowsTray() {
  if (!isWin || tray || process.env.LAUNCHER_SHOT) return;
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png'));
    if (icon.isEmpty()) return;
    tray = new Tray(icon.resize({width: 32, height: 32, quality: 'best'}));
    tray.setToolTip('COTERIA HUB');
    tray.on('click', showHub);
    setTrayLanguage('ru');
  } catch (error) {
    if (tray) tray.destroy();
    tray = null;
    console.error('Cannot create tray icon', error);
  }
}

const find = (kind, id) => (current && current[kind] ? current[kind].find((x) => x.id === id) : null);

function checkKind(kind) {
  if (!KINDS.includes(kind)) throw new Error('Unknown item kind');
  return kind;
}

function describe(kind, item) {
  const inst = installers[kind];
  const asset = inst.pickAsset(item);
  const ver = (asset && asset.version) || item.version;
  const rec = inst.getInstalled(item.id);
  let status = 'available';
  if (rec) status = asset && compareVersions(ver, rec.version) > 0 ? 'update' : 'installed';
  else if (!asset) status = 'unsupported';
  return {
    kind,
    id: item.id,
    name: item.name,
    version: ver,
    vendor: item.vendor || '',
    tagline: item.tagline,
    description: item.description,
    changelog: item.changelog || '',
    homepage: item.homepage,
    art: item.art || item.icon || '',
    badge: item.badge,
    guide: Boolean(item.guide),
    size: asset ? asset.size : 0,
    locked: !!item.locked,reward:item.reward,
    status: item.locked ? 'locked' : status,
    installedVersion: rec ? rec.version : null,
  };
}

function createWindow() {
  const opts = {
    width: 1000,
    height: 680,
    minWidth: 820,
    minHeight: 560,
    title: config.appName,
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: BG,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };
  // Своя шапка окна: на Mac системные «светофоры» слева, на Windows системные кнопки справа
  if (isMac) {
    opts.titleBarStyle = 'hidden';
    opts.trafficLightPosition = { x: 16, y: 11 };
  } else if (isWin) {
    opts.frame = false; // свои кнопки окна в шапке (см. .winctl в renderer)
  }
  win = new BrowserWindow(opts);
  enableWindowsTray();
  win.on('close', (event) => {
    if (!tray || quitting || tray.isDestroyed() || settings.get('closeToTray') === false) return;
    event.preventDefault();
    win.hide();
  });
  if (!isMac) Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => {
    if (!startHidden || !tray || tray.isDestroyed()) win.show();
    startHidden = false;
  });
  const sendState = () => {
    if (!win.isDestroyed()) win.webContents.send('win:state', { maximized: win.isMaximized() });
  };
  win.on('maximize', sendState);
  win.on('unmaximize', sendState);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Только для разработки: снимки окна (папка dev/ в сборку не попадает)
  if (process.env.LAUNCHER_SHOT) {
    win.webContents.once('did-finish-load', () => {
      require('./dev/shots')(win, process.env.LAUNCHER_SHOT).catch((e) => {
        console.error(e);
        app.exit(1);
      });
    });
  }
}

function registerIpc() {
  ipcMain.handle('access:command', (_event,op,data) => privateHub.command(op,data));
  const wrap = (fn) => async (...args) => {
    try {
      return { ok: true, ...(await fn(...args)) };
    } catch (err) {
      const cancelled = err && (err.name === 'AbortError' || err.code === 'ABORT_ERR');
      return { ok: false, cancelled, error: cancelled ? t('cancelled') : err.message || String(err) };
    }
  };

  if (isWin) {
    ipcMain.handle('windows:options', wrap(windowsOptions));
    ipcMain.handle('windows:change', wrap((_event, key, enabled) => changeWindowsOption(key, enabled)));
  }

  ipcMain.handle(
    'metrics:change',wrap(async(_event,on)=>{
      const result=analytics.change(on);
      analytics.report(current,installers);
      return result;
    })
  );
  ipcMain.handle(
    'catalog:list',
    wrap(async () => {
      if (!config.manifestUrl) throw new Error(t('noManifestUrl'));
      const { manifest, offline, error } = await loadManifest({
        source: config.manifestUrl,
        cacheFile: path.join(app.getPath('userData'), 'manifest-cache.json'),
      });
      try { await privateHub.extend(manifest); } catch { manifest.warnings.push('Access service unavailable'); }
      current = manifest;
      analytics.report(current,installers);
      return {
        metrics: analytics.enabled(),metricsReady: analytics.ready,
        appName: config.appName,
        version: app.getVersion(),
        vst3Dir: installers.plugins.vst3Dir,
        kitsDir: installers.kits.vst3Dir,
        offline,
        offlineReason: error,
        warnings: manifest.warnings,
        banner: manifest.banner,
        plugins: manifest.plugins.map((p) => describe('plugins', p)),
        kits: manifest.kits.map((k) => describe('kits', k)),
      };
    })
  );

  ipcMain.handle(
    'items:install',
    wrap(async (event, kind, id) => {
      checkKind(kind);
      const item = find(kind, id);
      if (!item) throw new Error(t('pluginNotFound'));
      if (item.locked) throw Error('Access denied');
      const key = `${kind}:${id}`;
      if (running.has(key)) throw new Error(t('alreadyRunning'));
      const ctrl = new AbortController();
      running.set(key, ctrl);
      let downloaded=false;
      try {
        await installers[kind].install(item, {
          signal: ctrl.signal,
          onProgress: (p) => {
            if(p.phase==='extract') downloaded=true;
            event.sender.send('install:progress', { kind,id,...p });
          },
        });
      } finally {
        running.delete(key);
        analytics.report(current,installers,downloaded && !('locked' in item) ? key : null);
      }
      return {};
    })
  );

  ipcMain.handle(
    'items:uninstall',
    wrap(async (_event, kind, id) => {
      checkKind(kind);
      if (running.has(`${kind}:${id}`)) throw new Error(t('waitInstall'));
      const res = await installers[kind].uninstall(id);
      analytics.report(current,installers);
      if (res && res.manual) {
        // деинсталлятор неизвестен: открываем системный список приложений
        if (process.platform === 'win32') shell.openExternal('ms-settings:appsfeatures').catch(() => {});
        return { manual: true };
      }
      return {};
    })
  );

  ipcMain.handle(
    'items:cancel',
    wrap(async (_event, kind, id) => {
      const ctrl = running.get(`${checkKind(kind)}:${id}`);
      if (ctrl) ctrl.abort();
      return {};
    })
  );

  ipcMain.handle(
    'items:reveal',
    wrap(async (_event, kind, id) => {
      checkKind(kind);
      const rec = installers[kind].getInstalled(id);
      if (!rec) throw new Error(t('notInstalled'));
      if (kind === 'kits') {
        const err = await shell.openPath(rec.files[0]);
        if (err) throw new Error(err);
      } else {
        shell.showItemInFolder(rec.bundle || rec.files[0]);
      }
      return {};
    })
  );

  ipcMain.handle(
    'app:openFolder',
    wrap(async (_event, which) => {
      const dir = which === 'kits' ? installers.kits.vst3Dir : installers.plugins.vst3Dir;
      await fs.promises.mkdir(dir, { recursive: true });
      const err = await shell.openPath(dir);
      if (err) throw new Error(err);
      return {};
    })
  );

  ipcMain.handle(
    'app:selectKitsDir',
    wrap(async () => {
      const res = await dialog.showOpenDialog(win, {
        defaultPath: installers.kits.vst3Dir,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (res.canceled || !res.filePaths[0]) return { changed: false, kitsDir: installers.kits.vst3Dir };
      await settings.set('kitsDir', res.filePaths[0]);
      installers.kits.setRoot(res.filePaths[0]);
      return { changed: true, kitsDir: installers.kits.vst3Dir };
    })
  );

  ipcMain.handle(
    'app:openLink',
    wrap(async (_event, url) => {
      if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error(t('httpsOnly'));
      await shell.openExternal(url);
      return {};
    })
  );

  // Свои кнопки окна (Windows)
  const winOf = (e) => BrowserWindow.fromWebContents(e.sender);
  ipcMain.handle('win:minimize', (e) => winOf(e)?.minimize());
  ipcMain.handle('win:toggleMaximize', (e) => {
    const w = winOf(e);
    if (w) (w.isMaximized() ? w.unmaximize() : w.maximize());
  });
  ipcMain.handle('win:close', (e) => winOf(e)?.close());
  ipcMain.handle('win:isMaximized', (e) => Boolean(winOf(e)?.isMaximized()));

  // Обновление самого лаунчера
  let updateInfo = null;
  ipcMain.handle(
    'app:checkUpdate',
    wrap(async () => {
      try {
        updateInfo = await checkUpdate({ repo: config.updateRepo, current: app.getVersion() });
      } catch {
        updateInfo = null; // нет сети или лимит GitHub: молча пропускаем
      }
      return updateInfo ? { version: updateInfo.version, page: updateInfo.page, notes: updateInfo.notes, size: updateInfo.size } : null;
    })
  );

  ipcMain.handle(
    'app:applyUpdate',
    wrap(async (event) => {
      if (!updateInfo) throw new Error(t('pluginNotFound'));
      const dir = path.join(app.getPath('temp'), 'coteria-hub', 'update');
      await fs.promises.rm(dir, { recursive: true, force: true });
      await fs.promises.mkdir(dir, { recursive: true });
      const file = path.join(dir, decodeURIComponent(path.basename(new URL(updateInfo.url).pathname)));
      await installers.plugins.download(
        { url: updateInfo.url, sha256: updateInfo.sha256, size: updateInfo.size },
        file,
        (p) => event.sender.send('install:progress', { kind: 'app', id: 'update', ...p })
      );
      if (process.platform === 'linux') {
        shell.showItemInFolder(file);
        return { quit: false };
      }
      const err = await shell.openPath(file);
      if (err) throw new Error(err);
      // На Windows установщик не может заменить работающее приложение
      if (process.platform === 'win32') setTimeout(() => app.quit(), 800);
      return { quit: process.platform === 'win32' };
    })
  );

  ipcMain.handle(
    'app:setLang',
    wrap(async (_event, lang) => {
      setLang(lang);
      setTrayLanguage(lang);
      return {};
    })
  );

  ipcMain.handle(
    'app:quit',
    wrap(async () => {
      app.quit();
      return {};
    })
  );

  ipcMain.handle(
    'guide:open',
    wrap(async (_event, kind, id, lang) => {
      checkKind(kind);
      const item = find(kind, id);
      if (!item) throw new Error(t('pluginNotFound'));
      const url = pickLocalized(item.guide, lang === 'en' ? 'en' : 'ru');
      if (!url) throw new Error(t('noGuide'));
      if (isMarkdownUrl(url)) return { kind: 'markdown', url, text: await loadGuideText(url) };
      if (!/^https:\/\//i.test(url)) throw new Error(t('httpsOnly'));
      await shell.openExternal(url);
      return { kind: 'external', url };
    })
  );
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showHub);
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => {
    if (tray && !tray.isDestroyed()) tray.destroy();
    tray = null;
  });

  app.whenReady().then(async () => {
    const dataDir = app.getPath('userData');
    analytics = require('./src/metrics').metrics(config.accessUrl,dataDir,app.getVersion());
    privateHub = require('./src/access').access(config,dataDir,require('electron').safeStorage,shell);
    const tmpDir = path.join(app.getPath('temp'), 'coteria-hub');
    settings = await new Settings(path.join(dataDir, 'settings.json')).load();

    installers.plugins = new Installer({
      vst3Dir: process.env.LAUNCHER_VST3_DIR || vst3Dir(),
      dataDir,
      tmpDir,
      platformKeys: platformKeys(),
      setup: require('./src/setup'),
    });
    installers.kits = new KitInstaller({
      kitsDir:
        process.env.LAUNCHER_KITS_DIR ||
        settings.get('kitsDir') ||
        path.join(app.getPath('documents'), 'COTERIA HUB', 'Kits'),
      dataDir,
      tmpDir,
    });
    await installers.plugins.init();
    await installers.kits.init();

    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    for (const ctrl of running.values()) ctrl.abort();
    if (!isMac) app.quit();
  });
}
