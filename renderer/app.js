'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const L = window.launcher;
const STR = window.STR;

/* ---------- хранилище, язык ---------- */
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* хранилище недоступно — не страшно */
    }
  },
};

function detectLang() {
  const saved = store.get('lang', '');
  if (saved === 'ru' || saved === 'en') return saved;
  return (navigator.language || '').toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

let lang = detectLang();

function t(key, params = {}) {
  const s = (STR[lang] && STR[lang][key]) ?? STR.ru[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] === undefined ? '' : String(params[k])));
}

/** Поле манифеста: строка или объект {ru, en}. */
function loc(v) {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') return v[lang] || v.en || v.ru || '';
  return '';
}

/* ---------- мелкие помощники ---------- */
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

const ICON = {
  download: ['M12 4v11', 'M7.5 11.5L12 16l4.5-4.5', 'M5 20h14'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  folder: ['M3 7.5A2.5 2.5 0 015.5 5H9l2 2.2h7.5A2.5 2.5 0 0121 9.7v7.8a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 17.5v-10z'],
  doc: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M9 12h6', 'M9 15.5h6', 'M9 19h3'],
  dots: ['M12 5.5v.01', 'M12 12v.01', 'M12 18.5v.01'],
  search: ['M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13z', 'M20 20l-4.8-4.8'],
  chevron: ['M6.5 9.5L12 15l5.5-5.5'],
  arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
  sliders: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 4.5v5', 'M9 14.5v5'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  refresh: ['M20 11a8 8 0 10-2.3 5.7', 'M20 5v6h-6'],
  globe: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M3 12h18', 'M12 3c2.6 2.4 4 5.6 4 9s-1.4 6.6-4 9c-2.6-2.4-4-5.6-4-9s1.4-6.6 4-9z'],
  trash: ['M4 7h16', 'M9 7V4.5h6V7', 'M6.5 7l.8 12.5h9.4L17.5 7', 'M10 11v5', 'M14 11v5'],
  info: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M12 11v5.5', 'M12 7.6v.01'],
  power: ['M12 3v8', 'M6.6 6.8a8 8 0 1010.8 0'],
  warn: ['M12 4l9 16H3z', 'M12 10v4.5', 'M12 17.2v.01'],
};

function icon(name, size = 16, width = 2) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', name === 'dots' ? '3.4' : String(width));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const d of ICON[name]) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

/** Две четырёхконечные искры, как на логотипе. */
function sparkle() {
  const ns = 'http://www.w3.org/2000/svg';
  const star = (cx, cy, r) =>
    `M${cx} ${cy - r}Q${cx} ${cy} ${cx + r} ${cy}Q${cx} ${cy} ${cx} ${cy + r}Q${cx} ${cy} ${cx - r} ${cy}Q${cx} ${cy} ${cx} ${cy - r}Z`;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 40');
  svg.setAttribute('width', '92');
  svg.setAttribute('height', '77');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', star(19, 23, 17) + star(39, 9, 8));
  p.setAttribute('fill', 'currentColor');
  svg.append(p);
  return svg;
}

function fmtMB(bytes) {
  const n = (bytes / 1048576).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1 });
  return `${n} ${t('mb')}`;
}

/** Оттенок заглушки: красно-розово-оранжевая гамма, в тон логотипу. */
function hueOf(name) {
  let n = 0;
  for (const ch of name) n = (n * 31 + ch.codePointAt(0)) % 360;
  return (335 + (n % 80)) % 360;
}

