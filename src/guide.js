'use strict';
const { t } = require('./i18n');
const { isSecureUrl } = require('./manifest');

/** Значение поля может быть строкой или объектом {ru, en}; возвращает вариант для языка. */
function pickLocalized(v, lang) {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') return v[lang] || v.en || v.ru || '';
  return '';
}

function isMarkdownUrl(url) {
  try {
    return /\.(md|markdown)$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/** Загружает текст гайда (markdown). Размер ограничен, ответ читается потоком. */
async function loadGuideText(url, { fetchImpl = globalThis.fetch, timeoutMs = 15000, maxBytes = 1024 * 1024 } = {}) {
  if (!isSecureUrl(url)) throw new Error(t('httpsOnly'));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(t('guideStatus', { status: res.status }));
    const len = Number(res.headers && res.headers.get && res.headers.get('content-length'));
    if (len > maxBytes) throw new Error(t('guideTooBig'));
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error(t('guideTooBig'));
    return text;
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error(t('timeout'));
    if (err && err.message === 'fetch failed') throw new Error(t('noConnection'));
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { pickLocalized, isMarkdownUrl, loadGuideText };
