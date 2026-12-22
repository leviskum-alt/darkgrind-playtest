// Плавающее окно «ХАРАКТЕРИСТИКИ» (#stats-win): подробная живая сводка статов,
// формул, защиты, маны, экономики, активных баффов и механик билда.
import { fmt } from '../game/format.js';
import {
  CONFIG, CLASSES, BRANDS, PATRON_NODES, LEGEND_HOOKS, ZONE_MODS, REBIRTH_TIERS, PATH_IMPRINTS,
} from '../game/constants.js';
import { TALENT_BY_ID } from '../game/talents.js';
import { SPECIALS, hasSpecial, storyAgg } from '../game/story.js';
import {
  withStatCache, heroStats, heroMaxHp, clickDamage, autoDps,
  clickBreakdown, dpsBreakdown, critChanceRaw, critChance, superCritChance,
  critMult, SUPER_CRIT_MULT, expectedCritFactor, goldMult, xpMult,
  manaMax, manaRegen, manaPerClick, manaPerCrit, manaPerKill,
  abilityPower, bossTimerBase, monsterDmgPerSec, monsterDmgPct,
  patronAgg, brandAgg, deedsAgg, effectiveTalents, companionChoicesAgg,
  patronSlots, memorialMult, goldSynergy, xpSynergy, archerCritSynergy,
  weeperHpSynergy, skeletonCap, skeletonCount, skeletonDps, streakBreakSec,
  equippedHooks, softLevel, zoneMod, zoneModMult,
  rebirthDmgMult, rebirthGoldMult, rebirthSoulsMult, rebirthGiftAgg, imprintsAgg, fanaticSacrificeBonus,
} from '../game/systems.js';
const SW_TABS = [
  { id: 'combat',    name: 'Бой' },
  { id: 'defense',   name: 'Защита и Мана' },
  { id: 'economy',   name: 'Добыча и Статы' },
  { id: 'mechanics', name: 'Механики и Баффы' },
];

const ACTIVE_BUFFS = [
  { k: 'bloodoathT',  name: 'Кровавый обет',    eff: '×2 клик · −50% входящего урона' },
  { k: 'shadowstepT', name: 'Шаг сквозь тень',  eff: '+50% крит · +1× крит-урон' },
  { k: 'rageT',       name: 'Ярость берсерка',  eff: '×4 клик · +25% отряд' },
  { k: 'greedT',      name: 'Взгляд Скупца',    eff: '×2 золото с убийств' },
  { k: 'breathT',     name: 'Последний вздох',  eff: 'неуязвимость к урону' },
  { k: 'riseT',       name: 'Восстание',        eff: '×2 урон скелетов' },
  { k: 'castFrenzyT', name: 'Пыл чар',          eff: '+80% отряд · +25% крит' },
  { k: 'ironWillT',   name: 'Возмездие',        eff: '+50% урон · +25% крит' },
  { k: 'altarGraceT', name: 'Благодать Алтаря', eff: '×2 золото · +60% клик' },
  { k: 'ashVortexT',  name: 'Пепельный вихрь',  eff: '+25% урона за стак (до 3)' },
  { k: 'dutyBlessT',  name: 'Благословение Долга', eff: '+45% урона кликов и отряда' },
];

const PATRON_BY_ID = new Map(PATRON_NODES.map(n => [n.id, n]));
const BRAND_BY_ID = new Map(BRANDS.map(b => [b.id, b]));
const CLASS_BY_ID = new Map(CLASSES.map(c => [c.id, c]));

let activeSub = 'combat';
let lastHtml = '';
let lastRenderAt = 0;

const $ = (id) => document.getElementById(id);
const pct = (v, d = 1) => `${(v * 100).toFixed(d).replace(/\.0+$/, '')}%`;
const mult = (v) => `×${v >= 100 ? fmt(v) : v.toFixed(2).replace(/\.?0+$/, '')}`;
const row = (k, v, sub = '', cls = '') =>
  `<div class="sw-row${cls ? ' ' + cls : ''}"><span class="sw-k">${k}${sub ? `<small>${sub}</small>` : ''}</span><b class="sw-v">${v}</b></div>`;
const kpi = (label, val, sub = '', cls = '') =>
  `<div class="sw-kpi${cls ? ' ' + cls : ''}"><span class="sw-kl">${label}</span><b class="sw-kv">${val}</b>${sub ? `<span class="sw-ks">${sub}</span>` : ''}</div>`;
