// ============================================================================
// ЭФФЕКТЫ ПОЛУЧЕНИЯ УРОНА И НИЗКОГО ЗДОРОВЬЯ ГЕРОЯ (Связка А «Тёмное фэнтези»)
//
// 1) Получение урона — строго по событию `herohit` (дискретный удар врага или кровотечение):
//    - короткий кровавый импульс по краям экрана (#hurt-vignette > .hv-hit);
//    - ответный выпад врага (#enemy — не конфликтует с knockEnemy на #enemy-icon);
//    - лёгкое вздрагивание портрета Полого (.hero-banner / #hero-face);
//    - мелкое тёмно-алое число урона (-N) над портретом героя.
// 2) Низкое здоровье (2 ступени: < 35% тревога, < 18% критическое):
//    - пульсирующая тёмно-багровая виньетка (#hurt-vignette > .hv-low),
//      синхронизированная с сердцебиением из audio.js (а без звука — свой ритм);
//    - при < 18% лёгкое обесцвечивание сцены боя (body.low-hp-crit → #battle);
//    - подсветка спасения (кнопка «Последний вздох» / отступление) — в render.js.
// ============================================================================
import { fmt } from '../game/format.js';
import { cachedHeroMaxHp, heroMaxHp } from '../game/systems.js';
import { isDeathScreenOpen } from './deathscreen.js';
import { isLifeScreenOpen } from './lifescreens.js';

const WARN_FRAC = 0.35;          // порог 1-й ступени (тревога)
const CRIT_FRAC = 0.18;          // порог 2-й ступени (на грани)
const MIN_HIT_GAP_MS = 220;      // защита от наложения, если прилетело 2 события за кадр

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let stateRef = null;
let layer = null, hitEl = null, lowEl = null;
let lastAudioBeatAt = -1e9;
let lastHitAt = -1e9;
let beatPhase = 0;               // 0..1 фаза затухания двойного удара сердца (lub-dub)
let beatPower = 0;               // сила текущего удара
let reduceMotion = false;
let lastWarn = false, lastCrit = false;
let curFrac = 1;
let selfBeatCd = 0;
let rafId = 0, lastFrameT = 0;

function ensureLayer() {
  if (layer && layer.isConnected) return;
  layer = document.getElementById('hurt-vignette');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'hurt-vignette';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = '<div class="hv-low"></div><div class="hv-hit"></div>';
    const vig = document.getElementById('vignette');
    if (vig && vig.parentNode) vig.after(layer);
    else document.body.appendChild(layer);
  }
  lowEl = layer.querySelector('.hv-low');
  hitEl = layer.querySelector('.hv-hit');
}

function stopPulseLoop() {
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
}

function startPulseLoop() {
  if (rafId || document.hidden || reduceMotion || !lastWarn) return;
  lastFrameT = performance.now();
  rafId = requestAnimationFrame(pulseFrame);
}

// двойной удар сердца (lub-dub): вызывается из audio.js или из внутреннего таймера без звука
function pulseHeartbeat(power = 1) {
  beatPhase = 0.0001;
  beatPower = clamp(power, 0.35, 1.3);
  startPulseLoop();
}

export function onAudioHeartbeat(v = 1) {
  lastAudioBeatAt = performance.now();
  pulseHeartbeat(v);
}

// кривая двойного удара (lub на 0..0.22с, dub на 0.24..0.52с, затухание к 0.85с)
function lubDubWave(t) {
  if (t <= 0 || t >= 0.88) return 0;
  const lub = Math.exp(-Math.pow((t - 0.07) / 0.055, 2));
  const dub = 0.72 * Math.exp(-Math.pow((t - 0.27) / 0.075, 2));
  return Math.max(lub, dub);
}

