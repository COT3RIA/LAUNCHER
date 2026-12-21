'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeManifest } = require('../src/manifest');
const { pickLocalized, isMarkdownUrl, loadGuideText } = require('../src/guide');
const i18n = require('../src/i18n');

const asset = { url: 'https://example.com/a.zip', sha256: 'a'.repeat(64) };
const base = { id: 'p', name: 'P', version: '1.0.0', platforms: { win: asset } };

test('manifest: локализованные поля и гайд', () => {
  const m = normalizeManifest({
    plugins: [
      {
        ...base,
        description: { ru: 'Описание', en: 'Description', de: 'ignored' },
        changelog: 'plain',
        guide: { ru: 'https://e.com/g-ru.md', en: 'http://evil.example/g-en.md' },
      },
      { ...base, id: 'q', guide: 'https://e.com/page', description: { fr: 'x' } },
      { ...base, id: 'r', guide: 'javascript:alert(1)' },
    ],
  });
  const [p, q, r] = m.plugins;
  assert.deepEqual(p.description, { ru: 'Описание', en: 'Description' });
  assert.equal(p.changelog, 'plain');
  assert.deepEqual(p.guide, { ru: 'https://e.com/g-ru.md' }, 'http-ссылка на гайд отбрасывается');
  assert.equal(q.guide, 'https://e.com/page');
  assert.equal(q.description, '');
  assert.equal(r.guide, '');
});

test('pickLocalized и isMarkdownUrl', () => {
  assert.equal(pickLocalized('https://x/y.md', 'en'), 'https://x/y.md');
  assert.equal(pickLocalized({ ru: 'a', en: 'b' }, 'en'), 'b');
  assert.equal(pickLocalized({ ru: 'a' }, 'en'), 'a', 'запасной вариант');
  assert.equal(pickLocalized(undefined, 'ru'), '');
  assert.equal(isMarkdownUrl('https://x.com/g/guide.md?raw=1'), true);
  assert.equal(isMarkdownUrl('https://x.com/guide'), false);
});

test('loadGuideText: успех, ошибка статуса, лимит размера, не-https', async () => {
  const ok = async () => ({ ok: true, headers: { get: () => null }, text: async () => '# Гайд' });
  assert.equal(await loadGuideText('https://e.com/g.md', { fetchImpl: ok }), '# Гайд');

  const notFound = async () => ({ ok: false, status: 404 });
  await assert.rejects(loadGuideText('https://e.com/g.md', { fetchImpl: notFound }), /404/);

  const big = async () => ({ ok: true, headers: { get: () => '9999999' }, text: async () => '' });
  await assert.rejects(loadGuideText('https://e.com/g.md', { fetchImpl: big }), /слишком большой/);

  await assert.rejects(loadGuideText('http://e.com/g.md', { fetchImpl: ok }), /https/);
});

test('i18n: сообщения переключаются на английский', async () => {
  const { extractZip } = require('../src/zip');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-'));
  fs.writeFileSync(path.join(dir, 'x.zip'), Buffer.alloc(100, 1));
  i18n.setLang('en');
  try {
    await assert.rejects(extractZip(path.join(dir, 'x.zip'), path.join(dir, 'o')), /not a zip archive/);
    assert.equal(i18n.t('manifestStatus', { status: 500 }), 'The manifest server returned 500');
  } finally {
    i18n.setLang('ru');
  }
  assert.equal(i18n.t('manifestStatus', { status: 500 }), 'Сервер манифеста вернул 500');
  assert.equal(i18n.t('unknownKey'), 'unknownKey');
});
