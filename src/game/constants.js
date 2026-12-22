// Все настройки баланса и справочники тёмного мира DARKGRIND.

export const CONFIG = {
  SAVE_KEY: 'darkgrind_save_v1',
  SAVE_VERSION: 2,
  AUTOSAVE_SEC: 30,
  OFFLINE_CAP_SEC: 12 * 3600,
  OFFLINE_EFF: 0.5,

  TICK_HZ: 10,

  // классы и способности (Этап 2)
  CLASS_LEVEL: 10,          // уровень выбора Пути в первой жизни
  MANA_MAX: 100,
  STREAK_FAST_SEC: 2,       // убийство быстрее — серия растёт
  STREAK_BREAK_SEC: 5,      // простой дольше — серия рвётся
  STREAK_CRIT_CAP: 50,      // потолок бонуса крита от серии
  CHIP_NORMAL_PCT: 0.012,   // базовый урон обычного монстра (от эталонного HP зоны), доля/с
  CHIP_BOSS_PCT: 0.052,     // от босса (пробивает естественный реген 0.8%/с, если герой не вкачан в защиту/реген)
  MON_ATK_SEC: 1.8,         // интервал удара обычного врага, с
  BOSS_ATK_SEC: 1.35,       // интервал удара босса / Стража, с
  MON_DMG_ZONE_GROWTH: 0.065, // B2: урон обычного врага растёт на 6.5% базы за каждую зону
  BOSS_DMG_ZONE_GROWTH: 0.055, // то же для босса
  CAMP_SOFT_LEVEL: 10,      // B6: после этого уровня строения Костра дают вдвое меньше за уровень
  CAMP_SHARP_MAX: 30,       // потолок заточки
  CAMP_FLESH_MAX: 30,       // потолок закалки брони
  CAMP_CRIT_MAX: 20,        // потолок гравировки рун (крит + множитель)
  REFORGE_MAX: 10,          // потолок перековок оружия
  THRESHOLD_EVERY: 25,      // E: каждый 25-й босс — «порог»: резкий скачок силы
  THRESHOLD_BOSS_MULT: 3.5, // множитель HP босса-порога
  LORD_FIRST_SOULS: 4,      // C2: души за первое убийство каждого Владыки
  COMP_CHOICE_SEC: 20,      // D4: сколько секунд на выбор пути порога компаньона (затем автовыбор)
  GUARD_HP_MULT: 0.4,       // HP Стража зоны относительно обычного босса
  GUARD_DROP_CHANCE: 0.35,  // шанс предмета со Стража (босс зоны — гарантированный)
  GUARD_DMG_MULT: 2.6,      // множитель урона Стража зоны (мини-босс бьёт ощутимо больнее обычных мобов)
  LORD_DMG_MULT: 1.25,      // Владыки локаций бьют на 25% больнее обычных боссов
  MON_DEF_PER_VIT: 0.004,   // защита: -0.4% входящего урона за каждую Выносливость
  HERO_REGEN_PCT: 0.008,    // естественная регенерация HP, доля макс. HP/с (работает всегда, в том числе на боссах)

  // Перерождение (Этап 4): 4 сюжетных перерождения, по 1 новому классу на каждое, строго привязанные к Порогам Бездны
  REBIRTH_FADES_PER: 2,     // совместимость / минимум угасаний 1-го цикла
  // Некромант
  SKEL_EVERY_KILLS: 3,      // каждое 3-е убийство — скелет
  SKEL_CAP_BASE: 3,         // базовый кап скелетов
  SKEL_CAP_PER_LEVEL: 0.5,  // кап растёт с уровнем героя
  SKEL_CLICK_SHARE: 0.035,  // доля урона клика на скелета (скелет ≈ 3.5% клика в секунду)
  CLICK_DPS_SHARE: 0.01,    // доля сырого урона отряда, которую добавляет каждый клик
  RAGE_SQUAD_MULT: 1.25,    // Ярость берсерка: +25% к урону отряда на время баффа
  CRUSH_BURST_SEC: 8,       // Сокрушение: + столько секунд урона отряда
  KARMA_BURST_SEC: 6,       // Кара: то же, умножается на карму
  RIFT_BURST_SEC: 5,        // Разлом Бездны (Еретик): + столько секунд урона отряда

  // кривые прогрессии (DESIGN.md §5)
  MONSTER_HP_BASE: 15,
  MONSTER_HP_GROWTH: 1.55,
  BOSS_HP_MULT: 10,
  KILLS_PER_ZONE: 10,
  BOSS_EVERY: 5,
  BOSS_TIMER_SEC: 30,
  GOLD_DIV: 10,             // золото = HP / GOLD_DIV
  XP_NEED_BASE: 12,
  XP_NEED_GROWTH: 1.24,
  COMPANION_GROWTH: 1.12,
  MILESTONE_EVERY: 25,      // каждые 25 уровней — веха ×2 DPS
  DROP_CHANCE_NORMAL: 0.025, // шанс предмета с обычного монстра
  INV_CAP: 24,
};

// ---- биомы: по 10 зон, дальше Бездна углубляется ----
// key — стабильный идентификатор для визуального реестра (assets.js)
export const BIOMES = [
  { name: 'Мёртвый лес',        mobs: ['Полый солдат', 'Падальщик', 'Крыса-трупоед', 'Воронье отродье', 'Лесная виселица'], },
  { name: 'Гнилые топи',        mobs: ['Утопленник', 'Пиявка-переросток', 'Болотная харя', 'Жаба Бездны', 'Гнилой плакальщик'], },
  { name: 'Забытый погост',     mobs: ['Костяной поход', 'Могильный вор', 'Пёс Погоста', 'Проклятый ярл', 'Тризна'], },
  { name: 'Осквернённый собор', mobs: ['Культант', 'Немой брат', 'Хорист-расстрига', 'Гарпия апсиды', 'Святая плоть'], },
  { name: 'Пепелище',           mobs: ['Пепельный рыцарь', 'Тлеющий', 'Обугленный послушник', 'Дымный зверь', 'Зола'], },
  { name: 'Врата Бездны',       mobs: ['Страж Врат', 'Порождение', 'Шёпот', 'Клык пустоты', 'Полый бог'], },
];

export const ABYSS = {
  mobs: ['Порождение Бездны', 'Неименованное', 'Тень тебя', 'Разлом', 'Пожиратель'],
};

export function biomeFor(zone) {
  const idx = Math.max(0, Math.floor(((zone || 1) - 1) / 10));
  if (idx < BIOMES.length) return { name: BIOMES[idx].name, mobs: BIOMES[idx].mobs, key: 'b' + idx };
  const depth = idx - BIOMES.length + 1;
  return { name: `Бездна · глубина ${depth}`, mobs: ABYSS.mobs, key: 'a' + depth };
}

