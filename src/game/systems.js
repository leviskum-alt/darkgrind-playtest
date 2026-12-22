// Чистая логика без DOM.
import { CONFIG, COMPANIONS, CAMP, MEMORIAL, AFFIXES, RARITIES, SLOTS, SLOT_NAMES, MATERIALS, LEGEND_NAMES, MYTHIC_NAMES, LEGEND_HOOKS, PATRON_NODES, PATRON_BASE_SLOTS, BRANDS, DEEDS, RELIC_NAMES, RELIC_SLOTS, ZONE_MODS, COMPANION_MILESTONES, MILESTONE_LEVELS, REBIRTH_TIERS, PATH_IMPRINTS, monsterHP, goldFor, xpFor } from './constants.js';
import { storyAgg, hasSpecial, SPECIALS } from './story.js';
import { talentAgg } from './talents.js';
import { rand, randInt, pick, uid, fmt } from './format.js';

let _devPrefs = null;
export function setDevPrefsProvider(fn) {
  _devPrefs = fn;
}
export function getDevPrefs() {
  return _devPrefs ? _devPrefs() : null;
}

// Кадровый кэш статов на время синхронного read-only прохода (renderDynamic / renderTab).
// Привязан к конкретной ссылке state и сбрасывается в finally, поэтому клоны (compareItem) и мутации всегда видят свежие данные.
let _scState = null;
let _sc = null;
export function withStatCache(s, fn) {
  if (_scState === s && _sc) return fn();
  const prevS = _scState, prevC = _sc;
  _scState = s;
  _sc = Object.create(null);
  try { return fn(); }
  finally { _scState = prevS; _sc = prevC; }
}
function _storyAgg(s) {
  if (_scState === s && _sc.sto) return _sc.sto;
  const r = storyAgg(s);
  if (_scState === s) _sc.sto = r;
  return r;
}

const PATRON_BY_ID = new Map(PATRON_NODES.map(n => [n.id, n]));
const BRAND_BY_ID = new Map(BRANDS.map(b => [b.id, b]));
const MEMORIAL_BY_ID = new Map(MEMORIAL.map(m => [m.id, m]));
const RARITY_BY_ID = new Map(RARITIES.map(r => [r.id, r]));
const IMPRINT_BY_ID = new Map(PATH_IMPRINTS.map(p => [p.id, p]));

// кэш последнего посчитанного maxHp для высокочастотных UI-циклов (глаза, виньетка, аудио)
const runtimeMaxHp = new WeakMap();
export function setRuntimeMaxHp(s, val) {
  if (s && val > 0) runtimeMaxHp.set(s, val);
}
export function cachedHeroMaxHp(s) {
  const v = s ? runtimeMaxHp.get(s) : 0;
  return v > 0 ? v : heroMaxHp(s);
}

// ---- деяния: маленькие перманентные бонусы за счётчики всей игры ----
const DEED_DEFAULTS = {
  clickMult: 1, goldMult: 1, xpMult: 1, bossDmgMult: 1, hpMult: 1,
  dropMult: 1, talentAmp: 1, dpsMult: 1,
};
export function deedDone(s, d) {
  return (s.lifetime[d.cond.key] || 0) >= d.cond.need;
}
export function deedsAgg(s) {
  if (_scState === s && _sc.dea) return _sc.dea;
  const agg = { ...DEED_DEFAULTS };
  for (let i = 0; i < DEEDS.length; i++) {
    const d = DEEDS[i];
    if (!deedDone(s, d)) continue;
    for (const k in d.eff) agg[k] *= d.eff[k];
  }
  if (_scState === s) _sc.dea = agg;
  return agg;
}

// ---- Дары Горна (постоянные системные бонусы за 1..4 перерождения) ----
const REBIRTH_GIFT_DEFAULTS = {
  patronSlotAdd: 0, xpMult: 1, steelMult: 1, rareBoost: 1,
  keepRelicOnFade: false, killsReduce: 0, hpMult: 1, purifyBrand: false,
};
export function rebirthGiftAgg(s) {
  if (_scState === s && _sc.rbg) return _sc.rbg;
  const agg = { ...REBIRTH_GIFT_DEFAULTS };
  const r = Math.max(0, Math.floor((s && s.rebirths) || 0));
  for (let i = 0; i < REBIRTH_TIERS.length && i < r; i++) {
    const g = REBIRTH_TIERS[i].gift;
    if (!g) continue;
    if (g.patronSlotAdd) agg.patronSlotAdd += g.patronSlotAdd;
    if (g.xpMult) agg.xpMult *= g.xpMult;
    if (g.steelMult) agg.steelMult *= g.steelMult;
    if (g.rareBoost) agg.rareBoost *= g.rareBoost;
    if (g.keepRelicOnFade) agg.keepRelicOnFade = true;
    if (g.killsReduce) agg.killsReduce += g.killsReduce;
    if (g.hpMult) agg.hpMult *= g.hpMult;
    if (g.purifyBrand) agg.purifyBrand = true;
  }
  if (_scState === s) _sc.rbg = agg;
  return agg;
}

// ---- Отпечатки Путей (постоянные пассивные бонусы без штрафа за каждый класс, завершивший цикл Перерождения) ----
const IMPRINT_DEFAULTS = {
  hpMult: 1, abPowMult: 1, critAdd: 0, dpsMult: 1, goldMult: 1, xpMult: 1,
};
export function imprintsAgg(s) {
  if (_scState === s && _sc.imp) return _sc.imp;
  const agg = { ...IMPRINT_DEFAULTS };
  const list = s && s.lifetime && Array.isArray(s.lifetime.rebornClasses) ? s.lifetime.rebornClasses : null;
  if (list && list.length) {
    for (let i = 0; i < list.length; i++) {
      const imp = IMPRINT_BY_ID.get(list[i]);
      if (!imp || !imp.eff) continue;
      for (const k in imp.eff) {
        agg[k] = k === 'critAdd' ? agg[k] + imp.eff[k] : agg[k] * imp.eff[k];
      }
    }
  }
  if (_scState === s) _sc.imp = agg;
  return agg;
}

export function killsPerZone(s) {
  return Math.max(5, CONFIG.KILLS_PER_ZONE - rebirthGiftAgg(s).killsReduce);
}

// ---- Клеймо Перерождения: одно, навсегда, с ценой (на IV перерождении штраф очищается) ----
const BRAND_DEFAULTS = {
  clickMult: 1, goldMult: 1, xpMult: 1, dpsMult: 1, hpMult: 1,
  manaMaxAdd: 0, costMult: 1, critAdd: 0, bossChipMult: 1,
};
export function brandAgg(s) {
  if (_scState === s && _sc.bra) return _sc.bra;
  const agg = { ...BRAND_DEFAULTS };
  const b = s.brand ? BRAND_BY_ID.get(s.brand) : null;
  if (b) {
    Object.assign(agg, b.eff);
    if (rebirthGiftAgg(s).purifyBrand) {
      if (agg.clickMult < 1) agg.clickMult = 1;
      if (agg.goldMult < 1) agg.goldMult = 1;
      if (agg.xpMult < 1) agg.xpMult = 1;
      if (agg.dpsMult < 1) agg.dpsMult = 1;
      if (agg.hpMult < 1) agg.hpMult = 1;
      if (agg.bossChipMult > 1) agg.bossChipMult = 1;
    }
  }
  if (_scState === s) _sc.bra = agg;
  return agg;
}

// ---- Владыки: агрегат эффектов экипированных узлов ----
// ключи-множители перемножаются, аддитивные — складываются
const PATRON_MULT_KEYS = new Set([
  'clickMult', 'goldMult', 'xpMult', 'bossDmgMult', 'bossGoldMult', 'crushMult',
  'cdMult', 'greedMult', 'compCostMult', 'dropMult', 'legWeight', 'talentAmp',
  'dpsMult', 'anvilMult', 'skelMult',
]);
const PATRON_DEFAULTS = {
  clickMult: 1, goldMult: 1, xpMult: 1, bossDmgMult: 1, bossGoldMult: 1, crushMult: 1,
  cdMult: 1, greedMult: 1, compCostMult: 1, dropMult: 1, legWeight: 1, talentAmp: 1,
  critAdd: 0, rageDurAdd: 0, critMana: 0, manaPerClickAdd: 0, echoChance: 0,
  dmgPer10Zones: 0, dmgPerMissingHp: 0, dmgPer1kGold: 0,
  goldPer10Zones: 0, xpPer10Zones: 0, manaMaxAdd: 0, extraSlots: 0, greedDurAdd: 0,
  dpsMult: 1, anvilMult: 1, skelMult: 1,
};

export function patronAgg(s) {
  if (_scState === s && _sc.p) return _sc.p;
  const agg = { ...PATRON_DEFAULTS };
  const eq = s.patrons && s.patrons.equipped;
  if (!eq || !eq.length) { if (_scState === s) _sc.p = agg; return agg; }
  for (let i = 0; i < eq.length; i++) {
    const node = PATRON_BY_ID.get(eq[i]);
    if (!node) continue;
    for (const k in node.effect) {
      const v = node.effect[k];
      agg[k] = PATRON_MULT_KEYS.has(k) ? agg[k] * v : agg[k] + v;
    }
  }
  if (_scState === s) _sc.p = agg;
  return agg;
}

// таланты с учётом Печати Иллида и деяния «Талантливый» (talentAmp)
export function effectiveTalents(s, p = null, dea = null) {
  if (_scState === s && _sc.tal) return _sc.tal;
  const amp = (p || patronAgg(s)).talentAmp * (dea || deedsAgg(s)).talentAmp;
  const r = talentAgg(s, amp);
  if (_scState === s) _sc.tal = r;
  return r;
}

// деяние выполнено? (nodesUnlocked и испытания — особые условия)
export function nodeProgress(s, node) {
  if (node.cond.trial) {
    const done = s.trials.done.includes(node.cond.trial);
    return { cur: done ? 1 : 0, need: 1, done };
  }
  if (node.cond.key === 'nodesUnlocked') {
    let cur = 0;
    for (let i = 0; i < PATRON_NODES.length; i++) {
      const n = PATRON_NODES[i];
      if (n.id !== node.id && nodeProgress(s, n).done) cur++;
    }
    return { cur: Math.min(cur, node.cond.need), need: node.cond.need, done: cur >= node.cond.need };
  }
  const cur = s.lifetime[node.cond.key] || 0;
  return { cur: Math.min(cur, node.cond.need), need: node.cond.need, done: cur >= node.cond.need };
}

// слоты: 2 базовых + Дар Горна I (+1) + 1 за каждые 5 уровней Архива + Прозрение
export function patronSlots(s) {
  return PATRON_BASE_SLOTS + rebirthGiftAgg(s).patronSlotAdd + Math.floor(s.camp.archive / 5) + patronAgg(s).extraSlots;
}

// ---- герой ----
export function heroStats(s) {
  if (_scState === s && _sc.st) return _sc.st;
  const L = s.hero.level;
  const st = {
    str: 5 + Math.floor(L * 1.0),   // +1/уровень
    agi: 5 + Math.floor(L * 1.0),
    int: 3 + Math.floor(L * 0.5),
    vit: 3 + Math.floor(L * 0.5),
  };
  if (_scState === s) _sc.st = st;
  return st;
}

// ---- B2: урон монстра по герою ----
// Зависит от зоны, типа врага и защиты героя (Выносливость).
// Абсолютный урон считается от эталонного HP зоны expectedHeroHp(s, z) (база героя + 1 скромный аффикс hpFlat),
// а не от текущего maxHp — благодаря этому +HP%, hpFlat, Закалка брони, Плакальщик и −20% HP Клейма Убийцы
// реально меняют выживаемость (с мягким порогом ×3, чтобы чистые DPS-билды не ваншотились на глубоких зонах).
export function expectedHeroHp(s, zone) {
  const st = heroStats(s);
  const z = Math.max(1, zone || s.zone || 1);
  const base = 50 + st.vit * 10 + s.hero.level * 5;
  return base + 48 * Math.pow(1.12, z - 1);
}
export function monsterDmgPct(s, m) {
  const mon = m || s.monster;
  if (!mon) return 0;
  const z = Math.max(1, mon.zone || s.zone);
  const isTrueBoss = mon.boss && !mon.guard;
  const base = isTrueBoss
    ? CONFIG.CHIP_BOSS_PCT * (1 + (z - 1) * CONFIG.BOSS_DMG_ZONE_GROWTH) * (mon.lord ? CONFIG.LORD_DMG_MULT : 1)
    : CONFIG.CHIP_NORMAL_PCT * (1 + (z - 1) * CONFIG.MON_DMG_ZONE_GROWTH) * (mon.guard ? CONFIG.GUARD_DMG_MULT : 1);
  const def = 1 / (1 + heroStats(s).vit * CONFIG.MON_DEF_PER_VIT);
  return base * def;
}
export function monsterDmgPerSec(s, m, preMaxHp = null) {
  const mon = m || s.monster;
  if (!mon) return 0;
  const z = Math.max(1, mon.zone || s.zone);
  const pct = monsterDmgPct(s, mon);
  const maxHp = preMaxHp > 0 ? preMaxHp : heroMaxHp(s);
  const raw = expectedHeroHp(s, z) * pct;
  return Math.min(raw, maxHp * pct * 2.5);
}

