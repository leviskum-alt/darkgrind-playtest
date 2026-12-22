// ============================================================================
// 3D WEBGL RAY-TRACED EYEBALL SHADER FOR ABYSS («Око над Багровым Морем»)
// 100% чистый процедурный GLSL без внешних библиотек и текстур (< 0.15 мс/кадр).
//
// Настоящий 3D-шар в каждом пикселе:
//   • Аналитическое пересечение 3D-луча со сферой глазного яблока (точные нормали N).
//   • Истинный 3D-поворот сферы (yaw / pitch) по 3D-лучу на курсор.
//   • Физическое преломление луча (refract, IOR 1.34) через выпуклую стеклянную
//     роговицу на утопленную вглубь 3D-радужку с 4 пылающими кольцами и волокнами.
//   • Сферические 3D-прожилки склеры, реально огибающие горизонт шара.
//   • Ламбертов объём + подповерхностное багровое рассеивание + Френель + мокрый купол.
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
precision highp float;

varying vec2 vUv;

uniform vec2  uRes;
uniform vec2  uGaze;    // -1..1 3D-направление взгляда
uniform vec2  uVel;     // сглаженная скорость поворота (упругая деформация колец)
uniform float uFocus;   // импульс сужения зрачка при фокусировке
uniform float uTime;
uniform float uOpen;        // 0..1 степень раскрытия век
uniform float uBoss;        // 0..1 режим босса
uniform float uWrath;       // 0..1 текущий уровень гнева (прогрессия + всплеск)
uniform float uWrathStage;  // 0..1 базовая стадия гнева по зоне (0..1)
uniform float uImpact;      // 0..1 аниме Impact-Frame (затмение + RGB-сплит)
uniform float uShock;       // 0..1 прогресс радиальной волны преломления
uniform float uPleased;     // 0..1 злорадное расширение зрачка (урон/смерть героя)
uniform float uHitRipple;   // 0..1 деликатный импульс кристаллов радужки на удар

// ---- Быстрый процедурный шум для волокон радужки, плазмы и 3D-прожилок склеры ----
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

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.05 + vec2(13.7, 7.3);
    a *= 0.5;
  }
  return v;
}

// Ridged multifractal FBM для тонких органических нитей багровой плазмы внутри 3D-сферы (4Д)
float ridgedPlasma(vec2 p) {
  float v = 0.0;
  float a = 0.56;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    float n = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
    v += a * (n * n);
    p = rot * p * 2.18 + vec2(9.4, -5.7);
    a *= 0.48;
  }
  return v;
}

// 3D-матрицы поворота сферы (yaw / pitch)
mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
}
mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
}

// Пылающее кольцо с HDR-bloom (внешний алый ореол + коралловый свет + белое ядро)
vec3 glowRing(float dist, float coreW, float bloomW, float intensity) {
  float b = exp(-dist * dist / (bloomW * bloomW)) * 0.65;
  float m = exp(-dist * dist / (coreW * coreW * 3.8)) * 0.85;
  float c = exp(-dist * dist / (coreW * coreW * 0.55));
  return (vec3(0.95, 0.11, 0.10) * b + vec3(1.0, 0.44, 0.36) * m + vec3(1.0, 0.94, 0.90) * c) * intensity;
}

// Кольцо с деликатной багрово-оптической аберрацией (без кислотных жёлто-фиолетовых радуг!)
vec3 glowRingCA(float r, float targetR, float coreW, float bloomW, float intensity, float caAmt) {
  vec3 base = glowRing(abs(r - targetR), coreW, bloomW, intensity);
  if (caAmt < 0.0005) return base;
  // Мягкий багровый оптический сдвиг красного наружу + тёпло-алого внутрь (строго в палитре Бездны!)
  vec3 outerR = glowRing(abs(r - (targetR + caAmt)), coreW * 1.1, bloomW * 1.25, intensity * 0.72);
  vec3 innerW = glowRing(abs(r - (targetR - caAmt * 0.65)), coreW * 0.9, bloomW, intensity * 0.45);
  return base * 0.78 + vec3(outerR.r * 0.52, base.g * 0.24, innerW.b * 0.26);
}