// ---- Перерождение: 4 ступени открытия классов (строго по Порогам Бездны 25 / 50 / 75 / 100) ----
// После 4-го перерождения все 5 классов открыты; дальнейшие перерождения (на финальной ступени 100 / 5)
// позволяют выжечь Клеймо Фанатика или сменить Клеймо.
export const REBIRTH_TIERS = [
  {
    rebirth: 1, zone: 25, fades: 2, unlockClass: 'heretic',
    giftName: 'Свет Архива',
    giftDesc: '+1 слот Покровителя навсегда и +20% опыта',
    gift: { patronSlotAdd: 1, xpMult: 1.20 },
  },
  {
    rebirth: 2, zone: 50, fades: 3, unlockClass: 'assassin',
    giftName: 'Память Горна',
    giftDesc: '+35% стали, чаще редкий дроп и 1 лучшая реликвия переживает Угасание',
    gift: { steelMult: 1.35, rareBoost: 1.35, keepRelicOnFade: true },
  },
  {
    rebirth: 3, zone: 75, fades: 4, unlockClass: 'necromancer',
    giftName: 'Короткий путь',
    giftDesc: '−2 врага в обычной зоне (8 вместо 10) и +20% макс. HP',
    gift: { killsReduce: 2, hpMult: 1.20 },
  },
  {
    rebirth: 4, zone: 100, fades: 5, unlockClass: 'fanatic',
    giftName: 'Очищение Клейма',
    giftDesc: 'Снимает негативный штраф с активного Клейма Перерождения',
    gift: { purifyBrand: true },
  },
];
export const REBIRTH_CLASS_COUNT = REBIRTH_TIERS.length;

// ---- Отпечатки Путей: постоянный пассивный бонус без штрафа за каждый уникальный класс,
// которым завершён хотя бы один цикл Перерождения (мотивирует пройти игру всеми 5 Путями) ----
export const PATH_IMPRINTS = [
  { id: 'knight',      name: 'Отпечаток Стали',  desc: '+15% к макс. HP',               eff: { hpMult: 1.15 } },
  { id: 'heretic',     name: 'Отпечаток Бездны', desc: '+15% к силе умений',            eff: { abPowMult: 1.15 } },
  { id: 'assassin',    name: 'Отпечаток Клинка', desc: '+5% к шансу крита',             eff: { critAdd: 0.05 } },
  { id: 'necromancer', name: 'Отпечаток Праха',  desc: '+15% к урону отряда',           eff: { dpsMult: 1.15 } },
  { id: 'fanatic',     name: 'Отпечаток Долга',  desc: '+15% золота и +15% опыта',      eff: { goldMult: 1.15, xpMult: 1.15 } },
];

// ---- Пути (классы): меняют механику, а не проценты ----
// rebirth: с какого перерождения путь доступен (0 — сразу, далее по одному на каждое из 4 перерождений)
export const CLASSES = [
  {
    id: 'knight', name: 'Падший рыцарь', tag: 'Отчаяние', rebirth: 0,
    passive: 'Чем меньше крови — тем сильнее удары: до ×2.5 урона на грани смерти.',
    hint: 'Он бьёт больнее всего, когда уже должен быть мёртв.',
  },
  {
    id: 'heretic', name: 'Еретик', tag: 'Одержимость', rebirth: 1,
    passive: 'Клики копят вдвое больше маны; способности стоят на 30% дешевле и остывают быстрее; Сокрушение бьёт ×2.',
    hint: 'Знание, за которое платят рассудком.',
  },
  {
    id: 'assassin', name: 'Убийца', tag: 'Серия', rebirth: 2,
    passive: 'Убийство быстрее 2 с подряд: +1% крита за убийство (до +50%). Простой 5 с рвёт серию.',
    hint: 'Танец клинков не терпит пауз.',
  },
  {
    id: 'necromancer', name: 'Некромант', tag: 'Вечный причет', rebirth: 3,
    passive: `Каждое ${3}-е убийство поднимает скелета (кап растёт с уровнем); скелеты бьют как доля урона клика.`,
    hint: 'Мёртвые несут тебя глубже.',
  },
  {
    id: 'fanatic', name: 'Фанатик', tag: 'Долг', rebirth: 4,
    passive: 'Принимай жертвы: всё золото — Алтарю, и каждый пожертвованный кусок усиливает удары до конца этой жизни.',
    hint: 'Золото — лишь топливо для веры.',
  },
];

// ---- Клейма Перерождения: одно навсегда, с ценой (на 4-м перерождении штраф очищается) ----
export const BRANDS = [
  { id: 'knight_b',     req: 'knight',     name: 'Кровь и Сталь',     icon: 'shield', desc: '+35% урона кликов, −10% золота',                  pureDesc: '+35% урона кликов (без штрафа)',              eff: { clickMult: 1.35, goldMult: 0.9 } },
  { id: 'heretic_b',    req: 'heretic',    name: 'Пустые Глаза',      icon: 'orb',    desc: '+50 маны, −20% цен способностей, −10% опыта',    pureDesc: '+50 маны, −20% цен способностей (без штрафа)', eff: { manaMaxAdd: 50, costMult: 0.8, xpMult: 0.9 } },
  { id: 'assassin_b',   req: 'assassin',   name: 'Танец Клинков',     icon: 'dagger', desc: '+12% крит-шанса, −20% макс. HP',                pureDesc: '+12% крит-шанса (без штрафа)',                eff: { critAdd: 0.12, hpMult: 0.8 } },
  { id: 'necromancer_b',req: 'necromancer',name: 'Вечный Причет',     icon: 'skull',  desc: '+30% урона отряда, боссы бьют на 50% больнее',   pureDesc: '+30% урона отряда (без штрафа)',              eff: { dpsMult: 1.30, bossChipMult: 1.5 } },
  { id: 'fanatic_b',    req: 'fanatic',    name: 'Долг',              icon: 'candle', desc: '+35% опыта, −10% урона кликов',                 pureDesc: '+35% опыта (без штрафа)',                     eff: { xpMult: 1.35, clickMult: 0.9 } },
];

// ---- способности: классовое умение открывается на 10 уровне (слот 1),
// базовые — на 20, 30, 40 и 50 уровнях ----
export const ABILITIES = [
  { id: 'bloodoath',  name: 'Кровавый обет',   cd: 40,  mana: 20, lvlReq: 10, classReq: 'knight',      desc: 'Сжигает 40% HP: ×2 урон кликов и −50% урона по себе на 12 с' },
  { id: 'rift',       name: 'Разлом Бездны',   cd: 25,  mana: 25, lvlReq: 10, classReq: 'heretic',     desc: '18× клика + 5 с урона отряда и −5 с отката прочих умений' },
  { id: 'shadowstep', name: 'Шаг сквозь тень', cd: 35,  mana: 20, lvlReq: 10, classReq: 'assassin',    desc: '+10 к серии, +50% шанса крита и +1× крит-урон на 10 с' },
  { id: 'rise',       name: 'Восстание',       cd: 60,  mana: 30, lvlReq: 10, classReq: 'necromancer', desc: '×2 урон скелетов на 30 с' },
  { id: 'karma',      name: 'Кара',            cd: 45,  mana: 25, lvlReq: 10, classReq: 'fanatic',     desc: 'Урон растёт с суммой жертвы' },
  { id: 'rage',       name: 'Ярость берсерка', cd: 30,  mana: 20, lvlReq: 20, desc: '×4 урон кликов на 10 с' },
  { id: 'greed',      name: 'Взгляд Скупца',   cd: 120, mana: 30, lvlReq: 30, desc: '×2 золото на 30 с' },
  { id: 'breath',     name: 'Последний вздох', cd: 90,  mana: 40, lvlReq: 40, desc: 'Полное лечение и 5 с неуязвимости' },
  { id: 'crush',      name: 'Сокрушение',      cd: 60,  mana: 35, lvlReq: 50, desc: 'Мгновенно 30× урона клика' },
];

