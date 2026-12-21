'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

/** Небольшое хранилище настроек в JSON (папка китов и т. п.). */
class Settings {
  constructor(file, defaults = {}) {
    this.file = file;
    this.values = { ...defaults };
  }

  async load() {
    try {
      Object.assign(this.values, JSON.parse(await fsp.readFile(this.file, 'utf8')));
    } catch {
      /* файла нет или он повреждён — остаются значения по умолчанию */
    }
    return this;
  }

  get(key) {
    return this.values[key];
  }

  async set(key, value) {
    this.values[key] = value;
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(this.values, null, 2));
    await fsp.rename(tmp, this.file);
  }
}

module.exports = { Settings };
