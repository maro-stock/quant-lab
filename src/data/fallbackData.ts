import { MarketData } from '../types/backtest';

/**
 * Deterministic seeded PRNG (Mulberry32) used ONLY if public/data/market-data.json
 * fails to load. Clearly marked as isRealData: false in UI.
 */
function mulberry32(seed: number) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateTradingDates(start: string, end: string): string[] {
  const dates: string[] = [];
  const cur = new Date(`${start}T00:00:00Z`);
  const endDt = new Date(`${end}T00:00:00Z`);
  while (cur <= endDt) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      dates.push(cur.toISOString().slice(0, 10));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export function generateFallbackMarketData(): MarketData {
  const rand = mulberry32(20261223);
  const gauss = () => {
    const u1 = Math.max(1e-7, rand());
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  const dates = generateTradingDates('1999-03-10', '2026-12-22');
  const qqqClose: number[] = [];
  const qqqDiv: number[] = [];
  const spyClose: number[] = [];
  const spyDiv: number[] = [];
  const schdClose: number[] = [];
  const schdDiv: number[] = [];
  const goldClose: number[] = [];
  const goldDiv: number[] = [];
  const usdkrw: number[] = [];
  const vix: number[] = [];
  const vix3m: (number | null)[] = [];
  const hySpread: number[] = [];
  const krCdRate: number[] = [];
  const usTbillRate: number[] = [];

  let q = 51;
  let s = 128;
  let d = 24;
  let g = 28;
  let fx = 1200;
  let vx = 21;
  let hy = 4.2;

  for (let i = 0; i < dates.length; i++) {
    const dt = dates[i];
    const inDotcom = dt >= '2000-03-15' && dt <= '2002-10-09';
    const inGfc = dt >= '2007-10-15' && dt <= '2009-03-09';
    const inCovid = dt >= '2020-02-20' && dt <= '2020-03-23';
    const in2022 = dt >= '2022-01-04' && dt <= '2022-10-15';

    const stress = inDotcom ? 1.2 : inGfc ? 1.8 : inCovid ? 3.5 : in2022 ? 0.9 : 0;
    const common = gauss();

    const qDrift = inDotcom ? -0.0022 : inGfc ? -0.0018 : inCovid ? -0.015 : in2022 ? -0.0016 : 0.00062;
    const sDrift = inDotcom ? -0.0009 : inGfc ? -0.0019 : inCovid ? -0.014 : in2022 ? -0.001 : 0.00042;
    const dDrift = inDotcom ? -0.0003 : inGfc ? -0.0014 : inCovid ? -0.012 : in2022 ? -0.0001 : 0.00034;
    const gDrift = inGfc ? 0.0003 : in2022 ? 0.0001 : 0.00032;

    q *= Math.exp(qDrift + (0.013 + stress * 0.005) * (0.85 * common + 0.52 * gauss()));
    s *= Math.exp(sDrift + (0.009 + stress * 0.004) * (0.9 * common + 0.43 * gauss()));
    d *= Math.exp(dDrift + (0.0075 + stress * 0.003) * (0.72 * common + 0.69 * gauss()));
    g *= Math.exp(gDrift + 0.0095 * (-0.08 * common + 0.99 * gauss()));

    const fxTarget = inGfc ? 1480 : inCovid ? 1270 : in2022 ? 1400 : dt >= '2024-01-01' ? 1390 : 1150;
    fx += (fxTarget - fx) * 0.004 + gauss() * (stress > 0 ? 9 : 4) - common * stress * 2.2;
    fx = Math.max(920, Math.min(1650, fx));

    const vixTarget = inCovid ? 62 : inGfc ? 46 : inDotcom ? 32 : in2022 ? 28 : 16.5;
    vx += (vixTarget - vx) * 0.05 + gauss() * 1.4 - common * 1.1;
    vx = Math.max(10, Math.min(85, vx));

    const hyTarget = inGfc ? 12 : inCovid ? 8.5 : inDotcom ? 7.8 : in2022 ? 5.2 : 3.5;
    hy += (hyTarget - hy) * 0.02 + gauss() * 0.08;
    hy = Math.max(2.6, Math.min(20, hy));

    const isQuarterEnd = i > 0 && i % 63 === 0;
    qqqClose.push(Number(q.toFixed(4)));
    qqqDiv.push(isQuarterEnd ? 0.0018 : 0);
    spyClose.push(Number(s.toFixed(4)));
    spyDiv.push(isQuarterEnd ? 0.004 : 0);
    schdClose.push(Number(d.toFixed(4)));
    schdDiv.push(isQuarterEnd ? 0.009 : 0);
    goldClose.push(Number(g.toFixed(4)));
    goldDiv.push(0);

    usdkrw.push(Number(fx.toFixed(2)));
    vix.push(Number(vx.toFixed(2)));
    vix3m.push(dt >= '2007-12-04' ? Number((vx * (0.93 + 0.14 * Math.min(1, 22 / vx))).toFixed(2)) : null);
    hySpread.push(Number(hy.toFixed(2)));
    krCdRate.push(dt < '2008-09-01' ? 4.8 : dt < '2014-01-01' ? 3.1 : dt < '2022-01-01' ? 1.4 : 3.5);
    usTbillRate.push(dt < '2008-01-01' ? 3.8 : dt < '2016-01-01' ? 0.2 : dt < '2022-01-01' ? 1.4 : 4.8);
  }

  return {
    meta: {
      updatedAt: new Date().toISOString(),
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      tradingDays: dates.length,
      isRealData: false,
      sources: {
        qqq: '오프라인 시뮬레이션 폴백 (실데이터 로드 실패)',
        spy: '오프라인 시뮬레이션 폴백',
        schd: '오프라인 시뮬레이션 폴백',
        gold: '오프라인 시뮬레이션 폴백',
        vix: '오프라인 시뮬레이션 폴백',
        vix3m: '오프라인 시뮬레이션 폴백',
        usdkrw: '오프라인 시뮬레이션 폴백',
        hySpread: '오프라인 시뮬레이션 폴백',
        krCdRate: '오프라인 시뮬레이션 폴백',
        usTbillRate: '오프라인 시뮬레이션 폴백',
      },
      splices: { schd: [], gold: [] },
    },
    dates,
    assets: {
      qqq: { close: qqqClose, divYield: qqqDiv },
      spy: { close: spyClose, divYield: spyDiv },
      schd: { close: schdClose, divYield: schdDiv },
      gold: { close: goldClose, divYield: goldDiv },
    },
    macro: {
      usdkrw,
      vix,
      vix3m,
      hySpread,
      krCdRate,
      usTbillRate,
    },
  };
}
