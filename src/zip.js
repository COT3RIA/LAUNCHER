'use strict';
/**
 * Минимальный распаковщик zip без внешних зависимостей.
 * Поддерживает методы stored и deflate, права доступа Unix и симлинки.
 * Не поддерживает ZIP64 и шифрование (плагинам они обычно не нужны).
 * Защищён от zip-slip: пути с выходом за папку назначения отклоняются.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');

function readAt(fd, pos, len) {
  const buf = Buffer.alloc(len);
  let got = 0;
  while (got < len) {
    const n = fs.readSync(fd, buf, got, len - got, pos + got);
    if (n === 0) throw new Error('Повреждённый zip: неожиданный конец файла');
    got += n;
  }
  return buf;
}

function listEntries(fd, size) {
  const tailLen = Math.min(size, 22 + 65535);
  if (tailLen < 22) throw new Error('Файл не является zip-архивом');
  const tail = readAt(fd, size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Файл не является zip-архивом');

  const count = tail.readUInt16LE(eocd + 10);
  const cdSize = tail.readUInt32LE(eocd + 12);
  const cdOffset = tail.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error('ZIP64 не поддерживается');
  }

  const cd = readAt(fd, cdOffset, cdSize);
  const entries = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) {
      throw new Error('Повреждённый zip: ошибка в оглавлении');
    }
    const madeBy = cd.readUInt16LE(p + 4);
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    const attrs = cd.readUInt32LE(p + 38);
    entries.push({
      flags: cd.readUInt16LE(p + 8),
      method: cd.readUInt16LE(p + 10),
      compSize: cd.readUInt32LE(p + 20),
      size: cd.readUInt32LE(p + 24),
      offset: cd.readUInt32LE(p + 42),
      name: cd.toString('utf8', p + 46, p + 46 + nameLen),
      mode: madeBy >> 8 === 3 ? attrs >>> 16 : 0, // Unix-права, если архив создан на Unix
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function dataOffset(fd, e) {
  const lh = readAt(fd, e.offset, 30);
  if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('Повреждённый zip: неверный заголовок файла');
  return e.offset + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
}

function safeJoin(root, rel) {
  const norm = rel.replace(/\\/g, '/');
  if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm) || norm.includes('\0')) {
    throw new Error(`Небезопасный путь в архиве: ${rel}`);
  }
  const target = path.resolve(root, norm);
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new Error(`Небезопасный путь в архиве: ${rel}`);
  }
  return target;
}

function readSmall(fd, e) {
  const raw = readAt(fd, dataOffset(fd, e), e.compSize);
  if (e.method === 0) return raw;
  if (e.method === 8) return zlib.inflateRawSync(raw);
  throw new Error(`Неподдерживаемый метод сжатия: ${e.method}`);
}

async function extractEntry(fd, zipPath, root, e) {
  if (e.flags & 1) throw new Error('Зашифрованные архивы не поддерживаются');
  const target = safeJoin(root, e.name);

  if (/[\\/]$/.test(e.name)) {
    await fsp.mkdir(target, { recursive: true });
    return;
  }
  await fsp.mkdir(path.dirname(target), { recursive: true });

  if ((e.mode & 0o170000) === 0o120000) {
    // Симлинк: безопасны только короткие относительные цели без «..»
    const linkTarget = readSmall(fd, e).toString('utf8');
    if (process.platform === 'win32') return;
    if (path.isAbsolute(linkTarget) || linkTarget.split(/[\\/]/).includes('..')) {
      throw new Error(`Небезопасная ссылка в архиве: ${e.name}`);
    }
    await fsp.symlink(linkTarget, target);
    return;
  }

  const perm = (e.mode & 0o777) | 0o600;
  if (e.size === 0) {
    await fsp.writeFile(target, '', { mode: perm });
    return;
  }

  const start = dataOffset(fd, e);
  const input = fs.createReadStream(zipPath, { start, end: start + e.compSize - 1 });
  const out = fs.createWriteStream(target, { mode: perm });
  if (e.method === 0) {
    await pipeline(input, out);
  } else if (e.method === 8) {
    await pipeline(input, zlib.createInflateRaw(), out);
  } else {
    throw new Error(`Неподдерживаемый метод сжатия: ${e.method}`);
  }
  // mode в createWriteStream подпадает под umask, поэтому выставляем явно (важно для исполняемых файлов)
  if (process.platform !== 'win32') await fsp.chmod(target, perm);
}

async function extractZip(zipPath, destDir, { maxBytes = 4 * 1024 ** 3 } = {}) {
  const root = path.resolve(destDir);
  await fsp.mkdir(root, { recursive: true });
  const fd = fs.openSync(zipPath, 'r');
  try {
    const entries = listEntries(fd, fs.fstatSync(fd).size);
    const total = entries.reduce((s, e) => s + e.size, 0);
    if (total > maxBytes) throw new Error('Архив слишком большой после распаковки');
    for (const e of entries) await extractEntry(fd, zipPath, root, e);
    return entries.length;
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { extractZip };
