// ============================================================================
// ЗВУК: движок + карта «событие игры → звук» + амбиент (ветер, дождь, гром, ложе биома).
// Ничего не грузится из сети: весь звук синтезируется в synth.js.
// Управление: кнопка в шапке (вкл/выкл + ползунок громкости), клавиша M. Настройки хранятся в localStorage.
// ============================================================================
import { createSynth } from './synth.js';
import { weatherHooks, getWeatherState } from './weather.js';
import { FLIGHT_MS } from './fx.js';
import { CONFIG } from '../game/constants.js';
import { cachedHeroMaxHp } from '../game/systems.js';
import { onAudioHeartbeat } from './herofx.js';
import { getBinds, isCapturingBind } from './prefs.js';

const KEY = 'darkgrind_audio_v1';
let ac = null, master = null, sfxBus = null, ambBus = null, synth = null, S = null;
let settings = { vol: 0.7, sfx: 1.0, amb: 0.55, uiSfx: true, muted: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* первый запуск */ }
if (typeof settings.sfx !== 'number' || Number.isNaN(settings.sfx)) settings.sfx = 1.0;
if (typeof settings.amb !== 'number' || Number.isNaN(settings.amb)) settings.amb = 0.55;
if (typeof settings.uiSfx !== 'boolean') settings.uiSfx = true;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* приватный режим */ } };
const audioListeners = new Set();
const notifyAudio = () => { const snap = getAudioSettings(); for (const fn of audioListeners) fn(snap); };

const last = {};                                    // антиспам: минимальный интервал между одинаковыми звуками, мс
function ok(name, gap) {
  const n = performance.now();
  if (n - (last[name] || 0) < gap) return false;
  last[name] = n; return true;
}

// ---------------------------------------------------------------------------
let audioStateRef = null;
function ensure(force = false) {
  if (ac) {
    if (ac.state === 'suspended' && !settings.muted && !document.hidden) ac.resume();
    if (!amb && !settings.muted && audioStateRef) { buildAmbience(); initWatchers(audioStateRef); }
    return true;
  }
  if (!force && settings.muted) return false;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ac = new AC({ latencyHint: 'interactive' });
  master = ac.createGain();
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
  sfxBus = ac.createGain(); ambBus = ac.createGain();
  sfxBus.gain.value = settings.sfx;
  ambBus.gain.value = settings.amb;
  sfxBus.connect(master); ambBus.connect(master); master.connect(comp); comp.connect(ac.destination);
  applyVolume();
  synth = createSynth(ac, sfxBus, ambBus);
  S = synth.S;
  if (!amb && audioStateRef) { buildAmbience(); initWatchers(audioStateRef); }
  if (synth.loadRealAudio) synth.loadRealAudio({ onRainReady: swapRainBuffer });
  return true;
}
function applyVolume() {
  if (!master) return;
  const v = settings.muted ? 0 : Math.pow(settings.vol, 1.6);   // громкость по восприятию, не линейно
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setTargetAtTime(v, ac.currentTime, 0.04);
  if (sfxBus) {
    sfxBus.gain.cancelScheduledValues(ac.currentTime);
    sfxBus.gain.setTargetAtTime(Math.pow(settings.sfx, 1.4), ac.currentTime, 0.04);
  }
  if (ambBus) {
    ambBus.gain.cancelScheduledValues(ac.currentTime);
    ambBus.gain.setTargetAtTime(settings.amb, ac.currentTime, 0.05);
  }
}

