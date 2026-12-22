// Полоска HP врага с физикой раскалывающихся осколков (Dead Cells × Dark Souls).
// Красная заливка падает мгновенно (compositor-only scaleX). Потерянный участок
// раскалывается на 1..6 неровных осколков с микро-паузой, импульсом отрыва,
// гравитацией, сопротивлением воздуха, вращением по массе и остыванием в полёте.
// Цикл rAF работает ТОЛЬКО пока летят осколки — в простое 0% CPU.
const BASE_HOLD = 0.085;   // сек зависания перед отрывом
const GRAVITY = 940;       // гравитация, px/с²
const MIN_PX = 2.5;        // минимальная ширина осколка
const MAX_CHUNKS = 24;     // лимит DOM-осколков

let fill = null, bar = null, clip = null, battle = null;
let clipLeft = 0, clipTop = 0, barW = 360, barH = 14;
let reduce = false;
let mon = null;
let shown = 100;
let lastApplied = -1;
let curSeam = null;  // запомненный многоточечный кривой разлом правого края оставшегося HP-бара: [[xPx, yPct], ...]
let lastSeamKey = '';
let last = 0;

// Генерирует живой кривой разлом от верха (0%) до низа (100%): косой скол, V-выемка, ступенька или скошенный угол
function makeCrack(maxD) {
  const d = Math.max(1.5, maxD);
  const mode = Math.random();
  let pts;
  if (mode < 0.30) {
    // Разнообразный косой скол (пологий или крутой, в любую сторону)
    const a = rand(1.4, d);
    pts = Math.random() < 0.5 ? [[a, 0], [0, 100]] : [[0, 0], [a, 100]];
  } else if (mode < 0.62) {
    // V-образный или клиновидный излом (< или >)
    const my = Math.round(rand(28, 72));
    const peak = rand(2.2, d);
    if (Math.random() < 0.5) {
      pts = [[rand(0, peak * 0.35), 0], [peak, my], [rand(0, peak * 0.35), 100]];
    } else {
      pts = [[peak, 0], [rand(0, peak * 0.25), my], [rand(peak * 0.6, peak), 100]];
    }
  } else if (mode < 0.86) {
    // Зигзагообразная кристаллическая трещина (4 точки)
    const y1 = Math.round(rand(24, 44));
    const y2 = Math.round(rand(56, 78));
    const a = rand(1.6, d), b = rand(0, d * 0.45), c = rand(1.4, d), e = rand(0, d * 0.5);
    pts = Math.random() < 0.5
      ? [[a, 0], [b, y1], [c, y2], [e, 100]]
      : [[b, 0], [a, y1], [e, y2], [c, 100]];
  } else {
    // Острый скол угла (ровный участок + резкий скос)
    const my = Math.round(rand(32, 68));
    const a = rand(2.4, d);
    pts = Math.random() < 0.5
      ? [[a, 0], [0, my], [0, 100]]
      : [[0, 0], [0, my], [a, 100]];
  }
  let minX = Infinity, maxX = 0;
  for (const p of pts) { if (p[0] < minX) minX = p[0]; }
  for (const p of pts) {
    p[0] = Math.round((p[0] - minX) * 10) / 10;
    if (p[0] > maxX) maxX = p[0];
  }
  return { pts, maxX };
}
let rafId = 0;
const chunks = [];

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function measureBar() {
  if (!bar) return;
  const host = clip || bar;
  const w = host.clientWidth, h = host.clientHeight;
  if (w > 0) barW = w;
  if (h > 0) barH = h;
  clipLeft = clip ? clip.offsetLeft : 0;
  clipTop = clip ? clip.offsetTop : 0;
}