// ---- Владыки: узлы открываются деяниями (за все жизни),
// но экипировать можно мало — слоты даёт Архив Безумца ----
export const PATRONS = [
  { id: 'valgarh', name: 'Вальгарх, Владыка Крови',    theme: 'Урон, криты, боссы' },
  { id: 'morn',    name: 'Морн, Владыка Жадности',     theme: 'Золото, цены, добыча' },
  { id: 'illid',   name: 'Иллид, Владыка Тайн',        theme: 'Опыт, мана, кулдауны' },
];

// effect: ключ → вклад; ключи-множители перемножаются, прочие складываются
export const PATRON_NODES = [
  // — Вальгарх, Владыка Крови —
  { id: 'blood_tax',       patron: 'valgarh', name: 'Кровавый налог',   desc: '+25% урона кликов',                    effect: { clickMult: 1.25 },        cond: { key: 'kills', need: 100, text: 'Убей 100 врагов' } },
  { id: 'thirst',          patron: 'valgarh', name: 'Жажда',            desc: '+10% шанса крита',                     effect: { critAdd: 0.10 },          cond: { key: 'crits', need: 50, text: 'Нанеси 50 критов' } },
  { id: 'slaughter',       patron: 'valgarh', name: 'Резня',            desc: '×1.5 урона боссам',                    effect: { bossDmgMult: 1.5 },       cond: { key: 'bossKills', need: 10, text: 'Убей 10 боссов' } },
  { id: 'wrath',           patron: 'valgarh', name: 'Гнев',             desc: 'Ярость берсерка длится +5 с',          effect: { rageDurAdd: 5 },          cond: { key: 'casts', need: 10, text: 'Примени 10 способностей' } },
  { id: 'blood_for_blood', patron: 'valgarh', name: 'Кровь за кровь',   desc: 'Криты восполняют +5 маны',             effect: { critMana: 5 },            cond: { key: 'maxLevel', need: 25, text: 'Достигни 25 уровня' } },
  { id: 'ash_blade',       patron: 'valgarh', name: 'Пепельный клинок', desc: '+5% урона за каждые 10 зон',           effect: { dmgPer10Zones: 0.05 },    cond: { key: 'bestZone', need: 25, text: 'Достигни зоны 25' } },
  { id: 'berserk_p',       patron: 'valgarh', name: 'Берсерк',          desc: '+1% урона за каждый 1% недостающего HP', effect: { dmgPerMissingHp: 0.01 }, cond: { key: 'deaths', need: 10, text: 'Умри 10 раз' } },
  { id: 'blood_blessing',  patron: 'valgarh', name: 'Благословение Крови', desc: '×1.5 урона Сокрушения',             effect: { crushMult: 1.5 },         cond: { key: 'kills', need: 1000, text: 'Убей 1000 врагов' } },
  // — Морн, Владыка Жадности —
  { id: 'avarice',         patron: 'morn', name: 'Скупость',         desc: '+25% золота',                          effect: { goldMult: 1.25 },         cond: { key: 'goldEarned', need: 1000, text: 'Заработай 1000 золота' } },
  { id: 'tribute',         patron: 'morn', name: 'Дань',             desc: '×2 золота с боссов',                   effect: { bossGoldMult: 2 },        cond: { key: 'bossKills', need: 5, text: 'Убей 5 боссов' } },
  { id: 'executioner',     patron: 'morn', name: 'Скидка палача',    desc: 'Компаньоны дешевле на 10%',            effect: { compCostMult: 0.9 },      cond: { key: 'compLvls', need: 100, text: 'Купи 100 уровней компаньонов' } },
  { id: 'trophier',        patron: 'morn', name: 'Добытчик',         desc: '×1.5 шанс добычи с обычных врагов',    effect: { dropMult: 1.5 },          cond: { key: 'sold', need: 50, text: 'Сожги 50 предметов' } },
  { id: 'gold_vein',       patron: 'morn', name: 'Золотая жила',     desc: '+6% золота за каждые 10 зон',          effect: { goldPer10Zones: 0.06 },   cond: { key: 'bestZone', need: 25, text: 'Достигни зоны 25' } },
  { id: 'bribe',           patron: 'morn', name: 'Мзда',             desc: 'Взгляд Скупца: ×3 золото и +15 с',     effect: { greedMult: 1.5, greedDurAdd: 15 }, cond: { key: 'casts', need: 25, text: 'Примени 25 способностей' } },
  { id: 'usury',           patron: 'morn', name: 'Лихва',            desc: '+15% урона за порядок золота сверх 1K (до +120%)', effect: { dmgPer1kGold: 0.15 }, cond: { key: 'maxGold', need: 10000, text: 'Держи при себе 10K золота' } },
  { id: 'mammons_eye',     patron: 'morn', name: 'Око Маммона',      desc: 'Легендарная добыча втрое чаще',        effect: { legWeight: 3 },           cond: { key: 'legs', need: 3, text: 'Найди 3 легендарных предмета' } },
  // — Иллид, Владыка Тайн —
  { id: 'ash_memory',      patron: 'illid', name: 'Память пепла',    desc: '+25% опыта',                           effect: { xpMult: 1.25 },           cond: { key: 'maxLevel', need: 25, text: 'Достигни 25 уровня' } },
  { id: 'quiet_whisper',   patron: 'illid', name: 'Тихий шёпот',     desc: 'Кулдауны способностей −20%',           effect: { cdMult: 0.8 },            cond: { key: 'casts', need: 25, text: 'Примени 25 способностей' } },
  { id: 'abyss_mana',      patron: 'illid', name: 'Мана Бездны',     desc: '+50 максимальной маны',                effect: { manaMaxAdd: 50 },         cond: { key: 'manaSpent', need: 500, text: 'Потрать 500 маны' } },
  { id: 'hunger',          patron: 'illid', name: 'Голод знаний',    desc: '+5% опыта за каждые 10 зон',           effect: { xpPer10Zones: 0.05 },     cond: { key: 'bestZone', need: 25, text: 'Достигни зоны 25' } },
  { id: 'obsession_p',     patron: 'illid', name: 'Одержимость',     desc: '+1 маны за клик',                      effect: { manaPerClickAdd: 1 },     cond: { key: 'clicks', need: 500, text: 'Нанеси 500 кликов' } },
  { id: 'echo',            patron: 'illid', name: 'Эхо',             desc: '25% шанс, что способность не уйдёт в перезарядку', effect: { echoChance: 0.25 }, cond: { key: 'casts', need: 100, text: 'Примени 100 способностей' } },
  { id: 'insight',         patron: 'illid', name: 'Прозрение',       desc: '+1 слот узлов Владык',                 effect: { extraSlots: 1 },          cond: { key: 'nodesUnlocked', need: 10, text: 'Открой 10 узлов Владык' } },
  { id: 'illids_seal',     patron: 'illid', name: 'Печать Иллида',   desc: 'Таланты сильнее на 35%',               effect: { talentAmp: 1.35 },        cond: { key: 'talSpent', need: 30, text: 'Вложи 30 очков талантов' } },

  // — награды Испытаний: открываются не деяниями, а испытаниями —
  { id: 't_executioner', patron: 'valgarh', name: 'Палач',            desc: '×2 урона боссам',                       effect: { bossDmgMult: 2 },          cond: { trial: 'executioner', text: 'Испытание «Палач»' } },
  { id: 't_bossbane',    patron: 'valgarh', name: 'Бич',              desc: '×2 золота с боссов',                    effect: { bossGoldMult: 2 },         cond: { trial: 'bossbane', text: 'Испытание «Богоборец»' } },
  { id: 't_smith',       patron: 'valgarh', name: 'Кузнец душ',       desc: 'Наковальня действует вдвое сильнее',    effect: { anvilMult: 2 },            cond: { trial: 'smith', text: 'Испытание «Кузнец душ»' } },
  { id: 't_poverty',     patron: 'morn',    name: 'Нищета',           desc: 'Компаньоны дешевле на 20%',             effect: { compCostMult: 0.8 },       cond: { trial: 'poor', text: 'Испытание «Нищета»' } },
  { id: 't_sprinter',    patron: 'morn',    name: 'Скороход',         desc: '+8% золота за каждые 10 зон',           effect: { goldPer10Zones: 0.08 },    cond: { trial: 'sprinter', text: 'Испытание «Скороход»' } },
  { id: 't_silent_hands',patron: 'illid',   name: 'Немые руки',       desc: '+50% урона отряда, −25% урона кликов',  effect: { dpsMult: 1.5, clickMult: 0.75 }, cond: { trial: 'pacifist', text: 'Испытание «Клятва ненасилия»' } },
  { id: 't_sinless',     patron: 'illid',   name: 'Безгрешный',       desc: '+25% опыта и +25 маны',                 effect: { xpMult: 1.25, manaMaxAdd: 25 },  cond: { trial: 'sinless', text: 'Испытание «Смертный грех»' } },
  { id: 't_legion',      patron: 'illid',   name: 'Легион',           desc: '+50% урона скелетов',                   effect: { skelMult: 1.5 },           cond: { trial: 'legion', text: 'Испытание «Легион»' } },
];

