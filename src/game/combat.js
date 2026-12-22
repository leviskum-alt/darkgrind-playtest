// Бой: клики, авто-урон, зоны, боссы с таймером, смерть героя, дроп,
// способности, серии Убийцы, чип-урон по герою.
import { CONFIG, biomeFor, bossName, soulsFor, ABILITIES, monsterHP, xpNeed, ZONE_MODS, BOSS_MECHS, BOSS_MECHS_BY_ZONE, startZoneFor, LEGEND_HOOKS, lordForZone, midBossFor } from './constants.js';
import { maybeStartStory, hasSpecial } from './story.js';
import { newRun } from './state.js';
import { randInt, pick } from './format.js';
import {
  clickDamage, autoDps, critChance, critMult, CRIT_MULT, superCritChance, SUPER_CRIT_MULT,
  goldPerKill, xpPerKill, rollItem, rollRelic, sellPrice, meltValue,
  manaMax, manaPerClick, manaPerCrit, manaPerKill, manaRegen,
  abilityCost, abilityCd, crushPower, riftPower, karmaPower, buffDuration, heroMaxHp,
  patronAgg, brandAgg, deedsAgg, effectiveTalents, companionChoicesAgg, abilityBurst, skeletonCap, skeletonCount, skeletonDps, streakBreakSec, bossTimerBase, monsterDmgPerSec, equippedHooks, updateTrials, zoneModMult, zoneMod, rebirthSoulsMult, rebirthGiftAgg, killsPerZone, getDevPrefs,
} from './systems.js';

// Добавляет прочность к барьеру до capFrac * mxHp, никогда не срезая уже существующий более высокий барьер (например 65% от Щита мученика)
function addWard(s, mxHp, add, capFrac = 0.5) {
  if (!(add > 0) || !(mxHp > 0)) return;
  const cap = mxHp * capFrac;
  if ((s.ward || 0) >= cap) return;
  s.ward = Math.min(cap, (s.ward || 0) + add);
}

// события для UI: {t:'kill'|'gold'|'crit'|'lvl'|'zone'|'die'|'loot', ...}
export const events = [];

function isBossZone(zone) {
  return zone % CONFIG.BOSS_EVERY === 0;
}

export function startZone(s) {
  return startZoneFor(s.memorial.path);
}

// ---- навигация по зонам: назад — всегда, вперёд — до достигнутой в этой жизни;
// реванш идёт сразу к боссу/Стражу, от которого отступил или у которого погиб ----
export function goToZone(s, z, { revenge = false } = {}) {
  if (s.storyPause) return false;
  const floor = Math.min(s.zone || 1, s.runStartZone || startZone(s));
  if (z < floor) return false;
  if (!revenge && z === s.zone) return false;
  if (revenge && z === s.zone && s.monster && s.monster.boss) return false;
  if (z > (s.runMaxZone || s.zone) && z !== s.revengeZone) return false;
  // отступление от босса или Стража запоминает зону для быстрого реванша
  if (!revenge && z < s.zone && s.monster && s.monster.boss) s.revengeZone = s.zone;
  // вызов боссу/Стражу снимает замок фарма: иначе босс воскресал бы после смерти и зона не проходилась.
  // Замок можно снова закрыть уже в бою, если хочется фармить именно босса.
  if ((isBossZone(z) || revenge) && s.farmLocked) { s.farmLocked = false; events.push({ t: 'farmunlock', z }); }
  s.zone = z;
  const spawnGuard = revenge && !isBossZone(z);
  s.killsInZone = spawnGuard ? killsPerZone(s) : 0;
  // накопленный перелив/взрыв костей не переносится прыжком между зонами
  s.overkillPool = 0;
  s.boneNovaPool = 0;
  if (s.revengeZone && z > s.revengeZone) s.revengeZone = null; // ушёл дальше — месть остыла
  spawn(s, spawnGuard);
  events.push({ t: 'zone', z });
  return true;
}

export function toggleFarm(s) {
  s.farmLocked = !s.farmLocked;
}

// реванш: вернуться сразу к боссу или Стражу зоны (без повторной зачистки 10 мобов)
export function revengeBoss(s) {
  if (!s.revengeZone) return false;
  return goToZone(s, s.revengeZone, { revenge: true });
}

export function spawn(s, guard = false) {
  s.respawnT = 0;
  s.respawnGuard = false;
  const z = s.zone;
  guard = guard && !isBossZone(z);   // B1: Страж зоны — мини-босс в конце каждой не-Владычьей зоны
  const boss = isBossZone(z) || guard;
  const biome = biomeFor(z);
  const i = randInt(0, biome.mobs.length - 1);
  const lord = (boss && !guard) ? lordForZone(z) : null;   // C2: Владыка локации
  const mid = (boss && !guard && !lord) ? midBossFor(z) : null;   // предвестник середины локации
  const name = lord ? `${lord.name}, ${lord.title}` : mid ? `${mid.name}, ${mid.title}` : guard ? 'Страж: ' + bossName(biome.key) : (boss ? bossName(biome.key) : biome.mobs[i]);
  const zm = (s.zoneMods && s.zoneMods[z]) || null;
  const hp = monsterHP(z, boss) * (guard ? CONFIG.GUARD_HP_MULT : 1) * (boss && !guard && z % CONFIG.THRESHOLD_EVERY === 0 ? CONFIG.THRESHOLD_BOSS_MULT : 1) * (zm ? zm.hp : 1);
  // iconId — стабильный ключ; сам символ достаёт визуальный реестр (assets.js)
  const atkInterval = boss ? CONFIG.BOSS_ATK_SEC : CONFIG.MON_ATK_SEC;
  s.monster = { name, iconId: lord ? `lord.${lord.id}` : mid ? `${biome.key}.${mid.icon}` : `${biome.key}.${i}`, hp, maxHp: hp, boss, guard, lord: lord ? lord.id : null, touched: false, mechs: [], atkCd: atkInterval * 0.65, bleedStacks: 0, bleedT: 0, bleedDps: 0 };
  if (lord) { s.lords = s.lords || { met: [], slain: [] }; if (!s.lords.met.includes(lord.id)) s.lords.met.push(lord.id); }
  s.bossTimer = boss ? bossTimerBase(s) : 0;
  if (boss) {
    s.runTrials.bossSpawnAt = s.lifetime.playSec; // для «Палача»
    // именные механики: чем глубже — тем больше; первые боссы (до зоны 10) —
    // только «мягкие» механики, без щита и пиявок: первый босс не должен быть стеной
    const count = guard ? 1 : BOSS_MECHS_BY_ZONE(z);
    const pool = z < 10 ? ['window', 'rage'] : Object.keys(BOSS_MECHS).filter(k => !BOSS_MECHS[k].unique);
    while (s.monster.mechs.length < count && pool.length) {
      s.monster.mechs.push(pool.splice(randInt(0, pool.length - 1), 1)[0]);
    }
    if (lord) { s.monster.mechs.push(lord.uniq); s.monster.uq = { t: 0, n: 0, fired: [] }; }   // уникальная механика Владыки
    if (s.monster.mechs.includes('shield')) {
      s.monster.shieldMax = Math.floor(hp * 0.3);
      s.monster.shieldHp = s.monster.shieldMax;
    }
    if (s.monster.mechs.includes('leech')) s.monster.leechOn = true;
    if (s.monster.mechs.includes('window')) s.monster.weakCycle = 6;
  }
  // Отложенные таланты-проки при появлении нового врага (Кровавый захлёст / Взрыв костей)
  if ((s.overkillPool || 0) > 0 && s.monster && s.monster.hp > 0) {
    const okDmg = s.overkillPool;
    s.overkillPool = 0;
    events.push({ t: 'talproc', id: 'overkill', dmg: okDmg });
    damageMonster(s, okDmg, { ability: true, noOverkill: true });
  }
  if ((s.boneNovaPool || 0) > 0 && s.monster && s.monster.hp > 0) {
    const novaDmg = s.boneNovaPool;
    s.boneNovaPool = 0;
    events.push({ t: 'talproc', id: 'boneNova', dmg: novaDmg });
    damageMonster(s, novaDmg, { ability: true, noNova: true });
  }
}

export function ensureSpawn(s) {
  if (!s.monster && !(s.respawnT > 0)) spawn(s);
}

