'use strict';
const { t } = require('./i18n');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { scanBundle, windowsRoots } = require('./scan');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { extractZip } = require('./zip');
const { isSecureUrl } = require('./manifest');
const { compareVersions } = require('./version');

const exists = (p) => fsp.access(p).then(() => true, () => false);
const rmrf = (p) => fsp.rm(p, { recursive: true, force: true });

function wrapFsError(err) {
  if (['EBUSY', 'EPERM', 'EACCES'].includes(err && err.code)) {
    const e = new Error(t('fsBusy'));
    e.code = err.code;
    return e;
  }
  if (err && err.code === 'ENOSPC') return new Error(t('noSpace'));
  return err;
}

/** Ищет *.vst3 в распакованном архиве (на глубину до 3 папок), внутрь самих бандлов не заходит. */
async function findBundles(dir, depth = 3) {
  const found = [];
  for (const ent of await fsp.readdir(dir, { withFileTypes: true })) {
    if (ent.name === '__MACOSX') continue;
    const full = path.join(dir, ent.name);
    if (ent.name.toLowerCase().endsWith('.vst3')) found.push(full);
    else if (ent.isDirectory() && depth > 0) found.push(...(await findBundles(full, depth - 1)));
  }
  return found;
}

class Installer {
  /**
   * @param {object} o
   * @param {string} o.vst3Dir      куда ставить плагины
   * @param {string} o.dataDir      где хранить installed.json
   * @param {string} o.tmpDir       рабочая папка для загрузок
   * @param {string[]} o.platformKeys  ключи платформы для текущей ОС
   */
  constructor({ vst3Dir, dataDir, tmpDir, platformKeys, fetchImpl = globalThis.fetch, setup = {} }) {
    this.setup = {
      run: async () => 0,
      receiptVersion: async () => null,
      runUninstaller: async () => 404,
      removePaths: async () => 0,
      expandPath: (x) => x,
      ...setup,
    };
    this.vst3Dir = path.resolve(vst3Dir);
    this.dataDir = dataDir;
    this.tmpDir = tmpDir;
    this.platformKeys = platformKeys;
    this.fetch = fetchImpl;
    this.stateFile = path.join(dataDir, 'installed.json');
    this.state = {};
  }

  async init() {
    await fsp.mkdir(this.dataDir, { recursive: true });
    await fsp.mkdir(this.tmpDir, { recursive: true });
    try {
      this.state = JSON.parse(await fsp.readFile(this.stateFile, 'utf8'));
    } catch {
      this.state = {};
    }
  }

