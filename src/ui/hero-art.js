// ============================================================================
// ПОРТРЕТЫ ГЛАВНОГО ГЕРОЯ — 6 иллюстрированных портретов (256×256 PNG) +
// готические фоны ниши + встроенные глубокие глаза + детальные частицы механик.
//
// Механики, отражаемые на портрете в реальном времени:
//   · hollow      — Полый: руина пепла, хлопья золы, след Угасаний
//   · knight      — Отчаяние: готическая арка-решётка, искры горна и багровый жар при потере HP
//   · heretic     — Одержимость: каменная астролябия и вращающиеся рунические осколки от маны
//   · assassin    — Серия: готические шпили, ледяные росчерки клинков и вихревые искры от серии
//   · necromancer — Вечный причет: склеп с цепями и 0..6 спектральных огоньков-душ по скелетам
//   · fanatic     — Долг: соборная роза-витраж, кадильные искры и лучи от жертвы Алтарю
// + активные баффы (Ярость, Взгляд Скупца, Последний вздох, Восстание),
//   дебаффы Владык (Немота Мирны, Петля Орвика), мягкие импульсы боя и виньетка уровня.
// ============================================================================
import { CONFIG } from '../game/constants.js';
import { heroMaxHp, manaMax, skeletonCap } from '../game/systems.js';

export const HERO_IDS = ['hollow', 'knight', 'heretic', 'assassin', 'necromancer', 'fanatic'];

// Цвет ореола глаз после каждого Угасания (память прошлых жизней)
export const EYE_FADE_COLORS = ['#cfc5b0', '#b83c32', '#6e8fbd', '#7fa38e', '#9466ba', '#c29b2b'];

// Точные координаты глазниц/забрала в 256×256 пространстве каждого PNG-портрета
// Приглушённые, глубоко утопленные в тень размеры (под гравюрный стиль портретов)
export const HERO_META = {
  hollow: {
    id: 'hollow',
    cls: '',
    accent: '#c2b8a3',
    glow: '#877d6b',
    eyes: { lx: 112.0, ly: 70.0, rx: 144.0, ry: 70.0, erx: 4.5, ery: 2.1, tilt: 7, pr: 1.35 },
    medalY: 6,
    banSz: 238,
    banMb: -58,
  },
  knight: {
    id: 'knight',
    cls: 'c-knight',
    accent: '#c83b30',
    glow: '#9e241d',
    eyes: { lx: 114.0, ly: 72.5, rx: 142.0, ry: 72.5, erx: 4.9, ery: 1.6, tilt: 4, pr: 1.15 },
    medalY: 6,
    banSz: 214,
    banMb: -34,
  },
  heretic: {
    id: 'heretic',
    cls: 'c-heretic',
    accent: '#9f6cd4',
    glow: '#6e3ba3',
    eyes: { lx: 113.0, ly: 87.5, rx: 143.5, ry: 87.5, erx: 4.5, ery: 2.1, tilt: 8, pr: 1.3 },
    medalY: 2,
    banSz: 230,
    banMb: -50,
  },
  assassin: {
    id: 'assassin',
    cls: 'c-assassin',
    accent: '#719ac9',
    glow: '#426aa3',
    eyes: { lx: 113.5, ly: 77.5, rx: 142.5, ry: 77.5, erx: 4.7, ery: 1.9, tilt: 10, pr: 1.25 },
    medalY: 5,
    banSz: 230,
    banMb: -50,
  },
  necromancer: {
    id: 'necromancer',
    cls: 'c-necromancer',
    accent: '#7ab896',
    glow: '#438260',
    eyes: { lx: 112.5, ly: 66.0, rx: 143.5, ry: 66.0, erx: 4.5, ery: 2.1, tilt: 7, pr: 1.3 },
    medalY: 8,
    banSz: 216,
    banMb: -36,
  },
  fanatic: {
    id: 'fanatic',
    cls: 'c-fanatic',
    accent: '#cfa32c',
    glow: '#9c7016',
    eyes: { lx: 114.5, ly: 94.5, rx: 141.5, ry: 94.5, erx: 4.3, ery: 1.9, tilt: 6, pr: 1.25 },
    medalY: -1,
    banSz: 226,
    banMb: -46,
  },
};

export function heroMeta(classId) {
  return HERO_META[classId] || HERO_META.hollow;
}

export function fadeColorFor(faded = 0) {
  return faded > 0 ? EYE_FADE_COLORS[(faded - 1) % EYE_FADE_COLORS.length] : null;
}

let hpSeq = 0;

