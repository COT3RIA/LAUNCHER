'use strict';
const fs = require('node:fs');

// Read RT_VERSION directly, without loading the VST3 into the HUB process.
// Only x64 PE32+ images produced by our Windows builds are supported.
function fileVersion(fd, size) {
  function read(offset, length) {
    if (offset < 0 || offset + length > size) throw Error('Invalid PE offset');
    const buf = Buffer.alloc(length);
    if (fs.readSync(fd, buf, 0, length, offset) !== length) throw Error('Incomplete file');
    return buf;
  }
  const dos = read(0, 64);
  const pe = dos.readUInt32LE(60);
  if (dos.readUInt16LE(0) !== 0x5a4d || pe < 64) return null;
  const header = read(pe, 24);
  const count = header.readUInt16LE(6);
  const optionalSize = header.readUInt16LE(20);
  if (header.readUInt32LE(0) !== 0x4550 || header.readUInt16LE(4) !== 0x8664 ||
      !count || count > 96 || optionalSize < 136) return null;
  const opt = read(pe + 24, 136);
  if (opt.readUInt16LE(0) !== 0x20b || opt.readUInt32LE(108) < 3) return null;
  const base = opt.readUInt32LE(128);
  const span = opt.readUInt32LE(132);
  if (!base || !span) return null;
  const sections = read(pe + 24 + optionalSize, count * 40);
  function resource(relative, length) {
    if (relative < 0 || relative + length > span) throw Error('Invalid resource');
    for (let i = 0; i < sections.length; i += 40) {
      const delta = base + relative - sections.readUInt32LE(i + 12);
      if (delta >= 0 && delta + length <= sections.readUInt32LE(i + 16))
        return read(sections.readUInt32LE(i + 20) + delta, length);
    }
    throw Error('Missing resource section');
  }
  // Resource tree: type (RT_VERSION = 16), name, language.
  function entry(offset, id, directory) {
    const dir = resource(offset, 16);
    const n = dir.readUInt16LE(12) + dir.readUInt16LE(14);
    if (!n || n > 4096) throw Error('Invalid directory');
    const entries = resource(offset + 16, n * 8);
    for (let i = 0; i < entries.length; i += 8) {
      if (id !== null && entries.readUInt32LE(i) !== id) continue;
      const item = entries.readUInt32LE(i + 4);
      if (Boolean(item >>> 31) === directory) return item & 0x7fffffff;
    }
    throw Error('Missing version');
  }
  const type = entry(0, 16, true);
  const name = entry(type, null, true);
  const data = resource(entry(name, null, false), 16);
  const length = data.readUInt32LE(4);
  if (length < 92) return null;
  const block = resource(data.readUInt32LE(0) - base, 92);
  if (block.readUInt16LE(0) < 92 || block.readUInt16LE(0) > length ||
      block.readUInt16LE(2) !== 52 || block.readUInt16LE(4) !== 0 ||
      block.toString('utf16le', 6, 38) !== 'VS_VERSION_INFO\0' ||
      block.readUInt32LE(40) !== 0xfeef04bd) return null;
  const parts = [50, 48, 54, 52].map(i => block.readUInt16LE(i));
  if (!parts[3]) parts.pop();
  return parts.join('.');
}
module.exports = { fileVersion };