// ---- уровни героя ----
function gainXp(s, xp) {
  if (!isFinite(xp) || xp <= 0) return;
  s.hero.xp += xp;
  let leveled = 0;
  while (true) {
    const need = xpNeed(s.hero.level);
    if (!isFinite(need) || need <= 0 || !isFinite(s.hero.xp) || s.hero.xp < need) break;
    s.hero.xp -= need;
    s.hero.level++;
    s.hero.talentPoints++;
    leveled++;
  }
  if (!isFinite(s.hero.xp)) s.hero.xp = 0;
  if (leveled > 0) {
    if (s.hero.level > (s.lifetime.maxLevel || 1)) s.lifetime.maxLevel = s.hero.level; // деяние Владык
    events.push({ t: 'lvl', level: s.hero.level }); // цикл вылечит героя полностью
  }
}

// ---- смерть героя в бою ----
export function heroDie(s) {
  const devPr = getDevPrefs();
  if (devPr && devPr.devGodMode) {
    s.hero.hp = Math.max(1, heroMaxHp(s));
    return;
  }
  const diedToBoss = s.monster && s.monster.boss;
  // «Девять жизней»: раз за жизнь таланты позволяют выстоять (+4 с неуязвимости и запас таймера босса)
  const tal = effectiveTalents(s);
  if (tal.second && !s.runTrials.secondChanceUsed) {
    s.runTrials.secondChanceUsed = true;
    s.hero.hp = Math.max(1, heroMaxHp(s) * 0.45);
    s.buffs.breathT = Math.max(s.buffs.breathT || 0, 4);
    if (diedToBoss && s.bossTimer <= 0) s.bossTimer = 12;
    events.push({ t: 'secondchance' });
    return;
  }
  // Второе дыхание: раз за жизнь смерть обращается в Ярость
  if (hasSpecial(s, 'free_rage') && !(s.story.flags && s.story.flags.freeRageUsed)) {
    s.story.flags = s.story.flags || {};
    s.story.flags.freeRageUsed = true;
    s.hero.hp = Math.max(1, heroMaxHp(s) * 0.5);
    s.buffs.rageT = buffDuration(s, 10, patronAgg(s).rageDurAdd);
    if (diedToBoss && s.bossTimer <= 0) s.bossTimer = 10;
    events.push({ t: 'special', id: 'free_rage' });
    return;
  }
  // ---- награда за смерть: души в Мемориал ----
  // Смерть полностью начинает новую жизнь (newRun), поэтому награда считается честно от стартовой зоны
  // ЭТОЙ жизни (runStartZone). Утешительная 1 искра даётся только если игрок реально сражался
  // (убил хотя бы KILLS_PER_ZONE врагов или продвинулся вперёд) — защита от бесконечного суицид-фарма.
  const depth = Math.max(1, s.runMaxZone || s.zone);
  s.cycleBestZone = Math.max(s.cycleBestZone || 1, depth);
  const from = Math.max(1, s.runStartZone || startZone(s));
  const rawCurve = depth > from ? Math.max(0, soulsFor(depth) - soulsFor(from)) : 0;
  const curve = Math.floor(rawCurve * rebirthSoulsMult(s));
  const fought = depth > from || (s.killCount || 0) >= killsPerZone(s);
  const comfort = curve < 1;
  const gain = comfort ? (fought ? 1 : 0) : curve;
  if (gain > 0) s.souls += gain;
  const killer = s.monster ? { name: s.monster.name, boss: !!s.monster.boss, zone: s.zone } : null;
  s.lifetime.deaths++;
  riseAfterDeath(s);
  events.push({ t: 'die', souls: gain, comfort, progressed: Math.max(0, depth - from), depth, from, killer, deaths: s.lifetime.deaths, best: s.lifetime.bestZone });
}

// Ты пал, потратил души в Мемориале и нажал «Восстать»: новая жизнь начинается уже с купленными улучшениями —
// стартовая зона (путь) и здоровье пересчитываются, а deathPaid/deathMark/revengeZone сбрасываются чистой жизнью.
export function riseAfterDeath(s) {
  const paused = s.storyPause;
  newRun(s);
  s.storyPause = paused;
  s.hero.hp = heroMaxHp(s);
  s.hero.mana = 0;
  spawn(s);
}

