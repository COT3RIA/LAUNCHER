'use strict';
// Проверка новой версии самого лаунчера по релизам GitHub (теги вида v1.2.3).
const { compareVersions } = require('./version');

const REPO_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const TAG_RE = /^v(\d+\.\d+\.\d+)$/;
const EXT = { win32: '.exe', darwin: '.dmg', linux: '.appimage' };

/**
 * @returns {Promise<null|{version,url,size,sha256,page,notes}>}
 * Релизы плагинов (atm-1.0.0 и т.п.) лежат в том же репозитории, поэтому берём только теги vX.Y.Z.
 */
async function checkUpdate({ repo, current, platform = process.platform, fetchImpl = globalThis.fetch }) {
  if (!REPO_RE.test(String(repo || ''))) return null;
  const ext = EXT[platform];
  if (!ext) return null;
  const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases?per_page=30`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'COTERIA-HUB' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list)) return null;

  let best = null;
  for (const r of list) {
    const m = r && !r.draft && !r.prerelease && TAG_RE.exec(String(r.tag_name));
    if (m && (!best || compareVersions(m[1], best.version) > 0)) best = { version: m[1], rel: r };
  }
  if (!best || compareVersions(best.version, current) <= 0) return null;

  const assets = Array.isArray(best.rel.assets) ? best.rel.assets : [];
  const a = assets.find((x) => x && String(x.name).toLowerCase().endsWith(ext) && /^https:\/\//.test(x.browser_download_url));
  if (!a) return null;
  const dg = /^sha256:([0-9a-f]{64})$/i.exec(String(a.digest || ''));
  return {
    version: best.version,
    url: a.browser_download_url,
    size: Number(a.size) || 0,
    sha256: dg ? dg[1].toLowerCase() : '',
    page: String(best.rel.html_url || ''),
    notes: String(best.rel.body || '').slice(0, 2000),
  };
}

module.exports = { checkUpdate };