function heroMaxHpWith(s, bra, dea, ca, sto, tal) {
  const st = heroStats(s);
  const flat = 50 + st.vit * 10 + s.hero.level * 5 + affixSum(s, 'hpFlat');
  const storyHpMult = Math.max(0.1, 1 + sto.hpMaxPct / 100);
  const armorTemperMult = s.equipment.armor ? (1 + 0.04 * softLevel(s.boneFlesh || 0)) : 1;
  return Math.max(1, Math.floor(flat * bra.hpMult * dea.hpMult * ca.hp
    * storyHpMult * (1 + (tal.hp || 0) / 100) * armorTemperMult * (1 + weeperHpSynergy(s))
    * rebirthGiftAgg(s).hpMult * imprintsAgg(s).hpMult));
}

export function heroMaxHp(s) {
  if (_scState === s && _sc.maxHp !== undefined) return _sc.maxHp;
  const dea = deedsAgg(s);
  const v = heroMaxHpWith(s, brandAgg(s), dea, companionChoicesAgg(s), _storyAgg(s), effectiveTalents(s, null, dea));
  if (_scState === s) _sc.maxHp = v;
  return v;
}

// ---- Пепел Перерождений: постоянный рост силы за каждый завершённый цикл ----
// Первые 4 перерождения (открывающие классы и пороги 25→50→75→100) дают мощный скачок;
// последующие (5+) продолжают усиливать героя в Бездне без взрыва чисел.
export function rebirthDmgMult(s) {
  const r = Math.max(0, Math.floor((s && s.rebirths) || 0));
  if (r <= 0) return 1;
  return Math.pow(2.6, Math.min(r, 4)) * Math.pow(1.25, Math.max(0, r - 4));
}
export function rebirthGoldMult(s) {
  const r = Math.max(0, Math.floor((s && s.rebirths) || 0));
  if (r <= 0) return 1;
  return Math.pow(2.0, Math.min(r, 4)) * Math.pow(1.20, Math.max(0, r - 4));
}
export function rebirthSoulsMult(s) {
  const r = Math.max(0, Math.floor((s && s.rebirths) || 0));
  if (r <= 0) return 1;
  return Math.pow(1.45, Math.min(r, 4)) * Math.pow(1.15, Math.max(0, r - 4));
}

export function memorialMult(s, id) {
  const m = s.memorial[id] || 0;
  const def = MEMORIAL_BY_ID.get(id);
  if (!def || m <= 0) return 1;
  return def.mult ? Math.pow(1 + def.per, m) : 1 + def.per * m;
}

// ---- множители снаряжения (включая реликвии) ----
function affixSum(s, key) {
  if (_scState === s) {
    if (!_sc.affix) {
      const m = Object.create(null);
      for (let i = 0; i < SLOTS.length; i++) {
        const it = s.equipment[SLOTS[i].id];
        if (it && it.affixes) for (let j = 0; j < it.affixes.length; j++) { const a = it.affixes[j]; m[a.key] = (m[a.key] || 0) + a.value; }
      }
      const rels = s.relics;
      if (rels) for (let i = 0; i < rels.length; i++) {
        const it = rels[i];
        if (it && it.affixes) for (let j = 0; j < it.affixes.length; j++) { const a = it.affixes[j]; m[a.key] = (m[a.key] || 0) + a.value; }
      }
      _sc.affix = m;
    }
    return _sc.affix[key] || 0;
  }
  let sum = 0;
  for (let i = 0; i < SLOTS.length; i++) {
    const it = s.equipment[SLOTS[i].id];
    if (it && it.affixes) for (let j = 0; j < it.affixes.length; j++) if (it.affixes[j].key === key) sum += it.affixes[j].value;
  }
  const rels = s.relics;
  if (rels) for (let i = 0; i < rels.length; i++) {
    const it = rels[i];
    if (it && it.affixes) for (let j = 0; j < it.affixes.length; j++) if (it.affixes[j].key === key) sum += it.affixes[j].value;
  }
  return sum;
}

// ---- синергии компаньонов ----
function companionLevel(s, id) {
  return s.companions[id] || 0;
}

export function goldSynergy(s) {
  // Гончая Бездны: +2% за каждые её 10 уровней (до +80%)
  const hound = Math.min(0.80, Math.floor(companionLevel(s, 'hound') / 10) * 0.02);
  // Прокажённый бард: +0.25% за уровень каждого другого (если сам нанят, до +150%)
  let bard = 0;
  if (companionLevel(s, 'bard') > 0) {
    let others = 0;
    for (let i = 0; i < COMPANIONS.length; i++) {
      const id = COMPANIONS[i].id;
      if (id !== 'bard') others += companionLevel(s, id);
    }
    bard = Math.min(1.50, others * 0.0025);
  }
  return hound + bard;
}

export function xpSynergy(s) {
  // Друид гнили: +3% за каждые его 5 уровней (до +150%)
  return Math.min(1.50, Math.floor(companionLevel(s, 'druid') / 5) * 0.03);
}

export function anvilSynergy(s) {
  // Голем из костей: +0.5% к силе Наковальни за уровень (до +150%)
  return Math.min(1.50, companionLevel(s, 'golem') * 0.005);
}
export function archerCritSynergy(s) {
  // Пепельный лучник: +0.5% шанса крита за каждые его 25 уровней (до +15%)
  return Math.min(0.15, Math.floor(companionLevel(s, 'archer') / 25) * 0.005);
}
export function weeperHpSynergy(s) {
  // Плакальщик: +1% макс. HP за каждые его 10 уровней (до +50%)
  return Math.min(0.50, Math.floor(companionLevel(s, 'weeper') / 10) * 0.01);
}

// ---- модификатор текущей зоны (перекрёстки) ----
export function zoneMod(s) {
  return s.zoneMods && s.zoneMods[s.zone] ? s.zoneMods[s.zone] : null;
}
export function zoneModMult(s, key) {
  const zm = zoneMod(s);
  return zm ? (zm[key] ?? 1) : 1;
}

// ---- вехи компаньонов: агрегатор выборов A/B ----
export function companionChoicesAgg(s) {
  if (_scState === s && _sc.ca) return _sc.ca;
  const agg = { dpsSelf: {}, teamDps: 1, gold: 1, xp: 1, click: 1, crit: 0, drop: 1, hp: 1, mana: 0 };
  for (const [compId, choices] of Object.entries(s.companionChoices || {})) {
    const miles = COMPANION_MILESTONES[compId] || [];
    for (const [lvlStr, pick] of Object.entries(choices || {})) {
      const idx = MILESTONE_LEVELS.indexOf(+lvlStr);
      if (idx < 0 || !miles[idx]) continue;
      const opt = miles[idx][pick];
      if (!opt) continue;
      if (opt.dpsSelf) agg.dpsSelf[compId] = (agg.dpsSelf[compId] || 1) * opt.dpsSelf;
      if (opt.teamDps) agg.teamDps *= 1 + opt.teamDps;
      if (opt.gold) agg.gold *= 1 + opt.gold / 100;
      if (opt.xp) agg.xp *= 1 + opt.xp / 100;
      if (opt.click) agg.click *= 1 + opt.click / 100;
      if (opt.drop) agg.drop *= 1 + opt.drop / 100;
      if (opt.hp) agg.hp *= 1 + opt.hp / 100;
      if (opt.crit) agg.crit += opt.crit;
      if (opt.mana) agg.mana += opt.mana;
    }
  }
  if (_scState === s) _sc.ca = agg;
  return agg;
}