// ---- Детализированный готический архитектурный фон квадрата баннера (240×210) ----
function bannerBackdropSVG(id, u, a, g) {
  let theme = '';
  switch (id) {
    case 'knight':
      // Крепостная стрельчатая арка, решётка герсы, рваные штандарты и шрамы камня
      theme = `
        <g stroke="#2a2130" stroke-width="1.3" fill="none" opacity="0.72">
          <path d="M22 208 L22 72 Q22 22 120 10 Q218 22 218 72 L218 208"/>
          <path d="M32 208 L32 76 Q32 32 120 20 Q208 32 208 76 L208 208" stroke="#3a2d3d" stroke-width="0.9"/>
          <!-- решётка крепостных ворот -->
          <line x1="60" y1="24" x2="60" y2="180" stroke-width="1.6"/>
          <line x1="90" y1="15" x2="90" y2="180" stroke-width="1.6"/>
          <line x1="150" y1="15" x2="150" y2="180" stroke-width="1.6"/>
          <line x1="180" y1="24" x2="180" y2="180" stroke-width="1.6"/>
          <line x1="34" y1="54" x2="206" y2="54" stroke-width="1.2"/>
          <line x1="34" y1="92" x2="206" y2="92" stroke-width="1.2"/>
          <line x1="34" y1="130" x2="206" y2="130" stroke-width="1.1"/>
        </g>
        <!-- рваные знамёна по краям -->
        <path d="M12 18 L34 18 L32 118 L24 102 L16 124 Z" fill="#1e1318" stroke="#3c2226" stroke-width="0.8" opacity="0.72"/>
        <path d="M228 18 L206 18 L208 114 L217 98 L225 120 Z" fill="#1e1318" stroke="#3c2226" stroke-width="0.8" opacity="0.72"/>
        <path d="M120 10 L120 28 M112 20 L128 20" stroke="${a}" stroke-width="1" opacity="0.32"/>`;
      break;
    case 'heretic':
      // Оккультная арка с высеченной астролябией, кругами и тайными глифами на камне
      theme = `
        <g stroke="#2c223c" stroke-width="1.1" fill="none" opacity="0.76">
          <path d="M20 208 L20 68 Q20 18 120 8 Q220 18 220 68 L220 208"/>
          <circle cx="120" cy="96" r="82" stroke-dasharray="3 5"/>
          <circle cx="120" cy="96" r="68" stroke="#3c2c52"/>
          <circle cx="120" cy="96" r="50" stroke-dasharray="8 6"/>
          <line x1="20" y1="96" x2="220" y2="96" opacity="0.45"/>
          <line x1="120" y1="10" x2="120" y2="190" opacity="0.45"/>
          <line x1="48" y1="24" x2="192" y2="168" opacity="0.35"/>
          <line x1="192" y1="24" x2="48" y2="168" opacity="0.35"/>
        </g>
        <!-- угловые оккультные печати -->
        <g stroke="${a}" stroke-width="0.85" fill="none" opacity="0.28">
          <polygon points="34,26 42,40 26,40"/><circle cx="34" cy="35" r="2"/>
          <polygon points="206,26 214,40 198,40"/><circle cx="206" cy="35" r="2"/>
          <path d="M26 146 L36 136 L46 146 L36 156 Z M194 146 L204 136 L214 146 L204 156 Z"/>
        </g>`;
      break;
    case 'assassin':
      // Ночные готические шпили, узкая стрельчатая щель луны и косые штрихи дождя
      theme = `
        <g fill="#12101a" stroke="#282d3e" stroke-width="1" opacity="0.82">
          <path d="M8 208 L8 92 L24 44 L40 92 L40 208 Z"/>
          <path d="M200 208 L200 92 L216 44 L232 92 L232 208 Z"/>
          <path d="M24 44 L24 22 M216 44 L216 22" stroke="#38445e" stroke-width="1.2"/>
        </g>
        <circle cx="120" cy="54" r="34" fill="none" stroke="#3a4c6b" stroke-width="0.9" stroke-dasharray="14 6 4 6" opacity="0.48"/>
        <!-- тонкие косые штрихи ночного ливня -->
        <g stroke="${a}" stroke-width="0.7" opacity="0.24" stroke-linecap="round">
          <line x1="38" y1="16" x2="22" y2="54"/><line x1="68" y1="12" x2="54" y2="44"/>
          <line x1="186" y1="14" x2="170" y2="50"/><line x1="214" y1="22" x2="196" y2="62"/>
          <line x1="48" y1="110" x2="34" y2="144"/><line x1="204" y1="112" x2="190" y2="146"/>
        </g>`;
      break;
    case 'necromancer':
      // Свод склепа-оссуария, боковые ниши с тенями и свисающие ржавые цепи
      theme = `
        <g stroke="#252c2b" stroke-width="1.2" fill="none" opacity="0.78">
          <path d="M18 208 L18 76 Q18 20 120 10 Q222 20 222 76 L222 208"/>
          <path d="M36 208 L36 88 Q36 46 120 36 Q204 46 204 88 L204 208" stroke="#2f3a36" stroke-width="0.9"/>
          <!-- свисающие звенья цепей склепа -->
          <path d="M44 16 L44 86 M196 16 L196 86" stroke="#36423d" stroke-width="1.6" stroke-dasharray="5 3"/>
          <circle cx="44" cy="92" r="4.5" stroke="#42544c"/><circle cx="196" cy="92" r="4.5" stroke="#42544c"/>
        </g>
        <!-- тёмные ниши оссуария по бокам -->
        <g fill="#0c0f10" stroke="#2b3833" stroke-width="0.85" opacity="0.85">
          <path d="M14 106 Q24 96 34 106 L34 146 L14 146 Z"/>
          <path d="M206 106 Q216 96 226 106 L226 146 L206 146 Z"/>
        </g>
        <g fill="${a}" opacity="0.22">
          <circle cx="24" cy="122" r="2.2"/><circle cx="216" cy="122" r="2.2"/>
        </g>`;
      break;
    case 'fanatic':
      // Готическая роза-витраж собора за спиной и алтарные колонны с резьбой
      theme = `
        <g stroke="#3a301f" stroke-width="1.1" fill="none" opacity="0.78">
          <path d="M20 208 L20 74 Q20 20 120 8 Q220 20 220 74 L220 208"/>
          <circle cx="120" cy="84" r="74" stroke="#473820"/>
          <circle cx="120" cy="84" r="58" stroke-dasharray="4 4"/>
          <line x1="120" y1="10" x2="120" y2="158"/>
          <line x1="46" y1="84" x2="194" y2="84"/>
          <line x1="68" y1="32" x2="172" y2="136"/>
          <line x1="172" y1="32" x2="68" y2="136"/>
          <!-- алтарные колонны -->
          <rect x="14" y="80" width="12" height="126" fill="#151114" stroke="#352b1d"/>
          <rect x="214" y="80" width="12" height="126" fill="#151114" stroke="#352b1d"/>
        </g>
        <path d="M120 12 L124 22 L120 19 L116 22 Z" fill="${a}" opacity="0.45"/>`;
      break;
    default:
      // Полый: треснувшая каменная арка руин, сухие ветви и пепельная глубина
      theme = `
        <g stroke="#292432" stroke-width="1.2" fill="none" opacity="0.74">
          <path d="M22 208 L22 76 Q22 24 120 14 Q218 24 218 76 L218 208"/>
          <path d="M34 208 L34 82 Q34 38 120 28 Q206 38 206 82 L206 208" stroke-dasharray="14 6 6 5"/>
          <!-- трещины в камне и сухие ветви у краёв -->
          <path d="M18 42 L34 52 L28 66 M222 48 L204 58 L210 72" stroke="#3b3446" stroke-width="0.9"/>
          <path d="M10 142 L26 126 L36 130 M230 138 L214 122 L204 128" stroke="#342d3e" stroke-width="0.9"/>
        </g>`;
      break;
  }

  return `<svg class="hp-scene-svg" viewBox="0 0 240 210" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="${u}sc" cx="50%" cy="38%" r="64%">
        <stop offset="0%" stop-color="${g}" stop-opacity="0.22"/>
        <stop offset="56%" stop-color="#14101b" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#07050a" stop-opacity="0.96"/>
      </radialGradient>
      <pattern id="${u}ht" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
        <line x1="0" y1="0" x2="0" y2="12" stroke="#ffffff" stroke-width="0.6" opacity="0.028"/>
      </pattern>
      <linearGradient id="${u}lt" x1="0" y1="0" x2="0.85" y2="1">
        <stop offset="0%" stop-color="#e8dec6" stop-opacity="0.075"/>
        <stop offset="48%" stop-color="${a}" stop-opacity="0.02"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.42"/>
      </linearGradient>
    </defs>
    <rect width="240" height="210" fill="url(#${u}sc)"/>
    <rect width="240" height="210" fill="url(#${u}ht)"/>
    <!-- каменная кладка ниши по периметру -->
    <g stroke="#221c2c" stroke-width="0.85" fill="none" opacity="0.55">
      <line x1="6" y1="42" x2="36" y2="42"/><line x1="204" y1="42" x2="234" y2="42"/>
      <line x1="6" y1="84" x2="28" y2="84"/><line x1="212" y1="84" x2="234" y2="84"/>
      <line x1="6" y1="126" x2="30" y2="126"/><line x1="210" y1="126" x2="234" y2="126"/>
      <rect x="6" y="6" width="228" height="198" stroke="#30273b" stroke-width="0.8" opacity="0.5"/>
    </g>
    ${theme}
    <rect width="240" height="210" fill="url(#${u}lt)"/>
  </svg>`;
}

