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

/** Запускает установщик как обычную программу (окно, запрос прав, предупреждение SmartScreen) и ждёт его закрытия. Код 0 — успех. */
async function runSetup(file) {
  if (process.platform === 'win32') {
    // start идёт через ShellExecute: система сама показывает запрос администратора и предупреждение о неподписанном файле
    if (/["\r\n]/.test(file)) return 1;
    return new Promise((resolve) => {
      let child;
      try {
        child = spawn('cmd.exe', ['/d', '/s', '/c', `start "" /wait "${file}"`], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' });
      } catch {
        return resolve(1);
      }
      child.on('error', () => resolve(1));
      child.on('exit', (code) => resolve(code === null ? 1 : code));
    });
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

const INNO_DIRS = [
  '%ProgramW6432%\\Common Files\\VST3',
  '%CommonProgramFiles%\\VST3',
  '%CommonProgramFiles(x86)%\\VST3',
  '%LOCALAPPDATA%\\Programs\\Common\\VST3',
];

function nameMatches(appName, name) {
  const esc = String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}([^\\p{L}\\p{N}]|$)`, 'iu').test(appName);
}

/**
 * Inno Setup кладёт деинсталлятор рядом с плагином под безликим именем unins000.exe, unins001.exe…
 * Название приложения записано в заголовке unins00N.dat (после 64 байт сигнатуры и 128 байт AppId).
 * Возвращает путь к подходящему unins00N.exe или null.
 */
function listInnoUninstallers(dirs = INNO_DIRS) {
  const out = [];
  const seen = new Set();
  for (const raw of dirs) {
    const dir = expandPath(raw);
    if (seen.has(dir.toLowerCase())) continue;
    seen.add(dir.toLowerCase());
    let list;
    try {
      list = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const f of list.sort()) {
      if (!/^unins\d+\.dat$/i.test(f)) continue;
      const exe = path.join(dir, f.replace(/\.dat$/i, '.exe'));
      if (!fs.existsSync(exe)) continue;
      try {
        const fd = fs.openSync(path.join(dir, f), 'r');
        const head = Buffer.alloc(320);
        fs.readSync(fd, head, 0, 320, 0);
        fs.closeSync(fd);
        const clean = (b) => b.toString('utf8').split('\0')[0].replace(/[^\p{L}\p{N} ._()-]/gu, '?');
        out.push({ exe, appName: clean(head.subarray(192, 320)), appId: clean(head.subarray(64, 192)) });
      } catch {
        /* пропускаем нечитаемый файл */
      }
    }
  }
  return out;
}

function describeUninstallers() {
  const l = listInnoUninstallers();
  return l.length ? l.map((x) => `${path.basename(x.exe)}: «${x.appName}»`).join('; ') : '';
}

function findInnoUninstaller(name, dirs = INNO_DIRS) {
  for (const u of listInnoUninstallers(dirs)) if (u.appName && nameMatches(u.appName, name)) return u.exe;
  return null;
}

/** Windows: находит деинсталлятор плагина (по заголовку .dat, затем по реестру) и запускает его. */
async function runUninstaller(name, vendor) {
  if (process.platform !== 'win32') return 404;
  const direct = findInnoUninstaller(name);
  const script = `
$ErrorActionPreference='Stop'
$exe=$env:HUB_EXE; $a='/SILENT'
if (-not $exe) {
  $n=$env:HUB_NAME; $v=$env:HUB_VENDOR
  $keys='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
  $e = Get-ItemProperty $keys -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -and ($_.DisplayName -match ('(?i)(^|[^\\p{L}\\p{N}])' + [regex]::Escape($n) + '([^\\p{L}\\p{N}]|$)')) -and (-not $_.Publisher -or -not $v -or $_.Publisher -like ('*' + $v + '*')) -and ($_.UninstallString -or $_.QuietUninstallString) } | Select-Object -First 1
  if (-not $e) { exit 404 }
  $s = if ($e.QuietUninstallString) { $e.QuietUninstallString } else { $e.UninstallString + ' /SILENT' }
  if ($s -match '^\\s*"([^"]+)"\\s*(.*)$') { $exe=$matches[1]; $a=$matches[2] } else { exit 404 }
}
try { $p = Start-Process -FilePath $exe -ArgumentList $a -Verb RunAs -Wait -PassThru; exit $p.ExitCode } catch { exit 1223 }`;
  return run('powershell.exe', [...PS_ARGS, script], { HUB_NAME: name, HUB_VENDOR: vendor || '', HUB_EXE: direct || '' });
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

module.exports = { run: runSetup, runSetup, receiptVersion, runUninstaller, removePaths, expandPath, isRemovable, findInnoUninstaller, describeUninstallers };
