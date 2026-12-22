// ============================================================================
// СИНТЕЗ ЗВУКОВ — всё рождается кодом на WebAudio, без единого аудиофайла:
// шум + осцилляторы + огибающие + фильтры + небольшая свёрточная реверберация.
// createSynth(ctx, out) работает и с живым AudioContext, и с OfflineAudioContext (для проверки уровней).
// Каждый звук: synth.name({ t: задержка в секундах, v: громкость ×, p: высота ×, ... })
// ============================================================================

export function createSynth(ctx, out, ambOut = out) {
  const SR = ctx.sampleRate;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let live = 0;                                   // защита от лавины голосов
  const MAXLIVE = 120;

  // ---- бесшовные буферы шума (6 с, DC-блок 25 Гц, нормализация, кроссфейд 150 мс): white, pink, brown ----
  function makeNoise(kind) {
    const len = SR * 6, b = ctx.createBuffer(1, len, SR), d = b.getChannelData(0);
    let last = 0, dc = 0, maxAbs = 0.001;
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      let val;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        val = last;
      } else if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        val = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
        b6 = w * 0.115926;
      } else {
        val = w;
      }
      dc += (val - dc) * 0.0035;
      const clean = val - dc;
      d[i] = clean;
      const a = Math.abs(clean);
      if (a > maxAbs) maxAbs = a;
    }
    const targetPeak = kind === 'white' ? 0.58 : 0.68;
    const norm = targetPeak / maxAbs;
    for (let i = 0; i < len; i++) d[i] *= norm;
    const xf = Math.floor(SR * 0.25);
    for (let i = 0; i < xf; i++) {
      const ang = (i / xf) * Math.PI * 0.5;
      d[len - xf + i] = d[len - xf + i] * Math.cos(ang) + d[i] * Math.sin(ang);
    }
    return b;
  }
  // Запасной процедурный дождь (звучит только первые ~100 мс, пока грузится реальный CC0-сэмпл assets/audio/rain_loop.mp3)
  function makeRainBuffer(seed = 5051) {
    const rng = makeRng(seed);
    const dur = 8.0, len = Math.floor(SR * dur);
    const xf = Math.floor(SR * 0.45);
    const totalLen = len + xf;
    const rawL = new Float32Array(totalLen), rawR = new Float32Array(totalLen);
    let bL0 = 0, bL1 = 0, bL2 = 0, bL3 = 0, bL4 = 0, bL5 = 0, bL6 = 0;
    let bR0 = 0, bR1 = 0, bR2 = 0, bR3 = 0, bR4 = 0, bR5 = 0, bR6 = 0;
    let hpL = 0, hpR = 0, lpL = 0, lpR = 0;
    const aHp = (2 * Math.PI * 320) / (SR + 2 * Math.PI * 320);
    const aLp = (2 * Math.PI * 5200) / (SR + 2 * Math.PI * 5200);
    for (let i = 0; i < totalLen; i++) {
      const wl = rng() * 2 - 1, wr = rng() * 2 - 1;
      bL0 = 0.99886 * bL0 + wl * 0.0555179; bL1 = 0.99332 * bL1 + wl * 0.0750759; bL2 = 0.96900 * bL2 + wl * 0.1538520;
      bL3 = 0.86650 * bL3 + wl * 0.3104856; bL4 = 0.55000 * bL4 + wl * 0.5329522; bL5 = -0.7616 * bL5 - wl * 0.0168980;
      const pkL = (bL0 + bL1 + bL2 + bL3 + bL4 + bL5 + bL6 + wl * 0.5362) * 0.12; bL6 = wl * 0.115926;
      bR0 = 0.99886 * bR0 + wr * 0.0555179; bR1 = 0.99332 * bR1 + wr * 0.0750759; bR2 = 0.96900 * bR2 + wr * 0.1538520;
      bR3 = 0.86650 * bR3 + wr * 0.3104856; bR4 = 0.55000 * bR4 + wr * 0.5329522; bR5 = -0.7616 * bR5 - wr * 0.0168980;
      const pkR = (bR0 + bR1 + bR2 + bR3 + bR4 + bR5 + bR6 + wr * 0.5362) * 0.12; bR6 = wr * 0.115926;
      hpL += (pkL - hpL) * aHp; lpL += ((pkL - hpL) - lpL) * aLp;
      hpR += (pkR - hpR) * aHp; lpR += ((pkR - hpR) - lpR) * aLp;
      rawL[i] = lpL; rawR[i] = lpR;
    }
    const buf = ctx.createBuffer(2, len, SR);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    for (let i = 0; i < len; i++) { L[i] = rawL[i]; R[i] = rawR[i]; }
    for (let i = 0; i < xf; i++) {
      const ang = (i / xf) * Math.PI * 0.5;
      L[i] = rawL[i] * Math.sin(ang) + rawL[len + i] * Math.cos(ang);
      R[i] = rawR[i] * Math.sin(ang) + rawR[len + i] * Math.cos(ang);
    }
    return buf;
  }
  function makeRng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const NOISE = { white: makeNoise('white'), pink: makeNoise('pink'), brown: makeNoise('brown'), rain: makeRainBuffer(5051) };

  // ---- свёрточная реверберация с тёмным затуханием ВЧ и 3 пресетами пространства (open / cathedral / abyss) ----
  // Раздельные шины для SFX и Ambience: при Ambience=0 хвосты природы не протекают в SFX!
  function makeImpulse(durSec, decayPow, damp) {
    const len = Math.floor(SR * durSec), b = ctx.createBuffer(2, len, SR);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decayPow);
        const w = (Math.random() * 2 - 1) * env;
        lp += (w - lp) * damp;
        d[i] = lp * 1.35;
      }
    }
    return b;
  }
  const REV_BUFS = {
    open:      makeImpulse(1.05, 2.7, 0.34),
    cathedral: makeImpulse(2.75, 2.0, 0.22),
    abyss:     makeImpulse(3.30, 1.85, 0.18),
  };
  let curRevKind = 'open';
  const revIn = ctx.createGain();
  const rev = ctx.createConvolver();
  const revOut = ctx.createGain();
  rev.buffer = REV_BUFS.open;
  revOut.gain.value = 0.52;
  revIn.connect(rev); rev.connect(revOut); revOut.connect(out);

  const ambRevIn = ctx.createGain();
  const ambRev = ctx.createConvolver();
  const ambRevOut = ctx.createGain();
  ambRev.buffer = REV_BUFS.open;
  ambRevOut.gain.value = 0.58;
  ambRevIn.connect(ambRev); ambRev.connect(ambRevOut); ambRevOut.connect(ambOut);

  function setReverb(kind) {
    const k = REV_BUFS[kind] ? kind : 'open';
    if (k === curRevKind) return;
    curRevKind = k;
    // Для SFX всегда оставляем короткий сухой реверб (1.05 с), чтобы удары, урон по герою и UI не «плыли» в 3-секундном эхе;
    // пространственный реверб биома (Собор 2.75 с / Бездна 3.3 с) применяется только к шине амбиента!
    ambRev.buffer = REV_BUFS[k];
  }

  // ---- примитивы ----
  function chain(node, { pan = 0, rev: rv = 0, bus = 'sfx' } = {}) {
    const nodes = [node];
    let tail = node;
    const dst = bus === 'amb' ? ambOut : out;
    const rDst = bus === 'amb' ? ambRevIn : revIn;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); tail.connect(p); tail = p; nodes.push(p); }
    tail.connect(dst);
    if (rv > 0) { const s = ctx.createGain(); s.gain.value = rv; tail.connect(s); s.connect(rDst); nodes.push(s); }
    return nodes;
  }
  function envelope(g, t0, peak, a, dur, shape = 'exp') {
    const p = Math.max(peak, 0.0002);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(p, t0 + Math.max(a, 0.002));
    if (shape === 'hold') { g.gain.setValueAtTime(p, t0 + dur * 0.6); }
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(dur, a + 0.01));
  }
  function osc({ type = 'sine', f0 = 440, f1 = null, f2 = null, t = 0, dur = 0.2, peak = 0.2, a = 0.004, rev: rv = 0, pan = 0, lp = 0, hp = 0, detune = 0, shape = 'exp', bus = 'sfx' }) {
    if (live > MAXLIVE) return;
    const t0 = ctx.currentTime + t;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f2) {
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur * 0.42);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t0 + dur);
    } else if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    if (detune) o.detune.value = detune;
    const g = ctx.createGain(); envelope(g, t0, peak, a, dur, shape);
    let n = o, flt = null, hpF = null;
    if (lp) { flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = lp; n.connect(flt); n = flt; }
    if (hp) { hpF = ctx.createBiquadFilter(); hpF.type = 'highpass'; hpF.frequency.value = hp; n.connect(hpF); n = hpF; }
    n.connect(g);
    const tailNodes = chain(g, { pan, rev: rv, bus });
    live++;
    o.onended = () => {
      live--;
      try { o.disconnect(); if (flt) flt.disconnect(); if (hpF) hpF.disconnect(); for (const nd of tailNodes) nd.disconnect(); } catch (e) {}
    };
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noise({ buf = 'white', t = 0, dur = 0.2, peak = 0.2, a = 0.003, type = 'bandpass', f0 = 1000, f1 = null, f2 = null, q = 1, rev: rv = 0, pan = 0, hp = 0, shape = 'exp', bus = 'sfx' }) {
    if (live > MAXLIVE) return;
    const t0 = ctx.currentTime + t;
    const s = ctx.createBufferSource(); s.buffer = NOISE[buf] || NOISE.white; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    if (f1 && f2) {
      f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur * 0.42);
      f.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    } else if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain(); envelope(g, t0, peak, a, dur, shape);
    s.connect(f); let n = f, hpF = null;
    if (hp) { hpF = ctx.createBiquadFilter(); hpF.type = 'highpass'; hpF.frequency.value = hp; f.connect(hpF); n = hpF; }
    n.connect(g);
    const tailNodes = chain(g, { pan, rev: rv, bus });
    live++;
    s.onended = () => {
      live--;
      try { s.disconnect(); f.disconnect(); if (hpF) hpF.disconnect(); for (const nd of tailNodes) nd.disconnect(); } catch (e) {}
    };
    s.start(t0, Math.random() * 4.5); s.stop(t0 + dur + 0.05);
  }
  const note = (m) => 440 * Math.pow(2, (m - 69) / 12);   // MIDI → Гц

  // колокольчик: гармонические+неполные обертоны, долгий хвост
  function bell({ t = 0, f = 880, v = 1, dur = 1.6, rv = 0.5, pan = 0, bus = 'sfx', lp = 0 }) {
    const parts = [[1, 1], [2.01, 0.5], [2.76, 0.32], [4.07, 0.18], [5.4, 0.1]];
    for (const [m, a] of parts) osc({ f0: f * m, t, dur: dur / (0.6 + m * 0.4), peak: 0.11 * v * a, a: 0.002, rev: rv, pan, bus, lp });
  }
  function coinTone(t, p) {
    osc({ type: 'sine', f0: 1568 * p, t, dur: 0.16, peak: 0.13, a: 0.002, rev: 0.08 });
    osc({ type: 'sine', f0: 2349 * p, t: t + 0.045, dur: 0.22, peak: 0.1, a: 0.002, rev: 0.12 });
  }

  const S = {};

  // ---------------------------------------------------------------- БОЙ
  // взмах меча: плотный воздушный «вжух» + на крите быстрый узкий свист катаны
  S.swing = ({ t = 0, v = 1, crit = false, p = 1, pan = 0 } = {}) => {
    const k = rnd(0.92, 1.08) * p;
    const swPan = pan || rnd(-0.18, 0.18);
    // плотное тело взмаха (на крите чуть тише, чтобы не маскировать свист и не давить компрессор)
    noise({ t, dur: crit ? 0.15 : 0.14, peak: (crit ? 0.9 : 1.4) * v, a: 0.025, f0: 360 * k, f1: (crit ? 2400 : 1800) * k, q: 0.9, hp: 180, pan: swPan });
    noise({ t: t + 0.015, dur: crit ? 0.12 : 0.1, peak: (crit ? 0.5 : 0.8) * v, a: 0.018, f0: 1200 * k, f1: (crit ? 4600 : 3400) * k, q: 1.4, hp: 600, pan: swPan });
    // быстрый свист катаны — только на критах (дуга вверх-пик-вниз: эффект Доплера/ускорения лезвия)
    if (crit) {
      noise({ t, dur: 0.13, peak: 0.55 * v, a: 0.02, f0: 1100 * k, f1: 3900 * k, f2: 1450 * k, q: 12, hp: 900, rev: 0.16, pan: swPan, shape: 'hold' });
      osc({ type: 'sine', f0: 1150 * k, f1: 3750 * k, f2: 1400 * k, t, dur: 0.125, peak: 0.03 * v, a: 0.025, rev: 0.18, pan: swPan, shape: 'hold' });
    }
  };

  // один сочный разрез мечом: скользящий вниз шум рассечения + плотный вес + (на крите) лёгкий отзвук стали
  function sliceHit(t0, v, p, isCrit, pan) {
    const k = rnd(0.92, 1.08) * p;
    // 1) рассечение (скольжение lowpass вниз за 140-170 мс даёт сочный срез, а не щелчок)
    noise({ t: t0, dur: isCrit ? 0.17 : 0.14, peak: 0.44 * v, a: 0.004, type: 'lowpass', f0: 4800 * k, f1: 320, q: 0.7, rev: 0.12, pan });
    noise({ t: t0, dur: 0.09, peak: 0.34 * v, a: 0.004, type: 'bandpass', f0: 1700 * k, f1: 650, q: 0.8, pan });
    // 2) вес удара
    osc({ type: 'sine', f0: 150 * k, f1: 42, t: t0, dur: 0.16, peak: 0.44 * v, a: 0.004, lp: 650, pan });
    // 3) на крите — глубокий бас и деликатный звон стали (не перебивающий свист)
    if (isCrit) {
      osc({ type: 'sine', f0: 82, f1: 28, t: t0, dur: 0.36, peak: 0.5 * v, a: 0.005, pan });
      osc({ type: 'sine', f0: 2150 * k, t: t0, dur: 0.35, peak: 0.028 * v, a: 0.008, rev: 0.4, pan });
      osc({ type: 'sine', f0: 3240 * k, t: t0, dur: 0.28, peak: 0.018 * v, a: 0.008, rev: 0.4, pan });
    }
  }

  // удар мечом: 1 разрез на обычном ударе, двойной крест на крите, серия + финальный разруб на супер-крите
  S.impact = ({ t = 0, v = 1, crit = false, superCrit = false, p = 1 } = {}) => {
    if (superCrit) {
      sliceHit(t, v * 0.8, p * 1.05, false, -0.3);
      sliceHit(t + 0.055, v * 0.9, p * 1.15, true, 0.3);
      const tFin = t + 0.13;
      sliceHit(tFin, v * 1.2, p * 0.8, true, 0);
      osc({ type: 'sine', f0: 70, f1: 25, t: tFin, dur: 0.55, peak: 0.6 * v, a: 0.006 });
      return;
    }
    if (crit) {
      sliceHit(t, v * 0.85, p * 1.05, false, -0.22);
      sliceHit(t + 0.05, v * 1.05, p * 0.95, true, 0.22);
      return;
    }
    sliceHit(t, v, p, false, rnd(-0.22, 0.22));
  };

  // удар по оберегу / щиту героя: сухое глухое рунное поглощение (без реверб-хвоста)
  S.heroShieldHit = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 240, f1: 140, t, dur: 0.14, peak: 0.24 * v, a: 0.003, lp: 550 });
    bell({ t: t + 0.006, f: 740 * rnd(0.95, 1.05), v: 0.22 * v, dur: 0.22, rv: 0.06, lp: 2200 });
    noise({ buf: 'pink', t, dur: 0.06, peak: 0.14 * v, a: 0.002, type: 'bandpass', f0: 1600, q: 1.8 });
  };
  // удар в неуязвимость (Дверь Нулла): тяжёлый глухой отскок стали от обсидиана
  S.immuneHit = ({ t = 0, v = 1 } = {}) => {
    const k = rnd(0.93, 1.07);
    osc({ type: 'sine', f0: 130 * k, f1: 68, t, dur: 0.12, peak: 0.28 * v, a: 0.002, lp: 340 });
    noise({ buf: 'pink', t, dur: 0.05, peak: 0.22 * v, a: 0.001, type: 'bandpass', f0: 1100 * k, q: 3.2, rev: 0.25 });
    osc({ type: 'triangle', f0: 620 * k, f1: 420 * k, t: t + 0.004, dur: 0.09, peak: 0.06 * v, a: 0.002, lp: 1200, rev: 0.3 });
  };
  // проки талантов в бою
  S.talProc = ({ t = 0, v = 1, kind = '' } = {}) => {
    if (kind === 'echo' || kind === 'phantom') {
      const hi = kind === 'phantom';
      noise({ buf: 'pink', t, dur: 0.09, peak: 0.22 * v, a: 0.002, type: 'bandpass', f0: hi ? 3200 : 2100, f1: 750, q: 1.4, rev: 0.45, pan: rnd(-0.4, 0.4) });
      osc({ type: 'sine', f0: hi ? 1320 : 880, f1: hi ? 660 : 440, t, dur: 0.14, peak: 0.04 * v, a: 0.003, rev: 0.5 });
    } else if (kind === 'bleedPop') {
      osc({ type: 'sine', f0: 105, f1: 34, t, dur: 0.26, peak: 0.44 * v, a: 0.003, lp: 420 });
      noise({ buf: 'pink', t, dur: 0.14, peak: 0.3 * v, a: 0.002, type: 'lowpass', f0: 1800, f1: 220, q: 1.1, rev: 0.22 });
    } else if (kind === 'boneNova') {
      for (let i = 0; i < 4; i++) noise({ buf: 'white', t: t + i * 0.025, dur: 0.04, peak: 0.2 * v, a: 0.001, type: 'bandpass', f0: rnd(1900, 3400), q: 5, pan: rnd(-0.6, 0.6) });
    } else if (kind === 'thorns' || kind === 'thornsNova') {
      const k = rnd(0.94, 1.08);
      noise({ buf: 'pink', t, dur: 0.05, peak: 0.18 * v, a: 0.001, type: 'bandpass', f0: 2800 * k, q: 2.6 });
      osc({ type: 'sine', f0: 1450 * k, f1: 920 * k, t, dur: 0.08, peak: 0.04 * v, a: 0.002 });
    } else if (kind === 'goldCrit') {
      coinTone(t, rnd(1.02, 1.2));
    }
  };
  // телеграфы уникальных механик Владык
  S.lordMech = ({ t = 0, v = 1, kind = '' } = {}) => {
    if (kind === 'noose') {
      noise({ buf: 'pink', t, dur: 0.38, peak: 0.22 * v, a: 0.04, type: 'bandpass', f0: 420, f1: 780, q: 4.5, rev: 0.4 });
      osc({ type: 'sawtooth', f0: 145, f1: 185, t, dur: 0.34, peak: 0.06 * v, a: 0.04, lp: 500, rev: 0.35 });
    } else if (kind === 'mire') {
      osc({ type: 'sine', f0: 95, f1: 52, t, dur: 0.55, peak: 0.28 * v, a: 0.08, lp: 260, rev: 0.5 });
      noise({ buf: 'brown', t, dur: 0.5, peak: 0.22 * v, a: 0.1, type: 'bandpass', f0: 320, f1: 140, q: 1.5, rev: 0.45 });
    } else if (kind === 'oath') {
      S.forgeHammer({ t, v: 0.65 * v, heavy: true });
      S.forgeHammer({ t: t + 0.09, v: 0.5 * v, heavy: false });
    } else if (kind === 'silence') {
      osc({ type: 'sine', f0: 360, f1: 62, t, dur: 0.48, peak: 0.24 * v, a: 0.02, lp: 650, rev: 0.7 });
      noise({ buf: 'pink', t, dur: 0.35, peak: 0.16 * v, a: 0.02, type: 'lowpass', f0: 2600, f1: 180, q: 0.9, rev: 0.6 });
    } else if (kind === 'door') {
      noise({ buf: 'brown', t, dur: 0.65, peak: 0.36 * v, a: 0.03, type: 'lowpass', f0: 420, f1: 95, q: 0.9, rev: 0.6 });
      osc({ type: 'sine', f0: 72, f1: 32, t: t + 0.14, dur: 0.48, peak: 0.48 * v, a: 0.005 });
    }
  };
  S.kill = ({ t = 0, v = 1, boss = false } = {}) => {
    noise({ t, dur: boss ? 0.9 : 0.42, peak: (boss ? 0.34 : 0.2) * v, a: 0.01, type: 'lowpass', f0: 1100, f1: 90, q: 0.8, buf: 'brown' });
    osc({ type: 'sine', f0: 280, f1: 60, t, dur: boss ? 0.8 : 0.4, peak: 0.3 * v, a: 0.004, rev: 0.2 });
    // душа уходит — тихий вздох вверх
    osc({ type: 'sine', f0: 520, f1: 1040, t: t + 0.08, dur: 0.5, peak: 0.05 * v, a: 0.12, rev: 0.6 });
    if (boss) {
      osc({ type: 'sine', f0: 95, f1: 28, t, dur: 1.5, peak: 0.7 * v, a: 0.005 });
      noise({ t, dur: 0.5, peak: 0.25 * v, a: 0.002, f0: 4200, f1: 900, q: 0.9, rev: 0.3 });
      for (const [i, m] of [43, 50, 55, 62].entries()) osc({ type: 'sawtooth', f0: note(m), t: t + 0.15 + i * 0.05, dur: 2.2, peak: 0.07 * v, a: 0.35, lp: 520, rev: 0.7, detune: rnd(-6, 6) });
    }
  };
  // A4: подъём скелета — сухой костяной щелчок + короткий «земляной» толчок
  S.bone = ({ t = 0, v = 1 } = {}) => {
    const k = rnd(0.92, 1.1);
    noise({ t, dur: 0.05, peak: 0.34 * v, a: 0.001, type: 'bandpass', f0: 2300 * k, q: 5 });
    noise({ t: t + 0.06, dur: 0.05, peak: 0.26 * v, a: 0.001, type: 'bandpass', f0: 3100 * k, q: 6 });
    osc({ type: 'triangle', f0: 190 * k, f1: 90, t, dur: 0.14, peak: 0.2 * v, a: 0.002, lp: 700 });
  };
  // D2: покупка таланта — короткий восходящий «звон» с лёгким шорохом
  S.talent = ({ t = 0, v = 1 } = {}) => {
    bell({ t, f: 523, v: 0.55 * v, dur: 0.5, rv: 0.4 });
    bell({ t: t + 0.07, f: 784, v: 0.45 * v, dur: 0.6, rv: 0.4 });
    noise({ t, dur: 0.06, peak: 0.1 * v, a: 0.002, type: 'bandpass', f0: 3200, q: 3 });
  };
  // Пробуждение ключевого узла / выбора 1-из-2 — гулкий соборный колокол и золотой аккорд
  S.talentKeystone = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 112, f1: 74, t, dur: 0.9, peak: 0.34 * v, a: 0.015, lp: 460, rev: 0.55 });
    [330, 440, 659, 880].forEach((f, i) => bell({ t: t + i * 0.065, f, v: 0.5 * v, dur: 1.35, rv: 0.65 }));
    noise({ t, dur: 0.24, peak: 0.1 * v, a: 0.03, type: 'bandpass', f0: 2400, f1: 5000, q: 2, rev: 0.4 });
  };
  // Сброс талантов — нисходящий звон и шорох рассеивающегося пепла
  S.talentRespec = ({ t = 0, v = 1 } = {}) => {
    [784, 587, 440, 330].forEach((f, i) => bell({ t: t + i * 0.05, f, v: 0.34 * v, dur: 0.6, rv: 0.5 }));
    noise({ t, dur: 0.38, peak: 0.16 * v, a: 0.02, type: 'bandpass', f0: 3400, f1: 600, q: 1.4, rev: 0.35 });
  };
  // D3: покупка улучшения Мемориала / Покровителей / Клейма — мгновенный рунный каменный удар + шёпот душ
  S.rune = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 108, f1: 68, t, dur: 0.55, peak: 0.30 * v, a: 0.005, lp: 420, rev: 0.35 });
    noise({ buf: 'pink', t, dur: 0.09, peak: 0.22 * v, a: 0.002, type: 'lowpass', f0: 1400, f1: 320, q: 0.8, rev: 0.25 });
    bell({ t: t + 0.015, f: 262, v: 0.48 * v, dur: 1.15, rv: 0.65, lp: 2400 });
    noise({ buf: 'pink', t: t + 0.04, dur: 0.45, peak: 0.06 * v, a: 0.1, type: 'bandpass', f0: 1650, q: 2.5, rev: 0.5 });
  };
  // D4: порог компаньона — нарастающий аккорд с вспышкой
  S.threshold = ({ t = 0, v = 1 } = {}) => {
    [261, 330, 392, 523].forEach((f, i) => bell({ t: t + i * 0.09, f, v: 0.55 * v, dur: 1.4, rv: 0.6 }));
    noise({ t, dur: 0.35, peak: 0.12 * v, a: 0.05, type: 'highpass', f0: 2200, q: 0.7 });
    osc({ type: 'sine', f0: 98, f1: 130, t, dur: 0.6, peak: 0.22 * v, a: 0.02, lp: 400 });
  };
  S.hurt = ({ t = 0, v = 1, frac = 0.1 } = {}) => {
    const k = clamp(0.4 + frac * 4, 0.4, 1.3);
    osc({ type: 'sine', f0: 95, f1: 42, t, dur: 0.2, peak: 0.38 * v * k, a: 0.003, lp: 500 });
    noise({ t, dur: 0.12, peak: 0.16 * v * k, a: 0.002, type: 'lowpass', f0: 900, f1: 220, q: 0.6, buf: 'brown' });
    osc({ type: 'sawtooth', f0: 140, f1: 90, t: t + 0.02, dur: 0.18, peak: 0.06 * v * k, a: 0.01, lp: 420 });
  };
  S.heartbeat = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 62, f1: 46, t, dur: 0.16, peak: 0.45 * v, a: 0.006 });
    osc({ type: 'sine', f0: 56, f1: 42, t: t + 0.2, dur: 0.18, peak: 0.34 * v, a: 0.006 });
  };
  S.die = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sawtooth', f0: 220, f1: 38, t, dur: 2.0, peak: 0.16 * v, a: 0.04, lp: 700, rev: 0.6 });
    osc({ type: 'sawtooth', f0: 221.5, f1: 37, t, dur: 2.0, peak: 0.12 * v, a: 0.04, lp: 700, rev: 0.6 });
    noise({ t, dur: 1.6, peak: 0.2 * v, a: 0.01, type: 'lowpass', f0: 1400, f1: 70, q: 0.7, buf: 'brown' });
    osc({ type: 'sine', f0: 52, f1: 30, t: t + 0.05, dur: 1.2, peak: 0.55 * v, a: 0.01 });
  };
  S.shield = ({ t = 0, v = 1 } = {}) => {            // щит босса разбит: удар, стекло, звон осколков
    osc({ type: 'sine', f0: 190, f1: 48, t, dur: 0.45, peak: 0.5 * v, a: 0.002, lp: 600 });
    noise({ t, dur: 0.14, peak: 0.34 * v, a: 0.001, type: 'bandpass', f0: 900, q: 0.7 });
    noise({ t, dur: 0.55, peak: 0.3 * v, a: 0.001, type: 'highpass', f0: 3400, q: 0.5, rev: 0.5 });
    for (let i = 0; i < 9; i++) bell({ t: t + 0.03 + i * rnd(0.025, 0.06), f: rnd(2400, 5200), v: rnd(0.16, 0.34) * v, dur: rnd(0.25, 0.6), rv: 0.5 });
  };
  S.shieldUp = ({ t = 0, v = 1 } = {}) => {          // купол собирается: восходящий мерцающий звон
    [440, 587, 784, 1047].forEach((f, i) => bell({ t: t + i * 0.07, f, v: 0.4 * v, dur: 0.9, rv: 0.6 }));
    osc({ type: 'sine', f0: 120, f1: 220, t, dur: 0.5, peak: 0.14 * v, a: 0.05, lp: 500 });
  };
  S.shieldTink = ({ t = 0, v = 1, pierce = false } = {}) => {   // удар по куполу: «тинк»; пробивающий громче и ниже
    bell({ t, f: (pierce ? 1320 : 1900) * rnd(0.95, 1.05), v: (pierce ? 0.5 : 0.28) * v, dur: pierce ? 0.5 : 0.25, rv: 0.3 });
    if (pierce) osc({ type: 'sine', f0: 160, f1: 90, t, dur: 0.18, peak: 0.2 * v, a: 0.002, lp: 500 });
  };

  S.cast = ({ t = 0, v = 1, id = '' } = {}) => {
    if (id === 'bloodoath') {                              // клятва на крови: удар стали + гулкий пульс
      osc({ type: 'sawtooth', f0: 95, f1: 58, t, dur: 0.65, peak: 0.22 * v, a: 0.02, lp: 520, rev: 0.35 });
      bell({ t: t + 0.02, f: 420, v: 0.55 * v, dur: 0.75, rv: 0.35 });
      S.heartbeat({ t: t + 0.08, v: 1.0 * v });
    } else if (id === 'rift') {                            // разлом Бездны: треск пустоты + фиолетовый звон
      osc({ type: 'sawtooth', f0: 260, f1: 54, t, dur: 0.55, peak: 0.26 * v, a: 0.008, lp: 1200, rev: 0.5 });
      noise({ t, dur: 0.28, peak: 0.22 * v, a: 0.002, f0: 4200, f1: 700, q: 2.2, rev: 0.4 });
      bell({ t: t + 0.04, f: 528, v: 0.65 * v, dur: 1.1, rv: 0.6 });
    } else if (id === 'shadowstep') {                      // шаг сквозь тень: два быстрых росчерка кинжала
      noise({ t, dur: 0.14, peak: 0.2 * v, a: 0.002, f0: 3600, f1: 1200, q: 1.4, rev: 0.25 });
      noise({ t: t + 0.11, dur: 0.16, peak: 0.22 * v, a: 0.002, f0: 4600, f1: 1600, q: 1.6, rev: 0.3 });
      bell({ t: t + 0.09, f: 1180, v: 0.38 * v, dur: 0.5, rv: 0.35 });
    } else if (id === 'rage') {                                   // рык берсерка
      osc({ type: 'sawtooth', f0: 70, f1: 150, t, dur: 0.55, peak: 0.2 * v, a: 0.05, lp: 700, rev: 0.25 });
      osc({ type: 'square', f0: 72, f1: 148, t, dur: 0.5, peak: 0.07 * v, a: 0.05, lp: 500 });
      noise({ t, dur: 0.5, peak: 0.16 * v, a: 0.05, f0: 300, f1: 1800, q: 0.9 });
    } else if (id === 'crush') {                           // сокрушение: тяжёлый удар
      osc({ type: 'sine', f0: 120, f1: 24, t, dur: 0.8, peak: 0.6 * v, a: 0.003 });
      noise({ t, dur: 0.35, peak: 0.28 * v, a: 0.001, type: 'lowpass', f0: 5000, f1: 300, q: 0.7, rev: 0.2 });
      noise({ t, dur: 0.12, peak: 0.25 * v, a: 0.001, type: 'highpass', f0: 4000 });
      bell({ t: t + 0.01, f: 220, v: 0.8 * v, dur: 1.2, rv: 0.5 });
    } else if (id === 'greed') {                           // каскад монет
      for (let i = 0; i < 9; i++) coinTone(i * 0.055 + rnd(0, 0.02), rnd(0.8, 1.5));
      noise({ t: 0.05, dur: 0.5, peak: 0.04 * v, a: 0.1, f0: 7000, q: 2, rev: 0.5 });
    } else if (id === 'breath') {                          // тёплый свет + два удара сердца
      for (const m of [57, 64, 69]) osc({ type: 'sine', f0: note(m), t, dur: 1.5, peak: 0.1 * v, a: 0.25, rev: 0.7 });
      osc({ type: 'triangle', f0: note(81), t: t + 0.2, dur: 1.2, peak: 0.05 * v, a: 0.3, rev: 0.8 });
      S.heartbeat({ t: t + 0.1, v: 0.9 * v }); S.heartbeat({ t: t + 0.75, v: 0.7 * v });
    } else if (id === 'rise') {                            // кости гремят, хор глухой
      for (let i = 0; i < 7; i++) noise({ t: i * 0.05 + rnd(0, 0.03), dur: 0.05, peak: 0.16 * v, a: 0.001, f0: rnd(1400, 3200), q: 4 });
      for (const m of [38, 45, 50]) osc({ type: 'sawtooth', f0: note(m), t: 0.2 + t, dur: 1.4, peak: 0.07 * v, a: 0.3, lp: 480, rev: 0.7, detune: rnd(-8, 8) });
    } else if (id === 'karma') {                           // кара: звон суда
      bell({ t, f: 330, v: 1.1 * v, dur: 2.2, rv: 0.6 });
      osc({ type: 'sawtooth', f0: 55, f1: 40, t, dur: 1.2, peak: 0.12 * v, a: 0.05, lp: 300 });
      noise({ t, dur: 0.25, peak: 0.18 * v, a: 0.001, f0: 3000, f1: 800, q: 2 });
    } else {
      S.special({ t, v });
    }
  };
  S.special = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'triangle', f0: 700, f1: 1400, t, dur: 0.18, peak: 0.09 * v, a: 0.004, rev: 0.4 });
    osc({ type: 'sine', f0: 1400, f1: 2100, t: t + 0.07, dur: 0.22, peak: 0.07 * v, a: 0.004, rev: 0.5 });
  };
  S.sacrifice = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 80, f1: 38, t, dur: 0.6, peak: 0.55 * v, a: 0.004 });
    noise({ t, dur: 0.9, peak: 0.09 * v, a: 0.25, f0: 2500, f1: 5200, q: 4, hp: 1500, rev: 0.6 });
    bell({ t: t + 0.05, f: 196, v: 0.8 * v, dur: 1.8, rv: 0.7 });
  };

  // ---------------------------------------------------------------- ДОБЫЧА / ПРОГРЕСС
  S.coin = ({ t = 0, v = 1 } = {}) => {
    const p = rnd(0.9, 1.25);
    osc({ type: 'sine', f0: 1568 * p, t, dur: 0.15, peak: 0.12 * v, a: 0.002, rev: 0.08 });
    osc({ type: 'sine', f0: 2349 * p, t: t + 0.04, dur: 0.2, peak: 0.09 * v, a: 0.002, rev: 0.12 });
    noise({ t, dur: 0.02, peak: 0.05 * v, a: 0.001, type: 'highpass', f0: 6000 });
  };
  S.loot = ({ t = 0, v = 1, rarity = 'common' } = {}) => {
    if (rarity === 'common') {
      noise({ t, dur: 0.05, peak: 0.12 * v, a: 0.001, f0: 1100, q: 3 });
      osc({ type: 'triangle', f0: 520, f1: 440, t, dur: 0.09, peak: 0.07 * v, a: 0.002 });
    } else if (rarity === 'magic') {
      bell({ t, f: note(76), v: 0.72 * v, dur: 0.85, rv: 0.35 });
    } else if (rarity === 'rare') {
      bell({ t, f: note(81), v: 0.9 * v, dur: 1.0, rv: 0.4 });
      bell({ t: t + 0.07, f: note(85), v: 0.65 * v, dur: 0.95, rv: 0.4 });
    } else if (rarity === 'epic') {
      [76, 80, 83, 88].forEach((m, i) => bell({ t: t + i * 0.08, f: note(m), v: 0.75 * v, dur: 1.2, rv: 0.5 }));
    } else if (rarity === 'legendary') {
      [69, 73, 76, 81, 85].forEach((m, i) => bell({ t: t + i * 0.09, f: note(m), v: 0.85 * v, dur: 1.8, rv: 0.6 }));
      osc({ type: 'sine', f0: 55, f1: 40, t, dur: 1.2, peak: 0.4 * v, a: 0.01 });
      noise({ t, dur: 1.2, peak: 0.05 * v, a: 0.3, f0: 6500, q: 3, rev: 0.7 });
    } else {                                              // реликвия — зловещий колокол
      bell({ t, f: 164.8, v: 1.3 * v, dur: 3.2, rv: 0.8 });
      osc({ type: 'sawtooth', f0: 41, f1: 36, t, dur: 2.2, peak: 0.12 * v, a: 0.3, lp: 240, rev: 0.6 });
      noise({ t, dur: 1.6, peak: 0.06 * v, a: 0.5, f0: 1800, f1: 3500, q: 5, rev: 0.8 });
    }
  };
  S.lvl = ({ t = 0, v = 1 } = {}) => {
    [69, 73, 76, 81].forEach((m, i) => {
      osc({ type: 'triangle', f0: note(m), t: t + i * 0.09, dur: 0.9, peak: 0.1 * v, a: 0.01, rev: 0.5 });
      osc({ type: 'sine', f0: note(m + 12), t: t + i * 0.09, dur: 0.8, peak: 0.05 * v, a: 0.01, rev: 0.6 });
    });
  };
  S.trial = ({ t = 0, v = 1 } = {}) => { bell({ t, f: note(79), v: v, dur: 1.4, rv: 0.5 }); bell({ t: t + 0.14, f: note(86), v: 0.8 * v, dur: 1.6, rv: 0.6 }); };
  S.secondChance = ({ t = 0, v = 1 } = {}) => {
    S.heartbeat({ t, v: 1.1 * v }); S.heartbeat({ t: t + 0.55, v: 1.1 * v });
    noise({ t: t + 0.2, dur: 0.8, peak: 0.12 * v, a: 0.25, f0: 800, f1: 2600, q: 1.2, rev: 0.5 });
    for (const m of [57, 64, 69]) osc({ type: 'sine', f0: note(m), t: t + 0.4, dur: 1.4, peak: 0.07 * v, a: 0.2, rev: 0.7 });
  };
  S.curse = ({ t = 0, v = 1 } = {}) => {
    for (const m of [45, 51, 57]) osc({ type: 'sawtooth', f0: note(m), t, dur: 1.8, peak: 0.07 * v, a: 0.1, lp: 600, rev: 0.7 });
    bell({ t: t + 0.05, f: 233, v: 1.1 * v, dur: 2.4, rv: 0.7 });
  };
  S.relic = ({ t = 0, v = 1 } = {}) => S.loot({ t, v, rarity: 'relic' });
  // ---- окна добычи: нарастание → удар → музыка (подгоняется под картинку dropfx.js) ----
  function bell3({ t = 0, f = 880, v = 1, dur = 1.8, rv = 0.6 }) {      // лёгкий колокольчик: три обертона вместо пяти
    for (const [m, a] of [[1, 1], [2.01, 0.45], [3.9, 0.2]]) osc({ f0: f * m, t, dur: dur / (0.6 + m * 0.4), peak: 0.11 * v * a, a: 0.002, rev: rv });
  }
  const DROP_IMP = { epic: 0.55, legendary: 1.05, mythic: 1.35, mythic_plus: 1.65, relic: 1.6 };
  S.dropRiser = ({ t = 0, v = 1, tier = 'epic' } = {}) => {
    const d = DROP_IMP[tier] || 0.55;
    const isMyth = tier === 'mythic' || tier === 'mythic_plus';
    noise({ t, dur: d + 0.04, peak: (isMyth ? 1.55 : 1.3) * v, a: d * 0.92, f0: isMyth ? 180 : 250, f1: tier === 'epic' ? 4200 : isMyth ? 7200 : 6500, q: isMyth ? 2.2 : 1.6, rev: 0.35 });
    osc({ type: 'sawtooth', f0: note(isMyth ? 30 : tier === 'relic' ? 33 : 40), f1: note(isMyth ? 42 : tier === 'relic' ? 45 : 52), t, dur: d + 0.04, peak: (isMyth ? 0.15 : 0.11) * v, a: d * 0.9, lp: 800, rev: 0.45 });
    if (tier !== 'epic') osc({ type: 'sine', f0: isMyth ? 220 : 300, f1: isMyth ? 1800 : 1500, t, dur: d + 0.04, peak: 0.045 * v, a: d * 0.95, rev: 0.65 });
  };
  S.dropImpact = ({ t = 0, v = 1, tier = 'epic' } = {}) => {
    if (tier === 'epic') {
      osc({ type: 'sine', f0: 100, f1: 38, t, dur: 0.9, peak: 0.6 * v, a: 0.004 });
      noise({ t, dur: 0.6, peak: 0.3 * v, a: 0.002, type: 'lowpass', f0: 4200, f1: 400, q: 0.7, rev: 0.4 });
      [64, 71, 76, 83].forEach((m, i) => bell3({ t: t + 0.03 + i * 0.07, f: note(m), v: 0.8 * v, dur: 1.6, rv: 0.55 }));
      for (const m of [52, 59, 64]) osc({ type: 'triangle', f0: note(m), t, dur: 2.2, peak: 0.05 * v, a: 0.25, rev: 0.8 });
    } else if (tier === 'legendary') {
      osc({ type: 'sine', f0: 62, f1: 26, t, dur: 1.9, peak: 0.85 * v, a: 0.004 });
      noise({ t, dur: 1.2, peak: 0.4 * v, a: 0.002, type: 'lowpass', f0: 5200, f1: 300, q: 0.7, rev: 0.5 });
      [45, 52, 57, 61, 64].forEach((m, i) => osc({ type: 'sawtooth', f0: note(m), t: t + i * 0.025, dur: 2.8, peak: 0.055 * v, a: 0.14, lp: 950, rev: 0.6, detune: rnd(-7, 7) }));
      [57, 64, 69, 73, 76].forEach((m) => osc({ type: 'triangle', f0: note(m), t: t + 0.1, dur: 3.4, peak: 0.05 * v, a: 0.5, rev: 0.85 }));
      [81, 85, 88, 93].forEach((m, i) => bell3({ t: t + 0.12 + i * 0.1, f: note(m), v: 0.85 * v, dur: 2, rv: 0.65 }));
      [93, 88, 85, 88, 93, 97].forEach((m, i) => bell3({ t: t + 1.0 + i * 0.2, f: note(m), v: 0.55 * v, dur: 1.8, rv: 0.7 }));   // победный напев
    } else if (tier === 'mythic' || tier === 'mythic_plus') {
      const plus = tier === 'mythic_plus';
      // сейсмический раскол бездны + хруст обсидиана + соборный колокол + тёмный хор
      osc({ type: 'sine', f0: plus ? 52 : 58, f1: 20, t, dur: plus ? 2.8 : 2.2, peak: (plus ? 1.05 : 0.92) * v, a: 0.003 });
      noise({ t, dur: 0.45, peak: 0.5 * v, a: 0.001, type: 'highpass', f0: 2600, rev: 0.55 });
      noise({ t, dur: 1.8, peak: 0.44 * v, a: 0.004, type: 'lowpass', f0: 4600, f1: 180, q: 0.9, buf: 'brown', rev: 0.6 });
      bell({ t, f: note(40), v: (plus ? 1.6 : 1.35) * v, dur: 4.2, rv: 0.88 });
      if (plus) bell({ t: t + 0.45, f: note(47), v: 1.2 * v, dur: 3.8, rv: 0.88 });
      [36, 43, 48, 51, 55].forEach((m, i) => osc({ type: 'sawtooth', f0: note(m), t: t + i * 0.03, dur: plus ? 4.2 : 3.4, peak: 0.075 * v, a: 0.22, lp: 580, rev: 0.78, detune: rnd(-8, 8) }));
      [60, 63, 67, 72].forEach((m) => osc({ type: 'triangle', f0: note(m), t: t + 0.16, dur: 3.9, peak: 0.055 * v, a: 0.6, rev: 0.9 }));
      (plus ? [79, 84, 87, 91, 96] : [79, 84, 87, 91]).forEach((m, i) => bell3({ t: t + 0.22 + i * 0.14, f: note(m), v: 0.78 * v, dur: 2.3, rv: 0.78 }));
    } else {                                                // реликвия: погребальный звон и хор
      osc({ type: 'sine', f0: 48, f1: 22, t, dur: 2.6, peak: 0.95 * v, a: 0.004 });
      noise({ t, dur: 1.5, peak: 0.35 * v, a: 0.002, type: 'lowpass', f0: 3600, f1: 200, q: 0.8, buf: 'brown', rev: 0.5 });
      bell({ t, f: 82.4, v: 1.5 * v, dur: 4, rv: 0.85 });
      bell({ t: t + 0.9, f: 110, v: 1.1 * v, dur: 3.6, rv: 0.85 });
      [38, 45, 50, 51].forEach((m) => osc({ type: 'sawtooth', f0: note(m), t, dur: 3.8, peak: 0.08 * v, a: 0.3, lp: 430, rev: 0.7, detune: rnd(-9, 9) }));
      [50, 57, 62, 65, 69].forEach((m) => osc({ type: 'triangle', f0: note(m), t: t + 0.15, dur: 4.2, peak: 0.05 * v, a: 0.7, rev: 0.9 }));
      noise({ t: t + 0.1, dur: 2.2, peak: 0.45 * v, a: 0.7, f0: 1800, f1: 900, q: 5, rev: 0.85 });
      [88, 85, 81, 76, 73, 69].forEach((m, i) => bell3({ t: t + 0.5 + i * 0.28, f: note(m), v: 0.6 * v, dur: 2.2, rv: 0.8 }));
    }
  };
  S.dropReady = ({ t = 0, v = 1 } = {}) => { bell3({ t, f: note(84), v: 0.5 * v, dur: 1.2, rv: 0.6 }); };
  S.dropClose = ({ t = 0, v = 1 } = {}) => { noise({ t, dur: 0.4, peak: 0.9 * v, a: 0.05, f0: 3200, f1: 500, q: 0.9, rev: 0.3 }); osc({ type: 'sine', f0: 200, f1: 80, t, dur: 0.3, peak: 0.2 * v, a: 0.004 }); };
  S.zone = ({ t = 0, v = 1, boss = false } = {}) => {
    noise({ t, dur: 0.45, peak: 1.1 * v, a: 0.12, f0: 260, f1: 900, q: 0.8 });
  };
  S.bossRoar = ({ t = 0, v = 1 } = {}) => {               // появление босса: удар земли, рык, хор
    osc({ type: 'sine', f0: 62, f1: 26, t: t + 0.28, dur: 1.4, peak: 0.85 * v, a: 0.004 });
    noise({ t: t + 0.28, dur: 1.5, peak: 0.42 * v, a: 0.02, type: 'lowpass', f0: 420, f1: 50, q: 0.8, buf: 'brown', rev: 0.4 });
    noise({ t: t + 0.28, dur: 0.32, peak: 0.3 * v, a: 0.001, type: 'highpass', f0: 3000, rev: 0.4 });
    noise({ t, dur: 0.6, peak: 1.2 * v, a: 0.18, f0: 300, f1: 1700, q: 3, rev: 0.4 });                      // скрежет подъёма
    for (const [i, m] of [38, 45, 50, 57].entries()) osc({ type: 'sawtooth', f0: note(m), t: t + i * 0.05, dur: 2.4, peak: 0.075 * v, a: 0.7, lp: 520, rev: 0.7, detune: rnd(-9, 9) });
    osc({ type: 'sawtooth', f0: 58, f1: 52, t, dur: 2.0, peak: 0.16 * v, a: 0.55, lp: 360, rev: 0.6 });
    bell({ t: t + 0.3, f: 98, v: 1.2 * v, dur: 3, rv: 0.8 });
  };
  // C2: мотив Владыки — своя последовательность нот и тембр (myrna — почти беззвучный)
  S.lordMotif = ({ t = 0, v = 1, notes = [110, 98], wave = 'sine', hush = false } = {}) => {
    notes.forEach((f, i) => {
      const at = t + 0.5 + i * (hush ? 0.7 : 0.42);
      osc({ type: wave, f0: f, t: at, dur: hush ? 2.2 : 1.6, peak: (hush ? 0.05 : 0.16) * v, a: hush ? 0.9 : 0.05, lp: hush ? 900 : 1400, rev: 0.8 });
      if (!hush) bell({ t: at, f: f * 2, v: 0.5 * v, dur: 2.2, rv: 0.8 });
    });
  };
  S.bossSting = ({ t = 0, v = 1 } = {}) => {              // низкий рог + удар в пустоту
    osc({ type: 'sawtooth', f0: 58, f1: 54, t, dur: 1.9, peak: 0.2 * v, a: 0.5, lp: 380, rev: 0.6 });
    osc({ type: 'sawtooth', f0: 87.3, f1: 81, t, dur: 1.9, peak: 0.12 * v, a: 0.6, lp: 360, rev: 0.6 });
    osc({ type: 'sine', f0: 60, f1: 30, t: t + 0.55, dur: 0.9, peak: 0.6 * v, a: 0.004 });
    noise({ t: t + 0.55, dur: 0.3, peak: 0.15 * v, a: 0.002, type: 'lowpass', f0: 1800, f1: 200, q: 0.7, rev: 0.4 });
  };
  S.story = ({ t = 0, v = 1 } = {}) => {                  // шелест страницы + далёкая нота
    noise({ t, dur: 0.22, peak: 0.1 * v, a: 0.03, f0: 2200, f1: 6500, q: 0.8, hp: 1200 });
    osc({ type: 'sine', f0: note(57), t: t + 0.08, dur: 1.4, peak: 0.07 * v, a: 0.12, rev: 0.8 });
    osc({ type: 'sine', f0: note(60), t: t + 0.2, dur: 1.4, peak: 0.05 * v, a: 0.14, rev: 0.8 });
  };
  S.crossroad = ({ t = 0, v = 1 } = {}) => {
    noise({ t, dur: 0.5, peak: 0.1 * v, a: 0.1, f0: 400, f1: 1600, q: 1, rev: 0.4 });
    bell({ t: t + 0.1, f: 262, v: 0.7 * v, dur: 1.6, rv: 0.7 }); bell({ t: t + 0.3, f: 392, v: 0.6 * v, dur: 1.8, rv: 0.7 });
  };
  S.classOpen = ({ t = 0, v = 1 } = {}) => {              // гонг
    bell({ t, f: 110, v: 1.4 * v, dur: 3, rv: 0.8 });
    osc({ type: 'sine', f0: 55, f1: 50, t, dur: 2, peak: 0.3 * v, a: 0.01 });
  };

  // экран смерти: тиканье отсчёта душ и финальный колокольчик
  S.deathTick = ({ t = 0, v = 1, k = 0 } = {}) => {
    const f = 520 * Math.pow(2, k * 7 / 12);
    osc({ type: 'triangle', f0: f, t, dur: 0.12, peak: 0.1 * v, a: 0.002, rev: 0.3 });
    noise({ t, dur: 0.02, peak: 0.07 * v, a: 0.001, type: 'highpass', f0: 5000 });
  };
  S.deathChime = ({ t = 0, v = 1, rich = true } = {}) => {
    bell({ t, f: rich ? 220 : 196, v: 1.1 * v, dur: 3.2, rv: 0.85 });
    if (rich) { bell({ t: t + 0.12, f: 330, v: 0.7 * v, dur: 2.8, rv: 0.85 }); osc({ type: 'sine', f0: 55, f1: 46, t, dur: 1.8, peak: 0.3 * v, a: 0.02 }); }
  };

  // угасание: тихий выдох, нисходящий шёпот и далёкий колокол
  S.fadeOpen = ({ t = 0, v = 1 } = {}) => {
    noise({ t, dur: 2.6, peak: 0.12 * v, a: 0.6, f0: 2400, f1: 300, q: 0.8, rev: 0.7 });
    osc({ type: 'sine', f0: 196, f1: 98, t, dur: 2.8, peak: 0.12 * v, a: 0.4 });
    bell({ t: t + 0.4, f: 147, v: 0.7 * v, dur: 3.4, rv: 0.9 });
  };
  S.fadeEnd = ({ t = 0, v = 1 } = {}) => {
    bell({ t, f: 294, v: 0.8 * v, dur: 3, rv: 0.9 }); bell({ t: t + 0.18, f: 440, v: 0.5 * v, dur: 3, rv: 0.9 });
  };
  // перерождение: удар горна, нарастающий жар и аккорд колоколов
  S.rebirthOpen = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 80, f1: 34, t, dur: 1.6, peak: 0.5 * v, a: 0.005 });
    noise({ t, dur: 1.4, peak: 0.2 * v, a: 0.02, f0: 6000, f1: 200, q: 0.7, rev: 0.6 });
    noise({ t: t + 0.1, dur: 2.2, peak: 0.08 * v, a: 1.2, f0: 300, f1: 2800, q: 1.2, rev: 0.6 });
  };
  S.rebirthEnd = ({ t = 0, v = 1 } = {}) => {
    bell({ t, f: 165, v: 1.2 * v, dur: 3.6, rv: 0.85 }); bell({ t: t + 0.1, f: 247, v: 0.8 * v, dur: 3.2, rv: 0.85 });
    bell({ t: t + 0.22, f: 330, v: 0.7 * v, dur: 3, rv: 0.85 }); bell({ t: t + 0.4, f: 494, v: 0.5 * v, dur: 2.8, rv: 0.85 });
  };

  // ---------------------------------------------------------------- КУЗНЯ
  // Удар молота по наковальне (заточка, ковка, перековка)
  S.forgeHammer = ({ t = 0, v = 1, heavy = false } = {}) => {
    const k = rnd(0.95, 1.06) * (heavy ? 0.88 : 1);
    osc({ type: 'sine', f0: 148 * k, f1: 48, t, dur: heavy ? 0.22 : 0.16, peak: 0.42 * v, a: 0.002, lp: 520 });
    noise({ buf: 'pink', t, dur: 0.045, peak: 0.34 * v, a: 0.001, type: 'bandpass', f0: 2600 * k, f1: 1100, q: 1.2, rev: 0.2 });
    const base = 1140 * k;
    for (const [m, a, d] of [[1, 1.0, 0.48], [1.47, 0.58, 0.36], [2.14, 0.36, 0.26], [3.08, 0.2, 0.18]]) {
      osc({ type: 'sine', f0: base * m, t: t + 0.002, dur: d * (heavy ? 1.25 : 1), peak: 0.065 * v * a, a: 0.001, rev: 0.38 });
    }
  };
  // Закалка стали — успех: удар молота + шипение в масле + благородный отзвук клинка
  S.forgeTemperOk = ({ t = 0, v = 1 } = {}) => {
    S.forgeHammer({ t, v: 0.92 * v, heavy: true });
    noise({ buf: 'pink', t: t + 0.04, dur: 0.38, peak: 0.24 * v, a: 0.015, type: 'bandpass', f0: 3400, f1: 880, q: 1.1, hp: 700, rev: 0.35 });
    bell({ t: t + 0.07, f: 440, v: 0.42 * v, dur: 1.1, rv: 0.55, lp: 2800 });
  };
  // Закалка стали — неудача: сухой треск металла и глухое остывание (без победного звона)
  S.forgeTemperFail = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 115, f1: 38, t, dur: 0.24, peak: 0.34 * v, a: 0.003, lp: 320 });
    noise({ buf: 'white', t, dur: 0.035, peak: 0.28 * v, a: 0.001, type: 'bandpass', f0: 2900, q: 3.5 });
    noise({ buf: 'pink', t: t + 0.025, dur: 0.34, peak: 0.18 * v, a: 0.01, type: 'lowpass', f0: 1400, f1: 240, q: 0.9, rev: 0.25 });
    osc({ type: 'triangle', f0: 220, f1: 148, t: t + 0.02, dur: 0.26, peak: 0.08 * v, a: 0.004, lp: 650, rev: 0.3 });
  };
  // Гравировка рун / перековка аффиксов: резец по холодной стали + мгновенный рунный отзвук
  S.forgeRune = ({ t = 0, v = 1 } = {}) => {
    const k = rnd(0.95, 1.06);
    noise({ buf: 'pink', t, dur: 0.065, peak: 0.24 * v, a: 0.002, type: 'bandpass', f0: 4100 * k, f1: 1700, q: 2.2, hp: 1100, rev: 0.25 });
    osc({ type: 'sine', f0: 122 * k, f1: 66, t: t + 0.015, dur: 0.32, peak: 0.28 * v, a: 0.004, lp: 420, rev: 0.3 });
    bell({ t: t + 0.02, f: 330 * k, v: 0.44 * v, dur: 0.95, rv: 0.55, lp: 2600 });
  };

  // ---------------------------------------------------------------- ИНТЕРФЕЙС (обсидиан, кованая сталь, фолиант)
  S.uiClick = ({ t = 0, v = 1 } = {}) => {
    const k = rnd(0.94, 1.06);
    osc({ type: 'sine', f0: 250 * k, f1: 115, t, dur: 0.022, peak: 0.13 * v, a: 0.001, lp: 600 });
    noise({ buf: 'brown', t, dur: 0.02, peak: 0.14 * v, a: 0.001, type: 'lowpass', f0: 560 * k, q: 0.8 });
    noise({ buf: 'pink', t, dur: 0.012, peak: 0.09 * v, a: 0.001, type: 'bandpass', f0: 3100 * k, q: 2.4 });
  };
  S.uiTab = ({ t = 0, v = 1 } = {}) => {
    const k = rnd(0.96, 1.04);
    noise({ buf: 'pink', t, dur: 0.055, peak: 0.11 * v, a: 0.004, type: 'bandpass', f0: 1450 * k, f1: 820, q: 1.4 });
    osc({ type: 'sine', f0: 165 * k, f1: 96, t, dur: 0.04, peak: 0.12 * v, a: 0.002, lp: 420 });
  };
  S.uiSlide = ({ t = 0, v = 1, open = true } = {}) => {
    noise({ buf: 'pink', t, dur: 0.09, peak: 0.08 * v, a: 0.01, type: 'bandpass', f0: open ? 720 : 1280, f1: open ? 1280 : 680, q: 1.2 });
    osc({ type: 'sine', f0: open ? 110 : 145, f1: open ? 145 : 100, t, dur: 0.07, peak: 0.08 * v, a: 0.008, lp: 350 });
  };
  S.uiLock = ({ t = 0, v = 1, locked = true } = {}) => {
    const p = locked ? 0.92 : 1.12;
    noise({ buf: 'pink', t, dur: 0.016, peak: 0.14 * v, a: 0.001, type: 'bandpass', f0: 2600 * p, q: 3.5 });
    osc({ type: 'sine', f0: 190 * p, f1: 110 * p, t, dur: 0.03, peak: 0.16 * v, a: 0.001 });
    noise({ buf: 'pink', t: t + 0.032, dur: 0.02, peak: 0.16 * v, a: 0.001, type: 'bandpass', f0: 3400 * p, q: 4 });
  };
  S.uiZoneNav = ({ t = 0, v = 1, dir = 1 } = {}) => {
    const p = dir >= 0 ? 1.08 : 0.9;
    osc({ type: 'sine', f0: 145 * p, f1: 88 * p, t, dur: 0.05, peak: 0.14 * v, a: 0.002, lp: 420 });
    noise({ buf: 'pink', t, dur: 0.04, peak: 0.09 * v, a: 0.002, type: 'bandpass', f0: 1800 * p, q: 1.8 });
  };
  S.uiBuy = ({ t = 0, v = 1, multi = false } = {}) => {
    osc({ type: 'sine', f0: 112, f1: 68, t, dur: 0.11, peak: 0.22 * v, a: 0.002, lp: 380 });
    noise({ buf: 'pink', t, dur: 0.04, peak: 0.08 * v, a: 0.001, type: 'bandpass', f0: 1700, q: 1.8 });
    const n = multi ? 3 : 1;
    for (let i = 0; i < n; i++) coinTone(t + 0.018 + i * 0.042, rnd(0.88, 1.08));
  };
  S.uiEquip = ({ t = 0, v = 1, best = false } = {}) => {
    const k = rnd(0.95, 1.05);
    osc({ type: 'sine', f0: 140 * k, f1: 72, t, dur: 0.08, peak: 0.2 * v, a: 0.002, lp: 450 });
    noise({ buf: 'pink', t, dur: 0.045, peak: 0.16 * v, a: 0.002, type: 'bandpass', f0: 2400 * k, f1: 1400, q: 2.2 });
    osc({ type: 'sine', f0: 1680 * k, t: t + 0.012, dur: 0.14, peak: 0.045 * v, a: 0.002, rev: 0.25 });
    if (best) {
      osc({ type: 'sine', f0: 2240 * k, t: t + 0.045, dur: 0.18, peak: 0.04 * v, a: 0.002, rev: 0.3 });
    }
  };
  S.uiUnequip = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 120, f1: 76, t, dur: 0.06, peak: 0.14 * v, a: 0.002, lp: 380 });
    noise({ buf: 'pink', t, dur: 0.04, peak: 0.11 * v, a: 0.002, type: 'bandpass', f0: 1450, f1: 900, q: 1.6 });
  };
  S.uiSell = ({ t = 0, v = 1, all = false } = {}) => {
    const n = all ? 4 : 2;
    for (let i = 0; i < n; i++) coinTone(t + i * 0.045 + rnd(0, 0.012), rnd(0.9, 1.18));
    noise({ buf: 'pink', t, dur: 0.04, peak: 0.06 * v, a: 0.002, type: 'highpass', f0: 4200 });
  };
  S.uiMelt = ({ t = 0, v = 1, all = false } = {}) => {
    const dur = all ? 0.45 : 0.28;
    osc({ type: 'sine', f0: 96, f1: 48, t, dur: dur * 0.8, peak: 0.24 * v, a: 0.01, lp: 300 });
    noise({ buf: 'brown', t, dur, peak: 0.22 * v, a: 0.02, type: 'lowpass', f0: 520, f1: 160, q: 0.8, rev: 0.25 });
    noise({ buf: 'pink', t: t + 0.02, dur: dur * 0.9, peak: 0.16 * v, a: 0.015, type: 'bandpass', f0: 2900, f1: 950, q: 1.2, hp: 750, rev: 0.3 });
  };
  S.uiOpen = ({ t = 0, v = 1 } = {}) => {
    noise({ buf: 'brown', t, dur: 0.22, peak: 0.14 * v, a: 0.035, type: 'lowpass', f0: 220, f1: 480, q: 0.8, rev: 0.2 });
    noise({ buf: 'pink', t, dur: 0.18, peak: 0.08 * v, a: 0.025, type: 'bandpass', f0: 900, f1: 1550, q: 1.1, rev: 0.22 });
    osc({ type: 'sine', f0: 92, f1: 132, t, dur: 0.16, peak: 0.1 * v, a: 0.02, lp: 300 });
  };
  S.uiClose = ({ t = 0, v = 1 } = {}) => {
    noise({ buf: 'brown', t, dur: 0.16, peak: 0.12 * v, a: 0.01, type: 'lowpass', f0: 440, f1: 160, q: 0.8 });
    osc({ type: 'sine', f0: 126, f1: 72, t, dur: 0.12, peak: 0.11 * v, a: 0.005, lp: 280 });
  };
  S.uiChoice = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 88, f1: 52, t, dur: 0.28, peak: 0.3 * v, a: 0.004, lp: 320 });
    bell({ t: t + 0.018, f: 220, v: 0.52 * v, dur: 1.25, rv: 0.58, lp: 2400 });
  };
  S.uiRitual = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 76, f1: 34, t, dur: 0.75, peak: 0.44 * v, a: 0.006, lp: 260, rev: 0.45 });
    noise({ buf: 'pink', t, dur: 0.55, peak: 0.14 * v, a: 0.03, type: 'bandpass', f0: 1200, f1: 360, q: 1.0, rev: 0.45 });
    bell({ t: t + 0.025, f: 164.8, v: 0.75 * v, dur: 1.9, rv: 0.72, lp: 2200 });
  };
  S.uiDeny = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 94, f1: 56, t, dur: 0.055, peak: 0.18 * v, a: 0.002, lp: 320 });
    osc({ type: 'sine', f0: 76, f1: 46, t: t + 0.05, dur: 0.065, peak: 0.15 * v, a: 0.002, lp: 280 });
    noise({ buf: 'pink', t, dur: 0.022, peak: 0.09 * v, a: 0.001, type: 'bandpass', f0: 1200, q: 2.2 });
  };

  // ---------------------------------------------------------------- ПРИРОДА И АМБИЕНТ (строго в ambOut / ambBus!)
  // карканье ворона: хриплая форманта + глубина сцены (deep = дальше и глуше) + лёгкий шорох крыльев у ближних
  S.caw = ({ t = 0, v = 1, p = 1, pan = 0, deep = false } = {}) => {
    const n = pick([1, 2, 2, 3]);
    const vv = v * (deep ? 0.52 : 0.92);
    const rv = deep ? 0.72 : 0.42;
    if (!deep) {
      noise({ buf: 'pink', t, dur: 0.24, peak: 0.08 * vv, a: 0.05, type: 'bandpass', f0: 380, f1: 240, q: 1.2, pan, rev: 0.25, bus: 'amb' });
    }
    for (let i = 0; i < n; i++) {
      const t0 = t + i * rnd(0.22, 0.30), f = rnd(390, 480) * p;
      osc({ type: 'sawtooth', f0: f, f1: f * 0.68, t: t0, dur: 0.22, peak: 0.075 * vv, a: 0.018, lp: deep ? 1050 : 1650, pan, rev: rv, bus: 'amb' });
      noise({ buf: 'pink', t: t0, dur: 0.20, peak: 0.095 * vv, a: 0.02, type: 'bandpass', f0: 1050 * p, f1: 780 * p, q: 3.4, pan, rev: rv, bus: 'amb' });
      if (!deep) noise({ buf: 'pink', t: t0 + 0.01, dur: 0.16, peak: 0.055 * vv, a: 0.02, type: 'bandpass', f0: 1900 * p, q: 4.0, pan, rev: rv, bus: 'amb' });
    }
  };
  S.screech = ({ t = 0, v = 1, pan = 0 } = {}) => {
    osc({ type: 'sine', f0: 3600, f1: 5800, t, dur: 0.09, peak: 0.08 * v, a: 0.01, pan, rev: 0.45, bus: 'amb' });
  };
  // раскат грома (b1 Топи, b3 Собор): чистый стерео-буфер thunderBuf + панорама + интерьерный режим для Собора
  S.thunder = ({ t = 0, v = 1, far = 1.6, pan = 0, indoor = false } = {}) => {
    const big = clamp(1.2 - far * 0.32, 0, 1);
    const vol = (indoor ? 0.76 : 0.95) * v / Math.sqrt(Math.max(0.8, far * 0.75));
    S.abyssRumble({ t: t + (indoor ? 0.05 : 0.01), v: clamp(vol, 0.18, 1.08), pan, big: indoor ? big * 0.78 : big, indoor, bus: 'amb' });
  };
  // болотная жаба (b1): низкий органический формантный звук без 8-битного square-бипера
  S.frog = ({ t = 0, v = 1, pan = 0 } = {}) => {
    const f = rnd(88, 122);
    const cnt = pick([2, 3]);
    for (let i = 0; i < cnt; i++) {
      const t0 = t + i * rnd(0.15, 0.20);
      osc({ type: 'sawtooth', f0: f, f1: f * 0.86, t: t0, dur: 0.12, peak: 0.055 * v, a: 0.018, lp: 480, pan, rev: 0.55, bus: 'amb' });
      noise({ buf: 'pink', t: t0, dur: 0.11, peak: 0.075 * v, a: 0.02, type: 'bandpass', f0: f * 3.1, q: 4.5, pan, rev: 0.55, bus: 'amb' });
    }
  };
  // бульканье и всплеск болотной топи (b1)
  S.swampBubble = ({ t = 0, v = 1, pan = 0 } = {}) => {
    const f = rnd(125, 185);
    osc({ type: 'sine', f0: f, f1: f * 2.6, t, dur: 0.055, peak: 0.065 * v, a: 0.004, pan, rev: 0.45, bus: 'amb' });
    noise({ buf: 'pink', t: t + 0.03, dur: 0.05, peak: 0.045 * v, a: 0.005, type: 'bandpass', f0: 950, q: 2.2, pan, rev: 0.4, bus: 'amb' });
  };
  // скрип мёртвых деревьев на ветру (b0)
  S.treeCreak = ({ t = 0, v = 1, pan = 0 } = {}) => {
    const f = rnd(145, 210);
    osc({ type: 'sawtooth', f0: f, f1: f * 0.72, t, dur: rnd(0.55, 1.05), peak: 0.032 * v, a: 0.14, lp: 320, pan, rev: 0.5, bus: 'amb' });
    noise({ buf: 'pink', t, dur: 0.75, peak: 0.05 * v, a: 0.15, type: 'bandpass', f0: f * 1.4, f1: f * 0.9, q: 6.5, pan, rev: 0.5, bus: 'amb' });
  };
  // цепь готического фонаря на ветру (b0, слева)
  S.lanternChain = ({ t = 0, v = 1, pan = -0.45 } = {}) => {
    const f = rnd(1900, 2600);
    osc({ type: 'sine', f0: f, t, dur: 0.12, peak: 0.018 * v, a: 0.003, pan, rev: 0.45, bus: 'amb' });
    osc({ type: 'sine', f0: f * 1.43, t: t + 0.045, dur: 0.1, peak: 0.014 * v, a: 0.003, pan, rev: 0.45, bus: 'amb' });
  };
  // далёкий ночной сыч (b0)
  S.owl = ({ t = 0, v = 1, pan = 0 } = {}) => {
    const f = rnd(335, 390);
    osc({ type: 'sine', f0: f, f1: f * 0.94, t, dur: 0.34, peak: 0.045 * v, a: 0.05, lp: 700, pan, rev: 0.75, bus: 'amb' });
    osc({ type: 'sine', f0: f * 0.92, f1: f * 0.80, t: t + 0.46, dur: 0.58, peak: 0.042 * v, a: 0.06, lp: 700, pan, rev: 0.8, bus: 'amb' });
  };
  // скрип кованой калитки / ограды Погоста (b2)
  S.gateCreak = ({ t = 0, v = 1, pan = 0 } = {}) => {
    const f = rnd(240, 340);
    osc({ type: 'sawtooth', f0: f, f1: f * 0.78, t, dur: 0.65, peak: 0.025 * v, a: 0.12, lp: 720, pan, rev: 0.65, bus: 'amb' });
    noise({ buf: 'pink', t, dur: 0.6, peak: 0.04 * v, a: 0.12, type: 'bandpass', f0: f * 2.4, f1: f * 1.8, q: 8, pan, rev: 0.65, bus: 'amb' });
  };
  // одиночная капля с пробитых сводов Собора на каменный пол (b3)
  S.vaultDrip = ({ t = 0, v = 1, pan = 0 } = {}) => {
    const f = rnd(820, 1280);
    osc({ type: 'sine', f0: f, f1: f * 1.68, t, dur: 0.032, peak: 0.05 * v, a: 0.002, pan, rev: 0.88, bus: 'amb' });
  };
  // Отключено: реальный стерео-сэмпл дождя (assets/audio/rain_loop.mp3) сам содержит тысячи живых капель без синтетических писков
  S.rainDrop = () => {};
  // тихое позвякивание цепей качающихся кадил (b3)
  S.censerChain = ({ t = 0, v = 1, pan = 0 } = {}) => {
    for (let i = 0; i < 2; i++) {
      const f = rnd(2100, 3100);
      osc({ type: 'sine', f0: f, t: t + i * rnd(0.06, 0.12), dur: 0.14, peak: 0.015 * v, a: 0.002, lp: 2800, pan, rev: 0.78, bus: 'amb' });
    }
  };
  // мягкое разноудалённое потрескивание тлеющего пепелища (b4)
  S.crackle = ({ t = 0, v = 1 } = {}) => {
    const far = Math.random() < 0.55;
    noise({ buf: 'pink', t, dur: rnd(0.008, 0.028), peak: rnd(0.08, 0.22) * v * (far ? 0.55 : 1), a: 0.001, type: 'bandpass', f0: rnd(far ? 1200 : 2200, far ? 2600 : 4400), q: 1.8, pan: rnd(-0.85, 0.85), rev: far ? 0.35 : 0.1, bus: 'amb' });
  };
  // сухой надлом обугленного ствола (b4)
  S.charredSnap = ({ t = 0, v = 1, pan = 0 } = {}) => {
    noise({ buf: 'pink', t, dur: 0.04, peak: 0.18 * v, a: 0.001, type: 'bandpass', f0: 1650, q: 2.5, pan, rev: 0.45, bus: 'amb' });
    osc({ type: 'sine', f0: 95, f1: 42, t: t + 0.01, dur: 0.22, peak: 0.14 * v, a: 0.005, lp: 280, pan, rev: 0.4, bus: 'amb' });
  };
  // сдвиг парящего обсидиана у Врат Бездны (b5)
  S.stoneShift = ({ t = 0, v = 1, pan = 0 } = {}) => {
    osc({ type: 'sine', f0: 48, f1: 35, t, dur: 1.1, peak: 0.16 * v, a: 0.2, lp: 160, pan, rev: 0.7, bus: 'amb' });
    noise({ buf: 'brown', t: t + 0.05, dur: 0.9, peak: 0.11 * v, a: 0.22, type: 'bandpass', f0: 190, f1: 115, q: 2.0, pan, rev: 0.65, bus: 'amb' });
  };
  // потусторонний формантный шёпот (b5, a): 2–3 сдвинутых слога с движением в пространстве
  S.whisper = ({ t = 0, v = 1, pan = 0 } = {}) => {
    const syl = pick([2, 3]);
    for (let i = 0; i < syl; i++) {
      const t0 = t + i * rnd(0.24, 0.38);
      const dur = rnd(0.32, 0.56);
      const p = clamp(pan + (i - 1) * 0.18, -1, 1);
      noise({ buf: 'pink', t: t0, dur, peak: 0.14 * v, a: dur * 0.35, type: 'bandpass', f0: rnd(820, 1250), f1: rnd(620, 980), q: 5.5, hp: 500, pan: p, rev: 0.85, bus: 'amb' });
      noise({ buf: 'pink', t: t0 + 0.02, dur: dur * 0.85, peak: 0.09 * v, a: dur * 0.3, type: 'bandpass', f0: rnd(2100, 3100), f1: rnd(1600, 2600), q: 6.5, hp: 1200, pan: p, rev: 0.85, bus: 'amb' });
    }
  };
  // далёкий колокол (b2 приглушённый с утёса, b3 гулкий соборный)
  S.farBell = ({ t = 0, v = 1, lp = 1800, pan = 0 } = {}) => {
    bell({ t, f: pick([130.8, 146.8, 164.8]), v: 0.48 * v, dur: 3.8, rv: 0.92, pan, bus: 'amb', lp });
  };
  // биомозависимый порыв ветра (листья в лесу/погосте, завывание в камне, горячий пепел)
  S.windGust = ({ t = 0, v = 1, kind = 'leaves', pan = 0 } = {}) => {
    if (kind === 'leaves') {
      noise({ buf: 'pink', t, dur: 1.9, peak: 0.11 * v, a: 0.55, type: 'bandpass', f0: 1500, f1: 3100, f2: 1200, q: 1.4, hp: 900, pan, rev: 0.35, bus: 'amb' });
    } else if (kind === 'stone') {
      noise({ buf: 'pink', t, dur: 2.6, peak: 0.09 * v, a: 0.8, type: 'bandpass', f0: 310, f1: 520, f2: 260, q: 7.5, pan, rev: 0.72, bus: 'amb' });
    } else if (kind === 'ash') {
      noise({ buf: 'pink', t, dur: 2.1, peak: 0.10 * v, a: 0.65, type: 'bandpass', f0: 950, f1: 2100, f2: 750, q: 1.3, hp: 550, pan, rev: 0.4, bus: 'amb' });
    }
  };
  // деликатный редкий треск алой плазменной дуги в Бездне (a)
  S.abyssArc = ({ t = 0, v = 1, pan = 0 } = {}) => {
    noise({ buf: 'pink', t, dur: 0.09, peak: 0.13 * v, a: 0.003, type: 'bandpass', f0: 2700, f1: 880, q: 2.6, hp: 650, pan, rev: 0.5, bus: 'amb' });
  };

  // ---------------------------------------------------------------- БЕЗДНА: ОКО БОГА (7А)
  // Клик по Глазу: короткий тяжёлый низкочастотный отклик настороженного колосса
  S.abyssPoke = ({ t = 0, v = 1, p = 1 } = {}) => {
    const k = rnd(0.95, 1.05) * p;
    osc({ type: 'sine', f0: 74 * k, f1: 38 * k, t, dur: 0.38, peak: 0.32 * v, a: 0.012, lp: 190, rev: 0.42 });
    osc({ type: 'triangle', f0: 112 * k, f1: 58 * k, t: t + 0.01, dur: 0.24, peak: 0.07 * v, a: 0.015, lp: 280, rev: 0.35 });
    noise({ buf: 'brown', t, dur: 0.32, peak: 0.16 * v, a: 0.025, type: 'bandpass', f0: 210 * k, f1: 95, q: 1.4, rev: 0.45 });
  };
  // Всплеск аниме-гнева (килл моба / 4-5 кликов по Глазу): сочный sub-bass drop + низкий рокот + тонкий треск плазмы
  S.abyssWrath = ({ t = 0, v = 1, p = 1 } = {}) => {
    const k = rnd(0.96, 1.04) * p;
    // 1. Суб-басовое давление пространства (сидит ниже частот меча, даёт вес!)
    osc({ type: 'sine', f0: 58 * k, f1: 36 * k, f2: 27 * k, t, dur: 0.85, peak: 0.46 * v, a: 0.008, lp: 140, rev: 0.50 });
    // 2. Зловещий низкий «медный» гул ярости (два расстроенных sawtooth через жёсткий lowpass)
    osc({ type: 'sawtooth', f0: 66 * k, f1: 48 * k, t: t + 0.015, dur: 0.72, peak: 0.11 * v, a: 0.035, lp: 165, detune: -9, rev: 0.55 });
    osc({ type: 'sawtooth', f0: 66 * k, f1: 48 * k, t: t + 0.015, dur: 0.72, peak: 0.11 * v, a: 0.035, lp: 165, detune: 9, rev: 0.55 });
    // 3. Короткий деликатный треск багровой плазмы/разряда
    noise({ buf: 'white', t: t + 0.01, dur: 0.18, peak: 0.16 * v, a: 0.004, type: 'bandpass', f0: 2400 * k, f1: 720, q: 2.2, hp: 520, rev: 0.35 });
    noise({ buf: 'brown', t: t + 0.02, dur: 0.65, peak: 0.24 * v, a: 0.04, type: 'lowpass', f0: 260, f1: 75, q: 0.9, rev: 0.58 });
  };
  // Пробуждение Босса «Ничто»: монументальный рог Бездны + штормовой вдох
  S.abyssAwaken = ({ t = 0, v = 1 } = {}) => {
    osc({ type: 'sine', f0: 44, f1: 36, f2: 28, t, dur: 1.75, peak: 0.48 * v, a: 0.08, lp: 120, rev: 0.65, shape: 'hold' });
    osc({ type: 'sawtooth', f0: 55, f1: 52, t: t + 0.04, dur: 1.55, peak: 0.13 * v, a: 0.18, lp: 210, detune: -11, rev: 0.70, shape: 'hold' });
    osc({ type: 'sawtooth', f0: 82.4, f1: 78, t: t + 0.08, dur: 1.45, peak: 0.085 * v, a: 0.22, lp: 260, detune: 11, rev: 0.72, shape: 'hold' });
    noise({ buf: 'brown', t, dur: 1.65, peak: 0.28 * v, a: 0.22, type: 'lowpass', f0: 340, f1: 80, q: 0.85, rev: 0.72 });
    noise({ buf: 'white', t: t + 0.14, dur: 0.26, peak: 0.16 * v, a: 0.01, type: 'bandpass', f0: 2100, f1: 640, q: 2.0, hp: 480, rev: 0.48 });
  };
  // Обрезка MP3-паддинга + равномощностный cos/sin кроссфейд для 100% бесшовного лупа дождя в любом браузере
  function makeSeamlessLoop(srcBuf, trimSec = 0.048, xfSec = 0.55) {
    const sr = srcBuf.sampleRate;
    const trim = Math.min(Math.floor(sr * trimSec), Math.floor(srcBuf.length * 0.08));
    const usable = srcBuf.length - trim * 2;
    const xf = Math.min(Math.floor(sr * xfSec), Math.floor(usable * 0.25));
    const outLen = usable - xf;
    if (outLen <= sr) return srcBuf;
    const chs = Math.min(2, srcBuf.numberOfChannels);
    const outBuf = ctx.createBuffer(chs, outLen, sr);
    for (let c = 0; c < chs; c++) {
      const s = srcBuf.getChannelData(c);
      const d = outBuf.getChannelData(c);
      for (let i = 0; i < outLen; i++) d[i] = s[trim + i];
      for (let i = 0; i < xf; i++) {
        const ang = (i / xf) * Math.PI * 0.5;
        d[i] = s[trim + i] * Math.sin(ang) + s[trim + outLen + i] * Math.cos(ang);
      }
    }
    return outBuf;
  }

  async function loadRealAudio({ baseUrl = 'assets/audio/', onRainReady } = {}) {
    if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') return;
    try {
      const res = await fetch(baseUrl + 'rain_loop.mp3');
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      const b = await ctx.decodeAudioData(arr);
      if (!b) return;
      NOISE.rain = makeSeamlessLoop(b);
      if (onRainReady) onRainReady(NOISE.rain);
    } catch (e) {}
  }

  // Физико-акустический генератор 3D-грома: 3D-фрактальная молния + отдельный массивный объёмный кино-саб (28–80 Гц)
  // + 6-отводная 3D-сеть отражений туч и горизонта.
  function bakeThunderBuffer(seed, intensity) {
    const rng = makeRng(seed);
    const dur = intensity > 0.5 ? 6.2 : 4.8;
    const len = Math.floor(SR * dur);
    const buf = ctx.createBuffer(2, len, SR);
    const L = buf.getChannelData(0);
    const R = buf.getChannelData(1);
    const midL = new Float32Array(len), midR = new Float32Array(len);
    const subL = new Float32Array(len), subR = new Float32Array(len);

    const arrivals = [];
    let cx = (rng() - 0.5) * 0.8;
    const mainN = intensity > 0.5 ? 140 : 95;
    for (let i = 0; i < mainN; i++) {
      const frac = i / mainN;
      const dist = (intensity > 0.5 ? 0.03 : 0.24) + Math.pow(frac, 1.32) * 2.8 + rng() * 0.09;
      cx = clamp(cx + (rng() - 0.5) * 0.30, -1, 1);
      const isKink = rng() < 0.16;
      const amp = (isKink ? (1.5 + rng() * 1.6) : (0.32 + rng() * 0.7)) * Math.exp(-dist * 0.48);
      arrivals.push({ t: dist, pan: cx, amp, dist, kink: isKink });
    }
    const branchCount = intensity > 0.5 ? 3 : 2;
    for (let br = 0; br < branchCount; br++) {
      const tBase = 0.30 + br * 0.68 + rng() * 0.35;
      let bx = (br % 2 === 0 ? -1 : 1) * (0.35 + rng() * 0.55);
      for (let i = 0; i < 40; i++) {
        const dt = Math.pow(i / 40, 1.18) * 1.5;
        bx = clamp(bx + (rng() - 0.5) * 0.36, -1, 1);
        const isKink = rng() < 0.22;
        const amp = (isKink ? 1.55 : 0.48) * Math.exp(-dt * 0.68) * (0.82 - br * 0.12);
        arrivals.push({ t: tBase + dt, pan: bx, amp, dist: 0.45 + tBase + dt, kink: isKink });
      }
    }

    // 1) Слой треска и перекатов молнии (с мягким tanh, чтобы пики треска не давили саб-бас)
    for (const seg of arrivals) {
      const s0 = Math.floor(seg.t * SR);
      if (s0 >= len - 100) continue;
      const segDur = (0.045 + seg.dist * 0.20 + (seg.kink ? 0.14 : 0)) * (0.8 + rng() * 0.4);
      const segN = Math.min(len - s0, Math.floor(segDur * SR));
      const fc = Math.max(48, (intensity > 0.5 ? 2700 : 880) / Math.pow(1 + seg.dist * 3.6, 1.42));
      const alpha = Math.min(0.95, (2 * Math.PI * fc) / (SR + 2 * Math.PI * fc));
      const gL = Math.sqrt(0.5 * (1 - seg.pan * 0.76));
      const gR = Math.sqrt(0.5 * (1 + seg.pan * 0.76));
      const lag = Math.floor(seg.pan * SR * 0.014);
      const atkN = Math.max(4, Math.floor(SR * (0.003 + seg.dist * 0.018)));
      let lp1 = 0, lp2 = 0;
      for (let k = 0; k < segN; k++) {
        const env = k < atkN ? (k / atkN) : Math.exp(-(k - atkN) / (segN * 0.30));
        const nwave = k < atkN * 2 ? (1 - k / atkN) * 0.85 : 0;
        const raw = ((rng() * 2 - 1) + nwave) * env * seg.amp;
        lp1 += (raw - lp1) * alpha;
        lp2 += (lp1 - lp2) * alpha;
        const idxL = s0 + k + (lag > 0 ? lag : 0);
        const idxR = s0 + k + (lag < 0 ? -lag : 0);
        if (idxL < len) midL[idxL] += lp2 * gL;
        if (idxR < len) midR[idxR] += lp2 * gR;
      }
    }
    let mMax = 0.001;
    for (let i = 0; i < len; i++) { const a = Math.max(Math.abs(midL[i]), Math.abs(midR[i])); if (a > mMax) mMax = a; }
    const mPre = 2.1 / mMax;
    for (let i = 0; i < len; i++) { midL[i] = Math.tanh(midL[i] * mPre); midR[i] = Math.tanh(midR[i] * mPre); }

    // 2) Отдельный массивный объёмный кино-саб (28–80 Гц, независимая нормализация и широкое стерео-давление!)
    const booms = intensity > 0.5
      ? [
          { t: 0.02, dur: 2.3, amp: 1.0, pan: -0.15, fc: 78 },
          { t: 0.42, dur: 2.4, amp: 0.85, pan: 0.35, fc: 68 },
          { t: 1.15, dur: 2.7, amp: 0.72, pan: -0.35, fc: 58 },
          { t: 2.05, dur: 2.8, amp: 0.55, pan: 0.20, fc: 50 },
        ]
      : [
          { t: 0.12, dur: 2.2, amp: 0.9, pan: 0.1, fc: 62 },
          { t: 0.95, dur: 2.5, amp: 0.65, pan: -0.25, fc: 50 },
        ];
    for (const bm of booms) {
      const s0 = Math.floor(bm.t * SR);
      const n = Math.min(len - s0, Math.floor(bm.dur * SR));
      const atk = Math.floor(SR * (0.045 + bm.t * 0.04));
      const aSub = (2 * Math.PI * bm.fc) / (SR + 2 * Math.PI * bm.fc);
      const gL = Math.sqrt(0.5 * (1 - bm.pan * 0.55));
      const gR = Math.sqrt(0.5 * (1 + bm.pan * 0.55));
      let cL = 0, cR = 0, fL1 = 0, fL2 = 0, fR1 = 0, fR2 = 0, dL = 0, dR = 0;
      for (let k = 0; k < n; k++) {
        const env = k < atk ? Math.pow(k / atk, 0.7) : Math.exp(-(k - atk) / (n * 0.38));
        const wC = rng() * 2 - 1;
        const wL = wC * 0.68 + (rng() * 2 - 1) * 0.32;
        const wR = wC * 0.68 + (rng() * 2 - 1) * 0.32;
        cL = 0.992 * cL + wL * 0.14;
        cR = 0.992 * cR + wR * 0.14;
        fL1 += (cL - fL1) * aSub; fL2 += (fL1 - fL2) * aSub;
        fR1 += (cR - fR1) * aSub; fR2 += (fR1 - fR2) * aSub;
        dL += (fL2 - dL) * 0.0034;
        dR += (fR2 - dR) * 0.0034;
        subL[s0 + k] += (fL2 - dL) * env * bm.amp * gL;
        subR[s0 + k] += (fR2 - dR) * env * bm.amp * gR;
      }
    }
    let sMax = 0.001;
    for (let i = 0; i < len; i++) { const a = Math.max(Math.abs(subL[i]), Math.abs(subR[i])); if (a > sMax) sMax = a; }
    const sPre = 1.65 / sMax;
    for (let i = 0; i < len; i++) { subL[i] = Math.tanh(subL[i] * sPre); subR[i] = Math.tanh(subR[i] * sPre); }

    for (let i = 0; i < len; i++) {
      L[i] = midL[i] * 0.62 + subL[i] * 0.88;
      R[i] = midR[i] * 0.62 + subR[i] * 0.88;
    }

    // 3) Объёмная 3D-сеть переотражений туч и горизонта (перекрёстный L<->R)
    const tapsL = [[0.089, 0.36, 0.075], [0.193, 0.32, 0.052], [0.353, 0.28, 0.038], [0.613, 0.24, 0.026], [0.997, 0.20, 0.018], [1.54, 0.15, 0.014]];
    const tapsR = [[0.103, 0.36, 0.075], [0.223, 0.32, 0.052], [0.397, 0.28, 0.038], [0.673, 0.24, 0.026], [1.09, 0.20, 0.018], [1.66, 0.15, 0.014]];
    const wetL = new Float32Array(len), wetR = new Float32Array(len);
    for (let ti = 0; ti < tapsL.length; ti++) {
      const [dL, gL, aL] = tapsL[ti], [dR, gR, aR] = tapsR[ti];
      const offL = Math.floor(dL * SR), offR = Math.floor(dR * SR);
      const srcForL = (ti & 1) ? R : L, srcForR = (ti & 1) ? L : R;
      let fL = 0, fR = 0;
      for (let i = offL; i < len; i++) { fL += (srcForL[i - offL] - fL) * aL; wetL[i] += fL * gL; }
      for (let i = offR; i < len; i++) { fR += (srcForR[i - offR] - fR) * aR; wetR[i] += fR * gR; }
    }
    for (let i = 0; i < len; i++) {
      L[i] = L[i] * 0.84 + wetL[i] * 0.62;
      R[i] = R[i] * 0.84 + wetR[i] * 0.62;
    }

    let dcL = 0, dcR = 0, maxA = 0.001;
    const fadeStart = Math.floor(SR * (dur - 1.4));
    for (let i = 0; i < len; i++) {
      dcL += (L[i] - dcL) * 0.0032; L[i] -= dcL;
      dcR += (R[i] - dcR) * 0.0032; R[i] -= dcR;
      const envEnd = i > fadeStart ? Math.pow(1 - (i - fadeStart) / (len - fadeStart), 1.65) : 1;
      L[i] *= envEnd; R[i] *= envEnd;
      const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (a > maxA) maxA = a;
    }
    const norm = 0.92 / maxA;
    for (let i = 0; i < len; i++) { L[i] *= norm; R[i] *= norm; }
    return buf;
  }

  const thunderBank = { big: [null, null], far: null };
  let thunderIdx = 0;
  function getThunderBuf(isBig) {
    if (isBig) {
      const slot = thunderIdx++ & 1;
      if (!thunderBank.big[slot]) thunderBank.big[slot] = bakeThunderBuffer(slot ? 4219 : 1337, 1.0);
      return thunderBank.big[slot];
    }
    if (!thunderBank.far) thunderBank.far = bakeThunderBuffer(7891, 0.35);
    return thunderBank.far;
  }

  let prevThunderGain = null;

  // Массивный объёмный 3D-гром для вспышек Бездны, Топей и Собора — всегда в шине амбиента (ambBus)
  S.abyssRumble = ({ t = 0, v = 1, pan = 0, big = 0, indoor = false, bus = 'amb' } = {}) => {
    if (live > MAXLIVE) return;
    const b = clamp(big, 0, 1);
    const vv = clamp(v, 0, 1.15);
    const t0 = ctx.currentTime + t;
    const dst = bus === 'amb' ? ambOut : out;
    const rDst = bus === 'amb' ? ambRevIn : revIn;

    if (prevThunderGain) {
      try {
        prevThunderGain.gain.cancelScheduledValues(t0);
        prevThunderGain.gain.setTargetAtTime(0.0001, t0, 0.14);
      } catch (e) {}
    }

    const buf = getThunderBuf(b >= 0.3);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    // Лёгкая вариация скорости: крупные вспышки чуть ниже и тяжелее
    const rate = (b > 0.7 ? rnd(0.86, 0.96) : rnd(0.93, 1.06));
    src.playbackRate.value = rate;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.65;
    lp.frequency.value = indoor ? (480 + b * 240) : (1400 + b * 6000);

    // Акцент объёмного низа (68 Гц, мягче на ~20%, чтобы грохот был глубоким, но менее гулким)
    const sub = ctx.createBiquadFilter();
    sub.type = 'lowshelf';
    sub.frequency.value = 68;
    sub.gain.value = 2.8 + b * 2.0;

    const g = ctx.createGain();
    g.gain.setValueAtTime((0.62 + b * 0.38) * vv, t0);
    prevThunderGain = g;

    // Иногда (~38% крупных/средних вспышек на открытом воздухе) — чуть более резкий первый треск-разрыв молнии
    if (!indoor && b >= 0.45 && Math.random() < 0.38) {
      const cPan = clamp(pan * 0.55, -1, 1);
      const cVol = (0.20 + b * 0.16) * vv;
      noise({ buf: 'white', t: t + 0.004, dur: rnd(0.055, 0.095), peak: cVol, a: 0.0015, type: 'bandpass', f0: rnd(2200, 3400), f1: rnd(850, 1300), q: 1.1, hp: 700, pan: cPan, rev: 0.25, bus });
      noise({ buf: 'pink', t: t + rnd(0.022, 0.048), dur: rnd(0.08, 0.14), peak: cVol * 0.72, a: 0.002, type: 'bandpass', f0: rnd(1300, 2100), f1: rnd(520, 820), q: 0.9, hp: 420, pan: clamp(cPan + rnd(-0.18, 0.18), -1, 1), rev: 0.30, bus });
    }

    src.connect(lp); lp.connect(sub); sub.connect(g);
    let pNode = null, revSend = null;
    let tail = g;
    if (pan && ctx.createStereoPanner) {
      pNode = ctx.createStereoPanner();
      pNode.pan.value = clamp(pan * 0.5, -1, 1);
      tail.connect(pNode); tail = pNode;
    }
    tail.connect(dst);
    if (indoor) {
      revSend = ctx.createGain();
      revSend.gain.value = 0.38;
      tail.connect(revSend);
      revSend.connect(rDst);
    }

    live++;
    src.onended = () => {
      live--;
      if (prevThunderGain === g) prevThunderGain = null;
      try { src.disconnect(); lp.disconnect(); sub.disconnect(); g.disconnect(); if (pNode) pNode.disconnect(); if (revSend) revSend.disconnect(); } catch (e) {}
    };
    src.start(t0);
  };

  return { S, NOISE, revIn, ambRevIn, setReverb, loadRealAudio, osc, noise, note, rnd, pick, clamp, live: () => live };
}