// ---- Задний векторный слой живой механики класса (256×256, за силуэтом бюста) ----
function backSigilSVG(id, u, a) {
  switch (id) {
    case 'knight':
      return `
        <g class="hp-sigil hp-sig-knight">
          <path class="hp-sig-flare" d="M128 22 L140 54 L174 40 L164 80 L204 88 L176 122 L206 148 L164 160 L128 192 L92 160 L50 148 L80 122 L52 88 L92 80 L82 40 L116 54 Z"
            fill="url(#${u}bg)" opacity="0.68"/>
          <path d="M56 138 Q128 184 200 138" fill="none" stroke="${a}" stroke-width="1.4" stroke-dasharray="6 9" opacity="0.48"/>
        </g>`;
    case 'heretic':
      return `
        <g class="hp-sigil hp-sig-heretic">
          <g class="hp-rune-ring">
            <circle cx="128" cy="108" r="88" fill="none" stroke="${a}" stroke-width="1.3" stroke-dasharray="10 6 2 6" opacity="0.7"/>
            <circle cx="128" cy="108" r="76" fill="none" stroke="${a}" stroke-width="0.85" opacity="0.42"/>
            <polygon points="128,22 202,150 54,150" fill="none" stroke="${a}" stroke-width="0.95" opacity="0.5"/>
            <polygon points="128,194 54,66 202,66" fill="none" stroke="${a}" stroke-width="0.95" opacity="0.42"/>
            <circle cx="128" cy="22" r="2.8" fill="${a}"/><circle cx="202" cy="150" r="2.8" fill="${a}"/><circle cx="54" cy="150" r="2.8" fill="${a}"/>
            <circle cx="128" cy="194" r="2.4" fill="${a}"/><circle cx="54" cy="66" r="2.4" fill="${a}"/><circle cx="202" cy="66" r="2.4" fill="${a}"/>
          </g>
        </g>`;
    case 'assassin':
      return `
        <g class="hp-sigil hp-sig-assassin">
          <path class="hp-slash s1" d="M26 186 Q96 112 222 30" fill="none" stroke="${a}" stroke-width="1.9" stroke-linecap="round" opacity="0.62"/>
          <path class="hp-slash s2" d="M230 186 Q160 112 34 30" fill="none" stroke="${a}" stroke-width="1.9" stroke-linecap="round" opacity="0.62"/>
          <path class="hp-slash s3" d="M22 118 Q128 86 234 118" fill="none" stroke="#dcebff" stroke-width="1" stroke-dasharray="14 18" opacity="0.42"/>
        </g>`;
    case 'necromancer':
      return `
        <g class="hp-sigil hp-sig-necro">
          <circle class="hp-necro-ring" cx="128" cy="116" r="84" fill="none" stroke="${a}" stroke-width="1.4" stroke-dasharray="3 9 14 9" opacity="0.62"/>
          <circle cx="128" cy="116" r="68" fill="none" stroke="${a}" stroke-width="0.85" stroke-dasharray="2 12" opacity="0.42"/>
        </g>`;
    case 'fanatic':
      return `
        <g class="hp-sigil hp-sig-fanatic">
          <g class="hp-fanatic-rays">
            <line x1="128" y1="8" x2="128" y2="52" stroke="${a}" stroke-width="1.8" opacity="0.72"/>
            <line x1="60" y1="28" x2="88" y2="66" stroke="${a}" stroke-width="1.5" opacity="0.58"/>
            <line x1="196" y1="28" x2="168" y2="66" stroke="${a}" stroke-width="1.5" opacity="0.58"/>
            <line x1="22" y1="84" x2="64" y2="96" stroke="${a}" stroke-width="1.4" opacity="0.52"/>
            <line x1="234" y1="84" x2="192" y2="96" stroke="${a}" stroke-width="1.4" opacity="0.52"/>
            <line x1="36" y1="142" x2="72" y2="128" stroke="${a}" stroke-width="1.1" opacity="0.42"/>
            <line x1="220" y1="142" x2="184" y2="128" stroke="${a}" stroke-width="1.1" opacity="0.42"/>
          </g>
          <circle cx="128" cy="92" r="78" fill="none" stroke="${a}" stroke-width="1" stroke-dasharray="4 8" opacity="0.42"/>
        </g>`;
    default:
      return `
        <g class="hp-sigil hp-sig-hollow">
          <circle cx="128" cy="108" r="76" fill="none" stroke="${a}" stroke-width="0.85" stroke-dasharray="2 10" opacity="0.32"/>
        </g>`;
  }
}