// ---- убийство ----
function onKill(s, overkillDmg = 0, opts = {}) {
  const m = s.monster;
  const zoneAtKill = s.zone;
  s.lifetime.kills++;
  s.killCount++;

  const trueBoss = m.boss && !m.guard;   // Страж зоны не считается боссом для деяний, испытаний и наград за боссов
  const p = patronAgg(s);
  const dea = deedsAgg(s);
  const tal = effectiveTalents(s, p, dea);

  // Некромант: каждое 3-е убийство поднимает скелета (с «Быстрым призывом» — каждое 2-е; с «Бессмертным строем» — по 2 сразу)
  const skelEvery = tal.fastRaise ? 2 : CONFIG.SKEL_EVERY_KILLS;
  if (s.hero.classId === 'necromancer' && s.killCount % skelEvery === 0) {
    const cap = skeletonCap(s);
    const addN = Math.min(tal.necroDoubleRaise ? 2 : 1, Math.max(0, cap - (s.skeletons || 0)));
    if (addN > 0) {
      s.skeletons = (s.skeletons || 0) + addN;
      events.push({ t: 'skeleton', n: s.skeletons });
    }
  }

  // серия Убийцы: быстрое убийство растит её, долгий простой рвёт (с «Неугасимым танцем» — режется вдвое; с «Венцом Теней» — не рвётся)
  const now = s.lifetime.playSec;
  if (s.hero.classId === 'assassin') {
    const gap = now - (s.lastKillAt ?? -999);
    const keepShadowStreak = !!(tal.shadowStack && (s.buffs.shadowstepT || 0) > 0) || !!tal.assassinApex;
    if (!keepShadowStreak && gap > streakBreakSec(s)) {
      s.streak = tal.assassinKeepStreak ? Math.floor((s.streak || 0) / 2) : 0;
    }
    if (gap <= CONFIG.STREAK_FAST_SEC) s.streak++;
    s.lastKillAt = now;
  }

  const gold = Math.floor(goldPerKill(s) * (trueBoss ? p.bossGoldMult : 1)); // Дань Морна
  let totalGold = gold;
  { // B5: уникальные свойства легендарных предметов (не стакаются дублями, согласовано с buildPower)
    const uniqueHooks = new Set(equippedHooks(s));
    if (uniqueHooks.has('coinrain') && Math.random() < LEGEND_HOOKS.coinrain.chance) totalGold += gold * 2;
    if (uniqueHooks.has('lifetap')) {
      const mx = heroMaxHp(s);
      s.hero.hp = Math.min(mx, s.hero.hp + mx * 0.04);
    }
  }
  // Золотые криты: последний удар был крит-кликом
  if (hasSpecial(s, 'crit_gold') && s._lastHitCrit) totalGold += Math.floor(gold * 2); // всего ×3
  s.gold += totalGold;
  // Фанатик «Незримая десятина»: 15% добытого золота дублируется в жертву Алтарю
  if (tal.autoTithe && s.hero.classId === 'fanatic' && totalGold > 0) {
    s.sacrifice = (s.sacrifice || 0) + Math.max(1, Math.floor(totalGold * 0.15));
  }
  if (m.lord) { // C2: Владыка пал — первый раз награда душами
    const L = s.lords; const first = !L.slain.includes(m.lord);
    if (first) { L.slain.push(m.lord); s.souls += CONFIG.LORD_FIRST_SOULS; }
    events.push({ t: 'lordslain', id: m.lord, first });
  }
  s.lifetime.goldEarned += totalGold;
  if (s.gold > (s.lifetime.maxGold || 0)) s.lifetime.maxGold = s.gold; // деяние «Лихва»
  events.push({ t: 'gold', n: totalGold });

  // таланты-состояния: вампиризм (+ Кровавый сосуд), Костяной барьер, мана за убийство, Колесо отката, Сталь
  const mxHp = (tal.vamp || tal.ward || tal.overhealWard) ? heroMaxHp(s) : 0;
  if (tal.vamp && !hasSpecial(s, 'dry_blood')) {
    const heal = mxHp * tal.vamp / 100;
    const room = Math.max(0, mxHp - s.hero.hp);
    const over = Math.max(0, heal - room);
    s.hero.hp = Math.min(mxHp, s.hero.hp + heal);
    if (tal.overhealWard && over > 0) addWard(s, mxHp, over, 0.5);
  }
  if (tal.ward > 0) {
    addWard(s, mxHp, mxHp * (tal.ward / 100), 0.5);
  }
  if (tal.mk) s.hero.mana = Math.min(manaMax(s), (s.hero.mana || 0) + tal.mk);
  if (tal.critCdr) {
    for (const k of Object.keys(s.abilities)) {
      if (k !== 'breath' && s.abilities[k] > 0) s.abilities[k] = Math.max(0, s.abilities[k] - 0.6);
    }
  }
  if (tal.necroApex && s.hero.classId === 'necromancer' && (s.abilities.rise || 0) > 0) {
    s.abilities.rise = Math.max(0, s.abilities.rise - 0.4);
  }
  if (tal.goldCrit && m.boss) {
    const steelGain = Math.ceil((m.guard ? 3 : 6) * rebirthGiftAgg(s).steelMult);
    s.steel = (s.steel || 0) + steelGain;
    events.push({ t: 'talproc', id: 'steel', val: steelGain });
  }
  if (tal.greedPower && s.killCount % 10 === 0) {
    const steelGain = Math.max(1, Math.round(1 * rebirthGiftAgg(s).steelMult));
    s.steel = (s.steel || 0) + steelGain;
    events.push({ t: 'talproc', id: 'steel', val: steelGain });
  }
  // «Кровавый захлёст»: перелив избыточного урона на следующего врага
  if (tal.overkill > 0 && overkillDmg > 0 && !opts.noOverkill) {
    s.overkillPool = Math.max(s.overkillPool || 0, overkillDmg * Math.min(1, tal.overkill / 100));
  }
  // Некромант «Взрыв костей»: залп армии скелетов по следующему врагу
  if (tal.boneNova && s.hero.classId === 'necromancer' && skeletonCount(s) > 0 && !opts.noNova) {
    s.boneNovaPool = Math.max(s.boneNovaPool || 0, skeletonDps(s) * 1.5);
  }

  // Череда казней: каждое 50-е убийство заряжает удар ×10
  if (hasSpecial(s, 'kill_burst') && s.killCount % 50 === 0) s.story.flags.burstNext = true;
  // Прикосновение некроманта: каждый 25-й враг встаёт на 60 с
  if (hasSpecial(s, 'necro_touch') && s.killCount % 25 === 0) {
    if (!s.tempSkels) s.tempSkels = [];
    s.tempSkels.push({ ttl: 60 });
    events.push({ t: 'special', id: 'necro_touch' });
  }
  s._lastHitCrit = false;

  gainXp(s, xpPerKill(s));

  // Монета Морна: босс может принести душу
  if (trueBoss && hasSpecial(s, 'morn_coin') && Math.random() < 0.25) {
    s.souls += 1;
    events.push({ t: 'special', id: 'morn_coin' });
  }

  // дроп
  if (m.boss) {
    if (trueBoss) {   // деяния и испытания считают только настоящих боссов (не Стражей)
      s.lifetime.bossKills++;
      s.runTrials.runBossKills++;
      // «Палач»: серия быстрых убийств боссов
      const killTime = s.lifetime.playSec - s.runTrials.bossSpawnAt;
      s.runTrials.fastStreak = killTime <= 10 ? s.runTrials.fastStreak + 1 : 0;
    }

    if (!m.guard || Math.random() < CONFIG.GUARD_DROP_CHANCE) {
      const item = rollItem(s, s.zone, null);
      if (addItem(s, item)) events.push({ t: 'loot', item });
    }
    // реликвия с боссов каждых 25 зон (один раз за зону в текущей жизни — защита от фарма замком)
    if (trueBoss && zoneAtKill % 25 === 0) {
      if (!Array.isArray(s.claimedRelicZones)) s.claimedRelicZones = [];
      if (!s.claimedRelicZones.includes(zoneAtKill)) {
        s.claimedRelicZones.push(zoneAtKill);
        const relic = rollRelic(s, zoneAtKill);
        addItem(s, relic);
        events.push({ t: 'relic', item: relic });
      }
    }
  } else if (Math.random() < CONFIG.DROP_CHANCE_NORMAL * p.dropMult * dea.dropMult * (1 + (tal.drop || 0) / 100) * (hasSpecial(s, 'raven_tax') ? 2 : 1) * zoneModMult(s, 'drop') * companionChoicesAgg(s).drop) { // + Воронья доля + модификатор зоны + вехи
    const item = rollItem(s, s.zone, null);
    if (addItem(s, item)) events.push({ t: 'loot', item });   // раньше обычный дроп приходил молча — теперь UI его показывает
  }

  events.push({ t: 'kill', lord: m.lord || null, boss: m.boss, name: m.name });

  // продвижение по зоне (или стояние на месте — ферма)
  s.killsInZone++;
  if (m.boss && s.revengeZone === zoneAtKill) s.revengeZone = null; // месть свершена

  const kpz = killsPerZone(s);
  // проклятая зона зачищена — награда (kpz убийств или босс)
  const zm = s.zoneMods[zoneAtKill];
  if (zm && zm.cursed && !zm.rewarded && (m.boss || s.killsInZone >= kpz)) {
    zm.rewarded = true;
    if (zm.cursed === 'souls') { s.souls += 3; events.push({ t: 'cursereward', kind: 'souls' }); }
    else { const relic = rollRelic(s, zoneAtKill); addItem(s, relic); events.push({ t: 'cursereward', kind: 'relic', item: relic }); }
  }

  const queueNext = (delay, guard = false) => {
    s.monster = null;
    s.respawnGuard = guard;
    s.respawnT = delay;
  };

  const RESPAWN_DELAY = 0.95;

  if (!m.boss && s.killsInZone < kpz) {
    queueNext(RESPAWN_DELAY); // следующий в этой же зоне (прогресс внутри зоны идёт и с замком)
    return;
  }
  if (s.farmLocked) {
    if (!isBossZone(zoneAtKill)) s.killsInZone = kpz;
    queueNext(RESPAWN_DELAY); // замок: держим текущую зону, не пускаем к Стражу/боссу и дальше
    return;
  }
  if (!m.boss && !isBossZone(zoneAtKill)) {
    queueNext(RESPAWN_DELAY, true); // B1: 10 убийств → Страж зоны
    return;
  }
  // зона пройдена: перекрёсток или прямой переход
  if (queueCrossroad(s)) {
    s.monster = null;
    s.respawnT = 0;
    return;
  }
  s.zone++;
  s.killsInZone = 0;
  if (s.runTrials) s.runTrials.zonesClean = (s.runTrials.zonesClean || 0) + 1; // Пепельный след
  if (s.zone > (s.runMaxZone || s.zone)) s.runMaxZone = s.zone;
  if (s.zone > (s.cycleBestZone || 1)) s.cycleBestZone = s.zone;
  if (s.zone > s.lifetime.bestZone) s.lifetime.bestZone = s.zone;
  events.push({ t: 'zone', z: s.zone });
  queueNext(RESPAWN_DELAY);

  // редкая дилемма Бездны (пауза боя — решать надо спокойно)
  const story = maybeStartStory(s);
  if (story) {
    s.storyPause = true;
    events.push({ t: 'story', ev: story });
  }
}

function addItem(s, item) {
  if (item.rarity === 'legendary' || item.rarity === 'mythic' || item.rarity === 'mythic_plus') {
    s.lifetime.legs = (s.lifetime.legs || 0) + 1; // деяние «Око Маммона»
  }
  const mode = item.rarity !== 'relic' && s.lootAuto && s.lootAuto[item.rarity];
  if (mode === 'sell') {
    const gold = sellPrice(item);
    s.gold += gold;
    s.lifetime.goldEarned += gold;
    if (s.gold > (s.lifetime.maxGold || 0)) s.lifetime.maxGold = s.gold;
    s.lifetime.sold = (s.lifetime.sold || 0) + 1;
    events.push({ t: 'autoloot', mode: 'sell', item, val: gold });
    return false;
  }
  if (mode === 'melt') {
    const steel = meltValue(item, s);
    s.steel = (s.steel || 0) + steel;
    s.lifetime.sold = (s.lifetime.sold || 0) + 1;
    events.push({ t: 'autoloot', mode: 'melt', item, val: steel });
    return false;
  }
  s.inventory.push(item);
  while (s.inventory.length > CONFIG.INV_CAP) {
    // при переполнении продаём самый старый НЕ-реликвийный предмет; реликвия —
    // лишь когда в сумке одни реликвии. Иначе боссовый дроп молча шёл в золото.
    let idx = s.inventory.findIndex(it => it.rarity !== 'relic');
    if (idx < 0) idx = 0;
    const old = s.inventory.splice(idx, 1)[0];
    const gold = sellPrice(old);
    s.gold += gold;
    s.lifetime.goldEarned += gold;
    if (s.gold > (s.lifetime.maxGold || 0)) s.lifetime.maxGold = s.gold;
    s.lifetime.sold = (s.lifetime.sold || 0) + 1;
    events.push({ t: 'autosell', item: old, gold });
  }
  return true;
}