let toastTimer = null;
function toast(message, kind = 'error') {
  const el = $('#toast');
  el.textContent = message;
  el.className = `toast ${kind}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 8000);
}

/* ---------- состояние ---------- */
const state = {
  data: null,
  loadError: '',
  loading: true,
  tab: store.get('tab', 'plugins') === 'kits' ? 'kits' : 'plugins',
  filter: { plugins: 'all', kits: 'all' },
  query: '',
  busy: new Map(), // "kind:id" -> событие прогресса
  bulk: null,
  animate: true,
};

const keyOf = (kind, id) => `${kind}:${id}`;
const isInstalled = (p) => p.status === 'installed' || p.status === 'update';

function visibleItems(kind) {
  const list = state.data ? state.data[kind] : [];
  const q = state.query.trim().toLowerCase();
  const f = state.filter[kind];
  return list.filter((p) => {
    if (f === 'installed' && !isInstalled(p)) return false;
    if (f === 'updates' && p.status !== 'update') return false;
    if (q && ![p.name, loc(p.tagline), loc(p.description)].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
}

/* ---------- всплывающее меню ---------- */
let menuEl = null;
let menuAnchor = null;

function closeMenu() {
  if (!menuEl) return;
  menuEl.remove();
  menuEl = null;
  if (menuAnchor) menuAnchor.setAttribute('aria-expanded', 'false');
  menuAnchor = null;
  document.removeEventListener('pointerdown', onMenuOutside, true);
  document.removeEventListener('keydown', onMenuKey, true);
}

function onMenuOutside(e) {
  if (menuEl && !menuEl.contains(e.target) && !(menuAnchor && menuAnchor.contains(e.target))) closeMenu();
}

function onMenuKey(e) {
  if (!menuEl) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    const a = menuAnchor;
    closeMenu();
    if (a) a.focus();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const items = [...menuEl.querySelectorAll('.menu-item')];
    const i = items.indexOf(document.activeElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next].focus();
  }
}

/** items: {label, sub, icon, danger, active, onclick} | {header} | {footer} | {sep: true} */
function openMenu(anchor, items) {
  if (menuEl && menuAnchor === anchor) return closeMenu();
  closeMenu();
  const el = h('div', { class: 'menu', role: 'menu' });
  for (const it of items) {
    if (it.sep) el.append(h('div', { class: 'sep' }));
    else if (it.toggle) {
      const row = h('button', {class:'menu-item win-toggle',type:'button',role:'menuitemcheckbox',
        'aria-checked':String(it.checked),'aria-disabled':String(it.disabled)},
        h('span',{class:'mi-text'},it.label),h('span',{class:'toggle-track','aria-hidden':'true'}));
      row.addEventListener('click',async () => {
        if (row.getAttribute('aria-disabled') === 'true') return;
        const enabled = row.getAttribute('aria-checked') !== 'true';
        row.setAttribute('aria-disabled','true');
        try {
          const result = await L.changeWindowsOption(it.toggle,enabled);
          if (!result.ok) return toast(result.error);
          row.setAttribute('aria-checked',String(result[it.toggle]));
          if (result[it.toggle] !== enabled) toast(t('loginBlocked'));
        } catch (e) { toast(e.message); }
        finally { row.setAttribute('aria-disabled','false'); }
      });
      el.append(row);
    }
    else if (it.header !== undefined) el.append(h('div', { class: 'menu-head' }, it.header));
    else if (it.footer !== undefined) el.append(h('div', { class: 'menu-foot' }, it.footer));
    else {
      el.append(
        h(
          'button',
          {
            class: `menu-item${it.danger ? ' danger' : ''}${it.active ? ' active' : ''}`,
            type: 'button',
            role: 'menuitem',
            onclick: () => {
              closeMenu();
              if (it.onclick) it.onclick();
            },
          },
          it.icon ? icon(it.icon, 16) : null,
          h('span', { class: 'mi-text' }, h('span', {}, it.label), it.sub ? h('span', { class: 'mi-sub' }, it.sub) : null),
          it.active ? h('span', { class: 'check' }, icon('check', 15, 2.6)) : null
        )
      );
    }
  }
  document.body.append(el);
  const r = anchor.getBoundingClientRect();
  const mw = el.offsetWidth;
  const mh = el.offsetHeight;
  let left = Math.min(Math.max(8, r.right - mw), window.innerWidth - mw - 8);
  let top = r.bottom + 6;
  if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  menuEl = el;
  menuAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  setTimeout(() => {
    document.addEventListener('pointerdown', onMenuOutside, true);
    document.addEventListener('keydown', onMenuKey, true);
  });
  const first = el.querySelector('.menu-item');
  if (first && document.activeElement && document.activeElement !== document.body) first.focus();
}

/* ---------- окна: информация и подтверждение ---------- */
let modalOpener = null;
let modalUrl = '';

function openModal({ title, node, url, opener }) {
  closeMenu();
  modalOpener = opener || null;
  modalUrl = url || '';
  $('#modalTitle').textContent = title;
  $('#modalBrowser').hidden = !url;
  const body = $('#modalBody');
  body.replaceChildren(node);
  body.scrollTop = 0;
  $('#modal').hidden = false;
  $('#modalClose').focus();
}

function closeModal() {
  $('#modal').hidden = true;
  $('#modalBody').replaceChildren();
  if (modalOpener && document.contains(modalOpener)) modalOpener.focus();
  modalOpener = null;
}

function askConfirm({ title, text, ok }) {
  return new Promise((resolve) => {
    const box = $('#dialog');
    $('#dialogTitle').textContent = title;
    $('#dialogText').textContent = text;
    $('#dialogOk').textContent = ok;
    box.hidden = false;
    $('#dialogCancel').focus();
    const finish = (value) => {
      box.hidden = true;
      $('#dialogOk').removeEventListener('click', onOk);
      $('#dialogCancel').removeEventListener('click', onNo);
      box.removeEventListener('click', onBg);
      document.removeEventListener('keydown', onKey, true);
      resolve(value);
    };
    const onOk = () => finish(true);
    const onNo = () => finish(false);
    const onBg = (e) => e.target === box && finish(false);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        finish(false);
      }
    };
    $('#dialogOk').addEventListener('click', onOk);
    $('#dialogCancel').addEventListener('click', onNo);
    box.addEventListener('click', onBg);
    document.addEventListener('keydown', onKey, true);
  });
}

/* ---------- карточки ---------- */
function busyView(b) {
  switch (b.phase) {
    case 'download':
      if (b.total > 0) {
        const pct = Math.min(100, Math.round((b.received / b.total) * 100));
        return { pct, label: `${pct}%` };
      }
      return { pct: null, label: fmtMB(b.received || 0) };
    case 'verify': return { pct: 100, label: t('pVerify') };
    case 'extract': return { pct: 100, label: t('pExtract') };
    case 'install': return { pct: 100, label: t('pInstall') };
    case 'setup': return { pct: null, label: t('pSetup') };
    default: return { pct: null, label: t('pPrep') };
  }
}

function paintBusy(pill, b) {
  const { pct, label } = busyView(b);
  pill.classList.toggle('indeterminate', pct === null);
  pill.firstChild.style.width = pct === null ? '' : `${pct}%`;
  pill.lastChild.textContent = label;
}

function updateBusy(key) {
  const b = state.busy.get(key);
  const pill = document.querySelector(`[data-key="${CSS.escape(key)}"] .pill.busy`);
  if (b && pill) paintBusy(pill, b);
}

function bindSpin(area, path) {
  // 10 x 10 transparent WebP atlas. The browser never advances it on its own.
  const still = area.firstElementChild;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let sheet, canvas, raf, current = 0, active = false;
  function reset() {
    cancelAnimationFrame(raf);
    current = 0;
    active = false;
    still.hidden = false;
    if (canvas) canvas.remove();
    canvas = sheet = null;
  }
  function draw(index) {
    if (current === index) return;
    current = index;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 400, 400);
    ctx.drawImage(sheet, index % 10 * 400, Math.floor(index / 10) * 400,
      400, 400, 0, 0, 400, 400);
    still.hidden = true;
  }
  function play() {
    if (active) return;
    const ready = canvas && sheet;
    reset();
    if (reduced.matches) return;
    active = true;
    sheet = ready || new Image();
    const image = sheet;
    function begin() {
      if (!active || image !== sheet || !area.isConnected) return;
      canvas = document.createElement('canvas');
      canvas.width = canvas.height = 400;
      canvas.setAttribute('aria-hidden', 'true');
      area.append(canvas);
      const start = performance.now();
      function tick(now) {
        if (!area.isConnected || reduced.matches) return reset();
        draw(Math.floor(Math.max(0, now - start) / 40) % 100);
        raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);
    }
    if (ready) return begin();
    image.onload = begin;
    image.onerror = () => { if (image === sheet) reset(); };
    image.src = path + '.webp';
  }
  function stop() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(raf);
    if (!current || reduced.matches) return reset();
    const offset = current > 50 ? current - 100 : current;
    const duration = 140 + 8 * Math.abs(offset);
    const start = performance.now();
    function settle(now) {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1 || !area.isConnected || reduced.matches) return reset();
      const remaining = offset * (1 - t * t * (3 - 2 * t));
      draw((100 + Math.round(remaining)) % 100);
      raf = requestAnimationFrame(settle);
    }
    raf = requestAnimationFrame(settle);
  }
  area.addEventListener('pointerenter', play);
  area.addEventListener('pointerleave', stop);
  area.addEventListener('pointercancel', stop);
  area.addEventListener('focus', play);
  area.addEventListener('blur', stop);
}

function artBlock(p, kind) {
  const art = h('div', { class: 'art' });
  const placeholder = () =>
    h('div', { class: 'art-ph' }, h('span', {}, p.name.trim().charAt(0).toUpperCase()));
  const id = p.id;
  if (kind === 'plugins' && ['atm','cam','reelrec'].includes(id)) {
    const path = 'spins/' + id;
    art.classList.add('spin-art', 'spin-' + id);
    art.tabIndex = 0;
    art.append(h('img', {src: path + '.png', alt: p.name, draggable: 'false'}));
    bindSpin(art, path);
  } else if (p.art) {
    const img = h('img', { src: p.art, alt: '', loading: 'lazy', draggable: 'false' });
    img.addEventListener('error', () => img.replaceWith(placeholder()));
    art.append(img);
  } else {
    art.append(placeholder());
  }
  const badge = loc(p.badge);
  if (badge) art.append(h('span', { class: 'badge' }, badge));
  art.style.setProperty('--h', hueOf(p.name));
  return art;
}

function guideButton(kind, p) {
  return h(
    'button',
    { class: 'btn-guide', type: 'button', 'aria-label': t('guide'), onclick: (e) => openGuide(kind, p, e.currentTarget) },
    h('span', { class: 'tile' }, icon('doc', 15, 1.8)),
    h('span', { class: 'label' }, t('guide'))
  );
}

function actionPill(kind, p) {
  const pill = (cls, label, ic, onclick) =>
    h(onclick ? 'button' : 'div', { class: `pill ${cls}${onclick ? '' : ' static'}`, type: onclick ? 'button' : null, onclick }, ic ? icon(ic, 15, 2.4) : null, label);
  switch (p.status) {
    case 'available': return pill('dl', t('download'), 'download', () => run(kind, p.id));
    case 'update': return pill('up', t('update'), 'refresh', () => run(kind, p.id));
    case 'installed':
      return kind === 'kits'
        ? pill('ok', t('openFolder'), 'folder', () => reveal(kind, p))
        : pill('ok', t('installed'), 'check', null);
    default: return pill('off', t('unsupported'), null, null);
  }
}

function footOf(kind, p) {
  const foot = h('div', { class: 'foot' });
  if (p.guide) foot.append(guideButton(kind, p));
  const b = state.busy.get(keyOf(kind, p.id));
  if (b) {
    const pill = h('div', { class: 'pill busy', role: 'progressbar' }, h('i'), h('span'));
    paintBusy(pill, b);
    foot.append(
      pill,
      h('button', { class: 'stop', type: 'button', 'aria-label': t('cancelAria'), onclick: () => L.cancel(kind, p.id) }, icon('close', 15, 2.4))
    );
  } else {
    foot.append(actionPill(kind, p));
  }
  return foot;
}

function cardMenu(kind, p, anchor) {
  const items = [{ header: `v${p.version.replace(/^v/i, '')}${p.size ? ` · ${fmtMB(p.size)}` : ''}` }];
  if (p.guide) items.push({ label: t('guide'), icon: 'doc', onclick: () => openGuide(kind, p, anchor) });
  if (loc(p.changelog)) items.push({ label: t('whatsNew'), icon: 'info', onclick: () => showChangelog(p, anchor) });
  if (isInstalled(p)) {
    items.push({ label: kind === 'kits' ? t('openFolder') : t('showInFolder'), icon: 'folder', onclick: () => reveal(kind, p) });
    items.push({ label: kind === 'kits' ? t('redownload') : t('reinstall'), icon: 'refresh', onclick: () => run(kind, p.id) });
  }
  if (p.homepage) items.push({ label: t('website'), icon: 'globe', onclick: () => L.openLink(p.homepage) });
  if (isInstalled(p)) {
    items.push({ sep: true });
    items.push({ label: t('remove'), icon: 'trash', danger: true, onclick: () => remove(kind, p) });
  }
  return items;
}

function card(kind, p, index = 0) {
  const kebab = h('button', { class: 'kebab', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': p.name }, icon('dots', 18));
  kebab.addEventListener('click', () => openMenu(kebab, cardMenu(kind, p, kebab)));

  const upgrade = p.status === 'update';
  const meta = h(
    'div',
    { class: 'meta' },
    upgrade ? h('b', {}, `v${p.installedVersion.replace(/^v/i, '')} → v${p.version.replace(/^v/i, '')}`) : `v${(p.installedVersion || p.version).replace(/^v/i, '')}`,
    p.size ? ` · ${fmtMB(p.size)}` : ''
  );

  const li = h(
    'li',
    { class: `card${state.animate ? ' enter' : ''}`, 'data-key': keyOf(kind, p.id) },
    h('h2', { title: p.name }, p.name),
    h('p', { class: 'tag' }, loc(p.tagline) || p.vendor || ''),
    kebab,
    artBlock(p, kind),
    meta,
    footOf(kind, p)
  );
  li.style.setProperty('--i', String(Math.min(index, 12)));
  return li;
}

function skeletons() {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 8; i++) {
    const li = h('li', { class: `card skel${state.animate ? ' enter' : ''}`, 'aria-hidden': 'true' }, h('div', { class: 'sk t' }), h('div', { class: 'sk s' }), h('div', { class: 'sk a' }), h('div', { class: 'sk p' }));
    li.style.setProperty('--i', String(i));
    frag.append(li);
  }
  return frag;
}

function refreshCard(kind, id) {
  const p = state.data && state.data[kind].find((x) => x.id === id);
  const old = document.querySelector(`[data-key="${CSS.escape(keyOf(kind, id))}"]`);
  if (!p || !old) return;
  const wasAnimating = state.animate;
  state.animate = false;
  old.replaceWith(card(kind, p));
  state.animate = wasAnimating;
}

/* ---------- отрисовка ---------- */
function accentText(str) {
  const out = [];
  str.split(/\*([^*]+)\*/).forEach((part, i) => {
    if (!part) return;
    out.push(i % 2 ? h('em', {}, part) : part);
  });
  return out;
}

function renderBanner() {
  const el = $('#banner');
  const b = state.data && state.data.banner;
  if (!b || (b.id && store.get(`banner:${b.id}`, '') === '1')) {
    el.hidden = true;
    return;
  }
  const title = loc(b.title);
  const text = loc(b.text);
  const cta = loc(b.cta);
  const eyebrow = loc(b.eyebrow);
  el.replaceChildren(
    h('div', { class: 'banner-art' }, b.image ? h('img', { src: b.image, alt: '' }) : sparkle()),
    h('div', { class: 'banner-text' }, eyebrow ? h('div', { class: 'eyebrow' }, eyebrow) : null, h('h3', {}, accentText(title)), text ? h('p', {}, text) : null),
    b.url && cta
      ? h('button', { class: 'banner-cta', type: 'button', onclick: () => L.openLink(b.url) }, cta, icon('arrow', 16, 2.4))
      : h('span'),
    h(
      'button',
      {
        class: 'banner-x',
        type: 'button',
        'aria-label': t('bannerDismiss'),
        onclick: () => {
          if (b.id) store.set(`banner:${b.id}`, '1');
          el.hidden = true;
        },
      },
      icon('close', 14, 2.4)
    )
  );
  el.hidden = false;
}

function renderTabs() {
  for (const tab of document.querySelectorAll('.tab')) {
    const kind = tab.dataset.tab;
    tab.setAttribute('aria-selected', String(kind === state.tab));
    tab.querySelector('.dot').hidden = !(state.data && state.data[kind].some((p) => p.status === 'update'));
  }
}

function renderToolbar() {
  const kind = state.tab;
  $('#search').placeholder = t(kind === 'plugins' ? 'searchPlugins' : 'searchKits');
  const labels = {
    all: t('filterAll'),
    installed: t(kind === 'plugins' ? 'filterInstalled' : 'filterDownloaded'),
    updates: t('filterUpdates'),
  };
  $('#filterLabel').textContent = labels[state.filter[kind]];
  $('#btnFilter').setAttribute('aria-label', t('filter'));

  const bulk = $('#btnBulk');
  const pending = kind === 'plugins' && state.data ? state.data.plugins.filter((p) => p.status === 'available' || p.status === 'update') : [];
  if (!pending.length && !state.bulk) {
    bulk.hidden = true;
    return;
  }
  bulk.hidden = false;
  if (state.bulk) {
    bulk.textContent = t('bulkRunning', state.bulk);
    bulk.disabled = true;
  } else {
    bulk.textContent = t(pending.some((p) => p.status === 'available') ? 'bulkDownload' : 'bulkUpdate', { n: pending.length });
    bulk.disabled = state.busy.size > 0;
  }
}

function emptyState({ title, text, action, onAction }) {
  const el = $('#empty');
  el.replaceChildren(
    h('div', { class: 'glyph' }, icon('search', 44, 1.4)),
    h('h3', {}, title),
    text ? h('p', {}, text) : null,
    action ? h('button', { class: 'cta', type: 'button', onclick: onAction }, action) : null
  );
  el.hidden = false;
}

function renderGrid() {
  const grid = $('#grid');
  grid.replaceChildren();
  grid.className = `grid ${state.tab}`;
  $('#empty').hidden = true;

  if (state.loading && !state.data) {
    grid.append(skeletons());
    return;
  }
  if (!state.data) {
    emptyState({ title: t('loadFailed'), text: state.loadError, action: t('retry'), onAction: () => load() });
    return;
  }
  const items = visibleItems(state.tab);
  if (!items.length) {
    const total = state.data[state.tab].length;
    if (total) emptyState({ title: t('nothingFound'), text: t('nothingFoundHint') });
    else if (state.tab === 'kits') emptyState({ title: t('emptyKits'), text: t('emptyKitsHint') });
    else emptyState({ title: t('emptyPlugins') });
    return;
  }
  items.forEach((p, i) => grid.append(card(state.tab, p, i)));
  for (const key of state.busy.keys()) updateBusy(key);
}

function render() {
  renderTabs();
  renderToolbar();
  renderBanner();
  const notice = $('#notice');
  notice.hidden = !(state.data && state.data.offline);
  if (state.data && state.data.offline) notice.textContent = t('offline', { reason: state.data.offlineReason });
  renderUpdate();
  renderGrid();
  state.animate = false;
}

/* ---------- обновление самого лаунчера ---------- */
function renderUpdate() {
  const box = $('#update');
  const u = state.update;
  box.hidden = !u;
  if (!u) return;
  box.replaceChildren();
  const label = state.updating
    ? t('updLoading', { pct: state.updating.total > 0 ? `${Math.min(100, Math.round((state.updating.received / state.updating.total) * 100))}%` : fmtMB(state.updating.received || 0) })
    : t('updAvail', { v: u.version });
  const btn = h('button', { class: 'upd-btn', type: 'button', onclick: applyUpdate }, t('updBtn'));
  btn.disabled = Boolean(state.updating);
  box.append(h('span', {}, label), btn);
}

async function checkUpdate() {
  const res = await L.checkUpdate();
  if (res && res.ok && res.version) {
    state.update = res;
    renderUpdate();
  }
}

async function applyUpdate() {
  state.updating = { received: 0, total: 0 };
  renderUpdate();
  const res = await L.applyUpdate();
  state.updating = null;
  renderUpdate();
  if (res && res.ok === false) toast(res.error);
  else toast(t('updOpened'), 'ok');
}

function applyStatic() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const b of document.querySelectorAll('.lang button')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
}

/* ---------- действия ---------- */
async function load({ first = false } = {}) {
  if (first || !state.data) state.loading = true;
  if (!state.data) renderGrid();
  const res = await L.list();
  state.loading = false;
  if (!res.ok) {
    state.data = null;
    state.loadError = res.error;
  } else {
    state.data = res;
    state.loadError = '';
  }
  render();
}

async function run(kind, id) {
  const key = keyOf(kind, id);
  state.busy.set(key, { phase: 'start' });
  refreshCard(kind, id);
  renderToolbar();
  const res = await L.install(kind, id);
  state.busy.delete(key);
  if (!res.ok && !res.cancelled) toast(res.error);
  await load();
  return res.ok;
}

async function bulkInstall() {
  const list = state.data.plugins.filter((p) => p.status === 'available' || p.status === 'update');
  state.bulk = { i: 0, n: list.length };
  for (const p of list) {
    state.bulk.i += 1;
    renderToolbar();
    if (!(await run('plugins', p.id))) break;
  }
  state.bulk = null;
  renderToolbar();
}

async function remove(kind, p) {
  const ok = await askConfirm({ title: t('confirmRemove', { name: p.name }), text: t('confirmRemoveText'), ok: t('remove') });
  if (!ok) return;
  const res = await L.uninstall(kind, p.id);
  if (!res.ok) toast(res.error);
  else if (res.manual) toast(t('uninstallManual'), 'ok');
  await load();
}

async function reveal(kind, p) {
  const res = await L.reveal(kind, p.id);
  if (!res.ok) toast(res.error);
}

async function openGuide(kind, p, opener) {
  if (opener) opener.disabled = true;
  let res;
  try {
    res = await L.openGuide(kind, p.id, lang);
  } finally {
    if (opener) opener.disabled = false;
  }
  if (!res.ok) return toast(res.error);
  if (res.kind !== 'markdown') return; // обычная страница уже открыта в браузере
  openModal({
    title: t('guideOf', { name: p.name }),
    node: window.renderMarkdown(res.text, { onLink: (url) => L.openLink(url) }),
    url: res.url,
    opener,
  });
}

function showChangelog(p, opener) {
  openModal({
    title: t('whatsNewOf', { name: p.name }),
    node: window.renderMarkdown(loc(p.changelog), { onLink: (url) => L.openLink(url) }),
    opener,
  });
}

function setTab(tab) {
  if (tab === state.tab) return;
  closeMenu();
  state.tab = tab;
  store.set('tab', tab);
  state.query = '';
  $('#search').value = '';
  state.animate = true;
  render();
  $('#scroll').scrollTop = 0;
}

function setLang(next) {
  if (next === lang) return;
  lang = next;
  store.set('lang', lang);
  L.setLang(lang);
  closeMenu();
  if (!$('#modal').hidden) closeModal();
  applyStatic();
  render();
}

function filterMenu() {
  const kind = state.tab;
  const current = state.filter[kind];
  const set = (f) => () => {
    state.filter[kind] = f;
    renderToolbar();
    renderGrid();
  };
  return [
    { label: t('filterAll'), active: current === 'all', onclick: set('all') },
    { label: t(kind === 'plugins' ? 'filterInstalled' : 'filterDownloaded'), active: current === 'installed', onclick: set('installed') },
    { label: t('filterUpdates'), active: current === 'updates', onclick: set('updates') },
  ];
}

function mainMenu(options) {
  const d = state.data;
  return [
    { header: 'COTERIA HUB' },
    { label: t('menuRefresh'), icon: 'refresh', onclick: () => load() },
    { label: t('menuOpenVst'), icon: 'folder', onclick: () => L.openFolder('plugins') },
    {
      label: t('menuKitsFolder'),
      sub: d ? d.kitsDir : '',
      icon: 'folder',
      onclick: async () => {
        const res = await L.selectKitsDir();
        if (!res.ok) return toast(res.error);
        if (res.changed) {
          toast(t('kitsFolderSet', { path: res.kitsDir }), 'info');
          await load();
        }
      },
    },
    { sep: true },
    ...(options?.ok ? [
      {header:t('winOptions')},
      {toggle:'autoStart',label:t('autoStart'),checked:options.autoStart,disabled:!options.packaged},
      {toggle:'closeToTray',label:t('closeToTray'),checked:options.closeToTray,disabled:!options.trayAvailable},
      {sep:true},
    ] : []),
    { label: t('menuQuit'), icon: 'power', onclick: () => L.quit() },
    { footer: d ? `v${d.version}` : '' },
  ];
}

/* ---------- запуск ---------- */
document.documentElement.dataset.platform = L.platform || '';
$('#brand').addEventListener('click', () => L.openLink('https://t.me/addlist/K6LKlIp6UWI4Y2Uy'));
if (L.platform === 'win32') {
  $('#wcMin').addEventListener('click', () => L.winMinimize());
  $('#wcMax').addEventListener('click', () => L.winToggleMaximize());
  $('#wcClose').addEventListener('click', () => L.winClose());
  const setMax = (m) => document.documentElement.classList.toggle('maximized', Boolean(m));
  L.onWinState((st) => setMax(st.maximized));
  L.winIsMaximized().then(setMax).catch(() => {});
}

$('#searchIcon').append(icon('search', 16, 2));
$('#filterChevron').append(icon('chevron', 15, 2.4));
$('#btnMenu').append(icon('sliders', 19, 1.9));
$('#modalClose').append(icon('close', 16, 2.4));

for (const tab of document.querySelectorAll('.tab')) tab.addEventListener('click', () => setTab(tab.dataset.tab));
for (const b of document.querySelectorAll('.lang button')) b.addEventListener('click', () => setLang(b.dataset.lang));
$('#btnMenu').addEventListener('click', async (e) => {
  const anchor = e.currentTarget;
  if (menuAnchor === anchor) return closeMenu();
  let options;
  if (L.platform === 'win32') {
    try { options = await L.windowsOptions(); if (!options.ok) toast(options.error); }
    catch (error) { toast(error.message); }
  }
  openMenu(anchor, mainMenu(options));
});
$('#btnFilter').addEventListener('click', (e) => openMenu(e.currentTarget, filterMenu()));
$('#btnBulk').addEventListener('click', bulkInstall);
$('#search').addEventListener('input', (e) => {
  state.query = e.target.value;
  renderGrid();
});
$('#modalClose').addEventListener('click', closeModal);
$('#modalBrowser').addEventListener('click', () => L.openLink(modalUrl));
$('#modal').addEventListener('click', (e) => e.target === e.currentTarget && closeModal());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#modal').hidden && $('#dialog').hidden) closeModal();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    $('#search').focus();
  }
});

L.onProgress((e) => {
  if (e.kind === 'app') {
    state.updating = e;
    renderUpdate();
    return;
  }
  const key = keyOf(e.kind, e.id);
  state.busy.set(key, e);
  updateBusy(key);
});

L.setLang(lang);
applyStatic();
render();
load({ first: true }).then(() => checkUpdate());
