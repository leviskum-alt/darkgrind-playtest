// Визуальные эффекты: пепел, летящие числа урона, тряска.
import { getPrefs, onPrefsChange } from './prefs.js';
const fx = () => document.getElementById('fx');
const reduceMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

let enemyRectCache = null;
let enemyRectTs = 0;
function getEnemyRect() {
  const now = performance.now();
  if (enemyRectCache && now - enemyRectTs < 250) return enemyRectCache;
  const enemy = document.getElementById('enemy');
  if (!enemy) return null;
  enemyRectCache = enemy.getBoundingClientRect();
  enemyRectTs = now;
  return enemyRectCache;
}
window.addEventListener('resize', () => { enemyRectCache = null; }, { passive: true });

export function initAsh() {
  const layer = document.getElementById('ash');
  if (!layer || reduceMotion()) return;
  const glyphs = ['·', '˙', '▪', '•'];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 16; i++) {
    const s = document.createElement('span');
    s.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
    s.style.left = Math.random() * 100 + 'vw';
    s.style.fontSize = (4 + Math.random() * 8) + 'px';
    s.style.animationDuration = (10 + Math.random() * 15) + 's';
    s.style.animationDelay = (-Math.random() * 20) + 's';
    s.style.opacity = (0.14 + Math.random() * 0.26).toFixed(2);
    frag.appendChild(s);
  }
  layer.appendChild(frag);
}

