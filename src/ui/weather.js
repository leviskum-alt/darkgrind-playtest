// ============================================================================
// ПОГОДА И ЖИВОЙ ФОН — canvas-слой поверх SVG-сцены биома.
//  • ветер: порывы раскачивают деревья/камыш (CSS-переменная --wind) и сносят листья, дождь, пепел
//  • дождь: три глубины, косые струи по ветру, брызги на земле (дальние капли падают выше, ближние ниже),
//    плавные циклы «ясно → морось → ливень → прояснение», затемнение сцены, молнии в топях
//  • листва: кружащиеся мёртвые листья (кувыркаются, трепещут, ложатся у земли)
//  • птицы: стаи ворон с взмахами и планированием, летучие мыши (рваный полёт), светлячки/болотные огни
//  • пепел, угли, пыль в лучах, искры пустоты, осколки бездны — у своих биомов
// Два слоя: back (за врагом) и front (редкие крупные листья/капли перед ним — глубина).
// Адаптивное качество: если кадры тяжёлые — число частиц снижается. prefers-reduced-motion — ничего не рисуем.
// API: setWeather(biomeKey, boss)
// ============================================================================

import { getPrefs, onPrefsChange } from './prefs.js';

const R = (a, b) => a + Math.random() * (b - a);
const RI = (a, b) => Math.floor(R(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

// профили биомов
const PROFILES = {
  b0: { wind: 22, rain: 'cycle', rainMax: 0.75, leaves: 24, leafCols: ['#5a4a2a', '#6b5530', '#463d28', '#7a6234', '#3f3a2a'], birds: 'crow', fog: 0 },
  b1: { wind: 12, rain: 'steady', rainMax: 1.0, lightning: true, wisps: 16, leaves: 0, birds: null, midge: 26 },
  b2: { wind: 30, rain: 'none', leaves: 9, leafCols: ['#55554c', '#403f3a', '#66655a'], birds: 'crow', dust: 16, dustCol: '#9aa39a' },
  b3: { wind: 16, rain: 'steady', rainMax: 1.0, windowRain: true, lightning: true, leaves: 0, birds: null, motes: 0, sparks: 0 },
  b4: { wind: 18, rain: 'none', ash: 60, embers: 22, birds: null },
  b5: { wind: 0, rain: 'none', voidSparks: 34, birds: null },
  a:  { wind: 2, rain: 'none', soot: 34, frontSoot: 8, shards: 8, shardCol: '#0d060a', shardRim: '#9c2620', embers: 10, emberCols: ['#d93a28', '#a8221c', '#ff784c'], birds: null },
};

// хуки для звука (audio.js): гром при молнии, крик при появлении стаи, порыв ветра
export const weatherHooks = { onBolt: null, onFlock: null, onGust: null };
export function getWeatherState() {
  return { key, rain: rain.level, rainScale: rainScale(), wind: wind.v, windBase: prof.wind, gust: wind.gust, windowRain: !!prof.windowRain, boss };
}

let deep = null, back = null, front = null, dctx = null, bctx = null, fctx = null, battleEl = null, bgEl = null;
let pCv = null, pCtx = null, pHost = null, pW = 0, pH = 0, pDirty = false;
const pDrops = [], pSplashes = [];
let W = 0, H = 0, dpr = 1;
let key = null, prof = PROFILES.b0, boss = false;
let raf = 0, last = 0, started = false, visBound = false, frontDirty = false, deepDirty = false;
let quality = 1, frameAvg = 4;
let reduce = false;

const RAIN_LAYERS = [
  [0, 0.33, 0.6, 'rgba(150,170,190,0.28)'],
  [0.33, 0.66, 0.9, 'rgba(170,190,210,0.38)'],
  [0.66, 1.01, 1.2, 'rgba(195,212,230,0.5)'],
];

// ---- состояние мира ----
const wind = { base: 0, gust: 0, gustTarget: 0, next: 4, v: 0, cssT: 0 };
const rain = { level: 0, target: 0, mode: 'clear', timer: 10 };
const flash = { a: 0, pulses: [], bolt: null, next: 12 };
let leaves = [], drops = [], splashes = [], motes = [], birds = [], wisps = [], birdTimer = 8, frontLeaves = [];
let pxX = 0, pxY = 0;

export function setWeatherParallax(x, y) {
  pxX = x || 0;
  pxY = y || 0;
}

function parallaxOffset(z) {
  const sc = Math.max(W / 900, H / 520) * 1.12;
  return [pxX * (-7 - 22.4 * z) * sc, pxY * (-2.8 - 7.7 * z) * sc];
}

function groundParallaxOffset() {
  return parallaxOffset(1);
}

function swapPop(arr, i) {
  const lastIdx = arr.length - 1;
  if (i !== lastIdx) arr[i] = arr[lastIdx];
  arr.pop();
}

const sprites = {};
function glowSprite(color, size = 32) {
  const k = color + size;
  if (sprites[k]) return sprites[k];
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, color); gr.addColorStop(0.35, color + '66'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return (sprites[k] = c);
}

// Предрендеренные спрайты капель дождя: прозрачный тающий хвост, тёмная линза преломления и светлая капля на острие
const rainSprites = [];
function getRainSprite(tier) {
  if (rainSprites[tier]) return rainSprites[tier];
  const w = tier === 2 ? 14 : (tier === 1 ? 10 : 8);
  const h = tier === 2 ? 64 : (tier === 1 ? 52 : 40);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const cx = w / 2;

  // 1. Внешний мягкий водный ореол преломления (очень прозрачный)
  const halo = g.createLinearGradient(0, 0, 0, h);
  halo.addColorStop(0, 'rgba(165, 206, 238, 0)');
  halo.addColorStop(0.55, `rgba(165, 206, 238, ${tier === 2 ? 0.08 : tier === 1 ? 0.06 : 0.04})`);
  halo.addColorStop(0.92, `rgba(186, 224, 250, ${tier === 2 ? 0.18 : tier === 1 ? 0.13 : 0.08})`);
  halo.addColorStop(1, 'rgba(215, 238, 255, 0)');
  g.fillStyle = halo;
  g.beginPath();
  g.moveTo(cx, 0);
  g.quadraticCurveTo(cx + (tier === 2 ? 2.6 : 1.7), h * 0.72, cx + (tier === 2 ? 2.1 : 1.4), h - 2);
  g.arc(cx, h - 2.5, tier === 2 ? 2.1 : 1.4, 0, Math.PI);
  g.quadraticCurveTo(cx - (tier === 2 ? 2.6 : 1.7), h * 0.72, cx, 0);
  g.fill();

  // 2. Тёмное оптическое ядро преломления внутри нижней части капли (эффект водной линзы)
  if (tier >= 1) {
    const core = g.createLinearGradient(0, h * 0.45, 0, h - 2);
    core.addColorStop(0, 'rgba(8, 16, 26, 0)');
    core.addColorStop(0.7, `rgba(8, 16, 26, ${tier === 2 ? 0.22 : 0.14})`);
    core.addColorStop(1, 'rgba(8, 16, 26, 0)');
    g.fillStyle = core;
    g.fillRect(cx - 0.55, h * 0.45, 1.1, h * 0.48);
  }

  // 3. Основной прозрачный сужающийся шлейф движения
  const trail = g.createLinearGradient(0, 0, 0, h - 1);
  trail.addColorStop(0, 'rgba(190, 218, 240, 0)');
  trail.addColorStop(0.45, `rgba(190, 218, 240, ${tier === 2 ? 0.12 : tier === 1 ? 0.1 : 0.07})`);
  trail.addColorStop(0.86, `rgba(210, 232, 248, ${tier === 2 ? 0.3 : tier === 1 ? 0.24 : 0.16})`);
  trail.addColorStop(1, `rgba(232, 244, 255, ${tier === 2 ? 0.46 : tier === 1 ? 0.34 : 0.22})`);
  g.strokeStyle = trail;
  g.lineWidth = tier === 2 ? 1.15 : (tier === 1 ? 0.9 : 0.7);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx, 1);
  g.lineTo(cx, h - 2.5);
  g.stroke();

  // 4. Лёгкая хроматическая кромка преломления сбоку у ближних капель
  if (tier === 2) {
    const rim = g.createLinearGradient(0, h * 0.4, 0, h - 2);
    rim.addColorStop(0, 'rgba(135, 205, 252, 0)');
    rim.addColorStop(0.8, 'rgba(135, 205, 252, 0.24)');
    rim.addColorStop(1, 'rgba(225, 244, 255, 0.32)');
    g.strokeStyle = rim;
    g.lineWidth = 0.65;
    g.beginPath();
    g.moveTo(cx + 0.95, h * 0.42);
    g.lineTo(cx + 1.05, h - 3);
    g.stroke();
  }

  // 5. Каустический блик на самой вершине падающей капли
  const tipR = tier === 2 ? 2.4 : (tier === 1 ? 1.7 : 1.2);
  const tip = g.createRadialGradient(cx, h - 2.6, 0, cx, h - 2.6, tipR);
  tip.addColorStop(0, `rgba(238, 248, 255, ${tier === 2 ? 0.58 : tier === 1 ? 0.42 : 0.26})`);
  tip.addColorStop(0.45, `rgba(186, 222, 248, ${tier === 2 ? 0.22 : 0.14})`);
  tip.addColorStop(1, 'rgba(186, 222, 248, 0)');
  g.fillStyle = tip;
  g.beginPath();
  g.arc(cx, h - 2.6, tipR, 0, TAU);
  g.fill();

  return (rainSprites[tier] = c);
}

function drawRefractiveDrop(g, x, y, vx, vy, len, tier, alphaMul = 1) {
  const spr = getRainSprite(tier);
  const invSpd = 1 / Math.hypot(vx, vy);
  const sin = vx * invSpd;
  const cos = vy * invSpd;
  const sh = len * (tier === 2 ? 1.65 : 1.45);
  const sw = spr.width * (sh / spr.height) * 1.15;
  g.setTransform(cos * dpr, -sin * dpr, sin * dpr, cos * dpr, x * dpr, y * dpr);
  if (alphaMul !== 1) g.globalAlpha = alphaMul;
  g.drawImage(spr, -sw * 0.5, -sh, sw, sh);
}

// ---------------------------------------------------------------------------
function ensureCanvases() {
  bgEl = document.getElementById('bg');
  battleEl = (bgEl && bgEl.parentElement) || document.getElementById('battle');
  if (!battleEl || !bgEl) return false;
  if (!back || !back.isConnected) {
    back = document.createElement('canvas'); back.id = 'bg-fx'; back.setAttribute('aria-hidden', 'true');
    front = document.createElement('canvas'); front.id = 'bg-fx-front'; front.setAttribute('aria-hidden', 'true');
    bgEl.after(back);
    battleEl.appendChild(front);
    bctx = back.getContext('2d'); fctx = front.getContext('2d');
    if (window.ResizeObserver) new ResizeObserver(resize).observe(bgEl);
    window.addEventListener('resize', resize);
  }
  const slot = bgEl.querySelector('.bg-deep-slot');
  if (slot) {
    if (!deep || deep.parentElement !== slot) {
      deep = document.createElement('canvas'); deep.id = 'bg-fx-deep'; deep.setAttribute('aria-hidden', 'true');
      slot.innerHTML = '';
      slot.appendChild(deep);
      dctx = deep.getContext('2d');
    }
  } else {
    deep = null; dctx = null;
  }
  resize();
  return true;
}
let scenePaused = false;
function weatherActive() {
  const pr = getPrefs();
  return !scenePaused && !!(pr.showWeather && pr.fxQuality !== 'low');
}
export function setWeatherPaused(on) {
  const next = !!on;
  if (next === scenePaused) return;
  scenePaused = next;
  if (!started || reduce) return;
  if (weatherActive()) {
    if (!document.hidden && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  } else if (raf) {
    cancelAnimationFrame(raf); raf = 0;
  }
}
function weatherDprCap() {
  return getPrefs().fxQuality === 'high' ? 1.25 : 1;
}
function resize() {
  const box = bgEl || battleEl;
  if (!box || !back) return;
  const r = box.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, weatherDprCap());
  const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
  const deepNeeds = deep && (deep.width !== Math.round(w * dpr) || deep.height !== Math.round(h * dpr));
  if (w === W && h === H && back.width === Math.round(w * dpr) && !deepNeeds) return;
  W = w; H = h;
  for (const c of [deep, back, front]) {
    if (!c) continue;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
  }
  if (dctx) dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bctx.setTransform(dpr, 0, 0, dpr, 0, 0); fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// ---------------------------------------------------------------------------
// ВЕТЕР
function updateWind(dt, now) {
  wind.next -= dt;
  if (wind.next <= 0) {
    wind.gustTarget = prof.wind ? R(1.4, 3.2) * (boss ? 1.4 : 1) : 0;
    wind.next = R(7, 18);
    wind.hold = R(1.5, 3.5);
    if (wind.gustTarget > 1.5 && weatherHooks.onGust) weatherHooks.onGust(key, wind.gustTarget);
  }
  if (wind.hold > 0) { wind.hold -= dt; wind.gust += (wind.gustTarget - wind.gust) * (1 - Math.exp(-dt * 1.3)); }
  else wind.gust += (0 - wind.gust) * (1 - Math.exp(-dt * 0.6));
  const breeze = 0.6 + 0.4 * Math.sin(now * 0.00031) + 0.2 * Math.sin(now * 0.0011);
  wind.v = prof.wind * (breeze + wind.gust);             // px/с
  // Силу качания деревьев (--wind) здесь больше НЕ меняем. Переменная стоит внутри keyframes, и любая её смена заставляла
  // все ~40 анимаций фона мгновенно перескочить на новую амплитуду — отсюда «дёрганье покачиваний» ровно в моменты порывов.
  // Теперь амплитуда задаётся один раз на биом (setWeather), деревья качаются ровно; порывы видны по листьям, дождю и дыму.
}

// ДОЖДЬ: цикл состояний
function updateRain(dt) {
  if (getPrefs().devInfRain) {
    rain.target = 0.85;
    rain.level += (rain.target - rain.level) * (1 - Math.exp(-dt * 2.5));
    return;
  }
  const mode = prof.rain;
  if (mode === 'none') { rain.target = 0; }
  else if (mode === 'steady') {
    rain.timer -= dt;
    if (rain.timer <= 0) { rain.target = Math.random() < 0.2 ? R(0.1, 0.25) : R(0.55, prof.rainMax); rain.timer = R(14, 35); }
  } else {
    rain.timer -= dt;
    if (rain.timer <= 0) {
      if (rain.mode === 'clear') { rain.mode = 'rain'; rain.target = R(0.3, prof.rainMax); rain.timer = R(25, 55); }
      else { rain.mode = 'clear'; rain.target = 0; rain.timer = R(35, 80); }
    }
  }
  if (boss && mode !== 'none') rain.target = Math.max(rain.target, 0.55);
  rain.level += (rain.target - rain.level) * (1 - Math.exp(-dt * 0.35));
  if (rain.level < 0.004) rain.level = 0;
}

// МОЛНИЯ
function bolt() {
  // дальний зигзаг от верха сцены
  const pts = []; let x = R(W * 0.15, W * 0.85), y = 0;
  const endY = R(H * 0.35, H * 0.55);
  while (y < endY) { pts.push([x, y]); y += R(14, 30); x += R(-22, 22); }
  const branches = [];
  for (let i = 3; i < pts.length - 2; i += RI(2, 3)) if (Math.random() < 0.6) {
    let bx = pts[i][0], by = pts[i][1]; const seg = [[bx, by]]; const dir = Math.random() < 0.5 ? -1 : 1;
    for (let k = 0; k < RI(2, 4); k++) { bx += dir * R(8, 20); by += R(10, 22); seg.push([bx, by]); }
    branches.push(seg);
  }
  flash.bolt = { pts, branches, life: 0.22 };
  if (weatherHooks.onBolt) {
    const xNorm = W > 0 && pts.length ? clamp((pts[0][0] / W) * 2 - 1, -1, 1) : 0;
    weatherHooks.onBolt(xNorm, !!prof.windowRain);
  }
  flash.pulses = [{ t: 0, a: 0.55 }, { t: 0.11, a: 0.35 }, { t: 0.3, a: 0.8 }];
  flash.clock = 0;
}
function updateFlash(dt) {
  if (prof.lightning && rain.level > 0.45) {
    flash.next -= dt;
    if (flash.next <= 0) { bolt(); flash.next = R(7, 22); }
  }
  let a = 0;
  if (flash.pulses.length) {
    flash.clock += dt;
    for (const p of flash.pulses) {
      const k = flash.clock - p.t;
      if (k >= 0 && k < 0.2) a = Math.max(a, p.a * (1 - k / 0.2));
    }
    if (flash.clock > 0.6) flash.pulses = [];
  }
  flash.a = a;
  if (flash.bolt) { flash.bolt.life -= dt; if (flash.bolt.life <= 0) flash.bolt = null; }
}

// ---------------------------------------------------------------------------
// ЧАСТИЦЫ
function groundY(z) { return H * (0.54 + 0.34 * z); }          // дальше (z=0) — выше, ближе (z=1) — ниже

function spawnDrop(initial) {
  const z = R(0, 1);
  const fg = !prof.windowRain && z > 0.86;
  const gy = prof.windowRain ? H * 0.74 : (fg ? H + 24 : groundY(z) + R(-6, 6));
  drops.push({
    x: R(-80, W + 140),
    y: initial ? R(-H * 0.15, gy) : R(-H * 0.35, -5),
    z, fg,
    vy: 420 + z * 520, len: 7 + z * 15, gy,
  });
}

function spawnLeaf(initial, fg) {
  const cols = prof.leafCols || ['#5a4a2a'];
  const s = fg ? R(7, 11) : R(3.2, 6.2);
  const l = {
    x: initial ? R(0, W) : (Math.random() < 0.5 ? R(-30, W * 0.6) : -20), y: initial ? R(-20, H * 0.9) : R(-30, H * 0.35),
    vx: R(-6, 14), vy: R(18, 44), s, rot: R(0, TAU), vr: R(-1.8, 1.8), ph: R(0, TAU), fl: R(2.2, 5), col: cols[RI(0, cols.length - 1)],
    sway: R(14, 34), grounded: 0, fg: !!fg, a: fg ? R(0.28, 0.45) : R(0.55, 0.9),
  };
  (fg ? frontLeaves : leaves).push(l);
}

function spawnMote(kind) {
  const p = { kind, x: R(0, W), y: R(0, H), vx: 0, vy: 0, r: 1.5, a: 0, ph: R(0, TAU), life: R(6, 14), t: R(0, 6), col: '#fff', s: 1 };
  if (kind === 'dust') { p.r = R(1, 2.2); p.vy = R(-3, 4); p.col = prof.dustCol || '#aaa'; p.life = R(8, 16); }
  else if (kind === 'mote') { p.r = R(1.2, 2.6); p.vy = R(-4, 6); p.col = prof.moteCol || '#e8c987'; p.x = R(W * 0.2, W * 0.8); p.y = R(0, H * 0.8); p.life = R(8, 16); }
  else if (kind === 'ash') {
    const cols = prof.ashCols || ['#9a9088', '#7b726a'];
    p.r = R(1.1, 2.7); p.vy = R(12, 32); p.col = cols[RI(0, cols.length - 1)]; p.y = R(-20, 0); p.life = 30; p.s = R(0.6, 1.4); p.flake = true;
  } else if (kind === 'ember' || kind === 'frontEmber') {
    const cols = prof.emberCols || ['#ff9a3c', '#e8531f'];
    const fg = kind === 'frontEmber';
    p.r = fg ? R(2.0, 3.6) : R(1.1, 2.3);
    p.vy = fg ? R(-46, -22) : R(-34, -14);
    p.col = cols[RI(0, cols.length - 1)];
    p.y = R(H * 0.52, H + 10);
    p.life = fg ? R(4, 8) : R(3.5, 7.5);
    p.z = fg ? 1.0 : R(0.35, 0.8);
  } else if (kind === 'void') { p.r = R(1, 2.4); p.vy = R(-18, -6); p.col = Math.random() < 0.5 ? '#b87cff' : '#6f8cff'; p.life = R(4, 9); }
  else if (kind === 'soot' || kind === 'frontSoot') {
    // #3 Мелкая обугленная сажа: падает сверху вниз как пепел (с естественным покачиванием и гравитацией)
    const fg = kind === 'frontSoot';
    p.r = fg ? R(0.95, 1.65) : R(0.55, 1.25);
    p.vy = fg ? R(42, 72) : R(26, 52);
    p.col = fg ? '#0a0508' : (Math.random() < 0.65 ? '#11080c' : '#1c0f14');
    p.rim = Math.random() < 0.28 ? 'rgba(210, 44, 34, 0.36)' : null;
    p.y = R(-36, -6);
    p.t = 0;
    p.a = 1;
    p.life = 999;
    p.rot = R(0, TAU);
    p.vr = R(-1.8, 1.8);
    p.z = fg ? 1.0 : R(0.25, 0.78);
    p.ps = R(1.6, 2.6);
    p.sway = fg ? R(14, 26) : R(10, 20);
    p.s = R(0.60, 1.12);
    p.skew = R(0.55, 0.95);
    p.asym = R(-0.35, 0.35);
  }
  else if (kind === 'shard') {
    p.r = R(2.2, 5.4); p.vy = R(-14, -4.5); p.col = prof.shardCol || '#8b7fc4'; p.rim = prof.shardRim || null;
    p.life = R(10, 18); p.rot = R(0, TAU); p.vr = R(-0.45, 0.45); p.z = R(0.25, 0.85);
    p.skew = R(0.45, 0.95); p.asym = R(-0.35, 0.35);
  }
  else if (kind === 'midge') { p.r = R(0.8, 1.4); p.col = '#c9d6a0'; p.life = R(6, 12); p.cx = p.x; p.cy = p.y; p.rr = R(8, 30); p.sp = R(0.6, 1.6); }
  else if (kind === 'spark') { p.r = R(1, 1.8); p.vy = R(-26, -10); p.col = '#ffd38a'; p.life = R(2, 4); p.x = R(W * 0.1, W * 0.9); p.y = R(H * 0.5, H * 0.9); }
  motes.push(p);
}

function spawnWisp() {
  wisps.push({ cx: R(W * 0.05, W * 0.95), cy: R(H * 0.45, H * 0.88), ax: R(18, 60), ay: R(8, 26), sp: R(0.15, 0.45), ph: R(0, TAU), bl: R(0.5, 1.4), bp: R(0, TAU), s: R(10, 20) });
}

// ---- птицы ----
function spawnFlock() {
  const kind = prof.birds;
  if (!kind) return;
  const dir = Math.random() < 0.5 ? 1 : -1;
  const n = kind === 'crow' ? RI(3, 8) : RI(2, 4);
  const isDeep = Math.random() < 0.65;
  const baseY = kind === 'crow' ? R(H * 0.06, H * (isDeep ? 0.36 : 0.28)) : R(H * 0.08, H * 0.46);
  const z = isDeep ? R(0.42, 0.72) : R(0.78, 1.06);
  const sp = (kind === 'crow' ? R(52, 88) : R(68, 108)) * (isDeep ? 0.82 : 1);
  const flock = { kind, dir, birds: [] };
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / 2), side = i % 2 ? 1 : -1;
    flock.birds.push({
      kind, dir, deep: isDeep, x: (dir > 0 ? -30 : W + 30) - dir * (row * R(18, 34)), y: baseY + side * row * R(8, 16) + R(-6, 6),
      sp: sp * R(0.9, 1.1), z: z * R(0.85, 1.15), ph: R(0, TAU), ft: kind === 'crow' ? R(5.2, 7) : R(9, 12),
      glide: 0, gt: R(2, 5), bob: R(0, TAU), vy: 0, ty: baseY, turn: R(0.5, 1.5),
    });
  }
  birds.push(...flock.birds);
  if (weatherHooks.onFlock) weatherHooks.onFlock(kind, n, dir, isDeep);
}

