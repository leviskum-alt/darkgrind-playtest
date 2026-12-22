// Общая подробная подсказка (название, описание, состояние, числа). Живёт в <body>, поэтому её не перекрывают
// спрайт босса, руны и канвасы погоды. Содержимое пересобирается на лету (refreshTip) — числа тикают, пока наведён курсор.
import { getPrefs, onPrefsChange } from './prefs.js';
import { syncMythicAsh } from './effects.js';
let el = null, cur = null, lastRefresh = 0;

function ensureEl() {
  if (el) return el;
  el = document.createElement('div');
  el.id = 'info-tip';
  el.setAttribute('role', 'tooltip');
  document.body.appendChild(el);
  return el;
}
function positionTip(e) {
  const r = cur.anchor.getBoundingClientRect();
  const rarEl = e.querySelector('[data-tip-rar]');
  const rarCls = rarEl && rarEl.dataset.tipRar ? ' tip-rar-' + rarEl.dataset.tipRar : '';
  e.className = 'show p-' + cur.place + rarCls;
  let x, y;
  if (cur.place === 'right') { x = r.right + 10; y = r.top + r.height / 2; }
  else if (cur.place === 'left') { x = r.left - 10; y = r.top + r.height / 2; }
  else if (cur.place === 'bottom') { x = r.left + r.width / 2; y = r.bottom + 10; }
  else { x = r.left + r.width / 2; y = r.top - 10; }
  e.style.left = Math.round(x) + 'px'; e.style.top = Math.round(y) + 'px';
  // не вылезаем за края окна ни по горизонтали, ни по вертикали
  const b = e.getBoundingClientRect();
  let dx = 0, dy = 0;
  if (b.right > innerWidth - 8) dx = innerWidth - 8 - b.right;
  if (b.left + dx < 8) dx = 8 - b.left;
  if (b.bottom > innerHeight - 8) dy = innerHeight - 8 - b.bottom;
  if (b.top + dy < 8) dy = 8 - b.top;
  if (dx) e.style.left = Math.round(x + dx) + 'px';
  if (dy) e.style.top = Math.round(y + dy) + 'px';
}
function paint(forcePos = false) {
  if (!cur) return;
  const e = ensureEl();
  const html = cur.build();
  if (!html) { hideTip(); return; }
  const changed = e.dataset.html !== html;
  if (changed) {
    const prevHead = e.firstElementChild && e.firstElementChild.classList.contains('it-head') ? e.firstElementChild : null;
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const nextHead = tpl.content.firstElementChild && tpl.content.firstElementChild.classList.contains('it-head') ? tpl.content.firstElementChild : null;
    const headKey = nextHead ? nextHead.outerHTML : '';
    if (prevHead && nextHead && e.dataset.headKey === headKey) {
      while (prevHead.nextSibling) prevHead.nextSibling.remove();
      nextHead.remove();
      e.appendChild(tpl.content);
    } else {
      e.innerHTML = '';
      e.appendChild(tpl.content);
      e.dataset.headKey = headKey;
      if (e.querySelector('.mythic-ash-host')) syncMythicAsh(e);
    }
    e.dataset.html = html;
  }
  if (forcePos || changed) positionTip(e);
}
export function showTip(anchor, build, place = 'top') {
  hideSysTip();
  cur = { anchor, build, place };
  lastRefresh = performance.now();
  paint(true);
}
export function hideTip() { cur = null; if (el) { el.classList.remove('show'); el.dataset.html = ''; el.dataset.headKey = ''; } }
export function refreshTip(force = false) {
  if (sysAnchor && !sysAnchor.isConnected) hideSysTip();
  if (!cur) return;
  if (!cur.anchor.isConnected) { hideTip(); return; }
  const now = performance.now();
  if (!force && now - lastRefresh < 300) return;
  lastRefresh = now;
  paint(false);
}
export const tipOf = () => cur;

// ---- выдвигающиеся плашки вместо системных browser title-подсказок ----
let sysEl = null, sysTxt = null, sysAnchor = null, sysInit = false;

function ensureSysEl() {
  if (sysEl) return sysEl;
  sysEl = document.createElement('div');
  sysEl.id = 'sys-tip';
  sysEl.setAttribute('role', 'tooltip');
  sysEl.setAttribute('aria-hidden', 'true');
  sysTxt = document.createElement('span');
  sysTxt.className = 'st-text';
  sysEl.appendChild(sysTxt);
  document.body.appendChild(sysEl);
  return sysEl;
}