export function getAudioSettings() {
  return { vol: settings.vol, sfx: settings.sfx, amb: settings.amb, uiSfx: !!settings.uiSfx, muted: !!settings.muted };
}
export function onAudioChange(fn) {
  audioListeners.add(fn);
  return () => audioListeners.delete(fn);
}
export function toggleAudioMute() {
  settings.muted = !settings.muted; save();
  if (!settings.muted) ensure(true);
  applyVolume(); notifyAudio();
  if (ac) {
    if (settings.muted) ac.suspend && setTimeout(() => settings.muted && ac.suspend(), 300);
    else { ac.resume(); setTimeout(() => { if (settings.uiSfx) snd('uiClick'); }, 60); }
  }
}
export function setAudioVolume(v, preview = true) {
  settings.vol = Math.max(0, Math.min(1, Number(v) || 0));
  if (settings.vol > 0) settings.muted = false;
  if (!settings.muted) ensure(true);
  save(); applyVolume(); notifyAudio();
  if (ac && ac.state === 'suspended' && !settings.muted) ac.resume();
  if (preview) snd('coin', { v: 0.6 }, 140);
}
export function setSfxVolume(v, preview = true) {
  settings.sfx = Math.max(0, Math.min(1, Number(v) || 0));
  if (!settings.muted) ensure(true);
  save(); applyVolume(); notifyAudio();
  if (preview && settings.sfx > 0) snd('coin', { v: 0.6 }, 140);
}
export function setAmbienceVolume(v) {
  settings.amb = Math.max(0, Math.min(1, Number(v) || 0));
  if (!settings.muted) ensure(true);
  save(); applyVolume(); notifyAudio();
}
export function setUiSfx(enabled) {
  settings.uiSfx = !!enabled;
  save(); notifyAudio();
  if (settings.uiSfx && !settings.muted) { ensure(true); snd('uiClick', {}, 80); }
}
const live = () => ac && ac.state === 'running' && !settings.muted && settings.vol > 0;
// безопасный вызов звука
function snd(name, opts, gap = 0) {
  if (!ensure() || !live()) return;
  if (gap && !ok(name, gap)) return;
  try { S[name](opts || {}); } catch (e) { /* звук не должен ронять игру */ }
}

// Звуки Ока Бездны (7А + #6 далёкий рокот шторма + треск алой дуги): уважают громкость, mute и встроенный антиспам
export function playAbyssSfx(kind, opts = {}) {
  if (kind === 'poke') snd('abyssPoke', opts, 350);
  else if (kind === 'wrath') snd('abyssWrath', opts, 1400);
  else if (kind === 'awaken') snd('abyssAwaken', opts, 3000);
  else if (kind === 'rumble') snd('abyssRumble', opts, 1500);
  else if (kind === 'arc') snd('abyssArc', opts, 2800);
}

