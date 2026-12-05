'use strict';
const os = require('os');
const path = require('path');

/**
 * Папка VST3, в которую пишет лаунчер. Выбраны пользовательские папки,
 * чтобы не требовать прав администратора. Их видят все современные DAW.
 */
function vst3Dir(platform = process.platform, env = process.env, home = os.homedir()) {
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return path.join(base, 'Programs', 'Common', 'VST3');
  }
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Audio', 'Plug-Ins', 'VST3');
  }
  return path.join(home, '.vst3');
}

/** Ключи платформ в манифесте, от более точного к менее точному. */
function platformKeys(platform = process.platform, arch = process.arch) {
  if (platform === 'win32') return ['win'];
  if (platform === 'darwin') return [`mac-${arch}`, 'mac'];
  return ['linux'];
}

module.exports = { vst3Dir, platformKeys };
