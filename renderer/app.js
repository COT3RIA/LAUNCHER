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
  ticket: ['M3 5h18v5a2 2 0 000 4v5H3v-5a2 2 0 000-4z','M15 5v3m0 3v2m0 3v3'],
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
  if(bytes<1024)return bytes+(lang==='ru'?' Б':' B');
  if(bytes<1048576)return Math.round(bytes/1024)+(lang==='ru'?' КБ':' KB');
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
    if (f.startsWith('category:') && loc(p.tagline)!==f.slice(9)) return false;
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
  const placeholder = () => kind==='kits'?h('div',{class:'art-ph kit-brand'},h('img',{src:'wordmark.png',alt:''}),h('b',{},loc(p.tagline)||'SAMPLE PACK')):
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
    case 'locked': if(p.reward)return pill('up',lang==='ru'?'Подписка':'Subscribe','ticket',()=>promoDialog(p));return pill('up', lang==='ru'?'Промокод':'Redeem','ticket',promoDialog);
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
  if(p.locked)return [{label:lang==='ru'?'Активировать промокод':'Redeem a code',icon:'ticket',onclick:promoDialog}];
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
    kind==='kits'&&loc(p.description)?h('p',{class:'kit-copy'},loc(p.description)):null,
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
  const selected=state.filter[kind];
  if(selected.startsWith('category:')&&!state.data?.kits.some(p=>loc(p.tagline)===selected.slice(9)))state.filter[kind]='all';
  $('#filterLabel').textContent = labels[state.filter[kind]]||state.filter[kind].slice(9);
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

