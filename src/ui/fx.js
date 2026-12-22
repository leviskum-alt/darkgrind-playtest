// ============================================================================
// FX-ДВИЖОК DARKGRIND — частицы, вспышки, растворение, души (Визуал II: В1+В4)
//
// Один canvas внутри #fx (частицы) + DOM-эффекты рядом в #fx (призрак смерти).
// Всё рисуется кодом, без ассетов. Точка входа для игровых событий: playFx().
//   hit/crit — брызги в тинтах биома, у крита — вспышка краёв экрана и волна
//   death    — враг рассыпается пеплом, душа летит к счётчику душ; у босса —
//              кровавая волна и двойная душа
//   gold     — тонкая золотая жилка летит к счётчику золота
//   cast     — кольцо призыва в акценте способности
// Деградация: лимит частиц (вытесняются старейшие), пауза в скрытой вкладке,
// prefers-reduced-motion режет счёт и убирает вспышки.
// ============================================================================

import { playHitFx, playDeathSplit, debugManual, debugAdvance, debugClear } from './hitfx.js';
import { spriteBoxByUrl } from './sprites.js';
import { getPrefs, onPrefsChange } from './prefs.js';

let cv, ctx, W = 0, H = 0, dpr = 1;
let parts = [];
let rafId = 0;
let lastT = 0;
let reduceMotion = false;
let enemyRectCache = null, enemyRectT = 0;

const MAX = 600;

// тинты биомов: [влага (кровь/гниль/прах), тень, искра/акцент]
const TINTS = {
  b0: ['#7d3b30', '#4a2a24', '#c9a227'], // Мёртвый лес: ржавая кровь
  b1: ['#4f6b3a', '#31432e', '#8fae9c'], // Гнилые топи: гниль
  b2: ['#a99e88', '#6b6558', '#e0d6c0'], // Курганы: прах и кость
  b3: ['#7d6b9e', '#463a5c', '#cfc5b0'], // Осквернённый собор: бледный свет
  b4: ['#c96b3c', '#6b3220', '#e8a25c'], // Пепелище: угли
  b5: ['#5c7a9e', '#33415c', '#9db4d6'], // Врата Бездны: холодное сияние
  a:  ['#7a4a9e', '#3c2440', '#b39ad6'], // Бездна
};
const BLOOD = '#7a1f1f';
export const ABILITY_TINT = {
  rage: '#b3352c', crush: '#b3352c', greed: '#c9a227',
  breath: '#cfc5b0', rise: '#8fae9c', karma: '#c96b3c',
};

const fxEl = () => document.getElementById('fx');
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[(Math.random() * arr.length) | 0];

function palette(biome) {
  return TINTS[biome] || (biome && biome[0] === 'a' ? TINTS.a : [BLOOD, '#3c1414', '#c9a227']);
}

function enemyRect() {
  const now = performance.now();
  if (enemyRectCache && now - enemyRectT < 150) return enemyRectCache;
  const el = document.getElementById('enemy');
  enemyRectCache = el ? el.getBoundingClientRect() : null;
  enemyRectT = now;
  return enemyRectCache;
}

// ---- жизнь движка ----