// Детализированный серебристый пепел, срывающийся с надписи DARKGRIND (шапка и экран загрузки)
export function attachBrandAsh(brand) {
  if (!brand || brand.querySelector('.brand-ash-cv')) return () => {};
  const cv = document.createElement('canvas');
  cv.className = 'brand-ash-cv';
  cv.setAttribute('aria-hidden', 'true');
  brand.appendChild(cv);
  const ctx = cv.getContext('2d');
  if (!ctx) return () => {};

  const PAD_L = 12, PAD_T = 12, PAD_R = 48, PAD_B = 26;
  let W = 260, H = 66, bw = 190, bh = 28, dpr = 1;
  let raf = 0, last = 0, active = false;

  const rand = (a, b) => a + Math.random() * (b - a);
  const makeShape = (n) => {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rand(-0.22, 0.22);
      const rad = rand(0.55, 1.08);
      pts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
    }
    return pts;
  };

  const parts = [];
  const COUNT = 44;
  function spawn(p, prewarm = false) {
    const r = Math.random();
    const kind = r < 0.48 ? 'flake' : r < 0.85 ? 'dust' : 'cinder';
    p.kind = kind;
    // спавним прямо по контуру букв
    p.x = PAD_L + rand(0.02, 0.98) * bw;
    p.y = PAD_T + rand(0.14, 0.88) * bh;
    p.vx = kind === 'dust' ? rand(5, 13) : kind === 'cinder' ? rand(6.5, 15) : rand(3, 10);
    p.vy = kind === 'cinder' ? rand(-3.5, 2.5) : rand(-1.8, 6.0);
    p.buoy = kind === 'cinder' ? rand(-0.8, 1.8) : rand(1.2, 4.0);
    p.life = kind === 'flake' ? rand(3.2, 5.4) : kind === 'dust' ? rand(2.6, 4.4) : rand(2.0, 3.4);
    p.t = prewarm ? rand(0, p.life) : 0;
    p.size = kind === 'flake' ? rand(0.95, 2.05) : kind === 'dust' ? rand(0.45, 1.0) : rand(0.6, 1.25);
    p.rot = rand(0, Math.PI * 2);
    p.vrot = rand(-2.4, 2.4);
    p.flip = rand(0, Math.PI * 2);
    p.vflip = rand(1.6, 4.2) * (Math.random() < 0.5 ? -1 : 1);
    p.wob = rand(1.8, 4.2);
    p.ph = rand(0, Math.PI * 2);
    p.sway = kind === 'flake' ? rand(4.5, 11) : rand(3, 8);
    p.a = kind === 'flake' ? rand(0.55, 0.92) : kind === 'dust' ? rand(0.32, 0.72) : rand(0.65, 0.95);
    if (kind === 'flake' && !p.shape) p.shape = makeShape(5 + ((Math.random() * 3) | 0));
    if (prewarm) {
      p.x += p.vx * p.t * 0.7;
      p.y += p.vy * p.t * 0.7;
    }
    return p;
  }

  for (let i = 0; i < COUNT; i++) parts.push(spawn({}, true));

  function resize() {
    const r = brand.getBoundingClientRect();
    bw = Math.max(80, Math.round(r.width));
    bh = Math.max(20, Math.round(r.height));
    W = bw + PAD_L + PAD_R;
    H = bh + PAD_T + PAD_B;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function step(now) {
    raf = 0;
    if (!brand.isConnected) { destroy(); return; }
    if (!active || document.hidden) return;
    if (now - last < 32) { raf = requestAnimationFrame(step); return; }
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life || p.x > W + 6 || p.y < -6 || p.y > H + 6) {
        spawn(p, false);
        continue;
      }
      const k = p.t / p.life;
      const swayY = Math.sin(p.t * p.wob + p.ph) * p.sway;
      const swayX = Math.cos(p.t * p.wob * 0.65 + p.ph) * (p.sway * 0.35);
      p.vy += p.buoy * dt;
      p.vx *= 1 - 0.12 * dt;
      p.x += (p.vx + swayX) * dt;
      p.y += (p.vy + swayY) * dt;
      p.rot += p.vrot * dt;
      p.flip += p.vflip * dt;

      const fadeIn = Math.min(1, k / 0.28);
      const fadeOut = k < 0.66 ? 1 : Math.max(0, 1 - Math.pow((k - 0.66) / 0.34, 1.35));
      const alpha = p.a * fadeIn * fadeOut;
      if (alpha <= 0.01) continue;

      if (p.kind === 'flake') {
        const tilt = Math.cos(p.flip);
        const sy = Math.max(0.22, Math.abs(tilt));
        const lit = tilt > 0;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, sy);
        ctx.globalAlpha = alpha;
        // основная чешуйка пепла: светлая серебристая грань или тёмный угольный оборот
        ctx.fillStyle = lit ? '#cfd8e8' : '#555d6e';
        ctx.beginPath();
        const pts = p.shape;
        for (let j = 0; j < pts.length; j++) {
          const px = pts[j][0] * p.size, py = pts[j][1] * p.size;
          if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        if (lit) {
          ctx.strokeStyle = 'rgba(240, 246, 255, 0.55)';
          ctx.lineWidth = 0.45;
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.kind === 'cinder') {
        // тонкая светящаяся серебристо-лунная искра, остывающая в пепел
        const cool = Math.min(1, k * 1.4);
        ctx.globalAlpha = alpha * (1 - cool * 0.35);
        ctx.fillStyle = cool < 0.5 ? '#eef4ff' : '#a8b6ce';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - k * 0.35), 0, Math.PI * 2);
        ctx.fill();
        if (cool < 0.65) {
          ctx.globalAlpha = alpha * (0.35 * (1 - cool));
          ctx.fillStyle = '#dce8ff';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#b4c0d4';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(step);
  }

  function syncActive() {
    const want = !reduceMotion() && getPrefs().fxQuality !== 'low';
    active = want;
    if (!want) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      ctx.clearRect(0, 0, W, H);
    } else if (!raf && !document.hidden) {
      resize();
      last = performance.now();
      raf = requestAnimationFrame(step);
    }
  }

  let ro = null;
  let dead = false;
  const onVis = () => {
    if (document.hidden) { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
    else if (active && !raf && !dead) { last = performance.now(); raf = requestAnimationFrame(step); }
  };
  const unsubPrefs = onPrefsChange(syncActive);
  function destroy() {
    if (dead) return;
    dead = true;
    active = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (ro) { ro.disconnect(); ro = null; }
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVis);
    unsubPrefs();
    if (cv.isConnected) cv.remove();
  }

  resize();
  syncActive();
  if (window.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(brand); }
  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  return destroy;
}

export function initBrandAsh() {
  return attachBrandAsh(document.querySelector('#topbar .brand'));
}

// Красный пепел для предметов «Мифическое+» (как серебристый пепел у лого DARKGRIND,
// но в багрово-алой палитре). Единый rAF-цикл на все видимые элементы; спит, когда их нет.
const mythicHosts = new Map();
let mythicRaf = 0, mythicLast = 0, mythicBound = false;

function makeMythicShape(n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.44;
    const rad = 0.55 + Math.random() * 0.53;
    pts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
  }
  return pts;
}

