// Рендер UI: верхняя панель, герой, бой, вкладки, оверлеи.
import { fmt, fmtTime } from '../game/format.js';
import { ico } from './icons.js';
import { updateShield, shieldHit, shieldBreak, updateHeroShield, heroShieldHit } from './shieldfx.js';
import { CONFIG, BIOMES, startZoneFor, COMPANIONS, CAMP, MEMORIAL, memorialCost, SLOTS, RARITIES, AFFIXES, LEGEND_HOOKS, biomeFor, CLASSES, ABILITIES, xpNeed, PATRONS, PATRON_NODES, BRANDS, TRIALS, DEEDS, ZONE_MODS, BOSS_MECHS, LORDS, lordForZone, midBossFor, COMPANION_MILESTONES, MILESTONE_LEVELS, REBIRTH_TIERS, PATH_IMPRINTS } from '../game/constants.js';
import { TALENT_TREES, PATH_META, TALENT_NODES, TALENT_BY_ID, TALENT_COUNT, EXCLUSIVE_GROUPS, nodesForTree, activeTalentNodes, maxPointsInTree, spentInTree, spentInTreeBeforeRow, nodeAvailable, nodeStatus, nodeSealedBy, reqSatisfied, buyTalentRank, respecZone, refundRankCost, respecCost, canRefundTalentRank, refundTalentRank, respecTalents, effectText, talentSummary } from '../game/talents.js';
import { withStatCache, heroStats, heroMaxHp, cachedHeroMaxHp, clickDamage, autoDps, critChance, critChanceRaw, superCritChance, critMult, SUPER_CRIT_MULT, goldMult, xpMult, companionCost, companionDps, campCost, itemScore, compareItem, GEAR_PROFILES, resolveGearProfile, findBestLoadout, sellPrice, autoEquipBest, manaMax, abilityCost, abilityCd, patronAgg, deedsAgg, effectiveTalents, patronSlots, nodeProgress, skeletonCap, skeletonCount, skeletonDps, bossTimerBase, monsterDmgPerSec, affixText, deedDone, zoneStats, sharpCost, fleshCost, forgeCritCost, reforgeCost, rerollAffixCost, craftWeaponCost, meltValue, zoneMod, slotReforgeCount, weaponTemperChance, sharpenWeapon, temperFlesh, engraveBlade, temperWeapon, reforgeItem, rerollItemAffixes, craftItem, rollItem, rollRelic, softLevel, anvilSynergy, rebirthDmgMult, rebirthGoldMult, rebirthSoulsMult, rebirthGiftAgg, imprintsAgg, killsPerZone, fanaticSacrificeBonus } from '../game/systems.js';
import { soulsPreview, runDepth, fade, exportSave, importSave, rebirth, canRebirth, rebirthNeeded, rebirthZoneNeeded, rebirthCycleInfo, startBonus, lockSave } from '../game/state.js';
import { clickAttack, useAbility, sacrifice, goToZone, toggleFarm, revengeBoss, startZone, pickCrossroad, pickCompChoice, CROSSROAD_TIMER, riseAfterDeath, spawn } from '../game/combat.js';
import { floatText, logLine, flashRes, syncMythicAsh, attachBrandAsh } from './effects.js';
import { showDeathScreen, deathHooks } from './deathscreen.js';
import { showDrop } from './dropfx.js';
import { initStatsWindow, toggleStatsWindow, renderStatsWindow, isStatsWindowOpen } from './stats-win.js';
import { showFadeScreen, showRebirthScreen } from './lifescreens.js';
import { bossDecor, bossIntro, bossDeath } from './bossfx.js';
import { showTip, hideTip, refreshTip, initAutoTips, setTipText } from './tip.js';
import { clickBreakdown, dpsBreakdown } from '../game/systems.js';
import { renderStates, buffFrac, ICON_SKULL, ICON_DAGGER } from './states.js';
import { audioEvent, initAudio, getAudioSettings, setAudioVolume, setSfxVolume, setAmbienceVolume, setUiSfx, toggleAudioMute, onAudioChange } from './audio.js';
import { getPrefs, setPref, initPrefs, getBinds, setBind, resetBinds, formatKeyCode, setBindCapturing, isCapturingBind, UI_PRESETS, getUiTheme, setUiTheme, applyUiPreset, resetUiTheme } from './prefs.js';
import { onHeroHit, syncHeroLowHp } from './herofx.js';
import { syncEnemyHpBar } from './hpbar.js';
import { syncHeroPortraitState, resetHeroPortraitSync, triggerHeroPortraitAction } from './hero-art.js';
import { playFx, FLIGHT_MS } from './fx.js';
import { setBiomeBg, setBiomeProgress, notifyBiomeEvent } from './bg.js';
import { assets, companionAccent } from './assets.js';
import { spriteUrl } from './sprites.js';
import { STORY_EVENTS, applyChoice, describeEffects, MORAL_NAMES, dominantAxis, PATRON_FLAVOR, SPECIALS, SPECIAL_GRANTS } from '../game/story.js';

let renderImmuneAt = 0;
let lastBiomeMonsterRef = null;

let manualPaused = false;
function syncManualPauseUI() {
  const btn = $('btn-pause');
  const banner = $('pause-banner');
  const k = formatKeyCode((getBinds && getBinds().pause) || '');
  const tip = manualPaused
    ? `Продолжить бой${k && k !== '—' ? ` (${k})` : ''}`
    : `Пауза боя${k && k !== '—' ? ` (${k})` : ''}`;
  if (btn) {
    btn.classList.toggle('active', manualPaused);
    btn.setAttribute('aria-pressed', String(manualPaused));
    btn.setAttribute('aria-label', manualPaused ? 'Продолжить бой' : 'Пауза боя');
    btn.title = tip;
  }
  if (banner) banner.classList.toggle('hidden', !manualPaused);
  if (document.body) document.body.classList.toggle('combat-paused', manualPaused);
}
function toggleManualPause() {
  manualPaused = !manualPaused;
  syncManualPauseUI();
}

// Единая проверка паузы боя (ручная пауза или открытые окна героя: Таланты, Покровители, Снаряжение, Характеристики):
// блокирует и тики симуляции, и ручные клики/умения/переходы по зонам — защита от эксплойта паузы.
export function isCombatUiPaused() {
  if (manualPaused) return true;
  const ov = document.getElementById('overlay');
  if (ov && !ov.classList.contains('hidden') && (ov.dataset.kind === 'talents' || ov.dataset.kind === 'patrons')) return true;
  const gw = document.getElementById('gear-win');
  if (gw && !gw.classList.contains('hidden')) return true;
  const sw = document.getElementById('stats-win');
  if (sw && !sw.classList.contains('hidden')) return true;
  return false;
}

// дар выбора по таблице GRANTS (для показа в исходе)
function SPECIAL_GRANTS_LOCAL(evId, idx) {
  return SPECIAL_GRANTS[evId] && SPECIAL_GRANTS[evId][idx];
}

const _elCache = new Map();
const $ = id => {
  let el = _elCache.get(id);
  if (el && el.isConnected) return el;
  el = document.getElementById(id);
  if (el) _elCache.set(id, el);
  else _elCache.delete(id);
  return el;
};

const _rmq = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
let reduceMotion = !!(_rmq && _rmq.matches);
if (_rmq && _rmq.addEventListener) _rmq.addEventListener('change', e => { reduceMotion = e.matches; });

function restartClass(el, ...cls) {
  if (!el) return;
  el.classList.remove(...cls);
  requestAnimationFrame(() => { if (el.isConnected) el.classList.add(...cls); });
}

let activeTab = 'party';
let cachedMonsterRef = null;
let autoLootOpen = false;
let tabBtnList = [];
let tabBtnMap = {};
let abBtnMap = new Map();
let eyesDirty = true;
let lastGearKey = '';
let lastZsKey = '', lastZsVal = null, lastZsAt = 0;
let lastHintT = -1e9, lastHintKey = '';
let lastTalKey = '', lastTalVal = false;

const TABS = [
  { id: 'party', name: 'Отряд' },
  { id: 'camp', name: 'Лагерь' },
  { id: 'forge', name: 'Кузня' },
  { id: 'book', name: 'Книга' },
  { id: 'scars', name: 'Шрамы' },
];
if (!TABS.some(t => t.id === activeTab)) activeTab = 'party';

export function initUI(s) {
  const tabs = $('tabs');
  tabBtnList = [];
  tabBtnMap = {};
  for (const t of TABS) {
    const b = document.createElement('button');
    b.textContent = t.name;
    b.dataset.tab = t.id;
    b.addEventListener('click', () => {
      if (activeTab === t.id) return;
      activeTab = t.id;
      restartClass($('tab-body'), 'tab-swap');
      renderTab(s);
    });
    tabs.appendChild(b);
    tabBtnList.push(b);
    tabBtnMap[t.id] = b;
  }
  buildHeroPanel(s);
  initGearWindow(s);
  initStatsWindow(s);
  buildKillDots();
  buildAbilityBar(s);
  setHudIcons();
  initEyes(s);

  $('tab-body').addEventListener('click', e => handleTabAction(s, e));
  $('enemy').addEventListener('click', () => { if (isCombatUiPaused()) return; clickAttack(s); syncEnemyHpBar(s); updateKillDots(s, s.monster); });
  initHotkeys(s);
  initAutoTips();
  for (const [id, build] of [['v-dps', clickDpsBuild(() => dpsTip(s))], ['v-click', clickDpsBuild(() => clickTip(s))]]) {
    const box = $(id).parentElement; box.removeAttribute('title'); box.classList.add('has-tip');
    box.addEventListener('mouseenter', () => showTip(box, build, 'bottom'));
    box.addEventListener('mouseleave', hideTip);
  }
  { const mechs = $('boss-mechs');
    mechs.addEventListener('mouseover', (e) => { const sp = e.target.closest('.boss-mech'); if (sp) showTip(sp, () => mechTip(s, sp.dataset.mech), 'top'); });
    mechs.addEventListener('mouseout', (e) => { if (e.target.closest('.boss-mech') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.boss-mech') === e.target.closest('.boss-mech'))) hideTip(); }); }
  initPrefs();
  initAudio(s);
  { // Кнопки сворачивания боковых панелей за экран
    const layout = $('layout');
    const bL = $('btn-hide-left'), bR = $('btn-hide-right');
    const syncPanels = () => {
      const p = getPrefs();
      if (layout) {
        layout.classList.toggle('hide-left', !!p.hideLeftPanel);
        layout.classList.toggle('hide-right', !!p.hideRightPanel);
      }
      if (bL) bL.setAttribute('aria-expanded', String(!p.hideLeftPanel));
      if (bR) bR.setAttribute('aria-expanded', String(!p.hideRightPanel));
    };
    syncPanels();
    const toggleSide = (key) => {
      setPref(key, !getPrefs()[key]);
      syncPanels();
      setTimeout(() => window.dispatchEvent(new Event('resize')), 500);
    };
    if (bL) bL.addEventListener('click', () => toggleSide('hideLeftPanel'));
    if (bR) bR.addEventListener('click', () => toggleSide('hideRightPanel'));
    // Плавное выдвижение кнопок только когда курсор рядом с краем панели
    if (layout && (bL || bR)) {
      const updateNear = (e) => {
        const r = layout.getBoundingClientRect();
        const midY = r.top + r.height * 0.5;
        const nearY = Math.abs(e.clientY - midY) < 95;
        const p = getPrefs();
        if (bL) {
          const lx = r.left + (p.hideLeftPanel ? 0 : 270);
          bL.classList.toggle('near', nearY && Math.abs(e.clientX - lx) < 56);
        }
        if (bR) {
          const rx = r.right - (p.hideRightPanel ? 0 : 350);
          bR.classList.toggle('near', nearY && Math.abs(e.clientX - rx) < 56);
        }
      };
      const clearNear = () => {
        if (bL) bL.classList.remove('near');
        if (bR) bR.classList.remove('near');
      };
      window.addEventListener('pointermove', updateNear, { passive: true });
      document.documentElement.addEventListener('mouseleave', clearNear, { passive: true });
    }
  }
  $('btn-fade').addEventListener('click', () => showFadeOverlay(s));
  const memBtn = $('btn-memorial');
  if (memBtn) memBtn.addEventListener('click', () => showMemorialModal(s));
  const rbSeal = $('rb-seal');
  if (rbSeal) {
    rbSeal.addEventListener('click', () => showRebirthInfoModal(s));
    rbSeal.addEventListener('mouseenter', () => showTip(rbSeal, () => rebirthSealTip(s), 'bottom'));
    rbSeal.addEventListener('mouseleave', hideTip);
  }
  const btnPause = $('btn-pause');
  if (btnPause) {
    btnPause.addEventListener('click', () => toggleManualPause());
    syncManualPauseUI();
  }
  const btnSettings = $('btn-settings');
  if (btnSettings) btnSettings.addEventListener('click', () => showSettingsModal(s));

  // закрытие плавающих окон «Снаряжение» и «Характеристики» кликом в пустое место вне окна
  {
    let downOutside = false;
    const isWinOrAllowed = (t) => !t || !t.closest || !!t.closest('#gear-win, #stats-win, #btn-gear, #btn-stats, #btn-pause, #tip, #overlay, #drop-win, #death-screen');
    document.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) { downOutside = false; return; }
      const gw = $('gear-win'), sw = $('stats-win');
      const anyOpen = (gw && !gw.classList.contains('hidden')) || (sw && !sw.classList.contains('hidden'));
      downOutside = anyOpen && !isWinOrAllowed(e.target);
    }, true);
    document.addEventListener('click', (e) => {
      if (!downOutside) return;
      downOutside = false;
      const gw = $('gear-win'), sw = $('stats-win');
      const gwOpen = gw && !gw.classList.contains('hidden');
      const swOpen = sw && !sw.classList.contains('hidden');
      if (!gwOpen && !swOpen) return;
      if (isWinOrAllowed(e.target)) return;
      if (gwOpen) toggleGearWindow(s, false);
      if (swOpen) toggleStatsWindow(s, false);
      // клик в пустое место над врагом не должен наносить удар
      if (e.target && e.target.closest && e.target.closest('#enemy')) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  // навигация по зонам: назад всегда, вперёд до runMaxZone; замок фарма; реванш
  $('btn-zprev').addEventListener('click', () => { if (!isCombatUiPaused()) goToZone(s, s.zone - 1); });
  $('btn-znext').addEventListener('click', () => { if (!isCombatUiPaused()) goToZone(s, s.zone + 1); });
  $('btn-farm').addEventListener('click', () => { toggleFarm(s); renderDynamic(s); });
  $('btn-revenge').addEventListener('click', () => { if (!isCombatUiPaused()) revengeBoss(s); });
  const zsLine = $('zone-stats-line');
  const zsDetail = $('zone-stats-detail');
  let canDispTrans;
  const canTransitionDisplay = () => {
    if (canDispTrans !== undefined) return canDispTrans;
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) return (canDispTrans = false);
    const p = document.createElement('div');
    p.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(p);
    getComputedStyle(p).display;
    p.style.display = 'none';
    canDispTrans = getComputedStyle(p).display === 'block';
    p.remove();
    return canDispTrans;
  };
  zsLine.addEventListener('click', async () => {
    const isOpen = !zsDetail.classList.contains('hidden') && !zsDetail.hasAttribute('data-closing');
    if (isOpen) {
      zsLine.classList.remove('open');
      if (canTransitionDisplay()) {
        zsDetail.classList.add('hidden');
      } else {
        zsDetail.setAttribute('data-closing', '');
        const anims = zsDetail.getAnimations();
        if (anims.length) await Promise.race([Promise.allSettled(anims.map(a => a.finished)), new Promise(r => setTimeout(r, 400))]);
        if (zsDetail.hasAttribute('data-closing')) {
          zsDetail.removeAttribute('data-closing');
          zsDetail.classList.add('hidden');
        }
      }
    } else {
      zsDetail.removeAttribute('data-closing');
      zsDetail.classList.remove('hidden');
      zsLine.classList.add('open');
      renderDynamic(s);
    }
  });

  renderTab(s);
  maybeShowClass(s);
}

// иконки ресурсов в топбаре и полосах героя (текст-фолбэк, пока PNG не загружен)
function setHudIcons() {
  const put = (id, key) => { const el = $(id); if (el) el.innerHTML = assets.hud(key).icon; };
  put('ic-souls', 'soul_gem'); put('ic-gold', 'gold'); put('ic-fade', 'soul_gem');
}

// перерисовать статичное искусство после загрузки PNG-пака (вызывается из main.js)
export function refreshArt(s) {
  if (s.monster && s.monster === cachedMonsterRef) {
    const icon = $('enemy-icon');
    if (icon) icon.innerHTML = assets.mobIcon(s.monster.iconId, s.monster.boss);
  }
  const faceEl = $('hero-face');
  if (faceEl) faceEl.dataset.cls = '';
  const crEl = $('crossroad');
  if (crEl) crEl.dataset.key = '';
  const bmEl = $('boss-mechs');
  if (bmEl) bmEl.dataset.html = '';
  resetHeroPortraitSync();
  eyesDirty = true;
  lastGearKey = '';
  lastGearHtml = '';
  lastTabHtml = '';
  setHudIcons();
  buildAbilityBar(s);
  renderDynamic(s);
  renderTab(s);
  // окно выбора класса, открытое до загрузки спрайтов, перерисовать с новыми портретами
  const ov = $('overlay');
  if (!ov.classList.contains('hidden') && ov.dataset.kind === 'class') showClassOverlay(s);
}

// живые глаза портрета героя. Один rAF-цикл (~30 Гц, пауза при скрытой вкладке) на все .dg-sil:
let eyeSquint = 0;
let eyeSurge = 0;
let eyeFlinch = 0;

function pulseHeroEyes(kind) {
  if (kind === 'attack') eyeSquint = Math.max(eyeSquint, 0.32);
  else if (kind === 'crit') { eyeSquint = Math.max(eyeSquint, 0.58); eyeSurge = Math.max(eyeSurge, 0.45); }
  else if (kind === 'cast') { eyeSurge = 0.85; eyeSquint = 0; }
  else if (kind === 'hurt') { eyeFlinch = 0.85; }
}

function initEyes(s) {
  let mx = -1, my = -1, lastMove = -1e9;
  document.addEventListener('mousemove', (e) => { mx = e.clientX; my = e.clientY; lastMove = performance.now(); }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest && e.target.closest('#enemy')) eyeSquint = Math.max(eyeSquint, 0.36);
  }, { passive: true });

  const st = new WeakMap();
  const sacc = { x: 0, y: 0, next: 0 };
  let last = performance.now();
  let sils = [], scanT = -1e9, erCache = null, rectsDirty = true;
  let rafId = 0;

  window.addEventListener('resize', () => { rectsDirty = true; }, { passive: true });

  function eyesOf(svg) {
    let o = st.get(svg);
    if (o && o.svg === svg && svg.isConnected) return o;
    const vb = svg.viewBox && svg.viewBox.baseVal;
    const vbH = (vb && vb.height) ? vb.height : 96;
    const eyes = [...svg.querySelectorAll('.hs-eye')].map(g => ({
      g,
      x: +g.dataset.x || 48,
      y: +g.dataset.y || 42,
      ry0: +g.dataset.ry || 3.7,
      pr0: +g.dataset.pr || 1.15,
      sc: +g.dataset.scale || 1,
      lid: g.querySelector('.hs-lid'), gaze: g.querySelector('.hs-gaze'),
      iris: g.querySelector('.hs-iris'), pupil: g.querySelector('.hs-pupil'),
      spec: g.querySelector('.hs-spec'), shut: g.querySelector('.hs-shut'),
    }));
    const avgY = eyes.length ? eyes.reduce((acc, e) => acc + e.y, 0) / eyes.length : 42;
    o = {
      svg, vbH, eyeYFrac: avgY / vbH,
      inBanner: !!svg.closest('#hero-face'),
      gx: 0, gy: 0, open: 1, blinkT: -1, nextBlink: performance.now() + 1200 + Math.random() * 2500, double: false,
      eyes, rect: null,
    };
    st.set(svg, o);
    return o;
  }

  function frame(now) {
    rafId = 0;
    if (document.hidden) return;
    if (now - last < 30) { rafId = requestAnimationFrame(frame); return; }
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
    last = now;
    eyeSquint = Math.max(0, eyeSquint - dt / 0.28);
    eyeSurge = Math.max(0, eyeSurge - dt / 0.42);
    eyeFlinch = Math.max(0, eyeFlinch - dt / 0.16);

    if (now > sacc.next) {
      sacc.x = (Math.random() - 0.5) * 1.1; sacc.y = (Math.random() - 0.5) * 0.7;
      sacc.next = now + 700 + Math.random() * 1300;
    }
    const idle = now - lastMove > 2500;
    const needScan = eyesDirty || now - scanT > 1600 || sils.some(svg => !svg.isConnected);
    if (needScan) {
      scanT = now;
      eyesDirty = false;
      sils = [...document.querySelectorAll('.dg-sil')];
      if (idle || !erCache || rectsDirty) {
        const enemy = $('enemy');
        erCache = enemy ? enemy.getBoundingClientRect() : null;
      }
    }
    const er = idle ? erCache : null;
    const hpFrac = s && s.hero ? Math.max(0, Math.min(1, s.hero.hp / (cachedHeroMaxHp(s) || 1))) : 1;
    const rageOn = !!(s && s.buffs && (s.buffs.rageT || 0) > 0);
    const knightDesp = !!(s && s.hero && s.hero.classId === 'knight' && hpFrac < 0.45);
    const refreshRects = rectsDirty;
    rectsDirty = false;

    for (const svg of sils) {
      const o = eyesOf(svg);
      if (!o.eyes.length) continue;
      if (refreshRects || !o.rect || !o.rect.width) o.rect = svg.getBoundingClientRect();
      const sr = o.rect;
      if (!sr.width) continue;
      const inBanner = o.inBanner;
      let tx, ty;
      if (idle && er && er.width) { tx = er.left + er.width / 2; ty = er.top + er.height / 2; }
      else if (mx >= 0) { tx = mx; ty = my; }
      else { tx = sr.left + sr.width / 2; ty = sr.top + sr.height * 0.6; }
      const ex = sr.left + sr.width * 0.5, ey = sr.top + sr.height * o.eyeYFrac;
      const dx = tx - ex, dy = ty - ey;
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 160);
      const wantX = (dx / d) * k + sacc.x * (reduceMotion ? 0 : 1);
      const wantY = (dy / d) * k + sacc.y * (reduceMotion ? 0 : 1);
      const f = 1 - Math.exp(-dt * (idle ? 5 : 16));
      o.gx += (wantX - o.gx) * f;
      o.gy += (wantY - o.gy) * f;

      if (!reduceMotion) {
        if (o.blinkT < 0 && now > o.nextBlink) { o.blinkT = 0; }
        if (o.blinkT >= 0) {
          o.blinkT += dt;
          const T = 0.15, p = o.blinkT / T;
          o.blink = p < 0.4 ? 1 - p / 0.4 : Math.min(1, (p - 0.4) / 0.6);
          if (o.blinkT >= T) {
            o.blinkT = -1; o.blink = 1;
            if (!o.double && Math.random() < 0.18) { o.double = true; o.nextBlink = now + 90; }
            else { o.double = false; o.nextBlink = now + 2200 + Math.random() * 4200; }
          }
        } else o.blink = 1;
      } else o.blink = 1;

      const localSquint = inBanner ? eyeSquint : 0;
      const localSurge = inBanner ? eyeSurge : 0;
      const localFlinch = inBanner ? eyeFlinch : 0;
      const base = 1 + (inBanner && hpFrac < 0.3 ? 0.14 : 0) + localSurge * 0.18 - (inBanner && rageOn ? 0.12 : 0);
      const flinchMult = 1 - 0.85 * Math.sin(localFlinch * Math.PI);
      const target = Math.max(0.0, Math.min(1.22, base * o.blink * flinchMult * (1 - 0.4 * localSquint)));
      o.open += (target - o.open) * (1 - Math.exp(-dt * 40));

      const shut = Math.max(0, Math.min(1, (0.35 - o.open) / 0.3)).toFixed(2);
      const pupilMult = (inBanner && (hpFrac < 0.3 || rageOn || knightDesp))
        ? 0.72
        : Math.max(0.68, 1 - 0.22 * localSquint - 0.15 * localSurge);
      const sig = `${o.open.toFixed(2)}|${o.gx.toFixed(2)}|${o.gy.toFixed(2)}|${pupilMult.toFixed(2)}|${shut}`;
      if (o.sig === sig) continue;
      o.sig = sig;
      for (const e of o.eyes) {
        const sc = e.sc;
        const ry = (e.ry0 * Math.max(0.02, o.open)).toFixed(2);
        const iris = `translate(${(o.gx * 1.95 * sc).toFixed(2)} ${(o.gy * 1.25 * sc).toFixed(2)})`;
        const pupil = `translate(${(o.gx * 2.65 * sc).toFixed(2)} ${(o.gy * 1.65 * sc).toFixed(2)})`;
        const spec = `translate(${(o.gx * 1.15 * sc).toFixed(2)} ${(o.gy * 0.75 * sc).toFixed(2)})`;
        const pr = (e.pr0 * pupilMult).toFixed(2);
        e.lid.setAttribute('ry', ry);
        e.iris.setAttribute('transform', iris);
        e.pupil.setAttribute('transform', pupil);
        e.spec.setAttribute('transform', spec);
        e.pupil.setAttribute('rx', pr);
        e.shut.setAttribute('opacity', shut);
      }
    }
    rafId = requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(rafId); rafId = 0; }
    else if (!rafId) { last = performance.now(); rafId = requestAnimationFrame(frame); }
  });
  if (!document.hidden) rafId = requestAnimationFrame(frame);
}

// ---- герой: баннер с оверлеем — портрет, бары поверх нижнего края, метки в углу ----
function buildHeroPanel(s) {
  $('hero-body').innerHTML = `
    <div class="hero-banner">
      <div class="hero-brand hidden" id="v-brand" tabindex="0"></div>
      <div class="hero-face" id="hero-face"></div>
      <div id="hero-marks" class="hero-marks"></div>
      <div class="hero-bars">
        <div class="hpbar hbar"><div id="hero-hp-ghost" class="hb-ghost"></div><div id="hero-hp-fill" class="hb-fill"></div><div id="hero-ward-fill" class="hb-ward"></div><div class="hb-lbl"><span id="hero-hp-txt"></span></div></div>
        <div class="mpbar hbar"><div id="hero-mp-ghost" class="hb-ghost"></div><div id="hero-mp-fill" class="hb-fill"></div><div class="hb-lbl"><span id="hero-mp-txt"></span></div></div>
      </div>
    </div>
    <div class="hero-class" id="v-class">Полый, не помнящий имени</div>
    <div class="class-info hidden" id="class-info"></div>
    <div class="hero-actions">
      <button class="btn" id="btn-talents">Таланты</button>
      <button class="btn" id="btn-gear">Снаряжение</button>
      <button class="btn" id="btn-patrons">Покровители</button>
      <button class="btn" id="btn-hero-details">Характеристики</button>
    </div>
  `;
  $('btn-talents').addEventListener('click', () => showTalentsOverlay(s));
  $('btn-gear').addEventListener('click', () => toggleGearWindow(s));
  const patBtn = $('btn-patrons');
  if (patBtn) patBtn.addEventListener('click', () => showPatronsModal(s));
  const brandEl = $('v-brand');
  if (brandEl) {
    const showB = () => { if (s.brand) showTip(brandEl, () => brandTip(s), 'right'); };
    brandEl.addEventListener('mouseenter', showB);
    brandEl.addEventListener('focusin', showB);
    brandEl.addEventListener('mouseleave', hideTip);
    brandEl.addEventListener('focusout', hideTip);
  }
  $('btn-hero-details').addEventListener('click', () => toggleStatsWindow(s));
}

// ---- панель способностей ----

// общий тултип: название, описание, цена и кулдаун; появление с анимацией
let skillTipEl = null;
function showSkillTip(btn, s, ab) {
  if (!skillTipEl) {
    skillTipEl = document.createElement('div');
    skillTipEl.id = 'skill-tip';
    document.body.appendChild(skillTipEl);
  }
  const lockedByPath = ab.classReq && s.hero.classId !== ab.classReq;
  const lockedByLvl = !lockedByPath && !!ab.lvlReq && (s.hero.level || 1) < ab.lvlReq;
  const pathName = lockedByPath ? (CLASSES.find(c => c.id === ab.classReq) || {}).name : null;
  const meta = lockedByPath
    ? `Требуется класс: ${pathName}`
    : lockedByLvl
      ? `Откроется на ${ab.lvlReq}-м уровне`
      : `Мана ${abilityCost(s, ab)} · КД ${abilityCd(s, ab)} с`;
  skillTipEl.innerHTML = `
    <div class="st-name">${ab.name}</div>
    <div class="st-desc">${ab.desc}</div>
    <div class="st-meta">${meta}</div>`;
  const r = btn.getBoundingClientRect();
  skillTipEl.style.left = Math.round(r.left + r.width / 2) + 'px';
  skillTipEl.style.top = Math.round(r.top - 10) + 'px';
  skillTipEl.classList.add('show');
}
function hideSkillTip() {
  if (skillTipEl) skillTipEl.classList.remove('show');
}

function tipHead(name, kind, color, icon) {
  return `<div class="it-head" style="--ic:${color}"><span class="it-ic">${icon}</span><span class="it-name">${name}</span><span class="it-kind">${kind}</span></div>`;
}

function brandTip(s) {
  const b = s.brand && BRANDS.find(x => x.id === s.brand);
  if (!b) return '';
  const pure = rebirthGiftAgg(s).purifyBrand;
  return tipHead(b.name, pure ? 'Очищенное Клеймо' : 'Клеймо Перерождения', pure ? '#e6c87a' : '#c4d0e4', assets.brand(s.brand).icon)
    + `<div class="it-desc">${pure ? (b.pureDesc || b.desc) : b.desc}</div>`
    + (pure ? `<div class="it-meta">Дар Горна IV «Очищение Клейма»: штраф полностью снят.</div>` : '');
}

function fmtMultShort(v) {
  return v >= 100 ? `×${fmt(v)}` : `×${Number(v.toFixed(v >= 10 ? 1 : 2))}`;
}

function rebirthSealTip(s) {
  const cyc = rebirthCycleInfo(s);
  const r = s.rebirths || 0;
  const impCount = (s.lifetime && Array.isArray(s.lifetime.rebornClasses)) ? s.lifetime.rebornClasses.length : 0;
  const rows = [
    ['Перерождений', String(r)],
    ['Угасания цикла', `${cyc.cur} / ${cyc.need}`, cyc.fadesOk ? 'выполнено' : `осталось ${cyc.left}`],
    ['Макс. зона цикла', `${cyc.bestZone} / ${cyc.needZone}`, cyc.zoneOk ? 'выполнено' : `ещё ${cyc.zoneLeft}`],
    ['Пепел Перерождений', `${fmtMultShort(rebirthDmgMult(s))} урон`, `${fmtMultShort(rebirthGoldMult(s))} зол. · ${fmtMultShort(rebirthSoulsMult(s))} душ`],
    ['Дары Горна', `${Math.min(r, REBIRTH_TIERS.length)} / ${REBIRTH_TIERS.length}`],
    ['Отпечатки классов', `${impCount} / ${PATH_IMPRINTS.length}`],
  ];
  return tipHead('Печать Перерождения', cyc.ready ? 'готово' : 'нажми для подробностей', cyc.ready ? '#ff8b78' : '#d2a294', ico('flame'))
    + statRows(rows)
    + `<div class="it-meta">Нажми на печать, чтобы увидеть все <b>постоянные бонусы</b>, Дары Горна и Отпечатки классов.</div>`;
}

// подсказки шапки: из чего складывается «Клик» и «DPS», и что их растит
const fx2 = (n) => (n >= 100 ? n.toFixed(0) : n.toFixed(2));
function clickDpsBuild(f) { return f; }
function statRows(rows) {
  return '<div class="it-rows">' + rows.map(([k, v, sub]) => `<div class="it-row"><span>${k}${sub ? `<i>${sub}</i>` : ''}</span><b>${v}</b></div>`).join('') + '</div>';
}
function clickTip(s) {
  const b = clickBreakdown(s);
  const rows = [
    ['Собственная сила', fmt(b.own), `Сила ${b.str} ×2${b.weaponDmg ? ' + оружие' : ''}`],
    ['Доля урона отряда', '+' + fmt(b.squad), `${(CONFIG.CLICK_DPS_SHARE * 100).toFixed(0)}% «сырого» урона отряда`],
    ['Множители', '×' + fx2(b.mult), 'таланты, предметы, класс, баффы'],
    ['Итого за клик', fmt(b.total)],
  ];
  return tipHead('Урон клика', 'из чего складывается', '#b8c4d8', ico('spark')) + statRows(rows) +
    `<div class="it-meta">Растёт, когда: <b>прокачиваешь отряд</b> (клик берёт долю его урона), <b>берёшь уровень</b> (опыт даёт убийства; +1 к Силе = +2 урона), улучшаешь <b>оружие</b> и таланты.</div>`;
}
function dpsTip(s) {
  const b = dpsBreakdown(s);
  const rows = [['Отряд', fmt(b.squad), 'компаньоны и их вехи']];
  if (b.skel > 0) rows.push(['Скелеты', fmt(b.skel), 'Некромант: +1 за каждое 3-е убийство']);
  rows.push(['Множители', '×' + fx2(b.mult), 'таланты, предметы, баффы, наставники'], ['Итого в секунду', fmt(b.total)]);
  return tipHead('Урон в секунду', 'без ваших кликов', '#9db4ff', ico('swords')) + statRows(rows) +
    `<div class="it-meta">Растёт от <b>уровней компаньонов</b> (вехи ×2 каждые 25), талантов, предметов со «скоростью» и Ярости берсерка.</div>`;
}

// C2: состояние и цвет уникальных механик Владык
function lordMechActive(m, mech) {
  const u = m.uq; if (!u) return false;
  return (mech === 'noose' && u.nooseT > 0) || (mech === 'mire' && u.mireCast > 0) || (mech === 'oath' && m.shieldHp > 0) ||
    (mech === 'silence' && u.silenceT > 0) || (mech === 'ember' && u.emberMult > 1) || (mech === 'door' && u.immuneT > 0) || (mech === 'void' && u.stacks > 1);
}
function mechColor(m, mech) {
  if (BOSS_MECHS[mech] && BOSS_MECHS[mech].unique) { const L = LORDS.find(l => l.uniq === mech); if (L) return L.col; }
  return MECH_COL[mech] || '#c9a227';
}
function lordMechTip(m, mech) {
  const u = m.uq || {}; let state = '', cls = 'off', meta = '';
  if (mech === 'noose') { if (u.nooseT > 0) { state = `Петля затянута: ещё ${u.nooseT.toFixed(1)} с, клики ×0.5`; cls = 'on'; meta = 'Бейте способностями и отрядом'; } else { state = 'Петля ослабла'; meta = 'Затянется примерно через 12 с'; } }
  else if (mech === 'mire') { if (u.mireCast > 0) { state = `Топь впитывается: ${u.mireCast.toFixed(1)} с до +6% HP`; cls = 'on'; meta = 'Крит сбивает заклинание'; } else { state = 'Топь спокойна'; meta = 'Следующее заклинание примерно через 10 с'; } }
  else if (mech === 'oath') { state = m.shieldHp > 0 ? `Дружина щитом: ${fmt(m.shieldHp)}` : 'Дружина ждёт'; cls = m.shieldHp > 0 ? 'on' : 'off'; meta = 'Встаёт на 66% и 33% здоровья; пробивайте критами'; }
  else if (mech === 'silence') { if (u.silenceT > 0) { state = `Способности молчат: ещё ${u.silenceT.toFixed(1)} с`; cls = 'on'; meta = 'Бейте кликами и отрядом'; } else { state = 'Хор слышит вас'; meta = 'Тишина возвращается каждые 15 с'; } }
  else if (mech === 'ember') { state = `Огонь ×${(u.emberMult || 1).toFixed(2)} к урону по вам`; cls = (u.emberMult || 1) > 1 ? 'on' : 'off'; meta = 'Растёт каждые 10 с: добивайте быстрее'; }
  else if (mech === 'door') { if (u.immuneT > 0) { state = `Дверь закрыта: ${u.immuneT.toFixed(1)} с неуязвим`; cls = 'on'; meta = 'Копите способности до открытия'; } else { state = 'Дверь приоткрыта'; meta = `Закроется на 75%, 50% и 25% (сработало: ${(u.fired || []).length}/3)`; } }
  else if (mech === 'void') { const st = u.stacks || 0; state = `Пустота: клики −${Math.round(st)}%`; cls = st > 1 ? 'on' : 'off'; meta = 'Растёт каждую секунду до −30%; крит возвращает силу'; }
  return { state, cls, meta };
}

// подробная подсказка механики босса: название, описание, ЖИВОЕ состояние (числа тикают, пока наведён курсор)
const MECH_COL = { shield: '#8ea4e8', rage: '#f0603c', leech: '#d0508c', window: '#f0d060' };
function mechTip(s, mech) {
  const m = s.monster, d = BOSS_MECHS[mech];
  if (!d || !m || !m.boss) return '';
  let state = '', cls = 'off', meta = '';
  if (d.unique) ({ state, cls, meta } = lordMechTip(m, mech));
  else if (mech === 'shield') {
    const max = m.shieldMax || m.maxHp * 0.3;
    if (m.shieldHp > 0) { state = `Щит цел: ${fmt(m.shieldHp)} из ${fmt(max)}`; cls = 'on'; meta = 'Пробивайте критами и способностями'; }
    else { state = 'Щит разбит'; meta = 'Теперь урон идёт прямо в здоровье'; }
  } else if (mech === 'rage') {
    if (m.hp < m.maxHp * 0.3) { state = 'Босс в ярости: таймер идёт ×2.5'; cls = 'on'; meta = 'Добивайте быстрее — время утекает'; }
    else { state = 'Пока спит'; meta = `Проснётся ниже 30% здоровья (сейчас ${Math.round(m.hp / m.maxHp * 100)}%)`; }
  } else if (mech === 'leech') {
    if (m.leechOn) { state = 'Пиявки сосут: +2% HP в секунду'; cls = 'on'; meta = 'Крит отгонит их на 3 с'; }
    else { state = 'Пиявки отогнаны'; meta = 'Ненадолго — крит держит их на расстоянии'; }
  } else if (mech === 'window') {
    if ((m.weakT || 0) > 0) { state = `Окно слабости: ещё ${m.weakT.toFixed(1)} с — урон ×3`; cls = 'on'; meta = 'Бейте сейчас!'; }
    else { state = 'Окно закрыто'; meta = 'Открывается примерно раз в 10 секунд на 4 с'; }
  }
  const col = mechColor(m, mech);
  return `<div class="it-head" style="--ic:${col}"><span class="it-ic">${assets.hud('boss_' + mech).icon}</span><span class="it-name">${d.name}</span><span class="it-kind">способность босса</span></div>` +
    `<div class="it-desc">${d.desc}</div><div class="it-state ${cls}" style="--ic:${col}">${state}</div>${meta ? `<div class="it-meta">${meta}</div>` : ''}`;
}

function toggleGameFullscreen() {
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEl) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) Promise.resolve(exit.call(document)).catch(() => {});
  } else {
    const root = document.documentElement;
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (req) {
      try {
        Promise.resolve(req.call(root, { navigationUI: 'hide' })).catch(() => {});
      } catch {
        Promise.resolve(req.call(root)).catch(() => {});
      }
    }
  }
}

// ---- горячие клавиши: настраиваются в «Настройки → Управление», цифры — выбор в дилеммах/перекрёстках/классах, Esc — закрыть окно ----
function initHotkeys(s) {
  document.addEventListener('keydown', (e) => {
    if (isCapturingBind()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const binds = getBinds();
    const code = e.code;
    if (binds.fullscreen && code === binds.fullscreen) {
      e.preventDefault();
      if (!e.repeat) toggleGameFullscreen();
      return;
    }
    const ov = $('overlay');
    const overlayOpen = !ov.classList.contains('hidden');
    if (e.key === 'Escape') {
      const close = overlayOpen && ov.querySelector('[data-modal-close]');
      if (close) { close.click(); e.preventDefault(); return; }
      const gw = $('gear-win');
      const gearOpen = !overlayOpen && gw && !gw.classList.contains('hidden');
      const statsOpen = !overlayOpen && isStatsWindowOpen();
      if (gearOpen || statsOpen) {
        if (gearOpen) toggleGearWindow(s, false);
        if (statsOpen) toggleStatsWindow(s, false);
        e.preventDefault();
      }
      return;
    }
    const digit = /^[1-9]$/.test(e.key) ? +e.key : 0;
    if (overlayOpen) {
      if (digit) {
        const items = [...ov.querySelectorAll('.story-choice:not(:disabled), .class-card:not(.cc-locked):not(:disabled)')];
        if (items[digit - 1]) { items[digit - 1].click(); e.preventDefault(); }
      } else if (e.key === 'Enter' && ov.querySelector('#btn-story-ok, #btn-away-ok')) {
        ov.querySelector('#btn-story-ok, #btn-away-ok').click(); e.preventDefault();
      }
      return;
    }
    if (e.key === 'Enter') {   // D4: Enter подтверждает выбранный путь порога
      const cf = document.querySelector('#compchoice:not(.hidden) .th-confirm:not([disabled])');
      if (cf) { cf.click(); e.preventDefault(); return; }
    }
    if (digit) {
      const cr = [...document.querySelectorAll('#crossroad:not(.hidden) [data-cr]')];
      const cc = [...document.querySelectorAll('#compchoice:not(.hidden) [data-ab]')];
      const pick = cr.length ? cr : cc;
      if (pick.length) { if (pick[digit - 1]) { pick[digit - 1].click(); e.preventDefault(); } return; }
    }
    if (!code) return;
    if (binds.pause && code === binds.pause) { if (!e.repeat) toggleManualPause(); e.preventDefault(); return; }
    if (binds.gear && code === binds.gear) { toggleGearWindow(s); e.preventDefault(); return; }
    if (binds.talents && code === binds.talents) { showTalentsOverlay(s); e.preventDefault(); return; }
    if (binds.memorial && code === binds.memorial) { showMemorialModal(s); e.preventDefault(); return; }
    if (binds.zonePrev && code === binds.zonePrev) { if (!isCombatUiPaused()) goToZone(s, s.zone - 1); e.preventDefault(); return; }
    if (binds.zoneNext && code === binds.zoneNext) { if (!isCombatUiPaused()) goToZone(s, s.zone + 1); e.preventDefault(); return; }
    if (binds.farmLock && code === binds.farmLock) { toggleFarm(s); renderDynamic(s); e.preventDefault(); return; }
    if (binds.attack && code === binds.attack) {
      if (!e.repeat && !isCombatUiPaused()) { clickAttack(s); syncEnemyHpBar(s); updateKillDots(s, s.monster); }
      e.preventDefault();
      return;
    }
    for (let i = 1; i <= 5; i++) {
      if (binds['ab' + i] && code === binds['ab' + i]) {
        const btn = document.querySelectorAll('#abilities .ab-btn:not(.hidden)')[i - 1];
        if (btn) { btn.click(); e.preventDefault(); }
        return;
      }
    }
  });
}

// ---- D4: окно порога ----
function previewMilestone(s, compId, lvl, pick) {
  const ch = (s.companionChoices[compId] = s.companionChoices[compId] || {});
  const had = ch[lvl];
  const dps0 = autoDps(s), clk0 = clickDamage(s);
  ch[lvl] = pick; const dps1 = autoDps(s), clk1 = clickDamage(s);
  if (had === undefined) delete ch[lvl]; else ch[lvl] = had;
  return { dps0, dps1, clk0, clk1 };
}
function buildThresholdWindow(s, el) {
  const { compId, lvl } = s.compChoice;
  const c = COMPANIONS.find(x => x.id === compId);
  const ms = COMPANION_MILESTONES[compId][MILESTONE_LEVELS.indexOf(lvl)];
  const acc = companionAccent(compId);
  const pv = { a: previewMilestone(s, compId, lvl, 'a'), b: previewMilestone(s, compId, lvl, 'b') };
  const line = (p) => {
    const d = ((p.dps1 / (p.dps0 || 1) - 1) * 100), k = ((p.clk1 / (p.clk0 || 1) - 1) * 100);
    return `<span class="th-pv">Урон отряда: ${fmt(p.dps0)} → <b>${fmt(p.dps1)}</b>${d > 0.05 ? ` (+${d.toFixed(0)}%)` : ''}</span>${k > 0.05 ? `<span class="th-pv">Клик: ${fmt(p.clk0)} → <b>${fmt(p.clk1)}</b> (+${k.toFixed(0)}%)</span>` : ''}`;
  };
  const evoOld = assets.companion(compId, lvl - 1).icon, evoNew = assets.companion(compId, lvl).icon;
  el.style.setProperty('--cc', acc);
  el.innerHTML = `<div class="th-backdrop"></div><div class="th-flash"></div>
    <div class="th-window" role="dialog" aria-label="Порог ${c.name}">
      <div class="th-eyebrow">ПОРОГ · УРОВЕНЬ ${lvl}</div>
      <div class="th-evo"><span class="th-old">${evoOld}</span><span class="th-arrow">${ico('spark')}</span><span class="th-new">${evoNew}</span></div>
      <div class="th-name">${c.name}</div>
      <div class="th-sub">Существо меняется. Выберите, чем оно станет для отряда.</div>
      <div class="th-cards">
        <button class="th-card" data-ab="a"><span class="th-key">1</span><span class="th-title">Личная сила</span>
          <span class="th-pro">+ ${ms.al}</span>${line(pv.a)}<span class="th-con">− Остальным ничего не достаётся</span></button>
        <button class="th-card" data-ab="b"><span class="th-key">2</span><span class="th-title">Дар отряду</span>
          <span class="th-pro">+ ${ms.bl}</span>${line(pv.b)}<span class="th-con">− Её собственный урон не растёт</span></button>
      </div>
      <button class="btn gold th-confirm" disabled>Выберите путь</button>
      <div class="th-timer"><svg viewBox="0 0 36 36"><circle class="th-ring-bg" cx="18" cy="18" r="16"/><circle class="th-ring-fg" cx="18" cy="18" r="16" style="stroke-dasharray:100.5;stroke-dashoffset:0"/></svg>
        <span>Автовыбор через <b>${Math.ceil(s.compChoice.timer)}</b> с: будет взят отмеченный путь, иначе A.</span></div>
    </div>`;
  audioEvent(null, { t: 'threshold' });
  const pick = (ab) => {
    s.compChoice && (s.compChoice.sel = ab);
    el.querySelectorAll('.th-card').forEach(b => b.classList.toggle('sel', b.dataset.ab === ab));
    const cf = el.querySelector('.th-confirm'); cf.disabled = false; cf.textContent = `Принять путь ${ab.toUpperCase()}`;
  };
  el.querySelectorAll('.th-card').forEach(b => b.addEventListener('click', () => pick(b.dataset.ab)));
  el.querySelector('.th-confirm').addEventListener('click', () => { if (s.compChoice && s.compChoice.sel) pickCompChoice(s, s.compChoice.sel); });
  el.querySelector('.th-backdrop').addEventListener('click', e => e.stopPropagation());   // клик мимо окна не закрывает его
}

function buildAbilityBar(s) {
  const bar = $('abilities');
  bar.innerHTML = '';
  abBtnMap.clear();
  const sealUrl = spriteUrl('hud', 'skill_seal') || 'assets/img/hud/skill_seal.png?v=2';
  let visAbIdx = 0;
  for (let i = 0; i < ABILITIES.length; i++) {
    const ab = ABILITIES[i];
    const hideByClass = !!ab.classReq && s.hero.classId !== ab.classReq;
    if (!hideByClass) visAbIdx++;
    const b = document.createElement('button');
    b.className = 'ab-btn' + (hideByClass ? ' hidden' : '');
    b.dataset.ab = ab.id;
    const a = assets.ability(ab.id);
    b.innerHTML = `
      <div class="ab-fill"></div>
      <span class="ab-icon">${a.icon}</span>
      <span class="ab-cd"></span>
      <span class="ab-cost"></span>
      <span class="ab-lock"><img class="ab-seal-img" src="${sealUrl}" alt="" draggable="false" aria-hidden="true"></span>
      <span class="ab-key">${hideByClass ? '' : visAbIdx}</span>`;
    b.addEventListener('click', () => { if (!isCombatUiPaused() && useAbility(s, ab.id)) { syncEnemyHpBar(s); updateKillDots(s, s.monster); } });
    b.addEventListener('mouseenter', () => showSkillTip(b, s, ab));
    b.addEventListener('mouseleave', hideSkillTip);
    bar.appendChild(b);
    abBtnMap.set(ab.id, {
      btn: b,
      fill: b.querySelector('.ab-fill'),
      cd: b.querySelector('.ab-cd'),
      cost: b.querySelector('.ab-cost'),
      key: b.querySelector('.ab-key'),
    });
  }
}

// ---- иконки шапки зоны (SVG вместо эмодзи: единый стиль с остальным интерфейсом) ----
const ZI = {
  get lockOpen() { return `<img class="zctl-ic" src="${spriteUrl('hud', 'farm_open') || 'assets/img/hud/farm_open.png'}" alt="" draggable="false" aria-hidden="true">`; },
  get lockShut() { return `<img class="zctl-ic" src="${spriteUrl('hud', 'farm_locked') || 'assets/img/hud/farm_locked.png'}" alt="" draggable="false" aria-hidden="true">`; },
  get coin() { return assets.hud('gold').icon; },
  get xp() { return assets.hud('xp').icon; },
  get chest() { return assets.hud('chest').icon; },
  info: '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>',
};

function buildKillDots(n = CONFIG.KILLS_PER_ZONE) {
  const dots = $('kill-dots');
  if (!dots) return;
  dots.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const d = document.createElement('i');
    d.style.setProperty('--i', i); // каскадные задержки дыхания/волны
    dots.appendChild(d);
  }
}

// ромбики прогресса зоны: в обычной зоне — счёт убийств, в боссовой —
// остаток времени босса (ромбы гаснут, пока тикает таймер до расплаты)
let zoneShown = 0;
let killDotsKey = '';
let killDotsLit = 0;
function updateKillDots(s, m) {
  const n = killsPerZone(s);
  const dots = $('kill-dots');
  if (!dots) return;
  if (dots.children.length !== n) {
    buildKillDots(n);
    killDotsKey = '';
  }
  const isBoss = m ? !!m.boss : (s.zone % CONFIG.BOSS_EVERY === 0);
  const raging = !!(m && m.boss && m.mechs && m.mechs.includes('rage') && m.hp < m.maxHp * 0.3);
  const lit = isBoss
    ? (m ? Math.ceil(Math.max(0, s.bossTimer) / CONFIG.BOSS_TIMER_SEC * n) : (s.crossroad ? 0 : n))
    : Math.min(n, s.killsInZone);
  const key = (isBoss ? (raging ? 'raging' : 'boss') : 'kills') + '|' + lit + '|' + n;
  if (key === killDotsKey) return;
  const prevKey = killDotsKey;
  const prevLit = killDotsLit;
  killDotsKey = key;
  killDotsLit = lit;

  dots.title = isBoss
    ? (m ? `Босс: ${Math.ceil(s.bossTimer)} с до расплаты — ромбы гаснут` : 'Босс зоны')
    : `Убийства: ${s.killsInZone}/${n} — затем ${s.zone % CONFIG.BOSS_EVERY === 0 ? 'босс' : 'Страж зоны'}`;
  dots.classList.toggle('boss', isBoss);
  dots.classList.toggle('raging', raging);
  const trackPct = n > 1 ? Math.min(100, (Math.max(0, lit - 1) / (n - 1)) * 100) : 0;
  dots.style.setProperty('--kd-pct', trackPct.toFixed(1) + '%');
  for (let i = 0; i < n; i++) {
    const d = dots.children[i];
    d.classList.toggle('on', i < lit);
    d.classList.toggle('next', !isBoss && i === lit);
  }
  // залив новых ромбов — со вспышкой; не при смене режима (вход в босса и т.п.)
  if (lit > prevLit && prevKey.startsWith('kills') && key.startsWith('kills')) {
    for (let i = prevLit; i < lit; i++) {
      const d = dots.children[i];
      restartClass(d, 'pop');
      clearTimeout(d._popT);
      d._popT = setTimeout(() => d.classList.remove('pop'), 1050);
    }
  }
}

// световая волна по ряду ромбов: зона зачищена / переход
function sweepKillDots() {
  const dots = $('kill-dots');
  restartClass(dots, 'sweep');
  killDotsKey = ''; // классы on/next переставятся на следующем тике
  clearTimeout(sweepKillDots.t);
  sweepKillDots.t = setTimeout(() => dots.classList.remove('sweep'), 1100);
}

// ---- динамическое обновление (каждый тик) ----
// запись в DOM только при изменении: избегаем лишней инвалидации стилей и раскладки
function setTxt(el, v) { if (!el) return; v = String(v); if (el.textContent !== v) el.textContent = v; }
function setTitle(el, v) { setTipText(el, v); }
function setWidth(el, v) { if (!el) return; if (el.style.width !== v) el.style.width = v; }
function setHeight(el, v) { if (!el) return; if (el.style.height !== v) el.style.height = v; }

const STATE_BUFFS = [
  { k: 'bloodoathT', id: 'bloodoath', name: 'Кровавый обет', sub: '×2 клик · −50% урона', color: '#d9483b', desc: 'Клики бьют вдвое сильнее, а враги наносят герою вдвое меньше урона.' },
  { k: 'shadowstepT', id: 'shadowstep', name: 'Шаг сквозь тень', sub: '+50% крит · +1× крит', color: '#6ea8f0', desc: 'Шанс крита выше на 50%, а множитель крита усилен на +1×.' },
  { k: 'rageT', id: 'rage', name: 'Ярость берсерка', sub: '×4 урон кликов', color: '#e8603c', desc: 'Клики бьют вчетверо сильнее, а отряд получает +25% к урону.' },
  { k: 'greedT', id: 'greed', name: 'Взгляд Скупца', sub: '×2 золото', color: '#e0b838', desc: 'Всё золото с убийств удваивается.' },
  { k: 'breathT', id: 'breath', name: 'Последний вздох', sub: 'неуязвим', color: '#7fe8b8', desc: 'Пока длится вздох, урон по герою не проходит.' },
  { k: 'riseT', id: 'rise', name: 'Восстание', sub: '×2 урон скелетов', color: '#b890ff', desc: 'Скелеты бьют вдвое сильнее.' },
  { k: 'castFrenzyT', talIcon: 'flame', name: 'Пыл чар', sub: '+80% отряд · +25% крит', color: '#e8a840', desc: 'Талант «Пыл заклинаний»: отряд бьёт на 80% сильнее, а шанс крита выше на 25%.' },
  { k: 'ironWillT', talIcon: 'shield', name: 'Возмездие', sub: '+50% урон · +25% крит', color: '#d85c48', desc: 'Талант «Панцирь ярости»: клики и отряд сильнее на 50%, шанс крита выше на 25%.' },
  { k: 'altarGraceT', talIcon: 'candle', name: 'Благодать Алтаря', sub: '+100% золото · +60% клик', color: '#e6c048', desc: 'Талант «Золотая благодать»: золото удвоено, а клики бьют на 60% сильнее.' },
];

export function renderDynamic(s, preMaxHp) {
  const _pr = getPrefs();
  if (_pr.devInfGold && s.gold < 1e15) s.gold = 1e15;
  if (_pr.devInfSteel && (s.steel || 0) < 1e9) s.steel = 1e9;
  withStatCache(s, () => renderDynamicInner(s, preMaxHp));
}
function renderDynamicInner(s, preMaxHp) {
  renderMemorialBar(s);
  renderRebirthSeal(s);
  setTxt($('v-gold'), fmt(s.gold));
  setTxt($('v-zone2'), s.zone);
  const dpsNow = autoDps(s);
  const clkNow = clickDamage(s);
  setTxt($('v-dps'), fmt(dpsNow));
  setTxt($('v-click'), fmt(clkNow));
  const preview = soulsPreview(s);
  setTxt($('v-fade'), fmt(preview));
  const fadeBtn = $('btn-fade');
  const canFade = preview >= 1;
  const wasReady = fadeBtn.classList.contains('fade-ready');
  if (fadeBtn.disabled !== !canFade) fadeBtn.disabled = !canFade;
  fadeBtn.classList.toggle('fade-ready', canFade);
  if (canFade && !wasReady && fadeBtn.dataset.seenInit) {
    fadeBtn.classList.remove('fade-unlock');
    void fadeBtn.offsetWidth;
    fadeBtn.classList.add('fade-unlock');
    clearTimeout(fadeBtn._ulT);
    fadeBtn._ulT = setTimeout(() => fadeBtn.classList.remove('fade-unlock'), 1200);
  }
  fadeBtn.dataset.seenInit = '1';

  // герой
  const maxHp = preMaxHp || heroMaxHp(s);
  const gMult = goldMult(s);
  const xMult = xpMult(s);
  renderStatsWindow(s);
  const hpFill = $('hero-hp-fill');
  const wardFill = $('hero-ward-fill');
  const hpBarEl = hpFill.parentElement;
  const wardVal = Math.max(0, s.ward || 0);
  const hpCur = Math.max(0, s.hero.hp);
  const barDenom = Math.max(1, maxHp, hpCur + wardVal);
  const hpNumPct = Math.max(0, Math.min(100, (hpCur / barDenom) * 100));
  const wardPct = wardVal >= 1 ? Math.max(0, Math.min(100 - hpNumPct, (wardVal / barDenom) * 100)) : 0;
  setWidth(hpFill, hpNumPct.toFixed(1) + '%');
  if (wardFill) {
    const wl = hpNumPct.toFixed(1) + '%';
    const ww = wardPct.toFixed(1) + '%';
    if (wardFill.style.left !== wl) wardFill.style.left = wl;
    if (wardFill.style.width !== ww) wardFill.style.width = ww;
    wardFill.classList.toggle('on', wardPct > 0.2);
  }
  hpBarEl.classList.toggle('has-ward', wardPct > 0.2);
  heroGhost('hp', hpNumPct);
  const hpFrac = s.hero.hp > 0 ? s.hero.hp / maxHp : 0;
  hpBarEl.classList.toggle('low', s.hero.hp > 0 && hpFrac < 0.35);
  hpBarEl.classList.toggle('crit', s.hero.hp > 0 && hpFrac < 0.18);
  syncHeroLowHp(s, maxHp);
  {
    const mdps = s.monster ? monsterDmgPerSec(s, s.monster) : 0;
    const hpTxtEl = $('hero-hp-txt');
    const hpStr = wardVal >= 1
      ? `${fmt(hpCur)} <em class="hb-ward-n">+${fmt(Math.floor(wardVal))}</em> / ${fmt(maxHp)}`
      : `${fmt(hpCur)} / ${fmt(maxHp)}`;
    if (hpTxtEl && hpTxtEl.dataset.v !== hpStr) {
      hpTxtEl.dataset.v = hpStr;
      hpTxtEl.innerHTML = hpStr;
    }
    const wardTip = wardVal >= 1 ? ` Барьер: ${fmt(Math.floor(wardVal))} (поглощает урон до HP).` : '';
    setTitle(hpBarEl, (mdps > 0 ? `Враг бьёт в среднем ${fmt(mdps)} здоровья в секунду. Регенерация: ${fmt(maxHp * CONFIG.HERO_REGEN_PCT)}/с.` : '') + wardTip);
  }
  const mMax = manaMax(s);
  const mpNumPct = Math.min(100, (s.hero.mana || 0) / mMax * 100);
  setWidth($('hero-mp-fill'), mpNumPct.toFixed(1) + '%');
  heroGhost('mp', mpNumPct);
  setTxt($('hero-mp-txt'), s.hero.classId ? `${Math.floor(s.hero.mana || 0)} / ${mMax}` : 'С выбором класса');
  const need = xpNeed(s.hero.level);
  const xpPct = Math.max(0, Math.min(100, (s.hero.xp / need) * 100));
  const xpBar = $('hero-xp-bar');
  if (xpBar) {
    const hasPrev = xpBar.dataset.xp !== undefined;
    const prevXp = Number(xpBar.dataset.xp || 0);
    const prevLvl = Number(xpBar.dataset.lvl || s.hero.level);
    const gainEl = $('hero-xp-gain');
    const lvlUp = hasPrev && s.hero.level > prevLvl;
    const xpGained = hasPrev && (s.hero.xp > prevXp || lvlUp);

    if (xpGained) {
      const gained = lvlUp ? s.hero.xp : s.hero.xp - prevXp;
      if (gainEl && gained > 0) {
        setTxt(gainEl, `+${fmt(gained)}`);
        restartClass(gainEl, 'on');
        clearTimeout(gainEl._t);
        gainEl._t = setTimeout(() => gainEl.classList.remove('on'), 1550);
      }
    }

    if (reduceMotion || xpPhys.cur < 0) {
      xpPhys.cur = xpPhys.target = xpPct;
      xpPhys.vel = 0;
      xpPhys.need = need;
      xpPhys.targetXp = s.hero.xp;
      setXpBarPct(xpPct, true);
      applyXpReadout(xpPct, need, s.hero.xp, true);
    } else if (!xpPhys.lvlPeak && (s.hero.xp !== prevXp || s.hero.level !== prevLvl)) {
      xpPhys.target = xpPct;
      xpPhys.need = need;
      xpPhys.targetXp = s.hero.xp;
      setXpBarPct(xpPct, false);
      kickXpLoop();
    } else if (xpPhys.lvlPeak) {
      xpPhys.need = need;
      xpPhys.targetXp = s.hero.xp;
    }

    const sxp = String(s.hero.xp), slvl = String(s.hero.level);
    if (xpBar.dataset.xp !== sxp) xpBar.dataset.xp = sxp;
    if (xpBar.dataset.lvl !== slvl) xpBar.dataset.lvl = slvl;
  }
  setTxt($('v-hero-lvl'), s.hero.level);
  const xpTip = $('hero-xp-tip');
  if (xpTip) {
    const curXp = Math.max(0, Math.floor(s.hero.xp || 0));
    const needXp = Math.max(1, Math.ceil(need));
    const remXp = Math.max(0, needXp - curXp);
    const tipKey = `${s.hero.level}:${curXp}:${needXp}`;
    if (xpTip.dataset.k !== tipKey) {
      xpTip.dataset.k = tipKey;
      const fmtXp = (v) => v >= 1e6 ? fmt(v) : v.toLocaleString('ru-RU');
      xpTip.innerHTML = `<span class="xpdt-h">Уровень ${s.hero.level}</span>`
        + `<span class="xpdt-r"><span>Опыт</span><b>${fmtXp(curXp)} / ${fmtXp(needXp)}</b></span>`
        + `<span class="xpdt-r sub"><span>Осталось</span><b>${fmtXp(remXp)} (${xpPct.toFixed(1)}%)</b></span>`;
    }
  }
  const bg = $('btn-gear'), gw = $('gear-win');
  if (bg && gw) bg.classList.toggle('active', !gw.classList.contains('hidden'));
  const bp = $('btn-patrons');
  if (bp) {
    const unlocked = s.lifetime.faded >= 1;
    const used = s.patrons.equipped.length;
    const slots = patronSlots(s);
    const ptKey = unlocked ? `${used}/${slots}` : 'locked';
    if (bp.dataset.ptKey !== ptKey) {
      bp.dataset.ptKey = ptKey;
      bp.classList.toggle('pt-locked', !unlocked);
      bp.innerHTML = unlocked
        ? `Покровители <span class="pt-cnt">${used}/${slots}</span>`
        : 'Покровители';
    }
    const ov = $('overlay');
    bp.classList.toggle('active', !!ov && !ov.classList.contains('hidden') && ov.dataset.kind === 'patrons');
  }
  // класс (+ цвет ореола глаз меняется с каждым Угасанием)
  const cls = CLASSES.find(c => c.id === s.hero.classId);
  const faceEl = $('hero-face');
  const faceKey = `${s.hero.classId}|${s.lifetime.faded || 0}`;
  if (faceEl.dataset.cls !== faceKey) {
    faceEl.dataset.cls = faceKey;
    const hv = assets.hero(s.hero.classId);
    faceEl.innerHTML = assets.heroFace(s.hero.classId, s.lifetime.faded || 0, { mode: 'banner' });
    faceEl.className = 'hero-face ' + hv.cls;
    resetHeroPortraitSync();
    eyesDirty = true;
    const vc = $('v-class');
    if (vc) vc.classList.toggle('hidden', !!cls);
    const pt = document.querySelector('#hero-panel .panel-title');
    if (pt) setTxt(pt, (cls ? cls.name : 'Полый').toUpperCase());
  }
  const skCap = s.hero.classId === 'necromancer' ? skeletonCap(s) : 0;
  const skDps = (s.hero.classId === 'necromancer' && s.skeletons > 0) ? skeletonDps(s) : 0;
  syncHeroPortraitState(s, { maxHp, mMax, skCap });
  renderClassInfo(s, cls, maxHp, mMax, skCap);

  // клеймо Перерождения (значок в левом верхнем углу портрета, описание — в тултипе)
  const brandEl = $('v-brand');
  if (s.brand) {
    brandEl.classList.remove('hidden');
    if (brandEl.dataset.brand !== s.brand) {
      brandEl.dataset.brand = s.brand;
      brandEl.innerHTML = assets.brand(s.brand).icon;
    }
  } else {
    brandEl.classList.add('hidden');
    brandEl.dataset.brand = '';
  }

  // метки внешности (следы сюжетных выборов)
  const marksEl = $('hero-marks');
  const marksHtml = (s.story.marks || []).map(id => {
    const m = assets.mark(id);
    return m ? `<span class="hmark ${m.cls || ''}" title="${m.title}">${m.icon}</span>` : '';
  }).join('');
  if (marksEl.dataset.html !== marksHtml) {
    marksEl.dataset.html = marksHtml;
    marksEl.innerHTML = marksHtml;
  }

  // армия Некроманта теперь в ряду состояний (см. блок #states ниже)
  // бой
  const m = s.monster;
  syncEnemyHpBar(s);
  updateKillDots(s, m);
  const ew = $('enemy-wrap');
  if (ew) ew.classList.toggle('respawning', !m);
  if (!m) {
    cachedMonsterRef = null;
    $('boss-timer').classList.add('hidden');
    const shEl = $('enemy-shield-fill');
    if (shEl) shEl.classList.add('hidden');
    updateShield(s, '#8ea4e8');
    $('enemy').classList.remove('weak');
  }

  // перекрёсток Бездны и окно порога компаньона — ВНЕ if (m), чтобы показывались даже во время респавна или после смерти босса
  {
    const crEl = $('crossroad');
    if (s.crossroad) {
      crEl.classList.remove('hidden');
      const key = s.zone + '|' + s.crossroad.options.join(',');
      if (crEl.dataset.key !== key) {
        crEl.dataset.key = key;
        let cards = '';
        s.crossroad.options.forEach((modId, i) => {
          const mod = ZONE_MODS.find(zm => zm.id === modId);
          cards += `
            <button class="crx-card ${mod.cursed ? 'cursed' : ''}" data-cr="${i}" style="animation-delay:${140 + i * 110}ms">
              <span class="crx-icon">${assets.crossroad(mod.id, mod.icon)}</span>
              <span class="crx-name">${mod.name}</span>
              <span class="crx-desc">${mod.desc}</span>
            </button>`;
        });
        crEl.innerHTML = `
          <div class="crx-stage">
            <div class="crx-eyebrow">Бездна развилка</div>
            <div class="crx-title">Перекрёсток Бездны</div>
            <div class="crx-sub">зона ${s.zone + 1} · выбери дорогу</div>
            <div class="crx-cards">${cards}</div>
            <div class="crx-timerwrap">
              <div class="crx-timerbar"><div id="crx-timer-fill"></div></div>
              <span class="crx-timer" id="crx-timer-txt"></span>
            </div>
          </div>`;
        crEl.querySelectorAll('[data-cr]').forEach(b => b.addEventListener('click', () => pickCrossroad(s, +b.dataset.cr)));
      }
      const fill = crEl.querySelector('#crx-timer-fill');
      const tEl = crEl.querySelector('#crx-timer-txt');
      setWidth(fill, Math.max(0, Math.min(100, s.crossroad.timer / CROSSROAD_TIMER * 100)).toFixed(1) + '%');
      setTxt(tEl, `мир замер · авто-выбор через ${Math.ceil(s.crossroad.timer)}с`);
    } else {
      crEl.classList.add('hidden');
    }

    const ccEl = $('compchoice');
    if (s.compChoice) {
      const { compId, lvl, timer } = s.compChoice;
      const key = compId + ':' + lvl;
      if (ccEl.dataset.key !== key) {
        if (ccEl.parentElement !== document.body) document.body.appendChild(ccEl);
        ccEl.dataset.key = key;
        ccEl.classList.remove('hidden');
        buildThresholdWindow(s, ccEl);
      }
      const tEl = ccEl.querySelector('.th-timer b');
      setTxt(tEl, Math.ceil(timer));
      const ring = ccEl.querySelector('.th-ring-fg');
      if (ring) {
        const dash = (100.5 * (1 - Math.max(0, timer) / CONFIG.COMP_CHOICE_SEC)).toFixed(1);
        if (ring.style.strokeDashoffset !== dash) ring.style.strokeDashoffset = dash;
      }
    } else {
      if (ccEl.dataset.key) { ccEl.dataset.key = ''; ccEl.innerHTML = ''; }
      ccEl.classList.add('hidden');
    }
  }

  if (m) {
    setTxt($('v-biome'), biomeFor(s.zone).name);
    if (s.zone !== zoneShown) zoneShown = s.zone;
    $('biome-line').classList.toggle('bosszone', s.zone % CONFIG.BOSS_EVERY === 0);
    setBiomeBg(s.zone, m.boss);
    setBiomeProgress(s.killsInZone || 0, killsPerZone(s), !!m.boss);
    if (m !== lastBiomeMonsterRef) {
      if (lastBiomeMonsterRef !== null) notifyBiomeEvent('spawn', { boss: !!m.boss });
      lastBiomeMonsterRef = m;
    }

    const zprevBtn = $('btn-zprev'), znextBtn = $('btn-znext'), farmBtn = $('btn-farm');
    const prevDis = s.zone <= startZone(s);
    const nextDis = s.zone >= (s.runMaxZone || s.zone);
    if (zprevBtn.disabled !== prevDis) zprevBtn.disabled = prevDis;
    if (znextBtn.disabled !== nextDis) znextBtn.disabled = nextDis;
    if (farmBtn.dataset.st !== String(!!s.farmLocked)) {
      farmBtn.dataset.st = String(!!s.farmLocked);
      farmBtn.innerHTML = s.farmLocked ? ZI.lockShut : ZI.lockOpen;
    }
    farmBtn.classList.toggle('farmed', s.farmLocked);
    setTitle(farmBtn, s.farmLocked
      ? `Фарм зона ${s.zone}: ${s.zone % CONFIG.BOSS_EVERY === 0 ? 'босс воскресает после смерти, переход дальше закрыт' : 'прогресс зоны идёт, но переход к Стражу и на следующую зону закрыт'}`
      : 'Замок локации: закрепить текущую зону (блокирует переход к боссу и на следующую зону)');

    const rv = $('btn-revenge');
    if (s.revengeZone && !(s.monster && s.monster.boss)) {
      rv.classList.remove('hidden');
      setTxt(rv, `Реванш: зона ${s.revengeZone} — ${s.revengeZone % CONFIG.BOSS_EVERY === 0 ? 'босс' : 'Страж'} ждёт`);
    } else {
      rv.classList.add('hidden');
    }

    // механики босса: плитки под полоской HP (вне зоны спрайта и рун), при наведении — подробная подсказка
    const mechsEl = $('boss-mechs');
    if (m.boss && m.mechs && m.mechs.length) {
      let mh = '';
      for (const mech of m.mechs) {
        const d = BOSS_MECHS[mech];
        if (!d) continue;
        const active = (mech === 'shield' && m.shieldHp > 0) ||
          (mech === 'leech' && m.leechOn) || (mech === 'window' && (m.weakT || 0) > 0) ||
          (mech === 'rage' && m.hp < m.maxHp * 0.3) || lordMechActive(m, mech);
        mh += `<span class="boss-mech mech-${mech} ${active ? 'on' : ''}" data-mech="${mech}" style="--rc:${mechColor(m, mech)}">${assets.hud('boss_' + mech).icon}</span>`;
      }
      if (mechsEl.dataset.html !== mh) { mechsEl.dataset.html = mh; mechsEl.innerHTML = mh; }
    } else if (mechsEl.innerHTML) {
      mechsEl.innerHTML = '';
      mechsEl.dataset.html = '';
      hideTip();
    }
    // щит — сегмент поверх полосы HP
    const shEl = $('enemy-shield-fill');
    if (shEl) {
      if (m.boss && m.shieldMax > 0 && m.shieldHp > 0) {
        setWidth(shEl, (m.shieldHp / m.maxHp * 100).toFixed(1) + '%');
        shEl.classList.remove('hidden');
      } else shEl.classList.add('hidden');
    }
    updateShield(s, shieldColor(m));
    $('enemy').classList.toggle('weak', (m.weakT || 0) > 0);
    $('boss-timer').classList.toggle('raging', !!(m.boss && m.mechs && m.mechs.includes('rage') && m.hp < m.maxHp * 0.3));

    // сводка зоны — чипы, детали по клику (кэшируем расчёт, не гоняем 10 раз в секунду на одном и том же состоянии)
    const nowMs = performance.now();
    const zsKey = `${s.zone}|${Math.round(dpsNow)}|${gMult.toFixed(2)}|${xMult.toFixed(2)}|${s.farmLocked ? 1 : 0}|${s.zoneMods[s.zone] || ''}`;
    if (!lastZsVal || zsKey !== lastZsKey || nowMs - lastZsAt > 1200) {
      lastZsKey = zsKey;
      lastZsAt = nowMs;
      lastZsVal = zoneStats(s, s.zone);
    }
    const zs = lastZsVal;
    const line = $('zone-stats-line');
    if (!line.dataset.built) {
      line.dataset.built = '1';
      line.innerHTML =
        `<span class="zs-chip zs-gold" title="Золото в минуту"><i>${ZI.coin}</i><b data-zs="gpm"></b><small>/мин</small></span>` +
        `<span class="zs-div" aria-hidden="true"></span>` +
        `<span class="zs-chip zs-xp" title="Опыт в минуту"><i>${ZI.xp}</i><b data-zs="xpm"></b><small>/мин</small></span>` +
        `<span class="zs-div" aria-hidden="true"></span>` +
        `<span class="zs-chip zs-drop" title="Шанс предмета"><i>${ZI.chest}</i><b data-zs="drop"></b></span>` +
        `<span class="zs-info" aria-hidden="true">${ZI.info}</span>`;
      line._zs = {
        gpm: line.querySelector('[data-zs="gpm"]'),
        xpm: line.querySelector('[data-zs="xpm"]'),
        drop: line.querySelector('[data-zs="drop"]'),
      };
    }
    if (line._zs) {
      setTxt(line._zs.gpm, fmt(zs.gpm));
      setTxt(line._zs.xpm, fmt(zs.xpm));
      setTxt(line._zs.drop, zs.boss ? 'добыча' : (zs.dropChance * 100).toFixed(1) + '%');
    }
    const det = $('zone-stats-detail');
    if (!det.classList.contains('hidden')) {
      const detKey = String(s.zone);
      if (det.dataset.key !== detKey) {
        det.dataset.key = detKey;
        det.innerHTML = `
          <div class="zs-sec">
            <div class="zs-sec-head">Редкость добычи</div>
            <div class="zs-rar-list">${zs.rarities.map(r => {
              const p = Math.max(0, Math.min(100, parseFloat(r.pct) || 0));
              const isMp = r.id === 'mythic_plus';
              const affLbl = `${r.affixes}${r.hook ? '+' : ''}`;
              return `<div class="zs-rrow ${r.cls}">
                <span class="zs-rname${isMp ? ' mythic-ash-host' : ''}" title="${r.name}: ${r.affixes} св.${r.hook ? ' + уникальный эффект' : ''}">${r.name}<small class="zs-raff">${affLbl}</small></span>
                <span class="zs-rbar"><i style="width:${p}%"></i></span>
                <b class="zs-rpct">${r.pct}%</b>
              </div>`;
            }).join('')}</div>
            ${zs.relic ? '<div class="zs-relic-note"><span>Реликвия</span><b class="r-relic">Гарантирована</b></div>' : ''}
          </div>
        `;
        syncMythicAsh(det);
      }
    }

    if (m !== cachedMonsterRef) {
      cachedMonsterRef = m;
      $('enemy-icon').innerHTML = assets.mobIcon(m.iconId, m.boss);
      setTxt($('enemy-name-txt') || $('enemy-name'), m.name);
      $('enemy').classList.toggle('boss', m.boss);
      $('enemy-name').classList.toggle('boss', m.boss);
      $('enemy-name').classList.toggle('lord', !!m.lord);
      bossDecor(m.boss, biomeFor(s.zone).key, m.lord);
      if (m.boss && !m.guard) {
        $('enemy').classList.remove('spawn');
        $('enemy-name').classList.remove('en-in');
        bossIntro(m.name, biomeFor(s.zone).key, s.zone, m.lord ? LORDS.find(l => l.id === m.lord) : null, !m.lord && midBossFor(s.zone) ? 'предвестник' : 'владыка');
      } else {
        restartClass($('enemy'), 'spawn');
        restartClass($('enemy-name'), 'en-in');
      }
    }
    setTxt($('enemy-hp-txt'), `${fmt(Math.max(0, m.hp))} / ${fmt(m.maxHp)}`);
    if (m.boss) {
      const bt = $('boss-timer');
      bt.classList.remove('hidden');
      bt.classList.toggle('urgent', s.bossTimer <= 8);
      bt.classList.toggle('crit', s.bossTimer <= 4);
      setWidth($('boss-timer-fill'), Math.max(0, Math.min(100, s.bossTimer / Math.max(1, bossTimerBase(s)) * 100)).toFixed(1) + '%');
      setTxt($('boss-timer-txt'), 'БОСС · ' + s.bossTimer.toFixed(1) + ' с');
    } else {
      const bt = $('boss-timer');
      bt.classList.add('hidden');
      bt.classList.remove('urgent', 'crit');
    }
  }

  // ряд состояний: только когда хоть что-то активно (подсказка собирается лениво при наведении)
  {
    const items = [];
    updateHeroShield(s);
    for (const b of STATE_BUFFS) {
      const t = s.buffs[b.k] || 0;
      const f = buffFrac(b.k, t);
      if (t > 0) {
        const icon = b.talIcon ? assets.talent(b.talIcon) : assets.buff(b.k).icon;
        const sec = Math.ceil(t);
        items.push({
          key: b.k, icon, color: b.color, title: `${b.name} — осталось ${sec} с`, main: `${sec}<small>с</small>`, sub: b.sub, frac: f, warn: t <= 3 && f < 0.5,
          tip: () => tipHead(b.name, b.talIcon ? 'эффект таланта' : 'эффект способности', b.color, icon) + `<div class="it-desc">${b.desc}</div><div class="it-state on" style="--ic:${b.color}">Осталось ${Math.ceil(s.buffs[b.k] || 0)} с</div>`,
        });
      }
    }
    if (m && (m.bleedStacks || 0) > 0 && (m.bleedT || 0) > 0) {
      const bIc = assets.talent('drop') || ico('drop');
      items.push({
        key: 'bleed', icon: bIc, color: '#d4483f', main: `×${m.bleedStacks}`, sub: `${fmt(m.bleedDps || 0)}/с`, frac: Math.min(1, (m.bleedT || 0) / 4),
        tip: () => tipHead('Кровотечение', 'эффект таланта', '#d4483f', bIc) + `<div class="it-desc">Криты рассекают жилы врага. Складывается до 5 раз и наносит периодический урон.</div><div class="it-state on" style="--ic:#d4483f">${m.bleedStacks}/5 стаков · ${fmt(m.bleedDps || 0)} урона/с · ${Math.ceil(m.bleedT || 0)} с</div>`,
      });
    }
    if (m && (m.riftMarkT || 0) > 0) {
      const rIc = assets.talent('moon') || ico('spark');
      items.push({
        key: 'riftmark', icon: rIc, color: '#b488ff', main: `${Math.ceil(m.riftMarkT)}<small>с</small>`, sub: '+40% урона', frac: Math.min(1, m.riftMarkT / 8),
        tip: () => tipHead('Раскол реальности', 'эффект таланта', '#b488ff', rIc) + `<div class="it-desc">Враг помечен Разломом Бездны: весь входящий урон по нему усилен на +40%.</div><div class="it-state on" style="--ic:#b488ff">Осталось ${Math.ceil(m.riftMarkT || 0)} с</div>`,
      });
    }
    {
      const talNow = effectiveTalents(s);
      if (talNow.everyNcrit) {
        const rem = (s.talClicks || 0) % 5;
        const ready = rem === 4;
        const fIc = assets.talent('bolt') || ico('bolt');
        items.push({
          key: 'fifth', icon: fIc, color: ready ? '#f2cf66' : '#c98848', main: ready ? 'КРИТ!' : `${rem}/5`, sub: 'Пятый удар', frac: (rem + 1) / 5, warn: ready,
          tip: () => tipHead('Пятый удар', 'эффект таланта', '#f2cf66', fIc) + `<div class="it-desc">Каждый 5-й клик — гарантированный крит; если крит выпал сам, он усиливается до супер-крита.</div><div class="it-state on" style="--ic:#f2cf66">${ready ? 'Следующий клик — гарантированный крит!' : `До крита: ${5 - rem} клик.`}</div>`,
        });
      }
      if (talNow.manaSurge && (s.manaSurgePool || 0) > 0) {
        const pool = Math.floor(s.manaSurgePool || 0);
        const mIc = assets.talent('spark') || ico('spark');
        items.push({
          key: 'msurge', icon: mIc, color: '#9c86f0', main: `${pool}<small>/50</small>`, sub: 'Резонанс', frac: Math.min(1, pool / 50),
          tip: () => tipHead('Магический резонанс', 'эффект таланта', '#9c86f0', mIc) + `<div class="it-desc">Каждые 50 потраченной маны срывают «Разряд Бездны» (12× клика + 3 с DPS отряда, пробивает щиты).</div><div class="it-state on" style="--ic:#9c86f0">Накоплено ${pool} из 50 маны</div>`,
        });
      }
      if (talNow.thornsNova && (s.hitsTaken || 0) % 3 > 0) {
        const stN = (s.hitsTaken || 0) % 3;
        const tIc = assets.talent('tomb') || ico('shield');
        items.push({
          key: 'tnova', icon: tIc, color: '#7cc488', main: `${stN}<small>/3</small>`, sub: 'Эгида Шипов', frac: stN / 3, warn: stN === 2,
          tip: () => tipHead('Эгида Шипов', 'эффект таланта', '#7cc488', tIc) + `<div class="it-desc">Каждый 3-й полученный удар врага срывает «Взрыв шипов» (500% клика, пробивает щит) и лечит 12% HP.</div><div class="it-state on" style="--ic:#7cc488">${stN === 2 ? 'Следующий удар врага вызовет Взрыв шипов!' : `Накоплено ${stN} из 3 ударов`}</div>`,
        });
      }
    }
    if (s.hero.classId === 'assassin' && s.streak > 1) {
      const cap = CONFIG.STREAK_CRIT_CAP + Math.round(effectiveTalents(s).scap || 0);
      const stIc = assets.talent('dagger') || ICON_DAGGER;
      items.push({
        key: 'streak', icon: stIc, color: '#6fa8ff', main: `×${s.streak}`, sub: `+${Math.min(s.streak, cap)}% крит`, frac: Math.min(s.streak, cap) / cap,
        tip: () => tipHead('Серия Убийцы', 'эффект класса', '#6fa8ff', stIc) + `<div class="it-desc">Убийства, идущие одно за другим без пауз, копят серию. Каждое очко даёт +1% к шансу крита.</div><div class="it-state on" style="--ic:#6fa8ff">×${s.streak} — бонус +${Math.min(s.streak, cap)}% (потолок ${cap}%)</div><div class="it-meta">Серия рвётся от долгой паузы и от смерти героя</div>`,
      });
    }
    if (s.hero.classId === 'necromancer' && s.skeletons > 0) {
      const skIc = assets.hud('passive_skel').icon || ICON_SKULL;
      items.push({
        key: 'skel', icon: skIc, color: '#a8e0c0', wide: true, main: `${s.skeletons}<small>/${skCap}</small>`, sub: `${fmt(skDps)}/с`, frac: s.skeletons / Math.max(1, skCap),
        tip: () => {
          const cap = skeletonCap(s), sd = skeletonDps(s);
          return tipHead('Армия Некроманта', 'эффект класса', '#a8e0c0', skIc) + `<div class="it-desc">Каждое ${CONFIG.SKEL_EVERY_KILLS}-е убийство поднимает скелета. Каждый бьёт долей вашего клика (${(CONFIG.SKEL_CLICK_SHARE * 100).toFixed(1)}% в секунду), а клик, в свою очередь, берёт долю урона отряда. Убийство → скелет → рост урона в секунду.</div><div class="it-desc">${s.skeletons < cap ? 'Следующий скелет через ' + (CONFIG.SKEL_EVERY_KILLS - (s.killCount % CONFIG.SKEL_EVERY_KILLS)) + ' убийств. ' : 'Предел армии достигнут, он растёт с уровнем героя. '}Каждый скелет бьёт на ${fmt(sd / Math.max(1, s.skeletons))} в секунду.</div><div class="it-state on" style="--ic:#a8e0c0">${s.skeletons} из ${cap} · ${fmt(sd)} урона/с</div>`;
        },
      });
    }
    renderStates($('states'), items);
  }

  // панель способностей + подсказка спасения при низком HP
  const lowHpNow = s.hero.hp > 0 && s.hero.hp / maxHp < 0.35;
  let breathReady = false;
  let visAbIdx = 0;
  const binds = getBinds();
  for (const ab of ABILITIES) {
    const rec = abBtnMap.get(ab.id);
    if (!rec) continue;
    const btn = rec.btn;
    const hideByClass = !!ab.classReq && s.hero.classId !== ab.classReq;
    btn.classList.toggle('hidden', hideByClass);
    if (!hideByClass) {
      visAbIdx++;
      setTxt(rec.key, formatKeyCode(binds['ab' + visAbIdx] || ''));
    }
    const cd = s.abilities[ab.id] || 0;
    const cost = abilityCost(s, ab);
    const fullCd = abilityCd(s, ab);
    const noClass = !s.hero.classId;
    const wrongPath = !noClass && !!ab.classReq && s.hero.classId !== ab.classReq;
    const lockedByLvl = !noClass && !wrongPath && !!ab.lvlReq && (s.hero.level || 1) < ab.lvlReq;
    const unlocked = !noClass && !wrongPath && !lockedByLvl;
    const canCast = unlocked && cd <= 0 && (s.hero.mana || 0) >= cost;
    if (ab.id === 'breath') {
      breathReady = canCast;
      btn.classList.toggle('ab-rescue', lowHpNow && canCast);
    }
    btn.classList.toggle('locked', noClass || lockedByLvl);
    btn.classList.toggle('wrongpath', wrongPath);
    btn.classList.toggle('on-cd', unlocked && cd > 0);
    btn.classList.toggle('nomana', unlocked && cd <= 0 && (s.hero.mana || 0) < cost);
    if (btn.disabled === canCast) btn.disabled = !canCast;
    setHeight(rec.fill, unlocked && cd > 0 ? Math.min(100, cd / Math.max(1, fullCd) * 100).toFixed(1) + '%' : '0%');
    setTxt(rec.cd, cd > 0 ? Math.ceil(cd) : '');
    setTxt(rec.cost, unlocked ? cost : (lockedByLvl ? `ур.${ab.lvlReq}` : ''));
    if (unlocked && btn.dataset.wasCd === '1' && cd <= 0) restartClass(btn, 'ready-flash');
    const wasCd = cd > 0 ? '1' : '0';
    if (btn.dataset.wasCd !== wasCd) btn.dataset.wasCd = wasCd;
  }
  const zprev = $('btn-zprev');
  if (zprev) zprev.classList.toggle('zctl-retreat', lowHpNow && !breathReady && s.zone > startZone(s));
  updateActionHints(s);
}

// Сдержанная руна-точка на кнопках и вкладках, когда есть выгодное доступное действие
function setRune(el, on, tone) {
  if (!el) return;
  const wantGold = !!(on && tone === 'gold');
  const wantBlue = !!(on && tone === 'blue');
  if (el.classList.contains('has-rune') !== !!on) el.classList.toggle('has-rune', !!on);
  if (el.classList.contains('rune-gold') !== wantGold) el.classList.toggle('rune-gold', wantGold);
  if (el.classList.contains('rune-blue') !== wantBlue) el.classList.toggle('rune-blue', wantBlue);
}

let gearBestCacheKey = '';
let gearBestCacheVal = false;
function gearFingerprint(s) {
  const eq = SLOTS.map(sl => (s.equipment[sl.id] && s.equipment[sl.id].uid) || '').join(',');
  const rl = [0, 1, 2].map(i => (s.relics && s.relics[i] && s.relics[i].uid) || '').join(',');
  const inv = s.inventory.map(it => it.uid).join(',');
  return `${resolveGearProfile(s)}|${s.hero.classId || ''}|${s.hero.level}|${s.zone}|${s.camp.anvil}|${s.weaponSharp || 0}|${s.boneFlesh || 0}|${s.forgeCrit || 0}|${s.reforges || 0}|${eq}|${rl}|${inv}`;
}
function hasBetterGear(s) {
  if (!s.inventory || !s.inventory.length) return false;
  const key = gearFingerprint(s);
  if (key === gearBestCacheKey) return gearBestCacheVal;
  gearBestCacheKey = key;
  gearBestCacheVal = findBestLoadout(s).changedCount > 0;
  return gearBestCacheVal;
}

function updateActionHints(s) {
  const now = performance.now();
  const hKey = `${Math.floor(s.gold)}|${s.souls}|${s.hero.talentPoints}|${s.hero.level}|${s.inventory.length}|${s.patrons.equipped.length}|${s.camp.archive}|${s.lifetime.faded}`;
  if (hKey === lastHintKey && now - lastHintT < 450) return;
  lastHintKey = hKey;
  lastHintT = now;

  const memReady = MEMORIAL.some(m => (s.memorial[m.id] || 0) < m.max && s.souls >= memorialCost(s.memorial[m.id] || 0));
  let talReady = false;
  if (s.hero.talentPoints > 0) {
    const tSpent = Object.values(s.talentRanks || {}).reduce((a, b) => a + b, 0);
    const tKey = `${s.hero.level}|${s.hero.classId || ''}|${tSpent}`;
    if (tKey !== lastTalKey) {
      lastTalKey = tKey;
      lastTalVal = activeTalentNodes(s).some(n => (s.talentRanks[n.id] || 0) < n.ranks && nodeAvailable(s, n));
    }
    talReady = lastTalVal;
  }
  const gearReady = hasBetterGear(s);
  const gearHasLoot = !gearReady && s.inventory && s.inventory.length > 0;
  const partyReady = COMPANIONS.some(c => s.gold >= companionCost(s, c, s.companions[c.id] || 0));
  const campReady = CAMP.some(b => s.gold >= campCost(b, s.camp[b.id] || 0));
  const wpn = !!s.equipment.weapon;
  const arm = !!s.equipment.armor;
  const forgeReady = (wpn && s.weaponSharp < CONFIG.CAMP_SHARP_MAX && s.steel >= sharpCost(s))
    || (arm && s.boneFlesh < CONFIG.CAMP_FLESH_MAX && s.steel >= fleshCost(s))
    || (wpn && (s.forgeCrit || 0) < CONFIG.CAMP_CRIT_MAX && s.steel >= forgeCritCost(s))
    || SLOTS.some(sl => {
      const eq = !!s.equipment[sl.id];
      return (eq && (sl.id === 'weapon' || slotReforgeCount(s, sl.id) < CONFIG.REFORGE_MAX) && s.steel >= reforgeCost(s, sl.id))
        || (!eq && s.steel >= craftWeaponCost(s));
    });
  const patronsReady = s.lifetime.faded >= 1
    && s.patrons.equipped.length < patronSlots(s)
    && PATRON_NODES.some(n => !s.patrons.equipped.includes(n.id) && nodeProgress(s, n).done);

  setRune($('btn-memorial'), memReady, 'gold');
  const talBtn = $('btn-talents');
  const gearBtn = $('btn-gear');
  const patBtn = $('btn-patrons');
  setRune(talBtn, talReady, 'gold');
  if (talBtn) talBtn.classList.toggle('gold', talReady);
  setRune(gearBtn, gearReady || gearHasLoot, gearReady ? 'gold' : 'blue');
  if (gearBtn) gearBtn.classList.toggle('gold', gearReady);
  setRune(patBtn, patronsReady, 'gold');
  if (patBtn) patBtn.classList.toggle('gold', patronsReady);
  setRune(tabBtnMap.party, partyReady, 'gold');
  setRune(tabBtnMap.camp, campReady, 'gold');
  setRune(tabBtnMap.forge, forgeReady, 'gold');
  setRune(tabBtnMap.book, false, 'blue');
}

// ---- вкладки ----
let lastTabKey = '', lastTabHtml = '';
function syncAttrs(a, b) {
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
}
function morphChildren(el, ref) {
  const a = [...el.childNodes], b = [...ref.childNodes];
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i], y = b[i];
    if (!y) { el.removeChild(x); continue; }
    if (!x) { el.appendChild(y.cloneNode(true)); continue; }
    if (x.nodeType !== y.nodeType || (x.nodeType === 1 && x.tagName !== y.tagName)) { el.replaceChild(y.cloneNode(true), x); continue; }
    if (x.nodeType === 3) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; continue; }
    if (x.nodeType === 1) { syncAttrs(x, y); morphChildren(x, y); }
  }
}
export function renderTab(s) {
  if (document.hidden) return;
  withStatCache(s, () => renderTabInner(s));
}
function renderTabInner(s) {
  for (const b of tabBtnList) b.classList.toggle('active', b.dataset.tab === activeTab);
  const body = $('tab-body');
  let html = '';
  if (activeTab === 'party') html = tabParty(s);
  else if (activeTab === 'camp') html = tabCamp(s);
  else if (activeTab === 'forge') html = tabForge(s);
  else if (activeTab === 'book') html = tabBook(s);
  else if (activeTab === 'scars') html = tabScars(s);
  renderGearWindow(s);
  if (html === lastTabHtml && lastTabKey === activeTab) return;
  if (lastTabKey !== activeTab) {
    body.innerHTML = html;
    body.scrollTop = 0;
    restartClass(body, 'tab-enter');
  } else {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    morphChildren(body, tpl.content);
  }
  lastTabKey = activeTab; lastTabHtml = html;
}

// ---- D1: Шрамы — накопленные последствия выборов (сбрасываются при Перерождении) ----
const scarSeen = new Map(); let scarInit = false;
function scarIsNew(key) {
  const now = Date.now();
  if (!scarInit) return false;
  if (!scarSeen.has(key)) scarSeen.set(key, now);
  return now - scarSeen.get(key) < 3500;
}
function flashScarsTab() {
  const b = tabBtnMap.scars; if (!b) return;
  restartClass(b, 'tab-flash');
  clearTimeout(b._flashT);
  b._flashT = setTimeout(() => b.classList.remove('tab-flash'), 2600);
  audioEvent(null, { t: 'rune' });
}
function tabScars(s) {
  const st = s.story;
  if (!scarInit) { // первый показ: уже имеющиеся шрамы не считаются новыми
    for (const e of [...(st.effects || []).map(e => ({ ...e, scope: 'perm' })), ...(st.runEffects || []).map(e => ({ ...e, scope: 'run' }))]) scarSeen.set('e:' + e.scope + describeEffects([e]), 0);
    for (const id of (st.specials || [])) scarSeen.set('s:' + id, 0);
    scarInit = true;
  }
  const effects = [...(st.effects || []).map(e => ({ ...e, scope: 'perm' })), ...(st.runEffects || []).map(e => ({ ...e, scope: 'run' }))];
  const marks = st.marks || [];
  const specials = st.specials || [];
  const moral = st.moral || {};
  const hasAny = effects.length || marks.length || specials.length || Object.values(moral).some(v => v);
  let html = '<div class="panel-title book-title">ШРАМЫ</div>';
  html += '<div class="card scar-note"><div class="cdesc">Следы ваших выборов в дилеммах и на перекрёстках. Каждый даёт бонус, штраф или и то и другое. <b>Все шрамы сгорают при Перерождении</b>; эффекты «до угасания» сгорают при каждом Угасании.</div></div>';
  if (!hasAny) return html + '<div class="card scar-empty"><div class="cdesc">Шрамов пока нет. Они появятся после первых выборов в дилеммах.</div></div>';
  const axes = Object.keys(MORAL_NAMES).filter(k => moral[k]);
  if (axes.length) {
    html += '<div class="scar-sec">Характер</div><div class="card scar-moral">';
    const max = Math.max(5, ...axes.map(k => moral[k]));
    for (const k of axes) html += `<div class="scar-axis"><span>${MORAL_NAMES[k]}</span><div class="scar-bar"><i style="width:${Math.round(moral[k] / max * 100)}%"></i></div><b>${moral[k]}</b></div>`;
    html += '</div>';
  }
  if (effects.length) {
    html += '<div class="scar-sec">Последствия выборов</div>';
    for (const e of effects) {
      const neg = (e.key === 'hpMaxPct' || e.key === 'critAdd' || e.key === 'manaMaxAdd') ? e.value < 0 : e.value < 1;
      html += `<div class="card scar-row ${neg ? 'bad' : 'good'} ${scarIsNew('e:' + e.scope + describeEffects([e])) ? 'scar-new' : ''}"><i class="scar-dia"></i><div><b>${describeEffects([e])}</b><small>${e.scope === 'run' ? 'Действует до Угасания' : 'Постоянно до Перерождения'}</small></div></div>`;
    }
  }
  if (specials.length) {
    html += '<div class="scar-sec">Дары и проклятия</div>';
    for (const id of specials) {
      const sp = SPECIALS[id]; if (!sp) continue;
      html += `<div class="card scar-row gift ${scarIsNew('s:' + id) ? 'scar-new' : ''}"><i class="scar-dia"></i><div><b>${sp.name}</b><small>${sp.desc}</small></div></div>`;
    }
  }
  if (marks.length) {
    html += '<div class="scar-sec">Метки на облике</div>';
    for (const id of marks) {
      const m = assets.mark(id); if (!m) continue;
      html += `<div class="card scar-row"><span class="scar-ic">${m.icon}</span><div><b>${m.title}</b></div></div>`;
    }
  }
  return html;
}

// ---- Книга: вся пассивная прогрессия одним свитком ----
// ---- D5: Книга. Короткое «как это работает» и сворачиваемые разделы с прогрессом ----
let bookOpen = { deeds: true, trials: false, lords: false, relics: false };
const DEED_NAMES = { clickMult: 'урон кликов', goldMult: 'золото', xpMult: 'опыт', bossDmgMult: 'урон боссам', hpMult: 'здоровье', dropMult: 'добыча', talentAmp: 'сила талантов', dpsMult: 'урон отряда' };
const deedEffText = (d) => Object.entries(d.eff).map(([k, v]) => `+${Math.round((v - 1) * 100)}% ${DEED_NAMES[k] || k}`).join(', ');
function bookSection(id, title, badge, body) {
  const open = !!bookOpen[id];
  return `<div class="bk-sec ${open ? 'open' : ''}">
    <button class="bk-head" data-act="bk" data-id="${id}" aria-expanded="${open}"><span class="bk-title">${title}</span>${badge ? `<em class="bk-badge">${badge}</em>` : ''}<i class="bk-chev">${ico('diamond')}</i></button>
    <div class="bk-wrap"><div class="bk-inner">${body}</div></div></div>`;
}
function tabBook(s) {
  const deedsDone = DEEDS.filter(d => deedDone(s, d)).length;
  const trialsDone = s.trials.done.length;
  const nextLord = LORDS.find(l => l.zone > (s.runMaxZone || s.zone)) || LORDS[LORDS.length - 1];
  let html = `<div class="card bk-how">
    <div class="bk-how-title">Как это работает</div>
    <ol>
      <li><b>Деяния</b> включаются сами: делайте то, что написано в условии, и бонус действует всегда.</li>
      <li><b>Испытания</b> проходятся за одну жизнь и дарят узел покровителя; включите его в окне «Покровители» на панели героя.</li>
      <li><b>Владыки</b> ждут в конце локаций, <b>реликвии</b> падают с боссов каждой 25-й зоны.</li>
    </ol></div>`;
  html += bookSection('deeds', 'ДЕЯНИЯ', `${deedsDone}/${DEEDS.length}`, deedsHtml(s));
  html += bookSection('trials', 'ИСПЫТАНИЯ', `${trialsDone}/${TRIALS.length}`, tabTrials(s));
  html += bookSection('lords', 'ВЛАДЫКИ ЛОКАЦИЙ', `${s.lords.slain.length}/${LORDS.length}`, tabLords(s, nextLord));
  html += bookSection('relics', 'РЕЛИКВИИ', '', tabRelics());
  return html;
}

// ---- D5: реликвии: только справка (выбор и слоты — в окне «Снаряжение») ----
function tabRelics() {
  return `<div class="card"><div class="cdesc">Реликвии сильнее обычных предметов: два свойства, которые растут с глубиной. Надеть и сравнить реликвии можно в окне «Снаряжение».</div>
    <div class="rl-src"><div><b>Босс каждой 25-й зоны</b> (25, 50, 75…): реликвия <b>гарантирована</b>.</div>
    <div><b>Проклятая зона</b>: за победу даётся реликвия или 3 души.</div></div></div>`;
}

// ---- C2: Владыки локаций: галерея с артом, условием встречи и уникальной механикой ----
function tabLords(s, nextLord) {
  const met = s.lords.met, slain = s.lords.slain;
  let html = `<div class="card"><div class="cdesc">Хозяин каждой локации ждёт в конце её десятой зоны. У каждого своя механика; первая победа даёт ${CONFIG.LORD_FIRST_SOULS} души. Встречено: ${met.length}/${LORDS.length} · повержено: ${slain.length}/${LORDS.length}.${nextLord ? ` Следующий: ${met.includes(nextLord.id) ? nextLord.name : 'Владыка зоны ' + nextLord.zone} (зона ${nextLord.zone}).` : ''}</div></div>`;
  for (const L of LORDS) {
    const seen = met.includes(L.id), dead = slain.includes(L.id);
    const place = L.biome === 'a' ? 'Бездна' : BIOMES[+L.biome.slice(1)].name;
    const d = BOSS_MECHS[L.uniq];
    html += `<div class="card lord-card ${seen ? '' : 'unseen'} ${dead ? 'slain' : ''}" style="--lc:${L.col}">
      <div class="lord-pic">${assets.mobIcon('lord.' + L.id, true)}</div>
      <div class="lord-info">
        <div class="lord-name">${seen ? L.name : '???'}</div>
        <div class="lord-title">${seen ? L.title : 'Владыка локации'} · ${place}</div>
        <div class="lord-when">${dead ? 'Повержен' : seen ? 'Встречен' : 'Ждёт'} · зона ${L.zone}${L.id === 'nothing' ? ' и каждая 10-я глубже' : ''}</div>
        <div class="lord-rule">Как встретить: дойдите до зоны ${L.zone}, он закрывает локацию. Награда: ${dead ? 'получена (' + CONFIG.LORD_FIRST_SOULS + ' души)' : CONFIG.LORD_FIRST_SOULS + ' души за первую победу'} и снаряжение босса.</div>
        ${seen ? `<div class="lord-mech"><span class="lm-ic">${assets.hud('boss_' + L.uniq).icon}</span><b>${d.name}</b> ${d.desc}</div><div class="lord-lore">${L.lore}</div>` : '<div class="lord-lore">Дойдите до этой зоны, чтобы узнать имя.</div>'}
      </div></div>`;
  }
  return html;
}

function deedsHtml(s) {
  const active = {};
  for (const d of DEEDS) if (deedDone(s, d)) for (const [k, v] of Object.entries(d.eff)) active[k] = (active[k] || 1) * v;
  const chips = Object.entries(active).map(([k, v]) => `<span class="dd-chip">+${Math.round((v - 1) * 100)}% ${DEED_NAMES[k] || k}</span>`).join('');
  let html = `<div class="card"><div class="cdesc">Маленькие постоянные бонусы за всю игру. Выполнили условие, и награда включается автоматически, нажимать ничего не нужно.</div>
    <div class="dd-active">${chips ? `Действует сейчас: ${chips}` : 'Пока ни одного бонуса. Выполните любое условие ниже.'}</div></div>`;
  const sorted = [...DEEDS].sort((a, b) => (deedDone(s, a) ? 1 : 0) - (deedDone(s, b) ? 1 : 0) || (Math.min(1, (s.lifetime[b.cond.key] || 0) / b.cond.need)) - (Math.min(1, (s.lifetime[a.cond.key] || 0) / a.cond.need)));
  for (const d of sorted) {
    const done = deedDone(s, d);
    const cur = Math.min(s.lifetime[d.cond.key] || 0, d.cond.need);
    html += `
      <div class="card deed-card ${done ? 't-done' : ''}">
        <div class="row1"><span class="cicon">${assets.deed(d.id, d.icon)}</span><span class="cname">${d.name}</span><span class="clvl">${done ? 'получено' : `${Math.round(cur / d.cond.need * 100)}%`}</span></div>
        <div class="cdesc">Условие: ${d.desc}</div>
        ${done ? '' : `<div class="milestone-bar"><div style="width:${cur / d.cond.need * 100}%"></div></div><div class="cstats">${fmt(cur)} / ${fmt(d.cond.need)}</div>`}
        <div class="dd-reward">${done ? 'Действует всегда:' : 'Награда (автоматически):'} <b>${deedEffText(d)}</b></div>
      </div>`;
  }
  return html;
}

// ---- D4: отряд. Сводка, карточки с вкладом и порогами, рекомендация «куда вложить» ----
function companionBestBuy(s) {
  let best = null;
  for (const c of COMPANIONS) {
    const lvl = s.companions[c.id] || 0, cost = companionCost(s, c, lvl);
    if (s.gold < cost) continue;
    const gain = companionDps(s, c, lvl + 1) - companionDps(s, c, lvl);
    const v = gain / cost;
    if (!best || v > best.v) best = { c, v, gain, cost };
  }
  return best;
}
function nextChoiceAt(lvl) { return MILESTONE_LEVELS.find(l => l > lvl) || null; }
function tabParty(s) {
  const rows = COMPANIONS.map(c => ({ c, lvl: s.companions[c.id] || 0 })).map(r => ({ ...r, dps: companionDps(s, r.c, r.lvl) }));
  const sumDps = rows.reduce((a, r) => a + r.dps, 0) || 1;
  const best = companionBestBuy(s);
  const active = rows.filter(r => r.dps > 0);
  let html = `<div class="card pt-sum">
      <div class="pt-sum-row"><span class="pt-sum-lbl">DPS отряда</span><b class="pt-sum-val">${fmt(autoDps(s))}</b></div>
      <div class="pt-bar">${active.map(r => `<i style="width:${(r.dps / sumDps * 100).toFixed(1)}%;background:${companionAccent(r.c.id)}" title="${r.c.name}: ${(r.dps / sumDps * 100).toFixed(0)}%"></i>`).join('') || '<i class="pt-bar-empty"></i>'}</div>
      ${active.length ? `<div class="pt-legend">${active.map(r => `<span class="pt-leg"><i style="--c:${companionAccent(r.c.id)}"></i><span class="pt-ln">${r.c.name}</span><b>${(r.dps / sumDps * 100).toFixed(0)}%</b></span>`).join('')}</div>` : ''}</div>`;
  for (const { c, lvl, dps } of rows) {
    const cost = companionCost(s, c, lvl);
    const toMile = CONFIG.MILESTONE_EVERY - (lvl % CONFIG.MILESTONE_EVERY);
    const nextMileDps = companionDps(s, c, lvl + toMile);
    const afford = s.gold >= cost;
    const cost10 = sumCost(s, c, lvl, 10);
    const choiceAt = nextChoiceAt(lvl);
    const isBest = best && best.c.id === c.id;
    const tier = MILESTONE_LEVELS.filter(l => lvl >= l).length;
    html += `
      <div class="card ${lvl === 0 && !afford ? 'locked' : ''} ${isBest ? 'pt-best' : ''}" style="--cc:${companionAccent(c.id)}">
        ${isBest ? `<span class="pt-badge" title="Больше всего DPS на золото">лучшая покупка</span>` : ''}
        <div class="row1"><span class="cicon">${assets.companion(c.id, lvl).icon}</span><span class="cname">${c.name}${tier ? `<em class="pt-tier">${'◆'.repeat(tier)}</em>` : ''}</span><span class="clvl">ур. ${lvl}</span></div>
        <div class="cdesc">${c.desc}</div>
        ${lvl > 0 && COMPANION_MILESTONES[c.id] && MILESTONE_LEVELS.some(l => lvl >= l && (s.companionChoices[c.id] || {})[l]) ? `
          <div class="cstats" style="color:#cbd6e6">Путь: ${MILESTONE_LEVELS.map((l, i) => lvl >= l ? `${l}:${((s.companionChoices[c.id] || {})[l] || '?').toUpperCase()}` : null).filter(Boolean).join(' · ')}</div>` : ''}
        <div class="cstats">DPS ${fmt(dps)}</div>
        ${lvl > 0 ? `<div class="pt-next">×2 урона через <b>${toMile}</b> ур. → ${fmt(nextMileDps)} DPS${choiceAt ? ` · выбор пути на ур. <b>${choiceAt}</b> (через ${choiceAt - lvl})` : ''}</div>` : ''}
        <div class="milestone-bar"><div style="width:${(lvl % CONFIG.MILESTONE_EVERY) / CONFIG.MILESTONE_EVERY * 100}%"></div></div>
        <div class="pt-btns">
          <button class="btn gold" data-act="comp" data-id="${c.id}" ${afford ? '' : 'disabled'}>${lvl === 0 ? 'Призвать' : '+1'} · ${assets.coin()}${fmt(cost)}</button>
          ${lvl > 0 ? `<button class="btn" data-act="comp10" data-id="${c.id}" ${s.gold >= cost10 ? '' : 'disabled'}>+10 · ${assets.coin()}${fmt(cost10)}</button>
          <button class="btn" data-act="compMax" data-id="${c.id}" ${afford ? '' : 'disabled'} title="Купить на всё золото или до порога">Макс</button>` : ''}
        </div>
      </div>`;
  }
  return html;
}

function sumCost(s, c, lvl, n) {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += companionCost(s, c, lvl + i);
  return sum;
}

let lastGearHtml = '';
function initGearWindow(s) {
  if ($('gear-win')) return;
  const win = document.createElement('section');
  win.id = 'gear-win';
  win.className = 'hidden';
  win.setAttribute('role', 'dialog');
  win.setAttribute('aria-label', 'Снаряжение');
  win.innerHTML = `
    <div class="gw-bar" id="gw-drag">
      <span class="gw-title">СНАРЯЖЕНИЕ</span>
      <button type="button" class="gw-close" id="gw-close" title="Закрыть (Esc)" aria-label="Закрыть">×</button>
    </div>
    <div class="gw-body" id="gw-body"></div>
    <div class="gw-rz n" data-dir="n"></div><div class="gw-rz s" data-dir="s"></div>
    <div class="gw-rz w" data-dir="w"></div><div class="gw-rz e" data-dir="e"></div>
    <div class="gw-rz nw" data-dir="nw"></div><div class="gw-rz ne" data-dir="ne"></div>
    <div class="gw-rz sw" data-dir="sw"></div><div class="gw-rz se" data-dir="se"></div>`;
  document.body.appendChild(win);

  $('gw-close').addEventListener('click', () => toggleGearWindow(s, false));
  win.addEventListener('click', e => handleTabAction(s, e));

  // подсветка сравниваемого слота и подробная подсказка «Надето vs Этот предмет»
  const bodyEl = $('gw-body');
  const clearTarget = () => {
    bodyEl.querySelectorAll('.eq-slot.cmp-target').forEach(el => el.classList.remove('cmp-target'));
  };
  const showCardCmp = (card) => {
    const uid = card && card.dataset.uid;
    if (!uid) return;
    const it = s.inventory.find(x => x.uid === uid);
    if (!it) return;
    clearTarget();
    const targetKey = card.dataset.cmpTarget;
    if (targetKey) {
      const slotEl = bodyEl.querySelector(`.eq-slot[data-eq-slot="${targetKey}"]`);
      if (slotEl) slotEl.classList.add('cmp-target');
    }
    showTip(card, () => {
      const live = s.inventory.find(x => x.uid === uid);
      return live ? gearCompareTip(s, live) : '';
    }, 'left');
  };
  const showBestPreview = (btn) => {
    const best = findBestLoadout(s);
    if (!best || best.changedCount === 0) return;
    clearTarget();
    for (const ch of best.changes) {
      const k = ch.slot === 'relic' ? `relic:${ch.idx}` : ch.slot;
      const slotEl = bodyEl.querySelector(`.eq-slot[data-eq-slot="${k}"]`);
      if (slotEl) slotEl.classList.add('cmp-target');
    }
    showTip(btn, () => equipBestTip(s), 'left');
  };
  bodyEl.addEventListener('mouseover', e => {
    const bestBtn = e.target.closest && e.target.closest('[data-act="equipBest"]:not(:disabled)');
    if (bestBtn) {
      if (e.relatedTarget && bestBtn.contains(e.relatedTarget)) return;
      showBestPreview(bestBtn);
      return;
    }
    const card = e.target.closest && e.target.closest('.gear-card[data-uid]');
    if (!card) return;
    if (e.relatedTarget && card.contains(e.relatedTarget)) return;
    showCardCmp(card);
  });
  bodyEl.addEventListener('mouseout', e => {
    const bestBtn = e.target.closest && e.target.closest('[data-act="equipBest"]');
    if (bestBtn) {
      if (e.relatedTarget && bestBtn.contains(e.relatedTarget)) return;
      clearTarget(); hideTip();
      return;
    }
    const card = e.target.closest && e.target.closest('.gear-card[data-uid]');
    if (!card) return;
    if (e.relatedTarget && card.contains(e.relatedTarget)) return;
    clearTarget();
    hideTip();
  });
  bodyEl.addEventListener('focusin', e => {
    const bestBtn = e.target.closest && e.target.closest('[data-act="equipBest"]:not(:disabled)');
    if (bestBtn) { showBestPreview(bestBtn); return; }
    const card = e.target.closest && e.target.closest('.gear-card[data-uid]');
    if (card) showCardCmp(card);
  });
  bodyEl.addEventListener('focusout', e => {
    const bestBtn = e.target.closest && e.target.closest('[data-act="equipBest"]');
    if (bestBtn && !(e.relatedTarget && bestBtn.contains(e.relatedTarget))) { clearTarget(); hideTip(); return; }
    const card = e.target.closest && e.target.closest('.gear-card[data-uid]');
    if (card && !(e.relatedTarget && card.contains(e.relatedTarget))) { clearTarget(); hideTip(); }
  });

  const bar = $('gw-drag');
  let drag = null;
  bar.addEventListener('pointerdown', e => {
    if (e.target.closest('#gw-close')) return;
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
    const x = Math.max(0, Math.min(maxX, e.clientX - drag.dx));
    const y = Math.max(0, Math.min(maxY, e.clientY - drag.dy));
    win.style.left = x + 'px';
    win.style.top = y + 'px';
  });
  const endDrag = () => { drag = null; win.classList.remove('dragging'); };
  bar.addEventListener('pointerup', endDrag);
  bar.addEventListener('pointercancel', endDrag);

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
      const minW = Math.min(720, window.innerWidth - 20);
      const minH = Math.min(480, window.innerHeight - 20);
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

function toggleGearWindow(s, force) {
  const win = $('gear-win');
  if (!win) return;
  const show = force === undefined ? win.classList.contains('hidden') : !!force;
  win.classList.toggle('hidden', !show);
  if (show) {
    win.style.zIndex = '112';
    const sw = $('stats-win');
    if (sw) sw.style.zIndex = '110';
    renderGearWindow(s);
  } else hideTip();
  const bg = $('btn-gear');
  if (bg) bg.classList.toggle('active', show);
}

function renderGearWindow(s) {
  const win = $('gear-win'), body = $('gw-body');
  if (!win || !body || win.classList.contains('hidden')) return;
  const la = s.lootAuto || {};
  const gKey = `${gearFingerprint(s)}|${Object.keys(s.talentRanks || {}).length}|${s.patrons.equipped.length}|${autoLootOpen ? 1 : 0}|${la.common || ''},${la.magic || ''},${la.rare || ''},${la.epic || ''},${la.legendary || ''},${la.mythic || ''},${la.mythic_plus || ''}`;
  if (gKey === lastGearKey && lastGearHtml) return;
  lastGearKey = gKey;
  const html = gearWindowHtml(s);
  if (html === lastGearHtml) return;
  if (!lastGearHtml) {
    body.innerHTML = html;
  } else {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    morphChildren(body, tpl.content);
  }
  lastGearHtml = html;
  syncMythicAsh(body);
}

function fmtSignedPct(v) {
  const r = Math.round(v * 10) / 10;
  if (Math.abs(r) < 0.05) return '0%';
  const s = Math.abs(r) >= 10 ? Math.round(Math.abs(r)).toString() : Math.abs(r).toFixed(1).replace(/\.0$/, '');
  return (r > 0 ? '+' : '−') + s + '%';
}
function fmtSignedVal(v, isPct) {
  const r = Math.round(v * 10) / 10;
  if (Math.abs(r) < 0.05) return isPct ? '0%' : '0';
  const sign = r > 0 ? '+' : '−';
  if (isPct) return sign + Math.abs(r).toFixed(1).replace(/\.0$/, '') + '%';
  return sign + fmt(Math.round(Math.abs(r)));
}
function cmpBadgeHtml(cmp) {
  if (!cmp) return '';
  const slotNote = cmp.slot === 'relic' && cmp.targetIdx !== null
    ? `<span class="cmp-slot-tag">${cmp.isEmpty ? `слот ${cmp.targetIdx + 1}` : `вместо сл. ${cmp.targetIdx + 1}`}</span>` : '';
  if (cmp.verdict === 'empty') {
    return `<span class="cmp-badge empty">в пустой слот</span>${slotNote}`;
  }
  const arrow = cmp.verdict === 'better' ? '▲' : cmp.verdict === 'worse' ? '▼' : '≈';
  const trade = cmp.tradeoff ? ' <em class="cmp-trade" title="Одни параметры растут, другие падают">обмен</em>' : '';
  return `<span class="cmp-badge ${cmp.verdict}">${arrow} ${fmtSignedPct(cmp.scorePct)}${trade}</span>${slotNote}`;
}
function cmpStatChips(cmp) {
  if (!cmp) return '';
  const chips = [];
  const push = (label, val, cls) => chips.push(`<span class="cmp-chip ${cls}">${label} <b>${val}</b></span>`);
  const st = cmp.stats;
  if (Math.abs(st.click.pct) >= 0.3) push('Клик', fmtSignedPct(st.click.pct), st.click.pct > 0 ? 'up' : 'down');
  if (Math.abs(st.dps.pct) >= 0.3) push('DPS', fmtSignedPct(st.dps.pct), st.dps.pct > 0 ? 'up' : 'down');
  if (Math.abs(st.crit.delta) >= 0.1) push('Крит', fmtSignedVal(st.crit.delta, true), st.crit.delta > 0 ? 'up' : 'down');
  if (Math.abs(st.hp.delta) >= 1) push('HP', fmtSignedVal(st.hp.delta, false), st.hp.delta > 0 ? 'up' : 'down');
  if (Math.abs(st.gold.pct) >= 0.3) push('Золото', fmtSignedPct(st.gold.pct), st.gold.pct > 0 ? 'up' : 'down');
  if (Math.abs(st.xp.pct) >= 0.3) push('Опыт', fmtSignedPct(st.xp.pct), st.xp.pct > 0 ? 'up' : 'down');
  if (cmp.hookDiff.gained) push('+', `«${cmp.hookDiff.gained.name}»`, 'up');
  if (cmp.hookDiff.lost) push('−', `«${cmp.hookDiff.lost.name}»`, 'down');
  return chips.length ? `<div class="cmp-chips">${chips.join('')}</div>` : '';
}
function gearCompareTip(s, it) {
  const cmp = compareItem(s, it);
  if (!cmp) return '';
  const r = RARITIES.find(x => x.id === it.rarity) || RARITIES[0];
  const slotObj = SLOTS.find(x => x.id === it.slot);
  const slotLabel = it.slot === 'relic' ? `Реликвия · слот ${(cmp.targetIdx ?? 0) + 1}` : (slotObj ? slotObj.name : it.slot);
  const headCol = cmp.verdict === 'empty' ? '#b8c4d8' : cmp.verdict === 'better' ? '#8fd48a' : cmp.verdict === 'worse' ? '#d9544c' : '#b8c4d8';
  const curName = cmp.current ? cmp.current.name : 'пустой слот';
  const curR = cmp.current ? RARITIES.find(x => x.id === cmp.current.rarity) : null;

  let affixRows = '';
  for (const d of cmp.affixDiffs) {
    const curStr = d.cur ? (d.isPct ? `+${d.cur}%` : `+${fmt(Math.round(d.cur))}`) : '—';
    const nxtStr = d.next ? (d.isPct ? `+${d.next}%` : `+${fmt(Math.round(d.next))}`) : '—';
    const dStr = d.sign === 'same' ? '=' : fmtSignedVal(d.delta, d.isPct);
    const lbl = d.key === 'flatDmg' ? 'Урон оружия' : (STAT_LABEL[d.key] || d.name);
    affixRows += `<div class="cmp-trow ${d.sign}"><span class="cmp-tk">${lbl}</span><span class="cmp-tv"><i>${curStr}</i> → <b>${nxtStr}</b></span><em class="cmp-td">${dStr}</em></div>`;
  }
  let hookHtml = '';
  if (cmp.hookDiff.gained) hookHtml += `<div class="cmp-thook up">+ «${cmp.hookDiff.gained.name}»: ${cmp.hookDiff.gained.desc}</div>`;
  if (cmp.hookDiff.lost) hookHtml += `<div class="cmp-thook down">− «${cmp.hookDiff.lost.name}»: потеряется при замене</div>`;
  if (cmp.hookDiff.same) hookHtml += `<div class="cmp-thook same">= «${cmp.hookDiff.same.name}» сохранится</div>`;

  const st = cmp.stats;
  const sumRows = [];
  const addSum = (k, before, after, deltaStr, cls) => sumRows.push(`<div class="it-row"><span>${k}</span><b class="cmp-v ${cls}">${before} → ${after} (${deltaStr})</b></div>`);
  if (Math.abs(st.click.pct) >= 0.1) addSum('Ср. клик', fmt(st.click.before), fmt(st.click.after), fmtSignedPct(st.click.pct), st.click.pct > 0 ? 'up' : 'down');
  if (Math.abs(st.dps.pct) >= 0.1) addSum('DPS отряда', fmt(st.dps.before), fmt(st.dps.after), fmtSignedPct(st.dps.pct), st.dps.pct > 0 ? 'up' : 'down');
  if (Math.abs(st.crit.delta) >= 0.05) addSum('Шанс крита', `${Math.round(st.crit.before)}%`, `${Math.round(st.crit.after)}%`, fmtSignedVal(st.crit.delta, true), st.crit.delta > 0 ? 'up' : 'down');
  if (Math.abs(st.hp.delta) >= 1) addSum('Макс. HP', fmt(st.hp.before), fmt(st.hp.after), fmtSignedVal(st.hp.delta, false), st.hp.delta > 0 ? 'up' : 'down');
  if (Math.abs(st.gold.pct) >= 0.1) addSum('Золото ×', st.gold.before.toFixed(2), st.gold.after.toFixed(2), fmtSignedPct(st.gold.pct), st.gold.pct > 0 ? 'up' : 'down');
  if (Math.abs(st.xp.pct) >= 0.1) addSum('Опыт ×', st.xp.before.toFixed(2), st.xp.after.toFixed(2), fmtSignedPct(st.xp.pct), st.xp.pct > 0 ? 'up' : 'down');

  const verdictLine = cmp.verdict === 'empty'
    ? 'Слот пуст — надевание сразу усилит героя'
    : cmp.verdict === 'better'
      ? `Итоговая мощь билда: ▲ ${fmtSignedPct(cmp.scorePct)}${cmp.tradeoff ? ' (с обменом параметров)' : ''}`
      : cmp.verdict === 'worse'
        ? `Итоговая мощь билда: ▼ ${fmtSignedPct(cmp.scorePct)}${cmp.tradeoff ? ' (с обменом параметров)' : ''}`
        : 'Равноценная замена по общей мощи';

  const RAR_COL = { common: '#cfc5b0', magic: '#5b94eb', rare: '#e0c154', epic: '#b074f4', legendary: '#f59b32', mythic: '#e83830', mythic_plus: '#ff4a3c', relic: '#c46bf0' };
  const rarCol = RAR_COL[r.id] || '#cfc5b0';
  const isMp = r.id === 'mythic_plus';
  const gearHead = `<div class="it-head" data-tip-rar="${r.id}">
    <div class="it-ic${isMp ? ' mythic-ash-host' : ''}"${isMp ? ' data-ash="icon"' : ''} style="--ic:${rarCol}">${assets.gear(it.slot)}</div>
    <div class="it-name ${r.cls}${isMp ? ' mythic-ash-host' : ''}"${isMp ? ' data-ash="title"' : ''}>${it.name}</div>
    <div class="it-sub">${slotLabel} · ${r.name}</div>
  </div>`;

  return gearHead
    + `<div class="cmp-vs">Сравнение с: <b class="${curR ? curR.cls : ''}">${curName}</b></div>`
    + (affixRows ? `<div class="cmp-tsec">Свойства предмета</div><div class="cmp-tlist">${affixRows}</div>` : '')
    + hookHtml
    + (sumRows.length ? `<div class="cmp-tsec">Влияние на героя</div><div class="it-rows">${sumRows.join('')}</div>` : '')
    + `<div class="it-state ${cmp.verdict === 'better' || cmp.verdict === 'worse' || cmp.verdict === 'empty' ? 'on' : 'off'}" style="--ic:${headCol}">${verdictLine}</div>`;
}

function equipBestTip(s) {
  const best = findBestLoadout(s);
  if (!best || best.changedCount === 0) return '';
  const profObj = GEAR_PROFILES.find(p => p.id === best.profile) || GEAR_PROFILES[0];
  let rows = '';
  for (const ch of best.changes) {
    const fromR = ch.from ? RARITIES.find(r => r.id === ch.from.rarity) : null;
    const toR = ch.to ? RARITIES.find(r => r.id === ch.to.rarity) : null;
    const fromName = ch.from ? ch.from.name : 'пусто';
    const toName = ch.to ? ch.to.name : 'пусто';
    rows += `<div class="cmp-brow"><span class="cmp-bslot">${ch.slotName}</span><span class="cmp-bval"><i class="${fromR ? fromR.cls : ''}">${fromName}</i> → <b class="${toR ? toR.cls : ''}">${toName}</b></span></div>`;
  }
  const st = best.stats;
  const sumRows = [];
  const addSum = (k, before, after, deltaStr, cls) => sumRows.push(`<div class="it-row"><span>${k}</span><b class="cmp-v ${cls}">${before} → ${after} (${deltaStr})</b></div>`);
  if (Math.abs(st.click.pct) >= 0.1) addSum('Ср. клик', fmt(st.click.before), fmt(st.click.after), fmtSignedPct(st.click.pct), st.click.pct > 0 ? 'up' : 'down');
  if (Math.abs(st.dps.pct) >= 0.1) addSum('DPS отряда', fmt(st.dps.before), fmt(st.dps.after), fmtSignedPct(st.dps.pct), st.dps.pct > 0 ? 'up' : 'down');
  if (Math.abs(st.crit.delta) >= 0.05) addSum('Шанс крита', `${Math.round(st.crit.before)}%`, `${Math.round(st.crit.after)}%`, fmtSignedVal(st.crit.delta, true), st.crit.delta > 0 ? 'up' : 'down');
  if (Math.abs(st.hp.delta) >= 1) addSum('Макс. HP', fmt(st.hp.before), fmt(st.hp.after), fmtSignedVal(st.hp.delta, false), st.hp.delta > 0 ? 'up' : 'down');
  if (Math.abs(st.gold.pct) >= 0.1) addSum('Золото ×', st.gold.before.toFixed(2), st.gold.after.toFixed(2), fmtSignedPct(st.gold.pct), st.gold.pct > 0 ? 'up' : 'down');
  if (Math.abs(st.xp.pct) >= 0.1) addSum('Опыт ×', st.xp.before.toFixed(2), st.xp.after.toFixed(2), fmtSignedPct(st.xp.pct), st.xp.pct > 0 ? 'up' : 'down');

  const gainTxt = best.gainPct >= 0.2 ? `Общая мощь комплекта: ▲ ${fmtSignedPct(best.gainPct)}` : `Замен слотов: ${best.changedCount}`;
  return tipHead('Оптимальный комплект', `приоритет: ${profObj.name}`, '#c8d2e2', ico('diamond'))
    + `<div class="cmp-tsec">Будут заменены (${best.changedCount})</div><div class="cmp-blist">${rows}</div>`
    + (sumRows.length ? `<div class="cmp-tsec">Итоговый эффект</div><div class="it-rows">${sumRows.join('')}</div>` : '')
    + `<div class="it-state on" style="--ic:#8fd48a">${gainTxt}</div>`;
}

function gearWindowHtml(s) {
  const curProf = resolveGearProfile(s);
  const best = findBestLoadout(s, curProf);
  let eqHtml = '<div class="gw-sec-title">НАДЕТО</div><div id="equip-grid">';
  for (const slot of SLOTS) {
    const it = s.equipment[slot.id];
    const r = it ? RARITIES.find(r => r.id === it.rarity) : null;
    const isMp = r && r.id === 'mythic_plus';
    const isMyth = r && (r.id === 'mythic' || r.id === 'mythic_plus');
    eqHtml += `
      <div class="eq-slot ${it ? '' : 'empty'}${r ? ` rar-${r.id}` : ''}${isMyth ? ' is-mythic' : ''}${isMp ? ' is-mythic-plus' : ''}" data-eq-slot="${slot.id}">
        <div class="eq-head"><span class="gear-ic ${r ? 'rar-' + r.id : 'rar-none'}${isMp ? ' mythic-ash-host' : ''}">${assets.gear(slot.id)}</span><div class="eq-meta">
          <div class="slot-name">${slot.name}${r ? ` · <span class="${r.cls}">${r.name}</span>` : ''}</div>
          <div class="item-name ${r ? r.cls : ''}${isMp ? ' mythic-ash-host' : ''}">${it ? itemLabel(it) : '— пусто —'}</div>
        </div>${it ? `<button class="gw-unequip" data-act="unequipSlot" data-id="${slot.id}" title="Снять предмет в сумку">×</button>` : ''}</div>
        ${it ? `<div class="cstats">${itemStats(it, s, true)}</div>` : ''}
      </div>`;
  }
  eqHtml += '</div>';
  eqHtml += '<div class="gw-sec-title" style="margin-top:12px">РЕЛИКВИИ</div><div id="relic-grid">';
  (s.relics || []).forEach((it, i) => {
    eqHtml += `
      <div class="eq-slot ${it ? 'rar-relic' : 'empty'}" data-eq-slot="relic:${i}">
        <div class="eq-head"><span class="gear-ic ${it ? 'rar-relic' : 'rar-none'}">${assets.gear('relic')}</span><div class="eq-meta">
          <div class="slot-name">Слот ${i + 1}</div>
          <div class="item-name ${it ? 'r-relic' : ''}">${it ? it.name : '— пусто —'}</div>
        </div>${it ? `<button class="gw-unequip" data-act="unequipRelic" data-id="${i}" title="Снять реликвию в сумку">×</button>` : ''}</div>
        ${it ? `<div class="cstats">${itemStats(it, s, true)}</div>` : ''}
      </div>`;
  });
  eqHtml += `</div><div class="cdesc" style="margin-top:6px">Реликвии падают с боссов каждых 25 зон.</div>`;

  let meltTotal = 0;
  for (const it of s.inventory) meltTotal += meltValue(it, s);
  const autoRarities = RARITIES.filter(r => r.id !== 'relic');
  let activeAutoCount = 0;
  const autoChips = autoRarities.map(r => {
    const mode = (s.lootAuto && s.lootAuto[r.id]) || 'off';
    if (mode !== 'off') activeAutoCount++;
    const lbl = mode === 'sell' ? 'Продать' : mode === 'melt' ? 'Сталь' : 'Выкл';
    return `<button class="gw-auto-btn mode-${mode}" data-act="toggleAutoLoot" data-id="${r.id}" title="Авторазбор «${r.name}» при добыче: Выкл → Продать → Сталь"><span class="${r.cls}">${r.name}</span>: <b>${lbl}</b></button>`;
  }).join('');
  const profBtns = GEAR_PROFILES.map(p =>
    `<button class="gw-prof-btn ${p.id === curProf ? 'active' : ''}" data-act="gearProfile" data-id="${p.id}" title="${p.desc}">${p.name}</button>`
  ).join('');
  const bestLabel = best.changedCount > 0
    ? (best.gainPct >= 0.3 ? `Надеть лучшее (${fmtSignedPct(best.gainPct)})` : `Надеть лучшее (${best.changedCount})`)
    : 'Надето лучшее';
  let bagHtml = `
    <div class="gw-bag-head">
      <div class="gw-sec-title">СУМКА (${s.inventory.length}/${CONFIG.INV_CAP})</div>
      <button class="gw-auto-toggle ${autoLootOpen ? 'open' : ''} ${activeAutoCount ? 'has-active' : ''}" data-act="toggleAutoMenu" title="Настроить автопродажу и автопереплавку по редкости">Авторазбор${activeAutoCount ? ` (${activeAutoCount})` : ''} <span class="gw-arr">▾</span></button>
    </div>
    <div class="gw-prof-bar">
      <span class="gw-prof-lbl" title="По какому критерию оценивать предметы и подбирать лучшее снаряжение">Подбор вещей</span>
      <div class="gw-prof-btns">${profBtns}</div>
    </div>
    <div class="gw-actions">
      <button class="btn gold gw-best-btn" data-act="equipBest" ${best.changedCount > 0 ? '' : 'disabled'}>${bestLabel}</button>
      <div class="gw-bulk-row">
        <button class="btn" data-act="sellAll" ${s.inventory.length ? '' : 'disabled'}>Продать всё (${s.inventory.length})</button>
        <button class="btn gw-melt-btn" data-act="meltAll" ${s.inventory.length ? '' : 'disabled'}>Переплавить → ${fmt(meltTotal)} стали</button>
      </div>
    </div>
    <div class="collapse gw-auto-wrap ${autoLootOpen ? '' : 'closed'}"><div class="collapse-in"><div class="gw-auto">${autoChips}</div></div></div>
    <div class="gw-bag-list">`;
  if (s.inventory.length === 0) {
    bagHtml += `<div class="cdesc">Сумка пуста. Боссы каждые 5 зон оставляют снаряжение.</div>`;
  }
  s.inventory.forEach(it => {
    const r = RARITIES.find(r => r.id === it.rarity) || RARITIES[0];
    const isMp = r.id === 'mythic_plus';
    const isMyth = r.id === 'mythic' || isMp;
    const cmp = compareItem(s, it);
    const targetKey = it.slot === 'relic' ? `relic:${cmp ? (cmp.targetIdx ?? 0) : 0}` : it.slot;
    const clsVerdict = cmp ? `cmp-${cmp.verdict}` : '';
    bagHtml += `
      <div class="card gear-card rar-${r.id} ${clsVerdict}${isMyth ? ' is-mythic' : ''}${isMp ? ' is-mythic-plus' : ''}" data-uid="${it.uid}" data-cmp-target="${targetKey}">
        <div class="row1"><span class="gear-ic rar-${r.id}${isMp ? ' mythic-ash-host' : ''}">${assets.gear(it.slot)}</span><div class="gear-head-txt"><span class="cname ${r.cls}${isMp ? ' mythic-ash-host' : ''}">${itemLabel(it)}</span><span class="gear-subrow"><span class="clvl rar-tag ${r.cls}">${r.name}</span>${cmpBadgeHtml(cmp)}</span></div></div>
        <div class="cstats">${itemStats(it)}</div>
        ${cmpStatChips(cmp)}
        <div class="gear-actions">
          <button class="btn ${cmp && (cmp.verdict === 'better' || cmp.verdict === 'empty') ? 'gold' : ''}" data-act="equipItem" data-id="${it.uid}">Надеть</button>
          <button class="btn" data-act="sellItem" data-id="${it.uid}">Продать · ${assets.coin()}${fmt(sellPrice(it))}</button>
          <button class="btn gw-melt-btn" data-act="meltItem" data-id="${it.uid}" title="Переплавить предмет в костную сталь">Сталь · ${fmt(meltValue(it, s))}</button>
        </div>
      </div>`;
  });
  bagHtml += '</div>';

  return `<div class="gw-col-eq">${eqHtml}</div><div class="gw-col-bag">${bagHtml}</div>`;
}

function itemLabel(it) {
  return it.name;
}
const STAT_ORDER = ['dmgPct', 'critCh', 'haste', 'hpFlat', 'goldPct', 'xpPct'];
const STAT_LABEL = {
  dmgPct: 'Урон клика и отряда',
  critCh: 'Шанс крита',
  haste: 'Скорость атаки отряда',
  hpFlat: 'Максимум здоровья',
  goldPct: 'Золото с убийств',
  xpPct: 'Опыт с убийств',
};
function itemStats(it, s = null, isEquipped = false) {
  const rows = [];
  if (it.flatDmg) {
    const sharpLvl = (isEquipped && s && it.slot === 'weapon') ? softLevel(s.weaponSharp || 0) : 0;
    if (sharpLvl > 0) {
      const sharpPct = Math.round(sharpLvl * 10);
      const effDmg = Math.round(it.flatDmg * (1 + sharpPct / 100));
      rows.push(`<div class="ist-row ist-wpn"><span class="ist-lbl">Урон оружия</span><b class="ist-val">+${fmt(effDmg)} <small class="ist-forge">(база ${fmt(it.flatDmg)} · +${sharpPct}%)</small></b></div>`);
    } else {
      rows.push(`<div class="ist-row ist-wpn"><span class="ist-lbl">Урон оружия</span><b class="ist-val">+${fmt(it.flatDmg)}</b></div>`);
    }
  }
  const sorted = [...(it.affixes || [])].sort((a, b) => {
    const ia = STAT_ORDER.indexOf(a.key);
    const ib = STAT_ORDER.indexOf(b.key);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  for (const a of sorted) {
    const def = AFFIXES[a.key];
    if (!def) continue;
    const val = def.isPct ? `${a.value}%` : fmt(Math.round(a.value));
    const lbl = STAT_LABEL[a.key] || def.name;
    rows.push(`<div class="ist-row"><span class="ist-lbl">${lbl}</span><b class="ist-val">+${val}</b></div>`);
  }
  if (isEquipped && s) {
    if (it.slot === 'weapon' && (s.forgeCrit || 0) > 0) {
      const fc = softLevel(s.forgeCrit);
      rows.push(`<div class="ist-row ist-forge-row"><span class="ist-lbl">Руны кузни (крит)</span><b class="ist-val">+${(fc * 0.5).toFixed(1)}% · +${(fc * 0.04).toFixed(2)}×</b></div>`);
    }
    if (it.slot === 'armor' && (s.boneFlesh || 0) > 0) {
      const bf = Math.round(softLevel(s.boneFlesh) * 4);
      rows.push(`<div class="ist-row ist-forge-row"><span class="ist-lbl">Закалка брони</span><b class="ist-val">+${bf}% здоровья</b></div>`);
    }
  }
  if (it.hook && LEGEND_HOOKS[it.hook]) {
    const h = LEGEND_HOOKS[it.hook];
    rows.push(`<div class="ist-hook"><b>«${h.name}»</b><span>${h.desc}</span></div>`);
  }
  return `<div class="ist-list">${rows.join('')}</div>`;
}

// ---- Испытания ----
function trialStatus(s, t) {
  const r = s.runTrials;
  const cur = s.zone;
  switch (t.id) {
    case 'pacifist':    return r.pacifistOk ? `Клятва держится · зона ${cur}/50` : 'Клятва нарушена кликом';
    case 'sinless':     return r.sinlessOk ? `Жив · зона ${cur}/100` : 'Смерть уже была в этой жизни';
    case 'poor':        return Object.values(s.companions).every(v => !v) ? `Нищета соблюдена · зона ${cur}/30` : 'Отряд уже нанят';
    case 'sprinter':    return `${fmtTime(Math.max(0, s.lifetime.playSec - r.runStartPlaySec))} от начала · зона ${cur}/30`;
    case 'bossbane':    return `Боссов за жизнь: ${r.runBossKills}/25`;
    case 'smith':       return `Наковальня: ${s.camp.anvil}/5 ур.`;
    case 'legion':      return `Скелетов: ${s.skeletons || 0}/20`;
    case 'executioner': return `Серия быстрых боссов: ${r.fastStreak}/10`;
    default: return '';
  }
}

function tabTrials(s) {
  let html = `<div class="card"><div class="cdesc">Испытание нужно выполнить <b>за одну жизнь</b>. Награда навсегда: уникальный узел покровителя, который затем включается в окне «Покровители» на панели героя (слоты открывает Архив Безумца).</div></div>`;
  for (const t of TRIALS) {
    const done = s.trials.done.includes(t.id);
    const node = PATRON_NODES.find(n => n.id === t.node);
    html += `
      <div class="card trial-card ${done ? 't-done' : ''}">
        <div class="row1"><span class="cicon">${assets.trial(t.id, t.icon)}</span><span class="cname">${t.name}</span><span class="clvl">${done ? 'выполнено' : 'в пути'}</span></div>
        <div class="cdesc">Условие: ${t.desc}</div>
        ${done ? '' : `<div class="cstats">Сейчас: ${trialStatus(s, t)}</div>`}
        <div class="dd-reward">Награда: узел «${node ? node.name : '?'}»: <b>${node ? node.desc : ''}</b></div>
      </div>`;
  }
  return html;
}

// ---- D6: Лагерь. Карточки строений: трек уровней с «пиком отдачи», эффект сейчас и дальше, цена ----
const CAMP_TRACK = 20;   // сколько уровней показывает трек (пик отдачи — на CAMP_SOFT_LEVEL)
function campGain(b, s, lvl) {   // что даёт переход lvl → lvl+1: [значение сейчас, значение после, подпись]
  const soft = softLevel;
  if (b.id === 'anvil') { const k = 10 * (1 + anvilSynergy(s)); return [soft(lvl) * k, soft(lvl + 1) * k, '% урона оружия']; }
  if (b.id === 'altar') return [soft(lvl) * 8, soft(lvl + 1) * 8, '% опыта'];
  return [Math.floor(lvl / 5), Math.floor((lvl + 1) / 5), ' слот узлов'];
}
function campTrackHtml(b, lvl) {
  let seg = '';
  for (let i = 1; i <= CAMP_TRACK; i++) {
    const on = i <= lvl;
    seg += `<i class="cp-seg ${on ? 'on' : ''} ${b.id === 'archive' && i % 5 === 0 ? 'slot' : ''}"></i>`;
  }
  const over = lvl > CAMP_TRACK ? `<span class="cp-over">+${lvl - CAMP_TRACK}</span>` : '';
  return `<div class="cp-track" aria-hidden="true">${seg}${over}</div>`;
}
function campCardHtml(s, b) {
  const lvl = s.camp[b.id], cost = campCost(b, lvl), can = s.gold >= cost;
  const [now, nxt, unit] = campGain(b, s, lvl);
  const delta = nxt - now;
  const fmtV = (v) => (Math.round(v * 10) / 10).toString();
  const ruPl = (n) => { const m = n % 100, d = n % 10; return (m >= 11 && m <= 14) ? 'слотов узлов' : d === 1 ? 'слот узлов' : (d >= 2 && d <= 4) ? 'слота узлов' : 'слотов узлов'; };
  const uNow = b.id === 'archive' ? ' ' + ruPl(now) : unit, uNxt = b.id === 'archive' ? ' ' + ruPl(nxt) : unit;
  const returnLine = b.id === 'archive'
    ? `<div class="cp-return">Слот узлов даёт каждый 5-й уровень (следующий на ур. ${(Math.floor(lvl / 5) + 1) * 5})</div>`
    : '';
  let html = `<div class="card camp-card ${can ? 'can' : ''}" data-camp="${b.id}">
    <div class="row1"><span class="cicon">${assets.camp(b.id).icon}</span><span class="cname">${b.name}</span><span class="clvl">ур. ${lvl}</span></div>
    <div class="cdesc">${b.desc}</div>
    ${campTrackHtml(b, lvl)}
    <div class="cp-eff"><span class="cp-now">Сейчас: <b>+${fmtV(now)}${uNow}</b></span><span class="cp-arrow">→</span><span class="cp-next">ур. ${lvl + 1}: <b>+${fmtV(nxt)}${uNxt}</b> <em>(${delta >= 0 ? '+' : ''}${fmtV(delta)})</em></span></div>
    ${returnLine}
    <button class="btn gold cp-buy" data-act="camp" data-id="${b.id}" ${can ? '' : 'disabled'}>Возвести · ${assets.coin()}${fmt(cost)}${can ? '' : ` <small>не хватает ${assets.coin()}${fmt(cost - s.gold)}</small>`}</button>`;
  if (b.id === 'altar' && s.hero.classId === 'fanatic') html += `
    <button class="btn cp-sac" data-act="sacrifice" ${s.gold >= 1 ? '' : 'disabled'}>Принести всё в жертву · ${assets.coin()}${fmt(s.gold)} → сила навеки</button>
    ${s.sacrifice > 0 ? `<div class="cstats">Принесено: ${assets.coin()}${fmt(s.sacrifice)} · урон клика ×${(1 + fanaticSacrificeBonus(s)).toFixed(2)}</div>` : ''}`;
  return html + '</div>';
}
let forgeSlot = 'weapon';
const FORGE_SLOT_ACC = {
  weapon: 'оружие',
  helmet: 'шлем',
  armor:  'броню',
  amulet: 'амулет',
  ring:   'кольцо',
  boots:  'сапоги',
};
const FORGE_SLOT_GEN = {
  weapon: 'оружия',
  helmet: 'шлема',
  armor:  'брони',
  amulet: 'амулета',
  ring:   'кольца',
  boots:  'сапог',
};

function tabForge(s) {
  if (!SLOTS.some(sl => sl.id === forgeSlot)) forgeSlot = 'weapon';
  const soft = softLevel;
  const wpn = !!s.equipment.weapon;
  const arm = !!s.equipment.armor;
  const bagSteel = (s.inventory || []).reduce((a, it) => a + meltValue(it, s), 0);
  const f = (v) => (Math.round(v * 10) / 10).toString();
  const fc = s.forgeCrit || 0;

  // Усиления надетого снаряжения (заточка / закалка / руны)
  const rows = [
    { act: 'sharp', name: 'Заточка оружия', n: s.weaponSharp, max: CONFIG.CAMP_SHARP_MAX, cost: sharpCost(s), ok: wpn,
      eff: (m) => m ? `Максимум (+${f(soft(s.weaponSharp) * 10)}% урона оружия)` : `+${f(soft(s.weaponSharp) * 10)}% → <b>+${f(soft(s.weaponSharp + 1) * 10)}% урона оружия</b>`,
      note: wpn ? '' : 'нужно оружие' },
    { act: 'flesh', name: 'Закалка брони', n: s.boneFlesh, max: CONFIG.CAMP_FLESH_MAX, cost: fleshCost(s), ok: arm,
      eff: (m) => m ? `Максимум (+${f(soft(s.boneFlesh) * 4)}% здоровья на броне)` : `+${f(soft(s.boneFlesh) * 4)}% → <b>+${f(soft(s.boneFlesh + 1) * 4)}% здоровья на броне</b>`,
      note: arm ? '' : 'нужна броня' },
    { act: 'forgeCrit', name: 'Гравировка рун', n: fc, max: CONFIG.CAMP_CRIT_MAX, cost: forgeCritCost(s), ok: wpn,
      eff: (m) => m
        ? `Максимум (+${f(soft(fc) * 0.5)}% крит · +${(soft(fc) * 0.04).toFixed(2)}× на оружии)`
        : `+${f(soft(fc) * 0.5)}% → <b>+${f(soft(fc + 1) * 0.5)}% крита</b> · <b>+${((soft(fc + 1) - soft(fc)) * 0.04).toFixed(2)}×</b> (оружие)`,
      note: wpn ? '' : 'нужно оружие' },
  ];

  let upHtml = '';
  for (const r of rows) {
    const maxed = r.n >= r.max, can = !maxed && r.ok && s.steel >= r.cost;
    upHtml += `<button class="cp-forge-row ${can ? 'can' : ''} ${maxed ? 'maxed' : ''}" data-act="${r.act}" ${can ? '' : 'disabled'}>
      <span class="cp-f-top"><span class="cp-f-name">${r.name}</span><span class="cp-f-n">${r.n}/${r.max}</span></span>
      <span class="cp-f-bar"><i style="width:${r.n / r.max * 100}%"></i></span>
      <span class="cp-f-eff">${r.eff(maxed)}${r.note ? ` · ${r.note}` : ''}</span>
      <span class="cp-f-cost">${maxed ? '' : `${fmt(r.cost)} стали`}</span></button>`;
  }

  // Переключатель всех 6 слотов снаряжения (кроме реликвий)
  const slotsBar = SLOTS.map(sl => {
    const eq = s.equipment[sl.id];
    const r = eq ? (RARITIES.find(x => x.id === eq.rarity) || RARITIES[0]) : null;
    const rf = slotReforgeCount(s, sl.id);
    const active = sl.id === forgeSlot;
    return `<button type="button" class="fg-slot-btn${active ? ' active' : ''}${eq ? ` has ${r.cls}` : ' empty'}" data-act="forgeSlot" data-id="${sl.id}" title="${sl.name}${eq ? `: ${eq.name}` : ' (пусто)'}" aria-label="${sl.name}" aria-pressed="${active}">
      <span class="fg-slot-ic">${assets.gear(sl.id, eq ? eq.rarity : 'common')}</span>
      ${rf > 0 ? `<span class="fg-slot-rf">+${rf}</span>` : ''}
    </button>`;
  }).join('');

  const curSlotMeta = SLOTS.find(sl => sl.id === forgeSlot) || SLOTS[0];
  const item = s.equipment[forgeSlot];
  const hasItem = !!item;
  const isWpn = forgeSlot === 'weapon';
  const rfN = slotReforgeCount(s, forgeSlot);
  const rfCost = reforgeCost(s, forgeSlot);
  const rfMaxed = isWpn ? false : rfN >= CONFIG.REFORGE_MAX;
  const canReforge = !rfMaxed && hasItem && s.steel >= rfCost;
  const temperCh = isWpn ? weaponTemperChance(rfN) : 1;
  const temperPctNum = temperCh * 100;
  const temperPctTxt = temperPctNum >= 10
    ? `${Math.round(temperPctNum)}%`
    : `${temperPctNum.toFixed(1).replace(/\.0$/, '')}%`;
  const rrCost = rerollAffixCost(s, forgeSlot);
  const canReroll = hasItem && item.affixes && item.affixes.length > 0 && s.steel >= rrCost;
  const cgCost = craftWeaponCost(s);
  const canCraft = s.steel >= cgCost;

  let itemCard = '';
  if (item) {
    const r = RARITIES.find(x => x.id === item.rarity) || RARITIES[0];
    const affChips = (item.affixes || []).map(a => `<span class="fg-aff">${affixText(a)}</span>`);
    if (isWpn && fc > 0) {
      affChips.push(`<span class="fg-aff fg-aff-forge">Руны: +${f(soft(fc) * 0.5)}% крита · +${(soft(fc) * 0.04).toFixed(2)}×</span>`);
    }
    if (forgeSlot === 'armor' && (s.boneFlesh || 0) > 0) {
      affChips.push(`<span class="fg-aff fg-aff-forge">Закалка: +${f(soft(s.boneFlesh) * 4)}% макс. здоровья</span>`);
    }
    const affs = affChips.join('');
    const hookDef = item.hook && LEGEND_HOOKS[item.hook];
    const sharpPct = isWpn ? Math.round(soft(s.weaponSharp || 0) * 10) : 0;
    const effWpnDmg = isWpn ? Math.round(item.flatDmg * (1 + sharpPct / 100)) : 0;
    const metaLine = isWpn
      ? (sharpPct > 0
        ? `Урон: <b>${fmt(effWpnDmg)}</b> (база ${fmt(item.flatDmg)} · заточка +${sharpPct}%) · зона ${item.zone || 1}`
        : `База: <b>${fmt(item.flatDmg)}</b> урона · зона ${item.zone || 1}`)
      : `${curSlotMeta.name} · зона ${item.zone || 1}${item.reforgeTier ? ` · <b>+${item.reforgeTier * 15}% к свойствам</b>` : ''}`;
    itemCard = `<div class="card fg-wpn">
      <div class="fg-wpn-top">
        <span class="gear-ic ${r.cls}">${assets.gear(forgeSlot, item.rarity)}</span>
        <div class="fg-wpn-info">
          <div class="fg-wpn-name ${r.cls}">${item.name}</div>
          <div class="fg-wpn-dmg">${metaLine}</div>
        </div>
      </div>
      ${affs ? `<div class="fg-affs">${affs}</div>` : ''}
      ${hookDef ? `<div class="fg-wpn-hook">${hookDef.name}: ${hookDef.desc}</div>` : ''}
    </div>`;
  } else {
    itemCard = `<div class="card fg-wpn empty">Слот «${curSlotMeta.name}» пуст — выкуйте предмет ниже</div>`;
  }

  const rfTitle = isWpn ? 'Закалка оружия' : `Перековка ${FORGE_SLOT_GEN[forgeSlot]}`;
  const rfBadge = isWpn ? `+${rfN}` : `${rfN}/${CONFIG.REFORGE_MAX}`;
  const rfBarW = isWpn ? Math.max(1, temperPctNum) : (rfN / CONFIG.REFORGE_MAX * 100);
  const rfEff = isWpn
    ? (hasItem
      ? `+${rfN * 25}% → <b>+${(rfN + 1) * 25}% урона оружия</b> · шанс <b>${temperPctTxt}</b>`
      : `нужно надеть оружие · шанс ${temperPctTxt}`)
    : (rfMaxed
      ? `Максимум (+${rfN * 15}% свойств)`
      : `+${rfN * 15}% → <b>+${(rfN + 1) * 15}% к свойствам</b> · ${hasItem ? 'аффиксы заново' : `нужно надеть ${FORGE_SLOT_ACC[forgeSlot]}`}`);

  return `
    <div class="card fg-head">
      <div class="fg-steel-row">
        <span class="fg-steel-lbl">${ico('steel')} Сталь</span>
        <b class="fg-steel-val">${fmt(s.steel)}</b>
      </div>
      <div class="fg-smelt-row">
        <span class="fg-smelt-note">${s.inventory.length ? `В мешке ${s.inventory.length} предм. → +${fmt(bagSteel)} стали` : 'Мешок пуст — переплавляй ненужное снаряжение в сталь'}</span>
      </div>
    </div>
    <div class="fg-sec-title">Закалка и усиления</div>
    <div class="fg-list">${upHtml}</div>
    <div class="fg-sec-title">Мастерская · ${curSlotMeta.name}</div>
    <div class="fg-slots" role="group" aria-label="Выбор слота для кузни">${slotsBar}</div>
    ${itemCard}
    <div class="fg-list">
      <button class="cp-forge-row ${canReforge ? 'can' : ''} ${rfMaxed ? 'maxed' : ''}" data-act="reforge" ${canReforge ? '' : 'disabled'}>
        <span class="cp-f-top"><span class="cp-f-name">${rfTitle}</span><span class="cp-f-n">${rfBadge}</span></span>
        <span class="cp-f-bar"><i style="width:${rfBarW}%"></i></span>
        <span class="cp-f-eff">${rfEff}</span>
        <span class="cp-f-cost">${rfMaxed ? '' : `${fmt(rfCost)} стали`}</span>
      </button>
      <button class="cp-forge-row ${canReroll ? 'can' : ''}" data-act="rerollAffix" ${canReroll ? '' : 'disabled'}>
        <span class="cp-f-top"><span class="cp-f-name">Перекалка свойств</span><span class="cp-f-n">без лимита</span></span>
        <span class="cp-f-eff">${hasItem ? (item.affixes && item.affixes.length ? (isWpn ? 'Меняет аффиксы без траты закалки' : 'Меняет аффиксы без траты перековки') : 'У предмета нет аффиксов') : `нужно надеть ${FORGE_SLOT_ACC[forgeSlot]}`}</span>
        <span class="cp-f-cost">${fmt(rrCost)} стали</span>
      </button>
      <button class="cp-forge-row ${canCraft ? 'can' : ''}" data-act="craftGear" ${canCraft ? '' : 'disabled'}>
        <span class="cp-f-top"><span class="cp-f-name">Выковать ${FORGE_SLOT_ACC[forgeSlot]}</span><span class="cp-f-n">зона ${s.zone}</span></span>
        <span class="cp-f-eff">Шанс редкости как с врагов (не ниже редкого)</span>
        <span class="cp-f-cost">${fmt(cgCost)} стали</span>
      </button>
    </div>`;
}
function tabCamp(s) {
  return CAMP.map(b => campCardHtml(s, b)).join('');
}
// анимация возведения постройки: ударное кольцо, острые искры, плавный отклик карточки и сегмента
function campBuildFx(id, lvl = 0) {
  const card = document.querySelector(`#tab-body .camp-card[data-camp="${id}"]`); if (!card) return;
  audioEvent(null, { t: 'rune' });
  const icoEl = card.querySelector('.cicon');
  const cr = card.getBoundingClientRect();
  const ir = icoEl ? icoEl.getBoundingClientRect() : null;
  const cx = ir && cr.width ? (ir.left - cr.left + ir.width / 2) : 38;
  const cy = ir && cr.height ? (ir.top - cr.top + ir.height / 2) : 34;
  restartClass(card, 'camp-hit');
  if (lvl > 0) {
    const seg = card.querySelectorAll('.cp-seg')[lvl - 1];
    if (seg) {
      restartClass(seg, 'seg-pop');
      setTimeout(() => seg.isConnected && seg.classList.remove('seg-pop'), 1120);
    }
  }
  if (!reduceMotion) {
    const spawn = (cls, ttl) => {
      const el = document.createElement('i');
      el.className = cls;
      card.appendChild(el);
      const rm = () => { if (el.isConnected) el.remove(); };
      el.addEventListener('animationend', rm, { once: true });
      setTimeout(rm, ttl);
      return el;
    };
    const ring = spawn('cp-ring', 1050);
    ring.style.left = `${cx.toFixed(1)}px`;
    ring.style.top = `${cy.toFixed(1)}px`;

    for (let i = 0; i < 10; i++) {
      const sp = spawn('cp-spark', 1250);
      const ang = (i / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const d = 24 + Math.random() * 28;
      const dx = Math.cos(ang) * d;
      const dy = Math.sin(ang) * d - 6;
      const rot = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
      sp.style.cssText = `left:${cx.toFixed(1)}px;top:${cy.toFixed(1)}px;--dx:${dx.toFixed(1)}px;--dy:${dy.toFixed(1)}px;--rot:${rot.toFixed(1)}deg;animation-delay:${i * 18}ms`;
    }
  }
  clearTimeout(card._hitT);
  card._hitT = setTimeout(() => card.isConnected && card.classList.remove('camp-hit'), 1220);
}

// ---- Владыки (Покровители) — модальное окно ----
function highlightPatronNums(text) {
  return String(text).replace(/([+−-]?\d+(?:[.,]\d+)?%?|×\d+(?:[.,]\d+)?)/g, '<em class="pt-num">$1</em>');
}

function patronsModalHtml(s) {
  const unlocked = s.lifetime.faded >= 1;
  const slots = patronSlots(s);
  const eqIds = s.patrons.equipped || [];
  const used = eqIds.length;

  let altarHtml = '';
  if (unlocked) {
    let sockets = '';
    for (let i = 0; i < slots; i++) {
      const nid = eqIds[i];
      const node = nid ? PATRON_NODES.find(n => n.id === nid) : null;
      if (node) {
        sockets += `
          <button type="button" class="pt-sock filled" data-patron="${node.patron}" data-act="patron" data-id="${node.id}" title="Снять «${node.name}»">
            <span class="pt-sock-txt"><b>${node.name}</b><small>${node.desc}</small></span>
            <span class="pt-sock-x" aria-hidden="true">×</span>
          </button>`;
      } else {
        sockets += `
          <div class="pt-sock empty">
            <span class="pt-sock-txt"><b>Пустой слот</b><small>Выберите узел ниже</small></span>
          </div>`;
      }
    }
    altarHtml = `
      <div class="pt-altar">
        <div class="pt-altar-meta">
          <span class="pt-slots-pill ${used >= slots ? 'full' : ''}" title="Архив Безумца в Лагере открывает новые слоты">
            <span class="pt-slots-lbl">Слоты</span>
            <b class="pt-slots-val">${used}<i>/</i>${slots}</b>
          </span>
        </div>
        <div class="pt-sockets">${sockets}</div>
      </div>`;
  }

  let body = '';
  if (!unlocked) {
    body = `
      <div class="pt-empty">
        <div class="cname">Тишина.</div>
        <div class="cdesc">Владыки заговорят с тобой после первого Угасания — когда Бездна узнает твой вкус.</div>
      </div>`;
  } else {
    const renderNode = (n) => {
      const pr = nodeProgress(s, n);
      const equipped = eqIds.includes(n.id);
      const cls = equipped ? 'equipped' : pr.done ? 'avail' : 'locked';
      const pct = Math.min(100, pr.need > 0 ? (pr.cur / pr.need) * 100 : 0);
      const statusHtml = pr.done
        ? ''
        : `<span class="pt-prog">${fmt(pr.cur)}<i>/</i>${fmt(pr.need)}</span>`;
      return `
        <div class="card pnode ${cls}" data-act="patron" data-id="${n.id}" title="${equipped ? 'Снять узел' : pr.done ? 'Зажечь узел' : n.cond.text}">
          <div class="row1"><span class="cname">${n.name}</span>${statusHtml}</div>
          <div class="cdesc">${highlightPatronNums(n.desc)}</div>
          ${pr.done ? '' : `<div class="pnode-cond">${n.cond.text}</div><div class="milestone-bar"><div style="width:${pct}%"></div></div>`}
        </div>`;
    };

    body = '<div class="pt-grid">';
    for (const p of PATRONS) {
      const vis = assets.patron(p.id);
      const allNodes = PATRON_NODES.filter(n => n.patron === p.id);
      const baseNodes = allNodes.filter(n => !(n.cond && n.cond.trial));
      const trialNodes = allNodes.filter(n => n.cond && n.cond.trial);
      const doneCnt = allNodes.filter(n => nodeProgress(s, n).done).length;
      body += `
        <section class="pt-col" data-patron="${p.id}">
          <div class="pt-col-head">
            <span class="cicon">${vis.icon}</span>
            <div class="pt-col-meta">
              <div class="cname">${p.name}</div>
              <div class="cdesc">${p.theme}</div>
            </div>
            <span class="pt-col-tot" title="Открыто узлов">${doneCnt}/${allNodes.length}</span>
          </div>
          <div class="pt-col-list">
            ${baseNodes.map(renderNode).join('')}
            ${trialNodes.length ? `<div class="pt-divider"><span>Дары испытаний</span></div>${trialNodes.map(renderNode).join('')}` : ''}
          </div>
        </section>`;
    }
    body += '</div>';
  }
  return `
    <div class="mm-head pt-head">
      <button class="mm-x" data-modal-close title="Закрыть" aria-label="Закрыть">×</button>
      <div class="mm-title-row"><i class="mm-orn" aria-hidden="true"></i><h2>Покровители</h2><i class="mm-orn r" aria-hidden="true"></i></div>
      ${altarHtml}
    </div>
    <div class="pt-body">${body}</div>`;
}

function showPatronsModal(s) {
  hideTip();
  showModal(patronsModalHtml(s));
  const ov = $('overlay');
  ov.dataset.kind = 'patrons';
  const modal = ov.querySelector('.modal');
  modal.classList.add('modal-wide', 'pt-modal');
  const bindPatrons = () => {
    modal.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', hideModal));
    modal.addEventListener('click', onPatronClick);
  };
  const onPatronClick = (e) => {
    const el = e.target.closest('[data-act="patron"]');
    if (!el) return;
    const before = s.patrons.equipped.join(',');
    togglePatronNode(s, el.dataset.id);
    if (s.patrons.equipped.join(',') !== before) {
      audioEvent(null, { t: 'rune' });
      const body = modal.querySelector('.pt-body');
      const scrollTop = body ? body.scrollTop : 0;
      modal.innerHTML = patronsModalHtml(s);
      const nextBody = modal.querySelector('.pt-body');
      if (nextBody) nextBody.scrollTop = scrollTop;
      modal.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', hideModal));
      renderDynamic(s);
      updateActionHints(s);
    }
  };
  bindPatrons();
}

function togglePatronNode(s, nodeId) {
  const node = PATRON_NODES.find(n => n.id === nodeId);
  if (!node) return;
  const eq = s.patrons.equipped;
  if (eq.includes(nodeId)) {
    s.patrons.equipped = eq.filter(x => x !== nodeId);
    logLine(`Узел погас: ${node.name}.`, '');
  } else {
    if (!nodeProgress(s, node).done) return;
    if (eq.length >= patronSlots(s)) {
      logLine('Больше не пылает — расширь Архив Безумца или сними узел.', 'boss');
      return;
    }
    eq.push(nodeId);
    logLine(`${node.name} пылает. ${node.desc}.`, 'loot');
  }
}

// ---- D3: Мемориал Пепла — алтарные плиты, кольца прогресса, предпросмотр награды ----
const MM_RING = 2 * Math.PI * 28;
const MM_UNIT = { slaughter: 'ко всему урону', greed: 'к золоту', memory: 'к опыту' };
function memorialVal(m, tier) {
  if (m.id === 'path') return `зона ${startZoneFor(tier)}`;
  if (m.mult) {
    const v = Math.pow(1 + m.per, tier);
    return `×${v >= 100 ? fmt(v) : v.toFixed(2)}`;
  }
  return `+${Math.round(m.per * tier * 100)}%`;
}
function memorialPlateHtml(s, m) {
  const tier = s.memorial[m.id], maxed = tier >= m.max, cost = memorialCost(tier);
  const can = !maxed && s.souls >= cost;
  let preview = '';
  if (m.id === 'path') {
    const now = startBonus(startZoneFor(tier)), nxt = startBonus(startZoneFor(tier + 1));
    preview = `<div class="mm-prev"><span>Старт: ур. ${now.level}, ${assets.coin()}${fmt(now.gold)}</span>${maxed ? '' : `<span class="mm-next">Далее: ур. ${nxt.level}, ${assets.coin()}${fmt(nxt.gold)}</span>`}</div>`;
  }
  const unit = MM_UNIT[m.id] ? `<span class="mm-unit">${MM_UNIT[m.id]}</span>` : '';
  return `<button class="mm-plate ${maxed ? 'maxed' : can ? 'can' : 'cant'}" data-act="mem" data-id="${m.id}" data-mem="${m.id}" ${can ? '' : 'disabled'}>
    <span class="mm-ring">
      <svg viewBox="0 0 68 68"><circle class="mm-ring-bg" cx="34" cy="34" r="28"/><circle class="mm-ring-fg" cx="34" cy="34" r="28" style="stroke-dasharray:${MM_RING.toFixed(1)};stroke-dashoffset:${(MM_RING * (1 - tier / m.max)).toFixed(1)}"/></svg>
      <span class="mm-ico">${assets.memorial(m.id).icon}</span>
    </span>
    <span class="mm-body">
      <span class="mm-top"><span class="mm-name">${m.name}</span><em class="mm-lvl">${tier} / ${m.max}</em></span>
      <span class="mm-eff">
        <span class="mm-now">${memorialVal(m, tier)}</span>${maxed ? '' : `<span class="mm-arrow">→</span><span class="mm-nxt">${memorialVal(m, tier + 1)}</span>`}${unit}
      </span>
      ${preview}
      <span class="mm-foot">
        <span class="mm-tier">${maxed ? 'Предел достигнут' : `Уровень ${tier + 1}`}</span>
        ${maxed ? '' : `<span class="mm-cost">${assets.soulGem()}${fmt(cost)}${can ? '' : `<em class="mm-miss">−${fmt(cost - s.souls)}</em>`}</span>`}
      </span>
    </span></button>`;
}
function tabMemorial(s) {
  return `<div class="mm-grid">${MEMORIAL.map(m => memorialPlateHtml(s, m)).join('')}</div>`;
}

// ---- мемориал: счётчик душ в шапке ----
function renderMemorialBar(s) {
  setTxt($('v-souls'), fmt(s.souls));
}

// ---- кровавая печать Перерождения в центре #topbar + прогрессивный раскол шапки ----
const ROMAN_RB = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
let rbSealKey = '';
let rbLastTipX = 900;
let rbLastReady = false;
let rbResizeBound = false;

// Детерминированный генератор физических разломов:
// одинаковый seed для любого прогресса p ∈ (0..1] (трещины буквально прорастают дальше с каждым угасанием),
// все ветви идут строго наружу под острым углом, без обратных петель и пересечений.
function buildTopbarCracksHtml(progress, ready) {
  const p = ready ? 1 : Math.max(0, Math.min(1, progress));
  if (p <= 0) return { html: '', rightTipX: 900 };
  let seed = 482713;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const f = (n) => n.toFixed(1);

  const cx = 900, cy = 29;
  const maxSteps = 42;
  const activeSteps = ready ? maxSteps : Math.max(1, Math.round(maxSteps * p));
  const branchChance = 0.28 + 0.16 * p;
  const baseHalfW = 1.9 + 1.7 * p;
  const mainLines = [];
  const subLines = [];
  const microLines = [];
  const chasmPolys = [];
  let rightTipX = cx;

  for (const dir of [-1, 1]) {
    let x = cx + dir * 24;
    let y = cy + (dir < 0 ? -1.5 : 2.0);
    const pts = [[x, y]];
    let slope = (dir < 0 ? -0.18 : 0.14);

    for (let i = 1; i <= maxSteps; i++) {
      // Всегда сжигаем одинаковое число rnd() на шаг, чтобы геометрия совпадала при росте p
      const stepLen = 14 + rnd() * 10;
      const kink = (rnd() - 0.5) * 0.42;
      const branchRoll = rnd();
      const bLen1 = 14 + rnd() * 18;
      const bLen2 = 12 + rnd() * 16;
      const bAngSpread = 0.34 + rnd() * 0.34; // острый угол 20°–40° от главной жилы
      const bMicroRoll = rnd();
      const bMicroLen = 9 + rnd() * 12;
      const wJitter = 0.72 + rnd() * 0.56;

      // Плавный возврат к центру по Y, чтобы главная жила не липла к верхнему/нижнему краю
      const pull = (cy - y) * 0.022;
      slope = Math.max(-0.42, Math.min(0.42, slope * 0.45 + kink + pull));
      const nx = x + dir * stepLen;
      const ny = Math.max(10, Math.min(48, y + slope * stepLen));

      if (i <= activeSteps) {
        pts.push([nx, ny, wJitter]);
        if (dir > 0 && nx > rightTipX) rightTipX = nx;
        const t = i / activeSteps;

        // Ответвление от точки излома — строго наружу (dir > 0 вправо, dir < 0 влево)
        // и в сторону, противоположную предыдущему наклону (физика снятия напряжения в камне)
        if (i >= 2 && t < 0.88 && branchRoll < branchChance) {
          const outSign = slope >= 0 ? -1 : 1; // если главная ушла вниз — скол уходит вверх-наружу
          let bx = x, by = y;
          const bSlope1 = outSign * bAngSpread;
          const bx1 = bx + dir * bLen1;
          const by1 = Math.max(2, Math.min(56, by + bSlope1 * bLen1));
          const bSlope2 = bSlope1 * 0.78 + (outSign * 0.08);
          const bx2 = bx1 + dir * bLen2;
          const by2 = Math.max(1, Math.min(57, by1 + bSlope2 * bLen2));
          if (dir > 0 && bx2 > rightTipX) rightTipX = bx2;
          const bPath = `M${f(bx)} ${f(by)} L${f(bx1)} ${f(by1)} L${f(bx2)} ${f(by2)}`;
          if (t < 0.6) subLines.push(bPath);
          else microLines.push(bPath);

          // Тонкий капиллярный отросток, тоже строго наружу
          if (bMicroRoll < 0.42) {
            const mx = bx1 + dir * bMicroLen;
            const my = Math.max(1, Math.min(57, by1 + (bSlope1 * 0.35) * bMicroLen));
            if (dir > 0 && mx > rightTipX) rightTipX = mx;
            microLines.push(`M${f(bx1)} ${f(by1)} L${f(mx)} ${f(my)}`);
          }
        }
      }
      x = nx; y = ny;
    }

    mainLines.push('M' + pts.map(pt => `${f(pt[0])} ${f(pt[1])}`).join(' L'));

    // Сужающийся клиновидный пролом вокруг главной жилы
    const upper = [], lower = [];
    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1 || 1);
      const jit = pts[i][2] || 1;
      const halfW = Math.max(0.25, Math.pow(1 - t, 1.25) * baseHalfW * jit);
      upper.push(`${f(pts[i][0])},${f(pts[i][1] - halfW)}`);
      lower.unshift(`${f(pts[i][0])},${f(pts[i][1] + halfW)}`);
    }
    chasmPolys.push(`<polygon points="${upper.concat(lower).join(' ')}"/>`);
  }

  const mainsD = mainLines.join(' ');
  const subsD  = subLines.join(' ');
  const micD   = microLines.join(' ');

  const emberCount = Math.max(2, Math.round(2 + 11 * p));
  const spread = 12 + 64 * p;
  let embers = '';
  for (let i = 0; i < emberCount; i++) {
    const left = 50 + ((i / (emberCount - 1 || 1)) - 0.5) * spread;
    const dx = ((i % 5) - 2) * 5;
    const dur = (1.8 + (i % 4) * 0.42).toFixed(2);
    const del = (-(i * 0.41)).toFixed(2);
    const cls = i % 3 === 0 ? 'tb-ember lg' : 'tb-ember';
    embers += `<i class="${cls}" style="left:${left.toFixed(1)}%;--dx:${dx}px;--dur:${dur}s;--del:${del}s"></i>`;
  }

  const hot = ready || p >= 0.85;
  const blurStd = (1.5 + 1.1 * p).toFixed(2);
  const glowW = (3.4 + 2.6 * p).toFixed(2);
  const glowOp = (0.18 + 0.30 * p).toFixed(2);
  const chasmOp = (0.52 + 0.34 * p).toFixed(2);
  const subOp = (0.48 + 0.32 * p).toFixed(2);
  const micOp = (0.34 + 0.32 * p).toFixed(2);
  const coreW = (0.55 + 0.45 * p).toFixed(2);
  const coreOp = (0.44 + 0.42 * p).toFixed(2);
  const riftMaskW = (14 + 22 * p).toFixed(1);
  const riftOp = (0.34 + 0.46 * p).toFixed(2);
  const riftSat = (0.78 + 0.28 * p).toFixed(2);
  const riftBri = (0.72 + 0.18 * p).toFixed(2);

  const html = `<div class="tb-cracks-in"><div class="tb-rift-img" aria-hidden="true" style="opacity:${riftOp};filter:saturate(${riftSat}) brightness(${riftBri});-webkit-mask-image:radial-gradient(ellipse ${riftMaskW}% 150% at 50% 50%, #000 28%, transparent 100%);mask-image:radial-gradient(ellipse ${riftMaskW}% 150% at 50% 50%, #000 28%, transparent 100%)"></div><svg class="tb-crack-svg" viewBox="0 0 1800 58" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="tb-chasm-g" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#380608"/>
        <stop offset="28%" stop-color="#7a1316"/>
        <stop offset="50%" stop-color="${hot ? '#c22922' : '#94191a'}"/>
        <stop offset="72%" stop-color="#7a1316"/>
        <stop offset="100%" stop-color="#380608"/>
      </linearGradient>
      <filter id="tb-rift-blur" x="-4%" y="-30%" width="108%" height="160%">
        <feGaussianBlur stdDeviation="${blurStd}"/>
      </filter>
    </defs>
    <!-- подповерхностный кровавый жар -->
    <path d="${mainsD}" fill="none" stroke="${hot ? '#a61f1d' : '#6e1114'}" stroke-width="${glowW}" opacity="${glowOp}" filter="url(#tb-rift-blur)"/>
    <!-- тёмная тень скола -->
    <path d="${subsD}" fill="none" stroke="#020001" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" opacity="0.82"/>
    <path d="${micD}" fill="none" stroke="#020001" stroke-width="1.2" stroke-linecap="round" opacity="0.68"/>
    <g fill="#020001" stroke="#020001" stroke-width="1.8" stroke-linejoin="round" opacity="0.86">${chasmPolys.join('')}</g>
    <!-- заполненные рваные проломы -->
    <g fill="url(#tb-chasm-g)" stroke="${hot ? '#941b1b' : '#631113'}" stroke-width="0.55" stroke-linejoin="round" opacity="${chasmOp}">${chasmPolys.join('')}</g>
    <!-- тонкая светлая кромка сколотого камня -->
    <path d="${mainsD}" fill="none" stroke="rgba(210, 188, 182, 0.15)" stroke-width="0.75" transform="translate(-0.7 -1.0)" stroke-linecap="round"/>
    <!-- вторичные и капиллярные трещины -->
    <path d="${subsD}" fill="none" stroke="${hot ? '#961d1d' : '#6b1315'}" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round" opacity="${subOp}"/>
    <path d="${micD}" fill="none" stroke="${hot ? '#b52b25' : '#7a1719'}" stroke-width="0.5" stroke-linecap="round" opacity="${micOp}"/>
    <!-- тонкая алая жила ядра -->
    <path d="${mainsD}" fill="none" stroke="${hot ? '#e05842' : '#b42e26'}" stroke-width="${coreW}" stroke-linecap="round" stroke-linejoin="round" opacity="${coreOp}"/>
  </svg>${embers}</div>`;
  return { html, rightTipX };
}

function updateTopbarRiftButtons() {
  const cracksIn = document.querySelector('#topbar-cracks .tb-cracks-in');
  const ids = ['btn-memorial', 'btn-fade', 'btn-settings'];
  if (!cracksIn || (rbLastTipX <= 900 && !rbLastReady)) {
    for (const id of ids) {
      const el = $(id);
      if (!el) continue;
      el.classList.remove('rift-hit', 'rift-full');
    }
    return;
  }
  const r = cracksIn.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return;
  const scale = Math.max(r.width / 1800, r.height / 58);
  const tipClientX = r.left + r.width / 2 + (rbLastTipX - 900) * scale;
  for (const id of ids) {
    const el = $(id);
    if (!el) continue;
    const br = el.getBoundingClientRect();
    const hit = rbLastReady || tipClientX >= br.left - 6;
    const full = rbLastReady || tipClientX >= br.left + br.width * 0.55;
    el.classList.toggle('rift-hit', hit);
    el.classList.toggle('rift-full', full);
  }
}

function buildRebirthSealSvg(cur, per, ready, rebirths) {
  const total = Math.max(1, per);
  const p = ready ? 1 : Math.max(0, Math.min(1, cur / total));
  const sigilCol = ready ? '#f6d2b8' : p >= 0.6 ? '#d85444' : p > 0 ? '#9e2824' : '#52343a';
  const sigilGlow = ready ? 'rgba(255, 102, 74, 0.95)' : p > 0 ? 'rgba(196, 40, 32, 0.7)' : 'none';
  const rad = 12.4;
  let arcs = '';
  if (total <= 9) {
    const gapDeg = total <= 3 ? 16 : total <= 6 ? 10 : 6;
    const stepDeg = 360 / total;
    for (let i = 0; i < total; i++) {
      const a0 = (-90 + i * stepDeg + gapDeg / 2) * Math.PI / 180;
      const a1 = (-90 + (i + 1) * stepDeg - gapDeg / 2) * Math.PI / 180;
      const x0 = (26 + rad * Math.cos(a0)).toFixed(2);
      const y0 = (26 + rad * Math.sin(a0)).toFixed(2);
      const x1 = (26 + rad * Math.cos(a1)).toFixed(2);
      const y1 = (26 + rad * Math.sin(a1)).toFixed(2);
      const large = (stepDeg - gapDeg) > 180 ? 1 : 0;
      const lit = ready || i < cur;
      const col = lit ? (ready ? (i === total - 1 ? '#ff9470' : '#ff6a52') : '#c9362c') : 'rgba(46, 20, 24, 0.45)';
      arcs += `<path d="M ${x0} ${y0} A ${rad} ${rad} 0 ${large} 1 ${x1} ${y1}" fill="none" stroke="${col}" stroke-width="${lit ? 1.7 : 1.0}" stroke-linecap="round"/>`;
    }
  } else {
    const circ = 2 * Math.PI * rad;
    const litLen = (circ * p).toFixed(2);
    const col = ready ? '#ff7c5e' : '#c9362c';
    arcs = `<circle cx="26" cy="26" r="${rad}" fill="none" stroke="rgba(46, 20, 24, 0.48)" stroke-width="1.05"/>` +
      (p > 0 ? `<circle cx="26" cy="26" r="${rad}" fill="none" stroke="${col}" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="${litLen} ${circ.toFixed(2)}" transform="rotate(-90 26 26)"/>` : '');
  }
  // Вместо плоской капли — тонкий гравированный готический сигил Клейма (или римская цифра перерождений)
  const centerSigil = rebirths > 0
    ? `<text x="26" y="29.6" text-anchor="middle" fill="${sigilCol}" font-size="10.5" font-weight="600" font-family="DarkgrindCarved, Georgia, serif" style="filter:${sigilGlow !== 'none' ? `drop-shadow(0 0 3px ${sigilGlow})` : 'none'}">${ROMAN_RB[rebirths] || rebirths}</text>`
    : `<g fill="none" stroke="${sigilCol}" stroke-linecap="round" stroke-linejoin="round" style="filter:${sigilGlow !== 'none' ? `drop-shadow(0 0 3px ${sigilGlow})` : 'none'}">
         <path d="M26 17.8 L26 34.2" stroke-width="1.25"/>
         <path d="M22.2 21.8 L26 18.2 L29.8 21.8 L26 25.4 Z" stroke-width="1.05"/>
         <path d="M21.4 26.8 L26 23.8 L30.6 26.8" stroke-width="1.0"/>
         <path d="M22.8 30.8 L26 34.2 L29.2 30.8" stroke-width="1.05"/>
         <circle cx="26" cy="21.8" r="1.05" fill="${ready ? '#ffe6c8' : sigilCol}" stroke="none"/>
       </g>`;
  return `<span class="rbs-frame"><img class="rbs-img" src="assets/img/hud/rebirth_seal.png" alt="" draggable="false" aria-hidden="true"><svg class="rbs-svg" viewBox="0 0 52 52" aria-hidden="true">
    <circle cx="26" cy="26" r="17.5" fill="none" stroke="${ready ? 'rgba(255,156,126,0.45)' : 'rgba(130,65,68,0.16)'}" stroke-width="0.6" stroke-dasharray="1.8 3.6" class="${ready ? 'rbs-spin' : ''}"/>
    <!-- кровавые дуги прогресса, точно вписанные в кольцо затмения (по 1 на каждое угасание цикла) -->
    ${arcs}
    ${centerSigil}
  </svg></span>`;
}

function renderRebirthSeal(s) {
  const seal = $('rb-seal');
  const topbar = $('topbar');
  const cracks = $('topbar-cracks');
  if (!seal || !topbar || !cracks) return;
  if (!rbResizeBound) {
    rbResizeBound = true;
    window.addEventListener('resize', updateTopbarRiftButtons);
  }
  const { cur, per, progress, zoneCur, needZone } = rebirthCycleInfo(s);
  const ready = canRebirth(s) && s.lifetime.classesPlayed.length > 0;
  const p = ready ? 1 : progress;
  const stage = ready ? 3 : (p <= 0 ? 0 : p < 0.5 ? 1 : 2);
  const key = `${cur}|${per}|${zoneCur}|${needZone}|${s.rebirths}|${ready ? 1 : 0}`;
  if (key === rbSealKey) return;
  rbSealKey = key;

  topbar.dataset.rbStage = String(stage);
  topbar.style.setProperty('--rb-p', p.toFixed(3));
  topbar.classList.toggle('rb-ready', ready);
  seal.dataset.stage = String(stage);
  seal.classList.toggle('ready', ready);
  seal.innerHTML = buildRebirthSealSvg(cur, per, ready, s.rebirths);
  const built = buildTopbarCracksHtml(p, ready);
  cracks.innerHTML = built.html;
  rbLastTipX = built.rightTipX;
  rbLastReady = ready;
  updateTopbarRiftButtons();
}

function showRebirthInfoModal(s) {
  const { cur, per, need, left, bestZone, needZone, zoneLeft, fadesOk, zoneOk } = rebirthCycleInfo(s);
  const r = s.rebirths || 0;
  const nextR = r + 1;
  const ready = canRebirth(s) && s.lifetime.classesPlayed.length > 0;
  const segGap = per > 12 ? '2px' : per > 6 ? '4px' : '6px';
  const segs = Array.from({ length: per }, (_, i) => `<span class="rbi-seg${i < cur ? ' on' : ''}"></span>`).join('');
  const noteNoClass = (canRebirth(s) && s.lifetime.classesPlayed.length === 0)
    ? `<div class="rbi-warn">Сначала выбери класс в этом забеге — Клеймо выжигается из прожитого класса.</div>`
    : '';
  const missingParts = [];
  if (!zoneOk) missingParts.push(`зона ${bestZone} / ${needZone}`);
  if (!fadesOk) missingParts.push(`угасаний ${cur} / ${need}`);
  const progTxt = ready
    ? 'Готово к перерождению'
    : !zoneOk && !fadesOk
      ? `Нужно дойти до зоны ${needZone} (ещё ${zoneLeft}) и угаснуть ещё ${left} раз`
      : !zoneOk
        ? `Угасания собраны · дойди до зоны ${needZone} (сейчас ${bestZone})`
        : !fadesOk
          ? `Зона ${needZone} достигнута · осталось угасаний: ${left}`
          : 'Сначала выбери класс';
  const btnTxt = ready ? 'Переродиться' : `Нужно: ${missingParts.join(' · ') || 'выбрать класс'}`;

  // 1. Пепел Перерождений (текущие постоянные множители → после следующего перерождения)
  const nextS = { rebirths: nextR };
  const ashHtml = `
    <div class="rbi-sec">
      <div class="rbi-sec-head"><span>Пепел Перерождений</span><em>навсегда за каждый цикл</em></div>
      <div class="rbi-ash-grid">
        <div class="rbi-ash-card">
          <span class="rbi-ash-lbl">Урон</span>
          <div class="rbi-ash-val"><span>${fmtMultShort(rebirthDmgMult(s))}</span><i>→</i><b>${fmtMultShort(rebirthDmgMult(nextS))}</b></div>
        </div>
        <div class="rbi-ash-card">
          <span class="rbi-ash-lbl">Золото</span>
          <div class="rbi-ash-val"><span>${fmtMultShort(rebirthGoldMult(s))}</span><i>→</i><b>${fmtMultShort(rebirthGoldMult(nextS))}</b></div>
        </div>
        <div class="rbi-ash-card">
          <span class="rbi-ash-lbl">Души</span>
          <div class="rbi-ash-val"><span>${fmtMultShort(rebirthSoulsMult(s))}</span><i>→</i><b>${fmtMultShort(rebirthSoulsMult(nextS))}</b></div>
        </div>
      </div>
    </div>`;

  // 2. Лестница 4 ступеней: класс + Дар Горна
  const roman = ['I', 'II', 'III', 'IV'];
  const ladderRows = REBIRTH_TIERS.map((t, i) => {
    const done = r >= t.rebirth;
    const isNext = r + 1 === t.rebirth;
    const cls = CLASSES.find(c => c.id === t.unlockClass);
    const clsName = cls ? cls.name : t.unlockClass;
    const stateCls = done ? 'done' : isNext ? 'next' : 'locked';
    const badge = done ? 'Активно' : isNext ? 'Следующая' : `Зона ${t.zone} · ${t.fades} угас.`;
    return `<div class="rbi-tier ${stateCls}">
      <span class="rbi-tier-num">${roman[i]}</span>
      <div class="rbi-tier-body">
        <div class="rbi-tier-top"><b>${t.giftName}</b><span class="rbi-tier-cls">+ класс «${clsName}»</span></div>
        <div class="rbi-tier-desc">${t.giftDesc}</div>
      </div>
      <span class="rbi-tier-tag">${badge}</span>
    </div>`;
  }).join('');
  const ladderHtml = `
    <div class="rbi-sec">
      <div class="rbi-sec-head"><span>Дары Горна</span><em>${Math.min(r, REBIRTH_TIERS.length)} / ${REBIRTH_TIERS.length} открыто навсегда</em></div>
      <div class="rbi-ladder">${ladderRows}</div>
    </div>`;

  // 3. Отпечатки Путей (5 классов — постоянные пассивки без штрафа)
  const rebornSet = new Set((s.lifetime && Array.isArray(s.lifetime.rebornClasses)) ? s.lifetime.rebornClasses : []);
  const curCls = s.hero && s.hero.classId;
  const impCards = PATH_IMPRINTS.map(imp => {
    const cls = CLASSES.find(c => c.id === imp.id);
    const done = rebornSet.has(imp.id);
    const pending = !done && curCls === imp.id;
    const bDef = BRANDS.find(b => b.req === imp.id);
    const icon = bDef ? assets.brand(bDef.id).icon : ico('crown');
    const stCls = done ? 'done' : pending ? 'pending' : 'locked';
    const tag = done ? 'Активен' : pending ? 'Получишь' : 'Пройди цикл';
    return `<div class="rbi-imp ${stCls}">
      <span class="rbi-imp-ico">${icon}</span>
      <div class="rbi-imp-body">
        <div class="rbi-imp-name">${cls ? cls.name : imp.id}</div>
        <div class="rbi-imp-eff">${imp.desc}</div>
      </div>
      <span class="rbi-imp-tag">${tag}</span>
    </div>`;
  }).join('');
  const imprintsHtml = `
    <div class="rbi-sec">
      <div class="rbi-sec-head"><span>Отпечатки классов</span><em>${rebornSet.size} / ${PATH_IMPRINTS.length} · за завершение цикла классом</em></div>
      <div class="rbi-imprints">${impCards}</div>
    </div>`;

  showModal(`
    <div class="rbi-wrap">
      <button class="mm-x" data-modal-close title="Закрыть" aria-label="Закрыть">×</button>
      <div class="rbi-head">
        <div class="rbi-seal">${buildRebirthSealSvg(cur, per, ready, r)}</div>
        <div class="rbi-head-info">
          <div class="mm-title-row rbi-title-row"><i class="mm-orn" aria-hidden="true"></i><h2 class="blood rbi-title">ПЕРЕРОЖДЕНИЕ</h2><i class="mm-orn r" aria-hidden="true"></i></div>
          <div class="rbi-meta">Перерождений: <b>${r}</b> · Зона цикла: <b>${bestZone} / ${needZone}</b> · Угасаний: <b>${cur} / ${need}</b></div>
          <div class="rbi-prog">
            <div class="rbi-segs" style="--segs:${per};--seg-gap:${segGap}">${segs}</div>
            <div class="rbi-prog-txt">${progTxt}</div>
          </div>
        </div>
      </div>
      ${ashHtml}
      ${ladderHtml}
      ${imprintsHtml}
      <p class="rbi-desc">Сбрасывает забег, души, Мемориал и узлы Владык. <b>Пепел Перерождений, Дары Горна, Отпечатки классов, Клеймо, деяния и испытания остаются навсегда.</b></p>
      ${noteNoClass}
      <div class="rbi-acts">
        <button class="btn rbi-go" id="btn-rbi-go" ${ready ? '' : 'disabled'}>${btnTxt}</button>
      </div>
    </div>`);
  const modalEl = $('overlay')?.querySelector('.modal');
  if (modalEl) modalEl.classList.add('modal-wide', 'rbi-modal');
  const goBtn = $('btn-rbi-go');
  if (goBtn && ready) goBtn.addEventListener('click', () => { hideModal(); showRebirthOverlay(s); });
}

// opts.rise — Мемориал открыт с экрана смерти: мир на паузе, закрыть окно нельзя иначе как «Восстать»
// (ни Esc, ни клик мимо), а ран после этого начинается уже с купленными улучшениями
deathHooks.openMemorial = (s) => showMemorialModal(s, { rise: true });
deathHooks.onRise = (s) => { riseAfterDeath(s); renderTab(s); renderDynamic(s); maybeShowClass(s); };
function showMemorialModal(s, opts = {}) {
  const rise = !!opts.rise;
  showModal(
    `<div class="mm-head">
      ${rise ? '' : `<button class="mm-x" data-modal-close title="Закрыть" aria-label="Закрыть">×</button>`}
      <div class="mm-title-row"><i class="mm-orn" aria-hidden="true"></i><h2>Мемориал Пепла</h2><i class="mm-orn r" aria-hidden="true"></i></div>
      ${rise ? `<p class="mm-sub">Потрать души, пока мир замер.</p>` : ''}
      <div class="mm-souls-pill">
        <span class="mm-sparks" aria-hidden="true">${'<i class="mm-spark"></i>'.repeat(8)}</span>
        <span class="mm-souls-lbl">ДУШИ</span>
        <span class="mm-souls" id="mm-souls"><span id="mm-souls-n">${assets.soulGem()}${fmt(s.souls)}</span></span>
      </div>
    </div>`
    + tabMemorial(s, rise)
    + (rise ? `<button class="btn gold mm-rise" id="mm-rise">Восстать</button>` : ''));
  const ov = $('overlay');
  if (rise) {
    if (outsideCloser) { ov.removeEventListener('click', outsideCloser); outsideCloser = null; }   // клик мимо окна не закрывает
    $('mm-rise').addEventListener('click', () => {
      hideModal();
      riseAfterDeath(s);
      s.storyPause = !!(s.crossroad || s.compChoice);                                              // чужие окна держат паузу сами
      renderTab(s);
      renderDynamic(s);
      maybeShowClass(s);
    });
  }
  const mmEl = ov.querySelector('.modal');
  mmEl.classList.add('modal-wide', 'mm-modal');
  if ($('btn-memorial')?.classList.contains('rift-hit')) mmEl.classList.add('rift-hit');
  ov.dataset.souls = s.souls;
  ov.querySelectorAll('[data-act]').forEach(el => {
    el.addEventListener('click', () => {
      const before = s.souls;
      handleTabAction(s, { target: el });
      if (el.dataset.act === 'mem') { memorialBuyFx(el, before - s.souls); refreshMemorialModal(s); } // покупка обновляет окно на месте
    });
  });
}

// расход душ «притягивается» к плите: мотыльки летят от счётчика к плите, затем вспышка и звон
function memorialBuyFx(plate, spent) {
  if (spent <= 0) return;
  audioEvent(null, { t: 'rune' });
  const src = $('mm-souls'); if (!src) return;
  const sr = src.getBoundingClientRect(), pr = plate.getBoundingClientRect();
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const x0 = sr.left + sr.width / 2, y0 = sr.top + sr.height / 2;
  const x1 = pr.left + 44, y1 = pr.top + pr.height / 2;
  if (!reduce) for (let i = 0; i < 8; i++) {
    const m = document.createElement('i'); m.className = 'mm-mote';
    m.style.left = x0 + 'px'; m.style.top = y0 + 'px';
    document.body.appendChild(m);
    const mx = (x0 + x1) / 2 + (Math.random() - 0.5) * 120, my = Math.min(y0, y1) - 20 - Math.random() * 40;
    m.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: `translate(${mx - x0}px,${my - y0}px) scale(.9)`, opacity: 1, offset: .5 },
      { transform: `translate(${x1 - x0}px,${y1 - y0}px) scale(.3)`, opacity: 0 }],
      { duration: 520 + i * 40, delay: i * 30, easing: 'cubic-bezier(.4,0,.6,1)' }).onfinish = () => m.remove();
  }
  setTimeout(() => {
    plate.classList.remove('mm-hit'); void plate.offsetWidth; plate.classList.add('mm-hit');
  }, reduce ? 0 : 480);
}

// число душ плавно «стекает» к новому значению
function memorialSoulsTween(ov, to) {
  const el = ov.querySelector('#mm-souls-n'); if (!el) return;
  const from = +ov.dataset.souls || 0; ov.dataset.souls = to;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || from === to) { el.innerHTML = assets.soulGem() + fmt(to); return; }
  const t0 = performance.now(), dur = 450;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    el.innerHTML = assets.soulGem() + fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// обновить открытый мемориал на месте: души, кольца, цены, доступность — без пересоздания окна
function refreshMemorialModal(s) {
  const ov = $('overlay');
  if (!ov.querySelector('.mm-grid')) return;
  memorialSoulsTween(ov, s.souls);
  for (const m of MEMORIAL) {
    const old = ov.querySelector(`.mm-plate[data-mem="${m.id}"]`);
    if (!old) continue;
    const tmp = document.createElement('div'); tmp.innerHTML = memorialPlateHtml(s, m);
    const neu = tmp.firstElementChild;
    // на месте: только то, что изменилось, чтобы кольцо анимировалось плавно (transition по stroke-dashoffset)
    old.className = neu.className.replace('mm-plate', 'mm-plate') + (old.classList.contains('mm-hit') ? ' mm-hit' : '');
    old.disabled = neu.disabled;
    old.querySelector('.mm-ring-fg').style.strokeDashoffset = neu.querySelector('.mm-ring-fg').style.strokeDashoffset;
    old.querySelector('.mm-body').innerHTML = neu.querySelector('.mm-body').innerHTML;
  }
  renderMemorialBar(s); // души в шапке тоже изменились
}

// ---- Настройки и статистика (шестерёнка в шапке) ----
let settingsAudioUnsub = null;
function showSettingsModal(s, activeTab = 'settings') {
  if (settingsAudioUnsub) { settingsAudioUnsub(); settingsAudioUnsub = null; }
  const aud = getAudioSettings();
  const pr = getPrefs();
  const lt = s.lifetime || {};
  const volPct = Math.round(aud.vol * 100);
  const sfxPct = Math.round(aud.sfx * 100);
  const ambPct = Math.round(aud.amb * 100);
  const livedClasses = (lt.classesPlayed || [])
    .map(id => CLASSES.find(c => c.id === id))
    .filter(Boolean);

  const rainPct = Math.max(25, Math.min(400, Math.round(pr.rainIntensity || 100)));
  const rainFill = (((rainPct - 25) / 375) * 100).toFixed(1);
  const qOpts = [
    ['low', 'Низкое'],
    ['mid', 'Среднее'],
    ['high', 'Высокое'],
  ].map(([k, lbl]) => `<button type="button" class="st-seg-btn${pr.fxQuality === k ? ' active' : ''}" data-fxq="${k}" aria-pressed="${pr.fxQuality === k}">${lbl}</button>`).join('');

  const settingsPane = `
    <div class="st-pane${activeTab === 'settings' ? ' active' : ''}" data-st-pane="settings">
      <div class="st-group">
        <div class="st-ghead">Звук</div>
        <div class="st-toggles st-toggles-top">
          <div class="st-row compact">
            <div class="st-lbl"><b>Звук в игре</b><span>Клавиша M</span></div>
            <button type="button" class="st-switch${aud.muted ? '' : ' on'}" id="st-mute" role="switch" aria-checked="${!aud.muted}"><i class="st-knob"></i></button>
          </div>
          <div class="st-row compact">
            <div class="st-lbl"><b>Звуки интерфейса</b><span>Клики по кнопкам и окнам</span></div>
            <button type="button" class="st-switch${aud.uiSfx ? ' on' : ''}" id="st-uisfx" role="switch" aria-checked="${aud.uiSfx}"><i class="st-knob"></i></button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Общая громкость</b><span>Мастер-канал всей игры</span></div>
          <div class="st-range-wrap">
            <input type="range" class="st-range" id="st-vol" min="0" max="100" step="1" value="${volPct}" style="--fill:${volPct}%">
            <span class="st-rval" id="st-vol-v">${volPct}%</span>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Бой и эффекты</b><span>Удары, криты, умения и добыча</span></div>
          <div class="st-range-wrap">
            <input type="range" class="st-range" id="st-sfx" min="0" max="100" step="1" value="${sfxPct}" style="--fill:${sfxPct}%">
            <span class="st-rval" id="st-sfx-v">${sfxPct}%</span>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Амбиент и погода</b><span>Ветер, дождь, фон биомов</span></div>
          <div class="st-range-wrap">
            <input type="range" class="st-range" id="st-amb" min="0" max="100" step="1" value="${ambPct}" style="--fill:${ambPct}%">
            <span class="st-rval" id="st-amb-v">${ambPct}%</span>
          </div>
        </div>
      </div>

      <div class="st-group">
        <div class="st-ghead">Графика и экран</div>
        <div class="st-row">
          <div class="st-lbl"><b>Качество эффектов</b><span>Плотность частиц, вспышек и дымки</span></div>
          <div class="st-seg" role="group" aria-label="Качество эффектов">${qOpts}</div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Интенсивность дождя</b><span>Плотность капель и брызг (100% — стандарт, до 400%)</span></div>
          <div class="st-range-wrap">
            <input type="range" class="st-range" id="st-rain" min="25" max="400" step="25" value="${rainPct}" style="--fill:${rainFill}%">
            <span class="st-rval" id="st-rain-v">${rainPct}%</span>
          </div>
        </div>
        <div class="st-toggles">
          <div class="st-row compact">
            <div class="st-lbl"><b>Счётчик FPS</b><span>В правом верхнем углу арены</span></div>
            <button type="button" class="st-switch${pr.showFps ? ' on' : ''}" data-pref="showFps" role="switch" aria-checked="${pr.showFps}"><i class="st-knob"></i></button>
          </div>
          <div class="st-row compact">
            <div class="st-lbl"><b>Погода и пепел</b><span>Дождь, стаи и фоновый пепел</span></div>
            <button type="button" class="st-switch${pr.showWeather ? ' on' : ''}" data-pref="showWeather" role="switch" aria-checked="${pr.showWeather}"><i class="st-knob"></i></button>
          </div>
          <div class="st-row compact">
            <div class="st-lbl"><b>Числа урона</b><span>Всплывающие значения ударов</span></div>
            <button type="button" class="st-switch${pr.showDmg ? ' on' : ''}" data-pref="showDmg" role="switch" aria-checked="${pr.showDmg}"><i class="st-knob"></i></button>
          </div>
          <div class="st-row compact">
            <div class="st-lbl"><b>Тряска экрана</b><span>Отдача при критах и пробитии щита</span></div>
            <button type="button" class="st-switch${pr.screenShake ? ' on' : ''}" data-pref="screenShake" role="switch" aria-checked="${pr.screenShake}"><i class="st-knob"></i></button>
          </div>
          <div class="st-row compact">
            <div class="st-lbl"><b>Всплывающие подсказки</b><span>Плашки пояснений при наведении на интерфейс</span></div>
            <button type="button" class="st-switch${pr.showTips ? ' on' : ''}" data-pref="showTips" role="switch" aria-checked="${pr.showTips}"><i class="st-knob"></i></button>
          </div>
          <div class="st-row compact">
            <div class="st-lbl"><b>Окно выпадения</b><span>Большая анимация редких предметов во весь экран</span></div>
            <button type="button" class="st-switch${pr.dropReveal ? ' on' : ''}" data-pref="dropReveal" role="switch" aria-checked="${pr.dropReveal}"><i class="st-knob"></i></button>
          </div>
        </div>
      </div>

      <div class="st-group">
        <div class="st-ghead">Прах и пепел · Сохранение</div>
        <div class="st-save-row">
          <span class="st-save-note">Автосохранение активно. Экспортируй строку, чтобы не потерять прогресс.</span>
          <div class="st-save-acts">
            <button type="button" class="btn st-sbtn" data-act="showExport">Экспорт</button>
            <button type="button" class="btn st-sbtn" data-act="showImport">Импорт</button>
            <button type="button" class="btn st-sbtn danger" data-act="hardReset">Стереть всё</button>
          </div>
        </div>
      </div>
    </div>`;

  const statsPane = `
    <div class="st-pane${activeTab === 'stats' ? ' active' : ''}" data-st-pane="stats">
      <div class="st-group">
        <div class="st-ghead">Бой</div>
        <div class="st-grid">
          <div class="st-cell"><b>${fmt(lt.kills || 0)}</b><span>Убито врагов</span></div>
          <div class="st-cell"><b>${fmt(lt.bossKills || 0)}</b><span>Боссов</span></div>
          <div class="st-cell"><b>${fmt(lt.clicks || 0)}</b><span>Ударов кликом</span></div>
          <div class="st-cell"><b>${fmt(lt.crits || 0)}</b><span>Критов</span></div>
          <div class="st-cell"><b>${fmt(lt.casts || 0)}</b><span>Умений</span></div>
          <div class="st-cell"><b>${fmt(Math.floor(lt.manaSpent || 0))}</b><span>Маны потрачено</span></div>
        </div>
      </div>

      <div class="st-group">
        <div class="st-ghead">Путь и жизни</div>
        <div class="st-grid">
          <div class="st-cell"><b>${lt.bestZone || 1}</b><span>Макс. глубина</span></div>
          <div class="st-cell"><b>${lt.maxLevel || 1}</b><span>Макс. уровень</span></div>
          <div class="st-cell"><b>${lt.deaths || 0}</b><span>Смертей</span></div>
          <div class="st-cell"><b>${lt.faded || 0}</b><span>Угасаний</span></div>
          <div class="st-cell"><b>${s.rebirths || 0}</b><span>Перерождений</span></div>
          <div class="st-cell"><b>${fmtTime(lt.playSec || 0)}</b><span>Время в пути</span></div>
        </div>
      </div>

      <div class="st-group">
        <div class="st-ghead">Добыча и отряд</div>
        <div class="st-grid">
          <div class="st-cell"><b>${fmt(lt.goldEarned || 0)}</b><span>Золота добыто</span></div>
          <div class="st-cell"><b>${fmt(lt.maxGold || 0)}</b><span>Рекорд золота</span></div>
          <div class="st-cell"><b>${fmt(lt.legs || 0)}</b><span>Легенд. / Мифик</span></div>
          <div class="st-cell"><b>${fmt(lt.sold || 0)}</b><span>Продано / плавлено</span></div>
          <div class="st-cell"><b>${fmt(lt.compLvls || 0)}</b><span>Уровней отряда</span></div>
          <div class="st-cell"><b>${fmt(lt.talSpent || 0)}</b><span>Вложено талантов</span></div>
        </div>
      </div>

      ${livedClasses.length ? `<div class="st-paths"><span>Прожитые классы:</span>${livedClasses.map(c => `<em>${c.name}</em>`).join('')}</div>` : ''}
    </div>`;

  const bgOpts = [
    ['', 'Авто (по зоне)'],
    ...BIOMES.map((b, i) => ['b' + i, b.name]),
    ['a', 'Бездна'],
  ].map(([k, lbl]) => `<option value="${k}"${pr.devBg === k ? ' selected' : ''}>${lbl}</option>`).join('');

  const devPane = `
    <div class="st-pane${activeTab === 'dev' ? ' active' : ''}" data-st-pane="dev">
      <div class="st-group">
        <div class="st-ghead">Бой, крит и способности</div>
        <div class="st-row">
          <div class="st-lbl"><b>Бессмертие</b><span>Герой не получает урон и не может погибнуть в бою</span></div>
          <button type="button" class="st-switch${pr.devGodMode ? ' on' : ''}" id="dev-god-mode" role="switch" aria-checked="${pr.devGodMode}"><i class="st-knob"></i></button>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Бесконечная мана</b><span>Постоянно держит ману на максимуме, умения не тратят ману</span></div>
          <button type="button" class="st-switch${pr.devInfMana ? ' on' : ''}" id="dev-inf-mana" role="switch" aria-checked="${pr.devInfMana}"><i class="st-knob"></i></button>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Скиллы без КД</b><span>Убирает перезарядку всех способностей</span></div>
          <button type="button" class="st-switch${pr.devNoCd ? ' on' : ''}" id="dev-no-cd" role="switch" aria-checked="${pr.devNoCd}"><i class="st-knob"></i></button>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Обычный крит</b><span>Фиксированный шанс (вкл = кап 100%)</span></div>
          <div class="st-dev-ctrl">
            <div class="st-range-wrap${pr.devCritOn ? '' : ' is-off'}" id="dev-crit-wrap">
              <input type="range" class="st-range" id="dev-crit-val" min="0" max="100" step="1" value="${pr.devCritVal}" style="--fill:${pr.devCritVal}%">
              <span class="st-rval" id="dev-crit-v">${pr.devCritVal}%</span>
            </div>
            <button type="button" class="st-switch${pr.devCritOn ? ' on' : ''}" id="dev-crit-on" role="switch" aria-checked="${pr.devCritOn}"><i class="st-knob"></i></button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Супер-крит</b><span>Фиксированный шанс (вкл = кап 100%)</span></div>
          <div class="st-dev-ctrl">
            <div class="st-range-wrap${pr.devSuperCritOn ? '' : ' is-off'}" id="dev-scrit-wrap">
              <input type="range" class="st-range" id="dev-scrit-val" min="0" max="100" step="1" value="${pr.devSuperCritVal}" style="--fill:${pr.devSuperCritVal}%">
              <span class="st-rval" id="dev-scrit-v">${pr.devSuperCritVal}%</span>
            </div>
            <button type="button" class="st-switch${pr.devSuperCritOn ? ' on' : ''}" id="dev-scrit-on" role="switch" aria-checked="${pr.devSuperCritOn}"><i class="st-knob"></i></button>
          </div>
        </div>
      </div>

      <div class="st-group">
        <div class="st-ghead">Арена, телепорт и экраны</div>
        <div class="st-row">
          <div class="st-lbl"><b>Телепорт к зоне</b><span>Переносит на выбранную зону и обновляет врага и фон</span></div>
          <div class="st-dev-acts">
            <input type="number" class="st-num" id="dev-zone-in" min="1" max="9999" value="${s.zone || 1}" aria-label="Номер зоны">
            <button type="button" class="btn st-sbtn gold" id="dev-zone-go">Перейти</button>
            <button type="button" class="btn st-sbtn" data-dev-zone="1">+1</button>
            <button type="button" class="btn st-sbtn" data-dev-zone="10">+10</button>
            <button type="button" class="btn st-sbtn" id="dev-zone-boss" title="Перейти к ближайшему боссу">Босс</button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Фон биома</b><span>Принудительно сменить сцену и погоду</span></div>
          <select class="st-select" id="dev-bg" aria-label="Фон биома">${bgOpts}</select>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Бесконечный дождь</b><span>Включает постоянный дождь на арене и в портрете</span></div>
          <button type="button" class="st-switch${pr.devInfRain ? ' on' : ''}" id="dev-inf-rain" role="switch" aria-checked="${pr.devInfRain}"><i class="st-knob"></i></button>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Спавн Владыки</b><span>Переносит в зону Владыки и сразу начинает бой</span></div>
          <div class="st-dev-acts">
            <select class="st-select" id="dev-lord-sel" aria-label="Выбор Владыки">${LORDS.map(l => `<option value="${l.id}">${l.name} (зона ${l.zone})</option>`).join('')}</select>
            <button type="button" class="btn st-sbtn gold" id="dev-lord-spawn">Призвать</button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Экраны жизни</b><span>Предпросмотр без потери прогресса (выход по × или Esc)</span></div>
          <div class="st-dev-acts">
            <button type="button" class="btn st-sbtn" id="dev-scr-fade">Угасание</button>
            <button type="button" class="btn st-sbtn" id="dev-scr-rebirth">Перерождение</button>
            <button type="button" class="btn st-sbtn danger" id="dev-scr-death">Смерть</button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Сюжетный выбор</b><span>Сразу открывает окно дилеммы Бездны</span></div>
          <div class="st-dev-acts">
            <select class="st-select" id="dev-story-sel" aria-label="Выбор дилеммы">
              <option value="">Случайная дилемма</option>
              ${STORY_EVENTS.map(ev => `<option value="${ev.id}">${ev.title}</option>`).join('')}
            </select>
            <button type="button" class="btn st-sbtn" id="dev-story-open">Вызвать</button>
          </div>
        </div>
      </div>

      <div class="st-group">
        <div class="st-ghead">Погода Бездны (предпросмотр)</div>
        <div class="st-row">
          <div class="st-lbl"><b>Наплыв Затмения</b><span>Фиксирует пик мрака туч и потемнения багрового моря</span></div>
          <button type="button" class="st-switch${pr.devAbyssEclipse ? ' on' : ''}" id="dev-abyss-eclipse" role="switch" aria-checked="${pr.devAbyssEclipse}"><i class="st-knob"></i></button>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Чёрная сажа</b><span>Усиливает вертикальный снегопад горелой сажи в Бездне</span></div>
          <button type="button" class="st-switch${pr.devAbyssSoot ? ' on' : ''}" id="dev-abyss-soot" role="switch" aria-checked="${pr.devAbyssSoot}"><i class="st-knob"></i></button>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Зарницы в тучах</b><span>Частые глухие кровавые всполохи и дальний рокот каждые 2–3 с</span></div>
          <button type="button" class="st-switch${pr.devAbyssFlash ? ' on' : ''}" id="dev-abyss-flash" role="switch" aria-checked="${pr.devAbyssFlash}"><i class="st-knob"></i></button>
        </div>
      </div>

      <div class="st-group">
        <div class="st-ghead">Ресурсы и уровень</div>
        <div class="st-row">
          <div class="st-lbl"><b>Бесконечное золото</b><span>Постоянно держит запас золота на максимуме</span></div>
          <button type="button" class="st-switch${pr.devInfGold ? ' on' : ''}" id="dev-inf-gold" role="switch" aria-checked="${pr.devInfGold}"><i class="st-knob"></i></button>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Бесконечная сталь</b><span>Постоянно держит запас стали для Кузни</span></div>
          <button type="button" class="st-switch${pr.devInfSteel ? ' on' : ''}" id="dev-inf-steel" role="switch" aria-checked="${pr.devInfSteel}"><i class="st-knob"></i></button>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Спавн снаряжения</b><span>Выдаёт предмет текущей зоны (с анимацией или тихо в мешок)</span></div>
          <div class="st-dev-acts">
            <select class="st-select st-select-sm" id="dev-gear-slot" aria-label="Тип снаряжения">
              ${SLOTS.map(sl => `<option value="${sl.id}">${sl.name}</option>`).join('')}
              <option value="relic">Реликвия</option>
              <option value="all">Весь комплект</option>
            </select>
            <select class="st-select st-select-sm" id="dev-gear-rar" aria-label="Редкость снаряжения">
              <option value="common">Обычное (1)</option>
              <option value="magic">Магич. (2)</option>
              <option value="rare">Редкое (3)</option>
              <option value="epic">Эпик (4)</option>
              <option value="legendary">Легенда (4+)</option>
              <option value="mythic">Мифик (5+)</option>
              <option value="mythic_plus" selected>Мифик+ (6+)</option>
            </select>
            <button type="button" class="btn st-sbtn gold" id="dev-gear-spawn">Выдать</button>
            <button type="button" class="btn st-sbtn" id="dev-gear-drop" title="Выдать предмет себе и сразу проиграть анимацию выпадения">С анимацией</button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Уровень героя</b><span>Начисляет очки талантов и обновляет HP</span></div>
          <div class="st-dev-acts">
            <input type="number" class="st-num" id="dev-lvl-in" min="1" max="9999" value="${s.hero.level || 1}" aria-label="Уровень героя">
            <button type="button" class="btn st-sbtn" id="dev-lvl-set">Задать</button>
            <button type="button" class="btn st-sbtn" data-dev-lvl="1">+1</button>
            <button type="button" class="btn st-sbtn" data-dev-lvl="10">+10</button>
            <button type="button" class="btn st-sbtn" data-dev-lvl="50">+50</button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Угасания</b><span id="dev-fade-sub">Цикл: ${rebirthCycleInfo(s).cur} / ${rebirthCycleInfo(s).need} · всего: ${s.lifetime.faded || 0}</span></div>
          <div class="st-dev-acts">
            <input type="number" class="st-num" id="dev-fade-in" min="0" max="9999" value="${s.cycleFaded || 0}" aria-label="Угасания в цикле">
            <button type="button" class="btn st-sbtn" id="dev-fade-set">Задать</button>
            <button type="button" class="btn st-sbtn" data-dev-fade="1">+1</button>
            <button type="button" class="btn st-sbtn" data-dev-fade="3">+3</button>
            <button type="button" class="btn st-sbtn gold" id="dev-fade-ready">К Перерождению</button>
          </div>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Экран загрузки</b><span>Просмотреть экран загрузки с анимацией прогресса</span></div>
          <button type="button" class="btn st-sbtn" id="dev-load-show">Показать</button>
        </div>
        <div class="st-row">
          <div class="st-lbl"><b>Сброс dev-настроек</b><span>Вернуть крит, фон и золото в обычный режим</span></div>
          <button type="button" class="btn st-sbtn danger" id="dev-reset">Сбросить</button>
        </div>
      </div>
    </div>`;

  const binds = getBinds();
  const bindRow = (id, name) => `
    <div class="st-row compact">
      <div class="st-lbl"><b>${name}</b></div>
      <button type="button" class="st-keybtn" data-bind="${id}">${formatKeyCode(binds[id])}</button>
    </div>`;
  const controlsPane = `
    <div class="st-pane${activeTab === 'controls' ? ' active' : ''}" data-st-pane="controls">
      <div class="st-group">
        <div class="st-ghead">Способности и бой</div>
        <div class="st-toggles">
          ${bindRow('ab1', 'Умение 1')}
          ${bindRow('ab2', 'Умение 2')}
          ${bindRow('ab3', 'Умение 3')}
          ${bindRow('ab4', 'Умение 4')}
          ${bindRow('ab5', 'Умение 5')}
          ${bindRow('attack', 'Удар по врагу')}
          ${bindRow('pause', 'Пауза боя')}
        </div>
      </div>
      <div class="st-group">
        <div class="st-ghead">Окна и навигация</div>
        <div class="st-toggles">
          ${bindRow('gear', 'Снаряжение')}
          ${bindRow('talents', 'Древо талантов')}
          ${bindRow('memorial', 'Мемориал Пепла')}
          ${bindRow('mute', 'Звук вкл / выкл')}
          ${bindRow('fullscreen', 'Во весь экран')}
          ${bindRow('zonePrev', 'Зона назад')}
          ${bindRow('zoneNext', 'Зона вперёд')}
          ${bindRow('farmLock', 'Замок фарма')}
        </div>
      </div>
      <div class="st-group">
        <div class="st-save-row">
          <span class="st-save-note">Нажми на кнопку и выбери клавишу. Backspace / Delete — очистить, Esc — отмена.</span>
          <button type="button" class="btn st-sbtn danger" id="st-binds-reset">По умолчанию</button>
        </div>
      </div>
    </div>`;

  const ui = getUiTheme();
  const UI_MAT_LIST = [
    ['glass', 'Стекло'],
    ['matte', 'Матовый'],
    ['obsidian', 'Обсидиан'],
    ['metal', 'Сталь'],
    ['engraved', 'Гравировка'],
    ['bloodstone', 'Сланец'],
  ];
  const UI_GRAD_LIST = [
    ['none', 'Выкл'],
    ['vertical', 'Сверху'],
    ['radial', 'Ореол'],
    ['diagonal', 'Диагональ'],
  ];
  const colorRow = (key, name) => `
    <label class="st-col-item">
      <span class="st-col-name">${name}</span>
      <input type="color" class="st-col-in" data-ui-color="${key}" value="${ui[key]}" aria-label="${name}">
    </label>`;
  const uiSlider = (key, name, sub, min, max, val, unit) => {
    const pct = Math.round(((val - min) / (max - min)) * 100);
    return `
      <div class="st-row">
        <div class="st-lbl"><b>${name}</b><span>${sub}</span></div>
        <div class="st-range-wrap">
          <input type="range" class="st-range" data-ui-range="${key}" min="${min}" max="${max}" value="${val}" style="--fill:${pct}%" aria-label="${name}">
          <span class="st-rval" data-ui-val="${key}">${val}${unit}</span>
        </div>
      </div>`;
  };
  const interfacePane = `
    <div class="st-pane${activeTab === 'interface' ? ' active' : ''}" data-st-pane="interface">
      <div class="st-group">
        <div class="st-row">
          <div class="st-lbl"><b>Без затемнения фона</b><span>Убирает тёмную подложку за окном, чтобы сразу видеть изменения</span></div>
          <button type="button" class="st-switch" id="st-ov-clear" role="switch" aria-checked="false"><i class="st-knob"></i></button>
        </div>
      </div>
      <div class="st-group">
        <div class="st-ghead">Пресеты стиля</div>
        <div class="st-presets">
          ${UI_PRESETS.map(p => `
            <button type="button" class="st-preset${ui.preset === p.id ? ' active' : ''}" data-ui-preset="${p.id}">
              <span class="st-pswatch" style="background:${p.theme.panelColor};border-color:${p.theme.borderColor}"><i style="background:${p.theme.accentColor}"></i></span>
              <span>${p.name}</span>
            </button>`).join('')}
        </div>
      </div>
      <div class="st-group">
        <div class="st-ghead">Материал поверхностей</div>
        <div class="st-seg st-seg-wrap" role="radiogroup" aria-label="Материал поверхностей">
          ${UI_MAT_LIST.map(([id, lbl]) => `<button type="button" data-ui-mat="${id}" class="st-seg-btn${ui.material === id ? ' active' : ''}">${lbl}</button>`).join('')}
        </div>
        ${uiSlider('radius', 'Скругление углов', 'От строгой готики до мягких карточек', 0, 12, ui.radius, 'px')}
        <div class="st-row">
          <div class="st-lbl"><b>Толщина рамок</b><span>Контур панелей, кнопок и карточек</span></div>
          <div class="st-seg" role="radiogroup" aria-label="Толщина рамок">
            <button type="button" data-ui-bw="1" class="st-seg-btn${ui.borderWidth === 1 ? ' active' : ''}">1px</button>
            <button type="button" data-ui-bw="2" class="st-seg-btn${ui.borderWidth === 2 ? ' active' : ''}">2px</button>
          </div>
        </div>
      </div>
      <div class="st-group">
        <div class="st-ghead">Цвета интерфейса</div>
        <div class="st-col-grid">
          ${colorRow('panelColor', 'Фон панелей')}
          ${colorRow('cardColor', 'Фон карточек')}
          ${colorRow('borderColor', 'Рамки')}
          ${colorRow('textColor', 'Текст')}
          ${colorRow('dimColor', 'Описания')}
          ${colorRow('accentColor', 'Индикаторы')}
        </div>
      </div>
      <div class="st-group">
        <div class="st-ghead">Прозрачность и блюр</div>
        ${uiSlider('panelAlpha', 'Плотность панелей', 'Непрозрачность боковых панелей и шапки', 15, 100, ui.panelAlpha, '%')}
        ${uiSlider('cardAlpha', 'Плотность карточек', 'Непрозрачность карточек и кнопок', 10, 100, ui.cardAlpha, '%')}
        ${uiSlider('borderAlpha', 'Яркость рамок', 'Интенсивность линий и контуров', 0, 90, ui.borderAlpha, '%')}
        ${uiSlider('blur', 'Размытие (блюр)', 'Эффект матового стекла за панелями', 0, 20, ui.blur, 'px')}
      </div>
      <div class="st-group">
        <div class="st-ghead">Градиент поверхностей</div>
        <div class="st-row">
          <div class="st-lbl"><b>Тип градиента</b><span>Направление светового перелива</span></div>
          <div class="st-seg" role="radiogroup" aria-label="Тип градиента">
            ${UI_GRAD_LIST.map(([id, lbl]) => `<button type="button" data-ui-grad="${id}" class="st-seg-btn${ui.gradMode === id ? ' active' : ''}">${lbl}</button>`).join('')}
          </div>
        </div>
        <div class="st-col-grid st-col-single">
          ${colorRow('gradColor', 'Цвет градиента')}
        </div>
        ${uiSlider('gradStrength', 'Сила градиента', 'Насыщенность перелива на панелях и карточках', 0, 100, ui.gradStrength, '%')}
      </div>
      <div class="st-group">
        <div class="st-save-row">
          <span class="st-save-note">Изменения применяются сразу и сохраняются автоматически.</span>
          <button type="button" class="btn st-sbtn danger" id="st-ui-reset">Сбросить стиль</button>
        </div>
      </div>
    </div>`;

  showModal(
    `<div class="mm-head st-head">
      <button class="mm-x" data-modal-close title="Закрыть" aria-label="Закрыть">×</button>
      <div class="mm-title-row"><i class="mm-orn" aria-hidden="true"></i><h2>Настройки</h2><i class="mm-orn r" aria-hidden="true"></i></div>
      <div class="st-tabs" role="tablist">
        <i class="st-tab-ink" aria-hidden="true"></i>
        <button type="button" class="st-tab${activeTab === 'settings' ? ' active' : ''}" data-st-tab="settings" role="tab" aria-selected="${activeTab === 'settings'}">Настройки</button>
        <button type="button" class="st-tab${activeTab === 'interface' ? ' active' : ''}" data-st-tab="interface" role="tab" aria-selected="${activeTab === 'interface'}">Интерфейс</button>
        <button type="button" class="st-tab${activeTab === 'controls' ? ' active' : ''}" data-st-tab="controls" role="tab" aria-selected="${activeTab === 'controls'}">Управление</button>
        <button type="button" class="st-tab${activeTab === 'stats' ? ' active' : ''}" data-st-tab="stats" role="tab" aria-selected="${activeTab === 'stats'}">Статистика</button>
        <button type="button" class="st-tab${activeTab === 'dev' ? ' active' : ''}" data-st-tab="dev" role="tab" aria-selected="${activeTab === 'dev'}">Разработчик</button>
      </div>
    </div>
    <div class="st-panes">`
    + settingsPane
    + interfacePane
    + controlsPane
    + statsPane
    + devPane
    + `</div>`
  );

  const ov = $('overlay');
  const modal = ov.querySelector('.modal');
  modal.classList.add('modal-wide', 'st-modal');
  if ($('btn-settings')?.classList.contains('rift-hit')) modal.classList.add('rift-hit');

  let ovClearOn = false;
  const peekBtn = modal.querySelector('#st-ov-clear');
  if (peekBtn) {
    peekBtn.addEventListener('click', () => {
      ovClearOn = !ovClearOn;
      ov.classList.toggle('ov-clear', ovClearOn);
      peekBtn.classList.toggle('on', ovClearOn);
      peekBtn.setAttribute('aria-checked', String(ovClearOn));
    });
  }

  // Переключение вкладок с плавным переходом и скользящим индикатором
  const tabBtns = [...modal.querySelectorAll('[data-st-tab]')];
  const tabPanes = [...modal.querySelectorAll('[data-st-pane]')];
  const tabInk = modal.querySelector('.st-tab-ink');
  const moveInk = (btn, instant = false) => {
    if (!tabInk || !btn) return;
    if (instant) tabInk.classList.add('no-anim');
    tabInk.style.width = btn.offsetWidth + 'px';
    tabInk.style.transform = `translateX(${btn.offsetLeft}px)`;
    if (instant) requestAnimationFrame(() => tabInk.classList.remove('no-anim'));
  };
  const initActiveBtn = tabBtns.find(b => b.classList.contains('active')) || tabBtns[0];
  requestAnimationFrame(() => moveInk(initActiveBtn, true));

  let curTab = initActiveBtn?.dataset.stTab || 'settings';
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  tabBtns.forEach((btn, nextIdx) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.stTab;
      if (target === curTab) return;
      const prevIdx = tabBtns.findIndex(b => b.dataset.stTab === curTab);
      const prevPane = tabPanes.find(p => p.dataset.stPane === curTab);
      const nextPane = tabPanes.find(p => p.dataset.stPane === target);
      const dir = nextIdx >= prevIdx ? 1 : -1;
      curTab = target;

      tabBtns.forEach(b => {
        const on = b.dataset.stTab === target;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
      moveInk(btn, reducedMotion);

      tabPanes.forEach(p => {
        if (p._stAnim) { p._stAnim.cancel(); p._stAnim = null; }
        p.classList.remove('leaving');
        if (p !== nextPane) p.classList.remove('active');
      });

      if (nextPane) nextPane.classList.add('active');
      if (!reducedMotion && typeof nextPane?.animate === 'function') {
        if (prevPane) {
          prevPane.classList.add('leaving');
          const outAnim = prevPane.animate(
            [
              { opacity: 1, transform: 'translateX(0)' },
              { opacity: 0, transform: `translateX(${-dir * 20}px)` },
            ],
            { duration: 185, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
          );
          prevPane._stAnim = outAnim;
          outAnim.onfinish = () => {
            prevPane.classList.remove('leaving');
            outAnim.cancel();
            if (prevPane._stAnim === outAnim) prevPane._stAnim = null;
          };
        }
        if (nextPane) {
          const inAnim = nextPane.animate(
            [
              { opacity: 0, transform: `translateX(${dir * 22}px)` },
              { opacity: 1, transform: 'translateX(0)' },
            ],
            { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
          nextPane._stAnim = inAnim;
          inAnim.onfinish = () => { if (nextPane._stAnim === inAnim) nextPane._stAnim = null; };
        }
      }

      ov.classList.toggle('ov-clear', ovClearOn && target === 'interface');
    });
  });

  // Звук — живая синхронизация с клавишей M
  const muteBtn = modal.querySelector('#st-mute');
  const uiSfxBtn = modal.querySelector('#st-uisfx');
  const volEl = modal.querySelector('#st-vol'), volVal = modal.querySelector('#st-vol-v');
  const sfxEl = modal.querySelector('#st-sfx'), sfxVal = modal.querySelector('#st-sfx-v');
  const ambEl = modal.querySelector('#st-amb'), ambVal = modal.querySelector('#st-amb-v');
  const syncAudioUi = (st) => {
    if (!modal.isConnected) {
      if (settingsAudioUnsub) { settingsAudioUnsub(); settingsAudioUnsub = null; }
      return;
    }
    const on = !st.muted && st.vol > 0;
    muteBtn.classList.toggle('on', on);
    muteBtn.setAttribute('aria-checked', String(on));
    uiSfxBtn.classList.toggle('on', !!st.uiSfx);
    uiSfxBtn.setAttribute('aria-checked', String(!!st.uiSfx));
    const vp = Math.round(st.vol * 100);
    const sp = Math.round(st.sfx * 100);
    const ap = Math.round(st.amb * 100);
    volEl.value = vp; volEl.style.setProperty('--fill', vp + '%'); volVal.textContent = vp + '%';
    sfxEl.value = sp; sfxEl.style.setProperty('--fill', sp + '%'); sfxVal.textContent = sp + '%';
    ambEl.value = ap; ambEl.style.setProperty('--fill', ap + '%'); ambVal.textContent = ap + '%';
  };
  settingsAudioUnsub = onAudioChange(syncAudioUi);
  muteBtn.addEventListener('click', () => toggleAudioMute());
  uiSfxBtn.addEventListener('click', () => setUiSfx(!getAudioSettings().uiSfx));
  volEl.addEventListener('input', () => setAudioVolume(volEl.value / 100, true));
  sfxEl.addEventListener('input', () => setSfxVolume(sfxEl.value / 100, true));
  ambEl.addEventListener('input', () => setAmbienceVolume(ambEl.value / 100));

  // Качество графики (Низкое / Среднее / Высокое)
  modal.querySelectorAll('[data-fxq]').forEach(btn => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.fxq;
      setPref('fxQuality', q);
      modal.querySelectorAll('[data-fxq]').forEach(b => {
        const on = b.dataset.fxq === q;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
    });
  });

  // Интенсивность дождя (25%..400%, по умолчанию 100%)
  const rainEl = modal.querySelector('#st-rain');
  const rainVal = modal.querySelector('#st-rain-v');
  if (rainEl) {
    rainEl.addEventListener('input', () => {
      const v = Math.max(25, Math.min(400, Math.round(Number(rainEl.value) || 100)));
      rainEl.style.setProperty('--fill', (((v - 25) / 375) * 100).toFixed(1) + '%');
      if (rainVal) rainVal.textContent = v + '%';
      setPref('rainIntensity', v);
    });
  }

  // Переключатели отображения и эффектов
  modal.querySelectorAll('[data-pref]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.pref;
      const next = !getPrefs()[key];
      setPref(key, next);
      btn.classList.toggle('on', next);
      btn.setAttribute('aria-checked', String(next));
    });
  });

  // Действия сейва (экспорт / импорт / сброс)
  modal.querySelectorAll('[data-act]').forEach(el => {
    el.addEventListener('click', () => handleTabAction(s, { target: el }));
  });

  // Настройки разработчика
  const bindDevCrit = (onKey, valKey, btnId, wrapId, rangeId, txtId) => {
    const sw = modal.querySelector(btnId);
    const wrap = modal.querySelector(wrapId);
    const rng = modal.querySelector(rangeId);
    const txt = modal.querySelector(txtId);
    if (!sw || !rng) return;
    sw.addEventListener('click', () => {
      const next = !getPrefs()[onKey];
      setPref(onKey, next);
      sw.classList.toggle('on', next);
      sw.setAttribute('aria-checked', String(next));
      if (wrap) wrap.classList.toggle('is-off', !next);
      renderDynamic(s);
    });
    rng.addEventListener('input', () => {
      const v = Math.max(0, Math.min(100, Math.round(+rng.value || 0)));
      rng.style.setProperty('--fill', v + '%');
      if (txt) txt.textContent = v + '%';
      setPref(valKey, v);
      if (!getPrefs()[onKey]) {
        setPref(onKey, true);
        sw.classList.add('on');
        sw.setAttribute('aria-checked', 'true');
        if (wrap) wrap.classList.remove('is-off');
      }
      renderDynamic(s);
    });
  };
  bindDevCrit('devCritOn', 'devCritVal', '#dev-crit-on', '#dev-crit-wrap', '#dev-crit-val', '#dev-crit-v');
  bindDevCrit('devSuperCritOn', 'devSuperCritVal', '#dev-scrit-on', '#dev-scrit-wrap', '#dev-scrit-val', '#dev-scrit-v');

  const godModeBtn = modal.querySelector('#dev-god-mode');
  if (godModeBtn) {
    godModeBtn.addEventListener('click', () => {
      const next = !getPrefs().devGodMode;
      setPref('devGodMode', next);
      godModeBtn.classList.toggle('on', next);
      godModeBtn.setAttribute('aria-checked', String(next));
      if (next) s.hero.hp = heroMaxHp(s);
      renderDynamic(s);
    });
  }

  const infManaBtn = modal.querySelector('#dev-inf-mana');
  if (infManaBtn) {
    infManaBtn.addEventListener('click', () => {
      const next = !getPrefs().devInfMana;
      setPref('devInfMana', next);
      infManaBtn.classList.toggle('on', next);
      infManaBtn.setAttribute('aria-checked', String(next));
      if (next) s.hero.mana = manaMax(s);
      renderDynamic(s);
    });
  }

  const noCdBtn = modal.querySelector('#dev-no-cd');
  if (noCdBtn) {
    noCdBtn.addEventListener('click', () => {
      const next = !getPrefs().devNoCd;
      setPref('devNoCd', next);
      noCdBtn.classList.toggle('on', next);
      noCdBtn.setAttribute('aria-checked', String(next));
      if (next && s.abilities) {
        for (const k of Object.keys(s.abilities)) s.abilities[k] = 0;
      }
      renderDynamic(s);
    });
  }

  const bgSel = modal.querySelector('#dev-bg');
  if (bgSel) {
    bgSel.addEventListener('change', () => {
      setPref('devBg', bgSel.value);
      setBiomeBg(s.zone, !!(s.monster && s.monster.boss));
    });
  }

  const infRainBtn = modal.querySelector('#dev-inf-rain');
  if (infRainBtn) {
    infRainBtn.addEventListener('click', () => {
      const next = !getPrefs().devInfRain;
      setPref('devInfRain', next);
      infRainBtn.classList.toggle('on', next);
      infRainBtn.setAttribute('aria-checked', String(next));
    });
  }

  for (const [id, prefKey] of [
    ['#dev-abyss-eclipse', 'devAbyssEclipse'],
    ['#dev-abyss-soot', 'devAbyssSoot'],
    ['#dev-abyss-flash', 'devAbyssFlash'],
  ]) {
    const btn = modal.querySelector(id);
    if (!btn) continue;
    btn.addEventListener('click', () => {
      const next = !getPrefs()[prefKey];
      setPref(prefKey, next);
      btn.classList.toggle('on', next);
      btn.setAttribute('aria-checked', String(next));
    });
  }

  const infGoldBtn = modal.querySelector('#dev-inf-gold');
  if (infGoldBtn) {
    infGoldBtn.addEventListener('click', () => {
      const next = !getPrefs().devInfGold;
      setPref('devInfGold', next);
      infGoldBtn.classList.toggle('on', next);
      infGoldBtn.setAttribute('aria-checked', String(next));
      if (next && s.gold < 1e15) s.gold = 1e15;
      renderDynamic(s);
      renderTab(s);
    });
  }

  const infSteelBtn = modal.querySelector('#dev-inf-steel');
  if (infSteelBtn) {
    infSteelBtn.addEventListener('click', () => {
      const next = !getPrefs().devInfSteel;
      setPref('devInfSteel', next);
      infSteelBtn.classList.toggle('on', next);
      infSteelBtn.setAttribute('aria-checked', String(next));
      if (next && (s.steel || 0) < 1e9) s.steel = 1e9;
      renderDynamic(s);
      renderTab(s);
    });
  }

  const gearSlotSel = modal.querySelector('#dev-gear-slot');
  const gearRarSel = modal.querySelector('#dev-gear-rar');
  const gearSpawnBtn = modal.querySelector('#dev-gear-spawn');
  if (gearSlotSel && gearRarSel && gearSpawnBtn) {
    const syncGearRar = () => { gearRarSel.disabled = gearSlotSel.value === 'relic'; };
    syncGearRar();
    gearSlotSel.addEventListener('change', syncGearRar);
    const pushToBag = (it) => {
      s.inventory.push(it);
      while (s.inventory.length > CONFIG.INV_CAP) {
        let idx = s.inventory.findIndex(x => x.rarity !== 'relic');
        if (idx < 0) idx = 0;
        s.inventory.splice(idx, 1);
      }
    };
    const grantGearItem = (slotId, rar) => {
      const z = Math.max(1, s.zone || 1);
      if (slotId === 'relic') {
        const rel = rollRelic(s, z);
        const emptyIdx = (s.relics || []).findIndex(x => !x);
        if (emptyIdx >= 0) s.relics[emptyIdx] = rel;
        else pushToBag(rel);
        return rel;
      }
      const it = rollItem(s, z, rar, slotId);
      if (!s.equipment[slotId]) s.equipment[slotId] = it;
      else pushToBag(it);
      return it;
    };
    gearSpawnBtn.addEventListener('click', () => {
      const slotId = gearSlotSel.value;
      const r = RARITIES.find(x => x.id === gearRarSel.value) || RARITIES[0];
      if (slotId === 'all') {
        for (const sl of SLOTS) grantGearItem(sl.id, r);
        logLine(`Dev: выдан полный комплект (<span class="${r.cls}">${r.name}</span>, зона ${Math.max(1, s.zone || 1)}).`, 'loot');
      } else {
        const it = grantGearItem(slotId, r);
        const rarDef = RARITIES.find(x => x.id === it.rarity) || r;
        const extra = it.flatDmg ? ` (${fmt(it.flatDmg)} урона)` : '';
        logLine(`Dev: выдано <span class="${rarDef.cls}">${it.name}</span>${extra}.`, 'loot');
      }
      renderDynamic(s);
      renderTab(s);
      renderGearWindow(s);
    });
    const gearDropBtn = modal.querySelector('#dev-gear-drop');
    if (gearDropBtn) {
      gearDropBtn.addEventListener('click', () => {
        const slotId = gearSlotSel.value;
        const r = RARITIES.find(x => x.id === gearRarSel.value) || RARITIES[0];
        const z = Math.max(1, s.zone || 1);
        let previewItem = null;
        if (slotId === 'all') {
          const rolled = SLOTS.map(sl => rollItem(s, z, r, sl.id));
          previewItem = rolled[0];
          hideModal();
          showDrop(s, previewItem);
          for (const it of rolled) {
            if (!s.equipment[it.slot]) s.equipment[it.slot] = it;
            else pushToBag(it);
          }
          logLine(`Dev: дроп полного комплекта (<span class="${r.cls}">${r.name}</span>, зона ${z}).`, 'loot');
        } else if (slotId === 'relic') {
          previewItem = rollRelic(s, z);
          hideModal();
          showDrop(s, previewItem);
          const emptyIdx = (s.relics || []).findIndex(x => !x);
          if (emptyIdx >= 0) s.relics[emptyIdx] = previewItem;
          else pushToBag(previewItem);
          logLine(`Dev: дроп <span class="r-relic">${previewItem.name}</span>.`, 'loot');
        } else {
          previewItem = rollItem(s, z, r, slotId);
          hideModal();
          showDrop(s, previewItem);
          if (!s.equipment[slotId]) s.equipment[slotId] = previewItem;
          else pushToBag(previewItem);
          const rarDef = RARITIES.find(x => x.id === previewItem.rarity) || r;
          logLine(`Dev: дроп <span class="${rarDef.cls}">${previewItem.name}</span>.`, 'loot');
        }
        renderDynamic(s);
        renderTab(s);
        renderGearWindow(s);
      });
    }
  }

  const zoneInput = modal.querySelector('#dev-zone-in');
  const applyDevZone = (target, closeAfter = false) => {
    const z = Math.max(1, Math.min(9999, Math.floor(Number(target) || 1)));
    s.zone = z;
    if (z > (s.runMaxZone || 1)) s.runMaxZone = z;
    if (z > (s.cycleBestZone || 1)) s.cycleBestZone = z;
    if (z > (s.lifetime.bestZone || 1)) s.lifetime.bestZone = z;
    s.killsInZone = 0;
    s.farmLocked = false;
    s.revengeZone = null;
    s.monster = null;
    cachedMonsterRef = null;
    spawn(s);
    setBiomeBg(s.zone, !!(s.monster && s.monster.boss));
    if (zoneInput) zoneInput.value = String(z);
    logLine(`Dev: телепорт в зону ${z} (${biomeFor(z).name}).`, 'zone');
    if (closeAfter) hideModal();
    renderDynamic(s);
    renderTab(s);
  };
  const zoneGoBtn = modal.querySelector('#dev-zone-go');
  if (zoneGoBtn && zoneInput) {
    zoneGoBtn.addEventListener('click', () => applyDevZone(zoneInput.value, true));
    zoneInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyDevZone(zoneInput.value, true); });
  }
  modal.querySelectorAll('[data-dev-zone]').forEach(btn => {
    btn.addEventListener('click', () => applyDevZone((s.zone || 1) + Number(btn.dataset.devZone || 0), false));
  });
  const zoneBossBtn = modal.querySelector('#dev-zone-boss');
  if (zoneBossBtn) {
    zoneBossBtn.addEventListener('click', () => {
      const cur = Math.max(1, s.zone || 1);
      const step = CONFIG.BOSS_EVERY || 5;
      const nextBoss = cur % step === 0 ? cur + step : Math.ceil(cur / step) * step;
      applyDevZone(nextBoss, true);
    });
  }

  const scrFadeBtn = modal.querySelector('#dev-scr-fade');
  const devStoryBtn = modal.querySelector('#dev-story-open');
  const devStorySel = modal.querySelector('#dev-story-sel');
  if (devStoryBtn && STORY_EVENTS.length) {
    devStoryBtn.addEventListener('click', () => {
      const id = devStorySel ? devStorySel.value : '';
      const ev = (id && STORY_EVENTS.find(x => x.id === id))
        || STORY_EVENTS[Math.floor(Math.random() * STORY_EVENTS.length)];
      if (!ev) return;
      hideModal();
      s.storyPause = true;
      showStoryOverlay(s, ev);
    });
  }
  if (scrFadeBtn) {
    scrFadeBtn.addEventListener('click', () => {
      const cyc = rebirthCycleInfo(s);
      hideModal();
      showFadeScreen(s, {
        depth: Math.max(runDepth(s), s.zone || 12),
        gained: Math.max(soulsPreview(s), 7),
        faded: Math.max(1, Math.min(cyc.need, (cyc.cur || 0) + 1)),
        totalFaded: Math.max(1, (s.lifetime.faded || 0) + 1),
        need: cyc.need,
        rebirthReady: canRebirth(s),
      }, null, { preview: true });
    });
  }
  const scrRebirthBtn = modal.querySelector('#dev-scr-rebirth');
  if (scrRebirthBtn) {
    scrRebirthBtn.addEventListener('click', () => {
      const b = BRANDS.find(x => x.req === s.hero.classId) || BRANDS[0];
      hideModal();
      showRebirthScreen(s, {
        n: (s.rebirths || 0) + 1,
        brand: { name: b.name, desc: b.desc, icon: assets.brand(b.id).icon },
        burnedSouls: Math.max(12, s.souls || 0),
      }, null, { preview: true });
    });
  }
  const scrDeathBtn = modal.querySelector('#dev-scr-death');
  if (scrDeathBtn) {
    scrDeathBtn.addEventListener('click', () => {
      const depth = Math.max(1, s.zone || 1);
      const killer = s.monster
        ? { name: s.monster.name, boss: !!s.monster.boss, zone: depth }
        : { name: 'Страж Бездны', boss: true, zone: depth };
      hideModal();
      showDeathScreen(s, {
        depth,
        progressed: Math.max(2, depth - (s.lastDeathZone || 0)),
        deaths: (s.lifetime.deaths || 0) + 1,
        souls: Math.max(soulsPreview(s), 4),
        comfort: false,
        killer,
      }, { preview: true });
    });
  }

  const lvlInput = modal.querySelector('#dev-lvl-in');
  const applyDevLevel = (target) => {
    const next = Math.max(1, Math.min(9999, Math.floor(Number(target) || 1)));
    const prev = s.hero.level || 1;
    const diff = next - prev;
    s.hero.level = next;
    s.hero.xp = 0;
    if (diff > 0) s.hero.talentPoints = (s.hero.talentPoints || 0) + diff;
    if (next > (s.lifetime.maxLevel || 1)) s.lifetime.maxLevel = next;
    s.hero.hp = heroMaxHp(s);
    if (lvlInput) lvlInput.value = String(next);
    renderDynamic(s);
    renderTab(s);
    maybeShowClass(s);
  };
  const lvlSetBtn = modal.querySelector('#dev-lvl-set');
  if (lvlSetBtn && lvlInput) {
    lvlSetBtn.addEventListener('click', () => applyDevLevel(lvlInput.value));
    lvlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyDevLevel(lvlInput.value); });
  }
  modal.querySelectorAll('[data-dev-lvl]').forEach(btn => {
    btn.addEventListener('click', () => applyDevLevel((s.hero.level || 1) + Number(btn.dataset.devLvl || 0)));
  });

  const lordSel = modal.querySelector('#dev-lord-sel');
  const lordSpawnBtn = modal.querySelector('#dev-lord-spawn');
  if (lordSel && lordSpawnBtn) {
    lordSpawnBtn.addEventListener('click', () => {
      const lord = LORDS.find(l => l.id === lordSel.value);
      if (!lord) return;
      s.zone = lord.zone;
      if (s.zone > (s.runMaxZone || 1)) s.runMaxZone = s.zone;
      if (s.zone > (s.lifetime.bestZone || 1)) s.lifetime.bestZone = s.zone;
      s.killsInZone = 0;
      s.farmLocked = false;
      s.monster = null;
      cachedMonsterRef = null;
      spawn(s);
      logLine(`Dev: призван Владыка ${lord.name} (зона ${lord.zone}).`, 'boss');
      hideModal();
      renderDynamic(s);
      renderTab(s);
    });
  }

  const fadeInput = modal.querySelector('#dev-fade-in');
  const fadeSub = modal.querySelector('#dev-fade-sub');
  const applyDevFades = (target) => {
    const next = Math.max(0, Math.min(9999, Math.floor(Number(target) || 0)));
    const prev = s.cycleFaded || 0;
    const diff = next - prev;
    s.cycleFaded = next;
    if (diff > 0) s.lifetime.faded = (s.lifetime.faded || 0) + diff;
    const info = rebirthCycleInfo(s);
    if (fadeInput) fadeInput.value = String(next);
    if (fadeSub) fadeSub.textContent = `Цикл: ${info.cur} / ${info.need} · всего: ${s.lifetime.faded || 0}`;
    logLine(`Dev: угасаний в цикле — ${info.cur}/${info.need} (всего ${s.lifetime.faded || 0}).`, 'lvl');
    renderDynamic(s);
    renderTab(s);
  };
  const fadeSetBtn = modal.querySelector('#dev-fade-set');
  if (fadeSetBtn && fadeInput) {
    fadeSetBtn.addEventListener('click', () => applyDevFades(fadeInput.value));
    fadeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyDevFades(fadeInput.value); });
  }
  modal.querySelectorAll('[data-dev-fade]').forEach(btn => {
    btn.addEventListener('click', () => applyDevFades((s.cycleFaded || 0) + Number(btn.dataset.devFade || 0)));
  });
  const fadeReadyBtn = modal.querySelector('#dev-fade-ready');
  if (fadeReadyBtn) {
    fadeReadyBtn.addEventListener('click', () => {
      s.cycleBestZone = Math.max(s.cycleBestZone || 1, rebirthZoneNeeded(s));
      applyDevFades(rebirthNeeded(s));
    });
  }

  const devLoadBtn = modal.querySelector('#dev-load-show');
  if (devLoadBtn) {
    devLoadBtn.addEventListener('click', () => {
      hideModal();
      showDevLoadScreen();
    });
  }

  const devResetBtn = modal.querySelector('#dev-reset');
  if (devResetBtn) {
    devResetBtn.addEventListener('click', () => {
      setPref('devCritOn', false);
      setPref('devCritVal', 100);
      setPref('devSuperCritOn', false);
      setPref('devSuperCritVal', 100);
      setPref('devBg', '');
      setPref('devInfRain', false);
      setPref('devAbyssEclipse', false);
      setPref('devAbyssSoot', false);
      setPref('devAbyssFlash', false);
      setPref('devInfGold', false);
      setPref('devInfSteel', false);
      setPref('devGodMode', false);
      setPref('devInfMana', false);
      setPref('devNoCd', false);
      setBiomeBg(s.zone, !!(s.monster && s.monster.boss));
      renderDynamic(s);
      showSettingsModal(s, 'dev');
    });
  }

  // Назначение клавиш (вкладка «Управление»)
  let listeningBtn = null;
  let captureHandler = null;
  const syncBindBtns = () => {
    const b = getBinds();
    modal.querySelectorAll('[data-bind]').forEach(el => {
      if (el !== listeningBtn) el.textContent = formatKeyCode(b[el.dataset.bind]);
    });
  };
  const stopCapture = () => {
    if (captureHandler) {
      window.removeEventListener('keydown', captureHandler, true);
      captureHandler = null;
    }
    if (listeningBtn) {
      listeningBtn.classList.remove('listening');
      listeningBtn = null;
    }
    setBindCapturing(false);
    syncBindBtns();
  };
  modal.querySelectorAll('[data-bind]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (listeningBtn === btn) { stopCapture(); return; }
      stopCapture();
      listeningBtn = btn;
      btn.classList.add('listening');
      btn.textContent = '…';
      setBindCapturing(true);
      captureHandler = (ev) => {
        if (!modal.isConnected) { stopCapture(); return; }
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.key === 'Escape') { stopCapture(); return; }
        if (/^(Shift|Control|Alt|Meta)/.test(ev.code || '')) return;
        if (ev.code === 'Backspace' || ev.code === 'Delete') setBind(btn.dataset.bind, '');
        else setBind(btn.dataset.bind, ev.code);
        stopCapture();
        renderDynamic(s);
      };
      window.addEventListener('keydown', captureHandler, true);
    });
  });
  modal.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', stopCapture));
  const bindsResetBtn = modal.querySelector('#st-binds-reset');
  if (bindsResetBtn) {
    bindsResetBtn.addEventListener('click', () => {
      stopCapture();
      resetBinds();
      syncBindBtns();
      renderDynamic(s);
    });
  }

  // Настройки интерфейса (вкладка «Интерфейс»)
  const UI_UNITS = { panelAlpha: '%', cardAlpha: '%', borderAlpha: '%', blur: 'px', gradStrength: '%', radius: 'px' };
  const syncUiControls = () => {
    const cur = getUiTheme();
    modal.querySelectorAll('[data-ui-preset]').forEach(b => b.classList.toggle('active', b.dataset.uiPreset === cur.preset));
    modal.querySelectorAll('[data-ui-mat]').forEach(b => b.classList.toggle('active', b.dataset.uiMat === cur.material));
    modal.querySelectorAll('[data-ui-grad]').forEach(b => b.classList.toggle('active', b.dataset.uiGrad === cur.gradMode));
    modal.querySelectorAll('[data-ui-bw]').forEach(b => b.classList.toggle('active', Number(b.dataset.uiBw) === cur.borderWidth));
    modal.querySelectorAll('[data-ui-color]').forEach(inp => {
      inp.value = cur[inp.dataset.uiColor];
    });
    modal.querySelectorAll('[data-ui-range]').forEach(inp => {
      const k = inp.dataset.uiRange;
      const v = cur[k];
      const min = Number(inp.min), max = Number(inp.max);
      inp.value = String(v);
      inp.style.setProperty('--fill', `${Math.round(((v - min) / (max - min)) * 100)}%`);
      const ve = modal.querySelector(`[data-ui-val="${k}"]`);
      if (ve) ve.textContent = `${v}${UI_UNITS[k] || ''}`;
    });
  };
  modal.querySelectorAll('[data-ui-preset]').forEach(b => {
    b.addEventListener('click', () => { applyUiPreset(b.dataset.uiPreset); syncUiControls(); });
  });
  modal.querySelectorAll('[data-ui-mat]').forEach(b => {
    b.addEventListener('click', () => { setUiTheme({ material: b.dataset.uiMat }); syncUiControls(); });
  });
  modal.querySelectorAll('[data-ui-grad]').forEach(b => {
    b.addEventListener('click', () => { setUiTheme({ gradMode: b.dataset.uiGrad }); syncUiControls(); });
  });
  modal.querySelectorAll('[data-ui-bw]').forEach(b => {
    b.addEventListener('click', () => { setUiTheme({ borderWidth: Number(b.dataset.uiBw) }); syncUiControls(); });
  });
  modal.querySelectorAll('[data-ui-color]').forEach(inp => {
    inp.addEventListener('input', () => {
      setUiTheme({ [inp.dataset.uiColor]: inp.value });
      modal.querySelectorAll('[data-ui-preset]').forEach(b => b.classList.remove('active'));
    });
  });
  modal.querySelectorAll('[data-ui-range]').forEach(inp => {
    inp.addEventListener('input', () => {
      const k = inp.dataset.uiRange;
      const v = Number(inp.value);
      const min = Number(inp.min), max = Number(inp.max);
      inp.style.setProperty('--fill', `${Math.round(((v - min) / (max - min)) * 100)}%`);
      setUiTheme({ [k]: v });
      const ve = modal.querySelector(`[data-ui-val="${k}"]`);
      if (ve) ve.textContent = `${v}${UI_UNITS[k] || ''}`;
      modal.querySelectorAll('[data-ui-preset]').forEach(b => b.classList.remove('active'));
    });
  });
  const uiResetBtn = modal.querySelector('#st-ui-reset');
  if (uiResetBtn) {
    uiResetBtn.addEventListener('click', () => { resetUiTheme(); syncUiControls(); });
  }
}

function showDevLoadScreen() {
  const prev = $('load-screen');
  if (prev) prev.remove();
  const tpl = window.__DG_LOAD_HTML;
  if (!tpl) return;
  const el = document.createElement('div');
  el.id = 'load-screen';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', 'Предпросмотр экрана загрузки');
  el.innerHTML = tpl + '<button type="button" class="mm-x ld-close" title="Закрыть (Esc)" aria-label="Закрыть экран загрузки">×</button>';
  el.classList.add('out');
  document.body.appendChild(el);
  const stopAsh = attachBrandAsh(el.querySelector('.ld-brand'));
  requestAnimationFrame(() => el.classList.remove('out'));

  const fill = el.querySelector('#ld-fill');
  const flare = el.querySelector('#ld-flare');
  const pctEl = el.querySelector('#ld-pct');
  const statusEl = el.querySelector('#ld-status');
  const closeBtn = el.querySelector('.ld-close');

  const stages = [
    [0, 'Пробуждаем пепел…'],
    [18, 'Пробуждаем образы Бездны (12/64)…'],
    [46, 'Пробуждаем образы Бездны (31/64)…'],
    [74, 'Пробуждаем образы Бездны (52/64)…'],
    [92, 'Собираем Лагерь…'],
    [97, 'Пробуждаем арену…'],
    [100, 'Пепел вспыхнул.'],
  ];
  const apply = (p, txt) => {
    if (fill) fill.style.width = `${p}%`;
    if (flare) {
      flare.style.left = `${p}%`;
      flare.classList.toggle('on', p > 1 && p < 100);
    }
    if (pctEl) pctEl.textContent = `${p}%`;
    if (statusEl) statusEl.textContent = txt;
  };
  let idx = 0;
  let timer = 0;
  const step = () => {
    if (!el.isConnected) return;
    const [p, txt] = stages[idx];
    apply(p, txt);
    const delay = idx === stages.length - 1 ? 1800 : 650;
    idx = (idx + 1) % stages.length;
    timer = setTimeout(step, delay);
  };
  apply(0, stages[0][1]);
  timer = setTimeout(() => { idx = 1; step(); }, 250);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    window.removeEventListener('keydown', onKey, true);
    el.classList.add('out');
    setTimeout(() => { stopAsh(); if (el.isConnected) el.remove(); }, 450);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  };
  if (closeBtn) closeBtn.addEventListener('click', close);
  window.addEventListener('keydown', onKey, true);
}

// ---- действия на вкладках ----
function handleTabAction(s, e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  const id = btn.dataset.id;
  let compBought = 0;
  let forgeFx = null;

  if (act === 'comp') compBought = buyCompanion(s, id, 1);
  else if (act === 'comp10') compBought = buyCompanion(s, id, 10);
  else if (act === 'compMax') compBought = buyCompanion(s, id, 10000, true);   // до конца кошелька или до порога
  else if (act === 'camp') {
    const b = CAMP.find(x => x.id === id);
    const lvl = s.camp[id];
    const cost = campCost(b, lvl);
    if (s.gold >= cost) { s.gold -= cost; s.camp[id]++; const nextLvl = s.camp[id]; setTimeout(() => campBuildFx(id, nextLvl), 0); }
  } else if (act === 'gearProfile') {
    s.gearProfile = resolveGearProfile(s, id);
    gearBestCacheKey = '';
    lastGearKey = '';
    hideTip();
    renderGearWindow(s);
    renderDynamic(s);
    return;
  } else if (act === 'equipBest') {
    hideTip();
    const n = autoEquipBest(s);
    gearBestCacheKey = '';
    lastGearKey = '';
    if (n > 0) logLine(`Надет оптимальный комплект (замен: ${n}).`, 'loot');
  } else if (act === 'sellAll') {
    if (!s.inventory.length) return;
    const snapUids = new Set(s.inventory.map(it => it.uid));
    const total = s.inventory.reduce((a, it) => a + sellPrice(it), 0);
    showModal(`<h2>Продать всё?</h2>
      <p class="sub">Вся сумка (${snapUids.size}) будет продана за ${assets.coin()}${fmt(total)}.</p>
      <p style="color:var(--dim);font-size:14px">Уйдут также эпики, легендарки и мифики. Реликвии в своих слотах не тронутся.</p>
      <button class="btn gold" id="btn-sell-yes">Продать всё</button>
      <button class="btn" data-modal-close>Оставить</button>`);
    $('btn-sell-yes').addEventListener('click', () => {
      let gold = 0, soldCount = 0;
      const keep = [];
      for (const it of s.inventory) {
        if (snapUids.has(it.uid)) { gold += sellPrice(it); soldCount++; }
        else keep.push(it);
      }
      s.gold += gold;
      s.lifetime.goldEarned = (s.lifetime.goldEarned || 0) + gold;
      if (s.gold > (s.lifetime.maxGold || 0)) s.lifetime.maxGold = s.gold;
      s.lifetime.sold = (s.lifetime.sold || 0) + soldCount; // деяние «Трофейщик»
      s.inventory = keep;
      if (gold > 0) logLine(`Продано: ${assets.coin()}${fmt(gold)}`, 'loot');
      hideModal();
      renderTab(s);
      renderDynamic(s);
    });
  } else if (act === 'equipItem') {
    const it = s.inventory.find(x => x.uid === id); // uid, а не индекс: сумка перестраивается на лету
    if (it) {
      hideTip();
      if (it.slot === 'relic') {
        s.relics = s.relics || [null, null, null];
        const cmp = compareItem(s, it);
        const idx = cmp && cmp.targetIdx !== null ? cmp.targetIdx : 0;
        const old = s.relics[idx];
        s.relics[idx] = it;
        s.inventory = s.inventory.filter(x => x !== it);
        if (old) s.inventory.push(old);
      } else {
        const old = s.equipment[it.slot];
        s.equipment[it.slot] = it;
        s.inventory = s.inventory.filter(x => x !== it);
        if (old) s.inventory.push(old);
      }
    }
  } else if (act === 'unequipSlot') {
    const it = s.equipment[id];
    if (it) {
      if (s.inventory.length >= CONFIG.INV_CAP) {
        logLine('Сумка полна — продай или переплавь лишнее, прежде чем снять предмет.', 'boss');
      } else {
        s.equipment[id] = null;
        s.inventory.push(it);
      }
    }
  } else if (act === 'unequipRelic') {
    const idx = Number(id);
    const it = s.relics && s.relics[idx];
    if (it) {
      if (s.inventory.length >= CONFIG.INV_CAP) {
        logLine('Сумка полна — продай или переплавь лишнее, прежде чем снять реликвию.', 'boss');
      } else {
        s.relics[idx] = null;
        s.inventory.push(it);
      }
    }
  } else if (act === 'sellItem') {
    const it = s.inventory.find(x => x.uid === id);
    if (it) {
      hideTip();
      const sp = sellPrice(it);
      s.gold += sp;
      s.lifetime.goldEarned = (s.lifetime.goldEarned || 0) + sp;
      if (s.gold > (s.lifetime.maxGold || 0)) s.lifetime.maxGold = s.gold;
      s.lifetime.sold = (s.lifetime.sold || 0) + 1;
      s.inventory = s.inventory.filter(x => x !== it);
    }
  } else if (act === 'meltItem') {
    const it = s.inventory.find(x => x.uid === id);
    if (it) {
      const steel = meltValue(it, s);
      s.steel = (s.steel || 0) + steel;
      s.lifetime.sold = (s.lifetime.sold || 0) + 1;
      s.inventory = s.inventory.filter(x => x !== it);
      logLine(`Переплавлено: «${it.name}» → ${fmt(steel)} костной стали.`, 'loot');
    }
  } else if (act === 'toggleAutoMenu') {
    autoLootOpen = !autoLootOpen;
  } else if (act === 'toggleAutoLoot') {
    if (!s.lootAuto) s.lootAuto = { common: 'off', magic: 'off', rare: 'off', epic: 'off', legendary: 'off', mythic: 'off', mythic_plus: 'off' };
    const order = ['off', 'sell', 'melt'];
    const cur = s.lootAuto[id] || 'off';
    s.lootAuto[id] = order[(order.indexOf(cur) + 1) % order.length];
  } else if (act === 'sharp') {
    if (sharpenWeapon(s)) { audioEvent(null, { t: 'forge', kind: 'hammer' }); forgeFx = { kind: 'hit', act, itemPulse: forgeSlot === 'weapon' }; logLine(`Кузня: оружие заточено (+${Math.round(softLevel(s.weaponSharp) * 10)}% урона оружия).`, 'loot'); renderGearWindow(s); }
  } else if (act === 'flesh') {
    if (temperFlesh(s)) { audioEvent(null, { t: 'forge', kind: 'temperOk' }); forgeFx = { kind: 'hit', act, itemPulse: forgeSlot === 'armor' }; logLine(`Кузня: броня закалена (+${Math.round(softLevel(s.boneFlesh) * 3)}% HP на броне).`, 'loot'); renderGearWindow(s); }
  } else if (act === 'forgeCrit') {
    if (engraveBlade(s)) { audioEvent(null, { t: 'forge', kind: 'rune' }); forgeFx = { kind: 'hit', act, itemPulse: forgeSlot === 'weapon' }; logLine(`Кузня: на оружии выгравированы руны (+${(softLevel(s.forgeCrit) * 0.5).toFixed(1)}% крит, +${(softLevel(s.forgeCrit) * 0.04).toFixed(2)}× сила крита).`, 'loot'); renderGearWindow(s); }
  } else if (act === 'forgeSlot') {
    if (SLOTS.some(sl => sl.id === id) && id !== forgeSlot) {
      const prevIdx = SLOTS.findIndex(sl => sl.id === forgeSlot);
      const nextIdx = SLOTS.findIndex(sl => sl.id === id);
      const prevCard = document.querySelector('#tab-body .fg-wpn');
      const prevH = prevCard ? prevCard.getBoundingClientRect().height : 0;
      forgeSlot = id;
      forgeFx = { kind: 'slot', id, dir: nextIdx >= prevIdx ? 1 : -1, prevH };
    }
  } else if (act === 'reforge') {
    if (forgeSlot === 'weapon') {
      const prevTier = slotReforgeCount(s, 'weapon');
      const chNum = weaponTemperChance(prevTier) * 100;
      const chTxt = chNum >= 10 ? `${Math.round(chNum)}%` : `${chNum.toFixed(1).replace(/\.0$/, '')}%`;
      const res = temperWeapon(s);
      const it = s.equipment.weapon;
      if (res === 'ok' && it) {
        audioEvent(null, { t: 'forge', kind: 'temperOk' });
        forgeFx = { kind: 'temper-ok', act, tier: it.reforgeTier };
        logLine(`Кузня: «${it.name}» закалено до +${it.reforgeTier} (${fmt(it.flatDmg)} урона, аффиксы сохранены).`, 'loot');
        renderGearWindow(s);
      } else if (res === 'fail' && it) {
        audioEvent(null, { t: 'forge', kind: 'temperFail' });
        forgeFx = { kind: 'temper-fail', act, tier: prevTier };
        logLine(`Кузня: закалка «${it.name}» (+${prevTier} → +${prevTier + 1}, шанс ${chTxt}) не удалась — сталь потрачена.`, 'warn');
      }
    } else if (reforgeItem(s, forgeSlot)) {
      audioEvent(null, { t: 'forge', kind: 'hammer', heavy: true });
      forgeFx = { kind: 'hit', act, itemPulse: true };
      const it = s.equipment[forgeSlot];
      logLine(`Кузня: «${it.name}» перековано (+${(it.reforgeTier || 1) * 15}% к свойствам, аффиксы обновлены).`, 'loot');
      renderGearWindow(s);
    }
  } else if (act === 'rerollAffix') {
    if (rerollItemAffixes(s, forgeSlot)) {
      audioEvent(null, { t: 'forge', kind: 'rune' });
      forgeFx = { kind: 'hit', act, itemPulse: true };
      logLine(`Кузня: свойства «${s.equipment[forgeSlot].name}» перекованы.`, 'loot');
    }
  } else if (act === 'craftGear' || act === 'craftWpn') {
    const slot = act === 'craftWpn' ? 'weapon' : forgeSlot;
    const forged = craftItem(s, slot);
    if (forged) {
      audioEvent(null, { t: 'forge', kind: 'hammer', heavy: true });
      forgeFx = { kind: 'hit', act, itemPulse: true };
      const r = RARITIES.find(x => x.id === forged.rarity) || RARITIES[0];
      const extra = slot === 'weapon' ? ` (${fmt(forged.flatDmg)} урона)` : '';
      logLine(`Кузня: выковано <span class="${r.cls}">${forged.name}</span>${extra}.`, 'loot');
      if (forged.rarity !== 'common' && forged.rarity !== 'magic' && forged.rarity !== 'rare') showDrop(s, forged);
    }
  } else if (act === 'meltAll') {
    if (!s.inventory.length) return;
    const snapUids = new Set(s.inventory.map(it => it.uid));
    const total = s.inventory.reduce((a, it) => a + meltValue(it, s), 0);
    showModal(`<h2>Переплавить всё?</h2>
      <p class="sub">Вся сумка (${snapUids.size}) станет сталью: ${fmt(total)}.</p>
      <p style="color:var(--dim);font-size:14px">Обратно сталь не обращается.</p>
      <button class="btn gold" id="btn-melt-yes">Переплавить</button>
      <button class="btn" data-modal-close>Оставить</button>`);
    $('btn-melt-yes').addEventListener('click', () => {
      let steel = 0, meltedCount = 0;
      const keep = [];
      for (const it of s.inventory) {
        if (snapUids.has(it.uid)) { steel += meltValue(it, s); meltedCount++; }
        else keep.push(it);
      }
      s.steel += steel;
      s.lifetime.sold = (s.lifetime.sold || 0) + meltedCount; // деяние «Трофейщик»
      s.inventory = keep;
      if (steel > 0) logLine(`Хлам переплавлен: ${fmt(steel)} стали.`, 'loot');
      hideModal();
      renderTab(s);
      renderDynamic(s);
    });
  } else if (act === 'bk') {
    bookOpen[id] = !bookOpen[id];   // D5: сворачиваемые разделы Книги
  } else if (act === 'patron') {
    togglePatronNode(s, id);
  } else if (act === 'sacrifice') {
    const amount = sacrifice(s);
    if (amount > 0) logLine(`Алтарь принял ${assets.coin()}${fmt(amount)}. Долг растёт.`, 'loot');
  } else if (act === 'rebirth') {
    if (canRebirth(s)) showRebirthOverlay(s);
  } else if (act === 'brand') {
    if (!canRebirth(s)) return;
    const b = BRANDS.find(x => x.id === id);
    if (!b || !s.lifetime.classesPlayed.includes(b.req)) return;
    const burnedSouls = s.souls || 0;
    const prevReborn = new Set((s.lifetime && Array.isArray(s.lifetime.rebornClasses)) ? s.lifetime.rebornClasses : []);
    const completedCls = (s.hero && s.hero.classId) || b.req;
    const newImprint = (completedCls && !prevReborn.has(completedCls)) ? PATH_IMPRINTS.find(x => x.id === completedCls) : null;
    rebirth(s, b.id);
    const tierInfo = REBIRTH_TIERS.find(t => t.rebirth === s.rebirths) || null;
    const purified = rebirthGiftAgg(s).purifyBrand;
    hideModal();
    cachedMonsterRef = null;
    logLine(`ПЕРЕРОЖДЕНИЕ ${s.rebirths}. Выжжено: ${assets.brand(b.id).icon} ${b.name}. Пепел помнит.`, 'boss');
    renderTab(s);
    renderDynamic(s);
    // отдельный экран перерождения; выбор нового Пути — после его закрытия
    showRebirthScreen(s, {
      n: s.rebirths,
      brand: { name: b.name, desc: purified ? (b.pureDesc || b.desc) : b.desc, icon: assets.brand(b.id).icon, purified },
      ash: { dmg: fmtMultShort(rebirthDmgMult(s)), gold: fmtMultShort(rebirthGoldMult(s)), souls: fmtMultShort(rebirthSoulsMult(s)) },
      gift: tierInfo ? { name: tierInfo.giftName, desc: tierInfo.giftDesc, clsName: (CLASSES.find(c => c.id === tierInfo.unlockClass)?.name || null) } : null,
      imprint: newImprint ? { name: newImprint.name, desc: newImprint.desc } : null,
      burnedSouls,
    }, () => maybeShowClass(s));
  } else if (act === 'mem') {
    const m = MEMORIAL.find(x => x.id === id);
    const tier = s.memorial[id];
    const cost = memorialCost(tier);
    if (tier < m.max && s.souls >= cost) { s.souls -= cost; s.memorial[id]++; }
  } else if (act === 'showExport') {
    showModal(`<h2>Экспорт сейва</h2><p class="sub">Спрячь пепел в надёжном месте</p>
      <textarea class="impexp" readonly>${exportSave(s)}</textarea>
      <button class="btn" data-modal-close>Закрыть</button>`);
  } else if (act === 'showImport') {
    showModal(`<h2>Импорт сейва</h2><p class="sub">Верни пепел на место</p>
      <textarea class="impexp" id="imp-text" placeholder="Вставь строку сейва..."></textarea>
      <button class="btn gold" id="btn-imp">Импортировать</button>
      <button class="btn" data-modal-close>Отмена</button>`);
    $('btn-imp').addEventListener('click', () => {
      try {
        const loaded = importSave($('imp-text').value);
        lockSave();                                   // иначе beforeunload перезапишет импорт старым состоянием
        localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(loaded));
        location.reload();
      } catch (err) {
        alert('Это не сейв DARKGRIND: ' + err.message);
      }
    });
  } else if (act === 'hardReset') {
    showModal(`<h2 class="blood">Стереть всё?</h2>
      <p class="sub">Пепел не прощает. Души, Мемориал, вся память — исчезнут навсегда.</p>
      <button class="btn" id="btn-reset-yes" style="border-color:#5a2020;color:#c06060">Сжечь дотла</button>
      <button class="btn" data-modal-close>Остаться</button>`);
    $('btn-reset-yes').addEventListener('click', () => {
      lockSave();                                     // иначе beforeunload сразу запишет сейв обратно
      try {
        Object.keys(localStorage).filter(k => k.startsWith(CONFIG.SAVE_KEY)).forEach(k => localStorage.removeItem(k));
      } catch (e) { console.error(e); }
      location.reload();
    });
  }
  renderTab(s);
  // покупка отряда: карточка вспыхивает после перестроения вкладки
  if (compBought > 0) {
    const lvl = s.companions[id] || 0;
    const mile = Math.floor((lvl - compBought) / CONFIG.MILESTONE_EVERY) < Math.floor(lvl / CONFIG.MILESTONE_EVERY);
    animateCompanionBuy(id, compBought, mile);
  }
  if (forgeFx && !reduceMotion) {
    if (forgeFx.kind === 'slot') {
      const dx = (forgeFx.dir || 1) * 7;
      const btn = document.querySelector(`#tab-body .fg-slot-btn[data-id="${forgeFx.id}"]`);
      const card = document.querySelector('#tab-body .fg-wpn');
      const lists = document.querySelectorAll('#tab-body .fg-list');
      const wsList = lists[lists.length - 1];
      if (btn && btn.animate) {
        btn.getAnimations().forEach(a => a.cancel());
        btn.animate([
          { transform: 'scale(0.95)' },
          { transform: 'scale(1)' },
        ], { duration: 240, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)' });
      }
      if (card && card.animate) {
        card.getAnimations().forEach(a => a.cancel());
        const nextH = card.getBoundingClientRect().height;
        const prevH = forgeFx.prevH || nextH;
        const kf = Math.abs(prevH - nextH) > 2
          ? [
              { height: `${prevH}px`, overflow: 'hidden', opacity: 0.45, transform: `translateX(${dx}px)` },
              { height: `${nextH}px`, overflow: 'hidden', opacity: 1, transform: 'translateX(0)' },
            ]
          : [
              { opacity: 0.45, transform: `translateX(${dx}px)` },
              { opacity: 1, transform: 'translateX(0)' },
            ];
        card.animate(kf, { duration: 280, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)' });
      }
      if (wsList && wsList.animate) {
        wsList.getAnimations().forEach(a => a.cancel());
        wsList.animate([
          { opacity: 0.72 },
          { opacity: 1 },
        ], { duration: 240, easing: 'ease-out' });
      }
    } else if (forgeFx.kind === 'temper-ok' || forgeFx.kind === 'temper-fail') {
      const ok = forgeFx.kind === 'temper-ok';
      const btn = document.querySelector(`#tab-body .cp-forge-row[data-act="${forgeFx.act}"]`);
      const card = document.querySelector('#tab-body .fg-wpn');
      if (btn && btn.animate) {
        btn.getAnimations().forEach(a => a.cancel());
        btn.animate(ok ? [
          { borderColor: '#dce6f5', boxShadow: '0 0 18px rgba(198, 214, 238, 0.48), inset 0 0 14px rgba(214, 226, 244, 0.18)', transform: 'scale(0.988)' },
          { borderColor: 'rgba(154, 168, 192, 0.26)', boxShadow: 'none', transform: 'scale(1)' },
        ] : [
          { borderColor: '#c9433a', boxShadow: '0 0 12px rgba(179, 53, 44, 0.36), inset 0 0 8px rgba(179, 53, 44, 0.14)', transform: 'translateX(-2px)' },
          { transform: 'translateX(1.5px)', offset: 0.3 },
          { transform: 'translateX(-1px)', offset: 0.62 },
          { borderColor: 'rgba(154, 168, 192, 0.26)', boxShadow: 'none', transform: 'translateX(0)' },
        ], { duration: ok ? 820 : 320, easing: 'ease-out' });
      }
      if (card) {
        if (card.animate) {
          card.getAnimations().forEach(a => a.cancel());
          card.animate(ok ? [
            { borderColor: '#e4ecf8', boxShadow: '0 0 22px rgba(198, 214, 238, 0.46), inset 0 -16px 24px rgba(210, 224, 245, 0.22)', transform: 'scale(0.99)' },
            { borderColor: '#cdd9ec', boxShadow: '0 0 14px rgba(198, 214, 238, 0.28), inset 0 12px 20px rgba(220, 232, 248, 0.14)', transform: 'scale(1.01)', offset: 0.38 },
            { borderColor: 'rgba(154, 168, 192, 0.22)', boxShadow: 'none', transform: 'scale(1)' },
          ] : [
            { borderColor: '#b83c34', boxShadow: '0 0 14px rgba(179, 53, 44, 0.36), inset 0 0 10px rgba(140, 26, 22, 0.16)', transform: 'translateX(-2.5px)' },
            { transform: 'translateX(2px)', offset: 0.28 },
            { transform: 'translateX(-1.2px)', offset: 0.58 },
            { transform: 'translateX(0.6px)', offset: 0.8 },
            { borderColor: 'rgba(154, 168, 192, 0.22)', boxShadow: 'none', transform: 'translateX(0)' },
          ], { duration: ok ? 1050 : 360, easing: 'ease-out' });
        }
        if (ok) {
          // Серебряная волна, плавно поднимающаяся снизу вверх по карточке
          const wave = document.createElement('i');
          wave.className = 'fg-temper-wave';
          card.appendChild(wave);
          setTimeout(() => wave.isConnected && wave.remove(), 1220);
          // Чешуйки серебряного пепла срываются снизу вверх по всей ширине (как рассыпающийся флаг)
          const cw = Math.max(120, card.offsetWidth || 220);
          const ch = Math.max(60, card.offsetHeight || 86);
          const n = 22;
          for (let i = 0; i < n; i++) {
            const sp = document.createElement('i');
            sp.className = `fg-temper-ash ok${i % 3 === 0 ? ' bright' : ''}`;
            const fracX = (i + 0.5 + (Math.random() - 0.5) * 0.7) / n;
            const x0 = 8 + fracX * (cw - 16);
            const y0 = ch - 4 - Math.random() * (ch * 0.45);
            const dx = (Math.random() - 0.42) * 26;
            const dy = -(44 + Math.random() * 48);
            const delay = Math.round(((ch - y0) / ch) * 320 + Math.random() * 140);
            const sz = 2.6 + Math.random() * 3.4;
            sp.style.left = `${x0.toFixed(1)}px`;
            sp.style.top = `${y0.toFixed(1)}px`;
            sp.style.width = `${sz.toFixed(1)}px`;
            sp.style.height = `${(sz * (0.65 + Math.random() * 0.55)).toFixed(1)}px`;
            sp.style.setProperty('--dx', `${dx.toFixed(1)}px`);
            sp.style.setProperty('--dy', `${dy.toFixed(1)}px`);
            sp.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 260)}deg`);
            sp.style.animationDelay = `${delay}ms`;
            card.appendChild(sp);
            setTimeout(() => sp.isConnected && sp.remove(), 1480 + delay);
          }
        } else {
          // Неудача: тусклый осыпающийся пепел и угольки вниз
          const cw = Math.max(120, card.offsetWidth || 220);
          const ch = Math.max(60, card.offsetHeight || 86);
          const n = 10;
          for (let i = 0; i < n; i++) {
            const sp = document.createElement('i');
            sp.className = 'fg-temper-ash fail';
            const x0 = 14 + Math.random() * (cw - 28);
            const y0 = ch * 0.35 + Math.random() * (ch * 0.45);
            sp.style.left = `${x0.toFixed(1)}px`;
            sp.style.top = `${y0.toFixed(1)}px`;
            sp.style.setProperty('--dx', `${((Math.random() - 0.5) * 22).toFixed(1)}px`);
            sp.style.setProperty('--dy', `${(20 + Math.random() * 24).toFixed(1)}px`);
            sp.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 180)}deg`);
            sp.style.animationDelay = `${Math.round(Math.random() * 80)}ms`;
            card.appendChild(sp);
            setTimeout(() => sp.isConnected && sp.remove(), 760);
          }
        }
      }
    } else if (forgeFx.kind === 'hit') {
      const pulse = (el) => {
        if (!el || !el.animate) return;
        el.getAnimations().forEach(a => a.cancel());
        el.animate([
          { borderColor: '#e4ecf8', boxShadow: '0 0 16px rgba(196, 210, 232, 0.42), inset 0 0 12px rgba(196, 210, 232, 0.16)', transform: 'scale(0.985)' },
          { borderColor: 'rgba(154, 168, 192, 0.26)', boxShadow: 'none', transform: 'scale(1)' },
        ], { duration: 420, easing: 'ease-out' });
      };
      pulse(document.querySelector(`#tab-body .cp-forge-row[data-act="${forgeFx.act}"]`));
      if (forgeFx.itemPulse) pulse(document.querySelector('#tab-body .fg-wpn'));
    }
  }
}

// покупка спутника: карточка вспыхивает (веха — пурпуром), уровень подпрыгивает,
// «+N ур.» улетает вверх
function animateCompanionBuy(id, n, milestone) {
  const btn = document.querySelector(`#tab-body [data-act="comp"][data-id="${id}"]`);
  const card = btn && btn.closest('.card');
  if (!card) return;
  card.classList.remove('just-bought', 'milestone');
  requestAnimationFrame(() => {
    if (!card.isConnected) return;
    card.classList.add('just-bought');
    if (milestone) card.classList.add('milestone');
  });
  clearTimeout(card._buyT);
  card._buyT = setTimeout(() => card.classList.remove('just-bought', 'milestone'), 800);
  if (!reduceMotion) {
    const fl = document.createElement('span');
    fl.className = 'buy-float' + (milestone ? ' milestone' : '');
    fl.textContent = milestone ? `ВЕХА ×2 · +${n}` : `+${n} ур.`;
    card.appendChild(fl);
    const rm = () => { if (fl.isConnected) fl.remove(); };
    fl.addEventListener('animationend', rm, { once: true });
    setTimeout(rm, 1100);
  }
}

function buyCompanion(s, id, n, stopAtChoice = false) {
  const c = COMPANIONS.find(x => x.id === id);
  let bought = 0;
  while (bought < n) {
    const cost = companionCost(s, c, s.companions[id] || 0);
    if (s.gold < cost) break;
    s.gold -= cost;
    s.companions[id] = (s.companions[id] || 0) + 1;
    bought++;
    const lvl = s.companions[id];
    if (lvl % CONFIG.MILESTONE_EVERY === 0) {
      logLine(`${assets.companion(id, lvl).icon} ${c.name}: веха ×2 урона!`, 'loot');
    }
    // веха-выбор A/B: мир замирает; если уже открыт выбор другого порога, ставим в очередь s.compChoiceQueue
    if (MILESTONE_LEVELS.includes(lvl) && COMPANION_MILESTONES[id]) {
      const chosen = (s.companionChoices[id] = s.companionChoices[id] || {});
      if (!chosen[lvl]) {
        if (!s.compChoice) {
          s.compChoice = { compId: id, lvl, timer: CONFIG.COMP_CHOICE_SEC, sel: null };
          s.storyPause = true;
          if (stopAtChoice) break;
        } else if (!(s.compChoice.compId === id && s.compChoice.lvl === lvl)) {
          if (!Array.isArray(s.compChoiceQueue)) s.compChoiceQueue = [];
          if (!s.compChoiceQueue.some(q => q && q.compId === id && q.lvl === lvl)) {
            s.compChoiceQueue.push({ compId: id, lvl });
          }
          if (stopAtChoice) break;
        }
      }
    }
  }
  s.lifetime.compLvls = (s.lifetime.compLvls || 0) + bought; // деяние «Скидка палача»
  return bought;
}

// ---- оверлеи ----
// клик мимо модалки закрывает её; слушатель живёт, пока модалка открыта
// ({once:true} съедался первым же кликом по телу модалки — и окно переставало закрываться)
let outsideCloser = null;
function showModal(inner) {
  const ov = $('overlay');
  ov.classList.remove('hidden');
  ov.innerHTML = `<div class="modal">${inner}</div>`;
  ov.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', hideModal));
  if (outsideCloser) ov.removeEventListener('click', outsideCloser);
  outsideCloser = e => { if (e.target === ov) hideModal(); };
  ov.addEventListener('click', outsideCloser);
}
function hideModal() {
  const ov = $('overlay');
  if (outsideCloser) { ov.removeEventListener('click', outsideCloser); outsideCloser = null; }
  ov.dataset.kind = '';
  ov.classList.remove('ov-clear');
  ov.classList.add('hidden');
  ov.innerHTML = '';
}

let activeTree = 'blood';
let ttSwitchSeq = 0; // защита от гонки быстрых кликов по деревьям во время перехода
let ttSelectedId = null;
let ttSideTab = 'inspect'; // 'inspect' | 'summary'
let ttRespecArm = 0;

function ttTreeMeta(s, treeId) {
  const base = TALENT_TREES.find(t => t.id === treeId) || TALENT_TREES[0];
  if (treeId === 'path' && s.hero.classId && PATH_META[s.hero.classId]) {
    const pm = PATH_META[s.hero.classId];
    return { ...base, name: pm.name, fullName: `Класс: ${pm.name}`, icon: pm.icon, accent: pm.accent, theme: pm.theme, wings: pm.wings || [] };
  }
  return { ...base, fullName: base.name };
}

function ttAmp(s) {
  return patronAgg(s).talentAmp * deedsAgg(s).talentAmp;
}

// «рекомендуемый» узел: сначала доступная развилка / ключевой, затем начатый узел, затем самый ранний доступный
function ttRecommended(s, treeId) {
  if ((s.hero.talentPoints || 0) < 1) return null;
  const nodes = nodesForTree(treeId, s.hero.classId);
  const cands = nodes.filter(n => {
    const cur = (s.talentRanks && s.talentRanks[n.id]) || 0;
    return cur < n.ranks && !nodeSealedBy(s, n) && (cur > 0 || nodeAvailable(s, n));
  });
  if (!cands.length) return null;
  const prio = (n) => {
    const cur = (s.talentRanks && s.talentRanks[n.id]) || 0;
    if (n.keystone) return 0;
    if (n.choice) return 1;
    if (cur > 0 && !n.mastery) return 2;
    if (!n.mastery) return 3;
    return 4;
  };
  cands.sort((a, b) => prio(a) - prio(b) || a.row - b.row || a.col - b.col);
  return cands[0].id;
}

function ttDefaultSelection(s, treeId) {
  const nodes = nodesForTree(treeId, s.hero.classId);
  if (!nodes.length) return null;
  if (ttSelectedId && nodes.some(n => n.id === ttSelectedId)) return ttSelectedId;
  return ttRecommended(s, treeId) || nodes[0].id;
}

function ttKindLabel(node) {
  if (node.keystone) return 'Ключевой узел';
  if (node.choice) return 'Выбор 1 из 2';
  if (node.mastery) return 'Печать вершины';
  return 'Узел скрижали';
}

function ttTabsHtml(s) {
  let html = '';
  for (const t of TALENT_TREES) {
    const meta = ttTreeMeta(s, t.id);
    const active = t.id === activeTree;
    const lockedPath = t.id === 'path' && !s.hero.classId;
    const spent = spentInTree(s, t.id);
    const maxPts = maxPointsInTree(t.id, s.hero.classId);
    const badge = lockedPath ? 'ур.10' : `${spent}<span class="tt-cnt-max">/${maxPts}</span>`;
    const lblHtml = t.id === 'path' && s.hero.classId
      ? `<span class="tt-tab-lbl"><span class="tt-path-pfx">Класс · </span>${meta.name}</span>`
      : `<span class="tt-tab-lbl">${meta.name}</span>`;
    html += `<button type="button" role="tab" id="tt-tab-${t.id}" aria-selected="${active}" class="tt-tab${active ? ' active' : ''}${lockedPath ? ' path-locked' : ''}" data-tree="${t.id}" style="--tc:${meta.accent}">
      <span class="tt-tab-ic">${assets.talent(meta.icon)}</span>
      ${lblHtml}
      <span class="tt-cnt${spent > 0 ? ' has' : ''}">${badge}</span>
    </button>`;
  }
  return html;
}

function ttLinkInfo(s, pr, n, treeId) {
  const ranks = (s && s.talentRanks) || {};
  const pRank = (pr && ranks[pr.id]) || 0;
  const nRank = (n && ranks[n.id]) || 0;
  const sealed = !!(n && nodeSealedBy(s, n));
  const lit = pRank >= 1 && nRank >= 1 && !sealed;
  const ready = !lit && pRank >= 1 && n && nodeAvailable(s, n) && !sealed;
  const wingCls = n && n.wing ? ' wing-link' : '';
  if (sealed) return { cls: 'sealed' + wingCls, stroke: '' };
  if (!lit && !ready) return { cls: wingCls.trim(), stroke: '' };
  const pTone = pRank >= pr.ranks ? 't' : 's';
  const nTone = lit ? (nRank >= n.ranks ? 't' : 's') : 'd';
  if (lit && pTone === nTone) {
    return { cls: `lit lit-${pTone}${nTone}` + wingCls, stroke: '' };
  }
  return {
    cls: (lit ? 'lit' : 'ready') + wingCls,
    stroke: `url(#tg-${pTone}2${nTone}-${treeId})`,
  };
}

function ttGraphHtml(s) {
  const meta = ttTreeMeta(s, activeTree);
  if (activeTree === 'path' && !s.hero.classId) {
    const cards = CLASSES.map(c => {
      const pm = PATH_META[c.id] || {};
      return `<div class="tt-path-card" style="--tc:${pm.accent || '#a878ff'}">
        <div class="tpc-head">${assets.talent(pm.icon || 'crown')}<b>${c.name}</b><span>${c.tag}</span></div>
        <div class="tpc-desc">${pm.theme || c.passive}</div>
      </div>`;
    }).join('');
    return `<div class="tt-path-empty">
      <div class="tpe-sigil">${assets.talent('crown')}</div>
      <h3>Класс ещё не выбран</h3>
      <p>На <b>${CONFIG.CLASS_LEVEL} уровне</b> откроется выбор класса — здесь пробудится ваша личная ветка талантов с уникальными эволюциями и ключевым узлом.</p>
      <div class="tpe-grid">${cards}</div>
    </div>`;
  }

  const nodes = nodesForTree(activeTree, s.hero.classId);
  const byId = new Map(nodes.map(n => [n.id, n]));
  const cols = meta.cols || 7, rows = meta.rows || 8;
  const rec = ttRecommended(s, activeTree);
  const selId = ttDefaultSelection(s, activeTree);
  ttSelectedId = selId;
  const ranks = s.talentRanks || {};
  const cxPct = (c) => ((c + 0.5) / cols * 100).toFixed(3) + '%';

  // SVG-связи (плавные готические кривые Безье в системе cols*100 × rows*100)
  let pathsBg = '', pathsFg = '', exBridges = '', exBadges = '', wingLabels = '';
  const seenEx = new Set();
  for (const n of nodes) {
    const x2 = (n.col + 0.5) * 100;
    const y2 = (n.row - 0.5) * 100;
    const nRank = ranks[n.id] || 0;
    const nSealed = !!nodeSealedBy(s, n);
    const nAvail = nodeAvailable(s, n);
    for (const rid of n.req) {
      const pr = byId.get(rid);
      if (!pr) continue;
      const x1 = (pr.col + 0.5) * 100;
      const y1 = (pr.row - 0.5) * 100;
      const midY = (y1 + y2) / 2;
      const d = x1 === x2
        ? `M ${x1} ${y1} L ${x2 + 0.01} ${y2}`
        : `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
      const info = ttLinkInfo(s, pr, n, activeTree);
      const wingCls = n.wing ? ' wing-link' : '';
      const gradStyle = info.stroke ? ` style="stroke:${info.stroke}"` : '';
      pathsBg += `<path class="tg-link-bg${wingCls}" d="${d}" vector-effect="non-scaling-stroke"/>`;
      pathsFg += `<path class="tg-link ${info.cls}" data-from="${rid}" data-to="${n.id}" d="${d}"${gradStyle} vector-effect="non-scaling-stroke"/>`;
    }
    if (n.exclusiveGroup && !seenEx.has(n.exclusiveGroup)) {
      seenEx.add(n.exclusiveGroup);
      const pair = (EXCLUSIVE_GROUPS.get(n.exclusiveGroup) || []).filter(p => byId.has(p.id));
      if (pair.length === 2) {
        const [a, b] = pair;
        if (Math.abs(a.col - b.col) <= 3) {
          const picked = (ranks[a.id] || 0) > 0 || (ranks[b.id] || 0) > 0;
          const midCol = (a.col + b.col) / 2;
          const midRow = (a.row + b.row) / 2;
          exBadges += `<span class="tg-ex-pill${picked ? ' picked' : ''}" style="left:${cxPct(midCol)};top:calc(${midRow - 0.5} * var(--rh))">1 из 2</span>`;
        }
      }
    }
  }

  // Подписи боковых крыльев специализации (col 0 и col 6)
  for (const w of meta.wings || []) {
    const sealedWing = nodes.some(n => n.wing && n.wing !== w.name && (ranks[n.id] || 0) > 0);
    const activeWing = !sealedWing && nodes.some(n => n.wing === w.name && (ranks[n.id] || 0) > 0);
    wingLabels += `<span class="tg-wing-lbl${activeWing ? ' on' : sealedWing ? ' sealed' : ''}${w.col === 0 ? ' left' : ' right'}" data-wing="${w.name}" style="left:${cxPct(w.col)};top:calc(${w.row - 0.5} * var(--rh))">${w.name}</span>`;
  }

  // Левая шкала порогов по рядам (уровень героя + вложено очков в ветку выше ряда) + горизонтальные барьеры тиров
  const rowMeta = new Map();
  for (const n of nodes) {
    const prev = rowMeta.get(n.row);
    if (!prev || n.reqLevel < prev.lvl) rowMeta.set(n.row, { lvl: n.reqLevel, reqSpent: n.reqSpent || 0 });
  }
  let gutter = '', tierLines = '';
  for (const [row, info] of rowMeta) {
    const lvlOk = s.hero.level >= info.lvl;
    const before = info.reqSpent > 0 ? spentInTreeBeforeRow(s, activeTree, row) : 0;
    const ptsOk = before >= info.reqSpent;
    const ptsTag = info.reqSpent > 0
      ? `<i class="tg-tier-pts${ptsOk ? ' on' : ''}">${Math.min(before, info.reqSpent)}/${info.reqSpent}</i>`
      : '';
    gutter += `<span class="tg-lvl${lvlOk && ptsOk ? ' on' : ''}" data-row="${row}" style="top:calc(${row - 0.5} * var(--rh))"><b class="tg-tier-lvl${lvlOk ? ' on' : ''}">ур.${info.lvl}</b>${ptsTag}</span>`;
    if (info.reqSpent > 0) {
      const open = lvlOk && ptsOk;
      const isLast = row === rows;
      const offsetPx = isLast ? -6 : 0;
      tierLines += `<div class="tg-tier-line${open ? ' open' : ''}" data-row="${row}" style="top:calc(${row - 1} * var(--rh) + ${offsetPx}px)" aria-hidden="true"></div>`;
    }
  }

  // Плитки узлов (+ неклиппируемый контейнер .tg-fx для богатых эффектов прокачки)
  const ksFrameUrl = spriteUrl('hud', 'talent_keystone_frame') || 'assets/img/hud/talent_keystone_frame.png';
  const goldIc = assets.hud('gold').icon;
  let tiles = '';
  for (const n of nodes) {
    const rank = ranks[n.id] || 0;
    const st = nodeStatus(s, n);
    const isSel = selId === n.id;
    const isRec = rec === n.id;
    let pips = '';
    if (n.ranks > 1 && n.ranks <= 5) {
      for (let i = 0; i < n.ranks; i++) pips += `<i class="${i < rank ? 'on' : ''}"></i>`;
    }
    const shortTag = n.keystone ? `<span class="tg-crown" aria-hidden="true"><img class="tg-ks-orn" src="${ksFrameUrl}" alt=""></span>`
      : n.choice ? '<span class="tg-ch-mark" aria-hidden="true"></span>'
      : n.mastery ? `<span class="tg-apex-aura" aria-hidden="true"></span><span class="tg-m-ring" aria-hidden="true"></span><span class="tg-apex-crown" aria-hidden="true"><img class="tg-apex-orn" src="${ksFrameUrl}" alt=""></span>` : '';
    let rfTipHtml = '';
    if (rank > 0) {
      const rf = canRefundTalentRank(s, n.id);
      rfTipHtml = rf.blockedBy
        ? `<span class="tg-rf-tip blk" aria-hidden="true"><span class="tgrf-k">${rf.reason}</span></span>`
        : `<span class="tg-rf-tip${rf.cantAfford ? ' poor' : ''}" aria-hidden="true"><span class="tgrf-k">ПКМ · откат −1</span><span class="tgrf-v">${goldIc} <b>${fmt(rf.cost)}</b></span></span>`;
    }
    const metaHtml = (n.mastery || pips)
      ? `<span class="tg-meta">${n.mastery ? '<span class="tg-apex-lbl">ВЕРШИНА</span>' : ''}${pips ? `<span class="tg-pips">${pips}</span>` : ''}</span>`
      : '';
    tiles += `<button type="button" class="tg-node kind-${n.kind}${n.wing ? ' is-wing' : ''} ${st}${isRec ? ' rec' : ''}${isSel ? ' sel' : ''}" data-tid="${n.id}" data-row="${n.row}" style="left:${cxPct(n.col)};top:calc(${n.row - 0.5} * var(--rh))" aria-label="${n.name}, ранг ${rank} из ${n.ranks}">
      ${rfTipHtml}
      <span class="tg-fx" aria-hidden="true"></span>
      <span class="tg-frame">
        ${shortTag}
        <span class="tg-ico">${assets.talent(n.icon)}</span>
      </span>
      ${metaHtml}
    </button>`;
  }

  return `<div class="tt-stage-top">
      <div class="tt-theme">${meta.theme}</div>
      <div class="tg-legend">
        <span><i class="lg avail"></i>доступно</span>
        <span><i class="lg choice"></i>1 из 2</span>
        <span><i class="lg key"></i>ключевой</span>
        <span><i class="lg maxed"></i>максимум</span>
      </div>
    </div>
    <div class="tg-scroll">
      <div class="tg-canvas" style="--rows:${rows};--cols:${cols}">
        <div class="tg-gut">${gutter}</div>
        <div class="tg-board">
          ${tierLines}
          <svg class="tg-links" viewBox="0 0 ${cols * 100} ${rows * 100}" preserveAspectRatio="none">
            <defs>
              <linearGradient id="tg-s2t-${activeTree}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#8b98ae"/>
                <stop offset="100%" stop-color="${meta.accent}"/>
              </linearGradient>
              <linearGradient id="tg-t2s-${activeTree}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${meta.accent}"/>
                <stop offset="100%" stop-color="#8b98ae"/>
              </linearGradient>
              <linearGradient id="tg-t2d-${activeTree}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${meta.accent}"/>
                <stop offset="100%" stop-color="#454e61"/>
              </linearGradient>
              <linearGradient id="tg-s2d-${activeTree}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#8b98ae"/>
                <stop offset="100%" stop-color="#454e61"/>
              </linearGradient>
            </defs>
            <g class="tg-layer-bg">${pathsBg}</g>
            <g class="tg-layer-ex">${exBridges}</g>
            <g class="tg-layer-fg">${pathsFg}</g>
            <g class="tg-layer-surge"></g>
          </svg>
          ${wingLabels}
          ${exBadges}
          ${tiles}
        </div>
      </div>
    </div>`;
}

function ttInspectorHtml(s, nodeId) {
  if (ttSideTab === 'summary') return ttSummaryHtml(s);
  const node = TALENT_BY_ID.get(nodeId) || TALENT_BY_ID.get(ttDefaultSelection(s, activeTree));
  if (!node) {
    return `<div class="tti-empty">
      <div class="tti-empty-ic">${assets.talent('crown')}</div>
      <p>Выберите ветку или узел скрижали, чтобы увидеть его силу и требования.</p>
    </div>`;
  }
  const amp = ttAmp(s);
  const rank = (s.talentRanks && s.talentRanks[node.id]) || 0;
  const st = nodeStatus(s, node);
  const sealedBy = nodeSealedBy(s, node);
  const free = s.hero.talentPoints || 0;
  const left = Math.max(0, node.ranks - rank);
  const canBuy = (rank > 0 || nodeAvailable(s, node)) && left > 0 && !sealedBy && free >= 1;
  const batchAmt = Math.min(left, free, node.ranks >= 10 ? 5 : left);
  const meta = ttTreeMeta(s, node.tree);

  // Превью эффектов (текущих и за ранг)
  const perLines = node.effects.map(e => `<li>${effectText(e, amp)}</li>`).join('');
  const curLines = rank > 0 && node.ranks > 1
    ? node.effects.map(e => `<li>${effectText(e, amp * rank)}</li>`).join('')
    : '';

  // Информация о взаимоисключающей развилке или боковом крыле
  let exBox = '';
  if (sealedBy) {
    exBox = `<div class="tti-warn sealed">Запечатано выбором <b>${sealedBy.wing ? sealedBy.name : `«${sealedBy.name}»`}</b>. Откатите или сбросьте таланты, чтобы сменить ветвление.</div>`;
  } else if (node.wing) {
    const otherWing = (meta.wings || []).find(w => w.name !== node.wing);
    if (otherWing) {
      exBox = `<div class="tti-warn">Боковое крыло (1 из 2): вложив очко сюда, вы запечатаете крыло <b>«${otherWing.name}»</b>.</div>`;
    }
  } else if (node.exclusiveGroup) {
    const peers = (EXCLUSIVE_GROUPS.get(node.exclusiveGroup) || []).filter(p => p.id !== node.id);
    const peerName = peers[0] ? peers[0].name : '';
    if (peerName) {
      exBox = `<div class="tti-warn">Выбор 1 из 2: вложив очко сюда, вы запечатаете <b>«${peerName}»</b>.</div>`;
    }
  }

  // Строка требований / статуса
  const spentBefore = node.reqSpent > 0 ? spentInTreeBeforeRow(s, node.tree, node.row) : 0;
  const ptsMet = spentBefore >= (node.reqSpent || 0);
  let statusHtml = '';
  if (st === 'maxed') statusHtml = `<div class="tti-status ok">Узел полностью пробуждён</div>`;
  else if (sealedBy) statusHtml = `<div class="tti-status bad">Запечатано другим выбором</div>`;
  else if (canBuy) statusHtml = `<div class="tti-status ok">Можно вложить очко (свободно: ${free})</div>`;
  else if (!ptsMet) {
    const pPct = Math.min(100, Math.round((spentBefore / node.reqSpent) * 100));
    statusHtml = `<div class="tti-status bad">Нужно вложить <b>${node.reqSpent} очк.</b> в ветку выше ряда (сейчас ${spentBefore}/${node.reqSpent})<span class="tti-reqbar"><i style="width:${pPct}%"></i></span></div>`;
  } else if (!reqSatisfied(s, node)) {
    const names = node.req.map(id => (TALENT_BY_ID.get(id) || {}).name || id);
    const joiner = node.reqMode === 'any' ? ' или ' : ' и ';
    statusHtml = `<div class="tti-status bad">Требуется${node.reqMode === 'any' && names.length > 1 ? ' любой из' : ''}: <b>${names.join(joiner)}</b></div>`;
  } else if (s.hero.level < node.reqLevel) {
    statusHtml = `<div class="tti-status bad">Нужен <b>${node.reqLevel} уровень</b> героя (сейчас ${s.hero.level})</div>`;
  } else {
    statusHtml = `<div class="tti-status wait">Нет свободных очков талантов</div>`;
  }

  const pct = Math.round((rank / Math.max(1, node.ranks)) * 100);
  const buyLabel = node.choice ? 'Выбрать путь (1 очко)' : node.mastery ? 'Пробудить вершину (1 очко)' : node.keystone ? 'Пробудить (1 очко)' : 'Вложить +1';

  return `<div class="tti-card kind-${node.kind}" style="--tc:${meta.accent}">
    <div class="tti-head">
      <div class="tti-medallion">${assets.talent(node.icon)}</div>
      <div class="tti-titles">
        <div class="tti-badges">
          <span class="tti-kind">${ttKindLabel(node)}</span>
          ${node.wing ? `<span class="tti-wing">${node.wing}</span>` : ''}
          <span class="tti-lvl${s.hero.level >= node.reqLevel ? ' ok' : ''}">ур.${node.reqLevel}</span>
          ${node.reqSpent > 0 ? `<span class="tti-lvl${ptsMet ? ' ok' : ''}">${node.reqSpent} очк.</span>` : ''}
        </div>
        <h3 class="tti-name">${node.name}</h3>
      </div>
    </div>
    ${node.flavor ? `<p class="tti-flavor">«${node.flavor}»</p>` : ''}
    <div class="tti-rkrow">
      <span>Ранг <b>${rank} / ${node.ranks}</b></span>
      <span class="tti-rkbar"><i style="width:${pct}%"></i></span>
    </div>
    <div class="tti-sec">
      <div class="tti-sec-h">${node.ranks === 1 ? 'Эффект' : 'За каждый ранг'}</div>
      <ul class="tti-list">${perLines}</ul>
    </div>
    ${curLines ? `<div class="tti-sec cur"><div class="tti-sec-h">Сейчас даёт (${rank} р.)</div><ul class="tti-list">${curLines}</ul></div>` : ''}
    ${exBox}
    ${statusHtml}
    <div class="tti-acts">
      <button type="button" class="btn tti-buy${canBuy ? ' gold' : ''}" data-tt-buy="${node.id}" data-cnt="1" ${canBuy ? '' : 'disabled'}>${buyLabel}</button>
      ${canBuy && batchAmt > 1 ? `<button type="button" class="btn tti-buy-multi" data-tt-buy="${node.id}" data-cnt="${batchAmt}">+${batchAmt}</button>` : ''}
    </div>
    <div class="tti-hint">ЛКМ: +1 · Shift+ЛКМ: до макс. · ПКМ: откат −1 за золото</div>
  </div>`;
}

function ttSummaryHtml(s) {
  const amp = ttAmp(s);
  const sum = talentSummary(s, amp);
  const spent = Object.values(s.talentRanks || {}).reduce((a, b) => a + b, 0);
  if (spent === 0) {
    return `<div class="tti-empty">
      <div class="tti-empty-ic">${assets.talent('book')}</div>
      <p>Вы ещё не вложили ни одного очка талантов в этой жизни.</p>
    </div>`;
  }
  const cats = [
    ['mech', 'Механики и ключевые узлы'],
    ['dmg',  'Урон и криты'],
    ['def',  'Защита и живучесть'],
    ['util', 'Чары, отряд и добыча'],
    ['cls',  'Силы класса'],
  ];
  let blocks = '';
  if (amp > 1.001) {
    blocks += `<div class="tts-amp">Усиление талантов: <b>×${amp.toFixed(2)}</b> (Печать / Деяния)</div>`;
  }
  for (const [cat, title] of cats) {
    const arr = sum.groups[cat];
    if (!arr || !arr.length) continue;
    const rows = arr.map(item => cat === 'mech'
      ? `<div class="tts-mech"><b>${item.label}</b><span>${item.text}</span></div>`
      : `<div class="tts-row"><span>${item.text}</span></div>`
    ).join('');
    blocks += `<div class="tts-sec"><div class="tts-sec-h">${title}</div>${rows}</div>`;
  }
  return `<div class="tts-wrap">${blocks}</div>`;
}

function showTalentsOverlay(s) {
  const ov = $('overlay');
  if (outsideCloser) { ov.removeEventListener('click', outsideCloser); outsideCloser = null; }
  ov.dataset.kind = 'talents';
  if (!TALENT_TREES.some(t => t.id === activeTree)) activeTree = 'blood';
  ttRespecArm = 0;

  const spent = Object.values(s.talentRanks || {}).reduce((a, b) => a + b, 0);
  const free = s.hero.talentPoints || 0;
  const amp = ttAmp(s);
  const meta = ttTreeMeta(s, activeTree);
  ttSelectedId = ttDefaultSelection(s, activeTree);

  ov.classList.remove('hidden');
  ov.innerHTML = `<div class="modal modal-wide tt-modal" style="--tc:${meta.accent}">
    <div class="mm-head tt-head">
      <button type="button" class="mm-x" data-modal-close title="Закрыть" aria-label="Закрыть">×</button>
      <div class="mm-title-row"><i class="mm-orn" aria-hidden="true"></i><h2>Скрижаль талантов</h2><i class="mm-orn r" aria-hidden="true"></i></div>
      <div class="tt-bar">
        <span class="tt-pill pts${free > 0 ? ' has' : ''}">Очков: <b id="tt-free">${free}</b></span>
        <span class="tt-pill">Вложено: <b id="tt-spent">${spent}</b></span>
        ${amp > 1.001 ? `<span class="tt-pill amp" title="Печать Иллида и Деяния усиливают числовые таланты">Сила: <b>×${amp.toFixed(2)}</b></span>` : ''}
        <button type="button" class="tt-respec" id="tt-respec" ${spent > 0 ? '' : 'disabled'}>Сбросить</button>
      </div>
    </div>
    <div class="tt-tabs" role="tablist" aria-label="Ветки талантов">${ttTabsHtml(s)}</div>
    <div class="tt-shell">
      <div class="tt-stage" id="tt-content" role="tabpanel" aria-labelledby="tt-tab-${activeTree}">${ttGraphHtml(s)}</div>
      <aside class="tt-side" aria-label="Инспектор талантов">
        <div class="tt-side-tabs">
          <button type="button" class="tt-stab${ttSideTab === 'inspect' ? ' active' : ''}" data-side="inspect">Инспектор</button>
          <button type="button" class="tt-stab${ttSideTab === 'summary' ? ' active' : ''}" data-side="summary">Бонусы билда</button>
        </div>
        <div class="tt-side-body" id="tt-side-body">${ttInspectorHtml(s, ttSelectedId)}</div>
      </aside>
    </div>
  </div>`;

  outsideCloser = e => { if (!e.target.closest || !e.target.closest('.tt-modal')) hideModal(); };
  ov.addEventListener('click', outsideCloser);
  ov.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', () => hideModal()));

  const modal = ov.querySelector('.tt-modal');
  const tablist = ov.querySelector('.tt-tabs');
  const content = ov.querySelector('#tt-content');
  const sideBody = ov.querySelector('#tt-side-body');
  const respecBtn = ov.querySelector('#tt-respec');

  // Переключение вкладок веток + клавиатура (ArrowLeft / ArrowRight / Home / End)
  const bindTabClick = () => {
    tablist.querySelectorAll('[data-tree]').forEach(b => {
      b.addEventListener('click', () => {
        switchTalentTree(s, b.dataset.tree);
        b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
    });
  };
  bindTabClick();
  tablist.addEventListener('keydown', e => {
    const tabs = [...tablist.querySelectorAll('[role="tab"]')];
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next >= 0) {
      e.preventDefault();
      tabs[next].focus();
      switchTalentTree(s, tabs[next].dataset.tree);
    }
  });

  // Полное окно подтверждения сброса талантов с ценой в золоте (адаптируется под зону)
  const closeRespecConfirm = () => {
    const dlg = modal.querySelector('.tt-confirm-bg');
    if (dlg) dlg.remove();
  };
  const openRespecConfirm = () => {
    const curSpent = Object.values(s.talentRanks || {}).reduce((a, b) => a + b, 0);
    if (curSpent <= 0) return;
    closeRespecConfirm();
    const cost = respecCost(s);
    const have = s.gold || 0;
    const canPay = have >= cost;
    const z = respecZone(s);
    const goldIc = assets.hud('gold').icon;
    const wrap = document.createElement('div');
    wrap.className = 'tt-confirm-bg';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Подтверждение сброса талантов');
    wrap.innerHTML = `<div class="tt-confirm">
      <div class="tt-cf-head">
        <h3>Сброс Скрижали</h3>
        <button type="button" class="tt-cf-x" aria-label="Закрыть">×</button>
      </div>
      <p class="tt-cf-desc">Вернёт все вложенные очки (<b>${curSpent}</b>) в запас и распечатает развилки «1 из 2».</p>
      <div class="tt-cf-cost${canPay ? '' : ' poor'}">
        <div class="tt-cf-row">
          <span>Стоимость</span>
          <b class="tt-cf-val">${goldIc} ${fmt(cost)}</b>
        </div>
        <div class="tt-cf-row sub">
          <span>В кошельке</span>
          <b>${fmt(have)}</b>
        </div>
        <div class="tt-cf-note">Зависит от максимальной зоны (${z}) и вложенных очков.</div>
      </div>
      ${canPay ? '' : '<div class="tt-cf-warn">Недостаточно золота. Отдельные узлы можно откатить по ПКМ.</div>'}
      <div class="tt-cf-acts">
        <button type="button" class="btn tt-cf-cancel">Отмена</button>
        <button type="button" class="btn ${canPay ? 'gold ' : ''}tt-cf-ok" ${canPay ? '' : 'disabled'}>Сбросить за ${fmt(cost)}</button>
      </div>
    </div>`;
    modal.appendChild(wrap);
    wrap.addEventListener('click', e => {
      if (e.target === wrap || e.target.closest('.tt-cf-x') || e.target.closest('.tt-cf-cancel')) {
        closeRespecConfirm();
      }
    });
    const okBtn = wrap.querySelector('.tt-cf-ok');
    if (okBtn) {
      okBtn.addEventListener('click', () => {
        const refunded = respecTalents(s, { chargeGold: true });
        if (refunded <= 0) { closeRespecConfirm(); return; }
        closeRespecConfirm();
        const mxHp = heroMaxHp(s);
        if (s.hero.hp > mxHp) s.hero.hp = mxHp;
        const mxMp = manaMax(s);
        if ((s.hero.mana || 0) > mxMp) s.hero.mana = mxMp;
        audioEvent && audioEvent(null, { t: 'talentRespec' });
        logLine(`Скрижаль очищена за ${fmt(cost)} золота: возвращено ${refunded} очков талантов.`, 'lvl');
        refreshTalentsOverlay(s, true);
        const boardEl = ov.querySelector('.tg-board');
        if (boardEl && !reduceMotion) {
          restartClass(boardEl, 'respec-sweep');
          setTimeout(() => boardEl.isConnected && boardEl.classList.remove('respec-sweep'), 650);
        }
        const freeEl = ov.querySelector('#tt-free');
        if (freeEl) restartClass(freeEl, 'tp-pop');
        renderDynamic(s);
      });
    }
  };
  respecBtn.addEventListener('click', openRespecConfirm);

  // Переключение вкладок боковой панели (Инспектор / Бонусы билда)
  ov.querySelectorAll('[data-side]').forEach(btn => {
    btn.addEventListener('click', () => {
      ttSideTab = btn.dataset.side;
      ov.querySelectorAll('[data-side]').forEach(x => x.classList.toggle('active', x.dataset.side === ttSideTab));
      sideBody.innerHTML = ttInspectorHtml(s, ttSelectedId);
    });
  });

  // Общая покупка узла (и с графа, и из Инспектора) + отслеживание вновь открытых потомков
  const doBuy = (nodeId, count = 1) => {
    const node = TALENT_BY_ID.get(nodeId);
    if (!node) return false;
    const treeNodes = nodesForTree(activeTree, s.hero.classId);
    const prevRank = (s.talentRanks && s.talentRanks[nodeId]) || 0;
    const prevAvail = new Set(treeNodes.filter(n => n.id !== nodeId && nodeAvailable(s, n)).map(n => n.id));
    const bought = buyTalentRank(s, nodeId, count);
    if (!bought) return false;
    const newRank = (s.talentRanks && s.talentRanks[nodeId]) || 0;
    const newlyUnlocked = treeNodes
      .filter(n => n.id !== nodeId && !prevAvail.has(n.id) && nodeAvailable(s, n))
      .map(n => n.id);
    ttSelectedId = nodeId;
    refreshTalentsOverlay(s, false);
    const btnEl = ov.querySelector(`.tg-node[data-tid="${nodeId}"]`);
    if (btnEl) ttBuyFx(btnEl, node, bought, prevRank, newRank, newlyUnlocked);
    const freeEl = ov.querySelector('#tt-free');
    if (freeEl) restartClass(freeEl, 'tp-pop');
    const barEl = ov.querySelector('.tti-rkbar');
    if (barEl && !reduceMotion) restartClass(barEl, 'bar-sheen');
    renderDynamic(s);
    return true;
  };

  // Клик по узлу графа: на десктопе — сразу вложить (+1 или Shift = макс), на тачскрине — 1-й тап выбирает, 2-й вкладывает
  const isTouch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  content.addEventListener('click', e => {
    const b = e.target.closest('.tg-node');
    if (!b) return;
    const id = b.dataset.tid;
    const wasSelected = ttSelectedId === id;
    ttSelectedId = id;
    ttSideTab = 'inspect';
    ov.querySelectorAll('[data-side]').forEach(x => x.classList.toggle('active', x.dataset.side === 'inspect'));
    const node = TALENT_BY_ID.get(id);
    if (!node) return;
    if (isTouch && !wasSelected) {
      ov.querySelectorAll('.tg-node.sel').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
      sideBody.innerHTML = ttInspectorHtml(s, id);
      return;
    }
    const want = e.shiftKey ? node.ranks : 1;
    if (!doBuy(id, want)) {
      ov.querySelectorAll('.tg-node.sel').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
      sideBody.innerHTML = ttInspectorHtml(s, id);
    }
  });

  // Откат 1 ранга узла за золото (ПКМ по узлу или кнопка в Инспекторе)
  const doRefund = (nodeId) => {
    const node = TALENT_BY_ID.get(nodeId);
    if (!node) return false;
    const res = refundTalentRank(s, nodeId, { chargeGold: true });
    ttSelectedId = nodeId;
    if (!res.ok) {
      const btnEl = ov.querySelector(`.tg-node[data-tid="${nodeId}"]`);
      if (btnEl && res.reason) {
        const fx = btnEl.querySelector('.tg-fx');
        if (fx) {
          const fl = document.createElement('span');
          fl.className = 'tg-float err';
          fl.textContent = res.cantAfford ? `Нужно ${fmt(res.cost)} зол.` : res.reason;
          fx.appendChild(fl);
          setTimeout(() => fl.isConnected && fl.remove(), 1100);
        }
      }
      if (ttSideTab === 'inspect') sideBody.innerHTML = ttInspectorHtml(s, nodeId);
      return false;
    }
    const mxHp = heroMaxHp(s);
    if (s.hero.hp > mxHp) s.hero.hp = mxHp;
    const mxMp = manaMax(s);
    if ((s.hero.mana || 0) > mxMp) s.hero.mana = mxMp;
    audioEvent && audioEvent(null, { t: 'talentRespec' });
    logLine(`Откат таланта «${node.name}» (−1 ранг) за ${fmt(res.cost)} золота.`, 'lvl');
    refreshTalentsOverlay(s, false);
    const btnEl = ov.querySelector(`.tg-node[data-tid="${nodeId}"]`);
    if (btnEl) {
      const fx = btnEl.querySelector('.tg-fx');
      if (fx) {
        const fl = document.createElement('span');
        fl.className = 'tg-float ref';
        fl.textContent = `−1 · ${fmt(res.cost)} зол.`;
        fx.appendChild(fl);
        setTimeout(() => fl.isConnected && fl.remove(), 950);
      }
    }
    const freeEl = ov.querySelector('#tt-free');
    if (freeEl) restartClass(freeEl, 'tp-pop');
    renderDynamic(s);
    return true;
  };

  // ПКМ по узлу графа: откатить 1 ранг за золото
  content.addEventListener('contextmenu', e => {
    const b = e.target.closest('.tg-node');
    if (!b) return;
    e.preventDefault();
    const id = b.dataset.tid;
    if ((s.talentRanks && s.talentRanks[id]) > 0) {
      doRefund(id);
    } else {
      ttSelectedId = id;
      ttSideTab = 'inspect';
      ov.querySelectorAll('[data-side]').forEach(x => x.classList.toggle('active', x.dataset.side === 'inspect'));
      ov.querySelectorAll('.tg-node.sel').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
      sideBody.innerHTML = ttInspectorHtml(s, id);
    }
  });

  // Плавная инерционная прокрутка колёсиком по Скрижали (не зависит от герцовки, спит в покое)
  let wheelRaf = 0, wheelTarget = 0, wheelEl = null, wheelLastT = 0;
  content.addEventListener('wheel', e => {
    if (reduceMotion || e.ctrlKey) return;
    const sc = e.target.closest && e.target.closest('.tg-scroll');
    if (!sc) return;
    const maxScroll = sc.scrollHeight - sc.clientHeight;
    if (maxScroll <= 0) return;
    e.preventDefault();
    const mult = e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? sc.clientHeight * 0.85 : 1;
    const delta = e.deltaY * mult;
    if (wheelEl !== sc || !wheelRaf) {
      wheelEl = sc;
      wheelTarget = sc.scrollTop;
    }
    wheelTarget = Math.max(0, Math.min(maxScroll, wheelTarget + delta));
    if (!wheelRaf) {
      wheelLastT = performance.now();
      const step = (now) => {
        if (!wheelEl || !wheelEl.isConnected) { wheelRaf = 0; wheelEl = null; return; }
        const dt = Math.min(0.05, Math.max(0.001, (now - wheelLastT) / 1000));
        wheelLastT = now;
        const diff = wheelTarget - wheelEl.scrollTop;
        if (Math.abs(diff) < 0.6) {
          wheelEl.scrollTop = wheelTarget;
          wheelRaf = 0;
          return;
        }
        wheelEl.scrollTop += diff * (1 - Math.exp(-dt * 14));
        wheelRaf = requestAnimationFrame(step);
      };
      wheelRaf = requestAnimationFrame(step);
    }
  }, { passive: false });

  // Кнопки покупки внутри бокового Инспектора
  sideBody.addEventListener('click', e => {
    const b = e.target.closest('[data-tt-buy]');
    if (!b) return;
    doBuy(b.dataset.ttBuy, +(b.dataset.cnt || 1));
  });

  // Наведение/фокус: живое превью в Инспекторе + подсветка пути предков на графе
  const onEnter = e => {
    const b = e.target.closest && e.target.closest('.tg-node');
    if (!b) return;
    const id = b.dataset.tid;
    ttHighlightPath(s, true, id);
    if (ttSideTab === 'inspect') sideBody.innerHTML = ttInspectorHtml(s, id);
  };
  const onLeave = e => {
    const b = e.target.closest && e.target.closest('.tg-node');
    if (!b) return;
    if (e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.tg-node') === b) return;
    ttHighlightPath(s, false);
    if (ttSideTab === 'inspect') sideBody.innerHTML = ttInspectorHtml(s, ttSelectedId);
  };
  content.addEventListener('mouseover', onEnter);
  content.addEventListener('mouseout', onLeave);
  content.addEventListener('focusin', onEnter);
  content.addEventListener('focusout', onLeave);

  // Escape закрывает сначала диалог подтверждения сброса, если он открыт
  modal.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal.querySelector('.tt-confirm-bg')) {
      e.stopPropagation();
      closeRespecConfirm();
    }
  });
}

// плавная смена древа: контент уезжает по направлению движения, новое въезжает с другой стороны
function switchTalentTree(s, treeId) {
  if (treeId === activeTree) return;
  const ov = $('overlay');
  const order = TALENT_TREES.map(t => t.id);
  const dir = order.indexOf(treeId) > order.indexOf(activeTree) ? 'fwd' : 'back';
  activeTree = treeId;
  ttSelectedId = ttDefaultSelection(s, treeId);
  const meta = ttTreeMeta(s, treeId);
  const modal = ov.querySelector('.tt-modal');
  if (modal) modal.style.setProperty('--tc', meta.accent);
  ov.querySelectorAll('[data-tree]').forEach(b => {
    const on = b.dataset.tree === treeId;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  const content = ov.querySelector('#tt-content');
  const sideBody = ov.querySelector('#tt-side-body');
  if (!content) return;
  content.setAttribute('aria-labelledby', `tt-tab-${treeId}`);
  const updateBody = () => {
    content.innerHTML = ttGraphHtml(s);
    if (sideBody) sideBody.innerHTML = ttInspectorHtml(s, ttSelectedId);
  };
  if (reduceMotion) { updateBody(); return; }
  const seq = ++ttSwitchSeq;
  content.classList.remove('tt-out-fwd', 'tt-out-back', 'tt-in-fwd', 'tt-in-back');
  void content.offsetWidth;
  content.classList.add(dir === 'fwd' ? 'tt-out-fwd' : 'tt-out-back');
  setTimeout(() => {
    if (seq !== ttSwitchSeq || !content.isConnected) return;
    updateBody();
    content.classList.remove('tt-out-fwd', 'tt-out-back');
    content.classList.add(dir === 'fwd' ? 'tt-in-fwd' : 'tt-in-back');
  }, 140);
}

// обновить открытую скрижаль на месте: узлы, связи, пульсы, счётчики, инспектор
function refreshTalentsOverlay(s, fullGraph = false) {
  const ov = $('overlay');
  if (ov.dataset.kind !== 'talents') return;
  const spent = Object.values(s.talentRanks || {}).reduce((a, b) => a + b, 0);
  const free = s.hero.talentPoints || 0;
  const freeEl = ov.querySelector('#tt-free');
  const spentEl = ov.querySelector('#tt-spent');
  const ptsPill = freeEl && freeEl.closest('.tt-pill');
  const respecBtn = ov.querySelector('#tt-respec');
  if (freeEl) freeEl.textContent = free;
  if (spentEl) spentEl.textContent = spent;
  if (ptsPill) ptsPill.classList.toggle('has', free > 0);
  if (respecBtn) respecBtn.disabled = spent <= 0;

  // Обновляем счётчики вкладок
  ov.querySelectorAll('[data-tree]').forEach(b => {
    const tid = b.dataset.tree;
    const cnt = b.querySelector('.tt-cnt');
    if (!cnt) return;
    if (tid === 'path' && !s.hero.classId) {
      cnt.textContent = 'ур.10';
      cnt.classList.remove('has');
    } else {
      const sp = spentInTree(s, tid);
      cnt.innerHTML = `${sp}<span class="tt-cnt-max">/${maxPointsInTree(tid, s.hero.classId)}</span>`;
      cnt.classList.toggle('has', sp > 0);
    }
  });

  const content = ov.querySelector('#tt-content');
  if (fullGraph && content) {
    const sc = content.querySelector('.tg-scroll');
    const prevTop = sc ? sc.scrollTop : 0;
    content.innerHTML = ttGraphHtml(s);
    const sc2 = content.querySelector('.tg-scroll');
    if (sc2) sc2.scrollTop = prevTop;
  } else if (ov.querySelector('.tg-board')) {
    const nodes = nodesForTree(activeTree, s.hero.classId);
    const rec = ttRecommended(s, activeTree);
    const ranks = s.talentRanks || {};
    const goldIc = assets.hud('gold').icon;
    for (const n of nodes) {
      const btn = ov.querySelector(`.tg-node[data-tid="${n.id}"]`);
      if (!btn) continue;
      const rank = ranks[n.id] || 0;
      const st = nodeStatus(s, n);
      btn.className = `tg-node kind-${n.kind}${n.wing ? ' is-wing' : ''} ${st}${rec === n.id ? ' rec' : ''}${ttSelectedId === n.id ? ' sel' : ''}`;
      btn.setAttribute('aria-label', `${n.name}, ранг ${rank} из ${n.ranks}`);
      btn.querySelectorAll('.tg-pips i').forEach((p, i) => p.classList.toggle('on', i < rank));
      const oldTip = btn.querySelector('.tg-rf-tip');
      if (rank > 0) {
        const rf = canRefundTalentRank(s, n.id);
        const tipHtml = rf.blockedBy
          ? `<span class="tgrf-k">${rf.reason}</span>`
          : `<span class="tgrf-k">ПКМ · откат −1</span><span class="tgrf-v">${goldIc} <b>${fmt(rf.cost)}</b></span>`;
        const tipEl = oldTip || document.createElement('span');
        tipEl.className = `tg-rf-tip${rf.blockedBy ? ' blk' : rf.cantAfford ? ' poor' : ''}`;
        tipEl.setAttribute('aria-hidden', 'true');
        tipEl.innerHTML = tipHtml;
        if (!oldTip) btn.prepend(tipEl);
      } else if (oldTip) {
        oldTip.remove();
      }
    }
    // Обновляем левую шкалу порогов и линии тиров
    const rowMeta = new Map();
    for (const n of nodes) {
      const prev = rowMeta.get(n.row);
      if (!prev || n.reqLevel < prev.lvl) rowMeta.set(n.row, { lvl: n.reqLevel, reqSpent: n.reqSpent || 0 });
    }
    for (const [row, info] of rowMeta) {
      const lvlOk = s.hero.level >= info.lvl;
      const before = info.reqSpent > 0 ? spentInTreeBeforeRow(s, activeTree, row) : 0;
      const ptsOk = before >= info.reqSpent;
      const gutEl = ov.querySelector(`.tg-lvl[data-row="${row}"]`);
      if (gutEl) {
        gutEl.classList.toggle('on', lvlOk && ptsOk);
        const ptsEl = gutEl.querySelector('.tg-tier-pts');
        if (ptsEl && info.reqSpent > 0) {
          ptsEl.textContent = `${Math.min(before, info.reqSpent)}/${info.reqSpent}`;
          ptsEl.classList.toggle('on', ptsOk);
        }
      }
      const lineEl = ov.querySelector(`.tg-tier-line[data-row="${row}"]`);
      if (lineEl) lineEl.classList.toggle('open', lvlOk && ptsOk);
    }
    // Подсветка и затухание заголовков боковых крыльев
    ov.querySelectorAll('.tg-wing-lbl').forEach(wl => {
      const wn = wl.dataset.wing;
      const sealedWing = nodes.some(n => n.wing && n.wing !== wn && (ranks[n.id] || 0) > 0);
      const activeWing = !sealedWing && nodes.some(n => n.wing === wn && (ranks[n.id] || 0) > 0);
      wl.classList.toggle('on', activeWing);
      wl.classList.toggle('sealed', sealedWing);
    });
    ov.querySelectorAll('.tg-link').forEach(l => {
      const pr = TALENT_BY_ID.get(l.dataset.from);
      const toNode = TALENT_BY_ID.get(l.dataset.to);
      const info = ttLinkInfo(s, pr, toNode, activeTree);
      l.setAttribute('class', `tg-link ${info.cls}`.trim());
      if (info.stroke) l.style.stroke = info.stroke;
      else l.style.removeProperty('stroke');
    });
    // Обновляем мостики 1-из-2
    ov.querySelectorAll('.tg-ex-line, .tg-ex-pill').forEach(el => {
      const anyPicked = nodes.some(n => n.exclusiveGroup && (ranks[n.id] || 0) > 0);
      el.classList.toggle('picked', anyPicked);
    });
  }

  const sideBody = ov.querySelector('#tt-side-body');
  if (sideBody) sideBody.innerHTML = ttInspectorHtml(s, ttSelectedId);
}

// подсветка пути к узлу: живые предки без запечатанных ветвей (если у reqMode='any' уже есть взятый предок — идём по нему)
function ttHighlightPath(s, on, nodeId) {
  const board = document.querySelector('#overlay .tg-board'); if (!board) return;
  board.querySelectorAll('.path').forEach(e => e.classList.remove('path'));
  if (!on || !nodeId) return;
  const ranks = (s && s.talentRanks) || {};
  const seen = new Set(); const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop(); if (seen.has(id)) continue; seen.add(id);
    const n = TALENT_BY_ID.get(id); if (!n) continue;
    const el = board.querySelector(`.tg-node[data-tid="${id}"]`); if (el) el.classList.add('path');
    let reqs = (n.req || []).filter(r => {
      const rn = TALENT_BY_ID.get(r);
      return rn && !nodeSealedBy(s, rn);
    });
    if (n.reqMode === 'any' && reqs.length > 1) {
      const taken = reqs.filter(r => (ranks[r] || 0) >= 1);
      if (taken.length) reqs = taken;
    }
    for (const r of reqs) {
      stack.push(r);
      const l = board.querySelector(`.tg-link[data-from="${r}"][data-to="${id}"]`);
      if (l) l.classList.add('path');
    }
  }
}

// Анимация прокачки: отдача и сияние узла, радиальные искры, двойная волна + лучи на ключевых/макс,
// всплывающий текст (+1 / МАКС / ПРОБУЖДЕНО), комета по SVG-связям и волна пробуждения новых потомков.
function ttBuyFx(btn, node, bought = 1, prevRank = 0, newRank = 1, newlyUnlockedIds = []) {
  const isMaxed = newRank >= node.ranks;
  const isMajor = node.keystone || node.choice || isMaxed;
  audioEvent && audioEvent(null, { t: 'talent', kind: isMajor && (node.keystone || node.choice) ? node.kind : 'minor' });
  if (reduceMotion) return;

  const ov = $('overlay');
  const frame = btn.querySelector('.tg-frame');
  const fx = btn.querySelector('.tg-fx');
  const rkEl = btn.querySelector('.tg-rk');

  // 1. Отдача самой плитки, поднятие z-index на время взрыва и вспышка счётчика/точек рангов
  btn.classList.add('fx-active');
  clearTimeout(btn._fxT);
  btn._fxT = setTimeout(() => btn.isConnected && btn.classList.remove('fx-active'), 1150);
  if (frame) {
    const popCls = isMajor ? 'up-pop-big' : 'up-pop';
    frame.classList.remove('up-pop', 'up-pop-big');
    void frame.offsetWidth;
    frame.classList.add(popCls);
    clearTimeout(frame._popT);
    frame._popT = setTimeout(() => frame.isConnected && frame.classList.remove('up-pop', 'up-pop-big'), 720);
  }
  if (rkEl) {
    restartClass(rkEl, 'rk-pop');
    setTimeout(() => rkEl.isConnected && rkEl.classList.remove('rk-pop'), 580);
  }
  btn.querySelectorAll('.tg-pips i').forEach((pip, idx) => {
    if (idx >= prevRank && idx < newRank) {
      pip.style.setProperty('--pd', `${(idx - prevRank) * 45}ms`);
      restartClass(pip, 'pip-pop');
      setTimeout(() => pip.isConnected && pip.classList.remove('pip-pop'), 650);
    }
  });

  // 2. Неклиппируемый слой эффектов: сияние, двойная ударная волна, 8-лучевая руна, искры, всплывающий текст
  if (fx) {
    const spawnFxEl = (cls, ttl, text = '') => {
      const el = document.createElement('i');
      el.className = cls;
      if (text) el.textContent = text;
      fx.appendChild(el);
      setTimeout(() => el.isConnected && el.remove(), ttl);
      return el;
    };
    spawnFxEl(isMajor ? 'tg-bloom big' : 'tg-bloom', 850);
    spawnFxEl(isMajor ? 'tg-shock big' : 'tg-shock', 920);
    if (isMajor) {
      spawnFxEl('tg-shock2', 1080);
      spawnFxEl('tg-rays', 1050);
    }
    // Всплывающая подпись (+1 / +5 / МАКС / ПРОБУЖДЕНО)
    const callout = (node.keystone || node.choice) ? 'ПРОБУЖДЕНО' : isMaxed ? 'МАКС' : `+${bought}`;
    const floatCls = (node.keystone || node.choice) ? 'tg-float key' : isMaxed ? 'tg-float max' : 'tg-float';
    spawnFxEl(floatCls, 1120, callout);

    // Веер острых готических искр
    const sparkN = isMajor ? 16 : 10;
    for (let i = 0; i < sparkN; i++) {
      const ang = (Math.PI * 2 * i) / sparkN + (Math.random() - 0.5) * 0.25;
      const dist = (isMajor ? 42 : 28) + Math.random() * (isMajor ? 34 : 18);
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist;
      const sp = spawnFxEl(`tg-spark${i % 2 === 0 ? ' gold' : ''}`, 960);
      sp.style.setProperty('--dx', `${dx.toFixed(1)}px`);
      sp.style.setProperty('--dy', `${dy.toFixed(1)}px`);
      sp.style.setProperty('--rot', `${(ang * 180 / Math.PI + 45).toFixed(0)}deg`);
      sp.style.setProperty('--sd', `${(Math.random() * 80).toFixed(0)}ms`);
    }
  }

  // Пульс медальона в Инспекторе
  const med = ov && ov.querySelector('.tti-medallion');
  if (med) {
    restartClass(med, 'med-pop');
    setTimeout(() => med.isConnected && med.classList.remove('med-pop'), 560);
  }

  // 3. Лёгкая пульсация рамки всей скрижали при пробуждении ключевого узла или выбора 1-из-2
  if (node.keystone || node.choice) {
    const modal = ov && ov.querySelector('.tt-modal');
    if (modal) {
      restartClass(modal, 'ks-wake');
      clearTimeout(modal._ksT);
      modal._ksT = setTimeout(() => modal.isConnected && modal.classList.remove('ks-wake'), 920);
    }
  }

  // 4. Яркий импульс-комета по входящим связям + вспышка связей к только что открытым потомкам
  const surgeLayer = ov && ov.querySelector('.tg-layer-surge');
  const fireSurge = (pathEl, cls = 'tg-link-surge') => {
    if (!surgeLayer || !pathEl) return;
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('class', cls);
    p.setAttribute('d', pathEl.getAttribute('d'));
    p.setAttribute('vector-effect', 'non-scaling-stroke');
    surgeLayer.appendChild(p);
    setTimeout(() => p.isConnected && p.remove(), 950);
  };
  ov && ov.querySelectorAll(`.tg-link[data-to="${node.id}"]`).forEach(l => fireSurge(l, 'tg-link-surge'));

  if (newlyUnlockedIds && newlyUnlockedIds.length && ov) {
    for (const cid of newlyUnlockedIds) {
      const childLink = ov.querySelector(`.tg-link[data-from="${node.id}"][data-to="${cid}"]`);
      if (childLink) fireSurge(childLink, 'tg-link-surge out');
      const childBtn = ov.querySelector(`.tg-node[data-tid="${cid}"]`);
      if (childBtn) {
        restartClass(childBtn, 'just-unlocked');
        setTimeout(() => childBtn.isConnected && childBtn.classList.remove('just-unlocked'), 980);
      }
    }
  }
}

function showRebirthOverlay(s) {
  const nextR = (s.rebirths || 0) + 1;
  const nextS = { rebirths: nextR };
  const willPurify = nextR >= 4;
  const tierInfo = REBIRTH_TIERS.find(t => t.rebirth === nextR) || null;
  const rebornSet = new Set((s.lifetime && Array.isArray(s.lifetime.rebornClasses)) ? s.lifetime.rebornClasses : []);
  const curCls = s.hero && s.hero.classId;
  const newImp = (curCls && !rebornSet.has(curCls)) ? PATH_IMPRINTS.find(x => x.id === curCls) : null;
  const gainLines = [
    `<b>Пепел Перерождений:</b> урон ${fmtMultShort(rebirthDmgMult(nextS))} · золото ${fmtMultShort(rebirthGoldMult(nextS))} · души ${fmtMultShort(rebirthSoulsMult(nextS))}`,
  ];
  if (tierInfo) {
    const uCls = CLASSES.find(c => c.id === tierInfo.unlockClass);
    gainLines.push(`<b>Дар Горна:</b> «${tierInfo.giftName}» (${tierInfo.giftDesc})${uCls ? ` + класс «${uCls.name}»` : ''}`);
  }
  if (newImp) {
    gainLines.push(`<b>Отпечаток класса:</b> «${newImp.name}» (${newImp.desc} навсегда)`);
  }
  let cards = '';
  for (const b of BRANDS) {
    const unlocked = s.lifetime.classesPlayed.includes(b.req);
    const reqCls = CLASSES.find(c => c.id === b.req);
    const reqName = reqCls ? reqCls.name : b.req;
    const descTxt = willPurify ? (b.pureDesc || b.desc) : b.desc;
    cards += `
      <div class="rb-bcard${unlocked ? '' : ' locked'}${willPurify && unlocked ? ' purified' : ''}" ${unlocked ? `data-act="brand" data-id="${b.id}" data-modal-keep` : ''}>
        <div class="rb-bicon">${assets.brand(b.id).icon}</div>
        <div class="rb-bname">${b.name}</div>
        <div class="rb-btag">${unlocked ? (willPurify ? `${reqName} · Очищено` : reqName) : `Нужно открыть класс «${reqName}»`}</div>
        <div class="rb-bdesc">${descTxt}</div>
      </div>`;
  }
  showModal(`
    <div class="rb-pick-wrap">
      <button class="mm-x" data-modal-close title="Закрыть" aria-label="Закрыть">×</button>
      <div class="mm-title-row rbi-title-row"><i class="mm-orn" aria-hidden="true"></i><h2 class="blood rbi-title">ПЕРЕРОЖДЕНИЕ</h2><i class="mm-orn r" aria-hidden="true"></i></div>
      <div class="rb-pick-banner">${gainLines.map(l => `<div>${l}</div>`).join('')}</div>
      <p class="rb-pick-sub">Выбери постоянное Клеймо${willPurify ? ' (Очищено — без штрафа)' : ''}.</p>
      <div class="rb-brand-grid">${cards}</div>
    </div>`);

  const modalEl = $('overlay')?.querySelector('.modal');
  if (modalEl) modalEl.classList.add('modal-wide', 'rbi-modal');
  $('overlay').querySelectorAll('[data-act="brand"]').forEach(el => {
    el.addEventListener('click', () => handleTabAction(s, { target: el }));
  });
}

function showFadeOverlay(s) {
  const preview = soulsPreview(s);
  let keptRelicNote = '';
  if (rebirthGiftAgg(s).keepRelicOnFade && Array.isArray(s.relics)) {
    const eq = s.relics.filter(Boolean);
    if (eq.length > 0) {
      eq.sort((a, b) => itemScore(b, s) - itemScore(a, s));
      keptRelicNote = `<div><b>Память Горна сохранит:</b> реликвию «${eq[0].name}»</div>`;
    }
  }
  showModal(`
    <div class="fd-wrap">
      <button class="mm-x" data-modal-close title="Закрыть" aria-label="Закрыть">×</button>
      <div class="mm-title-row fd-title-row"><i class="mm-orn" aria-hidden="true"></i><h2 class="fd-title">УГАСНУТЬ</h2><i class="mm-orn r" aria-hidden="true"></i></div>
      <p class="fd-sub">Отдать эту жизнь Бездне ради душ.</p>
      <div class="fd-gain">
        <span class="fd-gain-lbl">НАГРАДА</span>
        <div class="fd-gain-val">${assets.soulGem()} <b>+${fmt(preview)}</b> <span>душ</span></div>
        <div class="fd-gain-meta">Глубина этой жизни: ${runDepth(s)}${s.deathPaid ? ` · за смерти уже получено ${fmt(s.deathPaid)}` : ''}${(s.rebirths || 0) > 0 ? ` · Пепел Перерождений ${fmtMultShort(rebirthSoulsMult(s))}` : ''}</div>
      </div>
      <div class="fd-info">
        <div><b>Сбросится:</b> зона, уровни, отряд, Лагерь, снаряжение, таланты</div>
        <div><b>Останется:</b> души, Мемориал Пепла, память о деяниях</div>
        ${keptRelicNote}
      </div>
      <div class="fd-acts">
        <button class="btn fd-go" id="btn-fade-yes" ${preview < 1 ? 'disabled' : ''}>Угаснуть</button>
      </div>
    </div>`);
  const modalEl = $('overlay')?.querySelector('.modal');
  if (modalEl) {
    modalEl.classList.add('fade-modal');
    if ($('btn-fade')?.classList.contains('rift-hit')) modalEl.classList.add('rift-hit');
  }
  $('btn-fade-yes').addEventListener('click', () => {
    const depth = runDepth(s);
    const gained = fade(s);
    hideModal();
    if (gained < 1) return;
    cachedMonsterRef = null;
    renderTab(s);
    renderDynamic(s);
    // отдельный экран угасания; выбор нового Пути — после его закрытия
    const cyc = rebirthCycleInfo(s);
    showFadeScreen(s, { depth, gained, faded: cyc.cur, totalFaded: s.lifetime.faded, need: cyc.need, bestZone: cyc.bestZone, needZone: cyc.needZone, rebirthReady: canRebirth(s) && s.lifetime.classesPlayed.length > 0 },
      () => maybeShowClass(s));
  });
}

// «хвост» полоски героя: при потере держится на старом значении и плавно догоняет.
// Ведётся в JS (не CSS-transition): значения меняются каждый тик, и transition с задержкой перезапускался бы бесконечно.
const GHOSTS = {};
function hero_hp_pct(s, maxHp) { return Math.max(0, Math.min(100, s.hero.hp / maxHp * 100)); }
function heroGhost(key, pct) {
  const g = GHOSTS[key] || (GHOSTS[key] = { v: pct, hold: 0, last: pct, t: performance.now() });
  const now = performance.now(), dt = Math.min(0.1, (now - g.t) / 1000); g.t = now;
  if (pct >= g.v) { g.v = pct; g.hold = 0; }
  else {
    if (pct < g.last - 2) g.hold = 0.3;               // заметная потеря — «хвост» на миг замирает (мелкий постоянный урон хвост не копит)
    if (g.hold > 0) g.hold -= dt;
    else g.v = Math.max(pct, g.v - (g.v - pct) * Math.min(1, dt * 9) - dt * 14);
  }
  g.last = pct;
  const el = $(key === 'hp' ? 'hero-hp-ghost' : 'hero-mp-ghost');
  setWidth(el, g.v.toFixed(1) + '%');
}

// ---- описание Пути в панели героя: механика всегда под рукой + живые числа ----
let classInfoClosed = true;
function renderClassInfo(s, cls, maxHp, mMax, skCap) {
  const el = $('class-info');
  if (!el) return;
  if (!cls) { el.classList.add('hidden'); el.dataset.cid = ''; return; }
  const id = cls.id;
  if (el.dataset.cid !== id) {
    el.dataset.cid = id;
    const abs = ABILITIES.filter(a => a.classReq === id).map(a => `${a.name}: ${a.desc}`).join(' · ');
    el.innerHTML = `
      <div class="ci-head" data-ci-toggle><span>Механика класса</span><span class="ci-arrow">▾</span></div>
      <div class="collapse"><div class="collapse-in"><div class="ci-body">
        <div class="ci-pas">${cls.passive}</div>
        <div class="ci-hint">${cls.hint}</div>
        ${abs ? `<div class="ci-ab">Особое умение — ${abs}</div>` : ''}
        <div class="ci-live"></div>
      </div></div></div>`;
    el._live = el.querySelector('.ci-live');
    el.querySelector('[data-ci-toggle]').addEventListener('click', () => {
      classInfoClosed = !classInfoClosed;
      el.classList.toggle('closed', classInfoClosed);
      el.querySelector('.collapse').classList.toggle('closed', classInfoClosed);
    });
    el.classList.toggle('closed', classInfoClosed);
    el.querySelector('.collapse').classList.toggle('closed', classInfoClosed);
    el.classList.remove('hidden');
    restartClass(el, 'enter');
  }
  el.classList.remove('hidden');
  let live = '';
  const tal = effectiveTalents(s);
  if (id === 'knight') {
    const mx = maxHp || heroMaxHp(s), miss = mx > 0 ? Math.max(0, 1 - Math.max(0, s.hero.hp) / mx) : 0;
    const effMiss = tal.knightApex ? Math.max(0.5, miss) : miss;
    const scale = 1.5 + (tal.lowhp || 0);
    live = `Сейчас: HP ${Math.round((1 - miss) * 100)}% — урон ×${(1 + scale * effMiss).toFixed(2)} (до ×${(1 + scale).toFixed(1)})`;
  } else if (id === 'heretic') {
    live = `Мана ${Math.floor(s.hero.mana || 0)} / ${mMax || manaMax(s)}`;
  } else if (id === 'assassin') {
    const st = s.streak || 0;
    const cap = CONFIG.STREAK_CRIT_CAP + (tal.scap || 0);
    live = `Серия: ${st} — крит +${Math.min(st, cap)}% (кап ${cap}%)`;
  } else if (id === 'necromancer') {
    const tot = skeletonCount(s);
    live = `Скелетов: ${tot} / ${skCap || skeletonCap(s)}`;
  } else if (id === 'fanatic') {
    live = `Принесено Алтарю: ${fmt(s.sacrifice || 0)} (золото сейчас: ${fmt(s.gold || 0)})`;
  }
  const lv = el._live || el.querySelector('.ci-live');
  setTxt(lv, live);
}

// ---- выбор Пути ----
export function maybeShowClass(s) {
  const ov = $('overlay');
  if (!ov.classList.contains('hidden') && ov.dataset.kind === 'class') return;
  if (!s.hero.classId && (s.lifetime.faded > 0 || s.rebirths > 0 || s.hero.level >= CONFIG.CLASS_LEVEL)) {
    showClassOverlay(s);
  }
}

function bloodChainsHTML() {
  const url = spriteUrl('hud', 'chains_cross') || 'assets/img/hud/chains_cross.png';
  return `<img class="cc-chains-img" src="${url}" alt="" draggable="false" aria-hidden="true">`;
}

const CLASS_PERKS = {
  knight: [
    'Низкое HP усиливает клик и отряд',
    'До <b>×2.5</b> урона на грани смерти',
  ],
  heretic: [
    'Клики дают <b>×2</b> маны',
    'Умения: <b>−30%</b> цены и быстрее откат',
    'Сокрушение бьёт <b>×2</b>',
  ],
  assassin: [
    'Убийства быстрее <b>2 с</b>: <b>+1%</b> крита',
    'Потолок серии: до <b>+50%</b> крита',
    'Простой <b>5 с</b> рвёт серию',
  ],
  necromancer: [
    'Каждое <b>3-е</b> убийство поднимает скелета',
    'Лимит скелетов растёт с уровнем',
    'Скелеты бьют долей урона клика',
  ],
  fanatic: [
    'Всё золото можно принести в жертву Алтарю',
    'Пожертвования усиливают удары до конца жизни',
  ],
};

function showClassOverlay(s) {
  const ov = $('overlay');
  ov.dataset.kind = 'class';
  let cards = '';
  CLASSES.forEach((c, i) => {
    const locked = (c.rebirth || 0) > s.rebirths;
    const played = s.lifetime.classesPlayed.includes(c.id);
    const v = assets.hero(c.id);
    const classAb = ABILITIES.find(a => a.classReq === c.id);
    const perks = CLASS_PERKS[c.id] || [c.passive];
    const perksHtml = `<ul class="cc-perks">${perks.map(p => `<li>${p}</li>`).join('')}</ul>`;
    cards += `
      <button class="class-card ${v.cls} ${locked ? 'cc-locked' : ''}" data-class="${c.id}"
        style="animation-delay:${i * 55}ms" ${locked ? 'disabled' : ''}>
        <div class="cc-top">
          <span class="cc-medal"><span class="cc-icon">${assets.heroFace(c.id, 0, { mode: 'medal', dormant: locked })}</span></span>
          <span class="cc-name">${c.name}</span>
          <div class="cc-badges">
            ${played ? `<span class="cc-lived" title="Открывает Клеймо при Перерождении">Прожит</span>` : ''}
          </div>
        </div>
        <div class="cc-body">
          ${perksHtml}
          ${classAb ? `<span class="cc-skill">${assets.ability(classAb.id).icon}<span><b>+ Умение: ${classAb.name}</b><br>${classAb.desc}</span></span>` : ''}
        </div>
        <div class="cc-foot">
          <span class="cc-hint">${c.hint}</span>
          ${!locked ? `<span class="cc-cta">Выбрать класс</span>` : ''}
        </div>
        ${locked ? `<div class="cc-lock-overlay">${bloodChainsHTML()}<span class="cc-lock-banner">Откроется с ${c.rebirth}-го Перерождения</span></div>` : ''}
      </button>`;
  });
  // окно выбора нельзя закрыть кликом мимо: слушатель прошлой модалки мог остаться и закрыть его без выбора
  if (outsideCloser) { ov.removeEventListener('click', outsideCloser); outsideCloser = null; }
  s.storyPause = true; // мир замирает, пока выбираешь класс (иначе герой 1-го уровня гибнет за спиной окна)
  ov.classList.remove('hidden');
  ov.innerHTML = `<div class="modal modal-class">
    <div class="mm-title-row mc-title-row"><i class="mm-orn" aria-hidden="true"></i><h2>Выбор класса</h2><i class="mm-orn r" aria-hidden="true"></i></div>
    <div class="class-grid">${cards}</div>
  </div>`;
  eyesDirty = true;
  ov.querySelectorAll('[data-class]').forEach(el => {
    el.addEventListener('click', () => {
      const c = CLASSES.find(x => x.id === el.dataset.class);
      if ((c.rebirth || 0) > s.rebirths) return; // замок
      s.hero.classId = c.id;
      if (!s.lifetime.classesPlayed.includes(c.id)) s.lifetime.classesPlayed.push(c.id);
      ov.dataset.kind = '';
      s.storyPause = !!(s.crossroad || s.compChoice); // не снимаем чужую паузу (перекрёсток/выбор спутника)
      hideModal();
      logLine(`Класс выбран: ${assets.hero(c.id).icon} ${c.name} — ${c.tag}.`, 'lvl');
      floatText(c.name.toUpperCase(), 'crit');
      renderDynamic(s);
    });
  });
}

// ---- дилеммы Бездны ----
function showStoryOverlay(s, ev) {
  const ov = $('overlay');
  if (outsideCloser) { ov.removeEventListener('click', outsideCloser); outsideCloser = null; }
  ov.dataset.kind = 'story';
  let choices = '';
  ev.choices.forEach((c, i) => {
    const lockedByReq = c.req && (s.souls || 0) < (c.req.souls || 0);
    const moralTxt = Object.entries(c.moral || {}).map(([ax, d]) => `${MORAL_NAMES[ax]} ${d > 0 ? '+' : ''}${d}`).join(', ');
    const effTxt = describeEffects(c.effects);
    const markTxt = (c.marks || []).map(m => (assets.mark(m) || {}).title || m).join('; ');
    choices += `
      <button class="story-choice ${lockedByReq ? 'locked' : ''}" data-ci="${i}" style="--si:${i}" ${lockedByReq ? 'disabled' : ''}
        title="${markTxt}">
        <span class="sc-text">${c.text}</span>
        <span class="sc-meta">${lockedByReq ? `нужно ${assets.soulGem()}${c.req.souls} душ` : [moralTxt, effTxt].filter(Boolean).join(' · ')}</span>
      </button>`;
  });
  ov.classList.remove('hidden');
  ov.innerHTML = `<div class="modal story-modal story-in">
    <h2>${ev.title}</h2>
    <p class="story-text">${ev.text}</p>
    <div class="story-guard-wrap" id="story-guard-wrap">
      <span class="story-guard-lbl">Защита от случайного клика</span>
      <span class="story-guard-bar"><i></i></span>
    </div>
    <div class="story-choices story-guard" id="story-choices">${choices}</div>
  </div>`;
  const readyAt = performance.now() + 2000;
  const choicesEl = ov.querySelector('#story-choices');
  const guardWrap = ov.querySelector('#story-guard-wrap');
  const guardTimer = setTimeout(() => {
    if (choicesEl && choicesEl.isConnected) choicesEl.classList.remove('story-guard');
    if (guardWrap && guardWrap.isConnected) guardWrap.classList.add('done');
  }, 2000);
  ov.querySelectorAll('[data-ci]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (performance.now() < readyAt) return;
      clearTimeout(guardTimer);
      const choice = applyChoice(s, ev, +btn.dataset.ci);
      if (!choice) return;
      flashScarsTab();
      const marksTitles = (choice.marks || []).map(m => (assets.mark(m) || {}).title || m);
      const moralTxt = Object.entries(choice.moral || {}).map(([ax, d]) => `${MORAL_NAMES[ax]} ${d > 0 ? '+' : ''}${d}`).join(', ');
      const effTxt = describeEffects(choice.effects);
      const grant = SPECIALS[(choice.special || (SPECIAL_GRANTS_LOCAL(ev.id, +btn.dataset.ci)))];
      ov.innerHTML = `<div class="modal story-modal">
        <h2>${ev.title}</h2>
        <p class="story-text">${choice.text}</p>
        <p class="story-outcome">
          ${[moralTxt, effTxt].filter(Boolean).map(x => `— ${x}`).join('<br>')}
          ${grant ? `<br>— <span style="color:#dce6f5">${ico('bolt')} ДАР: «${grant.name}» — ${grant.desc}</span>` : ''}
          ${marksTitles.length ? `<br>— <span style="color:#cbd6e6">${marksTitles.join('<br>— ')}</span>` : ''}
          ${choice.spendSouls ? `<br>— заплачено ${assets.soulGem()}${choice.spendSouls} душ` : ''}
          ${choice.special === 'give_weapon' ? '<br>— меч остался в руках нищего' : ''}
        </p>
        <button class="btn gold" id="btn-story-ok">Идти дальше</button>
      </div>`;
      document.getElementById('btn-story-ok').addEventListener('click', () => {
        s.storyPause = !!(s.crossroad || s.compChoice);
        ov.dataset.kind = '';
        hideModal();
        logLine(`Дилемма решена: ${ev.title}. Пепел помнит.`, 'lvl');
        renderDynamic(s);
      });
    });
  });
}

// цвет щита: у Владыки свой, иначе стальной
function shieldColor(m) {
  if (m && m.lord) { const L = LORDS.find(l => l.id === m.lord); if (L) return L.col; }
  return '#8ea4e8';
}

// плавная докрутка счётчика опыта и управление --xp-pct (сама полоса использует CSS linear() spring)
const xpPhys = {
  cur: -1, vel: 0,
  target: 0,
  need: 1,
  targetXp: 0,
  raf: 0, lastT: 0,
  lvlPeak: false,
};

function setXpBarPct(pct, instant) {
  const fill = $('hero-xp-fill'), surge = $('hero-xp-surge');
  const clamped = Math.max(0, Math.min(100, pct));
  const val = clamped.toFixed(2) + '%';
  const clip = `inset(0 ${(100 - clamped).toFixed(2)}% 0 0)`;
  if (!fill) return;
  if (instant) {
    fill.classList.add('no-anim');
    if (surge) surge.classList.add('no-anim');
  }
  fill.style.setProperty('--xp-pct', val);
  fill.style.clipPath = clip;
  fill.classList.toggle('empty', clamped <= 0.1);
  if (surge) {
    surge.style.setProperty('--xp-pct', val);
    surge.style.clipPath = clip;
  }
  if (instant) {
    void fill.offsetWidth;
    fill.classList.remove('no-anim');
    if (surge) surge.classList.remove('no-anim');
  }
}

function applyXpReadout(pct, need, targetXp, settled) {
  const clamped = Math.max(0, Math.min(100, pct));
  const txtEl = $('hero-xp-txt');
  if (txtEl) {
    const shownXp = xpPhys.lvlPeak ? need : (settled ? targetXp : Math.min(need, Math.round((clamped / 100) * need)));
    setTxt(txtEl, `${fmt(shownXp)} / ${fmt(need)}`);
  }
  setTxt($('hero-xp-pct'), `${Math.floor(clamped)}%`);
}

function stepXp(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - xpPhys.lastT) / 1000));
  xpPhys.lastT = now;

  const acc = (xpPhys.target - xpPhys.cur) * 18 - xpPhys.vel * 7.2;
  xpPhys.vel += acc * dt;
  xpPhys.cur += xpPhys.vel * dt;

  const done = Math.abs(xpPhys.target - xpPhys.cur) < 0.05 && Math.abs(xpPhys.vel) < 0.1;
  if (done) {
    xpPhys.cur = xpPhys.target;
    xpPhys.vel = 0;
    xpPhys.raf = 0;
  } else {
    xpPhys.raf = requestAnimationFrame(stepXp);
  }
  applyXpReadout(xpPhys.cur, xpPhys.need, xpPhys.targetXp, done);
}

function kickXpLoop() {
  if (xpPhys.raf) return;
  xpPhys.lastT = performance.now();
  xpPhys.raf = requestAnimationFrame(stepXp);
}

// эффект повышения уровня на полосе опыта: пружинное доведение до 100%, canvas-взрыв fx.js, волна и баннер
function triggerLevelUpFx(s, level) {
  const dock = $('xp-dock'), bar = $('hero-xp-bar'), fill = $('hero-xp-fill');
  if (!dock || !bar || !fill) return;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  dock.classList.remove('lvl-up');
  void dock.offsetWidth;
  dock.classList.add('lvl-up');
  clearTimeout(dock._lvlT);
  dock._lvlT = setTimeout(() => dock.classList.remove('lvl-up'), 850);

  const tb = $('btn-talents');
  if (tb) {
    tb.classList.remove('tal-ping');
    void tb.offsetWidth;
    tb.classList.add('tal-ping');
    clearTimeout(tb._pingT);
    tb._pingT = setTimeout(() => tb.classList.remove('tal-ping'), 1850);
  }

  playFx('lvlup');

  if (!reduce) {
    xpPhys.lvlPeak = true;
    xpPhys.target = 100;
    setXpBarPct(100, false);
    kickXpLoop();

    clearTimeout(bar._peakT);
    bar._peakT = setTimeout(() => {
      xpPhys.lvlPeak = false;
      const need = xpNeed(s.hero.level);
      const pct = Math.max(0, Math.min(100, (s.hero.xp / need) * 100));
      setXpBarPct(0, true);
      xpPhys.cur = 0;
      xpPhys.vel = 15;
      xpPhys.target = pct;
      xpPhys.need = need;
      xpPhys.targetXp = s.hero.xp;
      requestAnimationFrame(() => {
        setXpBarPct(pct, false);
        kickXpLoop();
      });
    }, 900);

    const wave = document.createElement('span');
    wave.className = 'xpd-wave';
    (bar.querySelector('.xpd-clip') || bar).appendChild(wave);
    setTimeout(() => wave.remove(), 1100);
  }

  const battle = $('battle');
  if (battle) {
    const prev = battle.querySelector('.lvlup-toast');
    if (prev) prev.remove();
    const toast = document.createElement('div');
    toast.className = 'lvlup-toast';
    toast.setAttribute('role', 'status');
    let sparks = '';
    if (!reduce) {
      for (let i = 0; i < 12; i++) {
        const spread = (i / 11 - 0.5) * 2;
        const rx = Math.round(spread * (72 + (i % 3) * 26));
        const ry = Math.round(-22 - (i % 4) * 14);
        const lx = 16 + (i * 6.4) % 68;
        const ty = i % 2 === 0 ? 32 : 66;
        const del = (0.08 + (i % 6) * 0.08).toFixed(2);
        sparks += `<i class="lut-spark" style="left:${lx.toFixed(1)}%;top:${ty}%;--sx:${rx}px;--sy:${ry}px;--del:${del}s"></i>`;
      }
    }
    const crestUrl = spriteUrl('hud', 'lvlup_crest') || 'assets/img/hud/lvlup_crest.png';
    const wingUrl = spriteUrl('hud', 'lvlup_wing') || 'assets/img/hud/lvlup_wing.png';
    const ruleUrl = spriteUrl('hud', 'lvlup_rule') || 'assets/img/hud/lvlup_rule.png';
    const crestImg = `<img class="lut-crest-img" src="${crestUrl}" alt="" draggable="false" aria-hidden="true">`;
    const wingImg = `<img class="lut-wing-img" src="${wingUrl}" alt="" draggable="false" aria-hidden="true">`;
    const ruleBotImg = `<img class="lut-rule-img" src="${ruleUrl}" alt="" draggable="false" aria-hidden="true">`;
    toast.innerHTML =
      `<div class="lut-aura" aria-hidden="true"></div>` +
      `<div class="lut-plate">` +
        `<div class="lut-veil" aria-hidden="true"><div class="lut-sheen"></div></div>` +
        `<div class="lut-crest" aria-hidden="true">${crestImg}</div>` +
        `<div class="lut-row">` +
          `<span class="lut-wing l" aria-hidden="true">${wingImg}</span>` +
          `<div class="lut-title">УРОВЕНЬ ${level}</div>` +
          `<span class="lut-wing r" aria-hidden="true">${wingImg}</span>` +
        `</div>` +
        `<div class="lut-sub">+1 очко таланта</div>` +
        `<div class="lut-rule" aria-hidden="true">${ruleBotImg}</div>` +
      `</div>` +
      (sparks ? `<div class="lut-sparks" aria-hidden="true">${sparks}</div>` : '');
    battle.appendChild(toast);
    setTimeout(() => toast.remove(), reduce ? 2200 : 2750);
  }
}

// ---- события боя ----
export function handleEvents(s, evts) {
  const hadHit = evts.some(x => x.t === 'hit');
  const hadClick = evts.some(x => x.t === 'hit' && !x.ability);
  if (hadHit) syncEnemyHpBar(s);
  for (const e of evts) {
    audioEvent(s, e);
    if (e.t === 'hit') {
      notifyBiomeEvent('hit', { crit: !!e.crit, superCrit: !!e.superCrit, ability: !!e.ability });
      // число урона — в момент попадания клинка (отдача врага и тряска сцены ведёт ui/hitfx.js)
      setTimeout(() => { floatText('-' + fmt(e.dmg), e.superCrit ? 'supercrit' : e.crit ? 'crit' : ''); }, FLIGHT_MS * 0.82);
      if (!e.ability) {
        playFx(e.superCrit ? 'supercrit' : e.crit ? 'crit' : 'hit', { biome: biomeFor(s.zone).key });
        const k = (e.superCrit || e.crit) ? 'crit' : 'attack';
        triggerHeroPortraitAction(k);
        pulseHeroEyes(k);
      }
      if (s.monster && s.monster.shieldHp > 0) setTimeout(() => shieldHit(!!(e.crit || e.ability)), FLIGHT_MS * 0.82);   // рябь по куполу
    } else if (e.t === 'heroshieldhit') {
      heroShieldHit();
    } else if (e.t === 'herohit') {
      if (e.dmg > 0) {
        onHeroHit(e);
        notifyBiomeEvent('herohit', { died: false });
        triggerHeroPortraitAction('hurt');
        pulseHeroEyes('hurt');
      }
      const fill = $('hero-hp-fill');
      const bar = fill && fill.parentElement;
      if (bar) {
        const cls = e.absorbed > 0 && e.dmg <= 0 ? 'ward-hit' : 'hurt';
        restartClass(bar, cls);
        clearTimeout(bar._hurtT);
        bar._hurtT = setTimeout(() => bar.classList.remove('hurt', 'ward-hit'), 360);
      }
    } else if (e.t === 'kill') {
      notifyBiomeEvent('kill', { boss: !!e.boss });
      playFx('death', { boss: e.boss, biome: biomeFor(s.zone).key, onHit: hadHit, clickKill: hadClick });
      if (e.boss) { logLine(`${ico('skull')} ${e.name} павший`, 'boss'); bossDeath(biomeFor(s.zone).key, e.lord ? LORDS.find(l => l.id === e.lord) : null); }
    } else if (e.t === 'gold') {
      playFx('gold');
    } else if (e.t === 'loot') {
      const r = RARITIES.find(r => r.id === e.item.rarity);
      logLine(`Добыча: <span class="${r.cls}">${e.item.name}</span>`, 'loot');
      showDrop(s, e.item);
    } else if (e.t === 'autosell') {
      logLine(`Сумка полна: «${e.item.name}» ушёл за ${assets.coin()}${fmt(e.gold)}.`, 'loot');
    } else if (e.t === 'autoloot') {
      const r = RARITIES.find(r => r.id === e.item.rarity);
      const cls = r ? r.cls : '';
      if (e.mode === 'melt') logLine(`Автопереплавка: <span class="${cls}">${e.item.name}</span> → ${fmt(e.val)} стали.`, 'loot');
      else logLine(`Автопродажа: <span class="${cls}">${e.item.name}</span> → ${assets.coin()}${fmt(e.val)}.`, 'loot');
    } else if (e.t === 'lvl') {
      logLine(`Уровень ${e.level}. Кровь помнит.`, 'lvl');
      triggerLevelUpFx(s, e.level);
      triggerHeroPortraitAction('lvl', '#8f312c');
      maybeShowClass(s);
    } else if (e.t === 'cast') {
      const ab = ABILITIES.find(a => a.id === e.id);
      if (ab) {
        logLine(`${assets.ability(ab.id).icon} ${ab.name}.`, 'lvl');
        floatText(ab.name, 'crit');
        playFx('cast', { ability: e.id });
        const castCols = { bloodoath: '#d9483b', rift: '#a878ff', shadowstep: '#68a8f0', rage: '#e85038', crush: '#e06040', greed: '#e0b838', breath: '#7fe8b8', rise: '#a890ff', karma: '#e6b83c' };
        const abSlot = abBtnMap.get(e.id);
        if (abSlot && abSlot.btn) {
          abSlot.btn.style.setProperty('--ab-col', castCols[e.id] || '#c9a227');
          abSlot.btn.classList.remove('ab-cast');
          void abSlot.btn.offsetWidth;
          abSlot.btn.classList.add('ab-cast');
        }
        triggerHeroPortraitAction('cast', castCols[e.id] || null);
        pulseHeroEyes('cast');
        notifyBiomeEvent('hit', { crit: true, ability: true });
      }
    } else if (e.t === 'skeleton') {
      // A4: подъём скелета виден и слышен (звук с троттлингом в audio.js)
      floatText('+скелет', 'gold');
      triggerHeroPortraitAction('skeleton', '#88cba4');
    } else if (e.t === 'sacrifice') {
      floatText('ЖЕРТВА', 'crit');
      triggerHeroPortraitAction('sacrifice', '#deb234');
      pulseHeroEyes('cast');
    } else if (e.t === 'trial') {
      const t = TRIALS.find(x => x.id === e.id);
      if (t) {
        logLine(`ИСПЫТАНИЕ «${t.name}» выполнено!`, 'loot');
        floatText(t.name, 'crit');
      }
    } else if (e.t === 'secondchance') {
      logLine('Девять жизней: ты выстоял там, где должен был умереть.', 'lvl');
      floatText('ВТОРОЙ ШАНС', 'crit');
      triggerHeroPortraitAction('lvl', '#e8d8b0');
      pulseHeroEyes('cast');
    } else if (e.t === 'special') {
      const sp = SPECIALS[e.id];
      if (sp) {
        logLine(`${ico('bolt')} ${sp.name}: ${sp.desc}`, 'loot');
        floatText(sp.name, 'crit');
      }
    } else if (e.t === 'talproc') {
      if (e.id === 'overkill') floatText(`ПЕРЕЛИВ −${fmt(e.dmg)}`, 'crit');
      else if (e.id === 'boneNova') floatText(`КОСТИ −${fmt(e.dmg)}`, 'gold');
      else if (e.id === 'echo') floatText(`ЭХО −${fmt(e.dmg)}`, 'crit');
      else if (e.id === 'phantom') floatText(`ТЕНЬ −${fmt(e.dmg)}`, 'supercrit');
      else if (e.id === 'spellEcho') floatText(`РАЗЛОМ ×2 −${fmt(e.dmg)}`, 'crit');
      else if (e.id === 'thorns') floatText(`ШИПЫ −${fmt(e.dmg)}`, e.crit ? 'crit' : 'gold');
      else if (e.id === 'thornsNova') floatText(`ВЗРЫВ ШИПОВ −${fmt(e.dmg)}`, 'crit');
      else if (e.id === 'bleedPop') floatText(`РАЗРЫВ −${fmt(e.dmg)}`, 'supercrit');
      else if (e.id === 'ambush') floatText('МЕТКА КАЗНИ!', 'supercrit');
      else if (e.id === 'manaSurge') floatText(`РАЗРЯД −${fmt(e.dmg)}`, 'crit');
      else if (e.id === 'shadowExec') floatText(`ИЗ ТЕНИ −${fmt(e.dmg)}`, 'crit');
      else if (e.id === 'goldCrit') floatText(`+${fmt(e.val)} зол.`, 'gold');
      else if (e.id === 'steel') floatText(`+${e.val} стали`, 'gold');
      else if (e.id === 'karmaReset') floatText('КАРА ГОТОВА!', 'crit');
    } else if (e.t === 'bossshield') {
      logLine('Щит босса разбит!', 'lvl');
      floatText('ЩИТ ПАЛ', 'crit');
      shieldBreak(shieldColor(s.monster));
    } else if (e.t === 'cursereward') {
      logLine(e.kind === 'souls' ? 'Проклятая зона покорена: +3 души.' : 'Проклятая зона покорена: РЕЛИКВИЯ.', 'loot');
      if (e.item) showDrop(s, e.item);
      floatText('ПРОКЛЯТАЯ ПАЛА', 'crit');
    } else if (e.t === 'compchosen') {
      const c = COMPANIONS.find(x => x.id === e.compId);
      logLine(`${assets.companion(e.compId, e.lvl).icon} ${c.name}: путь вехи ${e.lvl} — ${e.pick.toUpperCase()}.`, 'lvl');
    } else if (e.t === 'lordnoose') { floatText('ПЕТЛЯ', 'crit');
    } else if (e.t === 'lordmire') { floatText(e.broken ? 'ТРЯСИНА СБИТА' : 'ТОПЬ ВПИТАНА', e.broken ? 'gold' : 'crit');
    } else if (e.t === 'lordoath') { floatText('ДРУЖИНА ВСТАЛА', 'crit');
    } else if (e.t === 'lordsilence') { floatText('НЕМОТА', 'crit');
    } else if (e.t === 'lorddoor') { floatText('ДВЕРЬ ЗАКРЫТА', 'crit');
    } else if (e.t === 'lordimmune') { if (!renderImmuneAt || Date.now() - renderImmuneAt > 700) { floatText('НЕУЯЗВИМ', 'gold'); renderImmuneAt = Date.now(); }
    } else if (e.t === 'lordslain') {
      const L = LORDS.find(l => l.id === e.id);
      if (L) logLine(`«${L.death}» ${L.name} повержен${e.first ? ` (+${CONFIG.LORD_FIRST_SOULS} души, впервые)` : ''}.`, 'boss');
    } else if (e.t === 'relic') {
      logLine(`Реликвия: <span class="r-relic">${e.item.name}</span>`, 'loot');
      showDrop(s, e.item);
    } else if (e.t === 'story') {
      showStoryOverlay(s, e.ev);
    } else if (e.t === 'zone') {
      if (e.z % CONFIG.BOSS_EVERY === 0) logLine(`Зона ${e.z}. Воздух сгущается — здесь БОСС.`, 'boss');
      killDotsKey = '';
    } else if (e.t === 'die') {
      notifyBiomeEvent('herohit', { died: true });
      logLine(`Ты умер. Бездна оставила тебе ${assets.soulGem()}${e.souls}${e.progressed ? ' за ' + e.progressed + ' новых зон' : ''}.`, 'boss');
      renderTab(s);
      renderDynamic(s);
      showDeathScreen(s, e);
    }
  }
}
