// ============================================================================
// БОССЫ: особый вид и кинематографичное появление/гибель.
//  • вид: руническое кольцо цвета биома, увеличенный спрайт, табличка имени с «короной», расширенная полоска HP
//  • появление: затемнение краёв, баннер с именем, толчок земли и кольца, подъём из тьмы, раскрытие полоски HP, рык
//  • гибель: белая вспышка, ударные кольца, тряска, осколки
// Всё на DOM + Web Animations, поверх #battle; ничего не блокирует игру.
// ============================================================================
import { audioBossIntro, audioLordDeath } from './audio.js';
import { spriteUrl } from './sprites.js';

// Приглушённые тёмно-фэнтезийные акценты биомов и Владык (без неонового пересвета)
const BIOME_COL = { b0: '#7e9e62', b1: '#5aa682', b2: '#7a9ac0', b3: '#c4a45a', b4: '#c86c40', b5: '#9668be', a: '#ae64a8' };
const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id) => document.getElementById(id);
const bioColor = (k) => BIOME_COL[k] || BIOME_COL[String(k || '')[0]] || '#b8943a';

// Две дополняющие друг друга рунические окружности: тонкая внешняя астролябия + внутренняя печать
const RUNES_OUTER = '<svg viewBox="0 0 200 200" aria-hidden="true">' +
  '<defs><radialGradient id="br-glow" cx="50%" cy="50%" r="50%"><stop offset="48%" stop-color="currentColor" stop-opacity="0"/><stop offset="86%" stop-color="currentColor" stop-opacity=".07"/><stop offset="100%" stop-color="currentColor" stop-opacity="0"/></radialGradient></defs>' +
  '<circle cx="100" cy="100" r="98" fill="url(#br-glow)"/>' +
  '<circle cx="100" cy="100" r="95" fill="none" stroke="currentColor" stroke-width="0.7" stroke-dasharray="2 5" opacity=".46"/>' +
  '<circle cx="100" cy="100" r="89" fill="none" stroke="currentColor" stroke-width="0.9" opacity=".36"/>' +
  '<circle cx="100" cy="100" r="83" fill="none" stroke="currentColor" stroke-width="0.55" stroke-dasharray="10 6" opacity=".28"/>' +
  Array.from({ length: 12 }, (_, i) => {
    const major = i % 3 === 0;
    return `<g transform="rotate(${i * 30} 100 100)">` +
      (major
        ? '<path d="M100 4l2.4 4.2L100 12.4l-2.4-4.2Z" fill="currentColor" opacity=".55"/><path d="M100 14v5" stroke="currentColor" stroke-width="0.9" opacity=".45"/>'
        : '<path d="M100 7v6M97.4 16l2.6-3.2 2.6 3.2" stroke="currentColor" stroke-width="0.9" fill="none" stroke-linecap="round" opacity=".46"/>') +
      '</g>';
  }).join('') +
  '</svg>';

const RUNES_INNER = '<svg viewBox="0 0 200 200" aria-hidden="true">' +
  '<circle cx="100" cy="100" r="90" fill="none" stroke="currentColor" stroke-width="0.75" stroke-dasharray="14 8 2 8" opacity=".42"/>' +
  '<circle cx="100" cy="100" r="78" fill="none" stroke="currentColor" stroke-width="0.6" opacity=".24"/>' +
  Array.from({ length: 8 }, (_, i) => `<g transform="rotate(${i * 45} 100 100)"><path d="M100 12v8M98 16h4" stroke="currentColor" stroke-width="0.85" fill="none" stroke-linecap="round" opacity=".42"/></g>`).join('') +
  '</svg>';

const LORD_COL = {
  orvik: '#628a48', sulma: '#4a9e86', hrodgar: '#6a9cc7', myrna: '#c7a258',
  vaarn: '#c45c34', null: '#845cb8', nothing: '#9a54b8',
};

// Готическая металлическая филигрань для плашки имени босса и Владыки (PNG-орнаменты вместо SVG)
function ornImg(key, cls) {
  const src = spriteUrl('hud', key) || `assets/img/hud/${key}.png`;
  return `<img class="${cls}" src="${src}" alt="" draggable="false" aria-hidden="true">`;
}