export function initFx() {
  if (cv) return;
  cv = document.createElement('canvas');
  cv.id = 'fx-canvas';
  ctx = cv.getContext('2d');
  fxEl().prepend(cv);
  resize();
  window.addEventListener('resize', resize);
  const mq = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  let sysReduce = !!(mq && mq.matches);
  const syncReduce = () => { reduceMotion = sysReduce || getPrefs().fxQuality === 'low'; };
  syncReduce();
  if (mq && mq.addEventListener) mq.addEventListener('change', e => { sysReduce = e.matches; syncReduce(); });
  onPrefsChange(syncReduce);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && parts.length) { parts.length = 0; ctx.clearRect(0, 0, W, H); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (document.hidden || reduceMotion || e.button !== 0) return;
    const isEnemy = !!(e.target && e.target.closest && e.target.closest('#enemy'));
    const isLocked = !!(e.target && e.target.closest && e.target.closest('.cc-locked, .ab-btn.locked, .ab-btn.wrongpath, :disabled'));
    const col = isLocked ? '#7c8aa3' : isEnemy ? '#d64e3a' : '#c2ccd8';
    spawnRing(e.clientX, e.clientY, 3, isEnemy ? 20 : 14, col, 0.22, isEnemy ? 1.8 : 1.3);
    addSparks(e.clientX, e.clientY, isEnemy ? 4 : 2, col, 0.32);
  }, { passive: true });
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  W = window.innerWidth;
  H = window.innerHeight;
  cv.width = Math.max(1, Math.round(W * dpr));
  cv.height = Math.max(1, Math.round(H * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  enemyRectCache = null;
}

let overwriteIdx = 0;
function spawn(p) {
  if (parts.length >= MAX) {
    parts[overwriteIdx % MAX] = p;
    overwriteIdx = (overwriteIdx + 1) % MAX;
  } else {
    parts.push(p);
  }
  if (!rafId) { lastT = performance.now(); rafId = requestAnimationFrame(step); }
}

function step(t) {
  rafId = 0;
  if (document.hidden) { parts.length = 0; ctx.clearRect(0, 0, W, H); return; }
  const dt = Math.min((t - lastT) / 1000, 0.05);
  lastT = t;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (p.delay > 0) { p.delay -= dt; continue; }
    p.t += dt;
    if (p.t >= p.life) {
      const last = parts.length - 1;
      if (i !== last) parts[i] = parts[last];
      parts.pop();
      continue;
    }
    UPDATE[p.type] && UPDATE[p.type](p, dt);
    DRAW[p.type] && DRAW[p.type](p);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  if (parts.length) rafId = requestAnimationFrame(step);
  else ctx.clearRect(0, 0, W, H);
}

const UPDATE = {
  drop(p, dt) { p.vy += 1500 * dt; p.vx *= 1 - 1.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; },
  spark(p, dt) { p.vx *= 1 - 6 * dt; p.vy *= 1 - 6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; },
  ash(p, dt) { p.x += Math.sin(p.t * p.wob + p.ph) * 16 * dt + p.vx * dt; p.y += p.vy * dt; },
  flake(p, dt) {
    const k = p.t / p.life;
    const sway = Math.sin(p.t * p.wob + p.ph) * p.sway;
    p.vx *= 1 - 0.95 * dt;
    p.vy += p.buoy * dt;
    p.x += (p.vx + sway) * dt;
    p.y += p.vy * dt;
    p.rot += p.vrot * dt * (1 - k * 0.35);
    p.flip += p.vflip * dt;
  },
  needle(p, dt) {
    const sway = Math.sin(p.t * p.wob + p.ph) * 14;
    p.vx *= 1 - 1.4 * dt;
    p.vy += p.buoy * dt;
    p.x += (p.vx + sway) * dt;
    p.y += p.vy * dt;
  },
  ring() {},
  pillar() {},
  sigil(p, dt) { p.rot += p.vrot * dt; },
  fissure() {},
  slashArc() {},
  tendril() {},
  wisp(p, dt) {
    const k = Math.min(p.t / p.life, 1);
    const u = 1 - k;
    p.x = u * u * p.x0 + 2 * u * k * p.cx + k * k * p.x1;
    p.y = u * u * p.y0 + 2 * u * k * p.cy + k * k * p.y1;
  },
};

const DRAW = {
  drop(p) {
    const k = Math.max(0, 1 - p.t / p.life);
    ctx.globalAlpha = Math.min(1, k * 2);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * k), 0, 7);
    ctx.fill();
  },
  spark(p) {
    const k = 1 - p.t / p.life;
    ctx.globalAlpha = k;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = Math.max(0.5, p.size * k);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
    ctx.stroke();
  },
  ash(p) {
    const k = 1 - p.t / p.life;
    ctx.globalAlpha = k * p.a0;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  },
  flake(p) {
    const prog = p.t / p.life;
    const fadeIn = Math.min(1, prog / 0.11);
    const fadeOut = prog < 0.4 ? 1 : Math.max(0, 1 - Math.pow((prog - 0.4) / 0.6, 1.5));
    const k = fadeIn * fadeOut;
    const scale = (0.45 + 0.55 * fadeIn) * (0.35 + 0.65 * fadeOut);
    const tilt = Math.cos(p.flip);
    const sy = scale * (tilt >= 0 ? 1 : -1) * Math.max(0.28, Math.abs(tilt));
    const cs = Math.cos(p.rot), sn = Math.sin(p.rot);
    ctx.setTransform(dpr * cs * scale, dpr * sn * scale, -dpr * sn * sy, dpr * cs * sy, dpr * p.x, dpr * p.y);
    ctx.globalAlpha = k * p.a0;
    ctx.fillStyle = p.core;
    ctx.strokeStyle = '#07040c';
    ctx.lineWidth = 0.75 / Math.max(0.2, scale);
    ctx.beginPath();
    const pts = p.pts;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = k * (0.35 + 0.45 * fadeIn) * 0.55 * p.a0;
    ctx.fillStyle = p.rim;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * 0.82, pts[0].y * 0.82);
    ctx.lineTo(pts[1].x * 0.52, pts[1].y * 0.52);
    ctx.lineTo(0, 0);
    ctx.lineTo(pts[pts.length - 1].x * 0.52, pts[pts.length - 1].y * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },
  needle(p) {
    const prog = p.t / p.life;
    const fadeIn = Math.min(1, prog / 0.1);
    const fadeOut = Math.max(0, 1 - Math.pow(Math.max(0, (prog - 0.25) / 0.75), 1.4));
    const k = fadeIn * fadeOut;
    const fl = 0.72 + 0.28 * Math.sin(p.t * 40 + p.ph);
    const spd = Math.hypot(p.vx, p.vy) || 1;
    const dx = p.vx / spd, dy = p.vy / spd, nx = -dy, ny = dx;
    const tailLen = Math.min(13, Math.max(4.5, spd * 0.1)) * (0.4 + 0.6 * k);
    const tx = p.x - dx * tailLen, ty = p.y - dy * tailLen;
    const hw = p.size * (0.35 + 0.65 * k);
    ctx.globalAlpha = k * 0.14 * fl;
    ctx.strokeStyle = p.glow;
    ctx.lineWidth = hw * 2.4 + 0.6;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.globalAlpha = k * 0.65 * fl;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(p.x + dx * hw * 0.9, p.y + dy * hw * 0.9);
    ctx.lineTo(p.x + nx * hw * 0.65, p.y + ny * hw * 0.65);
    ctx.lineTo(tx, ty);
    ctx.lineTo(p.x - nx * hw * 0.65, p.y - ny * hw * 0.65);
    ctx.closePath();
    ctx.fill();
    if (p.star && k > 0.22) {
      const sr = hw * 1.9 * fl;
      ctx.globalAlpha = k * 0.62 * fl;
      ctx.fillStyle = '#ede4cf';
      ctx.beginPath();
      ctx.moveTo(p.x - sr, p.y); ctx.lineTo(p.x - hw * 0.26, p.y - hw * 0.26);
      ctx.lineTo(p.x, p.y - sr); ctx.lineTo(p.x + hw * 0.26, p.y - hw * 0.26);
      ctx.lineTo(p.x + sr, p.y); ctx.lineTo(p.x + hw * 0.26, p.y + hw * 0.26);
      ctx.lineTo(p.x, p.y + sr); ctx.lineTo(p.x - hw * 0.26, p.y + hw * 0.26);
      ctx.closePath();
      ctx.fill();
    }
  },
  ring(p) {
    const k = p.t / p.life;
    ctx.globalAlpha = (1 - k) * 0.8;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.size * (1 - k) + 0.5;
    ctx.beginPath();
    if (p.ry) ctx.ellipse(p.x, p.y, Math.max(0, p.r0 + (p.r1 - p.r0) * k), Math.max(0, (p.r0 + (p.r1 - p.r0) * k) * p.ry), 0, 0, 7);
    else ctx.arc(p.x, p.y, Math.max(0, p.r0 + (p.r1 - p.r0) * k), 0, 7);
    ctx.stroke();
  },
  pillar(p) {
    const prog = p.t / p.life;
    const hit = Math.min(1, prog / 0.12);
    const fade = prog < 0.28 ? 1 : Math.max(0, 1 - Math.pow((prog - 0.28) / 0.72, 1.35));
    const w = p.w * (0.5 + 0.5 * hit) * (0.45 + 0.55 * fade);
    const top = p.y - p.h;
    const tipY = top + p.h * Math.min(1, hit * 1.15);
    const g = ctx.createLinearGradient(0, top, 0, p.y);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.22, p.outer);
    g.addColorStop(0.86, p.outer);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = fade * 0.36;
    ctx.fillStyle = g;
    ctx.fillRect(p.x - w * 1.55, top, w * 3.1, tipY - top);
    ctx.globalAlpha = fade * 0.78;
    ctx.fillStyle = p.core;
    ctx.fillRect(p.x - w * 0.38, top + p.h * 0.08, w * 0.76, Math.max(0, tipY - top - p.h * 0.08));
    ctx.globalAlpha = fade * 0.95;
    ctx.fillStyle = '#fff5dc';
    ctx.fillRect(p.x - w * 0.14, top + p.h * 0.12, w * 0.28, Math.max(0, tipY - top - p.h * 0.12));
    // ослепительная 4-лучевая звезда в точке удара
    if (hit > 0.7) {
      const sr = w * 2.1 * fade;
      ctx.globalAlpha = fade * 0.85;
      ctx.fillStyle = '#fff5dc';
      ctx.beginPath();
      ctx.moveTo(p.x - sr, p.y - 4); ctx.lineTo(p.x - w * 0.25, p.y - 4 - w * 0.25);
      ctx.lineTo(p.x, p.y - 4 - sr * 1.25); ctx.lineTo(p.x + w * 0.25, p.y - 4 - w * 0.25);
      ctx.lineTo(p.x + sr, p.y - 4); ctx.lineTo(p.x + w * 0.25, p.y - 4 + w * 0.25);
      ctx.lineTo(p.x, p.y - 4 + sr * 0.55); ctx.lineTo(p.x - w * 0.25, p.y - 4 + w * 0.25);
      ctx.closePath();
      ctx.fill();
    }
  },
  sigil(p) {
    const prog = p.t / p.life;
    const pop = Math.min(1, prog / 0.14);
    const fade = Math.max(0, 1 - Math.pow(Math.max(0, (prog - 0.24) / 0.76), 1.3));
    const r = p.r * (0.68 + 0.36 * pop);
    ctx.setTransform(dpr, 0, 0, dpr, dpr * p.x, dpr * p.y);
    ctx.scale(1, p.squash || 1);
    ctx.rotate(p.rot);
    // внешнее и внутреннее кольца
    ctx.globalAlpha = fade * 0.82;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.lw || 1.8;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
    ctx.globalAlpha = fade * 0.45;
    ctx.lineWidth = 1.0;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.84, 0, 7); ctx.stroke();
    // 8 радиальных рунических засечек
    ctx.globalAlpha = fade * 0.68;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
      ctx.lineTo(Math.cos(a) * r * 1.03, Math.sin(a) * r * 1.03);
    }
    ctx.stroke();
    // 8-лучевая звезда / двойной ромб
    const d = r * 0.78;
    ctx.globalAlpha = fade * 0.58;
    ctx.beginPath();
    ctx.moveTo(0, -d); ctx.lineTo(d, 0); ctx.lineTo(0, d); ctx.lineTo(-d, 0); ctx.closePath();
    const s = d * 0.707;
    ctx.moveTo(-s, -s); ctx.lineTo(s, -s); ctx.lineTo(s, s); ctx.lineTo(-s, s); ctx.closePath();
    ctx.stroke();
    if (p.eye) {
      const open = Math.sin(Math.min(1, prog * 2.4) * Math.PI * 0.5);
      const ew = r * 0.64, eh = r * 0.30 * open;
      ctx.globalAlpha = fade * 0.92;
      ctx.fillStyle = 'rgba(20, 14, 6, 0.72)';
      ctx.beginPath();
      ctx.moveTo(-ew, 0); ctx.quadraticCurveTo(0, -eh * 2, ew, 0);
      ctx.quadraticCurveTo(0, eh * 2, -ew, 0);
      ctx.fill();
      ctx.strokeStyle = p.core || '#fff0b8';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = p.core || '#fff0b8';
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(1.5, r * 0.09), Math.max(2.5, eh * 0.85), 0, 0, 7);
      ctx.fill();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },
  fissure(p) {
    const prog = p.t / p.life;
    const grow = Math.min(1, prog / 0.14);
    const fade = prog < 0.25 ? 1 : Math.max(0, 1 - (prog - 0.25) / 0.75);
    ctx.setTransform(dpr, 0, 0, dpr, dpr * p.x, dpr * p.y);
    ctx.scale(1, 0.38);
    // тёмный ударный кратер в центре
    ctx.globalAlpha = fade * 0.55;
    ctx.fillStyle = '#070305';
    ctx.beginPath(); ctx.arc(0, 0, p.r * 0.28 * grow, 0, 7); ctx.fill();
    // светящиеся ветвящиеся трещины
    for (const cr of p.cracks) {
      ctx.globalAlpha = fade * 0.42;
      ctx.strokeStyle = p.glow;
      ctx.lineWidth = cr.w * 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (const pt of cr.pts) ctx.lineTo(pt.x * grow, pt.y * grow);
      ctx.stroke();
      ctx.globalAlpha = fade * 0.92;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = cr.w * 0.85;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (const pt of cr.pts) ctx.lineTo(pt.x * grow, pt.y * grow);
      ctx.stroke();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },
  slashArc(p) {
    const prog = p.t / p.life;
    const sweep = Math.min(1, prog / 0.24);
    const fade = prog < 0.26 ? 1 : Math.max(0, 1 - Math.pow((prog - 0.26) / 0.74, 1.3));
    const a0 = p.a0, a1 = p.a0 + (p.a1 - p.a0) * (1 - Math.pow(1 - sweep, 2.5));
    const tail = p.a0 + (p.a1 - p.a0) * Math.max(0, sweep - 0.55) * 0.65;
    ctx.setTransform(dpr, 0, 0, dpr, dpr * p.x, dpr * p.y);
    ctx.rotate(p.rot);
    ctx.lineCap = 'round';
    ctx.globalAlpha = fade * 0.34;
    ctx.strokeStyle = p.glow;
    ctx.lineWidth = p.w * 2.4;
    ctx.beginPath(); ctx.ellipse(0, 0, p.rx, p.ry, 0, tail, a1, p.ccw); ctx.stroke();
    ctx.globalAlpha = fade * 0.88;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.w * 0.72;
    ctx.beginPath(); ctx.ellipse(0, 0, p.rx, p.ry, 0, tail, a1, p.ccw); ctx.stroke();
    ctx.globalAlpha = fade * 0.95;
    ctx.strokeStyle = p.core || '#fff0e6';
    ctx.lineWidth = Math.max(1.2, p.w * 0.24);
    ctx.beginPath(); ctx.ellipse(0, 0, p.rx, p.ry, 0, a0 + (a1 - a0) * 0.35, a1, p.ccw); ctx.stroke();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },
  tendril(p) {
    const prog = p.t / p.life;
    const grow = Math.min(1, prog / 0.28);
    const fade = prog < 0.35 ? 1 : Math.max(0, 1 - (prog - 0.35) / 0.65);
    const x1 = p.x0 + (p.x1 - p.x0) * grow;
    const y1 = p.y0 + (p.y1 - p.y0) * grow;
    const cx = p.x0 + (p.cx - p.x0) * grow;
    const cy = p.y0 + (p.cy - p.y0) * grow;
    ctx.globalAlpha = fade * 0.30;
    ctx.strokeStyle = p.glow;
    ctx.lineWidth = p.w * 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.stroke();
    ctx.globalAlpha = fade * 0.90;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.w * fade;
    ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.stroke();
    if (p.orb && grow > 0.2) {
      ctx.globalAlpha = fade * 0.85;
      ctx.fillStyle = '#e8fff2';
      ctx.beginPath(); ctx.arc(x1, y1, p.w * 1.15, 0, 7); ctx.fill();
    }
  },
  wisp(p) {
    const k = p.t / p.life;
    const flick = 0.75 + 0.25 * Math.sin(p.t * 24 + p.ph);
    ctx.globalAlpha = k < 0.15 ? k / 0.15 : (1 - k) * 1.1;
    ctx.fillStyle = p.halo;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0, p.size * 2.4 * flick), 0, 7);
    ctx.fill();
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0, p.size * flick), 0, 7);
    ctx.fill();
  },
};

