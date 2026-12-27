'use strict';
const { t } = require('./i18n');
const fs = require('fs');
const fsp = fs.promises;
const { fileURLToPath } = require('url');

const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const SHA_RE = /^[0-9a-f]{64}$/i;
const PLATFORM_RE = /^(win|mac|mac-arm64|mac-x64|linux)$/;

/** https разрешён всегда, http — только для локальной отладки. */
function isSecureUrl(u) {
  try {
    const x = new URL(u);
    if (x.protocol === 'https:') return true;
    return x.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname);
  } catch {
    return false;
  }
}

/** Текст: строка или объект {ru, en}. */
function text(v, max = 4000) {
  if (typeof v === 'string') return v.slice(0, max);
  if (v && typeof v === 'object') {
    const out = {};
    for (const l of ['ru', 'en']) if (typeof v[l] === 'string' && v[l].trim()) out[l] = v[l].slice(0, max);
    return Object.keys(out).length ? out : '';
  }
  return '';
}

/** Ссылка на гайд: строка или объект {ru, en}; только https (или localhost для отладки). */
function guideUrl(v) {
  if (typeof v === 'string') return isSecureUrl(v) ? v : '';
  if (v && typeof v === 'object') {
    const out = {};
    for (const l of ['ru', 'en']) if (typeof v[l] === 'string' && isSecureUrl(v[l])) out[l] = v[l];
    return Object.keys(out).length ? out : '';
  }
  return '';
}

/** Картинка (обложка, скриншот): только https (или localhost для отладки). */
function imageUrl(v) {
  return typeof v === 'string' && isSecureUrl(v) ? v : '';
}

function normalizePlugin(p, warnings) {
  const label = p && typeof p.id === 'string' ? p.id : '(без id)';
  if (!p || typeof p !== 'object') {
    warnings.push(`${label}: запись не является объектом`);
    return null;
  }
  if (typeof p.id !== 'string' || !ID_RE.test(p.id)) {
    warnings.push(`${label}: некорректный id`);
    return null;
  }
  if (typeof p.name !== 'string' || !p.name.trim()) {
    warnings.push(`${label}: нет name`);
    return null;
  }
  if (typeof p.version !== 'string' || !/^v?\d+(\.\d+)*/.test(p.version)) {
    warnings.push(`${label}: некорректная version`);
    return null;
  }

  const platforms = {};
  for (const [key, a] of Object.entries(p.platforms || {})) {
    if (!PLATFORM_RE.test(key)) {
      warnings.push(`${label}: неизвестная платформа «${key}»`);
      continue;
    }
    if (!a || !isSecureUrl(a.url) || typeof a.sha256 !== 'string' || !SHA_RE.test(a.sha256)) {
      warnings.push(`${label}/${key}: нужны https-url и sha256 (64 hex-символа)`);
      continue;
    }
    platforms[key] = {
      url: a.url,
      sha256: a.sha256.toLowerCase(),
      size: Number.isFinite(a.size) && a.size > 0 ? a.size : 0,
      // run: "installer" — в архиве лежит готовый установщик (.exe/.pkg): лаунчер его скачивает и запускает
      ...(typeof a.version === 'string' && /^\d+(\.\d+){0,3}$/.test(a.version) ? { version: a.version } : {}), // версия именно этой сборки, если отличается
      ...(a.run === 'installer' ? { run: 'installer' } : {}),
      // detect: где установщик кладёт плагин (для проверки и удаления); receipt: идентификатор пакета macOS
      ...(Array.isArray(a.detect) ? { detect: a.detect.filter((x) => typeof x === 'string' && x).slice(0, 8) } : {}),
      ...(typeof a.receipt === 'string' && /^[A-Za-z0-9._-]+$/.test(a.receipt) ? { receipt: a.receipt } : {}),
    };
  }
  if (!Object.keys(platforms).length) {
    warnings.push(`${label}: нет ни одной корректной сборки`);
    return null;
  }

  return {
    id: p.id,
    name: p.name.trim().slice(0, 80),
    version: p.version.trim(),
    vendor: text(p.vendor, 80),
    description: text(p.description, 500),
    changelog: text(p.changelog, 4000),
    homepage: typeof p.homepage === 'string' && /^https:\/\//i.test(p.homepage) ? p.homepage : '',
    icon: typeof p.icon === 'string' && /^https:\/\//i.test(p.icon) ? p.icon : '',
    guide: guideUrl(p.guide),
    tagline: text(p.tagline, 80),
    art: imageUrl(p.art),
    badge: text(p.badge, 16),
    platforms,
  };
}