export const PATRON_BASE_SLOTS = 2;

// ---- Перекрёстки Бездны: модификаторы следующей зоны ----
// hp/gold/xp/drop/chip — множители; crit — множитель шанса крита героя
export const ZONE_MODS = [
  { id: 'quiet',   icon: 'candle', name: 'Тихая тропа',   desc: 'Как обычно. Бездна сегодня добрая',                          hp: 1,    gold: 1,    xp: 1,    drop: 1,    chip: 1, crit: 1,    weight: 30 },
  { id: 'rich',    icon: 'coin',  name: 'Богатая добыча', desc: 'Золото ×1.6, добыча ×1.5 — но твари жирнее на 30%',          hp: 1.3,  gold: 1.6,  xp: 1,    drop: 1.5,  chip: 1, crit: 1,    weight: 18 },
  { id: 'bloody',  icon: 'drop', name: 'Кровавая',       desc: 'Опыт ×1.5, но враги бьют вдвое больнее',                     hp: 1,    gold: 1,    xp: 1.5,  drop: 1,    chip: 2, crit: 1,    weight: 14 },
  { id: 'fog',     icon: 'fog', name: 'Туманная',        desc: 'Крит −50%, зато добыча ×2.2',                                hp: 1,    gold: 1,    xp: 1,    drop: 2.2,  chip: 1, crit: 0.5,  weight: 12 },
  { id: 'greedy',  icon: 'coin', name: 'Жадные твари',   desc: 'Золото ×2.5 — твари откармливаются на блеске',               hp: 1.5,  gold: 2.5,  xp: 1,    drop: 1,    chip: 1, crit: 1,    weight: 9 },
  { id: 'holy',    icon: 'spark', name: 'Осквернённая святость', desc: 'Опыт ×1.4, лечение втрое быстрее',                      hp: 1,    gold: 0.9,  xp: 1.4,  drop: 1,    chip: 1, crit: 1,    weight: 8, regen: 3 },
  // проклятые: гарантированная награда за зачистку
  { id: 'cursed',  icon: 'skull', name: 'ПРОКЛЯТАЯ',      desc: 'HP ×2, урон по тебе ×2 — но за зачистку: +3 души',           hp: 2,    gold: 1.3,  xp: 1.6,  drop: 1.5,  chip: 2, crit: 1,    weight: 0, cursed: 'souls' },
  { id: 'cursed2', icon: 'skull', name: 'ПРОКЛЯТАЯ: жатва', desc: 'HP ×2.2, урон ×2 — за зачистку: гарантированная реликвия', hp: 2.2,  gold: 1.5,  xp: 1.6,  drop: 2,    chip: 2, crit: 1,    weight: 0, cursed: 'relic' },
];

// ---- механики именных боссов ----
export const BOSS_MECHS = {
  shield: { icon: 'shield', name: 'Щит',     desc: 'Щит 30% HP: пробивается критами и способностями' },
  rage:   { icon: 'anger', name: 'Ярость',  desc: 'ниже 30% HP таймер босса тикает ×2.5' },
  leech:  { icon: 'drop', name: 'Пиявки',  desc: 'лечится 2% HP/с; криты на 3 с отгоняют пиявок' },
  window: { icon: 'spark', name: 'Слабость', desc: 'каждые ~10 с окно 4 с: урон ×3' },
};
// C2: уникальные механики Владык (по одной на каждого). unique: true — не выпадают обычным боссам
BOSS_MECHS.noose   = { icon: 'chain',  unique: true, name: 'Петля',          desc: 'каждые 12 с на 4 с петля сдавливает: клики бьют вдвое слабее' };
BOSS_MECHS.mire    = { icon: 'drop',   unique: true, name: 'Трясина',        desc: 'каждые 10 с Мать Тины впитывает топь: +6% HP, если не сбить заклинание критом' };
BOSS_MECHS.oath    = { icon: 'shield', unique: true, name: 'Павшая дружина', desc: 'на 66% и 33% HP дружина встаёт щитом в 12% HP' };
BOSS_MECHS.silence = { icon: 'candle', unique: true, name: 'Немота',         desc: 'способности молчат: первые 6 с боя и по 3 с каждые 15 с' };
BOSS_MECHS.ember   = { icon: 'flame',  unique: true, name: 'Тление',         desc: 'каждые 10 с огонь злее: урон по вам +15% навсегда в этом бою' };
BOSS_MECHS.door    = { icon: 'lock',   unique: true, name: 'Дверь',          desc: 'на 75%, 50% и 25% HP дверь закрывается: 2.5 с неуязвим' };
BOSS_MECHS.void    = { icon: 'moon',   unique: true, name: 'Пустота',        desc: 'клики слабеют на 1% каждую секунду (до −30%); крит возвращает силу' };

