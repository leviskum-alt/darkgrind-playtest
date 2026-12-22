// ============================================================================
// C3: существа Врат Бездны (зоны 51–60) и Бездны (61+), 80×80.
// Единый стиль с Владыками: тёмный силуэт, зрелая пропорция, один ясный акцент.
//   Врата: каменно-синий и фиолетовый (как Нулл). Бездна: пурпур с оттенком по глубине.
// Анимационные акценты (CSS): дыхание всего существа (.gt-breath) и мерцание глаз (.gt-eye).
// Подключается из assets.mobIcon для iconId 'b5.<i>' и 'a<глубина>.<i>'.
// ============================================================================

const wrap = (inner, id, accent, extra = '') =>
  `<svg class="dg-svg gt-art gt-breath gt-${id}" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${id}" style="--ac:${accent};${extra}">${inner}</svg>`;

// глаз: ядро + свечение, мерцает (--d — смещение анимации)
const eye = (x, y, r, col, d = 0) =>
  `<g class="gt-eye" style="animation-delay:${d}s"><circle cx="${x}" cy="${y}" r="${r * 2.4}" fill="${col}" opacity=".22"/><circle cx="${x}" cy="${y}" r="${r}" fill="${col}"/></g>`;

const GATES = [
  // 0. Страж Врат — высокий латник с башенным щитом и алебардой, щель шлема горит
  (a) => `
    <path d="M62 6 L62 76" stroke="#4a4f66" stroke-width="2.4"/>
    <path d="M62 6 L72 14 L62 20 Z" fill="#8b93b8"/><path d="M58 14 L62 10 L66 14" stroke="#4a4f66" stroke-width="1.4" fill="none"/>
    <path d="M24 76 L26 40 L20 34 L24 22 L34 18 L46 18 L54 22 L56 34 L50 40 L52 76 Z" fill="#1d2033"/>
    <path d="M28 74 L29.5 41 L24.5 35 L27 25 L35 21.5 L45 21.5 L51 25 L53.5 35 L48.5 41 L50 74 Z" fill="#4b5578"/>
    <path d="M30 52 L50 52 M30 60 L50 60 M31 68 L49 68" stroke="#1d2033" stroke-width="1.4"/>
    <path d="M30 22 C30 10 36 6 40 6 C44 6 50 10 50 22 L47 22 L47 18 L33 18 L33 22 Z" fill="#7d86ad"/>
    <rect x="34" y="17" width="12" height="5" fill="#0c0e18"/>${eye(37.5, 19.5, 1.3, a)}${eye(42.5, 19.5, 1.3, a, .4)}
    <path d="M40 6 L40 0" stroke="${a}" stroke-width="2" stroke-linecap="round"/>
    <path d="M4 30 L4 62 C4 70 12 74 18 76 L18 28 C12 28 8 26 4 30 Z" fill="#2a3150" stroke="#8b93b8" stroke-width="1.6"/>
    <path d="M11 34 L11 66" stroke="${a}" stroke-width="1.2" opacity=".8"/>
    <path d="M52 42 L62 46" stroke="#4b5578" stroke-width="4.5" stroke-linecap="round"/>`,

  // 1. Порождение — сутулое долгорукое существо, рёбра и безглазый оскал
  (a) => `
    <path d="M10 76 L22 60 L18 44 L26 30 L40 22 L56 26 L62 40 L56 54 L66 76 Z" fill="#14121f"/>
    <path d="M16 74 L26 60 L23 45 L30 33 L41 27 L54 30 L58 41 L53 54 L61 74 Z" fill="#2c2742"/>
    <path d="M30 40 C36 42 44 42 52 38 M29 47 C36 50 46 50 54 45 M29 54 C36 57 44 57 52 53" stroke="#14121f" stroke-width="1.5" fill="none"/>
    <path d="M30 32 C26 24 30 14 40 12 C50 14 54 24 50 32 C46 30 34 30 30 32 Z" fill="#3a3358"/>
    <path d="M32 28 C36 33 44 33 48 28" fill="#0a0814"/>
    <path d="M33 28.5 L34.4 31 L35.8 29.3 L37.4 31.6 L39 29.6 L40.6 31.6 L42.2 29.3 L43.8 31.4 L45.4 29 L47 28.5" stroke="#e6def5" stroke-width="1.1" fill="none" stroke-linejoin="round"/>
    <path d="M34 20 C37 19 39 21 40 22 C41 21 43 19 46 20" stroke="${a}" stroke-width="1.2" fill="none" opacity=".9"/>
    <path d="M20 44 L8 62 L4 74 M60 44 L72 62 L76 74" stroke="#2c2742" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M6 70 L2 76 M7 72 L8 78 M74 70 L78 76 M73 72 L72 78" stroke="#e6def5" stroke-width="1.4" stroke-linecap="round"/>
    ${eye(35, 22, 1.1, a)}${eye(45, 22, 1.1, a, .6)}`,

  // 2. Шёпот — парящий дух в рваном капюшоне, под ним роящиеся глаза и рты
  (a) => `
    <path d="M40 4 C24 4 18 20 20 34 C22 46 14 58 8 72 C16 66 20 72 26 76 C28 70 32 72 36 78 C40 72 44 72 46 78 C52 72 56 70 60 76 C66 72 70 66 72 72 C66 58 58 46 60 34 C62 20 56 4 40 4 Z" fill="#171627"/>
    <path d="M40 8 C28 8 24 22 26 33 C28 44 22 56 18 66 C24 62 28 68 32 72 C34 66 38 68 40 74 C42 68 46 66 48 72 C52 68 56 62 62 66 C58 56 52 44 54 33 C56 22 52 8 40 8 Z" fill="#2a2945"/>
    <ellipse cx="40" cy="30" rx="12" ry="14" fill="#06050d"/>
    ${eye(35, 26, 1.5, a)}${eye(45, 26, 1.5, a, .5)}${eye(40, 33, 1.2, a, 1.1)}${eye(33, 35, .9, a, 1.6)}${eye(47, 36, .9, a, .2)}
    <path d="M34 40 C37 43 43 43 46 40" stroke="${a}" stroke-width="1" fill="none" opacity=".8"/>
    <path d="M22 50 L10 46 L6 52 M58 50 L70 46 L74 52" stroke="#7d7aa8" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M12 40 C8 36 8 30 12 26 M68 40 C72 36 72 30 68 26" stroke="${a}" stroke-width="1" fill="none" opacity=".55" stroke-linecap="round"/>`,

  // 3. Клык пустоты — тварь-полумесяц: изогнутый клык с глазом и шипастым хребтом
  (a) => `
    <path d="M14 76 C6 52 14 26 36 14 C50 6 64 8 70 14 C58 14 48 22 44 34 C40 48 46 62 56 76 Z" fill="#161426"/>
    <path d="M20 74 C14 52 20 30 38 20 C50 14 60 14 64 17 C54 19 46 27 42 37 C38 50 42 62 48 74 Z" fill="#3a3560"/>
    <path d="M26 72 C22 54 26 36 38 27" stroke="#6a64a0" stroke-width="2" fill="none" opacity=".6"/>
    <path d="M70 14 C60 10 50 12 40 18 C32 22 26 30 22 38 L30 30 C36 24 46 18 58 18 Z" fill="#e8e0f2"/>
    <ellipse cx="32" cy="44" rx="7" ry="8.5" fill="#06050d"/>
    ${eye(32, 44, 3, a)}<ellipse cx="32" cy="44" rx="1.2" ry="5" fill="#06050d"/>
    <path d="M14 56 L8 52 L12 60 M17 44 L10 38 L15 48 M24 32 L18 24 L22 35" fill="#e8e0f2" stroke="#161426" stroke-width=".8"/>
    <path d="M48 66 L58 70 L52 62 M44 54 L54 54 L46 48" fill="${a}" opacity=".8"/>`,

  // 4. Полый бог — исполин-идол, грудь пуста и полна звёзд, расколотый нимб, много рук
  (a) => `
    <defs><radialGradient id="hg-${a.slice(1)}" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="${a}" stop-opacity=".55"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="40" cy="38" rx="38" ry="38" fill="url(#hg-${a.slice(1)})"/>
    <path d="M30 6 A12 5 0 0 1 40 3" stroke="${a}" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M45 3 A12 5 0 0 1 52 8" stroke="${a}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".6"/>
    <path d="M24 78 L26 38 L20 30 L26 22 L34 20 L46 20 L54 22 L60 30 L54 38 L56 78 Z" fill="#1a1824"/>
    <path d="M28 76 L30 39 L25 31 L29 25 L35 23.5 L45 23.5 L51 25 L55 31 L50 39 L52 76 Z" fill="#8b86a8"/>
    <path d="M34 30 C34 16 37 12 40 12 C43 12 46 16 46 30 Z" fill="#9a95b8"/>
    <rect x="36" y="22" width="8" height="3.4" fill="#0c0b14"/>${eye(38.2, 23.7, 1, a)}${eye(41.8, 23.7, 1, a, .5)}
    <path d="M33 42 C33 56 38 62 40 62 C42 62 47 56 47 42 C44 38 36 38 33 42 Z" fill="#05040b"/>
    <circle cx="38" cy="46" r=".7" fill="#fff"/><circle cx="42" cy="50" r=".6" fill="${a}"/><circle cx="39.5" cy="55" r=".7" fill="#fff"/><circle cx="43" cy="44" r=".5" fill="#fff"/>
    <path d="M26 34 L14 40 L8 52 M54 34 L66 40 L72 52 M28 44 L16 56 M52 44 L64 56" stroke="#8b86a8" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <path d="M8 52 L5 58 M72 52 L75 58" stroke="#8b86a8" stroke-width="1.6" stroke-linecap="round"/>`,
];