function syncBossNameplate(isBoss, isLord) {
  const nm = $('enemy-name');
  if (!nm) return;
  const crest = nm.querySelector('.en-crest');
  const wl = nm.querySelector('.en-wing.l');
  const wr = nm.querySelector('.en-wing.r');
  const rule = nm.querySelector('.en-rule');
  if (!isBoss) {
    if (crest) crest.innerHTML = '';
    if (wl) wl.innerHTML = '';
    if (wr) wr.innerHTML = '';
    if (rule) rule.innerHTML = '';
    return;
  }
  const wing = isLord ? ornImg('lvlup_wing', 'en-wing-img') : '';
  if (crest) crest.innerHTML = isLord ? ornImg('lvlup_crest', 'en-crest-img lord') : ornImg('lvlup_rule', 'en-crest-img flip');
  if (wl) wl.innerHTML = wing;
  if (wr) wr.innerHTML = wing;
  if (rule) rule.innerHTML = ornImg('lvlup_rule', isLord ? 'en-rule-img lord' : 'en-rule-img');
}

function lordBackdropHTML(id) {
  switch (id) {
    case 'orvik':
      return `<svg viewBox="0 0 240 240" aria-hidden="true">
        <defs>
          <linearGradient id="lfx-orvik-r" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="currentColor" stop-opacity=".08"/>
            <stop offset="45%" stop-color="currentColor" stop-opacity=".46"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity=".32"/>
          </linearGradient>
          <radialGradient id="lfx-orvik-m" cx="50%" cy="100%" r="60%">
            <stop offset="0%" stop-color="currentColor" stop-opacity=".14"/>
            <stop offset="65%" stop-color="currentColor" stop-opacity=".05"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <g class="lfx-sway-l" stroke="url(#lfx-orvik-r)" stroke-width="1.5" fill="none" stroke-linecap="round">
          <path d="M36 0v84"/>
          <path d="M33.5 76h5M33.5 79.5h5M33.5 83h5" stroke-width="1.2" opacity=".75"/>
          <path d="M36 85c-7 9-7 22 0 32 7-10 7-23 0-32z"/>
          <path d="M62 0v54" stroke-width="1.1" opacity=".52"/>
          <path d="M62 54c-4.5 6-4.5 14 0 20 4.5-6 4.5-14 0-20z" stroke-width="1.1" opacity=".46"/>
        </g>
        <g class="lfx-sway-r" stroke="url(#lfx-orvik-r)" stroke-width="1.5" fill="none" stroke-linecap="round">
          <path d="M204 0v92"/>
          <path d="M201.5 84h5M201.5 87.5h5M201.5 91h5" stroke-width="1.2" opacity=".75"/>
          <path d="M204 93c-6.5 8.5-6.5 21 0 30 6.5-9 6.5-21.5 0-30z"/>
          <path d="M178 0v60" stroke-width="1.1" opacity=".48"/>
        </g>
        <ellipse class="lfx-mist" cx="120" cy="222" rx="116" ry="26" fill="url(#lfx-orvik-m)"/>
      </svg>`;
    case 'sulma':
      return `<svg viewBox="0 0 240 240" aria-hidden="true">
        <defs>
          <linearGradient id="lfx-sulma-m" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="currentColor" stop-opacity="0"/>
            <stop offset="55%" stop-color="currentColor" stop-opacity=".14"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity=".22"/>
          </linearGradient>
          <radialGradient id="lfx-sulma-w" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#d4fff0" stop-opacity=".65"/>
            <stop offset="40%" stop-color="currentColor" stop-opacity=".32"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <path class="lfx-mist" d="M0 194q60-20 120-4t120 4v46H0z" fill="url(#lfx-sulma-m)"/>
        <path class="lfx-mist2" d="M0 208q58-15 120 2t120-4v34H0z" fill="url(#lfx-sulma-m)" opacity=".85"/>
        <g class="lfx-wisps">
          <circle cx="42" cy="146" r="8" fill="url(#lfx-sulma-w)"/><circle cx="196" cy="132" r="7" fill="url(#lfx-sulma-w)"/>
          <circle cx="64" cy="96" r="5.5" fill="url(#lfx-sulma-w)"/><circle cx="176" cy="88" r="6" fill="url(#lfx-sulma-w)"/>
        </g>
      </svg>`;
    case 'hrodgar':
      return `<svg viewBox="0 0 240 240" aria-hidden="true">
        <defs>
          <linearGradient id="lfx-hrod-c" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#c6e4ff" stop-opacity=".34"/>
            <stop offset="65%" stop-color="currentColor" stop-opacity=".18"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity=".03"/>
          </linearGradient>
        </defs>
        <g class="lfx-crystals" fill="url(#lfx-hrod-c)" stroke="currentColor" stroke-width="0.65" stroke-opacity=".3">
          <polygon points="18,224 34,144 52,224"/><polygon points="44,226 60,170 74,226" opacity=".75"/>
          <polygon points="222,224 204,138 186,224"/><polygon points="194,226 178,168 164,226" opacity=".75"/>
        </g>
        <g class="lfx-wind" stroke="currentColor" stroke-width="1" stroke-linecap="round" opacity=".3">
          <path d="M14 78l46-10"/><path d="M174 64l52-12"/><path d="M24 128l38-8"/><path d="M180 118l44-10"/>
        </g>
      </svg>`;
    case 'myrna':
      return `<svg viewBox="0 0 240 240" aria-hidden="true">
        <defs>
          <linearGradient id="lfx-myrna-ray" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="currentColor" stop-opacity=".14"/>
            <stop offset="52%" stop-color="currentColor" stop-opacity=".07"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
          </linearGradient>
          <radialGradient id="lfx-myrna-halo" cx="50%" cy="22%" r="48%">
            <stop offset="0%" stop-color="currentColor" stop-opacity=".11"/>
            <stop offset="70%" stop-color="currentColor" stop-opacity=".03"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <ellipse cx="120" cy="84" rx="92" ry="78" fill="url(#lfx-myrna-halo)"/>
        <g class="lfx-rays" fill="url(#lfx-myrna-ray)">
          <polygon points="86,0 104,0 74,232 36,232" opacity=".72"/>
          <polygon points="112,0 132,0 140,232 100,232" opacity=".95"/>
          <polygon points="138,0 156,0 204,232 166,232" opacity=".72"/>
        </g>
      </svg>`;
    case 'vaarn':
      return `<svg viewBox="0 0 240 240" aria-hidden="true">
        <defs>
          <linearGradient id="lfx-vaarn-f" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="currentColor" stop-opacity=".26"/>
            <stop offset="55%" stop-color="currentColor" stop-opacity=".1"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <g class="lfx-flames" fill="url(#lfx-vaarn-f)">
          <path d="M22 234q16-54 32-16 14-64 34-16 16-48 32-8 16-44 34-6 18-50 34 14 14-34 30 16v46z" opacity=".82"/>
          <path d="M40 234q16-38 32-10 18-46 40-8 18-42 38-6 16-34 30 10v46z"/>
        </g>
      </svg>`;
    case 'null':
      return `<svg viewBox="0 0 240 240" aria-hidden="true">
        <defs>
          <radialGradient id="lfx-null-g" cx="50%" cy="50%" r="48%">
            <stop offset="0%" stop-color="currentColor" stop-opacity=".18"/>
            <stop offset="60%" stop-color="currentColor" stop-opacity=".06"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="lfx-null-r" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="currentColor" stop-opacity=".06"/>
            <stop offset="35%" stop-color="currentColor" stop-opacity=".32"/>
            <stop offset="70%" stop-color="currentColor" stop-opacity=".26"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity=".04"/>
          </linearGradient>
        </defs>
        <ellipse cx="120" cy="122" rx="76" ry="96" fill="url(#lfx-null-g)"/>
        <path class="lfx-rift" d="M122 10l-12 40 15 32-18 42 13 38-11 42 10 22 7-24 13-40-15-36 16-44-13-32z" fill="url(#lfx-null-r)"/>
        <path class="lfx-rift-core" d="M121 20l-6 34 8 28-10 40 7 34-6 40 5 16 4-18 7-38-8-34 10-40-7-28z" fill="#cbb6e8" opacity=".24"/>
      </svg>`;
    case 'nothing':
      return `<svg viewBox="0 0 240 240" aria-hidden="true">
        <defs>
          <linearGradient id="lfx-noth-t" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="currentColor" stop-opacity=".34"/>
            <stop offset="65%" stop-color="currentColor" stop-opacity=".18"/>
            <stop offset="100%" stop-color="currentColor" stop-opacity=".03"/>
          </linearGradient>
        </defs>
        <g class="lfx-tendrils" stroke="url(#lfx-noth-t)" stroke-width="3.6" stroke-linecap="round" fill="none">
          <path d="M48 228q-24-54 10-104"/><path d="M192 228q24-54-10-104"/>
          <path d="M70 226q-32-74-8-142" stroke-width="2.1"/><path d="M170 226q32-74 8-142" stroke-width="2.1"/>
        </g>
        <g class="lfx-eyes" fill="#cca0e6" opacity=".48">
          <ellipse cx="38" cy="94" rx="3.6" ry="1.7"/><ellipse cx="202" cy="86" rx="3.6" ry="1.7"/>
          <ellipse cx="52" cy="148" rx="2.8" ry="1.4"/><ellipse cx="188" cy="142" rx="2.8" ry="1.4"/>
        </g>
      </svg>`;
    default:
      return '';
  }
}

