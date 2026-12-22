// ============================================================================
// Щит босса: видимый энергетический купол и его взрыв.
//   · купол вокруг босса с шестигранной сеткой, медленным бликом и вращающимся ободком;
//   · появление: купол «собирается» (ободок прорисовывается, сетка вспыхивает), звон;
//   · удары: рябь в точке попадания, пробивающие (крит/способность) бьют ярче и оставляют трещину;
//   · износ: чем меньше щита, тем больше трещин и тем тревожнее мерцание;
//   · взрыв: вспышка, две ударные волны, осколки-грани, купол раздувается и гаснет, тряска, звон стекла.
// Цвет берётся у Владыки (если это его щит) или по умолчанию стальной.
// ============================================================================
import { audioEvent } from './audio.js';

const $ = id => document.getElementById(id);
const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

const DOME = (col) => `
  <svg class="sh-svg" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="sh-grad" cx="50%" cy="46%" r="52%">
        <stop offset="0" stop-color="${col}" stop-opacity="0"/>
        <stop offset=".62" stop-color="${col}" stop-opacity=".07"/>
        <stop offset=".9" stop-color="${col}" stop-opacity=".34"/>
        <stop offset="1" stop-color="#fff" stop-opacity=".55"/>
      </radialGradient>
      <pattern id="sh-hex" width="26" height="22.5" patternUnits="userSpaceOnUse" patternTransform="rotate(8)">
        <path d="M13 0 L26 7.5 L26 15 L13 22.5 L0 15 L0 7.5 Z" fill="none" stroke="${col}" stroke-width=".8" opacity=".55"/>
      </pattern>
      <linearGradient id="sh-sweep" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </linearGradient>
      <clipPath id="sh-clip"><circle cx="100" cy="100" r="92"/></clipPath>
    </defs>
    <circle class="sh-body" cx="100" cy="100" r="92" fill="url(#sh-grad)"/>
    <g clip-path="url(#sh-clip)">
      <rect class="sh-hexes" x="0" y="0" width="200" height="200" fill="url(#sh-hex)"/>
      <rect class="sh-sweep" x="-60" y="0" width="60" height="200" fill="url(#sh-sweep)" transform="skewX(-18)"/>
      <g class="sh-cracks" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">
        <path class="c1" d="M62 38 L78 62 L70 84 L88 104 M78 62 L98 58" stroke-width="1.6"/>
        <path class="c2" d="M150 52 L134 78 L146 98 L128 122 M134 78 L114 80" stroke-width="1.6"/>
        <path class="c3" d="M84 160 L100 138 L96 118 L116 100 M100 138 L124 146" stroke-width="1.8"/>
      </g>
    </g>
    <circle class="sh-rim-glow" cx="100" cy="100" r="92" fill="none" stroke="${col}" stroke-width="5" opacity=".28"/>
    <circle class="sh-rim" cx="100" cy="100" r="92" fill="none" stroke="#fff" stroke-width="1.6" stroke-dasharray="3 9" opacity=".8"/>
    <circle class="sh-rim-solid" cx="100" cy="100" r="92" fill="none" stroke="${col}" stroke-width="2" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/>
  </svg>`;

let shieldUp = false;
let shieldMonster = null;
let lastShieldF = '', lastShieldCrack = '';
let shFormT = 0, shHitT = 0, shBreakT = 0, shShakeT = 0;

function restartCls(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  requestAnimationFrame(() => { if (el.isConnected) el.classList.add(cls); });
}

function autoRemove(el, ms = 900) {
  const rm = () => { if (el.isConnected) el.remove(); };
  el.addEventListener('animationend', rm, { once: true });
  setTimeout(rm, ms);
}

function ensure(col) {
  const enemy = $('enemy'); if (!enemy) return null;
  let el = $('enemy-shield');
  if (!el) {
    el = document.createElement('div'); el.id = 'enemy-shield'; el.className = 'sh-dome hidden';
    el.style.pointerEvents = 'none';
    enemy.appendChild(el);
  }
  if (el.dataset.col !== col) { el.dataset.col = col; el.style.setProperty('--sc', col); el.innerHTML = DOME(col); }
  return el;
}