// ---------------------------------------------------------------------------
// СОБЫТИЯ ИГРЫ → ЗВУКИ (вызывается из render.handleEvents)
export function audioEvent(s, e) {
  switch (e.t) {
    case 'hit': {
      const impT = FLIGHT_MS * 0.82 / 1000;
      if (e.superCrit) {   // супер-крит: быстрый замах + веер разрезов и финальный разруб + стинг
        snd('swing', { crit: true, p: 1.2 }, 40);
        snd('impact', { t: impT, crit: true, superCrit: true, p: 1, v: 1.15 }, 40);
        snd('special', { t: impT + 0.11 }, 120);
        break;
      }
      const pitch = e.ability ? 0.85 : 1;
      snd('swing', { crit: !!e.crit, p: pitch }, 40);
      snd('impact', { t: impT, crit: !!e.crit, p: pitch, v: e.crit ? 1 : 0.9 }, 40);
      break;
    }
    case 'herohit': snd('hurt', { frac: e.frac }, 180); break;
    case 'heroshieldhit': snd('heroShieldHit', {}, 120); break;
    case 'lordimmune': snd('immuneHit', {}, 90); break;
    case 'lordoath': snd('lordMech', { kind: 'oath' }, 500); break;
    case 'lorddoor': snd('lordMech', { kind: 'door' }, 500); break;
    case 'lordnoose': snd('lordMech', { kind: 'noose' }, 500); break;
    case 'lordmire': snd('lordMech', { kind: 'mire' }, 500); break;
    case 'lordsilence': snd('lordMech', { kind: 'silence' }, 500); break;
    case 'talproc': {
      if (e.id === 'echo' || e.id === 'phantom') snd('talProc', { kind: e.id, v: 0.8 }, 70);
      else if (e.id === 'bleedPop') snd('talProc', { kind: 'bleedPop', v: 0.95 }, 120);
      else if (e.id === 'boneNova') snd('talProc', { kind: 'boneNova', v: 0.85 }, 160);
      else if (e.id === 'thorns' || e.id === 'thornsNova') snd('talProc', { kind: e.id, v: 0.75 }, 110);
      else if (e.id === 'goldCrit') snd('talProc', { kind: 'goldCrit', v: 0.55 }, 140);
      break;
    }
    case 'forge': {
      if (e.kind === 'hammer') snd('forgeHammer', { heavy: !!e.heavy }, 60);
      else if (e.kind === 'temperOk') snd('forgeTemperOk', {}, 80);
      else if (e.kind === 'temperFail') snd('forgeTemperFail', {}, 80);
      else if (e.kind === 'rune') snd('forgeRune', {}, 60);
      break;
    }
    case 'kill': snd('kill', { boss: !!e.boss }, 50); break;
    case 'gold': snd('coin', {}, 70); break;
    case 'autosell': snd('coin', { v: 0.7 }, 70); break;
    case 'autoloot': snd(e.mode === 'melt' ? 'loot' : 'coin', { rarity: 'common', v: 0.7 }, 70); break;
    case 'loot': {      // эпик и выше озвучивает окно добычи (dropfx.js) — с музыкой и в такт картинке
      const rr = e.item && e.item.rarity;
      if (rr === 'common' || rr === 'magic' || rr === 'rare') snd('loot', { rarity: rr }, 90);
      break;
    }
    case 'relic': break;
    case 'lvl': snd('lvl'); break;
    case 'skeleton': snd('bone', {}, 250); break;
    case 'talent': snd(e.kind === 'keystone' || e.kind === 'choice' ? 'talentKeystone' : 'talent', {}, 70); break;
    case 'talentRespec': snd('talentRespec', {}, 150); break;
    case 'rune': snd('rune', {}, 120); break;
    case 'threshold': snd('threshold', {}, 500); break;
    case 'cast': snd('cast', { id: e.id }); break;
    case 'sacrifice': snd('sacrifice'); break;
    case 'trial': snd('trial'); break;
    case 'secondchance': snd('secondChance'); break;
    case 'special': snd('special', {}, 120); break;
    case 'bossshield': snd('shield'); break;
    case 'shieldup': snd('shieldUp', {}, 400); break;
    case 'heroshieldend': snd('shield', { v: 0.6 }, 300); break;
    case 'shieldhit': snd('shieldTink', { pierce: !!e.pierce }, 90); break;
    case 'cursereward': snd('curse'); break;
    case 'compchosen': snd('uiChoice'); break;
    case 'story': snd('story'); break;
    case 'crossroad': snd('crossroad'); break;
    case 'zone': snd('zone', {}, 250); break;
    case 'die': snd('die'); break;
    default: break;
  }
}

// окно добычи (dropfx.js): нарастание и удар — в одном вызове, чтобы музыка совпала с картинкой
const DROP_IMP = { epic: 0.55, legendary: 1.05, mythic: 1.35, mythic_plus: 1.65, relic: 1.6 };
export function audioDrop(rarity, phase) {
  if (phase === 'open') { snd('dropRiser', { tier: rarity }); snd('dropImpact', { tier: rarity, t: DROP_IMP[rarity] || 0.55 }); }
  else if (phase === 'ready') snd('dropReady', {});
  else snd('dropClose', {});
}

// экран смерти (deathscreen.js): тиканье отсчёта и финальный колокольчик
export function audioDeathTick(v, total) { snd('deathTick', { k: total > 0 ? v / total : 0 }); }
export function audioDeathEnd(rich) { snd('deathChime', { rich }); }
// экраны угасания и перерождения (lifescreens.js)
export function audioFadeOpen() { snd('fadeOpen'); }
export function audioFadeEnd() { snd('fadeEnd'); }
export function audioRebirthOpen() { snd('rebirthOpen'); }
export function audioRebirthEnd() { snd('rebirthEnd'); }

// появление босса (вызывается из bossfx.js вместе с картинкой)
// гибель Владыки — тот же мотив, сыгранный задом наперёд
export function audioLordDeath(lord) {
  if (!lord) return;
  snd('lordMotif', { notes: [...lord.motif].reverse(), wave: lord.wave, hush: lord.id === 'myrna' }, 1500);
}
export function audioBossIntro(lord) {
  if (lord && lord.id === 'myrna') { snd('lordMotif', { notes: lord.motif, wave: lord.wave, hush: true }, 1500); return; } // хор молчит
  snd('bossRoar', {}, 1500);
  if (lord) snd('lordMotif', { notes: lord.motif, wave: lord.wave }, 1500);
}

