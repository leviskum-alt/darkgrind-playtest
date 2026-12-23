// Пользовательские настройки графики и отображения (localStorage).
export const DEFAULT_BINDS = {
  ab1: 'Digit1',
  ab2: 'Digit2',
  ab3: 'Digit3',
  ab4: 'Digit4',
  ab5: 'Digit5',
  attack: 'Space',
  pause: 'KeyP',
  gear: 'KeyI',
  talents: 'KeyT',
  memorial: 'KeyB',
  zonePrev: 'ArrowLeft',
  zoneNext: 'ArrowRight',
  farmLock: 'KeyF',
  mute: 'KeyM',
  fullscreen: 'F11',
};

export const DEFAULT_UI_THEME = {
  preset: 'steel',
  panelColor: '#07080c',
  cardColor: '#0c0e14',
  borderColor: '#9aa8c0',
  textColor: '#d6dee9',
  dimColor: '#9aa6b8',
  accentColor: '#d43c32',
  panelAlpha: 72,
  cardAlpha: 54,
  borderAlpha: 22,
  blur: 6,
  gradMode: 'none', // 'none' | 'vertical' | 'radial' | 'diagonal'
  gradColor: '#1a2233',
  gradStrength: 35,
  material: 'glass', // 'glass' | 'matte' | 'obsidian' | 'metal' | 'engraved' | 'bloodstone'
  radius: 0,
  borderWidth: 1,
};

export const UI_PRESETS = [
  {
    id: 'steel', name: 'Пепел и Сталь',
    theme: { ...DEFAULT_UI_THEME, preset: 'steel' },
  },
  {
    id: 'obsidian', name: 'Обсидиан',
    theme: {
      ...DEFAULT_UI_THEME, preset: 'obsidian',
      panelColor: '#030406', cardColor: '#07090d', borderColor: '#8d9cb5',
      textColor: '#dde5f0', dimColor: '#8f9bb0', accentColor: '#d43c32',
      panelAlpha: 86, cardAlpha: 72, borderAlpha: 20, blur: 4,
      gradMode: 'vertical', gradColor: '#111622', gradStrength: 28,
      material: 'obsidian', radius: 0, borderWidth: 1,
    },
  },
  {
    id: 'cathedral', name: 'Кровавый Собор',
    theme: {
      ...DEFAULT_UI_THEME, preset: 'cathedral',
      panelColor: '#0b0608', cardColor: '#130b0e', borderColor: '#9e8890',
      textColor: '#e2d9dc', dimColor: '#a69399', accentColor: '#df3d33',
      panelAlpha: 78, cardAlpha: 60, borderAlpha: 24, blur: 7,
      gradMode: 'radial', gradColor: '#3a1116', gradStrength: 42,
      material: 'bloodstone', radius: 2, borderWidth: 1,
    },
  },
  {
    id: 'frosted', name: 'Дымчатое Стекло',
    theme: {
      ...DEFAULT_UI_THEME, preset: 'frosted',
      panelColor: '#090d14', cardColor: '#101622', borderColor: '#b4c6e0',
      textColor: '#e4ecf7', dimColor: '#9eb0c9', accentColor: '#d43c32',
      panelAlpha: 48, cardAlpha: 38, borderAlpha: 26, blur: 12,
      gradMode: 'diagonal', gradColor: '#1f2d42', gradStrength: 34,
      material: 'glass', radius: 4, borderWidth: 1,
    },
  },
  {
    id: 'forged', name: 'Кованая Сталь',
    theme: {
      ...DEFAULT_UI_THEME, preset: 'forged',
      panelColor: '#0b0d12', cardColor: '#131720', borderColor: '#a8b8d0',
      textColor: '#dfe7f2', dimColor: '#96a5ba', accentColor: '#e04838',
      panelAlpha: 82, cardAlpha: 68, borderAlpha: 30, blur: 5,
      gradMode: 'diagonal', gradColor: '#252e3f', gradStrength: 46,
      material: 'metal', radius: 0, borderWidth: 1,
    },
  },
  {
    id: 'bone', name: 'Старая Кость',
    theme: {
      ...DEFAULT_UI_THEME, preset: 'bone',
      panelColor: '#0b0a09', cardColor: '#14120f', borderColor: '#b5a482',
      textColor: '#ddd3be', dimColor: '#a39780', accentColor: '#c9a227',
      panelAlpha: 78, cardAlpha: 62, borderAlpha: 24, blur: 6,
      gradMode: 'vertical', gradColor: '#241e16', gradStrength: 34,
      material: 'engraved', radius: 0, borderWidth: 1,
    },
  },
];