// ---- C2: уникальные механики Владык ----
function lordThresholds(s, m) {
  const f = m.hp / m.maxHp, uq = m.uq;
  if (m.mechs.includes('oath')) {
    for (const th of [0.66, 0.33]) {
      if (f <= th && !uq.fired.includes(th)) {
        uq.fired.push(th);
        m.shieldMax = Math.floor(m.maxHp * 0.12); m.shieldHp = m.shieldMax;
        events.push({ t: 'lordoath' });
        break; // не перезаписываем второй щит в том же ударе
      }
    }
  }
  if (m.mechs.includes('door')) {
    for (const th of [0.75, 0.5, 0.25]) {
      if (f <= th && !uq.fired.includes(th)) {
        uq.fired.push(th);
        uq.immuneT = 2.5;
        events.push({ t: 'lorddoor' });
        break; // одна фаза неуязвимости за удар
      }
    }
  }
}
function lordTick(s, m, dt) {
  const uq = m.uq; uq.t += dt;
  if (m.mechs.includes('noose')) {
    if ((uq.nooseT || 0) > 0) uq.nooseT -= dt;
    else { uq.nooseCd = (uq.nooseCd ?? 12) - dt; if (uq.nooseCd <= 0) { uq.nooseT = 4; uq.nooseCd = 12; events.push({ t: 'lordnoose' }); } }
  }
  if (m.mechs.includes('mire')) {
    if (uq.mireCast > 0) {
      uq.mireCast -= dt;
      if (uq.mireCast <= 0) { m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.06); events.push({ t: 'lordmire', broken: false }); }
    } else { uq.mireCd = (uq.mireCd ?? 10) - dt; if (uq.mireCd <= 0) { uq.mireCast = 1.5; uq.mireCd = 10; uq.mireBroken = false; } }
  }
  if (m.mechs.includes('silence')) {
    if ((uq.silenceT || 0) > 0) uq.silenceT -= dt;
    else { uq.silenceCd = (uq.silenceCd ?? 0) - dt; if (uq.silenceCd <= 0) { uq.silenceT = uq.n === 0 ? 6 : 3; uq.n++; uq.silenceCd = 15; events.push({ t: 'lordsilence' }); } }
  }
  if (m.mechs.includes('ember')) {
    uq.emberCd = (uq.emberCd ?? 10) - dt;
    if (uq.emberCd <= 0) { uq.emberCd = 10; uq.emberMult = (uq.emberMult || 1) + 0.15; }
  }
  if (m.mechs.includes('door') && (uq.immuneT || 0) > 0) uq.immuneT -= dt;
  if (m.mechs.includes('void')) uq.stacks = Math.min(30, (uq.stacks || 0) + dt);
}

// ---- урон ----
// opts: { crit, ability, click, shieldMult, noOverkill, noNova } — возвращает фактически нанесённый урон
function damageMonster(s, dmg, opts = {}) {
  const m = s.monster;
  if (!m || m.hp <= 0) return 0;
  const p = patronAgg(s);
  const dea = deedsAgg(s);
  const tal = effectiveTalents(s, p, dea);
  const flags = s.story.flags || {};

  // C2: механики Владык — неуязвимость проверяем ДО траты одноразовых даров (burstNext / oneShot)
  if (m.uq && (m.uq.immuneT || 0) > 0) { events.push({ t: 'lordimmune' }); return 0; }

  // Череда казней: накопленный ×10 удар
  if (flags.burstNext) {
    dmg *= 10;
    flags.burstNext = false;
    events.push({ t: 'special', id: 'kill_burst' });
  }
  // Час ярости: урон ×2, пока таймер босса на исходе
  if (m.boss && s.bossTimer > 0 && s.bossTimer < 10 && hasSpecial(s, 'last_hour')) dmg *= 2;
  // Обет палача: один настоящий босс за жизнь умирает с удара (щиты не спасут)
  if (m.boss && !m.guard && flags.oneShot && dmg > 0) {
    flags.oneShot = false;
    if (m.shieldHp > 0) {
      m.shieldHp = 0;
      events.push({ t: 'bossshield' });
    }
    dmg = m.hp + 1;
    events.push({ t: 'special', id: 'boss_execute' });
  }
  // C2: механики Владык, влияющие на входящий урон
  if (m.uq) {
    if (opts.click) {
      if (m.mechs.includes('noose') && (m.uq.nooseT || 0) > 0) dmg *= 0.5;                      // Петля
      if (m.mechs.includes('void')) { dmg *= 1 - 0.01 * (m.uq.stacks || 0); if (opts.crit) m.uq.stacks = 0; } // Пустота
    }
    if (opts.crit && m.uq.mireCast > 0) { m.uq.mireCast = 0; m.uq.mireBroken = true; events.push({ t: 'lordmire', broken: true }); } // Трясина сбита
  }
  // окно слабости: урон ×3; метка «Раскола реальности» Еретика: +40%
  if ((m.weakT || 0) > 0) dmg *= 3;
  if ((m.riftMarkT || 0) > 0) dmg *= 1.4;

  // множители по состоянию HP и по боссам действуют и на щит босса, и на его HP
  const hpFrac = m.hp / m.maxHp;
  const exeThresh = tal.bossAmbush ? 0.40 : 0.25;
  if (hpFrac >= 0.9) dmg *= 1 + (tal.first || 0) / 100;         // «Первый удар»
  if (hpFrac <= exeThresh) dmg *= 1 + (tal.exe || 0) / 100;     // «Казнь» (40% с Меткой Казни)
  const bossMult = p.bossDmgMult * dea.bossDmgMult * (1 + (tal.boss || 0) / 100);
  if (m.boss) {
    dmg *= bossMult;
    if (tal.bossShred) {
      const lostSteps = Math.max(0, Math.floor((1 - hpFrac) * 10));
      dmg *= 1 + lostSteps * 0.06;
    }
    if (tal.necroBossBane && skeletonCount(s) > 0) {
      dmg *= 1 + skeletonCount(s) * 0.03;
    }
  }

  let dealt = 0;
  // щит: криты и способности пробивают, прочее — комом (+ Костолом, Приговор Титану, Карающий свет)
  if (m.shieldHp > 0) {
    const pierce = opts.crit || opts.ability;
    const shMult = (1 + (tal.shieldDmg || 0) / 100) * (tal.bossShred ? 2 : 1) * (opts.shieldMult || 1);
    const toShield = dmg * (pierce ? 3 : 0.2) * shMult;
    if (toShield >= m.shieldHp) {
      const oldShield = m.shieldHp;
      m.shieldHp = 0;
      events.push({ t: 'bossshield' });
      // остаток удара после пролома щита переносится в HP босса, а не сгорает впустую
      const remFrac = toShield > 0 ? Math.max(0, 1 - oldShield / toShield) : 0;
      const hpPart = dmg * remFrac;
      m.hp -= hpPart;
      dealt = oldShield + hpPart;
    } else {
      m.shieldHp -= toShield;
      dealt = toShield;
    }
  } else {
    m.hp -= dmg;
    dealt = dmg;
  }
  // крит отгоняет пиявок босса
  if (opts.crit && m.leechOn) { m.leechOn = false; m.leechStunT = 3; }
  m.touched = true;
  if (m.uq && m.hp > 0) lordThresholds(s, m);
  if (m.hp <= 0) {
    const overkill = Math.max(0, -m.hp);
    onKill(s, overkill, opts);
  }
  return dealt;
}