// ---- Детализированные SVG-частицы под каждый класс (разные формы, масштаб и слои) ----
const PARTICLE_SHAPES = {
  hollow: [
    // рваные хлопья пепла, искры и завитки дымки
    `<path d="M1 8 L5 2 L11 4 L9 10 L3 11 Z" fill="currentColor" opacity="0.75"/>`,
    `<path d="M2 10 Q6 5 4 1 Q8 4 10 9 Z" fill="currentColor" opacity="0.65"/>`,
    `<polygon points="6,1 10,6 5,11 2,5" fill="currentColor" opacity="0.8"/>`,
    `<path d="M2 11 C4 7 9 6 10 2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.55"/>`,
  ],
  knight: [
    // угловатые искры горна, вытянутые угли и кровавые осколки пепла
    `<path d="M6 0 L8 5 L6 12 L4 5 Z" fill="currentColor"/>`,
    `<path d="M2 10 L7 2 L10 4 L5 11 Z" fill="currentColor" opacity="0.9"/>`,
    `<path d="M6 1 C8 4 9 7 6 11 C4 8 4 5 6 1 Z" fill="currentColor"/>`,
    `<polygon points="6,1 11,6 6,10 2,6" fill="currentColor" opacity="0.85"/>`,
  ],
  heretic: [
    // рунические ромбы, оккультные кресты-глифы и серповидные осколки
    `<path d="M6 0 L10 6 L6 12 L2 6 Z M6 3 L8 6 L6 9 L4 6 Z" fill="currentColor" fill-rule="evenodd"/>`,
    `<path d="M6 1 L6 11 M2 5 L10 5 M3 9 L9 9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none"/>`,
    `<path d="M8 1 A5 5 0 1 0 8 11 A3.5 3.5 0 1 1 8 1 Z" fill="currentColor"/>`,
    `<polygon points="6,1 11,10 1,10" fill="none" stroke="currentColor" stroke-width="1.3"/>`,
  ],
  assassin: [
    // тонкие лезвийные полумесяцы, косые стальные росчерки и ледяные искры
    `<path d="M0 11 Q6 5 12 1 Q8 7 2 12 Z" fill="currentColor"/>`,
    `<path d="M1 10 L11 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
    `<path d="M6 0 L7.4 4.6 L12 6 L7.4 7.4 L6 12 L4.6 7.4 L0 6 L4.6 4.6 Z" fill="currentColor"/>`,
    `<path d="M1 11 Q7 8 11 2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>`,
  ],
  necromancer: [
    // призрачные язычки душ со светлым ядром и хвостом
    `<path d="M6 0 C9 3 10 7 6 11 C3 8 3 4 6 0 Z" fill="currentColor" opacity="0.85"/><circle cx="6" cy="6.8" r="1.8" fill="#ebfff4"/>`,
    `<path d="M6 1 C10 4 9 9 6 12 C2 9 3 4 6 1 Z" fill="currentColor" opacity="0.8"/><circle cx="6" cy="7" r="1.5" fill="#ebfff4"/>`,
    `<path d="M5 1 C9 3 10 7 7 11 C5 9 4 10 3 12 C2 8 3 4 5 1 Z" fill="currentColor" opacity="0.85"/><circle cx="6" cy="6" r="1.6" fill="#ebfff4"/>`,
    `<path d="M6 2 L9 7 L6 11 L3 7 Z" fill="currentColor" opacity="0.75"/><circle cx="6" cy="6.8" r="1.4" fill="#ebfff4"/>`,
  ],
  fanatic: [
    // четырёхлучевые литургические звёзды, золотые кадильные искры и завитки ладана
    `<path d="M6 0 L7.2 4.8 L12 6 L7.2 7.2 L6 12 L4.8 7.2 L0 6 L4.8 4.8 Z" fill="currentColor"/>`,
    `<path d="M6 1 C8 4 8.5 7 6 11 C3.5 7 4 4 6 1 Z" fill="currentColor" opacity="0.9"/><circle cx="6" cy="6.5" r="1.4" fill="#fff3c4"/>`,
    `<path d="M3 11 C2 7 9 6 8 1" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" opacity="0.75"/>`,
    `<polygon points="6,1 9,6 6,11 3,6" fill="currentColor" opacity="0.88"/>`,
  ],
};

