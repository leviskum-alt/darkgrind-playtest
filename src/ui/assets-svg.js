// ============================================================================
// ПЕПЕЛЬНЫЕ ФОРМЫ — SVG-графика DARKGRIND (Визуал II: В2+В7)
//
// Стиль: тёмная живая плоть. Тело — силуэт с ТЕКСТУРОЙ (feTurbulence +
// feDiffuseLighting, свет своего оттенка на биом), края неровные, у слизней и
// ужасов плоть ШЕВЕЛИТСЯ (SMIL-анимация шума). Поверх тела — слои:
//   .dg-eye   — светящиеся глаза (пульс + редкое моргание)
//   .dg-limb  — конечности/щупальца/челюсти (медленное покачивание)
//   .dg-lid   — веко гигантского ока (моргает всем глазом)
//   .dg-swarm / .dg-wisp / .dg-void — дрожь роя, трепет огня, пульс Бездны
// Биом добавляет детали: лианы, капли гнили, кости в ногах, угли, трещины.
// Боссы — пульсирующая кровавая аура. Анимации описаны в style.css.
// Всё подключается ТОЛЬКО через assets.js — файл можно заменить целиком.
// ============================================================================

const BODY = '#2a2338';
const EDGE = '#cfc5b0';

function wrap(inner, cls = '') {
  return `<svg class="dg-svg ${cls}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
}
// мелкие иконки без текстурного фильтра плоти (в 26 px он съедал фигуру целиком)
const flat = (svg) => svg.replace(/ filter="url\(#[^)]+\)"/g, '');

// ---- скрытые <defs>: текстуры плоти по биомам + шевелящееся мясо ----
// Свет фильтра задаёт «материал»: болотная зелень, тёплые угли, холод врат...
const FLESH_LIGHTS = {
  'dg-flesh': '#e8e2d4',
  'dg-flesh-green': '#cfe0b8',
  'dg-flesh-pale': '#d8d8e8',
  'dg-flesh-warm': '#ffc890',
  'dg-flesh-cold': '#b0c6ee',
  'dg-flesh-violet': '#d8c2f2',
};

function fleshFilter(id, light, writhe) {
  const turb = writhe
    ? `<feTurbulence type="turbulence" baseFrequency="0.05" numOctaves="2" seed="4" result="t">
         <animate attributeName="baseFrequency" dur="11s" values="0.045;0.07;0.045" repeatCount="indefinite"/>
       </feTurbulence>
       <feDisplacementMap in="SourceGraphic" in2="t" scale="3.5" result="body"/>`
    : `<feOffset in="SourceGraphic" dx="0" dy="0" result="body"/>`;
  return `<filter id="${id}" x="-15%" y="-15%" width="130%" height="130%">
    ${turb}
    <feTurbulence type="fractalNoise" baseFrequency="0.22" numOctaves="3" seed="7" result="n"/>
    <feDiffuseLighting in="n" lighting-color="${light}" surfaceScale="2.4" result="l">
      <feDistantLight azimuth="235" elevation="46"/>
    </feDiffuseLighting>
    <feComposite in="l" in2="body" operator="arithmetic" k1="1.05" k2="0.14" k3="0" k4="0" result="lit"/>
    <feComposite in="lit" in2="body" operator="in"/>
  </filter>`;
}

function ensureDefs() {
  if (document.getElementById('dg-fx-defs')) return;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.id = 'dg-fx-defs';
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  let inner = '';
  for (const [id, light] of Object.entries(FLESH_LIGHTS)) inner += fleshFilter(id, light, false);
  inner += fleshFilter('dg-writhe', '#d4e4bc', true); // живая плоть — только шевелится
  svg.innerHTML = inner;
  document.body.appendChild(svg);
}

// ---- акценты биомов и материал тела ----

// ---- 12 базовых форм: тело с текстурой + глаза + конечности ----
const SHAPES = {
  humanoid: (a, f = 'dg-flesh') => `
    <g filter="url(#${f})">
      <path fill="${BODY}" d="M33 4 C26 3 20 7 20 13 C20 17 22 20 21 24 C19 30 17 38 14 56 L22 56 L26 40 L29 57 L37 57 L38 41 L42 55 L50 55 C48 40 46 32 44 25 C46 21 47 16 46 12 C45 7 40 5 33 4 Z"/>
      <path fill="${BODY}" d="M46 24 C52 30 56 42 58 52 L52 53 C50 44 46 34 42 28 Z"/>
    </g>
    <path d="M27 17 C30 21 37 21 41 16 C37 18 30 18 27 17 Z" fill="#000" opacity="0.65"/>
    <g class="dg-eyes" fill="${a}" style="color:${a}">
      <circle class="dg-eye" cx="28" cy="12" r="1.8"/>
      <circle class="dg-eye" cx="37" cy="14" r="1.4"/>
    </g>`,
  flyer: (a, f = 'dg-flesh') => `
    <g class="dg-limbs" fill="${BODY}">
      <path class="dg-limb" style="animation-duration:3.1s" d="M30 16 C22 8 12 4 3 6 C8 10 10 14 9 19 C13 17 17 18 20 21 C24 20 27 18 30 19 Z"/>
      <path class="dg-limb" style="animation-duration:3.7s" d="M34 16 C42 8 52 4 61 6 C56 10 54 14 55 19 C51 17 47 18 44 21 C40 20 37 18 34 19 Z"/>
    </g>
    <g filter="url(#${f})">
      <path fill="${BODY}" d="M32 12 C27 12 24 15 24 19 C24 24 27 30 29 36 C30 40 30 45 32 48 C34 45 34 40 35 36 C37 30 40 24 40 19 C40 15 37 12 32 12 Z"/>
      <path fill="${BODY}" d="M28 44 L26 56 L30 50 Z M36 44 L38 56 L34 50 Z"/>
    </g>
    <g class="dg-eyes" fill="${a}" style="color:${a}">
      <circle class="dg-eye" cx="29" cy="18" r="1.5"/>
      <circle class="dg-eye" cx="35" cy="18" r="1.5"/>
    </g>`,
  crawler: (a, f = 'dg-flesh') => `
    <g class="dg-limbs" stroke="${BODY}" stroke-width="2.2" fill="none" stroke-linecap="round">
      <path class="dg-limb" style="animation-duration:2.6s" d="M14 40 L8 30 L3 33"/>
      <path class="dg-limb" style="animation-duration:3s" d="M16 44 L7 44 L4 50"/>
      <path class="dg-limb" style="animation-duration:2.8s" d="M20 47 L14 55 L8 55"/>
      <path class="dg-limb" style="animation-duration:3.2s" d="M50 40 L56 30 L61 33"/>
      <path class="dg-limb" style="animation-duration:2.9s" d="M48 44 L57 44 L60 50"/>
      <path class="dg-limb" style="animation-duration:3.4s" d="M44 47 L50 55 L56 55"/>
    </g>
    <g filter="url(#${f})">
      <path fill="${BODY}" d="M12 42 C14 32 22 26 32 26 C42 26 50 32 53 42 C54 46 52 50 48 50 L17 50 C13 50 11 46 12 42 Z"/>
      <path fill="${BODY}" d="M30 26 C30 20 33 16 38 15 C43 14 47 17 47 22 C47 25 45 27 42 28 Z"/>
    </g>
    <g class="dg-eyes" fill="${a}" style="color:${a}">
      <circle class="dg-eye" cx="42" cy="20" r="2.2"/>
      <circle class="dg-eye" cx="46.5" cy="23" r="1.2"/>
    </g>`,
  blob: (a) => `
    <g filter="url(#dg-writhe)">
      <path fill="${BODY}" d="M32 8 C45 8 55 18 56 32 C57 45 48 55 34 56 C20 57 9 48 8 35 C7 22 19 8 32 8 Z"/>
    </g>
    <g class="dg-eyes" fill="${a}" style="color:${a}">
      <circle class="dg-eye" cx="24" cy="28" r="3"/>
      <circle class="dg-eye" cx="38" cy="25" r="2"/>
      <circle class="dg-eye" cx="42" cy="34" r="1.4"/>
    </g>
    <path fill="#060410" opacity="0.9" d="M22 40 C26 46 40 46 45 39 C42 47 25 48 22 40 Z"/>
    <path fill="${a}" opacity="0.95" d="M24 41 L26 45 L28 41 Z M32 43 L34 47 L36 43 Z M40 41 L42 45 L44 40 Z"/>
    <g class="dg-limbs" fill="${BODY}">
      <ellipse class="dg-limb" style="animation-duration:2.9s" cx="18" cy="55" rx="3" ry="5"/>
      <ellipse class="dg-limb" style="animation-duration:3.5s" cx="46" cy="54" rx="2.6" ry="4.5"/>
    </g>`,
  construct: (a, f = 'dg-flesh') => `
    <g class="dg-limbs" stroke="${BODY}" stroke-width="2" fill="none" stroke-linecap="round">
      <path class="dg-limb" style="animation-duration:3.8s" d="M39 8 L48 3"/>
      <path class="dg-limb" style="animation-duration:4.2s" d="M25 8 L16 4"/>
    </g>
    <g filter="url(#${f})">
      <path fill="${BODY}" d="M25 6 L39 6 L38 13 L43 20 L44 34 L40 56 L33 56 L34 38 L31 38 L30 56 L23 56 L20 34 L22 20 L26 13 Z"/>
    </g>
    <rect x="26" y="24" width="12" height="2.4" fill="${a}" opacity="0.9"/>
    <path d="M27 30 L30 34 M36 29 L33 33" stroke="${a}" stroke-width="1.2" opacity="0.6" fill="none"/>`,
  wisp: (a) => `
    <g class="dg-wisp">
      <path fill="${BODY}" d="M32 4 C37 12 44 18 45 29 C46 39 40 46 32 46 C24 46 18 39 19 29 C20 20 27 13 32 4 Z"/>
      <path fill="${a}" opacity="0.85" d="M32 16 C35 22 38 26 38 32 C38 37 35 40 32 40 C29 40 26 37 26 32 C26 26 29 22 32 16 Z"/>
      <path fill="${BODY}" d="M20 47 L44 47 L46 52 L18 52 Z M22 53 L42 53 L43 58 L21 58 Z"/>
    </g>`,
  swarm: (a) => `
    <g class="dg-swarm">
      <g fill="${BODY}">
        <circle cx="20" cy="24" r="6"/><circle cx="34" cy="18" r="5"/><circle cx="46" cy="26" r="6"/>
        <circle cx="16" cy="40" r="5"/><circle cx="30" cy="38" r="6"/><circle cx="44" cy="42" r="5"/>
        <circle cx="24" cy="52" r="4"/><circle cx="38" cy="52" r="5"/>
      </g>
      <g class="dg-eyes" fill="${a}" style="color:${a}">
        <circle class="dg-eye" cx="18" cy="23" r="1.3"/><circle class="dg-eye" cx="33" cy="17" r="1.3"/>
        <circle class="dg-eye" cx="45" cy="25" r="1.3"/><circle class="dg-eye" cx="29" cy="37" r="1.3"/>
        <circle class="dg-eye" cx="43" cy="41" r="1.3"/>
      </g>
    </g>`,
  bones: (a, f = 'dg-flesh') => `
    <g filter="url(#${f})">
      <path fill="${BODY}" d="M32 6 C20 6 13 14 13 25 C13 33 17 38 22 41 L23 48 L41 48 L42 41 C47 38 51 33 51 25 C51 14 44 6 32 6 Z"/>
    </g>
    <g class="dg-limbs">
      <path class="dg-limb" style="animation-duration:3.3s" fill="${BODY}" d="M23 48 L23 54 C23 56 26 57 32 57 C38 57 41 56 41 54 L41 48 Z"/>
    </g>
    <g class="dg-eyes" fill="${a}" style="color:${a}">
      <ellipse class="dg-eye" cx="24" cy="26" rx="4" ry="5"/>
      <ellipse class="dg-eye" cx="40" cy="26" rx="4" ry="5"/>
    </g>
    <path d="M30 34 L29 40 M34 34 L35 40" stroke="${a}" stroke-width="1.6" opacity="0.7" fill="none"/>`,
  crowned: (a, f = 'dg-flesh') => `
    <g class="dg-limbs" fill="${BODY}">
      <path class="dg-limb" style="animation-duration:4s" d="M45 30 C52 32 56 38 57 45 L52 46 C51 40 48 36 44 35 Z"/>
    </g>
    <g filter="url(#${f})">
      <path fill="${BODY}" d="M21 16 L25 22 L41 22 L44 16 L45 24 C47 28 47 33 45 37 L47 57 L38 57 L36 42 L30 42 L27 57 L18 57 L21 37 C18 33 18 27 20 23 Z"/>
    </g>
    <path fill="${BODY}" d="M20 16 L23 9 L27 14 L32 6 L37 14 L41 9 L44 16 Z"/>
    <g class="dg-eyes" fill="${a}" style="color:${a}">
      <circle class="dg-eye" cx="27" cy="28" r="1.8"/>
      <circle class="dg-eye" cx="38" cy="28" r="1.8"/>
    </g>
    <path d="M29 34 C32 36 35 36 37 34" stroke="#000" stroke-width="1.4" opacity="0.5" fill="none"/>`,
  horror: (a) => `
    <g class="dg-limbs" fill="${BODY}">
      <path class="dg-limb" style="animation-duration:3s" d="M32 14 C30 8 24 4 16 4 C10 4 6 8 6 12 C10 10 14 10 18 12 C22 14 27 16 30 18 Z"/>
      <path class="dg-limb" style="animation-duration:3.5s" d="M32 14 C34 8 40 4 48 4 C54 4 58 8 58 12 C54 10 50 10 46 12 C42 14 37 16 34 18 Z"/>
      <path class="dg-limb" style="animation-duration:2.8s" d="M20 38 C16 44 14 50 16 58 L20 57 C19 50 21 45 24 41 Z"/>
      <path class="dg-limb" style="animation-duration:3.3s" d="M44 38 C48 44 50 50 48 58 L44 57 C45 50 43 45 40 41 Z"/>
    </g>
    <g filter="url(#dg-writhe)">
      <path fill="${BODY}" d="M32 14 C40 14 46 20 46 28 C46 33 43 37 39 39 L40 56 L36 56 L34 42 L30 42 L28 56 L24 56 L25 39 C21 37 18 33 18 28 C18 20 24 14 32 14 Z"/>
    </g>
    <g class="dg-eyes" fill="${a}" style="color:${a}">
      <circle class="dg-eye" cx="26" cy="25" r="2"/>
      <circle class="dg-eye" cx="38" cy="25" r="2"/>
      <circle class="dg-eye" cx="32" cy="31" r="1.5"/>
      <circle class="dg-eye" cx="22" cy="30" r="1"/>
      <circle class="dg-eye" cx="42" cy="30" r="1"/>
    </g>`,
  eye: (a, f = 'dg-flesh') => `
    <g filter="url(#${f})">
      <path fill="${BODY}" d="M32 14 C44 14 54 24 60 32 C54 40 44 48 32 48 C20 48 10 40 4 32 C10 24 20 14 32 14 Z"/>
    </g>
    <circle cx="32" cy="31" r="10" fill="${a}"/>
    <circle cx="32" cy="31" r="4.5" fill="#0a080d"/>
    <path d="M14 30 C18 27 22 28 25 30 M40 27 C44 25 48 26 51 29" stroke="${a}" stroke-width="1" opacity="0.5" fill="none"/>
    <g class="dg-lid">
      <path fill="${BODY}" d="M4 32 C10 24 20 14 32 14 C44 14 54 24 60 32 C54 33 10 33 4 32 Z"/>
    </g>
    <g class="dg-limbs" stroke="${BODY}" stroke-width="2" fill="none" stroke-linecap="round">
      <path class="dg-limb" style="animation-duration:3.6s" d="M20 46 C18 51 15 54 11 56"/>
      <path class="dg-limb" style="animation-duration:4.1s" d="M44 46 C46 51 49 54 53 56"/>
    </g>`,
  gate: (a, f = 'dg-flesh') => `
    <g filter="url(#${f})">
      <path fill="${BODY}" d="M15 58 L15 27 C15 12 22 5 32 5 C42 5 49 12 49 27 L49 58 L40 58 L40 28 C40 20 37 15 32 15 C27 15 24 20 24 28 L24 58 Z"/>
      <rect x="12" y="55" width="40" height="5" fill="${BODY}"/>
    </g>
    <rect class="dg-void" x="30" y="22" width="4" height="34" fill="${a}" opacity="0.8"/>
    <g class="dg-eyes" fill="${a}" style="color:${a}">
      <rect class="dg-eye" x="26" y="30" width="2" height="2"/>
      <rect class="dg-eye" x="37" y="38" width="2" height="2"/>
      <rect class="dg-eye" x="29" y="46" width="2" height="2"/>
    </g>`,
};

// ---- герой: классы (акцент класса) ----
const HEROES = {
  hollow:      { accent: '#8a8578', shape: 'humanoid' },
  knight:      { accent: '#b3352c', shape: 'humanoid' },
  heretic:     { accent: '#a06cc4', shape: 'humanoid' },
  assassin:    { accent: '#7d9cc9', shape: 'humanoid' },
  necromancer: { accent: '#8fae9c', shape: 'crowned' },
  fanatic:     { accent: '#c9a227', shape: 'humanoid' },
};
// ---- клейма: сигилы ----
export function brandSVG(brandId) {
  if (brandId === 'assassin_b') {
    return wrap(`<defs>
      <linearGradient id="br-as-st" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#c4ccd8"/><stop offset="48%" stop-color="#5a606e"/><stop offset="100%" stop-color="#1d1a24"/></linearGradient>
      <linearGradient id="br-as-bl" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e04e3e"/><stop offset="100%" stop-color="#6e1416"/></linearGradient>
    </defs>
    <path d="M32 7 L55 32 L32 57 L9 32 Z" fill="#100c15" stroke="#453a54" stroke-width="1.6"/>
    <path d="M32 12 L50 32 L32 52 L14 32 Z" fill="none" stroke="#2c2438" stroke-width="0.9"/>
    <path d="M13 13 L46 43 L42 47 L11 16 Z" fill="url(#br-as-st)" stroke="#09070d" stroke-width="1"/>
    <path d="M15 16 L36 35 L33 37 L14 18 Z" fill="url(#br-as-bl)" opacity="0.85"/>
    <path d="M51 13 L18 43 L22 47 L53 16 Z" fill="url(#br-as-st)" stroke="#09070d" stroke-width="1"/>
    <path d="M49 16 L28 35 L31 37 L50 18 Z" fill="url(#br-as-bl)" opacity="0.85"/>
    <path d="M43 44 L51 51 M46 40 L40 46 M21 44 L13 51 M18 40 L24 46" stroke="#8a7a5a" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="32" cy="31" r="2.4" fill="#d84a3c"/>`, 'sigil');
  }
  if (brandId === 'necromancer_b') {
    return wrap(`<defs>
      <linearGradient id="br-nc-bn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#dcd2be"/><stop offset="65%" stop-color="#8b8272"/><stop offset="100%" stop-color="#3c3532"/></linearGradient>
      <radialGradient id="br-nc-gl" cx="50%" cy="55%" r="50%"><stop offset="0%" stop-color="#98c484" stop-opacity="0.55"/><stop offset="100%" stop-color="#0d0b10" stop-opacity="0"/></radialGradient>
    </defs>
    <circle cx="32" cy="34" r="25" fill="url(#br-nc-gl)"/>
    <path d="M17 20 L21 9 L27 17 L32 6 L37 17 L43 9 L47 20 Z" fill="#2b2633" stroke="#6f6678" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M18 22 C16 29 17 38 22 42 L23 50 L41 50 L42 42 C47 38 48 29 46 22 Z" fill="url(#br-nc-bn)" stroke="#1a1620" stroke-width="1.3"/>
    <ellipse cx="25.5" cy="32.5" rx="4.2" ry="4.8" fill="#0d0b10"/>
    <ellipse cx="38.5" cy="32.5" rx="4.2" ry="4.8" fill="#0d0b10"/>
    <circle cx="25.5" cy="32.5" r="2.1" fill="#89b874"/>
    <circle cx="38.5" cy="32.5" r="2.1" fill="#89b874"/>
    <path d="M32 37 L29.5 42 L34.5 42 Z" fill="#17131d"/>
    <path d="M26 46 L26 50 M30 46 L30 50 M34 46 L34 50 M38 46 L38 50" stroke="#1a1620" stroke-width="1.4"/>`, 'sigil');
  }
  if (brandId === 'fanatic_b') {
    return wrap(`<defs>
      <linearGradient id="br-fn-fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="#b84a24"/><stop offset="52%" stop-color="#d8a832"/><stop offset="100%" stop-color="#fff0bc"/></linearGradient>
      <linearGradient id="br-fn-wx" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#6e6352"/><stop offset="45%" stop-color="#cfc3ad"/><stop offset="100%" stop-color="#4e453b"/></linearGradient>
    </defs>
    <circle cx="32" cy="18" r="14" fill="#c9a227" opacity="0.16"/>
    <path d="M32 6 C26 14 25 20 28 25 C29.5 27.5 34.5 27.5 36 25 C39 20 38 14 32 6 Z" fill="url(#br-fn-fl)"/>
    <path d="M32 13 C29.8 17 29.5 20.5 31 23.5 C31.6 24.5 32.4 24.5 33 23.5 C34.5 20.5 34.2 17 32 13 Z" fill="#fff6d6" opacity="0.9"/>
    <rect x="24" y="27" width="16" height="27" rx="2" fill="url(#br-fn-wx)" stroke="#1b1622" stroke-width="1.2"/>
    <path d="M21 34 Q32 39 43 32 M21 43 Q32 48 43 41 M21 51 Q32 55 43 49" fill="none" stroke="#3c3446" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M24 35 L19 31 M40 34 L45 30 M24 44 L19 46 M40 43 L45 45" stroke="#7d728a" stroke-width="1.3" stroke-linecap="round"/>`, 'sigil');
  }
  const accent = { knight_b: '#b3352c', heretic_b: '#a06cc4', assassin_b: '#7d9cc9', necromancer_b: '#8fae9c', fanatic_b: '#c9a227' }[brandId] || EDGE;
  return wrap(`<path fill="none" stroke="${accent}" stroke-width="2.5"
    d="M32 6 L52 17 L52 45 L32 56 L12 45 L12 17 Z M32 16 L43 22 L43 40 L32 46 L21 40 L21 22 Z"/>
    <circle cx="32" cy="31" r="4" fill="${accent}"/>`, 'sigil');
}

