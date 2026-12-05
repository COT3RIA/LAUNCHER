'use strict';

const $ = (sel) => document.querySelector(sel);
const busy = new Map(); // id -> последнее событие прогресса
let data = null;
let toastTimer = null;

/** Создание элемента без innerHTML: весь текст попадает в DOM как текст. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

function fmtMB(bytes) {
  return (bytes / 1048576).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' МБ';
}

function hueOf(name) {
  let n = 0;
  for (const ch of name) n = (n * 31 + ch.codePointAt(0)) % 360;
  return n;
}

function showToast(message) {
  const t = $('#toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 8000);
}

function progressText(p) {
  switch (p.phase) {
    case 'download':
      return p.total ? `Загрузка: ${fmtMB(p.received)} из ${fmtMB(p.total)}` : `Загрузка: ${fmtMB(p.received)}`;
    case 'verify': return 'Проверка контрольной суммы…';
    case 'extract': return 'Распаковка…';
    case 'install': return 'Установка…';
    default: return 'Подготовка…';
  }
}

function updateProgress(id) {
  const card = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
  const p = busy.get(id);
  if (!card || !p) return;
  const bar = card.querySelector('.bar');
  const fill = card.querySelector('.bar > i');
  const label = card.querySelector('.progress small');
  const determinate = p.phase === 'download' && p.total > 0;
  bar.classList.toggle('indeterminate', !determinate);
  fill.style.width = determinate ? `${Math.min(100, (p.received / p.total) * 100)}%` : '';
  label.textContent = progressText(p);
}

const STATUS = {
  installed: (p) => ['installed', `Установлен · ${p.installedVersion}`],
  update: (p) => ['update', `Доступно обновление: ${p.installedVersion} → ${p.version}`],
  available: () => ['', 'Не установлен'],
  unsupported: () => ['', 'Нет сборки для вашей системы'],
};

function card(p) {
  const isBusy = busy.has(p.id);
  const [chipClass, chipText] = STATUS[p.status](p);

  const icon = h('div', { class: 'icon', 'aria-hidden': 'true' });
  icon.style.setProperty('--hue', hueOf(p.name));
  if (p.icon) icon.append(h('img', { src: p.icon, alt: '' }));
  else icon.append(p.name.trim().charAt(0).toUpperCase());

  const info = h(
    'div',
    { class: 'info' },
    h('div', { class: 'title' }, h('h2', {}, p.name), h('span', { class: 'ver' }, `v${p.version.replace(/^v/i, '')}`),
      p.vendor && h('span', { class: 'vendor' }, p.vendor)),
    p.description && h('p', { class: 'desc' }, p.description),
    h('span', { class: `chip ${chipClass}` }, chipText),
    p.size ? h('span', { class: 'vendor' }, ` · ${fmtMB(p.size)}`) : null,
    p.changelog && h('details', {}, h('summary', {}, 'Что нового'), h('pre', {}, p.changelog))
  );

  const side = h('div', { class: 'side' });
  if (isBusy) {
    side.append(h('button', { class: 'btn', type: 'button', onclick: () => window.launcher.cancel(p.id) }, 'Отмена'));
  } else {
    if (p.status === 'available') side.append(h('button', { class: 'btn primary', type: 'button', onclick: () => run(p.id) }, 'Установить'));
    if (p.status === 'update') side.append(h('button', { class: 'btn primary', type: 'button', onclick: () => run(p.id) }, 'Обновить'));
    if (p.status === 'installed') side.append(h('button', { class: 'btn', type: 'button', onclick: () => run(p.id) }, 'Переустановить'));
    if (p.status === 'installed' || p.status === 'update') {
      side.append(h('button', { class: 'btn danger', type: 'button', onclick: () => remove(p) }, 'Удалить'));
    }
    if (p.homepage) side.append(h('button', { class: 'btn ghost', type: 'button', onclick: () => window.launcher.openLink(p.homepage) }, 'Сайт'));
  }

  const li = h('li', { class: 'card', 'data-id': p.id }, icon, info, side);
  if (isBusy) {
    li.append(h('div', { class: 'progress' }, h('div', { class: 'bar indeterminate' }, h('i')), h('small', {}, 'Подготовка…')));
  }
  return li;
}

function render() {
  const list = $('#list');
  const state = $('#state');
  list.replaceChildren();

  if (!data) return;
  $('#appName').textContent = data.appName || 'Plugin Launcher';
  document.title = data.appName || 'Plugin Launcher';
  $('#vstPath').textContent = `Плагины устанавливаются в: ${data.vst3Dir}`;

  const banner = $('#banner');
  banner.hidden = !data.offline;
  if (data.offline) {
    banner.textContent = `Нет связи с каталогом (${data.offlineReason}). Показана последняя сохранённая версия списка.`;
  }

  if (!data.plugins.length) {
    state.hidden = false;
    state.className = 'state';
    state.textContent = 'В каталоге пока нет плагинов.';
  } else {
    state.hidden = true;
    for (const p of data.plugins) list.append(card(p));
    for (const id of busy.keys()) updateProgress(id);
  }

  const updates = data.plugins.filter((p) => p.status === 'update').length;
  const all = $('#btnUpdateAll');
  all.hidden = updates === 0;
  all.textContent = `Обновить все (${updates})`;
  all.disabled = busy.size > 0;
}

async function load() {
  $('#btnRefresh').disabled = true;
  const res = await window.launcher.list();
  $('#btnRefresh').disabled = false;
  if (!res.ok) {
    data = null;
    $('#list').replaceChildren();
    $('#banner').hidden = true;
    const state = $('#state');
    state.hidden = false;
    state.className = 'state error';
    state.textContent = `Не удалось загрузить каталог: ${res.error}`;
    return;
  }
  data = res;
  render();
}

async function run(id) {
  busy.set(id, { phase: 'start' });
  render();
  const res = await window.launcher.install(id);
  busy.delete(id);
  if (!res.ok && !res.cancelled) showToast(res.error);
  await load();
  return res.ok;
}

async function remove(p) {
  if (!confirm(`Удалить «${p.name}»?`)) return;
  const res = await window.launcher.uninstall(p.id);
  if (!res.ok) showToast(res.error);
  await load();
}

async function updateAll() {
  for (const p of data.plugins.filter((x) => x.status === 'update')) {
    if (!(await run(p.id))) break;
  }
}

window.launcher.onProgress((e) => {
  busy.set(e.id, e);
  updateProgress(e.id);
});

$('#btnRefresh').addEventListener('click', load);
$('#btnUpdateAll').addEventListener('click', updateAll);
$('#btnFolder').addEventListener('click', async () => {
  const res = await window.launcher.openFolder();
  if (!res.ok) showToast(res.error);
});

load();