function particlesHTML(id, mode) {
  const shapes = PARTICLE_SHAPES[id] || PARTICLE_SHAPES.hollow;
  const count = mode === 'banner' ? (id === 'necromancer' ? 10 : 10) : 4;
  let inner = '';
  for (let i = 0; i < count; i++) {
    const cls = id === 'necromancer' && i < 6 ? 'hp-p hp-p-soul' : 'hp-p';
    inner += `<i class="${cls} p${i + 1}"><svg viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg">${shapes[i % shapes.length]}</svg></i>`;
  }
  return `<span class="hp-particles${mode === 'banner' ? '' : ' hp-particles-sm'}" aria-hidden="true">${inner}</span>`;
}

// ---- Слой живых глаз (256×256): утопленные в тень глазниц, с мягким размытием и тенью надбровья ----
function eyesOverlaySVG(meta, fadeAccent, dormant = false) {
  const u = `hpe${++hpSeq}`;
  const a = meta.accent;
  const f = fadeAccent || a;
  const e = meta.eyes;

  const makeEye = (cx, cy, idx, tilt) => `
    <g class="hs-eye" data-x="${cx}" data-y="${cy}" data-rx="${e.erx}" data-ry="${e.ery}" data-pr="${e.pr}" data-scale="0.95" style="--hs:${a};--hf:${f}">
      <!-- мягкое рассеянное тление в глубине глазницы -->
      <ellipse class="hs-halo" cx="${cx}" cy="${cy}" rx="${(e.erx * 2.15).toFixed(1)}" ry="${(e.ery * 2.4).toFixed(1)}" fill="url(#${u}fh)"/>
      <clipPath id="${u}c${idx}">
        <ellipse class="hs-lid" cx="${cx}" cy="${cy}" rx="${(e.erx * 1.08).toFixed(2)}" ry="${e.ery.toFixed(2)}" transform="rotate(${tilt} ${cx} ${cy})"/>
      </clipPath>
      <g clip-path="url(#${u}c${idx})" opacity="0.88">
        <g class="hs-gaze">
          <ellipse class="hs-iris" cx="${cx}" cy="${cy}" rx="${(e.erx * 0.88).toFixed(2)}" ry="${(e.ery * 1.0).toFixed(2)}" fill="url(#${u}i)"/>
          <ellipse class="hs-pupil" cx="${cx}" cy="${cy}" rx="${e.pr.toFixed(2)}" ry="${(e.ery * 0.72).toFixed(2)}" fill="#07050b" opacity="0.78"/>
          <circle class="hs-spec" cx="${(cx - e.erx * 0.25).toFixed(2)}" cy="${(cy - e.ery * 0.2).toFixed(2)}" r="0.62" fill="#e8dec8" opacity="0.42"/>
        </g>
        <!-- тень от надбровной дуги / кромки забрала: вжимает глаз вглубь портрета -->
        <rect x="${(cx - e.erx * 1.4).toFixed(1)}" y="${(cy - e.ery * 1.4).toFixed(1)}" width="${(e.erx * 2.8).toFixed(1)}" height="${(e.ery * 2.8).toFixed(1)}" fill="url(#${u}br)"/>
      </g>
      <path class="hs-shut" d="M${(cx - e.erx * 0.95).toFixed(1)} ${(cy + 0.2).toFixed(1)} Q${cx} ${(cy + 1.3).toFixed(1)} ${(cx + e.erx * 0.95).toFixed(1)} ${(cy + 0.2).toFixed(1)}"
        fill="none" stroke="${a}" stroke-width="1.05" stroke-linecap="round" opacity="0" transform="rotate(${tilt} ${cx} ${cy})"/>
    </g>`;

  const fadeCrest = fadeAccent ? `
    <circle class="hp-fade-spark" cx="128" cy="${meta.id === 'fanatic' ? 196 : meta.id === 'heretic' ? 204 : 184}" r="2.8" fill="${fadeAccent}" opacity="0.58"/>
    <circle class="hp-fade-spark-glow" cx="128" cy="${meta.id === 'fanatic' ? 196 : meta.id === 'heretic' ? 204 : 184}" r="9.5" fill="url(#${u}fh)" opacity="0.45"/>` : '';

  return `<svg class="hp-eyes${dormant ? '' : ' dg-sil'}" viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="${u}fh" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${f}" stop-opacity="0.52"/>
        <stop offset="52%" stop-color="${f}" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="${f}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${u}i" cx="50%" cy="52%" r="58%">
        <stop offset="0%" stop-color="#e9dfc6" stop-opacity="0.72"/>
        <stop offset="32%" stop-color="${a}" stop-opacity="0.88"/>
        <stop offset="72%" stop-color="${a}" stop-opacity="0.56"/>
        <stop offset="100%" stop-color="#09070d" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${u}br" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#07050a" stop-opacity="0.76"/>
        <stop offset="36%" stop-color="#07050a" stop-opacity="0.22"/>
        <stop offset="78%" stop-color="#07050a" stop-opacity="0"/>
        <stop offset="100%" stop-color="#07050a" stop-opacity="0.52"/>
      </linearGradient>
    </defs>
    ${makeEye(e.lx, e.ly, 0, e.tilt)}
    ${makeEye(e.rx, e.ry, 1, -e.tilt)}
    ${fadeCrest}
  </svg>`;
}