// ---- конструкторы эффектов ----

function addDrops(r, n, pal, power) {
  for (let i = 0; i < n; i++) {
    spawn({
      type: 'drop',
      x: r.left + rand(0.15, 0.85) * r.width,
      y: r.top + rand(0.2, 0.7) * r.height,
      vx: rand(-1, 1) * 170 * power,
      vy: rand(-330, -50) * power,
      size: rand(1.4, 3.4) * power,
      life: rand(0.35, 0.7),
      t: 0,
      color: Math.random() < 0.75 ? pal[0] : pal[1],
    });
  }
}

function addSparks(x, y, n, color, power) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    const v = rand(120, 340) * power;
    spawn({
      type: 'spark',
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 60 * power,
      size: rand(1.5, 2.6) * power,
      life: rand(0.18, 0.35),
      t: 0,
      color,
    });
  }
}

// Кэш точек силуэта спрайта (в долях [0..1]) для спавна частиц строго с тела врага
const silPtsCache = new Map();
function sampleEnemyPoints(r) {
  const holder = document.getElementById('enemy-icon');
  const img = holder && holder.querySelector('img.sprite');
  if (img && img.complete && img.naturalWidth) {
    const key = img.currentSrc || img.src;
    let pts = silPtsCache.get(key);
    if (!pts) {
      pts = [];
      try {
        const w = Math.min(img.naturalWidth, 96);
        const h = Math.min(img.naturalHeight, 96);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingEnabled = false;
        g.drawImage(img, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          if (d[(y * w + x) * 4 + 3] > 140) pts.push([(x + 0.5) / w, (y + 0.5) / h]);
        }
      } catch (e) { pts = []; }
      if (pts.length) silPtsCache.set(key, pts);
    }
    if (pts.length) {
      const ir = img.getBoundingClientRect();
      const box = ir.width ? ir : r;
      return () => {
        const [u, v] = pts[(Math.random() * pts.length) | 0];
        return [box.left + u * box.width, box.top + v * box.height];
      };
    }
  }
  // фолбэк для SVG (Владыки, Врата): органический эллипс в центре рамки
  return () => {
    const a = rand(0, Math.PI * 2);
    const rad = Math.sqrt(Math.random());
    return [
      r.left + r.width * (0.5 + Math.cos(a) * rad * 0.34),
      r.top + r.height * (0.5 + Math.sin(a) * rad * 0.42),
    ];
  };
}

