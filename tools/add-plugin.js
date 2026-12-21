#!/usr/bin/env node
'use strict';
/**
 * Добавляет или обновляет плагин в manifest.json: считает sha256 и размер архива.
 *
 * node tools/add-plugin.js --manifest manifest.json --id coteria --name Coteria \
 *   --version 1.0.1 --platform win --file ./Coteria-win.zip \
 *   --url https://github.com/USER/REPO/releases/download/coteria-1.0.1/Coteria-win.zip \
 *   [--vendor "Имя"] [--homepage https://...] [--icon https://...png]
 *   [--description-ru "..."] [--description-en "..."] [--changelog-ru "..."] [--changelog-en "..."]
 *   [--guide-ru https://.../guide-ru.md] [--guide-en https://.../guide-en.md]
 *
 * Платформы: win, mac, mac-arm64, mac-x64, linux. Команду запускают по разу на каждую платформу.
 */
const fs = require('fs');
const crypto = require('crypto');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) throw new Error(`Неожиданный аргумент: ${argv[i]}`);
    const key = argv[i].slice(2);
    const val = argv[i + 1];
    if (val === undefined || val.startsWith('--')) throw new Error(`Для --${key} не указано значение`);
    out[key] = val;
    i++;
  }
  return out;
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', (c) => hash.update(c)).on('error', reject).on('end', () => resolve(hash.digest('hex')));
  });
}

(async () => {
  const a = parseArgs(process.argv.slice(2));
  for (const req of ['id', 'name', 'version', 'platform', 'file', 'url']) {
    if (!a[req]) throw new Error(`Обязательный параметр --${req} не указан`);
  }
  if (!/^(win|mac|mac-arm64|mac-x64|linux)$/.test(a.platform)) throw new Error('--platform: win, mac, mac-arm64, mac-x64 или linux');
  if (!/^https:\/\//.test(a.url)) throw new Error('--url должен начинаться с https://');

  const manifestPath = a.manifest || 'manifest.json';
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : { schemaVersion: 1, plugins: [] };

  let plugin = manifest.plugins.find((p) => p.id === a.id);
  if (!plugin) {
    plugin = { id: a.id, name: a.name, version: a.version, platforms: {} };
    manifest.plugins.push(plugin);
  }
  // Новая версия: старые сборки других платформ больше не актуальны
  if (plugin.version !== a.version) plugin.platforms = {};
  plugin.name = a.name;
  plugin.version = a.version;
  for (const k of ['vendor', 'homepage', 'icon']) if (a[k]) plugin[k] = a[k];
  // Текстовые поля можно задать одной строкой (--description) или по языкам (--description-ru, --description-en)
  for (const k of ['description', 'changelog', 'guide']) {
    if (a[k]) plugin[k] = a[k];
    const loc = {};
    if (a[`${k}-ru`]) loc.ru = a[`${k}-ru`];
    if (a[`${k}-en`]) loc.en = a[`${k}-en`];
    if (Object.keys(loc).length) plugin[k] = { ...(plugin[k] && typeof plugin[k] === 'object' ? plugin[k] : {}), ...loc };
  }

  plugin.platforms[a.platform] = {
    url: a.url,
    sha256: await sha256File(a.file),
    size: fs.statSync(a.file).size,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`${a.id} ${a.version} [${a.platform}] → ${manifestPath}`);
  console.log(`sha256: ${plugin.platforms[a.platform].sha256}`);
})().catch((e) => {
  console.error(`Ошибка: ${e.message}`);
  process.exit(1);
});