function drawBird(g, b, t) {
  const s = 7 * b.z, d = b.dir;
  // взмах: ритм + планирование
  const flap = b.glide > 0 ? 0.28 + Math.sin(t * 1.6 + b.ph) * 0.08 : Math.sin(t * b.ft * TAU * 0.16 + b.ph * 3);
  const a = b.kind === 'crow' ? flap * 0.75 + 0.1 : flap * 0.9;
  g.save();
  g.translate(b.x, b.y + Math.sin(t * 2 + b.bob) * 1.2 * b.z);
  g.scale(d, 1);
  g.rotate(clamp(b.vy / 90, -0.4, 0.4));
  g.fillStyle = b.deep ? '#0d1610' : (b.kind === 'crow' ? '#05070a' : '#07050b');
  g.globalAlpha = b.deep ? 0.74 : 0.9;
  // тело и голова
  g.beginPath(); g.ellipse(0, 0, s * 0.75, s * 0.32, 0, 0, TAU); g.fill();
  g.beginPath(); g.arc(s * 0.78, -s * 0.06, s * 0.2, 0, TAU); g.fill();
  if (b.kind === 'crow') { g.beginPath(); g.moveTo(s * 0.95, -s * 0.07); g.lineTo(s * 1.28, 0); g.lineTo(s * 0.95, s * 0.06); g.fill(); }
  g.beginPath(); g.moveTo(-s * 0.7, 0); g.lineTo(-s * 1.3, -s * 0.1); g.lineTo(-s * 1.25, s * 0.2); g.closePath(); g.fill();
  // крылья (два сегмента: плечо + кисть) — обе стороны
  const L = s * (b.kind === 'crow' ? 1.35 : 1.5);
  for (const side of [-1, 1]) {
    const ay = -Math.sin(a) * L * 0.62, ax = side * Math.cos(a) * L * 0.62 * 0.9;
    const tipA = a * 0.45 - 0.35;
    const tx = ax + side * Math.cos(tipA) * L * 0.72, ty = ay - Math.sin(tipA) * L * 0.72;
    g.beginPath();
    g.moveTo(-s * 0.15, -s * 0.1);
    g.quadraticCurveTo(ax * 0.9, ay - s * 0.38, tx, ty);
    g.quadraticCurveTo(ax * 0.95 + side * s * 0.1, ay + s * 0.42, 0, s * 0.12);
    g.closePath(); g.fill();
    if (b.kind === 'bat') { // перепонка со скалоп-краем
      g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(ax * 0.5, ay + s * 0.8, 0, s * 0.18); g.lineTo(ax * 0.7, ay + s * 0.1); g.closePath(); g.fill();
    }
  }
  g.restore();
}

