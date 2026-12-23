// DARKGRIND — точка входа.
import { assets } from './ui/assets.js';
import { load, newState, applyOffline, save } from './game/state.js';
import { autoDps, heroMaxHp, manaMax, setDevPrefsProvider } from './game/systems.js';
import { getPrefs } from './ui/prefs.js';
import { startLoop } from './game/loop.js';
import { ensureSpawn, clickAttack, spawn, tick } from './game/combat.js';
import { initUI, renderDynamic, renderTab, handleEvents, refreshArt, maybeShowClass, isCombatUiPaused } from './ui/render.js';
import { initAsh, initBrandAsh, attachBrandAsh, logLine } from './ui/effects.js';
import { initFx, playFx, hitFxDebug } from './ui/fx.js';
import { initEnemyHpBar } from './ui/hpbar.js';
import { initHeroFx, heroFxDebug } from './ui/herofx.js';
import { initFps } from './ui/fps.js';
import { triggerHeroPortraitAction } from './ui/hero-art.js';
import { preloadSprites } from './ui/sprites.js';
import { fmt, fmtTime } from './game/format.js';
import { isDropOpen, showDrop } from './ui/dropfx.js';
import { RARITIES } from './game/constants.js';
import { rollItem, rollRelic } from './game/systems.js';
import { isDeathScreenOpen, showDeathScreen } from './ui/deathscreen.js';
import { isLifeScreenOpen } from './ui/lifescreens.js';
import { setWeatherPaused } from './ui/weather.js';

const loadEl = document.getElementById('load-screen');
if (loadEl) window.__DG_LOAD_HTML = loadEl.innerHTML;
const stopLoadAsh = loadEl ? attachBrandAsh(loadEl.querySelector('.ld-brand')) : null;
const loadFill = document.getElementById('ld-fill');
const loadFlare = document.getElementById('ld-flare');
const loadPct = document.getElementById('ld-pct');
const loadStatus = document.getElementById('ld-status');

function setLoadProgress(pct, text) {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  if (loadFill) loadFill.style.width = `${p}%`;
  if (loadFlare) {
    loadFlare.style.left = `${p}%`;
    loadFlare.classList.toggle('on', p > 1 && p < 100);
  }
  if (loadPct) loadPct.textContent = `${p}%`;
  if (text && loadStatus) loadStatus.textContent = text;
}

let spritesStageDone = false;
let preloadTimedOut = false;
// грузим весь PNG-пак ДО первой отрисовки, чтобы в игре никогда не появлялись заглушки
const preloadPromise = preloadSprites((done, total) => {
  if (!spritesStageDone && total > 0) {
    setLoadProgress(5 + (done / total) * 85, `Пробуждаем образы Бездны (${done}/${total})…`);
  }
}).catch(() => {});
await Promise.race([
  preloadPromise,
  new Promise(r => setTimeout(() => { preloadTimedOut = true; r(); }, 20000)),
]);
spritesStageDone = true;

setLoadProgress(92, 'Собираем Лагерь…');
setDevPrefsProvider(getPrefs);
const s = load() || newState();
ensureSpawn(s);
const initMax = heroMaxHp(s);
s.hero.hp = s.hero.hp > 0 ? Math.min(s.hero.hp, initMax) : initMax;

// отладочный доступ из консоли: DG.s, DG.click(), DG.spawn(), DG.tick(0.1), DG.fx(), DG.hitfx, DG.herofx, DG.heroAct()
window.DG = { s, click: () => clickAttack(s), spawn: () => spawn(s), tick: (dt) => tick(s, dt, heroMaxHp(s)), fx: playFx, hitfx: hitFxDebug, herofx: heroFxDebug, heroAct: triggerHeroPortraitAction };

setLoadProgress(96, 'Пробуждаем арену…');
initAsh();
initBrandAsh();
initFx();
initUI(s);
initEnemyHpBar(s);
initHeroFx(s);
initFps();
renderDynamic(s, heroMaxHp(s));
if (preloadTimedOut) {
  preloadPromise.then(() => { refreshArt(s); });
}

const _loadPreview = new URLSearchParams(location.search).get('load');
if (_loadPreview !== null && loadEl) {
  const p = Math.max(0, Math.min(100, Number(_loadPreview) || 75));
  setLoadProgress(p, 'Пробуждаем образы Бездны…');
} else {
  setLoadProgress(100, 'Пепел вспыхнул.');
  if (loadEl) {
    loadEl.classList.add('out');
    setTimeout(() => { if (stopLoadAsh) stopLoadAsh(); loadEl.remove(); }, 480);
  }
}