// ---- кузня ----
// Счётчик перековки привязан к конкретному предмету (it.reforgeTier), а не к слоту:
// новая найденная вещь всегда начинает перековку с 0 (базовая цена и честные +25% / +15% за шаг).
export function slotReforgeCount(s, slot = 'weapon') {
  const it = s && s.equipment ? s.equipment[slot] : null;
  if (!it) return 0;
  if (typeof it.reforgeTier === 'number' && isFinite(it.reforgeTier)) return Math.max(0, it.reforgeTier);
  return 0;
}
function incItemReforge(s, slot, it) {
  const next = slotReforgeCount(s, slot) + 1;
  it.reforgeTier = next;
  if (!s.slotReforges || typeof s.slotReforges !== 'object') {
    s.slotReforges = { weapon: 0, helmet: 0, armor: 0, amulet: 0, ring: 0, boots: 0 };
  }
  s.slotReforges[slot] = next;
  if (slot === 'weapon') s.reforges = next;
  return next;
}
export function sharpCost(s) { return Math.ceil(6 * Math.pow(1.38, s.weaponSharp)); }
export function fleshCost(s) { return Math.ceil(8 * Math.pow(1.35, s.boneFlesh)); }
export function forgeCritCost(s) { return Math.ceil(12 * Math.pow(1.40, s.forgeCrit || 0)); }
// B6: цена перековки растёт по экспоненте, иначе усиление за линейную цену ломает баланс
export function reforgeCost(s, slot = 'weapon') { return Math.ceil(25 * Math.pow(1.38, slotReforgeCount(s, slot))); }
export function rerollAffixCost(s, slot = 'weapon') { return Math.max(10, Math.ceil(10 * Math.pow(1.2, slotReforgeCount(s, slot)))); }
export function craftWeaponCost(s) { return Math.ceil(45 * (1 + Math.max(0, (s.zone || 1) - 1) * 0.16)); }
// линейный уровень (без убывающей отдачи)
export function softLevel(n) {
  return n;
}
// заточка, закалка, гравировка и перековка; возвращают true при успехе
export function sharpenWeapon(s) {
  const c = sharpCost(s);
  if (!s.equipment.weapon || s.steel < c || s.weaponSharp >= CONFIG.CAMP_SHARP_MAX) return false;
  s.steel -= c; s.weaponSharp++; return true;
}
export function temperFlesh(s) {
  const c = fleshCost(s);
  if (!s.equipment.armor || s.steel < c || s.boneFlesh >= CONFIG.CAMP_FLESH_MAX) return false;
  s.steel -= c; s.boneFlesh++; return true;
}
export function engraveBlade(s) {
  const c = forgeCritCost(s);
  const cur = s.forgeCrit || 0;
  if (!s.equipment.weapon || s.steel < c || cur >= CONFIG.CAMP_CRIT_MAX) return false;
  s.steel -= c; s.forgeCrit = cur + 1; return true;
}
function rollItemAffixes(s, it, mult = 1) {
  const r = RARITIES.find(x => x.id === it.rarity) || RARITIES[0];
  const keys = Object.keys(AFFIXES), chosen = [];
  const want = Math.min(r.affixes, keys.length);
  while (chosen.length < want) { const k = pick(keys); if (!chosen.includes(k)) chosen.push(k); }
  it.affixes = chosen.map(key => {
    const def = AFFIXES[key];
    let v = rand(def.min, def.max) * (0.7 + r.mult * 0.3) * mult;
    if (key === 'hpFlat') v = v * Math.pow(1.12, it.zone || s.zone);
    return { key, value: Math.round(v * 10) / 10 };
  });
}
// Шанс успешной закалки оружия: плавный спад до лейт-закалки
// (+0→+1: 100%, +15: 3%, +25: 1.5%, начиная с +30: пол 1%)
const WEAPON_TEMPER_CHANCES = [
  1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.32, 0.25, 0.19,
  0.14, 0.105, 0.078, 0.058, 0.042, 0.03,
];
export function weaponTemperChance(tier = 0) {
  const t = Math.max(0, Math.floor(tier || 0));
  if (t < WEAPON_TEMPER_CHANCES.length) return WEAPON_TEMPER_CHANCES[t];
  if (t <= 25) return +(0.03 * Math.pow(0.5, (t - 15) / 10)).toFixed(4);
  if (t < 30) return +(0.015 * Math.pow(1 / 1.5, (t - 25) / 5)).toFixed(4);
  return 0.01;
}
// Закалка оружия: без потолка уровней, привязана к конкретному оружию, аффиксы НЕ меняет,
// шанс успеха падает с уровнем закалки. Возвращает 'ok' | 'fail' | false (нет оружия/стали).
export function temperWeapon(s, rng = Math.random) {
  const it = s && s.equipment ? s.equipment.weapon : null;
  const cur = slotReforgeCount(s, 'weapon');
  const c = reforgeCost(s, 'weapon');
  if (!it || s.steel < c) return false;
  s.steel -= c;
  if (rng() >= weaponTemperChance(cur)) return 'fail';
  const next = incItemReforge(s, 'weapon', it);
  if (!it.baseDmg) it.baseDmg = it.flatDmg;
  it.flatDmg = Math.ceil(it.baseDmg * (1 + 0.25 * next));
  return 'ok';
}
// перековка/закалка слота снаряжения (кроме реликвий):
// — оружие: закалка конкретного оружия (+25% базы за уровень, без лимита, с шансом, аффиксы не трогает)
// — прочие слоты: +15% к силе аффиксов за уровень перековки + новые аффиксы (до REFORGE_MAX)
export function reforgeItem(s, slot = 'weapon', rng = Math.random) {
  if (!SLOTS.some(sl => sl.id === slot)) return false;
  if (slot === 'weapon') return temperWeapon(s, rng) === 'ok';
  const it = s.equipment[slot];
  const cur = slotReforgeCount(s, slot);
  const c = reforgeCost(s, slot);
  if (!it || s.steel < c || cur >= CONFIG.REFORGE_MAX) return false;
  s.steel -= c;
  const next = incItemReforge(s, slot, it);
  rollItemAffixes(s, it, 1 + 0.15 * next);
  return true;
}
export function reforgeWeapon(s, rng = Math.random) { return reforgeItem(s, 'weapon', rng); }
// перекалка свойств: меняет только аффиксы надетого предмета (сохраняя уровень перековки предмета)
export function rerollItemAffixes(s, slot = 'weapon') {
  if (!SLOTS.some(sl => sl.id === slot)) return false;
  const it = s.equipment[slot], c = rerollAffixCost(s, slot);
  if (!it || !it.affixes || !it.affixes.length || s.steel < c) return false;
  s.steel -= c;
  const mult = slot === 'weapon' ? 1 : (1 + 0.15 * (it.reforgeTier || 0));
  rollItemAffixes(s, it, mult);
  return true;
}
// выковать новый предмет выбранного слота текущей зоны (веса редкостей как с врагов, не ниже редкого)
export function craftItem(s, slot = 'weapon') {
  if (!SLOTS.some(sl => sl.id === slot)) return null;
  const c = craftWeaponCost(s);
  if (s.steel < c) return null;
  const z = Math.max(1, s.zone || 1);
  const legW = patronAgg(s).legWeight;
  const rareB = rebirthGiftAgg(s).rareBoost;
  const pool = RARITIES.filter(r => r.weight > 0 && r.id !== 'common' && r.id !== 'magic');
  const weights = pool.map(r => weightForRarity(r, z, legW, rareB));
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
  let rarity = pool[0] || RARITIES[2];
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) { rarity = pool[i]; break; }
  }
  const it = rollItem(s, z, rarity, slot);
  if (slot === 'weapon') {
    it.flatDmg = Math.max(1, Math.round(2 * Math.pow(1.24, z) * rarity.mult * rand(0.92, 1.16)));
  }
  s.steel -= c;
  if (it.rarity === 'legendary' || it.rarity === 'mythic' || it.rarity === 'mythic_plus') {
    s.lifetime.legs = (s.lifetime.legs || 0) + 1;
  }
  if (!s.equipment[slot]) {
    s.equipment[slot] = it;
  } else {
    s.inventory.push(it);
    while (s.inventory.length > CONFIG.INV_CAP) {
      let idx = s.inventory.findIndex(x => x.rarity !== 'relic');
      if (idx < 0) idx = 0;
      const old = s.inventory.splice(idx, 1)[0];
      const gold = sellPrice(old);
      s.gold += gold;
      s.lifetime.goldEarned = (s.lifetime.goldEarned || 0) + gold;
      if (s.gold > (s.lifetime.maxGold || 0)) s.lifetime.maxGold = s.gold;
      s.lifetime.sold = (s.lifetime.sold || 0) + 1;
    }
  }
  return it;
}
export function meltValue(it, s = null) {
  if (!it) return 0;
  const r = RARITY_BY_ID.get(it.rarity) || RARITIES[0];
  const zone = Math.max(1, it.zone || 1);
  const affLen = Array.isArray(it.affixes) ? it.affixes.length : 0;
  const mult = s ? rebirthGiftAgg(s).steelMult : 1;
  return Math.max(1, Math.ceil((2 + affLen * 1.5) * r.mult * (1 + (zone - 1) * 0.12) * mult));
}
export function specialDmgMult(s) {
  let m = 1;
  if (hasSpecial(s, 'greed_curse') && (s.gold || 0) > 0) {
    m *= 1 + Math.min(2.0, Math.log10(1 + s.gold / 500) * 0.25);
  }
  if (hasSpecial(s, 'sin_counter')) {
    const choices = Object.values(s.story.seen || {}).reduce((a, b) => a + b, 0);
    m *= 1 + choices * 0.01;
  }
  if (hasSpecial(s, 'ash_trail')) m *= 1 + (s.runTrials.zonesClean || 0) * 0.005;
  return m;
}

// ---- итоговые множители ----
export function goldMult(s) {
  if (_scState === s && _sc.goldM !== undefined) return _sc.goldM;
  const p = patronAgg(s);
  const dea = deedsAgg(s);
  const t = effectiveTalents(s, p, dea);
  const st = _storyAgg(s);
  const ca = companionChoicesAgg(s);
  const greedBuff = s.buffs && s.buffs.greedT > 0 ? 2 * p.greedMult : 1; // Взгляд Скупца (+Мзда)
  const zones = 1 + p.goldPer10Zones * Math.floor(s.zone / 10);
  const feast = (s.story.flags && s.story.flags.feastT > 0) ? 10 : 1;   // Пир скупца
  const altarGrace = (s.buffs && s.buffs.altarGraceT > 0) ? 2 : 1;       // Золотая благодать Фанатика
  const raven = hasSpecial(s, 'raven_tax') ? 0.9 : 1;                    // Воронья доля
  const v = (1 + affixSum(s, 'goldPct') / 100) * (1 + goldSynergy(s)) * memorialMult(s, 'greed') * rebirthGoldMult(s) * imprintsAgg(s).goldMult * p.goldMult * zones * greedBuff
    * brandAgg(s).goldMult * dea.goldMult * (1 + (t.gld || 0) / 100) * st.goldMult * feast * altarGrace * raven
    * zoneModMult(s, 'gold') * ca.gold;
  if (_scState === s) _sc.goldM = v;
  return v;
}
export function xpMult(s) {
  if (_scState === s && _sc.xpM !== undefined) return _sc.xpM;
  const p = patronAgg(s);
  const dea = deedsAgg(s);
  const t = effectiveTalents(s, p, dea);
  const st = _storyAgg(s);
  const ca = companionChoicesAgg(s);
  const zones = 1 + p.xpPer10Zones * Math.floor(s.zone / 10);
  const debt = hasSpecial(s, 'xp_debt') ? 1.5 : 1;                       // Долг знания
  const v = (1 + affixSum(s, 'xpPct') / 100) * (1 + xpSynergy(s)) * (1 + softLevel(s.camp.altar) * 0.08) * memorialMult(s, 'memory') * rebirthGiftAgg(s).xpMult * imprintsAgg(s).xpMult * p.xpMult * zones
    * brandAgg(s).xpMult * dea.xpMult * (1 + (t.xp || 0) / 100) * st.xpMult * debt
    * zoneModMult(s, 'xp') * ca.xp;
  if (_scState === s) _sc.xpM = v;
  return v;
}
// сырой шанс крита БЕЗ потолка: всё, что выше 100%, превращается в шанс супер-крита
export function critChanceRaw(s) {
  if (_scState === s && _sc.critRaw !== undefined) return _sc.critRaw;
  const st = heroStats(s);
  const p = patronAgg(s);
  const t = effectiveTalents(s, p);
  // storyAgg.critAdd и companionChoicesAgg.crit — в процентах (3 = +3%); прочие — в долях
  let c = 0.05 + st.agi * 0.002 + (t.crit || 0) / 100 + affixSum(s, 'critCh') / 100
    + (s.equipment.weapon ? softLevel(s.forgeCrit || 0) * 0.005 : 0) + archerCritSynergy(s)
    + p.critAdd + brandAgg(s).critAdd + imprintsAgg(s).critAdd + _storyAgg(s).critAdd / 100 + companionChoicesAgg(s).crit / 100;
  if (s.hero.classId === 'assassin') c += Math.min(s.streak || 0, CONFIG.STREAK_CRIT_CAP + (t.scap || 0)) * 0.01;
  if (s.buffs && s.buffs.shadowstepT > 0) c += 0.5; // Шаг сквозь тень: +50% шанса крита
  if (s.buffs && s.buffs.castFrenzyT > 0) c += 0.25; // Пыл чар: +25% шанса крита
  if (s.buffs && s.buffs.ironWillT > 0) c += 0.25; // Панцирь ярости (Возмездие): +25% шанса крита
  if (t.oathCrit && s.buffs && s.buffs.bloodoathT > 0) c += 0.35; // Безумие клинка
  if (t.fanaticAura && s.hero.classId === 'fanatic' && (s.sacrifice || 0) > 0) {
    c += Math.min(0.40, Math.log10(1 + s.sacrifice) * 0.06); // Воплощённый Долг: до +40% крита
  }
  const v = c * zoneModMult(s, 'crit'); // туман режет крит
  if (_scState === s) _sc.critRaw = v;
  return v;
}
export function critChance(s) {
  const pr = _devPrefs ? _devPrefs() : null;
  if (pr && pr.devCritOn) return Math.max(0, Math.min(1, pr.devCritVal / 100));
  if (pr && pr.devSuperCritOn && pr.devSuperCritVal > 0) return 1;
  return Math.min(critChanceRaw(s), 1);
}
// супер-крит: избыток шанса крита сверх 100% (до 100% избытка). Бьёт ещё в SUPER_CRIT_MULT раз сильнее обычного крита
export const SUPER_CRIT_MULT = 2;
export function superCritChance(s) {
  const pr = _devPrefs ? _devPrefs() : null;
  if (pr && pr.devSuperCritOn) return Math.max(0, Math.min(1, pr.devSuperCritVal / 100));
  return Math.min(Math.max(critChanceRaw(s) - 1, 0), 1);
}
export function critMult(s) {
  const t = effectiveTalents(s);
  const overflow = Math.max(0, critChanceRaw(s) - 2); // избыток крита сверх 200% усиливает множитель крита (+1× за каждые +100%)
  let m = CRIT_MULT + (t.critm || 0) + (s.equipment.weapon ? softLevel(s.forgeCrit || 0) * 0.04 : 0) + overflow;
  if (s.buffs && s.buffs.shadowstepT > 0) m += 1; // Шаг сквозь тень: +1× к множителю крита
  if (t.oathCrit && s.buffs && s.buffs.bloodoathT > 0) m += 0.6; // Безумие клинка
  if (hasSpecial(s, 'double_edged')) m *= 1.5; // Обоюдный клинок
  return m;
}
export const CRIT_MULT = 2.5;

export function streakBreakSec(s) {
  return CONFIG.STREAK_BREAK_SEC + (effectiveTalents(s).streakGrace || 0);
}
export function bossTimerBase(s) {
  return CONFIG.BOSS_TIMER_SEC + (effectiveTalents(s).bossTimeAdd || 0);
}

// (яркость рыцаря и «Мрак» старых веток переехали в древо: lowhp/dps — см. clickDamage/autoDps)