const ABYSS = [
  // 0. Порождение Бездны — личинка с венцом щупалец и россыпью глаз
  (a) => `
    <ellipse cx="40" cy="48" rx="22" ry="20" fill="#120a1c"/>
    <ellipse cx="40" cy="48" rx="19" ry="17" fill="#2c1c44"/>
    <path d="M22 54 C12 58 8 66 12 74 M30 62 C26 70 28 76 34 78 M50 62 C54 70 52 76 46 78 M58 54 C68 58 72 66 68 74" stroke="#2c1c44" stroke-width="4.5" fill="none" stroke-linecap="round"/>
    <path d="M26 34 C20 24 22 14 28 10 M34 30 C32 20 34 10 40 6 M46 30 C48 20 46 10 52 8 M54 34 C60 24 58 14 52 12" stroke="#2c1c44" stroke-width="3.4" fill="none" stroke-linecap="round"/>
    ${eye(40, 44, 3, a)}${eye(30, 50, 1.6, a, .4)}${eye(50, 50, 1.6, a, .9)}${eye(34, 38, 1.2, a, 1.3)}${eye(47, 38, 1.2, a, .2)}${eye(40, 54, 1.2, a, 1.7)}
    <path d="M28 10 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M40 6 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M52 8 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0" fill="${a}" opacity=".85"/>`,

  // 1. Неименованное — гладкая безликая фигура, вместо лица провал
  (a) => `
    <path d="M26 78 L28 40 C24 34 26 22 40 20 C54 22 56 34 52 40 L54 78 Z" fill="#0b0712"/>
    <path d="M30 76 L31.5 41 C29 36 30 26 40 24.5 C50 26 51 36 48.5 41 L50 76 Z" fill="#241838"/>
    <ellipse cx="40" cy="31" rx="7" ry="8.5" fill="#000"/>
    <path d="M34 31 L46 31 M40 25 L40 37" stroke="${a}" stroke-width=".9" opacity=".6"/>
    <path d="M30 46 L20 66 M50 46 L60 66" stroke="#241838" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M20 66 L18 76 M60 66 L62 76" stroke="${a}" stroke-width="1" opacity=".7" stroke-linecap="round"/>
    <path d="M36 52 L44 52 M36 60 L44 60 M37 68 L43 68" stroke="#0b0712" stroke-width="1.2"/>
    ${eye(40, 31, 1.2, a)}`,

  // 2. Тень тебя — искажённый двойник героя: капюшон, белые глаза, контур света
  (a) => `
    <path d="M40 4 C26 4 20 16 22 28 C14 36 10 50 8 76 L72 76 C70 50 66 36 58 28 C60 16 54 4 40 4 Z" fill="#05040a"/>
    <path d="M40 8 C29 8 25 17 26.5 27 C19 35 16 50 14 72 L66 72 C64 50 61 35 53.5 27 C55 17 51 8 40 8 Z" fill="#0e0a18" stroke="${a}" stroke-width="1" opacity=".95"/>
    <path d="M32 26 C34 20 46 20 48 26 C48 33 44 38 40 38 C36 38 32 33 32 26 Z" fill="#000"/>
    <ellipse cx="35.5" cy="28" rx="2.8" ry="1.5" fill="#fff"/><ellipse cx="44.5" cy="28" rx="2.8" ry="1.5" fill="#fff"/>
    <ellipse cx="35.5" cy="28" rx="5.5" ry="3" fill="#fff" opacity=".12" class="gt-eye"/><ellipse cx="44.5" cy="28" rx="5.5" ry="3" fill="#fff" opacity=".12" class="gt-eye" style="animation-delay:.6s"/>
    <path d="M32 42 L26 70 M48 42 L54 70 M40 40 L40 72" stroke="${a}" stroke-width=".8" fill="none" opacity=".5"/>
    <path d="M24 56 L12 70 M56 56 L68 70" stroke="#0e0a18" stroke-width="5" stroke-linecap="round"/>
    <path d="M12 70 L8 76 M68 70 L72 76" stroke="${a}" stroke-width="1.2" stroke-linecap="round"/>`,

  // 3. Разлом — рваная щель в пространстве, внутри зубы и глаза
  (a) => `
    <path d="M42 2 L34 14 L40 22 L30 34 L38 42 L28 56 L36 62 L30 78 L46 66 L42 58 L54 46 L46 40 L56 28 L48 20 L52 10 Z" fill="${a}" opacity=".35"/>
    <path d="M42 8 L37 16 L42 23 L34 34 L41 41 L33 54 L39 60 L36 72 L45 63 L42 56 L51 46 L45 40 L52 29 L46 22 L49 14 Z" fill="#000"/>
    <path d="M42 8 L37 16 L42 23 L34 34 L41 41 L33 54 L39 60 L36 72 L45 63 L42 56 L51 46 L45 40 L52 29 L46 22 L49 14 Z" fill="none" stroke="${a}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M37 16 L41 18 L39 22 M34 34 L40 35 L37 39 M33 54 L38 53 L36 58 M52 29 L47 30 L49 35 M51 46 L46 46 L48 41" fill="#efe9f7" stroke="none"/>
    ${eye(42, 30, 1.6, a)}${eye(40, 49, 1.4, a, .7)}${eye(43, 16, 1.1, a, 1.2)}
    <path d="M24 20 L30 24 M22 44 L28 46 M60 24 L54 28 M62 52 L56 52" stroke="${a}" stroke-width="1.4" stroke-linecap="round" opacity=".6"/>`,

  // 4. Пожиратель — исполинская пасть-сфера с кольцами зубов
  (a) => `
    <circle cx="40" cy="42" r="34" fill="#0d0716"/>
    <circle cx="40" cy="42" r="30" fill="#2a1a40"/>
    <circle cx="40" cy="42" r="21" fill="#07040d"/>
    <g fill="#efe9f7">
      <path d="M40 14 L36 24 L44 24 Z"/><path d="M62 24 L54 30 L60 36 Z"/><path d="M68 44 L58 42 L58 50 Z" transform="rotate(8 63 46)"/><path d="M60 62 L52 56 L50 64 Z"/><path d="M40 70 L44 60 L36 60 Z"/><path d="M20 62 L28 56 L30 64 Z"/><path d="M12 44 L22 42 L22 50 Z" transform="rotate(-8 17 46)"/><path d="M18 24 L26 30 L20 36 Z"/>
    </g>
    <g fill="#bfb4d6"><path d="M40 24 L37.5 31 L42.5 31 Z"/><path d="M53 36 L47 38 L50 43 Z"/><path d="M53 50 L47 48 L49 54 Z"/><path d="M40 60 L42.5 53 L37.5 53 Z"/><path d="M27 50 L33 48 L31 54 Z"/><path d="M27 36 L33 38 L30 43 Z"/></g>
    <circle cx="40" cy="42" r="8" fill="#000"/>
    ${eye(40, 42, 2.6, a)}
    <path d="M10 14 C16 22 20 24 22 28 M70 14 C64 22 60 24 58 28" stroke="${a}" stroke-width="1.2" fill="none" opacity=".55" stroke-linecap="round"/>`,
];

