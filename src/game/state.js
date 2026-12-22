// Состояние, сейвы, оффлайн-прогресс и «угасание» (престиж).
import { CONFIG, REBIRTH_TIERS, BRANDS, soulsFor, startZoneFor, monsterHP, goldFor, xpFor, xpNeed } from './constants.js';
import { goldMult, xpMult, heroMaxHp, patronSlots, rebirthSoulsMult, rebirthGiftAgg, itemScore } from './systems.js';
import { refundInvalidTalents } from './talents.js';
import { uid } from './format.js';

// что получит персонаж, стартующий с зоны N (показывается в Мемориале)
export function startBonus(zone) {
  const COMFORT = 0.75;
  const level = Math.max(1, Math.floor((zone * 0.95 + 2) * COMFORT));
  let gold = 0;
  for (let z = Math.max(1, zone - 5); z < zone; z++) gold += CONFIG.KILLS_PER_ZONE * goldFor(monsterHP(z));
  return { level, gold: Math.floor(gold * COMFORT) };
}

export function newRun(s) {
  s.hero = {
    level: 1, xp: 0, hp: 0, mana: 0,
    classId: null,           // null = Полый; Пут выбирается в каждой жизни
    talentPoints: 0, talents: { fury: 0, aim: 0, dark: 0 },
  };
  s.gold = 0;
  s.zone = startZoneFor(s.memorial.path); // Странствие: стартовые зоны
  s.killsInZone = 0;
  s.companions = {}; // id -> уровень
  s.camp = { anvil: 0, altar: 0, archive: 0 };
  s.equipment = { weapon: null, helmet: null, armor: null, amulet: null, ring: null, boots: null };
  s.inventory = [];
  s.monster = null;
  s.respawnT = 0;
  s.respawnGuard = false;
  s.bossTimer = 0;
  s.abilities = { bloodoath: 0, rift: 0, shadowstep: 0, rise: 0, karma: 0, rage: 0, greed: 0, breath: 0, crush: 0 }; // остатки кулдаунов, с
  s.buffs = { bloodoathT: 0, shadowstepT: 0, rageT: 0, greedT: 0, breathT: 0, riseT: 0, castFrenzyT: 0, ironWillT: 0, altarGraceT: 0, ashVortexT: 0, dutyBlessT: 0 }; // остатки эффектов, с
  s.ashVortexStacks = 0;   // стаки «Пепельного вихря» (Печать Пепла)
  s.superCritCount = 0;    // счётчик супер-критов (Венец Теней)
  s.talentRanks = {};      // id узла -> ранг (дерево талантов, сбрасывается за жизнь)
  s.runMaxTalSpent = 0;    // максимум вложенных очков за эту жизнь (защита деяний от сбросов)
  s.talClicks = 0;         // счётчик кликов для механик талантов (Пятый удар, Шаг призрака)
  s.hitsTaken = 0;         // счётчик полученных ударов (Эгида Шипов)
  s.manaSurgePool = 0;     // накопленная потраченная мана (Магический резонанс)
  s.overkillPool = 0;      // перелив избыточного урона на следующего врага
  s.boneNovaPool = 0;      // костяной взрыв Некроманта на следующего врага
  s.ward = 0;              // Костяной барьер / Щит мученика (поглощает урон до HP)
  s.killCount = 0;   // убийства в этой жизни (для скелетов Некроманта)
  s.skeletons = 0;   // армия Некроманта
  s.tempSkels = [];  // временные скелеты «Прикосновения некроманта» не переживают жизнь
  s.sacrifice = 0;   // золото, принесённое Фанатиком на Алтарь (за жизнь)
  s.relics = [null, null, null];                       // 3 слота реликвий
  s.claimedRelicZones = []; // зоны (25/50/75...), с боссов которых реликвия уже получена в этой жизни
  s.farmLocked = false;   // замок фарма: зона не растёт
  s.runStartZone = s.zone; // зона старта ЭТОЙ жизни (не меняется при прокачке Странствия посреди забега)
  s.runMaxZone = s.zone;  // глубина, достигнутая в этой жизни (предел навигации вперёд)
  s.cycleBestZone = Math.max(s.cycleBestZone || 1, s.zone); // лучшая глубина в текущем цикле Перерождения (переживает Угасания и смерти)
  s.deathMark = s.zone;   // глубина на момент прошлой смерти: награда за смерть считается от неё
  s.deathPaid = 0;        // «глубинные» души, уже выплаченные смертями этой жизни (вычитаются при Угасании)
  s.revengeZone = null;   // босс, от которого отступил: реванш доступен
  s.zoneMods = {};        // номер зоны -> модификатор перекрёстка (за жизнь)
  s.crossroad = null;     // активный выбор пути { options, timer }
  s.compChoice = null;    // незавершённый выбор вехи тоже снимается
  s.compChoiceQueue = []; // очередь выборов вех при пересечении нескольких порогов
  s.storyPause = false;   // угасание прерывает любые паузы сюжета, иначе мир замрёт навсегда
  s.steel = 0;            // сталь (кузня)
  s.weaponSharp = 0;      // заточка оружия (+10% урона оружия за уровень)
  s.boneFlesh = 0;        // закалка брони (+3% HP за уровень)
  s.forgeCrit = 0;        // гравировка рун (+0.5% крита и +0.04× множителя за уровень)
  s.reforges = 0;         // счётчик перековок оружия (совместимость)
  s.slotReforges = { weapon: 0, helmet: 0, armor: 0, amulet: 0, ring: 0, boots: 0 }; // перековки по слотам снаряжения
  s.companionChoices = {}; // compId -> { 25: 'a'|'b', ... } вехи-выборы
  s.runTrials = {                                      // флаги испытаний текущей жизни
    pacifistOk: true, sinlessOk: true,
    fastStreak: 0, runBossKills: 0, bossSpawnAt: 0,
    runStartPlaySec: (s.lifetime && s.lifetime.playSec) || 0,
    secondChanceUsed: false,                           // «Девять жизней»: раз за жизнь
    zonesClean: 0,                                     // зоны без смерти (Пепельный след)
    crossroadUsed: false,                              // перекрёсток Бездны: один раз за жизнь, на первом боссе
  };
  s.streak = 0;          // серия Убийцы
  s.lastKillAt = -999;   // момент последнего убийства (по playSec)
  s.fading = false;      // анимация угасания — UI
  // B4: «Странствие» — старт с зоны N даёт уровень и золото игрока, дошедшего до N (с запасом комфорта)
  if (s.zone > 1) {
    const b = startBonus(s.zone);
    s.hero.level = b.level; s.hero.talentPoints = b.level - 1; s.gold = b.gold;
  }
  if (s.story) {
    s.story.runEffects = []; // эффекты выборов «до угасания» сгорают
    const hasExecute = !!(s.story.specials && s.story.specials.includes('boss_execute'));
    s.story.flags = { feastCycle: 300, feastT: 0, burstNext: false, oneShot: hasExecute, freeRageUsed: false }; // флаги даров — за жизнь
  }
  // Архив Безумца сброшен до 0 — лишние узлы Владык сверх доступных слотов снимаются
  if (s.patrons && Array.isArray(s.patrons.equipped)) {
    while (s.patrons.equipped.length > patronSlots(s)) s.patrons.equipped.pop();
  }
}

