'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const { makeZip } = require('./helpers');
const { KitInstaller, safeFolderName } = require('../src/installer');
const { normalizeManifest } = require('../src/manifest');
const { Settings } = require('../src/settings');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kit-test-'));

test('manifest: киты, баннер, подписи и обложки', () => {
  const ok = { url: 'https://e.com/k.zip', sha256: 'c'.repeat(64) };
  const m = normalizeManifest({
    kits: [
      { id: 'drill', name: 'Drill Gods', tagline: { ru: 'Драм-кит', en: 'Drum Kit' }, cover: 'https://e.com/c.png', badge: 'NEW', ...ok },
      { id: 'nohash', name: 'X', url: 'https://e.com/k.zip' },
      { id: 'drill', name: 'dup', ...ok },
    ],
    banner: { id: 'b1', title: { ru: 'Новый *пак*', en: 'New *pack*' }, url: 'https://e.com', image: 'javascript:1' },
  });
  assert.equal(m.plugins.length, 0);
  assert.equal(m.kits.length, 1);
  assert.deepEqual(m.kits[0].tagline, { ru: 'Драм-кит', en: 'Drum Kit' });
  assert.equal(m.kits[0].art, 'https://e.com/c.png');
  assert.equal(m.kits[0].version, '1.0');
  assert.equal(m.kits[0].asset.sha256, 'c'.repeat(64));
  assert.equal(m.banner.id, 'b1');
  assert.equal(m.banner.image, '');
  assert.equal(normalizeManifest({ plugins: [] }).banner, null);
  assert.throws(() => normalizeManifest({ banner: {} }), /plugins/);
});

test('safeFolderName', () => {
  assert.equal(safeFolderName('Drill: Gods?'), 'Drill_ Gods_');
  assert.equal(safeFolderName('...'), 'kit');
  assert.equal(safeFolderName('Кит «Тёмный»'), 'Кит «Тёмный»');
});

test('settings: сохраняются между запусками', async () => {
  const file = path.join(tmp(), 's.json');
  const a = await new Settings(file, { x: 1 }).load();
  assert.equal(a.get('x'), 1);
  await a.set('kitsDir', '/music');
  assert.equal((await new Settings(file).load()).get('kitsDir'), '/music');
});

