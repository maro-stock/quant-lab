import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_PATH = path.join(ROOT, 'public', 'data', 'fear-greed-snapshot.json');
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const CBOE_VIX_URL = 'https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv';
const CBOE_VIX3M_URL = 'https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX3M_History.csv';

function parseCboeDate(str) {
  const s = str.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parts = s.split('/');
  if (parts.length !== 3) return null;
  const [mm, dd, yyyy] = parts;
  return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
}

async function fetchCboeCsv(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`CBOE HTTP ${res.status} for ${url}`);
  const text = await res.text();
  const lines = text.trim().split(/\r?\n/);
  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    if (cols.length < 5) continue;
    const date = parseCboeDate(cols[0]);
    const close = Number(cols[4]);
    if (date && Number.isFinite(close) && close > 0) {
      map.set(date, close);
    }
  }
  if (map.size < 1000) throw new Error(`Too few CBOE rows (${map.size}) for ${url}`);
  return map;
}

async function fetchYahooRecentCloses(symbol, range = '1y') {
  const encoded = encodeURIComponent(symbol);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?range=${range}&interval=1d`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Yahoo HTTP ${res.status} for ${symbol}`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  const ts = result?.timestamp || [];
  const closes = result?.indicators?.quote?.[0]?.close || [];
  const out = [];
  for (let i = 0; i < ts.length; i++) {
    const c = closes[i];
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
      out.push({ date: new Date(ts[i] * 1000).toISOString().slice(0, 10), close: c });
    }
  }
  return out;
}

async function fetchFredSeries(seriesId) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`FRED HTTP ${res.status} for ${seriesId}`);
  const lines = (await res.text()).trim().split(/\r?\n/);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const [date, valStr] = lines[i].split(',');
    const trimmed = (valStr ?? '').trim();
    if (!date || !trimmed || trimmed === '.') continue;
    const val = Number(trimmed);
    if (Number.isFinite(val) && val > 0) {
      rows.push({ date: date.trim(), value: Number(val.toFixed(2)) });
    }
  }
  return rows;
}

