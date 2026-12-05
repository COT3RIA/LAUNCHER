'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const { makeZip } = require('./helpers');
const { extractZip } = require('../src/zip');
const { Installer } = require('../src/installer');
const { normalizeManifest, loadManifest } = require('../src/manifest');
const { compareVersions } = require('../src/version');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pl-test-'));

test('compareVersions', () => {
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(compareVersions('v1.0', '1.0.1'), -1);
  assert.equal(compareVersions('2.0.0-beta', '1.9.0'), 1);
});

test('zip: распаковка файлов, папок и прав доступа', async () => {
  const dir = tmp();
  const zipPath = path.join(dir, 'a.zip');
  fs.writeFileSync(
    zipPath,
    makeZip([
      { name: 'Plug.vst3/', data: '', mode: 0o040755 },
      { name: 'Plug.vst3/Contents/x86_64-linux/Plug.so', data: Buffer.alloc(50000, 7), mode: 0o100755 },
      { name: 'Plug.vst3/Contents/readme.txt', data: 'привет', store: true },
      { name: 'Plug.vst3/Contents/empty', data: '' },
    ])
  );
  await extractZip(zipPath, path.join(dir, 'out'));
  const so = path.join(dir, 'out/Plug.vst3/Contents/x86_64-linux/Plug.so');
  assert.equal(fs.statSync(so).size, 50000);
  assert.equal(fs.readFileSync(path.join(dir, 'out/Plug.vst3/Contents/readme.txt'), 'utf8'), 'привет');
  assert.equal(fs.statSync(path.join(dir, 'out/Plug.vst3/Contents/empty')).size, 0);
  if (process.platform !== 'win32') assert.equal(fs.statSync(so).mode & 0o111, 0o111);
});

test('zip: отклоняет выход за папку назначения (zip-slip)', async () => {
  const dir = tmp();
  for (const name of ['../evil.txt', '/abs.txt', 'a/../../evil.txt', 'C:/evil.txt']) {
    const zipPath = path.join(dir, 'bad.zip');
    fs.writeFileSync(zipPath, makeZip([{ name, data: 'x' }]));
    await assert.rejects(extractZip(zipPath, path.join(dir, 'out')), /Небезопасный путь/, name);
  }
  assert.equal(fs.existsSync(path.join(dir, 'evil.txt')), false);
});

test('zip: мусор вместо архива', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'x.zip'), Buffer.alloc(100, 1));
  await assert.rejects(extractZip(path.join(dir, 'x.zip'), path.join(dir, 'o')), /не является zip/);
});

test('manifest: некорректные записи пропускаются с предупреждением', () => {
  const good = { url: 'https://example.com/a.zip', sha256: 'a'.repeat(64) };
  const m = normalizeManifest({
    plugins: [
      { id: 'ok', name: 'OK', version: '1.0.0', platforms: { win: good } },
      { id: 'bad id!', name: 'x', version: '1', platforms: { win: good } },
      { id: 'nohash', name: 'x', version: '1', platforms: { win: { url: 'https://e.com/a.zip' } } },
      { id: 'http', name: 'x', version: '1', platforms: { win: { url: 'http://e.com/a.zip', sha256: 'a'.repeat(64) } } },
      { id: 'ok', name: 'dup', version: '1.0.0', platforms: { win: good } },
    ],
  });
  assert.deepEqual(m.plugins.map((p) => p.id), ['ok']);
  // bad id (1) + nohash (2: платформа и «нет сборок») + http (2) + дубликат (1)
  assert.equal(m.warnings.length, 6);
  assert.throws(() => normalizeManifest({}), /нет списка plugins/);
});

test('manifest: офлайн-кэш при сбое сети', async () => {
  const dir = tmp();
  const cache = path.join(dir, 'cache.json');
  const body = JSON.stringify({ plugins: [{ id: 'a', name: 'A', version: '1.0', platforms: { win: { url: 'https://e.com/a.zip', sha256: 'b'.repeat(64) } } }] });
  const okFetch = async () => ({ ok: true, text: async () => body });
  const failFetch = async () => { throw new Error('fetch failed'); };

  const first = await loadManifest({ source: 'https://e.com/m.json', cacheFile: cache, fetchImpl: okFetch });
  assert.equal(first.offline, false);
  const second = await loadManifest({ source: 'https://e.com/m.json', cacheFile: cache, fetchImpl: failFetch });
  assert.equal(second.offline, true);
  assert.equal(second.manifest.plugins.length, 1);
  await assert.rejects(loadManifest({ source: 'https://e.com/m.json', cacheFile: path.join(dir, 'none.json'), fetchImpl: failFetch }), /Нет соединения/);
  await assert.rejects(loadManifest({ source: 'http://e.com/m.json', fetchImpl: okFetch }), /https/);
});