const sec = (title, body) =>
  `<section class="sw-sec"><header class="sw-sh"><span>${title}</span></header><div class="sw-sb">${body}</div></section>`;

function bringToFront(win) {
  const gw = $('gear-win');
  win.style.zIndex = '112';
  if (gw) gw.style.zIndex = '110';
}

export function initStatsWindow(s) {
  if ($('stats-win')) return;
  const win = document.createElement('section');
  win.id = 'stats-win';
  win.className = 'hidden';
  win.setAttribute('role', 'dialog');
  win.setAttribute('aria-label', 'Характеристики персонажа');
  win.innerHTML = `
    <div class="gw-bar sw-bar" id="sw-drag">
      <span class="gw-title">ХАРАКТЕРИСТИКИ</span>
      <button type="button" class="gw-close" id="sw-close" title="Закрыть (Esc)" aria-label="Закрыть">×</button>
    </div>
    <nav class="sw-tabs" id="sw-tabs">${SW_TABS.map(t =>
      `<button type="button" class="sw-tab${t.id === activeSub ? ' active' : ''}" data-sw-tab="${t.id}"><span>${t.name}</span></button>`
    ).join('')}</nav>
    <div class="sw-body" id="sw-body"></div>
    <div class="gw-rz n" data-dir="n"></div><div class="gw-rz s" data-dir="s"></div>
    <div class="gw-rz w" data-dir="w"></div><div class="gw-rz e" data-dir="e"></div>
    <div class="gw-rz nw" data-dir="nw"></div><div class="gw-rz ne" data-dir="ne"></div>
    <div class="gw-rz sw" data-dir="sw"></div><div class="gw-rz se" data-dir="se"></div>`;
  document.body.appendChild(win);

  win.addEventListener('pointerdown', () => bringToFront(win));
  $('sw-close').addEventListener('click', () => toggleStatsWindow(s, false));
  $('sw-tabs').addEventListener('click', e => {
    const btn = e.target.closest('[data-sw-tab]');
    if (!btn || activeSub === btn.dataset.swTab) return;
    activeSub = btn.dataset.swTab;
    $('sw-tabs').querySelectorAll('.sw-tab').forEach(b => b.classList.toggle('active', b.dataset.swTab === activeSub));
    lastHtml = '';
    renderStatsWindow(s, true);
  });

  // перетаскивание за шапку (как в #gear-win)
  const bar = $('sw-drag');
  let drag = null;
  bar.addEventListener('pointerdown', e => {
    if (e.target.closest('#sw-close')) return;
    const rect = win.getBoundingClientRect();
    win.style.left = rect.left + 'px';
    win.style.top = rect.top + 'px';
    win.style.transform = 'none';
    drag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    bar.setPointerCapture(e.pointerId);
    win.classList.add('dragging');
  });
  bar.addEventListener('pointermove', e => {
    if (!drag) return;
    const maxX = Math.max(0, window.innerWidth - win.offsetWidth);
    const maxY = Math.max(0, window.innerHeight - win.offsetHeight);
    win.style.left = Math.max(0, Math.min(maxX, e.clientX - drag.dx)) + 'px';
    win.style.top = Math.max(0, Math.min(maxY, e.clientY - drag.dy)) + 'px';
  });
  const endDrag = () => { drag = null; win.classList.remove('dragging'); };
  bar.addEventListener('pointerup', endDrag);
  bar.addEventListener('pointercancel', endDrag);

  // изменение размера за 8 сторон (как в #gear-win)
  let rsz = null;
  win.querySelectorAll('.gw-rz').forEach(h => {
    h.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      const rect = win.getBoundingClientRect();
      win.style.left = rect.left + 'px';
      win.style.top = rect.top + 'px';
      win.style.width = rect.width + 'px';
      win.style.height = rect.height + 'px';
      win.style.transform = 'none';
      rsz = { dir: h.dataset.dir, sx: e.clientX, sy: e.clientY, l: rect.left, t: rect.top, w: rect.width, h: rect.height };
      h.setPointerCapture(e.pointerId);
      win.classList.add('dragging');
    });
    h.addEventListener('pointermove', e => {
      if (!rsz) return;
      const minW = Math.min(540, window.innerWidth - 20);
      const minH = Math.min(420, window.innerHeight - 20);
      const dx = e.clientX - rsz.sx, dy = e.clientY - rsz.sy;
      let l = rsz.l, t = rsz.t, w = rsz.w, hh = rsz.h;
      if (rsz.dir.includes('e')) w = Math.max(minW, Math.min(window.innerWidth - l, rsz.w + dx));
      if (rsz.dir.includes('s')) hh = Math.max(minH, Math.min(window.innerHeight - t, rsz.h + dy));
      if (rsz.dir.includes('w')) {
        const nl = Math.max(0, Math.min(rsz.l + rsz.w - minW, rsz.l + dx));
        w = rsz.w + (rsz.l - nl); l = nl;
      }
      if (rsz.dir.includes('n')) {
        const nt = Math.max(0, Math.min(rsz.t + rsz.h - minH, rsz.t + dy));
        hh = rsz.h + (rsz.t - nt); t = nt;
      }
      win.style.left = l + 'px'; win.style.top = t + 'px';
      win.style.width = w + 'px'; win.style.height = hh + 'px';
    });
    const endRsz = () => { rsz = null; win.classList.remove('dragging'); };
    h.addEventListener('pointerup', endRsz);
    h.addEventListener('pointercancel', endRsz);
  });
}