// ---- C2: Владыки локаций. Один на каждую локацию (последняя зона 10·k), Бездна повторяет Безымянного глубже ----
export const LORDS = [
  { id: 'orvik', biome: 'b0', zone: 10, name: 'Орвик Висельник', title: 'Хозяин Тропы', col: '#9fcf6a', entrance: 'rise', uniq: 'noose',
    lore: 'Он повесил первого путника и с тех пор не снимает верёвку с шеи: дорога кончается там, где кончается он.',
    intro: 'Дорога кончается здесь. Верёвка — тоже.', death: 'Петля… наконец… пуста.', motif: [196, 175, 147], wave: 'sawtooth' },
  { id: 'sulma', biome: 'b1', zone: 20, name: 'Сулма', title: 'Мать Тины', col: '#6fe0a0', entrance: 'emerge', uniq: 'mire',
    lore: 'Топь родила её сама, а потом забыла зачем. Утопленники вокруг зовут её матерью.',
    intro: 'Тони. Тут все тонут.', death: 'Вода… помнит… тебя.', motif: [233, 208, 175], wave: 'sine' },
  { id: 'hrodgar', biome: 'b2', zone: 30, name: 'Хродгар Павший', title: 'Ярл Погоста', col: '#9cc0f0', entrance: 'assemble', uniq: 'oath',
    lore: 'Ярл, чья дружина легла вместе с ним. Клятва держит их кости крепче, чем мясо держало бы живых.',
    intro: 'Дружина, встань. Гость пришёл за костями.', death: 'Я… сложил… оружие.', motif: [110, 147, 165, 196], wave: 'square' },
  { id: 'myrna', biome: 'b3', zone: 40, name: 'Мирна Немая', title: 'Хормейстер Свечей', col: '#f0cf72', entrance: 'hush', uniq: 'silence',
    lore: 'Она дирижирует хором, который давно потерял голоса. Самое страшное в соборе — тишина после её жеста.',
    intro: '(Хор молчит. Это страшнее.)', death: '(Тишина. Наконец настоящая.)', motif: [392, 311], wave: 'triangle' },
  { id: 'vaarn', biome: 'b4', zone: 50, name: 'Ваарн Зольный', title: 'Кайзер Пепла', col: '#ff7f40', entrance: 'ash', uniq: 'ember',
    lore: 'Он сжёг свой город и остался стоять в золе. Корона на нём остыла, трон под ним — нет.',
    intro: 'Всё горит. Ты тоже. Просто медленно.', death: 'Я… остыл.', motif: [131, 156, 196, 233], wave: 'sawtooth' },
  { id: 'null', biome: 'b5', zone: 60, name: 'Нулл', title: 'Привратник Последней Двери', col: '#c070ff', entrance: 'rift', uniq: 'door',
    lore: 'Он стоит у двери, которой никто не видел открытой. Ключи на его поясе подходят ко всем, кроме неё.',
    intro: 'Дверь закрыта. Она всегда была закрыта.', death: 'Открыто… зачем…', motif: [147, 139, 123], wave: 'sine' },
  { id: 'nothing', biome: 'a', zone: 70, name: 'Ничто', title: 'Пожиратель Краёв', col: '#ff5fe0', entrance: 'void', uniq: 'void',
    lore: 'Он не имеет имени, потому что имя — это край. Чем глубже вы идёте, тем меньше от вас остаётся для удара.',
    intro: '…', death: '…', motif: [87, 82, 78], wave: 'sine' },
];
// Владыка этой зоны: боссы зон 10·k. Бездна (zone ≥ 70) повторяет Ничто на каждой глубине
export function lordForZone(z) {
  if (z < 10 || z % 10 !== 0) return null;
  return LORDS.find(l => l.zone === z) || (z > 70 ? LORDS[LORDS.length - 1] : null);
}

// C2: предвестники — именованные боссы зон 5, 15, 25, 35, 45, 55 (середина локации); глубже 60 имена остаются случайными
export const MID_BOSSES = {
  b0: { name: 'Гнилой Ворон',  title: 'Вестник Леса',          icon: 3 },
  b1: { name: 'Старая Жаба',   title: 'Привратница Топей',     icon: 3 },
  b2: { name: 'Тризна',        title: 'Сторож Погоста',        icon: 3 },
  b3: { name: 'Брат Колокол',  title: 'Звонарь Собора',        icon: 3 },
  b4: { name: 'Угль',          title: 'Гончий Пепла',          icon: 3 },
  b5: { name: 'Клык',          title: 'Пёс Последней Двери',   icon: 3 },
};
export function midBossFor(z) {
  if (z % 10 !== 5 || z > 55) return null;
  return MID_BOSSES['b' + Math.floor((z - 1) / 10)] || null;
}
export const BOSS_MECHS_BY_ZONE = z => (z < 5 ? 0 : z < 30 ? 1 : 2);