function updateBirds(dt, t) {
  birdTimer -= dt;
  if (birdTimer <= 0 && prof.birds) { if (birds.length < 12) spawnFlock(); birdTimer = prof.birds === 'crow' ? R(22, 48) : R(14, 30); }
  for (let i = birds.length - 1; i >= 0; i--) {
    const b = birds[i];
    const windPush = wind.v * 0.35;
    if (b.kind === 'bat') {
      b.turn -= dt;
      if (b.turn <= 0) { b.turn = R(0.3, 1.1); b.ty = clamp(b.y + R(-60, 60), H * 0.06, H * 0.6); }
      b.vy += ((b.ty - b.y) * 2.2 - b.vy) * Math.min(1, dt * 4);
      b.y += b.vy * dt;
    } else {
      b.gt -= dt;
      if (b.gt <= 0) { b.glide = b.glide > 0 ? 0 : R(1, 2.2); b.gt = b.glide > 0 ? b.glide : R(2.5, 6); }
      if (b.glide > 0) b.glide -= dt;
      b.vy += ((b.ty + Math.sin(t * 0.6 + b.ph) * 10 - b.y) * 1.2 - b.vy) * Math.min(1, dt * 2);
      b.y += b.vy * dt;
    }
    b.x += (b.sp * b.dir + windPush) * dt;
    if ((b.dir > 0 && b.x > W + 60) || (b.dir < 0 && b.x < -60)) swapPop(birds, i);
  }
}