// Главный конструктор портрета героя: готический фон + 256×256 PNG + живые глаза + детальные частицы
export function heroPortraitHTML(classId, faded = 0, imgUrl = null, opts = {}) {
  const meta = heroMeta(classId);
  const fadeAccent = fadeColorFor(faded);
  const mode = opts.mode || 'banner'; // 'banner' | 'medal'
  const dormant = !!opts.dormant;
  const u = `hpb${++hpSeq}`;
  const a = meta.accent;
  const g = meta.glow;
  const f = fadeAccent || a;

  const bgUrl = opts.bgUrl || null;
  const sceneBg = bgUrl
    ? `<img class="hp-scene-img${mode === 'medal' ? ' hp-scene-medal' : ''}" src="${bgUrl}" alt="" draggable="false" decoding="async">`
    : (mode === 'banner' ? bannerBackdropSVG(meta.id, u, a, g) : '');

  const backSvg = `<svg class="hp-back-svg" viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="${u}bg" cx="50%" cy="48%" r="50%">
        <stop offset="0%" stop-color="${a}" stop-opacity="0.5"/>
        <stop offset="55%" stop-color="${g}" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="${g}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    ${backSigilSVG(meta.id, u, a)}
  </svg>`;

  return `<span class="hp-wrap hp-${meta.id} hp-mode-${mode}${dormant ? ' hp-dormant' : ''}"
    data-hero="${meta.id}" data-tier="0" data-skels="0"
    style="--ha:${a};--hg:${g};--hf:${f};--hm:0;--medal-y:${meta.medalY}%;--ban-sz:${meta.banSz || 214}px;--ban-mb:${meta.banMb || -34}px;">
    ${sceneBg}
    <span class="hp-aura" aria-hidden="true"></span>
    ${backSvg}
    <span class="hp-react">
      <span class="hp-figure">
        <img class="hp-img sprite-hero" src="${imgUrl}" alt="" draggable="false" decoding="async">
        ${eyesOverlaySVG(meta, fadeAccent, dormant)}
      </span>
    </span>
    ${particlesHTML(meta.id, mode)}
    <span class="hp-mist" aria-hidden="true"></span>
    <span class="hp-surge" aria-hidden="true"></span>
    <span class="hp-lvl-vig" aria-hidden="true"></span>
  </span>`;
}