export const GATE_COUNT = GATES.length;
const GATE_NAMES = ['gatekeeper', 'spawn', 'whisper', 'fang', 'hollowgod'];
const ABYSS_NAMES = ['larva', 'nameless', 'shadow', 'rift', 'devourer'];

// акценты: Врата — фиолетово-синий; Бездна — пурпур, сдвигающийся с глубиной
const GATE_ACC = ['#7fa0ff', '#b88aff', '#9f9aff', '#d08cff', '#c070ff'];

export function gatesArt(i) {
  const f = GATES[i % GATES.length];
  return f ? wrap(f(GATE_ACC[i % GATE_ACC.length]), GATE_NAMES[i % GATES.length], GATE_ACC[i % GATE_ACC.length]) : null;
}

// глубина: 1 = первая бездна (пурпур), дальше оттенок уходит через малиновый, красный и зелёный
export function abyssArt(depth, i) {
  const f = ABYSS[i % ABYSS.length];
  const hue = (Math.max(1, depth) - 1) * 38 % 360;
  const acc = '#d46bff';
  return f ? wrap(f(acc), ABYSS_NAMES[i % ABYSS.length], acc, `filter:hue-rotate(${hue}deg) saturate(${1 + Math.min(depth, 8) * 0.06});`) : null;
}
