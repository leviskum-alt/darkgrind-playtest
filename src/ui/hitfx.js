// ============================================================================
// АНИМЕ-РАЗРЕЗЫ DARKGRIND (Canvas 2D, High-DPI, без пикселей)
//
// Длинные тонкие линии-разрезы через всего врага, как в аниме: линия мгновенно
// прочерчивается, проскальзывает с остаточными следами и истончается в нить.
// Плюс подлёт с замахом-бликом, чернильная обводка, отблеск на земле, искры,
// разрезание врага с RGB-сдвигом, линии концентрации и золотые осколки.
//   hit   — один длинный холодно-белый разрез, искры, без стоп-кадра (~0.2 с)
//   crit  — алый крест из двух длинных разрезов, стоп-кадр 40 мс (~0.34 с)
//   super — веер из 4 золотых разрезов + финальный разрез через всё поле боя,
//           стоп-кадр 60 мс, линии концентрации, осколки и кольца (~0.52 с)
// ============================================================================

const MAX_JOBS = 10;
const MAX_SPARKS = 280;

const RED_SPARKS = ['#b3352c', '#e0463c', '#ff5a40', '#8f2420'];

const PAL = {
  hit:   { core: '#ffffff', mid: '#d8eeff', glow: '#4f9dff', sparks: RED_SPARKS },
  crit:  { core: '#ffffff', mid: '#ffd6cc', glow: '#ff2238', sparks: ['#ff5a40', '#e0463c', '#b3352c', '#ff7a66'] },
  super: { core: '#fff2f0', mid: '#ff4252', glow: '#c80c24', sparks: ['#ff3b4d', '#d61228', '#8f0818', '#ff8078'] },
};

// чередование углов для обычных ударов: соседние клики режут по-разному
const HIT_OFFSETS = [0, 0.62, -0.48, 0.28, -0.78, 0.95];

let cv = null, ctx = null, layerParent = null;
let W = 0, H = 0, dpr = 1, resizeBound = false;
let jobs = [];
let raf = 0, lastT = 0, manual = false;
let hitIdx = 0;

// тряска сцены (trauma^2 на суммах синусов — без «шума») + зум-импульс на супер-крите
let trauma = 0, traumaTime = 0, zoomPunch = 0;

const sparks = Array.from({ length: MAX_SPARKS }, () => ({
  on: false, ember: false, shard: false, tip: false,
  x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 0, w: 1, c: '#fff', glow: '#fff', g: 0, ph: 0, rot: 0, vrot: 0,
}));
let clipRect = null;   // эффекты не вылезают за поле боя на боковые панели

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];
const easeOutExpo = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const SLASH_N = 18;
const _slX = new Float32Array(SLASH_N + 1);
const _slY = new Float32Array(SLASH_N + 1);
const _slNX = new Float32Array(SLASH_N + 1);
const _slNY = new Float32Array(SLASH_N + 1);
const _slW = new Float32Array(SLASH_N + 1);

const glowCache = new Map();
function getGlowSprite(color, innerWhite = false) {
  const key = color + (innerWhite ? ':w' : '');
  let c = glowCache.get(key);
  if (c) return c;
  const sz = 64;
  c = document.createElement('canvas');
  c.width = sz; c.height = sz;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (innerWhite) {
    gr.addColorStop(0, 'rgba(255,255,255,0.92)');
    gr.addColorStop(0.3, color + 'aa');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
  } else {
    gr.addColorStop(0, color);
    gr.addColorStop(0.5, color + '66');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, sz, sz);
  glowCache.set(key, c);
  return c;
}

function updateClipRect() {
  const battle = document.getElementById('battle');
  const br = battle && battle.getBoundingClientRect();
  clipRect = br && br.width ? br : null;
}

