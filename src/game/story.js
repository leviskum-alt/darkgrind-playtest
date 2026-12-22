// ============================================================================
// СЮЖЕТ И СЕРАЯ МОРАЛЬ — «Дилеммы Бездны»
// 20 сюжетных событий (вехи: зоны, угасания, перерождения, Владыки)
// + 100 случайных дорожных дилемм — контент в story-events.js.
//
// Движок: нормализация компактной схемы, лотерея с затуханием повторов,
// оси характера, перманентные и «до угасания» эффекты, души, метки внешности.
// ============================================================================

import { PLOT_EVENTS, RANDOM_EVENTS } from './story-events.js';

export const STORY_ENABLED = true;

// Оси характера: каждая пара не «добро/зло», а перекос личности.
export const MORAL_AXES = ['cruelty', 'mercy', 'greed', 'devotion'];
export const MORAL_NAMES = { cruelty: 'Жестокость', mercy: 'Милосердие', greed: 'Жадность', devotion: 'Вера' };

// ---- нормализация компактной схемы story-events.js ----
const KEYMAP = { clk: 'clickMult', dps: 'dpsMult', gld: 'goldMult', xp: 'xpMult', hp: 'hpMaxPct', crit: 'critAdd', mana: 'manaMaxAdd' };
const MORALMAP = { cr: 'cruelty', me: 'mercy', gr: 'greed', de: 'devotion' };

function normMoral(m) {
  const out = {};
  for (const [k, v] of Object.entries(m || {})) out[MORALMAP[k] || k] = v;
  return out;
}
function normEffects(e) {
  return (e || []).map(([k, v, scope]) => ({ key: KEYMAP[k] || k, value: v, scope: scope === 'run' ? 'run' : 'perm' }));
}
function normEvent(ev) {
  return {
    id: ev.id, weight: ev.w ?? 5, minZone: ev.z ?? 1, minFaded: ev.f ?? 0,
    minRebirth: ev.r ?? 0, once: !!ev.o, moralReq: normMoral(ev.mm),
    title: ev.title, text: ev.text,
    choices: (ev.ch || []).map(c => ({
      text: c.t, moral: normMoral(c.m), effects: normEffects(c.e), marks: c.mk || [],
      req: c.req, spendSouls: c.ss, gainSouls: c.gs, special: c.sp,
    })),
  };
}

export const STORY_EVENTS = [...PLOT_EVENTS, ...RANDOM_EVENTS].map(normEvent);

// шанс события при смене зоны: ~1 дилемма на 10–15 минут боя
const STORY_CHANCE = 0.06;