function adoptTitle(node) {
  if (!node || !node.getAttribute) return '';
  const raw = node.getAttribute('title');
  if (raw !== null) {
    if (raw.trim()) node.dataset.tip = raw;
    node.removeAttribute('title');
  }
  return node.dataset ? (node.dataset.tip || '') : '';
}

function positionSysTip(e, anchor, retrigger) {
  const r = anchor.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) { hideSysTip(); return; }
  const pref = anchor.dataset.tipPlace || 'bottom';
  let place = pref;

  // предварительное размещение для замера высоты
  e.style.left = Math.round(r.left + r.width / 2) + 'px';
  e.style.top = Math.round(place === 'top' ? r.top - 9 : r.bottom + 9) + 'px';
  e.classList.remove('p-top', 'p-bottom');
  e.classList.add('p-' + place);

  const b = e.getBoundingClientRect();
  if (place === 'bottom' && b.bottom > innerHeight - 10 && r.top - b.height - 14 > 8) {
    place = 'top';
    e.classList.remove('p-bottom');
    e.classList.add('p-top');
    e.style.top = Math.round(r.top - 9) + 'px';
  } else if (place === 'top' && b.top < 10 && r.bottom + b.height + 14 < innerHeight - 8) {
    place = 'bottom';
    e.classList.remove('p-top');
    e.classList.add('p-bottom');
    e.style.top = Math.round(r.bottom + 9) + 'px';
  }

  // не вылезаем за левый/правый край окна и сохраняем указатель на центр якоря
  const b2 = e.getBoundingClientRect();
  const anchorCx = r.left + r.width / 2;
  let dx = 0;
  if (b2.right > innerWidth - 8) dx = innerWidth - 8 - b2.right;
  if (b2.left + dx < 8) dx = 8 - b2.left;
  if (dx) e.style.left = Math.round(anchorCx + dx) + 'px';
  const relX = Math.max(12, Math.min(b2.width - 12, (b2.width / 2) - dx));
  e.style.setProperty('--ax', Math.round(relX) + 'px');

  if (retrigger) {
    e.classList.remove('show');
    void e.offsetWidth;
  }
  e.classList.add('show');
  e.setAttribute('aria-hidden', 'false');
}

function showSysTip(anchor, text) {
  if (!text || cur || !getPrefs().showTips) { hideSysTip(); return; }
  const e = ensureSysEl();
  const switched = sysAnchor !== anchor;
  sysAnchor = anchor;
  if (sysTxt.textContent !== text) sysTxt.textContent = text;
  e.classList.toggle('wide', text.length > 48 || text.includes('\n'));
  positionSysTip(e, anchor, switched);
}

export function hideSysTip() {
  sysAnchor = null;
  if (sysEl) {
    sysEl.classList.remove('show');
    sysEl.setAttribute('aria-hidden', 'true');
  }
}

export function setTipText(el, text) {
  if (!el) return;
  if (el.hasAttribute('title')) el.removeAttribute('title');
  const val = text ? String(text) : '';
  if ((el.dataset.tip || '') !== val) {
    if (val) el.dataset.tip = val;
    else delete el.dataset.tip;
  }
  if (sysAnchor === el) {
    if (val && !cur) showSysTip(el, val);
    else hideSysTip();
  }
}

export function initAutoTips() {
  if (sysInit) return;
  sysInit = true;

  const enter = (target) => {
    if (!target || !target.closest) return;
    const host = target.closest('[data-tip], [title]');
    if (!host) return;
    const text = adoptTitle(host);
    if (!text) { if (sysAnchor === host) hideSysTip(); return; }
    showSysTip(host, text);
  };

  document.addEventListener('mouseover', (e) => enter(e.target), true);
  document.addEventListener('mouseout', (e) => {
    if (!sysAnchor) return;
    const to = e.relatedTarget;
    if (to && sysAnchor.contains(to)) return;
    const next = to && to.closest ? to.closest('[data-tip], [title]') : null;
    if (next && next !== sysAnchor) { enter(next); return; }
    hideSysTip();
  }, true);

  document.addEventListener('focusin', (e) => enter(e.target), true);
  document.addEventListener('focusout', (e) => {
    if (sysAnchor && (!e.relatedTarget || !sysAnchor.contains(e.relatedTarget))) hideSysTip();
  }, true);

  document.addEventListener('pointerdown', hideSysTip, true);
  document.addEventListener('scroll', () => {
    hideSysTip();
    if (cur && el && el.classList.contains('show')) {
      if (!cur.anchor.isConnected) hideTip();
      else positionTip(el);
    }
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideSysTip(); });
  window.addEventListener('blur', hideSysTip);
  onPrefsChange((p) => { if (!p.showTips) hideSysTip(); });
}