function normalizeKit(k, warnings) {
  const label = k && typeof k.id === 'string' ? k.id : '(кит без id)';
  if (!k || typeof k !== 'object') {
    warnings.push(`${label}: запись не является объектом`);
    return null;
  }
  if (typeof k.id !== 'string' || !ID_RE.test(k.id)) {
    warnings.push(`${label}: некорректный id`);
    return null;
  }
  if (typeof k.name !== 'string' || !k.name.trim()) {
    warnings.push(`${label}: нет name`);
    return null;
  }
  if (!isSecureUrl(k.url) || typeof k.sha256 !== 'string' || !SHA_RE.test(k.sha256)) {
    warnings.push(`${label}: нужны https-url и sha256 (64 hex-символа)`);
    return null;
  }
  return {
    id: k.id,
    name: k.name.trim().slice(0, 80),
    version: typeof k.version === 'string' && /^v?\d+(\.\d+)*/.test(k.version) ? k.version.trim() : '1.0',
    tagline: text(k.tagline, 80),
    description: text(k.description, 500),
    art: typeof k.cover==='string' && k.cover.length<=9600 && /^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(k.cover) ? k.cover : imageUrl(k.cover || k.art),
    badge: text(k.badge, 16),
    guide: guideUrl(k.guide),
    homepage: typeof k.homepage === 'string' && /^https:\/\//i.test(k.homepage) ? k.homepage : '',
    folder: typeof k.folder === 'string' ? k.folder.slice(0, 80) : '',
    asset: { url: k.url, sha256: k.sha256.toLowerCase(), size: Number.isFinite(k.size) && k.size > 0 ? k.size : 0 },
  };
}

function normalizeBanner(b) {
  if (!b || typeof b !== 'object') return null;
  const title = text(b.title, 120);
  if (!title) return null;
  return {
    id: typeof b.id === 'string' ? b.id.slice(0, 64) : '',
    eyebrow: text(b.eyebrow, 60),
    title,
    text: text(b.text, 240),
    cta: text(b.cta, 40),
    url: typeof b.url === 'string' && /^https:\/\//i.test(b.url) ? b.url : '',
    image: imageUrl(b.image),
  };
}

function uniqueList(items, normalize, warnings) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    const n = normalize(item, warnings);
    if (!n) continue;
    if (seen.has(n.id)) {
      warnings.push(`${n.id}: повторяющийся id, запись пропущена`);
      continue;
    }
    seen.add(n.id);
    out.push(n);
  }
  return out;
}

function normalizeManifest(raw) {
  if (!raw || typeof raw !== 'object' || (!Array.isArray(raw.plugins) && !Array.isArray(raw.kits))) {
    throw new Error(t('manifestBad'));
  }
  const warnings = [];
  const plugins = uniqueList(raw.plugins, normalizePlugin, warnings);
  const kits = uniqueList(raw.kits, normalizeKit, warnings);
  return { schemaVersion: raw.schemaVersion || 1, plugins, kits, banner: normalizeBanner(raw.banner), warnings };
}

function friendly(err) {
  if (err && err.name === 'AbortError') return new Error(t('timeout'));
  if (err && err.message === 'fetch failed') return new Error(t('noConnection'));
  return err;
}

/**
 * Загружает манифест по https (или из локального файла для отладки).
 * При сбое сети возвращает последнюю удачную копию из кэша.
 */
async function loadManifest({ source, cacheFile, fetchImpl = globalThis.fetch, timeoutMs = 15000 }) {
  try {
    let body;
    if (/^https?:\/\//i.test(source)) {
      if (!isSecureUrl(source)) throw new Error(t('manifestHttps'));
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetchImpl(source, { signal: ctrl.signal, headers: { 'Cache-Control': 'no-cache' } });
        if (!res.ok) throw new Error(t('manifestStatus', { status: res.status }));
        body = await res.text();
      } finally {
        clearTimeout(timer);
      }
    } else {
      const file = source.startsWith('file://') ? fileURLToPath(source) : source;
      body = await fsp.readFile(file, 'utf8');
    }
    const manifest = normalizeManifest(JSON.parse(body));
    if (cacheFile) await fsp.writeFile(cacheFile, body).catch(() => {});
    return { manifest, offline: false, error: '' };
  } catch (e) {
    const err = friendly(e);
    if (cacheFile) {
      try {
        const cached = normalizeManifest(JSON.parse(await fsp.readFile(cacheFile, 'utf8')));
        return { manifest: cached, offline: true, error: err.message };
      } catch {
        /* кэша нет — отдаём исходную ошибку */
      }
    }
    throw err;
  }
}

module.exports = { loadManifest, normalizeManifest, isSecureUrl };