// ---- лотерея события: с затуханием веса повторов (одно и то же не мельчит) ----
export function rollStoryEvent(s, rng = Math.random) {
  if (!STORY_ENABLED || STORY_EVENTS.length === 0) return null;
  const pool = [];
  const weights = [];
  for (const ev of STORY_EVENTS) {
    if (s.zone < (ev.minZone || 1)) continue;
    if ((s.lifetime.faded || 0) < (ev.minFaded || 0)) continue;
    if ((s.rebirths || 0) < (ev.minRebirth || 0)) continue;
    if (ev.once && (s.story.seen[ev.id] || 0) > 0) continue;
    let ok = true;
    for (const [axis, need] of Object.entries(ev.moralReq || {})) {
      if ((s.story.moral[axis] || 0) < need) { ok = false; break; }
    }
    if (!ok) continue;
    pool.push(ev);
    weights.push(ev.weight / (1 + (s.story.seen[ev.id] || 0))); // повторы реже
  }
  if (pool.length === 0) return null;
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

// вызывается при смене зоны; forced — для отладки/тестов
export function maybeStartStory(s, forced = false, rng = Math.random) {
  if (s.storyPause) return null;
  if (!forced && rng() > STORY_CHANCE) return null;
  return rollStoryEvent(s, rng);
}

// ---- применить выбор: оси, эффекты, метки, души, особые последствия ----
export function applyChoice(s, ev, choiceIdx) {
  const choice = ev.choices[choiceIdx];
  if (!choice) return null;
  // требование (например, души для долга Морну)
  if (choice.req && (s.souls || 0) < (choice.req.souls || 0)) return null;

  s.story.seen[ev.id] = (s.story.seen[ev.id] || 0) + 1;
  for (const [axis, delta] of Object.entries(choice.moral || {})) {
    s.story.moral[axis] = (s.story.moral[axis] || 0) + delta;
  }
  if (choice.spendSouls) s.souls = Math.max(0, (s.souls || 0) - choice.spendSouls);
  if (choice.gainSouls) s.souls = (s.souls || 0) + choice.gainSouls;
  for (const eff of choice.effects || []) {
    (eff.scope === 'run' ? s.story.runEffects : s.story.effects).push({ key: eff.key, value: eff.value });
  }
  for (const mark of choice.marks || []) {
    if (!s.story.marks.includes(mark)) s.story.marks.push(mark);
  }
  if (choice.special === 'give_weapon') s.equipment.weapon = null; // нищий король забрал меч
  // особый дар (из таблицы GRANTS или из контента)
  const grant = SPECIAL_GRANTS[ev.id] && SPECIAL_GRANTS[ev.id][choiceIdx];
  const special = (choice.special && SPECIALS[choice.special] ? choice.special : null) || grant;
  if (special && SPECIALS[special] && !s.story.specials.includes(special)) {
    s.story.specials.push(special);
    if (special === 'boss_execute') s.story.flags.oneShot = true;
  }
  return choice;
}

// ---- агрегатор эффектов выборов (перманентных и «до угасания») ----
// встроен в формулы: clickMult/dpsMult/goldMult/xpMult — множители,
// hpMaxPct/critAdd/manaMaxAdd — аддитивные
export function storyAgg(s) {
  const agg = { clickMult: 1, dpsMult: 1, goldMult: 1, xpMult: 1, hpMaxPct: 0, critAdd: 0, manaMaxAdd: 0 };
  const all = [...(s.story.effects || []), ...(s.story.runEffects || [])];
  for (const eff of all) {
    if (eff.key === 'hpMaxPct' || eff.key === 'critAdd' || eff.key === 'manaMaxAdd') agg[eff.key] += eff.value;
    else if (eff.key in agg) agg[eff.key] *= eff.value;
  }
  return agg;
}

// ---- подписи для UI ----
export const EFFECT_NAMES = {
  clickMult: 'урон кликов', dpsMult: 'урон отряда', goldMult: 'золото',
  xpMult: 'опыт', hpMaxPct: 'макс. HP', critAdd: 'крит', manaMaxAdd: 'макс. мана',
};
export function describeEffects(effects) {
  return (effects || []).map(e => {
    const name = EFFECT_NAMES[e.key] || e.key;
    if (e.key === 'hpMaxPct') return `${e.value >= 0 ? '+' : ''}${e.value}% макс. HP${e.scope === 'run' ? ' (до угасания)' : ''}`;
    if (e.key === 'critAdd') return `${e.value >= 0 ? '+' : ''}${e.value}% крита${e.scope === 'run' ? ' (до угасания)' : ''}`;
    if (e.key === 'manaMaxAdd') return `${e.value >= 0 ? '+' : ''}${e.value} маны${e.scope === 'run' ? ' (до угасания)' : ''}`;
    const pct = Math.round((e.value - 1) * 1000) / 10;
    return `${pct >= 0 ? '+' : ''}${pct}% ${name}${e.scope === 'run' ? ' (до угасания)' : ''}`;
  }).join(', ');
}

export function dominantAxis(s) {
  let best = null, bestVal = 0;
  for (const axis of MORAL_AXES) {
    const v = s.story.moral[axis] || 0;
    if (v > bestVal) { best = axis; bestVal = v; }
  }
  return best;
}

export const PATRON_FLAVOR = {
  cruelty: 'Владыки чуют кровь на твоих руках. Вальгарх доволен.',
  mercy: 'Даже Бездна отмечает твоё милосердие. Редкий вкус.',
  greed: 'Морн улыбается твоим рукам. Монеты отвечают взаимностью.',
  devotion: 'Иллид прислушивается к твоей вере. Шёпот стал тише.',
};

// ---- ОСОБЫЕ ДАРЫ: механики-«ломатели» вместо процентов ----
// Выдаются выборами (таблица GRANTS ниже + choice.sp в контенте),
// живут в s.story.specials навсегда; одноразовые за жизнь флаги — s.story.flags.
export const SPECIALS = {
  boss_execute: { name: 'Обет палача',      desc: 'Один босс за жизнь умрёт от одного удара' },
  kill_burst:   { name: 'Череда казней',    desc: 'Каждое 50-е убийство: следующий удар ×10' },
  crit_gold:    { name: 'Золотые криты',    desc: 'Убийство крит-кликом даёт ×3 золота' },
  free_rage:    { name: 'Второе дыхание',   desc: 'Раз за жизнь смерть обернётся Яростью ×4 и 50% HP' },
  greed_curse:  { name: 'Взвешенный кошель', desc: '+25% ко всему урону за порядок золота сверх 500 (до +200%); боссы бьют больнее на 50%' },
  dry_blood:    { name: 'Сухая кровь',      desc: '+15% урона кликов; вампиризм и регенерация талантов не работают' },
  raven_tax:    { name: 'Воронья доля',     desc: 'Дроп ×2; вороны забирают 10% золота' },
  shadow_drag:  { name: 'Тень тянет',       desc: '+20% урона отряда; тень царапает даже вне боя' },
  sin_counter:  { name: 'Счёт грехов',      desc: '+1% ко всему урону за каждый сделанный сюжетный выбор (навсегда)' },
  ash_trail:    { name: 'Пепельный след',   desc: '+0.5% урона за каждую зону, пройденную без смерти в этой жизни' },
  morn_coin:    { name: 'Монета Морна',     desc: '25% шанс: убитый босс приносит +1 душу' },
  first_crit:   { name: 'Зуб Бездны',       desc: 'Первый удар по каждому новому врагу — всегда крит' },
  mirror_thorns:{ name: 'Зеркальная броня', desc: '10% в секунду: входящий удар отражается ×5' },
  double_edged: { name: 'Обоюдный клинок',  desc: 'Криты ×1.5 сильнее, обычные удары −15%' },
  mana_bleed:   { name: 'Кровотечение маны', desc: '+30 макс. маны; каждый каст режет 2% HP' },
  gold_feast:   { name: 'Пир скупца',       desc: 'Раз в 5 минут золото с убийств ×10 на 30 с' },
  hollow_endure:{ name: 'Полое упорство',   desc: 'Пока HP ниже 25% — входящий урон −50%' },
  xp_debt:      { name: 'Долг знания',      desc: 'Опыт ×1.5; следующее Угасание принесёт вполовину душ' },
  necro_touch:  { name: 'Прикосновение некроманта', desc: 'Каждый 25-й враг встаёт скелетом на 60 с (даже не Некроманту)' },
  last_hour:    { name: 'Час ярости',       desc: 'Урон ×2, пока таймер босса ниже 10 с' },
};

// раздача даров: событие → { индекс выбора: id дара }
export const SPECIAL_GRANTS = {
  morn_debt: { 2: 'greed_curse' },
  valgarh_test: { 0: 'boss_execute' },
  illid_whisper: { 0: 'first_crit' },
  own_face: { 0: 'double_edged' },
  keeper: { 0: 'ash_trail' },
  elder_hollow: { 0: 'sin_counter' },
  swamp_sermon: { 0: 'dry_blood' },
  swamp_queen: { 1: 'hollow_endure' },
  dead_caravan: { 0: 'shadow_drag' },
  mound_voice: { 0: 'kill_burst' },
  cathedral_singer: { 0: 'mana_bleed' },
  silent_mother: { 1: 'necro_touch' },
  ash_champion: { 0: 'double_edged' },
  gate_keeper: { 1: 'xp_debt' },
  lords_choice: { 0: 'free_rage' },
  past_body: { 1: 'crit_gold' },
  fanatic_precursor: { 2: 'morn_coin' },
  god_trophy: { 0: 'mirror_thorns' },
  abyss_deal: { 0: 'boss_execute' },
  last_bonfire: { 0: 'last_hour' },
  // случайные — точечные дары за самые характерные выборы
  r_girl_crow: { 1: 'raven_tax' },
  r_deserter: { 2: 'dry_blood' },
  r_crow_eye: { 1: 'first_crit' },
  r_blood_well: { 0: 'greed_curse' },
  r_valgarh_raven: { 0: 'crit_gold' },
  r_archive_page: { 1: 'kill_burst' },
  r_ash_tongue: { 0: 'mana_bleed' },
  r_dead_god_tooth: { 0: 'boss_execute' },
  r_own_shadow: { 2: 'shadow_drag' },
  r_toll_bridge: { 1: 'ash_trail' },
  r_leech_mother: { 0: 'gold_feast' },
  r_nightmarket: { 1: 'free_rage' },
  r_meat_spit: { 2: 'dry_blood' },
  r_hollow_choir: { 2: 'morn_coin' },
  r_old_enemy: { 1: 'first_crit' },
};

export function hasSpecial(s, id) {
  return s.story.specials.includes(id);
}