export function clickAttack(s) {
  if (!s.monster || s.storyPause) return null; // мир замер (перекрёсток/дилемма/веха): удары не наносятся и серия не копится
  s.lifetime.clicks = (s.lifetime.clicks || 0) + 1;
  s.talClicks = (s.talClicks || 0) + 1;
  s.runTrials.pacifistOk = false; // «Клятва ненасилия» нарушена
  const tal = effectiveTalents(s);
  // «Шаг призрака» (Убийца): во время Шага сквозь тень каждый 3-й клик добавляет +1 к серии
  if (tal.shadowStack && s.hero.classId === 'assassin' && (s.buffs.shadowstepT || 0) > 0 && s.talClicks % 3 === 0) {
    s.streak = (s.streak || 0) + 1;
    s.lastKillAt = s.lifetime.playSec;
  }
  // Зуб Бездны (первый удар — крит), «Пятый удар» и «Метка Казни» (первый удар по боссу — супер-крит!)
  const firstCrit = hasSpecial(s, 'first_crit') && !s.monster.touched;
  const bossAmbushHit = !!(tal.bossAmbush && s.monster.boss && !s.monster.touched);
  const fifth = !!(tal.everyNcrit && s.talClicks % 5 === 0);
  const natCrit = firstCrit || Math.random() < critChance(s);
  const isCrit = natCrit || fifth || bossAmbushHit;
  // супер-крит: шанс крита выше 100% — избыток даёт шанс усилить крит ещё вдвое
  const isSuper = isCrit && (bossAmbushHit || (fifth && natCrit) || Math.random() < superCritChance(s));
  const baseClk = clickDamage(s);
  let dmg = baseClk * (isCrit ? critMult(s) * (isSuper ? SUPER_CRIT_MULT : 1) : 1);
  // клики питают ману (+ таланты «мана за крит»)
  const gain = manaPerClick(s) + (isCrit ? manaPerCrit(s) : 0);
  s.hero.mana = Math.min(manaMax(s), (s.hero.mana || 0) + gain);
  if (isCrit) s.lifetime.crits = (s.lifetime.crits || 0) + 1;
  if (isSuper) s.lifetime.superCrits = (s.lifetime.superCrits || 0) + 1;
  // Рыцарь «Кровавый шквал»: крит под Кровавым обетом лечит 1.5% HP (до 48%, чтобы не выключать Отчаяние/<50%) и продлевает Обет на 0.4 с
  if (isCrit && tal.knightLifestealCrit && (s.buffs.bloodoathT || 0) > 0) {
    s.buffs.bloodoathT += 0.4;
    if (!hasSpecial(s, 'dry_blood')) {
      const mx = heroMaxHp(s);
      const cap = mx * 0.48;
      if (s.hero.hp < cap) s.hero.hp = Math.min(cap, s.hero.hp + mx * 0.015);
      else if (tal.oathWard || tal.overhealWard) addWard(s, mx, mx * 0.015, tal.oathWard ? 0.65 : 0.5);
    }
  }
  // «Колесо отката»: каждый крит-клик ускоряет откаты умений (кроме неуязвимости «Последний вздох») на 0.4 с
  if (isCrit && tal.critCdr) {
    for (const k of Object.keys(s.abilities)) {
      if (k !== 'breath' && s.abilities[k] > 0) s.abilities[k] = Math.max(0, s.abilities[k] - 0.4);
    }
  }
  // «Золотой пепел»: криты с шансом 20% выбивают монеты прямо на ударе
  if (isCrit && tal.goldCrit && Math.random() < 0.20) {
    const g = Math.max(1, Math.floor(goldPerKill(s) * 0.25));
    s.gold += g;
    s.lifetime.goldEarned += g;
    if (s.gold > (s.lifetime.maxGold || 0)) s.lifetime.maxGold = s.gold;
    if (tal.autoTithe && s.hero.classId === 'fanatic') s.sacrifice = (s.sacrifice || 0) + Math.max(1, Math.floor(g * 0.15));
    events.push({ t: 'talproc', id: 'goldCrit', val: g });
  }
  s._lastHitCrit = isCrit;
  const immune = !!(s.monster.uq && (s.monster.uq.immuneT || 0) > 0);
  // «Глубокая жила» + «Разрыв артерии» + «Печать Алой Бездны»
  let bleedPopDmg = 0;
  if (isSuper && tal.bloodApex) dmg *= 1.6;
  if (isSuper && tal.assassinApex && s.hero.classId === 'assassin') {
    s.superCritCount = (s.superCritCount || 0) + 1;
    if (s.superCritCount % 3 === 0) dmg *= 2;
  }
  if (tal.knightApex && s.hero.classId === 'knight' && !immune && !hasSpecial(s, 'dry_blood')) {
    const mx = heroMaxHp(s);
    const cap = mx * 0.39; // лечит до 39% HP, удерживая Рыцаря живым внутри собственного порога <40%
    if (mx > 0 && s.hero.hp < cap) s.hero.hp = Math.min(cap, s.hero.hp + mx * 0.025);
  }
  if (isCrit && tal.bleed > 0 && !immune) {
    const wasMax = (s.monster.bleedStacks || 0) >= 5;
    s.monster.bleedStacks = Math.min(5, (s.monster.bleedStacks || 0) + 1);
    s.monster.bleedT = 4;
    s.monster.bleedDps = baseClk * (tal.bleed / 100) * s.monster.bleedStacks;
    if (tal.bleedDetonate && wasMax && (s.monster.bleedPopCd || 0) <= 0) {
      bleedPopDmg = s.monster.bleedDps * 6;
      s.monster.bleedPopCd = 2;
    }
  }
  if (isSuper && tal.bloodApex && !immune && (s.monster.bleedDps || 0) > 0) {
    bleedPopDmg += s.monster.bleedDps * 4;
  }
  const target = s.monster;
  // «Метка Казни»: засада по боссу дополнительно снимает 10% его щита или HP (8% у Владыки)
  if (bossAmbushHit && !immune && target && target.hp > 0) {
    const frac = target.lord ? 0.08 : 0.10;
    if (target.shieldHp > 0) target.shieldHp = Math.max(0, target.shieldHp - target.shieldMax * frac);
    else target.hp = Math.max(1, target.hp - target.maxHp * frac);
    events.push({ t: 'talproc', id: 'ambush' });
  }
  const hitEvt = !immune ? { t: 'hit', dmg, crit: isCrit, superCrit: isSuper } : null;
  if (hitEvt) events.push(hitEvt);
  const dealt = damageMonster(s, dmg, { crit: isCrit, click: true });
  if (hitEvt && dealt > 0) hitEvt.dmg = dealt;
  // «Разрыв артерии»: мгновенный взрыв кровотечения
  if (bleedPopDmg > 0 && s.monster === target && target.hp > 0 && !immune) {
    const bpEvt = { t: 'talproc', id: 'bleedPop', dmg: bleedPopDmg };
    events.push(bpEvt);
    const bpDealt = damageMonster(s, bleedPopDmg, { crit: true, click: false });
    if (bpDealt > 0) bpEvt.dmg = bpDealt;
  }
  // «Двойной разруб»: 35% шанс нанести эхо-удар (60% урона) при крите
  if (isCrit && tal.doubleStrike && s.monster === target && target.hp > 0 && !immune && Math.random() < 0.35) {
    const echoDmg = dmg * 0.6;
    const ecEvt = { t: 'talproc', id: 'echo', dmg: echoDmg };
    events.push(ecEvt);
    const ecDealt = damageMonster(s, echoDmg, { crit: true, click: false });
    if (ecDealt > 0) ecEvt.dmg = ecDealt;
  }
  // Убийца «Приговор из тени»: 25% шанс при крите по боссу на +2 серии и +4× клика
  if (isCrit && tal.assassinBossLethal && s.hero.classId === 'assassin' && s.monster === target && target.boss && target.hp > 0 && !immune && Math.random() < 0.25) {
    s.streak = (s.streak || 0) + 2;
    s.lastKillAt = s.lifetime.playSec;
    const shDmg = baseClk * 4;
    const shEvt = { t: 'talproc', id: 'shadowExec', dmg: shDmg };
    events.push(shEvt);
    const shDealt = damageMonster(s, shDmg, { crit: true, click: false });
    if (shDealt > 0) shEvt.dmg = shDealt;
  }
  // «Фантомный клинок» (Убийца): супер-крит наносит теневой удар (50%) и продлевает Шаг сквозь тень
  if (isSuper && tal.superPhantom && s.hero.classId === 'assassin') {
    if ((s.buffs.shadowstepT || 0) > 0) s.buffs.shadowstepT += 0.5;
    if (s.monster === target && target.hp > 0 && !immune) {
      const phDmg = dmg * 0.5;
      const phEvt = { t: 'talproc', id: 'phantom', dmg: phDmg };
      events.push(phEvt);
      const phDealt = damageMonster(s, phDmg, { crit: true, click: false });
      if (phDealt > 0) phEvt.dmg = phDealt;
    }
  }
  s._lastHitCrit = false; // обычные добивания без крита
  return { dmg: dealt, isCrit, isSuper };
}