function applyFill(pct) {
  if (!fill) return;
  const q = Math.round(pct * 20) / 20;
  const hasSeam = q > 0.5 && q < 99.5 && curSeam && curSeam.maxX > 0.05;
  const seamKey = hasSeam ? curSeam.pts.map(p => p[0] + ':' + p[1]).join(',') : '';
  if (q === lastApplied && seamKey === lastSeamKey) return;
  lastApplied = q;
  lastSeamKey = seamKey;
  if (hasSeam && barW > 0) {
    const maxC = curSeam.maxX;
    const extScale = Math.min(1, q / 100 + maxC / barW);
    const invS = 1 / Math.max(0.02, extScale);
    const rightEdge = curSeam.pts.map(([x, y]) => `calc(100% - ${((maxC - x) * invS).toFixed(2)}px) ${y}%`).join(', ');
    fill.style.transform = `scaleX(${extScale.toFixed(4)})`;
    fill.style.clipPath = `polygon(0 0, ${rightEdge}, 0 100%)`;
  } else {
    fill.style.transform = `scaleX(${(q / 100).toFixed(4)})`;
    fill.style.clipPath = '';
  }
}

function clearChunks() {
  for (let i = 0; i < chunks.length; i++) chunks[i].el.remove();
  chunks.length = 0;
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
}

function kickChunkLoop() {
  if (rafId || document.hidden || chunks.length === 0) return;
  last = performance.now();
  rafId = requestAnimationFrame(stepChunks);
}