// ---------------------------------------------------------------------------
// ИНТЕРФЕЙС: тактильные клики, вкладки, кузня, снаряжение, ритуалы, окна
const BUY_GOLD = new Set(['comp', 'comp10', 'compMax', 'camp']);
const SILENT_UI_ACTS = new Set(['sharp', 'flesh', 'forgeCrit', 'reforge', 'rerollAffix', 'craftGear', 'craftWpn', 'mem', 'patron', 'brand']);
function initUiSounds() {
  const unlock = () => {
    ensure();
    if (ac && ac.state === 'suspended' && !settings.muted && !document.hidden) ac.resume();
    if (ac && ac.state === 'running') {
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('touchend', unlock, true);
      document.removeEventListener('click', unlock, true);
      document.removeEventListener('keydown', unlock, true);
    }
  };
  document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  document.addEventListener('touchend', unlock, { capture: true, passive: true });
  document.addEventListener('click', unlock, { capture: true, passive: true });
  document.addEventListener('keydown', unlock, { capture: true, passive: true });

  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('button, .story-choice, .class-card, .pnode[data-act]');
    if (!b || b.id === 'btn-sound') return;
    if (!settings.uiSfx) return;
    if (b.disabled || b.classList.contains('cc-locked') || b.classList.contains('cant') || b.classList.contains('maxed')) { snd('uiDeny', {}, 120); return; }
    if (b.closest('#tabs')) { if (!b.classList.contains('active')) snd('uiTab', {}, 40); return; }
    if (b.classList.contains('story-choice') || b.classList.contains('class-card')) { snd('uiChoice'); return; }
    if (b.classList.contains('ab-btn')) return;                       // у способностей свой звук (cast)
    const id = b.id, act = b.dataset ? b.dataset.act : '';
    if (id === 'btn-fade-yes' || id === 'btn-rbi-go' || id === 'btn-reset-yes') { snd('uiRitual', {}, 120); return; }
    if (id === 'btn-hide-left' || id === 'btn-hide-right') { snd('uiSlide', { open: b.classList.contains('collapsed') }, 60); return; }
    if (id === 'btn-farm') { snd('uiLock', { locked: !b.classList.contains('active') }, 60); return; }
    if (id === 'btn-zprev' || id === 'btn-znext') { snd('uiZoneNav', { dir: id === 'btn-znext' ? 1 : -1 }, 50); return; }
    if (id === 'btn-sell-yes') { snd('uiSell', { all: true }, 90); return; }
    if (id === 'btn-melt-yes') { snd('uiMelt', { all: true }, 120); return; }
    if (SILENT_UI_ACTS.has(act)) return;                              // свой мгновенный звук в render.js (Кузня / Руны)
    if (BUY_GOLD.has(act)) { snd('uiBuy', { multi: act === 'comp10' || act === 'compMax' }, 50); return; }
    if (act === 'equipItem' || act === 'equipBest') { snd('uiEquip', { best: act === 'equipBest' }, 60); return; }
    if (act === 'unequipSlot' || act === 'unequipRelic') { snd('uiUnequip', {}, 60); return; }
    if (act === 'sellItem') { snd('uiSell', {}, 60); return; }
    if (act === 'meltItem') { snd('uiMelt', {}, 80); return; }
    snd('uiClick', {}, 30);
  }, { capture: true, passive: true });

  // окна: открытие/закрытие #overlay
  const ov = document.getElementById('overlay');
  if (ov) {
    let wasOpen = !ov.classList.contains('hidden');
    new MutationObserver(() => {
      const open = !ov.classList.contains('hidden');
      if (open && !wasOpen) snd(ov.querySelector('.modal-class') ? 'classOpen' : 'uiOpen', {}, 100);
      else if (!open && wasOpen) snd('uiClose', {}, 100);
      wasOpen = open;
    }).observe(ov, { attributes: true, attributeFilter: ['class'] });
  }
}

