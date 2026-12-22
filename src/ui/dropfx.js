// ============================================================================
// ДОБЫЧА: показ выпавших предметов и реликвий.
//  · Обычное, магическое и редкое — тихое уведомление справа (не мешает бою, не ловит клики).
//  · Эпическое, легендарное, мифическое, мифическое+, реликвия — кинематографичное окно:
//    мир замирает, играет музыка и уникальные эффекты, пока не нажмёшь «Взять».
//  · Несколько окон подряд встают в очередь.
// ============================================================================
import { SLOTS, RARITIES, LEGEND_HOOKS } from '../game/constants.js';
import { compareItem, affixText } from '../game/systems.js';
import { fmt } from '../game/format.js';
import { assets } from './assets.js';
import { audioDrop } from './audio.js';
import { syncMythicAsh } from './effects.js';
import { getPrefs } from './prefs.js';

const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a, b) => a + Math.random() * (b - a);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// оформление ступеней. imp — момент «удара» (сек): к нему подгоняются картинка и звук
const TIER = {
  common:      { win: false, ms: 3400 },
  magic:       { win: false, ms: 4200 },
  rare:        { win: false, ms: 5200 },
  epic:        { win: true, ms: 5400, mode: 'epic',    label: 'ЭПИЧЕСКОЕ',   c: '#a86cf0', c2: '#e2c8ff', imp: 0.55, ready: 1200, sparks: 32, embers: 14, rays: false, bars: false, runes: false, shake: false },
  legendary:   { win: true, ms: 6000, mode: 'legend',  label: 'ЛЕГЕНДАРНОЕ', c: '#f2902c', c2: '#ffe49a', imp: 1.05, ready: 2200, sparks: 64, embers: 34, rays: true,  bars: true,  runes: false, shake: true,  pillar: true },
  mythic:      { win: true, ms: 6500, mode: 'eclipse', label: 'МИФИЧЕСКОЕ',  c: '#e6342e', c2: '#ff8a72', imp: 1.35, ready: 2650, sparks: 56, embers: 52, rays: false, bars: true,  runes: false, shake: true,  shards: 20, plus: false },
  mythic_plus: { win: true, ms: 7000, mode: 'eclipse', label: 'МИФИЧЕСКОЕ+', c: '#ff3428', c2: '#ffc0a8', imp: 1.65, ready: 3100, sparks: 78, embers: 84, rays: false, bars: true,  runes: false, shake: true,  shards: 28, plus: true },
  relic:       { win: true, ms: 6500, mode: 'relic',   label: 'РЕЛИКВИЯ',    c: '#c46bf0', c2: '#ff8a6b', imp: 1.60, ready: 3000, sparks: 64, embers: 30, rays: true,  bars: true,  runes: true,  shake: true },
};

let toastBox = null;
const queue = [];
let active = null;
let openTimer = 0;

export function isDropOpen() { return !!active || !!openTimer || queue.length > 0; }

// ---- вход: из render.handleEvents ----
export function showDrop(s, item) {
  if (!item) return;
  const tier = TIER[item.rarity] || TIER.common;
  if (!tier.win || getPrefs().dropReveal === false) { toast(s, item, tier); return; }
  queue.push({ s, item });
  if (!active && !openTimer) openNext();
}