function makeFlakePoly(size) {
  const n = Math.random() < 0.5 ? 5 : 6;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.26, 0.26);
    const rad = size * rand(0.55, 1.15);
    pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad * rand(0.65, 1.05) });
  }
  return pts;
}

// Восходящие мелкие осколки праха и микро-иглы в стиле hitfx.js
function addDeathAsh(r, pal, boss, mul, ptFn) {
  const ptAt = ptFn || sampleEnemyPoints(r);
  const flakes = Math.round((boss ? 105 : 58) * mul);
  const needles = Math.round((boss ? 56 : 32) * mul);

  const evapDur = boss ? 0.16 : 0.12;
  for (let i = 0; i < flakes; i++) {
    const [x, y] = ptAt();
    const size = rand(1.3, boss ? 2.4 : 2.0);
    const delay = Math.pow(i / flakes, 1.3) * evapDur;
    spawn({
      type: 'flake',
      x, y,
      delay,
      vx: rand(-28, 28),
      vy: rand(-68, -18),
      buoy: rand(-30, -12),
      sway: rand(8, 22),
      wob: rand(2.5, 4.8),
      ph: rand(0, Math.PI * 2),
      size,
      pts: makeFlakePoly(size),
      rot: rand(0, Math.PI * 2),
      vrot: rand(-5.5, 5.5),
      flip: rand(0, Math.PI * 2),
      vflip: rand(3.0, 6.5),
      life: rand(0.7, 1.35),
      t: 0,
      a0: rand(0.8, 0.98),
      core: Math.random() < 0.5 ? (pal[0] || '#9db4d6') : '#7d7466',
      rim: boss && Math.random() < 0.4 ? '#e6a89c' : '#cfc5b0',
    });
  }

  for (let i = 0; i < needles; i++) {
    const [x, y] = ptAt();
    const col = boss && Math.random() < 0.45 ? '#ff5a40' : (pal[1] || '#cfe8ff');
    const delay = Math.pow(i / needles, 1.2) * evapDur;
    spawn({
      type: 'needle',
      x, y,
      delay,
      vx: rand(-32, 32),
      vy: rand(-125, -48),
      buoy: rand(-45, -20),
      wob: rand(3.5, 6.5),
      ph: rand(0, Math.PI * 2),
      size: rand(0.65, boss ? 1.15 : 0.95),
      life: rand(0.5, 0.95),
      t: 0,
      color: col,
      glow: boss ? '#ff2238' : (pal[0] || '#4f9dff'),
      star: Math.random() < (boss ? 0.35 : 0.18),
    });
  }
}