export function isStatsWindowOpen() {
  const win = $('stats-win');
  return !!(win && !win.classList.contains('hidden'));
}

export function toggleStatsWindow(s, force) {
  const win = $('stats-win');
  if (!win) return;
  const show = force === undefined ? win.classList.contains('hidden') : !!force;
  win.classList.toggle('hidden', !show);
  if (show) {
    bringToFront(win);
    lastHtml = '';
    renderStatsWindow(s, true);
  }
  const btn = $('btn-hero-details');
  if (btn) btn.classList.toggle('active', show);
}

function affixTotal(s, key) {
  let sum = 0;
  for (const it of Object.values(s.equipment || {})) {
    if (it && it.affixes) for (const a of it.affixes) if (a.key === key) sum += a.value;
  }
  for (const it of (s.relics || [])) {
    if (it && it.affixes) for (const a of it.affixes) if (a.key === key) sum += a.value;
  }
  return sum;
}

function buildCombatTab(s) {
  const clk = clickBreakdown(s);
  const dps = dpsBreakdown(s);
  const rawC = critChanceRaw(s);
  const ch = critChance(s);
  const sup = superCritChance(s);
  const cm = critMult(s);
  const avgClk = clk.total * expectedCritFactor(s);
  const p = patronAgg(s);
  const bra = brandAgg(s);
  const dea = deedsAgg(s);
  const tal = effectiveTalents(s, p, dea);
  const ca = companionChoicesAgg(s);
  const sto = storyAgg(s);
  const bossMult = p.bossDmgMult * dea.bossDmgMult * (1 + (tal.boss || 0) / 100);
  const haste = affixTotal(s, 'haste');
  const eqDmg = affixTotal(s, 'dmgPct');

  const kpis = `<div class="sw-kpis">
    ${kpi('Урон клика', fmt(clk.total), `средн. с критом ${fmt(avgClk)}`)}
    ${kpi('Авто-DPS', fmt(dps.total), dps.skel > 0 ? `в т.ч. скелеты ${fmt(dps.skel)}` : 'урон отряда в сек.')}
    ${kpi('Крит-шанс', pct(ch, 0), rawC > 1 ? `сырой ${pct(rawC, 0)} · ×${cm.toFixed(2)}` : `множитель ×${cm.toFixed(2)}`)}
    ${kpi('Супер-крит', pct(sup, 0), sup > 0 ? `урон ×${(cm * SUPER_CRIT_MULT).toFixed(2)}` : 'нужен крит > 100%', sup > 0 ? 'accent' : '')}
  </div>`;

  const leftCol = sec('Клик и Отряд', [
    row('Своя сила + оружие', fmt(clk.own), `Сила ${clk.str} · Оружие ${fmt(clk.weaponDmg)}`),
    row('Доля отряда в клике', fmt(clk.squad), tal.squadEcho ? '2.5% от сырого отряда' : '1% от сырого отряда'),
    row('Итоговый множитель клика', mult(clk.mult)),
    row('Сырой урон отряда', fmt(dps.squad)),
    dps.skel > 0 ? row('Армия скелетов', fmt(dps.skel), `${skeletonCount(s)} / ${skeletonCap(s)}`) : '',
    row('Итоговый множитель отряда', mult(dps.mult)),
    row('Скорость отряда (шмот)', `+${haste.toFixed(1)}%`),
    row('Урон по боссам', mult(bossMult), `таймер босса ${bossTimerBase(s)} с`),
  ].join(''));

  const rightCol = sec('Источники урона и крита', [
    row('Снаряжение и реликвии', `+${eqDmg.toFixed(1)}%`, `крит +${affixTotal(s, 'critCh').toFixed(1)}%`),
    row('Заточка и гравировка', s.equipment.weapon ? `+${(softLevel(s.weaponSharp || 0) * 10)}% оруж.` : 'нет оружия', s.equipment.weapon ? `грав. +${(softLevel(s.forgeCrit || 0) * 0.5).toFixed(1)}% крит` : `ур. ${s.weaponSharp || 0} / ${s.forgeCrit || 0}`),
    row('Таланты (клик / отряд)', `+${Math.round(tal.clk || 0)}% / +${Math.round(tal.dps || 0)}%`, `крит +${(tal.crit || 0).toFixed(1)}%`),
    row('Мемориал «Резня»', mult(memorialMult(s, 'slaughter')), `ур. ${s.memorial.slaughter || 0}`),
    row('Пепел Перерождений', mult(rebirthDmgMult(s)), `перерождений: ${s.rebirths || 0}`),
    row('Отпечатки классов', `${mult(imprintsAgg(s).dpsMult)} отряд`, imprintsAgg(s).critAdd > 0 ? `крит +${pct(imprintsAgg(s).critAdd, 0)}` : `${(s.lifetime?.rebornClasses || []).length}/${PATH_IMPRINTS.length} классов`),
    row('Покровители (клик / отряд)', `${mult(p.clickMult)} / ${mult(p.dpsMult)}`, p.critAdd > 0 ? `крит +${pct(p.critAdd, 0)}` : ''),
    row('Клеймо (клик / отряд)', `${mult(bra.clickMult)} / ${mult(bra.dpsMult)}`, bra.critAdd > 0 ? `крит +${pct(bra.critAdd, 0)}` : ''),
    row('Вехи отряда (клик / отряд)', `${mult(ca.click)} / ${mult(ca.teamDps)}`, archerCritSynergy(s) > 0 ? `Лучник +${pct(archerCritSynergy(s), 1)} крит` : ''),
    row('Деяния и Сюжет', `${mult(dea.clickMult * sto.clickMult)} / ${mult(dea.dpsMult * sto.dpsMult)}`, sto.critAdd ? `сюжет крит +${sto.critAdd}%` : ''),
  ].join(''));

  return `${kpis}<div class="sw-grid">${leftCol}${rightCol}</div>`;
}