function stepChunks(now) {
  rafId = 0;
  if (document.hidden) {
    clearChunks();
    return;
  }
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
  last = now;

  // 1. Интеграция каждого осколка
  for (let i = chunks.length - 1; i >= 0; i--) {
    const c = chunks[i];
    c.t += dt;

    // Осколок ещё держится на полоске (волна отлома идёт справа налево)
    if (c.t < c.hold) {
      const p = c.hold > 0 ? Math.min(1, c.t / c.hold) : 1;
      // Крайний левый начинает чуть соскальзывать с кромки бара ещё в конце удержания
      const slip = c.isLeftEdge ? Math.pow(p, 2.2) : Math.pow(p, 3);
      c.x = c.isLeftEdge ? slip * 3.2 : 0;
      c.y = slip * (c.isLeftEdge ? 2.4 : 1.0);
      c.rot = slip * (c.isLeftEdge ? 6.5 : 1.6);
      c.falling = false;
      continue;
    }

    const k = c.t - c.hold;
    const f = k / c.life;
    if (f >= 1) {
      c.el.remove();
      chunks[i] = chunks[chunks.length - 1];
      chunks.pop();
      continue;
    }

    c.falling = true;
    c.vx *= Math.max(0.2, 1 - c.drag * dt);
    c.vy = (c.vy + c.g * dt) * Math.max(0.5, 1 - c.vDrag * dt);
    c.vr *= Math.max(0.4, 1 - 0.55 * dt);
    const flutter = Math.sin(k * c.fFreq + c.ph) * c.fAmp * (1 - f * 0.5);
    c.x += (c.vx + flutter) * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
  }

  // 2. Межосколочные столкновения: левый соскальзывающий кусок физически подталкивает соседей вправо
  const n = chunks.length;
  for (let i = 0; i < n; i++) {
    const a = chunks[i];
    if (!a.falling) continue;
    const ax = a.baseX + a.x;
    const ay = a.baseY + a.y;
    for (let j = i + 1; j < n; j++) {
      const b = chunks[j];
      if (!b.falling) continue;
      const bx = b.baseX + b.x;
      const by = b.baseY + b.y;
      const dx = bx - ax;
      const dy = by - ay;
      const ox = (a.hw + b.hw) - Math.abs(dx);
      if (ox <= 0) continue;
      const oy = (a.hh + b.hh) - Math.abs(dy);
      if (oy <= 0) continue;

      let nx = 0, ny = 0, pen = 0;
      if (ox < oy) {
        nx = dx >= 0 ? 1 : -1;
        pen = ox;
      } else {
        ny = dy >= 0 ? 1 : -1;
        pen = oy;
      }

      const invSum = a.invM + b.invM;
      const corr = pen * 0.65 / invSum;
      a.x -= nx * corr * a.invM;
      a.y -= ny * corr * a.invM;
      b.x += nx * corr * b.invM;
      b.y += ny * corr * b.invM;

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const vn = rvx * nx + rvy * ny;
      if (vn < 0) {
        const rest = 0.42;
        const imp = -(1 + rest) * vn / invSum;
        a.vx -= imp * a.invM * nx;
        a.vy -= imp * a.invM * ny;
        b.vx += imp * b.invM * nx;
        b.vy += imp * b.invM * ny;
        // Крутящий момент от удара по касательной
        const spin = Math.min(95, Math.abs(imp) * 0.85);
        a.vr -= (ny !== 0 ? (dx >= 0 ? 1 : -1) : (dy >= 0 ? -1 : 1)) * spin * a.invM * 0.45;
        b.vr += (ny !== 0 ? (dx >= 0 ? 1 : -1) : (dy >= 0 ? -1 : 1)) * spin * b.invM * 0.55;
      }
    }
  }

  // 3. Применяем трансформ и прозрачность в DOM
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (!c.falling) {
      c.el.style.transform = `translate3d(${c.x.toFixed(1)}px,${c.y.toFixed(1)}px,0) rotate(${c.rot.toFixed(1)}deg)`;
      continue;
    }
    const f = Math.min(1, (c.t - c.hold) / c.life);
    const scale = 1 - f * c.shrink;
    const alpha = f < 0.35 ? 1 : Math.max(0, 1 - Math.pow((f - 0.35) / 0.65, 1.4));
    c.el.style.transform = `translate3d(${c.x.toFixed(1)}px,${c.y.toFixed(1)}px,0) rotate(${c.rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    c.el.style.opacity = alpha.toFixed(2);
  }

  if (chunks.length > 0) rafId = requestAnimationFrame(stepChunks);
}

function pushChunk(c) {
  const limit = document.body && document.body.classList.contains('low-fx') ? 14 : MAX_CHUNKS;
  while (chunks.length >= limit) {
    const oldest = chunks.shift();
    if (oldest) oldest.el.remove();
  }
  (battle || bar).appendChild(c.el);
  chunks.push(c);
}

// Короткая вспышка на линии разлома полоски
function spawnSeamFlash(fromPct) {
  if (reduce || document.hidden || !bar) return;
  if (document.body && document.body.classList.contains('low-fx')) return;
  const x = clipLeft + clamp(fromPct / 100 * barW, 2, barW - 2);
  const s = document.createElement('i');
  s.className = 'hp-seam';
  s.style.left = x.toFixed(1) + 'px';
  s.style.top = (clipTop - 2).toFixed(1) + 'px';
  s.style.height = (barH + 4).toFixed(1) + 'px';
  bar.appendChild(s);
  setTimeout(() => s.remove(), 220);
}

// Разбивает потерянный участок [fromPct, fromPct + wPct] на неровные физические осколки
function spawnShatter(fromPct, wPct, baseHold, isKill = false) {
  if (reduce || document.hidden || !bar) return;
  const totalW = wPct / 100 * barW;
  if (totalW < 0.35) return;

  const lowFx = !!(document.body && document.body.classList.contains('low-fx'));
  let baseLeft = clipLeft, baseTop = clipTop;
  if (battle && (clip || bar)) {
    const cr = (clip || bar).getBoundingClientRect();
    const hr = battle.getBoundingClientRect();
    if (cr.width > 0) {
      barW = cr.width;
      barH = cr.height;
      baseLeft = cr.left - hr.left;
      baseTop = cr.top - hr.top;
    }
  }
  const startX = baseLeft + clamp(fromPct / 100 * barW, 0, Math.max(0, barW - MIN_PX));
  const clampedW = Math.max(MIN_PX, Math.min(totalW, baseLeft + barW - startX));

  // Разнообразное число осколков даже при одинаковом % урона
  let count = 1;
  if (!lowFx) {
    if (clampedW > 130) count = Math.min(7, Math.max(4, Math.round(clampedW / rand(34, 54))));
    else if (clampedW > 55) count = Math.min(5, Math.max(2, Math.round(clampedW / rand(20, 36))));
    else if (clampedW > 18) {
      const r = Math.random();
      count = r < 0.28 ? 1 : (r < 0.78 ? 2 : 3);
    } else if (clampedW > 8) {
      count = Math.random() < 0.42 ? 2 : 1;
    }
  } else if (clampedW > 90) {
    count = 2;
  }

  // Широкий разброс долей (от узкой щепки до крупного куска, но в разумных пределах)
  const weights = [];
  let wSum = 0;
  for (let i = 0; i < count; i++) {
    const wt = rand(0.38, 1.85);
    weights.push(wt);
    wSum += wt;
  }

  let cursorX = startX;
  const tipPx = Math.max(5, Math.round(barH * 0.5));
  const prevSeam = curSeam;

  // Ширины осколков и общие кривые линии разлома между соседями (cracks[0] = левый край, cracks[count] = правый край)
  const widths = [];
  for (let i = 0; i < count; i++) widths.push(Math.max(MIN_PX, (weights[i] / wSum) * clampedW));
  const cracks = new Array(count + 1);
  cracks[0] = fromPct > 0.5 ? makeCrack(Math.min(7.5, widths[0] * 0.38)) : null;
  for (let i = 1; i < count; i++) {
    cracks[i] = makeCrack(Math.min(7.5, Math.min(widths[i - 1], widths[i]) * 0.34));
  }
  cracks[count] = (fromPct + wPct < 98.5 && prevSeam) ? prevSeam : null;
  curSeam = cracks[0];

  for (let i = 0; i < count; i++) {
    const sw = widths[i];
    const el = document.createElement('i');
    el.className = 'hp-chunk';
    el.style.left = cursorX.toFixed(1) + 'px';
    el.style.top = baseTop.toFixed(1) + 'px';
    el.style.width = sw.toFixed(1) + 'px';
    el.style.height = barH + 'px';

    // Собираем полигон осколка: левое и правое рёбра точно повторяют общие кривые разломы (или скосы краёв бара)
    const relL = cursorX - baseLeft;
    const relR = relL + sw;
    const touchesL = relL <= 1.5;
    const touchesR = relR >= barW - 1.5;
    const tip = Math.min(tipPx, sw * (touchesL && touchesR ? 0.45 : 0.72));
    const lCrack = cracks[i];
    const rCrack = cracks[i + 1];
    const pts = [];

    // Правое ребро сверху вниз (0% → 100%)
    if (touchesR) {
      pts.push(`calc(100% - ${tip.toFixed(1)}px) 0%`, '100% 50%', `calc(100% - ${tip.toFixed(1)}px) 100%`);
    } else if (rCrack) {
      const lim = Math.min(rCrack.maxX, sw * 0.44);
      const scl = rCrack.maxX > 0 ? lim / rCrack.maxX : 1;
      for (const [x, y] of rCrack.pts) {
        const inset = ((rCrack.maxX - x) * scl).toFixed(1);
        pts.push(`calc(100% - ${inset}px) ${y}%`);
      }
    } else {
      pts.push('100% 0%', '100% 100%');
    }

    // Левое ребро снизу вверх (100% → 0%)
    if (touchesL) {
      pts.push(`${tip.toFixed(1)}px 100%`, '0% 50%', `${tip.toFixed(1)}px 0%`);
    } else if (lCrack) {
      const lim = Math.min(lCrack.maxX, sw * 0.44);
      const scl = lCrack.maxX > 0 ? lim / lCrack.maxX : 1;
      for (let k = lCrack.pts.length - 1; k >= 0; k--) {
        const [x, y] = lCrack.pts[k];
        pts.push(`${(x * scl).toFixed(1)}px ${y}%`);
      }
    } else {
      pts.push('0% 100%', '0% 0%');
    }

    el.style.clipPath = `polygon(${pts.join(', ')})`;

    // Постепенный отлом СПРАВА НАЛЕВО (i = count-1 отрывается сразу, i = 0 последним соскальзывает с кромки бара)
    const idxFromRight = (count - 1) - i;
    const stepDelay = count > 1 ? Math.min(0.036, 0.145 / (count - 1)) : 0;
    const hold = idxFromRight * stepDelay;
    el.style.setProperty('--hold', hold.toFixed(3) + 's');

    const isLeftEdge = i === 0 && fromPct > 0.5;
    const mass = clamp(sw / 36, 0.45, 2.2);
    const invMass = 1 / Math.sqrt(mass);
    const pop = isKill ? rand(1.06, 1.22) : 1;
    // Крайний левый мягко соскальзывает с кромки живой полоски вправо-вниз и подталкивает соседей
    const vx = isLeftEdge
      ? rand(26, 56) * invMass * pop
      : (Math.random() < 0.42 ? rand(10, 34) : rand(-8, 14)) * invMass * pop;
    const vy = isLeftEdge ? rand(16, 36) : rand(6, 26);
    const vr = isLeftEdge
      ? rand(52, 108) * invMass
      : (vx >= 0 ? 1 : -1) * rand(28, 95) * invMass;

    pushChunk({
      el,
      t: 0,
      hold,
      falling: hold === 0,
      isLeftEdge,
      life: rand(0.68, 0.92),
      baseX: cursorX + sw * 0.5,
      baseY: baseTop + barH * 0.5,
      hw: sw * 0.46,
      hh: barH * 0.46,
      invM: 1 / mass,
      x: 0,
      y: 0,
      vx,
      vy,
      g: GRAVITY * rand(0.88, 1.1) * Math.pow(mass, 0.12),
      drag: rand(1.0, 1.7) * invMass,
      vDrag: rand(0.32, 0.65) * invMass,
      rot: 0,
      vr,
      fFreq: rand(7, 12),
      fAmp: rand(8, 22) * invMass,
      shrink: rand(0.08, 0.15),
      ph: rand(0, Math.PI * 2),
    });

    cursorX += sw;
  }

  if (fromPct > 0.5 && wPct >= 3) spawnSeamFlash(fromPct);
  kickChunkLoop();
}

export function syncEnemyHpBar(s) {
  if (!fill) return;
  const m = s && s.monster;
  if (bar) bar.classList.toggle('is-dead', !m || m.hp <= 0);
  if (m && m.maxHp > 0) {
    const pct = Math.max(0, Math.min(100, m.hp / m.maxHp * 100));
    if (m !== mon) {
      if (mon && shown > 0.3) spawnShatter(0, shown, 0, true);
      mon = m;
      shown = pct;
      curSeam = null;
    } else if (pct < shown - 1e-6) {
      const lost = shown - pct;
      spawnShatter(pct, lost, BASE_HOLD, pct <= 0.1);
      shown = pct;
      if (bar && !reduce) {
        bar.classList.add('hit-pulse');
        clearTimeout(bar._pulseT);
        bar._pulseT = setTimeout(() => bar.classList.remove('hit-pulse'), 90);
      }
    } else if (pct > shown) {
      shown = pct;
      if (pct >= 99.5) curSeam = null;
    }
  } else if (mon) {
    if (shown > 0.3) spawnShatter(0, shown, 0, true);
    mon = null;
    shown = 0;
    curSeam = null;
  }
  applyFill(shown);
}

export function initEnemyHpBar(s) {
  fill = document.getElementById('enemy-hp-fill');
  const ghost = document.getElementById('enemy-hp-ghost');
  if (!fill) return;
  if (ghost) ghost.style.width = '0';
  bar = fill.closest('.hpbar') || fill.parentElement;
  clip = bar ? bar.querySelector('.ehp-clip') : null;
  battle = document.getElementById('battle');
  const mq = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  reduce = !!(mq && mq.matches);
  if (mq && mq.addEventListener) mq.addEventListener('change', e => { reduce = e.matches; });
  measureBar();
  if (window.ResizeObserver && bar) new ResizeObserver(measureBar).observe(bar);
  window.addEventListener('resize', measureBar, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && chunks.length) clearChunks();
  });
  syncEnemyHpBar(s);
}