function addNameAsh(nr, pal, boss, mul) {
  if (!nr || nr.width < 12 || nr.height < 6) return;
  const dustCount = Math.round((boss ? 58 : 38) * mul);
  const flakeCount = Math.round((boss ? 28 : 18) * mul);
  const burnDur = 0.72;
  const dustPal = ['#d4dce8', '#b6c0d0', '#8c96a6', '#6c7482'];
  // рассыпание в прах и пыль слева направо — частицы рождаются на линии тления и медленно уплывают вверх
  for (let i = 0; i < dustCount; i++) {
    const u = (i + Math.random()) / Math.max(1, dustCount);
    const delay = u * burnDur + rand(0, 0.08);
    const x = nr.left + (0.08 + u * 0.84) * nr.width;
    const y = nr.top + rand(0.16, 0.86) * nr.height;
    spawn({
      type: 'ash',
      x, y,
      delay,
      vx: rand(-5, 9),
      vy: rand(-22, -7),
      size: rand(0.65, 1.45),
      life: rand(1.7, 2.9),
      t: 0,
      a0: rand(0.35, 0.78),
      wob: rand(1.4, 3.2),
      ph: rand(0, Math.PI * 2),
      color: pick(dustPal),
    });
  }
  for (let i = 0; i < flakeCount; i++) {
    const u = (i + Math.random()) / Math.max(1, flakeCount);
    const delay = u * burnDur + rand(0, 0.09);
    const x = nr.left + (0.08 + u * 0.84) * nr.width;
    const y = nr.top + rand(0.18, 0.84) * nr.height;
    const size = rand(0.85, boss ? 1.75 : 1.5);
    spawn({
      type: 'flake',
      x, y,
      delay,
      vx: rand(-6, 10),
      vy: rand(-26, -9),
      buoy: rand(-7, -2),
      sway: rand(4, 10),
      wob: rand(1.8, 3.6),
      ph: rand(0, Math.PI * 2),
      size,
      pts: makeFlakePoly(size),
      rot: rand(0, Math.PI * 2),
      vrot: rand(-2.2, 2.2),
      flip: rand(0, Math.PI * 2),
      vflip: rand(1.6, 3.8),
      life: rand(1.9, 3.1),
      t: 0,
      a0: rand(0.5, 0.85),
      core: Math.random() < 0.55 ? '#96a0b0' : '#6e7684',
      rim: '#d4dce8',
    });
  }
}

function addAsh(r, n, pal) {
  for (let i = 0; i < n; i++) {
    spawn({
      type: 'ash',
      x: r.left + rand(0.1, 0.9) * r.width,
      y: r.top + rand(0.25, 0.95) * r.height,
      vx: rand(-14, 14),
      vy: rand(-70, -22),
      size: rand(1.5, 4),
      life: rand(0.9, 1.7),
      t: 0,
      a0: rand(0.35, 0.85),
      wob: rand(1.5, 4),
      ph: rand(0, Math.PI * 2),
      color: pick(pal),
    });
  }
}

function spawnRing(x, y, r0, r1, color, life = 0.5, size = 2.5, ry = 0) {
  spawn({ type: 'ring', x, y, r0, r1, size, life, t: 0, color, ry });
}

function makeCracks(r, n = 7) {
  const cracks = [];
  for (let i = 0; i < n; i++) {
    const baseA = (i / n) * Math.PI * 2 + rand(-0.22, 0.22);
    const pts = [];
    const segs = 3;
    for (let s = 1; s <= segs; s++) {
      const dist = r * (s / segs) * rand(0.85, 1.15);
      const a = baseA + rand(-0.26, 0.26);
      pts.push({ x: Math.cos(a) * dist, y: Math.sin(a) * dist });
    }
    cracks.push({ pts, w: rand(1.4, 2.8) });
  }
  return cracks;
}

