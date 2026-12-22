// ============================================================================
// ЭКРАНЫ УГАСАНИЯ И ПЕРЕРОЖДЕНИЯ (отдельно от экрана смерти).
//  · Угасание  — холодное, тихое: мир выцветает в дымку, «ТЫ УГАС» растворяется пеплом, души поднимаются вверх,
//                отсчёт полученных душ и шкала пути к Перерождению.
//  · Перерождение — горн: белая вспышка, расходящееся кольцо, Клеймо выжигается в центре, «ПЕРЕРОЖДЕНИЕ № N»,
//                «Сгорело / Осталось».
// Оба экрана: клик / Enter / Пробел закрывают после появления кнопки; onClose вызывается один раз.
// ============================================================================
import { assets } from './assets.js';
import { audioDeathTick, audioFadeOpen, audioFadeEnd, audioRebirthOpen, audioRebirthEnd } from './audio.js';

const $ = (id) => document.getElementById(id);
const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
let active = null;

const EPI_FADE = [
  'Пепел остыл. Путь начинается заново.', 'Ты отдал жизнь — Бездна вернула искру.', 'Всё исчезает. Остаётся лишь память о деяниях.',
  'Тишина после огня — тоже часть пути.', 'Угасая, ты становишься глубже.',
];
const EPI_REBIRTH = [
  'Всё сгорело. Осталось лишь Клеймо.', 'Новая плоть, старый шрам.', 'Горн не спрашивает — он переплавляет.',
  'Ты родишься снова, но Бездна узнает тебя по метке.', 'Пепел помнит. Ты — нет. И это милость.',
];
const pick1 = pick;

function toRoman(num) {
  let n = Math.max(1, Math.floor(Number(num) || 1));
  const vals = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let out = '';
  for (const [v, sym] of vals) {
    while (n >= v) { out += sym; n -= v; }
  }
  return out;
}

function countUp(el, to, ms, onTick, token) {
  if (!el || reduce() || to <= 1) {
    if (el) el.textContent = to;
    if (onTick) onTick(to, to);
    return Promise.resolve(true);
  }
  return new Promise((res) => {
    let n = 0; const steps = Math.min(to, 18), per = ms / steps;
    const t = setInterval(() => {
      if (token && token.cancelled || !el.isConnected) { clearInterval(t); res(false); return; }
      n++; const v = Math.round(to * n / steps);
      el.textContent = v; if (onTick) onTick(v, to);
      if (n >= steps) { clearInterval(t); res(true); }
    }, per);
    if (token) token.intervals.push(t);
  });
}

function mount(root, bodyClass, { readyMs, onClose, preview = false }) {
  document.body.appendChild(root);
  document.body.classList.add(bodyClass);
  const token = { cancelled: false, timers: [], intervals: [] };
  active.token = token;
  const close = () => {
    if (!active || active.root !== root) return;
    token.cancelled = true;
    token.timers.forEach(clearTimeout);
    token.intervals.forEach(clearInterval);
    document.removeEventListener('keydown', active.key, true);
    root.classList.add('out'); document.body.classList.remove(bodyClass);
    setTimeout(() => root.remove(), 560);
    if (active.s) {
      const ov = $('overlay');
      active.s.storyPause = !!(active.s.crossroad || active.s.compChoice || (ov && !ov.classList.contains('hidden')));
    }
    active = null;
    if (onClose) onClose();
  };
  const key = (ev) => {
    if (ev.key === 'Escape' && preview) {
      ev.preventDefault(); ev.stopPropagation(); close(); return;
    }
    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Escape') {
      ev.preventDefault(); ev.stopPropagation(); if (root.classList.contains('ready')) close();
    }
  };
  document.addEventListener('keydown', key, true);
  root.querySelector('.ls-btn').addEventListener('click', close);
  const xBtn = root.querySelector('.ls-x');
  if (xBtn) xBtn.addEventListener('click', close);
  active.key = key; active.root = root;
  token.timers.push(setTimeout(() => { if (!token.cancelled) root.classList.add('ready'); }, reduce() ? 200 : readyMs));
  return token;
}