// ---- способности ----
export function useAbility(s, id) {
  if (s.storyPause) return false;                           // на паузе способности недоступны
  if (s.monster && s.monster.uq && (s.monster.uq.silenceT || 0) > 0) return false; // Немота Мирны
  const ab = ABILITIES.find(a => a.id === id);
  if (!ab || !s.hero.classId) return false;                 // способности открывает Пут
  if (ab.classReq && s.hero.classId !== ab.classReq) return false; // умение чужого Пути
  if (ab.lvlReq && (s.hero.level || 1) < ab.lvlReq) return false;  // базовые умения открываются по уровню
  const devPr = getDevPrefs();
  const noCd = !!(devPr && devPr.devNoCd);
  const godMode = !!(devPr && devPr.devGodMode);
  const infMana = !!(devPr && devPr.devInfMana);
  if (!noCd && (s.abilities[id] || 0) > 0) return false;    // перезарядка
  if ((id === 'crush' || id === 'karma' || id === 'rift') && !s.monster) return false;
  const cost = abilityCost(s, ab);
  if (!infMana && (s.hero.mana || 0) < cost) return false;  // не хватает маны

  const p = patronAgg(s);
  const tal = effectiveTalents(s, p);
  // Сила способностей, клика и отряда читаются ДО списания маны, чтобы «Перелив пустоты» (мана ≥ 80%)
  // и «Вихрь бездны» (урон от текущей маны) честно работали на сам каст
  const castClk = (id === 'rift' || id === 'crush' || id === 'karma') ? clickDamage(s) : 0;
  const castDps = id === 'karma' ? autoDps(s) : 0;
  const castAbPower = id === 'rift' ? riftPower(s) : id === 'crush' ? crushPower(s) : id === 'karma' ? karmaPower(s) : 0;
  const castBurst = id === 'rift' ? abilityBurst(s, CONFIG.RIFT_BURST_SEC) : id === 'crush' ? abilityBurst(s, CONFIG.CRUSH_BURST_SEC) : 0;

  if (infMana) s.hero.mana = manaMax(s);
  else s.hero.mana -= cost;
  // Кровотечение маны: каждый каст режет HP
  if (!godMode && hasSpecial(s, 'mana_bleed')) {
    const maxHp = heroMaxHp(s);
    const bleed = maxHp * 0.02;
    s.hero.hp -= bleed;
    events.push({ t: 'herohit', dmg: bleed, frac: 0.02, boss: false, source: 'bleed' });
  }
  s.lifetime.manaSpent = (s.lifetime.manaSpent || 0) + cost;
  s.lifetime.casts = (s.lifetime.casts || 0) + 1;
  // Эхо Иллида: шанс не уйти в перезарядку
  s.abilities[id] = (noCd || Math.random() < p.echoChance) ? 0 : abilityCd(s, ab);

  // «Пыл заклинаний»: применение любой способности даёт на 8 с +80% урона отряда и +25% шанса крита
  if (tal.castFrenzy) s.buffs.castFrenzyT = buffDuration(s, 8, 0);
  // «Печать Пепла»: каждое применение умения даёт стак «Пепельный вихрь» на 12 с (+25% урона, до 3 стаков)
  if (tal.ashApex) {
    s.ashVortexStacks = Math.min(3, ((s.buffs.ashVortexT || 0) > 0 ? (s.ashVortexStacks || 0) : 0) + 1);
    s.buffs.ashVortexT = buffDuration(s, 12, 0);
  }

  const spellStrike = (rawDmg, allowEcho = false, extraOpts = {}) => {
    const isSpellCrit = !!(tal.spellCrit && Math.random() < critChance(s));
    const finalDmg = rawDmg * (isSpellCrit ? critMult(s) : 1);
    const target = s.monster;
    const immune = !!(target && target.uq && (target.uq.immuneT || 0) > 0);
    const hitEvt = !immune ? { t: 'hit', dmg: finalDmg, crit: isSpellCrit, ability: true } : null;
    if (hitEvt) events.push(hitEvt);
    const dealt = damageMonster(s, finalDmg, { ability: true, crit: isSpellCrit, ...extraOpts });
    if (hitEvt && dealt > 0) hitEvt.dmg = dealt;
    if (allowEcho && tal.spellEcho && s.monster === target && target && target.hp > 0 && !immune && Math.random() < 0.35) {
      const echoEvt = { t: 'talproc', id: 'spellEcho', dmg: finalDmg };
      events.push(echoEvt);
      const eDealt = damageMonster(s, finalDmg, { ability: true, crit: isSpellCrit, ...extraOpts });
      if (eDealt > 0) echoEvt.dmg = eDealt;
    }
  };

  if (id === 'rage') s.buffs.rageT = buffDuration(s, 10, p.rageDurAdd);
  else if (id === 'greed') s.buffs.greedT = buffDuration(s, 30, p.greedDurAdd);
  else if (id === 'rise') {
    s.buffs.riseT = buffDuration(s, 30 + (tal.riseDur || 0), 0);
    if (tal.fastRaise && s.hero.classId === 'necromancer') {
      const cap = skeletonCap(s);
      const added = Math.min(3, Math.max(0, cap - (s.skeletons || 0)));
      if (added > 0) {
        s.skeletons = (s.skeletons || 0) + added;
        events.push({ t: 'skeleton', n: s.skeletons });
      }
    }
  } else if (id === 'bloodoath') {
    const burnFrac = tal.knightApexKs ? 0.2 : 0.4;
    const drain = Math.max(0, Math.min((s.hero.hp || 1) - 1, (s.hero.hp || 0) * burnFrac));
    s.hero.hp = Math.max(1, (s.hero.hp || 1) - drain);
    s.buffs.bloodoathT = buffDuration(s, 12 + (tal.oathDur || 0), 0);
    if (tal.oathWard && drain > 0) {
      const mx = heroMaxHp(s);
      addWard(s, mx, drain * 2, 0.65);
    }
  } else if (id === 'shadowstep') {
    s.streak = (s.streak || 0) + 10;
    s.lastKillAt = s.lifetime.playSec;
    s.buffs.shadowstepT = buffDuration(s, 10, 0);
  } else if (id === 'rift') {
    const shred = 5 + (tal.riftCdr || 0);
    for (const k of Object.keys(s.abilities)) {
      if (k !== 'rift' && k !== 'breath' && s.abilities[k] > 0) s.abilities[k] = Math.max(0, s.abilities[k] - shred);
    }
    if (tal.spellCrit) s.hero.mana = Math.min(manaMax(s), (s.hero.mana || 0) + Math.floor(cost * 0.25));
    if (tal.hereticRiftMark && s.monster) s.monster.riftMarkT = 8;
    const dmg = castClk * castAbPower + castBurst;
    spellStrike(dmg, true);
  } else if (id === 'breath') {
    s.hero.hp = heroMaxHp(s);
    s.buffs.breathT = 5;
  } else if (id === 'crush') {
    const dmg = castClk * castAbPower + castBurst * p.crushMult * (s.hero.classId === 'heretic' ? 2 : 1);
    spellStrike(dmg, true);
  } else if (id === 'karma') {
    const bossBonus = (tal.karmaReset && s.monster && s.monster.boss) ? 2 : 1;
    const apexKarma = (tal.fanaticApex && s.hero.classId === 'fanatic') ? 2 : 1;
    const dmg = (castClk + castDps * CONFIG.KARMA_BURST_SEC) * castAbPower * bossBonus * apexKarma;
    if (tal.fanaticApex && s.hero.classId === 'fanatic') {
      s.buffs.dutyBlessT = buffDuration(s, 10, 0);
    }
    if (tal.fanaticKarmaChain && !hasSpecial(s, 'dry_blood')) {
      const mx = heroMaxHp(s);
      s.hero.hp = Math.min(mx, s.hero.hp + mx * 0.3);
    }
    spellStrike(dmg, false, tal.fanaticKarmaChain ? { shieldMult: 3 } : {});
    if (tal.karmaReset && s.abilities.karma > 0 && Math.random() < 0.40) {
      s.abilities.karma = 0;
      events.push({ t: 'talproc', id: 'karmaReset' });
    }
  }
  // Еретик «Венец Одержимости»: каждое умение выпускает бесплатный эхо-Разлом Бездны
  if (tal.hereticApex && s.hero.classId === 'heretic' && s.monster && s.monster.hp > 0) {
    const echoRift = clickDamage(s) * 8 + autoDps(s) * 2;
    events.push({ t: 'talproc', id: 'hereticEcho', dmg: echoRift });
    damageMonster(s, echoRift, { ability: true });
  }
  // «Магический резонанс»: каждые 50 потраченной маны срывают Разряд Бездны
  if (tal.manaSurge && cost > 0) {
    s.manaSurgePool = (s.manaSurgePool || 0) + cost;
    while (s.manaSurgePool >= 50 && s.monster && s.monster.hp > 0) {
      s.manaSurgePool -= 50;
      const surgeDmg = clickDamage(s) * 12 + autoDps(s) * 3;
      events.push({ t: 'talproc', id: 'manaSurge', dmg: surgeDmg });
      damageMonster(s, surgeDmg, { ability: true });
    }
  }
  events.push({ t: 'cast', id });
  return true;
}

