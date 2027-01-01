import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MARKET_PATH = path.join(ROOT, 'public', 'data', 'market-data.json');
const OUT_PATH = path.join(ROOT, 'public', 'data', 'fear-greed-snapshot.json');

const d = JSON.parse(fs.readFileSync(MARKET_PATH, 'utf8'));
const dates = d.dates;
const N = dates.length;
const vixArr = d.macro.vix;
const vix3mArr = d.macro.vix3m;
const qqqClose = d.assets.qqq.close;
const hyArr = d.macro.hySpread;

const lastIdx = N - 1;
const latestDate = dates[lastIdx];
const latestVix = Number(vixArr[lastIdx].toFixed(2));
const latestVix3m = vix3mArr[lastIdx] !== null ? Number(vix3mArr[lastIdx].toFixed(2)) : null;
const latestVixRatio =
  latestVix3m !== null && latestVix3m > 0 ? Number((latestVix / latestVix3m).toFixed(3)) : null;

// QQQ 200-day simple moving average (for upcoming indicator #2)
let ma200Sum = 0;
const maWin = Math.min(200, N);
for (let i = N - maWin; i < N; i++) {
  ma200Sum += qqqClose[i];
}
const latestQqqClose = Number(qqqClose[lastIdx].toFixed(2));
const latestQqqMa200 = Number((ma200Sum / maWin).toFixed(2));
const latestQqqMa200GapPct = Number(((latestQqqClose / latestQqqMa200 - 1) * 100).toFixed(2));

const latestHySpread = hyArr[lastIdx] !== null ? Number(hyArr[lastIdx].toFixed(2)) : null;

// Live traffic-light status based on A04 rules:
// Entry: VIX >= 35 | Restore: VIX <= 20 && VIX/VIX3M <= 0.90
let vixLight = 'caution';
let vixLightLabel = '관망 구간 (기존 룰 유지)';
if (latestVix >= 35) {
  vixLight = 'buy_trigger';
  vixLightLabel = '예외 매수 발동 (VIX ≥ 35)';
} else if (latestVix >= 25) {
  vixLight = 'watch';
  vixLightLabel = '경계 단계 (VIX 25~35)';
} else if (latestVix <= 20 && (latestVixRatio === null || latestVixRatio <= 0.9)) {
  vixLight = 'normal_restore';
  vixLightLabel = '평시 안정 · 기존 리밸런싱 유지';
}

// Count distinct VIX >= 35 trigger episodes since 2008-01-01 (reset after VIX <= 20)
const i2008 = dates.findIndex((x) => x >= '2008-01-01');
let inEpisode = false;
let vix35Events2008 = 0;
let vix35AllInverted2008 = true;
for (let i = Math.max(0, i2008); i < N; i++) {
  const v = vixArr[i];
  const v3 = vix3mArr[i];
  if (!inEpisode && v >= 35) {
    vix35Events2008++;
    inEpisode = true;
    if (v3 !== null && v <= v3) {
      vix35AllInverted2008 = false;
    }
  } else if (inEpisode && v <= 20 && (v3 === null || v / v3 <= 0.9)) {
    inEpisode = false;
  }
}

// Extract compact history from 2020-01-01: every 5 trading days + peak VIX >= 35 days + latest date
const i2020 = dates.findIndex((x) => x >= '2020-01-01');
const vixHistory = [];
let lastKeptIdx = -1;
for (let i = Math.max(0, i2020); i < N; i++) {
  const isRegular = (i - i2020) % 5 === 0;
  const isLast = i === N - 1;
  const isPeakSpike = vixArr[i] >= 35 && i > 0 && i < N - 1 && vixArr[i] >= vixArr[i - 1] && vixArr[i] >= vixArr[i + 1];
  if ((isRegular || isLast || isPeakSpike) && i !== lastKeptIdx) {
    vixHistory.push({
      date: dates[i],
      vix: Number(vixArr[i].toFixed(2)),
      vix3m: vix3mArr[i] !== null ? Number(vix3mArr[i].toFixed(2)) : null,
    });
    lastKeptIdx = i;
  }
}

const snapshot = {
  generatedAt: new Date().toISOString(),
  latestDate,
  vix: {
    value: latestVix,
    vix3m: latestVix3m,
    ratio: latestVixRatio,
    isInverted: latestVix3m !== null ? latestVix > latestVix3m : false,
    light: vixLight,
    lightLabel: vixLightLabel,
    entryThreshold: 35,
    exitVixThreshold: 20,
    exitRatioThreshold: 0.9,
    episodesSince2008: vix35Events2008,
    allInvertedSince2008: vix35AllInverted2008,
  },
  ma200Preview: {
    qqqClose: latestQqqClose,
    qqqMa200: latestQqqMa200,
    gapPct: latestQqqMa200GapPct,
    isAboveMa200: latestQqqClose > latestQqqMa200,
  },
  hySpreadPreview: {
    value: latestHySpread,
  },
  vixHistory,
};

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(snapshot), 'utf8');
const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
console.log(`Saved ${OUT_PATH} (${kb} KB) | ${latestDate} VIX=${latestVix} VIX3M=${latestVix3m} ratio=${latestVixRatio} light=${vixLight} history=${vixHistory.length}pts`);
console.log(`2008+ VIX>=35 episodes: ${vix35Events2008} (all inverted: ${vix35AllInverted2008}) | QQQ=${latestQqqClose} MA200=${latestQqqMa200} (${latestQqqMa200GapPct}%) | HY=${latestHySpread}`);
