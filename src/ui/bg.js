// ============================================================================
// ФОНЫ БИОМОВ — сцены за полем боя. Только кодовые силуэты, без пиксель-арта:
// детальные SVG-сцены (рекурсивные ветвистые деревья, знамёна, колоннада,
// надгробия, обелиски, парящие осколки) с живыми анимациями: качание от ветра,
// трепет полотнищ, мерцание окон и рун, стелющийся туман, моргающие глаза,
// угли и искры, летающие вороны и мыши.
//
// Композиция снизу вверх: CSS-градиент биома → три слоя силуэтов с параллаксом
// (дрейф bg-drift-a/b/c) → живые детали (туман, глаза, угли, полёт).
// API: setBiomeBg(zone, boss) — вызывается из renderDynamic каждый тик;
// сцена перестраивается только при смене биома, босс — классом приглушения.
// ============================================================================

import { biomeFor } from '../game/constants.js';
import { setWeather, setWeatherParallax } from './weather.js';
import { getPrefs } from './prefs.js';
import { mountAbyssScene, unmountAbyssScene, setAbyssBoss, setAbyssProgress, setAbyssParallax, onAbyssHit, onAbyssKill, onAbyssSpawn, onAbyssHeroHit } from './abyss-bg.js';

let curKey = null;
let curBoss = null;

const R = (a, b) => a + Math.random() * (b - a);
const RI = (a, b) => Math.floor(R(a, b + 1));

// Мягкие пятна (свет, туман, пламя) рисуются радиальным градиентом, а не feGaussianBlur:
// SVG-размытие растеризуется заново на каждый кадр и давило FPS всей сцены — босс дёргался вместе с анимациями фона.
const SOFT_PAD = 28;               // на сколько пятно «расплывается» за исходный радиус (аналог прежнего blur σ=16)
let softDefs = new Map();          // id градиента -> разметка; сбрасывается при сборке сцены
function softBlob(cx, cy, rx, ry, color, op, attrs = '') {
  const RX = rx + SOFT_PAD, RY = ry + SOFT_PAD;
  const f = Math.max(0.12, Math.min(rx / RX, ry / RY));
  const id = 'sg' + color.replace('#', '') + Math.round(f * 100);
  if (!softDefs.has(id)) {
    softDefs.set(id, `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="1"/>`
      + `<stop offset="${(f * 0.55).toFixed(2)}" stop-color="${color}" stop-opacity="0.9"/>`
      + `<stop offset="${f.toFixed(2)}" stop-color="${color}" stop-opacity="0.5"/>`
      + `<stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`);
  }
  return `<ellipse ${attrs} cx="${cx}" cy="${cy}" rx="${RX}" ry="${RY}" fill="url(#${id})" opacity="${op}"/>`;
}

// обёртка анимации качания (деревья, камыш): origin — основание фигуры
function sway(inner, dur, cls = '') {
  return `<g class="bg-sway ${cls}" style="animation-duration:${dur.toFixed(1)}s;animation-delay:${(-R(0, 12)).toFixed(1)}s">${inner}</g>`;
}

// ---- рекурсивное мёртвое дерево: органический сужающийся ствол + сужающиеся ветви ----

// сужающаяся закрашенная кривая (вместо равномерной «палки»-обводки)
function taperedCurve(p0, p1, p2, w0, w1, flare = false) {
  const ts = [0, 0.2, 0.4, 0.6, 0.8, 1];
  const left = [], right = [];
  for (const t of ts) {
    const u = 1 - t;
    const x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x;
    const y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y;
    let tx = 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
    let ty = 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const nx = -ty, ny = tx;
    let hw = 0.5 * (w0 + (w1 - w0) * Math.pow(t, 0.78));
    if (flare && t === 0) hw *= 1.38;
    else if (flare && t === 0.2) hw *= 1.1;
    left.push(`${(x + nx * hw).toFixed(1)} ${(y + ny * hw).toFixed(1)}`);
    right.unshift(`${(x - nx * hw).toFixed(1)} ${(y - ny * hw).toFixed(1)}`);
  }
  return {
    d: `M${left.join(' L')} L${right.join(' L')} Z`,
    leftD: `M${left.join(' L')}`,
  };
}

function branch(x, y, ang, len, w0, depth) {
  const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
  const bend = R(-0.34, 0.34);
  const cx = x + Math.cos(ang + bend) * len * 0.52, cy = y + Math.sin(ang + bend) * len * 0.52;
  // промежуточные ветви не пережимаются до нитки перед развилкой, концевые сходят в тонкий хворост
  const w1 = depth > 0 ? Math.max(0.7, w0 * 0.34) : Math.max(0.25, w0 * 0.14);
  const seg = taperedCurve({ x, y }, { x: cx, y: cy }, { x: ex, y: ey }, w0, w1, false);
  let s = `<path d="${seg.d}"/>`;
  if (depth > 0) {
    const n = RI(2, 3);
    for (let i = 0; i < n; i++) {
      const t = i === 0 ? R(0.86, 0.96) : R(0.38, 0.82);
      const pt = qPoint({ x, y }, { x: cx, y: cy }, { x: ex, y: ey }, t);
      const wt = w0 + (w1 - w0) * Math.pow(t, 0.78);
      const childW = i === 0 ? Math.max(0.6, wt * 0.88) : Math.max(0.5, wt * R(0.55, 0.72));
      const spread = i === 0 ? R(-0.28, 0.28) : (i % 2 ? 1 : -1) * R(0.45, 0.92);
      s += branch(pt.x, pt.y, ang + spread, len * R(0.46, 0.68), childW, depth - 1);
    }
  } else if (Math.random() < 0.7) {
    // тонкий сужающийся хворост на кончиках
    const ta = ang + R(-0.6, 0.6), tl = R(5, 11);
    const tx = ex + Math.cos(ta) * tl, ty = ey + Math.sin(ta) * tl;
    const twig = taperedCurve({ x: ex, y: ey }, { x: (ex + tx) / 2, y: (ey + ty) / 2 }, { x: tx, y: ty }, Math.max(0.6, w1 * 0.95), 0.18, false);
    s += `<path d="${twig.d}"/>`;
  }
  return s;
}

// точка на квадратичной кривой ствола
function qPoint(p0, p1, p2, t) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

function deadTree(x, baseY, h, color, opacity, opts = {}) {
  const lean = R(-28, 28) * (opts.leanScale ?? 1);
  const bend = (lean >= 0 ? -1 : 1) * R(10, 24);
  const w0 = Math.max(4.5, h * (opts.weight ?? 0.058));
  const w1 = opts.broken ? w0 * 0.24 : Math.max(1.4, w0 * 0.24);
  const p0 = { x, y: baseY };
  const p1 = { x: x + lean * 0.45 + bend, y: baseY - h * 0.52 };
  const p2 = { x: x + lean, y: baseY - h };
  const trunk = taperedCurve(p0, p1, p2, w0, w1, true);
  let inner = `<path d="${trunk.d}"/>`;
  let rimPath = opts.rim ? `<path d="${trunk.leftD}"/>` : '';

  // макушка органично переходит в ведущую кривую ветвь + боковой сук ниже, без симметричной «рогатки»
  if (!opts.broken) {
    const crownAng = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const topPt = qPoint(p0, p1, p2, 0.98);
    inner += branch(topPt.x, topPt.y, crownAng + R(-0.22, 0.22), h * R(0.20, 0.30), Math.max(1.2, w1 * 0.9), opts.depth ?? 1);
    const sideT = R(0.78, 0.90);
    const sidePt = qPoint(p0, p1, p2, sideT);
    const sideW = w0 + (w1 - w0) * Math.pow(sideT, 0.78);
    const sideDir = Math.random() < 0.5 ? -1 : 1;
    inner += branch(sidePt.x, sidePt.y, crownAng + sideDir * R(0.38, 0.68), h * R(0.18, 0.28), Math.max(1.1, sideW * 0.72), opts.depth ?? 1);
  }
  const nb = opts.branches ?? RI(3, 5);
  for (let i = 0; i < nb; i++) {
    const t = R(0.34, 0.86);
    const pt = qPoint(p0, p1, p2, t);
    const wt = w0 + (w1 - w0) * Math.pow(t, 0.78);
    const dir = i % 2 === 0 ? -1 : 1;
    const ang = -Math.PI / 2 + dir * R(0.42, 1.15) + R(-0.14, 0.14);
    inner += branch(pt.x, pt.y, ang, h * R(0.18, 0.34), Math.max(1.6, wt * 0.58), opts.depth ?? 1);
  }
  // органичное основание ствола, уходящее в землю, с плавными контрфорсными корнями (без «паучьих лапок» и плоского среза)
  const rootW = w0 * R(1.15, 1.48);
  const rootH = Math.max(3.5, w0 * 0.48);
  // мягкая тень примыкания ствола к земле
  const groundShadow = `<ellipse cx="${x.toFixed(1)}" cy="${(baseY + 2.2).toFixed(1)}" rx="${(rootW * 1.18).toFixed(1)}" ry="${Math.max(2.6, w0 * 0.26).toFixed(1)}" fill="#020503" opacity="${(opacity * 0.52).toFixed(2)}"/>`;
  // единый округлый комлевой наплыв, закрывающий нижний срез ствола
  inner += `<path d="M${(x - rootW).toFixed(1)} ${(baseY + 2.2).toFixed(1)} Q${(x - w0 * 0.68).toFixed(1)} ${(baseY - rootH * 0.85).toFixed(1)} ${(x - w0 * 0.58).toFixed(1)} ${(baseY - rootH * 1.9).toFixed(1)} L${(x + w0 * 0.58).toFixed(1)} ${(baseY - rootH * 1.9).toFixed(1)} Q${(x + w0 * 0.68).toFixed(1)} ${(baseY - rootH * 0.85).toFixed(1)} ${(x + rootW).toFixed(1)} ${(baseY + 2.2).toFixed(1)} Q${x.toFixed(1)} ${(baseY + 4.4).toFixed(1)} ${(x - rootW).toFixed(1)} ${(baseY + 2.2).toFixed(1)} Z"/>`;
  // 2–3 плавных корня-наплыва, уходящих в почву без острых торчащих игл
  for (const dir of [-1, 1]) {
    const reach = w0 * R(1.05, 1.55);
    const startY = baseY - Math.max(4, w0 * R(0.45, 0.85));
    const endX = x + dir * reach;
    const endY = baseY + R(1.8, 4.2);
    const midX = x + dir * reach * 0.58;
    const midY = baseY - R(0.2, 2.2);
    const root = taperedCurve({ x: x + dir * w0 * 0.22, y: startY }, { x: midX, y: midY }, { x: endX, y: endY }, w0 * 0.42, Math.max(0.8, w0 * 0.1), false);
    inner += `<path d="${root.d}"/>`;
  }
  if (w0 > 8) {
    // передний центральный корень у крупных стволов
    const fDir = Math.random() < 0.5 ? -1 : 1;
    const fRoot = taperedCurve({ x: x + fDir * w0 * 0.1, y: baseY - w0 * 0.55 }, { x: x + fDir * w0 * 0.28, y: baseY + 1.2 }, { x: x + fDir * w0 * 0.58, y: baseY + R(3.5, 5.5) }, w0 * 0.34, Math.max(0.9, w0 * 0.1), false);
    inner += `<path d="${fRoot.d}"/>`;
  }
  if (opts.broken) {
    const bx = p2.x + R(-7, 7), by = p2.y + R(6, 13);
    const brk = taperedCurve(p2, { x: (p2.x + bx) / 2, y: (p2.y + by) / 2 }, { x: bx, y: by }, w1 * 0.85, 0.3, false);
    inner += `<path d="${brk.d}"/>`;
  }
  const rim = opts.rim ? `<g stroke="${opts.rim}" stroke-width="1.2" fill="none" opacity="${(opacity * 0.42).toFixed(2)}" stroke-linecap="round">${rimPath}</g>` : '';
  const g = `${groundShadow}<g fill="${color}" opacity="${opacity}">${inner}</g>${rim}`;
  return opts.static ? g : sway(g, R(8, 14), Math.random() < 0.5 ? 'b' : '');
}

// мягкий луч света без резких краёв (вытянутый радиальный градиент под углом)
function moonBeam(cx, cy, rx, ry, ang, color, op) {
  return softBlob(cx, cy, rx, ry, color, op, `class="bg-pulse-glow" transform="rotate(${ang} ${cx} ${cy})"`);
}

// тонкие направленные лучи от луны сквозь кроны (перекрываются средним и ближним лесом)
function moonRay(x0, y0, x1, y1, w0, w1, color, op) {
  const id = `mr${color.replace('#', '')}_${Math.round(x0)}_${Math.round(x1)}`;
  if (!softDefs.has(id)) {
    softDefs.set(id, `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}">`
      + `<stop offset="0" stop-color="${color}" stop-opacity="0"/>`
      + `<stop offset="0.16" stop-color="${color}" stop-opacity="0.85"/>`
      + `<stop offset="0.58" stop-color="${color}" stop-opacity="0.35"/>`
      + `<stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient>`);
  }
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const poly = (k) => {
    const a = w0 * 0.5 * k, b = w1 * 0.5 * k;
    return `M${(x0 - nx * a).toFixed(1)} ${(y0 - ny * a).toFixed(1)} L${(x0 + nx * a).toFixed(1)} ${(y0 + ny * a).toFixed(1)} `
      + `L${(x1 + nx * b).toFixed(1)} ${(y1 + ny * b).toFixed(1)} L${(x1 - nx * b).toFixed(1)} ${(y1 - ny * b).toFixed(1)} Z`;
  };
  return `<g fill="url(#${id})"><path d="${poly(1.55)}" opacity="${(op * 0.42).toFixed(4)}"/><path d="${poly(0.85)}" opacity="${(op * 0.72).toFixed(4)}"/></g>`;
}

// пучки изогнутой травы: объединяем в 4 группы качания вместо десятков отдельных анимаций
// minYFn(x) — нижняя граница земли в точке x, чтобы ни одна травинка не висела в воздухе
// scale — множитель высоты/толщины пучков (дальняя трава ниже и тоньше, ближняя — крупнее)
function grassTufts(x0, x1, y0, y1, n, color, op, minYFn = null, scale = 1, isStatic = false) {
  const groups = ['', '', '', ''];
  for (let i = 0; i < n; i++) {
    const gx = R(x0, x1);
    const floorY = minYFn ? minYFn(gx) : y0;
    const lo = Math.max(y0, floorY);
    const hi = Math.max(lo + 1, y1);
    const gy = R(lo, hi);
    // естественная перспектива: чем выше (дальше) трава, тем она ниже
    const depthSc = scale * Math.max(0.42, Math.min(1.35, (gy - 230) / 170));
    const blades = RI(3, 5);
    let grp = '';
    for (let b = 0; b < blades; b++) {
      const bx = gx + R(-5, 5) * depthSc;
      const bh = R(8, 17) * depthSc;
      const hw = Math.max(0.55, 1.05 * depthSc);
      const lean = R(-7.5, 7.5) * depthSc;
      const by = (minYFn ? Math.max(gy, minYFn(bx)) : gy) + 1.8;
      grp += `<path d="M${(bx - hw).toFixed(1)} ${by.toFixed(1)} Q${(bx + lean * 0.42).toFixed(1)} ${(by - bh * 0.56).toFixed(1)} ${(bx + lean).toFixed(1)} ${(by - bh).toFixed(1)} Q${(bx + lean * 0.42 + hw * 0.85).toFixed(1)} ${(by - bh * 0.5).toFixed(1)} ${(bx + hw).toFixed(1)} ${by.toFixed(1)} Z"/>`;
    }
    groups[i & 3] += grp;
  }
  if (isStatic) {
    const all = groups.join('');
    return all ? `<g fill="${color}" opacity="${op}">${all}</g>` : '';
  }
  let s = '';
  for (let g = 0; g < groups.length; g++) {
    if (groups[g]) s += sway(`<g fill="${color}" opacity="${op}">${groups[g]}</g>`, R(4.5, 7.2), g & 1 ? 'b' : '');
  }
  return s;
}

// светлячки: крошечное яркое ядро + компактный радиальный ореол (без SOFT_PAD=28), плавное индивидуальное блуждание
// opts: { scale, op } — разносит светлячков по глубине (дальние крошечные и тусклые, ближние крупнее и ярче)
function fireflies(n, x0, x1, y0, y1, color, glowCol, opts = {}) {
  const sc = opts.scale ?? 1;
  const op = opts.op ?? 1;
  const id = 'ffg' + glowCol.replace('#', '');
  if (!softDefs.has(id)) {
    softDefs.set(id, `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="0.95"/><stop offset="0.35" stop-color="${glowCol}" stop-opacity="0.55"/><stop offset="1" stop-color="${glowCol}" stop-opacity="0"/></radialGradient>`);
  }
  const amp = 14 * Math.max(0.35, sc);
  let inner = '';
  for (let i = 0; i < n; i++) {
    const x = R(x0, x1), y = R(y0, y1), r = R(0.65, 1.05) * sc, gr = R(4.2, 6.8) * sc;
    const dl = (-R(0, 14)).toFixed(1), du = R(8.5, 15.5).toFixed(1);
    const fx1 = R(-amp, amp).toFixed(1), fy1 = R(-amp * 0.9, amp * 0.6).toFixed(1);
    const fx2 = R(-amp * 1.1, amp * 1.1).toFixed(1), fy2 = R(-amp * 0.7, amp * 0.8).toFixed(1);
    const fx3 = R(-amp, amp).toFixed(1), fy3 = R(-amp, amp * 0.5).toFixed(1);
    inner += `<g class="bg-firefly" style="animation-delay:${dl}s;animation-duration:${du}s;--fx1:${fx1}px;--fy1:${fy1}px;--fx2:${fx2}px;--fy2:${fy2}px;--fx3:${fx3}px;--fy3:${fy3}px">
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${gr.toFixed(1)}" fill="url(#${id})"/>
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="#f2ffd6"/>
    </g>`;
  }
  return `<g opacity="${op.toFixed(2)}">${inner}</g>`;
}

// поваленное замшелое бревно с корой и пятнами мха
function fallenLog(x, y, len, tilt, color, mossCol) {
  const h = Math.max(7, len * 0.13);
  return `<g transform="rotate(${tilt} ${x} ${y})">
    <path fill="${color}" d="M${x} ${y} L${x + len * 0.06} ${(y - h).toFixed(1)} Q${(x + len * 0.5).toFixed(1)} ${(y - h - 2.5).toFixed(1)} ${(x + len * 0.94).toFixed(1)} ${(y - h + 1).toFixed(1)} L${x + len} ${y} Q${(x + len * 0.5).toFixed(1)} ${(y + 3).toFixed(1)} ${x} ${y} Z"/>
    <path fill="${mossCol}" opacity="0.65" d="M${(x + len * 0.18).toFixed(1)} ${(y - h + 0.5).toFixed(1)} Q${(x + len * 0.34).toFixed(1)} ${(y - h - 3.5).toFixed(1)} ${(x + len * 0.52).toFixed(1)} ${(y - h - 0.5).toFixed(1)} Q${(x + len * 0.35).toFixed(1)} ${(y - h + 2.5).toFixed(1)} ${(x + len * 0.18).toFixed(1)} ${(y - h + 0.5).toFixed(1)} Z"/>
    <path fill="${mossCol}" opacity="0.52" d="M${(x + len * 0.62).toFixed(1)} ${(y - h + 1).toFixed(1)} Q${(x + len * 0.74).toFixed(1)} ${(y - h - 2.2).toFixed(1)} ${(x + len * 0.84).toFixed(1)} ${(y - h + 1).toFixed(1)} Z"/>
  </g>`;
}

// кучки лесных поганок у корней и брёвен: изогнутые тонкие ножки, колокольчатые шляпки, тень под основанием
function mushrooms(x, y, n, stemCol, capCol) {
  let s = `<ellipse cx="${(x + (n - 1) * 3.2).toFixed(1)}" cy="${(y + 1).toFixed(1)}" rx="${(4 + n * 3.4).toFixed(1)}" ry="2.4" fill="#030604" opacity="0.58"/>`;
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? (i / (n - 1)) - 0.5 : 0;
    const isMain = i === Math.floor(n / 2);
    const mx = x + i * R(4.2, 6.5) + R(-1.2, 1.2);
    const my = y + R(-1.2, 1.4);
    const mh = isMain ? R(8.5, 12.5) : R(4.5, 8.2);
    const lean = t * R(4.5, 8.5) + R(-1.4, 1.4);
    const tx = mx + lean, ty = my - mh;
    const cr = isMain ? R(4.2, 5.8) : R(2.4, 3.9);
    const ch = cr * R(0.75, 1.05);
    const sw = isMain ? 1.15 : 0.85;
    // изогнутая ножка с утолщением к корню
    s += `<path fill="${stemCol}" opacity="0.88" d="M${(mx - sw * 1.15).toFixed(1)} ${(my + 0.5).toFixed(1)} Q${(mx + lean * 0.35 - sw * 0.5).toFixed(1)} ${(my - mh * 0.52).toFixed(1)} ${(tx - sw * 0.55).toFixed(1)} ${(ty + 1.2).toFixed(1)} L${(tx + sw * 0.55).toFixed(1)} ${(ty + 1.2).toFixed(1)} Q${(mx + lean * 0.35 + sw * 0.65).toFixed(1)} ${(my - mh * 0.5).toFixed(1)} ${(mx + sw * 1.15).toFixed(1)} ${(my + 0.5).toFixed(1)} Z"/>`;
    // тёмная изнанка шляпки (пластинки)
    s += `<ellipse cx="${tx.toFixed(1)}" cy="${(ty + 1.1).toFixed(1)}" rx="${(cr * 0.92).toFixed(1)}" ry="${(cr * 0.28).toFixed(1)}" fill="#161c15" opacity="0.86"/>`;
    // колокольчатая шляпка с мягким асимметричным куполом
    s += `<path fill="${capCol}" opacity="0.92" d="M${(tx - cr).toFixed(1)} ${(ty + 1.1).toFixed(1)} Q${(tx - cr * 0.72).toFixed(1)} ${(ty - ch * 0.75).toFixed(1)} ${(tx + lean * 0.08).toFixed(1)} ${(ty - ch).toFixed(1)} Q${(tx + cr * 0.78).toFixed(1)} ${(ty - ch * 0.72).toFixed(1)} ${(tx + cr).toFixed(1)} ${(ty + 1.1).toFixed(1)} Q${tx.toFixed(1)} ${(ty + 2.1).toFixed(1)} ${(tx - cr).toFixed(1)} ${(ty + 1.1).toFixed(1)} Z"/>`;
    // лёгкий верхний лунный блик на шляпке
    s += `<path fill="#b2c4a4" opacity="0.24" d="M${(tx - cr * 0.65).toFixed(1)} ${(ty - ch * 0.12).toFixed(1)} Q${(tx - cr * 0.25).toFixed(1)} ${(ty - ch * 0.82).toFixed(1)} ${(tx + cr * 0.28).toFixed(1)} ${(ty - ch * 0.68).toFixed(1)} Q${(tx - cr * 0.15).toFixed(1)} ${(ty - ch * 0.35).toFixed(1)} ${(tx - cr * 0.65).toFixed(1)} ${(ty - ch * 0.12).toFixed(1)} Z"/>`;
  }
  return s;
}

// силуэт далёкой разрушенной сторожевой башни / часовни на горизонте сквозь туман
function distantRuin(x, y, color) {
  return `<g fill="${color}" opacity="0.88">
    <path d="M${x - 16} ${y + 6} L${x - 14} ${y - 46} L${x - 18} ${y - 48} L${x - 10} ${y - 54} L${x - 6} ${y - 46} L${x - 2} ${y - 58} L${x + 4} ${y - 72} L${x + 10} ${y - 52} L${x + 15} ${y - 40} L${x + 17} ${y + 6} Z"/>
    <path d="M${x + 15} ${y + 6} L${x + 16} ${y - 26} L${x + 28} ${y - 22} L${x + 34} ${y - 30} L${x + 39} ${y - 18} L${x + 42} ${y + 6} Z"/>
    <!-- узкое готическое окно-бойница -->
    <path fill="#1b2620" opacity="0.55" d="M${x + 1} ${y - 44} Q${x + 3.5} ${y - 50} ${x + 6} ${y - 44} L${x + 6} ${y - 34} L${x + 1} ${y - 34} Z"/>
  </g>`;
}

// покосившаяся кованая ограда кладбища и треснувший каменный крест
function ironFenceAndCross(x, baseY) {
  let bars = '';
  for (let i = 0; i < 7; i++) {
    const bx = x + 10 + i * 9.5;
    const tilt = (i - 3) * 0.45;
    const bh = i === 4 ? 22 : R(27, 32); // один прут сломан
    bars += `<path d="M${bx.toFixed(1)} ${baseY} L${(bx + tilt).toFixed(1)} ${(baseY - bh).toFixed(1)} L${(bx + tilt - 1.5).toFixed(1)} ${(baseY - bh + 4).toFixed(1)} M${(bx + tilt).toFixed(1)} ${(baseY - bh).toFixed(1)} L${(bx + tilt + 1.5).toFixed(1)} ${(baseY - bh + 4).toFixed(1)}"/>`;
  }
  return `<g>
    <!-- старый каменный крест за оградой -->
    <g transform="rotate(6 ${x + 52} ${baseY})">
      <path fill="#050906" d="M${x + 48} ${baseY + 1} L${x + 49} ${baseY - 40} L${x + 54.5} ${baseY - 40} L${x + 55.5} ${baseY + 1} Z"/>
      <path fill="#050906" d="M${x + 40} ${baseY - 31} L${x + 63} ${baseY - 30} L${x + 62.5} ${baseY - 25} L${x + 40.5} ${baseY - 26} Z"/>
      <path fill="none" stroke="#1e2c21" stroke-width="0.7" opacity="0.5" d="M${x + 49} ${baseY - 39} L${x + 49} ${baseY - 2} M${x + 41} ${baseY - 30.5} L${x + 62} ${baseY - 29.8}"/>
    </g>
    <!-- каменный угловой столб ограды -->
    <path fill="#050a06" d="M${x - 1} ${baseY + 2} L${x + 1} ${baseY - 34} L${x + 8.5} ${baseY - 35} L${x + 10} ${baseY + 2} Z"/>
    <path fill="#060c08" d="M${x - 1} ${baseY - 34} L${x + 4.8} ${baseY - 40} L${x + 10.5} ${baseY - 35} Z"/>
    <!-- кованые прутья и перекладины -->
    <g stroke="#040805" stroke-width="1.5" fill="none" stroke-linecap="round">
      ${bars}
      <path d="M${x + 8} ${baseY - 22} Q${x + 40} ${baseY - 20} ${x + 72} ${baseY - 24}"/>
      <path d="M${x + 8} ${baseY - 8} Q${x + 40} ${baseY - 6.5} ${x + 72} ${baseY - 9.5}"/>
    </g>
  </g>`;
}

// узловатые поверхностные корни и сухие коряги по краям переднего плана
function surfaceRoot(x, y, dir, len) {
  const d = dir >= 0 ? 1 : -1;
  const ex = x + d * len, ey = y + R(4, 14);
  const c1x = x + d * len * 0.38, c1y = y - R(4, 10);
  const c2x = x + d * len * 0.72, c2y = y + R(6, 12);
  const r1 = taperedCurve({ x, y }, { x: c1x, y: c1y }, { x: ex, y: ey }, 6.5, 1.1, false);
  const bpt = qPoint({ x, y }, { x: c1x, y: c1y }, { x: ex, y: ey }, 0.52);
  const r2 = taperedCurve(bpt, { x: bpt.x + d * len * 0.18, y: bpt.y + 5 }, { x: bpt.x + d * len * 0.34, y: bpt.y + 11 }, 3.2, 0.7, false);
  return `<g>
    <path fill="#030604" opacity="0.7" d="${r1.d}" transform="translate(0 2.2)"/>
    <path fill="#0b130d" d="${r1.d}"/>
    <path fill="#0a110c" d="${r2.d}"/>
    <path fill="none" stroke="#243528" stroke-width="0.95" opacity="0.55" d="${r1.leftD}"/>
  </g>`;
}

// силуэт сидящего ворона на перекладине фонаря
function perchedRaven(x, y, flip = false) {
  const tr = flip ? `translate(${(x * 2).toFixed(1)} 0) scale(-1 1)` : '';
  return `<g ${tr ? `transform="${tr}"` : ''}>
    <path fill="#030604" d="M${x - 4} ${y} L${x - 10} ${y + 3.5} L${x - 7.5} ${y - 1.5} Q${x - 5} ${y - 8} ${x + 0.5} ${y - 10.5} Q${x + 2.5} ${y - 13.5} ${x + 5.5} ${y - 12.2} L${x + 9.2} ${y - 10.6} L${x + 6} ${y - 9.2} Q${x + 5.5} ${y - 5.5} ${x + 2.2} ${y - 2} L${x + 1.5} ${y + 0.6} L${x - 1} ${y + 0.6} Z"/>
    <circle cx="${x + 5.2}" cy="${y - 11.2}" r="0.65" fill="#9eb4a8" opacity="0.75"/>
  </g>`;
}

// кусты терновника и папоротник на переднем плане (по краям экрана)
function brambleAndFerns(x, y, dir, sc, color, isStatic = false) {
  const d = dir >= 0 ? 1 : -1;
  let s = '';
  // изогнутые ветки сухого терновника
  for (let i = 0; i < 4; i++) {
    const ang = -0.35 - i * 0.28;
    const len = R(32, 56) * sc;
    const ex = x + d * Math.cos(ang) * len;
    const ey = y + Math.sin(ang) * len;
    const cx = x + d * Math.cos(ang - 0.35) * len * 0.55;
    const cy = y + Math.sin(ang - 0.35) * len * 0.55 - 8 * sc;
    s += `<path fill="none" stroke="${color}" stroke-width="${(1.8 - i * 0.22) * sc}" stroke-linecap="round" d="M${x.toFixed(1)} ${y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}"/>`;
    // мелкие шипы на ветке
    for (const t of [0.35, 0.62, 0.84]) {
      const pt = qPoint({ x, y }, { x: cx, y: cy }, { x: ex, y: ey }, t);
      s += `<path fill="${color}" d="M${pt.x.toFixed(1)} ${pt.y.toFixed(1)} L${(pt.x + d * 2.6 * sc).toFixed(1)} ${(pt.y - 3.6 * sc).toFixed(1)} L${(pt.x + d * 1.4 * sc).toFixed(1)} ${(pt.y + 0.4).toFixed(1)} Z"/>`;
    }
  }
  // листья папоротника (дуга + боковые дольки)
  for (let f = 0; f < 3; f++) {
    const flen = R(24, 38) * sc;
    const fx = x + d * R(4, 18) * sc;
    const ex = fx + d * flen * (0.7 + f * 0.14);
    const ey = y - flen * (0.55 - f * 0.12);
    const cx = fx + d * flen * 0.35;
    const cy = y - flen * 0.85;
    s += `<path fill="none" stroke="${color}" stroke-width="${(1.1 * sc).toFixed(1)}" d="M${fx.toFixed(1)} ${y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}"/>`;
    for (let k = 1; k <= 5; k++) {
      const t = k / 6;
      const pt = qPoint({ x: fx, y }, { x: cx, y: cy }, { x: ex, y: ey }, t);
      const sz = (1 - t * 0.6) * 5.2 * sc;
      s += `<path fill="${color}" d="M${pt.x.toFixed(1)} ${pt.y.toFixed(1)} L${(pt.x - d * sz * 0.4).toFixed(1)} ${(pt.y - sz).toFixed(1)} L${(pt.x + d * sz * 0.5).toFixed(1)} ${(pt.y - sz * 0.25).toFixed(1)} Z"/>`;
      s += `<path fill="${color}" d="M${pt.x.toFixed(1)} ${pt.y.toFixed(1)} L${(pt.x + d * sz * 0.7).toFixed(1)} ${(pt.y + sz * 0.55).toFixed(1)} L${(pt.x + d * sz * 0.35).toFixed(1)} ${(pt.y - sz * 0.15).toFixed(1)} Z"/>`;
    }
  }
  return isStatic ? `<g opacity="0.96">${s}</g>` : sway(`<g opacity="0.96">${s}</g>`, R(6.5, 9.5), d < 0 ? 'b' : '');
}

// свисающие пряди сухого мха с верхних веток
function hangingMoss(x, y, count, color, isStatic = false) {
  let s = '';
  for (let i = 0; i < count; i++) {
    const mx = x + i * R(6, 11) + R(-2, 2);
    const len = R(18, 42);
    const w = R(1.8, 3.4);
    s += `<path fill="${color}" opacity="${R(0.45, 0.72).toFixed(2)}" d="M${(mx - w).toFixed(1)} ${y} Q${(mx - w * 0.4).toFixed(1)} ${(y + len * 0.5).toFixed(1)} ${mx.toFixed(1)} ${(y + len).toFixed(1)} Q${(mx + w * 0.5).toFixed(1)} ${(y + len * 0.45).toFixed(1)} ${(mx + w).toFixed(1)} ${y} Z"/>`;
  }
  return isStatic ? `<g>${s}</g>` : sway(`<g>${s}</g>`, R(5.5, 8.2), 'b');
}

// готический кованый фонарь: статичный столб + ворон (в bg-svg-front) и живой качающийся фонарь с огнём (в bg-svg-live)
function gothicLanternParts(x, baseY) {
  const topY = baseY - 82;
  const armX = x + 31;
  const armY = topY + 2;
  const lx = armX - 1;
  const ly = armY + 13;
  const post = `<g>
    <!-- основание столба и замшелые камни -->
    <ellipse cx="${x + 2}" cy="${baseY + 1}" rx="12" ry="3.2" fill="#030604" opacity="0.65"/>
    <path fill="#0a120c" d="M${x - 7} ${baseY + 1} Q${x - 4} ${baseY - 4} ${x + 1} ${baseY - 2} L${x + 2} ${baseY + 2} Z"/>
    <path fill="#08100a" d="M${x + 4} ${baseY + 2} Q${x + 8} ${baseY - 3} ${x + 12} ${baseY + 1} Z"/>
    <!-- чуть покосившийся обтёсанный столб -->
    <path fill="#050906" d="M${x - 3.6} ${baseY + 1} L${x - 1.2} ${topY + 4} L${x + 1.5} ${topY - 3} L${x + 4.4} ${topY + 4} L${x + 4.8} ${baseY + 1} Z"/>
    <!-- лунный край столба -->
    <path fill="none" stroke="#1e2b20" stroke-width="0.9" opacity="0.6" d="M${x - 3.2} ${baseY} L${x - 1} ${topY + 4}"/>
    <!-- железные хомуты и перекладина -->
    <path fill="#050906" d="M${x - 2.5} ${topY + 5} L${armX + 4} ${armY - 1} L${armX + 6} ${armY + 2} L${armX + 2} ${armY + 4} L${x - 2} ${topY + 9} Z"/>
    <!-- сидящий ворон на перекладине столба -->
    ${perchedRaven(x + 14, topY + 3.5, false)}
    <!-- кованый диагональный подкос с завитком -->
    <path fill="none" stroke="#050906" stroke-width="2.1" stroke-linecap="round" d="M${x + 3} ${topY + 24} Q${x + 12} ${topY + 14} ${x + 21} ${armY + 2}"/>
    <path fill="none" stroke="#050906" stroke-width="1.2" d="M${x + 8} ${topY + 18} C${x + 13} ${topY + 22} ${x + 16} ${topY + 14} ${x + 12} ${topY + 12}"/>
    <circle cx="${lx}" cy="${armY + 2.5}" r="2.1" fill="#050906"/>
  </g>`;
  const lamp = `<g>
    ${softBlob(lx, ly + 7, 10, 10, '#c99630', 0.14, 'class="bg-flicker"')}
    <g class="bg-sway" style="animation-duration:4.8s;transform-box:view-box;transform-origin:${lx}px ${armY + 2.5}px">
      <line x1="${lx}" y1="${armY + 2.5}" x2="${lx}" y2="${ly - 4}" stroke="#050906" stroke-width="1.6"/>
      <circle cx="${lx}" cy="${armY + 5.8}" r="1.6" fill="none" stroke="#050906" stroke-width="1.1"/>
      <circle cx="${lx}" cy="${ly - 5}" r="1.6" fill="none" stroke="#050906" stroke-width="1.1"/>
      ${softBlob(lx, ly + 7, 4, 5, '#e8b954', 0.16, 'class="bg-flicker"')}
      <path fill="#040705" d="M${lx} ${ly - 4.5} L${lx - 1.3} ${ly - 1} L${lx - 7.2} ${ly + 2.5} L${lx + 7.2} ${ly + 2.5} L${lx + 1.3} ${ly - 1} Z"/>
      <path class="bg-flicker" fill="#d99e38" opacity="0.88" d="M${lx - 4.8} ${ly + 2.5} L${lx + 4.8} ${ly + 2.5} L${lx + 3.4} ${ly + 12.2} L${lx - 3.4} ${ly + 12.2} Z"/>
      <path class="bg-flicker" fill="#fff0b8" opacity="0.95" d="M${lx} ${ly + 4.2} Q${lx - 2.1} ${ly + 7.6} ${lx} ${ly + 10.6} Q${lx + 2.1} ${ly + 7.6} ${lx} ${ly + 4.2} Z"/>
      <path fill="none" stroke="#040705" stroke-width="1.45" stroke-linejoin="round" d="M${lx - 5.2} ${ly + 2.5} L${lx - 3.6} ${ly + 12.6} L${lx + 3.6} ${ly + 12.6} L${lx + 5.2} ${ly + 2.5}"/>
      <line x1="${lx - 1.5}" y1="${ly + 2.5}" x2="${lx - 1.1}" y2="${ly + 12.4}" stroke="#040705" stroke-width="0.9"/>
      <line x1="${lx + 1.5}" y1="${ly + 2.5}" x2="${lx + 1.1}" y2="${ly + 12.4}" stroke="#040705" stroke-width="0.9"/>
      <path fill="#040705" d="M${lx - 4.5} ${ly + 12.4} L${lx + 4.5} ${ly + 12.4} L${lx} ${ly + 16.5} Z"/>
    </g>
  </g>`;
  return { post, lamp };
}
function gothicLantern(x, baseY) {
  const { post, lamp } = gothicLanternParts(x, baseY);
  return `<g>${post}${lamp}</g>`;
}

// дальняя стена мёртвых голых деревьев и переплетённых сучьев вдоль горизонта
function deadHorizon(y, n, color, op) {
  let s = `<rect x="-30" y="${y}" width="960" height="80" fill="${color}" opacity="${op}"/>`;
  for (let i = 0; i < n; i++) {
    const x = -20 + (i / (n - 1)) * 940 + R(-14, 14);
    const h = R(46, 118), lean = R(-18, 18);
    const p0 = { x, y: y + 6 }, p1 = { x: x + lean * 0.5, y: y - h * 0.5 }, p2 = { x: x + lean, y: y - h };
    const tr = taperedCurve(p0, p1, p2, R(3.2, 6.5), 0.7, false);
    s += `<g fill="${color}" opacity="${op}"><path d="${tr.d}"/>`;
    const nb = RI(2, 4);
    for (let b = 0; b < nb; b++) {
      const t = R(0.45, 0.95);
      const pt = qPoint(p0, p1, p2, t);
      const ang = -Math.PI / 2 + (b % 2 ? 1 : -1) * R(0.35, 1.05);
      s += branch(pt.x, pt.y, ang, h * R(0.24, 0.42), R(1.2, 2.4), 0);
    }
    s += `</g>`;
  }
  return s;
}

// свисающие пряди мха/лоз с раскачкой
function vines(x, y, n, color, op, len0 = 40) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const vx = x + i * R(10, 22);
    const len = R(len0 * 0.6, len0 * 1.4);
    const g = `<path stroke="${color}" opacity="${op}" fill="none" stroke-linecap="round" stroke-width="1.4"
      d="M${vx.toFixed(1)} ${y} q${R(-8, 8).toFixed(1)} ${(len * 0.45).toFixed(1)} ${R(-5, 5).toFixed(1)} ${len.toFixed(1)}"/>`;
    s += sway(g, R(5, 9), Math.random() < 0.5 ? 'b' : '');
  }
  return s;
}

function mound(x, y, w, h, color, opacity) {
  return `<path fill="${color}" opacity="${opacity}" d="M${x - w} ${y} Q${x} ${y - h} ${x + w} ${y} Z"/>`;
}

function stone(x, y, w, h, tilt, color, opacity) {
  return `<rect x="${x}" y="${y - h}" width="${w}" height="${h}" rx="3" fill="${color}" opacity="${opacity}" transform="rotate(${tilt} ${x + w / 2} ${y})"/>`;
}

// менгир с резьбой (мерцающие руны): при split=true возвращает { body, rune } для GPU-кэширования статичного камня
function menhirParts(x, y, w, h, color, runeColor, tilt = 0) {
  const rot = `transform="rotate(${tilt} ${x + w / 2} ${y})"`;
  const body = `<g ${rot}><path fill="${color}" d="M${x} ${y} L${x + w * 0.12} ${y - h} L${x + w * 0.88} ${y - h - 4} L${x + w} ${y} Z"/></g>`;
  const rune = `<g ${rot}><g class="bg-rune" fill="${runeColor}" style="animation-delay:${(-R(0, 6)).toFixed(1)}s">
      <rect x="${x + w * 0.42}" y="${y - h * 0.82}" width="2.4" height="9" rx="1"/>
      <rect x="${x + w * 0.3}" y="${y - h * 0.6}" width="${(w * 0.4).toFixed(0)}" height="2" rx="1"/>
      <circle cx="${x + w * 0.5}" cy="${y - h * 0.42}" r="2.2"/>
    </g></g>`;
  return { body, rune };
}
function menhir(x, y, w, h, color, runeColor, tilt = 0) {
  const { body, rune } = menhirParts(x, y, w, h, color, runeColor, tilt);
  return `<g>${body}${rune}</g>`;
}

// колонна (с капителью и базой), может быть сломанной
function pillar(x, y, h, w, color, opacity, broken = false) {
  const capTop = broken ? y - h + R(-8, 10) : y - h;
  return `<g fill="${color}" opacity="${opacity}">
    <rect x="${x - 5}" y="${y - 7}" width="${w + 10}" height="9" rx="1"/>
    <rect x="${x}" y="${y - h}" width="${w}" height="${h - 4}"/>
    ${broken ? '' : `<rect x="${x - 6}" y="${y - h - 8}" width="${w + 12}" height="9" rx="1"/>`}
    <rect x="${x + w * 0.2}" y="${y - h}" width="${w * 0.12}" height="${h - 6}" opacity="0.4"/>
    <rect x="${x + w * 0.55}" y="${y - h}" width="${w * 0.12}" height="${h - 6}" opacity="0.4"/>
  </g>`;
}

// стрельчатое окно с мерцающим тёплым светом внутри
function archWindow(x, y, w, h, color, glow) {
  const d = `M${x} ${y} L${x} ${y - h * 0.45} Q${x + w / 2} ${y - h} ${x + w} ${y - h * 0.45} L${x + w} ${y} Z`;
  return `<g>
    <path class="bg-flicker" fill="${glow}" style="animation-delay:${(-R(0, 3)).toFixed(1)}s" d="${d}"/>
    <path fill="none" stroke="${color}" stroke-width="3" d="${d}"/>
    <line x1="${x + w / 2}" y1="${y - h * 0.88}" x2="${x + w / 2}" y2="${y}" stroke="${color}" stroke-width="1.6"/>
    <path d="M${x} ${y - h * 0.4} Q${x + w / 2} ${y - h * 0.62} ${x + w} ${y - h * 0.4}" stroke="${color}" stroke-width="1.4" fill="none"/>
  </g>`;
}

function reeds(x, y, n, color, opacity) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const rx = x + i * R(7, 13);
    const rh = R(24, 58);
    const lean = R(-7, 7);
    const g = `<g stroke="${color}" opacity="${opacity}" fill="none" stroke-linecap="round">
      <path stroke-width="1.6" d="M${rx.toFixed(1)} ${y} q${lean.toFixed(1)} ${(-rh * 0.6).toFixed(1)} ${(lean * 1.6).toFixed(1)} ${(-rh).toFixed(1)}"/>
      <ellipse cx="${(rx + lean * 1.7).toFixed(1)}" cy="${(y - rh).toFixed(1)}" rx="1.6" ry="4.5" fill="${color}" stroke="none" transform="rotate(${(lean * 2).toFixed(0)} ${(rx + lean * 1.7).toFixed(1)} ${(y - rh).toFixed(1)})"/>
    </g>`;
    s += sway(g, R(4, 7), Math.random() < 0.5 ? 'b' : '');
  }
  return s;
}

// линия холмов/гор: jag — рваная (граниты), иначе мягкие гряды
function ridge(baseY, amp, color, opacity, jag = true, n = 12) {
  let d = `M0 522 L0 ${baseY}`;
  const step = 900 / n;
  for (let i = 1; i <= n; i++) {
    const x = i * step;
    if (jag) d += ` L${x.toFixed(0)} ${(baseY - R(amp * 0.25, amp)).toFixed(0)}`;
    else d += ` Q${(x - step / 2).toFixed(0)} ${(baseY - R(amp * 0.5, amp)).toFixed(0)} ${x.toFixed(0)} ${(baseY - R(0, amp * 0.3)).toFixed(0)}`;
  }
  d += ` L900 522 Z`;
  return `<path fill="${color}" opacity="${opacity}" d="${d}"/>`;
}

// точная высота верхнего края земли groundBand(y) в точке x (чтобы трава и корни всегда сидели в земле)
function groundBandY(x, y) {
  const segs = [
    [-40, y, 160, y - 16, 340, y - 2],
    [340, y - 2, 540, y + 10, 720, y - 6],
    [720, y - 6, 830, y - 12, 940, y - 2],
  ];
  for (const [x0, y0, cx, cy, x2, y2] of segs) {
    if (x <= x2 || x2 === 940) {
      const t = Math.max(0, Math.min(1, (x - x0) / (x2 - x0)));
      const u = 1 - t;
      return u * u * y0 + 2 * u * t * cy + t * t * y2;
    }
  }
  return y;
}

// полоса земли с текстурой (камни/щебень) и корнями
function groundBand(y, color, clast = null, n = 9) {
  const id = 'gb' + color.replace('#', '');
  if (!softDefs.has(id)) {
    softDefs.set(id, `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.92"/><stop offset="0.4" stop-color="${color}" stop-opacity="1"/><stop offset="1" stop-color="#020303" stop-opacity="1"/></linearGradient>`);
  }
  let s = `<path fill="url(#${id})" d="M-40 524 L-40 ${y} Q160 ${y - 16} 340 ${y - 2} Q540 ${y + 10} 720 ${y - 6} Q830 ${y - 12} 940 ${y - 2} L940 524 Z"/>`;
  if (clast) {
    for (let i = 0; i < n; i++) {
      const sx = R(20, 880), sy = y + R(12, 90), rw = R(8, 22), rh = R(4, 10);
      s += `<path fill="${clast}" opacity="0.55" d="M${(sx - rw).toFixed(0)} ${sy.toFixed(0)} L${(sx - rw * 0.4).toFixed(0)} ${(sy - rh).toFixed(0)} L${(sx + rw * 0.5).toFixed(0)} ${(sy - rh * 0.7).toFixed(0)} L${(sx + rw).toFixed(0)} ${sy.toFixed(0)} Z"/>`;
    }
  }
  return s;
}

// световое пятно и диск луны (фокус сцены, дышащее гало: пульс умножается на базовую прозрачность)
function glow(cx, cy, r, color, op, pulse = false) {
  const c = softBlob(cx, cy, r, r, color, op);
  return pulse ? `<g class="bg-pulse-glow">${c}</g>` : c;
}
function disc(cx, cy, r, color, op) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" opacity="${op}"/>`;
}

// столб дыма (пепелище): мягкие радиальные пятна вместо тяжёлого feGaussianBlur
function smoke(x, y0, h, color, op) {
  let puffs = '';
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const k = i / (steps - 1);
    const px = x + R(-14, 14) * k;
    const py = y0 - h * (0.12 + k * 0.72);
    const rx = 10 + k * 24;
    const ry = 18 + k * 28;
    puffs += softBlob(px.toFixed(0), py.toFixed(0), Math.round(rx), Math.round(ry), color, (op * (1 - k * 0.45)).toFixed(2));
  }
  return sway(`<g>${puffs}</g>`, R(14, 22), 'b');
}

// знамя на древке: полотнище трепещет
function banner(x, baseY, h, color, poleColor) {
  const topY = baseY - h;
  return `<g>
    <line x1="${x}" y1="${baseY}" x2="${x}" y2="${topY}" stroke="${poleColor}" stroke-width="4"/>
    <circle cx="${x}" cy="${topY - 4}" r="3.4" fill="${poleColor}"/>
    <g class="bg-banner" style="animation-delay:${(-R(0, 3)).toFixed(1)}s">
      <path fill="${color}" d="M${x + 2} ${topY} L${x + 58} ${topY + 7} L${x + 46} ${topY + 22} L${x + 58} ${topY + 38} L${x + 2} ${topY + 40} Z"/>
      <circle cx="${x + 20}" cy="${topY + 20}" r="5" fill="none" stroke="#000" stroke-opacity="0.5" stroke-width="1.6"/>
    </g>
  </g>`;
}

// ворона/мышь в полёте: корпус + два машущих крыла
function flyer(x, y, s, color, kind = 'crow') {
  return ''; // птицы теперь живут в weather.js (canvas: стаи, взмахи, планирование)
  // eslint-disable-next-line no-unreachable
  const dur = kind === 'crow' ? R(26, 40) : R(14, 22);
  const flap = kind === 'crow' ? 0.75 : 0.45;
  return `<g class="bg-fly" style="animation-duration:${dur.toFixed(0)}s;animation-delay:${(-R(0, 30)).toFixed(0)}s">
    <g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${s.toFixed(2)})" fill="${color}">
      <g class="bg-bob" style="animation-duration:${R(3, 5).toFixed(1)}s">
        <ellipse cx="0" cy="0" rx="4.6" ry="2" />
        <path d="M4 0 L9 2 L4 2 Z"/>
        <path class="bg-wing l" style="animation-duration:${flap.toFixed(2)}s" d="M-1 -1 Q-6 -9 -13 -12 Q-7 -4 -3 0 Z"/>
        <path class="bg-wing r" style="animation-duration:${flap.toFixed(2)}s" d="M1 -1 Q6 -9 13 -12 Q7 -4 3 0 Z"/>
      </g>
    </g>
  </g>`;
}

function eyes(n, x0, x1, y0, y1, accent) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = R(x0, x1), y = R(y0, y1);
    s += `<g fill="${accent}" style="color:${accent}">
      <circle class="bg-eye" style="animation-delay:${(-R(0, 7)).toFixed(1)}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${R(1.4, 2.2).toFixed(1)}"/>
    </g>`;
  }
  return s;
}

function dots(n, x0, x1, y0, y1, color, cls, r0 = 1.2, r1 = 2.4) {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += `<circle class="${cls}" style="animation-delay:${(-R(0, 8)).toFixed(1)}s;animation-duration:${R(5, 11).toFixed(1)}s" cx="${R(x0, x1).toFixed(1)}" cy="${R(y0, y1).toFixed(1)}" r="${R(r0, r1).toFixed(1)}" fill="${color}"/>`;
  }
  return s;
}

function fog(cx, cy, rx, ry, color, opacity, second) {
  return softBlob(cx, cy, rx, ry, color, opacity, `class="bg-fog${second ? '2' : ''}"`);
}

// ---- сцены биомов: каждая возвращает scene(градиент, силуэты, детали) ----

const BUILDERS = {
  b0() { // Мёртвый лес — живой качающийся лес с батчингом анимаций: всё шевелится от ветра, но в ~32 группах вместо ~210
    const far = '#0b120d', mid = '#080e0a', near = '#040805', rim = '#243327', eye = '#657a52';
    const H_Y = 258; // линия земли поднята, чтобы ноги врага уверенно опирались на лесную поляну
    const gFloor = (x) => groundBandY(x, H_Y) + 4;
    const flushSway = (buckets, d0, d1) => buckets.map((b, i) => (b ? sway(`<g>${b}</g>`, R(d0, d1), i & 1 ? 'b' : '') : '')).join('');

    // === 1. ДАЛЬНИЙ + СРЕДНЕ-ДАЛЬНИЙ ЛЕС (bg-svg-back, GPU-параллакс 'a') ===
    let farL = glow(240, 68, 120, '#7a90a2', 0.065, true) + disc(240, 68, 28, '#9aaab8', 0.24)
      + distantRuin(528, H_Y - 10, '#0d1510')
      + deadHorizon(H_Y - 12, 34, far, 1);
    const farBuckets = ['', ''];
    for (let i = 0; i < 22; i++) {
      farBuckets[i & 1] += deadTree(R(12, 888), R(H_Y - 2, H_Y + 12), R(95, 172), far, 1, { weight: 0.044, branches: RI(3, 5), depth: 1, static: true });
    }
    farL += flushSway(farBuckets, 10, 14);

    // лунные лучи между дальним и средним лесом
    const midMist = moonRay(242, 72, 338, 290, 8, 34, '#8aa2ac', 0.036)
      + moonRay(248, 70, 408, 282, 6, 26, '#8aa2ac', 0.028)
      + moonRay(236, 74, 278, 296, 6, 22, '#8aa2ac', 0.024);

    // ЗАДНИЙ СРЕДНИЙ ПЛАН (рисуется ДО глубоких птиц #bg-fx-deep — птицы пролетают между этими деревьями и ближними)
    let midBack = groundBand(H_Y, mid, '#101a12', 16);
    midBack += mound(200, H_Y + 18, 135, 20, '#0a120c', 1) + mound(700, H_Y + 20, 145, 22, '#0a120c', 1);
    const midBackBuckets = ['', ''];
    for (let i = 0; i < 18; i++) {
      const slot = 24 + (i / 17) * 852 + R(-18, 18);
      const isCenter = slot > 300 && slot < 600;
      const ty = Math.max(gFloor(slot) + 4, R(H_Y + 7, H_Y + 19));
      const th = isCenter ? R(135, 195) : R(145, 220);
      midBackBuckets[i & 1] += deadTree(slot, ty, th, '#09100b', 0.96, { weight: 0.048, branches: RI(3, 5), depth: 1, static: true });
    }
    midBack += flushSway(midBackBuckets, 9, 13);

    // === 2. СРЕДНИЙ + БЛИЖНИЙ ЛЕС (bg-svg-front, GPU-параллакс 'b') ===
    // Трава каждого плана батчится в 3 общих волны качания вместо ~110 отдельных <g class="bg-sway">!
    const midGrass = ['', '', ''];
    let mgIdx = 0;
    const addMidGrass = (x0, x1, y0, y1, n, col, op, sc) => {
      midGrass[mgIdx++ % 3] += grassTufts(x0, x1, y0, y1, n, col, op, gFloor, sc, true);
    };

    let midL = '';
    midL += `<path fill="#101b12" opacity="0.52" d="M210 342 Q350 282 450 280 Q555 282 690 342 Q580 388 450 386 Q320 388 210 342 Z"/>`;
    midL += softBlob(450, 326, 170, 34, '#18271b', 0.36);
    midL += softBlob(450, 425, 195, 42, '#0d160f', 0.34);
    midL += `<ellipse cx="450" cy="306" rx="76" ry="10" fill="#050906" opacity="0.46"/>`;
    midL += fallenLog(174, 344, 96, -6, '#070d08', '#1b2b1d');
    midL += fallenLog(632, 354, 108, 7, '#060c07', '#1a291c');
    midL += mushrooms(212, 346, 3, '#4c5646', '#69785c') + mushrooms(662, 357, 4, '#485242', '#627056');
    addMidGrass(18, 315, H_Y + 12, H_Y + 58, 16, '#0b150e', 0.95, 0.78);
    addMidGrass(585, 882, H_Y + 12, H_Y + 58, 16, '#0b150e', 0.95, 0.78);
    addMidGrass(170, 272, 342, 348, 5, '#09120b', 1, 0.9);
    addMidGrass(626, 738, 352, 360, 5, '#09120b', 1, 0.9);
    midL += `<g fill="#060b07">
      <path d="M240 286 L244 258 L249 286 Z M262 286 L265 263 L270 286 Z M284 286 L289 260 L294 286 Z"/>
      <line x1="234" y1="272" x2="298" y2="269" stroke="#060b07" stroke-width="2.2"/>
    </g>`;
    midL += ironFenceAndCross(576, 288);
    midL += stone(322, 288, 14, 24, -9, '#070c08', 1) + stone(556, 292, 16, 26, 7, '#070c08', 1);
    addMidGrass(312, 334, 286, 291, 3, '#0a140d', 1, 0.72);
    addMidGrass(545, 568, 290, 295, 3, '#0a140d', 1, 0.72);
    const mh = menhirParts(656, 304, 22, 54, '#070d09', '#5a7852', -3);
    midL += mh.body;
    addMidGrass(644, 678, 302, 308, 4, '#0a140d', 1, 0.78);
    const gl = gothicLanternParts(269, 326);
    const midTrees = [
      { ty: 326, html: gl.post },
    ];
    addMidGrass(258, 284, 324, 329, 3, '#09120b', 1, 0.82);
    for (let i = 0; i < 16; i++) {
      let tx = i < 8 ? R(15, 330) : R(570, 885);
      if (tx > 250 && tx < 318) tx = tx < 284 ? R(15, 248) : R(320, 342);
      const ty = R(H_Y + 26, H_Y + 74);
      midTrees.push({ tx, ty, th: R(185, 275), col: '#060b07', gcol: '#060b07', batched: true, opts: { branches: RI(4, 6), depth: 1, rim, static: true } });
    }
    for (let i = 0; i < 6; i++) {
      const tx = 322 + (i / 5) * 256 + R(-14, 14);
      const ty = Math.max(gFloor(tx) + 8, R(H_Y + 18, H_Y + 34));
      midTrees.push({ tx, ty, th: R(145, 200), col: '#070d08', gcol: '#070d08', batched: true, opts: { weight: 0.052, branches: RI(4, 5), depth: 1, rim, static: true } });
    }
    // 4 крупных средних дерева качаются индивидуально
    for (const [tx0, ty, th] of [[105, 368, 250], [228, 362, 232], [678, 366, 238], [798, 374, 260]]) {
      midTrees.push({ tx: tx0 + R(-12, 12), ty, th, col: '#050906', gcol: '#050906', batched: false, opts: { weight: 0.064, branches: 5, depth: 2, rim } });
    }
    midTrees.sort((a, b) => a.ty - b.ty);
    const midTreeBuckets = ['', '', ''];
    let mtIdx = 0;
    let midSolo = '';
    for (const tr of midTrees) {
      if (tr.html) { midSolo += tr.html; continue; }
      addMidGrass(tr.tx - 14, tr.tx + 14, tr.ty - 2, tr.ty + 2, 2, tr.gcol, 1, 0.85);
      if (tr.batched) midTreeBuckets[mtIdx++ % 3] += deadTree(tr.tx, tr.ty, tr.th, tr.col, 1, tr.opts);
      else midSolo += deadTree(tr.tx, tr.ty, tr.th, tr.col, 1, tr.opts);
    }
    midL += flushSway(midGrass, 4.8, 7.2) + flushSway(midTreeBuckets, 8.5, 13) + midSolo;

    // Передний план: 6 ближних деревьев качаются индивидуально, трава и папоротники сгруппированы в общие волны ветра
    const nearGrass = ['', '', ''];
    let ngIdx = 0;
    const addNearGrass = (x0, x1, y0, y1, n, col, op, sc) => {
      nearGrass[ngIdx++ % 3] += grassTufts(x0, x1, y0, y1, n, col, op, gFloor, sc, true);
    };
    let nearL = fallenLog(26, 466, 118, -7, '#030604', '#132016');
    nearL += `<path fill="#040805" d="M770 474 L795 458 L825 462 L840 476 Z"/>`;
    const nearTrees = [
      { tx: 132, ty: 436, th: 295, col: near, opts: { weight: 0.074, branches: 5, depth: 2, rim } },
      { tx: 772, ty: 444, th: 275, col: near, opts: { weight: 0.070, branches: 4, depth: 2, broken: true, rim } },
      { tx: 204, ty: 492, th: 395, col: '#020503', opts: { weight: 0.094, branches: 6, depth: 2, rim: '#1d2b20' }, mush: true },
      { tx: 702, ty: 498, th: 415, col: '#020503', opts: { weight: 0.096, branches: 6, depth: 2, rim: '#1d2b20' }, mush: true },
      { tx: 46,  ty: 522, th: 420, col: '#010302', opts: { weight: 0.102, branches: 6, depth: 2, rim: '#18241b' } },
      { tx: 858, ty: 522, th: 425, col: '#010302', opts: { weight: 0.102, branches: 6, depth: 2, rim: '#18241b' } },
    ];
    nearTrees.sort((a, b) => a.ty - b.ty);
    for (const tr of nearTrees) {
      addNearGrass(tr.tx - 28, tr.tx + 28, tr.ty - 5, tr.ty + 4, 5, '#050b07', 1, 1.05);
      nearL += deadTree(tr.tx, tr.ty, tr.th, tr.col, 1, tr.opts);
      if (tr.mush) {
        const side = tr.tx < 450 ? 1 : -1;
        nearL += mushrooms(tr.tx + side * 14, tr.ty - 2, 3, '#444e3f', '#607055');
      }
    }
    nearL += surfaceRoot(208, 488, 1, 86) + surfaceRoot(696, 494, -1, 90);
    nearL += surfaceRoot(192, 466, 1, 56) + surfaceRoot(712, 470, -1, 58);
    // папоротники и свисающий мох качаются в 3 группах (лево / право / верх) вместо 6 отдельных
    nearL += sway(`<g>${brambleAndFerns(218, 514, 1, 1.05, '#030704', true)}${brambleAndFerns(138, 494, 1, 0.88, '#040906', true)}</g>`, R(6.5, 9.0));
    nearL += sway(`<g>${brambleAndFerns(684, 516, -1, 1.05, '#030704', true)}${brambleAndFerns(768, 498, -1, 0.88, '#040906', true)}</g>`, R(6.8, 9.4), 'b');
    nearL += sway(`<g>${hangingMoss(212, 74, 5, '#030704', true)}${hangingMoss(642, 66, 5, '#030704', true)}</g>`, R(5.8, 8.2), 'b');
    addNearGrass(22, 148, 464, 474, 5, '#050b07', 1, 1.0);
    addNearGrass(764, 848, 470, 480, 5, '#050b07', 1, 1.0);
    addNearGrass(180, 320, 496, 518, 7, '#040906', 0.95, 1.05);
    addNearGrass(580, 725, 496, 518, 7, '#040906', 0.95, 1.05);
    nearL += flushSway(nearGrass, 4.6, 6.8);

    // === 3. ЖИВОЙ СЛОЙ (bg-svg-live): облака, туман, глаза, руна менгира, качающийся фонарь и светлячки ===
    const backSil = farL + midMist + midBack;
    const frontSil = midL + nearL;
    const skyLive = softBlob(320, 96, 200, 16, '#18211c', 0.42, 'class="bg-fog" style="animation-duration:58s"')
      + softBlob(640, 66, 165, 13, '#17201b', 0.35, 'class="bg-fog2" style="animation-duration:76s"')
      + fireflies(6, 130, 770, 155, 272, '#b6d498', '#6f9a54', { scale: 0.34, op: 0.42 });
    const midLive = eyes(5, 190, 710, H_Y - 8, H_Y + 14, eye)
      + mh.rune
      + gl.lamp
      + fireflies(6, 160, 740, 175, 315, '#c2de9e', '#82ad5e', { scale: 0.62, op: 0.68 });
    const extraLive = `${pxLayer('a', skyLive)}${pxLayer('b', midLive)}`;
    const live = `
      ${fog(250, 316, 340, 46, '#2b3b2c', 0.14)}
      ${fog(660, 352, 290, 42, '#253326', 0.11, true)}
      ${fireflies(6, 210, 690, 200, 375, '#d2eba8', '#96c26e', { scale: 1.05, op: 0.96 })}`;
    return sceneSplit('#0d1410', '#050806', backSil, frontSil, live, extraLive, { backPx: 'a', frontPx: 'b' });
  },
  b1() { // Гнилые топи — туманная вода, заросли ив, камыш, мостки и болотные огни
    const far = '#0a110c', mid = '#070d09', near = '#040805', rim = '#223828';
    let farL = glow(260, 82, 140, '#7a9c88', 0.10, true)
      + deadHorizon(290, 22, far, 0.9);
    for (let i = 0; i < 14; i++) {
      farL += deadTree(R(15, 885), R(300, 314), R(85, 150), far, 0.88, { weight: 0.04, branches: RI(3, 5), depth: 1 });
    }
    const midMist = fog(450, 296, 440, 44, '#1f3626', 0.16);
    let midL = `<rect x="-30" y="308" width="960" height="216" fill="#0a140e"/>
      <rect x="-30" y="307" width="960" height="1.8" fill="#1d2f22" opacity="0.5"/>`;
    // мерцающие отблески на воде (от горизонта до переднего берега)
    for (let i = 0; i < 15; i++) {
      midL += `<rect class="bg-shimmer" x="${R(10, 780).toFixed(0)}" y="${R(322, 460).toFixed(0)}" width="${R(36, 120).toFixed(0)}" height="2" rx="1" fill="#1e3326" style="animation-delay:${(-R(0, 4)).toFixed(1)}s;animation-duration:${R(3, 6).toFixed(1)}s"/>`;
    }
    // полузатопленные кочки с деревьями и камышом (все корни в кочках ниже y=322)
    for (let i = 0; i < 8; i++) {
      const hx = i < 4 ? R(30, 310) : R(590, 870);
      const hy = R(328, 376);
      midL += mound(hx, hy + 6, R(46, 82), R(16, 26), mid, 0.96);
      midL += deadTree(hx, hy + 2, R(145, 235), mid, 0.96, { weight: 0.05, branches: RI(4, 6), depth: 1, rim });
      midL += reeds(hx + R(-28, 20), hy + 4, RI(4, 7), mid, 0.92);
    }
    // старые покосившиеся мостки слева
    midL += `<g fill="#050a07" opacity="0.92">
      <rect x="235" y="352" width="6" height="34"/><rect x="275" y="356" width="6" height="32"/>
      <path d="M210 354 L295 360 L295 365 L210 360 Z"/>
    </g>`;
    let nearL = groundBand(446, near, '#0c1810', 10);
    nearL += grassTufts(15, 885, 446, 492, 34, '#060c08', 0.9);
    nearL += reeds(20, 476, 11, near, 0.96) + reeds(752, 478, 10, near, 0.96) + reeds(360, 492, 6, near, 0.88);
    nearL += deadTree(58, 518, 290, '#020503', 1, { weight: 0.08, branches: 5, depth: 2, rim: '#16261b' });
    nearL += deadTree(855, 516, 310, '#020503', 1, { weight: 0.075, branches: 5, depth: 2, rim: '#16261b' });
    const sil = `
      ${pxLayer('a', farL)}
      ${midMist}
      ${pxLayer('b', midL)}
      ${pxLayer('c', nearL)}`;
    const live = `
      ${fog(450, 340, 400, 52, '#223b28', 0.16)}
      ${fog(210, 396, 260, 42, '#1e3524', 0.12, true)}
      ${fireflies(12, 50, 850, 220, 415, '#c6f5cf', '#5eb878')}`;
    return scene('#101912', '#060b08', sil, live);
  },
  b2() { // Забытый погост — мрачное готическое кладбище на подступах к Осквернённому собору
    const far = '#080a0f', farHi = '#131822', mid = '#05070a', near = '#020304';
    const rim = '#1d2532', rimSoft = '#263040', stoneDark = '#050609', stoneMid = '#0b0e14', moss = '#101813';
    const H_Y = 264;
    const gFloor = (x) => groundBandY(x, H_Y) + 4;

    // Глубокие тёмные градиенты (минимум серого — тёмный обсидиан и холодный лунный отсвет)
    const regDef = (id, xml) => { if (!softDefs.has(id)) softDefs.set(id, xml); return id; };
    const stoneGrad = regDef('b2_stone_g', `<linearGradient id="b2_stone_g" x1="0" y1="0" x2="1" y2="1">`
      + `<stop offset="0" stop-color="#10141c"/><stop offset="0.45" stop-color="#080a0f"/><stop offset="1" stop-color="#030406"/></linearGradient>`);
    const groundGrad = regDef('b2_ground_g', `<linearGradient id="b2_ground_g" x1="0" y1="0" x2="0" y2="1">`
      + `<stop offset="0" stop-color="#090c11"/><stop offset="0.4" stop-color="#06080c"/><stop offset="1" stop-color="#020305"/></linearGradient>`);
    const dampGrad = regDef('b2_damp_g', `<linearGradient id="b2_damp_g" x1="0" y1="0" x2="0" y2="1">`
      + `<stop offset="0" stop-color="#010203" stop-opacity="0.72"/><stop offset="1" stop-color="#010203" stop-opacity="0"/></linearGradient>`);

    // Естественные неровные гряды рельефа вместо шаблонных «полуовалов»
    const terrainLayer = (pts, col, hiCol, hiOp = 0.28) => {
      let d = `M${pts[0][0]} ${pts[0][1]}`;
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1], cur = pts[i];
        const mx = ((prev[0] + cur[0]) * 0.5).toFixed(1);
        const my = ((prev[1] + cur[1]) * 0.5).toFixed(1);
        d += ` Q${prev[0]} ${prev[1]} ${mx} ${my}`;
      }
      const last = pts[pts.length - 1];
      const ridgeD = `${d} L${last[0]} ${last[1]}`;
      return `<path fill="${col}" d="${ridgeD} L920 530 L-20 530 Z"/>`
        + `<path fill="none" stroke="${hiCol}" stroke-width="0.9" opacity="${hiOp}" d="${ridgeD}"/>`;
    };

    // Мрачный остроконечный готический собор на горизонте, прочно сидящий на скалистом утёсе (by уходит глубоко ниже гребня)
    const distantCathedral = (cx, by) => `<g opacity="0.92">
      <!-- массивное основание-фундамент и контрфорсы, уходящие вниз в рельеф (не висит в воздухе!) -->
      <path fill="#07090e" d="M${cx - 68} ${by + 36} L${cx - 64} ${by - 20} L${cx - 56} ${by - 24} L${cx - 55} ${by - 46} L${cx - 52} ${by - 62} L${cx - 49} ${by - 46} L${cx - 48} ${by - 28} L${cx - 41} ${by - 32} L${cx - 40} ${by - 72} L${cx - 36} ${by - 94} L${cx - 33} ${by - 116} L${cx - 30} ${by - 94} L${cx - 26} ${by - 72} L${cx - 25} ${by - 44} L${cx - 19} ${by - 50} L${cx - 18} ${by - 68} L${cx - 15} ${by - 56} L${cx - 14} ${by - 88} L${cx - 8} ${by - 112} L${cx - 2} ${by - 156} L${cx + 4} ${by - 112} L${cx + 10} ${by - 88} L${cx + 11} ${by - 54} L${cx + 18} ${by - 48} L${cx + 21} ${by - 68} L${cx + 24} ${by - 52} L${cx + 26} ${by - 84} L${cx + 31} ${by - 92} L${cx + 36} ${by - 78} L${cx + 39} ${by - 84} L${cx + 41} ${by - 42} L${cx + 49} ${by - 36} L${cx + 51} ${by - 56} L${cx + 54} ${by - 42} L${cx + 56} ${by - 24} L${cx + 64} ${by - 18} L${cx + 70} ${by + 36} Z"/>
      <path fill="#07090e" d="M${cx - 50} ${by - 22} L${cx - 34} ${by - 48} L${cx - 34} ${by - 42} L${cx - 46} ${by - 20} Z M${cx + 52} ${by - 22} L${cx + 36} ${by - 46} L${cx + 36} ${by - 40} L${cx + 48} ${by - 20} Z"/>
      <path fill="none" stroke="#1e2736" stroke-width="0.7" opacity="0.58" d="M${cx - 40} ${by - 72} L${cx - 33} ${by - 116} M${cx - 14} ${by - 88} L${cx - 8} ${by - 112} L${cx - 2} ${by - 156} M${cx + 26} ${by - 84} L${cx + 31} ${by - 92}"/>
      <g fill="#0e131c" opacity="0.55">
        <path d="M${cx - 34} ${by - 50} L${cx - 34} ${by - 66} L${cx - 33} ${by - 70} L${cx - 32} ${by - 66} L${cx - 32} ${by - 50} Z"/>
        <path d="M${cx - 4} ${by - 58} L${cx - 4} ${by - 80} L${cx - 2} ${by - 86} L${cx} ${by - 80} L${cx} ${by - 58} Z"/>
        <path d="M${cx + 31} ${by - 50} L${cx + 31} ${by - 66} L${cx + 32.5} ${by - 70} L${cx + 34} ${by - 66} L${cx + 34} ${by - 50} Z"/>
      </g>
      <path fill="none" stroke="#18202c" stroke-width="0.75" d="M${cx - 2} ${by - 156} L${cx - 2} ${by - 168} M${cx - 5} ${by - 163} L${cx + 1} ${by - 163}"/>
    </g>`;

    // Готический склеп-часовня (темнее, строже, с острой двускатной крышей и обломанным крестом)
    const chapelCrypt = (cx, by, sc = 1) => {
      const w = 72 * sc, h = 72 * sc;
      const xL = cx - w * 0.5, xR = cx + w * 0.5, wallTop = by - h * 0.58, roofTop = by - h;
      const arW = 12 * sc, arH = 34 * sc;
      let blocks = '';
      for (let r = 0; r < 5; r++) {
        const ry = wallTop + 5 + r * (7.2 * sc);
        blocks += `<line x1="${(xL + 3).toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(xR - 3).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="#020305" stroke-width="0.7" opacity="0.75"/>`;
        for (let c = 0; c < 4; c++) {
          const bx = xL + 6 + (c + (r % 2) * 0.45) * (15 * sc);
          if (bx > xL + 4 && bx < xR - 4) blocks += `<line x1="${bx.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${(ry + 7.2 * sc).toFixed(1)}" stroke="#020305" stroke-width="0.65" opacity="0.65"/>`;
        }
      }
      return `<g>
        <path fill="#06080c" d="M${xL - 8 * sc} ${by + 2} L${xL - 5 * sc} ${by - 4 * sc} L${xR + 5 * sc} ${by - 4 * sc} L${xR + 8 * sc} ${by + 2} Z"/>
        <path fill="url(#${stoneGrad})" d="M${xL} ${by - 3 * sc} L${xL + 1} ${wallTop} L${cx} ${roofTop} L${xR - 1} ${wallTop} L${xR} ${by - 3 * sc} Z"/>
        <path fill="#06080c" d="M${xL - 6 * sc} ${by - 3 * sc} L${xL - 4 * sc} ${wallTop + 6 * sc} L${xL + 2} ${wallTop + 3 * sc} L${xL + 2} ${by - 3 * sc} Z"/>
        <path fill="#040508" d="M${xR - 2} ${by - 3 * sc} L${xR - 2} ${wallTop + 3 * sc} L${xR + 4 * sc} ${wallTop + 6 * sc} L${xR + 6 * sc} ${by - 3 * sc} Z"/>
        ${blocks}
        <rect x="${(xL + 6).toFixed(1)}" y="${(wallTop + 3).toFixed(1)}" width="${(10 * sc).toFixed(1)}" height="${(26 * sc).toFixed(1)}" fill="url(#${dampGrad})"/>
        <rect x="${(xR - 15 * sc).toFixed(1)}" y="${(wallTop + 5).toFixed(1)}" width="${(9 * sc).toFixed(1)}" height="${(24 * sc).toFixed(1)}" fill="url(#${dampGrad})"/>
        <path fill="#080a0f" d="M${xL - 6 * sc} ${wallTop + 2} L${cx} ${roofTop - 5 * sc} L${xR + 6 * sc} ${wallTop + 2} L${xR + 2} ${wallTop + 6 * sc} L${cx} ${roofTop + 2 * sc} L${xL - 2} ${wallTop + 6 * sc} Z"/>
        <path fill="none" stroke="${rimSoft}" stroke-width="0.8" opacity="0.4" d="M${xL - 5 * sc} ${wallTop + 2} L${cx} ${roofTop - 5 * sc}"/>
        <!-- узкая готическая щель в тимпане -->
        <path fill="#020304" d="M${cx - 2 * sc} ${(roofTop + 18 * sc).toFixed(1)} L${cx - 2 * sc} ${(roofTop + 11 * sc).toFixed(1)} L${cx} ${(roofTop + 8 * sc).toFixed(1)} L${cx + 2 * sc} ${(roofTop + 11 * sc).toFixed(1)} L${cx + 2 * sc} ${(roofTop + 18 * sc).toFixed(1)} Z"/>
        <!-- глубокий стрельчатый портал входа -->
        <path fill="#080b10" d="M${cx - arW - 3 * sc} ${by - 3 * sc} L${cx - arW - 3 * sc} ${by - arH * 0.62} Q${cx - arW - 1.5 * sc} ${by - arH * 1.02} ${cx} ${by - arH * 1.12} Q${cx + arW + 1.5 * sc} ${by - arH * 1.02} ${cx + arW + 3 * sc} ${by - arH * 0.62} L${cx + arW + 3 * sc} ${by - 3 * sc} Z"/>
        <path fill="#010203" d="M${cx - arW} ${by - 3 * sc} L${cx - arW} ${by - arH * 0.6} Q${cx - arW * 0.9} ${by - arH * 0.94} ${cx} ${by - arH} Q${cx + arW * 0.9} ${by - arH * 0.94} ${cx + arW} ${by - arH * 0.6} L${cx + arW} ${by - 3 * sc} Z"/>
        <g stroke="#11161f" stroke-width="0.85" opacity="0.85">
          <line x1="${cx - 5.5 * sc}" y1="${by - arH * 0.84}" x2="${cx - 5.5 * sc}" y2="${by - 3 * sc}"/>
          <line x1="${cx}" y1="${by - arH * 0.96}" x2="${cx - 1.2 * sc}" y2="${by - 15 * sc}"/>
          <line x1="${cx + 5.5 * sc}" y1="${by - arH * 0.84}" x2="${cx + 5.5 * sc}" y2="${by - 3 * sc}"/>
          <line x1="${cx - arW}" y1="${by - arH * 0.56}" x2="${cx + arW}" y2="${by - arH * 0.56}"/>
        </g>
        <path fill="${moss}" opacity="0.65" d="M${xL - 1} ${wallTop + 6 * sc} Q${xL + 8 * sc} ${wallTop + 3 * sc} ${xL + 13 * sc} ${wallTop + 12 * sc} Q${xL + 4 * sc} ${wallTop + 14 * sc} ${xL - 1} ${wallTop + 11 * sc} Z"/>
        <!-- тонкий кованый готический крест с трилистниками на коньке -->
        <path fill="none" stroke="#080b10" stroke-width="1.5" stroke-linecap="round" d="M${cx} ${roofTop - 4 * sc} L${cx} ${roofTop - 21 * sc} M${cx - 5.5 * sc} ${roofTop - 15 * sc} L${cx + 5.5 * sc} ${roofTop - 15 * sc}"/>
        <circle cx="${cx}" cy="${(roofTop - 21 * sc).toFixed(1)}" r="1.4" fill="#0b0e15"/>
        <circle cx="${(cx - 5.5 * sc).toFixed(1)}" cy="${(roofTop - 15 * sc).toFixed(1)}" r="1.3" fill="#0b0e15"/>
        <circle cx="${(cx + 5.5 * sc).toFixed(1)}" cy="${(roofTop - 15 * sc).toFixed(1)}" r="1.3" fill="#0b0e15"/>
      </g>`;
    };

    // 3 разных типа готических крестов (0: тонкий кованый с трилистниками, 1: старый каменный с обломом, 2: придорожный с козырьком)
    const gothicCross = (x, by, h, tilt = 0, kind = 0, col = stoneDark) => {
      const tr = `transform="rotate(${tilt} ${x} ${by})"`;
      if (kind === 0) {
        // Тонкий кованый крест с трилистниками и диагональными лучами в центре
        const armW = h * 0.38, armY = by - h * 0.74, lw = Math.max(1.5, h * 0.036);
        return `<g ${tr}>
          <path fill="${col}" d="M${x - 7} ${by + 1} L${x - 5} ${by - 5} L${x + 5} ${by - 5} L${x + 7} ${by + 1} Z"/>
          <path fill="none" stroke="${col}" stroke-width="${lw.toFixed(1)}" stroke-linecap="round" d="M${x} ${by - 4} L${x} ${by - h} M${x - armW * 0.5} ${armY} L${x + armW * 0.5} ${armY}"/>
          <path fill="none" stroke="${col}" stroke-width="${(lw * 0.55).toFixed(1)}" d="M${x - 5} ${armY - 5} L${x + 5} ${armY + 5} M${x + 5} ${armY - 5} L${x - 5} ${armY + 5}"/>
          <g fill="${col}">
            <circle cx="${x}" cy="${(by - h).toFixed(1)}" r="${(lw * 0.95).toFixed(1)}"/>
            <circle cx="${(x - armW * 0.5).toFixed(1)}" cy="${armY.toFixed(1)}" r="${(lw * 0.85).toFixed(1)}"/>
            <circle cx="${(x + armW * 0.5).toFixed(1)}" cy="${armY.toFixed(1)}" r="${(lw * 0.85).toFixed(1)}"/>
          </g>
        </g>`;
      }
      if (kind === 2) {
        // Старый придорожный крест с острым деревянно-каменным козырьком (как в Dark Souls / Bloodborne)
        const w = Math.max(1.8, h * 0.048), armW = h * 0.42, armY = by - h * 0.72, topY = by - h;
        return `<g ${tr}>
          <path fill="${col}" d="M${x - w * 2.5} ${by + 1} L${x - w * 1.8} ${by - 6} L${x + w * 1.8} ${by - 6} L${x + w * 2.5} ${by + 1} Z"/>
          <path fill="${col}" d="M${x - w * 0.7} ${by - 5} L${x - w * 0.5} ${topY + 4} L${x + w * 0.5} ${topY + 4} L${x + w * 0.7} ${by - 5} Z"/>
          <path fill="${col}" d="M${x - armW * 0.5} ${armY - w * 0.55} L${x + armW * 0.5} ${armY - w * 0.55} L${x + armW * 0.5} ${armY + w * 0.55} L${x - armW * 0.5} ${armY + w * 0.55} Z"/>
          <!-- остроконечный козырёк-навес -->
          <path fill="#080b10" d="M${x - armW * 0.58} ${armY - h * 0.14} L${x} ${topY - 4} L${x + armW * 0.58} ${armY - h * 0.14} L${x + armW * 0.48} ${armY - h * 0.08} L${x} ${topY + 2} L${x - armW * 0.48} ${armY - h * 0.08} Z"/>
          <path fill="none" stroke="${rimSoft}" stroke-width="0.6" opacity="0.32" d="M${x - armW * 0.56} ${armY - h * 0.14} L${x} ${topY - 4}"/>
        </g>`;
      }
      // kind === 1: Асимметричный старый каменный крест со сколотым краем и вросшим основанием (без линий поверх пересечения)
      const w = Math.max(2.0, h * 0.056), armW = h * 0.42, armY = by - h * 0.73, baseH = h * 0.12;
      return `<g ${tr}>
        <path fill="${col}" d="M${x - w * 2.6} ${by + 1} L${x - w * 2.1} ${by - baseH} L${x + w * 2.1} ${by - baseH} L${x + w * 2.6} ${by + 1} Z"/>
        <path fill="${col}" d="M${x - w * 0.75} ${by - baseH + 1} L${x - w * 0.52} ${armY + w * 0.65} L${x - armW * 0.48} ${armY + w * 0.52} L${x - armW * 0.5} ${armY - w * 0.48} L${x - w * 0.52} ${armY - w * 0.65} L${x - w * 0.44} ${by - h + 2} L${x + w * 0.44} ${by - h + 6} L${x + w * 0.52} ${armY - w * 0.65} L${x + armW * 0.32} ${armY - w * 0.52} L${x + armW * 0.36} ${armY + w * 0.48} L${x + w * 0.52} ${armY + w * 0.65} L${x + w * 0.75} ${by - baseH + 1} Z"/>
      </g>`;
    };

    // Тип памятника 1: Детализированная готическая стела-табернакль (колонки, трилистник, барельеф в нише, резной карниз)
    const gothicStele = (x, by, w, h, tilt = 0, broken = false) => {
      const tr = `transform="rotate(${tilt} ${x} ${by})"`;
      const xL = x - w * 0.5, xR = x + w * 0.5, shY = by - h * 0.72, topY = by - h;
      const bodyD = broken
        ? `M${xL} ${by - 5} L${xL + 1} ${shY} L${xL - 1.5} ${shY - 6} L${xL + 1.5} ${shY - 13} L${xL + 4} ${shY - 4} L${x - 1} ${topY + 2} L${x + w * 0.24} ${shY - 2} L${xR - 1} ${shY + 8} L${xR} ${by - 5} Z`
        : `M${xL} ${by - 5} L${xL + 1} ${shY} L${xL - 1.5} ${shY - 7} L${xL + 1.5} ${shY - 15} L${xL + 4.5} ${shY - 5} L${x} ${topY} L${xR - 4.5} ${shY - 5} L${xR - 1.5} ${shY - 15} L${xR + 1.5} ${shY - 7} L${xR - 1} ${shY} L${xR} ${by - 5} Z`;
      return `<g ${tr}>
        <!-- двухступенчатый цоколь с карнизом -->
        <path fill="#05070b" d="M${xL - 5} ${by + 1} L${xL - 3} ${by - 4} L${xR + 3} ${by - 4} L${xR + 5} ${by + 1} Z"/>
        <path fill="#0a0e16" d="M${xL - 2.5} ${by - 4} L${xL - 1.5} ${by - 7} L${xR + 1.5} ${by - 7} L${xR + 2.5} ${by - 4} Z"/>
        <!-- тело стелы: тёмный камень + светлая левая фаска объёма -->
        <path fill="url(#${stoneGrad})" d="${bodyD}"/>
        <path fill="#111722" opacity="0.55" d="M${xL} ${by - 7} L${xL + 1} ${shY} L${xL + 4.5} ${shY - 5} L${xL + 4.5} ${by - 7} Z"/>
        <!-- глубокая стрельчатая ниша с боковыми колонками и барельефным крестом -->
        <path fill="#020305" d="M${xL + w * 0.23} ${by - 10} L${xL + w * 0.23} ${shY + h * 0.16} Q${x} ${shY - 1} ${xR - w * 0.23} ${shY + h * 0.16} L${xR - w * 0.23} ${by - 10} Z"/>
        <path fill="none" stroke="#222c3c" stroke-width="0.7" opacity="0.65" d="M${xL + w * 0.23} ${by - 10} L${xL + w * 0.23} ${shY + h * 0.16} Q${x} ${shY - 1} ${xR - w * 0.23} ${shY + h * 0.16}"/>
        <line x1="${(xL + w * 0.16).toFixed(1)}" y1="${by - 10}" x2="${(xL + w * 0.16).toFixed(1)}" y2="${(shY + h * 0.14).toFixed(1)}" stroke="#1a2230" stroke-width="1.1"/>
        <line x1="${(xR - w * 0.16).toFixed(1)}" y1="${by - 10}" x2="${(xR - w * 0.16).toFixed(1)}" y2="${(shY + h * 0.14).toFixed(1)}" stroke="#0b0f16" stroke-width="1.1"/>
        <!-- вырезанный рельефный крест внутри ниши -->
        <path fill="none" stroke="#1b2330" stroke-width="1.1" d="M${x} ${(shY + h * 0.16).toFixed(1)} L${x} ${(by - 15).toFixed(1)} M${(x - w * 0.15).toFixed(1)} ${(shY + h * 0.27).toFixed(1)} L${(x + w * 0.15).toFixed(1)} ${(shY + h * 0.27).toFixed(1)}"/>
        <!-- горизонтальный поясок-карниз и лунный блик по острым ребрам -->
        <line x1="${xL - 1}" y1="${by - 7}" x2="${xR + 1}" y2="${by - 7}" stroke="#253042" stroke-width="0.6" opacity="0.45"/>
        <path fill="none" stroke="#2a3648" stroke-width="0.7" opacity="0.48" d="M${xL + 1} ${by - 7} L${xL + 1} ${shY} M${xL + 4.5} ${shY - 5} L${x} ${topY}"/>
      </g>`;
    };

    // Тип памятника 2: Детализированный саркофаг (ступенчатый цоколь, готическая аркатура с колонками, профилированная крышка)
    const sarcophagus = (x, by, w, h, shifted = false) => {
      const xL = x - w * 0.5, xR = x + w * 0.5, lidY = by - h;
      const sh = shifted ? 5 : 0;
      let arcs = '';
      const nArcs = 4, aw = (w - 10) / nArcs;
      for (let i = 0; i < nArcs; i++) {
        const ax0 = xL + 5 + i * aw + 1.5, ax1 = ax0 + aw - 3, am = (ax0 + ax1) * 0.5;
        arcs += `<path fill="#020305" d="M${ax0.toFixed(1)} ${by - 6} L${ax0.toFixed(1)} ${(lidY + 11).toFixed(1)} Q${am.toFixed(1)} ${(lidY + 6).toFixed(1)} ${ax1.toFixed(1)} ${(lidY + 11).toFixed(1)} L${ax1.toFixed(1)} ${by - 6} Z"/>`
          + `<path fill="none" stroke="#1e2736" stroke-width="0.55" opacity="0.55" d="M${ax0.toFixed(1)} ${by - 6} L${ax0.toFixed(1)} ${(lidY + 11).toFixed(1)} Q${am.toFixed(1)} ${(lidY + 6).toFixed(1)} ${ax1.toFixed(1)} ${(lidY + 11).toFixed(1)}"/>`;
      }
      return `<g>
        <path fill="#040508" d="M${xL - 6} ${by + 1} L${xL - 3} ${by - 5} L${xR + 3} ${by - 5} L${xR + 6} ${by + 1} Z"/>
        <path fill="url(#${stoneGrad})" d="M${xL} ${by - 4} L${xL + 1} ${lidY + 5} L${xR - 1} ${lidY + 5} L${xR} ${by - 4} Z"/>
        ${arcs}
        <path fill="#0a0e16" d="M${xL - 4 + sh} ${lidY + 6} L${xL - 1 + sh} ${lidY + 1} L${xR + 1 + sh} ${lidY + 1} L${xR + 4 + sh} ${lidY + 6} Z"/>
        <path fill="#101520" d="M${xL - 1 + sh} ${lidY + 1} L${xL + 4 + sh} ${lidY - 3} L${xR - 4 + sh} ${lidY - 3} L${xR + 1 + sh} ${lidY + 1} Z"/>
        <line x1="${xL + 4 + sh}" y1="${lidY - 3}" x2="${xR - 5 + sh}" y2="${lidY - 3}" stroke="#2b374a" stroke-width="0.75" opacity="0.48"/>
      </g>`;
    };

    // Тип памятника 3: Гранёный обелиск (2 грани для 3D-объёма, профилированный пьедестал с щитом-табличкой, сколотая вершина)
    const obelisk = (x, by, w, h, tilt = 0, chipped = false) => {
      const tr = `transform="rotate(${tilt} ${x} ${by})"`;
      const baseH = h * 0.26, topY = by - h;
      const shaftD = chipped
        ? `M${x - w * 0.42} ${by - baseH} L${x - w * 0.24} ${topY + 10} L${x + w * 0.04} ${topY + 3} L${x + w * 0.24} ${topY + 14} L${x + w * 0.42} ${by - baseH} Z`
        : `M${x - w * 0.42} ${by - baseH} L${x - w * 0.22} ${topY + 12} L${x} ${topY} L${x + w * 0.22} ${topY + 12} L${x + w * 0.42} ${by - baseH} Z`;
      return `<g ${tr}>
        <!-- ступенчатый пьедестал с резным карнизом и рамкой -->
        <path fill="#04060a" d="M${x - w * 0.72} ${by + 1} L${x - w * 0.64} ${by - baseH * 0.35} L${x + w * 0.64} ${by - baseH * 0.35} L${x + w * 0.72} ${by + 1} Z"/>
        <path fill="#080b12" d="M${x - w * 0.56} ${by - baseH * 0.35} L${x - w * 0.52} ${by - baseH + 3} L${x + w * 0.52} ${by - baseH + 3} L${x + w * 0.56} ${by - baseH * 0.35} Z"/>
        <rect x="${(x - w * 0.32).toFixed(1)}" y="${(by - baseH + 6).toFixed(1)}" width="${(w * 0.64).toFixed(1)}" height="${(baseH * 0.45).toFixed(1)}" fill="#040508" stroke="#1c2534" stroke-width="0.55"/>
        <path fill="#0e131d" d="M${x - w * 0.6} ${by - baseH + 3} L${x - w * 0.52} ${by - baseH} L${x + w * 0.52} ${by - baseH} L${x + w * 0.6} ${by - baseH + 3} Z"/>
        <!-- гранёный ствол: тёмная правая грань + светлее левая грань -->
        <path fill="#05070b" d="${shaftD}"/>
        <path fill="#101621" d="M${x - w * 0.42} ${by - baseH} L${x - w * 0.22} ${topY + (chipped ? 10 : 12)} L${x} ${topY + (chipped ? 4 : 0)} L${x - 0.5} ${by - baseH} Z"/>
        <line x1="${x - 0.5}" y1="${by - baseH}" x2="${x}" y2="${topY + (chipped ? 4 : 0)}" stroke="#222d3e" stroke-width="0.6" opacity="0.55"/>
        <path fill="none" stroke="#2c384c" stroke-width="0.65" opacity="0.45" d="M${x - w * 0.42} ${by - baseH} L${x - w * 0.22} ${topY + (chipped ? 10 : 12)} L${x} ${topY + (chipped ? 4 : 0)}"/>
      </g>`;
    };

    // Секция кованой ограды (можно тянуть по всей ширине флангов с проломами и покосившимися прутьями)
    const fenceSection = (x0, x1, by, h, seed = 0) => {
      const dir = x1 >= x0 ? 1 : -1, len = Math.abs(x1 - x0);
      const fyTop = by - h, fyMid = by - h * 0.4, fyLow = by - 14;
      let s = `<g>
        <path fill="#05070b" d="M${x0} ${by} L${x0} ${fyLow} L${x1} ${fyLow + 1} L${x1} ${by} Z"/>
        <line x1="${x0}" y1="${fyLow}" x2="${x1}" y2="${fyLow + 1}" stroke="${rim}" stroke-width="0.7" opacity="0.32"/>
        <line x1="${x0}" y1="${fyTop}" x2="${x1}" y2="${fyTop + 1.5}" stroke="#07090e" stroke-width="2.1"/>
        <line x1="${x0}" y1="${fyTop + 5.5}" x2="${x1}" y2="${fyTop + 7}" stroke="#06080c" stroke-width="1.2"/>
        <line x1="${x0}" y1="${fyMid}" x2="${x1}" y2="${fyMid + 1}" stroke="#07090e" stroke-width="1.7"/>`;
      const bars = Math.max(4, Math.round(len / 13));
      for (let i = 1; i <= bars; i++) {
        const bx = x0 + dir * (len * (i / (bars + 0.4)));
        const hIdx = (i * 7 + seed * 13) % 11;
        const bent = hIdx === 2 ? dir * 3.2 : (hIdx === 7 ? -dir * 2.1 : 0);
        const broken = hIdx === 5;
        const bTop = fyTop - (broken ? 1 : 11);
        s += `<line x1="${bx.toFixed(1)}" y1="${fyLow + 1}" x2="${(bx + bent).toFixed(1)}" y2="${bTop.toFixed(1)}" stroke="#07090e" stroke-width="1.5"/>`;
        if (!broken) {
          s += `<path fill="#0b0e15" d="M${(bx + bent).toFixed(1)} ${(bTop - 5.5).toFixed(1)} L${(bx + bent + 2).toFixed(1)} ${(bTop + 1.5).toFixed(1)} L${(bx + bent).toFixed(1)} ${(bTop + 3.5).toFixed(1)} L${(bx + bent - 2).toFixed(1)} ${(bTop + 1.5).toFixed(1)} Z"/>`;
        }
        if (i < bars) {
          const mx = bx + dir * (len / (bars + 0.4)) * 0.5;
          s += `<circle cx="${mx.toFixed(1)}" cy="${(fyTop + 3.2).toFixed(1)}" r="2" fill="none" stroke="#0d1118" stroke-width="0.8"/>`;
        }
      }
      return s + `</g>`;
    };

    // Готический рустованный пилон ворот: угловые квадры-квоины, утопленная стрельчатая филёнка, профилированный карниз и каменная урна (без «треугольного колпака»!)
    const gatePillar = (x, by, h, brokenTop = false) => {
      const w = 26, topY = by - h;
      let s = `<g>
        <!-- двухступенчатый цоколь -->
        <path fill="#04060a" d="M${x - w * 0.78} ${by + 1} L${x - w * 0.68} ${by - 10} L${x + w * 0.68} ${by - 10} L${x + w * 0.78} ${by + 1} Z"/>
        <path fill="#090c13" d="M${x - w * 0.64} ${by - 10} L${x - w * 0.58} ${by - 17} L${x + w * 0.58} ${by - 17} L${x + w * 0.64} ${by - 10} Z"/>
        <!-- основной ствол столба -->
        <path fill="url(#${stoneGrad})" d="M${x - w * 0.54} ${by - 16} L${x - w * 0.5} ${topY + 14} L${x + w * 0.5} ${topY + 14} L${x + w * 0.54} ${by - 16} Z"/>
        <!-- левая светлая грань и правая тень -->
        <path fill="#111722" opacity="0.5" d="M${x - w * 0.54} ${by - 16} L${x - w * 0.5} ${topY + 14} L${x - w * 0.12} ${topY + 14} L${x - w * 0.14} ${by - 16} Z"/>
        <!-- утопленная готическая филёнка-ниша на лицевой грани -->
        <path fill="#040508" stroke="#192130" stroke-width="0.6" d="M${x - w * 0.24} ${by - 22} L${x - w * 0.24} ${topY + 30} Q${x} ${topY + 20} ${x + w * 0.24} ${topY + 30} L${x + w * 0.24} ${by - 22} Z"/>`;
      // рустованные угловые камни-квоины (перевязка блоков по краям)
      for (let r = 0; r < 5; r++) {
        const sy = topY + 18 + r * ((h - 36) / 5);
        const qw = (r % 2 === 0) ? 5.5 : 3.8;
        s += `<rect x="${(x - w * 0.53).toFixed(1)}" y="${sy.toFixed(1)}" width="${qw}" height="7.5" fill="#0d121b" stroke="#030406" stroke-width="0.6"/>`
          + `<rect x="${(x + w * 0.53 - qw).toFixed(1)}" y="${sy.toFixed(1)}" width="${qw}" height="7.5" fill="#06080d" stroke="#030406" stroke-width="0.6"/>`;
      }
      // многоступенчатый профилированный карниз (вместо плоской полоски)
      s += `<path fill="#0b0f17" d="M${x - w * 0.64} ${topY + 16} L${x - w * 0.76} ${topY + 11} L${x + w * 0.76} ${topY + 11} L${x + w * 0.64} ${topY + 16} Z"/>`
        + `<path fill="#101520" d="M${x - w * 0.76} ${topY + 11} L${x - w * 0.76} ${topY + 6} L${x + w * 0.76} ${topY + 6} L${x + w * 0.76} ${topY + 11} Z"/>`
        + `<line x1="${x - w * 0.74}" y1="${topY + 6.5}" x2="${x + w * 0.55}" y2="${topY + 6.5}" stroke="#2a364a" stroke-width="0.75" opacity="0.5"/>`;
      // навершие: либо каменная погребальная урна с крышкой, либо сколотый каменный постамент
      if (brokenTop) {
        s += `<path fill="#090c13" d="M${x - w * 0.45} ${topY + 6} L${x - w * 0.36} ${topY - 3} L${x - 2} ${topY + 1} L${x + w * 0.3} ${topY - 5} L${x + w * 0.44} ${topY + 6} Z"/>`;
      } else {
        s += `<path fill="#080b12" d="M${x - 7} ${topY + 6} L${x - 4} ${topY + 1} L${x + 4} ${topY + 1} L${x + 7} ${topY + 6} Z"/>`
          + `<path fill="url(#${stoneGrad})" d="M${x - 4} ${topY + 1} C${x - 10} ${topY - 5} ${x - 9} ${topY - 13} ${x - 4} ${topY - 16} L${x + 4} ${topY - 16} C${x + 9} ${topY - 13} ${x + 10} ${topY - 5} ${x + 4} ${topY + 1} Z"/>`
          + `<path fill="#0c111a" d="M${x - 6} ${topY - 16} Q${x} ${topY - 22} ${x + 6} ${topY - 16} Z"/>`
          + `<path fill="none" stroke="#2a364a" stroke-width="0.65" opacity="0.45" d="M${x - 4} ${topY + 1} C${x - 9} ${topY - 5} ${x - 8} ${topY - 13} ${x - 4} ${topY - 16}"/>`;
      }
      s += `<path fill="${moss}" opacity="0.58" d="M${x - w * 0.62} ${by - 10} Q${x - 4} ${by - 16} ${x + 7} ${by - 10} Z"/>`
        + `</g>`;
      return s;
    };

    // Реалистичный тёмный силуэт ворона на камне (без мультяшного белого глаза!)
    const darkRaven = (x, y) => `<g transform="translate(${x} ${y})">
      <path fill="#040507" d="M-2 0 L-3 -4 L-6 -7 C-9 -10 -11 -14 -10 -17 C-9 -19 -12 -19 -15 -18.5 L-11 -20.5 C-9 -22 -5 -22 -3 -19 C1 -17 7 -12 12 -5 L15 1 L8 -2 L4 -1 L2 0 Z"/>
      <path fill="#0e131c" opacity="0.45" d="M-10 -17 C-9 -20 -5 -21 -3 -19 C1 -17 6 -12 10 -6 C5 -10 0 -14 -4 -16 Z"/>
      <path fill="none" stroke="#18202c" stroke-width="0.55" opacity="0.5" d="M-1 -14 Q4 -10 9 -4"/>
      <line x1="-2" y1="-2" x2="-3" y2="1" stroke="#050609" stroke-width="0.9"/>
      <line x1="1" y1="-2" x2="2" y2="1" stroke="#050609" stroke-width="0.9"/>
      <circle cx="-8.2" cy="-18.6" r="0.55" fill="#7d8ea3" opacity="0.42"/>
    </g>`;

    // Статуя скорбящего ангела (темнее, строже, мягкий контраст)
    const brokenAngel = (x, by) => `<g>
      <path fill="#05070b" d="M${x - 21} ${by + 1} L${x - 18} ${by - 7} L${x + 18} ${by - 7} L${x + 21} ${by + 1} Z"/>
      <path fill="url(#${stoneGrad})" d="M${x - 15} ${by - 7} L${x - 14} ${by - 29} L${x + 14} ${by - 29} L${x + 15} ${by - 7} Z"/>
      <rect x="${x - 9}" y="${by - 23}" width="18" height="10" fill="#030406" stroke="#141a24" stroke-width="0.6"/>
      <path fill="#0a0d13" d="M${x - 17} ${by - 29} L${x - 16} ${by - 33} L${x + 16} ${by - 33} L${x + 17} ${by - 29} Z"/>
      <path fill="#070a0f" d="M${x + 4} ${by - 73} C${x + 18} ${by - 89} ${x + 28} ${by - 79} ${x + 23} ${by - 53} C${x + 19} ${by - 41} ${x + 12} ${by - 37} ${x + 6} ${by - 45} Z"/>
      <path fill="none" stroke="#151b26" stroke-width="0.65" opacity="0.7" d="M${x + 9} ${by - 74} Q${x + 18} ${by - 71} ${x + 20} ${by - 59} M${x + 8} ${by - 66} Q${x + 16} ${by - 63} ${x + 18} ${by - 51} M${x + 7} ${by - 58} Q${x + 13} ${by - 55} ${x + 14} ${by - 45}"/>
      <path fill="#090c12" d="M${x - 5} ${by - 71} L${x - 16} ${by - 78} L${x - 14} ${by - 67} L${x - 18} ${by - 62} L${x - 8} ${by - 58} Z"/>
      <path fill="url(#${stoneGrad})" d="M${x - 10} ${by - 33} C${x - 11} ${by - 53} ${x - 9} ${by - 71} ${x - 4} ${by - 81} Q${x - 1} ${by - 90} ${x + 5} ${by - 82} C${x + 9} ${by - 69} ${x + 11} ${by - 51} ${x + 9} ${by - 33} Z"/>
      <path fill="none" stroke="#020305" stroke-width="1" opacity="0.88" d="M${x - 4} ${by - 71} Q${x - 6} ${by - 53} ${x - 5} ${by - 34} M${x + 2} ${by - 69} Q${x + 3} ${by - 51} ${x + 2} ${by - 34}"/>
      <ellipse cx="${x - 0.5}" cy="${by - 80}" rx="3.3" ry="4.3" fill="#020304"/>
      <path fill="none" stroke="${rimSoft}" stroke-width="0.7" opacity="0.4" d="M${x - 10} ${by - 33} C${x - 11} ${by - 53} ${x - 9} ${by - 71} ${x - 4} ${by - 81} Q${x - 1} ${by - 90} ${x + 3} ${by - 84}"/>
      <polygon points="${x - 23},${by + 1} ${x - 18},${by - 3} ${x - 14},${by + 1}" fill="#080b10"/>
      <polygon points="${x + 18},${by + 1} ${x + 23},${by - 2} ${x + 26},${by + 1}" fill="#07090d"/>
    </g>`;

    // Могила павшего рыцаря: щит, помятый шлем, воткнутый двуручный меч
    const knightGrave = (x, by) => `<g>
      <path fill="#06080c" d="M${x - 22} ${by + 2} Q${x - 2} ${by - 8} ${x + 20} ${by + 2} Z"/>
      <path fill="#0a0d14" stroke="#18202c" stroke-width="0.8" d="M${x - 16} ${by - 1} L${x - 13} ${by - 22} Q${x - 4} ${by - 26} ${x + 4} ${by - 22} L${x + 6} ${by - 8} L${x - 4} ${by + 2} Z"/>
      <path fill="none" stroke="#020305" stroke-width="0.95" d="M${x - 11} ${by - 17} L${x + 2} ${by - 10}"/>
      <path fill="#0c1017" d="M${x + 8} ${by + 1} Q${x + 8} ${by - 10} ${x + 15} ${by - 10} Q${x + 21} ${by - 10} ${x + 21} ${by + 1} Z"/>
      <path fill="none" stroke="#020304" stroke-width="1.1" d="M${x + 10} ${by - 4} L${x + 19} ${by - 4}"/>
      <g transform="rotate(-10 ${x + 4} ${by})">
        <path fill="#11161f" d="M${x + 2.2} ${by + 1} L${x + 1.8} ${by - 46} L${x + 6.2} ${by - 46} L${x + 5.6} ${by + 1} Z"/>
        <line x1="${x + 4}" y1="${by - 2}" x2="${x + 4}" y2="${by - 42}" stroke="#040508" stroke-width="0.8"/>
        <line x1="${x + 2.1}" y1="${by}" x2="${x + 1.9}" y2="${by - 46}" stroke="${rimSoft}" stroke-width="0.55" opacity="0.5"/>
        <path fill="#151b26" d="M${x - 6} ${by - 46} L${x + 4} ${by - 48} L${x + 14} ${by - 46} L${x + 12.8} ${by - 43.5} L${x + 4} ${by - 45} L${x - 4.8} ${by - 43.5} Z"/>
        <rect x="${x + 2.7}" y="${by - 59}" width="2.6" height="12" fill="#090c11"/>
        <polygon points="${x + 4},${by - 63} ${x + 6.8},${by - 59.5} ${x + 4},${by - 56.5} ${x + 1.2},${by - 59.5}" fill="#18202c"/>
        <path fill="#0a0d13" opacity="0.9" d="M${x + 6} ${by - 45} Q${x + 12} ${by - 36} ${x + 15} ${by - 24} L${x + 10} ${by - 27} Q${x + 8} ${by - 36} ${x + 4} ${by - 44} Z"/>
      </g>
    </g>`;

    // 1. ДАЛЬНИЙ ПЛАН (луна с морями, ночные облака, неровная горная гряда, собор прочно на утёсе, дальний лес с полными ветками)
    let farL = glow(372, 114, 155, '#7a90a8', 0.08, true)
      + disc(372, 114, 24, '#9fb2c6', 0.24)
      + `<g fill="#5c6c80" opacity="0.16"><circle cx="366" cy="108" r="6"/><circle cx="378" cy="117" r="7.5"/><circle cx="368" cy="122" r="4"/></g>`
      + softBlob(396, 126, 155, 13, '#0e1218', 0.52, 'class="bg-fog" style="animation-duration:62s"')
      + softBlob(345, 98, 110, 9, '#11161e', 0.36, 'class="bg-fog2" style="animation-duration:74s"')
      + softBlob(522, 98, 145, 11, '#0d1117', 0.4, 'class="bg-fog2" style="animation-duration:84s"');
    // Собор рисуется ПЕРЕД дальней грядой, чтобы его фундамент уходил прямо в склон утёса и не висел в воздухе
    farL += distantCathedral(534, H_Y - 26);
    farL += terrainLayer([
      [-20, H_Y - 12], [55, H_Y - 38], [135, H_Y - 22], [215, H_Y - 46], [295, H_Y - 18],
      [365, H_Y - 32], [435, H_Y - 10], [492, H_Y - 28], [556, H_Y - 34], [635, H_Y - 16],
      [715, H_Y - 42], [805, H_Y - 24], [875, H_Y - 36], [920, H_Y - 18],
    ], far, farHi, 0.26);
    farL += gothicCross(192, H_Y - 34, 18, -5, 0, far)
      + gothicCross(326, H_Y - 24, 18, -4, 1, far)
      + gothicCross(712, H_Y - 36, 20, 4, 2, far);
    for (let i = 0; i < 12; i++) {
      farL += deadTree(R(20, 880), R(H_Y - 8, H_Y + 4), R(64, 116), far, 0.92, { weight: 0.04, branches: RI(4, 5), depth: 2 });
    }

    const midMist = fog(450, H_Y - 4, 440, 44, '#1b222c', 0.14)
      + moonRay(372, 118, 412, 304, 10, 42, '#869cb2', 0.032)
      + moonRay(376, 116, 480, 296, 8, 34, '#869cb2', 0.022);

    // 2. ЗАДНИЙ СРЕДНИЙ ПЛАН (до #bg-fx-deep — органическая гряда погоста, два склепа, деревья с полным ветвлением depth:2)
    let midBack = `<path fill="url(#${groundGrad})" d="M-20 ${H_Y} Q225 ${H_Y - 6} 450 ${H_Y} T920 ${H_Y} L920 530 L-20 530 Z"/>`;
    midBack += terrainLayer([
      [-20, H_Y + 4], [75, H_Y - 24], [175, H_Y - 8], [268, H_Y - 26], [352, H_Y - 14],
      [428, H_Y + 4], [492, H_Y + 2], [566, H_Y - 18], [662, H_Y - 6], [748, H_Y - 28],
      [838, H_Y - 12], [920, H_Y + 2],
    ], '#06080c', '#151b24', 0.25);
    midBack += chapelCrypt(352, H_Y + 20, 0.94)
      + chapelCrypt(742, H_Y + 24, 0.88);
    // дальние памятники по бокам от дороги (центральная полоса 395..505 полностью свободна для ухода дороги в туман!)
    midBack += obelisk(212, H_Y + 18, 18, 52, -3, true)
      + gothicStele(386, H_Y + 16, 15, 30, -5, true)
      + gothicCross(518, H_Y + 16, 32, 4, 2, '#06080c')
      + obelisk(544, H_Y + 18, 15, 36, -3, false)
      + gothicStele(652, H_Y + 18, 18, 38, 6, false);
    for (let i = 0; i < 8; i++) {
      const tx = i < 4 ? R(25, 295) : R(605, 875);
      midBack += deadTree(tx, H_Y + 16, R(115, 178), '#05070a', 0.96, { weight: 0.048, branches: RI(4, 5), depth: 2 });
    }
    midBack += fog(450, H_Y + 18, 450, 34, '#151c24', 0.13);

    // 3. ПЕРЕДНИЙ СРЕДНИЙ ПЛАН (перспективная каменная дорога, ворота с урнами, ограда, детализированные монументы)
    let midL = '';
    // Перспективная мощёная аллея: начинается плавно на y=296 и уходит в туман без резкого горизонтального «обрыва»
    const roadTopY = 296, roadBotY = 526;
    const roadHalfW = (y) => 30 + Math.pow((y - roadTopY) / (roadBotY - roadTopY), 1.2) * 168;
    const roadFadeId = regDef('b2_road_fade', `<linearGradient id="b2_road_fade" x1="0" y1="0" x2="0" y2="1">`
      + `<stop offset="0" stop-color="#06080c" stop-opacity="1"/><stop offset="0.35" stop-color="#06080c" stop-opacity="0.6"/><stop offset="1" stop-color="#06080c" stop-opacity="0"/></linearGradient>`);
    midL += `<path fill="#07090e" d="M${450 - roadHalfW(roadTopY)} ${roadTopY} L${450 + roadHalfW(roadTopY)} ${roadTopY} L${450 + roadHalfW(roadBotY)} ${roadBotY} L${450 - roadHalfW(roadBotY)} ${roadBotY} Z"/>`;
    const roadTones = ['#0a0d13', '#0d1119', '#090c11', '#0f141e', '#0b0e15'];
    let roadY = roadTopY;
    let rIdx = 0;
    while (roadY < roadBotY) {
      const k = (roadY - roadTopY) / (roadBotY - roadTopY);
      const rowH = 8 + k * 24;
      const y0 = roadY, y1 = Math.min(roadBotY, roadY + rowH);
      const hw0 = roadHalfW(y0), hw1 = roadHalfW(y1);
      const cols = 4;
      for (let c = 0; c < cols; c++) {
        const shift = (rIdx % 2) * 0.12 - 0.06;
        const u0 = Math.max(0, c / cols + (c === 0 ? 0 : shift));
        const u1 = Math.min(1, (c + 1) / cols + (c === cols - 1 ? 0 : shift));
        const x00 = 450 - hw0 + u0 * hw0 * 2, x01 = 450 - hw0 + u1 * hw0 * 2;
        const x10 = 450 - hw1 + u0 * hw1 * 2, x11 = 450 - hw1 + u1 * hw1 * 2;
        const col = roadTones[(rIdx * 5 + c * 3) % roadTones.length];
        midL += `<path d="M${x00.toFixed(1)} ${y0.toFixed(1)} L${x01.toFixed(1)} ${y0.toFixed(1)} L${x11.toFixed(1)} ${y1.toFixed(1)} L${x10.toFixed(1)} ${y1.toFixed(1)} Z" fill="${col}" stroke="#030406" stroke-width="1.2"/>`;
      }
      midL += `<path fill="#0b0f16" stroke="#020305" stroke-width="0.9" d="M${(450 - hw0 - 6).toFixed(1)} ${y0.toFixed(1)} L${(450 - hw0).toFixed(1)} ${y0.toFixed(1)} L${(450 - hw1).toFixed(1)} ${y1.toFixed(1)} L${(450 - hw1 - 8).toFixed(1)} ${y1.toFixed(1)} Z"/>`
        + `<path fill="#090c12" stroke="#020305" stroke-width="0.9" d="M${(450 + hw0).toFixed(1)} ${y0.toFixed(1)} L${(450 + hw0 + 6).toFixed(1)} ${y0.toFixed(1)} L${(450 + hw1 + 8).toFixed(1)} ${y1.toFixed(1)} L${(450 + hw1).toFixed(1)} ${y1.toFixed(1)} Z"/>`;
      roadY = y1;
      rIdx++;
    }
    // Плавное растворение дальнего конца дороги в земле и тумане + мягкая тень под ногами врага
    midL += `<rect x="395" y="${roadTopY - 2}" width="110" height="46" fill="url(#${roadFadeId})"/>`;
    midL += `<ellipse cx="450" cy="320" rx="74" ry="11" fill="#010203" opacity="0.62"/>`;

    // Сплошная кованая ограда через оба фланга + детализированные рустованные пилоны ворот
    midL += fenceSection(0, 144, 356, 72, 1);
    midL += gatePillar(156, 356, 102, true);
    midL += fenceSection(168, 298, 354, 72, 2);
    midL += gatePillar(310, 354, 112, false);

    midL += gatePillar(590, 356, 112, true);
    midL += fenceSection(602, 734, 356, 72, 3);
    midL += gatePillar(746, 356, 102, false);
    midL += fenceSection(758, 900, 356, 72, 4);
    midL += darkRaven(591, 244);

    // Центральные монументы погоста строго по бокам дороги (x <= 385 и x >= 518)
    midL += gothicCross(380, 326, 64, -4, 0);
    midL += obelisk(340, 342, 24, 56, 4, true);
    midL += knightGrave(352, 372);

    midL += gothicStele(524, 328, 28, 58, -4, false);
    midL += brokenAngel(556, 368);

    // Насыщенные фланги (левый 30..280 и правый 620..870): саркофаги, стелы, обелиски, кресты, деревья
    midL += sarcophagus(216, 372, 66, 25, true);
    midL += gothicStele(268, 352, 26, 54, -6, true);
    midL += gothicCross(108, 364, 62, 5, 2);
    midL += obelisk(56, 372, 24, 64, -4, false);

    midL += sarcophagus(686, 374, 68, 25, false);
    midL += gothicCross(634, 348, 64, 5, 1);
    midL += gothicStele(796, 366, 26, 54, -5, true);
    midL += obelisk(848, 372, 24, 62, 6, true);

    // Средние деревья на флангах с полным ветвлением (depth: 2)
    midL += deadTree(78, 368, 225, '#040609', 0.98, { weight: 0.062, branches: 5, depth: 2, rim });
    midL += deadTree(238, 364, 210, '#040609', 0.96, { weight: 0.056, branches: 5, depth: 2, rim });
    midL += deadTree(668, 366, 215, '#040609', 0.96, { weight: 0.058, branches: 5, depth: 2, rim });
    midL += deadTree(824, 370, 235, '#040609', 0.98, { weight: 0.064, branches: 5, depth: 2, rim });

    // Трава на среднем плане строго ВНЕ дороги (до x=362 слева и от x=538 справа)
    midL += grassTufts(20, 362, 324, 378, 20, '#06080c', 0.95, gFloor, 0.86);
    midL += grassTufts(538, 880, 324, 378, 20, '#06080c', 0.95, gFloor, 0.86);

    // 4. ПЕРЕДНИЙ ПЛАН (кулисы строго по бокам от дороги: x <= 238 и x >= 662, чтобы ничего не «летало» над плитами!)
    let nearL = '';
    nearL += gothicCross(228, 498, 92, -6, 2, near);
    nearL += gothicStele(672, 498, 34, 76, 6, true);
    nearL += sarcophagus(152, 492, 78, 28, true);
    nearL += obelisk(748, 496, 30, 88, -6, true);
    nearL += deadTree(48, 522, 395, near, 1, { weight: 0.092, branches: 6, depth: 2, rim });
    nearL += deadTree(136, 514, 340, '#030406', 1, { weight: 0.08, branches: 5, depth: 2, rim });
    nearL += deadTree(764, 514, 330, '#030406', 1, { weight: 0.078, branches: 5, depth: 2, broken: true, rim });
    nearL += deadTree(856, 522, 390, near, 1, { weight: 0.09, branches: 6, depth: 2, rim });
    nearL += surfaceRoot(142, 506, 1, 68) + surfaceRoot(758, 506, -1, 68);
    nearL += brambleAndFerns(218, 512, 1, 0.82, near) + brambleAndFerns(682, 512, -1, 0.82, near);
    nearL += brambleAndFerns(112, 514, 1, 0.98, near) + brambleAndFerns(788, 514, -1, 0.98, near);
    nearL += grassTufts(14, 224, 444, 514, 18, '#030406', 0.95, gFloor, 1.05);
    nearL += grassTufts(676, 886, 444, 514, 18, '#030406', 0.95, gFloor, 1.05);

    const backSil = `
      ${pxLayer('a', farL)}
      ${midMist}
      ${pxLayer('b', midBack)}`;
    const frontSil = `
      ${pxLayer('b', midL)}
      ${pxLayer('c', nearL)}`;
    const live = `
      ${fog(360, 352, 280, 42, '#1b222c', 0.13)}
      ${fog(560, 376, 260, 38, '#161c25', 0.11, true)}
      ${eyes(2, 342, 362, H_Y + 4, H_Y + 18, '#7a8ea3')}
      ${fireflies(4, 315, 585, 225, 375, '#a8bcd0', '#5a6e85', { scale: 0.45, op: 0.38 })}`;
    return sceneSplit('#0c0f14', '#040507', backSil, frontSil, live);
  },
  b3() { // Осквернённый собор — мрачный готический неф, буря и ливень за витражами, треснувшая роза, алтарь, кадила и свечи
    const far = '#090a0f', farRim = '#191d27';
    const mid = '#06070b', midRim = '#141822';
    const near = '#030406', nearRim = '#10131b';
    const amber = '#c4944e', candle = '#f0cc84', crimson = '#5a121a';

    // Подвесное качание от верхней точки крепления (кадила, знамёна)
    const hang = (inner, dur, cls = '') =>
      `<g class="bg-hang ${cls}" style="animation-duration:${dur.toFixed(1)}s;animation-delay:${(-R(0, 10)).toFixed(1)}s">${inner}</g>`;

    // Геометрия острых готических окон-ланцетов (общая для вырезов в стене и витражей, у каждого окна свой характер разломов)
    const lancetSpecs = [
      { cx: 146, botY: 312, w: 38, h: 176, shatter: 3 },
      { cx: 236, botY: 312, w: 40, h: 192, shatter: 1 },
      { cx: 338, botY: 312, w: 36, h: 170, shatter: 4 },
      { cx: 562, botY: 312, w: 36, h: 170, shatter: 2 },
      { cx: 664, botY: 312, w: 40, h: 192, shatter: 5 },
      { cx: 754, botY: 312, w: 38, h: 176, shatter: 1 },
    ];
    const lancetPath = ({ cx, botY, w, h }) => {
      const hw = w / 2, topY = botY - h - 7, springY = topY + h * 0.36;
      // Острая стрельчатая готическая арка-копьё (крутой изгиб к острому шпилю)
      return `M${cx - hw} ${botY} L${cx - hw} ${springY.toFixed(1)} Q${(cx - hw * 0.94).toFixed(1)} ${(topY + h * 0.14).toFixed(1)} ${cx} ${topY.toFixed(1)} Q${(cx + hw * 0.94).toFixed(1)} ${(topY + h * 0.14).toFixed(1)} ${cx + hw} ${springY.toFixed(1)} L${cx + hw} ${botY} Z`;
    };

    // Слой грозового неба и далёкого мрачного леса за окнами (рисуется ДО #bg-fx-deep, где идёт реальный дождь и молнии)
    const stormSkyId = 'b3_storm_sky';
    if (!softDefs.has(stormSkyId)) {
      softDefs.set(stormSkyId, `<linearGradient id="${stormSkyId}" x1="0" y1="0" x2="0" y2="1">`
        + `<stop offset="0" stop-color="#070c16"/>`
        + `<stop offset="0.46" stop-color="#142032"/>`
        + `<stop offset="0.78" stop-color="#19283d"/>`
        + `<stop offset="1" stop-color="#070b12"/></linearGradient>`);
    }
    // Далёкий мрачный хвойный и сухой лес за окнами собора (виден сквозь витражи и особенно чётко в проломах стекла)
    const outsideForest = (() => {
      let farTrees = 'M-20 340 ', nearTrees = 'M-20 340 ';
      // Дальний силуэт елей в тумане
      for (let x = -10; x <= 910; x += 22) {
        const h = 34 + ((x * 17 + 13) % 36);
        const yTop = 258 - h;
        farTrees += `L${x - 10} ${yTop + 26} L${x - 5} ${yTop + 14} L${x} ${yTop} L${x + 5} ${yTop + 15} L${x + 11} ${yTop + 27} `;
      }
      farTrees += 'L920 340 Z';
      // Ближние тёмные ели и голые корявые ветки мёртвого леса
      for (let x = 0; x <= 900; x += 34) {
        const h = 42 + ((x * 23 + 7) % 44);
        const yTop = 286 - h;
        nearTrees += `L${x - 14} ${yTop + 34} L${x - 7} ${yTop + 18} L${x} ${yTop} L${x + 7} ${yTop + 19} L${x + 15} ${yTop + 35} `;
      }
      nearTrees += 'L920 340 Z';
      // Несколько сухих голых веток-силуэтов, видимых прямо в проёмах окон
      const branches = [146, 236, 338, 562, 664, 754].map((wx, i) => {
        const by = 232 + (i % 3) * 14;
        const dir = i % 2 === 0 ? 1 : -1;
        return `<path d="M${wx - dir * 24} ${by + 58} Q${wx - dir * 10} ${by + 28} ${wx + dir * 4} ${by} M${wx - dir * 12} ${by + 30} L${wx + dir * 16} ${by + 18} M${wx - dir * 4} ${by + 16} L${wx - dir * 18} ${by + 6}" stroke="#060910" stroke-width="2.1" fill="none" stroke-linecap="round"/>`;
      }).join('');
      return `<g>`
        + `<path fill="#0d1522" opacity="0.86" d="${farTrees}"/>`
        + softBlob(340, 255, 160, 26, '#1c2b40', 0.34)
        + softBlob(570, 252, 160, 26, '#1a293d', 0.34)
        + `<path fill="#070a11" opacity="0.94" d="${nearTrees}"/>`
        + branches
        + `</g>`;
    })();
    const backSky = `<rect x="-30" y="-20" width="960" height="390" fill="url(#${stormSkyId})"/>`
      + `<g class="bg-drift-a" opacity="0.54">`
      + softBlob(240, 145, 110, 38, '#1a273b', 0.48)
      + softBlob(460, 128, 130, 42, '#1f2e45', 0.52)
      + softBlob(680, 158, 105, 36, '#182436', 0.45)
      + `</g>`
      + outsideForest;
    // Сплошная каменная стена апсиды с реальными прозрачными вырезами (fill-rule="evenodd") под 6 ланцетов и розу-витраж,
    // чтобы настоящие капли дождя и молнии с #bg-fx-deep были видны ровно ЗА окнами собора!
    const roseHole = `M${450 - 58} 146 A58 58 0 1 0 ${450 + 58} 146 A58 58 0 1 0 ${450 - 58} 146 Z`;
    const wallCutout = `M-30 -20 H930 V350 H-30 Z ${lancetSpecs.map(lancetPath).join(' ')} ${roseHole}`;

    // Мрачное готическое окно-ланцет с острым стрельчатым переплётом, тёмным дымчатым витражным стеклом,
    // острым кинжальным окулюсом-звездой, шипами-трилистниками и уникальными разломами стекла
    const lancet = (spec) => {
      const { cx, botY, w, h, shatter: shatterType = 0 } = spec;
      const hw = w / 2, topY = botY - h - 7, springY = topY + h * 0.36;
      const arch = lancetPath(spec);
      const gid = `lg_${cx}_${w}`;
      const cid = `lc_${cx}_${w}`;
      const sheenId = 'b3_glass_sheen';
      const grimeId = 'b3_glass_grime';
      if (!softDefs.has(gid)) {
        // Мрачная тёмная палитра стекла: грозовой сланец, копоть и запекшийся багрец
        softDefs.set(gid, `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">`
          + `<stop offset="0" stop-color="#172030" stop-opacity="0.34"/>`
          + `<stop offset="0.36" stop-color="#22191c" stop-opacity="0.26"/>`
          + `<stop offset="0.72" stop-color="#360c16" stop-opacity="0.30"/>`
          + `<stop offset="1" stop-color="#080a10" stop-opacity="0.44"/></linearGradient>`);
      }
      if (!softDefs.has(sheenId)) {
        // Сдержанный холодный лунный блик на старом тёмном стекле
        softDefs.set(sheenId, `<linearGradient id="${sheenId}" x1="0" y1="0" x2="1" y2="0.68">`
          + `<stop offset="0" stop-color="#6e86a8" stop-opacity="0.01"/>`
          + `<stop offset="0.24" stop-color="#8ba6c8" stop-opacity="0.095"/>`
          + `<stop offset="0.33" stop-color="#5d7391" stop-opacity="0.015"/>`
          + `<stop offset="0.56" stop-color="#9cb6d6" stop-opacity="0.08"/>`
          + `<stop offset="0.64" stop-color="#4e627c" stop-opacity="0.01"/>`
          + `<stop offset="0.86" stop-color="#7c96b8" stop-opacity="0.055"/>`
          + `<stop offset="1" stop-color="#4e627c" stop-opacity="0"/></linearGradient>`);
      }
      if (!softDefs.has(grimeId)) {
        // Глубокая копоть и сырость по краям стёкол у каменного откоса
        softDefs.set(grimeId, `<linearGradient id="${grimeId}" x1="0" y1="0" x2="1" y2="0">`
          + `<stop offset="0" stop-color="#020306" stop-opacity="0.74"/>`
          + `<stop offset="0.22" stop-color="#030408" stop-opacity="0.14"/>`
          + `<stop offset="0.78" stop-color="#030408" stop-opacity="0.14"/>`
          + `<stop offset="1" stop-color="#020306" stop-opacity="0.74"/></linearGradient>`);
      }
      if (!softDefs.has(cid)) {
        softDefs.set(cid, `<clipPath id="${cid}"><path d="${arch}"/></clipPath>`);
      }
      // Две крутые острые готические под-арки-ланцеты с внутренними острыми зубцами-куспами
      const subSpring = springY + 12;
      const subApex = springY - 17;
      const subL = `M${cx - hw + 1} ${subSpring.toFixed(1)} Q${(cx - hw * 0.96).toFixed(1)} ${(subApex + 10).toFixed(1)} ${(cx - hw * 0.5).toFixed(1)} ${subApex.toFixed(1)} Q${(cx - hw * 0.04).toFixed(1)} ${(subApex + 10).toFixed(1)} ${cx} ${subSpring.toFixed(1)}`;
      const subR = `M${cx} ${subSpring.toFixed(1)} Q${(cx + hw * 0.04).toFixed(1)} ${(subApex + 10).toFixed(1)} ${(cx + hw * 0.5).toFixed(1)} ${subApex.toFixed(1)} Q${(cx + hw * 0.96).toFixed(1)} ${(subApex + 10).toFixed(1)} ${cx + hw - 1} ${subSpring.toFixed(1)}`;
      // Внутренние готические шипы-зубцы (cusps) внутри острых под-арок
      const cuspY = (subSpring - 8).toFixed(1);
      const cusps = `<path fill="#05060b" d="M${(cx - hw + 1).toFixed(1)} ${cuspY} L${(cx - hw * 0.72).toFixed(1)} ${(subSpring - 11).toFixed(1)} L${(cx - hw + 1).toFixed(1)} ${(subSpring - 14).toFixed(1)} Z `
        + `M${cx} ${cuspY} L${(cx - hw * 0.28).toFixed(1)} ${(subSpring - 11).toFixed(1)} L${cx} ${(subSpring - 14).toFixed(1)} Z `
        + `M${cx} ${cuspY} L${(cx + hw * 0.28).toFixed(1)} ${(subSpring - 11).toFixed(1)} L${cx} ${(subSpring - 14).toFixed(1)} Z `
        + `M${(cx + hw - 1).toFixed(1)} ${cuspY} L${(cx + hw * 0.72).toFixed(1)} ${(subSpring - 11).toFixed(1)} L${(cx + hw - 1).toFixed(1)} ${(subSpring - 14).toFixed(1)} Z"/>`;
      // Острый готический ромб-окулюс со звездой-четырёхлистником в тимпане
      const ocY = topY + h * 0.195;
      const ocR = hw * 0.34;
      const ocStar = `M${cx} ${(ocY - ocR * 1.28).toFixed(1)} Q${(cx + ocR * 0.32).toFixed(1)} ${(ocY - ocR * 0.32).toFixed(1)} ${(cx + ocR * 1.12).toFixed(1)} ${ocY.toFixed(1)} Q${(cx + ocR * 0.32).toFixed(1)} ${(ocY + ocR * 0.32).toFixed(1)} ${cx} ${(ocY + ocR * 1.28).toFixed(1)} Q${(cx - ocR * 0.32).toFixed(1)} ${(ocY + ocR * 0.32).toFixed(1)} ${(cx - ocR * 1.12).toFixed(1)} ${ocY.toFixed(1)} Q${(cx - ocR * 0.32).toFixed(1)} ${(ocY - ocR * 0.32).toFixed(1)} ${cx} ${(ocY - ocR * 1.28).toFixed(1)} Z`;

      // Тёмные дымчатые ромбовидные стёклышки (quarrels), сгруппированные по 6 цветам в 6 <path> вместо ~80 нод (максимум FPS)
      const paneCols = ['#1e283a', '#3a101b', '#171e2b', '#441320', '#252124', '#141b27'];
      const paneOps = ['0.14', '0.18', '0.12', '0.16', '0.15', '0.13'];
      const paneBuckets = paneCols.map(() => '');
      let lattice = '';
      const stepY = 14, cols = 4, dx = w / cols;
      let rowIdx = 0;
      for (let y = topY + 12; y < botY + stepY; y += stepY, rowIdx++) {
        for (let c = -1; c <= cols; c++) {
          const px = cx - hw + c * dx + (rowIdx % 2 === 0 ? 0 : dx * 0.5);
          const py = y;
          const hash = Math.abs(Math.round(cx * 3 + rowIdx * 17 + c * 31));
          const bIdx = hash % paneCols.length;
          const d = `M${px.toFixed(1)} ${(py - stepY * 0.5).toFixed(1)} L${(px + dx * 0.5).toFixed(1)} ${py.toFixed(1)} L${px.toFixed(1)} ${(py + stepY * 0.5).toFixed(1)} L${(px - dx * 0.5).toFixed(1)} ${py.toFixed(1)} Z `;
          paneBuckets[bIdx] += d;
          lattice += d;
        }
      }
      const panes = paneBuckets.map((d, i) => d ? `<path d="${d}" fill="${paneCols[i]}" opacity="${paneOps[i]}"/>` : '').join('');

      // 5 принципиально разных, логичных разломов витража: привязаны к импостам, перемычкам и откосам,
      // с вогнутыми острыми зубьями осколков и приглушёнными тёмно-стальными кромками скола (без яркого контура)
      const t1Y = subSpring + h * 0.22;
      const t2Y = subSpring + h * 0.48;
      let breachHoleD = '';
      const mkBreach = (holePts, shards, cracks) => {
        const hole = `M${holePts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L')} Z`;
        breachHoleD += hole + ' ';
        const shSvg = shards.map(([pts, op]) => `<polygon points="${pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}" fill="#5c7290" opacity="${op}"/>`).join('');
        const crSvg = cracks.map(c => `<path d="M${c.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L')}"/>`).join('');
        return `<g>`
          + shSvg
          + `<path d="${hole}" fill="none" stroke="#030408" stroke-width="0.9" opacity="0.72"/>`
          + `<path d="${hole}" fill="none" stroke="#4d607a" stroke-width="0.55" opacity="0.40"/>`
          + `<g stroke="#586c87" stroke-width="0.4" opacity="0.28" fill="none">${crSvg}</g>`
          + `</g>`;
      };
      let shatter = '';
      if (shatterType === 1) {
        // Выбита часть левой створки вдоль каменного откоса и железной перемычки с острыми вогнутыми зубьями
        shatter = mkBreach(
          [
            [cx - hw + 1, subSpring + 10], [cx - hw * 0.48, subSpring + 16], [cx - hw * 0.62, subSpring + 24],
            [cx - 1.5, subSpring + 19], [cx - 1.5, t1Y - 1], [cx - hw * 0.34, t1Y - 8],
            [cx - hw * 0.54, t1Y - 1], [cx - hw + 1, t1Y - 1]
          ],
          [
            [[[cx - hw * 0.48, subSpring + 16], [cx - hw * 0.62, subSpring + 24], [cx - hw * 0.30, subSpring + 20]], '0.16'],
            [[[cx - hw * 0.34, t1Y - 8], [cx - hw * 0.54, t1Y - 1], [cx - hw * 0.20, t1Y - 1]], '0.14']
          ],
          [
            [[cx - 1.5, subSpring + 24], [cx + hw * 0.42, subSpring + 32], [cx + hw * 0.78, subSpring + 28]],
            [[cx - hw * 0.54, t1Y + 1], [cx - hw * 0.38, t1Y + 16], [cx - hw * 0.68, t1Y + 28]]
          ]
        );
      } else if (shatterType === 2) {
        // Два отдельных рваных пролома в разных секциях окна (верхняя правая + нижняя левая)
        shatter = mkBreach(
          [
            [cx + 1.5, subSpring + 18], [cx + hw * 0.42, subSpring + 12], [cx + hw * 0.34, subSpring + 24],
            [cx + hw - 1, subSpring + 20], [cx + hw - 1, t1Y - 1], [cx + hw * 0.55, t1Y - 9],
            [cx + hw * 0.32, t1Y - 1], [cx + 1.5, t1Y - 6]
          ],
          [
            [[[cx + hw * 0.42, subSpring + 12], [cx + hw * 0.34, subSpring + 24], [cx + hw * 0.66, subSpring + 18]], '0.16']
          ],
          [
            [[cx + hw * 0.55, t1Y + 1], [cx + hw * 0.72, t1Y + 18], [cx + hw * 0.48, t1Y + 34]]
          ]
        ) + mkBreach(
          [
            [cx - hw * 0.84, t2Y - 18], [cx - hw * 0.38, t2Y - 24], [cx - hw * 0.46, t2Y - 12],
            [cx - 1.5, t2Y - 14], [cx - 1.5, t2Y - 1], [cx - hw * 0.52, t2Y - 1], [cx - hw * 0.74, t2Y - 9]
          ],
          [
            [[[cx - hw * 0.38, t2Y - 24], [cx - hw * 0.46, t2Y - 12], [cx - hw * 0.16, t2Y - 17]], '0.15']
          ],
          [
            [[cx - hw * 0.74, t2Y - 9], [cx - hw + 1, t2Y + 8]],
            [[cx - hw * 0.38, t2Y - 24], [cx - hw * 0.22, t2Y - 40]]
          ]
        );
      } else if (shatterType === 3) {
        // Выбитый нижний-правый угол прямо у каменного подоконника с нависающими зубьями стекла сверху
        shatter = mkBreach(
          [
            [cx + 1.5, botY - 34], [cx + hw * 0.36, botY - 24], [cx + hw * 0.58, botY - 38],
            [cx + hw * 0.74, botY - 26], [cx + hw - 1, botY - 32], [cx + hw - 1, botY - 1],
            [cx + hw * 0.18, botY - 1], [cx + 1.5, botY - 12]
          ],
          [
            [[[cx + hw * 0.58, botY - 38], [cx + hw * 0.36, botY - 24], [cx + hw * 0.66, botY - 26]], '0.16']
          ],
          [
            [[cx + hw * 0.58, botY - 38], [cx + hw * 0.42, botY - 56], [cx + hw * 0.68, botY - 70]],
            [[cx + 1.5, botY - 34], [cx - hw * 0.34, botY - 28], [cx - hw * 0.64, botY - 16]]
          ]
        );
      } else if (shatterType === 4) {
        // Почти целое окно: лишь пара вылетевших ромбиков и тонкие волосяные трещины по стеклу
        const sy = t1Y + 18;
        shatter = mkBreach(
          [
            [cx + hw * 0.16, sy - 7], [cx + hw * 0.48, sy - 14], [cx + hw * 0.78, sy - 6],
            [cx + hw * 0.52, sy + 2], [cx + hw * 0.62, sy + 10], [cx + hw * 0.24, sy + 6]
          ],
          [],
          [
            [[cx + hw * 0.16, sy - 7], [cx - hw * 0.26, sy + 4], [cx - hw * 0.58, sy + 20], [cx - hw * 0.44, sy + 40]],
            [[cx + hw * 0.48, sy - 14], [cx + hw * 0.62, sy - 30]],
            [[cx + hw * 0.62, sy + 10], [cx + hw * 0.86, sy + 24]]
          ]
        );
      } else if (shatterType === 5) {
        // Узкий рваный вертикальный пролом в средней-левой секции с пилообразными краями
        shatter = mkBreach(
          [
            [cx - hw + 1, t1Y + 12], [cx - hw * 0.44, t1Y + 6], [cx - hw * 0.56, t1Y + 20],
            [cx - hw * 0.18, t1Y + 26], [cx - hw * 0.46, t2Y - 10], [cx - hw * 0.24, t2Y - 1],
            [cx - hw + 1, t2Y - 1], [cx - hw * 0.78, t2Y - 18]
          ],
          [
            [[[cx - hw * 0.44, t1Y + 6], [cx - hw * 0.56, t1Y + 20], [cx - hw * 0.28, t1Y + 15]], '0.15'],
            [[[cx - hw * 0.46, t2Y - 10], [cx - hw * 0.24, t2Y - 1], [cx - hw * 0.52, t2Y - 1]], '0.14']
          ],
          [
            [[cx - hw * 0.18, t1Y + 26], [cx + hw * 0.24, t1Y + 34], [cx + hw * 0.58, t1Y + 28]],
            [[cx - hw * 0.44, t1Y + 6], [cx - hw * 0.28, t1Y - 14]]
          ]
        );
      }

      let glassClipId = cid;
      if (breachHoleD) {
        const mid = `lm_${cx}_${w}`;
        if (!softDefs.has(mid)) {
          // clip-rule="evenodd" вместо тяжёлого <mask>: нулевой оверхед на FPS и 100% прозрачный пролом
          softDefs.set(mid, `<clipPath id="${mid}"><path clip-rule="evenodd" d="${arch} ${breachHoleD}"/></clipPath>`);
        }
        glassClipId = mid;
      }

      return `<g>
        <!-- внутреннее содержимое окна: мрачное витражное стекло (с быстрым evenodd-вырезом пролома!) и острый готический переплёт -->
        <g clip-path="url(#${cid})">
          <g clip-path="url(#${glassClipId})">
            <path d="${arch}" fill="url(#${gid})" opacity="0.76"/>
            ${panes}
            <path d="${arch}" fill="url(#${sheenId})"/>
            <path d="${arch}" fill="url(#${grimeId})" opacity="0.78"/>
            <!-- тёмно-багровое стекло в остром окулюсе-звезде -->
            <path d="${ocStar}" fill="#4a101d" opacity="0.30"/>
            <!-- свинцовая оплётка ромбов (обрывается на краю пролома!) -->
            <path d="${lattice}" stroke="#05060b" stroke-width="0.9" fill="none" opacity="0.68"/>
            <path d="${lattice}" stroke="#4e607a" stroke-width="0.32" fill="none" opacity="0.16" transform="translate(0.5 0.5)"/>
          </g>
          <!-- горизонтальные железные перемычки -->
          <line x1="${cx - hw}" y1="${(subSpring + h * 0.22).toFixed(1)}" x2="${cx + hw}" y2="${(subSpring + h * 0.22).toFixed(1)}" stroke="#05060a" stroke-width="2.3"/>
          <line x1="${cx - hw}" y1="${(subSpring + h * 0.22 - 0.8).toFixed(1)}" x2="${cx + hw}" y2="${(subSpring + h * 0.22 - 0.8).toFixed(1)}" stroke="#4a5b75" stroke-width="0.4" opacity="0.28"/>
          <line x1="${cx - hw}" y1="${(subSpring + h * 0.48).toFixed(1)}" x2="${cx + hw}" y2="${(subSpring + h * 0.48).toFixed(1)}" stroke="#05060a" stroke-width="2.3"/>
          <line x1="${cx - hw}" y1="${(subSpring + h * 0.48 - 0.8).toFixed(1)}" x2="${cx + hw}" y2="${(subSpring + h * 0.48 - 0.8).toFixed(1)}" stroke="#4a5b75" stroke-width="0.4" opacity="0.28"/>
          <!-- центральный каменный столб-импост (строго до пяты острых под-арок) -->
          <line x1="${cx}" y1="${subSpring.toFixed(1)}" x2="${cx}" y2="${botY}" stroke="#05060a" stroke-width="3.2"/>
          <line x1="${(cx - 0.8).toFixed(1)}" y1="${subSpring.toFixed(1)}" x2="${(cx - 0.8).toFixed(1)}" y2="${botY}" stroke="#202636" stroke-width="0.65" opacity="0.58"/>
          <!-- две крутые острые стрельчатые под-арки с готическими шипами-куспами -->
          <path d="${subL} ${subR}" fill="none" stroke="#05060a" stroke-width="3.2" stroke-linejoin="miter"/>
          <path d="${subL} ${subR}" fill="none" stroke="#22293a" stroke-width="0.75" opacity="0.55" stroke-linejoin="miter"/>
          ${cusps}
          <!-- острый готический окулюс-звезда в тимпане -->
          <path d="${ocStar}" fill="none" stroke="#05060a" stroke-width="2.4" stroke-linejoin="miter"/>
          <path d="${ocStar}" fill="none" stroke="#262e42" stroke-width="0.65" opacity="0.6" stroke-linejoin="miter"/>
          <circle cx="${cx}" cy="${ocY.toFixed(1)}" r="1.4" fill="#05060a"/>
          ${shatter}
        </g>
        <!-- ступенчатый острый каменный откос, бровка и готический шпиль-навершие (finial) на вершине -->
        <path d="${arch}" fill="none" stroke="#1b2130" stroke-width="3.4" opacity="0.88" stroke-linejoin="miter"/>
        <path d="${arch}" fill="none" stroke="#040509" stroke-width="1.6" stroke-linejoin="miter"/>
        <path fill="#111520" stroke="#242c3e" stroke-width="0.65" d="M${cx} ${(topY - 12).toFixed(1)} L${(cx + 2.8).toFixed(1)} ${(topY - 3).toFixed(1)} L${cx} ${(topY + 1).toFixed(1)} L${(cx - 2.8).toFixed(1)} ${(topY - 3).toFixed(1)} Z"/>
        <!-- выступающий резной каменный подоконник с тенью -->
        <rect x="${cx - hw - 4}" y="${botY}" width="${w + 8}" height="5.5" fill="#0d1018" stroke="#222939" stroke-width="0.9"/>
        <line x1="${cx - hw - 3}" y1="${botY + 0.6}" x2="${cx + hw + 3}" y2="${botY + 0.6}" stroke="#30384c" stroke-width="0.75" opacity="0.58"/>
        <rect x="${cx - hw - 2}" y="${botY + 5.5}" width="${w + 4}" height="3" fill="#020306" opacity="0.82"/>
      </g>`;
    };

    // Реалистичная трещина в камне: сужающийся глубокий разлом, скошенная светлая кромка скола,
    // мелкие выкрошенные углы и расходящиеся волосяные микротрещины
    const stoneCrack = (pts, branches = [], maxW = 2.2) => {
      if (pts.length < 2) return '';
      const L = [], R2 = [];
      for (let i = 0; i < pts.length; i++) {
        const t = i / (pts.length - 1);
        const w = maxW * (1 - t * 0.85) * (i === 0 ? 1 : (0.78 + ((i * 37) % 10) * 0.04));
        const p = pts[i], pPrev = pts[Math.max(0, i - 1)], pNext = pts[Math.min(pts.length - 1, i + 1)];
        const dx = pNext[0] - pPrev[0], dy = pNext[1] - pPrev[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        L.push(`${(p[0] + nx * w * 0.55).toFixed(1)} ${(p[1] + ny * w * 0.55).toFixed(1)}`);
        R2.push(`${(p[0] - nx * w * 0.45).toFixed(1)} ${(p[1] - ny * w * 0.45).toFixed(1)}`);
      }
      const polyD = `M${L[0]} L${L.slice(1).join(' L')} L${R2.reverse().join(' L')} Z`;
      const rimD = `M${L.join(' L')}`;
      let sub = '';
      for (const b of branches) {
        if (b.length < 2) continue;
        const bd = `M${b.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L')}`;
        sub += `<path d="${bd}" stroke="#020305" stroke-width="0.95" fill="none" opacity="0.88" stroke-linecap="round"/>`
          + `<path d="${bd}" stroke="#232a3b" stroke-width="0.45" fill="none" opacity="0.34" transform="translate(0.6 0.6)"/>`;
      }
      // Мелкие сколы камня у устья и изгибов трещины
      let chips = '';
      for (let i = 0; i < Math.min(3, pts.length - 1); i++) {
        const [px, py] = pts[i];
        const sz = (1.6 - i * 0.35).toFixed(1);
        chips += `<polygon points="${px.toFixed(1)},${py.toFixed(1)} ${(px + +sz * 1.4).toFixed(1)},${(py + +sz * 0.6).toFixed(1)} ${(px + +sz * 0.4).toFixed(1)},${(py + +sz * 1.5).toFixed(1)}" fill="#020305" opacity="0.72"/>`;
      }
      return `<g>`
        + `<path d="${rimD}" stroke="#273044" stroke-width="0.65" fill="none" opacity="0.48" transform="translate(0.7 0.7)"/>`
        + `<path d="${polyD}" fill="#020204" opacity="0.92"/>`
        + chips + sub + `</g>`;
    };

    // Монументальная мрачная треснувшая роза-витраж в центре апсиды с 12 острыми готическими лепестками и проломами
    const roseWindow = (cx, cy, r) => {
      const gid = 'rose_glass';
      if (!softDefs.has(gid)) {
        softDefs.set(gid, `<radialGradient id="${gid}">`
          + `<stop offset="0" stop-color="#3c181d" stop-opacity="0.34"/>`
          + `<stop offset="0.45" stop-color="#1e1824" stop-opacity="0.30"/>`
          + `<stop offset="0.78" stop-color="#3a0d17" stop-opacity="0.34"/>`
          + `<stop offset="1" stop-color="#06070c" stop-opacity="0.42"/></radialGradient>`);
      }
      let spokes = '', petals = '', cusps = '', rimSpikes = '', petalGlass = '';
      const rCols = ['#4a101d', '#1a2538', '#331c1a', '#3a0c16', '#1e2c42', '#2b191c'];
      for (let i = 0; i < 12; i++) {
        const a = (Math.PI * 2 * i) / 12;
        const ca0 = Math.cos(a), sa0 = Math.sin(a), na0 = -sa0, nb0 = ca0;
        const x1 = (cx + ca0 * r * 0.20).toFixed(1), y1 = (cy + sa0 * r * 0.20).toFixed(1);
        const x2 = (cx + ca0 * r).toFixed(1), y2 = (cy + sa0 * r).toFixed(1);
        spokes += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
        // Острый готический клин-зубец на внешнем кольце между лучами
        rimSpikes += `<polygon fill="${far}" points="${(cx + ca0 * r * 0.99).toFixed(1)},${(cy + sa0 * r * 0.99).toFixed(1)} ${(cx + ca0 * r * 0.87 + na0 * r * 0.045).toFixed(1)},${(cy + sa0 * r * 0.87 + nb0 * r * 0.045).toFixed(1)} ${(cx + ca0 * r * 0.80).toFixed(1)},${(cy + sa0 * r * 0.80).toFixed(1)} ${(cx + ca0 * r * 0.87 - na0 * r * 0.045).toFixed(1)},${(cy + sa0 * r * 0.87 - nb0 * r * 0.045).toFixed(1)}"/>`;
        const am = a + Math.PI / 12;
        const ca = Math.cos(am), sa = Math.sin(am);
        const na = -sa, nb = ca;
        // Острый кинжальный готический лепесток-копьё (прямые гранёные ребра к игольчатому острию, без плавных овалов)
        const pIn = r * 0.52, pMid = r * 0.67, pOut = r * 0.94, pW = r * 0.088;
        const pD = `M${(cx + ca * pIn).toFixed(1)} ${(cy + sa * pIn).toFixed(1)}`
          + ` L${(cx + ca * pMid + na * pW).toFixed(1)} ${(cy + sa * pMid + nb * pW).toFixed(1)}`
          + ` L${(cx + ca * pOut).toFixed(1)} ${(cy + sa * pOut).toFixed(1)}`
          + ` L${(cx + ca * pMid - na * pW).toFixed(1)} ${(cy + sa * pMid - nb * pW).toFixed(1)} Z`;
        petals += `<path d="${pD}"/>`;
        // Острый внутренний кинжал-шип
        const iIn = r * 0.21, iMid = r * 0.34, iOut = r * 0.51, iW = r * 0.056;
        const iD = `M${(cx + ca * iIn).toFixed(1)} ${(cy + sa * iIn).toFixed(1)}`
          + ` L${(cx + ca * iMid + na * iW).toFixed(1)} ${(cy + sa * iMid + nb * iW).toFixed(1)}`
          + ` L${(cx + ca * iOut).toFixed(1)} ${(cy + sa * iOut).toFixed(1)}`
          + ` L${(cx + ca * iMid - na * iW).toFixed(1)} ${(cy + sa * iMid - nb * iW).toFixed(1)} Z`;
        cusps += `<path d="${iD}"/>`;
        // Мрачные полупрозрачные витражные стёкла в каждом остром лепестке розы
        petalGlass += `<path d="${pD}" fill="${rCols[i % rCols.length]}" opacity="0.28"/>`
          + `<path d="${iD}" fill="${rCols[(i + 2) % rCols.length]}" opacity="0.30"/>`;
      }
      const rHole1 = `M${cx + 8} ${cy - r + 4} L${(cx + r * 0.68).toFixed(1)} ${(cy - r * 0.42).toFixed(1)} L${(cx + r * 0.34).toFixed(1)} ${cy - 4} L${cx - 4} ${(cy - r * 0.32).toFixed(1)} Z`;
      const rHole2 = `M${(cx - r * 0.76).toFixed(1)} ${cy + 10} L${(cx - r * 0.25).toFixed(1)} ${cy + 18} L${(cx - r * 0.42).toFixed(1)} ${(cy + r * 0.66).toFixed(1)} Z`;
      const rClipId = 'b3_rose_clip';
      if (!softDefs.has(rClipId)) {
        const rFull = `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
        softDefs.set(rClipId, `<clipPath id="${rClipId}"><path clip-rule="evenodd" d="${rFull} ${rHole1} ${rHole2}"/></clipPath>`);
      }
      return `<g>
        <!-- внешняя острая стрельчатая бровка и разветвлённые трещины в каменной кладке вокруг розы -->
        <path d="M${cx - r - 20} ${cy + r + 26} L${cx - r - 20} ${cy - 6} Q${cx - r - 18} ${cy - r - 32} ${cx} ${cy - r - 48} Q${cx + r + 18} ${cy - r - 32} ${cx + r + 20} ${cy - 6} L${cx + r + 20} ${cy + r + 26}" fill="none" stroke="${farRim}" stroke-width="2.6" opacity="0.72"/>
        ${stoneCrack(
          [[cx - r - 3, cy + 16], [cx - r - 11, cy + 21], [cx - r - 18, cy + 25], [cx - r - 25, cy + 34], [cx - r - 31, cy + 43], [cx - r - 36, cy + 54]],
          [
            [[cx - r - 11, cy + 21], [cx - r - 17, cy + 18], [cx - r - 23, cy + 20]],
            [[cx - r - 25, cy + 34], [cx - r - 21, cy + 42], [cx - r - 23, cy + 49]],
            [[cx - r - 18, cy + 25], [cx - r - 27, cy + 26]]
          ],
          2.6
        )}
        ${stoneCrack(
          [[cx + r + 3, cy - 22], [cx + r + 12, cy - 29], [cx + r + 20, cy - 33], [cx + r + 29, cy - 39], [cx + r + 36, cy - 42]],
          [
            [[cx + r + 12, cy - 29], [cx + r + 16, cy - 22], [cx + r + 23, cy - 20]],
            [[cx + r + 20, cy - 33], [cx + r + 24, cy - 41]]
          ],
          2.2
        )}
        <circle cx="${cx}" cy="${cy}" r="${r + 5}" fill="none" stroke="${farRim}" stroke-width="3.2" opacity="0.9"/>
        <!-- стекло розы с быстрым evenodd-вырезом проломов (без тяжёлого <mask>) -->
        <g clip-path="url(#${rClipId})">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${gid})" opacity="0.76"/>
          ${petalGlass}
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#b3_glass_sheen)"/>
        </g>
        <!-- приглушённые тёмно-стальные кромки сколов вокруг выбитых проломов -->
        <path fill="none" stroke="#4d607a" stroke-width="0.55" opacity="0.38" d="${rHole1}"/>
        <path fill="none" stroke="#4d607a" stroke-width="0.5" opacity="0.34" d="${rHole2}"/>
        <!-- острый каменный готический переплёт -->
        <g stroke="${far}" fill="none" stroke-width="2.1" stroke-linejoin="miter">
          <circle cx="${cx}" cy="${cy}" r="${r}" stroke-width="4.4"/>
          <circle cx="${cx}" cy="${cy}" r="${(r * 0.52).toFixed(1)}" stroke-width="2"/>
          <circle cx="${cx}" cy="${cy}" r="${(r * 0.90).toFixed(1)}" stroke-width="1.2" opacity="0.75"/>
          ${spokes}
          ${petals}
          ${cusps}
        </g>
        ${rimSpikes}
        <circle cx="${cx}" cy="${cy}" r="${(r * 0.20).toFixed(1)}" fill="${far}" stroke="${farRim}" stroke-width="1.3"/>
        <circle cx="${cx}" cy="${cy}" r="${(r * 0.08).toFixed(1)}" fill="#040508"/>
      </g>`;
    };

    // Готическая колонна из тёсаного тёмного камня: глубокая база в тон собора, мягкий скользящий свет по кромке,
    // швы каменных барабанов, сколы, вертикальные нервюры и резная база/капитель
    const gothicCol = (cx, topY, botY, w, col, rim, brokenTop = false) => {
      const hw = w / 2, bh = Math.max(14, w * 0.55);
      const yTop = brokenTop ? topY + (botY - topY) * 0.34 : topY;
      const litRight = cx < 450;
      const gid = `gc2_${litRight ? 'l' : 'r'}_${col.replace('#', '')}`;
      if (!softDefs.has(gid)) {
        // Глубокий тёмный камень без «матового светлого пятна»: мягкий скользящий блик только у самой кромки к свету
        softDefs.set(gid, litRight
          ? `<linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="0">`
            + `<stop offset="0" stop-color="#020305"/>`
            + `<stop offset="0.45" stop-color="#06070c"/>`
            + `<stop offset="0.78" stop-color="#0b0d14"/>`
            + `<stop offset="0.93" stop-color="#171b26"/>`
            + `<stop offset="1" stop-color="#07080d"/></linearGradient>`
          : `<linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="0">`
            + `<stop offset="0" stop-color="#07080d"/>`
            + `<stop offset="0.07" stop-color="#171b26"/>`
            + `<stop offset="0.22" stop-color="#0b0d14"/>`
            + `<stop offset="0.55" stop-color="#06070c"/>`
            + `<stop offset="1" stop-color="#020305"/></linearGradient>`);
      }
      const warmId = `gcw_${litRight ? 'l' : 'r'}`;
      if (!softDefs.has(warmId)) {
        // Едва заметный тёплый отблеск свечей снизу по краю колонны
        softDefs.set(warmId, `<linearGradient id="${warmId}" x1="0" y1="1" x2="0" y2="0">`
          + `<stop offset="0" stop-color="#b87c38" stop-opacity="0.22"/>`
          + `<stop offset="0.38" stop-color="#8a6030" stop-opacity="0.06"/>`
          + `<stop offset="1" stop-color="#8a6030" stop-opacity="0"/></linearGradient>`);
      }
      const shaft = brokenTop
        ? `<path fill="url(#${gid})" d="M${cx - hw} ${botY} L${cx - hw} ${yTop + 14} L${cx - hw * 0.3} ${yTop} L${cx + hw * 0.25} ${yTop + 18} L${cx + hw} ${yTop + 6} L${cx + hw} ${botY} Z"/>`
        : `<rect x="${cx - hw}" y="${yTop}" width="${w}" height="${botY - yTop}" fill="url(#${gid})"/>`;

      // Горизонтальные швы каменных блоков (барабанов кладки) и мелкие сколы
      let masonry = '';
      const step = Math.max(24, Math.round(w * 0.95));
      for (let my = yTop + bh + 12; my < botY - bh - 10; my += step) {
        masonry += `<line x1="${(cx - hw + 1).toFixed(1)}" y1="${my}" x2="${(cx + hw - 1).toFixed(1)}" y2="${my}" stroke="#020305" stroke-width="1.05" opacity="0.82"/>`
          + `<line x1="${(litRight ? cx : cx - hw + 1).toFixed(1)}" y1="${my + 1}" x2="${(litRight ? cx + hw - 1 : cx).toFixed(1)}" y2="${my + 1}" stroke="#1c212e" stroke-width="0.6" opacity="0.32"/>`;
      }

      // Каменные перехваты (шафт-бэнды) с тенью снизу и тонкой фаской сверху
      const hSpan = botY - yTop;
      let rings = '';
      if (hSpan > 160) {
        for (const f of [0.36, 0.68]) {
          const ry = yTop + hSpan * f;
          rings += `<rect x="${(cx - hw - 1.5).toFixed(1)}" y="${(ry + 3.5).toFixed(1)}" width="${w + 3}" height="2.4" fill="#010203" opacity="0.72"/>`
            + `<rect x="${(cx - hw - 1.5).toFixed(1)}" y="${ry.toFixed(1)}" width="${w + 3}" height="3.8" fill="url(#${gid})"/>`
            + `<line x1="${(cx - hw - 1.2).toFixed(1)}" y1="${(ry + 0.4).toFixed(1)}" x2="${(cx + hw + 1.2).toFixed(1)}" y2="${(ry + 0.4).toFixed(1)}" stroke="#202634" stroke-width="0.75" opacity="0.55"/>`;
        }
      }

      const cap = brokenTop ? '' : `<g>
        <path fill="#020305" opacity="0.65" d="M${cx - hw * 1.38} ${yTop + 2} L${cx + hw * 1.38} ${yTop + 2} L${cx + hw * 1.05} ${yTop + bh * 0.96} L${cx - hw * 1.05} ${yTop + bh * 0.96} Z"/>
        <path fill="url(#${gid})" d="M${cx - hw * 1.4} ${yTop} L${cx + hw * 1.4} ${yTop} L${cx + hw * 1.04} ${yTop + bh * 0.85} L${cx - hw * 1.04} ${yTop + bh * 0.85} Z"/>
        <line x1="${cx - hw * 1.38}" y1="${yTop + 0.8}" x2="${cx + hw * 1.38}" y2="${yTop + 0.8}" stroke="#232938" stroke-width="0.9" opacity="0.65"/>
        <line x1="${cx - hw * 1.12}" y1="${yTop + bh * 0.44}" x2="${cx + hw * 1.12}" y2="${yTop + bh * 0.44}" stroke="#020305" stroke-width="1" opacity="0.8"/>
      </g>`;

      const litX = litRight ? cx + hw - 1.1 : cx - hw + 1.1;
      const darkX = litRight ? cx - hw + 0.7 : cx + hw - 0.7;
      const warmX = litRight ? cx + hw - 4.5 : cx - hw;
      const colAoId = 'b3_col_ao';
      if (!softDefs.has(colAoId)) {
        softDefs.set(colAoId, `<linearGradient id="${colAoId}" x1="0" y1="0" x2="1" y2="0">`
          + `<stop offset="0" stop-color="#010103" stop-opacity="0"/>`
          + `<stop offset="0.22" stop-color="#010103" stop-opacity="0.52"/>`
          + `<stop offset="0.78" stop-color="#010103" stop-opacity="0.52"/>`
          + `<stop offset="1" stop-color="#010103" stop-opacity="0"/></linearGradient>`);
      }
      return `<g>
        <!-- мягкая рассеянная тень позади колонны (без резкого вертикального края) -->
        <rect x="${(cx - hw - 8).toFixed(1)}" y="${yTop}" width="${w + 16}" height="${botY - yTop}" fill="url(#${colAoId})"/>
        ${shaft}
        <!-- тонкий тёплый отблеск от свечей у основания на освещённой кромке -->
        <rect x="${warmX.toFixed(1)}" y="${yTop + hSpan * 0.45}" width="4.5" height="${(hSpan * 0.55).toFixed(1)}" fill="url(#${warmId})"/>
        <!-- вертикальные резные каннелюры и каменные швы -->
        <g stroke="#020305" stroke-width="1" opacity="0.72">
          <line x1="${(cx - hw * 0.46).toFixed(1)}" y1="${yTop + bh}" x2="${(cx - hw * 0.46).toFixed(1)}" y2="${botY - bh}"/>
          <line x1="${cx.toFixed(1)}" y1="${yTop + bh}" x2="${cx.toFixed(1)}" y2="${botY - bh}"/>
          <line x1="${(cx + hw * 0.46).toFixed(1)}" y1="${yTop + bh}" x2="${(cx + hw * 0.46).toFixed(1)}" y2="${botY - bh}"/>
        </g>
        <line x1="${(litRight ? cx + hw * 0.46 - 0.8 : cx - hw * 0.46 + 0.8).toFixed(1)}" y1="${yTop + bh}" x2="${(litRight ? cx + hw * 0.46 - 0.8 : cx - hw * 0.46 + 0.8).toFixed(1)}" y2="${botY - bh}" stroke="#1a202c" stroke-width="0.65" opacity="0.48"/>
        ${masonry}
        <!-- мягкая световая кромка со стороны нефа и глухая тень с внешней стороны -->
        <line x1="${litX.toFixed(1)}" y1="${yTop + 8}" x2="${litX.toFixed(1)}" y2="${botY - bh}" stroke="#252c3c" stroke-width="0.9" opacity="0.55"/>
        <line x1="${darkX.toFixed(1)}" y1="${yTop + 8}" x2="${darkX.toFixed(1)}" y2="${botY - bh}" stroke="#010102" stroke-width="1.5" opacity="0.92"/>
        <!-- уникальные для каждой колонны трещины и сколы (без одинакового повтора) -->
        ${(() => {
          const v = Math.abs(Math.round(cx * 7)) % 5;
          if (v === 0) {
            return stoneCrack(
              [[cx + hw * 0.55, botY - bh * 1.9], [cx + hw * 0.12, botY - bh * 1.65], [cx - hw * 0.22, botY - bh * 1.25], [cx - hw * 0.05, botY - bh * 0.85]],
              [[[cx + hw * 0.12, botY - bh * 1.65], [cx - hw * 0.35, botY - bh * 1.55]]],
              1.6
            );
          }
          if (v === 1) {
            return stoneCrack(
              [[cx - hw * 0.62, yTop + hSpan * 0.42], [cx - hw * 0.18, yTop + hSpan * 0.46], [cx + hw * 0.16, yTop + hSpan * 0.51], [cx + hw * 0.42, yTop + hSpan * 0.54]],
              [[[cx - hw * 0.18, yTop + hSpan * 0.46], [cx - hw * 0.04, yTop + hSpan * 0.52]]],
              1.5
            );
          }
          if (v === 2) {
            return stoneCrack(
              [[cx - hw * 0.15, botY - bh * 3.1], [cx + hw * 0.18, botY - bh * 2.55], [cx + hw * 0.04, botY - bh * 2.1], [cx + hw * 0.38, botY - bh * 1.6]],
              [[[cx + hw * 0.18, botY - bh * 2.55], [cx - hw * 0.42, botY - bh * 2.35]], [[cx + hw * 0.04, botY - bh * 2.1], [cx - hw * 0.28, botY - bh * 1.85]]],
              1.8
            );
          }
          if (v === 3) {
            return stoneCrack(
              [[cx + hw * 0.72, yTop + hSpan * 0.72], [cx + hw * 0.28, yTop + hSpan * 0.75], [cx + hw * 0.44, yTop + hSpan * 0.79], [cx - hw * 0.12, yTop + hSpan * 0.83]],
              [[[cx + hw * 0.28, yTop + hSpan * 0.75], [cx - hw * 0.06, yTop + hSpan * 0.72]]],
              1.45
            );
          }
          return '';
        })()}
        ${rings}
        ${cap}
        <!-- резная ступенчатая база колонны -->
        <path fill="url(#${gid})" d="M${cx - hw * 1.48} ${botY + 3} L${cx - hw * 1.22} ${botY - bh * 0.62} L${cx + hw * 1.22} ${botY - bh * 0.62} L${cx + hw * 1.48} ${botY + 3} Z"/>
        <line x1="${cx - hw * 1.22}" y1="${botY - bh * 0.62}" x2="${cx + hw * 1.22}" y2="${botY - bh * 0.62}" stroke="#222836" stroke-width="0.85" opacity="0.58"/>
        <line x1="${cx - hw * 1.36}" y1="${botY - bh * 0.25}" x2="${cx + hw * 1.36}" y2="${botY - bh * 0.25}" stroke="#020305" stroke-width="1" opacity="0.82"/>
      </g>`;
    };

    // Стрельчатая арка между двумя колоннами
    const pointedArch = (x1, x2, springY, apexY, col, rim, thick = 14) => {
      const mx = (x1 + x2) / 2;
      return `<g fill="none">
        <path d="M${x1} ${springY} Q${x1 + (mx - x1) * 0.25} ${apexY + 12} ${mx} ${apexY} Q${x2 - (x2 - mx) * 0.25} ${apexY + 12} ${x2} ${springY}" stroke="${col}" stroke-width="${thick}"/>
        <path d="M${x1} ${springY + thick * 0.4} Q${x1 + (mx - x1) * 0.25} ${apexY + 14 + thick * 0.35} ${mx} ${apexY + thick * 0.4} Q${x2 - (x2 - mx) * 0.25} ${apexY + 14 + thick * 0.35} ${x2} ${springY + thick * 0.4}" stroke="${rim}" stroke-width="1" opacity="0.38"/>
      </g>`;
    };

    // Реалистичный физический спад света (обратный квадрат расстояния: без плоского круга и без резкого края)
    const softLight = (cx, cy, rx, ry, color, op, attrs = '') => {
      const id = 'sl_' + color.replace('#', '');
      if (!softDefs.has(id)) {
        softDefs.set(id, `<radialGradient id="${id}">`
          + `<stop offset="0" stop-color="${color}" stop-opacity="1"/>`
          + `<stop offset="0.14" stop-color="${color}" stop-opacity="0.52"/>`
          + `<stop offset="0.32" stop-color="${color}" stop-opacity="0.21"/>`
          + `<stop offset="0.54" stop-color="${color}" stop-opacity="0.07"/>`
          + `<stop offset="0.78" stop-color="${color}" stop-opacity="0.016"/>`
          + `<stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`);
      }
      return `<ellipse ${attrs} cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${id})" opacity="${op}"/>`;
    };

    // Металлические градиенты тяжёлого чернёного кованого железа (цилиндрический объём + тонкий стальной блик)
    const ensureIronDefs = () => {
      if (!softDefs.has('b3_iron_v')) {
        softDefs.set('b3_iron_v', `<linearGradient id="b3_iron_v" x1="0" y1="0" x2="0" y2="1">`
          + `<stop offset="0" stop-color="#11141d"/>`
          + `<stop offset="0.26" stop-color="#4e5970"/>`
          + `<stop offset="0.46" stop-color="#222836"/>`
          + `<stop offset="0.82" stop-color="#090b10"/>`
          + `<stop offset="1" stop-color="#1e2432"/></linearGradient>`);
      }
      if (!softDefs.has('b3_iron_h')) {
        softDefs.set('b3_iron_h', `<linearGradient id="b3_iron_h" x1="0" y1="0" x2="1" y2="0">`
          + `<stop offset="0" stop-color="#0a0c12"/>`
          + `<stop offset="0.30" stop-color="#4c576e"/>`
          + `<stop offset="0.58" stop-color="#1c212e"/>`
          + `<stop offset="1" stop-color="#06070b"/></linearGradient>`);
      }
    };

    // Реалистичная кованая цепь из чернёного железа по произвольной кривой:
    // объёмные чередующиеся звенья, правильный поворот по касательной, 3D-перехлёст и острые стальные блики
    const forgedChain = (pts, sc = 1) => {
      ensureIronDefs();
      let flats = '', edges = '';
      for (let i = 0; i < pts.length; i++) {
        const [px, py] = pts[i];
        const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
        const ang = (Math.atan2(next[1] - prev[1], next[0] - prev[0]) * 180 / Math.PI - 90).toFixed(1);
        const rx = (1.85 * sc).toFixed(2), ry = (3.25 * sc).toFixed(2);
        if (i % 2 === 0) {
          // Плоское звено: тёмная кованая база, металлическая заливка контура и тонкий стальной блик по левой дуге
          flats += `<g transform="translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${ang})">`
            + `<ellipse cx="0" cy="0" rx="${rx}" ry="${ry}" fill="none" stroke="#030406" stroke-width="${(2.2 * sc).toFixed(2)}"/>`
            + `<ellipse cx="0" cy="0" rx="${rx}" ry="${ry}" fill="none" stroke="url(#b3_iron_h)" stroke-width="${(1.25 * sc).toFixed(2)}"/>`
            + `<path d="M${(-1.55 * sc).toFixed(2)} ${(-1.5 * sc).toFixed(2)} A${rx} ${ry} 0 0 1 ${(0.2 * sc).toFixed(2)} ${(-3.1 * sc).toFixed(2)}" fill="none" stroke="#7d8ba8" stroke-width="${(0.45 * sc).toFixed(2)}" opacity="0.65" stroke-linecap="round"/>`
            + `</g>`;
        } else {
          // Ребровое звено, проходящее сквозь соседние плоские звенья (рисуется поверх с тенью стыков)
          const h2 = (2.15 * sc).toFixed(2), w2 = (1.15 * sc).toFixed(2);
          edges += `<g transform="translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${ang})">`
            + `<rect x="${(-w2 * 0.85).toFixed(2)}" y="${(-h2 - 0.35).toFixed(2)}" width="${(w2 * 1.7).toFixed(2)}" height="${(h2 * 2 + 0.7).toFixed(2)}" rx="${(0.85 * sc).toFixed(2)}" fill="#030406"/>`
            + `<rect x="${(-w2 * 0.55).toFixed(2)}" y="${(-h2).toFixed(2)}" width="${(w2 * 1.1).toFixed(2)}" height="${(h2 * 2).toFixed(2)}" rx="${(0.55 * sc).toFixed(2)}" fill="url(#b3_iron_h)"/>`
            + `<line x1="${(-0.22 * sc).toFixed(2)}" y1="${(-h2 * 0.62).toFixed(2)}" x2="${(-0.22 * sc).toFixed(2)}" y2="${(h2 * 0.35).toFixed(2)}" stroke="#8492b0" stroke-width="${(0.42 * sc).toFixed(2)}" opacity="0.72" stroke-linecap="round"/>`
            + `</g>`;
        }
      }
      return `<g>${flats}${edges}</g>`;
    };

    // Детализированное кованое кадило из чернёного железа: может гореть (lit=true) или быть потухшим и холодным (lit=false)
    const censer = (x, chainTop, y, lit = true) => {
      ensureIronDefs();
      const endY = y - 24;
      const pts = [];
      for (let cy = chainTop; cy <= endY; cy += 4.6) pts.push([x, cy]);
      const links = forgedChain(pts, 0.96);
      const glowBlock = lit ? `
        <!-- мягкий направленный свет кадила: купол сверху гасит свет вверх, тёплое рассеяние уходит вниз и в стороны -->
        <g class="bg-flicker" style="animation-duration:3.4s;animation-delay:${(-R(0, 3)).toFixed(1)}s">
          ${moonRay(x, y + 4, x, y + 96, 14, 72, '#d88c38', 0.045)}
          ${softLight(x, y + 14, 52, 42, '#c87828', 0.13)}
          ${softLight(x, y + 1, 20, 15, '#f0a848', 0.24)}
        </g>` : '';
      const slitsBlock = lit ? `
        <!-- горячие прорези-окна с живым огнём внутри -->
        <g class="bg-flicker" style="animation-duration:2.3s;animation-delay:${(-R(0, 2)).toFixed(1)}s">
          <path fill="#e88c30" d="M${x - 6.8} ${y - 3} Q${x - 5.2} ${y - 4.5} ${x - 3.6} ${y - 3} L${x - 4.2} ${y + 4.8} L${x - 6.2} ${y + 4.8} Z"/>
          <path fill="#f5b858" d="M${x - 2.2} ${y - 3.4} Q${x} ${y - 5.4} ${x + 2.2} ${y - 3.4} L${x + 1.8} ${y + 6.2} L${x - 1.8} ${y + 6.2} Z"/>
          <path fill="#e88c30" d="M${x + 3.6} ${y - 3} Q${x + 5.2} ${y - 4.5} ${x + 6.8} ${y - 3} L${x + 6.2} ${y + 4.8} L${x + 4.2} ${y + 4.8} Z"/>
          <ellipse cx="${x}" cy="${y + 1.2}" rx="1.6" ry="2.6" fill="#fff2cc" opacity="0.92"/>
        </g>` : `
        <!-- пустые закопчённые прорези потухшего кадила -->
        <g fill="#030407">
          <path d="M${x - 6.8} ${y - 3} Q${x - 5.2} ${y - 4.5} ${x - 3.6} ${y - 3} L${x - 4.2} ${y + 4.8} L${x - 6.2} ${y + 4.8} Z"/>
          <path d="M${x - 2.2} ${y - 3.4} Q${x} ${y - 5.4} ${x + 2.2} ${y - 3.4} L${x + 1.8} ${y + 6.2} L${x - 1.8} ${y + 6.2} Z"/>
          <path d="M${x + 3.6} ${y - 3} Q${x + 5.2} ${y - 4.5} ${x + 6.8} ${y - 3} L${x + 6.2} ${y + 4.8} L${x + 4.2} ${y + 4.8} Z"/>
        </g>`;
      return hang(`<g>
        ${glowBlock}
        <!-- кованая цепь из чернёного железа -->
        ${links}
        <!-- верхнее кованое кольцо-подвес с объёмным бликом и декоративным узлом -->
        <circle cx="${x}" cy="${endY + 3.2}" r="3.1" fill="none" stroke="#030406" stroke-width="2.4"/>
        <circle cx="${x}" cy="${endY + 3.2}" r="3.1" fill="none" stroke="url(#b3_iron_h)" stroke-width="1.35"/>
        <path d="M${x - 2.4} ${endY + 1.5} A3.1 3.1 0 0 1 ${x + 0.8} ${endY + 0.3}" fill="none" stroke="#808eaa" stroke-width="0.5" opacity="0.68"/>
        <!-- три кованых изогнутых подвеса к чаше (с тёмным объёмом и тонким бликом) -->
        <g fill="none" stroke-linecap="round">
          <path d="M${x - 1.6} ${endY + 5.5} Q${x - 6.8} ${y - 12} ${x - 10.6} ${y - 5.5}" stroke="#030406" stroke-width="2.1"/>
          <path d="M${x - 1.6} ${endY + 5.5} Q${x - 6.8} ${y - 12} ${x - 10.6} ${y - 5.5}" stroke="#283042" stroke-width="1.05"/>
          <path d="M${x - 1.9} ${endY + 5.5} Q${x - 7.1} ${y - 12} ${x - 10.8} ${y - 5.8}" stroke="#6c7994" stroke-width="0.38" opacity="0.58"/>
          <path d="M${x + 1.6} ${endY + 5.5} Q${x + 6.8} ${y - 12} ${x + 10.6} ${y - 5.5}" stroke="#030406" stroke-width="2.1"/>
          <path d="M${x + 1.6} ${endY + 5.5} Q${x + 6.8} ${y - 12} ${x + 10.6} ${y - 5.5}" stroke="#202636" stroke-width="1.05"/>
          <path d="M${x} ${endY + 5.8} L${x} ${y - 13}" stroke="#030406" stroke-width="2"/>
          <path d="M${x} ${endY + 5.8} L${x} ${y - 13}" stroke="#2e374a" stroke-width="0.95"/>
        </g>
        <!-- купольная крышка кадила с кованым ободом -->
        <path fill="#0a0c12" stroke="#242b3b" stroke-width="0.95" d="M${x - 11.2} ${y - 5.5} Q${x} ${y - 16.5} ${x + 11.2} ${y - 5.5} Z"/>
        <path fill="none" stroke="#5d6982" stroke-width="0.55" opacity="0.55" d="M${x - 8.5} ${y - 7.4} Q${x - 2.5} ${y - 13.8} ${x + 1} ${y - 13.8}"/>
        <rect x="${x - 12.2}" y="${y - 6.4}" width="24.4" height="2.2" rx="1" fill="url(#b3_iron_v)"/>
        <!-- кованый корпус чаши -->
        <path fill="#080a10" stroke="#262d3d" stroke-width="0.95" d="M${x - 10.5} ${y - 4.5} L${x + 10.5} ${y - 4.5} L${x + 7.2} ${y + 7.5} L${x} ${y + 14.5} L${x - 7.2} ${y + 7.5} Z"/>
        ${slitsBlock}
        <!-- нижний кованый шпиль кадила -->
        <path d="M${x} ${y + 14.5} L${x} ${y + 21.5}" stroke="#030406" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M${x} ${y + 14.5} L${x} ${y + 21.5}" stroke="url(#b3_iron_h)" stroke-width="1.2" stroke-linecap="round"/>
        <circle cx="${x}" cy="${y + 16.5}" r="1.5" fill="#1e2432" stroke="#525d76" stroke-width="0.45"/>
      </g>`, R(7.5, 11), Math.random() < 0.5 ? 'b' : '');
    };

    // Анимированные элементы собора выносим в отдельный лёгкий SVG-слой (bg-svg-live),
    // чтобы вся тяжёлая статичная архитектура (bg-svg-front) кэшировалась GPU в одну текстуру и НЕ перерисовывалась каждый кадр!
    let liveB = '';

    // Группа оплавленных восковых свечей: litMask задаёт, какие свечи ещё теплятся, а какие давно прогорели и потухли
    const candleCluster = (x, baseY, n = 3, litMask = null) => {
      const fGradId = 'b3_flame_g';
      if (!softDefs.has(fGradId)) {
        softDefs.set(fGradId, `<linearGradient id="${fGradId}" x1="0" y1="1" x2="0" y2="0">`
          + `<stop offset="0" stop-color="#c94a16"/>`
          + `<stop offset="0.32" stop-color="#f29228"/>`
          + `<stop offset="0.72" stop-color="#ffd97a"/>`
          + `<stop offset="1" stop-color="#fff8e0"/></linearGradient>`);
      }
      const wGradId = 'b3_wax_g';
      if (!softDefs.has(wGradId)) {
        softDefs.set(wGradId, `<linearGradient id="${wGradId}" x1="0" y1="0" x2="0" y2="1">`
          + `<stop offset="0" stop-color="#7c5b36"/>`
          + `<stop offset="0.22" stop-color="#3c332b"/>`
          + `<stop offset="1" stop-color="#191615"/></linearGradient>`);
      }
      const mask = litMask || Array.from({ length: n }, () => true);
      const litCount = mask.filter(Boolean).length;
      const tw = n * 4.6 + 5.5;
      // Свет пропорционален числу горящих свечей; если все потухли — полная холодная тьма
      let s = (litCount > 0
        ? softLight(x, baseY + 2, 46, 13, '#c87c2c', +(0.045 + litCount * 0.025).toFixed(3))
          + softLight(x, baseY - 20, 38, 32, '#d48630', +(0.03 + litCount * 0.02).toFixed(3))
        : '')
        // мягкая контактная тень под кованым подсвечником на камне
        + `<ellipse cx="${x}" cy="${(baseY + 3.4).toFixed(1)}" rx="${(tw + 2.5).toFixed(1)}" ry="2.2" fill="#010203" opacity="0.72"/>`
        // низкий кованый железный подсвечник-блюдце с тремя лапками и объёмным бортиком
        + `<path fill="#0a0c12" stroke="#2c3344" stroke-width="0.75" d="M${(x - tw + 2).toFixed(1)} ${(baseY + 1.8).toFixed(1)} L${(x - tw + 0.5).toFixed(1)} ${(baseY + 4.1).toFixed(1)} L${(x - tw + 3.4).toFixed(1)} ${(baseY + 2.8).toFixed(1)} M${(x + tw - 2).toFixed(1)} ${(baseY + 1.8).toFixed(1)} L${(x + tw - 0.5).toFixed(1)} ${(baseY + 4.1).toFixed(1)} L${(x + tw - 3.4).toFixed(1)} ${(baseY + 2.8).toFixed(1)} M${(x - 1.2).toFixed(1)} ${(baseY + 2.4).toFixed(1)} L${x} ${(baseY + 4.4).toFixed(1)} L${(x + 1.2).toFixed(1)} ${(baseY + 2.4).toFixed(1)}"/>`
        + `<path fill="#0e1017" stroke="#2f3646" stroke-width="0.75" d="M${(x - tw).toFixed(1)} ${(baseY - 0.4).toFixed(1)} Q${x} ${(baseY + 1.2).toFixed(1)} ${(x + tw).toFixed(1)} ${(baseY - 0.4).toFixed(1)} L${(x + tw - 2.2).toFixed(1)} ${(baseY + 2.4).toFixed(1)} Q${x} ${(baseY + 3.6).toFixed(1)} ${(x - tw + 2.2).toFixed(1)} ${(baseY + 2.4).toFixed(1)} Z"/>`
        + `<path fill="none" stroke="${litCount > 0 ? '#6a543c' : '#30384c'}" stroke-width="0.65" opacity="${litCount > 0 ? '0.68' : '0.45'}" d="M${(x - tw + 0.8).toFixed(1)} ${(baseY - 0.1).toFixed(1)} Q${x} ${(baseY + 1.2).toFixed(1)} ${(x + tw - 0.8).toFixed(1)} ${(baseY - 0.1).toFixed(1)}"/>`
        // натёкший оплывший воск в чаше подсвечника
        + `<path fill="${litCount > 0 ? '#2d251d' : '#1b1a1c'}" d="M${(x - tw + 2.2).toFixed(1)} ${(baseY + 0.2).toFixed(1)} Q${(x - tw * 0.35).toFixed(1)} ${(baseY - 1.6).toFixed(1)} ${x} ${(baseY - 0.5).toFixed(1)} Q${(x + tw * 0.4).toFixed(1)} ${(baseY - 1.8).toFixed(1)} ${(x + tw - 2.2).toFixed(1)} ${(baseY + 0.2).toFixed(1)} Q${x} ${(baseY + 1.3).toFixed(1)} ${(x - tw + 2.2).toFixed(1)} ${(baseY + 0.2).toFixed(1)} Z"/>`;
      let smoked = false;
      for (let i = 0; i < n; i++) {
        const isLit = !!mask[i];
        const hasSmoke = !isLit && !smoked;
        if (hasSmoke) smoked = true;
        const cx = x + (i - (n - 1) / 2) * 7.4 + R(-0.7, 0.7);
        const h = isLit ? R(12, 21) : R(6, 12);
        const top = baseY - h;
        const dur = R(1.5, 2.5).toFixed(2), del = (-R(0, 3)).toFixed(2);
        const smDur = R(3.8, 5.2).toFixed(2), smDel = (-R(0, 4)).toFixed(2);
        const wx = (cx + (isLit ? 0 : 0.6)).toFixed(1), wy = (top - 1.5).toFixed(1);
        const smokeBlock = hasSmoke ? `<g>`
          // тлеющая красная искра на самом кончике только что потухшего фитиля
          + `<circle cx="${wx}" cy="${wy}" r="0.65" fill="#c95624" opacity="0.72"/>`
          // тонкая вьющаяся струйка сизого дыма, поднимающаяся вверх от фитиля
          + `<g class="bg-smoke-wisp" style="animation-duration:${smDur}s;animation-delay:${smDel}s">`
          + `<path fill="none" stroke="#98a6be" stroke-width="1.35" opacity="0.22" stroke-linecap="round" d="M${wx} ${wy} C${(cx - 2.2).toFixed(1)} ${(top - 7).toFixed(1)} ${(cx + 3.1).toFixed(1)} ${(top - 13).toFixed(1)} ${(cx - 1.4).toFixed(1)} ${(top - 21).toFixed(1)} C${(cx - 3.6).toFixed(1)} ${(top - 26).toFixed(1)} ${(cx + 2.2).toFixed(1)} ${(top - 31).toFixed(1)} ${(cx + 0.8).toFixed(1)} ${(top - 37).toFixed(1)}"/>`
          + `<path fill="none" stroke="#c2cedf" stroke-width="0.6" opacity="0.34" stroke-linecap="round" d="M${wx} ${wy} C${(cx - 1.8).toFixed(1)} ${(top - 6.5).toFixed(1)} ${(cx + 2.6).toFixed(1)} ${(top - 12.5).toFixed(1)} ${(cx - 1.1).toFixed(1)} ${(top - 19.5).toFixed(1)}"/>`
          + `</g></g>` : '';
        s += (isLit ? softLight(cx.toFixed(1), (top - 3.5).toFixed(1), 15, 16, '#f09c38', 0.18) : '')
          // восковой столбик (горящий — с тёплым просветом, потухший — холодный тёмный огарок)
          + `<path fill="${isLit ? `url(#${wGradId})` : '#1d1c20'}" d="M${(cx - 2.1).toFixed(1)} ${(baseY + 0.4).toFixed(1)} L${(cx - 2.1).toFixed(1)} ${(top + 0.8).toFixed(1)} Q${cx.toFixed(1)} ${(top + 2.1).toFixed(1)} ${(cx + 2.1).toFixed(1)} ${(top + 0.6).toFixed(1)} L${(cx + 2.1).toFixed(1)} ${(baseY + 0.4).toFixed(1)} Z"/>`
          + `<path fill="${isLit ? '#5a452d' : '#2a2930'}" opacity="${isLit ? '0.72' : '0.52'}" d="M${(cx - 1.9).toFixed(1)} ${(top + 1).toFixed(1)} L${(cx - 1.9).toFixed(1)} ${(top + 4.8).toFixed(1)} Q${(cx - 1.1).toFixed(1)} ${(top + 6).toFixed(1)} ${(cx - 0.6).toFixed(1)} ${(top + 3.8).toFixed(1)} L${(cx - 0.6).toFixed(1)} ${(top + 1.4).toFixed(1)} Z"/>`
          // небольшой наплыв воска у основания свечи
          + `<path fill="${isLit ? '#3d3227' : '#222126'}" d="M${(cx - 3.2).toFixed(1)} ${(baseY + 0.5).toFixed(1)} Q${cx.toFixed(1)} ${(baseY - 1.2).toFixed(1)} ${(cx + 3.1).toFixed(1)} ${(baseY + 0.5).toFixed(1)} Z"/>`
          // обугленный фитиль
          + `<line x1="${cx.toFixed(1)}" y1="${(top + 1.4).toFixed(1)}" x2="${wx}" y2="${wy}" stroke="#0b0a0c" stroke-width="0.75"/>`;
        if (isLit) {
          liveB += `<g class="bg-flame" style="animation-duration:${dur}s;animation-delay:${del}s">`
            + `<path fill="url(#${fGradId})" d="M${cx.toFixed(1)} ${(top - 8.2).toFixed(1)} C${(cx + 1.6).toFixed(1)} ${(top - 5.2).toFixed(1)} ${(cx + 2.6).toFixed(1)} ${(top - 2.4).toFixed(1)} ${cx.toFixed(1)} ${(top - 0.6).toFixed(1)} C${(cx - 2.6).toFixed(1)} ${(top - 2.4).toFixed(1)} ${(cx - 1.6).toFixed(1)} ${(top - 5.2).toFixed(1)} ${cx.toFixed(1)} ${(top - 8.2).toFixed(1)} Z"/>`
            + `<path fill="#fff8de" opacity="0.92" d="M${cx.toFixed(1)} ${(top - 5.6).toFixed(1)} C${(cx + 0.9).toFixed(1)} ${(top - 3.6).toFixed(1)} ${(cx + 1.1).toFixed(1)} ${(top - 1.9).toFixed(1)} ${cx.toFixed(1)} ${(top - 1.1).toFixed(1)} C${(cx - 1.1).toFixed(1)} ${(top - 1.9).toFixed(1)} ${(cx - 0.9).toFixed(1)} ${(top - 3.6).toFixed(1)} ${cx.toFixed(1)} ${(top - 5.6).toFixed(1)} Z"/>`
            + `</g>`;
        } else if (smokeBlock) {
          liveB += smokeBlock;
        }
      }
      return `<g>${s}</g>`;
    };

    // Тонкая реалистичная угловая паутина (паутинные радиальные нити + провисшие концентрические дуги + пылевая вуаль)
    const cobweb = (ox, oy, angStartDeg, angEndDeg, radius, rays = 6, rings = 4, op = 0.28) => {
      const a0 = angStartDeg * Math.PI / 180;
      const a1 = angEndDeg * Math.PI / 180;
      let spokes = '', arcs = '';
      const rayAngles = [];
      for (let i = 0; i < rays; i++) {
        const t = i / (rays - 1);
        const a = a0 + (a1 - a0) * t;
        const rLen = radius * (0.86 + ((i * 23) % 7) * 0.03);
        rayAngles.push([a, rLen]);
        spokes += `<line x1="${ox.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${(ox + Math.cos(a) * rLen).toFixed(1)}" y2="${(oy + Math.sin(a) * rLen).toFixed(1)}"/>`;
      }
      for (let k = 1; k <= rings; k++) {
        const f = (k / (rings + 0.35));
        for (let i = 0; i < rayAngles.length - 1; i++) {
          // Оставляем пару рваных прорех в паутине, чтобы выглядела старой и заброшенной
          if ((k === rings && i === 1) || (k === rings - 1 && i === rays - 3)) continue;
          const [ra, rla] = rayAngles[i];
          const [rb, rlb] = rayAngles[i + 1];
          const ax = ox + Math.cos(ra) * rla * f, ay = oy + Math.sin(ra) * rla * f;
          const bx = ox + Math.cos(rb) * rlb * f, by = oy + Math.sin(rb) * rlb * f;
          const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
          // Провисание нити внутрь к углу
          const cx1 = ox + (mx - ox) * 0.84, cy1 = oy + (my - oy) * 0.84 + 1.2;
          arcs += `<path d="M${ax.toFixed(1)} ${ay.toFixed(1)} Q${cx1.toFixed(1)} ${cy1.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}"/>`;
        }
      }
      // Тонкая пыльная вуаль в самом углу
      const [sa0, sl0] = rayAngles[0], [sa1, sl1] = rayAngles[rayAngles.length - 1];
      const veil = `<path fill="#7b8ba4" opacity="${(op * 0.14).toFixed(3)}" d="M${ox.toFixed(1)} ${oy.toFixed(1)} L${(ox + Math.cos(sa0) * sl0 * 0.55).toFixed(1)} ${(oy + Math.sin(sa0) * sl0 * 0.55).toFixed(1)} Q${(ox + Math.cos((sa0 + sa1) * 0.5) * radius * 0.35).toFixed(1)} ${(oy + Math.sin((sa0 + sa1) * 0.5) * radius * 0.35).toFixed(1)} ${(ox + Math.cos(sa1) * sl1 * 0.55).toFixed(1)} ${(oy + Math.sin(sa1) * sl1 * 0.55).toFixed(1)} Z"/>`;
      return `<g>${veil}<g fill="none" stroke="#8596b0" stroke-width="0.48" opacity="${op}">${spokes}${arcs}</g></g>`;
    };

    // Детализированное изорванное готическое знамя собора: складки ткани, кольца на перекладине, вышивка, гербовый крест и прорехи
    const wallBanner = (x, topY, h) => {
      const gid = 'b3_ban_cloth';
      if (!softDefs.has(gid)) {
        softDefs.set(gid, `<linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="0">`
          + `<stop offset="0" stop-color="#110407"/>`
          + `<stop offset="0.24" stop-color="#290a11"/>`
          + `<stop offset="0.46" stop-color="#19060b"/>`
          + `<stop offset="0.72" stop-color="#2e0c14"/>`
          + `<stop offset="1" stop-color="#0d0306"/></linearGradient>`);
      }
      // Асимметричный рваный силуэт полотнища (с боковым надрезом и неровными лохмотьями)
      const clothD = `M${x - 13.5} ${topY + 3} L${x + 13.5} ${topY + 3}`
        + ` L${x + 13} ${topY + h * 0.44} L${x + 10.6} ${topY + h * 0.48} L${x + 13.2} ${topY + h * 0.52}`
        + ` L${x + 12.6} ${topY + h * 0.72} L${x + 10.2} ${topY + h * 0.94} L${x + 7.4} ${topY + h * 0.76}`
        + ` L${x + 4.8} ${topY + h * 1.02} L${x + 1.4} ${topY + h * 0.78} L${x - 1.8} ${topY + h * 0.91}`
        + ` L${x - 5.2} ${topY + h * 0.70} L${x - 8.4} ${topY + h * 0.96} L${x - 11.2} ${topY + h * 0.74}`
        + ` L${x - 13.4} ${topY + h * 0.66} Z`;
      const cx = x, cy = topY + h * 0.36;
      ensureIronDefs();
      // 4 кованых хомута-ремня с металлическим бликом и бронзовой заклёпкой, держащие полотнище на балке
      const straps = [-10.8, -3.6, 3.6, 10.8].map(dx => {
        const sx = (x + dx).toFixed(1);
        return `<g>`
          + `<rect x="${(x + dx - 1.5).toFixed(1)}" y="${(topY - 2.2).toFixed(1)}" width="3" height="6.8" rx="1.1" fill="#030406"/>`
          + `<rect x="${(x + dx - 1.1).toFixed(1)}" y="${(topY - 1.8).toFixed(1)}" width="2.2" height="6" rx="0.8" fill="url(#b3_iron_h)"/>`
          + `<line x1="${(x + dx - 0.5).toFixed(1)}" y1="${(topY - 1.3).toFixed(1)}" x2="${(x + dx - 0.5).toFixed(1)}" y2="${(topY + 2.6).toFixed(1)}" stroke="#8492b0" stroke-width="0.4" opacity="0.65"/>`
          + `<circle cx="${sx}" cy="${(topY + 3.2).toFixed(1)}" r="0.65" fill="#7c5e3a" opacity="0.85"/>`
          + `</g>`;
      }).join('');
      return hang(`<g>
        <!-- мягкая тень знамени и балки на колонне -->
        <path fill="#020204" opacity="0.58" d="${clothD}" transform="translate(2.2 2.5)"/>
        <rect x="${x - 18}" y="${topY + 1.2}" width="36" height="2.4" fill="#020204" opacity="0.62"/>
        <!-- тяжёлая цилиндрическая кованая балка из чернёного железа с муфтами и гранёными готическими наконечниками -->
        <rect x="${x - 17.5}" y="${topY - 1.7}" width="35" height="3.4" rx="1" fill="#030406"/>
        <rect x="${x - 17}" y="${topY - 1.25}" width="34" height="2.5" rx="0.7" fill="url(#b3_iron_v)"/>
        <line x1="${x - 16}" y1="${topY - 0.65}" x2="${x + 16}" y2="${topY - 0.65}" stroke="#7e8ca8" stroke-width="0.45" opacity="0.55"/>
        <!-- кованые кольца-утолщения (муфты) перед наконечниками -->
        <rect x="${x - 16.4}" y="${topY - 2.3}" width="2.2" height="4.6" rx="0.8" fill="url(#b3_iron_v)" stroke="#030406" stroke-width="0.55"/>
        <rect x="${x + 14.2}" y="${topY - 2.3}" width="2.2" height="4.6" rx="0.8" fill="url(#b3_iron_v)" stroke="#030406" stroke-width="0.55"/>
        <!-- гранёные кованые наконечники-копья (светлая верхняя грань, тёмная нижняя, осевое ребро) -->
        <g>
          <path fill="#455068" stroke="#040508" stroke-width="0.55" d="M${x - 24} ${topY} L${x - 16.4} ${topY - 3.2} L${x - 16.4} ${topY} Z"/>
          <path fill="#141822" stroke="#040508" stroke-width="0.55" d="M${x - 24} ${topY} L${x - 16.4} ${topY} L${x - 16.4} ${topY + 3.2} Z"/>
          <line x1="${x - 23.2}" y1="${topY - 0.25}" x2="${x - 16.8}" y2="${topY - 2.6}" stroke="#8998b5" stroke-width="0.45" opacity="0.62"/>
          <path fill="#455068" stroke="#040508" stroke-width="0.55" d="M${x + 24} ${topY} L${x + 16.4} ${topY - 3.2} L${x + 16.4} ${topY} Z"/>
          <path fill="#141822" stroke="#040508" stroke-width="0.55" d="M${x + 24} ${topY} L${x + 16.4} ${topY} L${x + 16.4} ${topY + 3.2} Z"/>
          <line x1="${x + 23.2}" y1="${topY - 0.25}" x2="${x + 16.8}" y2="${topY - 2.6}" stroke="#8998b5" stroke-width="0.45" opacity="0.62"/>
        </g>
        <!-- тяжёлое полотнище с вертикальными складками драпировки -->
        <path fill="url(#${gid})" stroke="#3c131c" stroke-width="0.85" d="${clothD}"/>
        <!-- 4 кованых хомута-петли поверх верхней кромки ткани -->
        ${straps}
        <!-- тени и блики складок ткани -->
        <path fill="#070204" opacity="0.45" d="M${x - 6.5} ${topY + 3} L${x - 3.5} ${topY + 3} L${x - 4.5} ${topY + h * 0.78} L${x - 7.5} ${topY + h * 0.72} Z"/>
        <path fill="#070204" opacity="0.42" d="M${x + 4.5} ${topY + 3} L${x + 7.2} ${topY + 3} L${x + 6.4} ${topY + h * 0.8} L${x + 3.8} ${topY + h * 0.75} Z"/>
        <path fill="#4a1622" opacity="0.22" d="M${x - 2.2} ${topY + 3} L${x + 1.2} ${topY + 3} L${x + 0.6} ${topY + h * 0.72} L${x - 2.6} ${topY + h * 0.7} Z"/>
        <!-- тонкая готическая золотая вышивка каймы с острыми угловыми шипами -->
        <path fill="none" stroke="#856338" stroke-width="0.55" opacity="0.62" d="M${x - 10.6} ${topY + 6} L${x + 10.6} ${topY + 6} M${x - 10.6} ${topY + 6} L${x - 10.6} ${topY + h * 0.65} M${x + 10.6} ${topY + 6} L${x + 10.6} ${topY + h * 0.69}"/>
        <path fill="none" stroke="#5e4322" stroke-width="0.38" opacity="0.54" d="M${x - 8.8} ${topY + 8.2} L${x + 8.8} ${topY + 8.2} M${x - 8.8} ${topY + 8.2} L${x - 8.8} ${topY + h * 0.61} M${x + 8.8} ${topY + 8.2} L${x + 8.8} ${topY + h * 0.65}"/>
        <!-- острые угловые ромбы-шпоры и стрельчатые завершения каймы -->
        <g fill="#8f6c3d" opacity="0.68">
          <polygon points="${x - 10.6},${topY + 6} ${x - 7.8},${topY + 8.2} ${x - 9.4},${topY + 9.6} ${x - 10.6},${topY + 8.4}"/>
          <polygon points="${x + 10.6},${topY + 6} ${x + 7.8},${topY + 8.2} ${x + 9.4},${topY + 9.6} ${x + 10.6},${topY + 8.4}"/>
          <polygon points="${x - 10.6},${(topY + h * 0.65 + 2.8).toFixed(1)} ${x - 9.7},${(topY + h * 0.65).toFixed(1)} ${x - 11.5},${(topY + h * 0.65).toFixed(1)}"/>
          <polygon points="${x + 10.6},${(topY + h * 0.69 + 2.8).toFixed(1)} ${x + 9.7},${(topY + h * 0.69).toFixed(1)} ${x + 11.5},${(topY + h * 0.69).toFixed(1)}"/>
        </g>
        <!-- острый тонкий готический крест-сигил с вогнутым ромбом-тернием и диагональными шипами -->
        <g stroke="#785830" stroke-width="0.45" fill="none" opacity="0.62">
          <path d="M${cx} ${cy - 10.2} Q${cx + 1.8} ${cy - 5.6} ${cx + 6.2} ${cy - 4} Q${cx + 1.8} ${cy - 2.4} ${cx} ${cy + 2.2} Q${cx - 1.8} ${cy - 2.4} ${cx - 6.2} ${cy - 4} Q${cx - 1.8} ${cy - 5.6} ${cx} ${cy - 10.2} Z"/>
          <line x1="${cx - 4.2}" y1="${cy - 8.2}" x2="${cx + 4.2}" y2="${cy + 0.2}"/>
          <line x1="${cx + 4.2}" y1="${cy - 8.2}" x2="${cx - 4.2}" y2="${cy + 0.2}"/>
        </g>
        <g fill="#946f3f" opacity="0.78">
          <path d="M${cx} ${cy - 17.5} L${cx + 1.5} ${cy - 13.4} L${cx + 0.65} ${cy - 12.2} L${cx + 0.65} ${cy + 14.5} L${cx} ${cy + 21.5} L${cx - 0.65} ${cy + 14.5} L${cx - 0.65} ${cy - 12.2} L${cx - 1.5} ${cy - 13.4} Z"/>
          <path d="M${cx - 8.6} ${cy - 4} L${cx - 5.2} ${cy - 4.9} L${cx + 5.2} ${cy - 4.9} L${cx + 8.6} ${cy - 4} L${cx + 5.2} ${cy - 3.1} L${cx - 5.2} ${cy - 3.1} Z"/>
        </g>
        <polygon points="${cx},${cy - 5.6} ${cx + 1.6},${cy - 4} ${cx},${cy - 2.4} ${cx - 1.6},${cy - 4}" fill="#b88e52" opacity="0.86"/>
        <!-- мелкая прореха и растрёпанные нити снизу -->
        <path fill="#05060a" opacity="0.85" d="M${x + 3.5} ${topY + h * 0.56} L${x + 6.8} ${topY + h * 0.59} L${x + 5.2} ${topY + h * 0.63} Z"/>
        <path stroke="#3b121b" stroke-width="0.7" opacity="0.7" d="M${x - 8.4} ${topY + h * 0.96} l-0.6 5 M${x + 4.8} ${topY + h * 1.02} l0.5 4.5 M${x + 10.2} ${topY + h * 0.94} l-0.4 4"/>
      </g>`, R(6.5, 9.5), Math.random() < 0.5 ? 'b' : '');
    };

    // === 1. ПЕРЕДНЯЯ СТЕНА АПСИДЫ (поверх #bg-fx-deep с реальными каплями дождя): тёсаная кладка, рельеф, витражи, алтарь ===
    const wallClipId = 'b3_wall_clip';
    if (!softDefs.has(wallClipId)) {
      softDefs.set(wallClipId, `<clipPath id="${wallClipId}"><path clip-rule="evenodd" fill-rule="evenodd" d="${wallCutout}"/></clipPath>`);
    }
    const wallGradId = 'b3_wall_g';
    if (!softDefs.has(wallGradId)) {
      softDefs.set(wallGradId, `<linearGradient id="${wallGradId}" x1="0" y1="0" x2="0" y2="1">`
        + `<stop offset="0" stop-color="#05060b"/>`
        + `<stop offset="0.34" stop-color="#090b12"/>`
        + `<stop offset="0.72" stop-color="#0a0d15"/>`
        + `<stop offset="1" stop-color="#040509"/></linearGradient>`);
    }
    const dampGradId = 'b3_damp_g';
    if (!softDefs.has(dampGradId)) {
      softDefs.set(dampGradId, `<linearGradient id="${dampGradId}" x1="0" y1="0" x2="0" y2="1">`
        + `<stop offset="0" stop-color="#020204" stop-opacity="0.62"/>`
        + `<stop offset="0.6" stop-color="#030407" stop-opacity="0.28"/>`
        + `<stop offset="1" stop-color="#030407" stop-opacity="0"/></linearGradient>`);
    }
    // Процедурная тёсаная готическая кладка (сгруппирована в 6 <path> + 1 <path> швов + 1 <path> фасок вместо ~600 нод!)
    const wallMasonry = (() => {
      const tones = ['#07090f', '#0a0d15', '#0c101a', '#080b12', '#0e131e', '#06080d'];
      const bBuckets = tones.map(() => '');
      let mortarD = '', hiD = '';
      const rowH = 24;
      for (let r = 0; r < 14; r++) {
        const y = r * rowH;
        mortarD += `M-10 ${y} H910 `;
        let x = (r % 2 === 0 ? -18 : -44);
        let c = 0;
        while (x < 910) {
          const hVal = ((r * 31 + c * 17 + 7) % 29);
          const bw = 38 + (hVal % 5) * 6;
          const tIdx = (r * 7 + c * 13) % tones.length;
          bBuckets[tIdx] += `M${x + 1} ${y + 1} h${bw - 2} v${rowH - 2} h${-(bw - 2)} Z `;
          mortarD += `M${x} ${y} v${rowH} `;
          if ((r + c * 3) % 3 === 0) {
            hiD += `M${x + 2} ${y + 1.4} h${bw - 5} `;
          }
          x += bw;
          c++;
        }
      }
      const blocks = bBuckets.map((d, i) => d ? `<path d="${d}" fill="${tones[i]}" opacity="0.68"/>` : '').join('');
      const mortar = `<path d="${mortarD}" fill="none"/>`;
      const hi = `<path d="${hiD}" fill="none"/>`;
      // Архитектурный каменный пояс-карниз (stringcourse) под розой-витражом и глухая готическая аркада вдоль нижней стены
      let blindArcs = '';
      for (let ax = 218; ax <= 640; ax += 42) {
        const mx = ax + 21;
        blindArcs += `<path d="M${ax + 3} 336 L${ax + 3} 254 Q${ax + 3} 238 ${mx} 230 Q${ax + 39} 238 ${ax + 39} 254 L${ax + 39} 336" fill="#040509" opacity="0.52" stroke="#181e2c" stroke-width="0.85"/>`
          + `<path d="M${ax + 7} 336 L${ax + 7} 256 Q${mx} 238 ${ax + 35} 256 L${ax + 35} 336" fill="none" stroke="#111520" stroke-width="0.7" opacity="0.7"/>`;
      }
      // Потёки сырости и копоти от подоконников и карниза
      const stains = [
        [314, 212, 16, 118], [358, 224, 12, 95], [412, 224, 18, 80], [486, 224, 15, 86], [538, 212, 16, 115], [584, 224, 14, 96]
      ].map(([sx, sy, sw, sh]) => `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="url(#${dampGradId})"/>`).join('');
      return `<g clip-path="url(#${wallClipId})">`
        + `<rect x="-20" y="-10" width="940" height="360" fill="url(#${wallGradId})"/>`
        + blocks
        + `<g stroke="#020305" stroke-width="1.15" opacity="0.78">${mortar}</g>`
        + `<g stroke="#202738" stroke-width="0.65" opacity="0.28">${hi}</g>`
        + blindArcs
        // Резной горизонтальный каменный карниз (stringcourse) с фаской и падающей тенью
        + `<rect x="-20" y="220" width="940" height="4.5" fill="#10141f"/>`
        + `<line x1="-20" y1="220.6" x2="920" y2="220.6" stroke="#283044" stroke-width="0.9" opacity="0.58"/>`
        + `<rect x="-20" y="224.5" width="940" height="5.5" fill="#020204" opacity="0.72"/>`
        + stains
        // Разветвлённые трещины в каменной кладке стены апсиды
        + stoneCrack(
          [[396, 225], [391, 236], [395, 248], [388, 261], [392, 274], [385, 285]],
          [[[391, 236], [382, 241], [377, 248]], [[395, 248], [404, 254], [409, 259]]],
          2.1
        )
        + stoneCrack(
          [[516, 224], [522, 235], [518, 247], [525, 258], [521, 272]],
          [[[522, 235], [531, 239]], [[518, 247], [510, 255], [506, 261]]],
          1.9
        )
        + `</g>`;
    })();

    let farL = wallMasonry
      + glow(450, 146, 150, '#9e743c', 0.06)
      // дальние нервюры потолочного свода с замковыми камнями
      + `<g stroke="${farRim}" stroke-width="2" fill="none" opacity="0.46">
          <path d="M60 0 Q260 40 450 26 Q640 40 840 0"/>
          <path d="M180 0 Q320 62 450 54 Q580 62 720 0"/>
          <path d="M450 0 L450 58"/>
          <circle cx="450" cy="26" r="3.5" fill="${far}"/>
          <circle cx="450" cy="54" r="3.5" fill="${far}"/>
        </g>`
      // 6 высоких готических окон-ланцетов поверх реального дождя за окном
      + lancetSpecs.map(lancet).join('')
      // центральная роза-витраж поверх реального дождя за окном
      + roseWindow(450, 146, 58);

    // Осквернённый готический алтарь-саркофаг: ступенчатый подиум, резные пилястры, глубокие ниши-трилистники,
    // треснувшая крышка с карнизом, мягко драпированный багровый покров с бахромой и резной надломленный крест
    const altarSvg = (() => {
        const aStoneId = 'b3_altar_st';
        if (!softDefs.has(aStoneId)) {
          softDefs.set(aStoneId, `<linearGradient id="${aStoneId}" x1="0" y1="0" x2="0" y2="1">`
            + `<stop offset="0" stop-color="#141822"/>`
            + `<stop offset="0.28" stop-color="#0b0d14"/>`
            + `<stop offset="1" stop-color="#05060a"/></linearGradient>`);
        }
        const aClothId = 'b3_altar_cl';
        if (!softDefs.has(aClothId)) {
          softDefs.set(aClothId, `<linearGradient id="${aClothId}" x1="0" y1="0" x2="1" y2="0">`
            + `<stop offset="0" stop-color="#140408"/>`
            + `<stop offset="0.22" stop-color="#2c0b12"/>`
            + `<stop offset="0.48" stop-color="#1b060b"/>`
            + `<stop offset="0.76" stop-color="#310d15"/>`
            + `<stop offset="1" stop-color="#120407"/></linearGradient>`);
        }
        // 5 глубоких резных готических ниш с трилистниками и тонкими колонками между ними
        let niches = '';
        for (let i = 0; i < 5; i++) {
          const nx = 384 + i * 26;
          const nw = 20;
          const midX = nx + nw / 2;
          niches += `<path fill="#030407" stroke="#181c28" stroke-width="0.8" d="M${nx} 331 L${nx} 312 Q${nx} 305 ${midX} 301 Q${nx + nw} 305 ${nx + nw} 312 L${nx + nw} 331 Z"/>`
            + `<path fill="none" stroke="#10131c" stroke-width="0.7" d="M${nx + 2.5} 330 L${nx + 2.5} 313 Q${midX} 305 ${nx + nw - 2.5} 313 L${nx + nw - 2.5} 330"/>`
            + `<circle cx="${midX}" cy="308.5" r="2.1" fill="none" stroke="#191e2a" stroke-width="0.7"/>`;
          if (i < 4) {
            const px = nx + nw + 3;
            niches += `<line x1="${px}" y1="300" x2="${px}" y2="332" stroke="#1c212f" stroke-width="1.4"/>`
              + `<line x1="${px + 1.1}" y1="300" x2="${px + 1.1}" y2="332" stroke="#020305" stroke-width="1"/>`;
          }
        }
        // Объёмные мелкие звенья кованой цепи из чернёного железа, перекинутой через перекладину креста
        const cPts = [[459.4, 257.6], [461.4, 261.4], [462.5, 265.5], [462.3, 269.8], [461.2, 274.0], [459.6, 278.2], [457.8, 282.3], [456.0, 286.2]];
        const crossChain = forgedChain(cPts, 0.78);
        return `<g>
          <!-- резной наклонённый готический каменный крест с нимбом, трилистниками, фасками и постаментом -->
          <g transform="rotate(7 450 288)">
            <!-- каменный нимб-кольцо за средокрестием (внутренний и внешний обод с фаской) -->
            <circle cx="450" cy="256" r="11.5" fill="none" stroke="#040508" stroke-width="4.2"/>
            <circle cx="450" cy="256" r="11.5" fill="none" stroke="#141824" stroke-width="2.6"/>
            <circle cx="450" cy="256" r="12.5" fill="none" stroke="#283044" stroke-width="0.65" opacity="0.6"/>
            <circle cx="450" cy="256" r="10.2" fill="none" stroke="#05060a" stroke-width="0.9"/>
            <!-- диагональные лучи-перемычки в нимбе -->
            <g stroke="#1b202e" stroke-width="1.1" opacity="0.7">
              <line x1="442.5" y1="248.5" x2="457.5" y2="263.5"/>
              <line x1="457.5" y1="248.5" x2="442.5" y2="263.5"/>
            </g>
            <!-- ступенчатый каменный постамент креста -->
            <path fill="#0b0d14" stroke="#1e2434" stroke-width="0.85" d="M439 289 L461 289 L458 283.5 L442 283.5 Z"/>
            <path fill="#0f121b" stroke="#242b3c" stroke-width="0.75" d="M443 283.5 L457 283.5 L455.2 279.5 L444.8 279.5 Z"/>
            <!-- основной силуэт креста с готическими трилистниками на концах (правый край отколот) -->
            <path fill="#0b0d14" stroke="#1f2536" stroke-width="0.95" d="M446.6 280 L447.2 240.5 C444.5 240.2 444.2 236.6 447 235.8 C447.6 232.6 452.4 232.6 453 235.8 C455.8 236.6 455.5 240.2 452.8 240.5 L453.4 280 Z"/>
            <path fill="#0b0d14" stroke="#1f2536" stroke-width="0.95" d="M434.5 253.2 C433.8 250.4 430.2 250.8 430.8 253.6 C427.8 254.2 427.8 257.8 430.8 258.4 C430.2 261.2 433.8 261.6 434.5 258.8 L464.5 258.8 L467.2 256.4 L465.2 253.2 Z"/>
            <!-- объёмные скошенные грани камня (светлая левая/верхняя, тёмная правая/нижняя) -->
            <path fill="#1b2130" opacity="0.65" d="M447.6 279 L448 240 L450 236 L450 279 Z"/>
            <path fill="#040508" opacity="0.78" d="M450 236 L452 240 L452.4 279 L450 279 Z"/>
            <path fill="#1b2130" opacity="0.6" d="M434 254 L465 254 L465 256 L434 256 Z"/>
            <path fill="#040508" opacity="0.78" d="M434 256 L465.5 256 L464 258.2 L434 258.2 Z"/>
            <!-- тонкий резной желобок по оси креста и центральный кованый медальон -->
            <line x1="450" y1="238" x2="450" y2="278" stroke="#030406" stroke-width="0.9"/>
            <line x1="434" y1="256" x2="464" y2="256" stroke="#030406" stroke-width="0.9"/>
            <polygon points="450,251.5 454.5,256 450,260.5 445.5,256" fill="#0d1018" stroke="#30384e" stroke-width="0.9"/>
            <circle cx="450" cy="256" r="1.4" fill="#6b5030" opacity="0.72"/>
            <!-- глубокая трещина поперёк ствола креста -->
            <path d="M446.8 271 L450.2 268.2 L451.8 269.6 L453.5 267.5" stroke="#020305" stroke-width="1.35" fill="none"/>
            <path d="M447 271.8 L450.2 269" stroke="#283044" stroke-width="0.5" opacity="0.5" fill="none"/>
            <!-- паутина строго в углу между стволом и левой перекладиной креста -->
            ${cobweb(447, 259, 92, 176, 15, 5, 3, 0.28)}
            <!-- перекинутая через перекладину кованая цепь -->
            <path d="M458.5 253.2 Q460 256 459.5 258.5" stroke="#3c465e" stroke-width="1.3" fill="none"/>
            ${crossChain}
          </g>
          <!-- 2 ступени каменного подиума с фаской и швами плит -->
          <path fill="#06070c" stroke="#161a24" stroke-width="0.9" d="M342 339 L558 339 L566 347 L334 347 Z"/>
          <path fill="#090b11" stroke="#1b202d" stroke-width="0.9" d="M356 332 L544 332 L550 339 L350 339 Z"/>
          <line x1="358" y1="332.6" x2="542" y2="332.6" stroke="#252c3d" stroke-width="0.75" opacity="0.55"/>
          <g stroke="#030406" stroke-width="0.9" opacity="0.75">
            <line x1="395" y1="332" x2="393" y2="339"/><line x1="450" y1="332" x2="450" y2="339"/><line x1="505" y1="332" x2="507" y2="339"/>
            <line x1="378" y1="339" x2="375" y2="347"/><line x1="428" y1="339" x2="427" y2="347"/><line x1="474" y1="339" x2="475" y2="347"/><line x1="522" y1="339" x2="525" y2="347"/>
          </g>
          <!-- основной корпус саркофага -->
          <path fill="url(#${aStoneId})" stroke="#191e2a" stroke-width="0.9" d="M370 296 L530 296 L533 332 L367 332 Z"/>
          <!-- угловые резные пилястры саркофага -->
          <rect x="369" y="296" width="9" height="36" fill="#0d1018" stroke="#1c2230" stroke-width="0.7"/>
          <rect x="522" y="296" width="9" height="36" fill="#0d1018" stroke="#1c2230" stroke-width="0.7"/>
          <line x1="372" y1="298" x2="372" y2="331" stroke="#232a3a" stroke-width="0.7" opacity="0.5"/>
          <line x1="528" y1="298" x2="528" y2="331" stroke="#232a3a" stroke-width="0.7" opacity="0.5"/>
          <!-- 5 резных готических ниш -->
          ${niches}
          <!-- глубокая падающая тень под нависающей крышкой саркофага -->
          <rect x="369" y="295" width="162" height="5" fill="#020204" opacity="0.78"/>
          <!-- массивная ступенчатая каменная крышка-плита со сколом и трещиной -->
          <path fill="#11151f" stroke="#232a3a" stroke-width="0.9" d="M362 287 L538 287 L535 292 L365 292 Z"/>
          <path fill="#0b0e15" stroke="#1a202d" stroke-width="0.9" d="M365 292 L535 292 L531 296.5 L369 296.5 Z"/>
          <line x1="364" y1="287.6" x2="536" y2="287.6" stroke="#2f374b" stroke-width="0.8" opacity="0.65"/>
          <!-- трещина и выщербленный край справа на крышке -->
          <path fill="#030406" d="M484 287 L490 287 L487 291 L483 289 Z"/>
          <path d="M487 290 L482 296 L485 304 L481 312" stroke="#020305" stroke-width="1.25" fill="none"/>
          <path d="M488 290 L483 296" stroke="#252c3d" stroke-width="0.5" opacity="0.45" fill="none"/>
          <!-- мягко драпированный багровый покров со складками, вышивкой и рваным краем -->
          <g>
            <!-- тень от ткани на камне -->
            <path fill="#020204" opacity="0.62" d="M378 293 L471 293 C469 304 467 312 463 317 C457 314 452 308 446 310 C440 312 436 322 430 324 C423 321 419 312 412 313 C405 314 401 320 394 318 C387 315 382 308 378 302 Z" transform="translate(1.5 2)"/>
            <!-- верхняя перекинутая кромка покрова на крышке -->
            <path fill="#260910" stroke="#42131d" stroke-width="0.7" d="M376 287.2 L472 287.2 L470 293 L378 293 Z"/>
            <!-- свисающее полотнище с плавными складками -->
            <path fill="url(#${aClothId})" stroke="#3e121b" stroke-width="0.8" d="M378 292.5 L470 292.5 C468 303 466 311 462 316 C456 313 451 307 445 309 C439 311 435 321 429 323 C422 320 418 311 411 312 C404 313 400 319 393 317 C386 314 381 307 378 301 Z"/>
            <!-- мягкие вертикальные тени складок драпировки -->
            <path fill="#080204" opacity="0.44" d="M396 293 L402 293 L399 317 L393 316 Z"/>
            <path fill="#080204" opacity="0.42" d="M424 293 L431 293 L430 322 L423 320 Z"/>
            <path fill="#080204" opacity="0.4" d="M450 293 L456 293 L455 312 L449 309 Z"/>
            <!-- состаренная золотая кайма по низу покрова -->
            <path fill="none" stroke="#7c5b32" stroke-width="0.75" opacity="0.58" d="M380 300 C384 306 388 312 393 314.5 C399 316.5 404 310.5 411 309.5 C418 308.5 422 317.5 429 320.5 C435 318.5 439 308.5 445 306.5 C451 304.5 456 310.5 461 313.5"/>
          </g>
          <!-- оплывший огарок свечи на правом краю крышки и опрокинутая резная готическая чаша на ступени -->
          <path fill="#383028" d="M510 287 L510 281.5 Q512 282.5 514 281 L514 287 Z"/>
          <path fill="#2d261f" d="M516 287 L516 283.5 L519 284 L519 287 Z"/>
          <g>
            <!-- тёмное высохшее пятно пролитого вина и контактная тень под чашей -->
            <path fill="#1e060a" opacity="0.58" d="M492 337.2 Q498 335.4 504 336.4 Q508 337.6 502 338.8 Q495 339.2 491 337.8 Z"/>
            <ellipse cx="508" cy="336.9" rx="9" ry="1.6" fill="#010203" opacity="0.72"/>
            <g transform="translate(507.5 334.4) rotate(-8)">
              <!-- фигурная чаша-тюльпан из потемневшей бронзы с внутренним углублением и бликом -->
              <path fill="#3b2f21" stroke="#080706" stroke-width="0.5" d="M-6.4 -2.6 C-3.2 -2.9 -0.6 -2.2 1.2 -1.0 L1.2 1.0 C-0.6 2.2 -3.2 2.9 -6.4 2.6 Z"/>
              <path fill="#6d5639" opacity="0.65" d="M-6.0 -2.1 C-3.0 -2.3 -0.8 -1.8 0.8 -0.8 L0.8 -0.1 C-0.9 -0.9 -3.2 -1.2 -6.0 -1.0 Z"/>
              <!-- тёмный овал горлышка чаши с ободком -->
              <ellipse cx="-6.3" cy="0" rx="1.15" ry="2.6" fill="#120d09" stroke="#7d6442" stroke-width="0.5"/>
              <!-- точеная тонкая ножка с центральным утолщением-яблоком (knop) -->
              <rect x="1.1" y="-0.6" width="5.6" height="1.2" fill="#4f3e2b" stroke="#080706" stroke-width="0.35"/>
              <ellipse cx="3.7" cy="0" rx="1.15" ry="1.45" fill="#6b5438" stroke="#080706" stroke-width="0.4"/>
              <circle cx="3.5" cy="-0.45" r="0.35" fill="#b39264" opacity="0.75"/>
              <!-- расклешённое ступенчатое основание чаши -->
              <path fill="#3a2e20" stroke="#080706" stroke-width="0.45" d="M6.4 -0.7 C7.3 -1.2 7.8 -2.1 8.3 -2.7 L9.0 -2.5 L9.0 2.5 L8.3 2.7 C7.8 2.1 7.3 1.2 6.4 0.7 Z"/>
              <line x1="8.4" y1="-2.3" x2="8.4" y2="2.3" stroke="#856b48" stroke-width="0.45" opacity="0.65"/>
            </g>
          </g>
        </g>`;
      })();

    // Тёсаные каменные плиты пола в перспективе (в том же параллакс-слое, что и стены/алтарь — монолитный собор!)
    const floorGradId = 'b3_floor';
    if (!softDefs.has(floorGradId)) {
      softDefs.set(floorGradId, `<linearGradient id="${floorGradId}" x1="0" y1="0" x2="0" y2="1">`
        + `<stop offset="0" stop-color="#090b11"/>`
        + `<stop offset="0.38" stop-color="#06070c"/>`
        + `<stop offset="1" stop-color="#020305"/></linearGradient>`);
    }
    // Перспективные каменные плиты пола вразбежку (сгруппированы в 6 <path> + 1 швы + 1 блики вместо ~200 нод!)
    const floorSlabs = (() => {
      const ys = [330, 342, 357, 376, 400, 430, 468, 524];
      const tones = ['#080a10', '#0b0e16', '#0e121c', '#07090e', '#0d111a', '#06080c'];
      const xAt = (u, y) => 450 + u * (0.34 + ((y - 330) / 190) * 1.12);
      const sBuckets = tones.map(() => '');
      let grooveD = '', edgeD = '';
      for (let r = 0; r < ys.length - 1; r++) {
        const y0 = ys[r], y1 = ys[r + 1];
        const shift = (r % 2 === 0 ? 0 : 45);
        grooveD += `M-20 ${y0} H920 `;
        for (let c = -6; c < 6; c++) {
          const u0 = c * 90 + shift;
          const u1 = u0 + 90;
          const x00 = xAt(u0, y0).toFixed(1), x10 = xAt(u1, y0).toFixed(1);
          const x11 = xAt(u1, y1).toFixed(1), x01 = xAt(u0, y1).toFixed(1);
          const tIdx = (r * 11 + (c + 8) * 7) % tones.length;
          sBuckets[tIdx] += `M${x00} ${y0} L${x10} ${y0} L${x11} ${y1} L${x01} ${y1} Z `;
          grooveD += `M${x00} ${y0} L${x01} ${y1} `;
          if ((r + c + 12) % 2 === 0) {
            edgeD += `M${x00} ${(y0 + 1).toFixed(1)} L${x10} ${(y0 + 1).toFixed(1)} `;
          }
        }
      }
      const slabs = sBuckets.map((d, i) => d ? `<path d="${d}" fill="${tones[i]}" opacity="0.68"/>` : '').join('');
      const grooves = `<path d="${grooveD}" fill="none" opacity="0.62"/>`;
      const edges = `<path d="${edgeD}" fill="none" opacity="0.28"/>`;
      // Разнообразные асимметричные трещины и сколы по каменным плитам пола (разной длины, углов и ширины)
      const floorCracks = stoneCrack(
        [[274, 392], [298, 401], [312, 418], [304, 438], [326, 456], [318, 482]],
        [[[298, 401], [320, 398], [336, 404]], [[304, 438], [282, 446], [268, 458]]],
        2.2
      ) + stoneCrack(
        [[618, 384], [592, 392], [576, 406], [562, 402]],
        [[[592, 392], [586, 412], [596, 428]], [[576, 406], [566, 422]]],
        1.85
      ) + stoneCrack(
        [[542, 442], [568, 456], [584, 476], [612, 492]],
        [[[568, 456], [548, 468]], [[584, 476], [608, 472]]],
        2.5
      ) + stoneCrack(
        [[348, 356], [362, 366], [356, 377]],
        [[[362, 366], [374, 364]]],
        1.35
      ) + stoneCrack(
        [[244, 454], [266, 466], [258, 486], [278, 504]],
        [[[266, 466], [284, 462]]],
        1.9
      );
      return `<g>`
        + `<rect x="-30" y="330" width="960" height="196" fill="url(#${floorGradId})"/>`
        + slabs
        + `<g stroke="#020305" stroke-width="1.35">${grooves}</g>`
        + `<g stroke="#22293b" stroke-width="0.7">${edges}</g>`
        + floorCracks
        + `</g>`;
    })();
    // Детализированная потёртая багровая дорожка нефа в перспективе (идёт вплотную к нижней ступени саркофага)
    const carpetRunner = (() => {
        const cGradId = 'b3_carpet_g';
        if (!softDefs.has(cGradId)) {
          softDefs.set(cGradId, `<linearGradient id="${cGradId}" x1="0" y1="0" x2="0" y2="1">`
            + `<stop offset="0" stop-color="#260910"/>`
            + `<stop offset="0.38" stop-color="#1d070c"/>`
            + `<stop offset="0.78" stop-color="#140408"/>`
            + `<stop offset="1" stop-color="#0b0205"/></linearGradient>`);
        }
        // Перспективная интерполяция ширины ковра на высоте y (y0=344 → hw=50, y1=520 → hw=112)
        const hwAt = (y) => 50 + ((y - 344) / 176) * 62;
        const xL = (y, f = 1) => (450 - hwAt(y) * f).toFixed(1);
        const xR = (y, f = 1) => (450 + hwAt(y) * f).toFixed(1);
        // Повторяющиеся перспективные готические ромбы-медальоны и поперечные нити по центру дорожки
        let motif = '';
        const ys = [356, 374, 396, 423, 456, 496];
        for (let i = 0; i < ys.length; i++) {
          const cy = ys[i];
          const k = (cy - 344) / 176;
          const rx = 14 + k * 20;
          const ry = 4.5 + k * 6.5;
          motif += `<path fill="none" stroke="#74552e" stroke-width="${(0.75 + k * 0.45).toFixed(2)}" opacity="${(0.32 + k * 0.14).toFixed(2)}" d="M450 ${(cy - ry).toFixed(1)} L${(450 + rx).toFixed(1)} ${cy} L450 ${(cy + ry).toFixed(1)} L${(450 - rx).toFixed(1)} ${cy} Z"/>`
            + `<path fill="none" stroke="#52391c" stroke-width="${(0.55 + k * 0.3).toFixed(2)}" opacity="${(0.28 + k * 0.12).toFixed(2)}" d="M450 ${(cy - ry * 0.52).toFixed(1)} L${(450 + rx * 0.52).toFixed(1)} ${cy} L450 ${(cy + ry * 0.52).toFixed(1)} L${(450 - rx * 0.52).toFixed(1)} ${cy} Z"/>`
            + `<circle cx="450" cy="${cy}" r="${(1.1 + k * 1.1).toFixed(1)}" fill="#8a6536" opacity="${(0.34 + k * 0.12).toFixed(2)}"/>`;
          // Тонкие боковые ромбики-засечки вдоль золотой каймы
          const bxL = 450 - hwAt(cy) * 0.87;
          const bxR = 450 + hwAt(cy) * 0.87;
          const br = 1.4 + k * 1.4;
          motif += `<path fill="#7c5b32" opacity="${(0.32 + k * 0.12).toFixed(2)}" d="M${bxL.toFixed(1)} ${(cy - br).toFixed(1)} L${(bxL + br * 1.4).toFixed(1)} ${cy} L${bxL.toFixed(1)} ${(cy + br).toFixed(1)} L${(bxL - br * 1.4).toFixed(1)} ${cy} Z"/>`
            + `<path fill="#7c5b32" opacity="${(0.32 + k * 0.12).toFixed(2)}" d="M${bxR.toFixed(1)} ${(cy - br).toFixed(1)} L${(bxR + br * 1.4).toFixed(1)} ${cy} L${bxR.toFixed(1)} ${(cy + br).toFixed(1)} L${(bxR - br * 1.4).toFixed(1)} ${cy} Z"/>`;
        }
        return `<g>
          <!-- мягкая тень по краям дорожки на каменном полу -->
          <path fill="#020204" opacity="0.68" d="M${xL(344, 1.05)} 344 L${xR(344, 1.05)} 344 L${xR(520, 1.04)} 520 L${xL(520, 1.04)} 520 Z"/>
          <!-- основное багровое полотно дорожки с рваным надрывом справа -->
          <path fill="url(#${cGradId})" opacity="0.88" d="M${xL(344)} 344 L${xR(344)} 344 L${xR(438)} 438 L${xR(442, 0.94)} 444 L${xR(450)} 450 L${xR(520)} 520 L${xL(520)} 520 L${xL(416)} 416 L${xL(410, 0.95)} 411 L${xL(404)} 404 Z"/>
          <!-- тёмная протёртая колея по центру от шагов -->
          <path fill="#0b0204" opacity="0.34" d="M432 344 L468 344 L496 520 L404 520 Z"/>
          <!-- двойная состаренная золотая вышитая кайма по бокам -->
          <g fill="none" stroke-linecap="round">
            <path stroke="#7d5c32" stroke-width="1.35" opacity="0.52" d="M${xL(344, 0.93)} 344 L${xL(520, 0.93)} 520 M${xR(344, 0.93)} 344 L${xR(520, 0.93)} 520"/>
            <path stroke="#543a1d" stroke-width="0.85" opacity="0.46" d="M${xL(344, 0.81)} 344 L${xL(520, 0.81)} 520 M${xR(344, 0.81)} 344 L${xR(520, 0.81)} 520"/>
            <path stroke="#4a1620" stroke-width="1" opacity="0.42" d="M${xL(344, 0.99)} 344 L${xL(520, 0.99)} 520 M${xR(344, 0.99)} 344 L${xR(520, 0.99)} 520"/>
          </g>
          <!-- готический орнамент по центру и бокам -->
          ${motif}
          <!-- следы пепла и сколов на ковре -->
          <ellipse cx="428" cy="404" rx="14" ry="4" fill="#07080d" opacity="0.45"/>
          <ellipse cx="476" cy="462" rx="18" ry="5" fill="#06070b" opacity="0.48"/>
          <!-- мягкая тень от нижней ступени саркофага, падающая на начало дорожки -->
          <rect x="334" y="346.5" width="232" height="4.5" fill="#010203" opacity="0.62"/>
        </g>`;
      })();

    // Признаки заброшенности: сухие ползучие корни/плющ сквозь разбитое окно, осколки витража и каменная крошка на полу
    const decayDetails = `<g>`
      // Сухой почерневший плющ и корни, пролезшие через разбитый правый ланцет и трещины стены
      + `<g fill="none" stroke-linecap="round">`
      + `<path d="M578 292 Q570 306 566 320 Q562 332 550 338 M571 304 Q559 312 552 325 M566 320 Q575 328 584 334" stroke="#0c100d" stroke-width="1.6"/>`
      + `<path d="M578 292 Q570 306 566 320 Q562 332 550 338" stroke="#1d261f" stroke-width="0.6" opacity="0.65"/>`
      + `<path d="M322 300 Q314 312 310 326 Q304 334 296 338 M314 312 Q324 318 329 329" stroke="#0c100d" stroke-width="1.4"/>`
      + `<path d="M322 300 Q314 312 310 326" stroke="#1b231d" stroke-width="0.55" opacity="0.55"/>`
      + `</g>`
      // Мелкие сухие листья на ветках плюща
      + `<g fill="#161d17" opacity="0.78">`
      + `<ellipse cx="564" cy="312" rx="2.4" ry="1.1" transform="rotate(-32 564 312)"/>`
      + `<ellipse cx="556" cy="322" rx="2.1" ry="1.0" transform="rotate(24 556 322)"/>`
      + `<ellipse cx="574" cy="326" rx="2.2" ry="1.0" transform="rotate(-18 574 326)"/>`
      + `<ellipse cx="312" cy="318" rx="2.1" ry="1.0" transform="rotate(28 312 318)"/>`
      + `</g>`
      // Рассыпанные на полу мелкие осколки выбитого витража и каменная крошка под окнами
      + `<g>`
      + `<polygon points="554,344 559,342 557,346" fill="#5e7492" opacity="0.45"/>`
      + `<polygon points="566,351 571,349 569,353" fill="#6a2232" opacity="0.48"/>`
      + `<polygon points="547,356 551,355 549,358" fill="#7088a8" opacity="0.40"/>`
      + `<polygon points="576,346 581,347 578,349" fill="#181d28" opacity="0.75"/>`
      + `<polygon points="332,349 337,347 335,351" fill="#586e8c" opacity="0.42"/>`
      + `<polygon points="344,355 348,354 347,357" fill="#622030" opacity="0.44"/>`
      + `<polygon points="324,345 329,346 326,348" fill="#161b26" opacity="0.72"/>`
      + `</g>`
      + `</g>`;

    // Паутина строго в реальных архитектурных углах 90° (колонна×карниз, колонна×балка знамени, пилястра×крышка саркофага, колонна×пол)
    const cathedralWebs = `<g>`
      + cobweb(299, 224.5, 2, 88, 26, 6, 4, 0.25)
      + cobweb(601, 224.5, 92, 178, 28, 6, 4, 0.28)
      + cobweb(601, 169, 92, 178, 24, 5, 4, 0.30)
      + cobweb(378, 296.5, 2, 88, 22, 5, 3, 0.26)
      + cobweb(522, 296.5, 92, 178, 24, 5, 3, 0.28)
      + cobweb(601, 355, 182, 268, 24, 6, 4, 0.27)
      // Тонкие провисшие пыльные нити между реальными опорами (балка-колонна, карниз-колонна)
      + `<g fill="none" stroke="#8092ad" stroke-width="0.42" opacity="0.24">`
      + `<path d="M590 169 Q595 182 601 186"/>`
      + `<path d="M522 224.5 Q536 236 544 224.5"/>`
      + `</g></g>`;

    // Собираем монолитный собор в единый слой: стена + пол + стык + дорожка + саркофаг + следы заброшенности + асимметричный свет
    farL += floorSlabs
      + `<rect x="-30" y="328" width="960" height="5" fill="#020204" opacity="0.72"/>`
      + carpetRunner
      + altarSvg
      + decayDetails
      // Асимметричные свечи на ступенях алтаря: часть уже прогорела и потухла
      + candleCluster(366, 336, 3, [true, false, true])
      + candleCluster(534, 336, 3, [false, true, false])
      // приглушённые холодные лучи света сквозь разбитые витражи
      + moonRay(338, 152, 408, 418, 16, 48, '#9aa8be', 0.028)
      + moonRay(562, 152, 492, 418, 16, 48, '#8c9cb6', 0.024)
      + moonRay(450, 96, 450, 392, 26, 70, '#8d89a0', 0.020);

    // === 2. КОЛОННАДА, АРКИ, ЗНАМЁНА, ПАУТИНА И СВЕЧИ У КОЛОНН — в том же монолитном слое зала ===
    const naveArchL = ''
      // стрельчатые аркады, соединяющие пары колонн
      + pointedArch(98, 192, 146, 68, mid, midRim, 14)
      + pointedArch(192, 286, 154, 82, mid, midRim, 12)
      + pointedArch(614, 708, 154, 82, mid, midRim, 12)
      + pointedArch(708, 802, 146, 68, mid, midRim, 14)
      // 3 пары цельных готических колонн по бокам нефа (стоят на каменном полу монолитно и уходят под свод)
      + gothicCol(286, -12, 356, 26, '#0d1018', midRim, false)
      + gothicCol(614, -12, 356, 26, '#0d1018', midRim, false)
      + gothicCol(192, -12, 382, 30, '#0a0d14', midRim, false)
      + gothicCol(708, -12, 382, 30, '#0a0d14', midRim, false)
      + gothicCol(98, -12, 412, 36, '#07090f', midRim, false)
      + gothicCol(802, -12, 412, 36, '#07090f', midRim, false)
      // паутина в углах собора, у колонн, креста и разбитых окон
      + cathedralWebs
      // свечи у цоколей внутренних колонн: слева теплится одна, справа обе давно потухли (огонь и дым ушли в liveB)
      + candleCluster(286, 358, 2, [true, false])
      + candleCluster(614, 358, 2, [false, false]);

    // Анимированные знамёна (слой 'b') и кадила (слой 'c') — в отдельном лёгком SVG, чтобы статичный собор кэшировался GPU!
    liveB += wallBanner(286, 168, 78)
      + `<g transform="rotate(3.5 614 168)">${wallBanner(614, 168, 78)}</g>`;
    const liveC = censer(320, -10, 212, true)
      + censer(580, -10, 212, false);

    // === 3. БЛИЖНИЙ СЛОЙ: крайние устои свода + кадила (в лёгком слое bg-svg-live, чтобы bg-svg-front был 100% статичной GPU-текстурой!) ===
    const nearL = ''
      + `<path fill="${near}" d="M-24 0 L240 0 Q112 24 46 118 L-24 165 Z"/>`
      + `<path fill="${near}" d="M924 0 L660 0 Q788 24 854 118 L924 165 Z"/>`
      + `<path fill="none" stroke="${nearRim}" stroke-width="1.5" opacity="0.6" d="M240 0 Q112 24 46 118 M660 0 Q788 24 854 118"/>`
      + gothicCol(16, -12, 530, 56, near, nearRim, false)
      + gothicCol(884, -12, 530, 56, near, nearRim, false);

    // Глубина параллакса:
    // bg-svg-back (GPU-слой 'a'): небо + лес
    // bg-svg-front (GPU-слой 'b', 0 анимаций!): весь статичный каменный собор кэшируется 1 раз в GPU-текстуру
    // bg-svg-live: золотые пылинки разнесены по двум реальным планам глубины —
    //   • дальние (слой 'b') движутся строго с залом и пролетают ЗА знамёнами, кадилами и передними устоями
    //   • ближние (слой 'c') движутся строго с кадилами и передними устоями
    const deepMotes = fireflies(14, 140, 760, 115, 385, candle, '#c89242', { scale: 0.56, op: 0.58 });
    const frontMotes = fireflies(6, 110, 790, 140, 425, candle, '#d49d4a', { scale: 0.82, op: 0.72 });
    const live = fog(450, 362, 420, 54, '#0f121b', 0.15);
    const extraLive = `${pxLayer('b', deepMotes + liveB)}${pxLayer('c', nearL + liveC + frontMotes)}`;
    return sceneSplit('#06070c', '#020305', backSky, farL + naveArchL, live, extraLive, { backPx: 'a', frontPx: 'b' });
  },
  b4() { // Пепелище — пульсирующее зарево, обугленные деревья, пики, погост клинков и трещины
    const far = '#150e09', mid = '#0e0a07', near = '#080505', rim = '#3a2012', ember = '#e8a25c';
    let farL = `<g class="bg-pulse-glow">${softBlob(450, 330, 240, 200, '#c9622c', 0.12)}</g>`
      + ridge(290, 54, far, 0.88, true, 14);
    for (let i = 0; i < 4; i++) farL += smoke(R(80, 840), R(250, 300), R(170, 260), '#331f14', 0.34);
    const midMist = fog(450, 298, 440, 44, '#3a1c12', 0.14);
    let midL = groundBand(306, mid, '#1a0f08', 12);
    for (let i = 0; i < 10; i++) {
      const sx = R(15, 875), sh = R(75, 180), sw = R(8, 18);
      midL += `<path fill="#090604" opacity="0.95" d="M${sx.toFixed(0)} 338 L${(sx + sw / 2).toFixed(0)} ${(338 - sh).toFixed(0)} L${(sx + sw * 0.8).toFixed(0)} ${(338 - sh * 0.82).toFixed(0)} L${(sx + sw * 1.3).toFixed(0)} ${(338 - sh * 0.5).toFixed(0)} L${(sx + sw * 1.6).toFixed(0)} 338 Z"/>`;
    }
    midL += deadTree(210, 342, 195, '#090604', 0.96, { weight: 0.055, branches: 5, depth: 1, broken: true, rim });
    midL += deadTree(630, 338, 205, '#090604', 0.96, { weight: 0.055, branches: 5, depth: 1, broken: true, rim });
    const sword = (x, y, tilt) => `<g transform="rotate(${tilt} ${x} ${y})" fill="#050302">
      <rect x="${x - 1.6}" y="${y - 42}" width="3.2" height="44" rx="1"/>
      <rect x="${x - 7}" y="${y - 6}" width="14" height="3" rx="1.4"/>
      <circle cx="${x}" cy="${y - 42}" r="1.8"/>
    </g>`;
    for (let i = 0; i < 8; i++) midL += sword(R(50, 850), R(342, 396), R(-24, 24));
    for (let i = 0; i < 7; i++) {
      const cx2 = R(40, 860), cy2 = R(346, 440);
      midL += `<path class="bg-flicker" stroke="${ember}" stroke-width="1.3" opacity="${R(0.25, 0.5).toFixed(2)}" style="animation-delay:${(-R(0, 3)).toFixed(1)}s" d="M${cx2.toFixed(0)} ${cy2.toFixed(0)} l${R(8, 22).toFixed(0)} ${R(-5, -2).toFixed(0)} l${R(6, 16).toFixed(0)} ${R(-4, -1).toFixed(0)}" fill="none"/>`;
    }
    let nearL = grassTufts(20, 880, 410, 485, 18, '#050302', 0.85);
    nearL += deadTree(862, 520, 340, '#030201', 1, { weight: 0.078, branches: 5, depth: 2, broken: true, rim });
    nearL += deadTree(48, 522, 280, '#030201', 1, { weight: 0.072, branches: 4, depth: 2, broken: true, rim });
    const sil = `
      ${pxLayer('a', farL)}
      ${midMist}
      ${pxLayer('b', midL)}
      ${pxLayer('c', nearL)}`;
    const live = `
      ${fog(300, 344, 310, 48, '#4a2418', 0.14)}
      ${fog(650, 378, 280, 42, '#4a2418', 0.11, true)}
      ${dots(14, 40, 860, 200, 480, ember, 'bg-ember', 1, 2)}`;
    return scene('#140c08', '#0a0604', sil, live);
  },
  b5() { // Врата Бездны — арка с пульсирующей пустотой, обсидиановая земля, обелиски, осколки
    const far = '#0b1119', mid = '#080d15', near = '#04070c', rune = '#7d9cc9';
    let farL = glow(450, 215, 175, '#7d9cc9', 0.12, true)
      + ridge(294, 52, far, 0.88, true, 12);
    farL += `<g>
      <path fill="${far}" d="M310 345 L310 155 Q450 48 590 155 L590 345 L542 345 L542 168 Q450 96 358 168 L358 345 Z"/>
      <path fill="${rune}" opacity="0.12" d="M356 345 L356 172 Q450 102 544 172 L544 345 Z"/>
      <rect class="dg-void" x="446" y="164" width="8" height="181" fill="${rune}" opacity="0.45"/>
      <circle class="dg-void" cx="450" cy="134" r="6" fill="${rune}" opacity="0.55"/>
      <path class="bg-flicker" d="M368 186 L430 232 M532 186 L470 232 M450 176 L450 222" stroke="${rune}" stroke-width="1" opacity="0.28" fill="none" style="animation-duration:5s"/>
    </g>`;
    const midMist = fog(450, 302, 430, 44, '#1b2b3d', 0.15);
    let midL = groundBand(308, mid, '#0c1320', 12);
    for (let i = 0; i < 8; i++) {
      const x = R(20, 860), sh = R(55, 130);
      midL += `<path fill="#060a12" opacity="0.95" d="M${x.toFixed(0)} 348 l${(sh * 0.28).toFixed(0)} ${(-sh).toFixed(0)} l${(sh * 0.7).toFixed(0)} ${(sh * 0.14).toFixed(0)} l${(-sh * 0.22).toFixed(0)} ${sh.toFixed(0)} Z"/>`;
    }
    for (let i = 0; i < 4; i++) {
      const x = i < 2 ? R(65, 270) : R(610, 815);
      midL += menhir(x, R(334, 366), R(20, 30), R(68, 115), '#060a12', rune, R(-6, 6));
    }
    for (let i = 0; i < 4; i++) {
      const x = R(120, 780), y = R(140, 260), w = R(14, 24);
      midL += `<g class="bg-float" style="animation-delay:${(-R(0, 6)).toFixed(1)}s;animation-duration:${R(6, 10).toFixed(1)}s">
        <path fill="${mid}" opacity="0.9" d="M${x.toFixed(0)} ${y.toFixed(0)} l${(w * 0.4).toFixed(0)} ${(-w * 0.5).toFixed(0)} l${w.toFixed(0)} ${(w * 0.2).toFixed(0)} l${(-w * 0.3).toFixed(0)} ${w.toFixed(0)} Z"/>
      </g>`;
    }
    let nearL = '';
    for (let i = 0; i < 4; i++) {
      nearL += `<rect class="dg-void" x="${R(60, 840).toFixed(0)}" y="${R(358, 450).toFixed(0)}" width="3" height="8" fill="${rune}" opacity="0.55"/>`;
    }
    nearL += `<path fill="#03050a" d="M-20 522 L-20 420 L46 346 L102 426 L108 522 Z"/>`;
    nearL += `<path fill="#03050a" d="M920 522 L920 412 L854 342 L804 424 L800 522 Z"/>`;
    const sil = `
      ${pxLayer('a', farL)}
      ${midMist}
      ${pxLayer('b', midL)}
      ${pxLayer('c', nearL)}`;
    const live = `
      ${fog(450, 344, 390, 54, '#22364a', 0.14)}
      ${fireflies(10, 50, 850, 150, 410, '#c4dcff', rune)}`;
    return scene('#0a101c', '#05080f', sil, live);
  },
  a() { // Бездна — процедурная SVG-сцена уровня Собора (b3): точная кристаллическая геометрия алого разлома с мягким оптическим размытием, готические монолиты Затмений, чистые натянутые цепи с перспективным затуханием, слоистые скалы и обсидиановый утёс
    const regDef = (id, xml) => { if (!softDefs.has(id)) softDefs.set(id, xml); return id; };
    const f1 = (v) => v.toFixed(1);

    const hash = (n) => {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    const fbm = (x, s) =>
      Math.sin(x * 1.5 + s) * 0.46
      + Math.sin(x * 3.7 + s * 2.13) * 0.28
      + Math.cos(x * 8.3 + s * 0.71) * 0.16
      + Math.sin(x * 15.9 + s * 3.19) * 0.10;

    // === СТАТИЧЕСКИЕ ОПТИЧЕСКИЕ ФИЛЬТРЫ (ТОЛЬКО для мягкого ореола и блика ПОЗАДИ разлома; сам разлом — 100% бритвенно-чёткий!) ===
    const blurBloom = regDef('ab_blur_b', `<filter id="ab_blur_b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6.5"/></filter>`);
    const blurFlare = regDef('ab_blur_f', `<filter id="ab_blur_f" x="-15%" y="-100%" width="130%" height="300%"><feGaussianBlur stdDeviation="2.2"/></filter>`);

    // === МАСТЕР-ПАЛИТРА БЕЗДНЫ: сдержанный благородный багрец + холодный сланцевый контраст ===
    const skyG = regDef('ab_sky_g', `<linearGradient id="ab_sky_g" x1="0.12" y1="0" x2="0.88" y2="1">`
      + `<stop offset="0" stop-color="#17060c"/><stop offset="0.32" stop-color="#0f050a"/>`
      + `<stop offset="0.68" stop-color="#080408"/><stop offset="1" stop-color="#030307"/></linearGradient>`);
    const coolVignette = regDef('ab_cool_g', `<radialGradient id="ab_cool_g" cx="86%" cy="78%" r="62%">`
      + `<stop offset="0" stop-color="#1c2436" stop-opacity="0.40"/><stop offset="0.48" stop-color="#101524" stop-opacity="0.20"/>`
      + `<stop offset="1" stop-color="#040408" stop-opacity="0"/></radialGradient>`);
    const coreGlow = regDef('ab_core_g', `<radialGradient id="ab_core_g" cx="50%" cy="50%" r="50%">`
      + `<stop offset="0" stop-color="#ffe6dc" stop-opacity="0.62"/><stop offset="0.18" stop-color="#e06262" stop-opacity="0.38"/>`
      + `<stop offset="0.46" stop-color="#8c1622" stop-opacity="0.18"/><stop offset="0.78" stop-color="#3a060d" stop-opacity="0.06"/>`
      + `<stop offset="1" stop-color="#120206" stop-opacity="0"/></radialGradient>`);
    const armHaloG = regDef('ab_arm_halo', `<radialGradient id="ab_arm_halo" cx="50%" cy="50%" r="50%">`
      + `<stop offset="0" stop-color="#c4242e" stop-opacity="0.30"/><stop offset="0.48" stop-color="#6c101a" stop-opacity="0.12"/>`
      + `<stop offset="1" stop-color="#140206" stop-opacity="0"/></radialGradient>`);
    const redMist = regDef('ab_rmist_g', `<radialGradient id="ab_rmist_g" cx="50%" cy="50%" r="50%">`
      + `<stop offset="0" stop-color="#8c1620" stop-opacity="0.36"/><stop offset="0.46" stop-color="#420811" stop-opacity="0.16"/>`
      + `<stop offset="1" stop-color="#080206" stop-opacity="0"/></radialGradient>`);
    const colBackGlow = regDef('ab_cback_g', `<radialGradient id="ab_cback_g" cx="50%" cy="46%" r="50%">`
      + `<stop offset="0" stop-color="#a81d26" stop-opacity="0.44"/><stop offset="0.40" stop-color="#5a0c16" stop-opacity="0.24"/>`
      + `<stop offset="0.74" stop-color="#22050c" stop-opacity="0.08"/><stop offset="1" stop-color="#060205" stop-opacity="0"/></radialGradient>`);
    const slateMist = regDef('ab_smist_g', `<radialGradient id="ab_smist_g" cx="50%" cy="50%" r="50%">`
      + `<stop offset="0" stop-color="#2a354a" stop-opacity="0.32"/><stop offset="0.52" stop-color="#151b2a" stop-opacity="0.15"/>`
      + `<stop offset="1" stop-color="#040509" stop-opacity="0"/></radialGradient>`);
    const flareHG = regDef('ab_flare_h', `<linearGradient id="ab_flare_h" x1="0" y1="0" x2="1" y2="0">`
      + `<stop offset="0" stop-color="#c8383c" stop-opacity="0"/><stop offset="0.20" stop-color="#e05c58" stop-opacity="0.14"/>`
      + `<stop offset="0.42" stop-color="#ffbfb4" stop-opacity="0.46"/><stop offset="0.50" stop-color="#fff2ec" stop-opacity="0.76"/>`
      + `<stop offset="0.58" stop-color="#ffbfb4" stop-opacity="0.46"/><stop offset="0.80" stop-color="#e05c58" stop-opacity="0.14"/>`
      + `<stop offset="1" stop-color="#c8383c" stop-opacity="0"/></linearGradient>`);
    const riftRadG = regDef('ab_riftrad_g', `<radialGradient id="ab_riftrad_g" gradientUnits="userSpaceOnUse" cx="298" cy="186" r="340">`
      + `<stop offset="0" stop-color="#fff8f5" stop-opacity="0.98"/><stop offset="0.34" stop-color="#ffb2a8" stop-opacity="0.94"/>`
      + `<stop offset="0.68" stop-color="#e0666a" stop-opacity="0.88"/><stop offset="1" stop-color="#9e2a34" stop-opacity="0.72"/></radialGradient>`);
    const beamV = regDef('ab_beam_v', `<linearGradient id="ab_beam_v" x1="0.64" y1="0" x2="0.34" y2="1">`
      + `<stop offset="0" stop-color="#c44446" stop-opacity="0.76"/><stop offset="0.34" stop-color="#ffeae2" stop-opacity="0.92"/>`
      + `<stop offset="0.52" stop-color="#e4746e" stop-opacity="0.84"/><stop offset="0.78" stop-color="#881a22" stop-opacity="0.40"/>`
      + `<stop offset="1" stop-color="#220509" stop-opacity="0"/></linearGradient>`);
    const coreH = regDef('ab_core_h', `<linearGradient id="ab_core_h" x1="0" y1="0" x2="1" y2="0.28">`
      + `<stop offset="0" stop-color="#ffe4dc" stop-opacity="0"/><stop offset="0.22" stop-color="#ffe6de" stop-opacity="0.62"/>`
      + `<stop offset="0.48" stop-color="#fff4ee" stop-opacity="0.88"/><stop offset="0.74" stop-color="#f2b2a8" stop-opacity="0.56"/>`
      + `<stop offset="1" stop-color="#d45c58" stop-opacity="0"/></linearGradient>`);
    const coreV = regDef('ab_core_v', `<linearGradient id="ab_core_v" x1="0.62" y1="0" x2="0.36" y2="1">`
      + `<stop offset="0" stop-color="#ffe4dc" stop-opacity="0"/><stop offset="0.24" stop-color="#ffe6de" stop-opacity="0.64"/>`
      + `<stop offset="0.48" stop-color="#fff4ee" stop-opacity="0.88"/><stop offset="0.76" stop-color="#f2b2a8" stop-opacity="0.54"/>`
      + `<stop offset="1" stop-color="#d45c58" stop-opacity="0"/></linearGradient>`);
    const eclGlow = regDef('ab_ecl_g', `<radialGradient id="ab_ecl_g" cx="50%" cy="50%" r="50%">`
      + `<stop offset="0" stop-color="#e83e1c" stop-opacity="0.74"/><stop offset="0.28" stop-color="#a81616" stop-opacity="0.38"/>`
      + `<stop offset="0.62" stop-color="#48060a" stop-opacity="0.12"/><stop offset="1" stop-color="#090204" stop-opacity="0"/></radialGradient>`);
    const eclOrbG = regDef('ab_ecl_orb', `<radialGradient id="ab_ecl_orb" cx="48%" cy="30%" r="66%">`
      + `<stop offset="0" stop-color="#2c0c10"/><stop offset="0.40" stop-color="#0f0408"/>`
      + `<stop offset="0.82" stop-color="#050204"/><stop offset="1" stop-color="#22080c"/></radialGradient>`);
    const fisGlow = regDef('ab_fis_g', `<radialGradient id="ab_fis_g" cx="50%" cy="50%" r="50%">`
      + `<stop offset="0" stop-color="#ff8c3c" stop-opacity="0.78"/><stop offset="0.28" stop-color="#cc2816" stop-opacity="0.42"/>`
      + `<stop offset="0.64" stop-color="#4e070c" stop-opacity="0.14"/><stop offset="1" stop-color="#080203" stop-opacity="0"/></radialGradient>`);
    const spireBodyG = regDef('ab_spbody_g', `<linearGradient id="ab_spbody_g" x1="0" y1="0" x2="1" y2="0.6">`
      + `<stop offset="0" stop-color="#1d0b12"/><stop offset="0.28" stop-color="#0f080e"/>`
      + `<stop offset="0.68" stop-color="#090a12"/><stop offset="1" stop-color="#05060b"/></linearGradient>`);
    const spireRimL = regDef('ab_sprim_l', `<linearGradient id="ab_sprim_l" x1="0" y1="0" x2="1" y2="0.2">`
      + `<stop offset="0" stop-color="#2c1018"/><stop offset="0.55" stop-color="#170910"/><stop offset="1" stop-color="#0a050a"/></linearGradient>`);
    const spireRimR = regDef('ab_sprim_r', `<linearGradient id="ab_sprim_r" x1="1" y1="0" x2="0" y2="0.2">`
      + `<stop offset="0" stop-color="#1c2334"/><stop offset="0.55" stop-color="#101420"/><stop offset="1" stop-color="#07080f"/></linearGradient>`);
    const cliffL = regDef('ab_cliffl_g', `<linearGradient id="ab_cliffl_g" x1="0" y1="0" x2="0.85" y2="1">`
      + `<stop offset="0" stop-color="#201824"/><stop offset="0.36" stop-color="#110e17"/>`
      + `<stop offset="0.76" stop-color="#07070d"/><stop offset="1" stop-color="#030306"/></linearGradient>`);
    const cliffR = regDef('ab_cliffr_g', `<linearGradient id="ab_cliffr_g" x1="1" y1="0" x2="0.1" y2="1">`
      + `<stop offset="0" stop-color="#1c2333"/><stop offset="0.38" stop-color="#0f131f"/>`
      + `<stop offset="0.78" stop-color="#06080f"/><stop offset="1" stop-color="#020306"/></linearGradient>`);
    const altarTopG = regDef('ab_altop_g', `<linearGradient id="ab_altop_g" x1="0" y1="0" x2="1" y2="0.35">`
      + `<stop offset="0" stop-color="#2b131a"/><stop offset="0.34" stop-color="#1b1521"/>`
      + `<stop offset="0.72" stop-color="#131825"/><stop offset="1" stop-color="#0b0e17"/></linearGradient>`);
    const altarBodyG = regDef('ab_albody_g', `<linearGradient id="ab_albody_g" x1="0" y1="0" x2="0.5" y2="1">`
      + `<stop offset="0" stop-color="#150f18"/><stop offset="0.42" stop-color="#0c0e17"/>`
      + `<stop offset="1" stop-color="#030307"/></linearGradient>`);
    const topVeil = regDef('ab_top_veil', `<linearGradient id="ab_top_veil" x1="0" y1="0" x2="0" y2="1">`
      + `<stop offset="0" stop-color="#030205" stop-opacity="0.58"/><stop offset="0.55" stop-color="#060307" stop-opacity="0.16"/>`
      + `<stop offset="1" stop-color="#060307" stop-opacity="0"/></linearGradient>`);

    // ---- Хелпер 1: Асимметричный ступенчато-сколотый луч разлома (независимые рваные интервалы для верхнего и нижнего края — никакой симметрии!) ----
    const fracturedRift = (x0, y0, x1, y1, cx, cy, maxW, steps, seed, taperEnd = 0.04) => {
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const top = [], bot = [];
      let curT = 1.0, curB = 1.0;
      let nextT = 2, nextB = 4;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = x0 + dx * t, py = y0 + dy * t;
        const dC = Math.hypot(px - cx, py - cy) / 235;
        const endFade = Math.min(1, t * 10 + 0.12, (1 - t) * 4.8 + taperEnd);
        const env = (Math.exp(-dC * dC * 1.12) * 0.72 + 0.34 * (1 - Math.abs(t - 0.44) * 0.85)) * endFade;
        // Независимые рваные ступеньки разной длины для каждого края (верх меняется через 2–7 шагов, низ — через 3–8)
        if (i >= nextT) {
          const r1 = hash(i * 13.7 + seed * 1.3);
          const spike = hash(i * 29.1 + seed) > 0.86 ? 0.38 : 0;
          curT = r1 > 0.76 ? (1.24 + spike) : (r1 < 0.26 ? 0.48 : 0.74 + r1 * 0.42);
          nextT = i + 2 + Math.floor(hash(i * 7.3 + seed) * 6);
        }
        if (i >= nextB) {
          const r2 = hash(i * 19.3 + seed * 2.1 + 5.7);
          const spike = hash(i * 33.7 + seed + 3) > 0.86 ? 0.36 : 0;
          curB = r2 > 0.76 ? (1.22 + spike) : (r2 < 0.26 ? 0.50 : 0.72 + r2 * 0.44);
          nextB = i + 3 + Math.floor(hash(i * 9.7 + seed + 11) * 6);
        }
        // Лёгкий асимметричный сдвиг центральной оси (чтобы луч слегка «дышал» и не был идеально прямой линейкой)
        const drift = (fbm(t * 7.5, seed + 2.3) * 2.8) * Math.min(1, dC * 1.6);
        const microT = (hash(i * 31.7 + seed) - 0.5) * 0.16;
        const microB = (hash(i * 37.3 + seed + 9) - 0.5) * 0.16;
        const w1 = Math.max(0.35, maxW * env * Math.max(0.28, curT + microT));
        const w2 = Math.max(0.35, maxW * env * Math.max(0.28, curB + microB));
        top.push(`${f1(px + nx * (w1 + drift))} ${f1(py + ny * (w1 + drift))}`);
        bot.push(`${f1(px - nx * (w2 - drift))} ${f1(py - ny * (w2 - drift))}`);
      }
      return `M${top[0]} L${top.slice(1).join(' L')} L${bot.reverse().join(' L')} Z`;
    };

    // ---- Хелпер 1б: Нерегулярная кластерная паутина тонких трещин, нитей и сколов ВНУТРИ разлома (без равномерной «лесенки»!) ----
    const riftInternalLattice = (x0, y0, x1, y1, cx, cy, halfW, count, seed) => {
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const nx = -uy, ny = ux;
      let hairline = '', mid = '', dark = '';
      // Неравномерные кластеры вдоль луча: то пустота, то сгусток из 2–3 перекрещённых нитей
      let t = 0.04 + hash(seed * 3.1) * 0.05;
      let idx = 0;
      while (t < 0.96 && idx < count) {
        idx++;
        const h1 = hash(idx * 17.3 + seed);
        const h2 = hash(idx * 29.7 + seed + 4.3);
        const h3 = hash(idx * 43.1 + seed + 9.1);
        const px = x0 + dx * t, py = y0 + dy * t;
        const dC = Math.hypot(px - cx, py - cy);
        if (dC > 42) {
          // Случайный угол наклона (от почти перпендикулярного до острого диагонального)
          const slant = (h1 - 0.45) * 44;
          // Часть линий пересекает весь луч, часть — только от одного края к середине (ломает регулярность!)
          const topReach = h3 > 0.25 ? halfW * 1.45 : halfW * (0.1 + h2 * 0.5);
          const botReach = h3 < 0.78 ? halfW * 1.45 : halfW * (0.1 + h1 * 0.5);
          const aX = px + nx * topReach - ux * slant * 0.55;
          const aY = py + ny * topReach - uy * slant * 0.55;
          const bX = px - nx * botReach + ux * slant * 0.45;
          const bY = py - ny * botReach + uy * slant * 0.45;
          // Лёгкий излом посередине для органичной трещины/нити
          const kX = (aX + bX) * 0.5 + ux * ((h2 - 0.5) * 9);
          const kY = (aY + bY) * 0.5 + uy * ((h2 - 0.5) * 9);
          const seg = `M${f1(aX)} ${f1(aY)} L${f1(kX)} ${f1(kY)} L${f1(bX)} ${f1(bY)} `;
          if (h2 > 0.78) dark += seg;
          else if (h2 > 0.42) mid += seg;
          else hairline += seg;

          // Редкая косая перекрёстная нить, связывающая соседний участок луча
          if (h1 > 0.72) {
            const span = (12 + h3 * 28) * (h2 > 0.5 ? 1 : -1);
            const cX = px + ux * span + nx * (halfW * (h2 > 0.5 ? 1.35 : -1.35));
            const cY = py + uy * span + ny * (halfW * (h2 > 0.5 ? 1.35 : -1.35));
            hairline += `M${f1(kX)} ${f1(kY)} L${f1(cX)} ${f1(cY)} `;
          }
        }
        // Неравномерный шаг: либо плотный кластер (0.012–0.025), либо длинный разрыв (0.045–0.095)
        t += (h3 > 0.58) ? (0.011 + h1 * 0.016) : (0.038 + h2 * 0.058);
      }
      return `<path fill="none" stroke="#5a1822" stroke-width="0.55" opacity="0.52" d="${hairline}"/>`
        + `<path fill="none" stroke="#360c14" stroke-width="0.95" opacity="0.64" d="${mid}"/>`
        + `<path fill="none" stroke="#1e060c" stroke-width="1.45" opacity="0.72" d="${dark}"/>`;
    };

    // ---- Хелпер 2: Мягкий веретенообразный оптический анаморфный блик (сужается к 0 на концах, НЕ прямоугольник!) ----
    const spindleFlare = (cx, cy, halfLen, halfH) =>
      `M${f1(cx - halfLen)} ${f1(cy)} Q${f1(cx - halfLen * 0.25)} ${f1(cy - halfH)} ${f1(cx)} ${f1(cy - halfH)} `
      + `Q${f1(cx + halfLen * 0.25)} ${f1(cy - halfH)} ${f1(cx + halfLen)} ${f1(cy)} `
      + `Q${f1(cx + halfLen * 0.25)} ${f1(cy + halfH)} ${f1(cx)} ${f1(cy + halfH)} `
      + `Q${f1(cx - halfLen * 0.25)} ${f1(cy + halfH)} ${f1(cx - halfLen)} ${f1(cy)} Z`;

    // ---- Хелпер 4: Бритвенное Алое Затмение с дымным ореолом и текстурированной тёмной сферой ----
    const scarletEclipse = (cx, cy, r) => {
      const smokeHalo = `<ellipse cx="${f1(cx - r * 0.22)}" cy="${f1(cy - r * 0.72)}" rx="${f1(r * 1.45)}" ry="${f1(r * 1.85)}" fill="url(#${eclGlow})" opacity="0.34"/>`
        + `<ellipse cx="${f1(cx + r * 0.30)}" cy="${f1(cy - r * 0.36)}" rx="${f1(r * 1.25)}" ry="${f1(r * 1.55)}" fill="url(#${eclGlow})" opacity="0.28"/>`;
      const cracks = `<g fill="none" stroke="#56141a" stroke-width="${f1(Math.max(0.42, r * 0.03))}" opacity="0.56">`
        + `<path d="M${f1(cx - r * 0.54)} ${f1(cy + r * 0.14)} Q${f1(cx - r * 0.12)} ${f1(cy - r * 0.06)} ${f1(cx + r * 0.40)} ${f1(cy + r * 0.22)}"/>`
        + `<path d="M${f1(cx - r * 0.16)} ${f1(cy - r * 0.42)} Q${f1(cx + r * 0.05)} ${f1(cy + r * 0.04)} ${f1(cx - r * 0.20)} ${f1(cy + r * 0.54)}"/>`
        + `</g>`;
      return `<g>
        <circle cx="${cx}" cy="${cy}" r="${f1(r * 4.0)}" fill="url(#${eclGlow})"/>
        ${smokeHalo}
        <circle cx="${cx}" cy="${f1(cy - r * 0.052)}" r="${f1(r * 1.10)}" fill="#cc1e14" opacity="0.90"/>
        <circle cx="${cx}" cy="${f1(cy - r * 0.085)}" r="${f1(r * 1.035)}" fill="#f25c28"/>
        <circle cx="${cx}" cy="${f1(cy - r * 0.112)}" r="${f1(r * 0.99)}" fill="#ffeed6"/>
        <circle cx="${cx}" cy="${f1(cy + r * 0.028)}" r="${f1(r * 0.968)}" fill="url(#${eclOrbG})"/>
        ${cracks}
        <circle cx="${cx}" cy="${f1(cy + r * 0.028)}" r="${f1(r * 0.968)}" fill="none" stroke="#801614" stroke-width="${f1(Math.max(0.5, r * 0.038))}" opacity="0.65"/>
      </g>`;
    };

    // ---- Хелпер 5: Готический обсидиановый монолит-колонна (строгая архитектура уровня b3: каннелюры, контрфорсы, стрельчатая ниша, разрушенная корона и глубокая огненная расселина) ----
    const gothicMonolith = (cx, baseY, topY, halfW, sc = 1) => {
      const h = baseY - topY;
      const wTop = halfW * 0.62;
      const wMid = halfW * 0.84;
      const wBot = halfW * 1.24;
      const y1 = topY + h * 0.22;
      const y2 = topY + h * 0.56;
      const y3 = topY + h * 0.82;
      // Чёткий архитектурный силуэт с двумя ярусами готических контрфорсов и острыми башенками-пинаклями сверху
      const bodyD = `
        M${f1(cx - wBot)} ${baseY}
        L${f1(cx - wBot * 0.88)} ${f1(y3)} L${f1(cx - wMid * 1.14)} ${f1(y3 - 8 * sc)}
        L${f1(cx - wMid * 1.04)} ${f1(y2)} L${f1(cx - wMid * 1.18)} ${f1(y2 - 10 * sc)}
        L${f1(cx - wTop * 1.16)} ${f1(y1)} L${f1(cx - wTop * 1.32)} ${f1(y1 - 12 * sc)}
        L${f1(cx - wTop * 1.05)} ${f1(topY + 14 * sc)}
        L${f1(cx - wTop * 1.28)} ${f1(topY - 6 * sc)} L${f1(cx - wTop * 0.72)} ${f1(topY + 10 * sc)}
        L${f1(cx - wTop * 0.52)} ${f1(topY - 14 * sc)} L${f1(cx - wTop * 0.22)} ${f1(topY + 6 * sc)}
        L${f1(cx)} ${f1(topY - 4 * sc)}
        L${f1(cx + wTop * 0.24)} ${f1(topY + 6 * sc)} L${f1(cx + wTop * 0.56)} ${f1(topY - 15 * sc)}
        L${f1(cx + wTop * 0.76)} ${f1(topY + 10 * sc)} L${f1(cx + wTop * 1.30)} ${f1(topY - 4 * sc)}
        L${f1(cx + wTop * 1.06)} ${f1(topY + 16 * sc)}
        L${f1(cx + wTop * 1.32)} ${f1(y1 - 10 * sc)} L${f1(cx + wTop * 1.14)} ${f1(y1)}
        L${f1(cx + wMid * 1.18)} ${f1(y2 - 8 * sc)} L${f1(cx + wMid * 1.04)} ${f1(y2)}
        L${f1(cx + wMid * 1.14)} ${f1(y3 - 6 * sc)} L${f1(cx + wBot * 0.88)} ${f1(y3)}
        L${f1(cx + wBot)} ${baseY} Z`;

      // Левая освещённая плоскость контрфорса (тёплый багрец от разлома)
      const leftFace = `M${f1(cx - wBot * 0.92)} ${baseY} L${f1(cx - wMid * 1.02)} ${f1(y2)} L${f1(cx - wTop * 1.04)} ${f1(topY + 14 * sc)} L${f1(cx - wTop * 0.42)} ${f1(topY + 14 * sc)} L${f1(cx - wMid * 0.44)} ${f1(y2)} L${f1(cx - wBot * 0.44)} ${baseY} Z`;
      // Правая теневая плоскость контрфорса (холодный сланец)
      const rightFace = `M${f1(cx + wBot * 0.44)} ${baseY} L${f1(cx + wMid * 0.44)} ${f1(y2)} L${f1(cx + wTop * 0.42)} ${f1(topY + 16 * sc)} L${f1(cx + wTop * 1.06)} ${f1(topY + 16 * sc)} L${f1(cx + wMid * 1.04)} ${f1(y2)} L${f1(cx + wBot * 0.92)} ${baseY} Z`;
      // Центральная заглублённая стрельчатая готическая ниша
      const nicheTop = topY + h * 0.16;
      const nicheBot = topY + h * 0.68;
      const nw = wMid * 0.38;
      const nicheD = `M${f1(cx - nw)} ${f1(nicheBot)} L${f1(cx - nw)} ${f1(nicheTop + 26 * sc)} Q${f1(cx - nw * 0.9)} ${f1(nicheTop + 6 * sc)} ${f1(cx)} ${f1(nicheTop)} Q${f1(cx + nw * 0.9)} ${f1(nicheTop + 6 * sc)} ${f1(cx + nw)} ${f1(nicheTop + 26 * sc)} L${f1(cx + nw)} ${f1(nicheBot)} Z`;

      // Вертикальные архитектурные каннелюры и карнизы (чистые строгие линии внутри камня)
      const ribs = `<g fill="none" stroke="#040206" stroke-width="${f1(1.1 * sc)}" opacity="0.82">`
        + `<path d="M${f1(cx - wTop * 0.68)} ${f1(topY + 18 * sc)} L${f1(cx - wMid * 0.72)} ${f1(y2)} L${f1(cx - wBot * 0.66)} ${baseY}"/>`
        + `<path d="M${f1(cx + wTop * 0.68)} ${f1(topY + 18 * sc)} L${f1(cx + wMid * 0.72)} ${f1(y2)} L${f1(cx + wBot * 0.66)} ${baseY}"/>`
        + `<path d="M${f1(cx - wTop * 1.14)} ${f1(y1)} L${f1(cx + wTop * 1.14)} ${f1(y1)} M${f1(cx - wMid * 1.04)} ${f1(y2)} L${f1(cx + wMid * 1.04)} ${f1(y2)}"/>`
        + `</g>`;

      // Тонкий контровой рефлекс строго по каменным рёбрам (левый край — багрец, правый — холодный сланец)
      const stoneRims = `<path fill="none" stroke="#a6282a" stroke-width="${f1(0.95 * sc)}" opacity="0.58" stroke-linecap="round" d="M${f1(cx - wTop * 1.28)} ${f1(topY - 6 * sc)} L${f1(cx - wTop * 1.05)} ${f1(topY + 14 * sc)} L${f1(cx - wTop * 1.32)} ${f1(y1 - 12 * sc)} L${f1(cx - wTop * 1.16)} ${f1(y1)} L${f1(cx - wMid * 1.18)} ${f1(y2 - 10 * sc)}"/>`
        + `<path fill="none" stroke="#36435e" stroke-width="${f1(0.85 * sc)}" opacity="0.46" stroke-linecap="round" d="M${f1(cx + wTop * 1.30)} ${f1(topY - 4 * sc)} L${f1(cx + wTop * 1.06)} ${f1(topY + 16 * sc)} L${f1(cx + wTop * 1.32)} ${f1(y1 - 10 * sc)} L${f1(cx + wTop * 1.14)} ${f1(y1)}"/>`;

      // Глубокая вертикальная огненная расселина внутри стрельчатой ниши (мягкий свет, без мультяшных «зигзагов»)
      const fcY = nicheTop + (nicheBot - nicheTop) * 0.44;
      const fH = (nicheBot - nicheTop) * 0.34;
      const fissure = `
        <ellipse cx="${f1(cx)}" cy="${f1(fcY)}" rx="${f1(38 * sc)}" ry="${f1(54 * sc)}" fill="url(#${fisGlow})" opacity="0.72"/>
        <path fill="#e03618" opacity="0.92" d="M${f1(cx)} ${f1(fcY - fH)} L${f1(cx + 3.2 * sc)} ${f1(fcY - fH * 0.2)} L${f1(cx + 4.4 * sc)} ${f1(fcY)} L${f1(cx + 2.6 * sc)} ${f1(fcY + fH * 0.25)} L${f1(cx)} ${f1(fcY + fH)} L${f1(cx - 2.6 * sc)} ${f1(fcY + fH * 0.25)} L${f1(cx - 4.4 * sc)} ${f1(fcY)} L${f1(cx - 3.2 * sc)} ${f1(fcY - fH * 0.2)} Z"/>
        <path fill="#ff9644" opacity="0.94" d="M${f1(cx)} ${f1(fcY - fH * 0.78)} L${f1(cx + 2.0 * sc)} ${f1(fcY)} L${f1(cx)} ${f1(fcY + fH * 0.78)} L${f1(cx - 2.0 * sc)} ${f1(fcY)} Z"/>
        <path fill="#fff0d4" opacity="0.92" d="M${f1(cx)} ${f1(fcY - fH * 0.46)} L${f1(cx + 1.0 * sc)} ${f1(fcY)} L${f1(cx)} ${f1(fcY + fH * 0.46)} L${f1(cx - 1.0 * sc)} ${f1(fcY)} Z"/>`;

      return `<g>
        <path fill="url(#${spireBodyG})" d="${bodyD}"/>
        <path fill="url(#${spireRimL})" opacity="0.82" d="${leftFace}"/>
        <path fill="url(#${spireRimR})" opacity="0.74" d="${rightFace}"/>
        <path fill="#050308" opacity="0.92" d="${nicheD}"/>
        <path fill="none" stroke="#26121c" stroke-width="${f1(0.9 * sc)}" opacity="0.65" d="${nicheD}"/>
        ${ribs}
        ${stoneRims}
        ${fissure}
      </g>`;
    };

    // ---- Хелпер 6: Чистые провисающие цепи (строго от края к краю, без обрывов в воздухе!) ----
    const chain = (x0, y0, x1, y1, sag, w = 1.0, op = 0.78, col = '#060308', rim = false) => {
      const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5 + sag;
      const d = `M${f1(x0)} ${f1(y0)} Q${f1(mx)} ${f1(my)} ${f1(x1)} ${f1(y1)}`;
      let s = `<path fill="none" stroke="${col}" stroke-width="${w}" opacity="${op}" stroke-linecap="round" d="${d}"/>`;
      if (rim) {
        const rd = `M${f1(x0)} ${f1(y0 - 0.5)} Q${f1(mx)} ${f1(my - 0.5)} ${f1(x1)} ${f1(y1 - 0.5)}`;
        s += `<path fill="none" stroke="#8a2226" stroke-width="${f1(Math.max(0.35, w * 0.38))}" opacity="${f1(op * 0.36)}" d="${rd}"/>`;
      }
      return s;
    };

    // =========================================================================
    // 1. ДАЛЬНИЙ ПЛАН (GPU-слой 'a', статичный -> фильтры кэшируются 1 раз!):
    //    небо Бездны, мягкий сдержанный оптический разлом и анаморфный отблеск
    // =========================================================================
    // Точное математическое пересечение двух осей разлома (-42,74)->(710,314) и (404,-34)->(168,540)
    const h0x = -42, h0y = 74, h1x = 710, h1y = 314;
    const v0x = 404, v0y = -34, v1x = 168, v1y = 540;
    const den = (h0x - h1x) * (v0y - v1y) - (h0y - h1y) * (v0x - v1x);
    const rx = ((h0x * h1y - h0y * h1x) * (v0x - v1x) - (h0x - h1x) * (v0x * v1y - v0y * v1x)) / den;
    const ry = ((h0x * h1y - h0y * h1x) * (v0y - v1y) - (h0y - h1y) * (v0x * v1y - v0y * v1x)) / den;
    const angH = Math.atan2(h1y - h0y, h1x - h0x) * 180 / Math.PI;
    const angV = Math.atan2(v1y - v0y, v1x - v0x) * 180 / Math.PI;
    let backSky = `<rect x="-35" y="-25" width="970" height="570" fill="url(#${skyG})"/>`
      + `<rect x="-35" y="-25" width="970" height="570" fill="url(#${coolVignette})"/>`;

    // Объёмная багровая и сланцевая облачность + мягкое зарево позади обоих монолитов
    backSky += `<ellipse cx="242" cy="162" rx="340" ry="155" fill="url(#${redMist})" opacity="0.82"/>`
      + `<ellipse cx="614" cy="246" rx="168" ry="185" fill="url(#${colBackGlow})"/>`
      + `<ellipse cx="284" cy="382" rx="88" ry="96" fill="url(#${colBackGlow})" opacity="0.62"/>`
      + `<ellipse cx="795" cy="112" rx="250" ry="125" fill="url(#${slateMist})" opacity="0.80"/>`
      + `<ellipse cx="140" cy="390" rx="320" ry="140" fill="url(#${slateMist})" opacity="0.68"/>`
      + `<ellipse cx="455" cy="428" rx="390" ry="135" fill="url(#${redMist})" opacity="0.52"/>`;

    // Плавные диагональные слои дыма в глубине неба
    backSky += `<g opacity="0.28" fill="#070308">`
      + `<path d="M-35 124 Q170 72 365 108 T935 162 L935 216 Q645 162 375 150 T-35 184 Z"/>`
      + `<path d="M-35 252 Q225 210 475 256 T935 240 L935 308 Q615 294 340 284 T-35 320 Z"/>`
      + `</g>`;

    // Далёкий хребет пропасти в дымке
    backSky += `<path fill="#0b070f" opacity="0.74" d="M-30 525 L-30 348 L22 322 L68 344 L118 306 L174 336 L226 322 L274 350 L338 316 L398 352 L468 334 L526 304 L588 332 L666 296 L738 324 L804 284 L872 314 L935 286 L935 525 Z"/>`;

    // --- РАЗЛОМ РЕАЛЬНОСТИ (асимметричная база с референса, слегка адаптированная под арену + мягкий оптический ореол позади) ---
    const riftOuterD = "M390.0 -33.6 L397.6 -34.5 L395.2 -25.8 L392.2 -27.4 Z M386.9 -28.1 L388.4 -28.9 L392.1 -18.1 L388.9 -11.3 L391.3 -2.4 L388.9 -3.9 L385.2 -20.4 L385.3 -26.5 Z M381.3 -16.6 L382.9 -17.4 L386.6 -5.4 L386.6 -2.5 L382.7 -1.8 L383.6 14.9 L365.9 -3.1 L369.1 -8.8 L375.1 -10.1 L377.4 -8.6 Z M355.8 12.6 L358.0 11.9 L361.0 14.9 L366.3 23.9 L376.0 33.7 L373.7 41.3 L369.7 42.1 L368.1 44.4 L363.3 42.9 L348.5 33.0 L348.6 30.7 L353.2 27.6 L353.3 20.0 Z M351.5 40.8 L353.8 39.9 L367.4 49.1 L367.5 53.0 L365.9 53.0 L365.2 56.2 L360.4 57.9 L360.5 62.7 L358.0 62.8 L354.0 59.7 L350.0 59.9 L351.5 56.6 L342.9 52.1 L346.9 44.0 Z M24.0 52.2 L27.0 51.5 L35.7 56.2 L37.6 70.0 L22.9 63.7 Z M41.6 60.0 L43.1 59.3 L49.0 63.1 L49.9 60.3 L52.1 60.3 L60.6 65.7 L62.1 68.6 L66.1 68.7 L75.8 74.1 L76.7 77.8 L75.3 82.8 L77.5 77.1 L79.2 77.1 L99.9 87.1 L102.3 90.1 L106.4 107.6 L97.0 103.7 L84.7 95.3 L74.8 92.9 L73.8 88.5 L73.1 90.7 L67.3 89.0 L64.1 91.1 L61.7 88.9 L57.7 91.7 L52.9 90.9 L43.5 75.3 Z M340.6 68.1 L342.2 67.3 L348.6 72.6 L348.6 75.8 L353.6 81.2 L348.7 79.7 L337.5 71.3 L339.0 68.1 Z M328.9 76.9 L330.4 76.1 L333.6 79.9 L337.5 81.4 L350.7 92.1 L350.8 96.7 L342.1 104.8 L343.8 105.5 L344.8 111.4 L348.0 110.0 L348.9 111.5 L349.1 117.4 L340.5 130.1 L338.3 137.3 L336.6 135.8 L337.6 139.5 L333.5 140.9 L334.4 143.2 L332.1 146.2 L332.9 147.7 L331.3 148.4 L331.4 150.7 L328.1 150.7 L318.6 161.0 L319.5 163.3 L318.0 165.7 L319.7 170.5 L328.7 178.1 L370.2 186.5 L369.4 188.1 L371.6 190.4 L371.5 193.5 L373.7 195.1 L374.4 199.8 L377.3 202.8 L383.5 204.3 L387.4 206.5 L386.6 208.1 L388.2 207.3 L393.8 211.9 L402.7 213.3 L400.3 215.7 L401.2 217.2 L406.2 219.5 L411.1 219.4 L412.8 221.7 L412.0 223.3 L414.4 222.4 L414.5 224.0 L419.4 224.7 L425.2 227.7 L425.2 229.3 L420.5 236.5 L418.3 244.6 L415.9 245.5 L406.0 241.0 L397.0 240.4 L395.3 238.9 L389.6 239.9 L388.7 237.5 L383.9 238.4 L376.6 236.2 L376.6 233.9 L374.2 233.9 L371.0 229.3 L368.7 230.1 L369.4 228.5 L367.9 227.8 L361.0 227.9 L356.5 224.1 L353.5 224.9 L336.7 215.9 L311.6 212.9 L293.3 214.1 L291.7 214.8 L291.8 219.2 L289.5 223.4 L291.2 230.7 L285.0 241.4 L285.8 246.6 L282.7 249.6 L272.6 268.1 L269.5 276.9 L267.1 277.0 L268.7 279.3 L263.2 289.0 L261.6 295.4 L259.3 296.3 L239.0 278.6 L238.1 276.3 L244.2 260.9 L247.3 256.9 L247.8 248.2 L255.0 240.4 L254.0 235.1 L255.6 235.1 L255.5 231.3 L257.1 231.4 L256.2 229.1 L257.9 229.9 L256.9 224.7 L258.5 223.3 L255.0 214.4 L256.6 213.0 L255.7 209.4 L259.7 206.6 L260.4 202.3 L258.8 199.4 L250.9 195.5 L231.2 191.2 L229.8 189.0 L226.1 188.2 L226.9 186.7 L210.6 183.3 L211.4 181.1 L215.9 180.6 L216.7 178.4 L207.0 168.7 L207.1 166.5 L203.2 164.2 L201.5 159.8 L197.5 159.0 L195.1 155.3 L181.0 148.4 L173.7 148.1 L171.1 145.9 L172.7 144.5 L161.3 140.5 L158.9 137.6 L158.9 134.7 L148.7 132.2 L142.0 126.2 L135.3 123.8 L134.7 120.1 L133.9 121.5 L129.5 120.7 L128.1 118.5 L122.2 117.5 L115.6 111.5 L110.3 109.9 L106.4 102.5 L103.9 89.4 L106.4 90.9 L108.7 89.5 L111.9 90.3 L112.6 86.6 L116.6 95.6 L127.9 101.7 L127.8 103.9 L130.1 103.2 L136.6 107.1 L136.5 112.2 L137.3 109.3 L139.6 108.6 L152.1 114.7 L168.2 119.4 L169.0 113.4 L171.3 113.4 L172.9 108.7 L176.0 107.1 L179.2 113.3 L180.2 120.2 L188.3 122.5 L191.6 120.9 L198.3 126.2 L206.6 130.0 L210.6 131.5 L213.0 130.7 L216.3 133.0 L218.7 132.2 L218.7 133.7 L224.2 133.6 L235.7 142.0 L244.6 145.7 L245.3 148.1 L253.4 149.4 L252.5 151.8 L254.0 152.6 L262.2 153.1 L266.0 150.6 L266.0 152.2 L267.5 151.4 L268.2 152.9 L270.5 152.1 L275.9 154.3 L279.0 152.6 L278.2 155.0 L280.5 154.1 L280.5 152.5 L282.1 152.5 L281.3 154.1 L284.4 154.0 L283.6 150.8 L279.8 149.4 L286.8 147.6 L289.1 143.5 L292.2 141.9 L290.7 139.6 L292.2 139.5 L293.8 136.4 L295.3 129.4 L297.7 130.2 L296.1 129.4 L296.9 127.1 L302.4 121.9 L302.4 119.7 L303.9 119.7 L308.6 111.1 L311.7 109.7 L310.9 106.1 L312.5 106.1 L312.5 108.3 L314.1 107.6 L316.4 101.2 L314.1 101.8 L312.5 98.9 L318.0 98.3 L320.3 94.7 L326.6 91.2 Z M235.8 281.8 L237.4 281.0 L242.4 284.8 L258.5 299.4 L257.7 304.1 L253.1 311.0 L250.0 310.2 L237.9 298.1 L234.4 289.6 Z M242.9 307.1 L243.7 306.4 L249.2 311.7 L250.7 314.0 L249.9 316.9 L247.6 316.2 Z M226.8 307.7 L229.2 307.7 L236.7 321.8 L239.8 324.8 L241.3 330.6 L239.0 332.0 L237.4 336.3 L233.6 336.1 L233.6 337.6 L235.9 336.9 L235.0 342.7 L234.3 340.5 L232.8 341.2 L232.7 344.1 L232.0 341.2 L230.4 341.9 L231.2 345.5 L229.6 349.2 L220.3 357.4 L217.9 362.8 L214.8 365.2 L214.8 367.6 L211.0 367.7 L209.4 365.4 L207.1 367.0 L204.6 360.7 L205.4 358.4 L209.4 361.4 L211.0 361.4 L211.7 359.1 L214.9 359.8 L214.9 357.5 L212.5 356.7 L212.5 352.9 L210.1 350.6 L210.8 347.5 L209.2 348.3 L210.8 345.3 L208.4 346.0 L210.0 345.3 L209.1 341.5 L212.3 340.8 L211.4 338.5 L213.0 334.9 L217.7 330.6 L216.7 324.8 L219.1 322.7 L218.2 317.6 Z";
    const riftCoreD = "M330.5 93.5 L334.5 93.5 L337.0 97.3 L338.6 96.6 L340.4 101.8 L338.0 102.5 L337.6 115.6 L342.5 115.0 L342.6 117.9 L331.1 140.9 L325.6 147.7 L322.4 149.2 L320.6 146.9 L317.4 146.9 L315.0 149.3 L317.5 150.0 L317.5 152.4 L312.7 155.6 L311.2 160.4 L306.5 164.5 L307.5 170.0 L306.0 177.3 L317.6 182.5 L324.0 183.1 L333.4 189.2 L338.0 189.0 L339.4 196.1 L343.0 202.4 L342.9 207.1 L339.9 207.2 L337.7 203.3 L331.0 200.4 L325.6 200.5 L323.3 196.6 L318.5 194.4 L316.2 196.8 L316.2 200.7 L305.1 200.8 L296.9 197.7 L293.7 201.5 L289.6 202.2 L289.7 205.2 L283.2 203.6 L283.3 208.8 L280.1 209.4 L277.0 214.4 L274.5 213.6 L273.7 215.0 L275.6 220.8 L274.2 227.3 L265.7 243.4 L265.0 248.0 L262.6 248.0 L262.7 251.9 L261.1 251.9 L261.8 249.5 L260.1 248.0 L255.3 251.2 L250.4 250.5 L249.5 248.2 L258.9 235.9 L262.7 227.0 L264.8 215.4 L268.7 209.8 L269.3 204.7 L272.5 201.2 L274.7 193.8 L272.2 190.8 L261.0 186.2 L260.2 184.0 L250.3 178.6 L248.1 178.6 L247.9 188.1 L245.6 188.1 L245.7 184.4 L243.4 183.6 L238.1 185.7 L228.5 183.2 L226.2 185.3 L222.7 178.6 L223.6 175.8 L209.4 167.3 L207.0 157.8 L191.6 147.9 L191.6 146.5 L193.2 146.5 L196.3 140.6 L201.2 140.7 L201.1 139.2 L210.8 141.5 L214.8 144.5 L218.7 139.2 L222.7 139.1 L238.5 148.2 L242.1 152.8 L258.2 163.4 L272.7 164.7 L279.9 174.0 L283.9 174.7 L290.2 165.0 L294.2 162.5 L295.7 158.4 L294.8 154.5 L298.0 153.6 L298.7 150.4 L301.1 149.6 L301.1 146.4 L295.5 145.7 L300.1 137.1 L298.5 130.9 L301.6 131.7 L304.0 128.7 L318.0 100.5 L325.0 98.5 Z M339.5 190.5 L343.3 190.4 L345.5 192.7 L343.8 199.2 L342.3 199.2 Z M354.4 194.8 L358.9 193.9 L365.4 197.6 L370.5 203.0 L372.8 203.0 L372.7 206.1 L375.7 209.2 L381.9 213.0 L381.9 217.0 L379.6 217.9 L381.2 217.8 L381.2 221.8 L379.6 221.9 L379.6 224.3 L379.6 226.6 L382.0 227.4 L376.5 227.5 L367.9 223.0 L361.8 223.2 L356.6 219.4 L351.6 212.4 L347.9 211.7 L344.3 207.9 L347.7 195.1 L352.1 197.3 L354.3 197.2 Z M279.2 233.3 L280.8 232.6 L284.1 238.5 L281.8 244.3 L279.4 243.6 L278.7 248.8 L277.1 246.5 L278.7 245.8 L277.1 245.0 L276.3 249.5 L272.3 246.5 L272.3 248.0 L269.9 247.2 L265.9 250.3 L265.0 248.8 L268.3 248.0 L268.2 245.7 L269.8 246.5 L270.5 242.7 L274.5 240.5 Z";
    const riftCracksD = "M88.5 86.8 L89.3 86.1 L90.3 93.4 Z M324.2 93.4 L325.0 92.6 L325.0 96.3 L323.5 98.5 L320.3 99.8 L316.4 99.0 L319.5 95.5 Z M344.5 102.6 L342.1 105.5 L343.8 105.5 L344.8 112.2 L338.4 115.6 L338.1 108.3 Z M127.8 104.6 L128.6 103.9 L128.1 118.5 L126.7 115.5 Z M310.9 106.8 L312.5 106.1 L313.3 109.7 L307.1 119.0 L304.0 127.2 L301.6 127.9 L301.6 130.9 L300.0 129.4 L296.9 129.4 L300.0 126.4 L299.2 124.9 L301.6 124.2 L306.3 113.9 L307.8 113.9 L310.2 109.6 L311.7 109.7 Z M135.8 111.4 L136.5 110.7 L137.1 114.4 L135.7 113.6 L136.3 118.0 L134.8 118.0 L134.7 121.6 L134.0 117.9 Z M182.7 123.3 L183.5 122.5 L184.9 142.7 L201.7 132.4 L205.0 132.4 L186.6 143.4 L185.9 146.3 L183.4 145.5 L181.0 146.9 L184.1 144.1 Z M296.1 131.0 L297.7 130.2 L300.1 135.5 L297.7 137.9 L296.2 144.2 L293.9 145.8 L293.0 141.1 L294.6 141.0 L293.8 139.5 L294.6 135.6 L296.1 135.6 Z M216.3 134.6 L221.1 133.7 L219.5 136.1 Z M334.2 135.8 L337.4 135.1 L336.7 138.0 L333.4 137.2 Z M214.0 140.7 L216.4 140.0 L214.8 143.8 L213.2 143.8 Z M334.3 140.2 L333.6 144.7 L325.6 150.0 L325.7 151.5 L320.0 152.3 L316.2 160.2 L313.7 161.9 L313.8 163.5 L312.2 163.5 L309.2 172.4 L310.1 175.5 L311.7 175.5 L310.1 177.1 L313.4 179.4 L307.7 178.0 L306.0 174.9 L308.2 167.6 L306.5 166.1 L308.9 162.8 L312.1 162.7 L312.8 157.2 L318.4 153.1 L316.6 147.7 L319.0 146.9 L321.6 150.0 L324.8 150.0 L329.5 142.4 Z M293.9 147.4 L297.9 146.5 L298.0 152.8 L295.6 152.1 L294.0 153.7 L295.7 156.8 L293.4 162.5 L290.1 162.6 L289.4 166.6 L286.2 169.1 L283.9 173.9 L278.3 170.9 L277.4 167.7 L273.5 163.9 L268.1 164.0 L266.6 162.5 L259.7 163.4 L253.8 158.1 L242.9 152.0 L242.9 150.5 L250.3 151.9 L251.0 154.2 L252.5 154.2 L251.7 155.8 L253.2 155.7 L253.1 157.3 L256.0 159.6 L261.2 161.8 L272.7 162.3 L278.2 166.9 L278.2 168.5 L281.4 170.0 L285.4 168.3 L287.8 164.3 L289.4 164.2 L288.5 162.7 L291.6 157.8 L291.6 152.2 L294.7 149.7 Z M207.0 167.3 L211.7 168.9 L217.6 174.1 L222.8 175.7 L222.0 178.6 L223.4 179.4 L224.1 183.0 L218.9 180.7 L219.7 179.3 L217.5 179.2 L207.0 168.7 Z M248.8 179.3 L253.3 180.2 L254.8 182.4 L251.8 182.4 L248.7 185.2 Z M315.9 179.4 L321.5 179.2 L327.9 183.0 L326.4 183.8 L319.9 180.0 L315.1 180.2 Z M241.9 184.3 L244.9 185.1 L244.8 188.8 L243.3 188.7 L244.1 186.6 L242.6 186.5 L242.6 185.1 L238.1 186.4 Z M229.9 186.1 L231.4 185.4 L229.8 189.0 L226.1 188.2 Z M346.3 188.7 L350.1 188.6 L351.5 190.9 Z M338.7 191.4 L339.5 190.5 L343.1 200.8 L346.2 194.3 L344.8 191.2 L351.4 194.1 L353.0 192.5 L351.5 190.9 L353.8 190.9 L353.6 197.2 L349.2 194.2 L347.0 194.3 L346.0 201.5 L345.2 203.9 L343.7 203.9 Z M271.5 195.3 L273.1 194.6 L273.2 197.5 L267.7 206.1 L267.8 209.8 L263.2 217.6 L261.9 227.0 L258.8 231.4 L257.3 237.4 L254.9 239.6 L254.0 235.1 L255.6 235.1 L255.5 231.3 L257.1 231.4 L256.2 229.1 L257.9 229.9 L257.0 228.4 L260.7 214.6 L264.6 211.1 L264.5 206.1 L266.1 204.7 L266.0 201.7 L267.6 201.1 L267.5 198.1 Z M317.8 195.9 L320.9 195.9 L323.3 199.8 L317.8 199.1 Z M297.7 198.5 L300.1 198.5 L301.8 200.8 L296.2 201.5 L290.6 205.2 L290.5 202.2 L294.5 202.3 L294.5 200.8 Z M368.4 198.3 L372.9 197.4 L373.6 199.0 L371.3 200.6 Z M323.3 200.5 L324.8 199.7 L324.8 201.3 L327.1 202.0 L331.0 201.1 L332.5 203.5 L337.7 204.1 L338.4 206.5 L334.7 205.0 L334.6 209.7 L333.1 207.4 L330.9 207.4 L330.9 205.9 L321.7 202.1 Z M373.6 199.8 L374.4 199.0 L377.3 202.8 L380.4 203.5 L380.4 205.9 L373.6 202.2 Z M303.5 202.3 L315.4 201.4 L309.9 203.8 Z M284.8 205.1 L290.6 206.7 L288.2 206.7 L285.8 208.1 L285.8 209.5 L284.2 209.5 Z M280.1 210.9 L283.4 210.2 L283.4 211.7 L281.0 211.6 L280.2 213.0 L281.1 215.2 L278.7 218.1 L278.9 221.7 L281.3 222.5 L279.7 221.0 L283.7 221.1 L283.8 222.5 L277.5 228.9 L273.7 239.8 L268.9 243.4 L267.4 247.2 L265.8 247.2 L265.7 244.2 L268.1 241.9 L268.0 239.7 L269.6 239.0 L272.6 230.2 L275.0 227.3 L274.8 223.0 L276.4 220.1 L274.5 214.3 L277.8 215.1 Z M383.5 215.4 L384.3 214.5 L385.1 216.9 L386.1 231.2 L383.6 224.1 Z M362.5 225.5 L364.1 224.7 L367.1 227.8 L363.3 227.9 Z M410.4 224.1 L412.0 223.3 L396.8 234.1 L387.1 238.3 L395.9 231.7 Z M246.7 263.2 L247.5 262.4 L255.0 270.2 L267.1 276.2 L267.1 277.8 L255.9 272.5 Z";

    // 1) Мягкий размытый ореол ПОЗАДИ разлома (сам разлом — бритвенно-чёткий!)
    backSky += `<circle cx="${f1(rx)}" cy="${f1(ry)}" r="195" fill="url(#${coreGlow})"/>`
      + `<ellipse cx="${f1(rx)}" cy="${f1(ry)}" rx="355" ry="28" fill="url(#${armHaloG})" transform="rotate(${f1(angH)} ${f1(rx)} ${f1(ry)})"/>`
      + `<ellipse cx="${f1(rx)}" cy="${f1(ry)}" rx="305" ry="24" fill="url(#${armHaloG})" transform="rotate(${f1(angV)} ${f1(rx)} ${f1(ry)})"/>`
      + `<g filter="url(#${blurBloom})" opacity="0.48">`
      + `<path fill="url(#${riftRadG})" fill-rule="evenodd" d="${riftOuterD}"/>`
      + `</g>`;

    // 2) Бритвенно-чёткий асимметричный корпус разлома + раскалённое бело-розовое ядро
    backSky += `<path fill="url(#${riftRadG})" fill-rule="evenodd" d="${riftOuterD}"/>`
      + `<path fill="#fff6f2" opacity="0.90" fill-rule="evenodd" d="${riftCoreD}"/>`;

    // 3) Внутренняя сеть тёмных трещин, нитей и сколов внутри разлома
    backSky += `<path fill="#3c1018" opacity="0.68" fill-rule="evenodd" d="${riftCracksD}"/>`;

    // 4) Мягкий сдержанный оптический анаморфный отблеск (веретено + лёгкое размытие)
    backSky += `<g filter="url(#${blurFlare})" opacity="0.54">`
      + `<path fill="url(#${flareHG})" opacity="0.26" d="${spindleFlare(rx, ry, 340, 9.5)}"/>`
      + `<path fill="url(#${flareHG})" opacity="0.66" d="${spindleFlare(rx, ry, 235, 2.2)}"/>`
      + `</g>`;

    // 6) Пара тонких диагональных алых искр-черточек у разлома (как на референсе слева)
    backSky += `<g stroke="#c82a2e" stroke-linecap="round" opacity="0.65">`
      + `<line x1="112" y1="88" x2="128" y2="76" stroke-width="1.4"/>`
      + `<line x1="68" y1="196" x2="92" y2="188" stroke-width="1.2" opacity="0.5"/>`
      + `</g>`;

    // =========================================================================
    // 2. СРЕДНИЙ ПЛАН (GPU-слой 'b', привязан к врагу!):
    //    Два готических обсидиановых монолита Затмений, чистые натянутые цепи
    //    строго между опорами, боковые скалы и расколотый обсидиановый утёс
    // =========================================================================
    let midScene = '';

    // --- ГЛАВНЫЙ ПРАВЫЙ ГОТИЧЕСКИЙ МОНОЛИТ ЗАТМЕНИЯ (строгая архитектура без случайных линий!) ---
    midScene += gothicMonolith(614, 526, 152, 54, 1.0);
    midScene += scarletEclipse(614, 122, 19.0);

    // --- ВТОРОЙ (МАЛЫЙ ДАЛЬНИЙ) ЛЕВЫЙ ГОТИЧЕСКИЙ МОНОЛИТ ЗАТМЕНИЯ ---
    midScene += gothicMonolith(284, 526, 344, 28, 0.56);
    midScene += scarletEclipse(284, 322, 11.2);

    // --- ЧИСТЫЕ НАТЯНУТЫЕ ЦЕПИ (каждая цепь логично идёт от скалы к монолиту или между монолитами — никаких «висящих палок»!) ---
    midScene += `<g>`
      // От левого обрыва (-20) строго в тело малого монолита (x=272..284)
      + chain(-20, 332, 274, 374, 26, 1.15, 0.76, '#070308', true)
      + chain(-20, 362, 276, 404, 34, 1.35, 0.84, '#050206', true)
      + chain(-20, 404, 272, 438, 40, 1.10, 0.74, '#070308')
      // От малого монолита (x=294..300) строго в тело правого монолита (x=572..582)
      + chain(294, 376, 578, 288, 38, 1.15, 0.78, '#060308', true)
      + chain(298, 402, 574, 322, 44, 0.95, 0.68, '#0a0409')
      + chain(296, 428, 572, 356, 46, 1.25, 0.82, '#050206')
      // От правого монолита (x=646..654) строго в правый скальный обрыв (924)
      + chain(648, 278, 924, 314, 32, 1.10, 0.76, '#080409')
      + chain(652, 312, 924, 362, 40, 1.40, 0.84, '#050307')
      + chain(650, 350, 924, 418, 46, 1.20, 0.78, '#070409')
      + `</g>`;

    // --- МНОГОЯРУСНЫЕ БОКОВЫЕ БАЗАЛЬТОВЫЕ ОБРЫВЫ С ХОЛОДНЫМ СЛАНЦЕВЫМ КОНТРАСТОМ ---
    midScene += `<g>
      <path fill="url(#${cliffL})" d="M-24 294 L14 304 L28 282 L40 314 L78 328 L122 342 L156 362 L144 388 L174 422 L152 468 L188 526 L-24 526 Z"/>
      <path fill="#241a28" opacity="0.70" d="M-24 294 L14 304 L40 314 L78 328 L122 342 L156 362 L106 368 L44 352 L-24 334 Z"/>
      <path fill="#151a28" opacity="0.56" d="M122 342 L156 362 L144 388 L114 384 Z M144 388 L174 422 L152 468 L126 442 Z"/>
      <path fill="#07050b" opacity="0.90" d="M-24 348 L36 366 L90 378 L144 388 L122 436 L152 468 L130 526 L-24 526 Z"/>
      <path fill="none" stroke="#962a2e" stroke-width="1.05" opacity="0.58" d="M-20 296 L14 304 L28 282 L40 314 L78 328 L122 342 L156 362"/>
      <path fill="none" stroke="#36425a" stroke-width="0.8" opacity="0.45" d="M22 342 L92 362 M66 388 L120 414 M16 416 L82 444"/>

      <path fill="url(#${cliffR})" d="M924 256 L882 288 L866 268 L850 318 L804 348 L768 376 L746 418 L708 452 L680 526 L924 526 Z"/>
      <path fill="#1f2738" opacity="0.66" d="M924 256 L882 288 L850 318 L804 348 L842 356 L886 332 L924 304 Z"/>
      <path fill="#151b28" opacity="0.54" d="M804 348 L768 376 L746 418 L786 412 Z"/>
      <path fill="#05060c" opacity="0.92" d="M924 322 L868 360 L824 390 L768 376 L790 440 L740 474 L722 526 L924 526 Z"/>
      <path fill="none" stroke="#404e68" stroke-width="1.0" opacity="0.52" d="M920 258 L882 288 L866 268 L850 318 L804 348 L768 376"/>
      <path fill="none" stroke="#2c364c" stroke-width="0.75" opacity="0.42" d="M866 348 L814 384 M836 410 L776 444"/>
    </g>`;

    // --- УКОРЕНЁННЫЙ АСИММЕТРИЧНЫЙ ОБСИДИАНОВЫЙ УТЁС-АРЕНА ПОД ВРАГОМ ---
    midScene += `<g>
      <path fill="#05050a" d="M358 374 L388 366 L526 368 L556 382 L574 446 L612 526 L326 526 L348 446 Z"/>
      <path fill="#111522" opacity="0.58" d="M466 376 L526 368 L556 382 L542 468 L576 526 L478 526 L468 438 Z"/>
      <path fill="#180b12" opacity="0.60" d="M358 374 L414 370 L424 448 L392 526 L338 526 L362 436 Z"/>
      <path fill="#0d0912" d="M324 342 L334 316 L342 322 L348 340 Z"/>
      <path fill="none" stroke="#a62a2c" stroke-width="0.8" opacity="0.62" d="M324 342 L334 316 L342 322"/>
      <path fill="#0c0f1a" d="M558 342 L566 318 L576 328 L574 344 Z"/>
      <path fill="none" stroke="#3a4864" stroke-width="0.75" opacity="0.52" d="M566 318 L576 328"/>
      <path fill="url(#${altarBodyG})" d="
        M306 346 L348 328 L422 325 L502 327 L552 329 L594 346
        L576 374 L548 386 L532 422 L504 406 L484 448 L456 424
        L436 460 L408 418 L382 434 L362 396 L336 392 L320 368 Z"/>
      <path fill="#220e16" opacity="0.82" d="M306 346 L320 368 L336 392 L362 396 L376 364 L346 354 Z"/>
      <path fill="#1a0b12" opacity="0.76" d="M362 396 L382 434 L408 418 L416 368 L384 362 Z"/>
      <path fill="#150a11" opacity="0.70" d="M408 418 L436 460 L452 372 L422 366 Z"/>
      <path fill="#161d2e" opacity="0.72" d="M456 424 L484 448 L504 406 L496 366 L464 368 Z"/>
      <path fill="#121826" opacity="0.78" d="M532 422 L548 386 L576 374 L594 346 L544 358 L514 368 Z"/>
      <path fill="none" stroke="#030205" stroke-width="1.25"
        d="M346 354 L336 392 M384 362 L382 434 M422 366 L436 460 M464 368 L484 448 M514 368 L532 422 M544 358 L548 386"/>
      <path fill="url(#${altarTopG})" d="M308 346 L348 329 L418 326 L494 328 L552 330 L590 346 L552 360 L470 366 L378 362 L332 355 Z"/>
      <path fill="#27121a" opacity="0.64" d="M308 346 L348 329 L440 327 L426 356 L378 362 L332 355 Z"/>
      <path fill="#1a2132" opacity="0.52" d="M466 328 L552 330 L590 346 L552 360 L484 358 Z"/>
      <path fill="none" stroke="#060409" stroke-width="1.0" opacity="0.88"
        d="M388 328 L374 361 M448 327 L442 365 M512 329 L526 360 M336 340 L562 342 M364 351 L536 352"/>
      <path fill="none" stroke="#c42824" stroke-width="0.95" opacity="0.72"
        d="M380 334 L404 344 L396 360 M490 333 L474 347 L484 362"/>
      <path fill="none" stroke="#c03432" stroke-width="1.2" opacity="0.72" stroke-linecap="round" d="M308 346 L348 329 L458 327"/>
      <path fill="none" stroke="#36445e" stroke-width="0.85" opacity="0.52" d="M458 327 L552 330 L590 346"/>
      <ellipse cx="450" cy="342" rx="78" ry="11" fill="#020104" opacity="0.78"/>
    </g>`;

    // =========================================================================
    // 3. ПЕРЕДНИЙ ПЛАН (слой 'c', самый быстрый параллакс) + СДЕРЖАННЫЕ ЖИВЫЕ СВЕЧЕНИЯ
    // =========================================================================
    let nearL = '';
    nearL += `<rect x="-35" y="-25" width="970" height="106" fill="url(#${topVeil})"/>`;
    nearL += `<path fill="#040408" d="M-32 366 L18 386 L50 420 L90 442 L118 484 L152 528 L-32 528 Z"/>`
      + `<path fill="#0c0e17" opacity="0.76" d="M-32 366 L18 386 L50 420 L22 426 L-32 402 Z"/>`
      + `<path fill="none" stroke="#343e56" stroke-width="0.95" opacity="0.48" d="M-24 370 L18 386 L50 420 L90 442"/>`
      + `<path fill="#040408" d="M932 350 L880 380 L846 418 L806 446 L776 488 L744 528 L932 528 Z"/>`
      + `<path fill="#0d101b" opacity="0.76" d="M932 350 L880 380 L846 418 L882 422 L932 392 Z"/>`
      + `<path fill="none" stroke="#303b52" stroke-width="0.95" opacity="0.46" d="M924 354 L880 380 L846 418 L806 446"/>`;
    nearL += chain(-28, 412, 224, 526, 32, 2.1, 0.90, '#030205', true)
      + chain(684, 526, 928, 414, 34, 2.0, 0.88, '#030205');

    // Сдержанные живые GPU-свечения (только мягкие радиальные градиенты — никаких резких неразмытых полос!)
    const live = `
      <ellipse class="ab-rift-pulse" cx="${f1(rx)}" cy="${f1(ry)}" rx="145" ry="120" fill="url(#${coreGlow})" opacity="0.32"/>
      <ellipse class="ab-flare-pulse" cx="${f1(rx)}" cy="${f1(ry)}" rx="245" ry="12" fill="url(#${coreGlow})" opacity="0.24"/>
      <circle class="ab-eclipse-pulse" cx="614" cy="122" r="64" fill="url(#${eclGlow})" opacity="0.36"/>
      <circle class="ab-eclipse-pulse" style="animation-delay:-2.3s" cx="284" cy="322" r="34" fill="url(#${eclGlow})" opacity="0.32"/>
      <ellipse class="ab-fissure-pulse" cx="614" cy="296" rx="40" ry="54" fill="url(#${fisGlow})" opacity="0.38"/>
      <ellipse class="ab-mist" cx="280" cy="456" rx="340" ry="72" fill="url(#${redMist})" opacity="0.54"/>
      <ellipse class="ab-mist2" cx="640" cy="466" rx="350" ry="76" fill="url(#${slateMist})" opacity="0.62"/>`;
    const extraLive = pxLayer('c', nearL);

    return sceneSplit('#12050a', '#030306', backSky, midScene, live, extraLive, { backPx: 'a', frontPx: 'b' });
  },
};

// внешняя обёртка параллакса (отделена от внутренней CSS-анимации bg-drift-*,
// чтобы transform параллакса не конфликтовал с анимацией и надёжно обновлялся в SVG)
function pxLayer(depth, inner) {
  return `<g class="bg-px-${depth}"><g class="bg-drift-${depth}">${inner}</g></g>`;
}

// единственный svg-оверлей: силуэты + живые детали поверх CSS-градиента (без feGaussianBlur)
function overlaySvg(layers, cls = '', includeDefs = true, dataPx = '') {
  return `
  <svg ${cls ? `class="${cls}" ` : ''}${dataPx ? `data-px="${dataPx}" ` : ''}viewBox="0 0 900 520" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
    ${includeDefs ? `<defs>${[...softDefs.values()].join('')}</defs>` : ''}
    ${layers}
  </svg>`;
}

// сцена: градиент (для CSS-фона #bg) + слои одним оверлеем
function scene(from, to, sil, live) {
  return { from, to, layers: overlaySvg(sil + `<g class="bg-px-live">${live}</g>`) };
}

// двухслойная сцена с окном глубины (.bg-deep-slot) между дальним фоном и передней архитектурой;
// живые анимации (bg-svg-live) вынесены в отдельный лёгкий SVG, чтобы статичный bg-svg-front кэшировался GPU!
function sceneSplit(from, to, backSil, frontSil, live, extraLive = '', opts = {}) {
  const defsSvg = `<svg class="bg-svg-defs" width="0" height="0" style="position:absolute;pointer-events:none" aria-hidden="true"><defs>${[...softDefs.values()].join('')}</defs></svg>`;
  return {
    from, to,
    layers: defsSvg
      + overlaySvg(backSil, 'bg-svg-back', false, opts.backPx || '')
      + '<div class="bg-deep-slot"></div>'
      + overlaySvg(frontSil, 'bg-svg-front', false, opts.frontPx || '')
      + overlaySvg(extraLive + `<g class="bg-px-live">${live}</g>`, 'bg-svg-live', false),
  };
}

let pxNodes = null;
let pxBgEl = null;
let pxEnemyEl = null;
let pxCx = 0, pxCy = 0;

function applyParallax(x, y) {
  setWeatherParallax(x, y);
  setAbyssParallax(x, y);
  if (!pxNodes) return;
  const set = (list, dx, dy) => { const tr = `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`; for (const el of list) el.setAttribute('transform', tr); };
  set(pxNodes.a,    x * -7,    y * -2.8);
  set(pxNodes.b,    x * -16.8, y * -6.3);
  set(pxNodes.c,    x * -29.4, y * -10.5);
  set(pxNodes.live, x * -21,   y * -7.7);
  if (pxBgEl) {
    const sc = Math.max((pxBgEl.clientWidth || 900) / 900, (pxBgEl.clientHeight || 520) / 520) * 1.12;
    if (pxNodes.gpu && pxNodes.gpu.length) {
      for (const svg of pxNodes.gpu) {
        const k = svg.dataset.px;
        const dx = k === 'a' ? x * -7 : k === 'c' ? x * -29.4 : x * -16.8;
        const dy = k === 'a' ? y * -2.8 : k === 'c' ? y * -10.5 : y * -6.3;
        svg.style.transform = `translate3d(${(dx * sc).toFixed(2)}px, ${(dy * sc).toFixed(2)}px, 0) scale(1.12)`;
      }
    }
    // Привязываем весь блок врага (#enemy-wrap: спрайт, имя и HP-бар) к слою пола 'b' через независимое CSS-свойство translate,
    // чтобы не конфликтовать с transform-анимациями ударов/спавна
    if (!pxEnemyEl || !pxEnemyEl.isConnected) pxEnemyEl = document.getElementById('enemy-wrap');
    if (pxEnemyEl) {
      pxEnemyEl.style.translate = `${(x * -16.8 * sc).toFixed(2)}px ${(y * -6.3 * sc).toFixed(2)}px 0`;
    }
  }
}

function bindParallaxNodes(bg) {
  pxBgEl = bg;
  pxNodes = {
    a:    bg.querySelectorAll('.bg-px-a'),
    b:    bg.querySelectorAll('.bg-px-b'),
    c:    bg.querySelectorAll('.bg-px-c'),
    live: bg.querySelectorAll('.bg-px-live'),
    gpu:  bg.querySelectorAll('[data-px]'),
  };
  applyParallax(pxCx, pxCy);
}

function composeScene(bg, svgString) {
  bg.innerHTML = svgString + '<div class="bg-bossdim"></div>';
  bindParallaxNodes(bg);
}

// ---- точка входа: вызывается из renderDynamic каждый тик ----

export function setBiomeBg(zone, boss) {
  const override = getPrefs().devBg;
  const key = override || biomeFor(zone).key;
  const sceneKey = key[0] === 'a' ? 'a' : key;
  const isBoss = !!boss;
  if (sceneKey === curKey && isBoss === curBoss) return;
  if (sceneKey === curKey) {          // тот же биом, сменился только босс: сцену не пересобираем (раньше деревья каждый раз росли заново и «подпрыгивали»)
    const cur = document.getElementById('bg');
    if (cur) {
      curBoss = isBoss;
      cur.classList.toggle('bossdim', isBoss);
      if (sceneKey === 'a') setAbyssBoss(isBoss);
      setWeather(sceneKey, isBoss);
      return;
    }
  }
  const host = document.getElementById('app') || document.getElementById('battle');
  if (!host) return;
  let bg = document.getElementById('bg');
  if (!bg) {
    bg = document.createElement('div');
    bg.id = 'bg';
    bg.setAttribute('aria-hidden', 'true');
    host.prepend(bg);
  }
  curKey = sceneKey;
  curBoss = isBoss;
  bg.classList.toggle('bossdim', isBoss);
  softDefs = new Map();
  if (sceneKey === 'a') {
    bg.style.background = 'linear-gradient(#16050b, #030205)';
    mountAbyssScene(bg, isBoss);
    bindParallaxNodes(bg);
  } else {
    unmountAbyssScene();
    const built = (BUILDERS[sceneKey] || BUILDERS.b5)();
    bg.style.background = `linear-gradient(${built.from}, ${built.to})`;
    composeScene(bg, built.layers);
  }
  setWeather(sceneKey, isBoss);
  initParallax();
}

export function setBiomeProgress(killsInZone, killsNeeded, isBoss) {
  if (curKey === 'a') setAbyssProgress(killsInZone, killsNeeded, !!isBoss);
}

export function notifyBiomeEvent(kind, data = {}) {
  if (curKey !== 'a') return;
  if (kind === 'hit') onAbyssHit(data);
  else if (kind === 'kill') onAbyssKill(data);
  else if (kind === 'spawn') onAbyssSpawn(data);
  else if (kind === 'herohit') onAbyssHeroHit(data);
}

// плавный многослойный параллакс от движения мыши (3 плана глубины + живая атмосфера)
let pxInit = false;
function initParallax() {
  if (pxInit) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  pxInit = true;
  let tx = 0, ty = 0, raf = 0, lastT = 0;
  let battleRect = null;
  const refreshRect = () => {
    const b = document.getElementById('battle');
    battleRect = b ? b.getBoundingClientRect() : null;
  };
  refreshRect();
  window.addEventListener('resize', refreshRect, { passive: true });
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const step = (now) => {
    raf = 0;
    if (document.hidden) return;
    const dt = lastT ? Math.min(0.05, Math.max(0.001, (now - lastT) / 1000)) : 0.016;
    lastT = now;
    const f = 1 - Math.exp(-dt * 6.5);
    pxCx += (tx - pxCx) * f;
    pxCy += (ty - pxCy) * f;
    applyParallax(pxCx, pxCy);
    if (Math.abs(tx - pxCx) > 0.0015 || Math.abs(ty - pxCy) > 0.0015) {
      raf = requestAnimationFrame(step);
    } else {
      lastT = 0;
    }
  };
  const schedule = () => {
    if (!raf && !document.hidden) { lastT = performance.now(); raf = requestAnimationFrame(step); }
  };
  const onMove = (e) => {
    if (!battleRect || !battleRect.width) refreshRect();
    const r = battleRect;
    if (r && r.width) {
      const halfW = Math.max(220, r.width * 0.62);
      const halfH = Math.max(200, r.height * 0.55);
      tx = clamp((e.clientX - (r.left + r.width * 0.5)) / halfW, -1, 1);
      ty = clamp((e.clientY - (r.top + r.height * 0.5)) / halfH, -1, 1);
    } else {
      tx = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
      ty = clamp((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1, -1, 1);
    }
    schedule();
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => {
    tx = 0; ty = 0;
    schedule();
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; lastT = 0; }
  });
}