// вызывать каждый кадр из render: создаёт DOM только когда у босса реально есть щит
export function updateShield(s, color = '#8ea4e8') {
  const m = s.monster;
  const up = !!(m && m.boss && m.shieldMax > 0 && m.shieldHp > 0);
  if (!up && !shieldUp) {
    const existing = $('enemy-shield');
    if (existing && !existing.classList.contains('breaking') && !existing.classList.contains('hidden')) {
      existing.classList.add('hidden');
    }
    if (m !== shieldMonster) shieldMonster = m;
    return;
  }
  const el = ensure(color); if (!el) return;
  if (m !== shieldMonster) {
    shieldMonster = m; shieldUp = false; lastShieldF = ''; lastShieldCrack = '';
    clearTimeout(shFormT); clearTimeout(shHitT); clearTimeout(shBreakT);
    el.classList.remove('forming', 'hit', 'breaking');
  }
  if (up) {
    const f = Math.max(0, Math.min(1, m.shieldHp / m.shieldMax));
    const fStr = f.toFixed(2);
    const crack = f < 0.25 ? '3' : f < 0.5 ? '2' : f < 0.75 ? '1' : '0';
    if (fStr !== lastShieldF) { lastShieldF = fStr; el.style.setProperty('--f', fStr); }
    if (crack !== lastShieldCrack) { lastShieldCrack = crack; el.dataset.crack = crack; }
    el.classList.toggle('low', f < 0.25);
    if (!shieldUp) {
      shieldUp = true;
      clearTimeout(shBreakT);
      el.classList.remove('hidden', 'breaking');
      if (!reduce()) {
        restartCls(el, 'forming');
        clearTimeout(shFormT);
        shFormT = setTimeout(() => el.classList.remove('forming'), 1100);
      }
      audioEvent(null, { t: 'shieldup' });
    }
  } else if (shieldUp) {
    shieldUp = false;
    lastShieldF = ''; lastShieldCrack = '';
    if (!el.classList.contains('breaking')) el.classList.add('hidden');
  }
}

export function shieldHit(pierce) {
  const el = $('enemy-shield'); if (!el || el.classList.contains('hidden')) return;
  audioEvent(null, { t: 'shieldhit', pierce });
  if (reduce()) return;
  const r = document.createElement('i'); r.className = 'sh-ripple' + (pierce ? ' pierce' : '');
  const ang = Math.random() * Math.PI * 2, d = 18 + Math.random() * 30;
  r.style.left = (50 + Math.cos(ang) * d) + '%'; r.style.top = (50 + Math.sin(ang) * d) + '%';
  el.appendChild(r); autoRemove(r, 700);
  restartCls(el, 'hit');
  clearTimeout(shHitT);
  shHitT = setTimeout(() => el.classList.remove('hit'), 260);
}