export function isLifeScreenOpen() { return !!active; }

// ---------------------------------------------------------------------------
// УГАСАНИЕ. info: { depth, gained, faded, need, rebirthReady }
export function showFadeScreen(s, info, onClose, opts = {}) {
  if (active) { if (onClose) onClose(); return; }
  const preview = !!opts.preview;
  active = { s };
  s.storyPause = true;
  const letters = [...'ТЫ УГАС'].map((c, i) => c === ' ' ? '<span class="ls-sp"></span>'
    : `<span class="ls-l" style="--i:${i}">${c}</span>`).join('');
  const motes = Array.from({ length: 34 }, () => `<i style="left:${rnd(2, 98).toFixed(1)}%;--s:${rnd(6, 13).toFixed(1)}s;--dl:${rnd(0, 7).toFixed(1)}s;--x:${rnd(-50, 50).toFixed(0)}px;--z:${rnd(2, 6).toFixed(1)}px"></i>`).join('');
  const filled = Math.min(info.faded, info.need);
  const pips = Array.from({ length: info.need }, (_, i) => {
    const cls = i < filled - 1 ? 'on' : (i === filled - 1 ? 'on new' : '');
    return `<i class="${cls}"></i>`;
  }).join('');
  const root = document.createElement('div');
  root.id = 'fade-screen'; root.className = 'life-screen' + (preview ? ' is-preview' : '');
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Ты угас');
  root.innerHTML = `
    ${preview ? '<button type="button" class="ls-x" aria-label="Закрыть предпросмотр" title="Закрыть (Esc)">×</button>' : ''}
    <div class="ls-mist"></div><div class="ls-motes">${motes}</div>
    <div class="ls-inner">
      <div class="ls-rule top"><i></i></div>
      <h1 class="ls-title">${letters}</h1>
      <div class="ls-rule"><i></i></div>
      <div class="ls-epi">«${pick1(EPI_FADE)}»</div>
      <div class="ls-stats">
        <div><span>Глубина этой жизни</span><b>зона ${info.depth}</b></div>
        <div><span>Угасаний всего</span><b>${info.totalFaded ?? info.faded}</b></div>
      </div>
      <div class="ls-reward"><span class="ls-rl">Бездна вернула</span><span class="ls-rv">${assets.soulGem()} +<b id="ls-count">0</b></span><span class="ls-rs">душ в Мемориал Пепла</span></div>
      <div class="ls-path">
        <span>${info.rebirthReady
          ? 'Путь к Перерождению открыт'
          : `До Перерождения: ${info.faded} из ${info.need} угасаний${info.needZone ? ` · зона ${info.bestZone || info.depth} / ${info.needZone}` : ''}`}</span>
        <div class="ls-pips ${info.rebirthReady ? 'full' : ''} ${info.need > 9 ? 'many' : ''}">${pips}</div>
      </div>
      <div class="ls-actions"><button class="ls-btn">${preview ? 'Закрыть' : 'Восстать'}</button></div>
      <div class="ls-hint">${preview ? 'Esc · Enter · Пробел' : 'Enter · Пробел'}</div>
    </div>`;
  const token = mount(root, 'fading-out', { readyMs: 3400, onClose, preview });
  audioFadeOpen();
  token.timers.push(setTimeout(() => {
    if (token.cancelled) return;
    const cntEl = root.querySelector('#ls-count');
    if (!cntEl) return;
    countUp(cntEl, info.gained, 1300, (v) => audioDeathTick(v, info.gained), token).then((ok) => {
      if (!ok || token.cancelled) return;
      audioFadeEnd(); root.classList.add('done');
    });
  }, reduce() ? 100 : 2400));
}