function buildDefenseTab(s) {
  const st = heroStats(s);
  const mx = heroMaxHp(s);
  const ward = Math.max(0, Math.floor(s.ward || 0));
  const p = patronAgg(s);
  const bra = brandAgg(s);
  const dea = deedsAgg(s);
  const tal = effectiveTalents(s, p, dea);
  const ca = companionChoicesAgg(s);
  const sto = storyAgg(s);

  const talRegen = hasSpecial(s, 'dry_blood') ? 0 : (tal.regen || 0) / 100;
  const regenPct = (CONFIG.HERO_REGEN_PCT + talRegen) * zoneModMult(s, 'regen');
  const regenSec = mx * regenPct;
  const vitDef = 1 - 1 / (1 + st.vit * CONFIG.MON_DEF_PER_VIT);
  const chipDr = 1 / (1 + Math.max(0, tal.chipres || 0) / 100);
  const chipRes = 1 - chipDr;
  const m = s.monster;
  const bastionDr = (tal.bastionApex && ((s.ward || 0) >= 1 || (mx > 0 && s.hero.hp >= mx * 0.7))) ? 0.75 : 1;
  const endure = hasSpecial(s, 'hollow_endure') && s.hero.hp < mx * 0.25 ? 0.5 : 1;
  const cursedBoss = m && m.boss && hasSpecial(s, 'greed_curse') ? 1.5 : 1;
  const inDps = m
    ? monsterDmgPerSec(s, m, mx)
      * (m.boss ? bra.bossChipMult : 1)
      * chipDr
      * bastionDr
      * ((s.buffs && s.buffs.bloodoathT > 0) ? 0.5 : 1)
      * cursedBoss * endure * zoneModMult(s, 'chip') * (m.uq && m.uq.emberMult ? m.uq.emberMult : 1)
    : 0;
  const inPct = mx > 0 ? inDps / mx : 0;
  const mMax = manaMax(s);
  const cdRed = 1 - (s.hero.classId === 'heretic' ? 0.7 : 1) * p.cdMult * (1 / (1 + Math.max(0, tal.cdr || 0) / 100));
  const costRed = 1 - (s.hero.classId === 'heretic' ? 0.7 : 1) * bra.costMult;

  const kpis = `<div class="sw-kpis">
    ${kpi('Макс. здоровье', fmt(mx), `сейчас ${fmt(Math.max(0, s.hero.hp))} (${pct(mx > 0 ? s.hero.hp / mx : 0, 0)})`)}
    ${kpi('Костяной барьер', ward > 0 ? fmt(ward) : '0', 'поглощает урон до HP', ward > 0 ? 'accent' : '')}
    ${kpi('Регенерация HP', `${fmt(regenSec)}/с`, `${pct(regenPct, 1)} макс. HP в сек.`)}
    ${kpi('Макс. мана', String(Math.floor(mMax)), `реген +${manaRegen(s).toFixed(1)}/с`)}
  </div>`;

  const defCol = sec('Выживаемость и Защита', [
    row('База + Выносливость', fmt(50 + st.vit * 10 + s.hero.level * 5), `Вын ${st.vit} (+${st.vit * 10}) · Ур.${s.hero.level}`),
    row('Здоровье со шмота', `+${fmt(affixTotal(s, 'hpFlat'))}`),
    row('Закалка брони (Кузня)', s.equipment.armor ? `+${(softLevel(s.boneFlesh || 0) * 4)}%` : 'нет брони', `ур. ${s.boneFlesh || 0} / ${CONFIG.CAMP_FLESH_MAX}`),
    row('Плакальщик (синергия)', `+${pct(weeperHpSynergy(s), 0)}`, `ур. ${s.companions.weeper || 0}`),
    row('Таланты / Вехи / Сюжет', `+${Math.round(tal.hp || 0)}% / ${mult(ca.hp)} / ${sto.hpMaxPct >= 0 ? '+' : ''}${sto.hpMaxPct}%`),
    row('Дары Горна и Отпечатки (HP)', mult(rebirthGiftAgg(s).hpMult * imprintsAgg(s).hpMult), `Дар III ${mult(rebirthGiftAgg(s).hpMult)} · Рыцарь ${mult(imprintsAgg(s).hpMult)}`),
    row('Защита от Выносливости', `−${pct(vitDef, 1)}`, `−0.4% за 1 Вын`),
    row('Стойкость талантов', chipRes > 0 ? `−${pct(chipRes, 0)}` : '0%'),
    row('Вампиризм за убийство', hasSpecial(s, 'dry_blood') ? 'отключён' : `${(tal.vamp || 0).toFixed(1)}% HP`, hasSpecial(s, 'dry_blood') ? 'Сухая кровь' : ''),
    row('Входящий урон врага', inDps > 0 ? `−${fmt(inDps)}/с` : '—', inPct > 0 ? `${pct(inPct, 2)} макс. HP/с` : 'нет врага', inDps > regenSec ? 'warn' : ''),
  ].join(''));

  const manaCol = sec('Мана и Способности', [
    row('Мана за клик', `+${manaPerClick(s)}`, s.hero.classId === 'heretic' ? 'Еретик ×2' : ''),
    row('Мана за крит', `+${manaPerCrit(s)}`),
    row('Мана за убийство', `+${manaPerKill(s)}`),
    row('Регенерация маны', `+${manaRegen(s).toFixed(1)}/с`),
    row('Сила умений', mult(abilityPower(s)), `Инт ${st.int} (+${st.int}%) · тал. +${Math.round(tal.abpw || 0)}%`),
    row('Снижение отката (CDR)', `−${pct(Math.max(0, cdRed), 1)}`, `Покр. ${mult(p.cdMult)} · тал. −${Math.round(tal.cdr || 0)}%`),
    row('Снижение цены маны', costRed > 0 ? `−${pct(costRed, 1)}` : '0%'),
    row('Шанс Эха (без отката)', pct(p.echoChance || 0, 0)),
    row('Бонус длительности баффов', `+${Math.round(tal.dur || 0)} с`, p.rageDurAdd ? `Ярость +${p.rageDurAdd} с` : ''),
  ].join(''));

  return `${kpis}<div class="sw-grid">${defCol}${manaCol}</div>`;
}

