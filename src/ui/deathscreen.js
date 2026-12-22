// ============================================================================
// ЭКРАН СМЕРТИ: после гибели героя мир замирает, цвета выцветают, из тьмы проступает «ТЫ ПАЛ»,
// череп, эпитафия, статистика жизни и награда — души в Мемориал (отсчёт с тиканьем и колокольчиком).
// За новую глубину душ больше; не продвинулся — утешительная 1 душа. «Восстать» (клик / Enter / Space) возвращает в игру.
// ============================================================================
import { assets } from './assets.js';
import { audioDeathTick, audioDeathEnd } from './audio.js';

const $ = (id) => document.getElementById(id);
const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
let active = null;

const EPI_NORMAL = [
  'Пепел помнит и это поражение.', 'Встань и иди дальше.', 'Бездна не торопится. Она подождёт.',
  'Ещё одна строка в летописи падших.', 'Тьма не судит. Она просто считает.', 'Каждая смерть учит дороге вглубь.',
  'Ты падаешь не впервые. И не в последний раз.', 'Кости остывают, имя — нет.',
];
const EPI_BOSS = [
  'Владыка не прощает дерзости.', 'Ты слышал, как он смеётся? Это он запомнил тебя.',
  'Его трон стоит на таких, как ты.', 'Он ещё здесь. И ждёт реванша.', 'Глубже пускают только тех, кто выстоял.',
];
const EPI_COMFORT = [
  'Ты не ушёл глубже — Бездна оставила лишь искру.', 'Шаг на месте. Даже стену нужно сначала узнать.',
  'Ни шагу вперёд. Искры хватит, чтобы вернуться.',
];
const EPI_PROGRESS = [
  'Ты ушёл глубже, чем в прошлый раз. Пепел это ценит.', 'Глубина платит душами. Это — твоя доля.',
  'Каждая новая зона — слово в твоём имени.',
];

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

export function isDeathScreenOpen() { return !!active; }
// render.js подставляет сюда открытие Мемориала в режиме «после смерти» (с кнопкой «Восстать»)
export const deathHooks = { openMemorial: null, onRise: null };

