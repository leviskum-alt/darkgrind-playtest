// ============================================================================
// БЕЗДНА — «Око над Багровым Морем» (100% чистый процедурный код Canvas 2D).
// Адаптивный рендер в нативном разрешении вьюпорта × scale(1.12) × DPR:
//   • 1:1 чёткость линий Ока, колец, крестов и воды без пикселизации и апскейла.
//   • Асимметричные каменистые берега с утёсами, валунами в воде и туманом.
//   • Асимметричные алые световые кресты Евангелиона с анаморфным бликом,
//     световым ореолом, искрами и мягким живым мерцанием.
//   • Медленная гипнотическая зеркальная вода без плавающих полосок (< 0.5 мс/кадр).
// ============================================================================

import { createWebGLEye } from './abyss-eye-gl.js';
import { createWebGLClouds } from './abyss-clouds-gl.js';
import { playAbyssSfx } from './audio.js';
import { getPrefs } from './prefs.js';

// ---- Детерминированный PRNG + 2D Value Noise / FBM ----
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, oct = 4) {
  let v = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < oct; i++) {
    v += amp * vnoise(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return v;
}

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// ============================================================================
// ПРОПОРЦИОНАЛЬНАЯ КОМПОЗИЦИЯ ПОД ТЕКУЩЕЕ ОКНО (#bg)
// ============================================================================

function computeLayout(bgEl) {
  const cssW = Math.max(640, (bgEl && bgEl.clientWidth) || window.innerWidth || 1920);
  const cssH = Math.max(400, (bgEl && bgEl.clientHeight) || window.innerHeight || 1080);

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let resScale = Math.min(2.0, dpr * 1.12);
  if (cssW * resScale > 2880) resScale = 2880 / cssW;
  if (cssH * resScale > 1620) resScale = Math.min(resScale, 1620 / cssH);

  const W = Math.round(cssW * resScale);
  const H = Math.round(cssH * resScale);

  const visTop = H * (0.48 - 0.48 / 1.12);
  const visBot = H * (0.48 + 0.52 / 1.12);
  const visH = visBot - visTop;
  const visL = W * (0.5 - 0.5 / 1.12);
  const visR = W * (0.5 + 0.5 / 1.12);
  const visW = visR - visL;
  const U = visH / 920;

  const horY = Math.round(visTop + visH * 0.655);
  const eyeCx = W * 0.5;
  // Око в 1.5× крупнее и чуть выше; чуть шире rx (2.48×ry) под вытянутые S-уголки как на референсе!
  const eyeCy = visTop + visH * 0.228;
  const eyeRy = Math.round(Math.min(visH * 0.156, visW * 0.122));
  const eyeRx = Math.round(eyeRy * 2.46);
  const irisR = Math.round(eyeRy * 1.00);

  // Сверхдальние кресты ЗА дальней горной грядой (основания перекрываются дальними горами!)
  const behindFarCrosses = [
    { x: visL + visW * 0.168, baseY: horY - 5 * U, h: 78 * U,  armY: 0.30, armW: 21 * U, coreW: 1.05 * U, glowR: 10 * U, alpha: 0.42, phase: 0.9, seed: 402, tilt: -0.14 },
    { x: visL + visW * 0.262, baseY: horY - 4 * U, h: 72 * U,  armY: 0.30, armW: 19 * U, coreW: 0.95 * U, glowR: 9 * U,  alpha: 0.38, phase: 2.6, seed: 411, tilt: 0 },
    { x: visL + visW * 0.354, baseY: horY - 4 * U, h: 54 * U,  armY: 0.31, armW: 14 * U, coreW: 0.80 * U, glowR: 7.5 * U, alpha: 0.36, phase: 4.1, seed: 412, tilt: 0.10 },
    { x: visL + visW * 0.436, baseY: horY - 4 * U, h: 48 * U,  armY: 0.31, armW: 13 * U, coreW: 0.74 * U, glowR: 6.5 * U, alpha: 0.34, phase: 1.7, seed: 413, tilt: 0 },
    { x: visL + visW * 0.606, baseY: horY - 4 * U, h: 56 * U,  armY: 0.31, armW: 15 * U, coreW: 0.82 * U, glowR: 7.5 * U, alpha: 0.36, phase: 5.0, seed: 417, tilt: 0.12 },
    { x: visL + visW * 0.794, baseY: horY - 5 * U, h: 86 * U,  armY: 0.30, armW: 23 * U, coreW: 1.15 * U, glowR: 11 * U, alpha: 0.44, phase: 3.3, seed: 406, tilt: 0 },
  ];

  // Асимметричные далёкие кресты между дальней и средней грядами гор (с честной перспективой к центру!)
  const farCrosses = [
    { x: visL + visW * 0.058, baseY: horY - 6 * U, h: 118 * U, armY: 0.30, armW: 34 * U, coreW: 1.55 * U, glowR: 15 * U, alpha: 0.48, phase: 1.1, seed: 401, tilt: 0 },
    { x: visL + visW * 0.318, baseY: horY - 6 * U, h: 74 * U,  armY: 0.31, armW: 21 * U, coreW: 1.05 * U, glowR: 10 * U, alpha: 0.40, phase: 3.8, seed: 403, tilt: 0 },
    { x: visL + visW * 0.398, baseY: horY - 6 * U, h: 42 * U,  armY: 0.33, armW: 12 * U, coreW: 0.75 * U, glowR: 7 * U,  alpha: 0.35, phase: 0.4, seed: 404, tilt: 0 },
    { x: visL + visW * 0.456, baseY: horY - 4 * U, h: 33 * U,  armY: 0.35, armW: 9.5 * U, coreW: 0.65 * U, glowR: 5.5 * U, alpha: 0.34, phase: 2.2, seed: 414, tilt: -0.09 },
    { x: visL + visW * 0.544, baseY: horY - 4 * U, h: 35 * U,  armY: 0.35, armW: 10.0 * U, coreW: 0.68 * U, glowR: 6.0 * U, alpha: 0.35, phase: 4.9, seed: 415, tilt: 0 },
    { x: visL + visW * 0.576, baseY: horY - 5 * U, h: 44 * U,  armY: 0.34, armW: 12.5 * U, coreW: 0.78 * U, glowR: 7.0 * U, alpha: 0.39, phase: 1.5, seed: 416, tilt: 0 },
    { x: visL + visW * 0.642, baseY: horY - 6 * U, h: 58 * U,  armY: 0.32, armW: 16 * U, coreW: 0.88 * U, glowR: 8.5 * U, alpha: 0.38, phase: 5.6, seed: 405, tilt: 0 },
    { x: visL + visW * 0.682, baseY: horY - 7 * U, h: 52 * U,  armY: 0.33, armW: 15 * U, coreW: 0.84 * U, glowR: 8 * U,  alpha: 0.35, phase: 2.9, seed: 418, tilt: 0 },
    { x: visL + visW * 0.902, baseY: horY - 6 * U, h: 86 * U,  armY: 0.32, armW: 25 * U, coreW: 1.20 * U, glowR: 12 * U, alpha: 0.40, phase: 4.4, seed: 407, tilt: -0.12 },
  ];

  // Асимметричные крупные фланговые кресты Евангелиона (у каждого своя уникальная частота и фаза пульсации!)
  const flankCrosses = [
    { x: visL + visW * 0.102, baseY: horY + 14 * U, h: 368 * U, armY: 0.27, armW: 118 * U, coreW: 5.1 * U, glowR: 52 * U, alpha: 0.96, phase: 0.4, freq: 0.56, ringFreq: 0.44, sparks: 22, seed: 301, tilt: 0 },
    { x: visL + visW * 0.238, baseY: horY + 8 * U,  h: 186 * U, armY: 0.31, armW: 60 * U,  coreW: 2.9 * U, glowR: 28 * U, alpha: 0.82, phase: 2.3, freq: 0.74, ringFreq: 0.58, sparks: 12, seed: 302, tilt: 0.16 },
    { x: visL + visW * 0.722, baseY: horY + 10 * U, h: 254 * U, armY: 0.29, armW: 82 * U,  coreW: 3.7 * U, glowR: 38 * U, alpha: 0.89, phase: 4.1, freq: 0.63, ringFreq: 0.49, sparks: 16, seed: 303, tilt: -0.14 },
    { x: visL + visW * 0.858, baseY: horY + 16 * U, h: 404 * U, armY: 0.26, armW: 132 * U, coreW: 5.5 * U, glowR: 58 * U, alpha: 0.98, phase: 1.5, freq: 0.48, ringFreq: 0.39, sparks: 26, seed: 304, tilt: 0 },
    { x: visL + visW * 0.958, baseY: horY + 10 * U, h: 268 * U, armY: 0.28, armW: 80 * U,  coreW: 3.4 * U, glowR: 34 * U, alpha: 0.82, phase: 5.4, freq: 0.82, ringFreq: 0.64, sparks: 12, seed: 305, tilt: 0 },
  ];

  return { W, H, visTop, visBot, visH, visL, visR, visW, U, horY, eyeCx, eyeCy, eyeRx, eyeRy, irisR, behindFarCrosses, farCrosses, flankCrosses };
}

// ============================================================================
// АЛЫЙ СВЕТОВОЙ КРЕСТ В СТИЛЕ ЕВАНГЕЛИОНА + ЭФФЕКТЫ (анаморфный луч,
// энергетическое кольцо-корона, восходящий столб дымки и искры-частицы)
// ============================================================================

function traceHyperbolicCross(ctx, cx, baseY, h, armFrac, armHalfW, halfW) {
  const topY = baseY - h;
  const crossY = topY + h * armFrac;
  const neck = halfW * 3.2;
  const shaftBotW = halfW * 0.48;

  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.quadraticCurveTo(cx + halfW * 0.85, crossY - neck * 1.4, cx + halfW, crossY - neck);
  ctx.quadraticCurveTo(cx + halfW * 1.15, crossY - halfW * 1.15, cx + neck, crossY - halfW);
  ctx.quadraticCurveTo(cx + armHalfW * 0.44, crossY - halfW * 0.72, cx + armHalfW, crossY);
  ctx.quadraticCurveTo(cx + armHalfW * 0.44, crossY + halfW * 0.72, cx + neck, crossY + halfW);
  ctx.quadraticCurveTo(cx + halfW * 1.15, crossY + halfW * 1.15, cx + halfW, crossY + neck);
  ctx.lineTo(cx + shaftBotW, baseY);
  ctx.lineTo(cx - shaftBotW, baseY);
  ctx.lineTo(cx - halfW, crossY + neck);
  ctx.quadraticCurveTo(cx - halfW * 1.15, crossY + halfW * 1.15, cx - neck, crossY + halfW);
  ctx.quadraticCurveTo(cx - armHalfW * 0.44, crossY + halfW * 0.72, cx - armHalfW, crossY);
  ctx.quadraticCurveTo(cx - armHalfW * 0.44, crossY - halfW * 0.72, cx - neck, crossY - halfW);
  ctx.quadraticCurveTo(cx - halfW * 1.15, crossY - halfW * 1.15, cx - halfW, crossY - neck);
  ctx.quadraticCurveTo(cx - halfW * 0.85, crossY - neck * 1.4, cx, topY);
  ctx.closePath();
}

function getCrossIntersection(cr) {
  const dist = cr.h * (1 - (cr.armY ?? 0.30));
  const tilt = cr.tilt || 0;
  return [cr.x + Math.sin(tilt) * dist, cr.baseY - Math.cos(tilt) * dist];
}

function drawCrimsonCross(ctx, spec) {
  const { x, baseY, h, armY = 0.30, armW, coreW, glowR, alpha = 1, sparks = 0, seed = 101, tilt = 0, dofBlur = 0 } = spec;
  const topY = baseY - h;
  const crossY = topY + h * armY;

  ctx.save();
  if (tilt) {
    ctx.translate(x, baseY);
    ctx.rotate(tilt);
    ctx.translate(-x, -baseY);
  }
  ctx.globalCompositeOperation = 'lighter';

  // 1. Мягкий вытянутый вертикальный ореол дымки вдоль ствола креста (уходит в тучи без резких краёв)
  const colRx = glowR * 1.1;
  const colRy = h * 0.68;
  ctx.save();
  ctx.translate(x, topY + h * 0.48);
  ctx.scale(1, colRy / colRx);
  const colG = ctx.createRadialGradient(0, 0, 2, 0, 0, colRx);
  colG.addColorStop(0, `rgba(235, 44, 32, ${(0.18 * alpha).toFixed(3)})`);
  colG.addColorStop(0.5, `rgba(180, 22, 22, ${(0.08 * alpha).toFixed(3)})`);
  colG.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = colG;
  ctx.beginPath();
  ctx.arc(0, 0, colRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Широкое атмосферное багровое свечение вокруг перекрестья и основания
  const gCross = ctx.createRadialGradient(x, crossY, 2, x, crossY, glowR * 3.5);
  gCross.addColorStop(0, `rgba(255, 92, 52, ${(0.56 * alpha).toFixed(3)})`);
  gCross.addColorStop(0.24, `rgba(225, 34, 24, ${(0.30 * alpha).toFixed(3)})`);
  gCross.addColorStop(0.60, `rgba(118, 12, 18, ${(0.10 * alpha).toFixed(3)})`);
  gCross.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gCross;
  ctx.beginPath();
  ctx.arc(x, crossY, glowR * 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Тонкий горизонтальный анаморфный оптический луч сквозь перекрестье!
  const flW = armW * 1.75;
  const anG = ctx.createLinearGradient(x - flW, crossY, x + flW, crossY);
  anG.addColorStop(0, 'rgba(255, 58, 36, 0)');
  anG.addColorStop(0.28, `rgba(255, 92, 58, ${(0.18 * alpha).toFixed(3)})`);
  anG.addColorStop(0.5, `rgba(255, 232, 208, ${(0.62 * alpha).toFixed(3)})`);
  anG.addColorStop(0.72, `rgba(255, 92, 58, ${(0.18 * alpha).toFixed(3)})`);
  anG.addColorStop(1, 'rgba(255, 58, 36, 0)');
  ctx.fillStyle = anG;
  ctx.beginPath();
  ctx.moveTo(x - flW, crossY);
  ctx.quadraticCurveTo(x, crossY - Math.max(1.8, coreW * 0.55), x + flW, crossY);
  ctx.quadraticCurveTo(x, crossY + Math.max(1.8, coreW * 0.55), x - flW, crossY);
  ctx.closePath();
  ctx.fill();

  // Свечение в точке выхода креста из скалы
  const gBase = ctx.createRadialGradient(x, baseY - 10, 2, x, baseY - 10, glowR * 2.2);
  gBase.addColorStop(0, `rgba(245, 52, 30, ${(0.42 * alpha).toFixed(3)})`);
  gBase.addColorStop(0.5, `rgba(145, 16, 18, ${(0.16 * alpha).toFixed(3)})`);
  gBase.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gBase;
  ctx.beginPath();
  ctx.arc(x, baseY - 10, glowR * 2.2, 0, Math.PI * 2);
  ctx.fill();

  // 3. Размытый внешний плазменный ореол креста
  ctx.save();
  ctx.filter = `blur(${Math.max(3.5, glowR * 0.22).toFixed(1)}px)`;
  ctx.globalAlpha = 0.74 * alpha;
  ctx.fillStyle = '#e62218';
  traceHyperbolicCross(ctx, x, baseY, h, armY, armW * 1.06, coreW * 1.9);
  ctx.fill();
  ctx.restore();

  // 4. Чёткий огненно-алый корпус креста (с лёгким оптическим DoF-размытием для ближних крестов в упоре)
  ctx.save();
  ctx.filter = `blur(${(Math.max(1.0, coreW * 0.34) + dofBlur).toFixed(1)}px)`;
  ctx.globalAlpha = 0.94 * alpha;
  ctx.fillStyle = '#ff4a24';
  traceHyperbolicCross(ctx, x, baseY, h, armY, armW, coreW);
  ctx.fill();
  ctx.restore();

  // 5. Раскалённое бело-персиковое ядро (слегка сдержанная база — живую пульсацию яркости дорисовывает crossFxCv!)
  ctx.save();
  if (dofBlur > 0.2) ctx.filter = `blur(${(dofBlur * 0.65).toFixed(1)}px)`;
  ctx.globalAlpha = (sparks > 0 ? 0.82 : 0.88) * alpha;
  const coreG = ctx.createRadialGradient(x, crossY, 0, x, crossY, h * 0.58);
  coreG.addColorStop(0, '#fffaf2');
  coreG.addColorStop(0.26, '#ffc8a4');
  coreG.addColorStop(0.74, '#ff5a32');
  coreG.addColorStop(1, 'rgba(255, 48, 24, 0.22)');
  ctx.fillStyle = coreG;
  traceHyperbolicCross(ctx, x, baseY, h, armY, armW * 0.86, coreW * 0.46);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

// Предрендер оптического дифракционного кольца-блика крестов (компактный, разреженные лучики, 2 слоя для перелива!)
function bakeCrossHaloSprite(size = 256, seed = 9091, warmShift = 0) {
  const cv = mkCanvas(size, size);
  const ctx = cv.getContext('2d');
  const C = size * 0.5;
  const R = size * 0.34;
  const halfW = size * 0.072;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  // Два прохода: мягкая подложка + разреженные чёткие дифракционные рисочки (~68 лучей вместо 210!)
  for (let pass = 0; pass < 2; pass++) {
    const rPass = mulberry32(seed);
    const rays = 68;
    ctx.save();
    ctx.filter = pass === 0 ? 'blur(2.2px)' : 'blur(0.65px)';
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + (rPass() - 0.5) * 0.055;
      // Явные просветы между пучками рисочек -> воздух и настоящий оптический перелив!
      const wave = 0.5 + 0.5 * Math.sin(a * 4.0 + seed * 0.01) * Math.cos(a * 9.0 - seed * 0.02);
      const micro = rPass();
      if (micro < 0.24) continue;
      const amp = (0.14 + 0.86 * Math.pow(wave, 1.15) * (0.35 + 0.65 * micro)) * (pass === 0 ? 0.48 : 0.88);
      if (amp < 0.12) continue;

      const innerSpan = halfW * (0.62 + rPass() * 0.48);
      const outerSpan = halfW * (0.62 + rPass() * 0.54);
      const r0 = R - innerSpan;
      const r1 = R + outerSpan;
      const ca = Math.cos(a), sa = Math.sin(a);
      const x0 = C + ca * r0, y0 = C + sa * r0;
      const x1 = C + ca * r1, y1 = C + sa * r1;

      // Оттенки строго в палитре крестов: глубокий рубин -> алый -> тёплый кораллово-персиковый (warmShift разводит два слоя!)
      const shade = Math.min(1, Math.max(0, rPass() * 0.7 + warmShift * 0.35));
      const midG = Math.round(48 + shade * 78);
      const midB = Math.round(28 + shade * 42);
      const outG = Math.round(128 + shade * 86);
      const outB = Math.round(76 + shade * 68);

      const lg = ctx.createLinearGradient(x0, y0, x1, y1);
      lg.addColorStop(0, 'rgba(130, 12, 18, 0)');
      lg.addColorStop(0.24, `rgba(188, 22, 26, ${(0.68 * amp).toFixed(3)})`);
      lg.addColorStop(0.50, `rgba(255, ${midG}, ${midB}, ${(0.95 * amp).toFixed(3)})`);
      lg.addColorStop(0.74, `rgba(255, ${outG}, ${outB}, ${(0.78 * amp).toFixed(3)})`);
      lg.addColorStop(1, 'rgba(165, 22, 20, 0)');

      ctx.strokeStyle = lg;
      ctx.lineWidth = (pass === 0 ? 2.5 : 1.25) + rPass() * (pass === 0 ? 1.8 : 0.9);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  return cv;
}

// Предрендер крошечной мягкой искры для тонкой испаряющейся струи с концов крестов (< 0.02 мс/кадр!)
function bakeCrossSparkSprite(size = 24) {
  const cv = mkCanvas(size, size);
  const ctx = cv.getContext('2d');
  const C = size * 0.5;
  const g = ctx.createRadialGradient(C, C, 0.4, C, C, C);
  g.addColorStop(0, 'rgba(255, 250, 240, 1)');
  g.addColorStop(0.22, 'rgba(255, 186, 142, 0.85)');
  g.addColorStop(0.52, 'rgba(255, 68, 36, 0.34)');
  g.addColorStop(1, 'rgba(200, 22, 18, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(C, C, C, 0, Math.PI * 2);
  ctx.fill();
  return cv;
}

// ============================================================================
// ПРЕДРЕНДЕРЕННЫЕ СПРАЙТЫ ОКА В 1:1 НАТИВНОМ РАЗРЕШЕНИИ
// ============================================================================

function bakeIrisSprites(L) {
  const R = L.irisR;
  const pad = Math.ceil(R * 0.55);
  const S = Math.ceil((R + pad) * 2);
  const C = S * 0.5;
  const k = R / 132;

  const irisCv = mkCanvas(S, S);
  const ic = irisCv.getContext('2d');
  const rnd = mulberry32(31415);

  ic.save();
  ic.beginPath();
  ic.arc(C, C, R, 0, Math.PI * 2);
  ic.clip();

  const baseG = ic.createRadialGradient(C, C, R * 0.05, C, C, R);
  baseG.addColorStop(0, '#120204');
  baseG.addColorStop(0.18, '#38050b');
  baseG.addColorStop(0.46, '#6e0a14');
  baseG.addColorStop(0.76, '#380409');
  baseG.addColorStop(0.93, '#180205');
  baseG.addColorStop(1, '#080102');
  ic.fillStyle = baseG;
  ic.fillRect(0, 0, S, S);

  for (let i = 0; i < 340; i++) {
    const a = (i / 340) * Math.PI * 2 + (rnd() - 0.5) * 0.022;
    const r0 = R * (0.10 + rnd() * 0.18);
    const r1 = R * (0.64 + rnd() * 0.35);
    const bright = rnd() > 0.27;
    ic.strokeStyle = bright
      ? `rgba(${215 + Math.floor(rnd() * 40)}, ${46 + Math.floor(rnd() * 44)}, ${44 + Math.floor(rnd() * 34)}, ${(0.08 + rnd() * 0.25).toFixed(3)})`
      : `rgba(10, 2, 4, ${(0.26 + rnd() * 0.36).toFixed(3)})`;
    ic.lineWidth = Math.max(0.75, (0.65 + rnd() * 1.35) * k);
    ic.beginPath();
    ic.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0);
    ic.lineTo(C + Math.cos(a) * r1, C + Math.sin(a) * r1);
    ic.stroke();
  }

  ic.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 78; i++) {
    const a = rnd() * Math.PI * 2;
    const r0 = R * (0.46 + rnd() * 0.24);
    const r1 = r0 + R * (0.08 + rnd() * 0.16);
    ic.strokeStyle = `rgba(255, 118, 94, ${(0.12 + rnd() * 0.22).toFixed(3)})`;
    ic.lineWidth = Math.max(0.75, (0.75 + rnd() * 1.0) * k);
    ic.beginPath();
    ic.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0);
    ic.lineTo(C + Math.cos(a) * r1, C + Math.sin(a) * r1);
    ic.stroke();
  }
  ic.restore();

  function bakeRing(radiusFrac, coreW, bloomW, ovalX = 1, ovalY = 1, fillVoid = false) {
    const rad = R * radiusFrac;
    const cw = Math.max(1.2, coreW * k);
    const bw = Math.max(3.0, bloomW * k);
    const cv = mkCanvas(S, S);
    const g = cv.getContext('2d');

    if (fillVoid) {
      g.fillStyle = '#070103';
      g.beginPath();
      g.ellipse(C, C, rad * ovalX, rad * ovalY, 0, 0, Math.PI * 2);
      g.fill();
    }

    g.save();
    g.filter = `blur(${bw.toFixed(1)}px)`;
    g.strokeStyle = 'rgba(255, 32, 28, 0.94)';
    g.lineWidth = cw * 3.4;
    g.beginPath();
    g.ellipse(C, C, rad * ovalX, rad * ovalY, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    g.save();
    g.filter = `blur(${Math.max(1.2, 2.0 * k).toFixed(1)}px)`;
    g.strokeStyle = 'rgba(255, 116, 102, 0.95)';
    g.lineWidth = cw * 1.55;
    g.beginPath();
    g.ellipse(C, C, rad * ovalX, rad * ovalY, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    g.strokeStyle = '#fff4ef';
    g.lineWidth = cw * 0.72;
    g.beginPath();
    g.ellipse(C, C, rad * ovalX, rad * ovalY, 0, 0, Math.PI * 2);
    g.stroke();
    return cv;
  }

  const ring0 = bakeRing(0.992, 2.5, 7.5, 1, 1, false);
  const ring1 = bakeRing(0.674, 3.4, 9.5, 1, 1, false);
  const ring2 = bakeRing(0.410, 3.2, 8.5, 1, 1, false);
  const ring3 = bakeRing(0.118, 2.8, 6.5, 0.89, 1.06, true);

  const fw = Math.ceil(R * 2.2), fh = Math.ceil(R * 1.0);
  const flareCv = mkCanvas(fw, fh);
  const fc = flareCv.getContext('2d');
  const fcx = fw * 0.5, fcy = fh * 0.5;
  const fr = R * 0.44;
  fc.globalCompositeOperation = 'lighter';
  const fg1 = fc.createRadialGradient(fcx, fcy, 1, fcx, fcy, fr);
  fg1.addColorStop(0, 'rgba(255, 253, 250, 0.98)');
  fg1.addColorStop(0.18, 'rgba(255, 184, 170, 0.74)');
  fg1.addColorStop(0.50, 'rgba(240, 42, 38, 0.24)');
  fg1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  fc.fillStyle = fg1;
  fc.beginPath();
  fc.arc(fcx, fcy, fr, 0, Math.PI * 2);
  fc.fill();

  const fg2 = fc.createLinearGradient(0, fcy, fw, fcy);
  fg2.addColorStop(0, 'rgba(255, 64, 54, 0)');
  fg2.addColorStop(0.30, 'rgba(255, 122, 108, 0.34)');
  fg2.addColorStop(0.5, 'rgba(255, 250, 248, 0.92)');
  fg2.addColorStop(0.70, 'rgba(255, 122, 108, 0.34)');
  fg2.addColorStop(1, 'rgba(255, 64, 54, 0)');
  fc.fillStyle = fg2;
  fc.beginPath();
  fc.moveTo(4, fcy);
  fc.quadraticCurveTo(fcx, fcy - Math.max(2.5, 4.0 * k), fw - 4, fcy);
  fc.quadraticCurveTo(fcx, fcy + Math.max(2.5, 4.0 * k), 4, fcy);
  fc.closePath();
  fc.fill();

  // 4. Предрендеренная сферическая текстура склеры (прожилки изогнуты по меридианам 3D-шара,
  //    чтобы при повороте взгляда было видно, как вращается сама поверхность глазного яблока!)
  const scW = Math.ceil(L.eyeRx * 2.5);
  const scH = Math.ceil(L.eyeRy * 2.5);
  const scleraCv = mkCanvas(scW, scH);
  const sc = scleraCv.getContext('2d');
  const sCx = scW * 0.5, sCy = scH * 0.5;
  const ballR = Math.max(L.eyeRx * 0.96, L.eyeRy * 1.65);
  const sRnd = mulberry32(7789);

  // Базовый объёмный тон поверхности глазного яблока (тёплый рубиново-кровавый купол -> тёмные края сферы)
  const scG = sc.createRadialGradient(sCx - ballR * 0.08, sCy - ballR * 0.12, R * 0.45, sCx, sCy, ballR * 1.05);
  scG.addColorStop(0, '#5a0c16');
  scG.addColorStop(0.38, '#3f0710');
  scG.addColorStop(0.72, '#1e0308');
  scG.addColorStop(1, '#090104');
  sc.fillStyle = scG;
  sc.fillRect(0, 0, scW, scH);

  // Тонкие сферические радиально-изогнутые прожилки (облегают 3D-сферу вокруг радужки!)
  const drawSphericalVein = (theta0, rFrac0, dTheta, lenFrac, w, depth) => {
    const steps = 6;
    sc.beginPath();
    let curT = theta0, curR = rFrac0;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const t = theta0 + dTheta * f + Math.sin(f * Math.PI) * (sRnd() - 0.5) * 0.08;
      const rf = Math.max(0.28, rFrac0 - lenFrac * f);
      // Сферическое сжатие к краю шара (sin(rf * PI/2)) создаёт иллюзию кривизны поверхности!
      const rad = Math.sin(Math.min(1, rf) * Math.PI * 0.5) * ballR;
      const px = sCx + Math.cos(t) * rad;
      const py = sCy + Math.sin(t) * rad * 0.88;
      if (s === 0) sc.moveTo(px, py);
      else sc.lineTo(px, py);
      curT = t; curR = rf;
    }
    sc.strokeStyle = depth > 1 ? 'rgba(168, 28, 34, 0.30)' : 'rgba(215, 48, 46, 0.18)';
    sc.lineWidth = w;
    sc.lineCap = 'round';
    sc.stroke();

    if (depth > 0 && curR > 0.36) {
      for (let b = 0; b < 2; b++) {
        const branchDT = (b === 0 ? 1 : -1) * (0.14 + sRnd() * 0.22);
        drawSphericalVein(curT, curR, branchDT, lenFrac * (0.55 + sRnd() * 0.2), Math.max(0.6, w * 0.62), depth - 1);
      }
    }
  };

  for (let i = 0; i < 14; i++) {
    const side = i < 7 ? 0 : Math.PI;
    const spread = ((i % 7) / 6 - 0.5) * 1.15;
    drawSphericalVein(side + spread, 0.96, (sRnd() - 0.5) * 0.26, 0.28 + sRnd() * 0.16, Math.max(1.2, 2.3 * k), 2);
  }

  // Тонкая алая дымчатая пыльца на поверхности шара
  sc.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 110; i++) {
    const ang = sRnd() * Math.PI * 2;
    const rf = 0.42 + sRnd() * 0.54;
    const rad = Math.sin(rf * Math.PI * 0.5) * ballR;
    const px = sCx + Math.cos(ang) * rad;
    const py = sCy + Math.sin(ang) * rad * 0.88;
    const pr = Math.max(0.8, (0.7 + sRnd() * 1.7) * k);
    const pa = (0.07 + sRnd() * 0.16) * (1 - rf * 0.45);
    const pg = sc.createRadialGradient(px, py, 0, px, py, pr * 2.8);
    pg.addColorStop(0, `rgba(255, 124, 96, ${pa.toFixed(3)})`);
    pg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sc.fillStyle = pg;
    sc.beginPath();
    sc.arc(px, py, pr * 2.8, 0, Math.PI * 2);
    sc.fill();
  }

  return { S, R, fw, fh, scW, scH, ballR, irisCv, scleraCv, rings: [ring0, ring1, ring2, ring3], flareCv };
}

// ============================================================================
// ГЕНЕРАТОР ОРГАНИЧЕСКИХ ГОРНЫХ ХРЕБТОВ
// ============================================================================

function drawCraggyMountainRange(ctx, L, opts) {
  const { W, U } = L;
  const { baseY, maxH, seed, peaks, fillGrad, rimCol, rimAlpha = 0 } = opts;
  const rnd = mulberry32(seed);
  const step = Math.max(10, Math.round(12 * U));
  const pts = [];

  for (let x = -step * 2; x <= W + step * 2; x += step) {
    let h = 0;
    for (const [px, ph, pw, sharp] of peaks) {
      const d = Math.abs(x - px) / pw;
      if (d < 1.35) {
        const shape = Math.pow(Math.max(0, 1 - d), sharp);
        h = Math.max(h, ph * shape);
      }
    }
    const ridge1 = Math.abs(fbm((x / W) * 12.5 + seed, 1.7, 4) - 0.48) * 2.1;
    const ridge2 = (fbm((x / W) * 42 + seed * 1.3, 4.2, 3) - 0.5) * 2.0;
    const micro = (rnd() - 0.5) * 3.2 * U;
    const y = baseY - h * (0.78 + 0.34 * ridge1) - ridge2 * (h * 0.14 + 5 * U) + micro;
    pts.push([x, Math.min(baseY + 8 * U, Math.max(baseY - maxH, y))]);
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-step * 2, baseY + 64 * U);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(W + step * 2, baseY + 64 * U);
  ctx.closePath();
  ctx.fillStyle = fillGrad;
  ctx.fill();

  if (rimCol && rimAlpha > 0) {
    const rimG = ctx.createLinearGradient(0, baseY - maxH, 0, baseY - 22 * U);
    rimG.addColorStop(0, rimCol);
    rimG.addColorStop(0.65, rimCol);
    rimG.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.strokeStyle = rimG;
    ctx.globalAlpha = rimAlpha;
    ctx.lineWidth = Math.max(1.2, 1.5 * U);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
  ctx.restore();
}

// ============================================================================
// СЛОЙ A (СТАТИЧНЫЙ): ГРОЗОВЫЕ ОБЛАКА, АСИММЕТРИЧНЫЕ ГОРЫ И ДАЛЬНИЕ КРЕСТЫ
// ============================================================================

function buildLayerA(L, targetCv = null, skipStaticSky = false) {
  const { W, H, visL, visW, visH, horY, U } = L;
  const cv = targetCv || mkCanvas(W, H);
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  if (!skipStaticSky) {
    const skyG = ctx.createLinearGradient(0, 0, 0, horY + 40 * U);
    skyG.addColorStop(0, '#090205');
    skyG.addColorStop(0.22, '#22050a');
    skyG.addColorStop(0.56, '#480b12');
    skyG.addColorStop(0.84, '#6e1319');
    skyG.addColorStop(0.96, '#8c1d1f');
    skyG.addColorStop(1, '#26060b');
    ctx.fillStyle = skyG;
    ctx.fillRect(0, 0, W, H);

    const nw = 540, nh = 210;
    const nCv = mkCanvas(nw, nh);
    const nCtx = nCv.getContext('2d');
    const img = nCtx.createImageData(nw, nh);
    const d = img.data;

    for (let y = 0; y < nh; y++) {
      const v = y / nh;
      for (let x = 0; x < nw; x++) {
        const u = x / nw;
        const wx = fbm(u * 3.8 + 1.2, v * 2.8 + 0.5, 3) - 0.5;
        const wy = fbm(u * 4.2 + 5.7, v * 3.1 + 2.3, 3) - 0.5;
        const n1 = fbm(u * 5.0 + wx * 1.35, v * 4.2 + wy * 1.15, 4);
        const n2 = fbm(u * 12.5 - wx * 0.8, v * 9.5 + wy * 0.7, 3);
        const cloud = Math.max(0, Math.min(1, (n1 * 0.72 + n2 * 0.28 - 0.26) * 2.15));

        const dEye = Math.hypot((u - 0.5) * 1.35, (v - 0.36) * 1.2);
        const dHor = Math.hypot((u - 0.5) * 1.05, (v - 0.96) * 2.1);
        const eyeLit = Math.pow(Math.max(0, 1 - dEye * 1.05), 1.45);
        const horLit = Math.pow(Math.max(0, 1 - dHor * 1.05), 1.35);
        const lit = Math.min(1.45, 0.22 + eyeLit * 0.95 + horLit * 1.15);

        const rim = Math.sin(cloud * Math.PI);
        const darkCore = Math.pow(cloud, 2.0);

        const r = Math.min(255, Math.round(16 + lit * (178 * rim + 108 * cloud) - darkCore * 68));
        const g = Math.min(255, Math.round(3 + lit * lit * (72 * rim + 28 * cloud) - darkCore * 18));
        const b = Math.min(255, Math.round(6 + lit * (32 * rim + 14 * cloud)));
        const a = Math.min(242, Math.round(cloud * (172 + lit * 68)));

        const idx = (y * nw + x) * 4;
        d[idx] = Math.max(0, r);
        d[idx + 1] = Math.max(0, g);
        d[idx + 2] = Math.max(0, b);
        d[idx + 3] = Math.max(0, a);
      }
    }
    nCtx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(nCv, 0, 0, W, horY + 34 * U);
    ctx.restore();

    const vigG = ctx.createRadialGradient(W * 0.5, horY * 0.65, W * 0.14, W * 0.5, horY * 0.65, W * 0.60);
    vigG.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vigG.addColorStop(0.62, 'rgba(10, 2, 5, 0.30)');
    vigG.addColorStop(1, 'rgba(4, 1, 3, 0.80)');
    ctx.fillStyle = vigG;
    ctx.fillRect(0, 0, W, horY + 30 * U);
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const horR = Math.min(W * 0.34, visH * 0.54);
  const horG1 = ctx.createRadialGradient(W * 0.5, horY - 12 * U, 12 * U, W * 0.5, horY - 12 * U, horR);
  horG1.addColorStop(0, 'rgba(255, 142, 92, 0.52)');
  horG1.addColorStop(0.26, 'rgba(225, 46, 36, 0.34)');
  horG1.addColorStop(0.64, 'rgba(118, 16, 22, 0.12)');
  horG1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = horG1;
  ctx.fillRect(0, horY - horR, W, horR + 24 * U);

  for (const [fx, fy, rx, ry, a] of [
    [0.50, -90, 240, 44, 0.24],
    [0.42, -116, 155, 30, 0.16],
    [0.58, -102, 170, 32, 0.16],
  ]) {
    ctx.save();
    ctx.translate(W * fx, horY + fy * U);
    ctx.scale(1, ry / rx);
    const cg = ctx.createRadialGradient(0, 0, 4 * U, 0, 0, rx * U);
    cg.addColorStop(0, `rgba(255, 138, 96, ${a})`);
    cg.addColorStop(0.55, `rgba(210, 42, 34, ${(a * 0.45).toFixed(3)})`);
    cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx * U, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Сверхдальние кресты ЗА дальней горной грядой — дальние горы реально перекрывают их основания и нижние стволы!
  for (const fc of L.behindFarCrosses) drawCrimsonCross(ctx, fc);

  // Дальняя гряда асимметричных невысоких гор (подчёркивает колоссальный масштаб Ока и крестов!)
  const farMtG = ctx.createLinearGradient(0, horY - 120 * U, 0, horY + 10 * U);
  farMtG.addColorStop(0, 'rgba(54, 11, 17, 0.94)');
  farMtG.addColorStop(0.65, 'rgba(32, 6, 11, 0.98)');
  farMtG.addColorStop(1, '#180408');
  drawCraggyMountainRange(ctx, L, {
    baseY: horY + 4 * U,
    maxH: 115 * U,
    seed: 1123,
    peaks: [
      [W * 0.04, 68 * U, W * 0.10, 1.2], [W * 0.18, 56 * U, W * 0.09, 1.3],
      [W * 0.29, 82 * U, W * 0.075, 1.5], [W * 0.40, 48 * U, W * 0.07, 1.3],
      [W * 0.525, 62 * U, W * 0.075, 1.5], [W * 0.64, 78 * U, W * 0.08, 1.45],
      [W * 0.76, 54 * U, W * 0.085, 1.3], [W * 0.89, 86 * U, W * 0.09, 1.45],
      [W * 0.98, 60 * U, W * 0.08, 1.3],
    ],
    fillGrad: farMtG,
    rimCol: '#b82a2c',
    rimAlpha: 0.22,
  });

  // Асимметричные далёкие алые кресты между дальней и средней грядами гор (с честной перспективой к центру!)
  for (const fc of L.farCrosses) drawCrimsonCross(ctx, fc);

  // Средняя гряда невысоких асимметричных гор
  const midMtG = ctx.createLinearGradient(0, horY - 90 * U, 0, horY + 18 * U);
  midMtG.addColorStop(0, '#22060c');
  midMtG.addColorStop(0.58, '#140408');
  midMtG.addColorStop(1, '#0c0205');
  drawCraggyMountainRange(ctx, L, {
    baseY: horY + 8 * U,
    maxH: 95 * U,
    seed: 4099,
    peaks: [
      [W * 0.04, 58 * U, W * 0.09, 1.25], [W * 0.16, 66 * U, W * 0.085, 1.4],
      [W * 0.28, 46 * U, W * 0.072, 1.35], [W * 0.365, 50 * U, W * 0.060, 1.5],
      [W * 0.435, 18 * U, W * 0.048, 1.3], [W * 0.565, 20 * U, W * 0.052, 1.35],
      [W * 0.655, 52 * U, W * 0.068, 1.45], [W * 0.78, 48 * U, W * 0.08, 1.35],
      [W * 0.89, 70 * U, W * 0.085, 1.5], [W * 0.98, 54 * U, W * 0.075, 1.3],
    ],
    fillGrad: midMtG,
    rimCol: '#d93834',
    rimAlpha: 0.18,
  });

  const mistG = ctx.createLinearGradient(0, horY - 88 * U, 0, horY + 14 * U);
  mistG.addColorStop(0, 'rgba(130, 22, 26, 0)');
  mistG.addColorStop(0.55, 'rgba(155, 28, 30, 0.26)');
  mistG.addColorStop(0.88, 'rgba(115, 20, 24, 0.42)');
  mistG.addColorStop(1, 'rgba(26, 5, 10, 0.78)');
  ctx.fillStyle = mistG;
  ctx.fillRect(0, horY - 88 * U, W, 104 * U);

  return cv;
}

// ============================================================================
// СЛОЙ B (СТАТИЧНЫЙ, ПРИВЯЗАН К ВРАГУ):
// ГОТИЧЕСКИЕ ВРАТА, АСИММЕТРИЧНЫЕ КРЕСТЫ, УТЁСЫ, РАЗНООБРАЗНЫЕ КАМЕНИСТЫЕ БЕРЕГА И ВАЛУНЫ
// ============================================================================

function drawGothicAbyssArch(ctx, cx, baseY, U) {
  ctx.save();
  const archG = ctx.createLinearGradient(0, baseY - 118 * U, 0, baseY + 6 * U);
  archG.addColorStop(0, '#070205');
  archG.addColorStop(0.75, '#0c0307');
  archG.addColorStop(1, '#140409');
  ctx.fillStyle = archG;

  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 52 * U, baseY + 4 * U);
    ctx.lineTo(cx + s * 46 * U, baseY - 24 * U);
    ctx.lineTo(cx + s * 41 * U, baseY - 28 * U);
    ctx.lineTo(cx + s * 37 * U, baseY - 72 * U);
    ctx.lineTo(cx + s * 42 * U, baseY - 75 * U);
    ctx.lineTo(cx + s * 34 * U, baseY - 108 * U);
    ctx.lineTo(cx + s * 27 * U, baseY - 74 * U);
    ctx.lineTo(cx + s * 22 * U, baseY - 68 * U);
    ctx.lineTo(cx + s * 22 * U, baseY + 4 * U);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + s * 69 * U, baseY + 4 * U);
    ctx.lineTo(cx + s * 63 * U, baseY - 54 * U);
    ctx.lineTo(cx + s * 60 * U, baseY - 70 * U);
    ctx.lineTo(cx + s * 56 * U, baseY - 52 * U);
    ctx.lineTo(cx + s * 54 * U, baseY + 4 * U);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + s * 60 * U, baseY - 47 * U);
    ctx.quadraticCurveTo(cx + s * 48 * U, baseY - 62 * U, cx + s * 37 * U, baseY - 58 * U);
    ctx.lineTo(cx + s * 37 * U, baseY - 51 * U);
    ctx.quadraticCurveTo(cx + s * 48 * U, baseY - 54 * U, cx + s * 60 * U, baseY - 39 * U);
    ctx.closePath();
    ctx.fill();
  }

  ctx.beginPath();
  ctx.moveTo(cx - 30 * U, baseY - 62 * U);
  ctx.quadraticCurveTo(cx - 15 * U, baseY - 88 * U, cx, baseY - 116 * U);
  ctx.quadraticCurveTo(cx + 15 * U, baseY - 88 * U, cx + 30 * U, baseY - 62 * U);
  ctx.lineTo(cx + 22 * U, baseY - 49 * U);
  ctx.quadraticCurveTo(cx + 13 * U, baseY - 70 * U, cx, baseY - 83 * U);
  ctx.quadraticCurveTo(cx - 13 * U, baseY - 70 * U, cx - 22 * U, baseY - 49 * U);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#090206';
  ctx.lineWidth = Math.max(1.2, 1.6 * U);
  ctx.beginPath();
  ctx.moveTo(cx - 26 * U, baseY - 60 * U); ctx.lineTo(cx + 26 * U, baseY - 60 * U);
  ctx.moveTo(cx - 13 * U, baseY - 60 * U); ctx.lineTo(cx - 13 * U, baseY - 77 * U);
  ctx.moveTo(cx + 13 * U, baseY - 60 * U); ctx.lineTo(cx + 13 * U, baseY - 77 * U);
  ctx.stroke();

  for (const [ox, ph, pw] of [[-126, 44, 5.5], [-98, 26, 4.5], [94, 30, 4.5], [132, 38, 5.5], [156, 22, 4]]) {
    ctx.beginPath();
    ctx.moveTo(cx + (ox - pw * 0.5) * U, baseY + 4 * U);
    ctx.lineTo(cx + (ox - pw * 0.4) * U, baseY - ph * U);
    ctx.lineTo(cx + (ox + pw * 0.45) * U, baseY - (ph - 5) * U);
    ctx.lineTo(cx + (ox + pw * 0.55) * U, baseY + 4 * U);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawSculptedCliffFang(ctx, U, opts) {
  const { tipX, tipY, baseL, baseR, baseY, side, seed, darkCol, rimRgb } = opts;
  const rnd = mulberry32(seed);
  const leftEdge = [], rightEdge = [], spine = [];
  const steps = 12;
  const bend = side * 22 * U;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const lx = u * u * baseL + 2 * u * t * ((baseL + tipX) * 0.5 + bend * 0.65) + t * t * tipX;
    const ly = u * u * baseY + 2 * u * t * ((baseY + tipY) * 0.52) + t * t * tipY;
    const jL = (i > 0 && i < steps) ? (rnd() - 0.5) * 16 * U * Math.sin(t * Math.PI) : 0;
    leftEdge.push([lx + jL, ly + (i > 0 && i < steps ? (rnd() - 0.5) * 8 * U : 0)]);

    const rx = u * u * tipX + 2 * u * t * ((tipX + baseR) * 0.5 + bend * 0.35) + t * t * baseR;
    const ry = u * u * tipY + 2 * u * t * ((tipY + baseY) * 0.58) + t * t * baseY;
    const jR = (i > 0 && i < steps) ? (rnd() - 0.5) * 16 * U * Math.sin(t * Math.PI) : 0;
    rightEdge.push([rx + jR, ry + (i > 0 && i < steps ? (rnd() - 0.5) * 8 * U : 0)]);
  }

  const baseMid = baseL + (baseR - baseL) * (side < 0 ? 0.58 : 0.42);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const sx = u * u * tipX + 2 * u * t * ((tipX + baseMid) * 0.5 + bend * 0.42) + t * t * baseMid;
    const sy = u * u * tipY + 2 * u * t * ((tipY + baseY) * 0.55) + t * t * baseY;
    const js = (i > 0 && i < steps) ? (rnd() - 0.5) * 12 * U * Math.sin(t * Math.PI) : 0;
    spine.push([sx + js, sy]);
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(leftEdge[0][0], baseY);
  for (const [x, y] of leftEdge) ctx.lineTo(x, y);
  for (let i = 1; i < rightEdge.length; i++) ctx.lineTo(rightEdge[i][0], rightEdge[i][1]);
  ctx.lineTo(rightEdge[rightEdge.length - 1][0], baseY);
  ctx.closePath();
  ctx.fillStyle = darkCol;
  ctx.fill();

  ctx.clip();

  const litEdge = side < 0 ? rightEdge : [...leftEdge].reverse();
  ctx.beginPath();
  ctx.moveTo(spine[0][0], spine[0][1]);
  for (let i = 1; i < spine.length; i++) ctx.lineTo(spine[i][0], spine[i][1]);
  ctx.lineTo(litEdge[litEdge.length - 1][0], baseY);
  for (let i = litEdge.length - 1; i >= 0; i--) ctx.lineTo(litEdge[i][0], litEdge[i][1]);
  ctx.closePath();

  const facetG = ctx.createLinearGradient(tipX, tipY, side < 0 ? baseR : baseL, baseY);
  facetG.addColorStop(0, `rgba(${rimRgb}, 0.25)`);
  facetG.addColorStop(0.45, `rgba(${rimRgb}, 0.11)`);
  facetG.addColorStop(1, 'rgba(10, 3, 7, 0.02)');
  ctx.fillStyle = facetG;
  ctx.fill();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.filter = `blur(${Math.max(3, 4 * U).toFixed(1)}px)`;
  ctx.strokeStyle = `rgba(${rimRgb}, 0.42)`;
  ctx.lineWidth = Math.max(4, 6 * U);
  ctx.beginPath();
  ctx.moveTo(litEdge[0][0], litEdge[0][1]);
  for (let i = 1; i < litEdge.length; i++) ctx.lineTo(litEdge[i][0], litEdge[i][1]);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = `rgba(${rimRgb}, 0.42)`;
  ctx.lineWidth = Math.max(1.0, 1.2 * U);
  ctx.beginPath();
  ctx.moveTo(litEdge[0][0], litEdge[0][1]);
  for (let i = 1; i < Math.min(litEdge.length, 8); i++) ctx.lineTo(litEdge[i][0], litEdge[i][1]);
  ctx.stroke();

  ctx.restore();
}

// Органический многоуровневый скалистый берег с бухтами, уступами, галькой и валунами (НИКАКИХ прямых треугольников!)
function drawOrganicRockyCoast(ctx, opts) {
  const { startX, endX, topPts, botPts, seed, U, rimRgb, side } = opts;
  const rnd = mulberry32(seed);

  // Субдивизия контрольных точек с органической неровностью береговой линии (уступы, бухточки, скальные полки)
  function subdivideCoast(ctrl, jitterY, cragFreq) {
    const out = [];
    for (let i = 0; i < ctrl.length - 1; i++) {
      const [x0, y0] = ctrl[i];
      const [x1, y1] = ctrl[i + 1];
      const segs = 7;
      for (let j = 0; j < segs; j++) {
        const t = j / segs;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        const edgeFade = Math.sin(Math.min(1, (i + t) / (ctrl.length - 1)) * Math.PI);
        const n = (fbm(x * 0.008 * cragFreq + seed, y * 0.012, 3) - 0.48) * jitterY * (0.4 + 0.6 * edgeFade);
        const bump = (rnd() - 0.5) * jitterY * 0.28 * edgeFade;
        out.push([x, y + n + bump]);
      }
    }
    out.push(ctrl[ctrl.length - 1]);
    return out;
  }

  const topLine = subdivideCoast(topPts, 16 * U, 1.1);
  const botLine = subdivideCoast(botPts, 20 * U, 1.35);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(topLine[0][0], topLine[0][1]);
  for (let i = 1; i < topLine.length; i++) ctx.lineTo(topLine[i][0], topLine[i][1]);
  for (let i = botLine.length - 1; i >= 0; i--) ctx.lineTo(botLine[i][0], botLine[i][1]);
  ctx.closePath();

  const minY = Math.min(...topPts.map((p) => p[1]));
  const maxY = Math.max(...botPts.map((p) => p[1]));
  const g = ctx.createLinearGradient(0, minY, 0, maxY);
  g.addColorStop(0, '#100409');
  g.addColorStop(0.35, '#090206');
  g.addColorStop(0.75, '#050104');
  g.addColorStop(1, '#030103');
  ctx.fillStyle = g;
  ctx.fill();

  // Внутренние скальные террасы и рельеф берега строго внутри ctx.clip()
  ctx.save();
  ctx.clip();
  for (let k = 0; k < 4; k++) {
    const frac = 0.22 + k * 0.19;
    ctx.beginPath();
    for (let i = 0; i < topLine.length; i++) {
      const tx = topLine[i][0], ty = topLine[i][1];
      const bi = Math.min(botLine.length - 1, Math.round((i / (topLine.length - 1)) * (botLine.length - 1)));
      const by = botLine[bi][1];
      const ly = ty + (by - ty) * frac + (fbm(tx * 0.015 + k * 7, seed, 2) - 0.5) * 14 * U;
      if (i === 0) ctx.moveTo(tx, ly);
      else ctx.lineTo(tx, ly);
    }
    ctx.lineTo(endX, maxY + 30 * U);
    ctx.lineTo(startX, maxY + 30 * U);
    ctx.closePath();
    ctx.fillStyle = k % 2 === 0 ? 'rgba(28, 7, 13, 0.42)' : 'rgba(3, 1, 3, 0.52)';
    ctx.fill();
  }

  // Влажный приглушённый отблеск на верхней кромке скального уступа (со стороны света!)
  ctx.strokeStyle = `rgba(${rimRgb}, 0.26)`;
  ctx.lineWidth = Math.max(1.4, 2.0 * U);
  ctx.beginPath();
  ctx.moveTo(topLine[0][0], topLine[0][1]);
  for (let i = 1; i < topLine.length; i++) ctx.lineTo(topLine[i][0], topLine[i][1]);
  ctx.stroke();
  ctx.restore();

  // Мягкая багровая дымка-прибой вдоль линии контакта берега с водой (убирает резкий «резаный» край!)
  ctx.save();
  ctx.filter = `blur(${Math.max(4, 7 * U).toFixed(1)}px)`;
  ctx.strokeStyle = `rgba(${rimRgb}, 0.18)`;
  ctx.lineWidth = Math.max(4, 7 * U);
  ctx.beginPath();
  ctx.moveTo(botLine[0][0], botLine[0][1]);
  for (let i = 1; i < botLine.length; i++) ctx.lineTo(botLine[i][0], botLine[i][1]);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

// Отдельный скалистый валун / риф, торчащий из мелководья (разнообразит береговую линию!)
function drawWaterBoulder(ctx, cx, baseY, rx, ry, seed, U, rimRgb, side) {
  const rnd = mulberry32(seed);
  const pts = [];
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    const rMod = 0.78 + rnd() * 0.44;
    const px = cx + Math.cos(a) * rx * rMod;
    const py = baseY + Math.sin(a) * ry * rMod;
    pts.push([px, py]);
  }

  ctx.save();
  // Тёмное отражение-тень под камнем в воде
  const shG = ctx.createRadialGradient(cx, baseY + 3 * U, 2, cx, baseY + 3 * U, rx * 1.35);
  shG.addColorStop(0, 'rgba(3, 1, 3, 0.72)');
  shG.addColorStop(0.65, 'rgba(8, 2, 5, 0.26)');
  shG.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shG;
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 4 * U, rx * 1.35, Math.max(4, ry * 0.45), 0, 0, Math.PI * 2);
  ctx.fill();

  // Силуэт камня
  ctx.beginPath();
  ctx.moveTo(cx - rx * 1.05, baseY + 2 * U);
  for (const [px, py] of pts) ctx.lineTo(px, py);
  ctx.lineTo(cx + rx * 1.05, baseY + 2 * U);
  ctx.closePath();
  ctx.fillStyle = '#080206';
  ctx.fill();

  // Освещённая сторона камня (повёрнута к центру сцены)
  ctx.clip();
  const lg = ctx.createLinearGradient(cx + side * rx, baseY - ry, cx - side * rx, baseY);
  lg.addColorStop(0, 'rgba(5, 1, 4, 0)');
  lg.addColorStop(0.6, `rgba(${rimRgb}, 0.16)`);
  lg.addColorStop(1, `rgba(${rimRgb}, 0.34)`);
  ctx.fillStyle = lg;
  ctx.fillRect(cx - rx * 1.3, baseY - ry * 1.4, rx * 2.6, ry * 1.6);
  ctx.restore();
}

// Скульптурный ступенчато-ломаный базальтовый скальный массив (для разнообразия геометрии берегов!)
function drawBrokenCliffRidge(ctx, U, opts) {
  const { pts, baseY, side, seed, darkCol, rimRgb } = opts;
  const rnd = mulberry32(seed);
  const poly = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const subs = 5;
    for (let s = 0; s < subs; s++) {
      const f = s / subs;
      const x = x0 + (x1 - x0) * f;
      const y = y0 + (y1 - y0) * f + (s > 0 ? (rnd() - 0.5) * 9 * U : 0);
      poly.push([x, y]);
    }
  }
  poly.push(pts[pts.length - 1]);

  let minY = baseY;
  for (const [, y] of poly) if (y < minY) minY = y;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(poly[0][0], baseY + 12 * U);
  for (const [x, y] of poly) ctx.lineTo(x, y);
  ctx.lineTo(poly[poly.length - 1][0], baseY + 12 * U);
  ctx.closePath();
  ctx.fillStyle = darkCol;
  ctx.fill();

  ctx.clip();
  // Мягкий объёмный отсвет на обращённых к центру гранях скалы
  const xStart = side < 0 ? poly[0][0] : poly[poly.length - 1][0];
  const xEnd = side < 0 ? poly[poly.length - 1][0] : poly[0][0];
  const lg = ctx.createLinearGradient(xStart, minY, xEnd, baseY);
  lg.addColorStop(0, 'rgba(6, 2, 5, 0)');
  lg.addColorStop(0.55, `rgba(${rimRgb}, 0.08)`);
  lg.addColorStop(1, `rgba(${rimRgb}, 0.24)`);
  ctx.fillStyle = lg;
  ctx.fillRect(Math.min(xStart, xEnd) - 20 * U, minY - 20 * U, Math.abs(xEnd - xStart) + 40 * U, baseY - minY + 40 * U);

  // Внутренние скальные трещины-уступы
  for (let k = 0; k < 3; k++) {
    const drop = (18 + k * 24) * U;
    ctx.beginPath();
    ctx.moveTo(poly[0][0], baseY + 14 * U);
    for (let i = 0; i < poly.length; i++) {
      const [px, py] = poly[i];
      ctx.lineTo(px + side * k * 8 * U, Math.min(baseY + 8 * U, py + drop + (rnd() - 0.5) * 6 * U));
    }
    ctx.lineTo(poly[poly.length - 1][0], baseY + 14 * U);
    ctx.closePath();
    ctx.fillStyle = k % 2 === 0 ? 'rgba(3, 1, 4, 0.45)' : 'rgba(22, 5, 11, 0.28)';
    ctx.fill();
  }

  // Тонкий алый контровой кант по верхней кромке скального массива
  ctx.strokeStyle = `rgba(${rimRgb}, 0.34)`;
  ctx.lineWidth = Math.max(1.2, 1.7 * U);
  ctx.beginPath();
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
  ctx.stroke();
  ctx.restore();
}

function buildLayerB(L, targetCv = null) {
  const { W, H, visL, visW, horY, U, flankCrosses } = L;
  const cv = targetCv || mkCanvas(W, H);
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');

  // 1. Ажурные Готические Врата Бездны по центру горизонта
  drawGothicAbyssArch(ctx, W * 0.5, horY, U);

  // 2. Асимметричные алые световые кресты Евангелиона по флангам
  for (const cr of flankCrosses) drawCrimsonCross(ctx, cr);

  // 3. НЕВЫСОКИЕ, РАЗНЫЕ ПО ГЕОЛОГИИ СКАЛЫ (в 2× ниже прежних — подчёркивают гигантский масштаб крестов и Ока!)
  // ЛЕВЫЙ БЕРЕГ: широкое сломанное ступенчатое базальтовое плато с плоскими уступами (НЕ треугольные пики!)
  drawBrokenCliffRidge(ctx, U, {
    pts: [
      [-30 * U, horY - 122 * U],
      [visL + visW * 0.032, horY - 116 * U],
      [visL + visW * 0.068, horY - 104 * U],
      [visL + visW * 0.095, horY - 72 * U],
      [visL + visW * 0.148, horY - 68 * U],
      [visL + visW * 0.175, horY - 46 * U],
      [visL + visW * 0.228, horY - 32 * U],
      [visL + visW * 0.275, horY + 26 * U],
    ],
    baseY: horY + 46 * U,
    side: -1, seed: 711, darkCol: '#080307', rimRgb: '215, 58, 50',
  });
  // Низкий сломанный каменный зубец на краю левого мыса
  drawBrokenCliffRidge(ctx, U, {
    pts: [
      [visL + visW * 0.195, horY + 42 * U],
      [visL + visW * 0.224, horY - 44 * U],
      [visL + visW * 0.246, horY - 52 * U],
      [visL + visW * 0.268, horY - 22 * U],
      [visL + visW * 0.298, horY + 46 * U],
    ],
    baseY: horY + 56 * U,
    side: -1, seed: 714, darkCol: '#0d0409', rimRgb: '190, 52, 48',
  });

  // ПРАВЫЙ БЕРЕГ: совершенно иной силуэт — резкий наклонный клык-утёс у правого края + низкая рваная гряда-риф к воде
  drawSculptedCliffFang(ctx, U, {
    tipX: visL + visW * 0.916, tipY: horY - 148 * U,
    baseL: visL + visW * 0.805, baseR: W + 40 * U, baseY: horY + 48 * U,
    side: 1, seed: 801, darkCol: '#080307', rimRgb: '220, 62, 52',
  });
  // Низкий широкий изрезанный скальный мыс впереди, уходящий пологой ступенькой к воде
  drawBrokenCliffRidge(ctx, U, {
    pts: [
      [visL + visW * 0.678, horY + 54 * U],
      [visL + visW * 0.718, horY - 18 * U],
      [visL + visW * 0.744, horY - 76 * U],
      [visL + visW * 0.768, horY - 58 * U],
      [visL + visW * 0.802, horY - 38 * U],
      [visL + visW * 0.858, horY - 54 * U],
      [visL + visW * 0.935, horY - 82 * U],
      [W + 40 * U, horY - 96 * U],
    ],
    baseY: horY + 62 * U,
    side: 1, seed: 812, darkCol: '#0b0308', rimRgb: '205, 56, 50',
  });

  // 4. ПРИНЦИПИАЛЬНО РАЗНЫЕ БЕРЕГА (слева — короткий обрывистый берег с бухтой и архипелагом островков; справа — длинная изогнутая коса-полуостров!)
  // ЛЕВЫЙ БЕРЕГ: короткий изрезанный обрыв с глубокой бухтой (обрывается рано на 0.245, без длинного клина!)
  drawOrganicRockyCoast(ctx, {
    startX: -40 * U, endX: visL + visW * 0.248,
    topPts: [
      [-40 * U, horY - 2 * U],
      [visL + visW * 0.06, horY + 10 * U],
      [visL + visW * 0.13, horY + 22 * U],
      [visL + visW * 0.195, horY + 28 * U],
      [visL + visW * 0.248, horY + 42 * U],
    ],
    botPts: [
      [-40 * U, horY + 148 * U],
      [visL + visW * 0.055, horY + 132 * U],
      [visL + visW * 0.125, horY + 76 * U], // глубокая бухта, врезающаяся в левый берег!
      [visL + visW * 0.195, horY + 96 * U],
      [visL + visW * 0.248, horY + 58 * U],
    ],
    seed: 9101, U, rimRgb: '190, 52, 48', side: -1,
  });

  // Два отдельных скалистых островка-рифа в левой бухте (делают левую акваторию архипелагом, не похожим на правый берег!)
  drawOrganicRockyCoast(ctx, {
    startX: visL + visW * 0.278, endX: visL + visW * 0.362,
    topPts: [
      [visL + visW * 0.278, horY + 56 * U],
      [visL + visW * 0.305, horY + 44 * U],
      [visL + visW * 0.336, horY + 50 * U],
      [visL + visW * 0.362, horY + 62 * U],
    ],
    botPts: [
      [visL + visW * 0.278, horY + 72 * U],
      [visL + visW * 0.308, horY + 84 * U],
      [visL + visW * 0.338, horY + 76 * U],
      [visL + visW * 0.362, horY + 69 * U],
    ],
    seed: 9112, U, rimRgb: '185, 50, 46', side: -1,
  });
  drawOrganicRockyCoast(ctx, {
    startX: visL + visW * 0.122, endX: visL + visW * 0.228,
    topPts: [
      [visL + visW * 0.122, horY + 116 * U],
      [visL + visW * 0.156, horY + 104 * U],
      [visL + visW * 0.196, horY + 110 * U],
      [visL + visW * 0.228, horY + 124 * U],
    ],
    botPts: [
      [visL + visW * 0.122, horY + 134 * U],
      [visL + visW * 0.162, horY + 148 * U],
      [visL + visW * 0.200, horY + 142 * U],
      [visL + visW * 0.228, horY + 132 * U],
    ],
    seed: 9119, U, rimRgb: '175, 46, 44', side: -1,
  });

  // ПРАВЫЙ БЕРЕГ: длинный изогнутый скальный полуостров с широкой бухтой и выступающим вперёд крюком-мысом!
  drawOrganicRockyCoast(ctx, {
    startX: W + 40 * U, endX: visL + visW * 0.618,
    topPts: [
      [W + 40 * U, horY - 14 * U],
      [visL + visW * 0.90, horY + 24 * U],
      [visL + visW * 0.81, horY + 46 * U],
      [visL + visW * 0.73, horY + 48 * U],
      [visL + visW * 0.665, horY + 74 * U],
      [visL + visW * 0.618, horY + 98 * U],
    ],
    botPts: [
      [W + 40 * U, horY + 214 * U],
      [visL + visW * 0.895, horY + 186 * U],
      [visL + visW * 0.815, horY + 116 * U], // глубокий полукруглый залив справа
      [visL + visW * 0.725, horY + 138 * U], // выступающий вперёд скалистый полуостров-крюк!
      [visL + visW * 0.665, horY + 126 * U],
      [visL + visW * 0.618, horY + 106 * U],
    ],
    seed: 9202, U, rimRgb: '190, 52, 48', side: 1,
  });

  // 5. Разбросанные прибрежные валуны и рифы, выходящие из мелководья (разный ритм слева и справа!)
  const boulders = [
    // Слева: пара мелких камней рядом с островками архипелага
    [visL + visW * 0.388, horY + 74 * U, 14 * U, 7 * U,  112, -1],
    [visL + visW * 0.258, horY + 122 * U, 18 * U, 9 * U, 113, -1],
    [visL + visW * 0.088, horY + 158 * U, 22 * U, 10 * U, 114, -1],
    // Справа: крупные рифовые глыбы внутри залива и на оконечности мыса
    [visL + visW * 0.592, horY + 108 * U, 18 * U, 9 * U,  211, 1],
    [visL + visW * 0.788, horY + 152 * U, 34 * U, 14 * U, 213, 1],
    [visL + visW * 0.836, horY + 166 * U, 16 * U, 8 * U,  214, 1],
    [visL + visW * 0.692, horY + 156 * U, 22 * U, 10 * U, 215, 1],
  ];
  for (const [bx, by, rx, ry, sd, side] of boulders) {
    drawWaterBoulder(ctx, bx, by, rx, ry, sd, U, '195, 56, 50', side);
  }

  // 6. Древние воткнутые сломанные клинки, копья и разрушенный обелиск на берегах
  ctx.save();
  ctx.strokeStyle = '#090307';
  ctx.lineWidth = Math.max(1.8, 2.2 * U);
  ctx.lineCap = 'round';
  const swords = [
    [visL + visW * 0.088, horY + 42 * U, -0.22, 46 * U],
    [visL + visW * 0.145, horY + 56 * U,  0.16, 32 * U],
    [visL + visW * 0.242, horY + 64 * U, -0.14, 38 * U],
    [visL + visW * 0.714, horY + 70 * U,  0.19, 34 * U],
    [visL + visW * 0.818, horY + 58 * U, -0.15, 44 * U],
    [visL + visW * 0.888, horY + 48 * U,  0.24, 50 * U],
    [visL + visW * 0.934, horY + 38 * U, -0.09, 36 * U],
  ];
  for (const [sx, sy, tilt, len] of swords) {
    const tx = sx + Math.sin(tilt) * len, ty = sy - Math.cos(tilt) * len;
    ctx.beginPath();
    ctx.moveTo(sx, sy); ctx.lineTo(tx, ty);
    ctx.moveTo(tx - Math.cos(tilt) * 7 * U, ty - Math.sin(tilt) * 7 * U + 9 * U);
    ctx.lineTo(tx + Math.cos(tilt) * 7 * U, ty + Math.sin(tilt) * 7 * U + 9 * U);
    ctx.stroke();
  }
  ctx.restore();

  // 7. Мягкий багровый туман у основания скал, крестов и врат
  ctx.save();
  const mists = [
    [flankCrosses[0].x, horY + 12 * U, 220 * U, 44 * U, 'rgba(175, 30, 28, 0.25)'],
    [flankCrosses[1].x, horY + 10 * U, 145 * U, 32 * U, 'rgba(155, 26, 26, 0.18)'],
    [W * 0.5,           horY + 4 * U,  250 * U, 36 * U, 'rgba(190, 44, 34, 0.22)'],
    [flankCrosses[2].x, horY + 10 * U, 165 * U, 34 * U, 'rgba(165, 28, 28, 0.20)'],
    [flankCrosses[3].x, horY + 14 * U, 235 * U, 46 * U, 'rgba(175, 30, 28, 0.26)'],
  ];
  for (const [mx, my, rx, ry, col] of mists) {
    ctx.save();
    ctx.translate(mx, my);
    ctx.scale(1, ry / rx);
    const mg = ctx.createRadialGradient(0, 0, 4 * U, 0, 0, rx);
    mg.addColorStop(0, col);
    mg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  return cv;
}

// ============================================================================
// СЛОЙ C (СТАТИЧНЫЙ): БЛИЖНИЕ ОБСИДИАНОВЫЕ КРАЯ + ВЕРХНЯЯ ВУАЛЬ ПОД HUD
// ============================================================================

function buildLayerC(L, targetCv = null) {
  const { W, H, visTop, visBot, visH, visL, visR, visW, U } = L;
  const cv = targetCv || mkCanvas(W, H);
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');

  // Деликатная верхняя вуаль под шапкой HUD
  const veilEnd = visTop + visH * 0.17;
  const veilG = ctx.createLinearGradient(0, 0, 0, veilEnd);
  veilG.addColorStop(0, 'rgba(3, 1, 4, 0.66)');
  veilG.addColorStop(0.55, 'rgba(5, 2, 6, 0.22)');
  veilG.addColorStop(1, 'rgba(5, 2, 6, 0)');
  ctx.fillStyle = veilG;
  ctx.fillRect(0, 0, W, veilEnd);

  // Один колоссальный ближний крест «в упоре» ТОЛЬКО с правой стороны:
  // настолько гигантский (высота ~2.4 экрана), что в кадре виден фактически только его могучий пылающий столб!
  drawCrimsonCross(ctx, {
    x: visR - 18 * U,
    baseY: visBot + 185 * U,
    h: 2250 * U,
    armY: 0.24,
    armW: 620 * U,
    coreW: 24 * U,
    glowR: 148 * U,
    alpha: 0.84,
    sparks: 28,
    seed: 502,
    tilt: -0.09,
    dofBlur: 4.2 * U,
  });

  // Асимметричные ближние угловые камни (без зеркальных треугольников! Перекрывают самые основания ближних крестов)
  const cornerRocks = [
    [[-40 * U, H * 0.78], [W * 0.03, H * 0.81], [W * 0.065, H * 0.84], [W * 0.095, H * 0.89], [W * 0.145, H * 0.94], [W * 0.185, H + 20], [-40 * U, H + 20]],
    [[W + 40 * U, H * 0.74], [W * 0.955, H * 0.79], [W * 0.91, H * 0.83], [W * 0.885, H * 0.88], [W * 0.835, H * 0.93], [W * 0.795, H + 20], [W + 40 * U, H + 20]],
  ];
  for (const pts of cornerRocks) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = '#040104';
    ctx.fill();
    ctx.restore();
  }

  return cv;
}

// ============================================================================
// ПРЕДРЕНДЕР СТАТИЧНОЙ БАЗЫ ВОДНОГО ОТРАЖЕНИЯ
// ============================================================================

function buildStaticWaterReflection(L, layerA, layerB) {
  const { W, horY, visTop, visH } = L;
  const rw = Math.min(1120, Math.round(W * 0.55));
  const rh = Math.min(340, Math.max(200, Math.round((L.H - horY) * 0.88)));

  // Подняли srcTop, чтобы увеличенное и приподнятое Око целиком отражалось в зеркале воды!
  const srcTop = Math.max(0, Math.round(visTop + visH * 0.02));
  const srcH = Math.max(60, horY - srcTop);

  // Разделяем отражения слоя A (дальние горы и дальние кресты, data-px="a") и слоя B (арка, фланговые кресты и скалы, data-px="b"),
  // чтобы в renderWaterFrame сдвигать отражение слоя A ровно на разницу параллакса между 'a' и 'b' — без рассинхрона!
  const cvA = mkCanvas(rw, rh);
  const ctxA = cvA.getContext('2d');
  ctxA.save();
  ctxA.translate(0, rh);
  ctxA.scale(1, -1);
  ctxA.globalAlpha = 0.86;
  ctxA.drawImage(layerA, 0, srcTop, W, srcH, 0, 0, rw, rh);
  ctxA.restore();

  const cvB = mkCanvas(rw, rh);
  const ctxB = cvB.getContext('2d');
  ctxB.save();
  ctxB.translate(0, rh);
  ctxB.scale(1, -1);
  ctxB.globalAlpha = 0.94;
  ctxB.drawImage(layerB, 0, srcTop, W, srcH, 0, 0, rw, rh);
  ctxB.restore();

  return { cvA, cvB, rw, rh, srcTop, srcH };
}

// ============================================================================
// ЖИВОЙ РЕНДЕР ОКА (НАТИВНОЕ РАЗРЕШЕНИЕ 1:1!) + МЕРЦАНИЕ КРЕСТОВ + МЕДЛЕННАЯ ВОДА
// ============================================================================

// Органический S-образный разрез век с РЕАЛЬНОЙ АНАТОМИЕЙ взгляда + мимикой гнева (4А/3Б) и злорадства (6В):
//   • при взгляде вниз (gazeY > 0) глаз выразительно сужается/прищуривается
//   • при гневе (wrath > 0) верхнее веко нависает хищным аниме-прищуром, нижнее слегка поджимается
//   • при взгляде влево/вправо (gazeX) вершина дуги смещается вслед за выпуклой роговицей
// Единая анатомическая геометрия S-образных век (82/18 смыкание: верхнее веко тяжело накатывается сверху вниз,
// нижнее лишь слегка подтягивается навстречу -> живая изогнутая дуга смыкания вместо плоской 50/50 шторки!)
function computeEyelidGeom(cx, cy, rx, fullRy, gazeY = 0, gazeX = 0, wrath = 0, pleased = 0, open = 1) {
  const op = Math.max(0, Math.min(1, open));
  const c = 1 - op; // 0 = открыт, 1 = сомкнут
  const downSquint = Math.max(0, gazeY);
  const downEase = Math.pow(downSquint, 1.12);
  const upOpen = Math.max(0, -gazeY);
  const wAmt = Math.max(0, Math.min(1, wrath));
  const pAmt = Math.max(0, Math.min(1, pleased));

  const baseTopRy = fullRy * Math.max(0.24, 1.0 - downEase * 0.56 + upOpen * 0.10 - wAmt * 0.24 + pAmt * 0.06);
  const baseBotRy = fullRy * Math.max(0.50, 1.0 - downEase * 0.16 + upOpen * 0.04 - wAmt * 0.12 + pAmt * 0.03);

  // Линия смыкания ниже центра (~82% пути проходит верхнее веко, ~18% — нижнее)
  const seamY = cy + baseBotRy * 0.60;
  const openTopY = cy - baseTopRy;
  const openBotY = cy + baseBotRy;
  // Органическая волна смыкания/раскрытия: центр верхнего века чуть опережает края
  const topApexC = Math.pow(c, 0.88);
  const botApexC = Math.pow(c, 1.06);
  const topApexY = openTopY + (seamY - openTopY) * topApexC;
  const botApexY = Math.max(topApexY + 0.8, openBotY + (seamY - openBotY) * botApexC);

  // Уголки слегка поджимаются внутрь и чуть опускаются при смыкании -> плавная дуга вместо ровной палки
  const effRx = rx * (1 - 0.042 * c);
  const apexX = cx + effRx * gazeX * 0.22 * (0.25 + 0.75 * op);
  const lx = cx - effRx;
  const rxEnd = cx + effRx;
  const cornerLift = wAmt * fullRy * 0.085 * op;
  const cornerDrop = baseBotRy * 0.14 * c;
  const ly = cy + fullRy * gazeX * 0.05 * op - cornerLift + cornerDrop;
  const ryEnd = cy - fullRy * gazeX * 0.05 * op - cornerLift + cornerDrop;

  const spanL = apexX - lx;
  const spanR = rxEnd - apexX;
  const topShoulder = 0.42 - wAmt * 0.08 + downEase * 0.06 + c * 0.06;
  const botShoulder = 0.42 + c * 0.05;
  const topSlope = 0.08 + (1 - wAmt) * 0.03;
  const botSlope = 0.07;

  const seamBias = 0.30 * c;
  const openSlopeMul = 1 - c * 0.92;
  const topCtrlLY = ly + (seamY - ly) * seamBias - baseTopRy * topSlope * openSlopeMul;
  const topCtrlRY = ryEnd + (seamY - ryEnd) * seamBias - baseTopRy * topSlope * openSlopeMul;
  const botCtrlLY = ly + (seamY - ly) * seamBias + baseBotRy * botSlope * openSlopeMul;
  const botCtrlRY = ryEnd + (seamY - ryEnd) * seamBias + baseBotRy * botSlope * openSlopeMul;

  return {
    op, c, effRx, apexX, lx, ly, rxEnd, ryEnd, spanL, spanR,
    topApexY, botApexY, seamY, topShoulder, botShoulder,
    topCtrlLY, topCtrlRY, botCtrlLY, botCtrlRY,
  };
}

function traceOrganicEyelid(ctx, cx, cy, rx, fullRy, waveAmp = 0, wavePhase = 0, gazeY = 0, gazeX = 0, wrath = 0, pleased = 0, open = 1) {
  const g = computeEyelidGeom(cx, cy, rx, fullRy, gazeY, gazeX, wrath, pleased, open);
  const wa = waveAmp * (0.35 + 0.65 * g.op);
  const wTopL = wa ? Math.sin(wavePhase) * wa : 0;
  const wTopR = wa ? Math.cos(wavePhase * 1.13 + 1.2) * wa : 0;
  const wBotR = wa ? Math.sin(wavePhase * 0.91 + 2.4) * wa : 0;
  const wBotL = wa ? Math.cos(wavePhase * 1.07 + 3.7) * wa : 0;

  ctx.beginPath();
  ctx.moveTo(g.lx, g.ly);
  ctx.bezierCurveTo(
    g.lx + g.spanL * 0.32, g.topCtrlLY + wTopL * 0.35,
    g.apexX - g.spanL * g.topShoulder, g.topApexY - wTopL * 0.5,
    g.apexX, g.topApexY
  );
  ctx.bezierCurveTo(
    g.apexX + g.spanR * g.topShoulder, g.topApexY + wTopR * 0.5,
    g.rxEnd - g.spanR * 0.32, g.topCtrlRY - wTopR * 0.35,
    g.rxEnd, g.ryEnd
  );
  ctx.bezierCurveTo(
    g.rxEnd - g.spanR * 0.32, g.botCtrlRY + wBotR * 0.35,
    g.apexX + g.spanR * g.botShoulder, g.botApexY - wBotR * 0.5,
    g.apexX, g.botApexY
  );
  ctx.bezierCurveTo(
    g.apexX - g.spanL * g.botShoulder, g.botApexY + wBotL * 0.5,
    g.lx + g.spanL * 0.32, g.botCtrlLY - wBotL * 0.35,
    g.lx, g.ly
  );
  ctx.closePath();
}

let hostEl = null;
let scene = null;
let animRaf = 0, resumeTimer = 0, resizeTimer = 0, lastTs = 0, active = false, isBossState = false;
let mouseBound = false;
let prevHadEclipse = false;
let pxX = 0, pxY = 0;

export function setAbyssParallax(x, y) {
  pxX = x || 0;
  pxY = y || 0;
}

// Точка на контуре S-образного века (100% синхронна с traceOrganicEyelid, учитывает 82/18 моргание!)
function sampleEyelidPoint(cx, cy, rx, fullRy, gazeY, gazeX, isUpper, t, wrath = 0, pleased = 0, open = 1) {
  const g = computeEyelidGeom(cx, cy, rx, fullRy, gazeY, gazeX, wrath, pleased, open);
  const shoulder = isUpper ? g.topShoulder : g.botShoulder;
  const apexY = isUpper ? g.topApexY : g.botApexY;
  const ctrlLY = isUpper ? g.topCtrlLY : g.botCtrlLY;
  const ctrlRY = isUpper ? g.topCtrlRY : g.botCtrlRY;

  let p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y, lt;
  if (t <= 0.5) {
    lt = t * 2;
    p0x = g.lx;                      p0y = g.ly;
    p1x = g.lx + g.spanL * 0.32;     p1y = ctrlLY;
    p2x = g.apexX - g.spanL * shoulder; p2y = apexY;
    p3x = g.apexX;                   p3y = apexY;
  } else {
    lt = (t - 0.5) * 2;
    p0x = g.apexX;                   p0y = apexY;
    p1x = g.apexX + g.spanR * shoulder; p1y = apexY;
    p2x = g.rxEnd - g.spanR * 0.32;  p2y = ctrlRY;
    p3x = g.rxEnd;                   p3y = g.ryEnd;
  }
  const u = 1 - lt;
  const x = u * u * u * p0x + 3 * u * u * lt * p1x + 3 * u * lt * lt * p2x + lt * lt * lt * p3x;
  const y = u * u * u * p0y + 3 * u * u * lt * p1y + 3 * u * lt * lt * p2y + lt * lt * lt * p3y;
  return [x, y];
}

// ============================================================================
// ПУЛ ФРАКТАЛЬНЫХ БАГРОВЫХ МОЛНИЙ (4Д) — 0 аллокаций в RAF, 3-проходный HDR
// Midpoint Displacement (5 уровней = 33 точки) + до 2 тонких ответвлений (9 точек)
// ============================================================================

const MAX_ARCS = 10;
const MAIN_PTS = 33;
const BRANCH_PTS = 9;

// Пул тонкой струи испаряющихся частиц с острых краёв фланговых крестов (0 аллокаций в RAF!)
const MAX_CROSS_SPARKS = 256;
const crossSparkPool = Array.from({ length: MAX_CROSS_SPARKS }, () => ({
  active: false,
  x: 0, y: 0,
  vx: 0, vy: 0,
  age: 0,
  dur: 1.4,
  size: 4,
  alpha: 0.7,
  phase: 0,
}));
let crossSparkEmitAcc = 0;
let crossSparkCursor = 0;

function spawnCrossTipSpark(L, boost = 0, preAgeFrac = 0) {
  const crosses = L.flankCrosses;
  if (!crosses || !crosses.length) return;
  let slot = null;
  for (let i = 0; i < MAX_CROSS_SPARKS; i++) {
    if (!crossSparkPool[i].active) { slot = crossSparkPool[i]; break; }
  }
  if (!slot) return;

  // Равномерный обход всех концов крестов по очереди -> без случайных «дыр» и пробелов в струе!
  const totalTips = crosses.length * 3;
  const idx = (crossSparkCursor++) % totalTips;
  const cr = crosses[Math.floor(idx / 3)];
  const tipKind = idx % 3; // 0 = верхний шпиль, 1 = левый край, 2 = правый край
  const { U } = L;
  const tilt = cr.tilt || 0;
  const ct = Math.cos(tilt), st = Math.sin(tilt);

  let lx, ly, dx, dy;
  if (tipKind === 0) {
    lx = 0; ly = -cr.h;
    dx = 0; dy = -1;
  } else if (tipKind === 1) {
    lx = -cr.armW; ly = -cr.h * (1 - cr.armY);
    dx = -1; dy = 0;
  } else {
    lx = cr.armW; ly = -cr.h * (1 - cr.armY);
    dx = 1; dy = 0;
  }

  // Поворачиваем локальную точку и вектор вылета по наклону креста
  const wx = cr.x + lx * ct - ly * st;
  const wy = cr.baseY + lx * st + ly * ct;
  const dirX = dx * ct - dy * st;
  const dirY = dx * st + dy * ct;
  const perpX = -dirY, perpY = dirX;

  // Ультра-узкий ровный коридор (±0.11*U) и почти нулевой угол -> частицы идут строго ровной полоской!
  const spread = (Math.random() - 0.5) * 0.22 * U;
  const speed = (10 + Math.random() * 8) * U * (0.82 + cr.coreW / (5.5 * U) * 0.25) * (1 + boost * 0.30);
  const fan = (Math.random() - 0.5) * 0.010;
  const cf = Math.cos(fan), sf = Math.sin(fan);

  slot.active = true;
  slot.x = wx + perpX * spread;
  slot.y = wy + perpY * spread;
  slot.vx = (dirX * cf - dirY * sf) * speed;
  slot.vy = (dirX * sf + dirY * cf) * speed;
  slot.dur = 1.85 + Math.random() * 0.95;
  slot.age = preAgeFrac > 0 ? slot.dur * preAgeFrac : 0;
  slot.size = (1.6 + Math.random() * 1.2) * U * (0.82 + cr.coreW / (5.5 * U) * 0.26);
  slot.alpha = (0.62 + Math.random() * 0.28) * cr.alpha;
  slot.phase = Math.random() * Math.PI * 2;

  // Если засеваем стартовые частицы при монтировании — сразу сдвигаем строго вдоль прямой оси
  if (preAgeFrac > 0) {
    const tSim = slot.age;
    slot.x += slot.vx * tSim * 0.78;
    slot.y += slot.vy * tSim * 0.78;
  }
}

function seedCrossTipSparks(L) {
  for (let i = 0; i < MAX_CROSS_SPARKS; i++) crossSparkPool[i].active = false;
  if (isLowFx()) return;
  for (let i = 0; i < 140; i++) {
    spawnCrossTipSpark(L, 0, Math.random() * 0.92);
  }
}

function stepCrossTipSparks(dt, L, boost) {
  if (!L || isLowFx()) return;
  const rate = 74 + boost * 32;
  crossSparkEmitAcc += dt * rate;
  while (crossSparkEmitAcc >= 1) {
    crossSparkEmitAcc -= 1;
    spawnCrossTipSpark(L, boost, 0);
  }

  const drag = Math.exp(-dt * 0.52);
  for (let i = 0; i < MAX_CROSS_SPARKS; i++) {
    const p = crossSparkPool[i];
    if (!p.active) continue;
    p.age += dt;
    if (p.age >= p.dur) {
      p.active = false;
      continue;
    }
    p.vx *= drag;
    p.vy *= drag;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

// ============================================================================
// АПОКАЛИПТИЧЕСКАЯ ПОГОДА БЕЗДНЫ (#1 кровавый ливень + круги на воде,
// #2 наплывы Затмения, #4 тёмные испарения над морем, #6 зарницы в тучах)
// 100% безаллокационные пулы + предрендеренные спрайты (< 0.08 мс/кадр!)
// ============================================================================

const apocState = {
  eclipse: 0.24,        // #2 текущий уровень наплыва Затмения (0.06..0.72)
  eclipsePhase: 0.9,    // медленный цикл ~58с
  flashX: 0.18,         // #6 позиция глухой зарницы внутри туч
  flashY: 0.24,
  flashT: 0,            // 0..1 убывающий таймер зарницы
  flashDur: 0.52,       // длительность текущей зарницы (с)
  flashSize: 0.35,      // масштаб зарницы: 0.18..0.32 дальняя малая, 0.38..0.58 средняя, 0.85..1.20 на всё небо
  flashAmp: 0.9,        // амплитуда яркости текущей зарницы
  flashDouble: false,
  flashTriple: false,
  flashNext: 7.5,       // секунд до следующей зарницы
  devFlashActive: false,
};

function isAbyssWeatherOn() {
  if (isLowFx()) return false;
  try { return !!getPrefs().showWeather; } catch (e) { return true; }
}

function stepApocalypticWeather(dt, L, boss) {
  if (!L) return;
  const on = isAbyssWeatherOn();
  const pr = getPrefs();
  const devEclipse = on && !!pr.devAbyssEclipse;
  const devFlash = on && !!pr.devAbyssFlash;

  // #2 Наплывы Затмения: медленный свинцовый цикл мрака (~58с), чуть глубже на боссе; devAbyssEclipse фиксирует пик сразу!
  apocState.eclipsePhase += dt * 0.108;
  const rawEcl = 0.5 + 0.5 * Math.sin(apocState.eclipsePhase);
  const eclTarget = !on ? 0 : (devEclipse ? 0.72 : (0.08 + rawEcl * rawEcl * 0.54 + (boss ? 0.12 : 0)));
  const eclRate = devEclipse || Math.abs(eclTarget - apocState.eclipse) > 0.18 ? 2.8 : 0.45;
  apocState.eclipse += (eclTarget - apocState.eclipse) * (1 - Math.exp(-dt * eclRate));

  // #6 Разнообразные кровавые зарницы в тучах: от далёких малых до массивных на всё небо!
  if (apocState.flashT > 0) {
    apocState.flashT = Math.max(0, apocState.flashT - dt / Math.max(0.25, apocState.flashDur));
  }
  if (devFlash && !apocState.devFlashActive) {
    apocState.flashNext = Math.min(apocState.flashNext, 0.12);
  }
  apocState.devFlashActive = devFlash;
  if (on) {
    const flashStep = devFlash ? dt : dt * (1 + apocState.eclipse * 0.48);
    apocState.flashNext -= flashStep;
    if (apocState.flashNext <= 0) {
      apocState.flashNext = devFlash ? (2.1 + Math.random() * 1.2) : (9.5 + Math.random() * 14.0);
      const roll = Math.random();
      let pan = 0;
      let rumbleVol = 0.68;
      let rumbleBig = 0.4;
      if (roll < 0.42) {
        // Далёкая малая зарница глубоко в боковых тучах
        const rightSide = Math.random() < 0.5;
        apocState.flashX = rightSide ? (0.74 + Math.random() * 0.22) : (0.04 + Math.random() * 0.22);
        apocState.flashY = 0.18 + Math.random() * 0.24;
        apocState.flashSize = 0.18 + Math.random() * 0.14;
        apocState.flashAmp = 0.58 + Math.random() * 0.24;
        apocState.flashDur = 0.34 + Math.random() * 0.15;
        apocState.flashDouble = Math.random() < 0.35;
        apocState.flashTriple = false;
        pan = rightSide ? 0.65 : -0.65;
        rumbleVol = 0.48 + Math.random() * 0.16;
        rumbleBig = 0.0;
      } else if (roll < 0.75) {
        // Средняя грозовая зарница в облачной гряде
        const rightSide = Math.random() < 0.5;
        apocState.flashX = rightSide ? (0.58 + Math.random() * 0.30) : (0.12 + Math.random() * 0.30);
        apocState.flashY = 0.09 + Math.random() * 0.24;
        apocState.flashSize = 0.38 + Math.random() * 0.22;
        apocState.flashAmp = 0.86 + Math.random() * 0.24;
        apocState.flashDur = 0.48 + Math.random() * 0.18;
        apocState.flashDouble = Math.random() < 0.62;
        apocState.flashTriple = false;
        pan = rightSide ? 0.42 : -0.42;
        rumbleVol = 0.72 + Math.random() * 0.18;
        rumbleBig = 0.48;
      } else {
        // Массивная зарница на всё небо — озаряет весь облачный свод и передние тучи!
        apocState.flashX = 0.22 + Math.random() * 0.56;
        apocState.flashY = 0.06 + Math.random() * 0.20;
        apocState.flashSize = 0.86 + Math.random() * 0.34;
        apocState.flashAmp = 1.08 + Math.random() * 0.22;
        apocState.flashDur = 0.64 + Math.random() * 0.24;
        apocState.flashDouble = true;
        apocState.flashTriple = Math.random() < 0.48;
        pan = (apocState.flashX - 0.5) * 0.55;
        rumbleVol = 0.94 + Math.random() * 0.16;
        rumbleBig = 1.0;
      }
      apocState.flashT = 1.0;
      playAbyssSfx('rumble', { v: Math.min(1.15, rumbleVol + apocState.eclipse * 0.15), pan, big: rumbleBig });
    }
  }
}

const arcPool = Array.from({ length: MAX_ARCS }, () => ({
  active: false,
  age: 0,
  dur: 0.24,
  rejagAt: 0,
  kind: 'lid', // 'lid' | 'cross' | 'beam'
  isUpper: true,
  t0: 0.2,
  t1: 0.8,
  x0: 0, y0: 0,
  x1: 0, y1: 0,
  jitter: 18,
  width: 1.0,
  intensity: 1.0,
  mx: new Float32Array(MAIN_PTS),
  my: new Float32Array(MAIN_PTS),
  bCount: 0,
  bx: [new Float32Array(BRANCH_PTS), new Float32Array(BRANCH_PTS)],
  by: [new Float32Array(BRANCH_PTS), new Float32Array(BRANCH_PTS)],
}));

function buildFractalPath(xs, ys, count, x0, y0, x1, y1, jitter, curveOut = 0) {
  xs[0] = x0; ys[0] = y0;
  xs[count - 1] = x1; ys[count - 1] = y1;
  let step = count - 1;
  let amp = jitter;
  while (step > 1) {
    const half = step >> 1;
    for (let i = 0; i < count - 1; i += step) {
      const i0 = i, i1 = i + step, im = i + half;
      const ax = xs[i0], ay = ys[i0];
      const bx = xs[i1], by = ys[i1];
      const dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const t = im / (count - 1);
      const env = Math.sin(t * Math.PI);
      const disp = ((Math.random() + Math.random() - 1.0) * amp + curveOut * (step === count - 1 ? 1 : 0)) * env;
      xs[im] = (ax + bx) * 0.5 + nx * disp;
      ys[im] = (ay + by) * 0.5 + ny * disp;
    }
    step = half;
    amp *= 0.53;
  }
}

const lidNoiseBuf = new Float32Array(MAIN_PTS);

function buildFractalNoise1D(buf, count, amp) {
  buf[0] = 0;
  buf[count - 1] = 0;
  let step = count - 1;
  let curAmp = amp;
  while (step > 1) {
    const half = step >> 1;
    for (let i = 0; i < count - 1; i += step) {
      const im = i + half;
      const t = im / (count - 1);
      buf[im] = (buf[i] + buf[i + step]) * 0.5 + (Math.random() + Math.random() - 1.0) * curAmp * Math.sin(t * Math.PI);
    }
    step = half;
    curAmp *= 0.54;
  }
}

function regenerateArcGeometry(arc, L, st, cx, cy, ry, lidGazeY, lidGazeX, effWrath, effPleased) {
  const { U } = L;
  let x0 = arc.x0, y0 = arc.y0, x1 = arc.x1, y1 = arc.y1;

  if (arc.kind === 'lid') {
    // Дуга строго стелется ВДОЛЬ внешней кромки S-века (никогда не режет хордой зрачок!)
    buildFractalNoise1D(lidNoiseBuf, MAIN_PTS, arc.jitter * 0.95);
    const outDir = arc.isUpper ? -1 : 1;
    for (let i = 0; i < MAIN_PTS; i++) {
      const f = i / (MAIN_PTS - 1);
      const t = arc.t0 + (arc.t1 - arc.t0) * f;
      const p = sampleEyelidPoint(cx, cy, L.eyeRx, ry, lidGazeY, lidGazeX, arc.isUpper, t, effWrath, effPleased, st.open);
      const pA = sampleEyelidPoint(cx, cy, L.eyeRx, ry, lidGazeY, lidGazeX, arc.isUpper, Math.max(0.01, t - 0.012), effWrath, effPleased, st.open);
      const pB = sampleEyelidPoint(cx, cy, L.eyeRx, ry, lidGazeY, lidGazeX, arc.isUpper, Math.min(0.99, t + 0.012), effWrath, effPleased, st.open);
      const tx = pB[0] - pA[0], ty = pB[1] - pA[1];
      const tl = Math.hypot(tx, ty) || 1;
      // Внешняя нормаль к S-кривой века
      const nx = (-ty / tl) * outDir;
      const ny = (tx / tl) * outDir;
      // Сдвиг наружу (4..20 px) + фрактальное смещение преимущественно наружу -> обнимает горящее веко!
      const lift = (4.5 + Math.sin(f * Math.PI) * 10.5) * U + Math.abs(lidNoiseBuf[i]) * 0.72 + lidNoiseBuf[i] * 0.35;
      arc.mx[i] = p[0] + nx * lift;
      arc.my[i] = p[1] + ny * lift;
    }
    x0 = arc.mx[0]; y0 = arc.my[0];
    x1 = arc.mx[MAIN_PTS - 1]; y1 = arc.my[MAIN_PTS - 1];
  } else {
    // Разряд 'lash': бьёт прямо ОТ горящей кромки Ока наружу в грозовое небо!
    const p = sampleEyelidPoint(cx, cy, L.eyeRx, ry, lidGazeY, lidGazeX, arc.isUpper, arc.t0, effWrath, effPleased, st.open);
    const pA = sampleEyelidPoint(cx, cy, L.eyeRx, ry, lidGazeY, lidGazeX, arc.isUpper, Math.max(0.01, arc.t0 - 0.015), effWrath, effPleased, st.open);
    const pB = sampleEyelidPoint(cx, cy, L.eyeRx, ry, lidGazeY, lidGazeX, arc.isUpper, Math.min(0.99, arc.t0 + 0.015), effWrath, effPleased, st.open);
    const tx = pB[0] - pA[0], ty = pB[1] - pA[1];
    const tl = Math.hypot(tx, ty) || 1;
    const outDir = arc.isUpper ? -1 : 1;
    const outAng = Math.atan2((tx / tl) * outDir, (-ty / tl) * outDir) + arc.t1; // arc.t1 хранит угол веера
    x0 = p[0];
    y0 = p[1];
    // arc.x1 хранит длину выброса молнии
    x1 = x0 + Math.cos(outAng) * arc.x1;
    y1 = y0 + Math.sin(outAng) * arc.x1;
    buildFractalPath(arc.mx, arc.my, MAIN_PTS, x0, y0, x1, y1, arc.jitter, 0);
  }

  // До 2 деликатных вторичных ответвлений, отходящих наружу под острым углом
  const dx = x1 - x0, dy = y1 - y0;
  const totalLen = Math.hypot(dx, dy) || 1;
  arc.bCount = totalLen > 52 * U ? (Math.random() < 0.7 ? 2 : 1) : 1;
  for (let b = 0; b < arc.bCount; b++) {
    const idx = Math.floor(MAIN_PTS * (0.26 + b * 0.32 + Math.random() * 0.14));
    const sx = arc.mx[idx], sy = arc.my[idx];
    const segAng = Math.atan2(arc.my[Math.min(MAIN_PTS - 1, idx + 2)] - arc.my[Math.max(0, idx - 2)], arc.mx[Math.min(MAIN_PTS - 1, idx + 2)] - arc.mx[Math.max(0, idx - 2)]);
    let bAng;
    if (arc.kind === 'lid') {
      // Ответвления на веках ВСЕГДА уходят наружу в небо, а не внутрь глаза!
      const outSign = arc.isUpper ? -1 : 1;
      bAng = segAng + outSign * (0.42 + Math.random() * 0.48);
    } else {
      const side = (b % 2 === 0 ? 1 : -1) * (Math.random() < 0.5 ? 1 : -1);
      bAng = segAng + side * (0.38 + Math.random() * 0.52);
    }
    const bLen = totalLen * (0.20 + Math.random() * 0.22);
    const ex = sx + Math.cos(bAng) * bLen;
    const ey = sy + Math.sin(bAng) * bLen;
    buildFractalPath(arc.bx[b], arc.by[b], BRANCH_PTS, sx, sy, ex, ey, arc.jitter * 0.42, 0);
  }
}

function allocArc() {
  for (let i = 0; i < MAX_ARCS; i++) {
    if (!arcPool[i].active) return arcPool[i];
  }
  // Если пул полон — перезаписываем самую старую дугу (без аллокаций!)
  let oldest = arcPool[0];
  for (let i = 1; i < MAX_ARCS; i++) {
    if (arcPool[i].age / arcPool[i].dur > oldest.age / oldest.dur) oldest = arcPool[i];
  }
  return oldest;
}

function spawnLidArc(isUpper, intensity = 1.0, dur = 0.26) {
  if (!scene) return;
  const { U } = scene.L;
  const arc = allocArc();
  arc.active = true;
  arc.age = 0;
  arc.dur = dur * (0.85 + Math.random() * 0.35);
  arc.rejagAt = 0.055 + Math.random() * 0.035;
  arc.kind = 'lid';
  arc.isUpper = isUpper;
  const span = 0.24 + Math.random() * 0.42;
  const start = 0.08 + Math.random() * Math.max(0.05, 0.84 - span);
  arc.t0 = start;
  arc.t1 = Math.min(0.94, start + span);
  arc.jitter = (13 + Math.random() * 14) * U;
  arc.width = (0.9 + Math.random() * 0.4) * U;
  arc.intensity = intensity;
  arc.mx[0] = -9999; // пометка для немедленной генерации в следующем кадре
}

// Выброс фрактальной багровой молнии НАРУЖУ прямо от горящей кромки Ока в небо
function spawnEyeLashArc(intensity = 1.0, dur = 0.28, sideHint = 0) {
  if (!scene) return;
  const { U } = scene.L;
  const arc = allocArc();
  arc.active = true;
  arc.age = 0;
  arc.dur = dur * (0.85 + Math.random() * 0.35);
  arc.rejagAt = 0.055 + Math.random() * 0.035;
  arc.kind = 'lash';
  arc.isUpper = Math.random() < 0.54;
  // sideHint: -1 (левая половина Ока), +1 (правая), 0 (любая точка по дуге века)
  if (sideHint < 0) arc.t0 = 0.06 + Math.random() * 0.34;
  else if (sideHint > 0) arc.t0 = 0.60 + Math.random() * 0.34;
  else arc.t0 = 0.07 + Math.random() * 0.86;
  // Умеренное отклонение веера от внешней нормали (всегда наружу от Ока!)
  arc.t1 = (Math.random() - 0.5) * 0.68;
  // Длина разряда в небо вокруг Ока
  arc.x1 = (115 + Math.random() * 145) * U;
  arc.jitter = (22 + Math.random() * 20) * U;
  arc.width = (0.95 + Math.random() * 0.42) * U;
  arc.intensity = intensity;
  arc.mx[0] = -9999;
}

function strokePoly(ctx, xs, ys, startIdx, endIdx) {
  ctx.beginPath();
  ctx.moveTo(xs[startIdx], ys[startIdx]);
  for (let i = startIdx + 1; i <= endIdx; i++) ctx.lineTo(xs[i], ys[i]);
  ctx.stroke();
}

// 3-проходный аддитивный HDR-рендер плазменной дуги с плавно сужающимися в 0 концами
function drawHDRPlasmaArc(ctx, arc, U) {
  const k = arc.age / arc.dur;
  if (k >= 1) return;
  // Мгновенное зажигание + органичное мерцающее угасание
  const fade = k < 0.14 ? k / 0.14 : Math.pow(1 - (k - 0.14) / 0.86, 1.45);
  const flicker = 0.82 + 0.18 * Math.sin(arc.age * 78.0 + arc.t0 * 19.0);
  const a = Math.min(1.15, fade * flicker * arc.intensity);
  if (a < 0.02) return;

  const w = arc.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Широкое мягкое атмосферное багровое свечение (подсвечивает облака и веки!)
  ctx.strokeStyle = `rgba(212, 22, 16, ${(0.16 * a).toFixed(3)})`;
  ctx.lineWidth = Math.max(6, 11.5 * w);
  strokePoly(ctx, arc.mx, arc.my, 0, MAIN_PTS - 1);

  // 2. Огненно-алая плазменная оболочка
  ctx.strokeStyle = `rgba(255, 68, 36, ${(0.56 * a).toFixed(3)})`;
  ctx.lineWidth = Math.max(2.2, 4.0 * w);
  strokePoly(ctx, arc.mx, arc.my, 0, MAIN_PTS - 1);

  // 3. Раскалённое бело-персиковое ядро: для 'lash' мощный корень у Ока и тающий кончик в небе, для 'lid' сужается к обоим концам!
  const tipA = arc.kind === 'lash' ? 0 : Math.floor(MAIN_PTS * 0.16);
  const tipB = arc.kind === 'lash' ? Math.floor(MAIN_PTS * 0.72) : Math.floor(MAIN_PTS * 0.84);
  ctx.strokeStyle = `rgba(255, 244, 228, ${(0.95 * a).toFixed(3)})`;
  ctx.lineWidth = Math.max(1.0, 1.45 * w);
  strokePoly(ctx, arc.mx, arc.my, tipA, tipB);

  ctx.strokeStyle = `rgba(255, 224, 198, ${(0.55 * a).toFixed(3)})`;
  ctx.lineWidth = Math.max(0.55, 0.70 * w);
  if (tipA > 0) strokePoly(ctx, arc.mx, arc.my, 0, tipA);
  strokePoly(ctx, arc.mx, arc.my, tipB, MAIN_PTS - 1);

  // Вторичные тонкие ответвления (35% ширины, плавно тают к кончикам)
  for (let b = 0; b < arc.bCount; b++) {
    const bxs = arc.bx[b], bys = arc.by[b];
    ctx.strokeStyle = `rgba(225, 34, 24, ${(0.12 * a).toFixed(3)})`;
    ctx.lineWidth = Math.max(3.5, 5.2 * w);
    strokePoly(ctx, bxs, bys, 0, BRANCH_PTS - 1);

    ctx.strokeStyle = `rgba(255, 92, 54, ${(0.42 * a).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.1, 1.7 * w);
    strokePoly(ctx, bxs, bys, 0, BRANCH_PTS - 1);

    ctx.strokeStyle = `rgba(255, 236, 218, ${(0.68 * a).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.5, 0.65 * w);
    strokePoly(ctx, bxs, bys, 0, Math.floor(BRANCH_PTS * 0.68));
  }
}

const eyeState = {
  tx: 0, ty: 0,
  gx: 0, gy: 0,
  vx: 0, vy: 0,       // сглаженная скорость движения взгляда
  focus: 0,           // импульс фокусировки зрачка при переводе взгляда
  blinkPupil: 0,      // реакция зрачка на моргание (< 0 расширение в темноте, > 0 хищное сужение при открытии!)
  blinkRollY: 0,      // феномен Белла: лёгкий уход глаза вверх при смыкании век
  open: 1,
  blinkPhase: 0,      // 0 = открыт, 1 = смыкание, 2 = пауза закрытым, 3 = раскрытие
  blinkT: 0,
  blinkNext: 7.5,
  blinkKind: 'normal', // 'normal' | 'lazy' | 'quick' | 'awaken'
  blinkTargetClose: 1.0,
  blinkDurMul: 1.0,
  openGlint: 0,       // 0..1 мягкий всплеск света в центре шва в момент «отлипания» век
  saccadeCd: 0,       // кулдаун саккадного моргания при резком переводе взгляда
  doubleBlink: false,
  awakenOnOpen: false, // 6Б: тяжёлое моргание пробуждения босса -> Impact-Frame на открытии!
  time: 2.4,

  // ---- Модель эмоций и VFX (1А, 2А, 3А/3Б, 4А/4В/4Д, 5Б, 6А/6Б/6В) ----
  wrathStageTarget: 0, // 0..1 от kill-dots (0-3 -> 0, 4-6 -> 0.33, 7-9 -> 0.66, босс -> 1)
  wrathStage: 0,       // плавная базовая стадия гнева
  wrathSpike: 0,       // 0..1 мгновенный всплеск аниме-гнева (килл / 4-5 кликов)
  wrathHold: 0,        // время удержания пика перед спадом (сек)
  impactT: 0,          // 0..1 убывающий таймер Impact-Frame (0.22с)
  lastImpactMs: 0,     // антиспам кулдаун Impact-Frame (>= 1350мс, WCAG 2.3.1!)
  shockT: 0,           // 0..1 бегущая волна преломления по радужке (0 = неактивна)
  waterShockT: 0,      // 0..1 бегущая волна ряби по 80 полосам моря (5Б)
  pleased: 0,          // 0..1 злорадное расширение зрачка при уроне/смерти героя (6В)
  hitRipple: 0,        // 0..1 деликатный импульс кристаллов радужки на обычный удар (2А)
  beamSurge: 0,        // 0..1 всплеск вертикального столба света (крит / килл / босс)
  summonPulse: 0,      // 0..1 волна призыва, стекающая по столбу в Готическую Арку (6А)
  summonLook: 0,       // 0..1 короткий взгляд вниз в Арку при спавне моба (6А)
  crossSurge: 0,       // 0..1 синхронное разгорание 5 крестов Евангелиона (5Б)
  pokeCount: 0,        // счётчик кликов по Глазу (1А)
  pokeWindow: 0,       // окно серии кликов (2.2с)
  pokeSquint: 0,       // возмущённый прищур от клика по Глазу
  pokeCooldown: 0,     // кулдаун после вспышки Гнева Ока
  trauma: 0,           // 0..1 тряска сцены (trauma^2 на сумме синусов, только 1А и 6Б)
  ambientArcTimer: 2.2, // таймер редких фоновых дуг на высоких стадиях гнева
};

function prefersReduced() {
  return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function isLowFx() {
  const cl = document.body && document.body.classList;
  return !!(prefersReduced() || (cl && cl.contains('low-fx')));
}

function isReducedOrPaused() {
  if (document.hidden || prefersReduced()) return true;
  const cl = document.body && document.body.classList;
  if (cl && (cl.contains('low-fx') || cl.contains('scene-covered'))) return true;
  return false;
}

function triggerImpactFrame(force = false, intensity = 1.0) {
  const now = performance.now();
  // Жёсткий антиспам Impact-Frame (>= 1350мс) даже при 5 киллах в секунду в лейт-гейме!
  if (!force && now - eyeState.lastImpactMs < 1350) return false;
  eyeState.lastImpactMs = now;
  if (isLowFx()) {
    // Без вспышек и тряски под reduced-motion / low-fx — только мягкое усиление свечения
    eyeState.crossSurge = Math.max(eyeState.crossSurge, 0.45 * intensity);
    return false;
  }
  eyeState.impactT = Math.min(1, 0.85 + 0.15 * intensity);
  eyeState.shockT = 0.001;
  eyeState.waterShockT = 0.001;
  return true;
}

function triggerEyePoke(clientX, clientY) {
  if (!active || !hostEl) return;
  const rect = hostEl.getBoundingClientRect();
  const eyeScreenX = rect.left + rect.width * 0.5;
  const eyeScreenY = rect.top + rect.height * 0.228;
  const zDepth = Math.max(260, Math.min(rect.width, rect.height) * 0.44);
  const dx = clientX - eyeScreenX;
  const dy = clientY - eyeScreenY;
  const len = Math.hypot(dx, dy, zDepth) || 1;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const snapX = clamp((dx / len) * 1.18, -1, 1);
  const snapY = clamp((dy / len) * 1.18, -1, 1);

  // Резкий поворот взгляда на точку клика (1А)
  eyeState.tx = snapX;
  eyeState.ty = snapY;
  eyeState.gx += (snapX - eyeState.gx) * 0.55;
  eyeState.gy += (snapY - eyeState.gy) * 0.55;
  eyeState.focus = Math.min(1, eyeState.focus + 0.65);
  eyeState.pokeSquint = Math.min(1, eyeState.pokeSquint + 0.72);
  eyeState.pleased *= 0.25;

  if (eyeState.pokeCooldown > 0) {
    playAbyssSfx('poke', { v: 0.7 });
    return;
  }

  eyeState.pokeCount = eyeState.pokeWindow > 0 ? eyeState.pokeCount + 1 : 1;
  eyeState.pokeWindow = 2.25;

  if (eyeState.pokeCount >= 4) {
    // 4-5 быстрых кликов -> ГНЕВ ОКА (1А): микро-зрачок + разряды + ударная волна + мягкая тряска!
    eyeState.pokeCount = 0;
    eyeState.pokeWindow = 0;
    eyeState.pokeCooldown = 2.6;
    eyeState.wrathSpike = 1.0;
    eyeState.wrathHold = 0.55;
    eyeState.beamSurge = 1.0;
    eyeState.crossSurge = 1.0;
    eyeState.trauma = isLowFx() ? 0 : Math.max(eyeState.trauma, 0.72);
    triggerImpactFrame(false, 0.95);
    spawnLidArc(true, 1.05, 0.30);
    spawnLidArc(false, 0.95, 0.28);
    spawnEyeLashArc(1.0, 0.30, -1);
    spawnEyeLashArc(1.0, 0.28, 1);
    playAbyssSfx('wrath', { v: 1.0 });
  } else {
    // 1-3 клика: возмущённый прищур, короткий импульс и тонкая искра по веку на 3-м клике
    eyeState.hitRipple = Math.min(1, eyeState.hitRipple + 0.55);
    eyeState.wrathSpike = Math.max(eyeState.wrathSpike, 0.16 * eyeState.pokeCount);
    eyeState.beamSurge = Math.max(eyeState.beamSurge, 0.28);
    if (eyeState.pokeCount >= 3) spawnLidArc(true, 0.65, 0.20);
    playAbyssSfx('poke', { v: 0.85, p: 1 - eyeState.pokeCount * 0.04 });
  }
}

function bindEventsOnce() {
  if (mouseBound) return;
  mouseBound = true;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  window.addEventListener('pointermove', (e) => {
    if (!active) return;
    // Вычисляем истинный 3D-вектор взгляда ОТ реального центра Ока на экране К курсору!
    const rect = hostEl ? hostEl.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth || 1920, height: window.innerHeight || 1080 };
    const eyeScreenX = rect.left + rect.width * 0.5;
    const eyeScreenY = rect.top + rect.height * 0.228;
    const dx = e.clientX - eyeScreenX;
    const dy = e.clientY - eyeScreenY;
    // Виртуальная глубина Z перед глазом: проецируем луч (dx, dy, Z) на 3D-сферу глазного яблока
    const zDepth = Math.max(260, Math.min(rect.width, rect.height) * 0.44);
    const len = Math.hypot(dx, dy, zDepth) || 1;
    eyeState.tx = clamp((dx / len) * 1.18, -1, 1);
    eyeState.ty = clamp((dy / len) * 1.18, -1, 1);
  }, { passive: true });
  // 1А: неблокирующий клик по самому Оку (пропускает клики по врагу, кнопкам и всем панелям HUD!)
  window.addEventListener('pointerdown', (e) => {
    if (!active || e.button !== 0 || !hostEl || !scene) return;
    const t = e.target;
    if (t && t.closest && t.closest('button, a, input, select, textarea, label, #enemy, .modal, .panel, #topbar, #ab-bar, #side, #shop, .toast, #log-panel, .tab-bar, .drop-card')) {
      return;
    }
    const rect = hostEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const eyeScreenX = rect.left + rect.width * 0.5;
    const eyeScreenY = rect.top + rect.height * 0.228;
    const screenRy = Math.min(rect.height * 0.156, rect.width * 0.122) * 1.15;
    const screenRx = screenRy * 2.35;
    const nx = (e.clientX - eyeScreenX) / Math.max(40, screenRx);
    const ny = (e.clientY - eyeScreenY) / Math.max(24, screenRy);
    if (nx * nx + ny * ny <= 1.0) {
      triggerEyePoke(e.clientX, e.clientY);
    }
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => {
    eyeState.tx = 0;
    eyeState.ty = 0;
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden && animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
      lastTs = 0;
    } else if (!document.hidden && !animRaf && !isReducedOrPaused()) {
      lastTs = performance.now();
      animRaf = requestAnimationFrame(tickAbyss);
    }
  });
  window.addEventListener('resize', () => {
    if (!active || !hostEl || !hostEl.isConnected || !scene) return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resizeTimer = 0;
      if (!active || !hostEl || !hostEl.isConnected || !scene) return;
      const nextL = computeLayout(hostEl);
      if (Math.abs(nextL.W - scene.L.W) < 24 && Math.abs(nextL.H - scene.L.H) < 24) return;
      rebuildSceneBuffers(nextL);
      renderEyeFrame(scene, eyeState, isBossState);
      renderWaterFrame(scene, eyeState, isBossState);
    }, 200);
  }, { passive: true });
}

// Итоговая сила гнева Ока — строго временная вспышка (килл / клики / пробуждение), быстро успокаивается!
function getEffectiveWrath(st) {
  const combined = Math.min(1, st.wrathSpike * 0.96 + st.impactT * 0.48);
  return Math.max(0, combined * (1 - st.pleased * 0.85));
}

// Сумма синусов для плавной тряски trauma^2 (без резкого рандомного дребезга!)
function getShakeOffset(st, U) {
  if (st.trauma <= 0.002 || isLowFx()) return [0, 0];
  const amp = st.trauma * st.trauma * 5.2 * U;
  const sx = (Math.sin(st.time * 41.0) * 0.58 + Math.sin(st.time * 67.0 + 1.3) * 0.42) * amp;
  const sy = (Math.cos(st.time * 49.0 + 0.7) * 0.58 + Math.cos(st.time * 79.0 + 2.1) * 0.42) * amp * 0.78;
  return [sx, sy];
}

function renderEyeFrame(sc, st, boss) {
  const { L, sprites, eyeCtx: ctx } = sc;
  const { eyeCx, eyeCy, eyeRx: rx, eyeRy, horY, U } = L;

  const effWrath = getEffectiveWrath(st, boss);
  const lidWrath = Math.min(1, effWrath * 0.85 + st.pokeSquint * 0.45);
  const [shakeX, shakeY] = getShakeOffset(st, U);

  // Сам глаз чуть-чуть и тяжело смещается вслед за взглядом + едва заметное космическое «дыхание» в небе
  const cx = eyeCx + st.gx * 16 * U + shakeX;
  const cy = eyeCy + st.gy * 11 * U + Math.sin(st.time * 0.48) * 3.5 * U + shakeY;
  const ry = Math.max(2.5 * U, eyeRy * st.open);
  const pulse = 0.92 + 0.08 * Math.sin(st.time * 1.4) + (boss ? 0.14 : 0) + st.wrathStage * 0.10 + effWrath * 0.22 + st.impactT * 0.45;

  // Естественный импульс зарницы (одиночный, двойной или тройной для массивных штормовых всполохов)
  let flashPower = 0;
  if (apocState.flashT > 0.004) {
    const ft = 1 - apocState.flashT;
    if (apocState.flashTriple) {
      flashPower = ft < 0.16 ? Math.sin((ft / 0.16) * Math.PI) * 0.85
        : ft < 0.28 ? 0.18
        : ft < 0.48 ? Math.sin(((ft - 0.28) / 0.20) * Math.PI) * 1.0
        : ft < 0.58 ? 0.22
        : Math.pow(1 - (ft - 0.58) / 0.42, 1.55) * 0.76;
    } else if (apocState.flashDouble) {
      flashPower = ft < 0.25 ? Math.sin((ft / 0.25) * Math.PI) * 0.95
        : ft < 0.45 ? 0.15
        : Math.pow(1 - (ft - 0.45) / 0.55, 1.5) * 0.78;
    } else {
      flashPower = Math.pow(apocState.flashT, 1.45);
    }
    flashPower *= apocState.flashAmp;
  }

  // 0a. ЖИВОЕ ГРОЗОВОЕ НЕБО ПОЗАДИ ОКА (WebGL FBM облака + наплывы Затмения #2 + зарницы в тучах #6!)
  if (sc.glClouds && sc.skyCtx) {
    sc.glClouds.renderBack(
      st.time,
      horY / L.H,
      cx / L.W,
      cy / L.H,
      rx / L.W,
      eyeRy / L.H,
      st.gx,
      st.gy,
      effWrath,
      st.impactT,
      st.open,
      apocState.eclipse,
      apocState.flashX,
      apocState.flashY,
      flashPower,
      apocState.flashSize
    );
    sc.skyCtx.drawImage(sc.glClouds.canvas, 0, 0, sc.skyCv.width, sc.skyCv.height);
  }

  const hasEclipse = st.impactT > 0.004;
  if (sc.glClouds || hasEclipse || prevHadEclipse) {
    ctx.clearRect(0, 0, L.W, Math.min(L.H, Math.ceil(horY + 34 * U)));
    prevHadEclipse = hasEclipse;
  } else {
    const clearX = Math.max(0, Math.floor(eyeCx - rx * 2.2));
    const clearY = Math.max(0, Math.floor(eyeCy - eyeRy * 2.4));
    const clearW = Math.min(L.W - clearX, Math.ceil(rx * 4.4));
    const clearH = Math.min(L.H - clearY, Math.ceil(horY - clearY + 34 * U));
    ctx.clearRect(clearX, clearY, clearW, clearH);
  }

  // 0b. 4В — АНИМЕ IMPACT-FRAME (дополнительное затмение дальних гор и дальних крестов под Оком!)
  if (hasEclipse) {
    const eclAlpha = Math.pow(st.impactT, 0.65) * (sc.glClouds ? 0.52 : 0.78);
    const eclG = ctx.createRadialGradient(cx, cy, rx * 0.55, cx, cy, Math.max(L.W * 0.72, horY * 1.15));
    eclG.addColorStop(0, `rgba(12, 1, 4, ${(eclAlpha * 0.88).toFixed(3)})`);
    eclG.addColorStop(0.45, `rgba(5, 0, 2, ${eclAlpha.toFixed(3)})`);
    eclG.addColorStop(1, `rgba(2, 0, 2, ${(eclAlpha * 0.95).toFixed(3)})`);
    ctx.fillStyle = eclG;
    ctx.fillRect(0, 0, L.W, horY + 18 * U);
  }

  // 1. Внешнее дымчато-багровое зарево вокруг Ока
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const haloR = (rx * (1.42 + effWrath * 0.16 + st.impactT * 0.22) + (boss ? 32 * U : 0)) * (0.48 + 0.52 * st.open);
  const hg = ctx.createRadialGradient(cx, cy, 28 * U, cx, cy, haloR);
  hg.addColorStop(0, `rgba(255, ${Math.round(62 + st.impactT * 60 + st.pleased * 34)}, ${Math.round(42 + st.impactT * 50)}, ${(Math.min(0.68, 0.34 * pulse) * (0.35 + 0.65 * st.open)).toFixed(3)})`);
  hg.addColorStop(0.38, `rgba(195, 24, 26, ${(Math.min(0.42, 0.20 * pulse)).toFixed(3)})`);
  hg.addColorStop(0.75, `rgba(92, 10, 16, ${(Math.min(0.18, 0.07 * pulse)).toFixed(3)})`);
  hg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
  ctx.fill();

  // 1b. Тонкий оптический анаморфный всплеск горизонтального света сквозь Око при ударе гнева (0 геометрических овалов!)
  if (st.shockT > 0.005 && st.shockT < 0.995) {
    const burst = Math.pow(1 - st.shockT, 1.45);
    const flW = rx * (1.35 + st.shockT * 1.15);
    const flH = (8 + burst * 16) * U;
    const anEyeG = ctx.createLinearGradient(cx - flW, cy, cx + flW, cy);
    anEyeG.addColorStop(0, 'rgba(220, 28, 22, 0)');
    anEyeG.addColorStop(0.25, `rgba(255, 68, 38, ${(0.22 * burst).toFixed(3)})`);
    anEyeG.addColorStop(0.5, `rgba(255, 224, 198, ${(0.44 * burst).toFixed(3)})`);
    anEyeG.addColorStop(0.75, `rgba(255, 68, 38, ${(0.22 * burst).toFixed(3)})`);
    anEyeG.addColorStop(1, 'rgba(220, 28, 22, 0)');
    ctx.fillStyle = anEyeG;
    ctx.beginPath();
    ctx.moveTo(cx - flW, cy);
    ctx.quadraticCurveTo(cx, cy - flH, cx + flW, cy);
    ctx.quadraticCurveTo(cx, cy + flH, cx - flW, cy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 3. ВНУТРЕННОСТЬ ОКА (НАСТОЯЩИЙ 3D WEBGL RAY-TRACED ШАР с автоматическим фоллбэком на Canvas 2D!)
  const lidGazeY = st.gy;
  const lidGazeX = st.gx;
  const lidGeom = computeEyelidGeom(cx, cy, rx, eyeRy, lidGazeY, lidGazeX, lidWrath, st.pleased, st.open);
  ctx.save();
  traceOrganicEyelid(ctx, cx, cy, rx, eyeRy, 0, 0, lidGazeY, lidGazeX, lidWrath, st.pleased, st.open);
  // Плавное схождение тёмной подложки у самых острых уголков (исключает торчащий тёмный «осколок» за кромкой свечения!)
  const eyeBgG = ctx.createLinearGradient(cx - rx, cy, cx + rx, cy);
  eyeBgG.addColorStop(0, 'rgba(7, 1, 3, 0)');
  eyeBgG.addColorStop(0.035, '#070103');
  eyeBgG.addColorStop(0.965, '#070103');
  eyeBgG.addColorStop(1, 'rgba(7, 1, 3, 0)');
  ctx.fillStyle = eyeBgG;
  ctx.fill();
  ctx.clip();

  if (sc.glEye) {
    // 100% честный 3D-луч в сферу + все VFX-состояния (4А/4В/4Д/6В)
    const effFocus = st.focus * 0.72 + st.blinkPupil;
    const effGy = Math.max(-1, Math.min(1, st.gy + st.blinkRollY));
    sc.glEye.render(st.gx, effGy, st.vx, -st.vy, effFocus, st.time, st.open, boss, {
      wrath: effWrath,
      wrathStage: st.wrathStage,
      impact: st.impactT,
      shock: st.shockT,
      pleased: st.pleased,
      hitRipple: st.hitRipple,
    });
    const glW = sc.glEye.canvas.width;
    const glH = sc.glEye.canvas.height;
    ctx.drawImage(sc.glEye.canvas, cx - glW * 0.5, cy - glH * 0.5, glW, glH);
  } else {
    // Запасной Canvas 2D рендер (если WebGL отключён в браузере)
    const maxShiftX = rx * 0.19;
    const maxShiftY = eyeRy * 0.27;
    const baseDx = st.gx * maxShiftX;
    const baseDy = st.gy * maxShiftY;
    const drawSize = sprites.S;
    const bossScale = boss ? 0.90 : 1.0;

    const gMag = Math.min(1, Math.hypot(st.gx, st.gy));
    const gAng = 0;
    const sideAmt = Math.pow(Math.abs(st.gx), 1.30);
    const perspSquash = 1 + sideAmt * 0.26;
    const perspStretch = 1 / (1 + sideAmt * 0.18);

    const vMag = Math.min(1, Math.hypot(st.vx, st.vy));
    const vAng = vMag > 0.001 ? Math.atan2(st.vy, st.vx) : gAng;

    const drawOnEyeSphere = (img, ox, oy, w, h, ringIdx) => {
      ctx.save();
      ctx.translate(ox, oy);
      if (gMag > 0.002) {
        ctx.rotate(gAng);
        ctx.scale(perspSquash, perspStretch);
        ctx.rotate(-gAng);
      }
      if (ringIdx >= 0) {
        const lagPower = [0.014, 0.030, 0.048, 0.066][ringIdx];
        if (vMag > 0.008) {
          const dynStretch = 1 + vMag * lagPower;
          const dynSquash = 1 - vMag * lagPower * 0.55;
          ctx.rotate(vAng);
          ctx.scale(dynStretch, dynSquash);
          ctx.rotate(-vAng);
        }
        const bAng = st.time * (0.28 + ringIdx * 0.10) + ringIdx * 1.4;
        const bAmp = 0.002 + ringIdx * 0.002;
        const bSin = Math.sin(st.time * 1.2 + ringIdx * 1.7) * bAmp;
        ctx.rotate(bAng);
        ctx.scale(1 + bSin, 1 - bSin);
        ctx.rotate(-bAng);
      }
      ctx.drawImage(img, -w * 0.5, -h * 0.5, w, h);
      ctx.restore();
    };

    drawOnEyeSphere(sprites.scleraCv, cx + baseDx * 0.78, cy + baseDy * 0.78, sprites.scW, sprites.scH, -1);

    const domeG = ctx.createRadialGradient(
      cx - rx * 0.06, cy - eyeRy * 0.10, sprites.R * 0.25,
      cx, cy, rx * 0.96
    );
    domeG.addColorStop(0, 'rgba(135, 22, 30, 0.22)');
    domeG.addColorStop(0.46, 'rgba(42, 6, 12, 0.08)');
    domeG.addColorStop(0.76, 'rgba(8, 1, 4, 0.52)');
    domeG.addColorStop(1, 'rgba(3, 1, 3, 0.90)');
    ctx.fillStyle = domeG;
    ctx.fillRect(cx - rx * 1.1, cy - ry * 1.25, rx * 2.2, ry * 2.5);

    drawOnEyeSphere(sprites.irisCv, cx + baseDx * 1.06, cy + baseDy * 1.06, drawSize, drawSize, -1);

    const depthFactors = [1.0, 1.045, 1.09, 1.14];
    const inertiaLag = [0, 0.016, 0.034, 0.052];
    const focusTight = (1 - st.focus * 0.07) * (1 - effWrath * 0.48) * (1 + st.pleased * 0.24);
    const ringScales = [
      1.0,
      1.0 - st.focus * 0.015 - effWrath * 0.03,
      bossScale * (1 - st.focus * 0.035 - effWrath * 0.08),
      bossScale * focusTight * (0.992 + 0.008 * Math.sin(st.time * 2.0)),
    ];

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const k = depthFactors[i];
      const scR = ringScales[i];
      const sz = drawSize * scR;
      const ox = cx + baseDx * k - st.vx * maxShiftX * inertiaLag[i];
      const oy = cy + baseDy * k - st.vy * maxShiftY * inertiaLag[i];
      ctx.globalAlpha = (i === 0 ? 0.86 : 0.96) * Math.min(1.25, pulse);
      drawOnEyeSphere(sprites.rings[i], ox, oy, sz, sz, i);
    }

    const rightGate = Math.max(0, Math.min(1, (st.gx - 0.16) / 0.32));
    if (rightGate > 0.01) {
      const flDriftA = Math.PI + st.gy * 0.95 + Math.sin(st.time * 1.3) * 0.04;
      const flRad = sprites.R * 0.67;
      const flLocalX = Math.cos(flDriftA) * flRad * (1 - gMag * gMag * 0.14);
      const flLocalY = Math.sin(flDriftA) * flRad;
      const flX = cx + baseDx * 1.05 + flLocalX;
      const flY = cy + baseDy * 1.05 + flLocalY;
      const shimmer = 0.72 + 0.28 * Math.sin(st.time * 2.3) * Math.cos(st.time * 1.1 + st.gx * 1.8) + vMag * 0.22;
      const flScaleX = 0.78 + 0.24 * Math.sin(st.time * 1.7 + st.gx) + vMag * 0.16;
      const flScaleY = 0.74 + 0.16 * Math.cos(st.time * 2.1);
      ctx.globalAlpha = Math.min(0.68, 0.52 * shimmer * rightGate * rightGate * Math.min(1.1, pulse));
      ctx.drawImage(
        sprites.flareCv,
        flX - sprites.fw * flScaleX * 0.5,
        flY - sprites.fh * flScaleY * 0.5,
        sprites.fw * flScaleX,
        sprites.fh * flScaleY
      );
    }
    ctx.restore();
  }

  // 3g. Динамическая тень от нависающего верхнего века прямо на 3D-глазе (углубляется по мере опускания века!)
  ctx.save();
  const shTop = lidGeom.topApexY - 6 * U;
  const shLen = (26 + lidGeom.c * 74 + Math.max(0, lidGazeY) * 18) * U;
  const shPeak = Math.min(0.92, 0.26 + lidGeom.c * 0.64 + Math.max(0, lidGazeY) * 0.14);
  const shG = ctx.createLinearGradient(0, shTop, 0, shTop + shLen);
  shG.addColorStop(0, `rgba(4, 1, 3, ${shPeak.toFixed(3)})`);
  shG.addColorStop(0.38, `rgba(6, 1, 4, ${(shPeak * 0.62).toFixed(3)})`);
  shG.addColorStop(0.75, `rgba(6, 1, 4, ${(shPeak * 0.18).toFixed(3)})`);
  shG.addColorStop(1, 'rgba(4, 1, 3, 0)');
  ctx.fillStyle = shG;
  ctx.fillRect(cx - rx * 1.1, shTop, rx * 2.2, shLen);

  traceOrganicEyelid(ctx, cx, cy + eyeRy * 0.025, rx * 1.02, eyeRy * 1.01, 0, 0, lidGazeY, lidGazeX, lidWrath, st.pleased, st.open);
  ctx.shadowColor = 'rgba(4, 1, 3, 0.45)';
  ctx.shadowBlur = Math.max(16, 28 * U);
  ctx.strokeStyle = 'rgba(4, 1, 3, 0.32)';
  ctx.lineWidth = Math.max(6, 10 * U);
  ctx.stroke();

  // Тончайшая влажная кромка-мениск строго вдоль нижней кромки века
  if (st.open > 0.08) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowBlur = 0;
    const wetG = ctx.createLinearGradient(cx - rx * 0.56, cy, cx + rx * 0.56, cy);
    wetG.addColorStop(0, 'rgba(255, 168, 152, 0)');
    wetG.addColorStop(0.35, `rgba(255, 178, 162, ${(0.16 * st.open).toFixed(3)})`);
    wetG.addColorStop(0.65, `rgba(255, 178, 162, ${(0.16 * st.open).toFixed(3)})`);
    wetG.addColorStop(1, 'rgba(255, 168, 152, 0)');
    ctx.strokeStyle = wetG;
    ctx.lineWidth = Math.max(1.1, 1.8 * U);
    ctx.beginPath();
    const wY0 = lidGeom.ly + (lidGeom.botApexY - lidGeom.ly) * 0.62;
    const wY1 = lidGeom.ryEnd + (lidGeom.botApexY - lidGeom.ryEnd) * 0.62;
    ctx.moveTo(cx - lidGeom.effRx * 0.54, wY0);
    ctx.quadraticCurveTo(lidGeom.apexX, lidGeom.botApexY + 6 * U * st.open, cx + lidGeom.effRx * 0.54, wY1);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  // 4. ОРГАНИЧЕСКИЕ ОГНЕННО-ДЫМЧАТЫЕ ВЕКИ С ПЛАВНЫМИ S-УГОЛКАМИ (в закрытой фазе -> тлеющий шов + всплеск раскрытия!)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const tWave = st.time * 0.42;
  const seamDim = 0.52 + 0.48 * st.open;
  const lidPulse = pulse * seamDim + st.openGlint * 0.34;
  const makeLidFade = (aMid, aEdge, rCol, gCol, bCol, span = 1.04) => {
    const g = ctx.createLinearGradient(cx - lidGeom.effRx * span, cy, cx + lidGeom.effRx * span, cy);
    g.addColorStop(0, `rgba(${rCol}, ${gCol}, ${bCol}, 0)`);
    g.addColorStop(0.11, `rgba(${rCol}, ${gCol}, ${bCol}, ${(Math.min(1, aEdge * lidPulse)).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(${rCol}, ${gCol}, ${bCol}, ${(Math.min(1, aMid * lidPulse)).toFixed(3)})`);
    g.addColorStop(0.89, `rgba(${rCol}, ${gCol}, ${bCol}, ${(Math.min(1, aEdge * lidPulse)).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rCol}, ${gCol}, ${bCol}, 0)`);
    return g;
  };

  // 4a. Узкий, острый ореол вдоль кромки век (как тонкое свечение по лезвию раскалённого клинка)
  const firePulse = lidPulse * (0.92 + 0.08 * Math.sin(st.time * 1.05));
  traceOrganicEyelid(ctx, cx, cy, rx * 1.004, eyeRy * 1.006, (1.1 + effWrath * 0.6) * U, tWave, lidGazeY, lidGazeX, lidWrath, st.pleased, st.open);
  ctx.shadowColor = `rgba(235, 38, 24, ${(0.68 * Math.min(1.15, firePulse)).toFixed(3)})`;
  ctx.shadowBlur = Math.max(8, (14 + effWrath * 6) * U);
  ctx.strokeStyle = makeLidFade(0.24 + effWrath * 0.14, 0.06 + effWrath * 0.04, 245, 52, 28, 1.012);
  ctx.lineWidth = Math.max(2.2, 3.6 * U);
  ctx.stroke();

  // 4b. Тонкая прижатая огненно-янтарная кромка вплотную к линии века
  traceOrganicEyelid(ctx, cx, cy, rx * 1.001, eyeRy * 1.002, 0.8 * U, -tWave * 0.9 + 1.9, lidGazeY, lidGazeX, lidWrath, st.pleased, st.open);
  ctx.shadowColor = `rgba(255, 102, 48, ${(0.70 * Math.min(1.15, firePulse)).toFixed(3)})`;
  ctx.shadowBlur = Math.max(4, 7.5 * U);
  ctx.strokeStyle = makeLidFade(0.36 + effWrath * 0.16, 0.09 + effWrath * 0.05, 255, 128, 72, 1.006);
  ctx.lineWidth = Math.max(1.6, 2.4 * U);
  ctx.stroke();

  // 4c. Основной чёткий огненно-коралловый контур разреза век
  traceOrganicEyelid(ctx, cx, cy, rx, eyeRy, 0.7 * U, tWave * 0.65, lidGazeY, lidGazeX, lidWrath, st.pleased, st.open);
  ctx.shadowColor = `rgba(255, 134, 92, ${(0.82 * Math.min(1.15, firePulse)).toFixed(3)})`;
  ctx.shadowBlur = Math.max(3.5, 6.5 * U);
  ctx.strokeStyle = makeLidFade(0.78 + effWrath * 0.18, 0.24 + effWrath * 0.08, 255, 168, 132, 1.02);
  ctx.lineWidth = Math.max(1.6, (2.4 + st.impactT * 0.6) * U);
  ctx.stroke();

  // 4d. Тончайшая раскалённая бело-персиковая нить ядра (острие лезвия / тлеющий шов при закрытии)
  ctx.shadowBlur = 0;
  traceOrganicEyelid(ctx, cx, cy, rx, eyeRy, 0.35 * U, tWave * 0.65, lidGazeY, lidGazeX, lidWrath, st.pleased, st.open);
  ctx.strokeStyle = makeLidFade(0.88 + st.impactT * 0.12, 0.22 + st.impactT * 0.14, 255, 244, 232, 1.015);
  ctx.lineWidth = Math.max(0.9, (1.35 + effWrath * 0.38 + st.impactT * 0.45) * U);
  ctx.stroke();

  // 4d-glint. Мягкий всплеск света из центра шва в момент «отлипания» и раскрытия век
  if (st.openGlint > 0.015) {
    const glW = lidGeom.effRx * (0.42 + st.openGlint * 0.32);
    const glH = (4.5 + st.openGlint * 6.5) * U;
    const glY = (lidGeom.topApexY + lidGeom.botApexY) * 0.5;
    const glG = ctx.createLinearGradient(lidGeom.apexX - glW, glY, lidGeom.apexX + glW, glY);
    glG.addColorStop(0, 'rgba(255, 118, 68, 0)');
    glG.addColorStop(0.32, `rgba(255, 138, 86, ${(0.24 * st.openGlint).toFixed(3)})`);
    glG.addColorStop(0.5, `rgba(255, 244, 224, ${(0.52 * st.openGlint).toFixed(3)})`);
    glG.addColorStop(0.68, `rgba(255, 138, 86, ${(0.24 * st.openGlint).toFixed(3)})`);
    glG.addColorStop(1, 'rgba(255, 118, 68, 0)');
    ctx.fillStyle = glG;
    ctx.beginPath();
    ctx.moveTo(lidGeom.apexX - glW, glY);
    ctx.quadraticCurveTo(lidGeom.apexX, glY - glH, lidGeom.apexX + glW, glY);
    ctx.quadraticCurveTo(lidGeom.apexX, glY + glH, lidGeom.apexX - glW, glY);
    ctx.closePath();
    ctx.fill();
  }

  // 4e. ТОНКОЕ ПЛАЗМЕННОЕ СВЕЧЕНИЕ ПО КРОМКЕ ГЛАЗА (как раскалённый отблеск на лезвии меча — узко по вертикали, длинно вдоль контура!)
  const fireVis = (0.32 + 0.68 * st.open) * (boss ? 1.18 : 1.0) * (1.0 + effWrath * 0.28 + st.impactT * 0.35);
  const tFire = st.time;

  ctx.shadowBlur = 0;
  for (let side = 0; side < 2; side++) {
    const isUpper = side === 0;
    const count = 18;
    for (let i = 0; i < count; i++) {
      const baseT = 0.06 + (i / (count - 1)) * 0.88;
      const driftT = Math.max(0.04, Math.min(0.96, baseT + Math.sin(tFire * (0.38 + (i % 3) * 0.10) + i * 2.1 + side * 3.7) * 0.032));
      const [fx, fy] = sampleEyelidPoint(cx, cy, rx, eyeRy, lidGazeY, lidGazeX, isUpper, driftT, lidWrath, st.pleased, st.open);
      const [fx1, fy1] = sampleEyelidPoint(cx, cy, rx, eyeRy, lidGazeY, lidGazeX, isUpper, Math.max(0.01, driftT - 0.015), lidWrath, st.pleased, st.open);
      const [fx2, fy2] = sampleEyelidPoint(cx, cy, rx, eyeRy, lidGazeY, lidGazeX, isUpper, Math.min(0.99, driftT + 0.015), lidWrath, st.pleased, st.open);
      const tangAng = Math.atan2(fy2 - fy1, fx2 - fx1);

      const edgeMask = Math.pow(Math.sin(baseT * Math.PI), 1.35);
      const flick = 0.56 + 0.44 * Math.sin(tFire * (1.25 + (i % 4) * 0.34) + i * 2.9 + side * 2.4);
      const swell = Math.pow(0.5 + 0.5 * Math.sin(tFire * (0.68 + (i % 5) * 0.14) + i * 4.3 + side * 1.9), 3.6);
      const outDir = isUpper ? -1 : 1;

      const lenAlong = (26 + 30 * edgeMask * flick) * U * Math.min(1.4, fireVis);
      const thickOut = (1.5 + 2.0 * edgeMask * flick + (isUpper ? 3.8 : 2.5) * edgeMask * swell) * U * Math.min(1.35, fireVis);
      const nx = -Math.sin(tangAng) * outDir;
      const ny = Math.cos(tangAng) * outDir;
      const px = fx + nx * thickOut * (0.16 + 0.14 * swell);
      const py = fy + ny * thickOut * (0.16 + 0.14 * swell);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(tangAng);
      ctx.scale(1, thickOut / Math.max(4, lenAlong));
      const fg = ctx.createRadialGradient(0, 0, 0.6, 0, 0, lenAlong);
      fg.addColorStop(0, `rgba(255, 240, 212, ${(Math.min(0.95, (0.44 + 0.16 * swell) * flick * edgeMask * fireVis)).toFixed(3)})`);
      fg.addColorStop(0.22, `rgba(255, 118, 56, ${(Math.min(0.84, (0.34 + 0.12 * swell) * flick * edgeMask * fireVis)).toFixed(3)})`);
      fg.addColorStop(0.58, `rgba(215, 30, 22, ${(Math.min(0.42, 0.14 * edgeMask * fireVis)).toFixed(3)})`);
      fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(0, 0, lenAlong, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 4f. Деликатное, еле заметное растворение острых уголков глаза (следует за поджатием уголков при моргании!)
  for (const s of [-1, 1]) {
    const tipX = s < 0 ? lidGeom.lx : lidGeom.rxEnd;
    const tipY = s < 0 ? lidGeom.ly : lidGeom.ryEnd;
    const gTip = ctx.createRadialGradient(tipX, tipY, 0.5, tipX, tipY, 20 * U);
    gTip.addColorStop(0, `rgba(255, 118, 86, ${(Math.min(0.24, 0.095 * lidPulse)).toFixed(3)})`);
    gTip.addColorStop(0.5, `rgba(210, 28, 30, ${(Math.min(0.12, 0.042 * lidPulse)).toFixed(3)})`);
    gTip.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gTip;
    ctx.beginPath();
    ctx.ellipse(tipX + s * 4 * U, tipY, 22 * U, 6.5 * U, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 5. ПЕРЕДНЯЯ ВУАЛЬ ТУЧ ПОВЕРХ ОКА (полупрозрачные рваные облака с контровой алой подсветкой кромок,
  //    медленно проплывающие ПЕРЕД Оком -> ощущение колоссального существа, смотрящего извне сквозь бурю!)
  if (sc.glClouds) {
    sc.glClouds.renderVeil(
      st.time,
      horY / L.H,
      cx / L.W,
      cy / L.H,
      rx / L.W,
      eyeRy / L.H,
      st.gx,
      st.gy,
      effWrath,
      st.impactT,
      st.open,
      apocState.eclipse,
      apocState.flashX,
      apocState.flashY,
      flashPower,
      apocState.flashSize
    );
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sc.glClouds.canvas, 0, 0, L.W, L.H);
    ctx.restore();
  }
}

function renderWaterFrame(sc, st, boss) {
  const { L, staticRefl, reflBuf, reflCtx, eyeCv, waterCtx: wCtx } = sc;
  const { W, H, horY, eyeCx, eyeCy, eyeRy, U } = L;
  const waterH = H - horY;
  const { rw, rh, srcTop, srcH } = staticRefl;
  const effWrath = getEffectiveWrath(st, boss);
  const lidWrath = Math.min(1, effWrath * 0.85 + st.pokeSquint * 0.45);
  const [shakeX, shakeY] = getShakeOffset(st, U);

  // Точная горизонтальная компенсация разницы параллакса между слоем A (небо, дальние горы/кресты, Око -> data-px="a")
  // и слоем B (вода waterCv, арка, ближние скалы -> data-px="b"): dxA - dxB = x * +9.8!
  // По вертикали отражения держим строго привязанными к линии горизонта (y = 0), чтобы при взгляде вверх не появлялась пустая полоска!
  const elW = (hostEl && hostEl.clientWidth) || W || 900;
  const elH = (hostEl && hostEl.clientHeight) || H || 520;
  const baseSc = Math.max(elW / 900, elH / 520);
  const relAx = (pxX * 9.8 * baseSc) * (rw / elW);

  // 1. Буфер отражения: непрозрачная тёмная подложка + живое небо (A) + дальние горы/кресты (A) + ближние скалы/кресты (B) + глубина + Око (A)
  reflCtx.globalCompositeOperation = 'source-over';
  reflCtx.globalAlpha = 1;
  reflCtx.fillStyle = '#090205';
  reflCtx.fillRect(0, 0, rw, rh);
  if (sc.glClouds && sc.skyCv) {
    const syTop = (srcTop / L.H) * sc.skyCv.height;
    const syH = (srcH / L.H) * sc.skyCv.height;
    reflCtx.save();
    reflCtx.translate(relAx, rh);
    reflCtx.scale(1, -1);
    reflCtx.globalAlpha = 0.86;
    reflCtx.drawImage(sc.skyCv, 0, syTop, sc.skyCv.width, syH, 0, 0, rw, rh);
    reflCtx.restore();
  }
  reflCtx.drawImage(staticRefl.cvA, relAx, 0);
  reflCtx.drawImage(staticRefl.cvB, 0, 0);

  if (sc.reflFadeG) {
    reflCtx.fillStyle = sc.reflFadeG;
    reflCtx.fillRect(0, 0, rw, rh);
  }

  reflCtx.save();
  reflCtx.translate(relAx, rh);
  reflCtx.scale(1, -1);
  reflCtx.globalCompositeOperation = 'screen';
  reflCtx.globalAlpha = Math.min(0.88, 0.64 + (boss ? 0.12 : 0) + effWrath * 0.14 + st.impactT * 0.16);
  reflCtx.drawImage(eyeCv, 0, srcTop, W, srcH, 0, 0, rw, rh);
  reflCtx.restore();

  // 2. Тёмная стеклянная основа воды
  wCtx.clearRect(0, horY - 2, W, waterH + 2);
  wCtx.fillStyle = sc.waterBedG;
  wCtx.fillRect(0, horY, W, waterH);

  // 3. 80 стык-в-стык полос с МЕДЛЕННОЙ гипнотической рябью + бегущая волна гнева от горизонта (5Б)!
  wCtx.save();
  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'medium';
  const strips = 80;
  const t = st.time;
  const hasWaterWave = st.waterShockT > 0.002 && st.waterShockT < 0.998;
  const waveCrest = hasWaterWave ? Math.pow(st.waterShockT, 0.78) : -1;
  const stageRipple = 1.0 + st.wrathStage * 0.22 + effWrath * 0.28;
  let prevY = horY;
  for (let i = 0; i < strips; i++) {
    const f0 = i / strips;
    const f1 = (i + 1) / strips;
    const p0 = Math.pow(f0, 1.22);
    const p1 = Math.pow(f1, 1.22);
    const dy = prevY;
    const nextY = i === strips - 1 ? H : Math.max(dy + 1, Math.round(horY + p1 * waterH));
    const dh = nextY - dy;
    prevY = nextY;

    const sy = f0 * rh;
    const sh = Math.max(1, (f1 - f0) * rh);
    const amp = (1.0 + p0 * 12.5) * U * stageRipple;
    let wave = Math.sin(t * 0.50 + i * 0.36) * amp + Math.cos(t * 0.31 - i * 0.22) * amp * 0.45;
    if (hasWaterWave) {
      const dist = p0 - waveCrest;
      const env = Math.exp(-(dist * dist) / 0.012) * (1 - st.waterShockT * 0.55);
      wave += Math.sin(dist * 46.0) * env * (16.5 * U);
    }
    wCtx.globalAlpha = (1 - p0 * 0.50) * 0.86;
    wCtx.drawImage(reflBuf, 0, sy, rw, sh, wave + shakeX * 0.35, dy, W, dh);
  }

  wCtx.globalAlpha = 1;
  wCtx.fillStyle = sc.waterHorMistG;
  wCtx.fillRect(0, horY - 2, W, 48 * U);

  // #2 В фазу наплыва Затмения гладь багрового моря тяжелеет и темнеет
  if (apocState.eclipse > 0.02) {
    wCtx.fillStyle = `rgba(4, 1, 4, ${(apocState.eclipse * 0.34).toFixed(3)})`;
    wCtx.fillRect(0, horY, W, waterH);
  }
  wCtx.restore();

  // 4. Слой VFX поверх сцены (crossFxCv): слабое асинхронное пульсирующее свечение ВСЕХ крестов + всплеск (5Б) + молнии Ока (4Д)!
  const { crossFxCtx: cCtx } = sc;
  if (cCtx) {
    cCtx.clearRect(0, 0, W, H);
    cCtx.save();
    cCtx.globalCompositeOperation = 'lighter';
    const surge = Math.min(1.4, st.crossSurge + st.impactT * 1.1 + st.wrathStage * 0.25 + effWrath * 0.35);

    // 4a. Деликатное медленное пульсирующее свечение дальних и сверхдальних крестов (у каждого свой тайминг!)
    const pulseDistGroup = (arr, freqOffset = 0) => {
      for (let i = 0; i < arr.length; i++) {
        const cr = arr[i];
        const [ix, iy] = getCrossIntersection(cr);
        const speed = 0.44 + ((i * 5 + freqOffset) % 7) * 0.09 + st.wrathStage * 0.16;
        const breath = 0.5 + 0.5 * Math.sin(t * speed + (cr.phase || 0));
        const bSmooth = breath * breath * (3 - 2 * breath);
        const a = Math.min(0.58, (0.04 + 0.18 * bSmooth + surge * 0.14) * cr.alpha);
        const r = cr.glowR * (1.20 + 0.45 * bSmooth + surge * 0.35);
        const cxS = ix + shakeX * 0.2;
        const cyS = iy + shakeY * 0.2;
        const g = cCtx.createRadialGradient(cxS, cyS, 0.5, cxS, cyS, r);
        g.addColorStop(0, `rgba(255, 232, 206, ${(a * 1.25).toFixed(3)})`);
        g.addColorStop(0.35, `rgba(255, 72, 40, ${(a * 0.55).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        cCtx.fillStyle = g;
        cCtx.beginPath();
        cCtx.arc(cxS, cyS, r, 0, Math.PI * 2);
        cCtx.fill();
      }
    };
    pulseDistGroup(L.behindFarCrosses, 0);
    pulseDistGroup(L.farCrosses, 3);

    // 4b. Живая асинхронная пульсация 5 средних фланговых крестов:
    //     • медленно «дышащий» и плавно расширяющийся/сжимающийся ореол-кольцо вокруг перекрестья
    //     • мягкая разносинхронная пульсация яркости самого тела креста (у каждого свой ритм!)
    for (const cr of L.flankCrosses) {
      const [ix, iy] = getCrossIntersection(cr);
      const cFreq = (cr.freq || 0.65) + st.wrathStage * 0.18;
      const rFreq = (cr.ringFreq || 0.48) + st.wrathStage * 0.12;
      const rawB = 0.5 + 0.5 * Math.sin(t * cFreq + cr.phase);
      const breath = rawB * rawB * (3 - 2 * rawB);
      const rawR = 0.5 + 0.5 * Math.sin(t * rFreq + cr.phase * 1.37 + 0.8);
      const ringBreath = rawR * rawR * (3 - 2 * rawR);

      const a = Math.min(0.92, (0.07 + 0.22 * breath + surge * 0.32) * cr.alpha);
      const r = cr.glowR * (1.35 + 0.45 * breath + surge * 0.65);
      const cxS = ix + shakeX * 0.4;
      const cyS = iy + shakeY * 0.4;

      // Мягкое центральное зарево перекрестья
      const g = cCtx.createRadialGradient(cxS, cyS, 1, cxS, cyS, r);
      g.addColorStop(0, `rgba(255, 244, 224, ${(Math.min(1, a * 1.2)).toFixed(3)})`);
      g.addColorStop(0.30, `rgba(255, 74, 42, ${(a * 0.62).toFixed(3)})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      cCtx.fillStyle = g;
      cCtx.beginPath();
      cCtx.arc(cxS, cyS, r, 0, Math.PI * 2);
      cCtx.fill();

      // Компактный живой дифракционный блик (2 встречных разреженных слоя -> мягко переливаются и реагируют на параллакс!)
      if (sc.crossHaloA && sc.crossHaloB) {
        const ringR = cr.armW * (0.37 + 0.032 * ringBreath + surge * 0.035);
        const haloSize = ringR / 0.34;
        const pxShiftX = -st.gx * 3.2 * U;
        const pxShiftY = -st.gy * 2.2 * U;
        const shimA = 0.55 + 0.45 * Math.sin(t * rFreq * 1.15 + cr.phase + st.gx * 2.4 - st.gy * 1.2);
        const shimB = 0.55 + 0.45 * Math.cos(t * rFreq * 0.92 + cr.phase * 1.4 - st.gx * 2.6 + st.gy * 1.5);
        const baseHaloA = Math.min(0.72, (0.20 + 0.175 * ringBreath + surge * 0.20) * cr.alpha);

        // Слой A (рубиново-алые лучики, мягко поворачивается вслед за параллаксом)
        const rotA = cr.phase + st.gx * 0.38 + st.gy * 0.22 + Math.sin(t * rFreq * 0.45 + cr.phase) * 0.05;
        cCtx.save();
        cCtx.translate(cxS + pxShiftX, cyS + pxShiftY);
        cCtx.rotate(rotA);
        cCtx.globalAlpha = baseHaloA * shimA;
        cCtx.drawImage(sc.crossHaloA, -haloSize * 0.5, -haloSize * 0.5, haloSize, haloSize);
        cCtx.restore();

        // Слой B (тёплые кораллово-персиковые лучики, встречное смещение и перелив при движении параллакса!)
        const rotB = cr.phase * 1.7 - st.gx * 0.46 + st.gy * 0.28 - Math.cos(t * rFreq * 0.52 + cr.phase) * 0.06;
        const sizeB = haloSize * (0.97 + 0.04 * shimB);
        cCtx.save();
        cCtx.translate(cxS + pxShiftX * 1.35, cyS + pxShiftY * 1.35);
        cCtx.rotate(rotB);
        cCtx.globalAlpha = baseHaloA * 0.90 * shimB;
        cCtx.drawImage(sc.crossHaloB, -sizeB * 0.5, -sizeB * 0.5, sizeB, sizeB);
        cCtx.restore();
      }

      // Слабая живая пульсация яркости САМОГО креста (затухает выше скал, чтобы не просвечивать сквозь камни!)
      cCtx.save();
      const bxS = cr.x + shakeX * 0.4;
      const byS = cr.baseY + shakeY * 0.4;
      if (cr.tilt) {
        cCtx.translate(bxS, byS);
        cCtx.rotate(cr.tilt);
        cCtx.translate(-bxS, -byS);
      }
      const corePulseA = Math.min(0.55, (0.04 + 0.22 * breath + surge * 0.26) * cr.alpha);
      const topY = byS - cr.h;
      const crossY = topY + cr.h * cr.armY;
      const fadeBotY = byS - cr.h * 0.34;
      const bodyG = cCtx.createLinearGradient(bxS, topY, bxS, fadeBotY);
      bodyG.addColorStop(0, `rgba(255, 146, 104, ${(corePulseA * 0.82).toFixed(3)})`);
      bodyG.addColorStop(Math.min(0.8, cr.armY / 0.66), `rgba(255, 246, 232, ${corePulseA.toFixed(3)})`);
      bodyG.addColorStop(0.84, `rgba(255, 112, 74, ${(corePulseA * 0.45).toFixed(3)})`);
      bodyG.addColorStop(1, 'rgba(255, 64, 38, 0)');
      cCtx.fillStyle = bodyG;
      traceHyperbolicCross(cCtx, bxS, byS, cr.h, cr.armY, cr.armW * 0.94, cr.coreW * 0.78);
      cCtx.fill();

      // Деликатное дыхание анаморфного луча перекладины
      const flStr = 0.14 * breath + Math.max(0, surge - 0.25) * 0.62;
      if (flStr > 0.03) {
        const strA = Math.min(0.75, flStr * cr.alpha);
        const flW = cr.armW * (1.25 + breath * 0.38 + surge * 0.95);
        const anG = cCtx.createLinearGradient(bxS - flW, crossY, bxS + flW, crossY);
        anG.addColorStop(0, 'rgba(255, 58, 36, 0)');
        anG.addColorStop(0.32, `rgba(255, 96, 58, ${(strA * 0.42).toFixed(3)})`);
        anG.addColorStop(0.5, `rgba(255, 246, 232, ${strA.toFixed(3)})`);
        anG.addColorStop(0.68, `rgba(255, 96, 58, ${(strA * 0.42).toFixed(3)})`);
        anG.addColorStop(1, 'rgba(255, 58, 36, 0)');
        cCtx.fillStyle = anG;
        const th = Math.max(1.6, cr.coreW * (0.48 + breath * 0.16 + surge * 0.28));
        cCtx.beginPath();
        cCtx.moveTo(bxS - flW, crossY);
        cCtx.quadraticCurveTo(bxS, crossY - th, bxS + flW, crossY);
        cCtx.quadraticCurveTo(bxS, crossY + th, bxS - flW, crossY);
        cCtx.closePath();
        cCtx.fill();
      }
      cCtx.restore();
    }

    // 4c. Мягкое медленное пульсирующее зарево от колоссального правого столба-креста на переднем плане
    {
      const fgBreath = Math.pow(0.5 + 0.5 * Math.sin(t * 0.68 + 1.8), 1.4);
      const fgA = 0.04 + 0.095 * fgBreath + surge * 0.12;
      const fgX = L.visR - 46 * U;
      const fgY = L.visTop + L.visH * 0.46;
      const fgRx = (125 + fgBreath * 40) * U;
      const fgRy = L.visH * 0.62;
      cCtx.save();
      cCtx.translate(fgX, fgY);
      cCtx.rotate(-0.09);
      cCtx.scale(1, fgRy / Math.max(8, fgRx));
      const fgG = cCtx.createRadialGradient(0, 0, 2, 0, 0, fgRx);
      fgG.addColorStop(0, `rgba(255, 118, 72, ${(fgA * 1.1).toFixed(3)})`);
      fgG.addColorStop(0.45, `rgba(220, 34, 24, ${(fgA * 0.48).toFixed(3)})`);
      fgG.addColorStop(1, 'rgba(0, 0, 0, 0)');
      cCtx.fillStyle = fgG;
      cCtx.beginPath();
      cCtx.arc(0, 0, fgRx, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.restore();
    }

    // 4d. Тонкие испаряющиеся струи частиц с острых краёв фланговых крестов
    if (sc.crossSparkCv && !isLowFx()) {
      for (let i = 0; i < MAX_CROSS_SPARKS; i++) {
        const p = crossSparkPool[i];
        if (!p.active) continue;
        const k = p.age / p.dur;
        if (k >= 1) continue;
        // Плавное появление у самого острия -> вытянутый микро-лучик -> мягкое испарение в ноль!
        const fadeIn = k < 0.12 ? k / 0.12 : 1;
        const evap = Math.pow(1 - k, 1.55);
        const a = p.alpha * fadeIn * evap;
        if (a < 0.015) continue;

        const spd = Math.hypot(p.vx, p.vy);
        const ang = spd > 0.5 ? Math.atan2(p.vy, p.vx) : -Math.PI * 0.5;
        // Ближе к кончику креста частица вытянута в тонкую прямую полоску, при испарении мягко тает
        const stretch = 1.45 + Math.min(1.45, (spd / Math.max(1, 18 * U)) * (1 - k * 0.6));
        const sz = p.size * (1.0 - k * 0.42);

        cCtx.save();
        cCtx.translate(p.x + shakeX * 0.4, p.y + shakeY * 0.4);
        cCtx.rotate(ang);
        cCtx.scale(stretch, 0.46 + k * 0.14);
        cCtx.globalAlpha = a;
        cCtx.drawImage(sc.crossSparkCv, -sz, -sz, sz * 2, sz * 2);
        cCtx.restore();
      }
    }

    // Отрисовка живых фрактальных багровых молний (4Д) строго от Ока
    const curEyeCx = eyeCx + st.gx * 16 * U + shakeX;
    const curEyeCy = eyeCy + st.gy * 11 * U + Math.sin(st.time * 0.48) * 3.5 * U + shakeY;
    const lidGazeY = st.gy;
    const lidGazeX = st.gx;

    for (let i = 0; i < MAX_ARCS; i++) {
      const arc = arcPool[i];
      if (!arc.active) continue;
      if (arc.mx[0] < -9000 || arc.age >= arc.rejagAt) {
        regenerateArcGeometry(arc, L, st, curEyeCx, curEyeCy, eyeRy, lidGazeY, lidGazeX, lidWrath, st.pleased);
        arc.rejagAt = arc.age + 0.055 + Math.random() * 0.04;
      }
      drawHDRPlasmaArc(cCtx, arc, U);
    }

    cCtx.restore();
  }
}

function stepEyeAndBlink(dt) {
  eyeState.time += dt;
  const prevGx = eyeState.gx;
  const prevGy = eyeState.gy;

  // 6А: При спавне моба Око на 0.42с мягко бросает взгляд вниз в Готическую Арку (смешивается с курсором!)
  const targetX = eyeState.tx * (1 - eyeState.summonLook * 0.72);
  const targetY = eyeState.ty * (1 - eyeState.summonLook * 0.72) + 0.76 * eyeState.summonLook;

  // Тяжёлый, массивный поворот гигантского Ока (меньше суеты, больше веса!)
  const follow = 1 - Math.exp(-dt * (3.2 + eyeState.summonLook * 3.5));
  eyeState.gx += (targetX - eyeState.gx) * follow;
  eyeState.gy += (targetY - eyeState.gy) * follow;

  // Упругий, быстрый отклик скорости (моментально возвращается в форму, без «желе»)
  const instVx = (eyeState.gx - prevGx) / Math.max(0.008, dt);
  const instVy = (eyeState.gy - prevGy) / Math.max(0.008, dt);
  const velSmooth = 1 - Math.exp(-dt * 15.5);
  eyeState.vx += (Math.max(-1.0, Math.min(1.0, instVx * 0.34)) - eyeState.vx) * velSmooth;
  eyeState.vy += (Math.max(-1.0, Math.min(1.0, instVy * 0.34)) - eyeState.vy) * velSmooth;

  // Сдержанный импульс фокусировки зрачка при резком переводе взгляда
  const speed = Math.min(1, Math.hypot(eyeState.vx, eyeState.vy));
  const focusRate = speed > eyeState.focus ? 1 - Math.exp(-dt * 12) : 1 - Math.exp(-dt * 5.0);
  eyeState.focus += (speed - eyeState.focus) * focusRate;

  // ---- Затухание и эволюция эмоций / VFX (real-time decay + snap to 0!) ----
  const stageGoal = isBossState ? 1.0 : eyeState.wrathStageTarget;
  eyeState.wrathStage += (stageGoal - eyeState.wrathStage) * (1 - Math.exp(-dt * 1.6));
  if (Math.abs(stageGoal - eyeState.wrathStage) < 0.002) eyeState.wrathStage = stageGoal;

  if (eyeState.wrathHold > 0) {
    eyeState.wrathHold = Math.max(0, eyeState.wrathHold - dt);
  } else if (eyeState.wrathSpike > 0) {
    // Злой глаз быстро и плавно успокаивается (~1с) вместо долгого зависания
    eyeState.wrathSpike *= Math.exp(-dt * 2.85);
    if (eyeState.wrathSpike < 0.004) eyeState.wrathSpike = 0;
  }

  if (eyeState.impactT > 0) {
    eyeState.impactT = Math.max(0, eyeState.impactT - dt / 0.22);
  }
  if (eyeState.shockT > 0) {
    eyeState.shockT += dt / 0.46;
    if (eyeState.shockT >= 1) eyeState.shockT = 0;
  }
  if (eyeState.waterShockT > 0) {
    eyeState.waterShockT += dt / 1.12;
    if (eyeState.waterShockT >= 1) eyeState.waterShockT = 0;
  }
  if (eyeState.pleased > 0) {
    eyeState.pleased *= Math.exp(-dt * 0.92);
    if (eyeState.pleased < 0.004) eyeState.pleased = 0;
  }
  if (eyeState.hitRipple > 0) {
    eyeState.hitRipple *= Math.exp(-dt * 7.5);
    if (eyeState.hitRipple < 0.004) eyeState.hitRipple = 0;
  }
  if (eyeState.beamSurge > 0) {
    eyeState.beamSurge *= Math.exp(-dt * 3.2);
    if (eyeState.beamSurge < 0.004) eyeState.beamSurge = 0;
  }
  if (eyeState.summonPulse > 0) {
    eyeState.summonPulse = Math.max(0, eyeState.summonPulse - dt / 0.46);
  }
  if (eyeState.summonLook > 0) {
    eyeState.summonLook = Math.max(0, eyeState.summonLook - dt / 0.44);
  }
  if (eyeState.crossSurge > 0) {
    eyeState.crossSurge *= Math.exp(-dt * 2.4);
    if (eyeState.crossSurge < 0.004) eyeState.crossSurge = 0;
  }
  if (eyeState.pokeSquint > 0) {
    eyeState.pokeSquint *= Math.exp(-dt * 3.4);
    if (eyeState.pokeSquint < 0.004) eyeState.pokeSquint = 0;
  }
  if (eyeState.pokeWindow > 0) {
    eyeState.pokeWindow = Math.max(0, eyeState.pokeWindow - dt);
    if (eyeState.pokeWindow <= 0) eyeState.pokeCount = 0;
  }
  if (eyeState.pokeCooldown > 0) {
    eyeState.pokeCooldown = Math.max(0, eyeState.pokeCooldown - dt);
  }
  if (eyeState.trauma > 0) {
    eyeState.trauma = Math.max(0, eyeState.trauma - dt * 1.45);
  }

  // Шаг пула фрактальных молний
  for (let i = 0; i < MAX_ARCS; i++) {
    const arc = arcPool[i];
    if (!arc.active) continue;
    arc.age += dt;
    if (arc.age >= arc.dur) arc.active = false;
  }

  // Шаг тонкой испаряющейся струи частиц с краёв крестов + апокалиптический погодный цикл (#1, #2, #4, #6)
  if (scene) {
    stepCrossTipSparks(dt, scene.L, getEffectiveWrath(eyeState, isBossState));
    stepApocalypticWeather(dt, scene.L, isBossState);
  }

  // На высоких стадиях гнева (7-9 киллов / Босс) — редкие атмосферные разряды строго от Ока
  const effW = getEffectiveWrath(eyeState, isBossState);
  if (effW > 0.48 && !isLowFx()) {
    eyeState.ambientArcTimer -= dt * (0.7 + effW * 1.1);
    if (eyeState.ambientArcTimer <= 0) {
      eyeState.ambientArcTimer = 1.6 + Math.random() * 2.4;
      if (Math.random() < 0.5) spawnEyeLashArc(0.55 + effW * 0.35, 0.24, 0);
      else spawnLidArc(Math.random() < 0.65, 0.50 + effW * 0.35, 0.22);
    }
  }

  // Живое массивное моргание Ока: физика веса и «отлипания», ленивые полуприкрытия, асимметричный двойной и саккадный морг!
  if (eyeState.saccadeCd > 0) eyeState.saccadeCd = Math.max(0, eyeState.saccadeCd - dt);
  if (eyeState.blinkPhase === 0) {
    eyeState.openGlint *= Math.exp(-dt * 7.0);
    if (eyeState.openGlint < 0.005) eyeState.openGlint = 0;
    eyeState.blinkPupil += (0 - eyeState.blinkPupil) * (1 - Math.exp(-dt * 2.6));
    eyeState.blinkRollY += (0 - eyeState.blinkRollY) * (1 - Math.exp(-dt * 5.0));
    eyeState.blinkNext -= dt;

    // Саккадный морг: изредка глаз моргает при резком переводе курсора через весь экран (как у человека)
    const gazeJump = Math.hypot(eyeState.tx - eyeState.gx, eyeState.ty - eyeState.gy);
    if (eyeState.saccadeCd <= 0 && !isBossState && gazeJump > 1.05) {
      eyeState.saccadeCd = 8.5 + Math.random() * 4.5;
      if (Math.random() < 0.28) {
        eyeState.blinkKind = 'quick';
        eyeState.blinkTargetClose = 1.0;
        eyeState.blinkDurMul = 0.92 + Math.random() * 0.16;
        eyeState.doubleBlink = false;
        eyeState.blinkPhase = 1;
        eyeState.blinkT = 0;
      }
    }

    if (eyeState.blinkPhase === 0 && eyeState.blinkNext <= 0) {
      // Всегда полное смыкание век (без неполных полуприкрытий-прищуров!)
      eyeState.blinkKind = 'normal';
      eyeState.blinkTargetClose = 1.0;
      eyeState.doubleBlink = Math.random() < 0.18;
      eyeState.blinkDurMul = 0.88 + Math.random() * 0.24;
      eyeState.blinkPhase = 1;
      eyeState.blinkT = 0;
    }
  } else if (eyeState.blinkPhase === 1) {
    eyeState.openGlint *= Math.exp(-dt * 8.0);
    const baseClose = eyeState.awakenOnOpen ? 0.36
      : eyeState.blinkKind === 'lazy' ? 0.56
      : eyeState.blinkKind === 'quick' ? 0.22
      : 0.34;
    const closeDur = baseClose * (eyeState.awakenOnOpen ? 1 : eyeState.blinkDurMul);
    eyeState.blinkT += dt / closeDur;
    const k = Math.min(1, eyeState.blinkT);
    // Гравитационное ускорение тяжёлого верхнего века вниз + короткое мягкое дожатие в конце
    const closeEase = k < 0.72
      ? Math.pow(k / 0.72, 2.15) * 0.86
      : 0.86 + (1 - Math.pow(1 - (k - 0.72) / 0.28, 2.0)) * 0.14;
    const cAmt = closeEase * eyeState.blinkTargetClose;
    eyeState.open = 1 - cAmt;
    eyeState.blinkRollY = -0.18 * cAmt;
    eyeState.blinkPupil = -0.34 * cAmt;
    if (k >= 1) {
      eyeState.open = 1 - eyeState.blinkTargetClose;
      eyeState.blinkPhase = 2;
      eyeState.blinkT = 0;
    }
  } else if (eyeState.blinkPhase === 2) {
    const holdDur = eyeState.awakenOnOpen ? 0.34
      : eyeState.blinkKind === 'lazy' ? (0.24 * eyeState.blinkDurMul)
      : eyeState.blinkKind === 'quick' ? 0.06
      : (0.12 * eyeState.blinkDurMul);
    eyeState.blinkT += dt / holdDur;
    const cAmt = eyeState.blinkTargetClose;
    eyeState.open = 1 - cAmt;
    eyeState.blinkRollY = -0.18 * cAmt;
    eyeState.blinkPupil = -0.38 * cAmt;
    if (eyeState.blinkT >= 1) {
      eyeState.blinkPhase = 3;
      eyeState.blinkT = 0;
      // 6Б: Момент драматичного открытия Босса «Ничто» -> Impact-Frame + разряды + пробуждение!
      if (eyeState.awakenOnOpen) {
        eyeState.awakenOnOpen = false;
        eyeState.wrathSpike = 1.0;
        eyeState.wrathHold = 0.75;
        eyeState.beamSurge = 1.0;
        eyeState.crossSurge = 1.0;
        eyeState.trauma = isLowFx() ? 0 : 0.85;
        triggerImpactFrame(true, 1.0);
        spawnLidArc(true, 1.1, 0.34);
        spawnLidArc(false, 1.0, 0.32);
        spawnEyeLashArc(1.1, 0.34, -1);
        spawnEyeLashArc(1.1, 0.34, 1);
        spawnEyeLashArc(0.95, 0.28, 0);
        playAbyssSfx('awaken', { v: 1.0 });
      }
    }
  } else if (eyeState.blinkPhase === 3) {
    const baseOpen = isBossState && eyeState.wrathSpike > 0.7 ? 0.40
      : eyeState.blinkKind === 'lazy' ? 0.78
      : eyeState.blinkKind === 'quick' ? 0.42
      : 0.64;
    const openDur = baseOpen * eyeState.blinkDurMul;
    eyeState.blinkT += dt / openDur;
    const k = Math.min(1, eyeState.blinkT);
    // Вязкое «отлипание» в начале -> уверенный плавный подъём -> мягкая доводка с ощущением массы
    const kw = Math.pow(k, 1.32);
    const openEase = kw * kw * (3 - 2 * kw);
    const cAmt = (1 - openEase) * eyeState.blinkTargetClose;
    eyeState.open = 1 - cAmt;
    eyeState.blinkRollY = -0.18 * cAmt;
    eyeState.blinkPupil = k < 0.45
      ? (-0.38 + (k / 0.45) * 0.74) * eyeState.blinkTargetClose
      : (0.36 * (1 - ((k - 0.45) / 0.55) * 0.45)) * eyeState.blinkTargetClose;
    // Мягкий всплеск света в центре шва при раскрытии полностью закрытого глаза
    eyeState.openGlint = (eyeState.blinkTargetClose > 0.9 && k < 0.48)
      ? Math.sin((k / 0.48) * Math.PI) * 0.9
      : 0;
    if (k >= 1) {
      eyeState.open = 1;
      eyeState.blinkRollY = 0;
      eyeState.openGlint = 0;
      if (eyeState.doubleBlink) {
        // Асимметричный второй морг — короче и резче первого!
        eyeState.doubleBlink = false;
        eyeState.blinkKind = 'quick';
        eyeState.blinkTargetClose = 1.0;
        eyeState.blinkDurMul = 0.95;
        eyeState.blinkPhase = 1;
        eyeState.blinkT = 0;
      } else {
        eyeState.blinkKind = 'normal';
        eyeState.blinkTargetClose = 1.0;
        eyeState.blinkPhase = 0;
        eyeState.blinkNext = 6.5 + Math.random() * 7.5;
      }
    }
  }
}

function scheduleResumeCheck() {
  if (resumeTimer || !active || document.hidden || prefersReduced()) return;
  resumeTimer = setTimeout(() => {
    resumeTimer = 0;
    if (!active || animRaf) return;
    if (isReducedOrPaused()) {
      scheduleResumeCheck();
      return;
    }
    lastTs = performance.now();
    animRaf = requestAnimationFrame(tickAbyss);
  }, 450);
}

function tickAbyss(now) {
  animRaf = 0;
  if (!active || !scene) return;
  if (isReducedOrPaused()) {
    lastTs = 0;
    scheduleResumeCheck();
    return;
  }
  const dt = lastTs ? Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000)) : 0.016;
  lastTs = now;

  stepEyeAndBlink(dt);
  renderEyeFrame(scene, eyeState, isBossState);
  renderWaterFrame(scene, eyeState, isBossState);

  animRaf = requestAnimationFrame(tickAbyss);
}

// ============================================================================
// ПУБЛИЧНЫЙ API ДЛЯ bg.js И render.js:
// mount / unmount / setBoss / setProgress / onHit / onKill / onSpawn / onHeroHit
// ============================================================================

export function setAbyssBoss(boss) {
  const next = !!boss;
  if (next === isBossState) return;
  isBossState = next;
  if (next && active) {
    // 6Б: Пробуждение Босса «Ничто» — тяжёлое моргание -> Impact-Frame на открытии!
    eyeState.awakenOnOpen = true;
    eyeState.blinkKind = 'awaken';
    eyeState.blinkTargetClose = 1.0;
    eyeState.blinkDurMul = 1.0;
    eyeState.blinkPhase = 1;
    eyeState.blinkT = 0;
    eyeState.doubleBlink = false;
    eyeState.pleased = 0;
  } else if (!next) {
    eyeState.awakenOnOpen = false;
  }
}

// 3Б: Прогрессивный гнев по kill-dots зоны (0-3 спокойствие -> 4-6 раздражение -> 7-9 ярость -> босс)
export function setAbyssProgress(killsInZone = 0, killsNeeded = 10, boss = false) {
  if (boss) {
    eyeState.wrathStageTarget = 1.0;
    return;
  }
  const frac = Math.max(0, Math.min(1, killsInZone / Math.max(1, killsNeeded)));
  if (frac < 0.35) eyeState.wrathStageTarget = 0.0;
  else if (frac < 0.65) eyeState.wrathStageTarget = 0.34;
  else if (frac < 0.95) eyeState.wrathStageTarget = 0.68;
  else eyeState.wrathStageTarget = 0.92;
}

// 2А: Обычный удар -> деликатный перелив кристаллов; крит / суперкрит / умение -> сужение зрачка + импульс столба
export function onAbyssHit({ crit = false, superCrit = false, ability = false } = {}) {
  if (!active) return;
  if (superCrit) {
    eyeState.hitRipple = Math.min(1, eyeState.hitRipple + 0.65);
    eyeState.focus = Math.min(1, eyeState.focus + 0.68);
    eyeState.beamSurge = Math.min(1, eyeState.beamSurge + 0.65);
    eyeState.crossSurge = Math.min(1, eyeState.crossSurge + 0.35);
    if (!isLowFx()) spawnLidArc(false, 0.72, 0.20);
  } else if (crit || ability) {
    eyeState.hitRipple = Math.min(1, eyeState.hitRipple + 0.45);
    eyeState.focus = Math.min(1, eyeState.focus + 0.45);
    eyeState.beamSurge = Math.min(1, eyeState.beamSurge + 0.42);
  } else {
    // Сдержанная микро-рябь без шума при быстром автоклике!
    eyeState.hitRipple = Math.min(0.38, eyeState.hitRipple + 0.14);
  }
}

// 3А + 4А + 4В + 4Д + 5Б + 7А: Убийство моба -> всплеск аниме-гнева + Impact-Frame + молнии + волна по воде!
export function onAbyssKill({ boss = false } = {}) {
  if (!active) return;
  eyeState.pleased *= 0.15;
  eyeState.wrathSpike = 1.0;
  eyeState.wrathHold = boss ? 0.38 : 0.18;
  eyeState.focus = Math.min(1, eyeState.focus + 0.75);
  eyeState.beamSurge = 1.0;
  eyeState.crossSurge = 1.0;

  const didImpact = triggerImpactFrame(boss, boss ? 1.0 : 0.9);
  if (!isLowFx()) {
    spawnLidArc(true, boss ? 1.1 : 0.95, 0.28);
    if (didImpact || boss) {
      spawnLidArc(false, boss ? 1.0 : 0.85, 0.26);
      spawnEyeLashArc(boss ? 1.1 : 0.95, 0.30, -1);
      spawnEyeLashArc(boss ? 1.05 : 0.90, 0.28, 1);
    } else {
      // При серии быстрых киллов внутри кулдауна Impact-Frame — без стробоскопа, но с разрядом от Ока!
      spawnEyeLashArc(0.80, 0.24, 0);
    }
  }
  playAbyssSfx('wrath', { v: boss ? 1.05 : 0.9 });
}

// 6А: Спавн нового моба -> короткий взгляд вниз в Готическую Арку + волна призыва по столбу
export function onAbyssSpawn({ boss = false } = {}) {
  if (!active || boss) return;
  eyeState.summonLook = 1.0;
  eyeState.summonPulse = 1.0;
  eyeState.beamSurge = Math.max(eyeState.beamSurge, 0.52);
}

// 6В: Урон по герою или смерть -> гнев отступает, зрачок злорадно расширяется в тёплом багровом свете
export function onAbyssHeroHit({ died = false } = {}) {
  if (!active) return;
  if (died) {
    eyeState.wrathSpike = 0;
    eyeState.wrathHold = 0;
    eyeState.pleased = 1.0;
  } else {
    eyeState.wrathSpike *= 0.55;
    eyeState.wrathHold = 0;
    eyeState.pleased = Math.max(eyeState.pleased, 0.65);
  }
}

// Тестовый хук для визуальной QA-проверки всех VFX-состояний (используется только в headless-скриптах)
export function setAbyssTestState(patch = {}) {
  if (!scene) return;
  Object.assign(eyeState, patch);
  if (patch.apoc) Object.assign(apocState, patch.apoc);
  seedCrossTipSparks(scene.L);
  if (patch.spawnDemoArcs) {
    for (let i = 0; i < MAX_ARCS; i++) arcPool[i].active = false;
    spawnLidArc(true, 1.05, 0.40);
    spawnLidArc(false, 0.95, 0.40);
    spawnEyeLashArc(1.05, 0.40, -1);
    spawnEyeLashArc(1.05, 0.40, 1);
    spawnEyeLashArc(0.92, 0.36, 0);
    for (let i = 0; i < MAX_ARCS; i++) {
      if (arcPool[i].active) arcPool[i].age = 0.06;
    }
  }
  renderEyeFrame(scene, eyeState, isBossState);
  renderWaterFrame(scene, eyeState, isBossState);
}

export function unmountAbyssScene() {
  active = false;
  apocState.devFlashActive = false;
  for (let i = 0; i < MAX_ARCS; i++) arcPool[i].active = false;
  for (let i = 0; i < MAX_CROSS_SPARKS; i++) crossSparkPool[i].active = false;
  if (animRaf) {
    cancelAnimationFrame(animRaf);
    animRaf = 0;
  }
  if (resumeTimer) {
    clearTimeout(resumeTimer);
    resumeTimer = 0;
  }
  if (resizeTimer) {
    clearTimeout(resizeTimer);
    resizeTimer = 0;
  }
  lastTs = 0;
}

function rebuildSceneBuffers(L) {
  const cloudW = Math.min(768, Math.max(384, Math.round(L.W * 0.40)));
  const cloudH = Math.max(180, Math.round(cloudW * (L.H / L.W)));
  let glClouds = scene ? scene.glClouds : null;
  if (glClouds) glClouds.resize(cloudW, cloudH);
  else glClouds = createWebGLClouds(cloudW, cloudH);

  const skyCv = scene ? scene.skyCv : mkCanvas(cloudW, cloudH);
  skyCv.width = cloudW; skyCv.height = cloudH;
  const skyCtx = skyCv.getContext('2d');

  const a = buildLayerA(L, scene ? scene.a : null, !!glClouds);
  const b = buildLayerB(L, scene ? scene.b : null);
  const c = buildLayerC(L, scene ? scene.c : null);
  const staticRefl = buildStaticWaterReflection(L, a, b);
  const glW = Math.ceil(L.eyeRx * 2.15);
  const glH = Math.ceil(L.eyeRy * 2.25);
  let glEye = scene ? scene.glEye : null;
  if (glEye) glEye.resize(glW, glH);
  else glEye = createWebGLEye(glW, glH);
  const sprites = glEye ? null : bakeIrisSprites(L);
  const eyeCv = scene ? scene.eyeCv : mkCanvas(L.W, L.H);
  eyeCv.width = L.W; eyeCv.height = L.H;
  const waterCv = scene ? scene.waterCv : mkCanvas(L.W, L.H);
  waterCv.width = L.W; waterCv.height = L.H;
  const crossFxCv = scene ? scene.crossFxCv : mkCanvas(L.W, L.H);
  crossFxCv.width = L.W; crossFxCv.height = L.H;
  const crossHaloA = scene && scene.crossHaloA ? scene.crossHaloA : bakeCrossHaloSprite(256, 9091, 0.15);
  const crossHaloB = scene && scene.crossHaloB ? scene.crossHaloB : bakeCrossHaloSprite(256, 9719, 0.85);
  const crossSparkCv = scene && scene.crossSparkCv ? scene.crossSparkCv : bakeCrossSparkSprite(24);
  const waterCtx = waterCv.getContext('2d');
  const reflBuf = mkCanvas(staticRefl.rw, staticRefl.rh);
  const reflCtx = reflBuf.getContext('2d');

  const reflFadeG = reflCtx.createLinearGradient(0, 0, 0, staticRefl.rh);
  reflFadeG.addColorStop(0, 'rgba(6, 1, 4, 0.10)');
  reflFadeG.addColorStop(0.55, 'rgba(5, 1, 4, 0.34)');
  reflFadeG.addColorStop(1, 'rgba(3, 1, 3, 0.74)');

  const waterBedG = waterCtx.createLinearGradient(0, L.horY, 0, L.H);
  waterBedG.addColorStop(0, '#22060c');
  waterBedG.addColorStop(0.20, '#140408');
  waterBedG.addColorStop(0.55, '#080205');
  waterBedG.addColorStop(1, '#030103');

  const waterHorMistG = waterCtx.createLinearGradient(0, L.horY - 2, 0, L.horY + 46 * L.U);
  waterHorMistG.addColorStop(0, 'rgba(135, 26, 28, 0.34)');
  waterHorMistG.addColorStop(0.45, 'rgba(72, 12, 18, 0.14)');
  waterHorMistG.addColorStop(1, 'rgba(0, 0, 0, 0)');

  scene = {
    L, skyCv, skyCtx, glClouds, a, b, c, staticRefl, glEye, sprites, crossHaloA, crossHaloB, crossSparkCv,
    eyeCv, eyeCtx: eyeCv.getContext('2d'),
    waterCv, waterCtx, waterBedG, waterHorMistG,
    crossFxCv, crossFxCtx: crossFxCv.getContext('2d'),
    reflBuf, reflCtx, reflFadeG,
  };
}

export function mountAbyssScene(bgEl, boss = false) {
  unmountAbyssScene();
  hostEl = bgEl;
  isBossState = !!boss;

  const L = computeLayout(bgEl);
  if (!scene || Math.abs(scene.L.W - L.W) > 16 || Math.abs(scene.L.H - L.H) > 16) {
    rebuildSceneBuffers(L);
  }

  const { skyCv, glClouds, a, b, c, eyeCv, waterCv, crossFxCv } = scene;
  const layers = glClouds
    ? [[skyCv, 'a'], [a, 'a'], [eyeCv, 'a'], [waterCv, 'b'], [b, 'b'], [crossFxCv, 'b'], [c, 'c']]
    : [[a, 'a'], [eyeCv, 'a'], [waterCv, 'b'], [b, 'b'], [crossFxCv, 'b'], [c, 'c']];
  for (const [cv, px] of layers) {
    cv.className = 'bg-canvas-layer';
    cv.dataset.px = px;
    cv.setAttribute('aria-hidden', 'true');
  }

  bgEl.innerHTML = '';
  if (glClouds) bgEl.appendChild(skyCv);
  bgEl.appendChild(a);
  bgEl.appendChild(eyeCv);
  const deepSlot = document.createElement('div');
  deepSlot.className = 'bg-deep-slot';
  bgEl.appendChild(deepSlot);
  bgEl.appendChild(waterCv);
  bgEl.appendChild(b);
  bgEl.appendChild(crossFxCv);
  bgEl.appendChild(c);
  const dim = document.createElement('div');
  dim.className = 'bg-bossdim';
  bgEl.appendChild(dim);

  eyeState.open = 1;
  eyeState.blinkPhase = 0;
  seedCrossTipSparks(scene.L);
  renderEyeFrame(scene, eyeState, isBossState);
  renderWaterFrame(scene, eyeState, isBossState);

  active = true;
  bindEventsOnce();
  if (!isReducedOrPaused()) {
    lastTs = performance.now();
    animRaf = requestAnimationFrame(tickAbyss);
  } else {
    scheduleResumeCheck();
  }
}
