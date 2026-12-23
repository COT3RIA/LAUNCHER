'use strict';
/**
 * Сообщения main-процесса на двух языках. Язык переключает окно лаунчера (IPC app:setLang).
 * По умолчанию русский.
 */
const M = {
  // zip
  zipTruncated: { ru: 'Повреждённый zip: неожиданный конец файла', en: 'Corrupted zip: unexpected end of file' },
  zipNotZip: { ru: 'Файл не является zip-архивом', en: 'The file is not a zip archive' },
  zip64: { ru: 'ZIP64 не поддерживается', en: 'ZIP64 is not supported' },
  zipCorruptDir: { ru: 'Повреждённый zip: ошибка в оглавлении', en: 'Corrupted zip: bad central directory' },
  zipCorruptHeader: { ru: 'Повреждённый zip: неверный заголовок файла', en: 'Corrupted zip: bad file header' },
  zipUnsafePath: { ru: 'Небезопасный путь в архиве: {path}', en: 'Unsafe path in archive: {path}' },
  zipMethod: { ru: 'Неподдерживаемый метод сжатия: {method}', en: 'Unsupported compression method: {method}' },
  zipEncrypted: { ru: 'Зашифрованные архивы не поддерживаются', en: 'Encrypted archives are not supported' },
  zipUnsafeLink: { ru: 'Небезопасная ссылка в архиве: {name}', en: 'Unsafe link in archive: {name}' },
  zipTooBig: { ru: 'Архив слишком большой после распаковки', en: 'The archive is too large once unpacked' },
  // manifest
  manifestBad: { ru: 'Неверный формат манифеста: нет списка plugins', en: 'Invalid manifest format: no "plugins" list' },
  timeout: { ru: 'Сервер не ответил вовремя', en: 'The server did not respond in time' },
  noConnection: { ru: 'Нет соединения с сервером манифеста', en: 'Cannot reach the manifest server' },
  manifestHttps: { ru: 'Адрес манифеста должен начинаться с https://', en: 'The manifest address must start with https://' },
  manifestStatus: { ru: 'Сервер манифеста вернул {status}', en: 'The manifest server returned {status}' },
  // installer
  fsBusy: {
    ru: 'Не удалось записать файлы плагина. Закройте DAW (плагин может быть загружен) и повторите.',
    en: 'Could not write the plugin files. Close your DAW (the plugin may be loaded) and try again.',
  },
  noSpace: { ru: 'Недостаточно места на диске', en: 'Not enough disk space' },
  refuseDelete: { ru: 'Отказ удалять путь вне папки VST3: {file}', en: 'Refusing to delete a path outside the VST3 folder: {file}' },
  unsafeUrl: { ru: 'Небезопасный адрес загрузки', en: 'Unsafe download address' },
  downloadStatus: { ru: 'Сервер вернул {status} при загрузке', en: 'The server returned {status} while downloading' },
  emptyResponse: { ru: 'Пустой ответ сервера', en: 'Empty server response' },
  checksum: {
    ru: 'Контрольная сумма не совпала: файл повреждён или подменён. Установка отменена.',
    en: 'Checksum mismatch: the file is corrupted or has been tampered with. Installation cancelled.',
  },
  noBuild: { ru: 'Для вашей системы нет сборки этого плагина', en: 'There is no build of this plugin for your system' },
  noInstaller: { ru: 'В архиве нет установщика (.exe / .pkg)', en: 'The archive contains no installer (.exe / .pkg)' },
  setupUnchanged: { ru: 'Установщик закрылся без изменений. Прежняя версия осталась на месте.', en: 'Setup closed without changes. The previous version is still installed.' },
  setupFailed: { ru: 'Установка не завершена: установщик закрыт или отменён', en: 'Setup did not finish: the installer was closed or cancelled' },
  setupIncomplete: { ru: 'Установщик закрылся, но плагин не обновился', en: 'The installer closed but the plugin was not updated' },
  noUninstaller: { ru: 'Не нашёл удаление плагина. Удалите его через настройки системы', en: 'Could not find the uninstaller. Remove it via system settings' },
  uninstallFailed: { ru: 'Удаление не завершено', en: 'Uninstall did not finish' },
  network: { ru: 'Соединение с GitHub прервалось. Проверьте интернет и попробуйте ещё раз', en: 'The connection to GitHub was interrupted. Check your internet and try again' },
  noVst3: { ru: 'В архиве нет файлов .vst3', en: 'The archive contains no .vst3 files' },
  emptyKit: { ru: 'В архиве кита нет файлов', en: 'The kit archive is empty' },
  folderTaken: {
    ru: 'Папка «{folder}» уже существует и не принадлежит лаунчеру. Переименуйте её или выберите другую папку для китов.',
    en: 'The folder "{folder}" already exists and does not belong to the launcher. Rename it or choose another kits folder.',
  },
  notInstalled: { ru: 'Это не установлено', en: 'This is not installed' },
  // main
  cancelled: { ru: 'Установка отменена', en: 'Installation cancelled' },
  noManifestUrl: { ru: 'В config.json не указан manifestUrl', en: 'manifestUrl is not set in config.json' },
  pluginNotFound: { ru: 'Плагин не найден в каталоге. Обновите список.', en: 'Plugin not found in the catalog. Refresh the list.' },
  alreadyRunning: { ru: 'Установка уже идёт', en: 'Installation is already in progress' },
  waitInstall: { ru: 'Дождитесь окончания установки', en: 'Wait until the installation finishes' },
  httpsOnly: { ru: 'Разрешены только https-ссылки', en: 'Only https links are allowed' },
  // guide
  noGuide: { ru: 'У этого плагина нет гайда', en: 'This plugin has no guide' },
  guideStatus: { ru: 'Не удалось загрузить гайд (код {status})', en: 'Could not load the guide (status {status})' },
  guideTooBig: { ru: 'Гайд слишком большой', en: 'The guide is too large' },
};

let lang = 'ru';

function setLang(l) {
  lang = l === 'en' ? 'en' : 'ru';
}

function getLang() {
  return lang;
}

function t(key, params = {}) {
  const m = M[key];
  if (!m) return key;
  return m[lang].replace(/\{(\w+)\}/g, (_, k) => (params[k] === undefined ? '' : String(params[k])));
}

module.exports = { t, setLang, getLang };