// ---- Синхронизация живого состояния механик, баффов и дебаффов на портрете ----
let lastSyncSig = '';
let cachedWrap = null;

function getWrap() {
  if (cachedWrap && cachedWrap.isConnected) return cachedWrap;
  cachedWrap = document.querySelector('#hero-face .hp-wrap');
  return cachedWrap;
}

export function computeHeroMechIntensity(s, cached = null) {
  if (!s || !s.hero) return { mech: 0, skels: 0 };
  const id = s.hero.classId || 'hollow';
  if (id === 'knight') {
    const mx = (cached && cached.maxHp) || heroMaxHp(s) || 1;
    const miss = Math.max(0, Math.min(1, 1 - Math.max(0, s.hero.hp) / mx));
    return { mech: miss, skels: 0 };
  }
  if (id === 'heretic') {
    const mm = (cached && cached.mMax) || manaMax(s) || 100;
    return { mech: Math.max(0, Math.min(1, (s.hero.mana || 0) / mm)), skels: 0 };
  }
  if (id === 'assassin') {
    const cap = CONFIG.STREAK_CRIT_CAP || 50;
    return { mech: Math.max(0, Math.min(1, (s.streak || 0) / cap)), skels: 0 };
  }
  if (id === 'necromancer') {
    const cap = Math.max(1, (cached && cached.skCap) || skeletonCap(s));
    const n = s.skeletons || 0;
    const vis = n <= 0 ? 0 : Math.min(6, Math.max(1, Math.round((n / cap) * 6)));
    return { mech: Math.max(0, Math.min(1, n / cap)), skels: vis };
  }
  if (id === 'fanatic') {
    const sac = s.sacrifice || 0;
    const v = sac > 0 ? Math.min(1, Math.log10(1 + sac) / 6) : 0;
    return { mech: v, skels: 0 };
  }
  const faded = (s.lifetime && s.lifetime.faded) || 0;
  return { mech: Math.min(1, faded / 6), skels: 0 };
}