let lastDecorKey = '';
let introTimers = [];
let activeIntroCls = '';

// постоянное оформление босса: обычным боссам — рунические кольца, Владыкам — уникальный фон и виньетка арены
export function bossDecor(isBoss, biomeKey, lordId = null) {
  const key = `${isBoss ? 1 : 0}|${biomeKey}|${lordId || ''}`;
  if (key === lastDecorKey) return;
  lastDecorKey = key;
  const wrap = $('enemy-wrap'), enemy = $('enemy'), battle = $('battle');
  if (!wrap || !enemy) return;
  wrap.classList.toggle('boss-on', !!isBoss);
  const col = (lordId && LORD_COL[lordId]) || bioColor(biomeKey);
  wrap.style.setProperty('--bc', col);
  syncBossNameplate(!!isBoss, !!(isBoss && lordId));

  let r = enemy.querySelector('.boss-runes');
  let lfx = enemy.querySelector('.lord-fx');
  let arenaFx = battle && battle.querySelector('.lord-arena-fx');

  if (isBoss && lordId) {
    if (r) r.remove();
    if (!lfx || lfx.dataset.lord !== lordId) {
      if (lfx) lfx.remove();
      lfx = document.createElement('div');
      lfx.className = `lord-fx lord-fx-${lordId}`;
      lfx.dataset.lord = lordId;
      lfx.style.setProperty('--lc', col);
      lfx.innerHTML = lordBackdropHTML(lordId);
      enemy.prepend(lfx);
    }
    if (battle) {
      battle.classList.add('lord-battle');
      battle.dataset.lord = lordId;
      battle.style.setProperty('--lc', col);
      if (!arenaFx) {
        arenaFx = document.createElement('div');
        arenaFx.className = 'lord-arena-fx';
        arenaFx.setAttribute('aria-hidden', 'true');
        battle.prepend(arenaFx);
      }
    }
  } else {
    if (lfx) lfx.remove();
    if (arenaFx) arenaFx.remove();
    if (battle) { battle.classList.remove('lord-battle'); delete battle.dataset.lord; }
    if (isBoss && !r) {
      r = document.createElement('div'); r.className = 'boss-runes';
      r.innerHTML = `<span class="br1">${RUNES_OUTER}</span><span class="br2">${RUNES_INNER}</span>`;
      enemy.prepend(r);
    } else if (!isBoss && r) r.remove();
  }
}

