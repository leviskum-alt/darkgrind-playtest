// ============================================================================
// ВИЗУАЛЬНЫЙ РЕЕСТР — единственная точка, где живут иконки и графические хуки.
//
// Рендер (render.js) НЕ хранит эмодзи и пути к картинкам сам: он ходит сюда.
// Когда придёт время обновить визуал (спрайты, пиксель-арт, SVG, анимации) —
// меняется только этот файл: например, функция возвращает не символ, а
// `<img src="sprites/knight.png">` или добавляет CSS-класс с фоновой картинкой.
//
// Контракты:
//   hero(id)      → { icon, cls }        — портрет героя / класса
//   ability(id)   → { icon, cls }        — кнопка способности
//   buff(key)     → { icon, cls }        — активный эффект
//   mobIcon(iconId) → символ/элемент     — враг по стабильному id ('b0.2', 'a1.3')
//   companion(id) / camp(id) / memorial(id) → { icon }
// ============================================================================

import { BIOMES, ABYSS, COMPANIONS, CAMP, MEMORIAL, PATRONS, MILESTONE_LEVELS, LORDS, BOSS_MECHS } from '../game/constants.js';
import * as SVG from './assets-svg.js';
import { ico } from './icons.js';
import { lordArt } from './lords-art.js';
import { gatesArt, abyssArt } from './gates-art.js';
import { sprite, spriteUrl } from './sprites.js';
import { heroPortraitHTML } from './hero-art.js';

// классы и цвета Путей (без SVG-заглушек: все портреты и иконки грузятся до старта в main.js)
const HERO = {
  hollow:      { cls: '' },
  knight:      { cls: 'c-knight' },
  heretic:     { cls: 'c-heretic' },
  assassin:    { cls: 'c-assassin' },
  necromancer: { cls: 'c-necromancer' },
  fanatic:     { cls: 'c-fanatic' },
};

const PATRON = {
  valgarh: { icon: 'drop' },
  morn:    { icon: 'coin' },
  illid:   { icon: 'book' },
};

// МЕТКИ ВНЕШНОСТИ — следы сюжетных выборов (серо-моральная система, story.js).
const MARKS = {
  scar:         { icon: ico('scar'), title: 'Шрам: память о милосердии клинка', cls: 'm-scar' },
  shadow:       { icon: ico('moon'), title: 'Тень: ты оставил кого-то за спиной', cls: 'm-shadow' },
  greedy_eyes:  { icon: ico('coin'), title: 'Зрачки скупца', cls: 'm-greed' },
  halo_ash:     { icon: ico('spark'), title: 'Ореол пепла: вера, оплаченная чужим горем', cls: 'm-halo' },
  red_hands:    { icon: ico('drop'), title: 'Красные руки', cls: 'm-blood' },
  iron_silence: { icon: ico('chain'), title: 'Железное молчание', cls: 'm-iron' },
  ash_crown:    { icon: ico('crown'), title: 'Пепельная корона: ты обещал Бездне слишком многое', cls: 'm-crown' },
  white_eye:    { icon: ico('eye'), title: 'Белое око: ты видел то, что видеть не должен', cls: 'm-eye' },
  iron_chain:   { icon: ico('chain'), title: 'Цепь: долг, который не разорвать', cls: 'm-chain' },
  burnt_hands:  { icon: ico('flame'), title: 'Ожоги: ты вытащил кого-то из огня', cls: 'm-burn' },
  ravens_friend:{ icon: ico('raven'), title: 'Вороний друг: они узнают тебя', cls: 'm-raven' },
  broken_vow:   { icon: ico('crack'), title: 'Сломанный обет', cls: 'm-vow' },
  salt_taste:   { icon: ico('tear'), title: 'Солёные губы: ты плакал и не заметил', cls: 'm-salt' },
  quiet_step:   { icon: ico('foot'), title: 'Тихая поступь: тебя научили ходить по мёртвым', cls: 'm-step' },
};

const COMP_ACCENT = {
  archer: '#e0903a', weeper: '#a8e6d4', hound: '#c58cf0', apostate: '#f0e2b0',
  golem: '#e8602c', bard: '#e2b552', druid: '#9ed86b', archmage: '#b88aff',
};
export function companionAccent(id) { return COMP_ACCENT[id] || '#c9a227'; }

export function tierFor(level, milestones = MILESTONE_LEVELS) {
  let t = 0;
  for (const m of milestones) if (level >= m) t++;
  return t;
}