const UI_GRAD_MODES = new Set(['none', 'vertical', 'radial', 'diagonal']);
const UI_MATERIALS = new Set(['glass', 'matte', 'obsidian', 'metal', 'engraved', 'bloodstone']);
const isHex = (v) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
const hexToRgb = (hex) => {
  const h = isHex(hex) ? hex : '#07080c';
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
};
const rgbaStr = (hex, a) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
};
const clampRange = (v, lo, hi, fb) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fb;
};

const KEY = 'darkgrind_prefs_v1';
const DEFAULTS = {
  fxQuality: 'high', // 'low' | 'mid' | 'high'
  showFps: true,
  showWeather: true,
  rainIntensity: 100,
  showDmg: true,
  screenShake: true,
  showTips: true,
  dropReveal: true,
  hideLeftPanel: false,
  hideRightPanel: false,
  devCritOn: false,
  devCritVal: 100,
  devSuperCritOn: false,
  devSuperCritVal: 100,
  devBg: '',
  devInfRain: false,
  devAbyssEclipse: false,
  devAbyssSoot: false,
  devAbyssFlash: false,
  devInfGold: false,
  devInfSteel: false,
  devGodMode: false,
  devInfMana: false,
  devNoCd: false,
  binds: { ...DEFAULT_BINDS },
  uiTheme: { ...DEFAULT_UI_THEME },
};
const QUALITIES = new Set(['low', 'mid', 'high']);
const BG_KEYS = new Set(['', 'b0', 'b1', 'b2', 'b3', 'b4', 'b5', 'a']);
const clampPct = v => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
const clampRain = v => Math.max(25, Math.min(400, Math.round(Number(v) || 100)));

const prefs = { ...DEFAULTS, binds: { ...DEFAULT_BINDS }, uiTheme: { ...DEFAULT_UI_THEME } };
function sanitizeUiTheme(raw) {
  const t = { ...DEFAULT_UI_THEME };
  if (!raw || typeof raw !== 'object') return t;
  if (typeof raw.preset === 'string') t.preset = raw.preset;
  for (const k of ['panelColor', 'cardColor', 'borderColor', 'textColor', 'dimColor', 'accentColor', 'gradColor']) {
    if (isHex(raw[k])) t[k] = raw[k].toLowerCase();
  }
  t.panelAlpha = clampRange(raw.panelAlpha, 15, 100, t.panelAlpha);
  t.cardAlpha = clampRange(raw.cardAlpha, 10, 100, t.cardAlpha);
  t.borderAlpha = clampRange(raw.borderAlpha, 0, 90, t.borderAlpha);
  t.blur = clampRange(raw.blur, 0, 20, t.blur);
  t.gradStrength = clampRange(raw.gradStrength, 0, 100, t.gradStrength);
  t.radius = clampRange(raw.radius, 0, 12, t.radius);
  t.borderWidth = raw.borderWidth === 2 || raw.borderWidth === '2' ? 2 : 1;
  if (UI_GRAD_MODES.has(raw.gradMode)) t.gradMode = raw.gradMode;
  if (UI_MATERIALS.has(raw.material)) t.material = raw.material;
  return t;
}
try {
  const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
  if (raw && typeof raw === 'object') {
    if (QUALITIES.has(raw.fxQuality)) prefs.fxQuality = raw.fxQuality;
    else if (raw.lowFx === true) prefs.fxQuality = 'low';
    if (typeof raw.showFps === 'boolean') prefs.showFps = raw.showFps;
    if (typeof raw.showWeather === 'boolean') prefs.showWeather = raw.showWeather;
    else if (typeof raw.showAsh === 'boolean') prefs.showWeather = raw.showAsh;
    if (typeof raw.rainIntensity === 'number') prefs.rainIntensity = clampRain(raw.rainIntensity);
    if (typeof raw.showDmg === 'boolean') prefs.showDmg = raw.showDmg;
    if (typeof raw.screenShake === 'boolean') prefs.screenShake = raw.screenShake;
    if (typeof raw.showTips === 'boolean') prefs.showTips = raw.showTips;
    if (typeof raw.dropReveal === 'boolean') prefs.dropReveal = raw.dropReveal;
    if (typeof raw.hideLeftPanel === 'boolean') prefs.hideLeftPanel = raw.hideLeftPanel;
    if (typeof raw.hideRightPanel === 'boolean') prefs.hideRightPanel = raw.hideRightPanel;
    if (typeof raw.devCritOn === 'boolean') prefs.devCritOn = raw.devCritOn;
    if (typeof raw.devCritVal === 'number') prefs.devCritVal = clampPct(raw.devCritVal);
    if (typeof raw.devSuperCritOn === 'boolean') prefs.devSuperCritOn = raw.devSuperCritOn;
    if (typeof raw.devSuperCritVal === 'number') prefs.devSuperCritVal = clampPct(raw.devSuperCritVal);
    if (typeof raw.devBg === 'string' && BG_KEYS.has(raw.devBg)) prefs.devBg = raw.devBg;
    if (typeof raw.devInfRain === 'boolean') prefs.devInfRain = raw.devInfRain;
    if (typeof raw.devAbyssEclipse === 'boolean') prefs.devAbyssEclipse = raw.devAbyssEclipse;
    if (typeof raw.devAbyssSoot === 'boolean') prefs.devAbyssSoot = raw.devAbyssSoot;
    if (typeof raw.devAbyssFlash === 'boolean') prefs.devAbyssFlash = raw.devAbyssFlash;
    if (typeof raw.devInfGold === 'boolean') prefs.devInfGold = raw.devInfGold;
    if (typeof raw.devInfSteel === 'boolean') prefs.devInfSteel = raw.devInfSteel;
    if (typeof raw.devGodMode === 'boolean') prefs.devGodMode = raw.devGodMode;
    if (typeof raw.devInfMana === 'boolean') prefs.devInfMana = raw.devInfMana;
    if (typeof raw.devNoCd === 'boolean') prefs.devNoCd = raw.devNoCd;
    if (raw.binds && typeof raw.binds === 'object') {
      for (const k of Object.keys(DEFAULT_BINDS)) {
        if (typeof raw.binds[k] === 'string') prefs.binds[k] = raw.binds[k];
      }
      if (prefs.binds.zonePrev === 'BracketLeft' && prefs.binds.zoneNext === 'BracketRight') {
        prefs.binds.zonePrev = 'ArrowLeft';
        prefs.binds.zoneNext = 'ArrowRight';
      }
    }
    if (raw.uiTheme && typeof raw.uiTheme === 'object') {
      prefs.uiTheme = sanitizeUiTheme(raw.uiTheme);
    }
  }
} catch (e) { /* приватный режим */ }