// ---- мана и способности ----
export function manaMax(s) {
  if (_scState === s && _sc.manaMax !== undefined) return _sc.manaMax;
  const bleed = hasSpecial(s, 'mana_bleed') ? 30 : 0; // Кровотечение маны
  const p = patronAgg(s);
  const v = CONFIG.MANA_MAX + heroStats(s).int * 2 + p.manaMaxAdd + brandAgg(s).manaMaxAdd + _storyAgg(s).manaMaxAdd + (effectiveTalents(s, p).mana || 0) + bleed + companionChoicesAgg(s).mana;
  if (_scState === s) _sc.manaMax = v;
  return v;
}
export function manaRegen(s) { return 1 + (effectiveTalents(s).mregen || 0); }
export function manaPerClick(s) {
  return (2 + patronAgg(s).manaPerClickAdd) * (s.hero.classId === 'heretic' ? 2 : 1);
}
export function manaPerCrit(s) {
  const p = patronAgg(s);
  return (p.critMana || 0) + (effectiveTalents(s, p).cmana || 0);
}
export function manaPerKill(s) {
  return effectiveTalents(s).mk || 0;
}
export function abilityCost(s, ab) {
  return Math.ceil(ab.mana * (s.hero.classId === 'heretic' ? 0.7 : 1) * brandAgg(s).costMult);
}
export function abilityCd(s, ab) {
  const pr = _devPrefs ? _devPrefs() : null;
  if (pr && pr.devNoCd) return 0;
  const p = patronAgg(s);
  const cdr = Math.max(0, effectiveTalents(s, p).cdr || 0);
  return ab.cd * (s.hero.classId === 'heretic' ? 0.7 : 1) * p.cdMult * (1 / (1 + cdr / 100));
}
export function abilityPower(s) {
  const t = effectiveTalents(s);
  const overload = (t.manaOverload && (s.hero.mana || 0) >= manaMax(s) * 0.8) ? 1.45 : 1;
  return (1 + heroStats(s).int * 0.01 + (t.abpw || 0) / 100) * overload * imprintsAgg(s).abPowMult; // интеллект, Перелив пустоты и Отпечаток Бездны усиливают умения
}
export function buffDuration(s, base, patronBonus) {
  return base + patronBonus + (effectiveTalents(s).dur || 0);
}
export function crushPower(s) {
  const p = patronAgg(s);
  return 30 * (s.hero.classId === 'heretic' ? 2 : 1) * p.crushMult * abilityPower(s);
}
// Еретик: Разлом Бездны (мгновенный урон масштабируется от силы умений и Интеллекта)
export function riftPower(s) {
  return 18 * abilityPower(s);
}
// «залп» способности: секунды суммарного урона отряда. Иначе Сокрушение/Кара (×N клика) к середине игры — щелчок
export function abilityBurst(s, secs) {
  return autoDps(s) * secs * abilityPower(s);
}
// Фанатик: логарифмический бонус от пожертвованного золота (растёт на каждом порядке золота,
// без взрывной полиномиальной петли с экспоненциальным золотом глубоких зон)
export function fanaticSacrificeBonus(s, tal = null) {
  const sac = (s && s.sacrifice) || 0;
  if (!(sac > 0)) return 0;
  const t = tal || effectiveTalents(s);
  return Math.log10(1 + sac / 50) * 0.22 * (1 + (t.sacpw || 0) / 100);
}
// Фанатик: урон Кары растёт с суммой жертвы (за жизнь) и силой жертвы из древа;
// использует abilityPower(s), чтобы «Перелив пустоты» (мана ≥ 80%) честно работал и на Кару
export function karmaPower(s) {
  const t = effectiveTalents(s);
  const sac = s.sacrifice || 0;
  const sacTerm = sac > 0 ? Math.min(120, Math.log10(1 + sac / 50) * 3.5) : 0;
  return (1 + sacTerm * (1 + (t.sacpw || 0) / 100)) * abilityPower(s);
}

function patronGoldDmgMult(p, gold) {
  if (!p.dmgPer1kGold || !(gold > 0)) return 1;
  return 1 + Math.min(1.2, Math.log10(1 + gold / 1000) * p.dmgPer1kGold);
}

function squadRawWith(s, ca) {
  let total = 0;
  for (let i = 0; i < COMPANIONS.length; i++) {
    const c = COMPANIONS[i];
    const lvl = s.companions[c.id] || 0;
    if (lvl <= 0) continue;
    const milestones = Math.floor(lvl / CONFIG.MILESTONE_EVERY);
    total += c.baseDps * lvl * Math.pow(2, milestones) * (ca.dpsSelf[c.id] || 1);
  }
  return total;
}

function clickDamageWith(s, p, bra, sto, dea, tal, ca, sqRaw, maxHp) {
  const st = heroStats(s);
  const weapon = s.equipment.weapon;
  const anvilPower = 1 + softLevel(s.camp.anvil) * 0.10 * (1 + anvilSynergy(s)) * p.anvilMult;
  const sharpPower = 1 + 0.1 * softLevel(s.weaponSharp || 0); // заточка кузни
  const weaponBoost = weapon ? anvilPower * sharpPower : 1;
  const weaponDmg = weapon ? weapon.flatDmg * anvilPower * sharpPower : 0;
  const apostate = 1 + Math.min(1.50, companionLevel(s, 'apostate') * 0.005);
  const rageMult = s.buffs && s.buffs.rageT > 0 ? 4 : 1; // Ярость берсерка: ×4 урон кликов
  const bloodoathMult = s.buffs && s.buffs.bloodoathT > 0 ? 2 : 1; // Кровавый обет Рыцаря: ×2 урон кликов
  // ярость низкого HP: своя у рыцаря (сильнее от талантов), слабее — от узлов/талантов прочим
  const patronMissing = p.dmgPerMissingHp * 100; // 0.01 = +1% за каждый 1% недостающего HP
  const missing = maxHp > 0 ? Math.max(0, 1 - Math.max(0, s.hero.hp) / maxHp) : 0;
  const effMissing = (s.hero.classId === 'knight' && tal.knightApex) ? Math.max(0.5, missing) : missing;
  const knightScale = 1.5 + (tal.lowhp || 0);
  const missingMult = s.hero.classId === 'knight'
    ? 1 + (knightScale + patronMissing) * effMissing
    : 1 + (patronMissing + (tal.lowhp || 0) * 0.5) * missing;
  // Фанатик: принесённая жертва навеки усиливает удары (+ «сила жертвы» из древа)
  const sacrificeMult = 1 + fanaticSacrificeBonus(s, tal);
  // Новые механики талантов (Знамя Свиты, Оплот спокойствия, Возмездие, Берсерк, Перелив, Серия, Легион, Крылья, Вершины)
  const dpsShare = CONFIG.CLICK_DPS_SHARE * (tal.squadEcho ? 2.5 : 1);
  const highHpMult = (tal.highHpDmg && maxHp > 0 && s.hero.hp >= maxHp * 0.7) ? (1 + tal.highHpDmg / 100) : 1;
  const ironWillMult = (s.buffs && s.buffs.ironWillT > 0) ? 1.5 : 1;
  const knightApexMult = (tal.knightApexKs && maxHp > 0 && s.hero.hp < maxHp * 0.5) ? 1.6 : 1;
  const knightCapstoneClk = (tal.knightApex && s.hero.classId === 'knight' && maxHp > 0 && s.hero.hp < maxHp * 0.4) ? 1.5 : 1;
  const bastionApexMult = (tal.bastionApex && ((s.ward || 0) >= 1 || (maxHp > 0 && s.hero.hp >= maxHp * 0.7))) ? 1.55 : 1;
  const ashApexMult = (s.buffs && s.buffs.ashVortexT > 0) ? (1 + 0.25 * Math.min(3, s.ashVortexStacks || 1)) : 1;
  const dutyBlessMult = (s.buffs && s.buffs.dutyBlessT > 0) ? 1.45 : 1;
  const manaOvMult = (tal.manaOverload && (s.hero.mana || 0) >= manaMax(s) * 0.8) ? 1.45 : 1;
  const streakDmgMult = (tal.streakDmg && s.hero.classId === 'assassin') ? (1 + Math.min(s.streak || 0, 100) * 0.015) : 1;
  const skelClickMult = tal.skelCrit ? (1 + skeletonCount(s) * 0.02) : 1;
  const wardDmgMult = (tal.overhealWard && (s.ward || 0) >= 1) ? 1.45 : 1;
  const greedDmgMult = (tal.greedPower && (s.gold || 0) > 0) ? (1 + Math.min(0.90, Math.log10(1 + s.gold / 500) * 0.22)) : 1;
  const hereticManaClk = (tal.hereticManaClick && (s.hero.mana || 0) > 0) ? (1 + (s.hero.mana || 0) * 0.0035) : 1;
  const altarGraceClk = (s.buffs && s.buffs.altarGraceT > 0) ? 1.6 : 1;
  // клик = своя сила + (оружие + доля отряда) × мастерство оружия (Наковальня и Заточка).
  // Благодаря этому Наковальня, Голем и Заточка не обесцениваются в поздней игре, когда растёт отряд.
  return (1 + st.str * 2 + weaponDmg * 5 + sqRaw * dpsShare * weaponBoost)
    * (1 + affixSum(s, 'dmgPct') / 100)
    * apostate
    * missingMult
    * rageMult
    * bloodoathMult
    * memorialMult(s, 'slaughter')
    * rebirthDmgMult(s)
    * p.clickMult
    * (1 + p.dmgPer10Zones * Math.floor(s.zone / 10))
    * patronGoldDmgMult(p, s.gold)
    * bra.clickMult
    * sacrificeMult
    * (1 + (tal.clk || 0) / 100)
    * highHpMult
    * ironWillMult
    * knightApexMult
    * knightCapstoneClk
    * bastionApexMult
    * ashApexMult
    * dutyBlessMult
    * manaOvMult
    * streakDmgMult
    * skelClickMult
    * wardDmgMult
    * greedDmgMult
    * hereticManaClk
    * altarGraceClk
    * (hasSpecial(s, 'dry_blood') ? 1.15 : 1)   // Сухая кровь
    * (hasSpecial(s, 'double_edged') ? 0.85 : 1) // Обоюдный клинок: обычные удары слабее
    * specialDmgMult(s)
    * ca.click
    * sto.clickMult
    * dea.clickMult;
}

// ---- урон клика ----
export function clickDamage(s) {
  if (_scState === s && _sc.clk !== undefined) return _sc.clk;
  const p = patronAgg(s), bra = brandAgg(s), sto = _storyAgg(s), dea = deedsAgg(s), ca = companionChoicesAgg(s);
  const tal = effectiveTalents(s, p, dea);
  const maxHp = heroMaxHp(s);
  const v = clickDamageWith(s, p, bra, sto, dea, tal, ca, squadRawWith(s, ca), maxHp);
  if (_scState === s) _sc.clk = v;
  return v;
}

// ---- армия Некроманта ----
export function skeletonCap(s) {
  return Math.floor(CONFIG.SKEL_CAP_BASE + s.hero.level * CONFIG.SKEL_CAP_PER_LEVEL + (effectiveTalents(s).skelCapAdd || 0));
}
function skeletonCritFactor(s, tal) {
  if (!tal || !tal.skelCrit) return 1;
  const sc = Math.min(1, critChance(s) * 0.5);
  return 1 + sc * (critMult(s) - 1);
}
export function skeletonDps(s) {
  const n = skeletonCount(s);
  if (n <= 0) return 0;
  const p = patronAgg(s), bra = brandAgg(s), sto = _storyAgg(s), dea = deedsAgg(s), ca = companionChoicesAgg(s);
  const tal = effectiveTalents(s, p, dea);
  const maxHp = heroMaxHpWith(s, bra, dea, ca, sto, tal);
  const clk = clickDamageWith(s, p, bra, sto, dea, tal, ca, squadRawWith(s, ca), maxHp);
  const rise = s.buffs && s.buffs.riseT > 0 ? 2 : 1; // Восстание
  return n * clk * CONFIG.SKEL_CLICK_SHARE * rise * p.skelMult * (1 + (tal.skel || 0) / 100) * skeletonCritFactor(s, tal);
}

// ---- отряд ----
export function companionCost(s, c, level) {
  const p = patronAgg(s);
  const disc = Math.max(0, effectiveTalents(s, p).compcost || 0);
  return Math.ceil(c.baseCost * Math.pow(CONFIG.COMPANION_GROWTH, level) * p.compCostMult * (1 / (1 + disc / 100)));
}

export function companionDps(s, c, level) {
  if (level <= 0) return 0;
  const milestones = Math.floor(level / CONFIG.MILESTONE_EVERY);
  const self = companionChoicesAgg(s).dpsSelf[c.id] || 1; // вехи-выборы «лично»
  return c.baseDps * level * Math.pow(2, milestones) * self;
}