// ---- метки внешности (малые глифы 16×16) ----
const MARK_PATHS = {
  scar:         `<path d="M4 12 L12 4 M8 8 L11 11" stroke="#c06060" stroke-width="1.6" fill="none"/>`,
  shadow:       `<path d="M8 2 A6 6 0 1 0 8 14 A4.6 4.6 0 1 1 8 2 Z" fill="#9db4d6" opacity="0.8"/>`,
  greedy_eyes:  `<circle cx="8" cy="8" r="5.5" fill="none" stroke="#c9a227" stroke-width="1.6"/><rect x="5" y="7" width="6" height="2" fill="#c9a227"/>`,
  halo_ash:     `<path d="M3 10 A5 5 0 0 1 13 10" fill="none" stroke="#cfc5b0" stroke-width="1.6"/><circle cx="8" cy="11" r="1.4" fill="#cfc5b0"/>`,
  red_hands:    `<path d="M8 3 C10 6 11 8 11 10 A3 3 0 1 1 5 10 C5 8 6 6 8 3 Z" fill="#b3352c"/>`,
  iron_silence: `<path d="M4 4 L12 12 M12 4 L4 12" stroke="#8a8578" stroke-width="1.8"/>`,
  ash_crown:    `<path d="M3 12 L3 6 L6 9 L8 4 L10 9 L13 6 L13 12 Z" fill="#b39ad6"/>`,
  white_eye:    `<ellipse cx="8" cy="8" rx="6" ry="4" fill="none" stroke="#cfc5b0" stroke-width="1.4"/><circle cx="8" cy="8" r="2" fill="#fff"/>`,
  iron_chain:   `<circle cx="5.5" cy="8" r="3" fill="none" stroke="#8a8578" stroke-width="1.5"/><circle cx="10.5" cy="8" r="3" fill="none" stroke="#8a8578" stroke-width="1.5"/>`,
  burnt_hands:  `<path d="M8 13 C10 10 10 7 8 3 C7 7 6 9 8 13 Z M8 13 C9 10 11 9 13 8" stroke="#c96b3c" stroke-width="1.5" fill="none"/>`,
  ravens_friend:`<path d="M4 10 L8 5 L9 8 L13 7 L9 10 L10 13 Z" fill="#7d9cc9"/>`,
  broken_vow:   `<path d="M8 3 A5 5 0 1 0 8 13 M6 5 L10 11 M10 5 L6 11" stroke="#c06060" stroke-width="1.4" fill="none"/>`,
  salt_taste:   `<path d="M8 2 C10 5 11 7 11 9 A3 3 0 1 1 5 9 C5 7 6 5 8 2 Z" fill="none" stroke="#9db4d6" stroke-width="1.4"/>`,
  quiet_step:   `<ellipse cx="8" cy="7" rx="3.4" ry="4.4" fill="#8fae9c" opacity="0.8"/><circle cx="7" cy="13" r="1.2" fill="#8fae9c"/><circle cx="10" cy="13.5" r="1.2" fill="#8fae9c"/>`,
};
export function markSVG(id) {
  const p = MARK_PATHS[id];
  if (!p) return null;
  return `<svg class="dg-svg dg-mark" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">${p}</svg>`;
}