// ---- перекрёстки Бездны: выбор следующей зоны ----
// открываются только после первого убитого босса (зона BOSS_EVERY)
export const CROSSROAD_TIMER = 25;

function weightedPick(pool, rng = Math.random) {
  const total = pool.reduce((a, m) => a + m.weight, 0);
  let roll = rng() * total;
  for (const m of pool) {
    roll -= m.weight;
    if (roll <= 0) return m;
  }
  return pool[pool.length - 1];
}

export function queueCrossroad(s) {
  // Перекрёсток — событие первого настоящего босса в жизни (зона >= BOSS_EVERY), один раз за жизнь.
  if (s.crossroad || s.compChoice || s.runTrials.crossroadUsed) return false;
  if (!isBossZone(s.zone) || s.zone < CONFIG.BOSS_EVERY) return false;
  s.runTrials.crossroadUsed = true;
  const options = [ZONE_MODS[0]]; // тихая — всегда
  const pool = ZONE_MODS.filter(m => m.weight > 0 && m.id !== 'quiet');
  const extra = weightedPick(pool);
  options.push(extra);
  const second = weightedPick(pool.filter(m => m !== extra));
  if (second) options.push(second);
  // проклятая дорога — редкий шанс и здесь (иначе её награды стали недостижимы)
  if (Math.random() < 0.35) {
    options[1] = ZONE_MODS[6 + randInt(0, 1)];
  }
  s.crossroad = { options: options.map(o => o.id), timer: CROSSROAD_TIMER };
  s.storyPause = true;
  events.push({ t: 'crossroad' });
  return true;
}

export function pickCrossroad(s, idx) {
  if (!s.crossroad) return false;
  const mod = ZONE_MODS.find(m => m.id === s.crossroad.options[idx]) || ZONE_MODS[0];
  s.crossroad = null;
  // веха компаньона могла встать в очередь на перекрёстке — мир остаётся замершим,
  // пока не решится и она
  s.storyPause = !!s.compChoice;
  s.zone++;
  s.killsInZone = 0;
  s.zoneMods[s.zone] = { ...mod, rewarded: false };
  if (s.runTrials) s.runTrials.zonesClean = (s.runTrials.zonesClean || 0) + 1; // Пепельный след
  if (s.zone > (s.runMaxZone || s.zone)) s.runMaxZone = s.zone;
  if (s.zone > (s.cycleBestZone || 1)) s.cycleBestZone = s.zone;
  if (s.zone > s.lifetime.bestZone) s.lifetime.bestZone = s.zone;
  events.push({ t: 'zone', z: s.zone });
  spawn(s);
  return true;
}

// выбор вехи компаньона (пауза, автопик A; поддерживает очередь при пересечении нескольких порогов)
export function pickCompChoice(s, pick) {
  if (!s.compChoice) return false;
  const { compId, lvl } = s.compChoice;
  if (!s.companionChoices[compId]) s.companionChoices[compId] = {};
  s.companionChoices[compId][lvl] = pick;
  s.compChoice = null;
  events.push({ t: 'compchosen', compId, lvl, pick });
  if (Array.isArray(s.compChoiceQueue) && s.compChoiceQueue.length) {
    while (s.compChoiceQueue.length) {
      const next = s.compChoiceQueue.shift();
      if (!next) continue;
      const chosen = s.companionChoices[next.compId] || {};
      if (!chosen[next.lvl]) {
        s.compChoice = { compId: next.compId, lvl: next.lvl, timer: CONFIG.COMP_CHOICE_SEC, sel: null };
        break;
      }
    }
  }
  s.storyPause = !!(s.crossroad || s.compChoice);
  return true;
}

// таймеры выбора на паузе (мир замер): автопик «тихой»/пути A
export function pauseTick(s, dt) {
  if (s.crossroad) {
    s.crossroad.timer -= dt;
    if (s.crossroad.timer <= 0) pickCrossroad(s, 0);
  } else if (s.compChoice) {
    s.compChoice.timer -= dt;
    if (s.compChoice.timer <= 0) pickCompChoice(s, s.compChoice.sel || 'a');   // автовыбор: то, что уже выбрано, иначе путь A
  }
}
export function sacrifice(s) {
  if (s.hero.classId !== 'fanatic' || s.gold <= 0) return 0;
  const amount = Math.floor(s.gold);
  s.gold = 0;
  s.sacrifice += amount;
  if (effectiveTalents(s).fanaticGoldBurst && amount > 0) {
    s.buffs.altarGraceT = buffDuration(s, 15, 0);
  }
  events.push({ t: 'sacrifice', n: amount, total: s.sacrifice });
  return amount;
}

