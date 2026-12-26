import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const START_EPOCH = 920937600; // 1999-03-09 UTC (captures QQQ launch 1999-03-10)
const END_EPOCH = Math.floor(Date.now() / 1000) + 86400;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function toDateStr(unixSec) {
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

async function fetchWithRetry(url, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json,text/csv,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return res;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

async function fetchYahooSeries(symbol) {
  const encoded = encodeURIComponent(symbol);
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let lastErr;
  for (const host of hosts) {
    const url = `https://${host}/v8/finance/chart/${encoded}?period1=${START_EPOCH}&period2=${END_EPOCH}&interval=1d&events=div,splits`;
    try {
      const res = await fetchWithRetry(url, 2);
      const json = await res.json();
      const result = json?.chart?.result?.[0];
      if (!result || !result.timestamp) {
        throw new Error(`Empty Yahoo result for ${symbol}`);
      }
      const ts = result.timestamp;
      const quote = result.indicators?.quote?.[0] || {};
      const adjCloseArr = result.indicators?.adjclose?.[0]?.adjclose || quote.close || [];
      const closeArr = quote.close || [];
      const openArr = quote.open || [];
      const map = new Map();
      let prevClose = null;
      let prevAdj = null;
      for (let i = 0; i < ts.length; i++) {
        const d = toDateStr(ts[i]);
        const c = closeArr[i];
        const o = openArr[i];
        const a = adjCloseArr[i];
        if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) continue;
        const openVal = typeof o === 'number' && Number.isFinite(o) && o > 0 ? o : c;
        const adj = typeof a === 'number' && Number.isFinite(a) && a > 0 ? a : c;
        let divYield = 0;
        if (prevClose !== null && prevAdj !== null && prevClose > 0 && prevAdj > 0) {
          const priceRet = c / prevClose;
          const adjRet = adj / prevAdj;
          const rawDiv = adjRet / priceRet - 1;
          if (rawDiv > 1e-6 && rawDiv < 0.15) {
            divYield = rawDiv;
          }
        }
        map.set(d, { open: openVal, close: c, adj, divYield });
        prevClose = c;
        prevAdj = adj;
      }
      console.log(`[Yahoo] ${symbol}: ${map.size} rows`);
      return map;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function fetchFredCsv(seriesId) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`;
  const res = await fetchWithRetry(url, 3);
  const text = await res.text();
  const map = new Map();
  const lines = text.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const [date, valStr] = line.split(',');
    if (!date || !valStr || valStr === '.') continue;
    const val = Number(valStr);
    if (Number.isFinite(val)) {
      map.set(date.trim(), val);
    }
  }
  console.log(`[FRED] ${seriesId}: ${map.size} rows`);
  return map;
}

function buildAlignedSeries(dates, primaryMap) {
  const open = [];
  const close = [];
  const divYield = [];
  let lastValid = null;
  let lastValidOpen = null;
  // Find first valid value to backfill tiny leading gaps
  for (const d of dates) {
    if (primaryMap.has(d)) {
      const first = primaryMap.get(d);
      lastValid = first.close;
      lastValidOpen = first.open ?? first.close;
      break;
    }
  }
  for (const d of dates) {
    const pt = primaryMap.get(d);
    if (pt) {
      lastValid = pt.close;
      lastValidOpen = pt.open ?? pt.close;
      open.push(Number(lastValidOpen.toFixed(4)));
      close.push(Number(pt.close.toFixed(4)));
      divYield.push(Number(pt.divYield.toFixed(6)));
    } else {
      const fallback = lastValid ?? 1;
      open.push(Number((lastValidOpen ?? fallback).toFixed(4)));
      close.push(Number(fallback.toFixed(4)));
      divYield.push(0);
    }
  }
  return { open, close, divYield };
}

/**
 * Backward-splice a primary ETF series with earlier proxy series using price ratios
 * so price continuity is preserved at every splice seam.
 */
function buildSplicedSeries(dates, layers) {
  // layers: [{ name, map }] ordered newest/preferred first -> oldest fallback last
  const rawByDate = new Map();
  const spliceRecords = [];

  // Process from oldest fallback to newest primary so newest anchors levels
  const ordered = [...layers].reverse();
  let currentMap = null;
  let currentName = null;

  for (const layer of ordered) {
    if (!currentMap) {
      currentMap = new Map();
      for (const [d, pt] of layer.map.entries()) {
        currentMap.set(d, {
          open: pt.open ?? pt.close,
          close: pt.close,
          divYield: pt.divYield,
          source: layer.name,
        });
      }
      currentName = layer.name;
      continue;
    }

    // Find first date in dates where new layer exists
    let firstOverlapDate = null;
    for (const d of dates) {
      if (layer.map.has(d) && currentMap.has(d)) {
        firstOverlapDate = d;
        break;
      }
    }

    if (!firstOverlapDate) {
      for (const [d, pt] of layer.map.entries()) {
        currentMap.set(d, {
          open: pt.open ?? pt.close,
          close: pt.close,
          divYield: pt.divYield,
          source: layer.name,
        });
      }
      currentName = layer.name;
      continue;
    }

    const newPt = layer.map.get(firstOverlapDate);
    const oldPt = currentMap.get(firstOverlapDate);
    const scaleFactor = newPt.close / oldPt.close;

    const merged = new Map();
    for (const d of dates) {
      if (d < firstOverlapDate) {
        const prev = currentMap.get(d);
        if (prev) {
          merged.set(d, {
            open: (prev.open ?? prev.close) * scaleFactor,
            close: prev.close * scaleFactor,
            divYield: prev.divYield,
            source: prev.source,
          });
        }
      } else {
        const newer = layer.map.get(d);
        if (newer) {
          merged.set(d, {
            open: newer.open ?? newer.close,
            close: newer.close,
            divYield: newer.divYield,
            source: layer.name,
          });
        }
      }
    }
    spliceRecords.push({
      fromProxy: currentName,
      toPrimary: layer.name,
      spliceDate: firstOverlapDate,
    });
    currentMap = merged;
    currentName = layer.name;
  }

  for (const [k, v] of currentMap.entries()) {
    rawByDate.set(k, v);
  }

  const open = [];
  const close = [];
  const divYield = [];
  let firstValid = null;
  let firstValidOpen = null;
  for (const d of dates) {
    if (rawByDate.has(d)) {
      const first = rawByDate.get(d);
      firstValid = first.close;
      firstValidOpen = first.open ?? first.close;
      break;
    }
  }
  let lastValid = firstValid ?? 100;
  let lastValidOpen = firstValidOpen ?? lastValid;
  for (const d of dates) {
    const pt = rawByDate.get(d);
    if (pt) {
      lastValid = pt.close;
      lastValidOpen = pt.open ?? pt.close;
      open.push(Number(lastValidOpen.toFixed(4)));
      close.push(Number(pt.close.toFixed(4)));
      divYield.push(Number(pt.divYield.toFixed(6)));
    } else {
      open.push(Number(lastValidOpen.toFixed(4)));
      close.push(Number(lastValid.toFixed(4)));
      divYield.push(0);
    }
  }
  return { open, close, divYield, spliceRecords };
}

function alignMacroForwardFill(dates, map, { allowLeadingBackfill = true, fallback = null, round = 4 } = {}) {
  const out = [];
  const sortedKeys = [...map.keys()].sort();
  let lastVal = null;
  let ptr = 0;

  for (const d of dates) {
    while (ptr < sortedKeys.length && sortedKeys[ptr] <= d) {
      lastVal = map.get(sortedKeys[ptr]);
      ptr++;
    }
    if (lastVal !== null) {
      out.push(Number(lastVal.toFixed(round)));
    } else if (allowLeadingBackfill && sortedKeys.length > 0) {
      out.push(Number(map.get(sortedKeys[0]).toFixed(round)));
    } else {
      out.push(fallback);
    }
  }
  return out;
}

function alignVixSeries(dates, yahooMap) {
  const closeMap = new Map();
  for (const [d, pt] of yahooMap.entries()) {
    closeMap.set(d, pt.close);
  }
  return closeMap;
}

export async function fetchAndSaveMarketData() {
  console.log('Fetching real market data (1999-03-10 ~ present)...');

  const [
    qqqMap,
    vooMap,
    spyMap,
    schdMap,
    dvyMap,
    diaMap,
    gldMap,
    gcMap,
    vixRaw,
    vix3mRaw,
    krwYahooRaw,
    tigerCdRaw,
    dexkous,
    hySpreadRaw,
    baa10yRaw,
    krCdRaw,
    usTbillRaw,
  ] = await Promise.all([
    fetchYahooSeries('QQQ'),
    fetchYahooSeries('VOO').catch((e) => {
      console.warn('[Warn] VOO fetch failed, falling back to SPY:', e.message);
      return new Map();
    }),
    fetchYahooSeries('SPY'),
    fetchYahooSeries('SCHD'),
    fetchYahooSeries('DVY'),
    fetchYahooSeries('DIA'),
    fetchYahooSeries('GLD'),
    fetchYahooSeries('GC=F'),
    fetchYahooSeries('^VIX'),
    fetchYahooSeries('^VIX3M').catch((e) => {
      console.warn('[Warn] ^VIX3M fetch failed:', e.message);
      return new Map();
    }),
    fetchYahooSeries('KRW=X').catch((e) => {
      console.warn('[Warn] KRW=X fetch failed:', e.message);
      return new Map();
    }),
    fetchYahooSeries('357870.KS').catch((e) => {
      console.warn('[Warn] 357870.KS (TIGER CD) fetch failed:', e.message);
      return new Map();
    }),
    fetchFredCsv('DEXKOUS'),
    fetchFredCsv('BAMLH0A0HYM2'),
    fetchFredCsv('BAA10Y').catch((e) => {
      console.warn('[Warn] BAA10Y fetch failed:', e.message);
      return new Map();
    }),
    fetchFredCsv('IR3TIB01KRM156N').catch((e) => {
      console.warn('[Warn] IR3TIB01KRM156N fetch failed:', e.message);
      return new Map();
    }),
    fetchFredCsv('DTB3'),
  ]);

  const dates = [...qqqMap.keys()].filter((d) => d >= '1999-03-10').sort();
  if (dates.length < 5000) {
    throw new Error(`Expected >5000 QQQ trading days, got ${dates.length}`);
  }

  // Merge FRED DEXKOUS with Yahoo KRW=X for the latest days where FRED might lag
  const usdkrwMerged = new Map(dexkous);
  const lastFredKrwDate = [...dexkous.keys()].sort().pop() || '1900-01-01';
  for (const [d, pt] of krwYahooRaw.entries()) {
    if (d > lastFredKrwDate && pt.close > 800 && pt.close < 2500) {
      usdkrwMerged.set(d, pt.close);
    }
  }

  const qqq = buildAlignedSeries(dates, qqqMap);
  // S&P500: real VOO (2010-09~) spliced backward with SPY (1999-03~2010-09)
  const spyRes =
    vooMap.size > 0
      ? buildSplicedSeries(dates, [
          { name: 'VOO', map: vooMap },
          { name: 'SPY', map: spyMap },
        ])
      : { ...buildAlignedSeries(dates, spyMap), spliceRecords: [] };

  // SCHD backward splice: SCHD (2011-10~) <- DVY (2003-11~) <- DIA (1999-03~)
  const schdRes = buildSplicedSeries(dates, [
    { name: 'SCHD', map: schdMap },
    { name: 'DVY', map: dvyMap },
    { name: 'DIA', map: diaMap },
  ]);

  // Gold backward splice: GLD (2004-11~) <- GC=F (2000-08~) <- flat pre-2000-08
  const goldFlat = new Map();
  if (gcMap.size > 0) {
    const firstGcDate = [...gcMap.keys()].sort()[0];
    const firstGcPrice = gcMap.get(firstGcDate).close;
    for (const d of dates) {
      if (d <= firstGcDate) {
        goldFlat.set(d, { open: firstGcPrice, close: firstGcPrice, adj: firstGcPrice, divYield: 0 });
      }
    }
  }
  const goldRes = buildSplicedSeries(dates, [
    { name: 'GLD', map: gldMap },
    { name: 'GC=F', map: gcMap },
    { name: 'FLAT_PROXY', map: goldFlat },
  ]);
  // Gold has no dividends
  const goldDivZero = goldRes.divYield.map(() => 0);

  const vixMap = alignVixSeries(dates, vixRaw);
  const vix3mMap = alignVixSeries(dates, vix3mRaw);
  const tigerCdMap = new Map();
  for (const [d, pt] of tigerCdRaw.entries()) {
    if (d >= '2020-07-07' && pt.adj > 0) {
      tigerCdMap.set(d, pt.adj);
    }
  }
  const tigerCdStartDate = [...tigerCdMap.keys()].sort()[0] || null;

  const usdkrw = alignMacroForwardFill(dates, usdkrwMerged, { allowLeadingBackfill: true, round: 2 });
  const vix = alignMacroForwardFill(dates, vixMap, { allowLeadingBackfill: true, round: 2 });
  // VIX3M starts 2007-12-04 -> keep null before start date!
  const vix3m = alignMacroForwardFill(dates, vix3mMap, { allowLeadingBackfill: false, fallback: null, round: 2 });
  // TIGER CD (357870.KS) starts 2020-07-07 -> keep null before listing date!
  const tigerCdClose = alignMacroForwardFill(dates, tigerCdMap, { allowLeadingBackfill: false, fallback: null, round: 2 });
  // Stitch BAMLH0A0HYM2 (recent 3Y) backward with BAA10Y credit spread scaled by median overlap ratio
  const firstHyDate = [...hySpreadRaw.keys()].sort()[0] || null;
  const hyMerged = new Map(hySpreadRaw);
  let hySpliceInfo = null;
  if (firstHyDate && baa10yRaw.size > 0) {
    const ratios = [];
    for (const [d, hyVal] of hySpreadRaw.entries()) {
      const baaVal = baa10yRaw.get(d);
      if (typeof baaVal === 'number' && baaVal > 0.3 && hyVal > 0.5) {
        ratios.push(hyVal / baaVal);
      }
    }
    ratios.sort((a, b) => a - b);
    const scaleRatio = ratios.length > 0 ? ratios[Math.floor(ratios.length / 2)] : 2.1;
    for (const [d, baaVal] of baa10yRaw.entries()) {
      if (d < firstHyDate) {
        hyMerged.set(d, baaVal * scaleRatio);
      }
    }
    hySpliceInfo = {
      fromProxy: `BAA10Y×${scaleRatio.toFixed(2)}`,
      toPrimary: 'BAMLH0A0HYM2',
      spliceDate: firstHyDate,
    };
    console.log(`[HY Splice] Pre-${firstHyDate} filled via BAA10Y × ${scaleRatio.toFixed(2)} (${ratios.length} overlap pts)`);
  }
  const hySpread = alignMacroForwardFill(dates, hyMerged, { allowLeadingBackfill: true, fallback: null, round: 2 });
  const krCdRate = alignMacroForwardFill(
    dates,
    krCdRaw.size > 0 ? krCdRaw : new Map([[dates[0], 3.3]]),
    { allowLeadingBackfill: true, fallback: 3.3, round: 2 },
  );
  const usTbillRate = alignMacroForwardFill(dates, usTbillRaw, { allowLeadingBackfill: true, fallback: 4.0, round: 2 });

  const lastDate = dates[dates.length - 1];
  const lastFredCdDate = [...krCdRaw.keys()].sort().pop() || null;

  const payload = {
    meta: {
      updatedAt: new Date().toISOString(),
      startDate: dates[0],
      endDate: lastDate,
      tradingDays: dates.length,
      isRealData: true,
      sources: {
        qqq: 'Yahoo Finance (QQQ)',
        spy: vooMap.size > 0 ? 'Yahoo Finance (VOO 2010-09~ ← SPY)' : 'Yahoo Finance (SPY)',
        schd: 'Yahoo Finance (SCHD ← DVY ← DIA)',
        gold: 'Yahoo Finance (GLD ← GC=F)',
        vix: 'Yahoo Finance (^VIX)',
        vix3m: 'Yahoo Finance (^VIX3M, 2007-12~)',
        usdkrw: `FRED (DEXKOUS ~${lastFredKrwDate}) + Yahoo (KRW=X)`,
        hySpread: hySpliceInfo
          ? `FRED (BAMLH0A0HYM2 ${hySpliceInfo.spliceDate}~ ← ${hySpliceInfo.fromProxy})`
          : 'FRED (BAMLH0A0HYM2)',
        krCdRate: lastFredCdDate ? `FRED (IR3TIB01KRM156N ~${lastFredCdDate})` : 'Default 3.3%',
        tigerCdClose: tigerCdStartDate
          ? `Yahoo Finance (357870.KS ${tigerCdStartDate}~)`
          : 'Unavailable (CD 91-day fallback)',
        usTbillRate: 'FRED (DTB3)',
      },
      splices: {
        spy: spyRes.spliceRecords,
        schd: schdRes.spliceRecords,
        gold: goldRes.spliceRecords,
        hySpread: hySpliceInfo ? [hySpliceInfo] : [],
      },
    },
    dates,
    assets: {
      qqq: { open: qqq.open, close: qqq.close, divYield: qqq.divYield },
      spy: { open: spyRes.open, close: spyRes.close, divYield: spyRes.divYield },
      schd: { open: schdRes.open, close: schdRes.close, divYield: schdRes.divYield },
      gold: { open: goldRes.open, close: goldRes.close, divYield: goldDivZero },
    },
    macro: {
      usdkrw,
      vix,
      vix3m,
      hySpread,
      krCdRate,
      usTbillRate,
      tigerCdClose,
    },
  };

  const outPath = path.resolve(process.cwd(), 'public', 'data', 'market-data.json');
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(payload), 'utf8');
  console.log(`Saved ${outPath} (${dates.length} trading days, ${dates[0]} ~ ${lastDate})`);
  return payload.meta;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  fetchAndSaveMarketData().catch((err) => {
    console.error('Failed to fetch market data:', err);
    process.exit(1);
  });
}