export function showDeathScreen(s, e, opts = {}) {
  if (active) return;
  const preview = !!opts.preview;
  const where = e.killer && e.killer.zone ? ` · зона ${e.killer.zone}` : '';
  const epi = e.comfort ? pick(EPI_COMFORT) : (e.killer && e.killer.boss ? pick(EPI_BOSS) : pick(Math.random() < 0.5 ? EPI_PROGRESS : EPI_NORMAL));
  const word = 'ТЫ ПАЛ';
  const letters = [...word].map((c, i) => c === ' ' ? '<span class="ds-sp"></span>' : `<span class="ds-l" style="--i:${i}">${c}</span>`).join('');
  const embers = Array.from({ length: 46 }, (_, idx) => {
    const kind = idx % 7 === 0 ? 'e-soft' : (idx % 3 === 0 ? 'e-hot' : 'e-mid');
    const w = kind === 'e-soft' ? rnd(2.8, 4.4) : (kind === 'e-hot' ? rnd(1.3, 2.0) : rnd(1.5, 2.3));
    const h = kind === 'e-soft' ? rnd(34, 62) : (kind === 'e-hot' ? rnd(20, 44) : rnd(16, 36));
    // Постоянный полёт вверх с лёгким ветром (как искры костра на длинной выдержке)
    const dx = rnd(-300, 110);
    const arc = rnd(-20, 20);
    const ang = (Math.atan2(dx, 1020) * 180 / Math.PI).toFixed(1);
    const dur = kind === 'e-soft' ? rnd(8.5, 13.5) : (kind === 'e-hot' ? rnd(6.0, 10.0) : rnd(7.2, 11.8));
    const dl = (-rnd(0, dur)).toFixed(2); // отрицательная задержка: искры уже в полёте с первого кадра
    const left = rnd(-4, 108).toFixed(1);
    return `<span class="ds-e" style="left:${left}%;--s:${dur.toFixed(2)}s;--dl:${dl}s;--dx:${dx.toFixed(0)}px"><i class="${kind}" style="--w:${w.toFixed(1)}px;--h:${h.toFixed(1)}px;--ang:${ang}deg;--arc:${arc.toFixed(0)}px"></i></span>`;
  }).join('');

  const root = document.createElement('div');
  root.id = 'death-screen';
  if (preview) root.classList.add('is-preview');
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Ты пал');
  root.innerHTML = `
    ${preview ? '<button type="button" class="ds-x" aria-label="Закрыть предпросмотр" title="Закрыть (Esc)">×</button>' : ''}
    <div class="ds-vig"></div><div class="ds-embers">${embers}</div>
    <div class="ds-inner">
      <div class="ds-rule top"><i></i></div>
      <h1 class="ds-title">${letters}</h1>
      <div class="ds-rule"><i></i></div>
      <div class="ds-by">${e.killer ? `Пал от руки: <b class="${e.killer.boss ? 'boss' : ''}">${e.killer.name}</b>${where}` : 'Пал в бездне'}</div>
      <div class="ds-epi">«${epi}»</div>
      <div class="ds-stats">
        <div><span>Глубина жизни</span><b>зона ${e.depth}</b></div>
        <div><span>Путь с прошлой смерти</span><b class="${e.progressed ? 'up' : ''}">${e.progressed ? '+' + e.progressed + ' зон' : 'без продвижения'}</b></div>
        <div><span>Падений всего</span><b>${e.deaths}</b></div>
      </div>
      <div class="ds-reward"><span class="ds-rl">В Мемориал</span><span class="ds-rv">${assets.soulGem()} +<b id="ds-count">0</b></span><span class="ds-rs">${e.souls === 0 ? 'слишком ранняя гибель (убей 10 врагов или пройди дальше)' : e.comfort ? 'искра за падение' : 'души за новую глубину'}</span></div>
      <div class="ds-actions">${preview ? '<button class="ds-btn" id="ds-rise">Закрыть</button>' : '<button class="ds-btn" id="ds-rise">Восстать</button><button class="ds-btn ghost" id="ds-mem">В Мемориал</button>'}</div>
      <div class="ds-hint">${preview ? 'Esc · Enter · Пробел' : 'Enter · Пробел'}</div>
    </div>`;
  document.body.appendChild(root);
  document.body.classList.add('dying');
  s.storyPause = true;                                    // мир замирает, пока смотришь на итог

  const token = { cancelled: false, timers: [], intervals: [] };
  const close = (openMemorial) => {
    if (!active) return;
    token.cancelled = true;
    token.timers.forEach(clearTimeout);
    token.intervals.forEach(clearInterval);
    document.removeEventListener('keydown', active.key, true);
    root.classList.add('out'); document.body.classList.remove('dying');
    setTimeout(() => { root.remove(); }, 520);
    active = null;
    if (preview) {
      const ov = $('overlay');
      s.storyPause = !!(s.crossroad || s.compChoice || (ov && !ov.classList.contains('hidden')));
      return;
    }
    if (openMemorial && deathHooks.openMemorial) {
      deathHooks.openMemorial(s);
    } else {
      const ov = $('overlay');
      s.storyPause = !!(s.crossroad || s.compChoice || (ov && !ov.classList.contains('hidden')));
      if (deathHooks.onRise) deathHooks.onRise(s);
      if (openMemorial) { const b = $('btn-memorial'); if (b) b.click(); }
    }
  };
  const key = (ev) => {
    if (ev.key === 'Escape' && preview) { ev.preventDefault(); ev.stopPropagation(); close(false); return; }
    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (root.classList.contains('ready')) close(false); }
  };
  document.addEventListener('keydown', key, true);
  const riseBtn = root.querySelector('#ds-rise');
  if (riseBtn) riseBtn.addEventListener('click', () => close(false));
  const memBtn = root.querySelector('#ds-mem');
  if (memBtn) memBtn.addEventListener('click', () => close(true));
  const xBtn = root.querySelector('.ds-x');
  if (xBtn) xBtn.addEventListener('click', () => close(false));
  active = { key, token };

  const t0 = reduce() ? 0 : 1;
  token.timers.push(setTimeout(() => {
    if (token.cancelled) return;
    const cntEl = root.querySelector('#ds-count');
    if (!cntEl) return;
    countUp(cntEl, e.souls, 1300, (v) => audioDeathTick(v, e.souls), token).then((ok) => {
      if (!ok || token.cancelled) return;
      audioDeathEnd(!e.comfort);
      root.classList.add('done');
    });
  }, reduce() ? 100 : 2300 * t0));
  token.timers.push(setTimeout(() => { if (!token.cancelled) root.classList.add('ready'); }, reduce() ? 200 : 3300));
}