// ---------------------------------------------------------------------------
// мелкая плашка справа
function slotName(item) {
  if (item.slot === 'relic') return 'Реликвия';
  const sl = SLOTS.find((x) => x.id === item.slot);
  return sl ? sl.name : '';
}
function topAffix(item) {
  const parts = item.affixes.slice(0, 2).map(affixText);
  if (item.flatDmg) parts.unshift('Урон ' + fmt(item.flatDmg));
  return parts.slice(0, 2).join(' · ');
}
function placeToasts() {
  const b = document.getElementById('battle');
  if (!toastBox || !b) return;
  const r = b.getBoundingClientRect();
  if (r.width < 50) return;
  const dots = document.getElementById('kill-dots');
  const top = dots ? dots.getBoundingClientRect().bottom + 14 : r.top + 170;
  toastBox.style.right = Math.max(8, innerWidth - r.right + 10) + 'px';
  toastBox.style.top = Math.max(8, top) + 'px';
  toastBox.style.bottom = 'auto';
  toastBox.style.maxWidth = Math.max(160, Math.min(280, r.width / 2 - 20)) + 'px';
}
function toast(s, item, tier) {
  if (!toastBox) {
    toastBox = document.createElement('div');
    toastBox.id = 'drop-toasts';
    document.body.appendChild(toastBox);
    window.addEventListener('resize', placeToasts);
  }
  placeToasts();
  const r = RARITIES.find((x) => x.id === item.rarity) || RARITIES[0];
  const isMPlus = item.rarity === 'mythic_plus';
  const el = document.createElement('div');
  el.className = 'drop-toast t-' + item.rarity;
  el.innerHTML = `<span class="gear-ic rar-${r.id}${isMPlus ? ' mythic-ash-host' : ''}"${isMPlus ? ' data-ash="icon"' : ''}>${assets.gear(item.slot)}</span>
    <div class="dt-txt"><div class="dt-name ${r.cls}${isMPlus ? ' mythic-ash-host' : ''}"${isMPlus ? ' data-ash="title"' : ''}>${esc(item.name)}</div>
    <div class="dt-sub">${esc(r.name)} · ${esc(slotName(item))}</div>
    <div class="dt-aff">${esc(topAffix(item))}</div></div>`;
  toastBox.appendChild(el);
  if (isMPlus) syncMythicAsh(el);
  while (toastBox.children.length > 4) toastBox.firstChild.remove();
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 420);
  }, tier.ms || 5200);
}

// ---------------------------------------------------------------------------
// большое окно по центру
function otherPause(s) {
  const ov = document.getElementById('overlay');
  return !!(s.crossroad || s.compChoice || document.body.classList.contains('dying') || (ov && !ov.classList.contains('hidden')));
}