// ---- тик симуляции (dt в секундах) ----
export function tick(s, dt, maxHp) {
  if (!s.monster && s.respawnT > 0) {
    s.respawnT -= dt;
    if (s.respawnT <= 0) spawn(s, !!s.respawnGuard);
  } else {
    ensureSpawn(s);
  }
  s.lifetime.playSec += dt;
  const tal = effectiveTalents(s);
  // B3: серия Убийцы рвётся простоем сама (учитывает «Теневую хватку», «Шаг призрака», «Неугасимый танец» и «Венец Теней»)
  const keepShadowStreak = !!(tal.shadowStack && (s.buffs.shadowstepT || 0) > 0) || !!(tal.assassinApex && s.hero.classId === 'assassin');
  if (!keepShadowStreak && s.streak > 0 && s.lifetime.playSec - (s.lastKillAt ?? -999) > streakBreakSec(s)) {
    if (tal.assassinKeepStreak) {
      s.streak = Math.floor(s.streak / 2);
      s.lastKillAt = s.lifetime.playSec;
    } else {
      s.streak = 0;
    }
  }

  // авто-урон отряда + кровотечение «Глубокой жилы» + метки на враге
  const dps = autoDps(s);
  if (dps > 0) damageMonster(s, dps * dt);
  if (s.monster && s.monster.hp > 0) {
    if ((s.monster.bleedPopCd || 0) > 0) s.monster.bleedPopCd = Math.max(0, s.monster.bleedPopCd - dt);
    if ((s.monster.riftMarkT || 0) > 0) s.monster.riftMarkT = Math.max(0, s.monster.riftMarkT - dt);
    if ((s.monster.bleedT || 0) > 0) {
      s.monster.bleedT = Math.max(0, s.monster.bleedT - dt);
      damageMonster(s, (s.monster.bleedDps || 0) * dt);
      if (s.monster && s.monster.bleedT <= 0) { s.monster.bleedStacks = 0; s.monster.bleedDps = 0; }
    }
  }
  if (s.storyPause) return; // убийство отрядом открыло Перекрёсток или Дилемму — мир замирает сразу

  // мана копится сама (таланты ускоряют); тикеры баффов и кулдаунов
  const tickDevPr = getDevPrefs();
  if (tickDevPr && tickDevPr.devInfMana) s.hero.mana = manaMax(s);
  else s.hero.mana = Math.min(manaMax(s), (s.hero.mana || 0) + manaRegen(s) * dt);
  for (const k of Object.keys(s.buffs)) if (s.buffs[k] > 0) s.buffs[k] = Math.max(0, s.buffs[k] - dt);
  if ((s.buffs.ashVortexT || 0) <= 0 && s.ashVortexStacks) s.ashVortexStacks = 0;
  for (const k of Object.keys(s.abilities)) if (s.abilities[k] > 0) s.abilities[k] = Math.max(0, s.abilities[k] - dt);

  // Пир скупца: цикл 5 минут → окно ×10 на 30 с
  const flags = s.story.flags || (s.story.flags = {});
  if (hasSpecial(s, 'gold_feast')) {
    if ((flags.feastT || 0) > 0) flags.feastT -= dt;
    else {
      flags.feastCycle = (flags.feastCycle ?? 300) - dt;
      if (flags.feastCycle <= 0) { flags.feastT = 30; flags.feastCycle = 300; events.push({ t: 'special', id: 'gold_feast' }); }
    }
  }
  // временные скелеты «Прикосновения некроманта»
  if (s.tempSkels && s.tempSkels.length) {
    for (const sk of s.tempSkels) sk.ttl -= dt;
    s.tempSkels = s.tempSkels.filter(sk => sk.ttl > 0);
  }

  // испытания: условия проверяются каждый тик (дёшево)
  const completed = updateTrials(s);
  for (const id of completed) events.push({ t: 'trial', id });

  // враг бьёт отдельными ударами раз в MON_ATK_SEC / BOSS_ATK_SEC (средний DPS прежний)
  const endure = hasSpecial(s, 'hollow_endure') && s.hero.hp < maxHp * 0.25 ? 0.5 : 1; // Полое упорство
  const cursedBoss = s.monster && s.monster.boss && hasSpecial(s, 'greed_curse') ? 1.5 : 1; // Взвешенный кошель
  const alwaysChip = hasSpecial(s, 'shadow_drag') && s.monster && !s.monster.boss; // Тень тянет
  if (s.monster && s.monster.hp > 0 && s.hero.hp > 0) {
    const m = s.monster;
    const interval = m.boss ? CONFIG.BOSS_ATK_SEC : CONFIG.MON_ATK_SEC;
    if (m.atkCd == null) m.atkCd = interval * 0.65;
    m.atkCd -= dt;
    while (m.atkCd <= 0 && s.hero.hp > 0 && s.monster === m && m.hp > 0) {
      m.atkCd += interval;
      const devPr = getDevPrefs();
      if (!(devPr && devPr.devGodMode) && (s.buffs.breathT <= 0 || alwaysChip)) {
        const bastionDr = (tal.bastionApex && ((s.ward || 0) >= 1 || (maxHp > 0 && s.hero.hp >= maxHp * 0.7))) ? 0.75 : 1;
        const chipDr = 1 / (1 + Math.max(0, tal.chipres || 0) / 100);
        const dpsIn = monsterDmgPerSec(s, m, maxHp)
          * (m.boss ? brandAgg(s).bossChipMult : 1)
          * chipDr
          * bastionDr
          * (s.buffs.bloodoathT > 0 ? 0.5 : 1)
          * cursedBoss * endure * zoneModMult(s, 'chip') * (m.uq && m.uq.emberMult ? m.uq.emberMult : 1);
        const dmg = dpsIn * interval;
        if (dmg > 0) {
          // Костяной барьер / Щит мученика поглощает входящий урон до HP
          const absorbed = Math.min(s.ward || 0, dmg);
          if (absorbed > 0) s.ward = Math.max(0, (s.ward || 0) - absorbed);
          const hpDmg = dmg - absorbed;
          if (hpDmg > 0) s.hero.hp -= hpDmg;
          s.hitsTaken = (s.hitsTaken || 0) + 1;
          events.push({ t: 'herohit', dmg: hpDmg, absorbed, frac: hpDmg / (maxHp || 1), boss: !!m.boss, source: 'monster' });
          // Смерть проверяем сразу: мёртвый герой не может воскреснуть от ответного лечения шипами/вампиризма
          if (s.hero.hp <= 0) {
            heroDie(s);
            return;
          }
          // «Панцирь ярости»: полученный удар запускает бафф Возмездия на 6 с
          if (tal.ironWill) s.buffs.ironWillT = buffDuration(s, 6, 0);
          // «Шипы»: масштабируются от урона клика (а не от сотен HP входящего удара), оставаясь рабочими в глубоких зонах
          if (tal.thorns && s.monster === m && m.hp > 0) {
            damageMonster(s, clickDamage(s) * (tal.thorns / 100) * 0.5);
          }
          // «Шипы возмездия»: полноценный ответный контрудар на 200% урона клика (может критовать)
          if (tal.thornsStrike && s.monster === m && m.hp > 0) {
            const thCrit = Math.random() < critChance(s);
            const thDmg = clickDamage(s) * 2 * (thCrit ? critMult(s) : 1);
            const thEvt = { t: 'talproc', id: 'thorns', dmg: thDmg, crit: thCrit };
            events.push(thEvt);
            const thDealt = damageMonster(s, thDmg, { crit: thCrit });
            if (thDealt > 0) thEvt.dmg = thDealt;
          }
          // «Эгида Шипов»: каждый 3-й полученный удар — взрыв шипов 500% клика + 12% лечения
          if (tal.thornsNova && s.hitsTaken % 3 === 0 && s.monster === m && m.hp > 0) {
            const nvDmg = clickDamage(s) * 5;
            if (!hasSpecial(s, 'dry_blood')) s.hero.hp = Math.min(maxHp, s.hero.hp + maxHp * 0.12);
            const nvEvt = { t: 'talproc', id: 'thornsNova', dmg: nvDmg };
            events.push(nvEvt);
            const nvDealt = damageMonster(s, nvDmg, { ability: true });
            if (nvDealt > 0) nvEvt.dmg = nvDealt;
          }
          if (s.monster === m && m.hp > 0 && hasSpecial(s, 'mirror_thorns') && Math.random() < Math.min(1, 0.10 * interval)) { // Зеркальная броня (~10%/с)
            damageMonster(s, Math.max(dmg * 5, clickDamage(s) * 5));
            events.push({ t: 'special', id: 'mirror_thorns' });
          }
          if (s.storyPause) return; // шипы добили врага и открыли Перекрёсток / Дилемму
        }
      } else {
        // Реальный удар врага в тик поглощён щитом неуязвимости («Последний вздох»)
        events.push({ t: 'heroshieldhit', boss: !!m.boss });
      }
    }
  }

  // механики босса: ярость, пиявки, окно слабости
  if (s.monster && s.monster.hp > 0 && s.monster.boss && s.monster.mechs) {
    const m = s.monster;
    if (m.uq) lordTick(s, m, dt);
    if (m.mechs.includes('window')) {
      if ((m.weakT || 0) > 0) m.weakT -= dt;
      else {
        m.weakCycle -= dt;
        if (m.weakCycle <= 0) { m.weakT = 4; m.weakCycle = 10 + randInt(0, 3); }
      }
    }
    if (m.mechs.includes('leech')) {
      if ((m.leechStunT || 0) > 0) m.leechStunT -= dt;
      else m.leechOn = true;
      if (m.leechOn && m.hp > 0) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.02 * dt);
    }
  }

  if (s.hero.hp <= 0) {
    heroDie(s);
    return;
  }

  // таймер босса: не убил вовремя — босс пожирает; ярость ускоряет ход
  if (s.monster && s.monster.hp > 0 && s.monster.boss) {
    const raging = s.monster.mechs && s.monster.mechs.includes('rage') && s.monster.hp < s.monster.maxHp * 0.3;
    s.bossTimer -= dt * (raging ? 2.5 : 1);
    if (s.bossTimer <= 0) {
      heroDie(s);
      return;
    }
  }
  if (s.hero.hp < maxHp || tal.overhealWard) {
    // Естественная регенерация и реген талантов работают всегда (включая боссов);
    // если герой не вкачан в HP/реген, урон босса уверенно перебивает базовую регенерацию.
    const talRegen = hasSpecial(s, 'dry_blood') ? 0 : (tal.regen || 0) / 100;
    const regen = (CONFIG.HERO_REGEN_PCT + talRegen) * zoneModMult(s, 'regen');
    const heal = maxHp * regen * dt;
    const room = Math.max(0, maxHp - s.hero.hp);
    const over = Math.max(0, heal - room);
    if (room > 0 && heal > 0) s.hero.hp = Math.min(maxHp, s.hero.hp + heal);
    if (tal.overhealWard && over > 0 && !hasSpecial(s, 'dry_blood')) {
      addWard(s, maxHp, over, 0.5);
    }
  }
}