const HUB_GUIDES = {
  "atm": {
    "ru": {
      "tag": "Аудио в MIDI",
      "chapters": [
        {
          "title": "Быстрый старт",
          "rows": [
            [
              "Добавь ATM как эффект",
              "Вставь ATM в слот микшера. В FL Studio открой Mixer и выбери свободный слот Insert. Для работы без DAW запусти отдельное приложение ATM."
            ],
            [
              "Загрузи аудиофайл",
              "Перетащи MP3, WAV или FLAC в окно либо нажми «Открыть». Когда ATM распознает ноты, из слота MIDI выдвинется билет."
            ],
            [
              "Перенеси MIDI в проект",
              "Нажми Enter, чтобы послушать результат. Перетащи билет на дорожку инструмента или в Piano Roll."
            ]
          ]
        },
        {
          "title": "Режимы",
          "rows": [
            [
              "Норма",
              "Начни с этого режима. Для первого теста возьми запись одного инструмента или вокала без аккомпанемента."
            ],
            [
              "Чисто",
              "Если в мелодии появились лишние ноты из-за бита или шума, нажимай «Режим», пока не появится «Чисто»."
            ],
            [
              "Много",
              "Используй для живых инструментов и плотных записей, если ATM пропускает часть нот."
            ],
            [
              "Струны",
              "Подходит для протяжных звуков скрипки, оркестра и гитар с перегрузом."
            ]
          ]
        },
        {
          "title": "Настройки",
          "rows": [
            [
              "Начало клипа и темп",
              "«Старт · Аудио» сохраняет паузу в начале. «Старт · 0» ставит первую ноту в начало сетки. Если темп определён вдвое быстрее или медленнее, на второй странице выбери ÷2 или ×2."
            ],
            [
              "Чувствительность и разделение",
              "Открой настройки после конвертации. Повысь чувствительность, чтобы найти больше нот. Увеличь разделение для быстрых повторов или уменьши для длинных нот."
            ],
            [
              "Длина и диапазон",
              "Увеличь минимальную длину, чтобы убрать короткие случайные ноты. Ограничь диапазон частот, если в партии слышен гул или высокие призвуки."
            ],
            [
              "Затухание и сглаживание",
              "Увеличь время удержания, если ноты обрываются. Сглаживание убирает короткие провалы, а Infer Onsets помогает найти мягкие атаки."
            ]
          ]
        },
        {
          "title": "Файлы",
          "rows": [
            [
              "Билет MIDI",
              "На билете видны имя файла и число нот. Копия MIDI по умолчанию хранится в папке «Документы/ATM». Папку можно изменить в настройках."
            ],
            [
              "Чек и история",
              "На чеке указаны темп, тональность и длительность. Нажми «История», чтобы найти предыдущие конвертации."
            ],
            [
              "Экран и кнопки",
              "По горизонтали идёт время, по вертикали показана высота нот. Наведи курсор на кнопку для подсказки. «Далее» открывает выбор темы и языка."
            ]
          ]
        },
        {
          "title": "Помощь",
          "rows": [
            [
              "Плагин не появился в DAW",
              "Установи VST3 через HUB и пересканируй плагины. В FL Studio открой Plugin Manager → Find installed plugins. Если выбрал свою папку VST3, добавь её в пути поиска DAW."
            ],
            [
              "Не удаётся обновить плагин",
              "Сохрани проект и полностью закрой DAW. Закрой отдельное приложение плагина, если оно открыто. Повтори обновление в HUB."
            ],
            [
              "Слишком много нот",
              "Попробуй выделить одну мелодию до конвертации. Плотный микс даёт приблизительный результат. ATM не предназначен для распознавания барабанов."
            ]
          ]
        }
      ]
    },
    "en": {
      "tag": "Audio to MIDI",
      "chapters": [
        {
          "title": "Quick start",
          "rows": [
            [
              "Add ATM as an effect",
              "Load ATM in a mixer effect slot. In FL Studio, open the Mixer and pick an empty Insert slot. To work outside your DAW, launch the standalone app."
            ],
            [
              "Load an audio file",
              "Drop an MP3, WAV or FLAC into the window or click Open. When ATM finishes detecting notes, a ticket slides out of the MIDI slot."
            ],
            [
              "Bring MIDI into your project",
              "Press Enter to preview the notes. Drag the ticket to an instrument track or the piano roll."
            ]
          ]
        },
        {
          "title": "Modes",
          "rows": [
            [
              "Normal",
              "Start here. Try a single instrument or an isolated vocal for your first conversion."
            ],
            [
              "Clean",
              "If the beat or background noise adds stray notes, cycle through Mode until you reach Clean."
            ],
            [
              "More",
              "Try this for live instruments or dense recordings when ATM misses notes."
            ],
            [
              "Strings",
              "Try this for sustained violin notes, orchestral parts or distorted guitars."
            ]
          ]
        },
        {
          "title": "Settings",
          "rows": [
            [
              "Clip start and tempo",
              "Audio preserves the leading silence. Zero places the first note at the start of the grid. If the tempo is doubled or halved, choose ÷2 or ×2 on the second page."
            ],
            [
              "Sensitivity and splitting",
              "Open Settings after conversion. Raise note sensitivity to detect more notes. Increase split sensitivity for fast repeats or lower it for sustained sounds."
            ],
            [
              "Length and range",
              "Increase minimum note length to remove short stray notes. Narrow the frequency range to exclude rumble or high overtones."
            ],
            [
              "Note endings and smoothing",
              "Raise note-off hangover if notes end too early. Smoothing bridges brief dips. Infer Onsets helps detect soft attacks."
            ]
          ]
        },
        {
          "title": "Files",
          "rows": [
            [
              "MIDI ticket",
              "The ticket shows the file name and note count. A copy is saved in Documents/ATM by default. Change the MIDI folder in Settings."
            ],
            [
              "Receipt and history",
              "The receipt shows tempo, key and duration. Open History to find earlier conversions."
            ],
            [
              "Display and keys",
              "Time runs horizontally and pitch runs vertically. Hover over a key for a hint. Next opens the theme and language controls."
            ]
          ]
        },
        {
          "title": "Help",
          "rows": [
            [
              "Plugin missing in your DAW",
              "Install the VST3 through HUB and rescan plugins. In FL Studio, open Plugin Manager → Find installed plugins. If you chose a custom VST3 folder, add it to your DAW’s scan paths."
            ],
            [
              "Update fails",
              "Save your project and quit the DAW. Close the standalone app if it is running. Retry the update in HUB."
            ],
            [
              "Too many notes",
              "Try isolating the melody first. Dense mixes give approximate results. ATM is not designed to transcribe drums."
            ]
          ]
        }
      ]
    }
  },
  "cam": {
    "ru": {
      "tag": "Веб-камера в DAW",
      "chapters": [
        {
          "title": "Быстрый старт",
          "rows": [
            [
              "Добавь CAM на мастер-канал",
              "Чтобы записать весь микс, вставь CAM в слот эффектов Master. Для проверки камеры без DAW можно открыть отдельное приложение."
            ],
            [
              "Выбери камеру и звук",
              "Наведи курсор на окно. Слева вверху выбери камеру, а внизу укажи источник звука — микрофон, мастер DAW или запись без звука."
            ],
            [
              "Запиши первый клип",
              "Нажми красную кнопку записи, затем «Стоп». Дождись сообщения о сохранении и нажми кнопку папки, чтобы найти клип."
            ]
          ]
        },
        {
          "title": "Изображение",
          "rows": [
            [
              "Объективы",
              "13 мм показывает исходный кадр. Чем больше фокусное расстояние, тем крупнее план. Для широкого кадра попробуй Cinema, для размытия краёв — Tilt-shift."
            ],
            [
              "Что попадёт в запись",
              "Объектив и зеркальное отражение меняют только предпросмотр. Цветовой фильтр, виньетка и зерно сохраняются в самом видео."
            ],
            [
              "Индикаторы",
              "В меню индикаторов выбери шкалу DAW или MIC, волну, точку звука или пульсирующий REC. Наведи курсор на окно, чтобы вернуть скрывшуюся панель."
            ]
          ]
        },
        {
          "title": "Звук",
          "rows": [
            [
              "Микрофон или мастер",
              "Для голоса выбери микрофон из списка. Для звука проекта выбери мастер DAW и один раз запусти воспроизведение в проекте."
            ],
            [
              "Синхронизация",
              "Включи синхронизацию, чтобы запись начиналась по Play и завершалась по Stop в DAW. В режиме ожидания CAM ждёт запуска проекта."
            ],
            [
              "Задержка",
              "Запиши короткий тест с хлопком. Если звук слышен раньше движения, увеличь задержку в миллисекундах и повтори тест."
            ]
          ]
        },
        {
          "title": "Файлы",
          "rows": [
            [
              "Один файл или два",
              "Выбери AVI, чтобы записать видео со звуком в один файл. Режим WAV сохранит звук отдельно рядом с видео под тем же именем."
            ],
            [
              "Имя проекта",
              "В имени клипа используются название проекта, темп и дата. Если CAM не подставил название, введи его вручную перед записью."
            ],
            [
              "Папка записей",
              "Кнопка папки открывает место сохранения. Если сообщение «Сохранено» уже исчезло, файл по-прежнему находится там."
            ]
          ]
        },
        {
          "title": "Помощь",
          "rows": [
            [
              "Плагин не появился в DAW",
              "Установи VST3 через HUB и пересканируй плагины. В FL Studio открой Plugin Manager → Find installed plugins. Если выбрал свою папку VST3, добавь её в пути поиска DAW."
            ],
            [
              "Не удаётся обновить плагин",
              "Сохрани проект и полностью закрой DAW. Закрой отдельное приложение плагина, если оно открыто. Повтори обновление в HUB."
            ],
            [
              "Нет картинки",
              "Проверь доступ DAW к камере в настройках конфиденциальности. Закрой другие приложения, использующие камеру, и выбери её снова."
            ],
            [
              "Нет звука",
              "Проверь источник и индикатор уровня. Для голоса разреши доступ к микрофону. Для звука DAW поставь CAM на Master и запусти проект."
            ]
          ]
        }
      ]
    },
    "en": {
      "tag": "Webcam in your DAW",
      "chapters": [
        {
          "title": "Quick start",
          "rows": [
            [
              "Load CAM on the master channel",
              "Insert CAM on the master channel to capture the entire mix. Use the standalone app to test the camera outside your DAW."
            ],
            [
              "Choose a camera and audio source",
              "Hover over the window. Choose a camera at the top left, then select microphone, DAW master or no audio at the bottom."
            ],
            [
              "Record a clip",
              "Press the red Record button, then Stop. Wait for the save confirmation and click the folder button to find the clip."
            ]
          ]
        },
        {
          "title": "Picture",
          "rows": [
            [
              "Lenses",
              "13 mm shows the full frame. Longer focal lengths zoom in. Try Cinema for a widescreen view or Tilt-shift to blur the outer edges."
            ],
            [
              "What gets recorded",
              "Lenses and mirroring only affect the preview. The recorded video includes the colour filter, vignette and grain."
            ],
            [
              "Indicators",
              "Choose a DAW or MIC meter, waveform, audio status dot or pulsing REC light in Indicators. Hover over the window to bring the controls back."
            ]
          ]
        },
        {
          "title": "Audio",
          "rows": [
            [
              "Microphone or master",
              "For voice, select your microphone. For project audio, choose DAW master and start playback in the project once."
            ],
            [
              "Sync with DAW",
              "Enable Sync with DAW to start recording on Play and finish on Stop. The waiting message means CAM is ready for playback."
            ],
            [
              "Audio delay",
              "Record a short clap test. If the sound comes before the movement, increase audio delay in milliseconds and test again."
            ]
          ]
        },
        {
          "title": "Files",
          "rows": [
            [
              "One file or two",
              "Choose AVI to keep the picture and sound together. WAV saves a separate audio file alongside the video with the same base name."
            ],
            [
              "Project name",
              "CAM uses the project name, tempo and date in the clip name. If the project name is missing, type it in before recording."
            ],
            [
              "Recordings folder",
              "The folder button opens the save location. Your recording stays there after the Saved message fades."
            ]
          ]
        },
        {
          "title": "Help",
          "rows": [
            [
              "Plugin missing in your DAW",
              "Install the VST3 through HUB and rescan plugins. In FL Studio, open Plugin Manager → Find installed plugins. If you chose a custom VST3 folder, add it to your DAW’s scan paths."
            ],
            [
              "Update fails",
              "Save your project and quit the DAW. Close the standalone app if it is running. Retry the update in HUB."
            ],
            [
              "No picture",
              "Check camera access for your DAW in system privacy settings. Close other apps using the camera and select it again."
            ],
            [
              "No sound",
              "Check the source and level meter. Allow microphone access for voice. For DAW audio, place CAM on the master channel and play the project."
            ]
          ]
        }
      ]
    }
  },
  "reelrec": {
    "ru": {
      "tag": "Вертикальное видео из DAW",
      "chapters": [
        {
          "title": "Быстрый старт",
          "rows": [
            [
              "Добавь REELREC на мастер-канал",
              "Вставь плагин в слот эффектов Master и нажми Play в DAW. Так в запись попадёт звук всего проекта."
            ],
            [
              "Собери кадр",
              "Выбери камеру или своё видео. Нажми «Выбрать область» и обведи нужную часть экрана. Проверь композицию в окне плагина."
            ],
            [
              "Запиши ролик",
              "Выбери «Один файл (9:16)». Нажми «Запись», затем «Стоп» и дождись сохранения MP4."
            ]
          ]
        },
        {
          "title": "Кадр",
          "rows": [
            [
              "Камера или файл",
              "Выбери веб-камеру из списка. В режиме «Моё видео» открой видео или GIF. При каждой записи файл воспроизводится с начала по кругу."
            ],
            [
              "Положение и обрезка",
              "Расположи камеру сверху или снизу. Обрезка заполняет ширину кадра. Выключи её, чтобы сохранить всю выбранную область, даже если появятся чёрные полосы."
            ],
            [
              "Панель настроек",
              "Уведи курсор, и через полсекунды панель начнёт плавно исчезать. Наведи курсор, чтобы вернуть её, или нажми «Закрепить»."
            ]
          ]
        },
        {
          "title": "Запись",
          "rows": [
            [
              "Вместе с DAW",
              "Включи «Запись вместе с Play в DAW». Воспроизведение начнёт запись, а остановка проекта завершит её. Для ручного управления отключи эту опцию."
            ],
            [
              "Сдвиг звука",
              "Если звук и изображение расходятся, запиши короткий тест с заметным ударом. Измени сдвиг в пределах ±2000 мс и проверь новую запись."
            ],
            [
              "Выбор области",
              "Esc отменяет выделение. «Весь экран» сбрасывает выбранную область. Чтобы не захватить окно плагина, вынеси его за границы записи."
            ]
          ]
        },
        {
          "title": "Файлы",
          "rows": [
            [
              "Вертикальный ролик",
              "Режим 9:16 сохраняет композицию из предпросмотра в видео 1080 × 1920. Подожди завершения конвертации перед следующей записью."
            ],
            [
              "Два файла для монтажа",
              "До старта выбери «Два файла». Совмести начало файлов _screen и _camera на монтажной шкале. Оставь звук только на одной дорожке."
            ],
            [
              "Где найти результат",
              "Открой папку «Видео/ReelRec» в Windows или «Фильмы/ReelRec» в macOS. Если конвертация в MP4 не завершилась, проверь, остался ли там AVI."
            ]
          ]
        },
        {
          "title": "Помощь",
          "rows": [
            [
              "Плагин не появился в DAW",
              "Установи VST3 через HUB и пересканируй плагины. В FL Studio открой Plugin Manager → Find installed plugins. Если выбрал свою папку VST3, добавь её в пути поиска DAW."
            ],
            [
              "Не удаётся обновить плагин",
              "Сохрани проект и полностью закрой DAW. Закрой отдельное приложение плагина, если оно открыто. Повтори обновление в HUB."
            ],
            [
              "Чёрный экран или нет камеры",
              "В macOS разреши DAW запись экрана и перезапусти её. Если камера занята, закрой другие приложения и нажми «Перезапуск» в REELREC."
            ],
            [
              "В ролике нет звука",
              "REELREC записывает звук на входе плагина. Проверь, что дорожки идут на Master, вставь туда REELREC и нажми Play до начала записи."
            ]
          ]
        }
      ]
    },
    "en": {
      "tag": "Vertical video from your DAW",
      "chapters": [
        {
          "title": "Quick start",
          "rows": [
            [
              "Load REELREC on the master channel",
              "Insert the plugin on the master channel and press Play in your DAW to capture the full mix."
            ],
            [
              "Frame your shot",
              "Select your camera or a video file. Click Select area and drag around the part of the screen you want. Check the framing in the preview."
            ],
            [
              "Record your clip",
              "Select One file (9:16). Press Record, then Stop and wait for the MP4 to finish saving."
            ]
          ]
        },
        {
          "title": "Framing",
          "rows": [
            [
              "Camera or file",
              "Select your webcam from the list. In My video, open a video or GIF. It loops from the beginning each time you record."
            ],
            [
              "Position and cropping",
              "Place the camera above or below the screen. Cropping fills the width. Turn it off to keep the entire selected area, even if black bars appear."
            ],
            [
              "Settings panel",
              "Move the pointer away and the panel starts fading after half a second. Hover to bring it back or click Pin to keep it visible."
            ]
          ]
        },
        {
          "title": "Recording",
          "rows": [
            [
              "Follow DAW playback",
              "Enable recording with DAW playback. Play starts recording and Stop ends it. Turn this option off to use the Record button manually."
            ],
            [
              "Audio offset",
              "If sound and picture drift apart, record a short test with a clear beat. Adjust the offset within ±2,000 ms and check a new recording."
            ],
            [
              "Screen selection",
              "Esc cancels selection. Full screen clears the crop. Move the plugin window outside the capture area to keep it out of your video."
            ]
          ]
        },
        {
          "title": "Files",
          "rows": [
            [
              "Vertical clip",
              "The 9:16 mode saves the preview layout as a 1080 × 1920 video. Wait for conversion to finish before starting another recording."
            ],
            [
              "Two files for editing",
              "Choose Two files before recording. Align the starts of the _screen and _camera clips in your editor. Keep audio enabled on just one track."
            ],
            [
              "Find your recording",
              "Open Videos/ReelRec on Windows or Movies/ReelRec on macOS. If MP4 conversion failed, look for an AVI in the same folder."
            ]
          ]
        },
        {
          "title": "Help",
          "rows": [
            [
              "Plugin missing in your DAW",
              "Install the VST3 through HUB and rescan plugins. In FL Studio, open Plugin Manager → Find installed plugins. If you chose a custom VST3 folder, add it to your DAW’s scan paths."
            ],
            [
              "Update fails",
              "Save your project and quit the DAW. Close the standalone app if it is running. Retry the update in HUB."
            ],
            [
              "Black screen or missing camera",
              "On macOS, grant screen recording access to your DAW and restart it. If the camera is busy, close other camera apps and click Restart in REELREC."
            ],
            [
              "Silent clip",
              "REELREC captures its input signal. Route the tracks to the master, load REELREC there and press Play before you start recording."
            ]
          ]
        }
      ]
    }
  }
};