function spawnMythicPart(inst, p, prewarm) {
  const r = Math.random();
  const kind = r < 0.46 ? 'flake' : r < 0.8 ? 'dust' : 'cinder';
  p.kind = kind;
  p.x = inst.padL + (0.04 + Math.random() * 0.92) * inst.bw;
  p.y = inst.padT + (0.1 + Math.random() * 0.85) * inst.bh;
  p.vx = kind === 'cinder' ? (2 + Math.random() * 11) : (-3 + Math.random() * 12);
  p.vy = kind === 'cinder' ? -(8 + Math.random() * 16) : -(4 + Math.random() * 12);
  p.buoy = -(1.5 + Math.random() * 4.5);
  p.life = kind === 'flake' ? (2.2 + Math.random() * 1.8) : kind === 'dust' ? (1.8 + Math.random() * 1.5) : (1.3 + Math.random() * 1.1);
  p.t = prewarm ? Math.random() * p.life : 0;
  p.size = kind === 'flake' ? (0.9 + Math.random() * 1.25) : kind === 'dust' ? (0.5 + Math.random() * 0.7) : (0.65 + Math.random() * 0.75);
  p.rot = Math.random() * Math.PI * 2;
  p.vrot = (Math.random() - 0.5) * 4.4;
  p.flip = Math.random() * Math.PI * 2;
  p.vflip = (1.6 + Math.random() * 2.8) * (Math.random() < 0.5 ? -1 : 1);
  p.wob = 1.8 + Math.random() * 2.4;
  p.ph = Math.random() * Math.PI * 2;
  p.sway = kind === 'flake' ? (4 + Math.random() * 7) : (2.5 + Math.random() * 5);
  p.a = kind === 'flake' ? (0.55 + Math.random() * 0.38) : kind === 'dust' ? (0.35 + Math.random() * 0.4) : (0.72 + Math.random() * 0.26);
  if (kind === 'flake' && !p.shape) p.shape = makeMythicShape(5 + ((Math.random() * 3) | 0));
  if (prewarm) {
    p.x += p.vx * p.t * 0.55;
    p.y += p.vy * p.t * 0.55;
  }
  return p;
}

function resizeMythicInst(inst) {
  const rect = inst.el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return false;
  const bw = Math.round(rect.width), bh = Math.round(rect.height);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (inst.bw === bw && inst.bh === bh && inst.dpr === dpr) return true;
  inst.bw = bw; inst.bh = bh; inst.dpr = dpr;
  inst.W = bw + inst.padL + inst.padR;
  inst.H = bh + inst.padT + inst.padB;
  inst.cv.width = Math.round(inst.W * dpr);
  inst.cv.height = Math.round(inst.H * dpr);
  inst.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return true;
}