// Падший рыцарь: чем меньше крови — тем злее и отряд (в полсилы, а со «Знаменем отчаяния» — в полную силу!);
// с «Венцом Отчаяния» (knightApex) порог недостающего HP не ниже 50% — так же, как у клика
function knightSquadMultWith(s, maxHp, tal, p) {
  if (maxHp <= 0) return 1;
  const missing = Math.max(0, 1 - Math.max(0, s.hero.hp) / maxHp);
  const patronMissing = (p && p.dmgPerMissingHp ? p.dmgPerMissingHp * 100 : 0);
  if (s.hero.classId !== 'knight') {
    return 1 + patronMissing * missing;
  }
  const effMissing = tal.knightApex ? Math.max(0.5, missing) : missing;
  const share = tal.knightSquadFury ? 1.0 : 0.5;
  return 1 + (share * (1.5 + (tal.lowhp || 0)) + patronMissing) * effMissing;
}

// «сырой» урон отряда в секунду (без глобальных множителей) — на него опирается и сила клика
export function squadRaw(s) {
  return squadRawWith(s, companionChoicesAgg(s));
}

// Разбор числа «Клик» для подсказки: из чего оно сложено (своя сила + доля отряда) и каков общий множитель
export function clickBreakdown(s) {
  const st = heroStats(s);
  const weapon = s.equipment.weapon;
  const anvilPower = 1 + softLevel(s.camp.anvil) * 0.10 * (1 + anvilSynergy(s)) * patronAgg(s).anvilMult;
  const sharpPower = 1 + 0.1 * softLevel(s.weaponSharp || 0);
  const weaponBoost = weapon ? anvilPower * sharpPower : 1;
  const weaponDmg = weapon ? weapon.flatDmg * anvilPower * sharpPower : 0;
  const own = 1 + st.str * 2 + weaponDmg * 5;
  const tal = effectiveTalents(s);
  const squad = squadRaw(s) * CONFIG.CLICK_DPS_SHARE * (tal.squadEcho ? 2.5 : 1) * weaponBoost;
  const total = clickDamage(s);
  const base = own + squad;
  return { own, squad, total, mult: base > 0 ? total / base : 1, str: st.str, weaponDmg };
}

// Разбор DPS для подсказки (скелеты добавляются уже в итоговом виде, без повторного умножения на множители отряда)
export function dpsBreakdown(s) {
  const squad = squadRaw(s), skel = skeletonDps(s), total = autoDps(s);
  const squadTotal = Math.max(0, total - skel);
  return { squad, skel, total, mult: squad > 0 ? squadTotal / squad : 1 };
}

export function autoDps(s) {
  if (_scState === s && _sc.dps !== undefined) return _sc.dps;
  const p = patronAgg(s), bra = brandAgg(s), sto = _storyAgg(s), dea = deedsAgg(s), ca = companionChoicesAgg(s);
  const tal = effectiveTalents(s, p, dea);
  const total = squadRawWith(s, ca);
  const nSkel = skeletonCount(s);
  const needMaxHp = nSkel > 0 || s.hero.classId === 'knight' || p.dmgPerMissingHp > 0 || !!tal.highHpDmg || !!tal.knightApexKs || !!tal.bastionApex;
  const maxHp = needMaxHp ? heroMaxHp(s) : 1;
  let skel = 0;
  if (nSkel > 0) {
    const clk = (_scState === s && _sc.clk !== undefined) ? _sc.clk : clickDamageWith(s, p, bra, sto, dea, tal, ca, total, maxHp);
    if (_scState === s && _sc.clk === undefined) _sc.clk = clk;
    const rise = s.buffs && s.buffs.riseT > 0 ? 2 : 1;
    skel = nSkel * clk * CONFIG.SKEL_CLICK_SHARE * rise * p.skelMult * (1 + (tal.skel || 0) / 100) * skeletonCritFactor(s, tal);
  }
  const shadow = hasSpecial(s, 'shadow_drag') ? 1.2 : 1; // Тень тянет
  const castFrenzyMult = (s.buffs && s.buffs.castFrenzyT > 0) ? 1.8 : 1;
  const ironWillMult = (s.buffs && s.buffs.ironWillT > 0) ? 1.5 : 1;
  const highHpMult = (tal.highHpDmg && maxHp > 0 && s.hero.hp >= maxHp * 0.7) ? (1 + tal.highHpDmg / 100) : 1;
  const knightApexMult = (tal.knightApexKs && maxHp > 0 && s.hero.hp < maxHp * 0.5) ? 1.6 : 1;
  const bastionApexMult = (tal.bastionApex && ((s.ward || 0) >= 1 || (maxHp > 0 && s.hero.hp >= maxHp * 0.7))) ? 1.55 : 1;
  const ashApexMult = (s.buffs && s.buffs.ashVortexT > 0) ? (1 + 0.25 * Math.min(3, s.ashVortexStacks || 1)) : 1;
  const dutyBlessMult = (s.buffs && s.buffs.dutyBlessT > 0) ? 1.45 : 1;
  const necroApexMult = (tal.necroApex && s.hero.classId === 'necromancer' && nSkel > 0) ? (1 + nSkel * 0.03) : 1;
  let squadEchoMult = 1;
  if (tal.squadEcho) {
    let hired = 0;
    for (let i = 0; i < COMPANIONS.length; i++) if ((s.companions[COMPANIONS[i].id] || 0) > 0) hired++;
    squadEchoMult = 1 + hired * 0.10;
  }
  const fanAuraMult = (tal.fanaticAura && s.hero.classId === 'fanatic')
    ? (1 + 0.5 * fanaticSacrificeBonus(s, tal))
    : 1;
  const greedDmgMult = (tal.greedPower && (s.gold || 0) > 0) ? (1 + Math.min(0.90, Math.log10(1 + s.gold / 500) * 0.22)) : 1;
  const necroRiseSquad = (tal.necroDoubleRaise && s.buffs && s.buffs.riseT > 0) ? 1.4 : 1;
  // Скелеты уже унаследовали общие множители через clickDamageWith, поэтому они прибавляются к отряду
  // ПОСЛЕ множителей отряда — без квадратичного двойного умножения Мемориала/талантов/баффов
  const squadDps = total
    * (1 + affixSum(s, 'dmgPct') / 100)
    * (1 + affixSum(s, 'haste') / 100)
    * (1 + (tal.dps || 0) / 100)
    * memorialMult(s, 'slaughter')
    * rebirthDmgMult(s)
    * imprintsAgg(s).dpsMult
    * (1 + p.dmgPer10Zones * Math.floor(s.zone / 10))
    * patronGoldDmgMult(p, s.gold)
    * bra.dpsMult
    * p.dpsMult
    * dea.dpsMult
    * sto.dpsMult
    * specialDmgMult(s)
    * ca.teamDps
    * (s.buffs && s.buffs.rageT > 0 ? CONFIG.RAGE_SQUAD_MULT : 1) // Ярость берсерка горячит и отряд
    * castFrenzyMult
    * ironWillMult
    * highHpMult
    * knightApexMult
    * bastionApexMult
    * ashApexMult
    * dutyBlessMult
    * necroApexMult
    * squadEchoMult
    * fanAuraMult
    * greedDmgMult
    * necroRiseSquad
    * knightSquadMultWith(s, maxHp, tal, p)
    * shadow;
  const v = squadDps + skel;
  if (_scState === s) _sc.dps = v;
  return v;
}

// скелеты Некроманта + временные от «Прикосновения некроманта»
export function skeletonCount(s) {
  return (s.skeletons || 0) + (s.tempSkels ? s.tempSkels.length : 0);
}

// ---- испытания: проверка условий текущей жизни; возвращает выполненные сейчас ----
export function updateTrials(s) {
  const t = s.runTrials;
  const done = [];
  const has = id => s.trials.done.includes(id);
  const startZ = s.runStartZone || 1;
  const need30 = Math.max(30, startZ + 10);
  const need50 = Math.max(50, startZ + 10);
  const need100 = Math.max(100, startZ + 10);
  if (!has('pacifist') && t.pacifistOk && s.zone >= need50 && (s.killCount || 0) > 0) done.push('pacifist');
  if (!has('sinless') && t.sinlessOk && s.zone >= need100 && (s.killCount || 0) > 0) done.push('sinless');
  if (!has('poor') && s.zone >= need30 && (s.killCount || 0) > 0 && Object.values(s.companions).every(v => !v)) done.push('poor');
  if (!has('sprinter') && s.zone >= need30 && (s.killCount || 0) > 0 && (s.lifetime.playSec - t.runStartPlaySec) <= 600) done.push('sprinter');
  if (!has('bossbane') && t.runBossKills >= 25) done.push('bossbane');
  if (!has('smith') && s.camp.anvil >= 5) done.push('smith');
  if (!has('legion') && (s.skeletons || 0) >= 20) done.push('legion');
  if (!has('executioner') && t.fastStreak >= 10) done.push('executioner');
  for (const id of done) s.trials.done.push(id);
  return done;
}

// ---- Костёр ----
export function campCost(b, level) {
  return Math.ceil(b.baseCost * Math.pow(b.growth, level));
}

// ---- снаряжение ----
function weightForRarity(r, zone, legW, rareBoost = 1) {
  if (r.weight <= 0) return 0;
  if (r.id === 'rare') return (r.weight + zone / 18) * rareBoost;
  if (r.id === 'epic') return (r.weight + zone / 12) * rareBoost;
  if (r.id === 'legendary') return (r.weight + zone / 38) * legW * rareBoost;
  if (r.id === 'mythic') return (r.weight + zone / 110) * (1 + (legW - 1) * 0.75) * rareBoost;
  if (r.id === 'mythic_plus') return (r.weight + zone / 360) * (1 + (legW - 1) * 0.5) * rareBoost;
  return r.weight;
}
// веса редкостей на зоне (реликвии с весом 0 не роллятся) — общий расчёт для дропа и сводки
export function rarityWeights(s, zone) {
  const legW = patronAgg(s).legWeight;
  const rareB = rebirthGiftAgg(s).rareBoost;
  return RARITIES.filter(r => r.weight > 0).map(r => weightForRarity(r, zone, legW, rareB));
}

function rollRarity(zone, legWeight = 1, rareBoost = 1) {
  // с глубиной высокие редкости выпадают чаще; Око Маммона и Память Горна усиливают редкость
  const w = RARITIES.map(r => weightForRarity(r, zone, legWeight, rareBoost));
  const total = w.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < RARITIES.length; i++) {
    roll -= w[i];
    if (roll <= 0) return RARITIES[i];
  }
  return RARITIES[0];
}

export function rollItem(s, zone, forceRarity = null, forceSlot = null) {
  const slot = (forceSlot && SLOTS.find(sl => sl.id === forceSlot)) || pick(SLOTS);
  const rarity = forceRarity || rollRarity(zone, patronAgg(s).legWeight, rebirthGiftAgg(s).rareBoost);
  const affixKeys = Object.keys(AFFIXES);
  const want = Math.min(rarity.affixes, affixKeys.length);
  const chosen = [];
  while (chosen.length < want) {
    const k = pick(affixKeys);
    if (!chosen.includes(k)) chosen.push(k);
  }
  const affixes = chosen.map(key => {
    const def = AFFIXES[key];
    let v = rand(def.min, def.max) * (0.7 + rarity.mult * 0.3);
    if (key === 'hpFlat') v = v * Math.pow(1.12, zone); // абсолютные статы растут с зоной
    return { key, value: Math.round(v * 10) / 10 };
  });
  const item = {
    uid: uid(),
    slot: slot.id,
    rarity: rarity.id,
    zone,
    name: itemName(slot.id, rarity.id),
    affixes,
  };
  if (slot.id === 'weapon') {
    item.flatDmg = Math.max(1, Math.round(2 * Math.pow(1.24, zone) * rarity.mult * rand(0.85, 1.15)));
  }
  if (rarity.hook || rarity.id === 'legendary' || rarity.id === 'mythic' || rarity.id === 'mythic_plus') {
    item.hook = pick(Object.keys(LEGEND_HOOKS)); // уникальное свойство со своим названием
  }
  return item;
}

// название: до эпика — «Клинок из железа»; легендарные и мифические — собственные имена
export function itemName(slotId, rarityId) {
  if (rarityId === 'mythic' || rarityId === 'mythic_plus') return pick((MYTHIC_NAMES[slotId] || LEGEND_NAMES[slotId]));
  if (rarityId === 'legendary') return pick(LEGEND_NAMES[slotId]);
  return pick(SLOT_NAMES[slotId]) + ' из ' + pick(MATERIALS[rarityId] || MATERIALS.common);
}

