// Форматирование чисел: 1234 → 1.2K, дальше M, B, T, Qa... aa, ab...
const SUFFIXES = [
  '', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc',
  'aa', 'ab', 'ac', 'ad', 'ae', 'af', 'ag', 'ah', 'ai', 'aj', 'ak', 'al', 'am',
  'an', 'ao', 'ap', 'aq', 'ar', 'as', 'at', 'au', 'av', 'aw', 'ax', 'ay', 'az',
];

export function fmt(n) {
  if (typeof n !== 'number' || Number.isNaN(n)) return '0';
  if (!isFinite(n)) return n < 0 ? '-∞' : '∞';
  if (n < 0) return '-' + fmt(-n);
  if (n < 1000) return n < 10 ? (Math.round(n * 10) / 10).toString().replace(/\.0$/, '') : Math.floor(n).toString();
  let tier = Math.floor(Math.log10(n) / 3);
  if (tier >= SUFFIXES.length) return n.toExponential(2);
  let scaled = n / Math.pow(10, tier * 3);
  let decimals = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  if (Number(scaled.toFixed(decimals)) >= 1000 && tier + 1 < SUFFIXES.length) {
    tier++;
    scaled /= 1000;
    decimals = 2;
  }
  return scaled.toFixed(decimals).replace(/\.0+$/, '') + SUFFIXES[tier];
}

export function fmtPct(n) {
  return fmt(n) + '%';
}

export function fmtTime(sec) {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h > 0) return `${h} ч ${m} мин`;
  if (m > 0) return `${m} мин ${s} с`;
  return `${s} с`;
}

export function rand(min, max) {
  return min + Math.random() * (max - min);
}

export function randInt(min, max) {
  return Math.floor(rand(min, max + 1));
}

export function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// стабильный id предмета: кнопки инвентаря ссылаются на него, а не на индекс
// (сумка перестраивается фоновыми продажами — индекс между отрисовкой и кликом устаревает)
let uidCounter = 0;
export function uid() {
  return 'i' + Date.now().toString(36) + (uidCounter++).toString(36) + Math.floor(Math.random() * 1296).toString(36);
}