function playCastFx(ab, r, cx, cy, mul) {
  const ht = hitTarget();
  const tx = ht ? ht.ex : cx;
  const ty = ht ? ht.ey : cy;
  const tw = ht ? Math.max(70, ht.w) : (r ? r.width : 150);
  const th = ht ? Math.max(90, ht.h) : (r ? r.height : 170);
  const footY = ty + th * 0.46;
  const abBtn = document.querySelector(`.ab-btn[data-ab="${ab}"]`);
  const abr = abBtn ? abBtn.getBoundingClientRect() : null;

  if (ab === 'bloodoath') {
    if (abr && !reduceMotion) {
      const bx = abr.left + abr.width / 2, by = abr.top + abr.height / 2;
      spawnRing(bx, by, 8, 56, '#c9382e', 0.44, 2.4);
    }
    const hpBar = document.getElementById('hero-hp-bar') || document.getElementById('hero-panel');
    const hr = hpBar ? hpBar.getBoundingClientRect() : null;
    if (hr && hr.width && !reduceMotion) {
      const mx = hr.left + hr.width * 0.5, my = hr.top + hr.height * 0.5;
      spawnRing(mx, my, 12, hr.width * 0.62, '#c9382e', 0.52, 2.4, 0.28);
      spawn({ type: 'sigil', x: tx, y: footY, r: tw * 0.68, squash: 0.36, rot: 0, vrot: -1.1, lw: 1.8, life: 0.68, t: 0, color: '#c9382e' });
    }
    const nSparks = Math.round(24 * mul);
    for (let i = 0; i < nSparks; i++) {
      spawn({
        type: 'needle', x: tx + rand(-tw * 0.55, tw * 0.55), y: footY + rand(-20, 8),
        vx: rand(-55, 55), vy: rand(-220, -85), buoy: -70, wob: 5.2, ph: rand(0, 6),
        size: rand(0.95, 1.55), life: rand(0.42, 0.72), t: 0,
        color: i % 4 === 0 ? '#f0c89a' : '#c9382e', glow: '#7a1616', star: i % 4 === 0,
      });
    }
    return;
  }

  if (ab === 'rift') {
    if (!reduceMotion) {
      spawn({ type: 'pillar', x: tx, y: footY + 6, w: 28, h: 320, life: 0.58, t: 0, outer: '#6e3ec4', core: '#e4ccff' });
      spawn({ type: 'sigil', x: tx, y: ty, r: tw * 0.64, squash: 0.85, rot: 0, vrot: 1.8, lw: 2.0, life: 0.68, t: 0, color: '#a878ff' });
      spawn({ type: 'fissure', x: tx, y: footY, r: tw * 0.95, cracks: makeCracks(tw * 0.95, 6), life: 0.72, t: 0, delay: 0.04, color: '#b488ff', glow: '#4a2288' });
      spawnRing(tx, ty, 12, tw * 1.1, '#9a72d8', 0.48, 2.8);
    }
    const nShards = Math.round(22 * mul);
    for (let i = 0; i < nShards; i++) {
      const ang = rand(0, Math.PI * 2), spd = rand(90, 240);
      spawn({
        type: 'needle', x: tx + rand(-20, 20), y: ty + rand(-30, 30),
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 40, buoy: 180, wob: 4, ph: rand(0, 6),
        size: rand(0.9, 1.5), life: rand(0.36, 0.62), t: 0,
        color: i % 3 === 0 ? '#efe0ff' : '#9a72d8', glow: '#5a30a0', star: i % 3 === 0,
      });
    }
    const en = document.getElementById('enemy');
    if (en && !reduceMotion) { en.classList.remove('hit'); void en.offsetWidth; en.classList.add('hit'); }
    return;
  }

  if (ab === 'shadowstep') {
    if (abr && !reduceMotion) {
      const bx = abr.left + abr.width / 2, by = abr.top + abr.height / 2;
      spawnRing(bx, by, 8, 54, '#68a8f0', 0.4, 2.2);
    }
    if (!reduceMotion) {
      spawn({ type: 'slashArc', x: tx, y: ty, rx: tw * 0.92, ry: th * 0.46, rot: -0.35, a0: -1.3, a1: 1.2, ccw: false, w: 10, life: 0.3, t: 0, color: '#6ea8f0', glow: '#264470', core: '#e4f2ff' });
      spawn({ type: 'slashArc', x: tx, y: ty, rx: tw * 0.86, ry: th * 0.42, rot: 0.42, a0: 1.25, a1: -1.25, ccw: true, w: 9, life: 0.3, t: 0, delay: 0.08, color: '#8ac0ff', glow: '#264470', core: '#eef6ff' });
      spawnRing(tx, ty, 14, tw * 1.02, '#68a8f0', 0.46, 2.4, 0.45);
    }
    const nWisps = Math.round(20 * mul);
    for (let i = 0; i < nWisps; i++) {
      spawn({
        type: 'needle', x: tx + rand(-tw * 0.65, tw * 0.65), y: ty + rand(-th * 0.4, th * 0.4),
        vx: rand(-130, 130), vy: rand(-160, -40), buoy: -40, wob: 6, ph: rand(0, 6),
        size: rand(0.85, 1.4), life: rand(0.35, 0.65), t: 0,
        color: i % 3 === 0 ? '#e4f2ff' : '#5a8ec9', glow: '#233b60', star: i % 4 === 0,
      });
    }
    return;
  }

  if (ab === 'crush') {
    if (!reduceMotion) {
      // массивный нисходящий полумесяц-сокрушение сверху вниз + разлом земли
      spawn({ type: 'slashArc', x: tx - tw * 0.15, y: ty - th * 0.15, rx: th * 1.05, ry: tw * 0.72, rot: 0.25, a0: -1.45, a1: 0.85, ccw: false, w: 16, life: 0.34, t: 0, color: '#e04834', glow: '#7a1616', core: '#ffead6' });
      spawn({ type: 'fissure', x: tx, y: footY, r: tw * 1.15, cracks: makeCracks(tw * 1.15, 7), life: 0.78, t: 0, delay: 0.06, color: '#ff8a5c', glow: '#8a1b1b' });
      spawnRing(tx, footY, 14, tw * 1.25, '#c93e2e', 0.48, 3.6, 0.36);
      spawnRing(tx, footY, 8, tw * 0.82, '#ffd0a6', 0.34, 2.2, 0.36);
    }
    // каменные осколки и горячие искры разлёта
    const nFlakes = Math.round(16 * mul);
    for (let i = 0; i < nFlakes; i++) {
      const sz = rand(2.2, 4.2);
      spawn({
        type: 'flake', x: tx + rand(-24, 24), y: footY - rand(0, 12), delay: 0.06,
        vx: rand(-210, 210), vy: rand(-240, -70), buoy: 520, sway: 6, wob: 3, ph: rand(0, 6),
        size: sz, pts: makeFlakePoly(sz), rot: rand(0, 6), vrot: rand(-9, 9), flip: rand(0, 6), vflip: rand(4, 8),
        life: rand(0.45, 0.75), t: 0, a0: 0.92, core: '#4a2624', rim: '#e87c54',
      });
    }
    const nNeedles = Math.round(18 * mul);
    for (let i = 0; i < nNeedles; i++) {
      const dir = i % 2 ? 1 : -1;
      spawn({
        type: 'needle', x: tx + rand(-18, 18), y: footY - rand(0, 18), delay: 0.05,
        vx: dir * rand(110, 310), vy: rand(-210, -45), buoy: 420, wob: 3, ph: rand(0, 6),
        size: rand(1.0, 1.6), life: rand(0.32, 0.54), t: 0,
        color: i % 3 === 0 ? '#ffe4cc' : '#e0563c', glow: '#7a1f1f', star: i % 3 === 0,
      });
    }
    const en = document.getElementById('enemy');
    if (en && !reduceMotion) { en.classList.remove('hit'); void en.offsetWidth; en.classList.add('hit'); }
    return;
  }

  if (ab === 'karma') {
    if (!reduceMotion) {
      spawn({ type: 'pillar', x: tx, y: footY + 6, w: 32, h: 360, life: 0.64, t: 0, outer: '#c96b3c', core: '#f0c878' });
      spawn({ type: 'sigil', x: tx, y: footY, r: tw * 0.74, squash: 0.36, rot: 0, vrot: 1.5, lw: 2.0, life: 0.72, t: 0, color: '#e8b85c' });
      spawnRing(tx, footY, 12, tw * 1.05, '#e8b85c', 0.54, 2.6, 0.36);
    }
    const nEmbers = Math.round(24 * mul);
    for (let i = 0; i < nEmbers; i++) {
      spawn({
        type: 'needle', x: tx + rand(-tw * 0.42, tw * 0.42), y: footY - rand(0, th * 0.6),
        vx: rand(-45, 45), vy: rand(-220, -80), buoy: -70, wob: 5.5, ph: rand(0, 6),
        size: rand(0.85, 1.45), life: rand(0.45, 0.8), t: 0,
        color: i % 3 === 0 ? '#fff5dc' : '#e89a48', glow: '#c96b3c', star: i % 3 === 0,
      });
    }
    const en = document.getElementById('enemy');
    if (en && !reduceMotion) { en.classList.remove('hit'); void en.offsetWidth; en.classList.add('hit'); }
    return;
  }

  if (ab === 'rage') {
    if (abr && !reduceMotion) {
      const bx = abr.left + abr.width / 2, by = abr.top + abr.height / 2;
      spawnRing(bx, by, 8, 56, '#b3352c', 0.42, 2.4);
    }
    if (!reduceMotion) {
      // перекрёстные кровавые росчерки ярости поверх арены
      spawn({ type: 'slashArc', x: tx, y: ty, rx: tw * 0.85, ry: th * 0.55, rot: -0.58, a0: -1.1, a1: 1.1, ccw: false, w: 12, life: 0.36, t: 0, color: '#d6342c', glow: '#7a1414', core: '#ffd4c4' });
      spawn({ type: 'slashArc', x: tx, y: ty, rx: tw * 0.85, ry: th * 0.55, rot: 0.58, a0: 1.1, a1: -1.1, ccw: true, w: 12, life: 0.36, t: 0, delay: 0.06, color: '#d6342c', glow: '#7a1414', core: '#ffd4c4' });
      spawnRing(tx, ty, 18, tw * 1.12, '#b3352c', 0.54, 3.2);
    }
    const nSparks = Math.round(26 * mul);
    for (let i = 0; i < nSparks; i++) {
      spawn({
        type: 'needle', x: tx + rand(-tw * 0.72, tw * 0.72), y: footY + rand(-25, 10),
        vx: rand(-70, 70), vy: rand(-250, -100), buoy: -90, wob: 6.5, ph: rand(0, 6),
        size: rand(0.9, 1.5), life: rand(0.4, 0.72), t: 0,
        color: i % 4 === 0 ? '#ffc4b0' : '#d63e32', glow: '#7a1f1f', star: i % 4 === 0,
      });
    }
    return;
  }

  if (ab === 'greed') {
    const gy = ty - th * 0.18;
    if (!reduceMotion) {
      spawn({ type: 'sigil', x: tx, y: gy, r: 56, squash: 1, rot: 0, vrot: 0.65, lw: 2.0, eye: true, life: 0.76, t: 0, color: '#d9b23c', core: '#fff0b8' });
      spawnRing(tx, gy, 18, 92, '#c9a227', 0.52, 2.2);
    }
    addSparks(tx, gy, Math.round(14 * mul), '#e6c660', 0.95);
    flySoul(tx, gy, 'res-gold', Math.max(3, Math.round(6 * mul)), ['#e6c660', '#c9a227'], true);
    return;
  }

  if (ab === 'breath') {
    const hpBar = document.getElementById('hero-hp-bar') || document.getElementById('hero-panel');
    const hr = hpBar ? hpBar.getBoundingClientRect() : null;
    if (hr && hr.width) {
      const mx = hr.left + hr.width * 0.5;
      spawnRing(mx, hr.top + hr.height / 2, 10, hr.width * 0.45, '#7fe8b8', 0.48, 1.8, 0.28);
    } else {
      spawnRing(cx, cy, 8, 60, '#7fe8b8', 0.45, 1.8);
    }
    return;
  }

  if (ab === 'rise') {
    if (!reduceMotion) {
      for (const ox of [-tw * 0.48, 0, tw * 0.48]) {
        spawn({ type: 'sigil', x: tx + ox, y: footY + 4, r: tw * 0.32, squash: 0.34, rot: 0, vrot: ox >= 0 ? 1.2 : -1.2, lw: 1.5, life: 0.65, t: 0, color: '#8fae9c' });
      }
      spawnRing(tx, footY, 12, tw * 1.05, '#8fae9c', 0.54, 2.6, 0.34);
    }
    const nTendrils = reduceMotion ? 3 : 7;
    for (let i = 0; i < nTendrils; i++) {
      const sx = tx + (i - (nTendrils - 1) / 2) * (tw * 0.22) + rand(-8, 8);
      const sy = footY + 6;
      const ex1 = sx + rand(-42, 42);
      const ey1 = sy - rand(105, 175);
      spawn({
        type: 'tendril', x0: sx, y0: sy,
        cx: (sx + ex1) / 2 + rand(-38, 38), cy: (sy + ey1) / 2,
        x1: ex1, y1: ey1, w: rand(2.2, 3.6), orb: true, life: rand(0.5, 0.72), t: 0,
        color: '#b4f0cf', glow: '#4e8a6e',
      });
    }
    const nSouls = Math.round(18 * mul);
    for (let i = 0; i < nSouls; i++) {
      spawn({
        type: 'needle', x: tx + rand(-tw * 0.55, tw * 0.55), y: footY - rand(0, 22),
        vx: rand(-30, 30), vy: rand(-165, -70), buoy: -55, wob: 5, ph: rand(0, 6),
        size: rand(0.8, 1.3), life: rand(0.48, 0.85), t: 0,
        color: '#b4f0cf', glow: '#528e72', star: i % 3 === 0,
      });
    }
    return;
  }

  const tint = ABILITY_TINT[ab] || '#cfc5b0';
  spawnRing(cx, cy, 8, 60, tint, 0.45);
  addSparks(cx, cy, Math.round(5 * mul), tint, 0.7);
}