// свойства-«крючки» экипированных легендарных предметов
export function equippedHooks(s) {
  const out = [];
  for (const it of Object.values(s.equipment || {})) if (it && it.hook && LEGEND_HOOKS[it.hook]) out.push(it.hook);
  return out;
}

// текст одного свойства: «+1.6K к максимуму здоровья», «+7% к скорости атаки отряда»
export function affixText(a) {
  const def = a && AFFIXES[a.key];
  if (!def) return '';
  return `+${def.isPct ? a.value + '%' : fmt(Math.round(a.value))} ${def.name}`;
}

// ---- профили приоритетов и контекстная оценка билда ----
export const GEAR_PROFILES = [
  { id: 'balanced', name: 'Баланс', desc: 'Урон, выживаемость и фарм с учётом вашего класса' },
  { id: 'boss',     name: 'Босс',   desc: 'Максимум боевой мощи, критов и пробития стен' },
  { id: 'farm',     name: 'Фарм',   desc: 'Максимум золота, опыта и «Звона добычи» при быстром клире' },
];

export function resolveGearProfile(s, profile) {
  const id = profile || (s && s.gearProfile) || 'balanced';
  return GEAR_PROFILES.some(p => p.id === id) ? id : 'balanced';
}

function profileWeights(s, profile) {
  const id = resolveGearProfile(s, profile);
  const cls = s && s.hero ? s.hero.classId : null;
  if (id === 'boss') {
    return {
      clickRate: cls === 'heretic' ? 16 : cls === 'assassin' ? 15 : 14,
      gold: 0.02,
      xp: 0.01,
      hp: cls === 'knight' ? 0.18 : 0.12,
      coinrainGold: 0,
      lifetapSurv: 0.06,
    };
  }
  if (id === 'farm') {
    return {
      clickRate: 4,
      gold: 0.65,
      xp: 0.45,
      hp: 0.06,
      coinrainGold: 0.20,
      lifetapSurv: 0.10,
    };
  }
  // balanced — с адаптацией под механику выбранного класса
  return {
    clickRate: cls === 'heretic' ? 14 : cls === 'assassin' ? 13 : 10,
    gold: cls === 'fanatic' ? 0.45 : 0.28,
    xp: 0.18,
    hp: cls === 'knight' ? 0.22 : 0.15,
    coinrainGold: 0.20,
    lifetapSurv: 0.16,
  };
}

// средний множитель крита (включая супер-крит сверх 100%)
export function expectedCritFactor(s) {
  const c = critChance(s);
  const sc = superCritChance(s);
  const m = critMult(s);
  return 1 + c * (m * (1 + sc * (SUPER_CRIT_MULT - 1)) - 1);
}

// неглубокая копия состояния с подменённым предметом и сохранением доли HP (чтобы у Рыцаря
// смена макс. HP не создавала «фиктивный» недостаток здоровья и ложный прирост урона)
function stateWithItem(s, slot, item, targetIdx = null, stableBuffs = true) {
  const curMax = heroMaxHp(s);
  const hpFrac = curMax > 0 ? Math.max(0, Math.min(1, (s.hero.hp ?? curMax) / curMax)) : 1;
  const sim = {
    ...s,
    buffs: stableBuffs ? {} : s.buffs,
    equipment: slot === 'relic' ? s.equipment : { ...s.equipment, [slot]: item },
    relics: slot === 'relic'
      ? [0, 1, 2].map(i => (i === targetIdx ? item : ((s.relics && s.relics[i]) || null)))
      : s.relics,
  };
  const nextMax = heroMaxHp(sim);
  sim.hero = { ...s.hero, hp: hpFrac * nextMax };
  return sim;
}

function stateWithLoadout(s, equipment, relics, stableBuffs = true) {
  const curMax = heroMaxHp(s);
  const hpFrac = curMax > 0 ? Math.max(0, Math.min(1, (s.hero.hp ?? curMax) / curMax)) : 1;
  const sim = {
    ...s,
    buffs: stableBuffs ? {} : s.buffs,
    equipment: { ...equipment },
    relics: [relics[0] || null, relics[1] || null, relics[2] || null],
  };
  const nextMax = heroMaxHp(sim);
  sim.hero = { ...s.hero, hp: hpFrac * nextMax };
  return sim;
}

// скалярная мощь текущего билда: строго транзитивная, безразмерная в отношениях,
// учитывает профиль (Баланс/Босс/Фарм), класс, таланты, кузню, супер-криты и уникальность крючков
export function buildPower(s, profile = null) {
  const w = profileWeights(s, profile);
  const base = s.buffs && Object.keys(s.buffs).length ? { ...s, buffs: {} } : s;
  const expClick = clickDamage(base) * expectedCritFactor(base);
  const dps = autoDps(base);
  const combat = Math.max(1e-9, dps + expClick * w.clickRate);
  const hooks = equippedHooks(base);
  const effGold = Math.max(1e-9, goldMult(base) * (hooks.includes('coinrain') ? 1 + w.coinrainGold : 1));
  const effXp = Math.max(1e-9, xpMult(base));
  const effHp = Math.max(1, heroMaxHp(base) * (hooks.includes('lifetap') ? 1 + w.lifetapSurv : 1));
  return combat
    * Math.pow(effGold, w.gold)
    * Math.pow(effXp, w.xp)
    * Math.pow(effHp, w.hp);
}

// статическая нормализованная оценка (фолбэк, когда состояние s не передано)
function staticItemScore(it) {
  if (!it) return -1;
  const z = Math.max(1, it.zone || 1);
  const weights = { dmgPct: 1.4, haste: 1.4, critCh: 2.2, goldPct: 0.7, xpPct: 0.55, hpFlat: 0.5 };
  let score = 0;
  for (const a of it.affixes || []) {
    const v = a.key === 'hpFlat' ? (a.value / (Math.pow(1.12, z) * 2.5)) : a.value;
    score += v * (weights[a.key] || 1);
  }
  if (it.flatDmg) score += (it.flatDmg / Math.pow(1.24, z)) * 5;
  if (it.hook && LEGEND_HOOKS[it.hook]) score += 12;
  return score;
}

export function itemScore(it, s = null, profile = null) {
  if (!it) return -1;
  if (!s) return staticItemScore(it);
  const emptyIdx = it.slot === 'relic' ? 0 : null;
  const sEmpty = stateWithItem(s, it.slot, null, emptyIdx, true);
  const sWith = stateWithItem(s, it.slot, it, emptyIdx, true);
  const p0 = buildPower(sEmpty, profile);
  return p0 > 0 ? (buildPower(sWith, profile) / p0 - 1) * 100 : 0;
}

// выбрать целевой слот для сравнения реликвии: первый пустой или тот, замена которого даёт максимум buildPower
function pickRelicTarget(s, item, targetIdx = null, profile = null) {
  const relics = [0, 1, 2].map(i => (s.relics && s.relics[i]) || null);
  if (targetIdx !== null && targetIdx >= 0 && targetIdx < RELIC_SLOTS) {
    return { idx: targetIdx, current: relics[targetIdx] };
  }
  const empty = relics.findIndex(x => !x);
  if (empty >= 0) return { idx: empty, current: null };
  let bestIdx = 0, bestPow = -1;
  for (let i = 0; i < RELIC_SLOTS; i++) {
    const p = buildPower(stateWithItem(s, 'relic', item, i, true), profile);
    if (p > bestPow) { bestPow = p; bestIdx = i; }
  }
  return { idx: bestIdx, current: relics[bestIdx] };
}

function statDelta(before, after) {
  const delta = after - before;
  const pct = before > 1e-9 ? (delta / before) * 100 : (after > 0 ? 100 : 0);
  return { before, after, delta, pct };
}

function collectStatDeltas(sBefore, sAfter) {
  const clickBefore = clickDamage(sBefore) * expectedCritFactor(sBefore);
  const clickAfter = clickDamage(sAfter) * expectedCritFactor(sAfter);
  const dpsBefore = autoDps(sBefore);
  const dpsAfter = autoDps(sAfter);
  const hpBefore = heroMaxHp(sBefore);
  const hpAfter = heroMaxHp(sAfter);
  const critBefore = critChanceRaw(sBefore) * 100;
  const critAfter = critChanceRaw(sAfter) * 100;
  const goldBefore = goldMult(sBefore);
  const goldAfter = goldMult(sAfter);
  const xpBefore = xpMult(sBefore);
  const xpAfter = xpMult(sAfter);
  return {
    click: statDelta(clickBefore, clickAfter),
    dps: statDelta(dpsBefore, dpsAfter),
    hp: statDelta(hpBefore, hpAfter),
    crit: { before: critBefore, after: critAfter, delta: critAfter - critBefore },
    gold: statDelta(goldBefore, goldAfter),
    xp: statDelta(xpBefore, xpAfter),
  };
}

// полное сравнение кандидата item с текущим надетым предметом (с учётом всего билда и профиля)
export function compareItem(s, item, targetIdx = null, profile = null) {
  if (!item) return null;
  const prof = resolveGearProfile(s, profile);
  const w = profileWeights(s, prof);
  const isRelic = item.slot === 'relic';
  let idx = null, current = null;
  if (isRelic) {
    const picked = pickRelicTarget(s, item, targetIdx, prof);
    idx = picked.idx;
    current = picked.current;
  } else {
    current = (s.equipment && s.equipment[item.slot]) || null;
  }

  const sBefore = stateWithItem(s, item.slot, current, idx, true);
  const sAfter = stateWithItem(s, item.slot, item, idx, true);
  const pBefore = buildPower(sBefore, prof);
  const pAfter = buildPower(sAfter, prof);
  const scorePct = pBefore > 0 ? (pAfter / pBefore - 1) * 100 : 0;
  const stats = collectStatDeltas(sBefore, sAfter);

  // поаффиксная разница (включая урон оружия и утраченные свойства)
  const affixDiffs = [];
  if (item.slot === 'weapon' || (current && current.flatDmg) || item.flatDmg) {
    const cur = (current && current.flatDmg) || 0;
    const next = item.flatDmg || 0;
    if (cur || next) {
      const delta = next - cur;
      affixDiffs.push({
        key: 'flatDmg', name: 'урон оружия', isPct: false,
        cur, next, delta, sign: delta > 0.05 ? 'up' : delta < -0.05 ? 'down' : 'same',
      });
    }
  }
  const curMap = Object.create(null);
  const nextMap = Object.create(null);
  for (const a of (current && current.affixes) || []) curMap[a.key] = (curMap[a.key] || 0) + a.value;
  for (const a of item.affixes || []) nextMap[a.key] = (nextMap[a.key] || 0) + a.value;
  for (const key of Object.keys(AFFIXES)) {
    const cur = curMap[key] || 0, next = nextMap[key] || 0;
    if (!cur && !next) continue;
    const delta = Math.round((next - cur) * 10) / 10;
    affixDiffs.push({
      key, name: AFFIXES[key].name, isPct: AFFIXES[key].isPct,
      cur, next, delta, sign: delta > 0.05 ? 'up' : delta < -0.05 ? 'down' : 'same',
    });
  }

  // разница легендарных свойств («крючков»)
  const curHook = current && current.hook && LEGEND_HOOKS[current.hook] ? { id: current.hook, ...LEGEND_HOOKS[current.hook] } : null;
  const nextHook = item.hook && LEGEND_HOOKS[item.hook] ? { id: item.hook, ...LEGEND_HOOKS[item.hook] } : null;
  const hookDiff = {
    gained: nextHook && (!curHook || curHook.id !== nextHook.id) ? nextHook : null,
    lost: curHook && (!nextHook || curHook.id !== nextHook.id) ? curHook : null,
    same: nextHook && curHook && curHook.id === nextHook.id ? nextHook : null,
  };

  // компромисс: часть значимых осей выросла, а другая ощутимо просела
  const axes = [
    (stats.dps.after + stats.click.after * w.clickRate) / Math.max(1e-9, stats.dps.before + stats.click.before * w.clickRate) - 1,
    stats.gold.pct / 100,
    stats.xp.pct / 100,
    stats.hp.pct / 100,
  ];
  const hasGain = axes.some(v => v > 0.01) || !!hookDiff.gained;
  const hasLoss = axes.some(v => v < -0.01) || !!hookDiff.lost;
  const tradeoff = !!current && hasGain && hasLoss;

  const isEmpty = !current;
  const verdict = isEmpty
    ? 'empty'
    : scorePct > 0.25 ? 'better'
      : scorePct < -0.25 ? 'worse'
        : 'equal';

  return {
    slot: item.slot,
    targetIdx: idx,
    profile: prof,
    current,
    isEmpty,
    scorePct,
    verdict,
    tradeoff,
    stats,
    affixDiffs,
    hookDiff,
  };
}