export function syncHeroPortraitState(s, cached = null) {
  const wrap = getWrap();
  if (!wrap || !s || !s.hero) return;

  const { mech, skels } = computeHeroMechIntensity(s, cached);
  const mq = Math.round(mech * 50) / 50;
  const tier = mq >= 0.82 ? 3 : mq >= 0.48 ? 2 : mq >= 0.16 ? 1 : 0;

  const b = s.buffs || {};
  const rage = (b.rageT || 0) > 0;
  const greed = (b.greedT || 0) > 0;
  const breath = (b.breathT || 0) > 0;
  const rise = (b.riseT || 0) > 0;

  const uq = s.monster && s.monster.uq;
  const silence = !!(uq && (uq.silenceT || 0) > 0);
  const noose = !!(uq && (uq.nooseT || 0) > 0);

  const mx = (cached && cached.maxHp) || heroMaxHp(s) || 1;
  const hpFrac = Math.max(0, Math.min(1, (s.hero.hp || 0) / mx));
  const warn = hpFrac < 0.35;
  const crit = hpFrac < 0.18;

  const sig = `${wrap.dataset.hero}|${mq}|${tier}|${skels}|${+rage}${+greed}${+breath}${+rise}|${+silence}${+noose}|${+warn}${+crit}`;
  if (sig === lastSyncSig) return;
  lastSyncSig = sig;

  wrap.style.setProperty('--hm', mq.toFixed(2));
  wrap.dataset.tier = String(tier);
  wrap.dataset.skels = String(skels);

  wrap.classList.toggle('buff-rage', rage);
  wrap.classList.toggle('buff-greed', greed);
  wrap.classList.toggle('buff-breath', breath);
  wrap.classList.toggle('buff-rise', rise);
  wrap.classList.toggle('debuff-silence', silence);
  wrap.classList.toggle('debuff-noose', noose);
  wrap.classList.toggle('hp-warn', warn);
  wrap.classList.toggle('hp-crit', crit);
}

export function resetHeroPortraitSync() {
  lastSyncSig = '';
  cachedWrap = null;
}

// ---- Мягкие импульсы портрета на события боя (не сбивают дыхание .hp-figure) ----
const ACT_CLASSES = ['hp-act-attack', 'hp-act-crit', 'hp-act-cast', 'hp-act-sacrifice', 'hp-act-skeleton', 'hp-act-lvl', 'hp-act-hurt'];
let lastAttackAt = 0;

export function triggerHeroPortraitAction(kind, color = null) {
  if (document.hidden) return;
  const wrap = getWrap();
  if (!wrap) return;
  const now = performance.now();
  // Троттлинг обычных кликов, чтобы герой не дёргался при быстром клике
  if (kind === 'attack' && now - lastAttackAt < 260) return;
  if (kind === 'crit' && now - lastAttackAt < 180) return;
  if (kind === 'attack' || kind === 'crit') lastAttackAt = now;

  const cls = `hp-act-${kind}`;
  if (!ACT_CLASSES.includes(cls)) return;
  if (color) wrap.style.setProperty('--surge-col', color);
  else wrap.style.removeProperty('--surge-col');

  wrap.classList.remove(cls);
  if (!wrap.__actRafs) wrap.__actRafs = {};
  if (wrap.__actRafs[cls]) cancelAnimationFrame(wrap.__actRafs[cls]);
  const dur = kind === 'attack' ? 240 : kind === 'crit' ? 320 : kind === 'hurt' ? 480 : kind === 'lvl' ? 1250 : 520;
  wrap.__actRafs[cls] = requestAnimationFrame(() => {
    wrap.__actRafs[cls] = 0;
    wrap.classList.add(cls);
    if (!wrap.__actTimers) wrap.__actTimers = {};
    clearTimeout(wrap.__actTimers[cls]);
    wrap.__actTimers[cls] = setTimeout(() => wrap.classList.remove(cls), dur);
  });

  // Для повышения уровня — серебристое свечение рамки + дополнительные эффекты (блик, ореол, искры)
  if (kind === 'lvl') {
    const banner = wrap.closest('.hero-banner');
    if (banner) {
      banner.classList.remove('hb-lvl');
      const oldFx = banner.querySelector('.hb-lvl-fx');
      if (oldFx) oldFx.remove();
      if (banner.__lvlRaf) cancelAnimationFrame(banner.__lvlRaf);
      const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      banner.__lvlRaf = requestAnimationFrame(() => {
        banner.__lvlRaf = 0;
        banner.classList.add('hb-lvl');
        if (!reduce) {
          const fx = document.createElement('div');
          fx.className = 'hb-lvl-fx';
          fx.setAttribute('aria-hidden', 'true');
          let sparks = '';
          for (let i = 0; i < 12; i++) {
            const x = 8 + ((i * 7.8) % 84);
            const dx = ((i % 5) - 2) * 8;
            const dy = -(58 + (i % 4) * 26);
            const del = (i * 0.065).toFixed(2);
            const sz = (i % 3 === 0 ? 3.2 : 2.2).toFixed(1);
            sparks += `<i class="hb-lvl-spark" style="left:${x.toFixed(1)}%;--dx:${dx}px;--dy:${dy}px;--del:${del}s;--sz:${sz}px"></i>`;
          }
          fx.innerHTML = `<div class="hb-lvl-ring"></div><div class="hb-lvl-sheen"></div>${sparks}`;
          banner.appendChild(fx);
          clearTimeout(banner.__lvlFxTimer);
          banner.__lvlFxTimer = setTimeout(() => fx.remove(), 1600);
        }
        clearTimeout(banner.__lvlTimer);
        banner.__lvlTimer = setTimeout(() => banner.classList.remove('hb-lvl'), 1450);
      });
    }
  }
}