// ---------------------------------------------------------------------------
// Canvas2D VFX для Перерождения: разлом, стягивание пепла, удар выжигания клейма и тлеющие угли.
function startRebirthCanvas(root, token) {
  if (reduce()) return;
  const cv = root.querySelector('.ls-vfx');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;

  let W = 0, H = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const getAnchor = () => {
    const el = root.querySelector('.ls-brand-ico');
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0) return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
    }
    return { x: W * 0.5, y: H * 0.42 };
  };

  // Процедурные трещины разлома, расходящиеся из центра клейма
  const makeCracks = () => {
    const out = [];
    const count = 8;
    for (let i = 0; i < count; i++) {
      const baseAng = (i / count) * Math.PI * 2 + rnd(-0.22, 0.22);
      const maxLen = Math.min(W, H) * rnd(0.24, 0.46);
      const segs = 9;
      const pts = [[0, 0]];
      let x = 0, y = 0, ang = baseAng;
      const branches = [];
      for (let s = 1; s <= segs; s++) {
        const step = (maxLen / segs) * rnd(0.75, 1.25);
        ang += rnd(-0.34, 0.34);
        x += Math.cos(ang) * step;
        y += Math.sin(ang) * step;
        pts.push([x, y]);
        if (s >= 2 && s <= segs - 2 && Math.random() < 0.52) {
          const bAng = ang + (Math.random() < 0.5 ? 1 : -1) * rnd(0.38, 0.72);
          const bLen = step * rnd(0.9, 1.7);
          const bx1 = x + Math.cos(bAng) * bLen * 0.55;
          const by1 = y + Math.sin(bAng) * bLen * 0.55;
          const bx2 = bx1 + Math.cos(bAng + rnd(-0.3, 0.3)) * bLen * 0.55;
          const by2 = by1 + Math.sin(bAng + rnd(-0.3, 0.3)) * bLen * 0.55;
          branches.push({ at: s / segs, pts: [[x, y], [bx1, by1], [bx2, by2]] });
        }
      }
      out.push({ pts, branches, delay: rnd(0, 0.14), w: rnd(1.3, 2.2) });
    }
    return out;
  };
  const cracks = makeCracks();

  // Стягивающиеся к клейму искры (0.15s — 1.28s)
  const gather = Array.from({ length: 56 }, () => {
    const ang = rnd(0, Math.PI * 2);
    const dist = rnd(140, Math.min(W, H) * 0.56);
    return {
      ang, dist,
      startDist: dist,
      spin: rnd(1.1, 2.4) * (Math.random() < 0.5 ? 1 : -1),
      size: rnd(1.3, 2.8),
      hot: Math.random() < 0.45,
      delay: rnd(0.08, 0.55),
    };
  });

  // Искры взрыва при ударе клейма (t = 1.25s)
  const burst = [];
  let burstFired = false;
  const fireBurst = (ax, ay) => {
    burstFired = true;
    for (let i = 0; i < 95; i++) {
      const ang = rnd(0, Math.PI * 2);
      const spd = rnd(90, 560) * (Math.random() < 0.25 ? 1.35 : 1);
      burst.push({
        x: ax + Math.cos(ang) * rnd(0, 18),
        y: ay + Math.sin(ang) * rnd(0, 18),
        px: ax, py: ay,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - rnd(0, 60),
        life: 0,
        maxLife: rnd(0.65, 1.75),
        size: rnd(1.1, 2.8),
        tone: Math.random() < 0.35 ? 'white' : (Math.random() < 0.65 ? 'crimson' : 'ember'),
      });
    }
  };

  // Постоянные тлеющие угли и пепел
  const embers = Array.from({ length: 68 }, () => ({
    x: rnd(0, W),
    y: rnd(0, H),
    vy: rnd(-18, -58),
    vx: rnd(-10, 10),
    size: rnd(1.1, 3.2),
    phase: rnd(0, Math.PI * 2),
    freq: rnd(1.2, 3.2),
    alpha: rnd(0.25, 0.85),
    crimson: Math.random() < 0.62,
  }));

  // Мягкие облака тёмного дыма/пепла
  const wisps = Array.from({ length: 14 }, () => ({
    x: rnd(0, W),
    y: rnd(0, H),
    r: rnd(110, 260),
    vy: rnd(-6, -16),
    vx: rnd(-8, 8),
    a: rnd(0.035, 0.085),
    crimson: Math.random() < 0.55,
  }));

  const t0 = performance.now();
  let lastT = t0;
  let rafId = 0;

  const drawCrackPath = (ax, ay, pts, prog) => {
    const totalSegs = pts.length - 1;
    const f = prog * totalSegs;
    const full = Math.floor(f);
    const rem = f - full;
    ctx.beginPath();
    ctx.moveTo(ax + pts[0][0], ay + pts[0][1]);
    for (let i = 1; i <= full && i <= totalSegs; i++) {
      ctx.lineTo(ax + pts[i][0], ay + pts[i][1]);
    }
    if (full < totalSegs && rem > 0) {
      const p0 = pts[full], p1 = pts[full + 1];
      ctx.lineTo(ax + p0[0] + (p1[0] - p0[0]) * rem, ay + p0[1] + (p1[1] - p0[1]) * rem);
    }
    ctx.stroke();
  };

  const frame = (now) => {
    if (token.cancelled || !cv.isConnected) {
      window.removeEventListener('resize', resize);
      return;
    }
    const t = (now - t0) / 1000;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    ctx.clearRect(0, 0, W, H);
    const { x: ax, y: ay } = getAnchor();

    // 1. Мягкие облака пепла и тления
    ctx.globalCompositeOperation = 'lighter';
    for (const w of wisps) {
      w.y += w.vy * dt;
      w.x += w.vx * dt;
      if (w.y < -w.r) { w.y = H + w.r; w.x = rnd(0, W); }
      const g = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, w.r);
      if (w.crimson) {
        g.addColorStop(0, `rgba(148, 28, 28, ${w.a})`);
        g.addColorStop(1, 'rgba(148, 28, 28, 0)');
      } else {
        g.addColorStop(0, `rgba(110, 126, 152, ${w.a * 0.65})`);
        g.addColorStop(1, 'rgba(110, 126, 152, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Объёмная вспышка при ударе выжигания (t = 1.25s)
    if (t >= 1.24 && !burstFired) fireBurst(ax, ay);
    if (t >= 1.22 && t <= 2.6) {
      const k = (t - 1.22) / 1.38;
      const ease = 1 - Math.pow(1 - Math.min(1, k), 3);
      const alpha = Math.max(0, (1 - k) * (1 - k));
      const rad = 40 + ease * Math.min(W, H) * 0.42;
      const bloom = ctx.createRadialGradient(ax, ay, 0, ax, ay, rad);
      bloom.addColorStop(0, `rgba(255, 226, 214, ${alpha * 0.55})`);
      bloom.addColorStop(0.28, `rgba(196, 52, 42, ${alpha * 0.42})`);
      bloom.addColorStop(0.65, `rgba(122, 22, 24, ${alpha * 0.16})`);
      bloom.addColorStop(1, 'rgba(122, 22, 24, 0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(ax, ay, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Трещины разлома, выгорающие и остывающие
    if (t < 3.6) {
      const impactBoost = t >= 1.22 ? Math.exp(-(t - 1.22) * 2.4) * 0.65 : 0;
      const coolAlpha = t < 1.8 ? 1 : Math.max(0, 1 - (t - 1.8) / 1.8);
      for (const cr of cracks) {
        const lt = t - cr.delay;
        if (lt <= 0) continue;
        const grow = Math.min(1, 1 - Math.pow(1 - Math.min(1, lt / 0.52), 3));
        const a = Math.min(1, coolAlpha * 0.72 + impactBoost);
        if (a <= 0.01) continue;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // внешнее тлеющее свечение
        ctx.strokeStyle = `rgba(186, 42, 34, ${a * 0.42})`;
        ctx.lineWidth = cr.w * 4.2;
        drawCrackPath(ax, ay, cr.pts, grow);
        // раскалённое ядро трещины
        ctx.strokeStyle = `rgba(246, 216, 204, ${a * 0.75})`;
        ctx.lineWidth = cr.w * 0.9;
        drawCrackPath(ax, ay, cr.pts, grow);
        for (const b of cr.branches) {
          if (grow < b.at) continue;
          const bp = Math.min(1, (grow - b.at) / 0.25);
          ctx.strokeStyle = `rgba(196, 48, 38, ${a * 0.45})`;
          ctx.lineWidth = cr.w * 1.4;
          drawCrackPath(ax, ay, b.pts, bp);
        }
      }
    }

    // 4. Стягивающиеся к клейму искры
    if (t < 1.32) {
      for (const g of gather) {
        const lt = t - g.delay;
        if (lt <= 0) continue;
        const dur = Math.max(0.35, 1.26 - g.delay);
        const k = Math.min(1, lt / dur);
        const ease = k * k;
        const dist = g.startDist * (1 - ease);
        const ang = g.ang + g.spin * ease;
        const x = ax + Math.cos(ang) * dist;
        const y = ay + Math.sin(ang) * dist;
        const a = Math.sin(k * Math.PI) * 0.85;
        ctx.fillStyle = g.hot ? `rgba(235, 242, 252, ${a})` : `rgba(210, 68, 56, ${a})`;
        ctx.beginPath();
        ctx.arc(x, y, g.size * (1 - k * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Искры разлёта с хвостами после удара
    for (let i = burst.length - 1; i >= 0; i--) {
      const p = burst[i];
      p.life += dt;
      if (p.life >= p.maxLife) { burst.splice(i, 1); continue; }
      p.px = p.x; p.py = p.y;
      const drag = Math.pow(0.18, dt);
      p.vx *= drag;
      p.vy = p.vy * drag + 55 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const a = Math.max(0, 1 - p.life / p.maxLife);
      ctx.strokeStyle = p.tone === 'white'
        ? `rgba(238, 244, 255, ${a * 0.9})`
        : p.tone === 'crimson'
          ? `rgba(216, 62, 50, ${a * 0.95})`
          : `rgba(186, 198, 218, ${a * 0.75})`;
      ctx.lineWidth = p.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    // 6. Постоянные поднимающиеся угли и серебряный пепел
    for (const e of embers) {
      e.y += e.vy * dt;
      e.x += (e.vx + Math.sin(t * e.freq + e.phase) * 14) * dt;
      if (e.y < -10) { e.y = H + 10; e.x = rnd(0, W); }
      if (e.x < -10) e.x = W + 10;
      if (e.x > W + 10) e.x = -10;
      const flick = 0.55 + 0.45 * Math.sin(t * (e.freq * 2.1) + e.phase);
      const a = e.alpha * flick * Math.min(1, t / 0.8);
      ctx.fillStyle = e.crimson
        ? `rgba(212, 64, 52, ${a})`
        : `rgba(206, 218, 236, ${a * 0.75})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'source-over';
    rafId = requestAnimationFrame(frame);
  };
  rafId = requestAnimationFrame(frame);
  token.timers.push(setTimeout(() => {}, 0));
  const origCancel = () => { cancelAnimationFrame(rafId); window.removeEventListener('resize', resize); };
  token.intervals.push(setInterval(() => { if (token.cancelled) origCancel(); }, 250));
}

// ---------------------------------------------------------------------------
// ПЕРЕРОЖДЕНИЕ. info: { n, brand:{name,desc,icon}, burnedSouls, burnedMemorial, burnedMarks }
export function showRebirthScreen(s, info, onClose, opts = {}) {
  if (active) { if (onClose) onClose(); return; }
  const preview = !!opts.preview;
  active = { s };
  s.storyPause = true;
  const word = 'ПЕРЕРОЖДЕНИЕ';
  const roman = toRoman(info.n);
  const wordLetters = [...word].map((c, i) => `<span class="ls-l" style="--i:${i}">${c}</span>`).join('');
  const romanLetters = [...roman].map((c, i) => `<span class="ls-l" style="--i:${word.length + 1 + i}">${c}</span>`).join('');
  const letters = `${wordLetters}<span class="ls-sp ls-sp-sm"></span>${romanLetters}`;
  const root = document.createElement('div');
  root.id = 'rebirth-screen'; root.className = 'life-screen' + (preview ? ' is-preview' : '');
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', `Перерождение ${roman}`);
  const ashLine = info.ash
    ? `<li>Пепел Перерождений · урон ${info.ash.dmg} · золото ${info.ash.gold} · души ${info.ash.souls}</li>`
    : '';
  const giftLine = info.gift
    ? `<li>Дар Горна «${info.gift.name}»${info.gift.clsName ? ` + класс «${info.gift.clsName}»` : ''}</li>`
    : '';
  const impLine = info.imprint
    ? `<li>Отпечаток «${info.imprint.name}» (${info.imprint.desc})</li>`
    : '';
  const grantChips = [];
  if (info.ash) grantChips.push(`<span class="ls-grant-chip">Пепел: <b>${info.ash.dmg}</b> урон · <b>${info.ash.gold}</b> зол. · <b>${info.ash.souls}</b> душ</span>`);
  if (info.gift) grantChips.push(`<span class="ls-grant-chip gift">Дар Горна: <b>${info.gift.name}</b> — ${info.gift.desc}</span>`);
  if (info.imprint) grantChips.push(`<span class="ls-grant-chip imp">Отпечаток класса: <b>${info.imprint.name}</b> — ${info.imprint.desc}</span>`);
  root.innerHTML = `
    ${preview ? '<button type="button" class="ls-x" aria-label="Закрыть предпросмотр" title="Закрыть (Esc)">×</button>' : ''}
    <div class="ls-flash"></div>
    <canvas class="ls-vfx" aria-hidden="true"></canvas>
    <div class="ls-inner">
      <h1 class="ls-title">${letters}</h1>
      <div class="ls-rule"><i></i></div>
      <div class="ls-brand">
        <div class="ls-brand-ico">
          <div class="ls-halo" aria-hidden="true"></div>
          <div class="ls-brand-svg">${info.brand.icon}</div>
        </div>
        <div class="ls-brand-name">${info.brand.name}</div>
        <div class="ls-brand-desc">${info.brand.desc}</div>
        <div class="ls-brand-tag">${info.brand.purified ? 'Очищенное Клеймо · без штрафа' : 'Клеймо класса · навсегда'}</div>
      </div>
      ${grantChips.length ? `<div class="ls-reborn-grants">${grantChips.join('')}</div>` : ''}
      <div class="ls-epi">«${pick1(EPI_REBIRTH)}»</div>
      <div class="ls-twin">
        <div class="burn"><h3>Сгорело</h3><ul><li>Забег и уровни</li><li>Души${info.burnedSouls ? ` · ${assets.soulGem()}${info.burnedSouls}` : ''}</li><li>Мемориал Пепла</li><li>Пепел узлов Владык</li><li>Шрамы и метки</li></ul></div>
        <div class="keep"><h3>Осталось навсегда</h3><ul><li>Клеймо — навсегда</li>${ashLine}${giftLine}${impLine}<li>Открытые деяния и испытания</li><li>Прожитые классы</li></ul></div>
      </div>
      <div class="ls-actions"><button class="ls-btn">${preview ? 'Закрыть' : 'Начать заново'}</button></div>
      <div class="ls-hint">${preview ? 'Esc · Enter · Пробел' : 'Enter · Пробел'}</div>
    </div>`;
  const token = mount(root, 'reborn', { readyMs: 3800, onClose, preview });
  startRebirthCanvas(root, token);
  audioRebirthOpen();
  token.timers.push(setTimeout(() => { if (!token.cancelled) { audioRebirthEnd(); root.classList.add('done'); } }, reduce() ? 100 : 2600));
}