let bindCapturing = false;
export function setBindCapturing(v) { bindCapturing = !!v; }
export function isCapturingBind() { return bindCapturing; }

export function getBinds() {
  return { ...prefs.binds };
}

export function setBind(action, code) {
  if (!(action in DEFAULT_BINDS)) return;
  const c = typeof code === 'string' ? code : '';
  if (c) {
    for (const k of Object.keys(prefs.binds)) {
      if (k !== action && prefs.binds[k] === c) prefs.binds[k] = '';
    }
  }
  if (prefs.binds[action] === c) return;
  prefs.binds[action] = c;
  save();
  for (const fn of listeners) fn(getPrefs());
}

export function resetBinds() {
  prefs.binds = { ...DEFAULT_BINDS };
  save();
  for (const fn of listeners) fn(getPrefs());
}

const KEY_LABELS = {
  Space: 'Space',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  Backslash: '\\',
  Tab: 'Tab',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

export function formatKeyCode(code) {
  if (!code) return '—';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num' + code.slice(6);
  return code;
}

const listeners = new Set();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* приватный режим */ }
}

function buildSurfaceBg(baseHex, alphaPct, gradMode, gradHex, gradStrength) {
  const a = alphaPct / 100;
  const base = rgbaStr(baseHex, a);
  const s = (gradStrength / 100) * Math.min(1, a + 0.18);
  if (gradMode === 'none' || s <= 0.01) return base;
  const g1 = rgbaStr(gradHex, Math.min(0.95, s * 0.85));
  const g2 = rgbaStr(gradHex, 0);
  if (gradMode === 'vertical') return `linear-gradient(180deg, ${g1} 0%, ${base} 55%, ${rgbaStr(baseHex, Math.min(1, a + 0.08))} 100%)`;
  if (gradMode === 'diagonal') return `linear-gradient(135deg, ${g1} 0%, ${base} 58%, ${rgbaStr(baseHex, Math.min(1, a + 0.08))} 100%)`;
  if (gradMode === 'radial') return `radial-gradient(ellipse 90% 60% at 50% 0%, ${g1}, ${g2} 72%), ${base}`;
  return base;
}

