// Ряд состояний над врагом: баффы способностей, серия Убийцы, армия Некроманта.
// Раньше — серая плашка с эмодзи, которая целиком перерисовывалась каждый тик. Теперь это «чипы» с:
//  • кольцом-таймером вокруг иконки (плавно убывает), цветом и свечением под тип эффекта;
//  • появлением/исчезновением с пружинкой и «толчком» при смене числа;
//  • мигающим предупреждением, когда бафф вот-вот кончится.
// DOM не пересоздаётся: чипы живут по ключу, обновляются только изменившиеся части.
import { showTip, hideTip, refreshTip, tipOf } from './tip.js';
const els = new Map();
const maxT = {};                                  // наибольшее виденное время баффа — знаменатель для кольца

export const ICON_SKULL = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3.2c-4.4 0-7.4 2.9-7.4 7 0 2.5 1.2 4.2 2.8 5.2v2.7c0 .6.5 1 1 1h7.2c.5 0 1-.4 1-1v-2.7c1.6-1 2.8-2.7 2.8-5.2 0-4.1-3-7-7.4-7z" fill="currentColor" fill-opacity=".18"/><circle cx="9" cy="11" r="1.9" fill="currentColor"/><circle cx="15" cy="11" r="1.9" fill="currentColor"/><path d="M12 13.4l-1 2h2z" fill="currentColor"/><path d="M10.2 19.2v-2M12 19.2v-2M13.8 19.2v-2"/></svg>';
export const ICON_DAGGER = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="M19.5 3.5l-2 6.2-7.9 7.9-3.2-3.2 7.9-7.9z" fill="currentColor" fill-opacity=".2"/><path d="M6.4 14.4l3.2 3.2M7.8 15.8L4 19.6M3.4 20.6l1.7-.4-1.3-1.3z" /></svg>';

function ensure(host, it) {
  let e = els.get(it.key);
  if (e && e.leaving) {
    e.leaving = false;
    clearTimeout(e.leaveT);
    e.root.classList.remove('out');
  }
  if (e) return e;
  const root = document.createElement('div');
  root.className = 'st st-enter' + (it.wide ? ' st-wide' : '');
  root.dataset.k = it.key;
  root.addEventListener('animationend', (ev) => {
    if (ev.animationName === 'st-in') root.classList.remove('st-enter');
  });
  setTimeout(() => root.classList.remove('st-enter'), 360);
  root.innerHTML = `<span class="st-ic"><span class="st-ico"></span></span>` +
    `<span class="st-tx"><b class="st-main"></b><i class="st-sub"></i></span>` +
    `<span class="st-bar"><span class="st-fill"></span></span>`;
  e = { root, ico: root.querySelector('.st-ico'), main: root.querySelector('.st-main'), sub: root.querySelector('.st-sub'),
    fill: root.querySelector('.st-fill'), last: {}, leaving: false, leaveT: 0, bumpRaf: 0, bumpT: 0 };
  // подробная подсказка справа от плашки (колонка слева от врага — ничего не перекрывает)
  root.addEventListener('mouseenter', () => showTip(root, () => (typeof e.last.tip === 'function' ? e.last.tip() : e.last.tip), 'right'));
  root.addEventListener('mouseleave', hideTip);
  els.set(it.key, e);
  host.appendChild(root);
  return e;
}

export function renderStates(host, items) {
  const seen = new Set();
  let prev = null;
  for (const it of items) {
    seen.add(it.key);
    const e = ensure(host, it);
    const r = e.root, L = e.last;
    if (L.icon !== it.icon) { e.ico.innerHTML = it.icon; L.icon = it.icon; }
    if (L.color !== it.color) { r.style.setProperty('--c', it.color); L.color = it.color; }
    L.tip = it.tip || '';
    if (L.main !== it.main) {
      e.main.innerHTML = it.main;
      if (L.main !== undefined) {
        r.classList.remove('bump');
        if (e.bumpRaf) cancelAnimationFrame(e.bumpRaf);
        e.bumpRaf = requestAnimationFrame(() => {
          e.bumpRaf = 0;
          r.classList.add('bump');
          clearTimeout(e.bumpT);
          e.bumpT = setTimeout(() => r.classList.remove('bump'), 480);
        });
      }
      L.main = it.main;
    }
    if (L.sub !== it.sub) { e.sub.textContent = it.sub || ''; L.sub = it.sub; }
    const f = Math.max(0, Math.min(1, it.frac)).toFixed(3);
    if (L.frac !== f) {
      r.style.setProperty('--f', f);
      if (e.fill) e.fill.style.transform = `scaleX(${f})`;
      L.frac = f;
    }
    const wantWarn = !!it.warn;
    if (L.warn !== wantWarn) { r.classList.toggle('warn', wantWarn); L.warn = wantWarn; }
    // порядок как в items
    if (prev ? prev.nextSibling !== r : host.firstChild !== r) host.insertBefore(r, prev ? prev.nextSibling : host.firstChild);
    prev = r;
  }
  for (const [k, e] of els) {
    if (seen.has(k) || e.leaving) continue;
    e.leaving = true; e.root.classList.add('out');
    { const c = tipOf(); if (c && c.anchor === e.root) hideTip(); }
    clearTimeout(e.leaveT);
    e.leaveT = setTimeout(() => { if (e.leaving) { e.root.remove(); els.delete(k); } }, 260);
  }
  refreshTip();
}

// наибольшее виденное время баффа (пока он активен)
export function buffFrac(key, t) {
  if (t <= 0) { delete maxT[key]; return 0; }
  if (!maxT[key] || t > maxT[key]) maxT[key] = t;
  return t / maxT[key];
}