export const assets = {
  // портрет героя в панели и окне выбора класса: 256×256 иллюстрация + живые глаза + слои механик
  heroFace: (id, faded = 0, opts = {}) => {
    const key = id || 'hollow';
    const url = spriteUrl('hero', key);
    const bgUrl = spriteUrl('hero', 'bg_' + key);
    const o = typeof opts === 'string' ? { mode: opts } : (opts || {});
    if (url) return heroPortraitHTML(key, faded, url, { ...o, bgUrl });
    return '';
  },
  hero: (id) => {
    const key = id || 'hollow';
    const base = HERO[key] || HERO.hollow;
    return { icon: sprite('hero', key) || '', cls: base.cls };
  },
  ability: (id) => {
    const sp = sprite('ability', id);
    if (sp) return { icon: sp, cls: '' };
    return { icon: `<img class="sprite sprite-ability" src="assets/img/ability/${id}.png?v=2" alt="" draggable="false">`, cls: '' };
  },
  buff: (key) => {
    const map = { bloodoathT: 'bloodoath', shadowstepT: 'shadowstep', rageT: 'rage', greedT: 'greed', breathT: 'breath', riseT: 'rise' };
    return assets.ability(map[key] || 'rage');
  },
  mobIcon: (iconId, boss = false) => {
    if (String(iconId).startsWith('lord.')) {
      const L = LORDS.find(l => 'lord.' + l.id === iconId);
      if (L) {
        const img = sprite('lord', L.id, true);
        if (img) return `<span class="lord-wrap lord-${L.id}" style="--lc:${L.col}">${img}<span class="lord-particles" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span></span>`;
        const art = lordArt(L.id, L.col);
        if (art) return art;
      }
    }
    { // C3: существа Врат Бездны (b5.*) и Бездны (a<глубина>.*) — собственный арт вместо чужих спрайтов
      const g = /^b5\.(\d+)$/.exec(String(iconId)); if (g) { const art = gatesArt(+g[1]); if (art) return art; }
      const ab = /^a(\d+)\.(\d+)$/.exec(String(iconId)); if (ab) { const art = abyssArt(+ab[1], +ab[2]); if (art) return art; }
    }
    let key = String(iconId || '').replace('.', '_');
    // Бездна глубже первой: спрайтов только пять (a1_*), каждая следующая глубина — тот же бестиарий,
    // но с другим «оттенком пустоты» (hue-rotate). Без этого глубины 2+ падали на запасные SVG-формы.
    const m = /^a(\d+)_(\d+)$/.exec(key);
    let tint = '';
    if (m && +m[1] > 1) {
      const HUES = [0, 42, 96, 150, 205, 262, 312];
      tint = `--tint:hue-rotate(${HUES[(+m[1] - 1) % HUES.length]}deg)`;
      key = `a1_${m[2]}`;
    }
    const html = sprite('mob', key, boss);
    if (html) return tint ? html.replace('<span class="mob-sprite', `<span style="${tint}" class="mob-sprite`) : html;
    return '';   // арт ещё не загружен: пусто, а не старая заглушка (main.js ждёт спрайты до старта)
  },
  gear: (slotId) => sprite('gear', slotId) || `<img class="sprite sprite-gear" src="assets/img/gear/${slotId}.png" alt="" draggable="false">`,
  coin: () => sprite('hud', 'gold') || '',
  soulGem: () => sprite('hud', 'soul_gem') || '',
  talent: (id) => sprite('talent', id) || `<img class="sprite sprite-talent" src="assets/img/talent/${id}.png" alt="" draggable="false">`,
  deed: (id) => sprite('book', id) || `<img class="sprite sprite-book" src="assets/img/book/${id}.png" alt="" draggable="false">`,
  trial: (id) => sprite('book', id) || `<img class="sprite sprite-book" src="assets/img/book/${id}.png" alt="" draggable="false">`,
  hud: (id) => {
    const fallback = { gold: ico('coin'), souls: ico('diamond'), xp: ico('spark'), passive_skel: ico('skull') }[id] || ico('diamond');
    const mech = String(id).startsWith('boss_') && BOSS_MECHS[id.slice(5)];
    return { icon: sprite('hud', id) || (mech ? ico(mech.icon) : fallback) };
  },
  crossroad: (modId, fallbackIcon = 'candle') => sprite('crossroad', modId) || ico(fallbackIcon),
  // C1: портрет существа; level задаёт ступень эволюции (25/50/75/100)
  companion: (id, level = 0) => {
    const tier = tierFor(level, MILESTONE_LEVELS);
    return { icon: sprite('companion', `${id}_${tier}`) || `<img class="sprite sprite-companion" src="assets/img/companion/${id}_${tier}.png" alt="" draggable="false">`, tier };
  },
  camp: (id) => {
    return { icon: sprite('camp', id) || `<img class="sprite sprite-camp" src="assets/img/camp/${id}.png" alt="" draggable="false">` };
  },
  memorial: (id) => {
    const sp = sprite('memorial', id);
    if (sp) return { icon: sp };
    return { icon: `<img class="sprite sprite-memorial" src="assets/img/memorial/${id}.png?v=2" alt="" draggable="false">` };
  },
  patron: (id) => {
    return { icon: sprite('book', `patron_${id}`) || `<img class="sprite sprite-book" src="assets/img/book/patron_${id}.png" alt="" draggable="false">` };
  },
  brand: (id) => {
    const pngBrands = { knight_b: 1, heretic_b: 1, assassin_b: 1, necromancer_b: 1, fanatic_b: 1 };
    if (pngBrands[id]) {
      return { icon: `<img class="brand-img" src="assets/img/brands/${id}.png?v=3" alt="" draggable="false" aria-hidden="true">` };
    }
    return { icon: SVG.brandSVG(id) || ico('diamond') };
  },
  mark: (id) => {
    const svg = SVG.markSVG(id);
    if (svg) return { icon: svg, title: (MARKS[id] || {}).title || id, cls: (MARKS[id] || {}).cls || '' };
    return MARKS[id] || null;
  },
};