function buildEconomyTab(s) {
  const st = heroStats(s);
  const p = patronAgg(s);
  const bra = brandAgg(s);
  const dea = deedsAgg(s);
  const tal = effectiveTalents(s, p, dea);
  const ca = companionChoicesAgg(s);
  const sto = storyAgg(s);
  const gMult = goldMult(s);
  const xMult = xpMult(s);
  const dropCh = CONFIG.DROP_CHANCE_NORMAL * p.dropMult * dea.dropMult * (1 + (tal.drop || 0) / 100)
    * (hasSpecial(s, 'raven_tax') ? 2 : 1) * zoneModMult(s, 'drop') * ca.drop;
  const zm = zoneMod(s, s.zone);
  const compDiscount = 1 - p.compCostMult * (1 / (1 + Math.max(0, tal.compcost || 0) / 100));

  const kpis = `<div class="sw-kpis">
    ${kpi('Множитель золота', mult(gMult), `боссы ${mult(p.bossGoldMult)}`)}
    ${kpi('Множитель опыта', mult(xMult), `Алтарь ур. ${s.camp.altar || 0}`)}
    ${kpi('Шанс дропа (мобы)', pct(dropCh, 1), p.legWeight > 1 ? `легендарки ×${p.legWeight}` : 'босс = 100%')}
    ${kpi('Скидка на отряд', compDiscount > 0 ? `−${pct(compDiscount, 1)}` : '0%', `слоты Покр.: ${s.patrons.equipped.length}/${patronSlots(s)}`)}
  </div>`;

  const statsCol = sec('Базовые характеристики героя', [
    row('Сила', String(st.str), `+${st.str * 2} к базовому урону клика`),
    row('Ловкость', String(st.agi), `+${(st.agi * 0.2).toFixed(1)}% к шансу крита`),
    row('Интеллект', String(st.int), `+${st.int * 2} макс. маны · +${st.int}% силы умений`),
    row('Выносливость', String(st.vit), `+${st.vit * 10} базового HP · −${(st.vit * 0.4).toFixed(1)}% входящего урона`),
    row('Модификатор зоны ' + s.zone, zm ? zm.name : 'Обычная зона', zm ? zm.desc : 'без особых правил'),
  ].join(''));

  const econCol = sec('Разбивка Золота и Опыта', [
    row('Золото со шмота / синергии', `+${affixTotal(s, 'goldPct').toFixed(1)}% · +${pct(goldSynergy(s), 1)}`, 'отдельные множители'),
    row('Мемориал «Жадность»', mult(memorialMult(s, 'greed')), `ур. ${s.memorial.greed || 0}`),
    row('Пепел Перерождений (зол. / души)', `${mult(rebirthGoldMult(s))} · ${mult(rebirthSoulsMult(s))}`, `перерождений: ${s.rebirths || 0}`),
    row('Дары Горна и Отпечатки (зол. / оп.)', `${mult(imprintsAgg(s).goldMult)} · ${mult(rebirthGiftAgg(s).xpMult * imprintsAgg(s).xpMult)}`, rebirthGiftAgg(s).steelMult > 1 ? `сталь ${mult(rebirthGiftAgg(s).steelMult)}` : ''),
    row('Покр. / Таланты / Вехи (зол.)', `${mult(p.goldMult)} · +${Math.round(tal.gld || 0)}% · ${mult(ca.gold)}`),
    row('Клеймо / Деяния / Сюжет (зол.)', `${mult(bra.goldMult * dea.goldMult * sto.goldMult)}`),
    row('Опыт со шмота / Друид', `+${affixTotal(s, 'xpPct').toFixed(1)}% · +${pct(xpSynergy(s), 1)}`, 'отдельные множители'),
    row('Алтарь Жертв / «Память»', `+${softLevel(s.camp.altar || 0) * 8}% · ${mult(memorialMult(s, 'memory'))}`),
    row('Покр. / Таланты / Вехи (опыт)', `${mult(p.xpMult)} · +${Math.round(tal.xp || 0)}% · ${mult(ca.xp)}`),
  ].join(''));

  return `${kpis}<div class="sw-grid">${statsCol}${econCol}</div>`;
}

