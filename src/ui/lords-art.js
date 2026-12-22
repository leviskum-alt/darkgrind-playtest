// ============================================================================
// C2: портреты Владык локаций, 96×96. Каждый — свой силуэт, не перекраска:
//   orvik  — сутулый висельник с петлёй и балкой
//   sulma  — топяная мать: бугор тины, утопленные руки, камышовые волосы
//   hrodgar— костяной ярл в рогатом шлеме со щитом и топором
//   myrna  — безротая хормейстер со свечным венцом и дирижёрской палочкой
//   vaarn  — кайзер в пламенном венце и плаще из золы
//   null   — дверь с замочной скважиной вместо лица и связкой ключей
//   nothing— круг отсутствия с расколотым кольцом и осколками
// Подключается через assets.mobIcon('lord.<id>').
// ============================================================================

const wrap = (inner, id, col) =>
  `<svg class="dg-svg lord-art lord-${id}" viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${id}" style="--lc:${col}">${inner}</svg>`;

const ART = {
  orvik: (c) => `
    <path d="M10 20 L86 20 L86 26 L10 26 Z" fill="#3a2d22"/><path d="M10 20 L86 20" stroke="#6d5336" stroke-width="2"/>
    <path d="M48 26 L48 40" stroke="#b79d6a" stroke-width="2.4"/>
    <path d="M30 94 L30 60 L22 44 L26 40 L36 50 L38 36 C38 30 58 30 58 36 L60 50 L70 40 L74 44 L66 60 L66 94 Z" fill="#241c16"/>
    <path d="M33 92 L33 60 L26 45 L30 45 L38 54 L40 38 C42 34 54 34 56 38 L58 54 L66 45 L70 45 L63 60 L63 92 Z" fill="#40362b"/>
    <ellipse cx="48" cy="44" rx="8" ry="9.5" fill="#6e6a52"/>
    <path d="M40 44 C42 47 54 47 56 44" stroke="#241c16" stroke-width="1.4" fill="none"/>
    <circle cx="44" cy="41" r="1.8" fill="${c}"/><circle cx="52" cy="41" r="1.8" fill="${c}"/>
    <path d="M40 52 C44 56 52 56 56 52" stroke="#b79d6a" stroke-width="2.6" fill="none"/>
    <path d="M30 58 L22 80 L18 88 M66 58 L74 80 L78 88" stroke="#40362b" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M24 74 L18 70 M72 74 L78 70" stroke="#40362b" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M38 70 C44 76 52 76 58 70 M40 80 C46 85 50 85 56 80" stroke="#241c16" stroke-width="1.6" fill="none"/>
    <path d="M12 26 L20 40 M84 26 L76 40" stroke="#3a2d22" stroke-width="2.2"/>
    <path d="M34 36 L26 30 M62 36 L70 30" stroke="${c}" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>`,

  sulma: (c) => `
    <path d="M6 94 C6 62 24 44 48 44 C72 44 90 62 90 94 Z" fill="#14281f"/>
    <path d="M12 94 C13 68 28 52 48 52 C68 52 83 68 84 94 Z" fill="#245b44"/>
    <path d="M22 94 C24 76 34 66 48 66 C62 66 72 76 74 94 Z" fill="#1c4a37"/>
    <path d="M30 46 C26 30 34 18 48 18 C62 18 70 30 66 46 Z" fill="#17352a"/>
    <ellipse cx="48" cy="38" rx="12" ry="13" fill="#c8ddd2"/>
    <path d="M36 28 C32 40 34 54 30 66 M42 24 C40 40 41 56 38 70 M54 24 C56 40 55 56 58 70 M60 28 C64 40 62 54 66 66" stroke="#2f7a58" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M42 34 C42 42 43 46 41 52 M54 34 C54 42 53 46 55 52" stroke="${c}" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <ellipse cx="43" cy="34" rx="2.4" ry="3" fill="#0b1a14"/><ellipse cx="53" cy="34" rx="2.4" ry="3" fill="#0b1a14"/>
    <circle cx="43" cy="34" r="1" fill="${c}"/><circle cx="53" cy="34" r="1" fill="${c}"/>
    <path d="M14 78 L10 62 M12 66 L8 64 M12 66 L14 60" stroke="#9fd8bc" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M82 78 L86 62 M84 66 L88 64 M84 66 L82 60" stroke="#9fd8bc" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M24 88 L20 76 M72 88 L76 74" stroke="#9fd8bc" stroke-width="2" fill="none" stroke-linecap="round"/>
    <circle cx="20" cy="50" r="2" fill="${c}" opacity=".7"/><circle cx="78" cy="46" r="1.6" fill="${c}" opacity=".7"/><circle cx="14" cy="38" r="1.2" fill="${c}" opacity=".6"/>`,

  hrodgar: (c) => `
    <path d="M30 94 L32 52 L26 46 L28 38 L40 36 L56 36 L68 38 L70 46 L64 52 L66 94 Z" fill="#1c2638"/>
    <path d="M34 92 L35 54 L30 46 L32 40 L42 38.5 L54 38.5 L64 40 L66 46 L61 54 L62 92 Z" fill="#53698c"/>
    <path d="M36 62 L60 62 M36 70 L60 70 M37 78 L59 78" stroke="#1c2638" stroke-width="1.6"/>
    <path d="M34 36 C34 22 42 16 48 16 C54 16 62 22 62 36 L58 36 L58 30 L38 30 L38 36 Z" fill="#7b8fb0"/>
    <path d="M34 28 C26 26 22 18 24 10 C28 16 32 18 36 18 M62 28 C70 26 74 18 72 10 C68 16 64 18 60 18" fill="#cfd8ea" stroke="#1c2638" stroke-width="1"/>
    <rect x="40" y="30" width="16" height="9" fill="#0d1320"/>
    <circle cx="44.5" cy="34" r="1.8" fill="${c}"/><circle cx="51.5" cy="34" r="1.8" fill="${c}"/>
    <path d="M42 39 L42 43 M46 39 L46 43 M50 39 L50 43 M54 39 L54 43" stroke="#cfd8ea" stroke-width="1.4"/>
    <circle cx="22" cy="64" r="15" fill="#2a3a58" stroke="#7b8fb0" stroke-width="2"/>
    <circle cx="22" cy="64" r="5" fill="#7b8fb0"/><path d="M22 49 L22 79 M7 64 L37 64" stroke="#7b8fb0" stroke-width="1.2"/>
    <path d="M76 24 L76 92" stroke="#6a5a45" stroke-width="3" stroke-linecap="round"/>
    <path d="M76 24 C88 22 92 34 84 42 L76 40 Z" fill="#cfd8ea" stroke="#1c2638" stroke-width="1"/>
    <path d="M62 56 L76 62" stroke="#53698c" stroke-width="5" stroke-linecap="round"/>`,

  myrna: (c) => `
    <path d="M26 94 L34 46 C36 38 60 38 62 46 L70 94 Z" fill="#2c2312"/>
    <path d="M31 92 L38 48 C40 42 56 42 58 48 L65 92 Z" fill="#8c7430"/>
    <path d="M46 48 L48 92 M42 60 L40 90 M54 60 L56 90" stroke="#2c2312" stroke-width="1.4"/>
    <ellipse cx="48" cy="34" rx="9" ry="11" fill="#e9e1cd"/>
    <path d="M39 26 C38 18 44 14 48 14 C52 14 58 18 57 26" fill="#2c2312"/>
    <path d="M42 36 L54 36" stroke="#2c2312" stroke-width="1.4"/>
    <path d="M43 34.5 L43 37.5 M46 34.5 L46 37.5 M49 34.5 L49 37.5 M52 34.5 L52 37.5" stroke="#2c2312" stroke-width="1.1"/>
    <path d="M42 30 L46 30 M50 30 L54 30" stroke="#2c2312" stroke-width="1.8" stroke-linecap="round"/>
    <g fill="#efe8d8"><rect x="32" y="8" width="3.4" height="10"/><rect x="40" y="3" width="3.4" height="11"/><rect x="48" y="1" width="3.4" height="12"/><rect x="56" y="3" width="3.4" height="11"/><rect x="63" y="8" width="3.4" height="10"/></g>
    <g fill="${c}"><path d="M33.7 3 C35 5 35 7 33.7 8 C32.4 7 32.4 5 33.7 3Z"/><path d="M41.7 -2 C43 1 43 3 41.7 3.4 C40.4 3 40.4 1 41.7 -2Z" transform="translate(0 4)"/><path d="M49.7 -3 C51 0 51 2 49.7 2.4 C48.4 2 48.4 0 49.7 -3Z" transform="translate(0 4)"/><path d="M57.7 -2 C59 1 59 3 57.7 3.4 C56.4 3 56.4 1 57.7 -2Z" transform="translate(0 4)"/><path d="M64.7 3 C66 5 66 7 64.7 8 C63.4 7 63.4 5 64.7 3Z"/></g>
    <path d="M62 50 L84 28" stroke="#d9c88a" stroke-width="2.2" stroke-linecap="round"/><circle cx="85" cy="27" r="2.4" fill="${c}"/>
    <path d="M34 54 L18 66 M18 66 L14 60 M18 66 L22 70" stroke="#e9e1cd" stroke-width="2.4" stroke-linecap="round" fill="none"/>
    <path d="M10 40 L14 36 M82 62 L88 58" stroke="${c}" stroke-width="1.4" stroke-linecap="round" opacity=".6"/>`,

  vaarn: (c) => `
    <path d="M6 94 L22 40 L34 52 L48 44 L62 52 L74 40 L90 94 Z" fill="#2a211d"/>
    <path d="M12 92 L24 48 L34 58 L48 50 L62 58 L72 48 L84 92 Z" fill="#4a3a32"/>
    <path d="M28 94 L32 52 L48 46 L64 52 L68 94 Z" fill="#7a2f1c"/>
    <path d="M36 94 L38 60 L48 56 L58 60 L60 94 Z" fill="#a8441f"/>
    <path d="M40 70 L56 70 M40 78 L56 78" stroke="#2a211d" stroke-width="1.4"/>
    <path fill="#ffd08a" d="M48 62 L52 69 L48 76 L44 69 Z"/>
    <ellipse cx="48" cy="34" rx="10" ry="11.5" fill="#cfc2b0"/>
    <path d="M38 34 C40 28 56 28 58 34" fill="#241a16"/>
    <rect x="40" y="31" width="16" height="6" fill="#241a16"/>
    <circle cx="44.5" cy="34" r="1.8" fill="${c}"/><circle cx="51.5" cy="34" r="1.8" fill="${c}"/>
    <path d="M36 24 L38 8 L43 20 L48 4 L53 20 L58 8 L60 24 Z" fill="#8a6a22" stroke="#ffd08a" stroke-width="1"/>
    <g fill="${c}"><path d="M38 8 C34 12 37 16 38 18 C41 15 40 11 38 8Z"/><path d="M48 4 C43 10 46 14 48 17 C50 14 53 10 48 4Z" transform="translate(0 -2)"/><path d="M58 8 C54 12 56 15 58 18 C62 16 62 12 58 8Z"/></g>
    <circle cx="14" cy="36" r="1.4" fill="${c}"/><circle cx="82" cy="30" r="1.2" fill="${c}"/><circle cx="20" cy="22" r="1" fill="${c}"/><circle cx="76" cy="14" r="1.6" fill="${c}"/><circle cx="8" cy="52" r="1" fill="${c}"/>
    <path d="M70 70 L86 40" stroke="#7a6a58" stroke-width="3" stroke-linecap="round"/><path d="M83 44 L90 36 L88 48 Z" fill="${c}"/>`,

  null: (c) => `
    <path d="M24 94 L24 14 C24 8 30 6 48 6 C66 6 72 8 72 14 L72 94 Z" fill="#241438"/>
    <path d="M29 90 L29 17 C29 13 34 11.5 48 11.5 C62 11.5 67 13 67 17 L67 90 Z" fill="#3b2260"/>
    <path d="M33 86 L33 19 L63 19 L63 86 Z" fill="#2c1a4a" stroke="#6a45a8" stroke-width="1.2"/>
    <path d="M48 19 L48 86 M33 52 L63 52" stroke="#6a45a8" stroke-width="1"/>
    <circle cx="48" cy="40" r="6.5" fill="#0f0820"/><path d="M45 46 L48 56 L51 46 Z" fill="#0f0820"/>
    <circle cx="48" cy="40" r="2.6" fill="${c}"/><circle cx="48" cy="40" r="5.4" fill="none" stroke="${c}" stroke-width=".8" opacity=".7"/>
    <path d="M24 60 L10 66 M72 60 L86 66" stroke="#6a45a8" stroke-width="4" stroke-linecap="round"/>
    <g stroke="#d9c88a" stroke-width="1.8" fill="none" stroke-linecap="round"><circle cx="11" cy="72" r="3"/><path d="M11 75 L11 90 M11 82 L15 82 M11 88 L15 88"/><circle cx="21" cy="74" r="2.6"/><path d="M21 76.6 L21 88 M21 82 L24 82"/><circle cx="85" cy="72" r="3"/><path d="M85 75 L85 90 M85 82 L81 82 M85 88 L81 88"/><circle cx="75" cy="74" r="2.6"/><path d="M75 76.6 L75 88 M75 82 L72 82"/></g>
    <path d="M36 94 L36 90 M60 94 L60 90" stroke="#6a45a8" stroke-width="2"/>`,

  nothing: (c) => `
    <defs><radialGradient id="vg-${'nothing'}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#000"/><stop offset=".62" stop-color="#0a0210"/><stop offset="1" stop-color="${c}" stop-opacity=".55"/></radialGradient></defs>
    <circle cx="48" cy="48" r="38" fill="url(#vg-nothing)"/>
    <circle cx="48" cy="48" r="33" fill="#000"/>
    <path d="M48 8 A40 40 0 0 1 84 30" stroke="${c}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M88 44 A40 40 0 0 1 80 70" stroke="${c}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>
    <path d="M68 86 A40 40 0 0 1 30 88" stroke="${c}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".7"/>
    <path d="M18 72 A40 40 0 0 1 8 44" stroke="${c}" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M12 28 A40 40 0 0 1 30 12" stroke="${c}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".6"/>
    <path d="M34 48 L44 40 M58 40 L68 48 M40 58 L56 58" stroke="${c}" stroke-width="1" opacity=".45" stroke-linecap="round"/>
    <path fill="${c}" opacity=".9" d="M86 14 L92 18 L88 24 Z"/><path fill="${c}" opacity=".8" d="M6 18 L12 14 L11 22 Z"/><path fill="${c}" opacity=".7" d="M90 70 L94 76 L88 76 Z"/><path fill="${c}" opacity=".8" d="M8 82 L14 80 L12 88 Z"/>
    <circle cx="48" cy="48" r="3" fill="#000" stroke="${c}" stroke-width="1"/>`,
};

export const LORD_ART_IDS = Object.keys(ART);

export function lordArt(id, color = '#c9a227') {
  const f = ART[id];
  return f ? wrap(f(color), id, color) : null;
}