// ---------------------------------------------------------------------------
// АМБИЕНТ: ветер + дождь следуют погоде из weather.js; ложе биома и реверберация кроссфейдятся
let amb = null;      // { wind, rain, bed:{key,gain,nodes,timers}, ... }
function loopNoise(kind) {
  const src = ac.createBufferSource(); src.buffer = synth.NOISE[kind] || synth.NOISE.pink; src.loop = true;
  src.start(0, Math.random() * 4.5); return src;
}
function buildAmbience() {
  const wsrc = loopNoise('brown'), wbp = ac.createBiquadFilter(), wg = ac.createGain();
  wbp.type = 'bandpass'; wbp.frequency.value = 340; wbp.Q.value = 0.65; wg.gain.value = 0;
  wsrc.connect(wbp); wbp.connect(wg); wg.connect(ambBus);
  const wpan = ac.createStereoPanner ? ac.createStereoPanner() : null;
  if (wpan) { wg.disconnect(); wg.connect(wpan); wpan.connect(ambBus); }

  // Настоящий стерео-дождь (CC0 полевая запись assets/audio/rain_loop.mp3), бесшовный луп без LFO «вьюги»
  const rsrc = loopNoise('rain'), rhp = ac.createBiquadFilter(), rlp = ac.createBiquadFilter(), rg = ac.createGain();
  rhp.type = 'highpass'; rhp.frequency.value = 130; rlp.type = 'lowpass'; rlp.frequency.value = 9000; rg.gain.value = 0;
  rsrc.connect(rhp); rhp.connect(rlp); rlp.connect(rg); rg.connect(ambBus);

  const bsrc = loopNoise('brown'), blp = ac.createBiquadFilter(), bg = ac.createGain();   // тихая влажная подложка только за витражами Собора
  blp.type = 'lowpass'; blp.frequency.value = 220; bg.gain.value = 0;
  bsrc.connect(blp); blp.connect(bg); bg.connect(ambBus);

  amb = { wg, wbp, wpan, rsrc, rg, rhp, rlp, bg, bed: null, t: 0 };
}

function swapRainBuffer(buf) {
  if (!ac || !amb || !amb.rhp || !buf) return;
  try {
    const next = ac.createBufferSource();
    next.buffer = buf;
    next.loop = true;
    next.connect(amb.rhp);
    next.start(0, Math.random() * Math.max(0.1, buf.duration - 0.5));
    const old = amb.rsrc;
    amb.rsrc = next;
    if (old) { try { old.stop(); old.disconnect(); } catch (e) {} }
  } catch (e) {}
}