function buildClassSection(s) {
  const cls = s.hero.classId ? CLASS_BY_ID.get(s.hero.classId) : null;
  if (!cls) return row('Класс не выбран', 'Полый', 'Откроется на 10 уровне (или сразу после Угасания)');
  const mx = heroMaxHp(s);
  const tal = effectiveTalents(s);
  const rows = [row('Класс', `${cls.name} (${cls.tag})`)];
  if (cls.id === 'knight') {
    const missing = mx > 0 ? Math.max(0, 1 - Math.max(0, s.hero.hp) / mx) : 0;
    const effMissing = tal.knightApex ? Math.max(0.5, missing) : missing;
    const scale = 1.5 + (tal.lowhp || 0);
    const pMissing = patronAgg(s).dmgPerMissingHp * 100;
    const clkM = 1 + (scale + pMissing) * effMissing;
    const sqM = 1 + ((tal.knightSquadFury ? 1.0 : 0.5) * scale + pMissing) * effMissing;
    rows.push(row('Недостаёт HP', pct(missing, 0), `макс. бонус клика ×${(1 + scale + pMissing).toFixed(2)}`));
    rows.push(row('Бонус «Отчаяния» сейчас', `${mult(clkM)} клик / ${mult(sqM)} отряд`));
  } else if (cls.id === 'heretic') {
    rows.push(row('Мана за клик', `+${manaPerClick(s)}`, '×2 от базы'));
    rows.push(row('Скидка умений и КД', '−30% маны и отката', 'Сокрушение ×2'));
  } else if (cls.id === 'assassin') {
    const cap = CONFIG.STREAK_CRIT_CAP + (tal.scap || 0);
    const cur = Math.min(s.streak || 0, cap);
    rows.push(row('Текущая серия', `${s.streak || 0} (кап ${cap})`, `окно разрыва ${streakBreakSec(s)} с`));
    rows.push(row('Бонус крита от серии', `+${cur}%`));
  } else if (cls.id === 'necromancer') {
    const skelEvery = tal.fastRaise ? 2 : CONFIG.SKEL_EVERY_KILLS;
    rows.push(row('Армия скелетов', `${skeletonCount(s)} / ${skeletonCap(s)}`, `подъём каждое ${skelEvery}-е убийство`));
    rows.push(row('DPS скелетов', fmt(skeletonDps(s)), `${(CONFIG.SKEL_CLICK_SHARE * 100).toFixed(1)}% клика за скелета`));
  } else if (cls.id === 'fanatic') {
    const sac = s.sacrifice || 0;
    const sacMult = 1 + fanaticSacrificeBonus(s, tal);
    rows.push(row('Пожертвовано за жизнь', fmt(sac), 'золото на Алтаре'));
    rows.push(row('Множитель «Долга»', mult(sacMult)));
  }
  return rows.join('');
}