function loadExistingSnapshot() {
  if (!fs.existsSync(OUT_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  const prev = loadExistingSnapshot();

  // 1. Fetch official CBOE VIX & VIX3M (fast, cloud-friendly, never rate-limited)
  const [vixMap, vix3mMap] = await Promise.all([
    fetchCboeCsv(CBOE_VIX_URL),
    fetchCboeCsv(CBOE_VIX3M_URL),
  ]);

  const dates = [...vixMap.keys()].sort();
  const latestDate = dates[dates.length - 1];
  const latestVix = Number(vixMap.get(latestDate).toFixed(2));

  // Forward-fill latest VIX3M if VIX3M lags by 1 day
  let latestVix3m = null;
  for (let i = dates.length - 1; i >= Math.max(0, dates.length - 5); i--) {
    const v3 = vix3mMap.get(dates[i]);
    if (typeof v3 === 'number') {
      latestVix3m = Number(v3.toFixed(2));
      break;
    }
  }
  const latestVixRatio =
    latestVix3m !== null && latestVix3m > 0 ? Number((latestVix / latestVix3m).toFixed(3)) : null;

  // Traffic light classification (A04 rules)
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

  // Count distinct VIX >= 35 episodes since 2008-01-01
  const i2008 = dates.findIndex((d) => d >= '2008-01-01');
  let inEpisode = false;
  let episodesSince2008 = 0;
  let allInvertedSince2008 = true;
  let lastV3 = null;
  for (let i = Math.max(0, i2008); i < dates.length; i++) {
    const d = dates[i];
    const v = vixMap.get(d);
    if (vix3mMap.has(d)) lastV3 = vix3mMap.get(d);
    if (!inEpisode && v >= 35) {
      episodesSince2008++;
      inEpisode = true;
      if (lastV3 !== null && v <= lastV3) allInvertedSince2008 = false;
    } else if (inEpisode && v <= 20 && (lastV3 === null || v / lastV3 <= 0.9)) {
      inEpisode = false;
    }
  }

  // Build compact history from 2020-01-01 (every 5 trading days + peak VIX >= 35 + latest)
  const i2020 = dates.findIndex((d) => d >= '2020-01-01');
  const vixHistory = [];
  let histLastV3 = null;
  let lastKept = -1;
  for (let i = Math.max(0, i2020); i < dates.length; i++) {
    const d = dates[i];
    const v = vixMap.get(d);
    if (vix3mMap.has(d)) histLastV3 = vix3mMap.get(d);
    const isReg = (i - i2020) % 5 === 0;
    const isLast = i === dates.length - 1;
    const isPeak =
      v >= 35 &&
      i > 0 &&
      i < dates.length - 1 &&
      v >= vixMap.get(dates[i - 1]) &&
      v >= vixMap.get(dates[i + 1]);
    if ((isReg || isLast || isPeak) && i !== lastKept) {
      vixHistory.push({
        date: d,
        vix: Number(v.toFixed(2)),
        vix3m: histLastV3 !== null ? Number(histLastV3.toFixed(2)) : null,
      });
      lastKept = i;
    }
  }

  // 2. Soft-refresh QQQ MA200 preview + 2020~present MA200 gap history
  let ma200Preview = prev?.ma200Preview ?? {
    qqqClose: 0,
    qqqMa200: 0,
    gapPct: 0,
    isAboveMa200: true,
    light: 'normal_restore',
    lightLabel: '평시 유지 · 원복 구간',
  };
  let ma200History = prev?.ma200History ?? [];
  try {
    const qqqRows = await fetchYahooRecentCloses('QQQ', '10y');
    if (qqqRows.length >= 200) {
      const last = qqqRows[qqqRows.length - 1].close;
      let sum = 0;
      for (let i = qqqRows.length - 200; i < qqqRows.length; i++) sum += qqqRows[i].close;
      const ma200 = sum / 200;
      const gapPct = Number(((last / ma200 - 1) * 100).toFixed(2));
      let maLight = 'normal_restore';
      let maLightLabel = '평시 유지 · 원복 (0% 이상)';
      if (gapPct <= -10) {
        maLight = 'buy_trigger';
        maLightLabel = '과매도 · 저가 매수 (-10% 이하)';
      } else if (gapPct < 0) {
        maLight = 'watch';
        maLightLabel = '0~-10% 대기 구간';
      }
      ma200Preview = {
        qqqClose: Number(last.toFixed(2)),
        qqqMa200: Number(ma200.toFixed(2)),
        gapPct,
        isAboveMa200: last >= ma200,
        light: maLight,
        lightLabel: maLightLabel,
      };

      // Build 2020~present weekly-sampled MA200 gap history
      const hist = [];
      let rolling = 0;
      let lastKeptMa = -1;
      for (let i = 0; i < qqqRows.length; i++) {
        rolling += qqqRows[i].close;
        if (i >= 200) rolling -= qqqRows[i - 200].close;
        if (i < 199) continue;
        const dt = qqqRows[i].date;
        if (dt < '2020-01-01') continue;
        const ma = rolling / 200;
        const gp = Number(((qqqRows[i].close / ma - 1) * 100).toFixed(2));
        const isReg = i % 5 === 0;
        const isLast = i === qqqRows.length - 1;
        const isDeepTrough = gp <= -10 && i > 0 && i < qqqRows.length - 1 && qqqRows[i].close <= qqqRows[i - 1].close && qqqRows[i].close <= qqqRows[i + 1].close;
        if ((isReg || isLast || isDeepTrough) && i !== lastKeptMa) {
          hist.push({ date: dt, gapPct: gp });
          lastKeptMa = i;
        }
      }
      if (hist.length > 0) ma200History = hist;
    }
  } catch (err) {
    console.warn('[Warn] QQQ MA200 soft-refresh skipped:', err.message);
  }

  let hySpreadPreview = prev?.hySpreadPreview ?? {
    value: null,
    light: 'normal_restore',
    lightLabel: '평시 유지 · 원복 (4.0% 이하)',
  };
  let hyHistory = prev?.hyHistory ?? [];
  try {
    const fredRows = await fetchFredSeries('BAMLH0A0HYM2');
    // Seed 2020~2023 from local market-data.json if available, then overlay latest FRED rows
    const mergedHy = new Map();
    const marketPath = path.join(ROOT, 'public', 'data', 'market-data.json');
    if (fs.existsSync(marketPath)) {
      const md = JSON.parse(fs.readFileSync(marketPath, 'utf8'));
      for (let i = 0; i < md.dates.length; i++) {
        if (md.dates[i] >= '2020-01-01' && typeof md.macro.hySpread[i] === 'number') {
          mergedHy.set(md.dates[i], Number(md.macro.hySpread[i].toFixed(2)));
        }
      }
    }
    for (const r of fredRows) {
      if (r.date >= '2020-01-01') mergedHy.set(r.date, r.value);
    }
    const hyDates = [...mergedHy.keys()].sort();
    if (hyDates.length > 0) {
      const latestHy = mergedHy.get(hyDates[hyDates.length - 1]);
      let hyLight = 'normal_restore';
      let hyLightLabel = '평시 유지 · 원복 (4.0% 이하)';
      if (latestHy >= 6.0) {
        hyLight = 'buy_trigger';
        hyLightLabel = '신용 경색 · 진입 구간 (6.0% 이상)';
      } else if (latestHy > 4.0) {
        hyLight = 'watch';
        hyLightLabel = '4~6% 대기 구간';
      }
      hySpreadPreview = { value: latestHy, light: hyLight, lightLabel: hyLightLabel };

      const hist = [];
      let lastKeptHy = -1;
      for (let i = 0; i < hyDates.length; i++) {
        const val = mergedHy.get(hyDates[i]);
        const isReg = i % 5 === 0;
        const isLast = i === hyDates.length - 1;
        const isPeak =
          val >= 6.0 &&
          i > 0 &&
          i < hyDates.length - 1 &&
          val >= mergedHy.get(hyDates[i - 1]) &&
          val >= mergedHy.get(hyDates[i + 1]);
        if ((isReg || isLast || isPeak) && i !== lastKeptHy) {
          hist.push({ date: hyDates[i], value: val });
          lastKeptHy = i;
        }
      }
      if (hist.length > 0) hyHistory = hist;
    }
  } catch (err) {
    console.warn('[Warn] FRED HY spread soft-refresh skipped:', err.message);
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
      episodesSince2008,
      allInvertedSince2008,
    },
    ma200Preview,
    hySpreadPreview,
    vixHistory,
    ma200History,
    hyHistory,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(snapshot), 'utf8');
  console.log(
    `[Daily Signals] ${latestDate} | VIX=${latestVix} VIX3M=${latestVix3m} ratio=${latestVixRatio} light=${vixLight} | QQQ=${ma200Preview.qqqClose} (MA200 ${ma200Preview.gapPct}%) | HY=${hySpreadPreview.value}`,
  );
}

main().catch((err) => {
  console.error('Daily signal update failed:', err);
  process.exit(1);
});
