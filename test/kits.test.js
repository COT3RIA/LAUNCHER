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