export function newState() {
  const s = {
    version: CONFIG.SAVE_VERSION,
    souls: 0,
    memorial: { slaughter: 0, greed: 0, memory: 0, path: 0 },
    patrons: { equipped: [] }, // узлы Владык — перманентны, живут через угасания
    lootAuto: { common: 'off', magic: 'off', rare: 'off', epic: 'off', legendary: 'off', mythic: 'off', mythic_plus: 'off' }, // автопродажа / автопереплавка по редкости
    trials: { done: [] },     // выполненные испытания — навсегда (узлы-награды Владык)
    brand: null,               // клеймо Перерождения (id из BRANDS) — навсегда
    rebirths: 0,               // счётчик перерождений
    cycleFaded: 0,             // угасания в текущем цикле (обнуляется при Перерождении)
    cycleBestZone: 1,          // максимальная зона в текущем цикле Перерождения (обнуляется при Перерождении)
    lords: { met: [], slain: [] }, // C2: встреченные и убитые Владыки локаций (сохраняется между жизнями)
    storyPause: false,         // мир замер (дилемма/перекрёсток/веха)
    lifetime: {
      kills: 0, bossKills: 0, deaths: 0, faded: 0, bestZone: 1, goldEarned: 0, playSec: 0,
      crits: 0, casts: 0, manaSpent: 0, clicks: 0, sold: 0, maxGold: 0, legs: 0,
      compLvls: 0, talSpent: 0, maxLevel: 1,
      classesPlayed: [],       // какие Пути уже прожиты (из них — выбор Клейма)
      rebornClasses: [],       // уникальные Пути, которыми завершён цикл Перерождения (Отпечатки Путей)
    },
    story: {                   // задел «Сюжет и серая мораль» (см. game/story.js)
      seen: {},                // id события -> сколько раз встречено
      moral: { cruelty: 0, mercy: 0, greed: 0, devotion: 0 }, // оси характера
      effects: [],             // перманентные эффекты выборов [{key, value}]
      runEffects: [],          // эффекты выборов «до угасания»
      marks: [],               // метки внешности (id; рендер через assets)
      specials: [],            // особые дары — навсегда
      flags: { feastCycle: 300, feastT: 0, burstNext: false, oneShot: false, freeRageUsed: false },
    },
    lastSeen: Date.now(),
  };
  newRun(s);
  s.hero.hp = heroMaxHp(s);
  return s;
}