test('installer: установка, обновление, удаление, проверка sha256', async (t) => {
  const v1 = makeZip([
    { name: 'Coteria/Coteria.vst3/Contents/a.bin', data: 'v1' },
    { name: '__MACOSX/junk.vst3/x', data: 'junk' },
  ]);
  const v2 = makeZip([{ name: 'Coteria.vst3/Contents/a.bin', data: 'v2' }]);
  const files = { '/v1.zip': v1, '/v2.zip': v2 };
  const server = http.createServer((req, res) => {
    if (req.url === '/redirect.zip') {
      res.writeHead(302, { Location: '/v1.zip' });
      return res.end();
    }
    const body = files[req.url];
    if (!body) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Length': body.length });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const root = tmp();
  const vst3Dir = path.join(root, 'VST3');
  const inst = new Installer({ vst3Dir, dataDir: path.join(root, 'data'), tmpDir: path.join(root, 'tmp'), platformKeys: ['linux'] });
  await inst.init();

  const plugin = (version, url, hash) => ({ id: 'coteria', name: 'Coteria', version, platforms: { linux: { url, sha256: hash } } });
  const events = [];
  const bin = path.join(vst3Dir, 'Coteria.vst3/Contents/a.bin');

  // установка через редирект (как у GitHub Releases)
  await inst.install(plugin('1.0.0', `${base}/redirect.zip`, sha(v1)), { onProgress: (e) => events.push(e.phase) });
  assert.equal(fs.readFileSync(bin, 'utf8'), 'v1');
  assert.deepEqual([...new Set(events)], ['download', 'verify', 'extract', 'install']);
  assert.equal(inst.getInstalled('coteria').version, '1.0.0');
  assert.equal(fs.readdirSync(vst3Dir).length, 1, '__MACOSX не должен попасть в папку VST3');

  // неверная сумма: ничего не меняется
  await assert.rejects(inst.install(plugin('9.9.9', `${base}/v2.zip`, sha(v1))), /Контрольная сумма/);
  assert.equal(fs.readFileSync(bin, 'utf8'), 'v1');
  assert.equal(inst.getInstalled('coteria').version, '1.0.0');

  // 404
  await assert.rejects(inst.install(plugin('2.0.0', `${base}/nope.zip`, sha(v2))), /404/);

  // обновление
  await inst.install(plugin('2.0.0', `${base}/v2.zip`, sha(v2)));
  assert.equal(fs.readFileSync(bin, 'utf8'), 'v2');
  assert.equal(inst.getInstalled('coteria').version, '2.0.0');
  assert.deepEqual(fs.readdirSync(vst3Dir), ['Coteria.vst3'], 'резервные копии удалены');

  // состояние переживает перезапуск
  const again = new Installer({ vst3Dir, dataDir: path.join(root, 'data'), tmpDir: path.join(root, 'tmp'), platformKeys: ['linux'] });
  await again.init();
  assert.equal(again.getInstalled('coteria').version, '2.0.0');

  // удаление
  await again.uninstall('coteria');
  assert.equal(fs.existsSync(path.join(vst3Dir, 'Coteria.vst3')), false);
  assert.equal(again.getInstalled('coteria'), null);

  // плагин, удалённый вручную, не считается установленным
  await inst.install(plugin('2.0.0', `${base}/v2.zip`, sha(v2)));
  fs.rmSync(path.join(vst3Dir, 'Coteria.vst3'), { recursive: true });
  assert.equal(inst.getInstalled('coteria'), null);

  // нет сборки для платформы
  await assert.rejects(inst.install({ id: 'x', name: 'X', version: '1', platforms: { win: { url: `${base}/v1.zip`, sha256: sha(v1) } } }), /нет сборки/);
});

test('installer: не удаляет файлы вне папки VST3', async () => {
  const root = tmp();
  const outside = path.join(root, 'important.vst3');
  fs.mkdirSync(outside);
  const inst = new Installer({ vst3Dir: path.join(root, 'VST3'), dataDir: path.join(root, 'd'), tmpDir: path.join(root, 't'), platformKeys: ['linux'] });
  await inst.init();
  inst.state.evil = { version: '1', files: [outside] };
  await assert.rejects(inst.uninstall('evil'), /вне папки VST3/);
  assert.equal(fs.existsSync(outside), true);
});

test('installer: отмена загрузки', async (t) => {
  const zip = makeZip([{ name: 'A.vst3/x', data: 'x' }]);
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Length': zip.length + 1000 });
    res.write(zip); // остальное не отдаём: загрузка «зависает»
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });

  const root = tmp();
  const inst = new Installer({ vst3Dir: path.join(root, 'V'), dataDir: path.join(root, 'd'), tmpDir: path.join(root, 't'), platformKeys: ['linux'] });
  await inst.init();
  const ctrl = new AbortController();
  const p = inst.install(
    { id: 'a', name: 'A', version: '1', platforms: { linux: { url: `http://127.0.0.1:${server.address().port}/a.zip`, sha256: sha(zip) } } },
    { signal: ctrl.signal, onProgress: (e) => e.phase === 'download' && e.received > 0 && ctrl.abort() }
  );
  await assert.rejects(p, (e) => e.name === 'AbortError' || e.code === 'ABORT_ERR');
  assert.equal(inst.getInstalled('a'), null);
  assert.deepEqual(fs.readdirSync(path.join(root, 't')), [], 'временные файлы удалены');
});