export function shieldBreak(color = '#8ea4e8') {
  const battle = $('battle'), enemy = $('enemy'), el = $('enemy-shield');
  if (!battle || !enemy) return;
  if (el) {
    clearTimeout(shFormT); clearTimeout(shHitT); clearTimeout(shBreakT);
    el.classList.remove('hidden', 'forming', 'hit'); el.classList.add('breaking');
    shBreakT = setTimeout(() => { el.classList.remove('breaking'); el.classList.add('hidden'); }, 700);
  }
  shieldUp = false; lastShieldF = ''; lastShieldCrack = '';
  if (reduce()) return;
  const br = battle.getBoundingClientRect(), er = enemy.getBoundingClientRect();
  const cx = er.left - br.left + er.width / 2, cy = er.top - br.top + er.height / 2;
  const fl = document.createElement('div'); fl.className = 'sh-flash'; fl.style.setProperty('--sc', color);
  fl.style.background = `radial-gradient(circle at ${cx}px ${cy}px, #fff 0, ${color} 14%, transparent 52%)`;
  battle.appendChild(fl); autoRemove(fl, 800);
  [0, 140].forEach((d, i) => {
    const w = document.createElement('i'); w.className = 'sh-wave'; w.style.cssText = `left:${cx}px;top:${cy}px;--sc:${color};animation-delay:${d}ms;--w:${i ? 300 : 230}px`;
    battle.appendChild(w); autoRemove(w, 1000);
  });
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const dist = 70 + Math.random() * 90, size = 12 + Math.random() * 22;
    const s = document.createElement('i'); s.className = 'sh-shard';
    const tri = [[0, 0], [100, 12 + Math.random() * 30], [20 + Math.random() * 40, 100]];
    s.style.cssText = `left:${cx}px;top:${cy}px;width:${size}px;height:${size}px;--sc:${color};clip-path:polygon(${tri.map(p => p[0] + '% ' + p[1] + '%').join(',')})`;
    battle.appendChild(s);
    const dx = Math.cos(a) * dist, dy = Math.sin(a) * dist, rot = (Math.random() - 0.5) * 720, grav = 40 + Math.random() * 50;
    s.animate([
      { transform: 'translate(-50%,-50%) scale(1) rotate(0deg)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx * 0.7}px), calc(-50% + ${dy * 0.7}px)) scale(1) rotate(${rot * 0.6}deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + grav}px)) scale(.4) rotate(${rot}deg)`, opacity: 0 },
    ], { duration: 720 + Math.random() * 420, easing: 'cubic-bezier(.2,.7,.3,1)', delay: Math.random() * 40 }).onfinish = () => s.remove();
  }
  restartCls(battle, 'sh-shake');
  clearTimeout(shShakeT);
  shShakeT = setTimeout(() => battle.classList.remove('sh-shake'), 380);
}

// ============================================================================
// Энергетический щит-бафф героя («Последний вздох»: 5 с неуязвимости).
//   · купол вокруг портрета, по ободку бежит таймер (сколько щита осталось);
//   · пока щит держится, по куполу время от времени бежит рябь: это поглощённые удары;
//   · перед концом (последние 1.5 с) купол мигает, на исходе взрывается: вспышка, волна, осколки.
// ============================================================================
const HERO_COL = '#7fe8b8';
const HERO_DOME = (col) => `
  <svg class="sh-svg hs-svg" viewBox="0 0 200 200" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="hs-grad" cx="50%" cy="46%" r="62%">
        <stop offset="0" stop-color="${col}" stop-opacity="0"/><stop offset=".7" stop-color="${col}" stop-opacity=".1"/>
        <stop offset=".95" stop-color="${col}" stop-opacity=".38"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/>
      </radialGradient>
      <pattern id="hs-hex" width="22" height="19" patternUnits="userSpaceOnUse" patternTransform="rotate(8)">
        <path d="M11 0 L22 6.3 L22 12.7 L11 19 L0 12.7 L0 6.3 Z" fill="none" stroke="${col}" stroke-width=".7" opacity=".5"/>
      </pattern>
      <clipPath id="hs-clip"><rect x="3" y="3" width="194" height="194" rx="34"/></clipPath>
    </defs>
    <rect class="sh-body" x="3" y="3" width="194" height="194" rx="34" fill="url(#hs-grad)"/>
    <g clip-path="url(#hs-clip)">
      <rect class="sh-hexes" x="0" y="0" width="200" height="200" fill="url(#hs-hex)" opacity=".7"/>
    </g>
    <rect class="sh-rim-glow" x="3" y="3" width="194" height="194" rx="34" fill="none" stroke="${col}" stroke-width="5" vector-effect="non-scaling-stroke" opacity=".3"/>
    <rect class="hs-timer-bg" x="3" y="3" width="194" height="194" rx="34" fill="none" stroke="#fff" stroke-width="1" vector-effect="non-scaling-stroke" opacity=".25"/>
    <rect class="hs-timer" x="3" y="3" width="194" height="194" rx="34" fill="none" stroke="${col}" stroke-width="3" vector-effect="non-scaling-stroke" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0" stroke-linecap="round"/>
  </svg>`;

let heroUp = false, heroPrevT = 0, heroLastDash = '';
let hsFormT = 0, hsHitT = 0, hsBreakT = 0;