// ---- визуальный отклик на конкретный удар врага ----
function spawnHeroDmgText(lostHp, isBoss) {
  if (document.hidden) return;
  const fx = document.getElementById('fx');
  const banner = document.querySelector('#hero-body .hero-banner');
  if (!fx || !banner) return;
  const r = banner.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const el = document.createElement('div');
  el.className = 'hero-dmg' + (isBoss ? ' boss' : '');
  el.textContent = `-${fmt(Math.max(1, Math.round(lostHp)))}`;
  const jitter = (Math.random() - 0.5) * Math.min(64, r.width * 0.36);
  el.style.left = (r.left + r.width * 0.5 + jitter).toFixed(1) + 'px';
  el.style.top = (r.top + r.height * 0.42 + (Math.random() - 0.5) * 14).toFixed(1) + 'px';
  fx.appendChild(el);
  let removed = false;
  const clean = () => { if (!removed) { removed = true; el.remove(); } };
  el.addEventListener('animationend', clean, { once: true });
  // при prefers-reduced-motion: reduce animationend не стреляет — чистим таймером, чтобы узлы не копились
  setTimeout(clean, reduceMotion ? 650 : 1100);
}

function recoilHero(sev, isBoss) {
  const banner = document.querySelector('#hero-body .hero-banner');
  const face = document.getElementById('hero-face');
  if (banner && !reduceMotion) {
    banner.classList.remove('hb-hurt');
    if (banner.__hbRaf) cancelAnimationFrame(banner.__hbRaf);
    banner.__hbRaf = requestAnimationFrame(() => {
      banner.__hbRaf = 0;
      banner.classList.add('hb-hurt');
      clearTimeout(banner.__hbT);
      banner.__hbT = setTimeout(() => banner.classList.remove('hb-hurt'), 500);
    });
  }
  // Дёргается только сам герой (.hp-react), фон ниши (.hp-scene-svg) остаётся неподвижным
  const target = (face && face.querySelector('.hp-react')) || face;
  if (!reduceMotion && target && target.animate) {
    const dx = (isBoss ? 2.6 : 1.7) * (0.65 + sev * 0.4);
    const rot = isBoss ? -0.95 : -0.6;
    if (target.__recoil) target.__recoil.cancel();
    target.__recoil = target.animate([
      { transform: 'translate3d(0, 0, 0) rotate(0deg)' },
      { transform: `translate3d(${-dx.toFixed(1)}px, 0, 0) rotate(${rot}deg)`, offset: 0.26 },
      { transform: `translate3d(${(dx * 0.35).toFixed(1)}px, 0, 0) rotate(${(-rot * 0.3).toFixed(2)}deg)`, offset: 0.62 },
      { transform: 'translate3d(0, 0, 0) rotate(0deg)' },
    ], { duration: isBoss ? 250 : 210, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
}

function flashHitVignette(sev, isBoss) {
  ensureLayer();
  if (!hitEl || !hitEl.animate) return;
  const peak = clamp(0.10 + sev * 0.18 + (isBoss ? 0.06 : 0), 0.10, 0.34);
  const dur = reduceMotion ? 320 : (isBoss ? 540 : 460);
  if (hitEl.__pulse) hitEl.__pulse.cancel();
  hitEl.__pulse = hitEl.animate([
    { opacity: 0 },
    { opacity: reduceMotion ? peak * 0.65 : peak, offset: 0.28 },
    { opacity: 0 },
  ], { duration: dur, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)' });
}

function fireHeroHurt(lostHp, frac, isBoss) {
  const sev = clamp(frac / 0.06, 0.18, 1);
  flashHitVignette(sev, isBoss);
  recoilHero(sev, isBoss);
  spawnHeroDmgText(lostHp, isBoss);
}

// вызывается из render.handleEvents на каждое событие { t: 'herohit', dmg, frac, boss, source }
export function onHeroHit(e) {
  if (!e || !(e.dmg > 0) || document.hidden) return;
  if (isDeathScreenOpen() || isLifeScreenOpen()) return;
  const now = performance.now();
  if (now - lastHitAt < MIN_HIT_GAP_MS) return;
  lastHitAt = now;
  const frac = e.frac ?? (stateRef ? e.dmg / (cachedHeroMaxHp(stateRef) || 1) : 0.03);
  fireHeroHurt(e.dmg, frac, !!e.boss);
}

function pulseFrame(now) {
  rafId = 0;
  if (document.hidden || reduceMotion || !lastWarn || !lowEl) return;
  const dt = Math.max(0, Math.min((now - lastFrameT) / 1000, 0.1));
  lastFrameT = now;

  const frac = curFrac;
  const lowT = clamp((WARN_FRAC - frac) / (WARN_FRAC - 0.10), 0, 1);
  const audioAlive = (now - lastAudioBeatAt) < 2200 && frac < 0.28;
  if (!audioAlive) {
    selfBeatCd -= dt;
    if (selfBeatCd <= 0) {
      pulseHeartbeat(0.65 + lowT * 0.55);
      selfBeatCd = 0.6 + frac * 2.2;
    }
  }
  let wave = 0;
  if (beatPhase > 0) {
    beatPhase += dt;
    wave = lubDubWave(beatPhase) * beatPower;
    if (beatPhase >= 0.88) beatPhase = 0;
  }
  const baseOp = 0.16 + lowT * 0.46;
  const pulseOp = wave * (0.18 + lowT * 0.22);
  const totalOp = clamp(baseOp + pulseOp, 0, 0.92);
  lowEl.style.opacity = totalOp.toFixed(3);
  const sc = 1 + wave * (0.015 + lowT * 0.02);
  lowEl.style.transform = sc > 1.001 ? `scale(${sc.toFixed(4)})` : '';

  rafId = requestAnimationFrame(pulseFrame);
}

// вызывается из renderDynamic(s) с уже вычисленным maxHp (10 Гц) — без постоянного rAF при полном HP
export function syncHeroLowHp(s, maxHp) {
  if (!s) return;
  const mx = maxHp || cachedHeroMaxHp(s) || 1;
  const hp = s.hero ? s.hero.hp : mx;
  const screenBlocked = isDeathScreenOpen() || isLifeScreenOpen();

  const frac = (!screenBlocked && hp > 0) ? clamp(hp / mx, 0, 1) : 1;
  curFrac = frac;
  const warn = frac < WARN_FRAC;
  const crit = frac < CRIT_FRAC;

  if (warn !== lastWarn) {
    lastWarn = warn;
    document.body.classList.toggle('low-hp-warn', warn);
  }
  if (crit !== lastCrit) {
    lastCrit = crit;
    document.body.classList.toggle('low-hp-crit', crit);
  }

  if (!lowEl) return;
  if (!warn) {
    stopPulseLoop();
    if (lowEl.style.opacity !== '0') {
      lowEl.style.opacity = '0';
      lowEl.style.transform = '';
    }
    beatPhase = 0;
    selfBeatCd = 0;
  } else if (reduceMotion) {
    stopPulseLoop();
    const lowT = clamp((WARN_FRAC - frac) / (WARN_FRAC - 0.10), 0, 1);
    const op = (0.18 + lowT * 0.50).toFixed(3);
    if (lowEl.style.opacity !== op) lowEl.style.opacity = op;
    if (lowEl.style.transform) lowEl.style.transform = '';
  } else {
    startPulseLoop();
  }
}

// ---- инициализация слоя и слушателей ----
export function initHeroFx(s) {
  stateRef = s;
  ensureLayer();
  const mq = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  reduceMotion = !!(mq && mq.matches);
  if (mq && mq.addEventListener) mq.addEventListener('change', e => {
    reduceMotion = e.matches;
    if (reduceMotion) stopPulseLoop();
    else if (lastWarn) startPulseLoop();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopPulseLoop();
    else if (lastWarn && !reduceMotion) startPulseLoop();
  });
  syncHeroLowHp(s);
}

// отладочный интерфейс (доступен из консоли через DG.herofx)
export const heroFxDebug = {
  hit(pct = 0.05, isBoss = false) {
    const maxHp = stateRef ? (heroMaxHp(stateRef) || 100) : 100;
    fireHeroHurt(maxHp * pct, pct, isBoss);
  },
  setHpFrac(frac) {
    if (!stateRef || !stateRef.hero) return;
    const mx = heroMaxHp(stateRef);
    stateRef.hero.hp = Math.max(1, mx * clamp(frac, 0.01, 1));
    syncHeroLowHp(stateRef, mx);
  },
  beat(power = 1) {
    pulseHeartbeat(power);
  },
};