function buildMechanicsTab(s) {
  // 1. Активные баффы прямо сейчас
  const activeRows = [];
  for (const b of ACTIVE_BUFFS) {
    const t = (s.buffs && s.buffs[b.k]) || 0;
    if (t > 0) activeRows.push(row(b.name, `${Math.ceil(t)} с`, b.eff, 'accent'));
  }
  if (s.story && s.story.flags && s.story.flags.feastT > 0) {
    activeRows.push(row('Пир скупца', `${Math.ceil(s.story.flags.feastT)} с`, '×10 золото с убийств', 'accent'));
  }
  if (s.monster && (s.monster.bleedStacks || 0) > 0 && (s.monster.bleedT || 0) > 0) {
    activeRows.push(row('Кровотечение на враге', `×${s.monster.bleedStacks}`, `${fmt(s.monster.bleedDps || 0)}/с · ${Math.ceil(s.monster.bleedT)} с`));
  }
  if (s.monster && (s.monster.riftMarkT || 0) > 0) {
    activeRows.push(row('Раскол реальности', `${Math.ceil(s.monster.riftMarkT)} с`, '+40% урона по врагу'));
  }
  const buffsSec = sec('Активные баффы и эффекты боя',
    activeRows.length ? activeRows.join('') : '<div class="sw-empty">Сейчас активных временных баффов нет.</div>');

  // 2. Механика класса
  const classSec = sec('Механика класса', buildClassSection(s));

  // 3. Ключевые эффекты билда: Перерождения, Клеймо, крючки шмота, Покровители, ключевые таланты, дары сюжета
  const buildParts = [];
  if ((s.rebirths || 0) > 0) {
    buildParts.push(row(
      `Пепел Перерождений (${s.rebirths})`,
      'Навсегда',
      `урон ${mult(rebirthDmgMult(s))} · золото ${mult(rebirthGoldMult(s))} · души ${mult(rebirthSoulsMult(s))}`,
    ));
    for (let i = 0; i < REBIRTH_TIERS.length && i < s.rebirths; i++) {
      const t = REBIRTH_TIERS[i];
      buildParts.push(row(`Дар Горна «${t.giftName}»`, `Перерождение ${t.rebirth}`, t.giftDesc));
    }
  }
  for (const cid of (s.lifetime && s.lifetime.rebornClasses) || []) {
    const imp = PATH_IMPRINTS.find(x => x.id === cid);
    if (imp) buildParts.push(row(imp.name, 'Отпечаток класса', imp.desc));
  }
  if (s.brand && BRAND_BY_ID.has(s.brand)) {
    const b = BRAND_BY_ID.get(s.brand);
    const pure = rebirthGiftAgg(s).purifyBrand;
    buildParts.push(row(`Клеймо «${b.name}»`, pure ? 'Очищенное Клеймо' : 'Перерождение', pure ? (b.pureDesc || b.desc) : b.desc));
  }
  const hooks = equippedHooks(s);
  if (hooks.length) {
    const counts = {};
    for (const h of hooks) counts[h] = (counts[h] || 0) + 1;
    for (const [hid, cnt] of Object.entries(counts)) {
      const def = LEGEND_HOOKS[hid];
      if (def) buildParts.push(row(def.name, cnt > 1 ? `Снаряжение (${cnt}×, не сумм.)` : 'Снаряжение', def.desc));
    }
  }
  const eqPatrons = (s.patrons && s.patrons.equipped) || [];
  for (const pid of eqPatrons) {
    const node = PATRON_BY_ID.get(pid);
    if (node) buildParts.push(row(node.name, 'Покровитель', node.desc));
  }
  const keystones = Object.entries(s.talentRanks || {})
    .filter(([, r]) => r > 0)
    .map(([id]) => TALENT_BY_ID.get(id))
    .filter(n => n && (n.kind === 'keystone' || n.kind === 'choice' || n.kind === 'mastery'));
  for (const n of keystones) {
    buildParts.push(row(n.name, n.kind === 'mastery' ? `Венец ${s.talentRanks[n.id]}` : 'Талант', n.flavor || ''));
  }
  for (const sid of (s.story && s.story.specials) || []) {
    const sp = SPECIALS[sid];
    if (sp) buildParts.push(row(sp.name, 'Дар сюжета', sp.desc));
  }
  const buildSec = sec(`Активные пассивки билда (${buildParts.length})`,
    buildParts.length ? buildParts.join('') : '<div class="sw-empty">Пока нет активных клейм, узлов Покровителей, ключевых талантов или даров.</div>');

  return `<div class="sw-stack"><div class="sw-grid">${buffsSec}${classSec}</div>${buildSec}</div>`;
}

export function renderStatsWindow(s, force = false) {
  const win = $('stats-win');
  if (!win || win.classList.contains('hidden')) return;
  const now = performance.now();
  if (!force && now - lastRenderAt < 250) return;
  lastRenderAt = now;

  const html = withStatCache(s, () => {
    if (activeSub === 'combat') return buildCombatTab(s);
    if (activeSub === 'defense') return buildDefenseTab(s);
    if (activeSub === 'economy') return buildEconomyTab(s);
    return buildMechanicsTab(s);
  });
  if (html === lastHtml) return;
  lastHtml = html;
  const body = $('sw-body');
  if (body) body.innerHTML = html;
}