// ---- сейвы ----
// после «Стереть всё» / импорта сейв блокируется: иначе beforeunload при перезагрузке тут же
// записывал бы старое состояние обратно (из-за этого кнопка стирания «ничего не делала»)
let saveLocked = false;
export function lockSave() { saveLocked = true; }
export function save(s) {
  if (saveLocked) return false;
  s.lastSeen = Date.now();
  try {
    localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(s));
    return true;
  } catch (e) {
    console.error('save failed', e);
    return false;
  }
}

export function load() {
  try {
    const raw = localStorage.getItem(CONFIG.SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (s.version !== CONFIG.SAVE_VERSION) return migrate(s);
    return ensureSchema(s);
  } catch (e) {
    console.error('load failed', e);
    return null;
  }
}

// дозаполняет поля, которых не было в старых сейвах (эволюция схемы без миграций)
export function ensureSchema(s) {
  if (!s || typeof s !== 'object') return newState();
  if (typeof s.version !== 'number' || !isFinite(s.version)) s.version = CONFIG.SAVE_VERSION;
  if (typeof s.souls !== 'number' || !isFinite(s.souls)) s.souls = 0;
  if (typeof s.gold !== 'number' || !isFinite(s.gold)) s.gold = 0;
  if (typeof s.zone !== 'number' || !isFinite(s.zone) || s.zone < 1) s.zone = 1;
  if (typeof s.killsInZone !== 'number' || !isFinite(s.killsInZone)) s.killsInZone = 0;
  if (typeof s.lastSeen !== 'number' || !isFinite(s.lastSeen)) s.lastSeen = Date.now();
  if (!s.companions || typeof s.companions !== 'object') s.companions = {};
  s.camp = Object.assign({ anvil: 0, altar: 0, archive: 0 }, s.camp);
  s.equipment = Object.assign({ weapon: null, helmet: null, armor: null, amulet: null, ring: null, boots: null }, s.equipment);
  s.lifetime = Object.assign({
    kills: 0, bossKills: 0, deaths: 0, faded: 0, bestZone: 1, goldEarned: 0, playSec: 0,
    // счётчики деяний Владык (копятся за все жизни)
    crits: 0, casts: 0, manaSpent: 0, clicks: 0, sold: 0, maxGold: 0, legs: 0,
    compLvls: 0, talSpent: 0, maxLevel: 1,
  }, s.lifetime);
  s.memorial = Object.assign({ slaughter: 0, greed: 0, memory: 0, path: 0 }, s.memorial);
  s.hero = Object.assign({ level: 1, xp: 0, hp: 0, mana: 0, classId: null, talentPoints: 0 }, s.hero);
  if (!isFinite(s.hero.level) || s.hero.level < 1) s.hero.level = 1;
  if (!isFinite(s.hero.xp) || s.hero.xp < 0) s.hero.xp = 0;
  if (!isFinite(s.hero.hp)) s.hero.hp = 0;
  if (!isFinite(s.hero.mana)) s.hero.mana = 0;
  if (!isFinite(s.hero.talentPoints)) s.hero.talentPoints = 0;
  s.hero.talents = Object.assign({ fury: 0, aim: 0, dark: 0 }, s.hero.talents);
  s.abilities = Object.assign({ bloodoath: 0, rift: 0, shadowstep: 0, rise: 0, karma: 0, rage: 0, greed: 0, breath: 0, crush: 0 }, s.abilities);
  s.buffs = Object.assign({ bloodoathT: 0, shadowstepT: 0, rageT: 0, greedT: 0, breathT: 0, riseT: 0, castFrenzyT: 0, ironWillT: 0, altarGraceT: 0, ashVortexT: 0, dutyBlessT: 0 }, s.buffs);
  if (typeof s.ashVortexStacks !== 'number' || !isFinite(s.ashVortexStacks)) s.ashVortexStacks = 0;
  if (typeof s.superCritCount !== 'number' || !isFinite(s.superCritCount)) s.superCritCount = 0;
  s.patrons = Object.assign({ equipped: [] }, s.patrons);
  if (!Array.isArray(s.patrons.equipped)) s.patrons.equipped = [];
  s.lootAuto = Object.assign({ common: 'off', magic: 'off', rare: 'off', epic: 'off', legendary: 'off', mythic: 'off', mythic_plus: 'off' }, s.lootAuto);
  if (typeof s.rebirths !== 'number' || !isFinite(s.rebirths) || s.rebirths < 0) s.rebirths = 0;
  if (typeof s.cycleFaded !== 'number' || !isFinite(s.cycleFaded) || s.cycleFaded < 0) {
    let spentBefore = 0;
    for (let i = 0; i < s.rebirths; i++) spentBefore += rebirthTierAt(i).fades;
    s.cycleFaded = Math.max(0, (s.lifetime.faded || 0) - spentBefore);
  }
  if (typeof s.cycleBestZone !== 'number' || !isFinite(s.cycleBestZone) || s.cycleBestZone < 1) {
    s.cycleBestZone = Math.max(
      s.runMaxZone || 1,
      s.zone || 1,
      s.rebirths === 0 ? ((s.lifetime && s.lifetime.bestZone) || 1) : 1,
    );
  }
  if (!s.brand) s.brand = null;
  if (typeof s.killCount !== 'number') s.killCount = 0;
  if (typeof s.skeletons !== 'number') s.skeletons = 0;
  if (typeof s.sacrifice !== 'number') s.sacrifice = 0;
  if (typeof s.farmLocked !== 'boolean') s.farmLocked = false;
  if (typeof s.runStartZone !== 'number' || !isFinite(s.runStartZone) || s.runStartZone < 1) {
    s.runStartZone = Math.min(s.zone || 1, startZoneFor(s.memorial.path));
  }
  if (typeof s.runMaxZone !== 'number') s.runMaxZone = s.zone || 1;
  if (typeof s.deathMark !== 'number') s.deathMark = s.runStartZone;
  if (typeof s.deathPaid !== 'number') s.deathPaid = 0;
  if (typeof s.revengeZone !== 'number') s.revengeZone = null;
  if (!s.zoneMods || typeof s.zoneMods !== 'object') s.zoneMods = {};
  if (!s.crossroad) s.crossroad = null;
  if (!Array.isArray(s.compChoiceQueue)) s.compChoiceQueue = [];
  if (!Array.isArray(s.claimedRelicZones)) s.claimedRelicZones = [];
  if (typeof s.steel !== 'number') s.steel = 0;
  if (typeof s.weaponSharp !== 'number') s.weaponSharp = 0;
  if (typeof s.boneFlesh !== 'number') s.boneFlesh = 0;
  if (typeof s.forgeCrit !== 'number') s.forgeCrit = 0;
  if (typeof s.reforges !== 'number') s.reforges = 0;
  if (!s.slotReforges || typeof s.slotReforges !== 'object') s.slotReforges = {};
  for (const sl of ['weapon', 'helmet', 'armor', 'amulet', 'ring', 'boots']) {
    if (typeof s.slotReforges[sl] !== 'number') s.slotReforges[sl] = sl === 'weapon' ? s.reforges : 0;
    const eqIt = s.equipment[sl];
    // миграция старого послотового счётчика перековки на сам надетый предмет (если уже перековывался)
    if (eqIt && eqIt.reforgeTier == null) {
      if (sl === 'weapon' && eqIt.baseDmg && s.slotReforges.weapon > 0) eqIt.reforgeTier = s.slotReforges.weapon;
    }
  }
  s.reforges = s.slotReforges.weapon;
  if (!s.companionChoices || typeof s.companionChoices !== 'object') s.companionChoices = {};
  if (!Array.isArray(s.relics)) s.relics = [null, null, null];
  while (s.relics.length < 3) s.relics.push(null);
  if (!Array.isArray(s.inventory)) s.inventory = [];
  // предметам из старых сейвов выдаём uid: кнопки инвентаря ссылаются на него,
  // а не на индекс (который плывёт из-за фоновых продаж при переполнении)
  for (const it of s.inventory) if (it && !it.uid) it.uid = uid();
  for (const it of s.relics) if (it && !it.uid) it.uid = uid();
  for (const it of Object.values(s.equipment)) if (it && !it.uid) it.uid = uid();
  s.trials = Object.assign({ done: [] }, s.trials);
  if (!Array.isArray(s.trials.done)) s.trials.done = [];
  s.runTrials = Object.assign(
    { pacifistOk: true, sinlessOk: true, fastStreak: 0, runBossKills: 0, bossSpawnAt: 0, runStartPlaySec: 0, secondChanceUsed: false, zonesClean: 0, crossroadUsed: false },
    s.runTrials);
  // миграция старых талантов (счётчики веток fury/aim/dark и старые узлы) на новое древо:
  // потраченные очки возвращаются — игрок распределит их по новой скрижали сам
  if (!s.talentRanks) s.talentRanks = {};
  const legacy = s.hero.talents || {};
  const legacySpent = (legacy.fury || 0) + (legacy.aim || 0) + (legacy.dark || 0);
  if (legacySpent > 0 && !s.talentsMigrated) {
    s.hero.talentPoints = (s.hero.talentPoints || 0) + legacySpent;
    s.hero.talents = { fury: 0, aim: 0, dark: 0 };
    s.talentsMigrated = true;
  }
  refundInvalidTalents(s);
  if (typeof s.runMaxTalSpent !== 'number' || !isFinite(s.runMaxTalSpent)) {
    s.runMaxTalSpent = Object.values(s.talentRanks).reduce((a, b) => a + b, 0);
  }
  if (typeof s.talClicks !== 'number' || !isFinite(s.talClicks)) s.talClicks = 0;
  if (typeof s.hitsTaken !== 'number' || !isFinite(s.hitsTaken)) s.hitsTaken = 0;
  if (typeof s.manaSurgePool !== 'number' || !isFinite(s.manaSurgePool)) s.manaSurgePool = 0;
  if (typeof s.overkillPool !== 'number' || !isFinite(s.overkillPool)) s.overkillPool = 0;
  if (typeof s.boneNovaPool !== 'number' || !isFinite(s.boneNovaPool)) s.boneNovaPool = 0;
  if (typeof s.ward !== 'number' || !isFinite(s.ward) || s.ward < 0) s.ward = 0;
  s.lifetime = Object.assign({ classesPlayed: [], rebornClasses: [] }, s.lifetime);
  if (!Array.isArray(s.lifetime.classesPlayed)) s.lifetime.classesPlayed = [];
  if (!Array.isArray(s.lifetime.rebornClasses)) s.lifetime.rebornClasses = [];
  // обратная совместимость: если старый сейв уже перерождался с Клеймом, даём Отпечаток этого Пути
  if (s.rebirths > 0 && s.lifetime.rebornClasses.length === 0 && s.brand) {
    const b = BRANDS.find(x => x.id === s.brand);
    if (b && b.req) s.lifetime.rebornClasses.push(b.req);
  }
  s.story = Object.assign({
    seen: {},
    moral: { cruelty: 0, mercy: 0, greed: 0, devotion: 0 },
    effects: [],
    runEffects: [],        // эффекты выборов «до угасания»
    marks: [],
    specials: [],          // особые дары — навсегда
    flags: { feastCycle: 300, feastT: 0, burstNext: false, oneShot: false, freeRageUsed: false },
  }, s.story);
  if (!s.story.seen || typeof s.story.seen !== 'object') s.story.seen = {};
  if (!s.story.moral) s.story.moral = { cruelty: 0, mercy: 0, greed: 0, devotion: 0 };
  if (!Array.isArray(s.story.marks)) s.story.marks = [];
  if (!Array.isArray(s.story.effects)) s.story.effects = [];
  if (!Array.isArray(s.story.runEffects)) s.story.runEffects = [];
  if (!Array.isArray(s.story.specials)) s.story.specials = [];
  s.story.flags = Object.assign({ feastCycle: 300, feastT: 0, burstNext: false, oneShot: false, freeRageUsed: false }, s.story.flags);
  if (typeof s.streak !== 'number') s.streak = 0;
  if (typeof s.lastKillAt !== 'number') s.lastKillAt = -999;
  // пауза переживает перезагрузку только если её окно восстанавливается из данных (перекрёсток / веха);
  // экраны смерти, угасания, дилеммы после перезагрузки не возвращаются — иначе мир замирал навсегда, удары не проходили
  s.storyPause = !!(s.crossroad || s.compChoice);
  if (!s.lords || !Array.isArray(s.lords.met) || !Array.isArray(s.lords.slain)) s.lords = { met: [], slain: [] };
  migrateItems(s);
  return s;
}

// B5: старые предметы — убрать суффиксы-«шрамы» (Скупца, Помнящего, Плоти, Тлена...), легендаркам дать свойство
const OLD_SUFFIX = / (Резни|Точно́го Взмаха|Скупца|Помнящего|Плоти|Тлена)$/;
function migrateItems(s) {
  const fix = (it) => {
    if (!it || typeof it.name !== 'string') return;
    it.name = it.name.replace(OLD_SUFFIX, '');
    if ((it.rarity === 'legendary' || it.rarity === 'mythic' || it.rarity === 'mythic_plus') && !it.hook) {
      it.hook = Math.random() < 0.5 ? 'coinrain' : 'lifetap';
    }
  };
  (s.inventory || []).forEach(fix);
  Object.values(s.equipment || {}).forEach(fix);
  (s.relics || []).forEach(fix);
}

function migrate(s) {
  // Схема пока одна: сейвы старых версий «эволюционируют» дозаполнением полей
  // (ensureSchema), а не стираются.
  if (s.version > CONFIG.SAVE_VERSION) {
    // сейв из БУДУЩЕЙ версии не теряем молча — копия в резерве, игра начнётся с нуля
    try {
      localStorage.setItem(CONFIG.SAVE_KEY + '_orphan_v' + s.version, JSON.stringify(s));
    } catch (e) { /* нет места — увы */ }
    return null;
  }
  s.version = CONFIG.SAVE_VERSION;
  return ensureSchema(s);
}

export function exportSave(s) {
  const json = JSON.stringify(s);
  return btoa(unescape(encodeURIComponent(json)));
}

export function importSave(code) {
  const json = decodeURIComponent(escape(atob(code.trim())));
  const s = JSON.parse(json);
  if (!s || typeof s !== 'object' || typeof s.version !== 'number') throw new Error('Не похоже на сейв DARKGRIND');
  if (s.version > CONFIG.SAVE_VERSION) throw new Error('Сейв создан в более новой версии игры');
  return migrate(s);
}

// ---- перерождение: глубочайший сброс ради Клейма и открытия классов ----
// 4 ступени открытия классов строго по Порогам Бездны:
//   I (Еретик):    зона 25  + 2 угасания
//   II (Убийца):   зона 50  + 3 угасания
//   III (Некром.): зона 75  + 4 угасания
//   IV (Фанатик):  зона 100 + 5 угасаний
// Далее (перерождения 5+) — финальная ступень (зона 100 + 5 угасаний) для смены Клейма / выжигания Клейма Фанатика.
export function rebirthTierAt(rebirths) {
  const idx = Math.max(0, Math.floor(rebirths || 0));
  if (idx < REBIRTH_TIERS.length) return REBIRTH_TIERS[idx];
  const last = REBIRTH_TIERS[REBIRTH_TIERS.length - 1];
  return { rebirth: idx + 1, zone: last.zone, fades: last.fades, unlockClass: null };
}
export function rebirthNeededAt(rebirths) {
  return rebirthTierAt(rebirths).fades;
}
export function rebirthZoneNeededAt(rebirths) {
  return rebirthTierAt(rebirths).zone;
}
export function rebirthNeeded(s) {
  return rebirthNeededAt(s.rebirths);
}
export function rebirthZoneNeeded(s) {
  return rebirthZoneNeededAt(s.rebirths);
}
export function rebirthCycleInfo(s) {
  const tier = rebirthTierAt(s.rebirths);
  const need = tier.fades;
  const needZone = tier.zone;
  const raw = Math.max(0, s.cycleFaded || 0);
  const cur = Math.min(need, raw);
  const bestZone = Math.max(1, s.cycleBestZone || 1, s.runMaxZone || 1, s.zone || 1);
  const zoneCur = Math.min(needZone, bestZone);
  const fadesOk = raw >= need;
  const zoneOk = bestZone >= needZone;
  const fadeProg = need > 0 ? cur / need : 1;
  const zoneProg = needZone > 0 ? zoneCur / needZone : 1;
  return {
    tier,
    need, per: need, cur, raw, left: Math.max(0, need - raw),
    needZone, bestZone, zoneCur, zoneLeft: Math.max(0, needZone - bestZone),
    fadesOk, zoneOk,
    ready: fadesOk && zoneOk,
    unlockClass: tier.unlockClass || null,
    progress: (fadeProg + zoneProg) * 0.5,
  };
}
export function canRebirth(s) {
  const info = rebirthCycleInfo(s);
  return info.fadesOk && info.zoneOk;
}

export function rebirth(s, brandId) {
  if (!canRebirth(s)) return false;
  if (brandId !== null && brandId !== undefined) {
    const b = BRANDS.find(x => x.id === brandId);
    if (!b) return false;
    if (s.lifetime && Array.isArray(s.lifetime.classesPlayed) && s.lifetime.classesPlayed.length > 0 && !s.lifetime.classesPlayed.includes(b.req)) {
      return false;
    }
  }
  // Отпечаток Пути: навсегда закрепляем пассивный бонус класса, которым завершён этот цикл
  const completedCls = (s.hero && s.hero.classId) || (brandId ? (BRANDS.find(x => x.id === brandId)?.req || null) : null);
  if (completedCls) {
    if (!s.lifetime.rebornClasses) s.lifetime.rebornClasses = [];
    if (!s.lifetime.rebornClasses.includes(completedCls)) s.lifetime.rebornClasses.push(completedCls);
  }
  s.rebirths++;
  s.cycleFaded = 0;
  s.cycleBestZone = 1;
  s.brand = brandId || null;
  // сгорает вообще всё, кроме деяний (открытые узлы Владык), сыгранных Путей, испытаний, убитых Владык и Клейма
  s.souls = 0;
  s.memorial = { slaughter: 0, greed: 0, memory: 0, path: 0 };
  s.patrons.equipped = [];
  // Д4: шрамы — моральные очки, метки, последствия выборов и дары — сгорают при Перерождении
  if (s.story) {
    s.story.moral = { cruelty: 0, mercy: 0, greed: 0, devotion: 0 };
    s.story.marks = []; s.story.effects = []; s.story.runEffects = []; s.story.specials = [];
  }
  newRun(s);
  s.hero.hp = heroMaxHp(s); // новая жизнь начинается целым: newRun обнуляет HP, и без этого первый же тик убивал героя (экран смерти)
  return true;
}

// ---- угасание: сброс забега ради душ ----
// Глубина ЭТОЙ жизни (runMaxZone), минус стартовая зона ЭТОЙ жизни (runStartZone — не сдвигается при
// прокачке «Странствия» посреди забега).
export function runDepth(s) { return Math.max(1, s.runMaxZone || s.zone || 1); }
export function soulsPreview(s) {
  const base = soulsFor(s.runStartZone || startZoneFor(s.memorial.path));
  const raw = Math.max(0, soulsFor(runDepth(s)) - base - (s.deathPaid || 0));
  let souls = Math.floor(raw * rebirthSoulsMult(s));
  if (s.story && s.story.specials && s.story.specials.includes('xp_debt')) souls = Math.floor(souls / 2); // Долг знания
  return souls;
}

export function fade(s) {
  let gained = soulsPreview(s);
  if (gained < 1) return 0;
  s.cycleBestZone = Math.max(s.cycleBestZone || 1, runDepth(s));
  // Дар Горна II («Память Горна»): 1 лучшая надетая реликвия переживает Угасание внутри цикла
  let keptRelic = null;
  if (rebirthGiftAgg(s).keepRelicOnFade && Array.isArray(s.relics)) {
    const equipped = s.relics.filter(Boolean);
    if (equipped.length > 0) {
      equipped.sort((a, b) => itemScore(b, s) - itemScore(a, s));
      keptRelic = equipped[0];
    }
  }
  // «Долг знания» выплачивается: души вдвое меньше, дар сгорает
  if (s.story && s.story.specials && s.story.specials.includes('xp_debt')) {
    s.story.specials = s.story.specials.filter(x => x !== 'xp_debt');
  }
  s.souls += gained;
  s.lifetime.faded++;
  s.cycleFaded = (s.cycleFaded || 0) + 1;
  newRun(s);
  if (keptRelic) s.relics[0] = keptRelic;
  s.fading = true;
  s.hero.hp = heroMaxHp(s); // иначе первый тик после экрана угасания убивает героя с 0 HP
  return gained;
}

// ---- оффлайн: пепел тлеет, пока тебя нет ----
// Считаем от ОБЫЧНОГО монстра сохранённой зоны: бросить игру на боссе (HP ×10)
// не должно обнулять ночной доход, «зона» — она и в африку.
export function applyOffline(s, autoDpsFn) {
  const lastSeen = typeof s.lastSeen === 'number' && isFinite(s.lastSeen) ? s.lastSeen : Date.now();
  const dt = Math.min((Date.now() - lastSeen) / 1000, CONFIG.OFFLINE_CAP_SEC);
  if (!isFinite(dt) || dt < 60) return null;
  // За время отсутствия временные баффы истекают, а перезарядки умений остывают
  if (s.buffs) {
    for (const k of Object.keys(s.buffs)) {
      if (s.buffs[k] > 0) s.buffs[k] = Math.max(0, s.buffs[k] - dt);
    }
    if ((s.buffs.ashVortexT || 0) <= 0) s.ashVortexStacks = 0;
  }
  if (s.abilities) {
    for (const k of Object.keys(s.abilities)) {
      if (s.abilities[k] > 0) s.abilities[k] = Math.max(0, s.abilities[k] - dt);
    }
  }
  // В оффлайне не продлеваем временные баффы, серию Убийцы и низкое HP Рыцаря на 12 часов
  const fullHp = heroMaxHp(s);
  const clean = {
    ...s,
    hero: { ...s.hero, hp: fullHp },
    streak: 0,
    buffs: { bloodoathT: 0, shadowstepT: 0, rageT: 0, greedT: 0, breathT: 0, riseT: 0, castFrenzyT: 0, ironWillT: 0, altarGraceT: 0, ashVortexT: 0, dutyBlessT: 0 },
    story: s.story ? { ...s.story, flags: { ...(s.story.flags || {}), feastT: 0 } } : s.story,
  };
  const dps = autoDpsFn(clean);
  if (!isFinite(dps) || dps <= 0) return { sec: dt, gold: 0, xp: 0, idle: true };
  const hp = monsterHP(s.zone);
  // Учитываем реальную задержку спавна (0.95 с), чтобы оффлайн не фармил быстрее активной игры
  const RESPAWN_DELAY = 0.95;
  const killsPerSec = Math.min(1 / (hp / dps + RESPAWN_DELAY), 1 / RESPAWN_DELAY);
  const eff = killsPerSec * dt * CONFIG.OFFLINE_EFF;
  const gold = Math.floor(eff * goldFor(hp) * goldMult(clean));
  const xp = Math.floor(eff * xpFor(hp) * xpMult(clean));
  if (isFinite(gold) && gold > 0) {
    s.gold += gold;
    s.lifetime.goldEarned = (s.lifetime.goldEarned || 0) + gold;
    if (s.gold > (s.lifetime.maxGold || 0)) s.lifetime.maxGold = s.gold;
  }
  if (isFinite(xp) && xp > 0) {
    s.hero.xp += xp;
    while (true) {
      const need = xpNeed(s.hero.level);
      if (!isFinite(need) || need <= 0 || !isFinite(s.hero.xp) || s.hero.xp < need) break;
      s.hero.xp -= need;
      s.hero.level++;
      s.hero.talentPoints++;
    }
    if (s.hero.level > (s.lifetime.maxLevel || 1)) s.lifetime.maxLevel = s.hero.level;
    s.hero.hp = heroMaxHp(s);
  }
  return { sec: dt, gold: isFinite(gold) ? gold : 0, xp: isFinite(xp) ? xp : 0 };
}
