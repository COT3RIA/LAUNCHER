'use strict';
// Запуск сторонних установщиков (.exe / .pkg) и их удаление. Работает только в основном процессе Electron.
const { spawn, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const PS_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command'];

function run(cmd, args, env = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: 'ignore' });
    } catch {
      return resolve(1);
    }
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code === null ? 1 : code));
  });
}

/** Раскрывает %ENV% (Windows) и ~ в путях из манифеста. */
function expandPath(p) {
  let s = String(p).replace(/%([^%]+)%/g, (m, name) => process.env[name] || m);
  if (s.startsWith('~')) s = path.join(process.env.HOME || process.env.USERPROFILE || '', s.slice(1));
  return s;
}

/** Запускает установщик и ждёт его завершения. Возвращает код выхода (0 — успех). */
async function runSetup(file) {
  if (process.platform === 'win32') {
    // Start-Process -Verb RunAs показывает окно UAC; отказ пользователя даёт код 1223
    const script =
      "$ErrorActionPreference='Stop'; try { $p = Start-Process -FilePath $env:HUB_FILE -Verb RunAs -Wait -PassThru; exit $p.ExitCode } catch { exit 1223 }";
    return run('powershell.exe', [...PS_ARGS, script], { HUB_FILE: file });
  }
  if (process.platform === 'darwin') return run('/usr/bin/open', ['-W', file]);
  return run('xdg-open', [file]);
}

/** Версия установленного пакета macOS по идентификатору квитанции (pkgutil), либо null. */
function receiptVersion(id) {
  return new Promise((resolve) => {
    if (process.platform !== 'darwin' || !/^[A-Za-z0-9._-]+$/.test(id)) return resolve(null);
    execFile('/usr/sbin/pkgutil', ['--pkg-info', id], (err, out) => {
      const m = !err && /version:\s*(\S+)/.exec(String(out));
      resolve(m ? m[1] : null);
    });
  });
}

/** Windows: находит запись об удалении в реестре и запускает деинсталлятор. */
async function runUninstaller(name, vendor) {
  if (process.platform !== 'win32') return 404;
  const script = `
$ErrorActionPreference='Stop'
$n=$env:HUB_NAME; $v=$env:HUB_VENDOR
$keys='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
$e = Get-ItemProperty $keys -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -and ($_.DisplayName -eq $n -or $_.DisplayName.StartsWith($n + ' ')) -and (-not $_.Publisher -or -not $v -or $_.Publisher -like ('*' + $v + '*')) } | Select-Object -First 1
if (-not $e) { exit 404 }
$s = if ($e.QuietUninstallString) { $e.QuietUninstallString } else { $e.UninstallString + ' /SILENT' }
if ($s -match '^\\s*"([^"]+)"\\s*(.*)$') { $exe=$matches[1]; $a=$matches[2] } else { exit 404 }
try { $p = Start-Process -FilePath $exe -ArgumentList $a -Verb RunAs -Wait -PassThru; exit $p.ExitCode } catch { exit 1223 }`;
  return run('powershell.exe', [...PS_ARGS, script], { HUB_NAME: name, HUB_VENDOR: vendor || '' });
}

/** Разрешаем удалять только бандлы .vst3 / .app в стандартных системных папках плагинов. */
function isRemovable(p) {
  // Пути macOS всегда разбираем как POSIX, на какой бы системе ни шла проверка
  const full = path.posix.normalize(String(p));
  if (!full.startsWith('/')) return false;
  const low = full.toLowerCase();
  const dir = path.posix.dirname(full);
  if (low.endsWith('.vst3')) return path.posix.basename(dir).toLowerCase() === 'vst3';
  if (low.endsWith('.app')) return dir === '/Applications';
  return false;
}

/** macOS: удаляет бандлы с запросом пароля администратора. */
async function removePaths(paths) {
  for (const p of paths) {
    if (!isRemovable(p)) throw new Error(`refuse: ${p}`);
    if (!fs.existsSync(p)) continue;
    const code = await run('/usr/bin/osascript', [
      '-e', 'on run argv',
      '-e', 'do shell script "rm -rf " & quoted form of (item 1 of argv) with administrator privileges',
      '-e', 'end run',
      p,
    ]);
    if (code !== 0) return code;
  }
  return 0;
}

module.exports = { runSetup, receiptVersion, runUninstaller, removePaths, expandPath, isRemovable };