// ---------------------------------------------------------------------------
function rainScale() {
  return (getPrefs().rainIntensity || 100) / 100;
}
function targetDrops() {
  const m = rainScale();
  return Math.min(Math.round(160 * m), Math.round(rain.level * 180 * m * quality * (W / 740)));
}

function topUp() {
  const q = quality;
  const want = (n) => Math.round(n * q);
  const dropsWant = targetDrops();
  const dropGap = dropsWant - drops.length;
  // При резком росте плотности (например 100% → 400%) рассеиваем новые капли по всей высоте экрана,
  // иначе сотни капель спавнятся в одной узкой полосе сверху и падают «волнами».
  const scatter = dropGap > 12;
  while (drops.length < dropsWant) spawnDrop(scatter);
  const lw = want(prof.leaves || 0);
  while (leaves.length < lw) spawnLeaf(leaves.length < lw * 0.7, false);
  const fw = prof.leaves ? Math.min(4, Math.round(prof.leaves / 6)) : 0;
  while (frontLeaves.length < fw) spawnLeaf(frontLeaves.length < 2, true);
  const sootBoost = key === 'a' && !!getPrefs().devAbyssSoot;
  const counts = {
    dust: prof.dust,
    mote: prof.motes,
    ash: prof.ash,
    soot: sootBoost ? 78 : prof.soot,
    frontSoot: sootBoost ? 20 : prof.frontSoot,
    ember: prof.embers,
    frontEmber: prof.frontEmbers,
    void: prof.voidSparks,
    shard: prof.shards,
    midge: prof.midge,
    spark: prof.sparks,
  };
  for (const kind in counts) {
    const cnt = want(counts[kind] || 0);
    let have = 0; for (const m of motes) if (m.kind === kind) have++;
    if ((kind === 'soot' || kind === 'frontSoot') && have > cnt + 4) {
      let dropN = have - cnt;
      for (let i = motes.length - 1; i >= 0 && dropN > 0; i--) {
        if (motes[i].kind === kind) { swapPop(motes, i); dropN--; }
      }
      continue;
    }
    const need = cnt - have;
    for (let i = have; i < cnt; i++) {
      spawnMote(kind);
      if (kind === 'ash' || kind === 'ember' || kind === 'frontEmber') {
        const nm = motes[motes.length - 1];
        nm.t = R(0, nm.life * 0.65);
      } else if (kind === 'soot' || kind === 'frontSoot') {
        // Всегда выходят строго из-за верхней границы кадра (при пачке растянуты выше экрана, чтобы падать равномерно!)
        const nm = motes[motes.length - 1];
        nm.y = need > 4 ? R(-H * 0.85, -8) : R(-40, -6);
      }
    }
  }
  while (wisps.length < want(prof.wisps || 0)) spawnWisp();
}