function openNext() {
  openTimer = 0;
  if (active) return;
  const job = queue.shift();
  if (!job) return;
  const { s, item } = job;
  const T = TIER[item.rarity] || TIER.epic;
  const r = RARITIES.find((x) => x.id === item.rarity) || RARITIES[0];
  const calm = reduce();

  let cmp = '';
  const c = compareItem(s, item);
  if (c) {
    const fmtPct = (v) => {
      const rv = Math.round(v * 10) / 10;
      const num = Math.abs(rv) >= 10 ? Math.round(Math.abs(rv)).toString() : Math.abs(rv).toFixed(1).replace(/\.0$/, '');
      return (rv >= 0 ? '+' : '−') + num + '%';
    };
    const bits = [];
    if (Math.abs(c.stats.click.pct) >= 0.3) bits.push(`Клик ${fmtPct(c.stats.click.pct)}`);
    if (Math.abs(c.stats.dps.pct) >= 0.3) bits.push(`DPS ${fmtPct(c.stats.dps.pct)}`);
    if (Math.abs(c.stats.crit.delta) >= 0.1) bits.push(`Крит ${c.stats.crit.delta > 0 ? '+' : '−'}${Math.abs(Math.round(c.stats.crit.delta * 10) / 10)}%`);
    if (Math.abs(c.stats.hp.delta) >= 1) bits.push(`HP ${c.stats.hp.delta > 0 ? '+' : '−'}${fmt(Math.round(Math.abs(c.stats.hp.delta)))}`);
    if (Math.abs(c.stats.gold.pct) >= 0.3) bits.push(`Золото ${fmtPct(c.stats.gold.pct)}`);
    if (Math.abs(c.stats.xp.pct) >= 0.3) bits.push(`Опыт ${fmtPct(c.stats.xp.pct)}`);
    const sub = bits.length ? `<div class="dw-cmp-sub">${esc(bits.slice(0, 4).join(' · '))}</div>` : '';
    const slotTag = item.slot === 'relic' && c.targetIdx !== null ? ` (слот ${c.targetIdx + 1})` : '';
    if (c.verdict === 'empty') {
      cmp = `<div class="dw-cmp up">Слот пуст${slotTag}</div>${sub}`;
    } else if (c.verdict === 'better') {
      cmp = `<div class="dw-cmp up">Лучше надетого${slotTag} · ▲ ${fmtPct(c.scorePct)}</div>${sub}`;
    } else if (c.verdict === 'worse') {
      cmp = `<div class="dw-cmp down">Слабее надетого${slotTag} · ▼ ${fmtPct(c.scorePct)}</div>${sub}`;
    } else {
      cmp = `<div class="dw-cmp eq">Равноценно надетому${slotTag}</div>${sub}`;
    }
  }

  const affs = item.affixes.map((a, i) => `<li style="--i:${i}">${esc(affixText(a))}</li>`);
  if (item.flatDmg) affs.unshift(`<li style="--i:-1">Урон оружия ${fmt(item.flatDmg)}</li>`);
  const hook = item.hook && LEGEND_HOOKS[item.hook]
    ? `<div class="dw-hook"><b>«${esc(LEGEND_HOOKS[item.hook].name)}»</b><span>${esc(LEGEND_HOOKS[item.hook].desc)}</span></div>` : '';

  const runes = T.runes ? `<svg class="dw-runes" viewBox="-200 -200 400 400" aria-hidden="true">
      <circle r="190" fill="none" stroke="currentColor" stroke-width="1.2"/><circle r="162" fill="none" stroke="currentColor" stroke-width="0.8" stroke-dasharray="2 7"/>
      <g stroke="currentColor" stroke-width="1.4">${Array.from({ length: 36 }, (_, i) => `<line x1="0" y1="-190" x2="0" y2="${i % 3 === 0 ? -170 : -178}" transform="rotate(${i * 10})"/>`).join('')}</g>
      <g fill="none" stroke="currentColor" stroke-width="1.2"><polygon points="0,-150 130,75 -130,75"/><polygon points="0,150 130,-75 -130,-75"/></g>
    </svg>` : '';

  const isMythicPlus = item.rarity === 'mythic_plus';
  const isEclipse = T.mode === 'eclipse';
  const pillarHtml = T.pillar ? '<div class="dw-pillar" aria-hidden="true"></div>' : '';
  const eclipseHtml = isEclipse ? `<div class="dw-eclipse${T.plus ? ' plus' : ''}" aria-hidden="true"></div>` : '';

  const root = document.createElement('div');
  root.id = 'drop-win';
  root.className = `dw tier-${item.rarity}${isEclipse ? ' is-eclipse' : ''}${calm ? ' calm' : ''}`;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', T.label);
  root.style.cssText = `--c:${T.c};--c2:${T.c2};--imp:${calm ? 0 : T.imp}s`;
  root.innerHTML = `
    <div class="dw-dim"></div>
    ${T.bars ? '<div class="dw-bars"><i></i><i></i></div>' : ''}
    ${T.rays ? '<div class="dw-beam"></div><div class="dw-halo"></div>' : ''}
    ${pillarHtml}
    ${eclipseHtml}
    ${runes}
    ${!isEclipse ? '<div class="dw-ring"></div><div class="dw-ring r2"></div>' : ''}
    <canvas class="dw-fx" aria-hidden="true"></canvas>
    <div class="dw-flash"></div>
    <div class="dw-card">
      <i class="dw-orn tl" aria-hidden="true"></i><i class="dw-orn tr" aria-hidden="true"></i>
      <i class="dw-orn bl" aria-hidden="true"></i><i class="dw-orn br" aria-hidden="true"></i>
      <div class="dw-label"><span>${T.label}</span></div>
      <div class="dw-icon"><span class="gear-ic rar-${r.id}${isMythicPlus ? ' mythic-ash-host' : ''}">${assets.gear(item.slot)}</span></div>
      <h2 class="dw-name ${r.cls}${isMythicPlus ? ' mythic-ash-host mythic-ash-big' : ''}">${esc(item.name)}</h2>
      <div class="dw-slot">${esc(slotName(item))}${item.zone ? ' · найдено в зоне ' + item.zone : ''} · свойств: ${item.affixes.length}${item.hook ? ' + эффект' : ''}</div>
      <ul class="dw-affs">${affs.join('')}</ul>
      ${hook}
      ${cmp}
      <button class="dw-btn" type="button">Взять</button>
      <div class="dw-hint">Enter · Пробел</div>
    </div>`;
  document.body.appendChild(root);
  if (isMythicPlus) syncMythicAsh(root);
  s.storyPause = true;
  active = { root, s };
  audioDrop(item.rarity, 'open');
  const stopFx = calm ? () => {} : startDropCanvas(root.querySelector('.dw-fx'), T);

  const impMs = calm ? 0 : T.imp * 1000;
  const tShake = setTimeout(() => {
    if (!T.shake || calm) return;
    document.body.classList.add('dw-shake');
    setTimeout(() => document.body.classList.remove('dw-shake'), 700);
  }, impMs);

  const close = () => {
    if (!active || active.root !== root || !root.classList.contains('ready')) return;
    document.removeEventListener('keydown', key, true);
    clearTimeout(tShake);
    clearTimeout(tReady);
    stopFx();
    root.classList.add('out');
    setTimeout(() => root.remove(), 480);
    active = null;
    audioDrop(item.rarity, 'close');
    if (queue.length) openTimer = setTimeout(openNext, 360);
    else s.storyPause = otherPause(s);
  };
  const key = (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Escape') {
      ev.preventDefault(); ev.stopPropagation(); close();
    }
  };
  document.addEventListener('keydown', key, true);
  root.querySelector('.dw-btn').addEventListener('click', close);
  const tReady = setTimeout(() => {
    if (!active || active.root !== root) return;
    root.classList.add('ready');
    audioDrop(item.rarity, 'ready');
  }, calm ? 250 : T.ready);
}

