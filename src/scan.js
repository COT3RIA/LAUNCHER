'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { compareVersions } = require('./version');

const names = new Map([['atm','ATM'], ['cam','CAM'], ['reelrec','ReelRec']]);

function windowsRoots(userRoot, id) {
  let selected;
  const name = names.get(id);
  const base = process.env.ProgramW6432 || process.env.ProgramFiles;
  if (name && base) {
    try {
      const file = path.join(base, 'COTERIA', 'Paths', name + '.txt');
      if (fs.statSync(file).size <= 4096) {
        const first = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0];
        if (/^[A-Za-z]:\\/.test(first) && path.win32.normalize(first) === first) selected = first;
      }
    } catch { /* Older installers only use the configured and default roots. */ }
  }
  const env = process.env;
  return [...new Set([selected, userRoot,
    env.CommonProgramW6432 && path.join(env.CommonProgramW6432, 'VST3'),
    env.CommonProgramFiles && path.join(env.CommonProgramFiles, 'VST3'),
    env.ProgramW6432 && path.join(env.ProgramW6432, 'Common Files', 'VST3'),
    env.ProgramFiles && path.join(env.ProgramFiles, 'Common Files', 'VST3')
  ].filter(Boolean))];
}

// Read only known COTERIA bundles. Never load plugin code or use these paths for deletion.
function scanBundle(id, roots) {
  const name = names.get(id);
  if (!name) return undefined;
  let found = null;
  for (const root of roots) for (const sub of ['', 'COTERIA']) {
    const bundle = path.join(root, sub, name + '.vst3');
    const contents = path.join(bundle, 'Contents');
    const binary = path.join(contents, 'x86_64-win', name + '.vst3');
    const info = path.join(contents, 'Resources', 'moduleinfo.json');
    try {
      const stat = fs.statSync(binary);
      if (!stat.isFile() || stat.size < 64 || fs.statSync(info).size > 1048576) continue;
      const fd = fs.openSync(binary, 'r');
      const header = Buffer.alloc(64);
      try {
        if (fs.readSync(fd, header, 0, 64, 0) !== 64 || header.toString('ascii', 0, 2) !== 'MZ') continue;
        const pos = header.readUInt32LE(60);
        if (pos < 64 || fs.readSync(fd, header, 0, 6, pos) !== 6 ||
            header.readUInt32LE(0) !== 0x4550 || header.readUInt16LE(4) !== 0x8664) continue;
      } finally { fs.closeSync(fd); }
      // VST3 SDK writes trailing commas in moduleinfo.json.
      const meta = JSON.parse(fs.readFileSync(info, 'utf8').replace(/^\uFEFF/, '').replace(/,\s*(?=[}\]])/g, ''));
      if (meta.Name !== name || meta['Factory Info']?.Vendor !== 'COTERIA' ||
          !/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(meta.Version)) continue;
      if (!found || compareVersions(meta.Version, found.version) > 0) {
        found = {name, vendor:'COTERIA', version:meta.Version, bundle, installer:true,
          files:[], detect:[], fingerprint:[binary,stat.size,stat.ctimeMs,stat.mtimeMs,meta.Version].join('|')};
      }
    } catch { /* Missing, incomplete or unreadable bundle. */ }
  }
  return found;
}
module.exports = { scanBundle, windowsRoots };