function setBed(key) {
  if (amb.bed && amb.bed.key === key) return;
  if (synth && synth.setReverb) {
    synth.setReverb(key === 'a' ? 'abyss' : (key === 'b3' || key === 'b5') ? 'cathedral' : 'open');
  }
  const old = amb.bed;
  if (old) {
    old.gain.gain.setTargetAtTime(0, ac.currentTime, 0.8);
    old.timers.forEach(clearTimeout); old.timers.length = 0;
    setTimeout(() => { old.nodes.forEach(n => { try { n.stop && n.stop(); n.disconnect(); } catch (e) { /* уже остановлен */ } }); old.gain.disconnect(); }, 4500);
  }
  const gain = ac.createGain(); gain.gain.value = 0; gain.connect(ambBus);
  gain.gain.setTargetAtTime(1, ac.currentTime + 0.2, 1.4);
  const nodes = [], timers = [];
  const osc = (type, f, g, lp) => {
    const o = ac.createOscillator(); o.type = type; o.frequency.value = f;
    const gg = ac.createGain(); gg.gain.value = g; let n = o;
    if (lp) { const l = ac.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = lp; o.connect(l); n = l; }
    n.connect(gg); gg.connect(gain); o.start(); nodes.push(o); return { o, gg };
  };
  const lfo = (target, freq, depth) => {                       // медленная модуляция параметра
    const l = ac.createOscillator(); l.frequency.value = freq; const lg = ac.createGain(); lg.gain.value = depth;
    l.connect(lg); lg.connect(target); l.start(); nodes.push(l);
  };
  const every = (fn, a, b) => {
    const idx = timers.length;
    timers.push(0);
    const loop = () => {
      if (!amb || amb.bed !== bed) return;
      if (live() && !document.hidden) fn();
      timers[idx] = setTimeout(loop, a + Math.random() * (b - a));
    };
    timers[idx] = setTimeout(loop, a + Math.random() * (b - a));
  };
  const bed = { key, gain, nodes, timers };
  const rnd = synth.rnd;

  if (key === 'b0') {                                           // Мёртвый лес: ночной гул чащи, скрип деревьев, цепь фонаря слева, редкий сыч
    const n = loopNoise('pink'), lp = ac.createBiquadFilter(), ng = ac.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 240; ng.gain.value = 0.045;
    n.connect(lp); lp.connect(ng); ng.connect(gain); nodes.push(n);
    lfo(lp.frequency, 0.08, 85);
    every(() => S.treeCreak({ pan: rnd(-0.8, 0.8), v: rnd(0.55, 1.0) }), 9000, 22000);
    every(() => S.lanternChain({ pan: -0.45, v: rnd(0.5, 0.9) }), 18000, 38000);
    every(() => S.owl({ pan: rnd(-0.85, 0.85), v: rnd(0.45, 0.85) }), 26000, 56000);
  } else if (key === 'b1') {                                    // Гнилые топи: органические жабы, бульканье воды, влажный камыш
    const n = loopNoise('pink'), bp = ac.createBiquadFilter(), ng = ac.createGain();
    bp.type = 'bandpass'; bp.frequency.value = 1150; bp.Q.value = 1.6; ng.gain.value = 0.016;
    n.connect(bp); bp.connect(ng); ng.connect(gain); nodes.push(n);
    lfo(bp.frequency, 0.14, 320);
    every(() => S.frog({ pan: rnd(-0.85, 0.85), v: rnd(0.55, 1.0) }), 2600, 7500);
    every(() => S.swampBubble({ pan: rnd(-0.8, 0.8), v: rnd(0.45, 0.9) }), 3500, 10000);
  } else if (key === 'b2') {                                    // Забытый погост: траурный дрон, скрип кованой ограды, далёкий соборный колокол с утёса
    osc('sine', 55, 0.045, 0); osc('sine', 82.4, 0.026, 0); osc('sine', 58.3, 0.014, 0);
    lfo(gain.gain, 0.06, 0.14);
    every(() => S.gateCreak({ pan: rnd(-0.75, 0.75), v: rnd(0.5, 0.95) }), 16000, 36000);
    every(() => S.farBell({ v: rnd(0.4, 0.7), lp: 650, pan: rnd(-0.35, 0.35) }), 28000, 58000);
  } else if (key === 'b3') {                                    // Осквернённый собор: мрачный фригийский хор-орган, капли со сводов, цепи кадил, колокол
    for (const [f, g] of [[73.4, 0.032], [110, 0.024], [146.8, 0.016], [155.6, 0.012]]) {
      const x = osc('sawtooth', f, g, 460); x.o.detune.value = rnd(-9, 9); lfo(x.gg.gain, rnd(0.04, 0.1), g * 0.45);
    }
    every(() => S.vaultDrip({ pan: rnd(-0.85, 0.85), v: rnd(0.45, 0.9) }), 2200, 6800);
    every(() => S.censerChain({ pan: rnd(-0.6, 0.6), v: rnd(0.5, 0.9) }), 13000, 28000);
    every(() => S.farBell({ v: rnd(0.55, 0.9), lp: 1700, pan: rnd(-0.3, 0.3) }), 18000, 38000);
  } else if (key === 'b4') {                                    // Пепелище: глубокий жар земли, мягкое потрескивание углей, надлом обугленных стволов
    const f = loopNoise('brown'), lp = ac.createBiquadFilter(), fg = ac.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 260; fg.gain.value = 0.14;
    f.connect(lp); lp.connect(fg); fg.connect(gain); nodes.push(f);
    lfo(fg.gain, 0.13, 0.04);
    every(() => S.crackle({ v: rnd(0.5, 1.05) }), 320, 1450);
    every(() => S.charredSnap({ pan: rnd(-0.8, 0.8), v: rnd(0.55, 0.95) }), 14000, 32000);
  } else if (key === 'b5') {                                    // Врата Бездны: биения пустоты, кристаллический рунный гул, сдвиг парящего обсидиана, шёпот
    const a = osc('sine', 40.9, 0.065, 0), b = osc('sine', 41.5, 0.055, 0); lfo(a.gg.gain, 0.09, 0.02);
    for (const [f, g] of [[311.1, 0.009], [466.2, 0.006], [622.3, 0.004]]) {
      const r = osc('sine', f, g, 0); lfo(r.gg.gain, rnd(0.06, 0.13), g * 0.6);
    }
    every(() => S.stoneShift({ pan: rnd(-0.85, 0.85), v: rnd(0.55, 0.95) }), 14000, 28000);
    every(() => S.whisper({ pan: rnd(-0.9, 0.9), v: 0.75 }), 10000, 22000);
  } else {                                                      // Бездна: суб-гул + медленный прибой багрового моря + плазменный гул крестов + шёпот
    osc('sine', 36, 0.052, 0); osc('sine', 54.3, 0.026, 0);
    // багровое море: сверхмедленный тяжёлый прибой у обсидиановых скал
    const sea = loopNoise('pink'), slp = ac.createBiquadFilter(), sg = ac.createGain();
    slp.type = 'lowpass'; slp.frequency.value = 230; sg.gain.value = 0.055;
    sea.connect(slp); slp.connect(sg); sg.connect(gain); nodes.push(sea);
    lfo(slp.frequency, 0.075, 105); lfo(sg.gain, 0.075, 0.022);
    // тихий плазменный гул алых крестов (без утомляющего синуса 880 Гц!)
    const cr1 = osc('sawtooth', 110, 0.008, 300), cr2 = osc('sawtooth', 165, 0.005, 320);
    cr1.o.detune.value = -6; cr2.o.detune.value = 6;
    lfo(cr1.gg.gain, 0.18, 0.003);
    every(() => S.whisper({ pan: rnd(-1, 1), v: 0.85 }), 11000, 24000);
  }
  amb.bed = bed;
}