function stepMythicAsh(now) {
  mythicRaf = 0;
  if (document.hidden || reduceMotion() || getPrefs().fxQuality === 'low') return;
  if (now - mythicLast < 16) {
    if (mythicHosts.size > 0) mythicRaf = requestAnimationFrame(stepMythicAsh);
    return;
  }
  const dt = Math.min((now - mythicLast) / 1000, 0.05);
  mythicLast = now;

  for (const [el, inst] of mythicHosts) {
    if (!el.isConnected) {
      inst.cv.remove();
      mythicHosts.delete(el);
      continue;
    }
    if (el.offsetParent === null) continue;
    if (!resizeMythicInst(inst)) continue;
    const { ctx, W, H, dpr, parts } = inst;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life || p.x < -8 || p.x > W + 8 || p.y < -8 || p.y > H + 8) {
        spawnMythicPart(inst, p, false);
        continue;
      }
      const k = p.t / p.life;
      const swayX = Math.sin(p.t * p.wob + p.ph) * p.sway;
      p.vy += p.buoy * dt;
      p.x += (p.vx + swayX) * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.flip += p.vflip * dt;
      const fadeIn = Math.min(1, k / 0.22);
      const fadeOut = k < 0.62 ? 1 : Math.max(0, 1 - Math.pow((k - 0.62) / 0.38, 1.35));
      const alpha = p.a * fadeIn * fadeOut;
      if (alpha <= 0.01) continue;

      if (p.kind === 'flake') {
        const tilt = Math.cos(p.flip);
        const sy = Math.max(0.22, Math.abs(tilt));
        const lit = tilt > 0;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, sy);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = lit ? '#ea4238' : '#581014';
        ctx.beginPath();
        const pts = p.shape;
        for (let j = 0; j < pts.length; j++) {
          const px = pts[j][0] * p.size, py = pts[j][1] * p.size;
          if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        if (lit) {
          ctx.strokeStyle = 'rgba(255, 160, 138, 0.55)';
          ctx.lineWidth = 0.45;
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.kind === 'cinder') {
        const cool = Math.min(1, k * 1.35);
        ctx.globalAlpha = alpha * (1 - cool * 0.35);
        ctx.fillStyle = cool < 0.45 ? '#ffd0be' : '#ff4b38';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - k * 0.3), 0, Math.PI * 2);
        ctx.fill();
        if (cool < 0.7) {
          ctx.globalAlpha = alpha * (0.36 * (1 - cool));
          ctx.fillStyle = '#ff3628';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#c83430';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  if (mythicHosts.size > 0) mythicRaf = requestAnimationFrame(stepMythicAsh);
}

function kickMythicAsh() {
  if (mythicHosts.size === 0 || document.hidden || reduceMotion() || getPrefs().fxQuality === 'low') {
    if (mythicRaf) { cancelAnimationFrame(mythicRaf); mythicRaf = 0; }
    for (const inst of mythicHosts.values()) inst.ctx.clearRect(0, 0, inst.W, inst.H);
    return;
  }
  if (!mythicRaf) {
    mythicLast = performance.now();
    mythicRaf = requestAnimationFrame(stepMythicAsh);
  }
}

export function syncMythicAsh(root = document) {
  if (typeof document === 'undefined' || !root || !root.querySelectorAll) return;
  if (!mythicBound) {
    mythicBound = true;
    onPrefsChange(kickMythicAsh);
    document.addEventListener('visibilitychange', kickMythicAsh);
  }
  for (const [el, inst] of mythicHosts) {
    if (!el.isConnected) { inst.cv.remove(); mythicHosts.delete(el); }
  }
  const nodes = root.querySelectorAll('.mythic-ash-host');
  nodes.forEach((el) => {
    if (mythicHosts.has(el)) return;
    const cv = document.createElement('canvas');
    cv.className = 'mythic-ash-cv';
    cv.setAttribute('aria-hidden', 'true');
    el.appendChild(cv);
    const ctx = cv.getContext('2d');
    if (!ctx) { cv.remove(); return; }
    const big = el.classList.contains('mythic-ash-big');
    const inst = {
      el, cv, ctx,
      padL: big ? 22 : 10, padR: big ? 28 : 16, padT: big ? 24 : 14, padB: big ? 12 : 8,
      bw: 80, bh: 24, W: 110, H: 46, dpr: 1,
      parts: [],
    };
    resizeMythicInst(inst);
    const count = big ? 36 : 18;
    for (let i = 0; i < count; i++) inst.parts.push(spawnMythicPart(inst, {}, true));
    mythicHosts.set(el, inst);
  });
  kickMythicAsh();
}

// летящее число над врагом; cls: '' | 'crit' | 'gold' | 'heal'
const MAX_FLOAT_DMG = 18;
export function floatText(text, cls = '') {
  if (document.hidden) return;
  const layer = fx();
  const r = getEnemyRect();
  if (!layer || !r || !r.width) return;
  // ограничение числа одновременных узлов при спаме кликов
  const existing = layer.getElementsByClassName('dmg');
  while (existing.length >= MAX_FLOAT_DMG) existing[0].remove();
  const el = document.createElement('div');
  el.className = 'dmg ' + cls;
  el.textContent = text;
  el.style.left = (r.left + r.width / 2 + (Math.random() - 0.5) * r.width * 0.7).toFixed(1) + 'px';
  el.style.top = (r.top + r.height * 0.35 + (Math.random() - 0.5) * 30).toFixed(1) + 'px';
  layer.appendChild(el);
  let removed = false;
  const clean = () => { if (!removed) { removed = true; el.remove(); } };
  el.addEventListener('animationend', clean, { once: true });
  // страховка от утечки узлов (reduced-motion или скрытая вкладка)
  setTimeout(clean, reduceMotion() ? 450 : 1200);
}

function restartClass(el, cls, ms) {
  if (!el) return;
  el.classList.remove(cls);
  if (el.__rcRaf && el.__rcRaf[cls]) cancelAnimationFrame(el.__rcRaf[cls]);
  if (!el.__rcRaf) el.__rcRaf = {};
  el.__rcRaf[cls] = requestAnimationFrame(() => {
    el.__rcRaf[cls] = 0;
    el.classList.add(cls);
    if (ms > 0) {
      if (!el.__rcT) el.__rcT = {};
      clearTimeout(el.__rcT[cls]);
      el.__rcT[cls] = setTimeout(() => el.classList.remove(cls), ms);
    }
  });
}

export function flashRes(id) {
  if (document.hidden || reduceMotion()) return;
  restartClass(document.getElementById(id), 'flash', 380);
}

export function logLine(html, cls = '') {
  const log = document.getElementById('log');
  if (!log) return;
  const div = document.createElement('div');
  if (cls) div.className = cls;
  div.innerHTML = html;
  log.appendChild(div);
  while (log.children.length > 3) log.removeChild(log.firstChild); // короткий лог: 3 строки
}
