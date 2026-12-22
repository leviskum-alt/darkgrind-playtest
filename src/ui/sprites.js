// ============================================================================
// PNG-СПРАЙТЫ (пак 0x72 DungeonTilesetII + Kenney Roguelike, CC0).
//
// Манифест путей + ленивый предзагрузчик. sprite(group, key) возвращает HTML
// <img> только если картинка реально готова (READY), иначе null —
// реестр assets.js в этом случае откатывается на SVG/эмодзи-фолбэк.
//
// Картинки один раз забираются fetch-ем и конвертируются в blob-URL:
// вкладки перерисовываются каждую секунду, и обычные <img src="/assets/...">
// при no-store сервера каждый раз ходили бы в сеть — блики и случайные сбои.
// blob живёт в памяти: перерисовка мгновенна и сетью не зависит.
// ============================================================================

const manifest = { mob: {}, hero: {}, lord: {}, ability: {}, gear: {}, hud: {}, memorial: {}, talent: {}, book: {}, companion: {}, camp: {}, crossroad: {}, bg: {} };

// b0..b4 рисуются PNG-спрайтами; b5 (Врата) и a* (Бездна) рисуются собственным SVG-артом (gatesArt/abyssArt)
for (let b = 0; b < 5; b++)
  for (let i = 0; i < 5; i++)
    manifest.mob[`b${b}_${i}`] = `assets/img/mob/b${b}_${i}.png`;

for (const h of ['hollow', 'knight', 'heretic', 'assassin', 'necromancer', 'fanatic']) {
  manifest.hero[h] = `assets/img/hero/${h}.png`;
  manifest.hero[`bg_${h}`] = `assets/img/hero/bg_${h}.png`;
}

for (const l of ['orvik', 'sulma', 'hrodgar', 'myrna', 'vaarn', 'null', 'nothing'])
  manifest.lord[l] = `assets/img/lord/${l}.png`;

for (const a of ['bloodoath', 'rift', 'shadowstep', 'rage', 'crush', 'greed', 'breath', 'rise', 'karma'])
  manifest.ability[a] = `assets/img/ability/${a}.png?v=2`;

for (const g of ['weapon', 'helmet', 'armor', 'amulet', 'ring', 'boots', 'relic'])
  manifest.gear[g] = `assets/img/gear/${g}.png`;

for (const h of [
  'gold', 'souls', 'soul_gem', 'xp', 'chest',
  'boss_shield', 'boss_rage', 'boss_leech', 'boss_window',
  'boss_noose', 'boss_mire', 'boss_oath', 'boss_silence', 'boss_ember', 'boss_door', 'boss_void',
  'passive_skel', 'chains_cross', 'skill_seal', 'settings', 'zone_prev', 'zone_next', 'farm_open', 'farm_locked', 'lvlup_crest', 'lvlup_wing', 'lvlup_rule', 'talent_keystone_frame', 'cursor_default', 'cursor_pointer', 'cursor_forbidden', 'cursor_help', 'cursor_grab', 'cursor_grabbing', 'cursor_resize_ew', 'cursor_resize_ns', 'cursor_resize_nwse', 'cursor_resize_nesw',
])
  manifest.hud[h] = `assets/img/hud/${h}.png`;
manifest.hud.skill_seal = 'assets/img/hud/skill_seal.png?v=2';

for (const mm of ['slaughter', 'greed', 'memory', 'path'])
  manifest.memorial[mm] = `assets/img/memorial/${mm}.png?v=2`;

for (const cr of ['quiet', 'rich', 'bloody', 'fog', 'greedy', 'holy', 'cursed', 'cursed2'])
  manifest.crossroad[cr] = `assets/img/crossroad/${cr}.png`;

for (const t of [
  'dagger', 'swords', 'eye', 'skull', 'bolt', 'crown', 'bone', 'flame', 'spark',
  'heart', 'shield', 'scar', 'drop', 'pray', 'orb', 'wind', 'candle', 'chain',
  'coin', 'book', 'trophy', 'hand', 'tomb', 'fog', 'moon',
  'thorns', 'cleaver', 'chalice', 'armor', 'hourglass', 'shatter', 'target',
])
  manifest.talent[t] = `assets/img/talent/${t}.png`;

for (const bk of [
  'first_blood', 'hundred', 'thousand', 'boss_50', 'rich', 'martyr', 'eternal', 'collector', 'talented', 'commander',
  'pacifist', 'executioner', 'poor', 'sinless', 'sprinter', 'bossbane', 'smith', 'legion',
  'patron_valgarh', 'patron_morn', 'patron_illid',
])
  manifest.book[bk] = `assets/img/book/${bk}.png`;

for (const c of ['archer', 'weeper', 'hound', 'apostate', 'golem', 'bard', 'druid', 'archmage'])
  for (let t = 0; t < 5; t++)
    manifest.companion[`${c}_${t}`] = `assets/img/companion/${c}_${t}.png`;