function stepLeaf(l, dt, wv) {
  if (l.grounded > 0) {
    const [gxOff, gyOff] = groundParallaxOffset();
    l.grounded -= dt;
    if (l.gx === undefined) { l.gx = l.x - gxOff; l.gy = l.y - gyOff; }
    l.gx += wv * 0.25 * dt * 0.3;
    l.x = l.gx + gxOff;
    l.y = l.gy + gyOff;
    if (wv > prof.wind * 2.2 && Math.random() < dt * 0.6) { l.grounded = 0; l.vy = -R(30, 60); }
    return;
  }
  l.ph += dt * l.fl;
  l.vx += ((wv * 1.15 + Math.sin(l.ph) * l.sway) - l.vx) * Math.min(1, dt * 1.6);
  l.vy += ((22 + l.s * 3 + Math.cos(l.ph * 0.7) * 10) - l.vy) * Math.min(1, dt * 1.2);
  l.x += l.vx * dt; l.y += l.vy * dt; l.rot += (l.vr + l.vx * 0.012) * dt;
  if (!l.fg && l.y > H * 0.86 && Math.random() < dt * 1.5) {
    const [gxOff, gyOff] = groundParallaxOffset();
    const landY = H * R(0.82, 0.93);
    l.grounded = R(4, 12);
    l.gx = l.x - gxOff;
    l.gy = landY - gyOff;
    l.x = l.gx + gxOff;
    l.y = l.gy + gyOff;
  }
  if (l.x > W + 30 || l.y > H + 20 || l.x < -60) { l.dead = true; }
}

function step(dt, now) {
  updateWind(dt, now);
  updateRain(dt);
  updateFlash(dt);
  updateBirds(dt, now / 1000);
  topUp();
  const t = now / 1000;
  const wv = wind.v;

  // капли
  const slant = wv * 0.55;
  const maxDrops = targetDrops();
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.y += d.vy * dt; d.x += (slant + 40 * d.z) * dt;
    if (d.y >= d.gy) {
      const maxSplashes = Math.round(60 * Math.min(2.5, rainScale()));
      if (!d.fg && !prof.windowRain && Math.random() < 0.45 && splashes.length < maxSplashes) splashes.push({ x: d.x, y: d.gy, z: d.z, t: 0 });
      swapPop(drops, i);
      if (drops.length > maxDrops) continue;
      spawnDrop(false);
    }
  }
  for (let i = splashes.length - 1; i >= 0; i--) { splashes[i].t += dt; if (splashes[i].t > 0.35) swapPop(splashes, i); }
  if (drops.length > maxDrops + 12) drops.length = Math.max(0, drops.length - 6);

  // листья
  for (let i = leaves.length - 1; i >= 0; i--) {
    const l = leaves[i]; stepLeaf(l, dt, wv); if (l.dead) swapPop(leaves, i);
  }
  for (let i = frontLeaves.length - 1; i >= 0; i--) {
    const l = frontLeaves[i]; stepLeaf(l, dt, wv); if (l.dead) swapPop(frontLeaves, i);
  }

  // моты
  for (let i = motes.length - 1; i >= 0; i--) {
    const m = motes[i]; m.t += dt;
    const isSoot = m.kind === 'soot' || m.kind === 'frontSoot';
    if (isSoot) {
      // Сажа падает сверху вниз как пепел с мягким боковым покачиванием и уходит за нижнюю границу кадра
      if (m.y > H + 26 || m.x > W + 40 || m.x < -40) { swapPop(motes, i); continue; }
      m.a = 1;
      m.ph += dt * (m.ps || 1.9);
      const flutter = 0.82 + 0.32 * Math.abs(Math.sin(m.ph));
      m.x += (wv * 0.65 + Math.sin(m.ph) * m.sway) * dt;
      m.y += m.vy * flutter * dt;
      m.rot += m.vr * dt;
      continue;
    }
    const k = m.t / m.life;
    if (k >= 1 || m.y < -30 || m.y > H + 30 || m.x > W + 40 || m.x < -40) { swapPop(motes, i); continue; }
    const fade = Math.min(1, k * 6, (1 - k) * 4);
    m.a = fade;
    if (m.kind === 'midge') {
      m.ph += dt * m.sp; m.x = m.cx + Math.cos(m.ph) * m.rr + Math.sin(m.ph * 2.3) * 6; m.y = m.cy + Math.sin(m.ph * 1.3) * m.rr * 0.5;
    } else if (m.kind === 'void') { m.ph += dt; m.x += (Math.sin(m.ph * 1.5) * 10 + wv * 0.2) * dt; m.y += m.vy * dt; }
    else if (m.kind === 'ash') { m.ph += dt * 1.6; m.x += (wv * 1.2 + Math.sin(m.ph) * 18) * dt; m.y += m.vy * dt; m.rot = (m.rot || 0) + dt * 1.4; }
    else if (m.kind === 'ember' || m.kind === 'frontEmber') {
      const boost = boss && key === 'a' ? 1.35 : 1;
      m.ph += dt * 2.1; m.x += (wv * 0.6 + Math.sin(m.ph) * 14) * dt; m.y += m.vy * boost * dt;
      m.a *= 0.55 + 0.45 * Math.sin(t * 9 + m.x);
    }
    else if (m.kind === 'shard') { m.x += Math.sin(t * 0.6 + m.ph) * 6 * dt; m.y += m.vy * dt; m.rot += m.vr * dt; }
    else { m.ph += dt * 0.7; m.x += (wv * 0.5 + Math.sin(m.ph) * 6) * dt; m.y += (m.vy + Math.cos(m.ph * 0.8) * 5) * dt; if (m.kind === 'spark') m.a *= 0.5 + 0.5 * Math.sin(t * 12 + m.x); }
  }
  for (const w of wisps) { w.ph += dt * w.sp; w.bp += dt * w.bl; }
}