// оффлайн-прогресс: пепел тлеет, пока тебя нет (считается от обычного монстра зоны)
const away = applyOffline(s, autoDps);
if (away && (away.gold > 0 || away.xp > 0)) {
  logLine(`Пока тебя не было (${fmtTime(away.sec)}): ${assets.coin()}${fmt(away.gold)} и ${fmt(away.xp)} опыта`, 'loot');
  const ov = document.getElementById('overlay');
  ov.classList.remove('hidden');
  ov.innerHTML = `<div class="modal">
    <h2>Время шло без тебя</h2>
    <p class="sub">Тебя не было ${fmtTime(away.sec)}.</p>
    <p>Отряд добывал в твоё отсутствие (пепел тлеет вполовину силы):<br>
    ${assets.coin()} ${fmt(away.gold)} золота · ${fmt(away.xp)} опыта</p>
    <button class="btn gold" id="btn-away-ok">Продолжить путь</button>
  </div>`;
  document.getElementById('btn-away-ok').addEventListener('click', () => {
    ov.classList.add('hidden');
    ov.innerHTML = '';
  });
} else if (away && away.idle) {
  logLine('Пока тебя не было, было тихо. Отряда нет — золота нет.', '');
}

startLoop(s, {
  isPaused: isCombatUiPaused,
  onEvents: evts => handleEvents(s, evts),
  onTick: (dt, maxHp) => renderDynamic(s, maxHp),
  onError: err => logLine('Ошибка цикла: ' + err.message, 'boss'),
});

// страховка: пауза без окна, которое её снимет, — мир замер навсегда и удары не проходят
setInterval(() => {
  const ov = document.getElementById('overlay');
  if (s.storyPause && !s.crossroad && !s.compChoice && ov.classList.contains('hidden') && !isDropOpen() && !isDeathScreenOpen() && !isLifeScreenOpen()) s.storyPause = false;
}, 1000);

// автопауза фоновых слоёв (погода, пепел, анимации фона), пока арена перекрыта модалкой или полноэкранным экраном
const syncSceneCovered = () => {
  const ov = document.getElementById('overlay');
  const covered = (ov && !ov.classList.contains('hidden')) || isDeathScreenOpen() || isLifeScreenOpen();
  document.body.classList.toggle('scene-covered', covered);
  setWeatherPaused(covered);
};
if (typeof MutationObserver === 'function') {
  const ovEl = document.getElementById('overlay');
  if (ovEl) new MutationObserver(syncSceneCovered).observe(ovEl, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(syncSceneCovered).observe(document.body, { childList: true });
}
syncSceneCovered();

// обновление вкладок — раз в секунду, только пока вкладка на экране и арена не перекрыта модалкой
setInterval(() => { if (!document.hidden && !document.body.classList.contains('scene-covered')) renderTab(s); }, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { syncSceneCovered(); renderDynamic(s); renderTab(s); }
});

// пульс для локального скрытого сервера (--auto-exit): когда вкладка закрыта, сервер сам завершится
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
  const ping = () => fetch('/__ping', { cache: 'no-store' }).catch(() => {});
  ping();
  setInterval(ping, 10000);
  window.addEventListener('pagehide', () => {
    if (navigator.sendBeacon) navigator.sendBeacon('/__bye');
  });
}

save(s);
logLine('Ты снова здесь. Иди глубже.', 'lvl');

// Превью-режим для визуальной проверки дропа (?drop=epic|legendary|mythic|mythic_plus|relic)
const dropPreview = new URLSearchParams(location.search).get('drop');
if (dropPreview) {
  const ov = document.getElementById('overlay');
  if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  s.hero.classId = s.hero.classId || 'knight';
  s.zone = Math.max(25, s.zone || 25);
  renderDynamic(s);
  setTimeout(() => {
    const it = dropPreview === 'relic'
      ? rollRelic(s, s.zone)
      : rollItem(s, s.zone, RARITIES.find(r => r.id === dropPreview) || RARITIES[4], 'weapon');
    showDrop(s, it);
  }, 220);
}

// Превью-режим для визуальной проверки ударов (?fx=flight|hit|crit|super|super2|flurry)
const fxPreview = new URLSearchParams(location.search).get('fx');
if (fxPreview) {
  const ov = document.getElementById('overlay');
  if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  setTimeout(() => {
    hitFxDebug.manual(true);
    hitFxDebug.clear();
    if (fxPreview === 'flight') {
      playFx('crit');
      hitFxDebug.advance(0.05);
    } else if (fxPreview === 'hit') {
      playFx('hit');
      hitFxDebug.advance(0.14);
    } else if (fxPreview === 'crit') {
      playFx('crit');
      hitFxDebug.advance(0.2);
    } else if (fxPreview === 'super') {
      playFx('supercrit');
      hitFxDebug.advance(0.2);
    } else if (fxPreview === 'super2') {
      playFx('supercrit');
      hitFxDebug.advance(0.36);
    } else if (fxPreview === 'flurry') {
      for (let i = 0; i < 6; i++) {
        playFx('hit');
        hitFxDebug.advance(0.06);
      }
    }
  }, 250);
}