export function sellPrice(it) {
  if (!it) return 0;
  const r = RARITY_BY_ID.get(it.rarity) || RARITIES[0];
  const zone = Math.max(1, it.zone || 1);
  const affLen = Array.isArray(it.affixes) ? it.affixes.length : 0;
  // масштабируется от золота зоны (goldFor(monsterHP)), чтобы продажа вещей оставалась осмысленной и на 50+ зонах
  const mobGold = goldFor(monsterHP(zone, false));
  return Math.max(5, Math.ceil(mobGold * (0.5 + affLen * 0.2) * r.mult));
}

// реликвия: 2 сильных аффикса, дроп с боссов каждых 25 зон
export function rollRelic(s, zone) {
  const affixKeys = Object.keys(AFFIXES);
  const chosen = [];
  while (chosen.length < 2) {
    const k = pick(affixKeys);
    if (!chosen.includes(k)) chosen.push(k);
  }
  const affixes = chosen.map(key => {
    const def = AFFIXES[key];
    let v = rand(def.min, def.max) * 2.4 * (1 + zone / 60);
    if (key === 'hpFlat') v = v * Math.pow(1.12, zone);
    return { key, value: Math.round(v * 10) / 10 };
  });
  const item = { uid: uid(), slot: 'relic', rarity: 'relic', zone, name: pick(RELIC_NAMES), affixes };
  return item;
}

// ---- глобальный оптимизатор лучшего комплекта (Парето + совместный перебор + 2-opt) ----
function itemVec(it) {
  const v = { item: it, flatDmg: 0, dmgPct: 0, critCh: 0, haste: 0, goldPct: 0, xpPct: 0, hpFlat: 0, coinrain: 0, lifetap: 0 };
  if (!it) return v;
  v.flatDmg = it.flatDmg || 0;
  for (const a of it.affixes || []) {
    if (a.key in v) v[a.key] += a.value;
  }
  if (it.hook === 'coinrain') v.coinrain = 1;
  if (it.hook === 'lifetap') v.lifetap = 1;
  return v;
}

function dominatesVec(a, b) {
  if (a.flatDmg < b.flatDmg || a.dmgPct < b.dmgPct || a.critCh < b.critCh
      || a.haste < b.haste || a.goldPct < b.goldPct || a.xpPct < b.xpPct || a.hpFlat < b.hpFlat) return false;
  if (b.coinrain && !a.coinrain) return false;
  if (b.lifetap && !a.lifetap) return false;
  return a.flatDmg > b.flatDmg || a.dmgPct > b.dmgPct || a.critCh > b.critCh
    || a.haste > b.haste || a.goldPct > b.goldPct || a.xpPct > b.xpPct || a.hpFlat > b.hpFlat
    || (a.coinrain > b.coinrain) || (a.lifetap > b.lifetap);
}

function sameVec(a, b) {
  return a.flatDmg === b.flatDmg && a.dmgPct === b.dmgPct && a.critCh === b.critCh
    && a.haste === b.haste && a.goldPct === b.goldPct && a.xpPct === b.xpPct && a.hpFlat === b.hpFlat
    && a.coinrain === b.coinrain && a.lifetap === b.lifetap;
}

// отсечение Парето: предмет выкидывается, только если найдётся >= keepK других строго лучших по всем осям
// (для обычного слота keepK = 1, для 3 слотов реликвий keepK = 3).
// Предметы с идентичными статами дедуплицируются с приоритетом уже надетого (чтобы не менять шило на мыло).
function prunePareto(items, equippedSet, keepK = 1) {
  if (items.length <= keepK) return items.map(itemVec);
  // ставим уже надетые первыми, чтобы при равенстве сохранять их
  const sorted = [...items].sort((a, b) => (equippedSet.has(b) ? 1 : 0) - (equippedSet.has(a) ? 1 : 0));
  const vecs = sorted.map(itemVec);
  const dedup = [];
  for (const v of vecs) {
    let sameCnt = 0;
    for (const u of dedup) if (sameVec(u, v)) sameCnt++;
    if (sameCnt < keepK) dedup.push(v);
  }
  const kept = [];
  for (let i = 0; i < dedup.length; i++) {
    let domCnt = 0;
    for (let j = 0; j < dedup.length; j++) {
      if (i !== j && dominatesVec(dedup[j], dedup[i])) {
        domCnt++;
        if (domCnt >= keepK) break;
      }
    }
    if (domCnt < keepK) kept.push(dedup[i]);
  }
  return kept;
}

// предвычисленный быстрый оценщик buildPower(loadout) — извлекает все не зависящие от шмота
// множители ровно 1 раз из реальных формул игры и оценивает любую комбинацию за ~0.1 мкс
function createFastEvaluator(s, profile, hasArmor = false) {
  const w = profileWeights(s, profile);
  const emptyEq = {};
  for (const slot of SLOTS) emptyEq[slot.id] = null;
  const sEmpty = stateWithLoadout(s, emptyEq, [null, null, null], true);

  const st = heroStats(sEmpty);
  const p = patronAgg(sEmpty);
  const dea = deedsAgg(sEmpty);
  const tal = effectiveTalents(sEmpty, p, dea);
  const baseHpFlat = 50 + st.vit * 10 + sEmpty.hero.level * 5;
  const armorTemperMult = hasArmor ? (1 + 0.04 * softLevel(sEmpty.boneFlesh || 0)) : 1;
  const hpMult = brandAgg(sEmpty).hpMult * dea.hpMult * companionChoicesAgg(sEmpty).hp
    * Math.max(0.1, 1 + storyAgg(sEmpty).hpMaxPct / 100) * (1 + (tal.hp || 0) / 100)
    * armorTemperMult * (1 + weeperHpSynergy(sEmpty))
    * rebirthGiftAgg(sEmpty).hpMult * imprintsAgg(sEmpty).hpMult;

  const sqRaw = squadRaw(sEmpty);
  const ownFlat = 1 + st.str * 2;
  const sqShare = sqRaw * CONFIG.CLICK_DPS_SHARE * (tal.squadEcho ? 2.5 : 1);
  const ownNoWpn = ownFlat + sqShare;
  const anvilPower = 1 + softLevel(sEmpty.camp.anvil) * 0.10 * (1 + anvilSynergy(sEmpty)) * p.anvilMult;
  const sharpPower = 1 + 0.1 * softLevel(sEmpty.weaponSharp || 0);
  const wpnBoost = anvilPower * sharpPower;
  const wpnFactor = 5 * wpnBoost;
  const wpnForgeCritCh = softLevel(sEmpty.forgeCrit || 0) * 0.005;
  const wpnForgeCritM = softLevel(sEmpty.forgeCrit || 0) * 0.04;
  const doubleEdgedMult = hasSpecial(sEmpty, 'double_edged') ? 1.5 : 1;
  const cMultPreEdge = CRIT_MULT + (tal.critm || 0);

  const baseClick = clickDamage(sEmpty);
  const clickRestMult = ownNoWpn > 0 ? baseClick / ownNoWpn : 1;
  const nSkel = skeletonCount(sEmpty);
  const hasSkelCrit = !!(tal && tal.skelCrit && nSkel > 0);
  const skelBaseFactor = nSkel > 0
    ? nSkel * CONFIG.SKEL_CLICK_SHARE * p.skelMult * (1 + (tal.skel || 0) / 100)
    : 0;
  const baseSkel = skeletonDps(sEmpty);
  const baseSquadDps = Math.max(0, autoDps(sEmpty) - baseSkel);
  const squadRestMult = sqRaw > 0 ? baseSquadDps / sqRaw : 0;

  const baseCritRaw = critChanceRaw(sEmpty);
  const zoneCritMult = zoneModMult(sEmpty, 'crit');

  const goldRestMult = goldMult(sEmpty);
  const xpRestMult = xpMult(sEmpty);

  return function evalTotals(flatDmg, dmgPct, critCh, haste, goldPct, xpPct, hpFlat, hasCoinrain, hasLifetap) {
    const hasWpn = flatDmg > 0;
    const dmgM = 1 + dmgPct / 100;
    const clkBase = hasWpn ? (ownFlat + flatDmg * wpnFactor + sqShare * wpnBoost) : ownNoWpn;
    const clk = clkBase * dmgM * clickRestMult;
    const rawC = baseCritRaw + ((critCh / 100) + (hasWpn ? wpnForgeCritCh : 0)) * zoneCritMult;
    const c = rawC < 0 ? 0 : rawC > 1 ? 1 : rawC;
    const sc = rawC <= 1 ? 0 : rawC >= 2 ? 1 : rawC - 1;
    const ov = rawC > 2 ? rawC - 2 : 0;
    const cMult = (cMultPreEdge + (hasWpn ? wpnForgeCritM : 0) + ov) * doubleEdgedMult;
    const critF = 1 + c * (cMult * (1 + sc * (SUPER_CRIT_MULT - 1)) - 1);
    const skelCritF = hasSkelCrit ? (1 + Math.min(1, c * 0.5) * (cMult - 1)) : 1;
    const skelDps = skelBaseFactor * clk * skelCritF;
    const dps = (squadRestMult > 0 ? sqRaw * dmgM * (1 + haste / 100) * squadRestMult : 0) + skelDps;
    const combat = Math.max(1e-9, dps + clk * critF * w.clickRate);
    const effGold = Math.max(1e-9, (1 + goldPct / 100) * goldRestMult * (hasCoinrain ? 1 + w.coinrainGold : 1));
    const effXp = Math.max(1e-9, (1 + xpPct / 100) * xpRestMult);
    const maxHp = Math.max(1, Math.floor((baseHpFlat + hpFlat) * hpMult));
    const effHp = Math.max(1, maxHp * (hasLifetap ? 1 + w.lifetapSurv : 1));
    return combat
      * Math.pow(effGold, w.gold)
      * Math.pow(effXp, w.xp)
      * Math.pow(effHp, w.hp);
  };
}

function sumVecs(vecs) {
  let flatDmg = 0, dmgPct = 0, critCh = 0, haste = 0, goldPct = 0, xpPct = 0, hpFlat = 0, coinrain = 0, lifetap = 0;
  for (const v of vecs) {
    if (!v) continue;
    flatDmg += v.flatDmg; dmgPct += v.dmgPct; critCh += v.critCh;
    haste += v.haste; goldPct += v.goldPct; xpPct += v.xpPct; hpFlat += v.hpFlat;
    if (v.coinrain) coinrain = 1;
    if (v.lifetap) lifetap = 1;
  }
  return { flatDmg, dmgPct, critCh, haste, goldPct, xpPct, hpFlat, coinrain, lifetap };
}

function buildRelicTriples(relicCands, s, prof) {
  const n = relicCands.length;
  if (n === 0) return [{ items: [null, null, null], ...sumVecs([]) }];
  if (n <= RELIC_SLOTS) {
    const items = [relicCands[0]?.item || null, relicCands[1]?.item || null, relicCands[2]?.item || null];
    return [{ items, ...sumVecs(relicCands) }];
  }
  // при большом пуле (>12 уникальных реликвий после Парето) оставляем топ-12 (лучшие по счёту + лидеры по осям)
  let pool = relicCands;
  if (n > 12) {
    const keep = new Set();
    const axes = ['dmgPct', 'haste', 'critCh', 'goldPct', 'xpPct', 'hpFlat'];
    for (const ax of axes) {
      let top = null;
      for (const v of relicCands) if (!top || v[ax] > top[ax]) top = v;
      if (top && top[ax] > 0) keep.add(top);
    }
    const ranked = [...relicCands].sort((a, b) => itemScore(b.item, s, prof) - itemScore(a.item, s, prof));
    for (const v of ranked) { if (keep.size >= 12) break; keep.add(v); }
    pool = [...keep];
  }
  const triples = [];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      for (let k = j + 1; k < pool.length; k++) {
        const a = pool[i], b = pool[j], c = pool[k];
        triples.push({
          items: [a.item, b.item, c.item],
          flatDmg: 0,
          dmgPct: a.dmgPct + b.dmgPct + c.dmgPct,
          critCh: a.critCh + b.critCh + c.critCh,
          haste: a.haste + b.haste + c.haste,
          goldPct: a.goldPct + b.goldPct + c.goldPct,
          xpPct: a.xpPct + b.xpPct + c.xpPct,
          hpFlat: a.hpFlat + b.hpFlat + c.hpFlat,
          coinrain: 0, lifetap: 0,
        });
      }
    }
  }
  return triples;
}