// ---------------------------------------------------------------------------
// РИСОВАНИЕ
function drawLeaf(g, l) {
  let lx = l.x, ly = l.y;
  if (l.grounded > 0 && l.gx !== undefined) {
    const [gxOff, gyOff] = groundParallaxOffset();
    lx = l.gx + gxOff;
    ly = l.gy + gyOff;
  }
  g.save();
  g.translate(lx, ly);
  g.rotate(l.rot);
  const flutter = l.grounded > 0 ? 0.35 : Math.cos(l.ph * 1.7);
  g.scale(1, 0.28 + Math.abs(flutter) * 0.72);
  g.globalAlpha = l.a * 0.85;
  g.fillStyle = l.col;
  const s = l.s * 0.85;
  // заострённый сухой лист с черенком и центральной жилкой
  g.beginPath();
  g.moveTo(-s * 1.15, 0);
  g.lineTo(-s * 0.75, 0);
  g.quadraticCurveTo(-s * 0.25, -s * 0.48, s * 0.35, -s * 0.28);
  g.quadraticCurveTo(s * 0.85, -s * 0.12, s * 1.1, 0);
  g.quadraticCurveTo(s * 0.75, s * 0.24, s * 0.25, s * 0.34);
  g.quadraticCurveTo(-s * 0.3, s * 0.44, -s * 0.75, 0);
  g.fill();
  g.globalAlpha = l.a * 0.45; g.strokeStyle = '#00000088'; g.lineWidth = 0.65;
  g.beginPath(); g.moveTo(-s * 1.15, 0); g.lineTo(s * 0.9, 0); g.stroke();
  g.restore();
}