// появление босса
export function bossIntro(name, biomeKey, zone, lord = null, kicker = 'владыка') {
  const battle = $('battle'), enemy = $('enemy'), wrap = $('enemy-wrap');
  if (!battle || !enemy) return;
  audioBossIntro(lord);
  if (reduce()) return;
  for (const tid of introTimers) clearTimeout(tid);
  introTimers = [];
  if (activeIntroCls) { enemy.classList.remove(activeIntroCls); activeIntroCls = ''; }

  const col = (lord && LORD_COL[lord.id]) || (lord && lord.col) || bioColor(biomeKey);
  battle.style.setProperty('--bc', col);

  const inCls = lord ? 'lord-in-' + lord.entrance : 'boss-rise';
  activeIntroCls = inCls;
  enemy.classList.remove('spawn', 'boss-rise', inCls);
  requestAnimationFrame(() => { if (enemy.isConnected) enemy.classList.add(inCls); });
  introTimers.push(setTimeout(() => { enemy.classList.remove(inCls); if (activeIntroCls === inCls) activeIntroCls = ''; }, 2200));

  const bar = wrap && wrap.querySelector('.hpbar.big');
  if (bar) {
    bar.classList.remove('bar-reveal');
    requestAnimationFrame(() => { if (bar.isConnected) bar.classList.add('bar-reveal'); });
    introTimers.push(setTimeout(() => bar.classList.remove('bar-reveal'), 1500));
  }
  const nm = $('enemy-name');
  if (nm) {
    nm.classList.remove('name-drop');
    requestAnimationFrame(() => { if (nm.isConnected) nm.classList.add('name-drop'); });
    introTimers.push(setTimeout(() => nm.classList.remove('name-drop'), 1300));
  }

  // 2) виньетка и баннер (только opacity + transform, без анимируемого blur)
  const vig = document.createElement('div'); vig.className = 'bi-vignette'; battle.appendChild(vig);
  vig.animate([{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 2400, easing: 'ease-out' }).onfinish = () => vig.remove();
  const ban = document.createElement('div'); ban.className = 'bi-banner';
  ban.innerHTML = `<span class="bi-kick">— ${kicker} зоны ${zone} —</span><span class="bi-name">${name}</span><span class="bi-line"></span>${lord ? `<span class="bi-curse">«${lord.intro}»</span>` : ''}`;
  battle.appendChild(ban);
  ban.animate([
    { opacity: 0, transform: 'translate(-50%, -6px) scale(1.12)' },
    { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.16 },
    { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.78 },
    { opacity: 0, transform: 'translate(-50%, 4px) scale(.98)' },
  ], { duration: 2500, easing: 'cubic-bezier(.2,.9,.3,1)' }).onfinish = () => ban.remove();

  // 3) удар об землю: кольца и тряска
  const br = battle.getBoundingClientRect(), er = enemy.getBoundingClientRect();
  const cx = er.left - br.left + er.width / 2, cy = er.bottom - br.top - 26;
  for (const [delay, size] of [[0, 420], [140, 300]]) ring(battle, cx, cy, size, col, delay + 280);
  introTimers.push(setTimeout(() => shake(battle, 5, 380), 280));
  flash(battle, col, 0.14, 220, 280);
  embers(battle, cx, cy, col, 14);
}

// гибель босса
export function bossDeath(biomeKey, lord = null) {
  audioLordDeath(lord);
  if (reduce()) return;
  const battle = $('battle'), enemy = $('enemy');
  if (!battle || !enemy) return;
  if (lord) { lordDeath(battle, enemy, lord); return; }   // C2: у каждого Владыки своя гибель
  const col = bioColor(biomeKey);
  const br = battle.getBoundingClientRect(), er = enemy.getBoundingClientRect();
  const cx = er.left - br.left + er.width / 2, cy = er.top - br.top + er.height * 0.55;
  flash(battle, '#f2e6cf', 0.24, 240, 0);
  for (const [d, s] of [[0, 480], [130, 340], [260, 230]]) ring(battle, cx, cy, s, col, d, 0.9);
  shake(battle, 7, 460);
  embers(battle, cx, cy, col, 20);
}

// ---- C2: гибель Владыки. Призрак тела падает, рассыпается или гаснет по теме Владыки ----
function lordDeath(battle, enemy, lord) {
  const br = battle.getBoundingClientRect(), er = enemy.getBoundingClientRect();
  const cx = er.left - br.left + er.width / 2, cy = er.top - br.top + er.height * 0.55;
  const col = lord.col;
  const art = enemy.querySelector('#enemy-icon svg, #enemy-icon .mob-sprite, #enemy-icon img') || $('enemy-icon');   // тело Владыки, не круг рун
  const mkGhost = (clip) => {
    if (!art) return null;
    const ar = art.getBoundingClientRect();
    const g = art.cloneNode(true); g.classList.remove('gt-breath');
    g.style.cssText = `position:absolute;left:${ar.left - br.left}px;top:${ar.top - br.top}px;width:${ar.width}px;height:${ar.height}px;pointer-events:none;z-index:6;margin:0;${clip ? 'clip-path:' + clip + ';' : ''}`;
    battle.appendChild(g); return g;
  };
  const done = (el, anim) => { if (el) anim.onfinish = () => el.remove(); };
  const run = (el, kf, opt) => { if (!el) return; const a = el.animate(kf, { fill: 'forwards', ...opt }); a.onfinish = () => el.remove(); };
  switch (lord.id) {
    case 'orvik': {   // верёвка рвётся: тело падает вниз и гаснет в пыли
      shake(battle, 8, 420); const g = mkGhost();
      run(g, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(8px) rotate(-3deg)', opacity: 1, offset: .25 }, { transform: 'translateY(130px) rotate(14deg)', opacity: 0 }], { duration: 1100, easing: 'cubic-bezier(.5,0,.9,.4)' });
      embers(battle, cx, cy + 30, '#8a7a50', 20); break;
    }
    case 'sulma': {   // уходит в воду: оседает, расплывается кругами
      const g = mkGhost();
      run(g, [{ transform: 'none', filter: 'blur(0)', opacity: 1 }, { transform: 'translateY(50px) scaleY(.35)', filter: 'blur(5px)', opacity: .6, offset: .6 }, { transform: 'translateY(80px) scaleY(.05)', filter: 'blur(10px)', opacity: 0 }], { duration: 1500, easing: 'ease-in' });
      for (const [d, s] of [[0, 420], [250, 320], [520, 220]]) ring(battle, cx, cy + 40, s, col, d, 0.28);
      break;
    }
    case 'hrodgar': { // рассыпается на костяные осколки
      shake(battle, 9, 460);
      const clips = ['polygon(0 0,50% 0,40% 50%,0 40%)', 'polygon(50% 0,100% 0,100% 45%,60% 50%)', 'polygon(0 40%,40% 50%,50% 100%,0 100%)', 'polygon(60% 50%,100% 45%,100% 100%,50% 100%)', 'polygon(40% 50%,60% 50%,50% 100%)'];
      clips.forEach((c, i) => { const g = mkGhost(c); const dx = (i % 2 ? 1 : -1) * (30 + i * 14), dy = i < 2 ? -50 - i * 10 : 70 + i * 12; run(g, [{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) rotate(${(i % 2 ? 1 : -1) * (40 + i * 18)}deg)`, opacity: 0 }], { duration: 1100, easing: 'cubic-bezier(.2,.7,.4,1)', delay: i * 40 }); });
      embers(battle, cx, cy, '#cfd8ea', 16); break;
    }
    case 'myrna': {   // без вспышки и тряски: тишина. Фигура бледнеет и исчезает
      const g = mkGhost();
      run(g, [{ filter: 'none', opacity: 1 }, { filter: 'grayscale(1) brightness(2.4)', opacity: .8, offset: .5 }, { filter: 'grayscale(1) brightness(3)', opacity: 0 }], { duration: 2200, easing: 'ease-out' });
      break;
    }
    case 'vaarn': {   // осыпается пеплом: гаснет, оседает вниз, много искр
      const g = mkGhost();
      run(g, [{ filter: 'none', transform: 'none', opacity: 1 }, { filter: 'sepia(1) saturate(3) brightness(.8)', transform: 'scaleY(.8) translateY(14px)', opacity: .8, offset: .4 }, { filter: 'grayscale(1) brightness(.5)', transform: 'scaleY(.15) translateY(80px)', opacity: 0 }], { duration: 1700, easing: 'ease-in' });
      embers(battle, cx, cy, col, 44); embers(battle, cx, cy + 20, '#555', 20); break;
    }
    case 'null': {    // дверь распахивается: створки разъезжаются, внутри свет
      flash(battle, '#e4d4f8', 0.18, 360, 200);
      const L = mkGhost('polygon(0 0,50% 0,50% 100%,0 100%)'), R = mkGhost('polygon(50% 0,100% 0,100% 100%,50% 100%)');
      run(L, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-46px) perspective(300px) rotateY(-50deg)', opacity: 0 }], { duration: 1200, easing: 'ease-in', delay: 150 });
      run(R, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(46px) perspective(300px) rotateY(50deg)', opacity: 0 }], { duration: 1200, easing: 'ease-in', delay: 150 });
      ring(battle, cx, cy, 300, col, 150, 0.9); break;
    }
    case 'nothing': { // схлопывается в точку и взрывается кольцом
      const g = mkGhost();
      run(g, [{ transform: 'none', opacity: 1 }, { transform: 'scale(.4) rotate(160deg)', opacity: 1, offset: .75 }, { transform: 'scale(0) rotate(240deg)', opacity: 0 }], { duration: 1100, easing: 'ease-in' });
      for (const [d, s] of [[1000, 480], [1150, 340]]) ring(battle, cx, cy, s, col, d, 0.9);
      flash(battle, col, 0.16, 280, 1000); break;
    }
  }
  // реплика-проклятие в момент гибели
  const line = document.createElement('div'); line.className = 'bi-death-line';
  line.style.setProperty('--bc', col); line.textContent = `«${lord.death}»`;
  line.style.cssText += `left:${cx}px;top:${cy - 96}px;`;
  battle.appendChild(line);
  line.animate([{ opacity: 0, transform: 'translate(-50%, 6px)' }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .75 }, { opacity: 0, transform: 'translate(-50%, -8px)' }], { duration: 2600, easing: 'ease-out' }).onfinish = () => line.remove();
}

// ---- элементы эффектов ----
function ring(parent, cx, cy, size, col, delay = 0, flat = 0.32) {
  const el = document.createElement('div'); el.className = 'bi-ring';
  el.style.cssText = `left:${cx - size / 2}px;top:${cy - size * flat / 2}px;width:${size}px;height:${size * flat}px;border-color:${col};color:${col}`;
  parent.appendChild(el);
  el.animate([{ opacity: 0, transform: 'scale(.15)' }, { opacity: 0.58, offset: 0.22 }, { opacity: 0, transform: 'scale(1)' }], { duration: 820, delay, easing: 'cubic-bezier(.15,.72,.3,1)', fill: 'both' }).onfinish = () => el.remove();
}
function flash(parent, col, a, dur, delay) {
  const el = document.createElement('div'); el.className = 'bi-flash'; el.style.background = col;
  parent.appendChild(el);
  el.animate([{ opacity: 0 }, { opacity: a, offset: 0.2 }, { opacity: 0 }], { duration: dur + 260, delay, easing: 'ease-out', fill: 'both' }).onfinish = () => el.remove();
}
function shake(el, px, dur) {
  const k = []; const n = 9;
  for (let i = 0; i <= n; i++) { const f = 1 - i / n; k.push({ transform: `translate(${((Math.random() * 2 - 1) * px * f).toFixed(1)}px, ${((Math.random() * 2 - 1) * px * f * 0.7).toFixed(1)}px)` }); }
  el.animate(k, { duration: dur, easing: 'linear' });
}
function embers(parent, cx, cy, col, n = 14) {
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i'); p.className = 'bi-ember'; p.style.background = col; p.style.boxShadow = `0 0 4px ${col}`;
    p.style.left = (cx + (Math.random() * 2 - 1) * 70) + 'px'; p.style.top = (cy + (Math.random() * 2 - 1) * 14) + 'px';
    parent.appendChild(p);
    const dx = (Math.random() * 2 - 1) * 60, dy = -(70 + Math.random() * 140);
    p.animate([{ opacity: 0, transform: 'translate(0,0) scale(1)' }, { opacity: 0.68, offset: 0.16 }, { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(.3)` }],
      { duration: 950 + Math.random() * 900, delay: Math.random() * 300, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'both' }).onfinish = () => p.remove();
  }
}