export function applyUiTheme() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const t = prefs.uiTheme || DEFAULT_UI_THEME;
  const root = document.documentElement.style;
  const pA = t.panelAlpha / 100;
  const cA = t.cardAlpha / 100;
  const bA = t.borderAlpha / 100;

  root.setProperty('--panel', t.panelColor);
  root.setProperty('--panel2', t.cardColor);
  root.setProperty('--bone', t.textColor);
  root.setProperty('--dim', t.dimColor);
  root.setProperty('--line', rgbaStr(t.borderColor, Math.max(0.08, bA * 1.05)));
  root.setProperty('--silver-line', rgbaStr(t.borderColor, bA));
  root.setProperty('--ui-border', rgbaStr(t.borderColor, bA));
  root.setProperty('--ui-border-card', rgbaStr(t.borderColor, Math.max(0, bA * 0.92)));
  root.setProperty('--ui-border-hi', rgbaStr(t.borderColor, Math.min(0.95, bA * 2.4 + 0.18)));
  root.setProperty('--ui-border-w', `${t.borderWidth}px`);
  root.setProperty('--ui-radius', `${t.radius}px`);

  root.setProperty('--glass-bg', rgbaStr(t.panelColor, pA));
  root.setProperty('--glass-bg-deep', rgbaStr(t.panelColor, Math.min(0.96, pA + 0.12)));
  root.setProperty('--glass-card', rgbaStr(t.cardColor, cA));
  root.setProperty('--glass-hover', rgbaStr(t.cardColor, Math.min(0.94, cA + 0.18)));
  root.setProperty('--glass-blur', `blur(${t.blur}px)`);
  root.setProperty('--glass-blur-modal', `blur(${Math.min(24, Math.round(t.blur * 1.25))}px)`);

  root.setProperty('--ui-panel-bg', buildSurfaceBg(t.panelColor, t.panelAlpha, t.gradMode, t.gradColor, t.gradStrength));
  root.setProperty('--ui-card-bg', buildSurfaceBg(t.cardColor, t.cardAlpha, t.gradMode, t.gradColor, Math.round(t.gradStrength * 0.72)));
  root.setProperty('--ui-modal-bg', buildSurfaceBg(t.panelColor, Math.min(96, t.panelAlpha + 12), t.gradMode, t.gradColor, t.gradStrength));
  root.setProperty('--ui-topbar-bg', buildSurfaceBg(t.panelColor, Math.max(20, t.panelAlpha - 4), t.gradMode === 'none' ? 'vertical' : t.gradMode, t.gradColor, t.gradMode === 'none' ? 12 : t.gradStrength));

  root.setProperty('--ui-rune', t.accentColor);
  root.setProperty('--ui-rune-glow', rgbaStr(t.accentColor, 0.78));

  if (document.body) document.body.dataset.uiMat = t.material;
}

export function getUiTheme() {
  return { ...prefs.uiTheme };
}

export function setUiTheme(patch) {
  const next = sanitizeUiTheme({ ...prefs.uiTheme, ...patch, preset: patch.preset !== undefined ? patch.preset : 'custom' });
  prefs.uiTheme = next;
  save();
  applyUiTheme();
  for (const fn of listeners) fn(getPrefs());
}

export function applyUiPreset(id) {
  const p = UI_PRESETS.find(x => x.id === id);
  if (!p) return;
  prefs.uiTheme = sanitizeUiTheme(p.theme);
  save();
  applyUiTheme();
  for (const fn of listeners) fn(getPrefs());
}

export function resetUiTheme() {
  prefs.uiTheme = { ...DEFAULT_UI_THEME };
  save();
  applyUiTheme();
  for (const fn of listeners) fn(getPrefs());
}

export function applyPrefs() {
  if (typeof document === 'undefined' || !document.body) return;
  document.body.classList.toggle('hide-fps', !prefs.showFps);
  document.body.classList.toggle('hide-weather', !prefs.showWeather);
  document.body.classList.toggle('no-dmg-num', !prefs.showDmg);
  document.body.classList.toggle('no-shake', !prefs.screenShake);
  document.body.classList.toggle('no-tips', !prefs.showTips);
  document.body.classList.toggle('mid-fx', prefs.fxQuality === 'mid');
  document.body.classList.toggle('low-fx', prefs.fxQuality === 'low');
  applyUiTheme();
}

export function initPrefs() {
  applyPrefs();
}

export function getPrefs() {
  return { ...prefs };
}

export function setPref(key, value) {
  if (!(key in DEFAULTS)) return;
  let v;
  if (key === 'fxQuality') v = QUALITIES.has(value) ? value : 'high';
  else if (key === 'rainIntensity') v = clampRain(value);
  else if (key === 'devCritVal' || key === 'devSuperCritVal') v = clampPct(value);
  else if (key === 'devBg') v = BG_KEYS.has(value) ? value : '';
  else v = !!value;
  if (prefs[key] === v) return;
  prefs[key] = v;
  save();
  applyPrefs();
  for (const fn of listeners) fn(getPrefs());
}

export function onPrefsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