function drawBack(g, now) {
  g.clearRect(0, 0, W, H);
  const t = now / 1000;
  // затемнение от непогоды
  if (rain.level > 0.01) { g.fillStyle = `rgba(6,10,16,${(rain.level * 0.3).toFixed(3)})`; g.fillRect(0, 0, W, H); }

  // светлячки / болотные огни
  for (const w of wisps) {
    const x = w.cx + Math.sin(w.ph) * w.ax, y = w.cy + Math.sin(w.ph * 1.7 + 1) * w.ay;
    const b = 0.35 + 0.65 * Math.max(0, Math.sin(w.bp));
    g.globalAlpha = b * 0.9; const sp = glowSprite('#b9e07a', 32); g.drawImage(sp, x - w.s / 2, y - w.s / 2, w.s, w.s);
    g.globalAlpha = Math.min(1, b * 1.3); g.fillStyle = '#e7ffb0'; g.beginPath(); g.arc(x, y, 1.1, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;

  // моты
  for (const m of motes) {
    if (m.kind === 'frontEmber' || m.kind === 'frontSoot') continue;
    const a = m.a;
    if (a <= 0.01) continue;
    if (m.kind === 'ash') {
      g.save(); g.translate(m.x, m.y); g.rotate(m.rot); g.globalAlpha = a * 0.72; g.fillStyle = m.col;
      g.fillRect(-m.r * m.s, -m.r * 0.4, m.r * 2 * m.s, m.r * 0.8); g.restore();
    } else if (m.kind === 'soot') {
      drawSootFlake(g, m, a, false);
    } else if (m.kind === 'shard') {
      const [ox, oy] = parallaxOffset(m.z ?? 0.5);
      g.save(); g.translate(m.x + ox, m.y + oy); g.rotate(m.rot);
      const r = m.r, sk = m.skew ?? 0.75, as = m.asym ?? 0;
      g.globalAlpha = a * 0.78; g.fillStyle = m.col;
      g.beginPath();
      g.moveTo(r * as, -r * 1.45);
      g.lineTo(r * sk, -r * 0.2);
      g.lineTo(r * (sk * 0.55), r * 1.25);
      g.lineTo(-r * (sk * 0.9), r * 0.35);
      g.closePath();
      g.fill();
      if (m.rim) {
        g.globalAlpha = a * 0.65; g.strokeStyle = m.rim; g.lineWidth = 0.85;
        g.beginPath();
        g.moveTo(-r * (sk * 0.9), r * 0.35);
        g.lineTo(r * as, -r * 1.45);
        g.lineTo(r * sk, -r * 0.2);
        g.stroke();
      } else {
        g.globalAlpha = a * 0.2; g.drawImage(glowSprite(m.col, 32), -r * 3, -r * 3, r * 6, r * 6);
      }
      g.restore();
    } else if (m.kind === 'ember' || m.kind === 'void' || m.kind === 'spark' || m.kind === 'mote') {
      const [ox, oy] = m.z ? parallaxOffset(m.z) : [0, 0];
      const sz = m.r * (m.kind === 'mote' ? 7 : 6.2);
      g.globalAlpha = a * (m.kind === 'mote' ? 0.35 : 0.9);
      g.drawImage(glowSprite(m.col, 32), m.x + ox - sz / 2, m.y + oy - sz / 2, sz, sz);
    } else {
      g.globalAlpha = a * (m.kind === 'midge' ? 0.7 : 0.35); g.fillStyle = m.col;
      g.beginPath(); g.arc(m.x, m.y, m.r, 0, TAU); g.fill();
    }
  }
  g.globalAlpha = 1;

  // листья (за врагом)
  for (const l of leaves) drawLeaf(g, l);
  g.globalAlpha = 1;

  // птицы + дождь за окнами (prof.windowRain): рисуются на #bg-fx-deep (ЗА стенами собора / ближними деревьями)
  const useDeepRain = !!(prof.windowRain && dctx && deep);
  if (dctx && deep) {
    let hasDeep = useDeepRain && (drops.length > 0 || !!flash.bolt || flash.a > 0.01);
    if (!hasDeep) for (let i = 0; i < birds.length; i++) if (birds[i].deep) { hasDeep = true; break; }
    if (hasDeep) {
      if (!deepDirty) { deep.style.visibility = 'visible'; deepDirty = true; }
      dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dctx.clearRect(0, 0, W, H);
      for (const b of birds) if (b.deep) drawBird(dctx, b, t);
      if (useDeepRain && drops.length) {
        const slant = wind.v * 0.55;
        for (const d of drops) {
          const tier = d.z < 0.35 ? 1 : 2;
          const vx = slant + 40 * d.z;
          const aMul = 0.92 + d.z * 0.08;
          const [ox, oy] = parallaxOffset(d.z * 0.5);
          drawRefractiveDrop(dctx, d.x + ox, d.y + oy, vx, d.vy, d.len * 1.08, tier, aMul);
        }
        dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (useDeepRain && flash.bolt) {
        const b = flash.bolt, a = clamp(b.life / 0.22, 0, 1);
        dctx.lineJoin = 'round';
        for (const [w, c] of [[5, `rgba(150,170,255,${(a * 0.28).toFixed(3)})`], [2, `rgba(235,240,255,${(a * 0.95).toFixed(3)})`]]) {
          dctx.strokeStyle = c; dctx.lineWidth = w; dctx.beginPath();
          b.pts.forEach((p, i) => (i ? dctx.lineTo(p[0], p[1]) : dctx.moveTo(p[0], p[1])));
          for (const br of b.branches) br.forEach((p, i) => (i ? dctx.lineTo(p[0], p[1]) : dctx.moveTo(p[0], p[1])));
          dctx.stroke();
        }
      }
      if (useDeepRain && flash.a > 0.01) {
        dctx.fillStyle = `rgba(190,205,255,${(flash.a * 0.42).toFixed(3)})`;
        dctx.fillRect(0, 0, W, H);
      }
      dctx.globalAlpha = 1;
    } else if (deepDirty) {
      dctx.clearRect(0, 0, W, H);
      deep.style.visibility = 'hidden';
      deepDirty = false;
    }
  }
  for (const b of birds) if (!b.deep || !dctx) drawBird(g, b, t);
  g.globalAlpha = 1;

  // дождь: полупрозрачные капли с тающим хвостом, водной линзой и преломлением (если не за окнами собора)
  if (!useDeepRain && drops.length) {
    const slant = wind.v * 0.55;
    for (const d of drops) {
      if (d.fg) continue;
      const tier = d.z < 0.38 ? 0 : 1;
      const vx = slant + 40 * d.z;
      const aMul = 0.65 + d.z * 0.35;
      const [ox, oy] = parallaxOffset(d.z);
      drawRefractiveDrop(g, d.x + ox, d.y + oy, vx, d.vy, d.len, tier, aMul);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    // брызги: полупрозрачный круг на воде + микрокапли
    if (splashes.length) {
      g.lineWidth = 0.75;
      for (const s of splashes) {
        const k = s.t / 0.35, rx = (2 + k * 7.5) * (0.5 + s.z * 0.7);
        const a = (1 - k) * 0.32 * (0.4 + s.z * 0.6);
        const [ox, oy] = parallaxOffset(s.z);
        const sx = s.x + ox, sy = s.y + oy;
        g.globalAlpha = a;
        g.strokeStyle = '#c8def2';
        g.beginPath(); g.ellipse(sx, sy, rx, rx * 0.26, 0, 0, TAU); g.stroke();
        if (k < 0.65) {
          const hop = Math.sin((k / 0.65) * Math.PI) * (3 + s.z * 4.5);
          const sprX = rx * 0.55;
          g.fillStyle = '#dceeff';
          g.globalAlpha = a * 1.15;
          g.fillRect(sx - sprX, sy - hop, 1.1, 1.1);
          g.fillRect(sx + sprX * 0.8, sy - hop * 0.85, 1.1, 1.1);
        }
      }
      g.globalAlpha = 1;
    }
  }

  // молния (для открытых биомов; в соборе молния уже отрисована за окнами на #bg-fx-deep)
  if (!useDeepRain && flash.bolt) {
    const b = flash.bolt, a = clamp(b.life / 0.22, 0, 1);
    g.lineJoin = 'round';
    for (const [w, c] of [[5, `rgba(150,170,255,${(a * 0.25).toFixed(3)})`], [2, `rgba(235,240,255,${(a * 0.95).toFixed(3)})`]]) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath();
      b.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      for (const br of b.branches) br.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
    }
  }
  if (!useDeepRain && flash.a > 0.01) { g.fillStyle = `rgba(190,205,255,${(flash.a * 0.35).toFixed(3)})`; g.fillRect(0, 0, W, H); }
}

function drawSootFlake(g, m, a, isFront) {
  if (m.y < -18) return;
  const [ox, oy] = parallaxOffset(m.z ?? 0.5);
  const tumble = 0.38 + 0.62 * Math.abs(Math.cos(m.ph * 1.4));
  const r = m.r;
  const sx = r * m.s;
  const sy = r * tumble * 0.78;
  g.save();
  g.translate(m.x + ox, m.y + oy);
  g.rotate(m.rot);
  const sootBoost = key === 'a' && !!getPrefs().devAbyssSoot;
  g.globalAlpha = Math.min(0.95, a * (isFront ? (sootBoost ? 0.92 : 0.78) : (sootBoost ? 0.88 : 0.72)));
  g.fillStyle = m.col;
  g.beginPath();
  g.moveTo(-sx * 0.95, -sy * 0.25);
  g.lineTo(-sx * 0.15, -sy * 0.95);
  g.lineTo(sx * 0.88, -sy * (0.35 + m.asym * 0.4));
  g.lineTo(sx * 0.62, sy * 0.78);
  g.lineTo(-sx * 0.45, sy * 0.85);
  g.closePath();
  g.fill();
  if (m.rim && m.y < H * 0.62) {
    g.globalAlpha = a * (isFront ? 0.30 : 0.38);
    g.strokeStyle = m.rim;
    g.lineWidth = isFront ? 0.65 : 0.5;
    g.beginPath();
    g.moveTo(-sx * 0.95, -sy * 0.25);
    g.lineTo(-sx * 0.15, -sy * 0.95);
    g.lineTo(sx * 0.88, -sy * (0.35 + m.asym * 0.4));
    g.stroke();
  }
  g.restore();
}

function drawFront(g) {
  let hasFrontEmbers = false, hasFrontSoot = false;
  for (let i = 0; i < motes.length; i++) {
    const k = motes[i].kind;
    if (k === 'frontEmber') hasFrontEmbers = true;
    else if (k === 'frontSoot') hasFrontSoot = true;
  }
  const hasFront = hasFrontEmbers || hasFrontSoot || frontLeaves.length > 0 || (!prof.windowRain && rain.level > 0.05 && drops.length > 0);
  if (!hasFront) {
    if (frontDirty) {
      g.clearRect(0, 0, W, H);
      if (front) front.style.visibility = 'hidden';
      frontDirty = false;
    }
    return;
  }
  if (!frontDirty) {
    if (front) front.style.visibility = 'visible';
    frontDirty = true;
  }
  g.clearRect(0, 0, W, H);
  for (const l of frontLeaves) drawLeaf(g, l);
  if (hasFrontSoot) {
    for (const m of motes) {
      if (m.kind !== 'frontSoot' || m.a <= 0.01) continue;
      drawSootFlake(g, m, m.a, true);
    }
  }
  if (hasFrontEmbers) {
    const [ox, oy] = parallaxOffset(1);
    for (const m of motes) {
      if (m.kind !== 'frontEmber' || m.a <= 0.01) continue;
      const sz = m.r * 8.5;
      g.globalAlpha = m.a * 0.62;
      g.drawImage(glowSprite(m.col, 32), m.x + ox - sz / 2, m.y + oy - sz / 2, sz, sz);
    }
    g.globalAlpha = 1;
  }
  if (rain.level > 0.05 && drops.length) {
    const slant = wind.v * 0.55;
    for (const d of drops) {
      if (!d.fg) continue;
      const vx = slant + 40 * d.z;
      const [ox, oy] = parallaxOffset(d.z);
      drawRefractiveDrop(g, d.x + ox, d.y + oy, vx, d.vy, d.len * 1.15, 2, 0.88);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  g.globalAlpha = 1;
}

function drawPortraitRain(dt) {
  const host = document.querySelector('.hero-banner');
  if (!host) return;
  if (rain.level <= 0.01 || (prof.windowRain && !getPrefs().devInfRain)) {
    if (pDirty && pCtx) { pCtx.clearRect(0, 0, pW, pH); pDrops.length = 0; pSplashes.length = 0; pDirty = false; }
    return;
  }
  if (!pCv || !pCv.isConnected || pHost !== host) {
    pHost = host;
    pCv = host.querySelector('.hero-rain-cv');
    if (!pCv) {
      pCv = document.createElement('canvas');
      pCv.className = 'hero-rain-cv';
      pCv.setAttribute('aria-hidden', 'true');
      host.appendChild(pCv);
    }
    pCtx = pCv.getContext('2d');
  }
  if (!pCtx) return;
  const w = Math.max(1, Math.round(host.clientWidth)), h = Math.max(1, Math.round(host.clientHeight));
  if (w !== pW || h !== pH || pCv.width !== Math.round(w * dpr)) {
    pW = w; pH = h;
    pCv.width = Math.round(pW * dpr);
    pCv.height = Math.round(pH * dpr);
    pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  pDirty = true;

  const pm = Math.min(3, rainScale());
  const want = Math.min(Math.round(34 * pm), Math.round(rain.level * 34 * pm * quality));
  const slant = wind.v * 0.35 + 10;
  while (pDrops.length < want) {
    const z = R(0.25, 1);
    pDrops.push({
      x: R(-20, pW + 10),
      y: R(-pH * 0.4, pH),
      vy: 165 + z * 155,
      len: 6 + z * 10,
      z,
    });
  }
  if (pDrops.length > want + 6) pDrops.length = want;

  for (let i = pDrops.length - 1; i >= 0; i--) {
    const d = pDrops[i];
    d.y += d.vy * dt;
    d.x += (slant + 14 * d.z) * dt;
    if (d.y > pH + 14) {
      d.x = R(-24, pW + 8);
      d.y = R(-24, -4);
    }
  }

  const g = pCtx;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, pW, pH);
  // лёгкая холодная сырость поверх портрета
  g.fillStyle = `rgba(120, 152, 188, ${(rain.level * 0.055).toFixed(3)})`;
  g.fillRect(0, 0, pW, pH);

  for (const d of pDrops) {
    const tier = d.z < 0.65 ? 0 : 1;
    const vx = slant + 14 * d.z;
    drawRefractiveDrop(g, d.x, d.y, vx, d.vy, d.len, tier, 0.78);
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
function frame(now) {
  raf = 0;
  if (document.hidden || !back || reduce) return;
  if (!weatherActive()) {
    if (frontDirty) { fctx.clearRect(0, 0, W, H); frontDirty = false; }
    if (deepDirty && dctx) { dctx.clearRect(0, 0, W, H); deepDirty = false; }
    bctx.clearRect(0, 0, W, H);
    return; // не крутим rAF и не рисуем 3 полноэкранных canvas впустую, пока погода выключена или fxQuality=low
  }
  // Ограничиваем погоду (~40 FPS на mid, ~60 FPS на high): снимает лишнюю нагрузку с GPU
  const minStep = getPrefs().fxQuality === 'mid' ? 25 : 16;
  if (now - last < minStep) {
    raf = requestAnimationFrame(frame);
    return;
  }
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
  last = now;
  if (dt > 0) {
    const t0 = performance.now();
    step(dt, now);
    drawBack(bctx, now);
    drawFront(fctx);
    drawPortraitRain(dt);
    const cost = performance.now() - t0;
    frameAvg += (cost - frameAvg) * 0.04;
    if (frameAvg > 6 && quality > 0.4) quality -= 0.004;
    else if (frameAvg < 2.5 && quality < 1) quality += 0.002;
  }
  raf = requestAnimationFrame(frame);
}

function reset() {
  leaves = []; drops = []; splashes = []; motes = []; birds = []; wisps = []; frontLeaves = [];
  rain.level = 0; rain.target = 0; rain.mode = 'clear';
  rain.timer = prof.rain === 'cycle' ? R(6, 14) : 0;      // дождь скоро начнётся — сцена не будет «пустой»
  if (prof.rain === 'steady') { rain.target = R(0.45, 0.8); rain.level = rain.target * 0.6; rain.timer = R(14, 30); }
  birdTimer = prof.birds ? R(3, 9) : 99;
  wind.gust = 0; wind.next = R(3, 7);
  flash.pulses = []; flash.bolt = null; flash.next = R(5, 14);
}

export function setWeather(biomeKey, isBoss) {
  reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const k = biomeKey && biomeKey[0] === 'a' ? 'a' : biomeKey;
  const changed = k !== key;
  boss = !!isBoss;
  if (reduce) {
    if (back) { bctx.clearRect(0, 0, W, H); fctx.clearRect(0, 0, W, H); frontDirty = false; }
    cancelAnimationFrame(raf); raf = 0; started = false;
    return;
  }
  if (!ensureCanvases()) return;
  if (!visBound) {
    visBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else if (started && !reduce && !raf && weatherActive()) { last = performance.now(); raf = requestAnimationFrame(frame); }
    });
    onPrefsChange(() => {
      if (!started || reduce) return;
      if (weatherActive()) {
        resize();
        if (!document.hidden && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
      } else {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (back) { bctx.clearRect(0, 0, W, H); }
        if (frontDirty) { fctx.clearRect(0, 0, W, H); frontDirty = false; }
        if (deepDirty && dctx) { dctx.clearRect(0, 0, W, H); deepDirty = false; }
      }
    });
  }
  if (changed) {
    key = k; prof = PROFILES[k] || PROFILES.a; reset();
    if (bgEl) bgEl.style.setProperty('--wind', clamp(0.8 + prof.wind / 30 * 0.6, 0.6, 1.4).toFixed(2));
  }
  if (!started) {
    started = true;
    if (!document.hidden && !raf && weatherActive()) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
}