// ---- вехи компаньонов: выбор пути A (лично) / B (отряду) ----
// dpsSelf — множитель DPS этого компаньона; прочие ключи — глобальные бонусы
export const COMPANION_MILESTONES = {
  archer:   [
    { a: { dpsSelf: 1.5 },                     b: { teamDps: 0.08 },          al: '×1.5 её урона', bl: '+8% урона отряда' },
    { a: { dpsSelf: 1.6 },                     b: { crit: 4 },                al: '×1.6 её урона', bl: '+4% крита' },
    { a: { dpsSelf: 1.75 },                    b: { drop: 10 },               al: '×1.75 её урона', bl: '+10% добычи' },
    { a: { dpsSelf: 2.0 },                     b: { gold: 15 },               al: '×2 её урона', bl: '+15% золота' },
  ],
  weeper:   [
    { a: { dpsSelf: 1.5 },                     b: { teamDps: 0.08 },          al: '×1.5 его урона', bl: '+8% урона отряда' },
    { a: { dpsSelf: 1.6 },                     b: { click: 10 },              al: '×1.6 его урона', bl: '+10% урона кликов' },
    { a: { dpsSelf: 1.75 },                    b: { teamDps: 0.14 },          al: '×1.75 его урона', bl: '+14% урона отряда' },
    { a: { dpsSelf: 2.0 },                     b: { gold: 15 },               al: '×2 его урона', bl: '+15% золота' },
  ],
  hound:    [
    { a: { dpsSelf: 1.5 },                     b: { gold: 10 },               al: '×1.5 её урона', bl: '+10% золота' },
    { a: { dpsSelf: 1.6 },                     b: { gold: 12 },               al: '×1.6 её урона', bl: '+12% золота' },
    { a: { dpsSelf: 1.75 },                    b: { drop: 12 },               al: '×1.75 её урона', bl: '+12% добычи' },
    { a: { dpsSelf: 2.0 },                     b: { gold: 20 },               al: '×2 её урона', bl: '+20% золота' },
  ],
  apostate: [
    { a: { dpsSelf: 1.5 },                     b: { click: 12 },              al: '×1.5 его урона', bl: '+12% урона кликов' },
    { a: { dpsSelf: 1.6 },                     b: { mana: 20 },               al: '×1.6 его урона', bl: '+20 маны' },
    { a: { dpsSelf: 1.75 },                    b: { click: 18 },              al: '×1.75 его урона', bl: '+18% урона кликов' },
    { a: { dpsSelf: 2.0 },                     b: { crit: 6 },                al: '×2 его урона', bl: '+6% крита' },
  ],
  golem:    [
    { a: { dpsSelf: 1.5 },                     b: { teamDps: 0.10 },          al: '×1.5 его урона', bl: '+10% урона отряда' },
    { a: { dpsSelf: 1.6 },                     b: { hp: 12 },                 al: '×1.6 его урона', bl: '+12% макс. HP' },
    { a: { dpsSelf: 1.75 },                    b: { teamDps: 0.15 },          al: '×1.75 его урона', bl: '+15% урона отряда' },
    { a: { dpsSelf: 2.0 },                     b: { hp: 20 },                 al: '×2 его урона', bl: '+20% макс. HP' },
  ],
  bard:     [
    { a: { dpsSelf: 1.5 },                     b: { gold: 12 },               al: '×1.5 его урона', bl: '+12% золота' },
    { a: { dpsSelf: 1.6 },                     b: { xp: 12 },                 al: '×1.6 его урона', bl: '+12% опыта' },
    { a: { dpsSelf: 1.75 },                    b: { gold: 18 },               al: '×1.75 его урона', bl: '+18% золота' },
    { a: { dpsSelf: 2.0 },                     b: { xp: 20 },                 al: '×2 его урона', bl: '+20% опыта' },
  ],
  druid:    [
    { a: { dpsSelf: 1.5 },                     b: { xp: 12 },                 al: '×1.5 его урона', bl: '+12% опыта' },
    { a: { dpsSelf: 1.6 },                     b: { xp: 15 },                 al: '×1.6 его урона', bl: '+15% опыта' },
    { a: { dpsSelf: 1.75 },                    b: { teamDps: 0.15 },          al: '×1.75 его урона', bl: '+15% урона отряда' },
    { a: { dpsSelf: 2.0 },                     b: { xp: 22 },                 al: '×2 его урона', bl: '+22% опыта' },
  ],
  archmage: [
    { a: { dpsSelf: 1.6 },                     b: { teamDps: 0.12 },          al: '×1.6 его урона', bl: '+12% урона отряда' },
    { a: { dpsSelf: 1.75 },                    b: { crit: 6 },                al: '×1.75 его урона', bl: '+6% крита' },
    { a: { dpsSelf: 2.0 },                     b: { click: 18 },              al: '×2 его урона', bl: '+18% урона кликов' },
    { a: { dpsSelf: 2.2 },                     b: { teamDps: 0.22 },          al: '×2.2 его урона', bl: '+22% урона отряда' },
  ],
};
export const MILESTONE_LEVELS = [25, 50, 75, 100];

// ---- Испытания: условия внутри одной жизни; награда — уникальный узел Владыки ----
// cond отслеживается в бою; узел-награда лежит в PATRON_NODES с cond:{trial:id}
export const TRIALS = [
  { id: 'pacifist',    icon: 'hand', name: 'Клятва ненасилия', desc: 'Дойди до зоны 50 за жизнь, ни разу не кликнув',        node: 't_silent_hands' },
  { id: 'executioner', icon: 'swords', name: 'Палач',            desc: 'Убей 10 боссов подряд быстрее 10 секунд',             node: 't_executioner' },
  { id: 'poor',        icon: 'web', name: 'Нищета',           desc: 'Дойди до зоны 30, не наняв ни одного компаньона',     node: 't_poverty' },
  { id: 'sinless',     icon: 'dove', name: 'Смертный грех',     desc: 'Дойди до зоны 100, ни разу не умерев',                node: 't_sinless' },
  { id: 'sprinter',    icon: 'wind', name: 'Скороход',          desc: 'Достигни зоны 30 за первые 10 минут жизни',           node: 't_sprinter' },
  { id: 'bossbane',    icon: 'skull', name: 'Богоборец',         desc: 'Убей 25 боссов за одну жизнь',                        node: 't_bossbane' },
  { id: 'smith',       icon: 'hammer', name: 'Кузнец душ',        desc: 'Возведи Наковальню до 5 уровня за жизнь',             node: 't_smith' },
  { id: 'legion',      icon: 'bone', name: 'Легион',            desc: 'Собери 20 скелетов за жизнь (Некромант)',             node: 't_legion' },
];

// ---- деяния: маленькие перманентные бонусы за счётчики всей игры ----
export const DEEDS = [
  { id: 'first_blood', icon: 'drop', name: 'Первая кровь',   desc: 'Убей первого врага',                    cond: { key: 'kills', need: 1 },        eff: { clickMult: 1.01 } },
  { id: 'hundred',     icon: 'skull', name: 'Сотня полых',    desc: 'Убей 100 врагов',                       cond: { key: 'kills', need: 100 },      eff: { goldMult: 1.02 } },
  { id: 'thousand',    icon: 'skull', name: 'Тысяча полых',   desc: 'Убей 1000 врагов',                      cond: { key: 'kills', need: 1000 },     eff: { clickMult: 1.03 } },
  { id: 'boss_50',     icon: 'swords', name: 'Гроза богов',    desc: 'Убей 50 боссов',                        cond: { key: 'bossKills', need: 50 },   eff: { bossDmgMult: 1.05 } },
  { id: 'rich',        icon: 'coin',  name: 'Богач',          desc: 'Держи при себе 1M золота',              cond: { key: 'maxGold', need: 1e6 },    eff: { goldMult: 1.05 } },
  { id: 'martyr',      icon: 'tomb', name: 'Мученик',        desc: 'Умри 100 раз',                          cond: { key: 'deaths', need: 100 },     eff: { hpMult: 1.05 } },
  { id: 'eternal',     icon: 'diamond',  name: 'Вечный',         desc: 'Угасни 10 раз',                         cond: { key: 'faded', need: 10 },       eff: { xpMult: 1.05 } },
  { id: 'collector',   icon: 'trophy', name: 'Коллекционер',   desc: 'Найди 10 легендарных предметов',        cond: { key: 'legs', need: 10 },        eff: { dropMult: 1.02 } },
  { id: 'talented',    icon: 'scroll', name: 'Талантливый',    desc: 'Вложи 100 очков талантов',              cond: { key: 'talSpent', need: 100 },   eff: { talentAmp: 1.05 } },
  { id: 'commander',   icon: 'flag', name: 'Предводитель',   desc: 'Купи 1000 уровней компаньонов',         cond: { key: 'compLvls', need: 1000 },  eff: { dpsMult: 1.05 } },
];