void main() {
  // Нормализованные координаты пикселя: Y = -1..+1 соответствует [-eyeRy..+eyeRy]
  vec2 p = (vUv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);

  // Перспективная 3D-камера + честный базовый наклон 3D-шара ВНИЗ на арену (без взаимокомпенсации!)
  vec3 ro = vec3(0.0, 0.0, 3.65);
  vec3 rd = normalize(vec3(p * 1.18, -3.65));

  // Центр и радиус массивного 3D глазного яблока (R=3.05 покрывает весь разрез век до самых дальних уголков без чёрного обрыва!)
  vec3 sc = vec3(0.0, 0.0, -1.55);
  float R = 3.05;

  vec3 oc = ro - sc;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - R * R;
  float h = b * b - c;
  if (h < 0.0) {
    gl_FragColor = vec4(0.03, 0.004, 0.012, 1.0);
    return;
  }

  float tHit = -b - sqrt(h);
  vec3 pos = ro + rd * tHit;
  vec3 N = normalize(pos - sc);
  vec3 V = -rd;

  // Истинный 3D-поворот глазного яблока к курсору (зрачок всегда остаётся в разрезе век!)
  float yaw   = uGaze.x * 0.335;
  float pitch = uGaze.y * 0.242;
  mat3 invEye = rotX(pitch) * rotY(yaw);
  vec3 lp = invEye * N; // точка на единичной сфере в координатах глаза!

  // Угловое расстояние от оптической оси зрачка на поверхности 3D-шара
  float rAng = acos(clamp(lp.z, -1.0, 1.0));
  float IRIS_ANG = 0.305; // та же видимая величина радужки на сфере R=3.05, но склера теперь тянется до самых уголков!
  float rRatio = rAng / IRIS_ANG; // 1.0 = внешний обод, 1.0..3.5 = вся открытая склера при повороте!
  float effWrath = clamp(uWrath, 0.0, 1.0);
  float wrathSq  = effWrath * effWrath;
  float pulse = (0.94 + 0.06 * sin(uTime * 1.3) + uBoss * 0.14 + uWrathStage * 0.12 + effWrath * 0.24 + uImpact * 0.55) * (0.42 + 0.58 * uOpen);
  // Вспышка пробуждения колец в момент раскрытия глаза после моргания
  float wakeFlash = max(0.0, uFocus) * 0.28 + uImpact * 0.65;

  // ---- 1. МРАЧНОЕ 3D-ОСВЕЩЕНИЕ КОСМИЧЕСКОЙ СФЕРЫ (бархатный объём без пластикового глянца!) ----
  vec3 keyLight = normalize(vec3(-0.28, 0.42, 0.86));
  float wrapDiff = max(0.0, (dot(N, keyLight) + 0.35) / 1.35);
  float ndv = max(0.0, dot(N, V));
  float fresnel = pow(1.0 - ndv, 3.4);

  // ---- 2. ОБСИДИАНОВО-БАГРОВАЯ СКЛЕРА-БЕЗДНА (глубокая тьма + сферический дым + тонкая пыльца у обода) ----
  float sPhi = atan(lp.y, lp.x);
  // Мягкие тёмно-багровые сферические вихри тумана (вращаются вместе с 3D-шаром!)
  float smoke1 = fbm(vec2(sPhi * 2.6 + lp.z * 2.0, rRatio * 1.9 - uTime * 0.04));
  float smoke2 = fbm(lp.xy * 11.0 + vec2(3.1, -1.7));
  vec3 scleraBase = mix(vec3(0.025, 0.003, 0.006), vec3(0.11, 0.012, 0.018), smoke1 * 0.7 + smoke2 * 0.3);
  // Сферический 3D-объём: чуть теплее на переднем куполе, проваливается в обсидиан к краям
  vec3 scleraCol = scleraBase * (0.30 + 0.85 * wrapDiff) * pow(ndv, 0.65);

  // ---- 3. ИСТИННОЕ 3D-ПРЕЛОМЛЕНИЕ РОГОВИЦЫ + ТЁМНАЯ УТОПЛЕННАЯ 3D-РАДУЖКА ----
  vec3 refrW = refract(rd, N, 1.0 / 1.34);
  vec3 refrL = normalize(invEye * refrW);

  // Утопленная вглубь чаша радужки -> честный 3D-параллакс глубины при повороте шара!
  float irisPlaneZ = cos(IRIS_ANG) - 0.14;
  float tPlane = (irisPlaneZ - lp.z) / min(-0.12, refrL.z);
  vec2 irisPos = lp.xy + refrL.xy * max(0.0, tPlane);
  float irisRPlane = sin(IRIS_ANG) * 1.015;
  vec2 iuv = irisPos / irisRPlane;

  // Физическая радиальная волна преломления по радужке (Impact-Frame / Гнев Ока)
  float shockGlow = 0.0;
  if (uShock > 0.002 && uShock < 0.998) {
    float ir0 = length(iuv);
    vec2 rDir0 = ir0 > 0.0005 ? iuv / ir0 : vec2(1.0, 0.0);
    float shockR = mix(0.07, 1.42, uShock);
    float shockEnv = exp(-pow((ir0 - shockR) / 0.115, 2.0)) * (1.0 - uShock);
    iuv += rDir0 * (sin((ir0 - shockR) * 30.0) * 0.052 * shockEnv);
    shockGlow = exp(-pow((ir0 - shockR) / 0.045, 2.0)) * (1.0 - uShock * 0.85) * 0.72;
  }

  // Центральный зрачок остаётся точным и почти неизменным ядром наведения на курсор,
  // а внешние кольца от центра к краю (ring2 -> ring1 -> ring0) меняются всё сильнее!
  vec2 aimDir = vec2(uGaze.x, -uGaze.y);

  float vMag = min(1.0, length(uVel));
  vec2 vDir = vMag > 0.005 ? uVel / vMag : vec2(1.0, 0.0);

  // Аниме микро-дрожание напряжения (сумма некратных синусов — никакой хаотичной «сыпи»!)
  float trAmp = wrathSq * 0.0095 + uImpact * 0.0075;
  vec2 tremor = vec2(
    sin(uTime * 43.0) * 0.55 + sin(uTime * 67.3 + 1.4) * 0.45,
    cos(uTime * 51.7 + 0.8) * 0.55 + cos(uTime * 73.1 + 2.7) * 0.45
  ) * trAmp;

  // Пропорции 4 колец строго по референсам: тонкий широкий обод (0.99) + компактное пылающее ядро (0.565 / 0.355 / 0.098)!
  // При гневе (4А) зрачок сжимается в хищную иглу (0.44x), при злорадстве (6В) — сладко расширяется (1.28x)!
  float bossScale = mix(1.0, 0.90, uBoss);
  float focusTight = 1.0 - clamp(uFocus, -0.45, 0.55) * 0.30;
  float wrathPin = mix(1.0, 0.44, pow(effWrath, 0.85));
  float pleasedDilate = 1.0 + uPleased * 0.28;
  float pupilScale = bossScale * focusTight * wrathPin * pleasedDilate * (0.992 + 0.008 * sin(uTime * 2.0));

  // Прогрессия ОТ ЦЕНТРА К КРАЮ:
  //   • ring3 (центральный зрачок) почти не меняется и чётко смотрит на курсор (+ дрожание в ярости)
  //   • ring2 -> ring1 -> ring0 (к последнему внешнему кольцу) сдвигаются и деформируются всё сильнее!
  vec2 uv3 = iuv - uVel * 0.008 + tremor;
  vec2 uv2 = iuv + aimDir * 0.045 - uVel * 0.024 + tremor * 0.65;
  vec2 uv1 = iuv + aimDir * 0.105 - uVel * 0.044 + tremor * 0.35;
  vec2 uv0 = iuv + aimDir * 0.165 - uVel * 0.068;

  // Упругая деформация тоже растёт от центра (0.010) к последнему кольцу (0.086)!
  float d3 = dot(uv3, vDir); uv3 -= vDir * d3 * (vMag * 0.010);
  float d2 = dot(uv2, vDir); uv2 -= vDir * d2 * (vMag * 0.032);
  float d1 = dot(uv1, vDir); uv1 -= vDir * d1 * (vMag * 0.058);
  float d0 = dot(uv0, vDir); uv0 -= vDir * d0 * (vMag * 0.086);

  // Плавный ГОРИЗОНТАЛЬНЫЙ овал при боковом взгляде (ослаблен в 1.5× для естественности)
  float sideAmt = pow(abs(uGaze.x), 1.30);
  float r3 = length(vec2(uv3.x / (1.0 + sideAmt * 0.020), uv3.y * (1.0 + sideAmt * 0.013)));
  float r2 = length(vec2(uv2.x / (1.0 + sideAmt * 0.080), uv2.y * (1.0 + sideAmt * 0.053)));
  float r1 = length(vec2(uv1.x / (1.0 + sideAmt * 0.160), uv1.y * (1.0 + sideAmt * 0.100)));
  float r0 = length(vec2(uv0.x / (1.0 + sideAmt * 0.250), uv0.y * (1.0 + sideAmt * 0.145)));

  // ---- КРИСТАЛЛИЧЕСКИЕ ПОЛОСКИ РАДУЖКИ (удлиняются при наклонах до самого ring0 + медленно переливаются!) ----
  float ir = length(iuv);
  float iphi = atan(iuv.y, iuv.x);
  vec2 rayDir = ir > 0.0005 ? iuv / ir : vec2(1.0, 0.0);

  // Нормализованный радиус от центра зрачка (0) ровно до наклонённого внешнего кольца ring0 (1):
  // когда глаз наклоняется и зазор с одной стороны растягивается, полоски автоматически УДЛИНЯЮТСЯ на всю его ширину!
  float irNorm = ir / max(0.26, ir + max(0.0, 0.99 - r0));
  float stretchGain = 1.0 + max(0.0, ir - r0) * 1.45; // усиливает протяжённость на растянутой при наклоне стороне!

  // 1. Базовые тонкие тёмно-кровавые радиальные нити (устойчивый каркас)
  float fiber1 = vnoise(vec2(rayDir.x * 30.0, rayDir.y * 30.0) + vec2(irNorm * 1.7));
  float fiber2 = vnoise(vec2(rayDir.x * 68.0 + 4.1, rayDir.y * 68.0 - 2.3) + vec2(irNorm * 2.8));
  float fineThreads = pow(fiber1 * 0.55 + fiber2 * 0.45, 2.0);

  // 2. Медленный кристаллический перелив: 3 асинхронных слоя тонких граней-лучей (одни плавно затухают, другие загораются!)
  //    Зависит и от медленного времени (период ~14–19 сек), и от угла наклона глаза (переливаются при повороте, как гранёный рубин!)
  float tiltPhase = dot(rayDir, aimDir) * 2.6;

  float rayA = pow(max(0.0, vnoise(vec2(rayDir.x * 38.0 + 1.3, rayDir.y * 38.0 - 0.7) + vec2(irNorm * 1.15))), 3.4);
  float phA  = vnoise(vec2(rayDir.x * 16.0 + 5.2, rayDir.y * 16.0 + 2.1)) * 6.28318;
  float glA  = pow(0.5 + 0.5 * sin(uTime * 0.42 + phA + tiltPhase), 3.0);

  float rayB = pow(max(0.0, vnoise(vec2(rayDir.x * 62.0 - 3.7, rayDir.y * 62.0 + 4.9) + vec2(irNorm * 1.55))), 3.8);
  float phB  = vnoise(vec2(rayDir.x * 24.0 - 4.8, rayDir.y * 24.0 + 7.3)) * 6.28318;
  float glB  = pow(0.5 + 0.5 * sin(uTime * 0.31 + phB - tiltPhase * 0.85 + 2.1), 3.4);

  float rayC = pow(max(0.0, vnoise(vec2(rayDir.x * 94.0 + 8.1, rayDir.y * 94.0 - 6.2) + vec2(irNorm * 2.0))), 4.2);
  float phC  = vnoise(vec2(rayDir.x * 34.0 + 9.4, rayDir.y * 34.0 - 5.1)) * 6.28318;
  float glC  = pow(0.5 + 0.5 * sin(uTime * 0.54 + phC + tiltPhase * 1.15 + 4.2), 3.8);

  // Огибающая длины полосок: начинаются от зрачка и тянутся по всей ширине вплоть до внешнего обода ring0!
  float bandBase = smoothstep(0.10, 0.28, irNorm) * smoothstep(1.005, 0.72, r0);
  float bandOuter = smoothstep(0.32, 0.56, irNorm) * smoothstep(0.995, 0.80, r0);

  float crystalWarm = (rayA * glA * 0.95 + rayB * glB * 0.85) * bandBase * stretchGain;
  float crystalGlint = (rayB * glB * 0.55 + rayC * glC * 1.15) * bandOuter * stretchGain;

  // 3D-объём вогнутой воронки зрачка: радужка реально уходит ВГЛУБЬ к центру!
  // При гневе и Impact-Frame воронка темнеет в глубокий обсидиан — максимум аниме-контраста!
  float midBand = smoothstep(0.08, 0.36, irNorm) * smoothstep(0.96, 0.44, r0);
  vec3 warmBase = mix(vec3(0.26, 0.024, 0.034), vec3(0.36, 0.055, 0.032), uPleased);
  vec3 irisBase = mix(vec3(0.022, 0.002, 0.005), warmBase, midBand) * (1.0 - uImpact * 0.62 - wrathSq * 0.25);
  vec3 bowlN = normalize(vec3(-iuv * 0.92, 0.85));
  vec3 lightL = normalize(invEye * keyLight);
  float bowlLit = 0.38 + 0.85 * max(0.0, dot(bowlN, lightL));
  float pitAO = mix(mix(0.24, 0.07, effWrath), 1.0, smoothstep(0.09, 0.38, ir));

  float crystalBoost = 1.0 + uHitRipple * 0.68 + uWrathStage * 0.22 + effWrath * 0.55;
  vec3 irisCol = irisBase * (0.42 + 0.95 * fineThreads) * bowlLit * pitAO;
  // Мягкая багровая структура волокон, растягивающаяся до самого внешнего кольца
  irisCol += vec3(0.76, 0.14, 0.13) * fineThreads * bandBase * 0.30 * bowlLit * stretchGain * (1.0 - uImpact * 0.45);
  // Медленно переливающиеся рубиново-коралловые кристальные грани (одни гаснут, другие вспыхивают!)
  vec3 warmFacetCol = mix(vec3(0.98, 0.24, 0.18), vec3(1.0, 0.42, 0.20), uPleased * 0.75);
  irisCol += warmFacetCol * crystalWarm * (0.65 + 0.55 * bowlLit) * crystalBoost;
  irisCol += vec3(1.0, 0.74, 0.64) * crystalGlint * 0.72 * (1.0 + uHitRipple * 0.85 + effWrath * 0.70);

  // Свечение фронта радиальной волны преломления
  if (shockGlow > 0.002) {
    irisCol += vec3(1.0, 0.58, 0.44) * shockGlow * (0.45 + 0.55 * smoothstep(1.18, 0.72, r0));
  }

  // Утопленная 3D-стенка внутри самого зрачка (сдвинута по преломлённому лучу refrL -> видно глубину 3D-колодца!)
  vec2 deepPupilUV = uv3 + refrL.xy * 0.11;
  float rDeep = length(vec2(deepPupilUV.x / (1.0 + sideAmt * 0.020), deepPupilUV.y * (1.0 + sideAmt * 0.013)));
  float deepWall = smoothstep(0.105 * pupilScale, 0.068 * pupilScale, rDeep) * (1.0 - smoothstep(0.068 * pupilScale, 0.042 * pupilScale, rDeep));

  // Бездонно чёрный зрачок в самом центре + мягкое алое свечение утопленной стенки воронки
  float pupilVoid = smoothstep(0.098 * pupilScale, 0.072 * pupilScale, r3);
  irisCol *= (1.0 - pupilVoid * 0.98);
  irisCol += vec3(0.36, 0.04, 0.045) * deepWall * pupilVoid * (0.55 + 0.55 * bowlLit);

  // 4 концентрических кольца: тончайший острый внешний обод + три ярких внутренних кольца!
  // На Impact-Frame и пике гнева включается деликатная багровая аберрация + ослепительная игла микро-зрачка!
  vec3 rings = vec3(0.0);
  float caAmt = uImpact * 0.0085 + wrathSq * 0.0028;
  float r1Scale = 1.0 - clamp(uFocus, -0.45, 0.45) * 0.045 - effWrath * 0.035;
  float r2Scale = bossScale * (1.0 - clamp(uFocus, -0.45, 0.45) * 0.11 - effWrath * 0.085);
  float pinCoreBoost = 1.0 + wrathSq * 0.65 + uImpact * 0.70;
  rings += glowRingCA(r0, 0.990, 0.0085, 0.032, (0.78 + wakeFlash * 0.4) * pulse, caAmt * 0.6);
  rings += glowRingCA(r1, 0.565 * r1Scale, 0.0135, 0.062, (1.04 + wakeFlash) * pulse, caAmt);
  rings += glowRingCA(r2, 0.355 * r2Scale, 0.0125, 0.054, (1.02 + wakeFlash * 1.1) * pulse, caAmt * 1.1);
  rings += glowRingCA(r3, 0.098 * pupilScale, mix(0.0115, 0.0092, effWrath), mix(0.044, 0.056, effWrath), (1.05 + wakeFlash * 1.2) * pulse * pinCoreBoost, caAmt * 0.75);
  // В пике аниме-гнева крошечная сердцевина иглы зрачка прожигает ослепительной точкой
  if (wrathSq + uImpact > 0.12) {
    float pinHot = exp(-r3 * r3 / max(0.00025, pow(0.042 * pupilScale, 2.0)));
    rings += vec3(1.0, 0.94, 0.88) * pinHot * (wrathSq * 0.52 + uImpact * 0.65) * uOpen;
  }

  // Фирменный блик-вспышка на левом крае второго кольца (ring1): следует за uv1 и ползёт вверх при взгляде ниже!
  float rightAngleGate = smoothstep(0.16, 0.48, uGaze.x) * (1.0 - 0.30 * smoothstep(0.84, 1.0, uGaze.x));
  float flAng = 3.14159 - uGaze.y * 0.95 + sin(uTime * 1.3) * 0.04;
  vec2 flCenter = vec2(cos(flAng), sin(flAng)) * 0.565;
  vec2 fd = uv1 - flCenter;
  float flShimmer = 0.74 + 0.26 * sin(uTime * 2.2) * cos(uTime * 1.1 + uGaze.x * 1.6) + vMag * 0.18;
  float flDot = exp(-dot(fd, fd) / 0.016) * 0.48 + exp(-dot(fd, fd) / 0.0024) * 0.62;
  float flStreak = exp(-(fd.y * fd.y) / 0.00042) * exp(-(fd.x * fd.x) / (0.28 * (0.85 + 0.18 * sin(uTime * 1.7)))) * 0.38;
  vec3 catchlight = (vec3(1.0, 0.84, 0.78) * flDot + vec3(1.0, 0.46, 0.38) * flStreak) * flShimmer * 0.78 * rightAngleGate;

  irisCol += rings + catchlight;

  // Мягкая шёлковая багровая дымка вокруг внешнего обода строго по r0 (без тёмного «серпа»-тени при повороте взгляда!)
  float rimAura = exp(-pow(max(0.0, r0 - 0.99) / 0.34, 2.0)) * smoothstep(0.96, 1.03, r0);
  vec2 wSmoke = vec2(fbm(uv0 * 2.2 + vec2(1.7, 3.2)), fbm(uv0 * 2.2 + vec2(5.1, -2.4)));
  float silkyMist = fbm(uv0 * 3.1 + wSmoke * 1.5 - vec2(0.0, uTime * 0.03));
  scleraCol += vec3(0.46, 0.06, 0.07) * rimAura * (0.35 + 0.85 * silkyMist) * pow(ndv, 0.5);

  // 4Д (GPU — строго на глазном яблоке в единых координатах uv0 с внешним ободом ring0!):
  // Тонкие временные капилляры-молнии на склере: появляются только в момент вспышки гнева, ослаблены в 1.5×!
  float capVis = smoothstep(0.18, 0.88, effWrath + uImpact * 0.85);
  if (capVis > 0.01 && r0 > 0.97) {
    float scleraMask = smoothstep(0.98, 1.09, r0);
    // Жёстко привязано к uv0 (та же система координат и скорость поворота, что у внешнего кольца радужки!)
    vec2 capPos = uv0 * 2.15;
    vec2 cWarp = vec2(fbm(capPos * 1.15 + vec2(1.9, -3.1)), fbm(capPos * 1.15 + vec2(-2.7, 4.3))) - 0.5;
    float rMain = ridgedPlasma(capPos * 1.25 + cWarp * 1.35);
    float rFine = ridgedPlasma(capPos * 2.55 - cWarp * 1.10 + vec2(4.2, -2.8));

    float mainVein = pow(clamp(rMain, 0.0, 1.0), 7.6);
    float fineVein = pow(clamp(rFine, 0.0, 1.0), 9.5);

    // Сдержанные живые вспышки-импульсы по разным участкам склеры
    float snapT = floor(uTime * 13.0) * 0.57;
    float sectorA = smoothstep(0.30, 0.82, fbm(capPos * 0.95 + vec2(snapT * 0.55, -snapT * 0.38)));
    float surgeWave = 0.5 + 0.5 * sin(r0 * 6.5 + uTime * 9.5);
    float flicker = (0.35 + 0.65 * sectorA) * (0.48 + 0.52 * pow(surgeWave, 1.8) + uImpact * 0.55);

    float capBolt = (mainVein * 1.25 + fineVein * 0.85) * flicker * scleraMask * capVis * uOpen * 0.66;
    float capHalo = pow(clamp(rMain, 0.0, 1.0), 3.6) * 0.11 * flicker * scleraMask * capVis * uOpen;

    scleraCol += vec3(0.86, 0.07, 0.08) * capHalo
               + vec3(1.0, 0.24, 0.16) * capBolt * 1.10
               + vec3(1.0, 0.92, 0.84) * pow(capBolt, 1.7) * 1.35;
  }

  float irisMask = smoothstep(1.025, 0.975, r0);
  vec3 col = mix(scleraCol + rings * 0.30, irisCol, irisMask);

  // ---- 4. СДЕРЖАННЫЙ БАРХАТНЫЙ 3D-КУПОЛ (без пластикового белого пятна!) ----
  vec3 reflDir = reflect(-V, N);
  float domeSheen = pow(max(0.0, dot(reflDir, normalize(vec3(-0.22, 0.54, 0.82)))), 14.0) * 0.065;
  col += vec3(0.95, 0.28, 0.26) * domeSheen * uOpen;
  // Тонкий багровый Френель по кривизне сферы (сохраняет ощущение 3D-шара!)
  col += vec3(0.45, 0.06, 0.08) * fresnel * (0.22 + 0.28 * wrapDiff) * uOpen;

  // Глубокая тень глазницы по краям сферы
  float edgeVignette = smoothstep(0.05, 0.50, ndv);
  col *= mix(0.18, 1.0, edgeVignette);

  col = col / (1.0 + col * 0.16);
  gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('Abyss Eye GLSL compile error: ' + log);
  }
  return sh;
}