// ---------------------------------------------------------------------------
// Canvas-эффекты окна добычи:
//  · epic / legendary / relic — сходящиеся огоньки, золотой столп пламени (legend), искры и угли
//  · mythic / mythic_plus — уникальный «Кровавый Раскол и Затмение» БЕЗ лучей по кругу:
//    рваный алый разлом реальности → чёрное затмение с кипящей алой короной →
//    раскол на обсидианово-кровавые осколки + буря восходящего красного пепла!
function makePoly(n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd(-0.28, 0.28);
    const rad = rnd(0.5, 1.05);
    pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
  }
  return pts;
}

function buildRiftPath(height, segs = 14) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const taper = Math.sin(u * Math.PI);
    pts.push({ u, dx: (i === 0 || i === segs) ? 0 : rnd(-26, 26) * taper });
  }
  const forks = Array.from({ length: 7 }, () => {
    const idx = 2 + ((Math.random() * (segs - 4)) | 0);
    const dir = Math.random() < 0.5 ? -1 : 1;
    return {
      idx,
      pts: [
        [dir * rnd(24, 58), rnd(-24, 24)],
        [dir * rnd(62, 130), rnd(-56, 56)],
        [dir * rnd(95, 185), rnd(-80, 80)],
      ],
    };
  });
  return { pts, forks, height };
}