const thunderTimers = new Set();
function updateAmbience() {
  if (!ac || !amb || !live() || document.hidden) return;
  const w = getWeatherState();
  const t = ac.currentTime, tc = 0.6;
  const wf = w.windBase > 3 ? Math.min(3.2, w.wind / w.windBase) : 0;
  // В Бездне безветрие; в Соборе тихий сквозняк; во время дождя приглушаем ветер, чтобы не было эффекта «вьюги»
  const rainDuck = w.rain > 0.15 ? (1 - Math.min(0.55, w.rain * 0.55)) : 1;
  const windGain = w.windBase <= 3 ? 0.002 : w.windowRain ? (0.010 + wf * 0.014) : (0.032 + wf * 0.042) * rainDuck;
  amb.wg.gain.setTargetAtTime(windGain, t, tc);
  amb.wbp.frequency.setTargetAtTime(w.windowRain ? (420 + wf * 120) : (210 + wf * 180), t, tc);
  if (amb.wpan) amb.wpan.pan.setTargetAtTime(Math.sin(performance.now() / 9000) * 0.5, t, 1);

  // 3 профиля настоящего полевого дождя (CC0 rain_loop.mp3):
  // Собор за витражами (глухой LP ~950 Гц), Топи (широкий живой ~10.5 кГц), Лес (мягкий на листве ~8.2 кГц)
  const rScale = Math.min(1.35, 0.78 + 0.22 * (w.rainScale || 1));
  const rOpen = 0.78 + 0.22 * Math.min(1, w.rain);
  const rLpTarget = w.windowRain ? (820 + w.rain * 240) : (w.key === 'b1' ? 10500 : 8200) * rOpen;
  const rHpTarget = w.windowRain ? 110 : 130;
  amb.rlp.frequency.setTargetAtTime(rLpTarget, t, 0.9);
  amb.rhp.frequency.setTargetAtTime(rHpTarget, t, 0.9);
  const rainMul = w.windowRain ? 0.42 : 0.56;
  amb.rg.gain.setTargetAtTime(w.rain * rainMul * rScale, t, 1.2);
  // На улице чистый живой дождь без искусственного коричневого гула; в Соборе — глухой отзвук стен
  amb.bg.gain.setTargetAtTime(w.windowRain ? (Math.pow(w.rain, 1.8) * 0.045 * rScale) : 0, t, 1.2);
  if (w.key) setBed(w.key[0] === 'a' ? 'a' : w.key);
}

