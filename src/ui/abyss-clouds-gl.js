// ============================================================================
// ПРОЦЕДУРНЫЕ ЖИВЫЕ ГРОЗОВЫЕ ОБЛАКА Бездны (WebGL ES 1.0, < 0.14 мс/кадр)
// Два прохода на одном лёгком WebGL-контексте (0 внешних текстур и библиотек):
//   • Mode 0 (Небо позади Ока): медленно плывущие domain-warped FBM грозовые
//     облака с объёмной багровой подсветкой от Ока, горизонта и вспышек гнева.
//   • Mode 1 (Вуаль поверх Ока): полупрозрачные рваные клочья туч с тёмным
//     телом и огненно-алой контровой подсветкой кромок, медленно проплывающие
//     ПЕРЕД Оком — создают эффект колоссального существа, смотрящего извне!
// ============================================================================

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;

varying vec2 vUv;

uniform float uTime;
uniform float uHorFrac;  // доля высоты кадра до горизонта (horY / H)
uniform vec2  uEyeUv;    // нормализованная позиция Ока (0..1, Y сверху вниз!)
uniform vec2  uEyeRad;   // нормализованные полуоси Ока (rx/W, ry/H)
uniform vec2  uGaze;     // -1..1 направление взгляда Ока (динамический свет на тучи и дымку!)
uniform float uWrath;    // 0..1 уровень гнева Ока
uniform float uImpact;   // 0..1 затмение Impact-Frame
uniform float uEclipse;  // 0..1 погодные наплывы Затмения (сгущение мрака по небу)
uniform vec4  uFlash;    // xy = позиция зарницы (0..1), z = сила всполоха, w = масштаб (0.18 малая дальняя .. 1.15 на всё небо)
uniform float uOpen;     // 0..1 степень раскрытия Ока
uniform float uMode;     // 0.0 = задние грозовые тучи, 1.0 = передняя сероватая дымка + тучи поверх Ока

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + vec2(11.3, 7.1);
    a *= 0.5;
  }
  return v;
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.05 + vec2(5.7, -9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  // Экранные координаты: u = 0..1 слева направо, v = 0..1 сверху вниз
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);

  // Точка реального светового ядра Ока смещается вслед за зрачком (uGaze),
  // чтобы тучи и дымка динамически подсвечивались именно ПЕРЕД взглядом и мягко рассеивали свет рядом!
  vec2 lightCenter = uEyeUv + vec2(uGaze.x * uEyeRad.x * 0.45, uGaze.y * uEyeRad.y * 0.58);
  vec2 dLightNormVec = (uv - lightCenter) / max(vec2(0.02), uEyeRad);
  float dLightNorm = length(dLightNormVec);

  // ========================================================================
  // РЕЖИМ 0: ЗАДНИЙ ПЛАН — ЖИВОЕ БАГРОВОЕ ГРОЗОВОЕ НЕБО ПОЗАДИ ОКА
  // ========================================================================
  if (uMode < 0.5) {
    float sv = clamp(uv.y / max(0.2, uHorFrac), 0.0, 1.0);

    // Глубокий базовый градиент багрового неба Бездны
    vec3 sky = mix(vec3(0.032, 0.010, 0.020), vec3(0.115, 0.022, 0.038), smoothstep(0.0, 0.26, sv));
    sky = mix(sky, vec3(0.245, 0.044, 0.068), smoothstep(0.22, 0.58, sv));
    sky = mix(sky, vec3(0.410, 0.074, 0.092), smoothstep(0.56, 0.86, sv));
    sky = mix(sky, vec3(0.515, 0.106, 0.114), smoothstep(0.84, 0.96, sv));
    sky = mix(sky, vec3(0.135, 0.024, 0.040), smoothstep(0.96, 1.0, sv));

    // Очень медленный, тяжёлый, гипнотический дрейф и клубление грозовых масс
    float tSlow = uTime * 0.024;
    float tCurl = uTime * 0.015;
    vec2 p = vec2(uv.x * 4.4 - tSlow, sv * 3.1 + sin(tCurl) * 0.08);

    // Domain warping: облака мягко перетекают и скручиваются в штормовые гряды
    vec2 warp = vec2(
      fbm3(p * 0.95 + vec2(1.2 + tCurl * 0.65, 0.5)),
      fbm3(p * 1.05 + vec2(5.7 - tCurl * 0.50, 2.3 + tCurl * 0.35))
    ) - 0.5;

    float n1 = fbm4(p * 1.18 + warp * 1.45);
    float n2 = fbm3(vec2(uv.x * 9.8 - tSlow * 1.55, sv * 7.2) - warp * 0.95 + vec2(3.1, -1.7));
    float cloud = clamp((n1 * 0.72 + n2 * 0.28 - 0.25) * 2.15, 0.0, 1.0);

    // ЛОКАЛЬНАЯ динамическая подсветка от Ока: яркое ядро строго вокруг/впереди взгляда
    // + мягкое затухающее рассеивание по ближайшим тучам (дальние тучи остаются мрачными и не засвечиваются!)
    float eyeTight   = exp(-dLightNorm * dLightNorm * 0.95);
    float eyeScatter = exp(-dLightNorm * dLightNorm * 0.24) * 0.42;
    float eyePower   = (0.28 + 0.72 * uOpen) * (1.0 + uWrath * 0.48);
    float eyeLit     = (eyeTight * 0.92 + eyeScatter) * eyePower;

    float dHor = length(vec2((uv.x - 0.5) * 1.15, (sv - 0.96) * 2.3));
    float horLit = pow(max(0.0, 1.0 - dHor * 1.08), 1.45) * (1.0 + uWrath * 0.14);

    // Дальние облака читаются чётко и объёмно, а в фазу Затмения (uEclipse) свинцово сгущаются
    float eclDim = 1.0 - uEclipse * 0.44;
    float lit = min(1.48, (0.30 + horLit * 0.96) * eclDim + eyeLit * (0.86 + uEclipse * 0.22));
    float rim = sin(cloud * 3.14159);
    float darkCore = cloud * cloud;

    // 6. Разнообразные кровавые зарницы в тучах: от далёких малых вспышек до массивных всполохов на всё небо!
    float flashGlow = 0.0;
    float veinFlash = 0.0;
    if (uFlash.z > 0.004) {
      float fSize = max(0.14, uFlash.w);
      vec2 fScale = vec2(1.0 / (fSize * 1.15), 1.0 / (fSize * 0.62));
      vec2 df = (uv - uFlash.xy) * fScale + warp * 0.48;
      float fCore = exp(-dot(df, df) * 1.35);
      // Массивные зарницы (fSize > 0.45) дополнительно подсвечивают широкий свод туч по всему небу
      float skyWide = smoothstep(0.45, 1.05, fSize) * (0.28 + 0.52 * exp(-sv * 1.55)) * (0.35 + 0.65 * n2);
      float fMask = clamp(fCore + skyWide, 0.0, 1.35);
      float cloudLit = smoothstep(0.10, 0.68, cloud) * (0.32 + 0.98 * rim);
      // Внутренние светящиеся разломы внутри грозовых облаков
      veinFlash = pow(clamp(1.0 - abs(n1 - 0.52) * 5.2, 0.0, 1.0), 2.2) * fCore * (0.45 + 0.55 * fSize);
      flashGlow = fMask * uFlash.z * cloudLit + veinFlash * uFlash.z * 0.72;
    }

    vec3 cCol = vec3(
      0.095 * eclDim + lit * (0.68 * rim + 0.40 * cloud) - darkCore * (0.20 + uEclipse * 0.10),
      0.028 * eclDim + lit * lit * (0.24 * rim + 0.095 * cloud) - darkCore * 0.05,
      0.040 * eclDim + lit * (0.120 * rim + 0.054 * cloud)
    );
    // Лёгкий дымчато-сероватый тон в дальних тучах, в Затмении уходит в свинцово-угольный мрак
    vec3 ashCloud = vec3(0.145, 0.088, 0.096) * eclDim * (0.55 + 0.60 * rim);
    cCol = mix(ashCloud, max(vec3(0.0), cCol), smoothstep(0.18, 0.62, lit)) * 0.85;
    cCol += vec3(0.95, 0.22, 0.14) * flashGlow * 0.88 + vec3(1.0, 0.62, 0.46) * veinFlash * uFlash.z * 0.36;
    float cAlpha = clamp(cloud * (0.68 + lit * 0.24 + uEclipse * 0.12), 0.0, 0.96);

    vec3 col = mix(sky * 0.85 * (1.0 - uEclipse * 0.36), cCol, cAlpha);

    // Более мягкая виньетка по краям неба (в фазу Затмения свинцовая тень подступает ближе!)
    float vigD = length(vec2((uv.x - 0.5) * 1.62, (sv - 0.62) * 1.22));
    float vig = smoothstep(0.38 - uEclipse * 0.10, 1.32 - uEclipse * 0.14, vigD);
    col *= mix(1.0, 0.40 - uEclipse * 0.18, vig);

    // 4В — Затмение неба в Impact-Frame (тучи не исчезают, а проваливаются в густую обсидиановую грозу!)
    if (uImpact > 0.002) {
      float ecl = pow(uImpact, 0.65) * 0.80;
      col = mix(col, col * vec3(0.24, 0.09, 0.12) + vec3(0.012, 0.001, 0.004), ecl);
    }

    // Ниже горизонта — тёмная подложка (перекрывается водой и скалами)
    float belowHor = smoothstep(uHorFrac - 0.01, uHorFrac + 0.03, uv.y);
    col = mix(col, vec3(0.04, 0.008, 0.016), belowHor);

    gl_FragColor = vec4(col, 1.0);
    return;
  }

  // ========================================================================
  // РЕЖИМ 1: ПЕРЕДНЯЯ СЕРОВАТАЯ АТМОСФЕРНАЯ ДЫМКА + ТУЧИ ПОВЕРХ ОКА
  // («слой атмосферы перед Оком + локальное рассеивание света прямо перед взглядом»)
  // ========================================================================
  float horMask = smoothstep(uHorFrac + 0.02, uHorFrac - 0.14, uv.y);
  if (horMask < 0.002) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Нормализованное расстояние от центра Ока в его собственных пропорциях (rx, ry)
  vec2 dEyeVec = (uv - uEyeUv) / max(vec2(0.02), uEyeRad);
  float dEyeNorm = length(dEyeVec);

  // Медленно плывущие, рваные слои дымчатых туч (чуть быстрее задних -> живой 3D-параллакс глубины!)
  float tDrift1 = uTime * 0.028;
  float tDrift2 = uTime * 0.017;
  vec2 vp1 = vec2(uv.x * 3.4 - tDrift1 + 0.65, uv.y * 4.4 + sin(uTime * 0.016 + uv.x * 2.2) * 0.14);
  vec2 vWarp = vec2(
    fbm3(vp1 * 0.90 + vec2(3.4 + tDrift2 * 0.5, -1.2)),
    fbm3(vp1 * 0.95 + vec2(-2.1, 4.7 - tDrift2 * 0.4))
  ) - 0.5;

  float billow = fbm4(vp1 * 1.15 + vWarp * 1.75);
  vec2 vp2 = vec2(uv.x * 5.2 - tDrift1 * 1.45 - 0.4, uv.y * 9.5 + vWarp.y * 1.35);
  float streak = fbm3(vp2 + vec2(4.2, -1.9));

  // Органичный просвет в центре зрачка для плотных туч, но по бровям и уголкам тучи уверенно нахлёстывают на Око
  float centerClear = smoothstep(0.20, 0.86, dEyeNorm);
  float browAndCorners = smoothstep(0.32, 1.05, abs(dEyeVec.x)) * 0.34
                       + smoothstep(0.05, -0.95, dEyeVec.y) * 0.24
                       + smoothstep(0.45, 1.15, dEyeVec.y) * 0.14;

  // 1) Лёгкие, воздушные полупрозрачные тучи у краёв и уголков Ока (не забивают кольца!)
  float thickCloud = smoothstep(0.49, 0.82, billow * 0.82 + streak * 0.18 + browAndCorners * 0.24);
  // 2) Тонкие шёлковые пряди дымки, медленно скользящие поверх Ока
  float sheerStreak = smoothstep(0.52, 0.84, streak * 0.72 + billow * 0.28) * 0.26;

  // 3) ДЕЛИКАТНАЯ СЕРОВАТАЯ АТМОСФЕРНАЯ ДЫМКА ПОВЕРХ САМОГО ОКА:
  //    создаёт ощущение огромной дистанции и слоя атмосферы между игроком и Оком!
  float atmoWave = 0.65 + 0.35 * fbm3(vec2(uv.x * 3.1 - tDrift2 * 0.8, uv.y * 3.8 + 1.5));
  float eyeAtmoMask = exp(-dEyeNorm * dEyeNorm * 0.62) * horMask;
  float atmoHaze = eyeAtmoMask * atmoWave * (0.132 - uImpact * 0.068);

  // Полупрозрачная плотность туч перед Оком (+15% к воздушному варианту)
  float cloudArea = smoothstep(2.15, 0.78, dEyeNorm);
  float cloudDensity = (thickCloud * (0.12 + 0.88 * centerClear) + sheerStreak * (0.24 + 0.76 * centerClear)) * horMask * cloudArea;
  cloudDensity *= (1.0 - uImpact * 0.38);

  float cloudAlpha = cloudDensity * 0.51;
  float totalAlpha = clamp(cloudAlpha + atmoHaze, 0.0, 0.55);
  if (totalAlpha < 0.004) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // ЛОКАЛЬНАЯ ДИНАМИЧЕСКАЯ РЕАКЦИЯ НА СВЕТ ОКА ИМЕННО ПЕРЕД НИМ (следует за зрачком uGaze и угасает при моргании!):
  float localCore    = exp(-dLightNorm * dLightNorm * 1.45);
  float localScatter = exp(-dLightNorm * dLightNorm * 0.42) * 0.48;
  float eyeGlowAmt   = (localCore + localScatter) * (0.22 + 0.78 * uOpen) * (1.0 + uWrath * 0.58);

  float edgeMask = pow(clamp(cloudDensity * (1.0 - cloudDensity) * 4.4, 0.0, 1.0), 1.12);
  float bodyDark = smoothstep(0.16, 0.72, cloudDensity);

  // Цвета: слегка серовато-пепельная атмосфера + лёгкие дымчато-грифельные тучи,
  // которые ТОЛЬКО перед светом Ока мягко прогреваются в рассеянный багровый свет!
  vec3 ashMistCol   = vec3(0.24, 0.205, 0.215); // деликатная сероватая атмосфера
  vec3 litMistCol   = vec3(0.56, 0.22, 0.19);   // мягко рассеянный багровый свет прямо перед Оком
  vec3 atmoCol      = mix(ashMistCol, litMistCol, clamp(eyeGlowAmt * 0.62, 0.0, 0.85));

  vec3 darkCloudBody = vec3(0.082, 0.054, 0.062); // более лёгкое дымчатое тело тучи (без тяжёлых чёрных пятен!)
  vec3 cloudHaze     = mix(vec3(0.18, 0.145, 0.155), vec3(0.48, 0.14, 0.12), clamp(eyeGlowAmt * 0.72, 0.0, 1.0));
  vec3 cloudRim      = vec3(1.0, 0.36, 0.22) * edgeMask * clamp(eyeGlowAmt * 0.92, 0.0, 1.2);

  // Массивные зарницы дополнительно подсвечивают кромки передних туч перед Оком
  if (uFlash.z > 0.004) {
    float veilSpread = smoothstep(0.32, 0.95, uFlash.w);
    if (veilSpread > 0.01) {
      float fSize = max(0.25, uFlash.w);
      vec2 dfV = (uv - uFlash.xy) / vec2(fSize * 1.25, fSize * 0.75);
      float vMask = (exp(-dot(dfV, dfV) * 1.1) * 0.75 + 0.35 * veilSpread) * uFlash.z * veilSpread;
      cloudRim += vec3(0.96, 0.28, 0.16) * (0.35 + 0.85 * edgeMask) * vMask * 0.58;
    }
  }

  vec3 cloudCol = mix(cloudHaze, darkCloudBody, bodyDark * 0.76) + cloudRim;

  // Смешиваем цвет сероватой атмосферной дымки и воздушных облачных гряд пропорционально их вкладу
  float cloudWeight = clamp(cloudAlpha / max(0.004, totalAlpha), 0.0, 1.0);
  vec3 finalCol = clamp(mix(atmoCol, cloudCol, cloudWeight), 0.0, 1.0);

  // Валидный premultiplied alpha (finalCol <= 1.0 -> гарантированно без overflow в Canvas 2D!)
  gl_FragColor = vec4(finalCol * totalAlpha, totalAlpha);
}
`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('Abyss Clouds GLSL compile error: ' + log);
  }
  return sh;
}

export function createWebGLClouds(width, height) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(128, Math.round(width));
    canvas.height = Math.max(64, Math.round(height));

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const loc = {
      uTime:    gl.getUniformLocation(prog, 'uTime'),
      uHorFrac: gl.getUniformLocation(prog, 'uHorFrac'),
      uEyeUv:   gl.getUniformLocation(prog, 'uEyeUv'),
      uEyeRad:  gl.getUniformLocation(prog, 'uEyeRad'),
      uGaze:    gl.getUniformLocation(prog, 'uGaze'),
      uWrath:   gl.getUniformLocation(prog, 'uWrath'),
      uImpact:  gl.getUniformLocation(prog, 'uImpact'),
      uEclipse: gl.getUniformLocation(prog, 'uEclipse'),
      uFlash:   gl.getUniformLocation(prog, 'uFlash'),
      uOpen:    gl.getUniformLocation(prog, 'uOpen'),
      uMode:    gl.getUniformLocation(prog, 'uMode'),
    };

    gl.useProgram(prog);
    gl.viewport(0, 0, canvas.width, canvas.height);

    function drawPass(mode, time, horFrac, eyeU, eyeV, rxFrac, ryFrac, gx, gy, wrath, impact, open, eclipse = 0, fx = 0.2, fy = 0.2, fz = 0, fw = 0.35) {
      gl.useProgram(prog);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(loc.uTime, time);
      gl.uniform1f(loc.uHorFrac, horFrac);
      gl.uniform2f(loc.uEyeUv, eyeU, eyeV);
      gl.uniform2f(loc.uEyeRad, rxFrac, ryFrac);
      gl.uniform2f(loc.uGaze, gx, gy);
      gl.uniform1f(loc.uWrath, wrath);
      gl.uniform1f(loc.uImpact, impact);
      gl.uniform1f(loc.uEclipse, eclipse);
      gl.uniform4f(loc.uFlash, fx, fy, fz, fw);
      gl.uniform1f(loc.uOpen, open);
      gl.uniform1f(loc.uMode, mode);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    return {
      canvas,
      resize(w, h) {
        const nw = Math.max(128, Math.round(w));
        const nh = Math.max(64, Math.round(h));
        if (canvas.width === nw && canvas.height === nh) return;
        canvas.width = nw;
        canvas.height = nh;
        gl.viewport(0, 0, nw, nh);
      },
      renderBack(time, horFrac, eyeU, eyeV, rxFrac, ryFrac, gx, gy, wrath, impact, open, eclipse = 0, fx = 0.2, fy = 0.2, fz = 0, fw = 0.35) {
        drawPass(0.0, time, horFrac, eyeU, eyeV, rxFrac, ryFrac, gx, gy, wrath, impact, open, eclipse, fx, fy, fz, fw);
      },
      renderVeil(time, horFrac, eyeU, eyeV, rxFrac, ryFrac, gx, gy, wrath, impact, open, eclipse = 0, fx = 0.2, fy = 0.2, fz = 0, fw = 0.35) {
        drawPass(1.0, time, horFrac, eyeU, eyeV, rxFrac, ryFrac, gx, gy, wrath, impact, open, eclipse, fx, fy, fz, fw);
      },
      destroy() {
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      },
    };
  } catch (err) {
    console.warn('[abyss-clouds-gl] fallback to static clouds:', err);
    return null;
  }
}