function flySoul(x0, y0, targetId, n, colors, thin) {
  const el = document.getElementById(targetId);
  if (!el) return;
  const tr = el.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const color = Array.isArray(colors) ? pick(colors) : colors;
    const x1 = tr.left + tr.width * rand(0.3, 0.7);
    const y1 = tr.top + tr.height / 2;
    const mx = (x0 + x1) / 2;
    spawn({
      type: 'wisp',
      x: x0, y: y0, x0, y0, x1, y1,
      cx: mx + rand(-70, 70),
      cy: Math.min(y0, y1) - rand(60, 150),
      size: thin ? rand(1.2, 1.8) : rand(2.2, 3.2),
      life: rand(0.55, 0.8) + i * 0.12,
      t: 0,
      ph: rand(0, Math.PI * 2),
      color,
      halo: thin ? 'rgba(201, 162, 39, 0.25)' : 'rgba(159, 180, 214, 0.22)',
    });
  }
}

function flyXp(x0, y0, mul) {
  const bar = document.getElementById('hero-xp-bar');
  const fill = document.getElementById('hero-xp-fill');
  if (!bar) return;
  const br = bar.getBoundingClientRect();
  if (!br.width) return;
  const rawPct = fill ? parseFloat(fill.style.getPropertyValue('--xp-pct') || '0') : 0;
  const frac = Math.max(0.04, Math.min(0.96, (isNaN(rawPct) ? 0 : rawPct) / 100));
  const x1 = br.left + br.width * frac;
  const y1 = br.top + br.height / 2;
  const life = rand(0.48, 0.68);
  spawn({
    type: 'wisp',
    x: x0, y: y0, x0, y0, x1, y1,
    cx: (x0 + x1) / 2 + rand(-55, 55),
    cy: Math.max(y0, y1) + rand(25, 70),
    size: rand(1.8, 2.6),
    life,
    t: 0,
    ph: rand(0, Math.PI * 2),
    color: '#9dc2ff',
    halo: 'rgba(126, 162, 230, 0.32)',
  });
  setTimeout(() => {
    if (!document.hidden) addSparks(x1, y1, Math.max(2, Math.round(5 * mul)), '#b4d0ff', 0.7);
  }, Math.round(life * 1000));
}