// ---------------------------------------------------------------------------
// СЛЕЖКА ЗА СОСТОЯНИЕМ: сердцебиение при низком HP, амбиент и живые капли дождя
function initWatchers(s) {
  let beat = 0;
  let ambTicks = 0;
  setInterval(() => {
    if (!ac || !live() || document.hidden) return;
    const maxHp = cachedHeroMaxHp(s) || 1;
    const hp = s.hero.hp;
    const frac = hp / maxHp;
    beat -= 0.1;
    if (frac < 0.28 && hp > 0 && beat <= 0) {
      const power = 0.7 + (0.28 - frac) * 2;
      snd('heartbeat', { v: power });
      onAudioHeartbeat(power);
      beat = 0.6 + frac * 2.2;
    }
    if (++ambTicks >= 4) {
      ambTicks = 0;
      updateAmbience();
    }
  }, 100);

  weatherHooks.onBolt = (xNorm = 0, isWindow = false) => {
    if (!live() || document.hidden) return;
    const far = synth.rnd(1, 3.0);
    const id = setTimeout(() => { thunderTimers.delete(id); snd('thunder', { far, v: 1, pan: xNorm, indoor: isWindow }); }, far * 380);
    thunderTimers.add(id);
  };
  weatherHooks.onFlock = (kind, n, dir, isDeep = false) => {
    if (!live() || document.hidden) return;
    const basePan = dir > 0 ? -0.55 : 0.55;
    for (let i = 0; i < Math.min(n, 4); i++) {
      setTimeout(() => {
        if (!live() || document.hidden) return;
        const p = Math.max(-0.85, Math.min(0.85, basePan + dir * i * 0.25 + synth.rnd(-0.15, 0.15)));
        if (kind === 'crow') snd('caw', { pan: p, p: synth.rnd(0.86, 1.14), v: synth.rnd(0.55, 0.92), deep: isDeep });
        else snd('screech', { pan: p, v: synth.rnd(0.55, 0.9) });
      }, i * synth.rnd(280, 720));
    }
  };
  weatherHooks.onGust = (biomeKey, strength = 2) => {
    if (!live() || document.hidden) return;
    const v = Math.min(1, 0.45 + strength * 0.18);
    const pan = synth.rnd(-0.65, 0.65);
    if (biomeKey === 'b0') snd('windGust', { kind: 'leaves', v, pan }, 4500);
    else if (biomeKey === 'b2') snd('windGust', { kind: Math.random() < 0.55 ? 'stone' : 'leaves', v, pan }, 4500);
    else if (biomeKey === 'b3') snd('windGust', { kind: 'stone', v: v * 0.72, pan }, 5500);
    else if (biomeKey === 'b4') snd('windGust', { kind: 'ash', v, pan }, 4500);
  };
}

// ---------------------------------------------------------------------------
// ГОРЯЧАЯ КЛАВИША ЗВУКА (M) И ПАУЗА ПРИ СВОРАЧИВАНИИ ВКЛАДКИ (настройки звука — в окне шестерёнки)
function initControl() {
  document.addEventListener('keydown', (e) => {
    if (isCapturingBind()) return;
    const muteCode = getBinds().mute;
    if (muteCode && e.code === muteCode && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) { toggleAudioMute(); e.preventDefault(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) ac.suspend(); else if (!settings.muted) ac.resume();
  });
}

export function initAudio(s) {
  audioStateRef = s;
  initControl();
  initUiSounds();
  const boot = () => {
    if (settings.muted) return;
    if (!ensure()) return;
    document.removeEventListener('pointerdown', boot, true);
    document.removeEventListener('touchend', boot, true);
    document.removeEventListener('click', boot, true);
    document.removeEventListener('keydown', boot, true);
  };
  document.addEventListener('pointerdown', boot, true);
  document.addEventListener('touchend', boot, true);
  document.addEventListener('click', boot, true);
  document.addEventListener('keydown', boot, true);
}