for (const cp of ['anvil', 'altar', 'archive'])
  manifest.camp[cp] = `assets/img/camp/${cp}.png`;

// фоны биомов рисуются кодом (bg.js): силуэты SVG без пиксель-арта — PNG-пак фонов не нужен

const READY = new Set();
const IN_FLIGHT = new Map(); // 'group/key' -> Promise
const BLOBS = {}; // 'group/key' -> objectURL
const BOX = {};   // 'mob/key' -> непрозрачный bbox {x,y,w,h} в пикселях арта (для автоподгонки размера)
let preloadStarted = false;
let preloadDone = 0;
let preloadTotal = 0;
const progressListeners = [];

async function fetchBlob(url, tries = 0) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    return URL.createObjectURL(await r.blob());
  } catch (e) {
    // сервер разработки может ронять запросы при bursts — пробуем ещё пару раз
    if (tries < 2) {
      await new Promise(res => setTimeout(res, 300 * (tries + 1)));
      return fetchBlob(url, tries + 1);
    }
    return null;
  }
}

function loadOne(group, key, url) {
  const id = `${group}/${key}`;
  if (READY.has(id)) return Promise.resolve(true);
  if (IN_FLIGHT.has(id)) return IN_FLIGHT.get(id);
  const p = (async () => {
    const u = await fetchBlob(url);
    if (u) {
      if (group === 'mob') await measureBox(id, u);
      BLOBS[id] = u;
      READY.add(id);
      return true;
    }
    return false;
  })().finally(() => IN_FLIGHT.delete(id));
  IN_FLIGHT.set(id, p);
  return p;
}

// у мобов арт занимает 10–30 px из 48 — без подгонки враг выглядит крошечным.
// Находим непрозрачный bbox, дальше sprite() масштабирует арт ЦЕЛЫМ множителем (пиксели остаются чёткими)
function measureBox(id, url) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
          if (d[(y * c.width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 >= 0) {
          const b = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, W: c.width, H: c.height };
          BOX[id] = b;
          BOX_BY_URL.set(url, { x0: b.x / b.W, y0: b.y / b.H, x1: (b.x + b.w) / b.W, y1: (b.y + b.h) / b.H });
        }
      } catch (e) { /* без подгонки — как раньше */ }
      res();
    };
    img.onerror = () => res();
    img.src = url;
  });
}

export function preloadSprites(onProgress) {
  if (typeof onProgress === 'function') {
    progressListeners.push(onProgress);
    onProgress(preloadDone, preloadTotal);
  }
  if (preloadStarted) return window.__dgSpritePreload || Promise.resolve();
  preloadStarted = true;
  const queue = [];
  for (const [group, keys] of Object.entries(manifest)) {
    for (const [key, url] of Object.entries(keys)) {
      if (!READY.has(`${group}/${key}`)) queue.push({ group, key, url });
    }
  }
  preloadTotal = queue.length;
  for (const fn of progressListeners) fn(preloadDone, preloadTotal);
  if (!preloadTotal) {
    window.__dgSpritePreload = Promise.resolve();
    return window.__dgSpritePreload;
  }

  let cursor = 0;
  const CONCURRENCY = 12;
  const worker = async () => {
    while (cursor < queue.length) {
      const { group, key, url } = queue[cursor++];
      await loadOne(group, key, url);
      preloadDone++;
      for (const fn of progressListeners) fn(preloadDone, preloadTotal);
    }
  };
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker());
  window.__dgSpritePreload = Promise.all(workers);
  return window.__dgSpritePreload;
}

export function spriteUrl(group, key) {
  const id = `${group}/${key}`;
  return READY.has(id) ? BLOBS[id] : null;
}
// кэш измеренного bbox по blob-URL (чтобы fx.js не вызывал getImageData повторно)
const BOX_BY_URL = new Map();
export function spriteBoxByUrl(url) {
  return BOX_BY_URL.get(url) || null;
}
function urlOf(group, key) {
  return spriteUrl(group, key);
}

// html <img> или null; для моба возвращает обёртку с классом босса (аура в CSS)
export function sprite(group, key, boss = false) {
  const url = urlOf(group, key);
  if (!url) return null;
  if (group === 'mob') {
    const b = BOX[`${group}/${key}`];
    let style = '';
    if (b) {
      // арт вырастает до ~230 px по большей стороне (множитель целый, макс. ×10), стоит «на земле»
      const k = Math.max(3, Math.min(8, Math.floor(210 / Math.max(b.w, b.h))));
      const left = 120 - (b.x + b.w / 2) * k, top = 218 - (b.y + b.h) * k;
      style = ` style="position:absolute;max-width:none;width:${b.W * k}px;height:${b.H * k}px;left:${left}px;top:${top}px"`;
    }
    return `<span class="mob-sprite${boss ? ' boss' : ''}"><img class="sprite" src="${url}"${style} alt="" draggable="false"></span>`;
  }
  return `<img class="sprite sprite-${group}${boss ? ' boss' : ''}" src="${url}" alt="" draggable="false">`;
}