function readGuide(p, opener) {
  const book = HUB_GUIDES[p.id];
  const dialog = h('dialog', {class:'manual book-'+p.id, 'aria-labelledby':'bookTitle'});
  const cover = h('div',{class:'book-cover'});
  const tabs = h('nav',{class:'book-nav'});
  const body = h('div',{class:'book-text',tabindex:'0','aria-live':'polite'});
  dialog.append(cover,tabs,body);
  let page=0;
  function show(i) {
    page=i;
    const chapter=book[lang].chapters[i];
    Array.from(tabs.children).forEach((tab,k)=>tab.setAttribute('aria-pressed',String(i===k)));
    body.replaceChildren(...chapter.rows.map(([heading,detail],k)=>h('section',{},
      h('span',{'aria-hidden':'true'},String(k+1).padStart(2,'0')),
      h('div',{},h('h3',{},heading),h('p',{},detail)))));
    body.scrollTop=0;
  }
  function populate() {
    const ru=lang==='ru';
    const copy=book[lang];
    dialog.lang=lang;
    const languages=h('div',{class:'book-lang','aria-label':ru?'Язык HUB':'HUB language',role:'group'});
    for(const code of ['ru','en']) languages.append(h('button',{type:'button',
      'aria-pressed':String(code===lang),title:code==='ru'?'Русский':'English',
      onclick:()=>{if(lang!==code){setLang(code);populate();$('.book-lang [aria-pressed="true"]',dialog).focus();}}
    },code==='ru'?'RU':'ENG'));
    cover.replaceChildren(h('div',{class:'book-copy'},
      h('div',{class:'book-meta'},h('img',{src:'wordmark.png',alt:'COTERIA'}),'HUB   /   '+(ru?'ГАЙД':'GUIDE')),
      h('h2',{id:'bookTitle'},p.name.toUpperCase()),h('div',{class:'book-tag'},copy.tag)),
      h('img',{class:'book-art',alt:'',src:'spins/'+p.id+'.png'}),
      h('div',{class:'book-tools'},languages,h('button',{class:'icon-btn',type:'button','aria-label':t('close'),onclick:()=>dialog.close()},icon('close',16,2.4))));
    tabs.setAttribute('aria-label',ru?'Разделы':'Chapters');
    tabs.replaceChildren(...copy.chapters.map(({title},i)=>h('button',{type:'button',onclick:()=>show(i)},title)));
    show(page);
  }
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
  dialog.addEventListener('close',()=>{
    dialog.remove();
    const card=document.querySelector('[data-key="'+CSS.escape(keyOf('plugins',p.id))+'"]');
    const target=opener?.isConnected?opener:card?.querySelector('.btn-guide');
    target?.focus({preventScroll:true});
  });
  closeMenu();
  populate();
  document.body.append(dialog);
  dialog.showModal();
  $('.icon-btn',dialog).focus();
}

