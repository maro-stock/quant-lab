import { Indicators, MarketData } from '../types/backtest';

function computeSma(series: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(series.length).fill(null);
  let sum = 0;
  for (let i = 0; i < series.length; i++) {
    sum += series[i];
    if (i >= period) {
      sum -= series[i - period];
    }
    if (i >= period - 1) {
      out[i] = sum / period;
    }
  }
  return out;
}

function computeDisparityFromSma(series: number[], sma: (number | null)[]): (number | null)[] {
  return series.map((v, i) => {
    const m = sma[i];
    if (m === null || m <= 0) return null;
    return (v / m - 1) * 100;
  });
}

function computeRatioDisparity(a: number[], b: number[], period: number): (number | null)[] {
  const ratio = a.map((av, i) => (b[i] > 0 ? av / b[i] : 1));
  const sma = computeSma(ratio, period);
  return computeDisparityFromSma(ratio, sma);
}

function computeExpandingDrawdown(series: number[]): number[] {
  const out: number[] = new Array(series.length).fill(0);
  let peak = 0;
  for (let i = 0; i < series.length; i++) {
    if (series[i] > peak) peak = series[i];
    out[i] = peak > 0 ? (series[i] / peak - 1) * 100 : 0;
  }
  return out;
}

export function computeIndicators(data: MarketData): Indicators {
  const n = data.dates.length;
  const qqqClose = data.assets.qqq.close;
  const spyClose = data.assets.spy.close;
  const schdClose = data.assets.schd.close;
  const goldClose = data.assets.gold.close;

  const qqqSma200 = computeSma(qqqClose, 200);
  const qqqDisparity200 = computeDisparityFromSma(qqqClose, qqqSma200);

  const spySma200 = computeSma(spyClose, 200);
  const spyDisparity200 = computeDisparityFromSma(spyClose, spySma200);

  const qqqSpyRatioDisparity200 = computeRatioDisparity(qqqClose, spyClose, 200);
  const qqqSchdRatioDisparity200 = computeRatioDisparity(qqqClose, schdClose, 200);
  const qqqGoldRatioDisparity200 = computeRatioDisparity(qqqClose, goldClose, 200);

  const qqqDrawdownExpanding = computeExpandingDrawdown(qqqClose);
  const spyDrawdownExpanding = computeExpandingDrawdown(spyClose);

  const qqqDrawdown252: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const start = Math.max(0, i - 251);
    let peak = 0;
    for (let j = start; j <= i; j++) {
      if (qqqClose[j] > peak) peak = qqqClose[j];
    }
    qqqDrawdown252[i] = peak > 0 ? (qqqClose[i] / peak - 1) * 100 : 0;
  }

  const vixRatio: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const v3 = data.macro.vix3m[i];
    if (v3 !== null && v3 > 0) {
      vixRatio[i] = data.macro.vix[i] / v3;
    }
  }

  return {
    qqqSma200,
    qqqDisparity200,
    spySma200,
    spyDisparity200,
    qqqSpyRatioDisparity200,
    qqqSchdRatioDisparity200,
    qqqGoldRatioDisparity200,
    qqqDrawdownExpanding,
    spyDrawdownExpanding,
    qqqDrawdown252,
    vixRatio,
  };
}