// Превью-режим для визуальной проверки эффектов урона и низкого HP (?herofx=hit|warn|crit|retreat)
const heroFxPreview = new URLSearchParams(location.search).get('herofx');
if (heroFxPreview) {
  const ov = document.getElementById('overlay');
  if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  s.hero.classId = 'knight';
  s.hero.mana = 100;
  s.zone = 3;
  s.runMaxZone = 3;
  renderDynamic(s);
  setTimeout(() => {
    if (heroFxPreview === 'hit') {
      heroFxDebug.hit(0.08, true);
      setInterval(() => heroFxDebug.hit(0.08, true), 900);
    } else if (heroFxPreview === 'warn') {
      heroFxDebug.setHpFrac(0.28);
      heroFxDebug.beat(0.95);
    } else if (heroFxPreview === 'crit') {
      heroFxDebug.setHpFrac(0.12);
      heroFxDebug.beat(1.2);
    } else if (heroFxPreview === 'retreat') {
      s.abilities.breath = 30;
      heroFxDebug.setHpFrac(0.14);
      heroFxDebug.beat(1.1);
    } else if (heroFxPreview === 'ward') {
      const mx = heroMaxHp(s);
      s.hero.hp = mx;
      s.ward = Math.round(mx * 0.42);
      s.talentRanks = { bl_ch_l: 1, ba_wl_cap: 1, as_wl_cap: 1 };
      s.talClicks = 4;
      s.manaSurgePool = 35;
    }
    renderDynamic(s);
  }, 350);
}

// Превью-режим портретов героя (?hero=hollow|knight|heretic|assassin|necromancer|fanatic|picker&mech=0..1&buff=rage|greed|breath|rise&faded=N)
const heroPreview = new URLSearchParams(location.search).get('hero');
if (heroPreview) {
  const qs = new URLSearchParams(location.search);
  const ov = document.getElementById('overlay');
  if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  if (heroPreview === 'picker') {
    s.hero.classId = null;
    s.hero.level = 12;
    s.rebirths = +(qs.get('rebirths') ?? 2);
    maybeShowClass(s);
  } else {
    s.hero.classId = heroPreview === 'hollow' ? null : heroPreview;
    s.hero.level = 25;
    s.lifetime.faded = +(qs.get('faded') || 0);
    const mech = Math.max(0, Math.min(1, parseFloat(qs.get('mech') || '0.75')));
    const mx = heroMaxHp(s);
    if (heroPreview === 'knight') s.hero.hp = Math.max(1, mx * (1 - mech * 0.85));
    else s.hero.hp = mx;
    if (heroPreview === 'heretic') s.hero.mana = Math.round(manaMax(s) * mech);
    if (heroPreview === 'assassin') { s.streak = Math.round(50 * mech); s.lastKillAt = s.lifetime.playSec; }
    if (heroPreview === 'necromancer') s.skeletons = Math.max(0, Math.round(12 * mech));
    if (heroPreview === 'fanatic') s.sacrifice = mech > 0 ? Math.round(Math.pow(10, mech * 6)) : 0;
    s.buffs.rageT = 0; s.buffs.greedT = 0; s.buffs.breathT = 0; s.buffs.riseT = 0;
    const buff = qs.get('buff');
    if (buff === 'rage') s.buffs.rageT = 10;
    if (buff === 'greed') s.buffs.greedT = 20;
    if (buff === 'breath') s.buffs.breathT = 5;
    if (buff === 'rise') s.buffs.riseT = 20;
    renderDynamic(s);
    const act = qs.get('act');
    if (act) setTimeout(() => triggerHeroPortraitAction(act, act === 'lvl' ? '#c9a227' : null), 180);
  }
}

// Превью экрана смерти (?death=1)
if (new URLSearchParams(location.search).get('death')) {
  setTimeout(() => showDeathScreen(s, { depth: 11, progressed: 10, deaths: 3, souls: 2, comfort: false, killer: { name: 'Страж: Ржавое Чудище Тины', zone: 11, boss: true } }), 120);
}

// Превью полосы опыта и уведомления о повышении уровня (?xp=bar|lvlup)
const xpPreview = new URLSearchParams(location.search).get('xp');
if (xpPreview) {
  const ov = document.getElementById('overlay');
  if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  s.hero.level = 8;
  s.hero.xp = 28;
  renderDynamic(s);
  if (xpPreview === 'lvlup') {
    setTimeout(() => {
      s.hero.level = 9;
      s.hero.xp = 12;
      s.hero.talentPoints = (s.hero.talentPoints || 0) + 1;
      handleEvents(s, [{ t: 'lvl', level: 9 }]);
      renderDynamic(s);
    }, 350);
  }
}