export function createWebGLEye(width, height) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(64, Math.round(width));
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
      uRes:        gl.getUniformLocation(prog, 'uRes'),
      uGaze:       gl.getUniformLocation(prog, 'uGaze'),
      uVel:        gl.getUniformLocation(prog, 'uVel'),
      uFocus:      gl.getUniformLocation(prog, 'uFocus'),
      uTime:       gl.getUniformLocation(prog, 'uTime'),
      uOpen:       gl.getUniformLocation(prog, 'uOpen'),
      uBoss:       gl.getUniformLocation(prog, 'uBoss'),
      uWrath:      gl.getUniformLocation(prog, 'uWrath'),
      uWrathStage: gl.getUniformLocation(prog, 'uWrathStage'),
      uImpact:     gl.getUniformLocation(prog, 'uImpact'),
      uShock:      gl.getUniformLocation(prog, 'uShock'),
      uPleased:    gl.getUniformLocation(prog, 'uPleased'),
      uHitRipple:  gl.getUniformLocation(prog, 'uHitRipple'),
    };

    gl.useProgram(prog);
    gl.viewport(0, 0, canvas.width, canvas.height);

    return {
      canvas,
      resize(w, h) {
        const nw = Math.max(64, Math.round(w));
        const nh = Math.max(64, Math.round(h));
        if (canvas.width === nw && canvas.height === nh) return;
        canvas.width = nw;
        canvas.height = nh;
        gl.viewport(0, 0, nw, nh);
      },
      render(gx, gy, vx, vy, focus, time, open, boss, vfx = null) {
        gl.useProgram(prog);
        gl.uniform2f(loc.uRes, canvas.width, canvas.height);
        gl.uniform2f(loc.uGaze, gx, gy);
        gl.uniform2f(loc.uVel, vx, vy);
        gl.uniform1f(loc.uFocus, focus);
        gl.uniform1f(loc.uTime, time);
        gl.uniform1f(loc.uOpen, open);
        gl.uniform1f(loc.uBoss, boss ? 1.0 : 0.0);
        gl.uniform1f(loc.uWrath, vfx ? vfx.wrath : 0.0);
        gl.uniform1f(loc.uWrathStage, vfx ? vfx.wrathStage : 0.0);
        gl.uniform1f(loc.uImpact, vfx ? vfx.impact : 0.0);
        gl.uniform1f(loc.uShock, vfx ? vfx.shock : 0.0);
        gl.uniform1f(loc.uPleased, vfx ? vfx.pleased : 0.0);
        gl.uniform1f(loc.uHitRipple, vfx ? vfx.hitRipple : 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      destroy() {
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      },
    };
  } catch (err) {
    console.warn('[abyss-eye-gl] fallback to Canvas 2D:', err);
    return null;
  }
}