async function openGuide(kind, p, opener) {
  if (kind === "plugins" && Object.hasOwn(HUB_GUIDES,p.id)) return readGuide(p, opener);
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
    ...(kind==='kits'?[...new Set((state.data?.kits||[]).map(p=>loc(p.tagline)).filter(Boolean))].sort().map(label=>({label,active:current==='category:'+label,onclick:set('category:'+label)})):[]),
  ];
}

function mainMenu(options) {
  const d = state.data;
  return [
    { header: 'COTERIA HUB' },
    { label: t('menuRefresh'), icon: 'refresh', onclick: () => load() },
    { label: lang==='ru'?'Активировать промокод':'Redeem a code', icon:'ticket', onclick:promoDialog },
    ...(d?.metricsReady ? [{
      label:lang==='ru'?'Статистика установок':'Installation statistics',
      icon:'info',active:d.metrics,
      onclick:async()=>{
        const ru=lang==='ru', on=!d.metrics;
        const ok=await askConfirm({
          title:ru?'Статистика установок':'Installation statistics',
          text:on?(ru?'Разрешить передачу случайного ID установки, версии HUB, ОС, списка установленных бесплатных продуктов COTERIA и их загрузок? Данные не привязаны к аккаунту. Отключить можно здесь же.':'Share a random installation ID, HUB version, OS, installed free COTERIA products and their downloads? No account link. Turn this off here at any time.'):(ru?'Остановить отправку и удалить локальный ID статистики?':'Stop reporting and remove the local statistics ID?'),
          ok:on?(ru?'Разрешить':'Allow'):(ru?'Отключить':'Disable')
        });
        if(!ok)return;
        const r=await L.metrics(on);
        if(!r.ok)return toast(r.error);
        d.metrics=r.enabled;
        toast(on?(ru?'Статистика включена':'Statistics enabled'):(ru?'Статистика отключена':'Statistics disabled'),'info');
      }
    }] : []),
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

async function promoDialog(product=null){
  closeMenu();
  if(document.querySelector('dialog.promo[open]'))return;
  const tr=(ru,en)=>lang==='ru'?ru:en;
  const dlg=h('dialog',{class:'promo','aria-labelledby':'promoTitle'});
  const area=h('div',{class:'promo-area'}),message=h('div',{class:'promo-msg',role:'status'});
  const close=h('button',{class:'icon-btn',type:'button','aria-label':t('close'),onclick:()=>dlg.close()},icon('close'));
  const title=h('h2',{id:'promoTitle'},tr('Активировать промокод','Redeem a code'));
  dlg.append(h('header',{},h('b',{},'COTERIA   /   HUB'),title,close),area,message);
  document.body.append(dlg);dlg.showModal();
  const note=s=>h('p',{},s);
  const input=(placeholder,type='text')=>h('input',{type,placeholder,'aria-label':placeholder,required:true,autocomplete:'off',spellcheck:'false',maxlength:type==='email'?254:64});
  const btn=(label,fn,primary=false)=>h('button',{class:primary?'primary':'',type:'button',onclick:fn},label);
  const errors={
    botOpen:tr('Открой Telegram вручную и отправь боту /login.','Open Telegram manually and send /login to the bot.'),
    telegram:tr('Выйди и войди через привязанный Telegram.','Sign out and sign in with your linked Telegram.'),
    setup:tr('Сервис активации ещё не подключён.','Activation is not configured yet.'),
    slow:tr('Слишком много попыток. Попробуй через 10 минут.','Too many attempts. Try again in 10 minutes.'),
    linked:tr('Этот способ входа уже привязан.','That sign-in method is already linked.'),
    login:tr('Войди снова.','Sign in again.'),
    recent:tr('Для привязки выйди и войди снова.','Sign out and back in before linking.'),
    invalid:tr('Проверь код, срок действия и получателя.','Check the code, its expiry and recipient.'),
    offline:tr('Нет связи с сервисом. Попробуй позже.','Service unavailable. Try again later.')
  };
  let busy=false;
  dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  async function send(op,data={}){
    if(busy)return;
    busy=true;message.textContent=tr('Подожди…','Please wait…');
    area.inert=true;close.disabled=true;
    try{
      const r=await L.promo(op,data);
      if(!r.ok){message.textContent=errors[r.reason]||errors.offline;return}
      message.textContent='';return r;
    }catch{message.textContent=errors.offline}
    finally{busy=false;area.inert=false;close.disabled=false}
  }
  function auth(provider,link=false){
    message.textContent='';
    title.textContent=link?tr('Привязать ','Link ')+(provider==='email'?'Email':'Telegram'):tr('Вход в COTERIA','Sign in to COTERIA');
    const address=input('Email','email'),key=input(tr('Код входа','Sign-in code'));
    const mail=provider==='email';
    const consent=document.createElement('input'),label=document.createElement('label');
    consent.type='checkbox';consent.style.cssText='width:16px;height:16px;margin-right:8px;vertical-align:middle';
    label.style.cssText='font-size:12px;line-height:1.45;cursor:pointer';
    label.append(consent,tr('Разрешаю связать этот вход со ссылкой, по которой я вступил в Telegram-канал. Необязательно.','Allow matching this sign-in to my Telegram channel invite link. Optional.'));
    if(mail){key.autocomplete='one-time-code';key.inputMode='numeric'}
    const get=btn(mail?tr('Отправить код','Send code'):tr('Открыть Telegram','Open Telegram'),async()=>{
      if(mail&&!address.reportValidity())return;
      if(await send(mail?'email':'bot',{email:address.value.trim()})){
        message.textContent=mail?tr('Проверь почту.','Check your inbox.'):tr('Нажми Start или отправь /login в личном чате с ботом.','Press Start or send /login in the private bot chat.');
        key.focus();
      }
    });
    const confirm=btn(link?tr('Подтвердить привязку','Confirm link'):tr('Войти','Sign in'),async()=>{
      if(!key.reportValidity()||(mail&&!address.reportValidity()))return;
      if(mail&&!/^\d{6,10}$/.test(key.value.trim())){message.textContent=tr('Введи цифровой код из письма.','Enter the numeric code from your email.');return}
      if(await send(link?'link':'login',{provider,email:address.value.trim(),key:key.value.trim(),consent:!mail&&consent.checked})){
        await load();await home();
      }
    },true);
    key.onkeydown=e=>{if(e.key==='Enter')confirm.click()};
    area.replaceChildren(note(mail?tr(link?'Подтверди почту кодом из письма. Оба способа входа откроют один профиль.':'Получи код на свою почту.',link?'Verify your email to use both sign-in methods for this profile.':'Get a code in your inbox.'):tr('Если Telegram не открылся, найди @COTERIA_HUB_BOT вручную и отправь /login. Никому не передавай код.','If Telegram doesn’t open, find @COTERIA_HUB_BOT manually and send /login. Never share the code.')),
      ...(mail?[address]:[]),get,key,...(mail?[]:[label]),confirm,btn(tr('Назад','Back'),home));
  }
  async function home(){
    title.textContent=tr('Активировать промокод','Redeem a code');
    const me=await send('status');
    if(!me){area.replaceChildren(btn(tr('Повторить','Retry'),home),btn(tr('Выйти из аккаунта','Sign out'),logout));return}
    if(!me.profile){
      area.replaceChildren(note(tr('Войди, чтобы сохранить плагины и паки в своём профиле.','Sign in to keep plugins and packs in your profile.')),
        btn(tr('Войти через Telegram','Continue with Telegram'),()=>auth('telegram'),true),
        ...(me.emailEnabled?[btn(tr('Войти по email','Continue with email'),()=>auth('email')),
        note(tr('Уже есть профиль? Войди привычным способом и привяжи второй внутри профиля.','Already registered? Use your original sign-in method, then link another one in your profile.'))]:[]));
      if(!me.ready){message.textContent=errors.setup;area.querySelectorAll('button').forEach(b=>b.disabled=true)}
      return;
    }
        if(product?.reward){
      const r=product.reward;
      title.textContent=product.name;
      area.replaceChildren(note(r.channels.length===1?tr('Подпишись на канал','Join the channel'):r.match==='all'?tr('Подпишись на все каналы','Join all channels'):tr('Подпишись на любой из каналов','Join any one channel')));
      for(const c of r.channels)area.append(c.username?btn(c.title,()=>send('channel',{username:c.username})):note(c.title));
      if(r.days)area.append(note(tr('Дней на канал с первой проверки: ','Days per channel from first check: ')+r.days+'. '+(r.resume?tr('При отписке срок ставится на паузу.','Leaving pauses progress.'):tr('При отписке срок обнуляется.','Leaving resets progress.'))));
      area.append(note(r.revoke?tr('Скачивания и обновления доступны только при выполнении условий.','Downloads and updates require an eligible subscription.'):tr('Полученная награда останется в профиле.','Once claimed, the reward stays on your account.')));
      if(me.providers.includes('telegram')){
        area.append(btn(tr('Проверить подписку','Check subscription'),async()=>{
          const res=await send('verify',{pid:product.id});if(!res)return;
          await load();
          if(res.eligible||res.skip){dlg.close();toast(tr('Доступ открыт','Access granted'),'info');return}
          message.textContent=res.joined?tr('Осталось дней: ','Days remaining: ')+Math.max(0,r.days-res.days):tr('Подписка пока не подтверждена.','Subscription not confirmed yet.');
        },true));
      }else area.append(btn(tr('Привязать Telegram','Link Telegram'),()=>auth('telegram',true),true));
      area.append(btn(tr('Ввести промокод','Redeem a code'),()=>{product=null;home()}),btn(tr('Выйти','Sign out'),logout));
      return
    }

    const code=input(tr('Введи промокод','Promo code'));
    code.maxLength=48;
    const activate=btn(tr('Активировать','Redeem'),async()=>{
      if(!code.reportValidity())return;
      const result=await send('redeem',{code:code.value.trim()});
      if(!result)return;
      code.value='';await load();
      const kind=['plugins','kits'].find(k=>state.data?.[k].some(p=>p.id===result.pid&&!p.locked));
      if(!kind){message.textContent=tr('Доступ сохранён. Обнови каталог.','Access saved. Refresh the catalog.');return}
      const item=state.data[kind].find(p=>p.id===result.pid);
      state.filter[kind]='all';state.query='';$('#search').value='';setTab(kind);render();
      dlg.close();
      toast(item.name+' · '+(result.already?tr('Уже в библиотеке','Already in your library'):tr('Доступ открыт','Unlocked')),'info');
      document.querySelector('[data-key="'+CSS.escape(keyOf(kind,item.id))+'"]')?.scrollIntoView({block:'center'});
    },true);
    code.onkeydown=e=>{if(e.key==='Enter')activate.click()};
    area.replaceChildren(note(tr('Профиль ','Profile ')+me.profile.slice(0,8)+'  ·  '+me.providers.join(' + ')),code,activate);
    for(const p of (me.emailEnabled?['telegram','email']:['telegram']))if(!me.providers.includes(p))area.append(btn(tr('Привязать ','Link ')+(p==='email'?'Email':'Telegram'),()=>auth(p,true)));
    area.append(btn(tr('Выйти из аккаунта','Sign out'),logout));code.focus();
  }
  async function logout(){if(await send('logout')){await load();await home()}}
  dlg.addEventListener('close',()=>dlg.remove());
  await home();
}
