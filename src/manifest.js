'use strict';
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

function text(v, max = 4000) {
  return typeof v === 'string' ? v.slice(0, max) : '';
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
    platforms,
  };
}

function normalizeManifest(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.plugins)) {
    throw new Error('Неверный формат манифеста: нет списка plugins');
  }
  const warnings = [];
  const seen = new Set();
  const plugins = [];
  for (const item of raw.plugins) {
    const p = normalizePlugin(item, warnings);
    if (!p) continue;
    if (seen.has(p.id)) {
      warnings.push(`${p.id}: повторяющийся id, запись пропущена`);
      continue;
    }
    seen.add(p.id);
    plugins.push(p);
  }
  return { schemaVersion: raw.schemaVersion || 1, plugins, warnings };
}

function friendly(err) {
  if (err && err.name === 'AbortError') return new Error('Сервер не ответил вовремя');
  if (err && err.message === 'fetch failed') return new Error('Нет соединения с сервером манифеста');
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
      if (!isSecureUrl(source)) throw new Error('Адрес манифеста должен начинаться с https://');
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetchImpl(source, { signal: ctrl.signal, headers: { 'Cache-Control': 'no-cache' } });
        if (!res.ok) throw new Error(`Сервер манифеста вернул ${res.status}`);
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