// ---- реликвии: 3 слота, дроп с боссов каждых 25 зон, сильные аффиксы ----
export const RELIC_SLOTS = 3;
export const RELIC_NAMES = [
  'Пепел Первого Костра', 'Чаша Немоты', 'Гвоздь от Гроба Бога', 'Око Утонувшего',
  'Слеза Вальгарха', 'Ключ без Двери', 'Молчание', 'Зуб Бездны', 'Последний Обет', 'Пустая Корона',
];

// ---- имена боссов: согласованы по роду («Слепая Королева», «Голодный Пастырь»), с привкусом биома ----
// Заголовок: [слово, род (м/ж/с)]. Прилагательные даны в трёх родах. «Чего»-хвосты — по биому.
export const BOSS_TITLES = [
  ['Пожиратель', 'm'], ['Чемпион', 'm'], ['Пастырь', 'm'], ['Мясник', 'm'], ['Палач', 'm'], ['Страж', 'm'],
  ['Сын', 'm'], ['Жнец', 'm'], ['Владыка', 'm'], ['Привратник', 'm'],
  ['Мать', 'f'], ['Королева', 'f'], ['Жрица', 'f'], ['Дочь', 'f'], ['Вдова', 'f'], ['Тень', 'f'], ['Плакальщица', 'f'],
  ['Дитя', 'n'], ['Чудище', 'n'], ['Эхо', 'n'],
];
export const BOSS_ADJ = [
  ['Слепой', 'Слепая', 'Слепое'], ['Пепельный', 'Пепельная', 'Пепельное'], ['Костяной', 'Костяная', 'Костяное'],
  ['Волчий', 'Волчья', 'Волчье'], ['Последний', 'Последняя', 'Последнее'], ['Голодный', 'Голодная', 'Голодное'],
  ['Верный', 'Верная', 'Верное'], ['Немой', 'Немая', 'Немое'], ['Гнилой', 'Гнилая', 'Гнилое'],
  ['Забытый', 'Забытая', 'Забытое'], ['Ржавый', 'Ржавая', 'Ржавое'], ['Безымянный', 'Безымянная', 'Безымянное'],
  ['Багровый', 'Багровая', 'Багровое'], ['Безглазый', 'Безглазая', 'Безглазое'], ['Нерождённый', 'Нерождённая', 'Нерождённое'],
];
export const BOSS_OF = {
  b0: ['Ворон', 'Корней', 'Сухого леса', 'Висельников', 'Тропы'],
  b1: ['Топей', 'Тины', 'Пиявок', 'Гнили', 'Тихой воды'],
  b2: ['Погоста', 'Праха', 'Могил', 'Тризны', 'Павших'],
  b3: ['Свечей', 'Хора', 'Молитв', 'Алтаря', 'Колоколов'],
  b4: ['Пепла', 'Углей', 'Огня', 'Золы', 'Дымного неба'],
  b5: ['Врат', 'Порога', 'Ключей', 'Последней двери', 'Забвения'],
  a:  ['Бездны', 'Пустоты', 'Ничто', 'Безмолвия', 'Края'],
};
const _pick = (a) => a[Math.floor(Math.random() * a.length)];
export function bossName(biomeKey) {
  const of = BOSS_OF[biomeKey] || BOSS_OF[String(biomeKey || '')[0]] || BOSS_OF.a;
  const [title, g] = _pick(BOSS_TITLES);
  const gi = g === 'm' ? 0 : g === 'f' ? 1 : 2;
  const r = Math.random();
  if (r < 0.38) return `${_pick(BOSS_ADJ)[gi]} ${title}`;                       // «Слепая Королева»
  if (r < 0.78) return `${title} ${_pick(of)}`;                                  // «Пожиратель Курганов»
  return `${_pick(BOSS_ADJ)[gi]} ${title} ${_pick(of)}`;                         // «Голодная Мать Топей»
}

// ---- компаньоны: связанные души (base_cost × 1.115^lvl; base_dps × lvl × вехи) ----
// Расставлены по всей 100-зонной кампании вдоль единой кривой DPS ~ 0.4 × √cost:
// каждый новый компаньон ощутимо сильнее предыдущего, но не ломает стены между циклами.
export const COMPANIONS = [
  { id: 'archer',   icon: 'bow', name: 'Пепельный лучник',  desc: '+0.5% шанса крита за каждые 25 ур. (до +15%)',       baseCost: 8,      baseDps: 1,     syn: 'archer' },
  { id: 'weeper',   icon: 'tomb', name: 'Плакальщик',        desc: '+1% здоровья за каждые 10 ур. (до +50%)',            baseCost: 150,    baseDps: 5,     syn: 'weeper' },
  { id: 'hound',    icon: 'wolf', name: 'Гончая Бездны',     desc: '+2% золота за каждые 10 ур. (до +80%)',              baseCost: 3.5e3,  baseDps: 25,    syn: 'gold' },
  { id: 'apostate', icon: 'pray', name: 'Отступник',         desc: '+0.5% урона кликов за уровень (до +150%)',           baseCost: 1e5,    baseDps: 130,   syn: 'click' },
  { id: 'golem',    icon: 'bone', name: 'Голем из костей',   desc: '+0.5% к силе Наковальни за уровень (до +150%)',      baseCost: 6e6,    baseDps: 1e3,   syn: 'anvil' },
  { id: 'bard',     icon: 'note', name: 'Прокажённый бард',  desc: '+0.25% золота за уровень каждого другого (до +150%)',baseCost: 8e8,    baseDps: 1.1e4, syn: 'bard' },
  { id: 'druid',    icon: 'mushroom', name: 'Друид гнили',   desc: '+3% опыта за каждые 5 ур. (до +150%)',               baseCost: 2.5e11, baseDps: 2e5,   syn: 'xp' },
  { id: 'archmage', icon: 'hat', name: 'Безумный архимаг',  desc: 'Сила, за которую заплатили рассудком',               baseCost: 1.5e14, baseDps: 5e6 },
];

// ---- Костёр ----
export const CAMP = [
  { id: 'anvil',   icon: 'hammer', name: 'Наковальня',    desc: 'Закаляет клинок сталью: +10% урона оружия за уровень', baseCost: 200, growth: 6 },
  { id: 'altar',   icon: 'candle', name: 'Алтарь Жертв',  desc: '+8% опыта за уровень. Жертвы услышат',                 baseCost: 300, growth: 6 },
  { id: 'archive', icon: 'scroll', name: 'Архив Безумца', desc: 'Пыль и запретные страницы: +1 слот узлов Владык за каждые 5 уровней', baseCost: 600, growth: 5 },
];

// ---- Мемориал Пепла (души; перманентно внутри цикла Перерождения) ----
// Резня и Жадность масштабируются мультипликативно (×1.25 / ×1.22 за уровень),
// чтобы каждое Угасание ощутимо пробивало следующую стену Бездны.
export const MEMORIAL = [
  { id: 'slaughter', name: 'Резня',      icon: 'drop', desc: '×1.25 ко всему урону за уровень', per: 0.25, mult: true, max: 20 },
  { id: 'greed',     name: 'Жадность',   icon: 'coin',  desc: '×1.22 к золоту за уровень',      per: 0.22, mult: true, max: 20 },
  { id: 'memory',    name: 'Память',     icon: 'candle', desc: '+25% к опыту за уровень',       per: 0.25, max: 20 },
  { id: 'path',      name: 'Странствие', icon: 'boots', desc: '+3 стартовые зоны',              per: 3,    max: 10 },
];
export function memorialCost(tier) { return Math.ceil(2 * Math.pow(1.55, tier)); }