  async save() {
    const tmp = `${this.stateFile}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(this.state, null, 2));
    await fsp.rename(tmp, this.stateFile);
  }

  pickAsset(plugin) {
    for (const key of this.platformKeys) if (plugin.platforms[key]) return plugin.platforms[key];
    return null;
  }

  scan(id) {
    if (!this.platformKeys.includes('win')) return undefined;
    if (this.setup.scanRoots) return scanBundle(id, this.setup.scanRoots);
    if (process.platform === 'win32') return scanBundle(id, windowsRoots(this.vst3Dir, id));
  }

  /** Запись об установке, если файлы плагина всё ещё на месте. */
  getInstalled(id) {
    const disk = this.scan(id);
    if (disk !== undefined) return disk;
    const rec = this.state[id];
    if (!rec || !Array.isArray(rec.files) || !rec.files.length) return null;
    // Синхронная проверка нужна для быстрого построения списка
    if (rec.installer) {
      // установщик сам кладёт плагин в систему: если известно куда, проверяем, что он на месте
      const d = (rec.detect || []).map((x) => this.setup.expandPath(x));
      if (d.length && !d.some((x) => fs.existsSync(x))) return null;
      return rec;
    }
    return rec.files.every((f) => fs.existsSync(f)) ? rec : null;
  }

  /** Удаляет только .vst3 внутри нашей папки: защита от испорченного installed.json. */
  async safeRemove(file) {
    if (this.isInstallerFile(file)) return this.removeInstallerFile(file);
    const full = path.resolve(file);
    const inside = full.startsWith(this.vst3Dir + path.sep);
    if (!inside || !full.toLowerCase().endsWith('.vst3')) {
      throw new Error(t('refuseDelete', { file }));
    }
    try {
      await rmrf(full);
    } catch (err) {
      throw wrapFsError(err);
    }
  }

  get installersDir() {
    return path.join(this.dataDir, 'installers');
  }

  isInstallerFile(file) {
    return path.resolve(file).startsWith(this.installersDir + path.sep);
  }

  /** Установщик из архива лежит в нашей папке; удаляем только её содержимое. */
  async removeInstallerFile(file) {
    const full = path.resolve(file);
    await rmrf(path.dirname(full)).catch((err) => {
      throw wrapFsError(err);
    });
  }

  /** Ищет в распакованном архиве установщик: .exe (Windows) или .pkg / .dmg (macOS). */
  async findInstaller(dir, depth = 3) {
    const want = process.platform === 'darwin' ? ['.pkg', '.dmg'] : ['.exe', '.msi'];
    for (const ent of await fsp.readdir(dir, { withFileTypes: true })) {
      if (ent.name === '__MACOSX') continue;
      const full = path.join(dir, ent.name);
      if (ent.isFile() && want.includes(path.extname(ent.name).toLowerCase())) return full;
    }
    for (const ent of await fsp.readdir(dir, { withFileTypes: true })) {
      if (ent.isDirectory() && ent.name !== '__MACOSX' && depth > 0) {
        const f = await this.findInstaller(path.join(dir, ent.name), depth - 1);
        if (f) return f;
      }
    }
    return null;
  }

  async installFromInstaller(plugin, asset, unpacked, onProgress) {
    const exe = await this.findInstaller(unpacked);
    if (!exe) throw new Error(t('noInstaller'));
    const before = this.scan(plugin.id);
    if (before !== undefined) {
      // The unpacked installer remains available until the entire setup process exits.
      onProgress({ phase: 'setup' });
      const code = await this.setup.run(exe);
      const after = this.scan(plugin.id);
      if (code !== 0 || !after) throw new Error(t('setupFailed'));
      if (compareVersions(after.version, plugin.version) < 0) throw new Error(t('setupIncomplete'));
      if (before && before.fingerprint === after.fingerprint) throw new Error(t('setupUnchanged'));
      // Installation status comes from the actual bundle, never a cached setup executable.
      return;
    }
    if (asset.protectedAsset) {
      onProgress({phase:'setup'});
      if (await this.setup.run(exe) !== 0) throw new Error(t('setupFailed'));
      const dir = path.join(this.installersDir,plugin.id);
      await fsp.mkdir(dir,{recursive:true});
      const marker=path.join(dir,'installed.json');
      await fsp.writeFile(marker,JSON.stringify({version:plugin.version}));
      this.state[plugin.id]={version:plugin.version,files:[marker],installer:true,detect:[],name:plugin.name,vendor:plugin.vendor||'',installedAt:new Date().toISOString()};
      await this.save();
      return;
    }
    const keep = path.join(this.installersDir, plugin.id);
    await rmrf(keep);
    await fsp.mkdir(keep, { recursive: true });
    const target = path.join(keep, path.basename(exe));
    await fsp.copyFile(exe, target);
    await fsp.chmod(target, 0o755).catch(() => {});

    onProgress({ phase: 'setup' });
    const code = await this.setup.run(target);
    if (code !== 0) {
      await rmrf(keep).catch(() => {});
      throw new Error(t('setupFailed'));
    }
    if (asset.receipt) {
      const v = await this.setup.receiptVersion(asset.receipt);
      if (v !== null && compareVersions(v, plugin.version) < 0) {
        await rmrf(keep).catch(() => {});
        throw new Error(t('setupIncomplete'));
      }
    }
    const prev = this.state[plugin.id];
    if (prev && Array.isArray(prev.files)) {
      for (const f of prev.files) if (f !== target) await this.safeRemove(f).catch(() => {});
    }
    this.state[plugin.id] = {
      version: plugin.version,
      files: [target],
      installer: true,
      detect: asset.detect || [],
      name: plugin.name,
      vendor: plugin.vendor || '',
      installedAt: new Date().toISOString(),
    };
    await this.save();
  }

  /** Скачивание с тремя попытками: обрывы связи и битые загрузки случаются, особенно при долгих загрузках с GitHub. */
  async download(asset, file, onProgress, signal) {
    const attempts = this.downloadAttempts || 3;
    let last;
    for (let i = 1; i <= attempts; i++) {
      try {
        return await this.downloadOnce(asset, file, onProgress, signal);
      } catch (err) {
        if (signal && signal.aborted) throw err;
        if (err && (err.name === 'AbortError' || err.code === 'ABORT_ERR')) throw err;
        const msg = String((err && err.message) || err);
        const transient = err && (err.retryable || /fetch failed|terminated|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket|aborted/i.test(msg + ' ' + (err.cause && err.cause.code || '')));
        last = transient && !err.retryable ? new Error(t('network')) : err;
        if (!transient || i === attempts) throw last;
        onProgress({ phase: 'download', received: 0, total: 0 });
        await new Promise((r) => setTimeout(r, this.retryDelayMs === undefined ? 1500 * i : this.retryDelayMs));
      }
    }
    throw last;
  }

  async downloadOnce(asset, file, onProgress, signal) {
    if (!isSecureUrl(asset.url)) throw new Error(t('unsafeUrl'));
    const res = await this.fetch(asset.url, { signal, redirect: 'follow' });
    if (!res.ok) {
      const e = new Error(t('downloadStatus', { status: res.status }));
      e.retryable = res.status >= 500 || res.status === 429;
      throw e;
    }
    if (!res.body) throw new Error(t('emptyResponse'));

    const total = Number(res.headers.get('content-length')) || asset.size || 0;
    let received = 0;
    let lastTick = 0;
    // Считаем прогресс в Transform, а не слушателем 'data': второй потребитель потока мог
    // «съедать» куски раньше, чем они попадали в файл (тогда хеш сходился, а файл был битым).
    const counter = new Transform({
      transform(chunk, _enc, cb) {
        received += chunk.length;
        const now = Date.now();
        if (now - lastTick > 80) {
          lastTick = now;
          onProgress({ phase: 'download', received, total });
        }
        cb(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(res.body), counter, fs.createWriteStream(file), { signal });
    onProgress({ phase: 'download', received, total: total || received });

    // Контрольную сумму считаем по файлу на диске, а не по пришедшим данным: проверяется то, что реально записано.
    onProgress({ phase: 'verify' });
    const hash = crypto.createHash('sha256');
    await pipeline(fs.createReadStream(file), hash, { signal });
    if (asset.sha256 && hash.digest('hex') !== asset.sha256) {
      await fsp.rm(file, { force: true }).catch(() => {});
      const e = new Error(t('checksum'));
      e.retryable = true;
      throw e;
    }
  }

  /** Версия сборки для этой системы: у Windows и Mac она может отличаться. */
  effectiveVersion(plugin) {
    const a = this.pickAsset(plugin);
    return (a && a.version) || plugin.version;
  }

  async install(plugin, { onProgress = () => {}, signal } = {}) {
    const asset = this.pickAsset(plugin);
    if (!asset) throw new Error(t('noBuild'));
    plugin = { ...plugin, version: asset.version || plugin.version };

    await fsp.mkdir(this.tmpDir, { recursive: true });
    const work = await fsp.mkdtemp(path.join(this.tmpDir, `${plugin.id}-`));
    try {
      const zipPath = path.join(work, 'plugin.zip');
      await this.download(asset, zipPath, onProgress, signal);
      if (asset.protectedAsset) await asset.unlock(zipPath,signal);

      onProgress({ phase: 'extract' });
      const unpacked = path.join(work, 'unpacked');
      await extractZip(zipPath, unpacked);
      if (asset.run === 'installer') return await this.installFromInstaller(plugin, asset, unpacked, onProgress);
      const bundles = await findBundles(unpacked);
      if (!bundles.length) throw new Error(t('noVst3'));

      onProgress({ phase: 'install' });
      await fsp.mkdir(this.vst3Dir, { recursive: true });
      const placed = [];
      const backups = [];
      try {
        for (const bundle of bundles) {
          const target = path.join(this.vst3Dir, path.basename(bundle));
          if (await exists(target)) {
            const bak = `${target}.old-${Date.now()}`;
            await fsp.rename(target, bak);
            backups.push([target, bak]);
          }
          await fsp.cp(bundle, target, { recursive: true, verbatimSymlinks: true });
          placed.push(target);
        }
      } catch (err) {
        for (const t of placed) await rmrf(t).catch(() => {});
        for (const [t, bak] of backups) await fsp.rename(bak, t).catch(() => {});
        throw wrapFsError(err);
      }
      for (const [, bak] of backups) await rmrf(bak).catch(() => {});

      // Файлы прошлой версии, которых нет в новой, удаляем
      const prev = this.state[plugin.id];
      if (prev && Array.isArray(prev.files)) {
        for (const f of prev.files) if (!placed.includes(f)) await this.safeRemove(f).catch(() => {});
      }

      this.state[plugin.id] = { version: plugin.version, files: placed, installedAt: new Date().toISOString() };
      await this.save();
    } finally {
      await rmrf(work).catch(() => {});
    }
  }

  /** Удаление плагина, поставленного собственным установщиком. */
  async uninstallInstaller(id, rec) {
    const detect = (rec.detect || []).map((x) => this.setup.expandPath(x)).filter((x) => fs.existsSync(x));
    let code;
    if (rec.detect && rec.detect.length) code = detect.length ? await this.setup.removePaths(detect) : 0;
    else code = await this.setup.runUninstaller(rec.name || id, rec.vendor);
    if (code === 404) {
      // Деинсталлятор не найден: плагин нужно убрать средствами системы. Карточку не оставляем «застрявшей»: забываем запись.
      for (const f of rec.files || []) await this.removeInstallerFile(f).catch(() => {});
      delete this.state[id];
      await this.save();
      return { manual: true };
    }
    if (code !== 0) throw new Error(t('uninstallFailed'));
    for (const f of rec.files || []) await this.removeInstallerFile(f).catch(() => {});
    delete this.state[id];
    await this.save();
    return {};
  }

  async uninstall(id) {
    const disk = this.scan(id);
    const rec = disk === undefined ? this.state[id] : disk;
    if (!rec) return;
    if (rec.installer) return this.uninstallInstaller(id, rec);
    for (const f of rec.files || []) await this.safeRemove(f);
    delete this.state[id];
    await this.save();
  }
}


const MARKER = '.coteria-kit.json';

/** Имя папки для кита: без запрещённых в Windows символов. */
function safeFolderName(name) {
  const clean = String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').trim().slice(0, 80);
  return clean || 'kit';
}

/**
 * Киты (драм-киты, сэмпл-паки): один zip на всех, распаковывается в папку китов пользователя.
 * Каждый кит лежит в своей подпапке; внутри остаётся служебный файл-метка, по нему лаунчер
 * убеждается, что удаляет именно свою папку.
 */
class KitInstaller extends Installer {
  constructor({ kitsDir, dataDir, tmpDir, fetchImpl }) {
    super({ vst3Dir: kitsDir, dataDir, tmpDir, platformKeys: [], fetchImpl });
    this.stateFile = path.join(dataDir, 'installed-kits.json');
  }

  setRoot(dir) {
    this.vst3Dir = path.resolve(dir);
  }

  pickAsset(kit) {
    return kit.asset || null;
  }

  async safeRemove(file) {
    const full = path.resolve(file);
    if (full === path.parse(full).root || !(await exists(path.join(full, MARKER)))) {
      throw new Error(t('refuseDelete', { file }));
    }
    try {
      await rmrf(full);
    } catch (err) {
      throw wrapFsError(err);
    }
  }

  async install(kit, { onProgress = () => {}, signal } = {}) {
    const asset = this.pickAsset(kit);
    if (!asset) throw new Error(t('noBuild'));

    await fsp.mkdir(this.tmpDir, { recursive: true });
    const work = await fsp.mkdtemp(path.join(this.tmpDir, `${kit.id}-`));
    try {
      const zipPath = path.join(work, 'kit.zip');
      await this.download(asset, zipPath, onProgress, signal);
      if (asset.protectedAsset) await asset.unlock(zipPath,signal);

      onProgress({ phase: 'extract' });
      const unpacked = path.join(work, 'unpacked');
      await extractZip(zipPath, unpacked);
      // Если в архиве одна общая папка, берём её содержимое
      let content = unpacked;
      const top = (await fsp.readdir(unpacked, { withFileTypes: true })).filter((e) => e.name !== '__MACOSX');
      if (top.length === 1 && top[0].isDirectory()) content = path.join(unpacked, top[0].name);
      if (!(await fsp.readdir(content)).length) throw new Error(t('emptyKit'));

      onProgress({ phase: 'install' });
      await fsp.mkdir(this.vst3Dir, { recursive: true });
      const target = path.join(this.vst3Dir, safeFolderName(kit.folder || kit.name));
      let backup = null;
      if (await exists(target)) {
        if (!(await exists(path.join(target, MARKER)))) throw new Error(t('folderTaken', { folder: target }));
        backup = `${target}.old-${Date.now()}`;
        await fsp.rename(target, backup);
      }
      try {
        await fsp.cp(content, target, { recursive: true, verbatimSymlinks: true });
        await fsp.writeFile(path.join(target, MARKER), JSON.stringify({ id: kit.id, version: kit.version }));
      } catch (err) {
        await rmrf(target).catch(() => {});
        if (backup) await fsp.rename(backup, target).catch(() => {});
        throw wrapFsError(err);
      }
      if (backup) await rmrf(backup).catch(() => {});

      this.state[kit.id] = { version: kit.version, files: [target], installedAt: new Date().toISOString() };
      await this.save();
    } finally {
      await rmrf(work).catch(() => {});
    }
  }
}

module.exports = { Installer, KitInstaller, findBundles, safeFolderName };