// глобальный поиск лучшего комплекта (6 слотов + 3 реликвии одновременно)
export function findBestLoadout(s, profile = null) {
  const prof = resolveGearProfile(s, profile);
  const curEq = {};
  for (const slot of SLOTS) curEq[slot.id] = (s.equipment && s.equipment[slot.id]) || null;
  const curRelics = [0, 1, 2].map(i => (s.relics && s.relics[i]) || null);

  const curEqSet = new Set(Object.values(curEq).filter(Boolean));
  const curRelSet = new Set(curRelics.filter(Boolean));

  // кандидаты по 6 слотам после Парето-отсечения
  const slotIds = SLOTS.map(x => x.id);
  const slotCands = slotIds.map(sid => {
    const pool = [];
    if (curEq[sid]) pool.push(curEq[sid]);
    for (const it of s.inventory) if (it.slot === sid) pool.push(it);
    if (pool.length === 0) return [itemVec(null)];
    return prunePareto(pool, curEqSet, 1);
  });

  // кандидаты реликвий (Парето с keepK=3 → тройки)
  const relicPool = [...curRelics.filter(Boolean), ...s.inventory.filter(it => it.slot === 'relic')];
  const relicPruned = prunePareto(relicPool, curRelSet, RELIC_SLOTS);
  const relicTriples = buildRelicTriples(relicPruned, s, prof);

  const armorIdx = slotIds.indexOf('armor');
  const hasArmor = armorIdx >= 0 && !!(slotCands[armorIdx][0] && slotCands[armorIdx][0].item);
  const fastEval = createFastEvaluator(s, prof, hasArmor);
  const allGroups = [...slotCands, relicTriples]; // 7 групп: 6 слотов + группа «тройка реликвий»

  let totalComb = 1;
  for (const g of allGroups) totalComb *= g.length;

  let bestChoice = null;
  let bestFastPow = -1;

  const evalPick = (pickArr) => {
    let flatDmg = 0, dmgPct = 0, critCh = 0, haste = 0, goldPct = 0, xpPct = 0, hpFlat = 0, cr = 0, lt = 0;
    for (let i = 0; i < 7; i++) {
      const v = pickArr[i];
      flatDmg += v.flatDmg; dmgPct += v.dmgPct; critCh += v.critCh;
      haste += v.haste; goldPct += v.goldPct; xpPct += v.xpPct; hpFlat += v.hpFlat;
      if (v.coinrain) cr = 1;
      if (v.lifetap) lt = 1;
    }
    return fastEval(flatDmg, dmgPct, critCh, haste, goldPct, xpPct, hpFlat, cr, lt);
  };

  if (totalComb <= 15000) {
    // ТОЧНЫЙ глобальный перебор всех комбинаций (гарантированный глобальный оптимум)
    const cur = new Array(7);
    const dfs = (depth, flatDmg, dmgPct, critCh, haste, goldPct, xpPct, hpFlat, cr, lt) => {
      if (depth === 7) {
        const p = fastEval(flatDmg, dmgPct, critCh, haste, goldPct, xpPct, hpFlat, cr, lt);
        if (p > bestFastPow) {
          bestFastPow = p;
          bestChoice = cur.slice();
        }
        return;
      }
      const group = allGroups[depth];
      for (let i = 0; i < group.length; i++) {
        const v = group[i];
        cur[depth] = v;
        dfs(
          depth + 1,
          flatDmg + v.flatDmg, dmgPct + v.dmgPct, critCh + v.critCh,
          haste + v.haste, goldPct + v.goldPct, xpPct + v.xpPct, hpFlat + v.hpFlat,
          cr | v.coinrain, lt | v.lifetap,
        );
      }
    };
    dfs(0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  } else {
    // сверхбольшое число комбинаций: мультистарт по маскам крючков + 1-opt + 2-opt парные перестановки
    const starts = [];
    // старт 0: текущий/первый набор
    starts.push(allGroups.map(g => g[0]));
    // старты 1..3: принудительно посеять носителей каждого крючка
    for (const want of [[1, 0], [0, 1], [1, 1]]) {
      const seed = allGroups.map(g => g[0]);
      if (want[0]) {
        for (let d = 0; d < 6; d++) {
          const hit = allGroups[d].find(v => v.coinrain);
          if (hit) { seed[d] = hit; break; }
        }
      }
      if (want[1]) {
        for (let d = 0; d < 6; d++) {
          const hit = allGroups[d].find(v => v.lifetap && seed[d] !== v);
          if (hit) { seed[d] = hit; break; }
        }
      }
      starts.push(seed);
    }

    for (const seed of starts) {
      const cur = seed.slice();
      let curPow = evalPick(cur);
      for (let iter = 0; iter < 8; iter++) {
        let improved = false;
        // 1-opt: одиночные замены по всем 7 группам
        for (let d = 0; d < 7; d++) {
          const g = allGroups[d];
          if (g.length <= 1) continue;
          let bestV = cur[d];
          for (let i = 0; i < g.length; i++) {
            cur[d] = g[i];
            const p = evalPick(cur);
            if (p > curPow * (1 + 1e-12)) { curPow = p; bestV = g[i]; improved = true; }
          }
          cur[d] = bestV;
        }
        // 2-opt: совместные парные перестановки любых двух слотов (выбивает ловушку крючков и капа крита)
        if (!improved) {
          for (let a = 0; a < 6; a++) {
            if (allGroups[a].length <= 1) continue;
            for (let b = a + 1; b < 7; b++) {
              if (allGroups[b].length <= 1) continue;
              const origA = cur[a], origB = cur[b];
              let bestA = origA, bestB = origB;
              for (const va of allGroups[a]) {
                cur[a] = va;
                for (const vb of allGroups[b]) {
                  cur[b] = vb;
                  const p = evalPick(cur);
                  if (p > curPow * (1 + 1e-12)) { curPow = p; bestA = va; bestB = vb; improved = true; }
                }
              }
              cur[a] = bestA; cur[b] = bestB;
            }
          }
        }
        if (!improved) break;
      }
      if (curPow > bestFastPow) {
        bestFastPow = curPow;
        bestChoice = cur.slice();
      }
    }
  }

  // собираем итоговый комплект и сверяем через точный buildPower(s, prof)
  if (!bestChoice) bestChoice = allGroups.map(g => g[0]);
  const bestEq = {};
  for (let i = 0; i < slotIds.length; i++) bestEq[slotIds[i]] = bestChoice[i].item || null;
  const rawBestRelics = bestChoice[6].items;

  // сохраняем текущие позиции уже надетых реликвий, чтобы не тасовать слоты без нужды
  const bestRelSet = new Set(rawBestRelics.filter(Boolean));
  const bestRelics = [null, null, null];
  const toPlace = [];
  for (let i = 0; i < RELIC_SLOTS; i++) {
    if (curRelics[i] && bestRelSet.has(curRelics[i])) bestRelics[i] = curRelics[i];
  }
  for (const r of rawBestRelics) {
    if (r && !bestRelics.includes(r)) toPlace.push(r);
  }
  for (let i = 0; i < RELIC_SLOTS; i++) {
    if (!bestRelics[i] && toPlace.length) bestRelics[i] = toPlace.shift();
  }

  const sBefore = stateWithLoadout(s, curEq, curRelics, true);
  const sAfter = stateWithLoadout(s, bestEq, bestRelics, true);
  const currentPower = buildPower(sBefore, prof);
  const bestPower = buildPower(sAfter, prof);

  // строгая защита от осцилляций: если новый комплект не лучше (и не заполняет пустой слот), оставляем текущий
  const fillsEmpty = slotIds.some(sid => !curEq[sid] && bestEq[sid])
    || [0, 1, 2].some(i => !curRelics[i] && bestRelics[i]);
  if (!fillsEmpty && bestPower <= currentPower * (1 + 1e-9)) {
    return {
      profile: prof,
      equipment: curEq,
      relics: curRelics,
      changes: [],
      changedCount: 0,
      currentPower,
      bestPower: currentPower,
      gainPct: 0,
      stats: collectStatDeltas(sBefore, sBefore),
    };
  }

  const changes = [];
  for (const slot of SLOTS) {
    if (bestEq[slot.id] !== curEq[slot.id]) {
      changes.push({ slot: slot.id, slotName: slot.name, from: curEq[slot.id], to: bestEq[slot.id] });
    }
  }
  for (let i = 0; i < RELIC_SLOTS; i++) {
    if (bestRelics[i] !== curRelics[i]) {
      changes.push({ slot: 'relic', idx: i, slotName: `Реликвия ${i + 1}`, from: curRelics[i], to: bestRelics[i] });
    }
  }

  return {
    profile: prof,
    equipment: bestEq,
    relics: bestRelics,
    changes,
    changedCount: changes.length,
    currentPower,
    bestPower,
    gainPct: currentPower > 0 ? (bestPower / currentPower - 1) * 100 : 0,
    stats: collectStatDeltas(sBefore, sAfter),
  };
}

// «экипнуть лучшее»: применяет глобально оптимальный комплект из findBestLoadout
export function autoEquipBest(s, profile = null) {
  const res = findBestLoadout(s, profile);
  if (res.changedCount === 0) return 0;

  const allItems = [
    ...SLOTS.map(sl => s.equipment[sl.id]).filter(Boolean),
    ...(s.relics || []).filter(Boolean),
    ...s.inventory,
  ];
  const equippedNow = new Set([
    ...SLOTS.map(sl => res.equipment[sl.id]).filter(Boolean),
    ...res.relics.filter(Boolean),
  ]);

  s.equipment = { ...res.equipment };
  s.relics = [...res.relics];
  s.inventory = allItems.filter(it => !equippedNow.has(it));
  return res.changedCount;
}

// ---- награды за убийство ----
export function goldPerKill(s) {
  return goldFor(s.monster ? s.monster.maxHp : 10) * goldMult(s);
}
export function xpPerKill(s) {
  return xpFor(s.monster ? s.monster.maxHp : 10) * xpMult(s);
}

// ---- сводка зоны: что игрок может получить прямо сейчас ----
export function zoneStats(s, zone) {
  const boss = zone % CONFIG.BOSS_EVERY === 0;
  const zm = (s.zoneMods && s.zoneMods[zone]) || null;
  const hp = monsterHP(zone, boss) * (boss && zone % CONFIG.THRESHOLD_EVERY === 0 ? CONFIG.THRESHOLD_BOSS_MULT : 1) * (zm ? zm.hp : 1);
  const zState = zone === s.zone ? s : { ...s, zone };
  const p = patronAgg(zState);
  const dea = deedsAgg(zState);
  const tal = effectiveTalents(zState, p, dea);
  const gpk = Math.floor(goldFor(hp) * goldMult(zState) * (boss ? p.bossGoldMult : 1));
  const xpk = Math.floor(xpFor(hp) * xpMult(zState));
  const dps = autoDps(zState);
  const RESPAWN_DELAY = 0.95;
  const kpm = dps > 0 ? Math.min(60 / RESPAWN_DELAY, 60 / (hp / dps + RESPAWN_DELAY)) : 0; // реальная скорость с учётом задержки спавна
  const w = rarityWeights(zState, zone);
  const wTotal = w.reduce((a, b) => a + b, 0);
  const rollables = RARITIES.filter(r => r.weight > 0);
  const rarities = rollables.map((r, i) => {
    const raw = w[i] / wTotal * 100;
    const pct = raw < 1 ? Math.round(raw * 100) / 100 : Math.round(raw * 10) / 10;
    return { id: r.id, name: r.name, cls: r.cls, affixes: r.affixes, hook: !!r.hook, pct };
  });
  return {
    zone, boss, hp, gpk, xpk, kpm,
    gpm: Math.floor(gpk * kpm),
    xpm: Math.floor(xpk * kpm),
    dropChance: Math.min(1, CONFIG.DROP_CHANCE_NORMAL * p.dropMult * dea.dropMult * (1 + (tal.drop || 0) / 100) * (hasSpecial(zState, 'raven_tax') ? 2 : 1) * (zm ? (zm.drop ?? 1) : 1) * companionChoicesAgg(zState).drop),
    rarities,
    relic: zone % 25 === 0,
  };
}