// призрак смерти: копия иконки врага растворяется поверх боевой зоны
function ghostDissolve(r, boss) {
  const icon = document.getElementById('enemy-icon');
  if (!icon || !icon.innerHTML.trim()) return;
  const g = document.createElement('div');
  g.className = 'fx-ghost' + (boss ? ' boss' : '');
  g.innerHTML = icon.innerHTML;
  g.style.left = r.left + 'px';
  g.style.top = r.top + 'px';
  g.style.width = r.width + 'px';
  g.style.height = r.height + 'px';
  fxEl().appendChild(g);
  const remove = () => { if (g.isConnected) g.remove(); };
  g.addEventListener('animationend', remove, { once: true });
  setTimeout(remove, 1100);
}

// ---- взмах мечом: клинок-полумесяц летит из ЦЕНТРА ЭКРАНА во врага, у цели — перспективное рассечение (ui/hitfx.js).
export const FLIGHT_MS = 95;    // подлёт клинка (~78 мс до контакта) + аниме-разрез; числа/звук/тряска синхронизируются с ним
export const hitFxDebug = { manual: debugManual, advance: debugAdvance, clear: debugClear };
let lastDropAt = -1e9;

// видимая часть спрайта врага (по альфа-каналу) — в долях картинки; кэш по src: картинки мобов переиспользуются
const spriteBoxCache = new Map();
function spriteBox(img) {
  const key = img.currentSrc || img.src;
  if (spriteBoxCache.has(key)) return spriteBoxCache.get(key);
  const pre = spriteBoxByUrl(key);
  if (pre) { spriteBoxCache.set(key, pre); return pre; }
  let box = null;
  try {
    const w = img.naturalWidth, h = img.naturalHeight;
    if (w && h) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, w, h).data;
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 >= 0) box = { x0: x0 / w, y0: y0 / h, x1: (x1 + 1) / w, y1: (y1 + 1) / h };
    }
  } catch (e) { box = null; }
  if (box) spriteBoxCache.set(key, box);
  return box;
}

// куда бить: центр видимого тела врага, его размеры и признак босса
function hitTarget() {
  const holder = document.getElementById('enemy-icon') || document.getElementById('enemy');
  if (!holder) return null;
  const img = holder.querySelector('img.sprite');
  const boss = !!holder.querySelector('.mob-sprite.boss');
  if (img) {
    const r = img.getBoundingClientRect(), b = spriteBox(img);
    if (r.width && b) {
      const x0 = r.left + b.x0 * r.width, x1 = r.left + b.x1 * r.width, y0 = r.top + b.y0 * r.height, y1 = r.top + b.y1 * r.height;
      return { ex: (x0 + x1) / 2, ey: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, boss };
    }
  }
  const r = holder.getBoundingClientRect();
  return r.width ? { ex: r.left + r.width / 2, ey: r.top + r.height / 2, w: r.width, h: r.height, boss } : null;
}

function swoosh(crit) {
  const tg = hitTarget();
  if (!tg) return;
  const { ex, ey } = tg;
  const sx = window.innerWidth / 2, sy = window.innerHeight / 2;
  const dx = ex - sx, dy = ey - sy;
  const dist = Math.hypot(dx, dy);
  const MIN_FLIGHT = 260;              // враг обычно у центра экрана — удлиняем разгон, чтобы полёт читался
  let ux, uy;
  // у центра экрана направление «центр → враг» шумное: летим стабильно снизу-слева вверх-вправо
  if (dist < MIN_FLIGHT) { ux = 0.9; uy = -0.43; } else { ux = dx / dist; uy = dy / dist; }
  const stx = dist >= MIN_FLIGHT ? sx : ex - ux * MIN_FLIGHT;
  const sty = dist >= MIN_FLIGHT ? sy : ey - uy * MIN_FLIGHT;
  playHitFx(fxEl(), {
    kind: crit === 'super' ? 'super' : crit ? 'crit' : 'hit',
    sx: stx, sy: sty, ex, ey,
    ang: Math.atan2(ey - sty, ex - stx),
    flight: FLIGHT_MS * 0.82 / 1000,
    w: tg.w,
    h: tg.h,
    boss: tg.boss,
  });
}

// ---- DSL: то, что вызывают игровые события ----

export function playFx(kind, opts = {}) {
  if (document.hidden) return;
  if (!cv) initFx();
  const q = getPrefs().fxQuality;
  const mul = reduceMotion ? 0.35 : q === 'mid' ? 0.6 : 1;
  const r = enemyRect();
  const pal = palette(opts.biome);
  const cx = r ? r.left + r.width / 2 : W / 2;
  const cy = r ? r.top + r.height / 2 : H / 2;

  if (kind === 'hit' || kind === 'crit' || kind === 'supercrit') {
    if (!r) return;
    const sup = kind === 'supercrit';
    const crit = kind === 'crit' || sup;
    if (!reduceMotion) swoosh(sup ? 'super' : crit);
  } else if (kind === 'death') {
    if (!r) return;
    const ptAt = sampleEnemyPoints(r);
    const nameEl = document.getElementById('enemy-name');
    const nr = nameEl ? nameEl.getBoundingClientRect() : null;
    const runDeath = () => {
      if (document.hidden) return;
      const didSplit = !!opts.clickKill && !reduceMotion && playDeathSplit(fxEl(), { boss: !!opts.boss });
      if (!didSplit) ghostDissolve(r, opts.boss);
      addDeathAsh(r, pal, !!opts.boss, mul, ptAt);
      if (nr && !reduceMotion) addNameAsh(nr, pal, !!opts.boss, mul);
      if (opts.boss && !reduceMotion) spawnRing(cx, cy, 20, 140, BLOOD, 0.7, 3.5);
    };
    if (opts.onHit && !reduceMotion) setTimeout(runDeath, Math.round(FLIGHT_MS * 0.72));
    else runDeath();
  } else if (kind === 'lvlup') {
    // без частиц на полосе опыта — только волна, свечение ромба и баннер уровня
  } else if (kind === 'gold') {
    if (!r) return;
    flySoul(cx, cy, 'res-gold', 1, '#c9a227', true);
  } else if (kind === 'cast') {
    playCastFx(opts.ability, r, cx, cy, mul);
  }
}