function resizeCanvas() {
  if (!cv) return;
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.max(1, Math.round(W * dpr));
  cv.height = Math.max(1, Math.round(H * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  updateClipRect();
}

function ensureCanvas(parent) {
  if (!cv) {
    cv = document.createElement('canvas');
    cv.id = 'hitfx-canvas';
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:0.765;';
    ctx = cv.getContext('2d');
  }
  if (parent && cv.parentNode !== parent) parent.appendChild(cv);
  if (parent) layerParent = parent;
  if (!resizeBound) {
    resizeBound = true;
    window.addEventListener('resize', resizeCanvas);
    document.addEventListener('visibilitychange', () => { if (document.hidden) endSplit(); });
  }
  if (W !== window.innerWidth || H !== window.innerHeight || dpr !== Math.min(window.devicePixelRatio || 1, 1.5)) resizeCanvas();
  else if (!clipRect) updateClipRect();
}

// ---- реакция врага и сцены ----

function knockEnemy(ang, push, durMs, bright, squash, whiteMs = 28) {
  const el = document.getElementById('enemy-icon');
  if (!el || !el.animate) return;
  const p = push * 0.55;
  const sq = squash * 0.45;
  const dx = Math.cos(ang * 0.35) * p, dy = Math.sin(ang * 0.35) * p * 0.25;
  const sx = 1 + sq, sy = 1 / (1 + sq);
  const peak = clamp(whiteMs / durMs, 0.14, 0.24);
  const movePeak = Math.max(peak, 0.32);
  const startTr = 'translate3d(0px, 0px, 0px) scale(1, 1)';
  if (el.__knock) el.__knock.cancel();
  el.__knock = el.animate([
    { transform: startTr },
    { transform: startTr, offset: peak },
    { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`, offset: movePeak },
    { transform: `translate3d(${(-dx * 0.14).toFixed(1)}px, ${(-dy * 0.14).toFixed(1)}px, 0) scale(${(1 - sq * 0.14).toFixed(3)}, ${(1 + sq * 0.12).toFixed(3)})`, offset: 0.68 },
    { transform: startTr },
  ], { duration: Math.round(durMs * 1.15), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

// мягкая вспышка поля боя на крите/супер-крите — только opacity поверх сцены (без filter на всём #battle)
let lastNegative = -1e9;
let negOverlay = null;
function negativeFrame(isSuper) {
  if (!layerParent) return;
  const now = performance.now();
  if (now - lastNegative < 450) return;
  lastNegative = now;
  if (!negOverlay || !negOverlay.isConnected) {
    negOverlay = document.createElement('div');
    negOverlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;opacity:0;mix-blend-mode:screen;';
    layerParent.insertBefore(negOverlay, cv);
  }
  negOverlay.style.background = isSuper
    ? 'radial-gradient(circle at 50% 48%, rgba(210,20,38,0.22), rgba(10,0,5,0.28) 70%)'
    : 'radial-gradient(circle at 50% 48%, rgba(255,140,120,0.14), transparent 68%)';
  if (negOverlay.animate) {
    negOverlay.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: isSuper ? 95 : 70 });
  }
}

// ---- враг разрезан пополам: две половины спрайта расходятся вдоль линии удара ----
let split = null;
let splitSeq = 0;
let lastCuts = [{ ang: -0.45, ox: 0, oy: 0 }];
const silCache = new Map();

function makeTintCanvas(img, color) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

function silhouettePack(img) {
  const key = img.currentSrc || img.src;
  if (silCache.has(key)) return silCache.get(key);
  const pack = {
    white: makeTintCanvas(img, '#ffffff'),
    red: makeTintCanvas(img, '#ff1e41'),
    cyan: makeTintCanvas(img, '#37c3ff'),
    dark: makeTintCanvas(img, '#0a080d'),
  };
  silCache.set(key, pack);
  return pack;
}

function startSplit(cuts, gap, dur, glow, isSuper = false, death = false, imgOverride = null, rectOverride = null) {
  if (split && split.death && !death) return false;
  const holder = document.getElementById('enemy-icon');
  const img = imgOverride || (holder && holder.querySelector('img.sprite'));
  if (!img || !img.complete || !img.naturalWidth) return false;
  const r = rectOverride || img.getBoundingClientRect();
  if (!r.width) return false;
  endSplit();
  splitSeq++;
  let sil = null;
  try {
    sil = silhouettePack(img);
  } catch (e) { sil = null; }
  const normCuts = Array.isArray(cuts) ? cuts : [{ ang: cuts, ox: 0, oy: 0 }];
  split = { img, sil, holder, glow, isSuper, death, x: r.left, y: r.top, w: r.width, h: r.height, cuts: normCuts, gap, dur, t: 0 };
  if (holder) holder.style.opacity = '0';
  return true;
}

function endSplit() {
  splitSeq++;
  if (!split) return;
  if (split.holder) split.holder.style.opacity = '';
  split = null;
}

function drawSplit(dt) {
  if (!split) return;
  const s = split;
  s.t += dt;
  const p = s.t / s.dur;
  if (p >= 1) { endSplit(); return; }
  const open = s.death
    ? easeOutCubic(p)
    : (p < 0.18 ? easeOutCubic(p / 0.18) : 1 - smooth(0.45, 1, p));
  const off = s.gap * open;
  const drop = s.death ? (p * p) * (s.isSuper ? 22 : 15) : 0;
  const alpha = s.death ? (p < 0.2 ? 1 : Math.max(0, 1 - Math.pow((p - 0.2) / 0.8, 1.85))) : 1;
  const lineAlpha = s.death ? (p < 0.2 ? p / 0.2 : Math.max(0, 1 - (p - 0.2) / 0.45)) : open;
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const L = Math.max(s.w, s.h) * 2.2;
  const white = s.t < (s.death ? 0.032 : 0.018) && s.sil;
  const caDur = s.isSuper ? 0.065 : 0.048;
  const caP = s.death ? 0 : clamp(1 - s.t / caDur, 0, 1);
  const caShift = (s.isSuper ? 4.5 : 3) * caP;
  const cuts = s.cuts;
  const n = cuts.length;
  const totalMasks = 1 << n;

  for (let mask = 0; mask < totalMasks; mask++) {
    let vx = 0, vy = 0;
    for (let i = 0; i < n; i++) {
      const side = (mask & (1 << i)) ? 1 : -1;
      const c = cuts[i];
      const dx = Math.cos(c.ang), dy = Math.sin(c.ang), nx = -dy, ny = dx;
      vx += (nx + dx * 0.35) * side;
      vy += (ny + dy * 0.35) * side;
    }
    const vLen = Math.hypot(vx, vy);
    if (vLen < 0.05) continue;
    vx /= vLen; vy /= vLen;

    ctx.save();
    ctx.globalAlpha = alpha;
    if (s.death) {
      const tilt = ((mask & 1) ? 1 : -1) * p * p * 0.14;
      ctx.translate(vx * off, vy * off + drop);
      ctx.translate(cx, cy);
      ctx.rotate(tilt);
      ctx.translate(-cx, -cy);
    } else {
      ctx.translate(vx * off, vy * off);
    }
    for (let i = 0; i < n; i++) {
      const side = (mask & (1 << i)) ? 1 : -1;
      const c = cuts[i];
      const dx = Math.cos(c.ang), dy = Math.sin(c.ang), nx = -dy, ny = dx;
      const px = cx + (c.ox || 0) * s.w, py = cy + (c.oy || 0) * s.h;
      ctx.beginPath();
      ctx.moveTo(px - dx * L, py - dy * L);
      ctx.lineTo(px + dx * L, py + dy * L);
      ctx.lineTo(px + dx * L + nx * L * side, py + dy * L + ny * L * side);
      ctx.lineTo(px - dx * L + nx * L * side, py - dy * L + ny * L * side);
      ctx.closePath();
      ctx.clip();
    }
    ctx.imageSmoothingEnabled = false;
    if (caShift > 0.4 && s.sil) {
      ctx.globalAlpha = 0.45 * caP * alpha;
      ctx.drawImage(s.sil.red, s.x - caShift, s.y, s.w, s.h);
      ctx.drawImage(s.sil.cyan, s.x + caShift, s.y, s.w, s.h);
      ctx.globalAlpha = alpha;
    }
    ctx.drawImage(s.img, s.x, s.y, s.w, s.h);
    if (s.death && s.sil && p > 0.08) {
      ctx.globalAlpha = Math.min(0.65, p * 0.6) * alpha;
      ctx.drawImage(s.sil.dark, s.x, s.y, s.w, s.h);
    }
    if (white) {
      ctx.globalAlpha = 0.42 * alpha;
      ctx.drawImage(s.sil.white, s.x, s.y, s.w, s.h);
    }
    ctx.restore();
  }

  if (!s.death && lineAlpha > 0.01) {
    for (const c of cuts) {
      const dx = Math.cos(c.ang), dy = Math.sin(c.ang);
      const px = cx + (c.ox || 0) * s.w, py = cy + (c.oy || 0) * s.h;
      ctx.save();
      ctx.globalAlpha = lineAlpha * 0.78;
      ctx.strokeStyle = '#07040c';
      ctx.lineWidth = 3.2 + off * 0.4;
      ctx.beginPath();
      ctx.moveTo(px - dx * s.w * 0.45, py - dy * s.w * 0.45);
      ctx.lineTo(px + dx * s.w * 0.45, py + dy * s.w * 0.45);
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = lineAlpha * 0.92;
      ctx.strokeStyle = s.glow;
      ctx.lineWidth = 1.8 + off * 0.25;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }
  }
}

function dimEdges(ex, ey, isSuper) {
  if (!layerParent) return;
  let dim = layerParent.querySelector('.pfx-dim');
  if (!dim) { dim = document.createElement('div'); dim.className = 'pfx-dim'; layerParent.insertBefore(dim, cv); }
  dim.classList.toggle('super', !!isSuper);
  dim.style.setProperty('--cx', ex + 'px');
  dim.style.setProperty('--cy', ey + 'px');
  if (dim.animate) dim.animate([{ opacity: 0 }, { opacity: 0.5, offset: 0.1 }, { opacity: 0.4, offset: 0.45 }, { opacity: 0 }],
    { duration: isSuper ? 560 : 400, easing: 'ease-out' });
}

function addTrauma(a, zoom = 0) {
  trauma = Math.max(trauma, clamp(a, 0, 1));
  if (zoom > zoomPunch) zoomPunch = zoom;
}

function stepShake(dt) {
  const b = document.getElementById('battle');
  if (!b) return;
  if (trauma <= 0 && zoomPunch <= 0.0005) { if (b.style.transform) b.style.transform = ''; return; }
  trauma = Math.max(0, trauma - 1.6 * dt);
  zoomPunch = Math.max(0, zoomPunch - 0.19 * dt);
  traumaTime += dt;
  if (trauma <= 0 && zoomPunch <= 0.0005) { b.style.transform = ''; return; }
  const s = trauma * trauma, t = traumaTime;
  const ox = 10 * s * (0.6 * Math.sin(t * 37) + 0.4 * Math.sin(t * 61 + 1.3));
  const oy = 7 * s * (0.6 * Math.sin(t * 43 + 2.1) + 0.4 * Math.sin(t * 71 + 0.7));
  const sc = (1 + zoomPunch).toFixed(4);
  b.style.transform = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0) scale(${sc})`;
}

// ---- искры (пул без аллокаций) ----

function takeSpark() {
  for (const s of sparks) if (!s.on) return s;
  return null;
}

function spawnSparks(x, y, ang, spread, n, vMin, vMax, pal, grav = 700) {
  for (let k = 0; k < n; k++) {
    const s = takeSpark();
    if (!s) return;
    const a = ang + rand(-spread, spread), v = rand(vMin, vMax);
    s.on = true; s.ember = false; s.shard = false; s.tip = false; s.x = x; s.y = y;
    s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v;
    s.t = 0; s.life = rand(0.28, 0.5); s.w = rand(1.6, 3); s.c = pick(pal); s.g = grav;
  }
}

function spawnEmbers(x, y, n, spreadR, pal) {
  for (let k = 0; k < n; k++) {
    const s = takeSpark();
    if (!s) return;
    const a = rand(0, Math.PI * 2), v = rand(60, 220);
    s.on = true; s.ember = true; s.shard = false; s.tip = false;
    s.x = x + Math.cos(a) * rand(0, spreadR); s.y = y + Math.sin(a) * rand(0, spreadR);
    s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v - rand(40, 140);
    s.t = 0; s.life = rand(0.45, 0.85); s.w = rand(1.4, 2.6); s.c = pick(pal); s.g = 260; s.ph = rand(0, 6.28);
  }
}

function spawnShards(x, y, n, spreadR, pal) {
  for (let k = 0; k < n; k++) {
    const s = takeSpark();
    if (!s) return;
    const a = rand(0, Math.PI * 2), v = rand(260, 740);
    s.on = true; s.ember = false; s.shard = true; s.tip = false;
    s.x = x + Math.cos(a) * rand(spreadR * 0.25, spreadR);
    s.y = y + Math.sin(a) * rand(spreadR * 0.25, spreadR);
    s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v - rand(40, 160);
    s.t = 0; s.life = rand(0.32, 0.58); s.w = rand(4.5, 9.5); s.c = pick(pal); s.g = 460;
    s.rot = a; s.vrot = rand(-15, 15);
  }
}

// детализированные искры на выходе разреза: горячие иглы со звёздной головкой + мелкая искристая пыль
function spawnTipSparks(slash, n, pal) {
  const [x1, y1] = slashPoint(slash, 0.94);
  const [x0, y0] = slashPoint(slash, 0.82);
  const exitAng = Math.atan2(y1 - y0, x1 - x0);
  const count = Math.round(n * 1.5);
  for (let k = 0; k < count; k++) {
    const s = takeSpark();
    if (!s) return;
    const fine = k % 3 === 0;                              // треть частиц — тончайшие мерцающие блёстки
    const u = rand(0.72, 0.98);
    const [sx, sy] = slashPoint(slash, u);
    const a = exitAng + rand(fine ? -0.45 : -0.26, fine ? 0.45 : 0.26);
    const v = fine ? rand(90, 260) : rand(240, 580);
    s.on = true; s.ember = false; s.shard = false; s.tip = true;
    s.x = sx + rand(-4, 4); s.y = sy + rand(-4, 4);
    s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v;
    s.t = 0;
    s.life = fine ? rand(0.28, 0.52) : rand(0.22, 0.42);
    s.w = fine ? rand(0.8, 1.4) : rand(1.6, 2.8);
    s.c = pick(pal.sparks);
    s.glow = pal.glow;
    s.g = fine ? 140 : 340;
    s.ph = rand(0, 6.28);
    s.rot = fine ? 0 : 1;                                  // 1 = рисовать микро-звезду на головке
  }
}

function drawSparks(dt) {
  let any = false;
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of sparks) {
    if (!s.on) continue;
    s.t += dt;
    if (s.t >= s.life) { s.on = false; continue; }
    any = true;
    const damp = Math.max(0, 1 - (s.ember ? 2.5 : s.shard ? 2.8 : 3.2) * dt);
    s.vx *= damp; s.vy = s.vy * damp + s.g * dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
    const k = 1 - s.t / s.life;
    if (s.shard) {
      s.rot += s.vrot * dt;
      const r = s.w * (0.35 + 0.65 * k);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = clamp(k * 1.2, 0, 1);
      ctx.fillStyle = s.c;
      ctx.strokeStyle = '#07040c';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(r * 1.45, 0); ctx.lineTo(0, r * 0.45); ctx.lineTo(-r * 1.15, 0); ctx.lineTo(0, -r * 0.45);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = k * 0.9;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(r * 1.1, 0); ctx.lineTo(0, r * 0.22); ctx.lineTo(-r * 0.5, 0); ctx.lineTo(0, -r * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      continue;
    }
    ctx.globalCompositeOperation = 'lighter';
    if (s.tip) {
      const fl = 0.7 + 0.3 * Math.sin(s.t * 46 + s.ph);
      const spd = Math.hypot(s.vx, s.vy) || 1;
      const dx = s.vx / spd, dy = s.vy / spd, nx = -dy, ny = dx;
      const tailLen = Math.min(34, spd * 0.055) * (0.4 + 0.6 * k);
      const tx = s.x - dx * tailLen, ty = s.y - dy * tailLen;
      const hw = s.w * (0.35 + 0.65 * k);
      // 1. мягкое цветное свечение хвоста (без создания LinearGradient на каждую искру)
      ctx.globalAlpha = k * 0.3 * fl;
      ctx.strokeStyle = s.glow;
      ctx.lineWidth = hw * 3.2 + 1;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(tx, ty); ctx.stroke();
      // 2. острый сужающийся клиновидный хвост-игла
      ctx.globalAlpha = k * 0.9 * fl;
      ctx.fillStyle = s.c;
      ctx.beginPath();
      ctx.moveTo(s.x + dx * hw * 0.9, s.y + dy * hw * 0.9);
      ctx.lineTo(s.x + nx * hw * 0.7, s.y + ny * hw * 0.7);
      ctx.lineTo(tx, ty);
      ctx.lineTo(s.x - nx * hw * 0.7, s.y - ny * hw * 0.7);
      ctx.closePath();
      ctx.fill();
      // 3. раскалённая 4-лучевая микро-звезда на головке
      if (s.rot && k > 0.2) {
        const sr = hw * 2.3 * fl;
        ctx.globalAlpha = k * fl;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(s.x - sr, s.y); ctx.lineTo(s.x - hw * 0.28, s.y - hw * 0.28);
        ctx.lineTo(s.x, s.y - sr); ctx.lineTo(s.x + hw * 0.28, s.y - hw * 0.28);
        ctx.lineTo(s.x + sr, s.y); ctx.lineTo(s.x + hw * 0.28, s.y + hw * 0.28);
        ctx.lineTo(s.x, s.y + sr); ctx.lineTo(s.x - hw * 0.28, s.y + hw * 0.28);
        ctx.closePath();
        ctx.fill();
      }
      continue;
    }
    if (s.ember) {
      const fl = 0.65 + 0.35 * Math.sin(s.t * 38 + s.ph);
      const r = s.w * (0.5 + 0.5 * k);
      ctx.globalAlpha = k * 0.35 * fl;
      ctx.fillStyle = s.c;
      ctx.beginPath(); ctx.arc(s.x, s.y, r * 3, 0, 6.283); ctx.fill();
      ctx.globalAlpha = k * fl;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.8, 0, 6.283); ctx.fill();
      continue;
    }
    const tx = s.x - s.vx * 0.045, ty = s.y - s.vy * 0.045;
    ctx.strokeStyle = s.c;
    ctx.globalAlpha = k * 0.35;
    ctx.lineWidth = s.w * k * 3.2 + 1;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.globalAlpha = k;
    ctx.lineWidth = Math.max(0.8, s.w * k);
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(tx, ty); ctx.stroke();
  }
  ctx.restore();
  return any;
}

// ---- подлёт: тонкий светящийся клинок-росчерк летит от точки старта к врагу ----

function drawFlight(job) {
  const pal = PAL[job.kind];
  if (job.t < 0.085) {
    const p = job.t / 0.085, k = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
    const sc = job.kind === 'super' ? 1.5 : job.kind === 'crit' ? 1.25 : 1;
    drawFlare(job.sx, job.sy, job.ang, 30 * sc * (0.6 + 0.4 * k), 3.2 * sc * k, pal, k);
    drawFlare(job.sx, job.sy, job.ang + Math.PI / 2, 16 * sc * (0.6 + 0.4 * k), 2.4 * sc * k, pal, k * 0.8);
    drawRing(job.sx, job.sy, 4 + 22 * sc * easeOutCubic(p), 1.6, pal.glow, (1 - p) * 0.8);
  }
  const fx = job.fx ?? job.ex, fy = job.fy ?? job.ey;
  const u = clamp(job.t / job.flight, 0, 1);
  const kk = (x) => x * x * (1.6 - 0.6 * x);
  const k = kk(u), k0 = kk(Math.max(0, u - 0.42));
  const hx = job.sx + (fx - job.sx) * k, hy = job.sy + (fy - job.sy) * k;
  const tx = job.sx + (fx - job.sx) * k0, ty = job.sy + (fy - job.sy) * k0;
  const len = Math.hypot(hx - tx, hy - ty);
  if (len < 2) return;
  const dx = (hx - tx) / len, dy = (hy - ty) / len, nx = -dy, ny = dx;
  const wBase = job.kind === 'super' ? 5 : job.kind === 'crit' ? 4.2 : 3.4;

  ctx.save();
  const needle = (w, c, a) => {
    ctx.globalAlpha = a; ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(hx - dx * len * 0.25 + nx * w, hy - dy * len * 0.25 + ny * w, hx, hy);
    ctx.quadraticCurveTo(hx - dx * len * 0.25 - nx * w, hy - dy * len * 0.25 - ny * w, tx, ty);
    ctx.fill();
  };
  ctx.globalCompositeOperation = 'source-over';
  needle(wBase * 1.35, '#07040c', 0.6);
  ctx.globalCompositeOperation = 'lighter';
  needle(wBase * 3.4, pal.glow, 0.22);
  needle(wBase * 1.6, pal.glow, 0.55);
  needle(wBase * 0.9, pal.mid, 0.9);
  needle(wBase * 0.45, pal.core, 1);
  const gr = wBase * 6;
  ctx.globalAlpha = 1;
  ctx.drawImage(getGlowSprite(pal.glow, true), hx - gr, hy - gr, gr * 2, gr * 2);
  ctx.restore();

  job.wake = (job.wake || 0) + 1;
  if (job.wake % 2 === 0) spawnSparks(hx, hy, Math.atan2(-dy, -dx), 0.5, 2, 80, 220, [pal.core, pal.mid, pal.glow], 200);
}

// ---- главный примитив: длинный тонкий разрез ----

function slashPoint(s, u) {
  const v = 1 - u;
  return [v * v * s.ax + 2 * v * u * s.px + u * u * s.bx, v * v * s.ay + 2 * v * u * s.py + u * u * s.by];
}

function drawSlash(s, t, alpha) {
  const lt = t - s.delay;
  if (lt < 0 || lt > s.dur) return;
  const head = easeOutCubic(clamp(lt / s.grow, 0, 1));
  const tail = smooth(s.grow * 0.42, s.dur, lt);
  const thin = 1 - smooth(s.grow * 0.7, s.dur, lt);
  const fade = 1 - smooth(s.dur * 0.6, s.dur, lt);
  if (head - tail < 0.012 || fade <= 0.01) return;

  const span = head - tail;
  for (let i = 0; i <= SLASH_N; i++) {
    const v = i / SLASH_N, u = tail + span * v;
    const one = 1 - u;
    const x = one * one * s.ax + 2 * one * u * s.px + u * u * s.bx;
    const y = one * one * s.ay + 2 * one * u * s.py + u * u * s.by;
    const u2 = u + 0.002 < 1 ? u + 0.002 : 1;
    const one2 = 1 - u2;
    let tx = (one2 * one2 * s.ax + 2 * one2 * u2 * s.px + u2 * u2 * s.bx) - x;
    let ty = (one2 * one2 * s.ay + 2 * one2 * u2 * s.py + u2 * u2 * s.by) - y;
    const l = Math.hypot(tx, ty) || 1;
    _slX[i] = x; _slY[i] = y;
    _slNX[i] = -ty / l; _slNY[i] = tx / l;
    _slW[i] = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.72)), 0.85);
  }

  const layer = (width, color, a) => {
    if (a <= 0.01 || width <= 0.05) return;
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.fillStyle = color;
    ctx.beginPath();
    const hw = width * 0.5;
    for (let i = 0; i <= SLASH_N; i++) {
      const h = _slW[i] * hw;
      const px = _slX[i] + _slNX[i] * h, py = _slY[i] + _slNY[i] * h;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    for (let i = SLASH_N; i >= 0; i--) {
      const h = _slW[i] * hw;
      ctx.lineTo(_slX[i] - _slNX[i] * h, _slY[i] - _slNY[i] * h);
    }
    ctx.closePath();
    ctx.fill();
  };

  const W0 = s.width * (0.25 + 0.75 * thin);
  const dx = Math.cos(s.ang), dy = Math.sin(s.ang);
  const pr = smooth(s.grow * 0.6, s.dur, lt);
  const slide = (s.slide || 0) * easeOutCubic(pr);
  ctx.save();
  ctx.translate(dx * slide, dy * slide);
  ctx.globalCompositeOperation = 'source-over';
  if (s.heavyInk) {
    layer(W0 * 3.3, '#050104', 0.9 * fade * alpha);
    layer(W0 * 2.2, '#3d040c', 0.72 * fade * alpha);
  } else {
    layer(W0 * 2.15, '#07040c', 0.68 * fade * alpha);
  }
  ctx.globalCompositeOperation = 'lighter';
  layer(W0 * 5.2, s.pal.glow, (s.heavyInk ? 0.24 : 0.16) * fade * alpha);
  layer(W0 * 2.5, s.pal.glow, (s.heavyInk ? 0.58 : 0.44) * fade * alpha);
  layer(W0 * 1.45, s.pal.mid, 0.88 * fade * alpha);
  layer(W0, s.pal.core, fade * alpha);
  ctx.restore();
}

function drawLightBounce(b, t, alpha) {
  const p = (t - b.t0) / b.dur;
  if (p < 0 || p >= 1) return;
  const k = p < 0.14 ? easeOutCubic(p / 0.14) : 1 - smooth(0.14, 1, p);
  const a = k * b.alpha * alpha * 0.33;
  if (a <= 0.01) return;
  const sp = getGlowSprite(b.color, false);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a;
  ctx.drawImage(sp, b.x - b.r * 1.65, b.y + b.S * 0.44 - b.r * 0.48, b.r * 3.3, b.r * 0.96);
  const r2 = b.r * 1.35;
  ctx.globalAlpha = a * 0.38;
  ctx.drawImage(sp, b.x - r2, b.y - r2, r2 * 2, r2 * 2);
  ctx.restore();
}

function drawSpeedLines(sl, t, alpha) {
  const p = (t - sl.t0) / sl.dur;
  if (p < 0 || p >= 1) return;
  const k = p < 0.15 ? easeOutCubic(p / 0.15) : 1 - smooth(0.25, 1, p);
  if (k <= 0.02) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const ray of sl.rays) {
    const rIn = ray.rIn + p * 38;
    const rOut = ray.rOut + p * 24;
    const cs = Math.cos(ray.ang), sn = Math.sin(ray.ang);
    const nx = -sn, ny = cs;
    const w = ray.w * k;
    ctx.globalAlpha = ray.op * k * alpha;
    ctx.fillStyle = ray.c;
    ctx.beginPath();
    ctx.moveTo(sl.x + cs * rIn, sl.y + sn * rIn);
    ctx.lineTo(sl.x + cs * rOut + nx * w, sl.y + sn * rOut + ny * w);
    ctx.lineTo(sl.x + cs * rOut - nx * w, sl.y + sn * rOut - ny * w);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawFlare(x, y, ang, len, thick, pal, a) {
  if (a <= 0.02) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalCompositeOperation = 'lighter';
  const star = (lx, ly, c, al) => {
    ctx.globalAlpha = clamp(al, 0, 1);
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(-lx, 0); ctx.quadraticCurveTo(0, -ly, lx, 0); ctx.quadraticCurveTo(0, ly, -lx, 0);
    ctx.moveTo(0, -lx * 0.45); ctx.quadraticCurveTo(ly * 0.8, 0, 0, lx * 0.45); ctx.quadraticCurveTo(-ly * 0.8, 0, 0, -lx * 0.45);
    ctx.fill();
  };
  star(len, thick * 2.2, pal.glow, a * 0.5);
  star(len * 0.8, thick, pal.core, a);
  ctx.restore();
}

function drawRing(x, y, r, w, color, a, dark = false) {
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = dark ? 'source-over' : 'lighter';
  ctx.globalAlpha = a;
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ---- сборка ударов ----

function makeSlash(cx, cy, ang, len, opts) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
  const bend = (opts.bend ?? rand(-0.045, 0.045)) * len;
  return {
    ax: cx - dx * len / 2, ay: cy - dy * len / 2,
    bx: cx + dx * len / 2, by: cy + dy * len / 2,
    px: cx + nx * bend, py: cy + ny * bend,
    ang, delay: opts.delay || 0, grow: opts.grow || 0.075, dur: opts.dur || 0.24,
    width: opts.width || 3, pal: opts.pal, slide: opts.slide ?? 36, heavyInk: !!opts.heavyInk,
  };
}

function buildJob(kind, ex, ey, baseAng, S, boss) {
  const job = { kind, ex, ey, t: 0, hold: 0, alpha: 1, slashes: [], events: [], flares: [], rings: [], bounces: [], speedLines: null, end: 0 };
  const pal = PAL[kind];
  const big = boss ? 1.2 : 1;
  const longLen = Math.max(S * 3.2, 380) * big;

  if (kind === 'hit') {
    const a = baseAng + HIT_OFFSETS[hitIdx++ % HIT_OFFSETS.length] + rand(-0.12, 0.12);
    const off = rand(-0.12, 0.12) * S;
    const cx = ex - Math.sin(a) * off, cy = ey + Math.cos(a) * off;
    const sl = makeSlash(cx, cy, a, longLen, { grow: 0.072, dur: 0.23, width: 2.6 * big, pal });
    job.slashes.push(sl);
    job.bounces.push({ x: ex, y: ey, S, r: S * 1.25, color: pal.glow, t0: 0.01, dur: 0.15, alpha: 0.28 });
    job.flares.push({ x: cx, y: cy, ang: a + Math.PI / 2, t0: 0.012, dur: 0.09, len: S * 0.32, th: 3, pal });
    job.events.push({ t: 0.015, fn: () => {
      spawnSparks(cx, cy, a, 0.5, 3, 300, 700, pal.sparks);
      spawnSparks(cx, cy, a + Math.PI, 0.45, 1, 160, 360, pal.sparks);
      if (!manual) { knockEnemy(a, 6, 160, 1.6, 0.1); addTrauma(0.14); }
    } });
    job.events.push({ t: 0.06, fn: () => spawnTipSparks(sl, 5, pal) });
    job.end = 0.23;
    return job;
  }

  if (kind === 'crit') {
    const a1 = baseAng + rand(-0.15, 0.15);
    const a2 = a1 + (Math.random() < 0.5 ? 1 : -1) * rand(1.35, 1.7);
    const s1 = makeSlash(ex, ey, a1, longLen * 1.1, { grow: 0.072, dur: 0.26, width: 3.4 * big, pal, slide: 46 });
    const s2 = makeSlash(ex, ey, a2, longLen * 1.1, { grow: 0.072, dur: 0.28, width: 3.6 * big, pal, delay: 0.06, slide: 52 });
    job.slashes.push(s1, s2);
    job.bounces.push({ x: ex, y: ey, S, r: S * 1.5, color: pal.glow, t0: 0.06, dur: 0.22, alpha: 0.22 });
    job.flares.push({ x: ex, y: ey, ang: a1 + Math.PI / 4, t0: 0.065, dur: 0.12, len: S * 0.45, th: 3.2, pal });
    job.rings.push({ t0: 0.07, dur: 0.24, r0: S * 0.25, r1: S * 0.95, w: 2, color: pal.glow });
    job.events.push({ t: 0.015, fn: () => {
      spawnSparks(ex, ey, a1, 0.45, 3, 320, 700, pal.sparks);
      if (!manual) { knockEnemy(a1, 6, 140, 1.5, 0.08); addTrauma(0.2); }
    } });
    job.events.push({ t: 0.06, fn: () => spawnTipSparks(s1, 4, pal) });
    job.events.push({ t: 0.075, hold: 0.04, fn: () => {
      spawnSparks(ex, ey, a2, 0.5, 3, 340, 760, pal.sparks);
      spawnSparks(ex, ey, 0, Math.PI, 4, 220, 520, pal.sparks);
      const didSplit = startSplit([{ ang: a1, ox: 0, oy: 0 }, { ang: a2, ox: 0, oy: 0 }], 7 * big, 0.085, pal.glow, false);
      if (!manual) { if (!didSplit) knockEnemy(a2, 13, 240, 2.1, 0.22, 50); dimEdges(ex, ey, false); negativeFrame(false); addTrauma(0.48); }
    } });
    job.events.push({ t: 0.12, fn: () => spawnTipSparks(s2, 6, pal) });
    job.end = 0.34;
    return job;
  }

  // Супер-крит: тяжёлая чёрно-багровая казнь (без аниме-лучей и мультяшного золота)
  const a1 = baseAng + rand(-0.12, 0.12);
  const a2 = a1 + (Math.random() < 0.5 ? 1 : -1) * rand(1.38, 1.65);
  const s1 = makeSlash(ex - Math.sin(a1) * S * 0.06, ey + Math.cos(a1) * S * 0.06, a1, longLen * 1.15,
    { grow: 0.068, dur: 0.27, width: 4.1 * big, pal, delay: 0, slide: 46, heavyInk: true });
  const s2 = makeSlash(ex + Math.sin(a2) * S * 0.06, ey - Math.cos(a2) * S * 0.06, a2, longLen * 1.15,
    { grow: 0.068, dur: 0.29, width: 4.3 * big, pal, delay: 0.048, slide: 52, heavyInk: true });
  job.slashes.push(s1, s2);
  job.events.push({ t: 0.015, fn: () => {
    spawnSparks(ex, ey, a1, 0.42, 4, 340, 740, pal.sparks);
    if (!manual) { knockEnemy(a1, 7, 140, 1.5, 0.1); addTrauma(0.22); }
  } });
  job.events.push({ t: 0.055, fn: () => spawnTipSparks(s1, 5, pal) });
  job.events.push({ t: 0.062, fn: () => {
    spawnSparks(ex, ey, a2, 0.42, 4, 360, 780, pal.sparks);
    if (!manual) { knockEnemy(a2, 8, 150, 1.6, 0.12); addTrauma(0.28); }
  } });
  job.events.push({ t: 0.10, fn: () => spawnTipSparks(s2, 5, pal) });

  const fa = rand(-0.2, -0.06);
  const finalLen = Math.max(longLen * 1.48, S * 4.4) * big;
  const sFinal = makeSlash(ex, ey, fa, finalLen,
    { grow: 0.082, dur: 0.36, width: 6.4 * big, pal, delay: 0.125, bend: 0.018, slide: 78, heavyInk: true });
  job.slashes.push(sFinal);
  job.events.push({ t: 0.195, fn: () => spawnTipSparks(sFinal, 9, pal) });
  job.bounces.push({ x: ex, y: ey, S, r: S * 1.9, color: pal.glow, t0: 0.125, dur: 0.34, alpha: 0.62 });
  job.flares.push({ x: ex, y: ey, ang: fa, t0: 0.135, dur: 0.15, len: S * 0.56, th: 3.4, pal });
  // Тяжёлая чёрно-кровавая ударная волна (компактная, без тонких аниме-кругов на пол-экрана)
  job.rings.push({ t0: 0.135, dur: 0.28, r0: S * 0.22, r1: S * 1.15, w: 7.5, color: '#070104', dark: true });
  job.rings.push({ t0: 0.135, dur: 0.28, r0: S * 0.22, r1: S * 1.15, w: 2.8, color: pal.glow });
  job.events.push({ t: 0.14, hold: 0.065, fn: () => {
    spawnSparks(ex, ey, fa, 0.32, 7, 460, 980, pal.sparks, 420);
    spawnSparks(ex, ey, fa + Math.PI, 0.32, 6, 460, 980, pal.sparks, 420);
    spawnSparks(ex, ey, 0, Math.PI, 6, 240, 560, pal.sparks);
    spawnShards(ex, ey, 9, S * 0.42, pal.sparks);
    spawnEmbers(ex, ey, 12, S * 0.35, pal.sparks);
    const superCuts = [
      { ang: s1.ang, ox: -0.06, oy: -0.05 },
      { ang: s2.ang, ox: 0.06, oy: 0.05 },
      { ang: fa, ox: 0, oy: 0 },
    ];
    const didSplit = startSplit(superCuts, 13 * big, 0.13, pal.glow, true);
    if (!manual) { if (!didSplit) knockEnemy(fa, 18, 300, 2.2, 0.26, 70); dimEdges(ex, ey, true); negativeFrame(true); addTrauma(0.72, 0.036); }
  } });
  job.end = 0.5;
  return job;
}

// ---- цикл ----

function stepJob(job, dt) {
  if (job.hold > 0) { job.hold -= dt; return true; }
  job.t += dt;
  const lt = job.t - job.flight;
  for (const e of job.events) {
    if (!e.done && lt >= e.t) {
      e.done = true;
      e.fn();
      if (e.hold && !jobs.some((j) => j !== job && j.hold > 0)) job.hold = e.hold;
    }
  }
  return lt < job.end;
}

function drawJob(job) {
  if (job.t < job.flight) { drawFlight(job); return; }
  const t = job.t - job.flight, a = job.alpha;
  for (const b of job.bounces) drawLightBounce(b, t, a);
  if (job.speedLines) drawSpeedLines(job.speedLines, t, a);
  for (const r of job.rings) {
    const p = (t - r.t0) / r.dur;
    if (p < 0 || p >= 1) continue;
    drawRing(job.ex, job.ey, r.r0 + (r.r1 - r.r0) * easeOutCubic(p), r.w * (1 - p * 0.6), r.color, (1 - p) * (r.dark ? 0.85 : 0.8) * a, !!r.dark);
  }
  for (const s of job.slashes) drawSlash(s, t, a);
  for (const f of job.flares) {
    const p = (t - f.t0) / f.dur;
    if (p < 0 || p >= 1) continue;
    const k = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
    drawFlare(f.x, f.y, f.ang, f.len * (0.7 + 0.3 * k), f.th * k, f.pal, k * a);
  }
}

function render(dt) {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (clipRect) { ctx.beginPath(); ctx.rect(clipRect.left, clipRect.top, clipRect.width, clipRect.height); ctx.clip(); }
  drawSplit(dt);
  for (const j of jobs) drawJob(j);
  const any = drawSparks(dt);
  ctx.restore();
  if (!manual) stepShake(dt);
  return any;
}

function tick(now) {
  raf = 0;
  const dt = Math.min((now - lastT) / 1000, 1 / 20);
  lastT = now;
  jobs = jobs.filter((j) => stepJob(j, dt));
  const any = render(dt);
  if (jobs.length || any || trauma > 0 || zoomPunch > 0.0005 || split) raf = requestAnimationFrame(tick);
  else { endSplit(); ctx.clearRect(0, 0, W, H); }
}

// ---- API ----

export function playHitFx(parent, { kind = 'hit', sx, sy, ex, ey, ang = -0.45, flight = 0.078, w = 120, h = 120, boss = false }) {
  if (document.hidden || !parent) return;
  ensureCanvas(parent);
  const S = clamp(Math.max(w, h), 80, boss ? 260 : 180);

  if (kind === 'hit') {
    const normals = jobs.filter((j) => j.kind === 'hit');
    if (normals.length > 2) for (const j of normals) j.alpha *= 0.7;
  }
  if (jobs.length >= MAX_JOBS) {
    const i = jobs.findIndex((j) => j.kind === 'hit');
    jobs.splice(i >= 0 ? i : 0, 1);
  }
  const job = buildJob(kind, ex, ey, ang, S, boss);
  // Запоминаем фактические углы разрезов этого удара для смертельного разруба
  if (kind === 'crit' && job.slashes.length >= 2) {
    lastCuts = [
      { ang: job.slashes[0].ang, ox: 0, oy: 0 },
      { ang: job.slashes[1].ang, ox: 0, oy: 0 },
    ];
  } else if (kind === 'super' && job.slashes.length >= 3) {
    lastCuts = [
      { ang: job.slashes[0].ang, ox: -0.06, oy: -0.05 },
      { ang: job.slashes[1].ang, ox: 0.06, oy: 0.05 },
      { ang: job.slashes[job.slashes.length - 1].ang, ox: 0, oy: 0 },
    ];
  } else if (job.slashes.length >= 1) {
    lastCuts = [{ ang: job.slashes[0].ang, ox: 0, oy: 0 }];
  }
  job.flight = Math.max(0.02, flight);
  const s0 = job.slashes[0];
  if (s0) {
    // Выравниваем подлёт строго по линии и углу первого разреза,
    // чтобы вспышка и летящий след без скачка переходили в сам разрез
    job.ang = s0.ang;
    job.fx = s0.ax;
    job.fy = s0.ay;
    job.sx = s0.ax - Math.cos(s0.ang) * 140;
    job.sy = s0.ay - Math.sin(s0.ang) * 140;
  } else {
    job.ang = ang;
    job.fx = ex;
    job.fy = ey;
    job.sx = sx ?? ex - Math.cos(ang) * 260;
    job.sy = sy ?? ey - Math.sin(ang) * 260;
  }
  jobs.push(job);
  if (!manual && !raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
}

// Финальный разрез при смерти: спрайт (PNG или SVG Владыки) буквально распадается по фактическим разрезам
const svgImgCache = new Map();
export function playDeathSplit(parent, { boss = false, ang = null } = {}) {
  if (document.hidden || !parent) return false;
  const holder = document.getElementById('enemy-icon');
  if (!holder) return false;
  ensureCanvas(parent);
  const cuts = ang != null ? [{ ang, ox: 0, oy: 0 }] : lastCuts;
  const gap = boss ? 26 : 19;
  const dur = boss ? 0.52 : 0.42;
  const glow = boss ? '#ff2238' : '#b8dcff';

  const img = holder.querySelector('img.sprite');
  if (img && img.complete && img.naturalWidth) {
    const ok = startSplit(cuts, gap, dur, glow, boss, true);
    if (ok && !manual && !raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
    return ok;
  }

  // Владыки и Врата рисуются inline SVG — растеризуем в Image и режем так же
  const svg = holder.querySelector('svg.lord-art') || holder.querySelector('svg:not(.aura)');
  if (!svg) return false;
  const r = svg.getBoundingClientRect();
  if (!r.width) return false;
  const svgHtml = svg.outerHTML;
  const cached = svgImgCache.get(svgHtml);
  if (cached && cached.complete && cached.naturalWidth) {
    const ok = startSplit(cuts, gap, dur, glow, boss, true, cached, r);
    if (ok && !manual && !raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
    return ok;
  }
  try {
    const clone = svg.cloneNode(true);
    clone.setAttribute('width', Math.round(r.width));
    clone.setAttribute('height', Math.round(r.height));
    const xml = new XMLSerializer().serializeToString(clone);
    const svgImg = new Image();
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    const seq = ++splitSeq;
    holder.style.opacity = '0';
    svgImg.onload = () => {
      svgImgCache.set(svgHtml, svgImg);
      if (seq !== splitSeq || document.hidden) { holder.style.opacity = ''; return; }
      const ok = startSplit(cuts, gap, dur, glow, boss, true, svgImg, r);
      if (ok && !manual && !raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
      else if (!ok) holder.style.opacity = '';
    };
    svgImg.onerror = () => { if (seq === splitSeq) holder.style.opacity = ''; };
    svgImg.src = url;
    return true;
  } catch (e) {
    return false;
  }
}

export function debugManual(on) {
  manual = !!on;
  if (on && raf) { cancelAnimationFrame(raf); raf = 0; }
  if (!on && jobs.length && !raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
}

export function debugAdvance(dt) {
  let rem = dt;
  while (rem > 1e-6) {
    const d = Math.min(rem, 1 / 60);
    rem -= d;
    jobs = jobs.filter((j) => stepJob(j, d));
    if (cv) render(d);
  }
  return jobs.length;
}

export function debugClear() {
  jobs = [];
  trauma = 0;
  zoomPunch = 0;
  endSplit();
  for (const s of sparks) s.on = false;
  if (ctx) ctx.clearRect(0, 0, W, H);
}
