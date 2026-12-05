'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { extractZip } = require('./zip');
const { isSecureUrl } = require('./manifest');

const exists = (p) => fsp.access(p).then(() => true, () => false);
const rmrf = (p) => fsp.rm(p, { recursive: true, force: true });

function wrapFsError(err) {
  if (['EBUSY', 'EPERM', 'EACCES'].includes(err && err.code)) {
    const e = new Error('Не удалось записать файлы плагина. Закройте DAW (плагин может быть загружен) и повторите.');
    e.code = err.code;
    return e;
  }
  if (err && err.code === 'ENOSPC') return new Error('Недостаточно места на диске');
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
  constructor({ vst3Dir, dataDir, tmpDir, platformKeys, fetchImpl = globalThis.fetch }) {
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

  /** Запись об установке, если файлы плагина всё ещё на месте. */
  getInstalled(id) {
    const rec = this.state[id];
    if (!rec || !Array.isArray(rec.files) || !rec.files.length) return null;
    // Синхронная проверка нужна для быстрого построения списка
    return rec.files.every((f) => fs.existsSync(f)) ? rec : null;
  }

  /** Удаляет только .vst3 внутри нашей папки: защита от испорченного installed.json. */
  async safeRemove(file) {
    const full = path.resolve(file);
    const inside = full.startsWith(this.vst3Dir + path.sep);
    if (!inside || !full.toLowerCase().endsWith('.vst3')) {
      throw new Error(`Отказ удалять путь вне папки VST3: ${file}`);
    }
    try {
      await rmrf(full);
    } catch (err) {
      throw wrapFsError(err);
    }
  }

  async download(asset, file, onProgress, signal) {
    if (!isSecureUrl(asset.url)) throw new Error('Небезопасный адрес загрузки');
    const res = await this.fetch(asset.url, { signal, redirect: 'follow' });
    if (!res.ok) throw new Error(`Сервер вернул ${res.status} при загрузке`);
    if (!res.body) throw new Error('Пустой ответ сервера');

    const total = Number(res.headers.get('content-length')) || asset.size || 0;
    const hash = crypto.createHash('sha256');
    let received = 0;
    let lastTick = 0;
    const body = Readable.fromWeb(res.body);
    body.on('data', (chunk) => {
      hash.update(chunk);
      received += chunk.length;
      const now = Date.now();
      if (now - lastTick > 80) {
        lastTick = now;
        onProgress({ phase: 'download', received, total });
      }
    });
    await pipeline(body, fs.createWriteStream(file), { signal });
    onProgress({ phase: 'download', received, total: total || received });

    onProgress({ phase: 'verify' });
    if (hash.digest('hex') !== asset.sha256) {
      throw new Error('Контрольная сумма не совпала: файл повреждён или подменён. Установка отменена.');
    }
  }

  async install(plugin, { onProgress = () => {}, signal } = {}) {
    const asset = this.pickAsset(plugin);
    if (!asset) throw new Error('Для вашей системы нет сборки этого плагина');

    await fsp.mkdir(this.tmpDir, { recursive: true });
    const work = await fsp.mkdtemp(path.join(this.tmpDir, `${plugin.id}-`));
    try {
      const zipPath = path.join(work, 'plugin.zip');
      await this.download(asset, zipPath, onProgress, signal);

      onProgress({ phase: 'extract' });
      const unpacked = path.join(work, 'unpacked');
      await extractZip(zipPath, unpacked);
      const bundles = await findBundles(unpacked);
      if (!bundles.length) throw new Error('В архиве нет файлов .vst3');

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

  async uninstall(id) {
    const rec = this.state[id];
    if (!rec) return;
    for (const f of rec.files || []) await this.safeRemove(f);
    delete this.state[id];
    await this.save();
  }
}

module.exports = { Installer, findBundles };