function startDropCanvas(canvas, T) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, raf = 0, alive = true, shaftGrad = null;
  const isEclipse = T.mode === 'eclipse';

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (T.rays) {
      const cx = W * 0.5, cy = H * 0.48, rad = Math.max(W, H) * 0.72;
      shaftGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad);
      shaftGrad.addColorStop(0, T.c2);
      shaftGrad.addColorStop(0.28, T.c);
      shaftGrad.addColorStop(1, 'transparent');
    }
  };
  resize();
  window.addEventListener('resize', resize);

  // Для легендарки/реликвии — мягкие нерегулярные лучи; для мифика — НЕТ (rays: false)
  const shafts = T.rays ? Array.from({ length: 5 }, (_, i) => ({
    base: (i / 5) * Math.PI * 2 + rnd(-0.25, 0.25),
    w: rnd(0.08, 0.2),
    spd: rnd(-0.04, 0.04) || 0.024,
    ph: rnd(0, Math.PI * 2),
    op: rnd(0.06, 0.12),
  })) : [];

  // Сходящиеся огоньки / пепел до удара
  const wisps = Array.from({ length: Math.round(T.sparks * (isEclipse ? 0.75 : 0.55)) }, () => {
    const a = rnd(0, Math.PI * 2), r = rnd(150, isEclipse ? 460 : 380);
    return { a, r, r0: r, spin: rnd(-2.2, 2.2), sz: rnd(1.5, 3.4), px: 0, py: 0, init: false };
  });

  // Разлом реальности для мифика
  const rift = isEclipse ? buildRiftPath(520, 14) : null;
  const rift2 = (isEclipse && T.plus) ? buildRiftPath(460, 12) : null;

  // Осколки обсидианово-кровавого разлома (уникальный взрыв мифика!)
  const shards = [];
  const spawnShards = (cx, cy) => {
    const n = T.shards || 20;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rnd(-0.18, 0.18);
      const sp = rnd(140, T.plus ? 560 : 460);
      shards.push({
        x: cx + rnd(-18, 18), y: cy + rnd(-45, 45),
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - rnd(10, 80),
        rot: rnd(0, Math.PI * 2), vrot: rnd(-4.5, 4.5),
        flip: rnd(0, Math.PI * 2), vflip: rnd(2.2, 5.2),
        sz: rnd(10, T.plus ? 28 : 22),
        pts: makePoly(4 + ((Math.random() * 3) | 0)),
        life: 0, max: rnd(1.2, 2.3),
      });
    }
  };

  // Разлёт искр со шлейфами в момент удара
  const burst = [];
  let bursted = false;
  const spawnBurst = (cx, cy) => {
    for (let i = 0; i < T.sparks; i++) {
      const a = rnd(0, Math.PI * 2);
      const sp = rnd(180, T.mode === 'legend' ? 840 : 720) * (Math.random() < 0.28 ? 1.35 : 1);
      burst.push({
        x: cx, y: cy, px: cx, py: cy,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - rnd(0, 110),
        life: 0, max: rnd(0.55, 1.55), sz: rnd(1.4, 3.6), hot: Math.random() < 0.45,
      });
    }
    if (isEclipse) spawnShards(cx, cy);
  };

  // Восходящие угли / красный пепел после удара
  const embers = Array.from({ length: T.embers }, () => ({
    x: rnd(0, W), y: rnd(H * 0.25, H * 1.05),
    vy: isEclipse ? rnd(-24, -76) : rnd(-36, -92),
    vx: isEclipse ? rnd(-10, 22) : rnd(-14, 14),
    sz: isEclipse ? rnd(1.2, 3.4) : rnd(1.2, 3.2),
    rot: rnd(0, Math.PI * 2), vrot: rnd(-3.2, 3.2),
    flip: rnd(0, Math.PI * 2), vflip: rnd(1.8, 4.4),
    ph: rnd(0, Math.PI * 2), op: rnd(0.4, 0.9),
    flake: isEclipse && Math.random() < 0.58,
    pts: isEclipse ? makePoly(5 + ((Math.random() * 2) | 0)) : null,
  }));

  // Рисует живой рваный алый разлом реальности (только для Мифика / Мифика+)
  const drawRift = (rf, cx, cy, prog, widthMul, rotAng = 0) => {
    const halfH = Math.min(H * 0.44, rf.height * 0.5) * Math.min(1, prog * 1.25);
    ctx.save();
    ctx.translate(cx, cy);
    if (rotAng) ctx.rotate(rotAng);
    const pts = rf.pts.map(p => [p.dx * (0.65 + prog * 0.55), (p.u - 0.5) * 2 * halfH]);

    // Внешнее багровое свечение трещины (двойной аддитивный штрих вместо медленного shadowBlur)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.strokeStyle = 'rgba(255, 40, 32, 0.22)';
    ctx.lineWidth = (28 + prog * 30) * widthMul;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(210, 22, 26, 0.55)';
    ctx.lineWidth = (10 + prog * 18) * widthMul;
    ctx.stroke();

    // Раскалённая сердцевина разлома
    ctx.strokeStyle = T.plus ? '#ffe2d6' : '#ff9480';
    ctx.lineWidth = (2 + prog * 4.5) * widthMul;
    ctx.stroke();

    // Боковые рваные ответвления трещины
    if (prog > 0.22) {
      const fk = Math.min(1, (prog - 0.22) / 0.78);
      for (const f of rf.forks) {
        const base = pts[f.idx];
        if (!base) continue;
        ctx.beginPath();
        ctx.moveTo(base[0], base[1]);
        for (let j = 0; j < f.pts.length; j++) {
          const stepK = Math.max(0, Math.min(1, fk * 3 - j));
          if (stepK <= 0) break;
          ctx.lineTo(base[0] + f.pts[j][0] * stepK, base[1] + f.pts[j][1] * stepK);
        }
        ctx.strokeStyle = 'rgba(255, 46, 36, 0.28)';
        ctx.lineWidth = 5.5 * widthMul;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 76, 56, 0.85)';
        ctx.lineWidth = 1.6 * widthMul;
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  // Рисует живую органичную корону Кровавого Затмения вокруг карточки (без полос по кругу!)
  const drawBloodEclipse = (cx, cy, t, post) => {
    const r = Math.max(255, Math.min(W, H) * (T.plus ? 0.37 : 0.34));
    const fade = post < 0 ? Math.min(1, t / Math.max(0.1, T.imp)) * 0.78 : Math.min(1, post / 0.4);
    const scale = post < 0 ? (1.28 - 0.28 * (t / Math.max(0.1, T.imp))) : (0.94 + Math.min(1, post / 0.55) * 0.08);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // 1. Внешнее дымчатое багровое зарево (чисто радиальное, без полос)
    const g = ctx.createRadialGradient(0, 0, r * 0.74, 0, 0, r * 1.65);
    g.addColorStop(0, 'rgba(255, 42, 30, 0)');
    g.addColorStop(0.28, `rgba(255, 48, 34, ${(0.56 * fade).toFixed(3)})`);
    g.addColorStop(0.56, `rgba(176, 16, 22, ${(0.26 * fade).toFixed(3)})`);
    g.addColorStop(1, 'transparent');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // 2. Живые перетекающие кольца кипящей алой плазмы по ободу затмения
    const rings = T.plus ? 3 : 2;
    for (let k = 0; k < rings; k++) {
      const rr = r * (0.96 + k * 0.11);
      const spd = k % 2 === 0 ? 1.35 : -1.05;
      ctx.beginPath();
      const steps = 84;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const wob = Math.sin(a * 5 + t * spd * 1.7 + k) * (8 + k * 2)
          + Math.cos(a * 9 - t * spd * 2.2) * 4.5
          + Math.sin(a * 3 + t * 0.85) * 6;
        const rad = rr + wob;
        const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      const baseAlpha = fade * (0.85 + 0.15 * Math.sin(t * 2.4 + k));
      ctx.strokeStyle = 'rgba(255, 40, 32, 0.22)';
      ctx.lineWidth = k === 0 ? 15 : 9;
      ctx.globalAlpha = baseAlpha;
      ctx.stroke();
      ctx.strokeStyle = k === 0
        ? (T.plus ? 'rgba(255, 138, 108, 0.92)' : 'rgba(255, 72, 54, 0.84)')
        : k === 1 ? 'rgba(230, 32, 30, 0.56)' : 'rgba(176, 18, 28, 0.38)';
      ctx.lineWidth = k === 0 ? 3.5 : k === 1 ? 2.2 : 1.5;
      ctx.stroke();
    }

    // 3. Тёмный диск затмения в центре (создаёт контраст с алой короной)
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.86 * fade;
    const dark = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, r * 0.96);
    dark.addColorStop(0, '#040103');
    dark.addColorStop(0.84, '#0c0205');
    dark.addColorStop(1, 'rgba(18, 3, 6, 0)');
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  const t0 = performance.now();
  let last = t0;
  let finished = false;
  const tick = (now) => {
    raf = 0;
    if (!alive || document.hidden) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = (now - t0) / 1000;
    const cx = W * 0.5, cy = H * 0.48;

    ctx.clearRect(0, 0, W, H);

    // 1. ФАЗА ЗАРЯДА ДО УДАРА
    if (t < T.imp) {
      const k = Math.min(1, t / Math.max(0.01, T.imp));
      const ease = k * k;

      if (isEclipse) {
        drawBloodEclipse(cx, cy, t, -1);
        ctx.globalCompositeOperation = 'lighter';
        drawRift(rift, cx, cy, Math.min(1, k * 1.15), 0.7 + ease * 0.8, 0);
        if (rift2 && k > 0.25) drawRift(rift2, cx, cy, (k - 0.25) / 0.75, 0.55 + ease * 0.5, 0.36);
      } else {
        ctx.globalCompositeOperation = 'lighter';
      }

      // Сходящиеся искры / втягивание в центр
      for (const w of wisps) {
        const curR = w.r0 * (1 - ease * 0.92);
        const curA = w.a + w.spin * ease;
        const x = cx + Math.cos(curA) * curR;
        const y = cy + Math.sin(curA) * curR;
        if (w.init) {
          ctx.strokeStyle = isEclipse ? '#ff5442' : T.c2;
          ctx.globalAlpha = 0.22 + 0.68 * ease;
          ctx.lineWidth = w.sz * (1 - ease * 0.3);
          ctx.beginPath(); ctx.moveTo(w.px, w.py); ctx.lineTo(x, y); ctx.stroke();
        }
        w.px = x; w.py = y; w.init = true;
      }
    } else {
      // 2. ФАЗА ПОСЛЕ УДАРА
      if (!bursted) { bursted = true; spawnBurst(cx, cy); }
      const post = t - T.imp;

      if (isEclipse) {
        drawBloodEclipse(cx, cy, t, post);
        // Угасающий шрам разлома в первые 0.65 с после раскола
        if (post < 0.75) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.max(0, 1 - post / 0.75);
          drawRift(rift, cx, cy, 1, 1.4 - post * 0.9, 0);
          ctx.restore();
        }
      }

      ctx.globalCompositeOperation = 'lighter';

      // Мягкие лучи (только для legendary/relic — у mythic rays=false!)
      if (shafts.length && shaftGrad) {
        const fade = Math.min(1, post / 0.9);
        const rad = Math.max(W, H) * 0.72;
        ctx.fillStyle = shaftGrad;
        for (const s of shafts) {
          const ang = s.base + post * s.spd;
          const breath = 0.7 + 0.3 * Math.sin(post * 1.1 + s.ph);
          const x1 = cx + Math.cos(ang - s.w) * rad, y1 = cy + Math.sin(ang - s.w) * rad;
          const x2 = cx + Math.cos(ang + s.w) * rad, y2 = cy + Math.sin(ang + s.w) * rad;
          ctx.globalAlpha = s.op * breath * fade;
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath(); ctx.fill();
        }
      }

      // Уникальные обсидианово-кровавые осколки раскола (Мифик / Мифик+)
      if (shards.length) {
        ctx.globalCompositeOperation = 'source-over';
        for (let i = shards.length - 1; i >= 0; i--) {
          const sh = shards[i];
          sh.life += dt;
          if (sh.life >= sh.max) { shards.splice(i, 1); continue; }
          sh.vx *= Math.exp(-dt * 1.7);
          sh.vy = sh.vy * Math.exp(-dt * 1.5) + 95 * dt;
          sh.x += sh.vx * dt; sh.y += sh.vy * dt;
          sh.rot += sh.vrot * dt; sh.flip += sh.vflip * dt;
          const k = 1 - sh.life / sh.max;
          const sy = Math.max(0.24, Math.abs(Math.cos(sh.flip)));
          ctx.save();
          ctx.translate(sh.x, sh.y);
          ctx.rotate(sh.rot);
          ctx.scale(1, sy);
          ctx.globalAlpha = Math.min(1, k * 1.45);
          ctx.beginPath();
          sh.pts.forEach(([px, py], j) => {
            if (j === 0) ctx.moveTo(px * sh.sz, py * sh.sz);
            else ctx.lineTo(px * sh.sz, py * sh.sz);
          });
          ctx.closePath();
          ctx.fillStyle = '#140306';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 44, 32, 0.32)';
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.strokeStyle = k > 0.5 ? '#ff5844' : '#b81a1e';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }
        ctx.globalCompositeOperation = 'lighter';
      }

      // Взрывные искры со шлейфами
      ctx.lineCap = 'round';
      for (let i = burst.length - 1; i >= 0; i--) {
        const p = burst[i];
        p.life += dt;
        if (p.life >= p.max) {
          const lastIdx = burst.length - 1;
          if (i !== lastIdx) burst[i] = burst[lastIdx];
          burst.pop();
          continue;
        }
        p.px = p.x; p.py = p.y;
        p.vx *= Math.exp(-dt * 2.3);
        p.vy = p.vy * Math.exp(-dt * 2.1) + 135 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const k = 1 - p.life / p.max;
        ctx.strokeStyle = p.hot ? (isEclipse ? '#ffd8c8' : '#fff3cc') : T.c2;
        ctx.globalAlpha = k * k;
        ctx.lineWidth = p.sz * k;
        ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(p.x, p.y); ctx.stroke();
      }

      // Парящие угли и красный пепел (для мифика — полноценные кружащиеся чешуйки красного пепла!)
      const eFade = Math.min(1, post / 0.7);
      for (const e of embers) {
        e.y += e.vy * dt;
        e.x += (e.vx + Math.sin(post * 1.4 + e.ph) * 20) * dt;
        if (e.y < -20) { e.y = H + 12; e.x = rnd(0, W); }
        if (e.x > W + 20) e.x = -12;
        if (e.flake && e.pts) {
          e.rot += e.vrot * dt;
          e.flip += e.vflip * dt;
          const tilt = Math.cos(e.flip);
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.translate(e.x, e.y);
          ctx.rotate(e.rot);
          ctx.scale(1, Math.max(0.24, Math.abs(tilt)));
          ctx.globalAlpha = e.op * eFade;
          ctx.fillStyle = tilt > 0 ? '#ea3e34' : '#5e1014';
          ctx.beginPath();
          e.pts.forEach(([px, py], j) => {
            if (j === 0) ctx.moveTo(px * e.sz, py * e.sz);
            else ctx.lineTo(px * e.sz, py * e.sz);
          });
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          ctx.globalCompositeOperation = 'lighter';
        } else {
          ctx.fillStyle = isEclipse ? '#ff624c' : T.c2;
          ctx.globalAlpha = e.op * eFade * (0.65 + 0.35 * Math.sin(post * 3 + e.ph));
          ctx.beginPath(); ctx.arc(e.x, e.y, e.sz, 0, Math.PI * 2); ctx.fill();
        }
      }
      if (!shafts.length && !embers.length && !burst.length && !shards.length && !isEclipse) {
        finished = true;
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (!finished) raf = requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, W, H);
  };
  const onVis = () => {
    if (!alive || finished) return;
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  };
  document.addEventListener('visibilitychange', onVis);
  if (!document.hidden) raf = requestAnimationFrame(tick);

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVis);
  };
}