function ensureHero() {
  const host = document.querySelector('.hero-banner'); if (!host) return null;
  let el = $('hero-shield');
  if (!el) {
    el = document.createElement('div'); el.id = 'hero-shield'; el.className = 'hs-dome hidden';
    el.style.setProperty('--sc', HERO_COL); el.innerHTML = HERO_DOME(HERO_COL);
    el._timer = el.querySelector('.hs-timer');
    host.appendChild(el);
  } else if (el.parentElement !== host) host.appendChild(el);
  return el;
}

export function updateHeroShield(s) {
  const t = s.buffs.breathT || 0, up = t > 0;
  if (!up && !heroUp) {
    heroPrevT = t;
    return;
  }
  const el = ensureHero(); if (!el) return;
  if (up) {
    const f = Math.max(0, Math.min(1, t / 5));
    const dash = (100 * (1 - f)).toFixed(1);
    if (dash !== heroLastDash && el._timer) {
      heroLastDash = dash;
      el._timer.style.strokeDashoffset = dash;
    }
    el.classList.toggle('ending', t < 1.5);
    if (!heroUp) {
      heroUp = true;
      clearTimeout(hsBreakT);
      el.classList.remove('hidden', 'breaking');
      if (!reduce()) {
        restartCls(el, 'forming');
        clearTimeout(hsFormT);
        hsFormT = setTimeout(() => el.classList.remove('forming'), 420);
      }
      audioEvent(null, { t: 'shieldup' });
    }
  } else if (heroUp) {
    heroUp = false; heroLastDash = '';
    heroShieldBurst(el, heroPrevT > 0);
  }
  heroPrevT = t;
}

// Вызывается строго по реальному тику удара врага из combat.js (событие heroshieldhit)
export function heroShieldHit() {
  if (!heroUp) return;
  const el = $('hero-shield');
  if (el && !el.classList.contains('hidden')) heroShieldRipple(el);
}

function heroShieldRipple(el) {
  if (reduce()) return;
  const r = document.createElement('i'); r.className = 'sh-ripple pierce';
  r.style.left = (15 + Math.random() * 70) + '%'; r.style.top = (15 + Math.random() * 60) + '%';
  el.appendChild(r); autoRemove(r, 700);
  restartCls(el, 'hit');
  clearTimeout(hsHitT);
  hsHitT = setTimeout(() => el.classList.remove('hit'), 260);
  audioEvent(null, { t: 'shieldhit', pierce: false });
}

function heroShieldBurst(el, expired) {
  clearTimeout(hsFormT); clearTimeout(hsHitT); clearTimeout(hsBreakT);
  el.classList.remove('forming', 'ending', 'hit'); el.classList.add('breaking');
  hsBreakT = setTimeout(() => { el.classList.remove('breaking'); el.classList.add('hidden'); }, 650);
  audioEvent(null, { t: 'heroshieldend' });
  if (reduce()) return;
  const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const fl = document.createElement('div'); fl.className = 'hs-flash';
  fl.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
  document.body.appendChild(fl); autoRemove(fl, 800);
  [0, 120].forEach((d, i) => {
    const w = document.createElement('i'); w.className = 'hs-wave'; w.style.cssText = `left:${cx}px;top:${cy}px;animation-delay:${d}ms;--w:${i ? 330 : 250}px`;
    document.body.appendChild(w); autoRemove(w, 1000);
  });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.5, dist = 60 + Math.random() * 90, size = 11 + Math.random() * 18;
    const s = document.createElement('i'); s.className = 'hs-shard';
    const tri = [[0, 0], [100, 14 + Math.random() * 30], [18 + Math.random() * 40, 100]];
    const ex = (Math.random() - 0.5) * r.width * 0.9, ey = (Math.random() - 0.5) * r.height * 0.9;   // осколки стартуют с краёв купола
    s.style.cssText = `left:${cx + ex}px;top:${cy + ey}px;width:${size}px;height:${size}px;clip-path:polygon(${tri.map(p => p[0] + '% ' + p[1] + '%').join(',')})`;
    document.body.appendChild(s);
    const dx = Math.cos(a) * dist, dy = Math.sin(a) * dist, rot = (Math.random() - 0.5) * 720;
    s.animate([{ transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 70}px)) scale(.4) rotate(${rot}deg)`, opacity: 0 }],
      { duration: 800 + Math.random() * 400, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => s.remove();
  }
}