// стартовая зона жизни: «Странствие» из Мемориала. Единая формула для newRun и
// для навигации/отката при смерти — иначе Бездна считала пол жизни по-разному
// (стартовали с path×2, а пол был path×3: смерть телепортировала вперёд).
// Боссовые зоны (5, 10, 15, 25...) пропускаются назад на 1 зону (например, 10 → 9),
// иначе смерть и угасание сразу закидывали бы игрока на босса/Владыку без обычных мобов.
export function startZoneFor(path) {
  const per = (MEMORIAL.find(m => m.id === 'path') || { per: 3 }).per;
  const z = 1 + (path || 0) * per;
  return z % CONFIG.BOSS_EVERY === 0 ? z - 1 : z;
}

// ---- снаряжение ----
export const SLOTS = [
  { id: 'weapon',  name: 'Оружие' },
  { id: 'helmet',  name: 'Шлем' },
  { id: 'armor',   name: 'Броня' },
  { id: 'amulet',  name: 'Амулет' },
  { id: 'ring',    name: 'Кольцо' },
  { id: 'boots',   name: 'Сапоги' },
];

export const RARITIES = [
  { id: 'common',      name: 'Обычное',      cls: 'r-common',      mult: 1.0,  affixes: 1, weight: 100 },
  { id: 'magic',       name: 'Магическое',   cls: 'r-magic',       mult: 1.45, affixes: 2, weight: 38 },
  { id: 'rare',        name: 'Редкое',       cls: 'r-rare',        mult: 2.0,  affixes: 3, weight: 15 },
  { id: 'epic',        name: 'Эпическое',    cls: 'r-epic',        mult: 2.75, affixes: 4, weight: 5.5 },
  { id: 'legendary',   name: 'Легендарное',  cls: 'r-legendary',   mult: 3.7,  affixes: 4, weight: 1.6,  hook: true },
  { id: 'mythic',      name: 'Мифическое',   cls: 'r-mythic',      mult: 5.0,  affixes: 5, weight: 0.35, hook: true },
  { id: 'mythic_plus', name: 'Мифическое+',  cls: 'r-mythic_plus', mult: 6.6,  affixes: 6, weight: 0.05, hook: true },
  { id: 'relic',       name: 'Реликвия',     cls: 'r-relic',       mult: 3.0,  affixes: 2, weight: 0 },
];

// B5: названия предметов — по редкости и материалу, без слов-пустышек и без пересечений со шрамами
export const MATERIALS = {
  common:    ['железа', 'кости', 'дублёной кожи'],
  magic:     ['рунной стали', 'синего железа', 'туманного серебра'],
  rare:      ['чёрной стали', 'тёмной бронзы', 'костяной стали'],
  epic:      ['лунного серебра', 'кровавой стали', 'обсидиана'],
};
export const LEGEND_NAMES = {
  weapon:  ['Последний Рассвет', 'Приговор Пепла', 'Жало Бездны'],
  helmet:  ['Венец Тишины', 'Личина Павших', 'Корона Золы'],
  armor:   ['Саван Зимы', 'Панцирь Неспящих', 'Риза Склепа'],
  amulet:  ['Глаз Бездны', 'Сердце Склепа', 'Слеза Праха'],
  ring:    ['Обет Пепла', 'Печать Падших', 'Круг Тишины'],
  boots:   ['Поступь Мёртвых', 'Шаг Бездны', 'След Золы'],
};
export const MYTHIC_NAMES = {
  weapon:  ['Пожиратель Клятв', 'Кровавое Затмение', 'Раскол Бездны'],
  helmet:  ['Корона Багрового Пепла', 'Диадема Пустоты', 'Лик Нерождённого'],
  armor:   ['Доспех Первородной Крови', 'Покров Затмения', 'Панцирь Судного Часа'],
  amulet:  ['Око Алой Бездны', 'Осколок Затмения', 'Сердце Первого Пепла'],
  ring:    ['Печать Алого Трона', 'Перстень Невозврата', 'Кольцо Раскола'],
  boots:   ['Поступь Затмения', 'След Багрового Пепла', 'Шаг Сквозь Кровь'],
};
// уникальные свойства легендарных предметов (у каждого своё название и шанс-триггер)
export const LEGEND_HOOKS = {
  coinrain: { name: 'Звон добычи', chance: 0.10, desc: '10% шанс при убийстве: ещё две порции золота.' },
  lifetap:  { name: 'Глоток убитого', chance: 1, desc: 'При каждом убийстве вы восстанавливаете 4% максимального здоровья.' },
};

export const SLOT_NAMES = {
  weapon:  ['Клинок', 'Тесак', 'Шип', 'Клык', 'Молот', 'Жало'],
  helmet:  ['Череп', 'Венец', 'Капюшон', 'Личина', 'Шлем'],
  armor:   ['Панцирь', 'Саван', 'Кольчуга', 'Кожа', 'Риза'],
  amulet:  ['Оберег', 'Кулон', 'Реликва', 'Глаз'],
  ring:    ['Кольцо', 'Перстень', 'Обет', 'Печать'],
  boots:   ['Сапоги', 'Поступь', 'Бродни', 'След'],
};

// аффиксы: [мин, макс] в % (кроме hpFlat — абсолют с ростом от зоны)
export const AFFIXES = {
  dmgPct:  { name: 'к урону клика и отряда',        min: 4,  max: 12, isPct: true },
  critCh:  { name: 'к шансу крита',  min: 1.5, max: 5, isPct: true },
  goldPct: { name: 'золота с убийств',    min: 4,  max: 15, isPct: true },
  xpPct:   { name: 'опыта с убийств',      min: 4,  max: 12, isPct: true },
  hpFlat:  { name: 'к максимуму здоровья',       min: 15, max: 40, isPct: false },
  haste:   { name: 'к скорости атаки отряда',        min: 2,  max: 7,  isPct: true },
};

// ---- формулы ----
export function monsterHP(zone, isBoss = false) {
  const hp = CONFIG.MONSTER_HP_BASE * Math.pow(CONFIG.MONSTER_HP_GROWTH, zone - 1);
  return isBoss ? hp * CONFIG.BOSS_HP_MULT : hp;
}
export function goldFor(hp) { return Math.ceil(hp / CONFIG.GOLD_DIV); }
export function xpFor(hp) { return Math.pow(hp, 0.52); }
export function xpNeed(level) { return CONFIG.XP_NEED_BASE * Math.pow(CONFIG.XP_NEED_GROWTH, level); }
export function soulsFor(bestZone) { return Math.floor(3 * Math.pow(bestZone / 10, 1.75)); }