test('kits: установка, обновление, удаление и защита чужих папок', async (t) => {
  const v1 = makeZip([
    { name: 'Drill Gods/Kicks/kick1.wav', data: 'k1' },
    { name: 'Drill Gods/Snares/snare1.wav', data: 's1' },
    { name: '__MACOSX/junk', data: 'x' },
  ]);
  const v2 = makeZip([{ name: 'kick-new.wav', data: 'k2' }]);
  const files = { '/v1.zip': v1, '/v2.zip': v2 };
  const server = http.createServer((req, res) => {
    const body = files[req.url];
    if (!body) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Length': body.length });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const root = tmp();
  const kitsDir = path.join(root, 'Kits');
  const inst = new KitInstaller({ kitsDir, dataDir: path.join(root, 'data'), tmpDir: path.join(root, 'tmp') });
  await inst.init();
  const kit = (version, url, hash) => ({ id: 'drill', name: 'Drill Gods', version, asset: { url, sha256: hash, size: 0 } });
  const dir = path.join(kitsDir, 'Drill Gods');

  await inst.install(kit('1.0', `${base}/v1.zip`, sha(v1)));
  assert.equal(fs.readFileSync(path.join(dir, 'Kicks/kick1.wav'), 'utf8'), 'k1', 'общая папка архива развёрнута');
  assert.equal(inst.getInstalled('drill').version, '1.0');

  await assert.rejects(inst.install(kit('2.0', `${base}/v2.zip`, sha(v1))), /Контрольная сумма/);
  assert.equal(fs.existsSync(path.join(dir, 'Kicks/kick1.wav')), true, 'при ошибке старая версия на месте');

  await inst.install(kit('2.0', `${base}/v2.zip`, sha(v2)));
  assert.deepEqual(fs.readdirSync(dir).sort(), ['.coteria-kit.json', 'kick-new.wav']);
  assert.deepEqual(fs.readdirSync(kitsDir), ['Drill Gods'], 'резервные копии удалены');

  // смена папки китов: старая запись продолжает работать, новые ставятся в новую
  inst.setRoot(path.join(root, 'Other'));
  assert.equal(inst.getInstalled('drill').version, '2.0');

  await inst.uninstall('drill');
  assert.equal(fs.existsSync(dir), false);
  assert.equal(inst.getInstalled('drill'), null);

  // чужая папка с тем же именем не перезаписывается
  const foreign = path.join(root, 'Other', 'Drill Gods');
  fs.mkdirSync(foreign, { recursive: true });
  fs.writeFileSync(path.join(foreign, 'mine.txt'), 'my files');
  await assert.rejects(inst.install(kit('1.0', `${base}/v1.zip`, sha(v1))), /уже существует/);
  assert.equal(fs.readFileSync(path.join(foreign, 'mine.txt'), 'utf8'), 'my files');

  // испорченное состояние не позволяет удалить произвольную папку
  inst.state.evil = { version: '1', files: [path.join(root, 'Other')] };
  await assert.rejects(inst.uninstall('evil'), /вне папки VST3|outside/);
  assert.equal(fs.existsSync(foreign), true);
});

test('installer-type: запуск, проверка, удаление и отмена', async (t) => {
  const http = require('http');
  const crypto = require('crypto');
  const { makeZip } = require('./helpers');
  const { Installer } = require('../src/installer');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const ext = process.platform === 'darwin' ? 'pkg' : 'exe';
  const zip = makeZip([{ name: `Setup.${ext}`, data: 'FAKE-INSTALLER' }]);
  const server = http.createServer((q, r) => { r.writeHead(200, { 'Content-Length': zip.length }); r.end(zip); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => server.close());
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inst-'));
  const sys = path.join(root, 'sys', 'ATM.vst3');
  const calls = { run: [], removed: [], uninst: 0 };
  let runCode = 0;
  let receipt = '1.0.0';
  const inst = new Installer({
    vst3Dir: path.join(root, 'VST3'), dataDir: path.join(root, 'data'), tmpDir: path.join(root, 'tmp'), platformKeys: ['linux'],
    setup: {
      run: async (f) => { calls.run.push(f); if (runCode === 0) { fs.mkdirSync(sys, { recursive: true }); } return runCode; },
      receiptVersion: async () => receipt,
      removePaths: async (ps) => { for (const p of ps) fs.rmSync(p, { recursive: true }); calls.removed.push(...ps); return 0; },
      runUninstaller: async () => { calls.uninst++; return 0; },
    },
  });
  await inst.init();
  const url = `http://127.0.0.1:${server.address().port}/a.zip`;
  const sha256 = crypto.createHash('sha256').update(zip).digest('hex');
  const plugin = (version, asset) => ({ id: 'atm', name: 'ATM', vendor: 'COTERIA', version, platforms: { linux: { run: 'installer', url, sha256, ...asset } } });

  // отмена пользователем: ничего не запоминаем
  runCode = 2;
  await assert.rejects(inst.install(plugin('1.0.0', {})), /Установка не завершена/);
  assert.equal(inst.getInstalled('atm'), null);

  // успешная установка
  runCode = 0;
  await inst.install(plugin('1.0.0', { detect: [sys], receipt: 'x.y' }));
  assert.equal(calls.run.length, 2);
  assert.equal(fs.readFileSync(calls.run[1], 'utf8'), 'FAKE-INSTALLER');
  assert.equal(inst.getInstalled('atm').version, '1.0.0');

  // устаревшая квитанция: установщик закрылся, но обновления не было
  receipt = '1.0.0';
  await assert.rejects(inst.install(plugin('1.1.0', { detect: [sys], receipt: 'x.y' })), /не обновился/);
  assert.equal(inst.getInstalled('atm').version, '1.0.0');

  // плагин удалён вручную -> не считается установленным
  fs.rmSync(sys, { recursive: true });
  assert.equal(inst.getInstalled('atm'), null);
  fs.mkdirSync(sys, { recursive: true });
  assert.equal(inst.getInstalled('atm').version, '1.0.0');

  // удаление по detect-путям
  await inst.uninstall('atm');
  assert.deepEqual(calls.removed, [sys]);
  assert.equal(inst.getInstalled('atm'), null);

  // без detect удаление идёт через деинсталлятор системы
  await inst.install(plugin('1.0.0', {}));
  await inst.uninstall('atm');
  assert.equal(calls.uninst, 1);
  assert.equal(inst.getInstalled('atm'), null);
});

test('setup: защита от удаления чужих путей', () => {
  const { isRemovable } = require('../src/setup');
  assert.equal(isRemovable('/Library/Audio/Plug-Ins/VST3/ATM.vst3'), true);
  assert.equal(isRemovable('/Applications/CAM.app'), true);
  assert.equal(isRemovable('/Library/Audio/Plug-Ins/VST3'), false);
  assert.equal(isRemovable('/Users/x/Documents/ATM.vst3'), false);
  assert.equal(isRemovable('/Applications/Sub/CAM.app'), false);
  assert.equal(isRemovable('/etc/passwd'), false);
});

test('updater: берёт только теги vX.Y.Z и пропускает релизы плагинов', async () => {
  const { checkUpdate } = require('../src/updater');
  const rel = (tag, names, extra = {}) => ({ tag_name: tag, html_url: `https://x/${tag}`, body: 'n', assets: names.map((n) => ({ name: n, size: 5, browser_download_url: `https://x/${n}`, digest: `sha256:${'a'.repeat(64)}` })), ...extra });
  const list = [rel('atm-9.9.9', ['a.exe']), rel('v1.3.1', ['COTERIA-HUB-Setup-1.3.1.exe']), rel('v1.4.0', ['COTERIA-HUB-Setup-1.4.0.exe', 'COTERIA-HUB-1.4.0-mac.dmg']), rel('v2.0.0', ['x.exe'], { draft: true })];
  const fetchImpl = async () => ({ ok: true, json: async () => list });
  const win = await checkUpdate({ repo: 'a/b', current: '1.3.1', platform: 'win32', fetchImpl });
  assert.equal(win.version, '1.4.0');
  assert.match(win.url, /Setup-1\.4\.0\.exe$/);
  assert.equal(win.sha256, 'a'.repeat(64));
  assert.equal((await checkUpdate({ repo: 'a/b', current: '1.4.0', platform: 'win32', fetchImpl })), null);
  assert.match((await checkUpdate({ repo: 'a/b', current: '1.0.0', platform: 'darwin', fetchImpl })).url, /\.dmg$/);
  assert.equal(await checkUpdate({ repo: 'bad repo', current: '1.0.0', fetchImpl }), null);
});

test('download: повторяет попытку после обрыва и битой загрузки', async (t) => {
  const http = require('http');
  const crypto = require('crypto');
  const { makeZip } = require('./helpers');
  const { Installer } = require('../src/installer');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const body = makeZip([{ name: 'P.vst3/a.bin', data: 'ok' }]);
  let hits = 0;
  const server = http.createServer((q, r) => {
    hits++;
    if (hits === 1) { r.writeHead(200, { 'Content-Length': body.length }); r.write(body.subarray(0, 10)); return r.socket.destroy(); } // обрыв
    if (hits === 2) { const bad = Buffer.from(body); bad[20] ^= 0xff; r.writeHead(200, { 'Content-Length': bad.length }); return r.end(bad); } // битые данные
    r.writeHead(200, { 'Content-Length': body.length }); r.end(body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => server.close());
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'retry-'));
  const inst = new Installer({ vst3Dir: path.join(root, 'V'), dataDir: path.join(root, 'd'), tmpDir: path.join(root, 't'), platformKeys: ['linux'] });
  inst.retryDelayMs = 0;
  await inst.init();
  await inst.install({ id: 'p', name: 'P', version: '1', platforms: { linux: { url: `http://127.0.0.1:${server.address().port}/p.zip`, sha256: crypto.createHash('sha256').update(body).digest('hex') } } });
  assert.equal(hits, 3);
  assert.equal(inst.getInstalled('p').version, '1');
});

test('windows: деинсталлятор Inno находится по названию в unins00N.dat', () => {
  const { findInnoUninstaller } = require('../src/setup');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inno-'));
  const dat = (n, appName) => {
    const b = Buffer.alloc(400);
    b.write('Inno Setup Uninstall Log (b) 64-bit', 0);
    b.write('{GUID}', 64);
    b.write(appName, 192, 'utf8');
    fs.writeFileSync(path.join(dir, `unins00${n}.dat`), b);
    fs.writeFileSync(path.join(dir, `unins00${n}.exe`), 'x');
  };
  dat(0, 'Other Plugin');
  dat(1, 'COTERIA ATM');
  dat(2, 'CAM');
  assert.equal(findInnoUninstaller('ATM', [dir]), path.join(dir, 'unins001.exe'));
  assert.equal(findInnoUninstaller('CAM', [dir]), path.join(dir, 'unins002.exe'));
  assert.equal(findInnoUninstaller('ReelRec', [dir]), null);
  assert.equal(findInnoUninstaller('ATM', [path.join(dir, 'nope')]), null);
});

test('setup: модуль отдаёт все функции, которые вызывает Installer (иначе установщик молча не запускается)', () => {
  const setup = require('../src/setup');
  for (const name of ['run', 'receiptVersion', 'runUninstaller', 'removePaths', 'expandPath']) {
    assert.equal(typeof setup[name], 'function', name);
  }
});

test('installer-type: если деинсталлятор не найден, запись сбрасывается и возвращается manual', async (t) => {
  const { Installer } = require('../src/installer');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'man-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  // Use a legacy installer ID independent of the real system VST3 folders.
  const inst = new Installer({ vst3Dir: path.join(root, 'V'), dataDir: path.join(root, 'd'), tmpDir: path.join(root, 't'), platformKeys: ['win'], setup: { runUninstaller: async () => 404 } });
  await inst.init();
  inst.state.legacyFixture = { version: '1', files: [path.join(root, 'd', 'installers', 'legacyFixture', 'setup.exe')], installer: true, detect: [], name: 'Legacy fixture' };
  assert.ok(inst.getInstalled('legacyFixture'));
  const res = await inst.uninstall('legacyFixture');
  assert.deepEqual(res, { manual: true });
  assert.equal(inst.getInstalled('legacyFixture'), null);
});