// Превью Мемориала Пепла (?memorial=1)
if (new URLSearchParams(location.search).get('memorial')) {
  s.souls = 4;
  s.memorial.slaughter = 3;
  s.memorial.greed = 1;
  s.lifetime.faded = 1;
  s.lifetime.kills = 103;
  s.lifetime.bossKills = 1;
  s.lifetime.deaths = 1;
  s.lifetime.bestZone = 7;
  s.lifetime.playSec = 1771;
  renderDynamic(s);
  setTimeout(() => document.getElementById('btn-memorial')?.click(), 220);
}

// Превью окна Настроек и Статистики (?settings=1|stats)
const settingsPreview = new URLSearchParams(location.search).get('settings');
if (settingsPreview) {
  s.lifetime.kills = 1284;
  s.lifetime.bossKills = 14;
  s.lifetime.clicks = 4920;
  s.lifetime.crits = 418;
  s.lifetime.casts = 63;
  s.lifetime.manaSpent = 1840;
  s.lifetime.deaths = 3;
  s.lifetime.faded = 2;
  s.lifetime.bestZone = 24;
  s.lifetime.maxLevel = 27;
  s.lifetime.goldEarned = 94200;
  s.lifetime.maxGold = 18450;
  s.lifetime.legs = 4;
  s.lifetime.sold = 87;
  s.lifetime.compLvls = 142;
  s.lifetime.talSpent = 26;
  s.lifetime.playSec = 4125;
  s.lifetime.classesPlayed = ['knight', 'assassin'];
  renderDynamic(s);
  setTimeout(() => {
    document.getElementById('btn-settings')?.click();
    if (settingsPreview === 'stats') {
      setTimeout(() => document.querySelector('[data-st-tab="stats"]')?.click(), 60);
    }
  }, 220);
}

// Превью Перекрёстка Бездны (?crx=1|2) и способностей боссов (?boss=std|orvik|myrna|null|nothing)
{
  const qs = new URLSearchParams(location.search);
  const crx = qs.get('crx');
  if (crx) {
    s.zone = 5;
    const sets = {
      '1': ['quiet', 'rich', 'cursed'],
      '2': ['greedy', 'holy', 'cursed2'],
      '3': ['bloody', 'fog', 'cursed'],
    };
    s.crossroad = { options: sets[crx] || sets['1'], timer: 25 };
    s.storyPause = true;
    renderDynamic(s);
  }
  const b = qs.get('boss');
  if (b) {
    const zMap = { std: 5, lords: 60, orvik: 10, sulma: 20, hrodgar: 30, myrna: 40, vaarn: 50, null: 60, nothing: 70 };
    s.zone = zMap[b] || 10;
    s.killsInZone = 10;
    spawn(s);
    if (s.monster) {
      s.monster.boss = true;
      if (b === 'std') s.monster.mechs = ['shield', 'rage', 'leech', 'window'];
      else if (b === 'lords') s.monster.mechs = ['noose', 'mire', 'oath', 'silence', 'ember', 'door', 'void'];
    }
    renderDynamic(s);
  }
  // Превью Скрижали талантов (?talents=blood|bastion|ash|path&cls=knight|heretic|assassin|necromancer|fanatic|hollow&lvl=N)
  const talPrev = qs.get('talents');
  if (talPrev) {
    const cls = qs.get('cls');
    const lvl = +(qs.get('lvl') || 80);
    s.hero.level = lvl;
    s.hero.classId = cls === 'hollow' ? null : (cls || 'knight');
    s.hero.talentPoints = Math.max(25, lvl - 1);
    s.talentRanks = {};
    if (qs.get('seeded') !== '0') {
      // немного вложенных узлов + левое крыло для проверки ветвления, 1-из-2, свечения связей и сводки
      Object.assign(s.talentRanks, {
        bl_root: 5, bl_r2_l: 5, bl_r2_r: 3, bl_r3_l: 4, bl_r3_m: 3, bl_wl1: 3, bl_ch_l: 1, bl_r5_l: 3, bl_ks_l: 1,
        ba_root: 5, ba_r2_l: 2,
      });
      s.hero.talentPoints = Math.max(18, lvl - 1 - Object.values(s.talentRanks).reduce((a, b) => a + b, 0));
    }
    renderDynamic(s);
    setTimeout(() => {
      document.getElementById('btn-talents')?.click();
      if (talPrev !== '1' && talPrev !== 'blood') {
        setTimeout(() => document.querySelector(`#overlay [data-tree="${talPrev}"]`)?.click(), 80);
      }
    }, 200);
  }
}
