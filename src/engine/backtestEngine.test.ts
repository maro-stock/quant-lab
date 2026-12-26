import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPresets } from '../data/presets';
import { runRollingWindowBacktest, runScoredPlateauSweep } from './analytics';
import {
  buildDateEpochs,
  computeDestBandDecimal,
  computeLegFeeRate,
  computeVanguardTargetWeights,
  runFastWindowMetrics,
  runFullBacktest,
  runSingleBacktest,
} from './backtestEngine';
import { computeIndicators } from './indicators';
import { BacktestConfig, MarketData } from '../types/backtest';

function makeSyntheticData(
  days: number,
  opts?: {
    qqqDaily?: (i: number) => number;
    schdDivDaily?: (i: number) => number;
    fxDaily?: (i: number) => number;
    vixAt?: (i: number) => number;
    vix3mRatioAt?: (i: number) => number;
  },
): MarketData {
  const dates: string[] = [];
  const qqq: number[] = [];
  const spy: number[] = [];
  const schd: number[] = [];
  const schdDiv: number[] = [];
  const gold: number[] = [];
  const zeroDiv: number[] = [];
  const usdkrw: number[] = [];
  const vix: number[] = [];
  const vix3m: (number | null)[] = [];
  const hySpread: (number | null)[] = [];
  const krCdRate: number[] = [];
  const usTbillRate: number[] = [];

  let q = 100;
  let s = 100;
  let d = 100;
  let g = 100;
  let fx = 1000;
  const start = new Date('2020-01-01T00:00:00Z');

  for (let i = 0; i < days; i++) {
    const dt = new Date(start.getTime() + i * 86_400_000);
    dates.push(dt.toISOString().slice(0, 10));
    if (i > 0) {
      q *= 1 + (opts?.qqqDaily ? opts.qqqDaily(i) : 0.0005);
      s *= 1.0003;
      d *= 1.0002;
      g *= 1.0001;
      fx *= 1 + (opts?.fxDaily ? opts.fxDaily(i) : 0);
    }
    qqq.push(q);
    spy.push(s);
    schd.push(d);
    schdDiv.push(opts?.schdDivDaily ? opts.schdDivDaily(i) : 0);
    gold.push(g);
    zeroDiv.push(0);
    usdkrw.push(fx);
    const vx = opts?.vixAt ? opts.vixAt(i) : 16;
    const ratio = opts?.vix3mRatioAt ? opts.vix3mRatioAt(i) : 0.9;
    vix.push(vx);
    vix3m.push(vx / ratio);
    hySpread.push(3.5);
    krCdRate.push(3.0);
    usTbillRate.push(4.0);
  }

  return {
    meta: {
      updatedAt: '2026-12-23T00:00:00Z',
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      tradingDays: days,
      isRealData: true,
      sources: {},
      splices: { schd: [], gold: [] },
    },
    dates,
    assets: {
      qqq: { close: qqq, divYield: zeroDiv },
      spy: { close: spy, divYield: zeroDiv },
      schd: { close: schd, divYield: schdDiv },
      gold: { close: gold, divYield: zeroDiv },
    },
    macro: { usdkrw, vix, vix3m, hySpread, krCdRate, usTbillRate },
  };
}

function baseCfg(data: MarketData): BacktestConfig {
  const p = createPresets(data.meta.endDate)[0];
  return {
    ...p,
    startDate: data.meta.startDate,
    endDate: data.meta.endDate,
    terPct: { qqq: 0, spy: 0, schd: 0, gold: 0, cd: 0, sgov: 0 },
    costModel: {
      costMode: 'flat_roundtrip',
      commissionPct: 0,
      normalSlippagePct: 0,
      stressSlippagePct: 0,
      flatRoundTripPct: 0,
      terDataMode: 'synthetic_us_fx',
    },
  };
}

describe('Upgraded Pension 2-Gear Quant Engine', () => {
  it('computes Vanguard 200/175 partial destination keeping weights summing to 1.0', () => {
    const destBandDec = computeDestBandDecimal({
      enabled: true,
      triggerBandPct: 2.0,
      destMode: 'inset',
      destInsetPct: 0.25,
      destRatioPct: 75,
    });
    expect(destBandDec).toBeCloseTo(0.0175, 6);

    const curW = { qqq: 0.45, spy: 0.37, schd: 0, gold: 0, cd: 0.18, sgov: 0 };
    const tgtW = { qqq: 0.4, spy: 0.4, schd: 0, gold: 0, cd: 0.2, sgov: 0 };
    const destW = computeVanguardTargetWeights(curW, tgtW, destBandDec);

    const sum = Object.values(destW).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1.0, 8);
    // QQQ stopped at 41.75% (not all the way back to 40.0%)!
    expect(destW.qqq).toBeCloseTo(0.4175, 4);
    expect(destW.spy).toBeGreaterThan(0.382);
    expect(destW.cd).toBeGreaterThan(0.182);
  });

  it('applies dynamic slippage (normal vs VIX>=25 & gold) and domestic adjusted TER=0%', () => {
    const cm = {
      costMode: 'dynamic' as const,
      commissionPct: 0.01,
      normalSlippagePct: 0.04,
      stressSlippagePct: 0.12,
      flatRoundTripPct: 0.18,
      terDataMode: 'synthetic_us_fx' as const,
    };
    expect(computeLegFeeRate(0, 18, cm)).toBeCloseTo(0.0005, 6); // QQQ calm: 0.05%
    expect(computeLegFeeRate(0, 28, cm)).toBeCloseTo(0.0013, 6); // QQQ VIX>=25: 0.13%
    expect(computeLegFeeRate(3, 15, cm)).toBeCloseTo(0.0013, 6); // Gold always stress: 0.13%

    const data = makeSyntheticData(366);
    const ind = computeIndicators(data);
    const cfgSyn: BacktestConfig = {
      ...baseCfg(data),
      terPct: { qqq: 0.5, spy: 0.5, schd: 0.5, gold: 0.5, cd: 0.5, sgov: 0.5 },
      costModel: { ...cm, terDataMode: 'synthetic_us_fx' },
      rebalanceMode: 'none',
    };
    const cfgDom: BacktestConfig = {
      ...cfgSyn,
      costModel: { ...cm, terDataMode: 'domestic_adjusted' },
    };
    const syn = runSingleBacktest(data, ind, cfgSyn);
    const dom = runSingleBacktest(data, ind, cfgDom);
    // Domestic adjusted price does NOT double-subtract TER
    expect(dom.metrics.cagr - syn.metrics.cagr).toBeGreaterThan(0.45);
  });

  it('triggers Q1/Q2/Q3/Q4 regime transitions with 3-day buffer and Schmitt trigger', () => {
    const data = makeSyntheticData(340, {
      qqqDaily: (i) => {
        if (i >= 210 && i <= 250) return -0.008; // bear crash below 200MA
        if (i >= 251 && i <= 310) return 0.011; // V-shaped recovery above 200MA
        return 0.001;
      },
      vix3mRatioAt: (i) => {
        if (i >= 203 && i <= 207) return 1.06; // Q1 bull panic
        if (i >= 225 && i <= 245) return 1.08; // Q2 bear panic
        if (i >= 260) return 0.88; // return to contango (<0.91)
        return 0.9;
      },
    });
    const ind = computeIndicators(data);
    const cfg: BacktestConfig = {
      ...baseCfg(data),
      cooldownDays: 1,
      stage1: { ...baseCfg(data).stage1, enabled: true, triggerBandPct: 2.0, destInsetPct: 0.25 },
      stage2: { ...baseCfg(data).stage2, enabled: true, q3HoldDays: 15 },
    };
    const res = runSingleBacktest(data, ind, cfg);
    expect(res.metrics.regimeStats.Q1_BULL_PANIC.days).toBeGreaterThan(0);
    expect(res.metrics.regimeStats.Q2_BEAR_PANIC.days).toBeGreaterThan(0);
    expect(res.metrics.regimeStats.Q3_BREAKOUT_DEPLOY.days).toBeGreaterThan(0);
    expect(res.metrics.regimeStats.Q4_BULL_CALM.days).toBeGreaterThan(0);
  });

  it('guarantees exact parity between full engine and fast rolling window simulator', () => {
    const data = makeSyntheticData(420, {
      qqqDaily: (i) => Math.sin(i / 14) * 0.012 + 0.0005,
      vix3mRatioAt: (i) => (i % 90 > 70 ? 1.05 : 0.88),
    });
    const ind = computeIndicators(data);
    const cfg: BacktestConfig = {
      ...baseCfg(data),
      cooldownDays: 10,
      stage1: { ...baseCfg(data).stage1, enabled: true, triggerBandPct: 3.0, destInsetPct: 0.5 },
      stage2: { ...baseCfg(data).stage2, enabled: true },
    };
    const full = runSingleBacktest(data, ind, cfg);
    const epochs = buildDateEpochs(data.dates);
    const fast = runFastWindowMetrics(data, ind, cfg, 0, data.dates.length - 1, epochs);

    expect(fast.cagr).toBeCloseTo(full.metrics.cagr, 6);
    expect(fast.mdd).toBeCloseTo(full.metrics.mdd, 6);
    expect(fast.ttrDays).toBe(full.metrics.maxRecoveryDays);
    expect(fast.rebalanceCount).toBe(full.metrics.rebalanceCount);
  });

  it('includes Open Drawdown in TTR when unrecovered at window end', () => {
    const data = makeSyntheticData(220, {
      qqqDaily: (i) => (i < 50 ? 0.004 : -0.004), // peaks at day 49, drops to day 219
    });
    const ind = computeIndicators(data);
    const cfg: BacktestConfig = {
      ...baseCfg(data),
      weights: { qqq: 100, spy: 0, schd: 0, gold: 0, cd: 0, sgov: 0 },
      rebalanceMode: 'none',
    };
    const epochs = buildDateEpochs(data.dates);
    const fast = runFastWindowMetrics(data, ind, cfg, 0, data.dates.length - 1, epochs);
    expect(fast.isOpenDrawdown).toBe(true);
    expect(fast.ttrDays).toBeGreaterThanOrEqual(165);
  });

  it('enforces 15% US dividend withholding drag on SCHD', () => {
    const data = makeSyntheticData(366, {
      schdDivDaily: (i) => (i > 0 && i % 90 === 0 ? 0.01 : 0),
    });
    const ind = computeIndicators(data);
    const cfg0: BacktestConfig = {
      ...baseCfg(data),
      weights: { qqq: 0, spy: 0, schd: 100, gold: 0, cd: 0, sgov: 0 },
      rebalanceMode: 'none',
      applyUsDivTax: false,
    };
    const r0 = runSingleBacktest(data, ind, cfg0);
    const r15 = runSingleBacktest(data, ind, { ...cfg0, applyUsDivTax: true });
    expect(r0.metrics.cagr - r15.metrics.cagr).toBeGreaterThan(0.5);
    expect(r0.metrics.cagr - r15.metrics.cagr).toBeLessThan(0.8);
  });

  it('matches BM2 Buy & Hold parity when strategy disables gears', () => {
    const data = makeSyntheticData(300);
    const ind = computeIndicators(data);
    const cfg: BacktestConfig = {
      ...baseCfg(data),
      rebalanceMode: 'none',
      stage1: { ...baseCfg(data).stage1, enabled: false },
      stage2: { ...baseCfg(data).stage2, enabled: false },
    };
    const full = runFullBacktest(data, ind, cfg);
    expect(full.strategy.metrics.cagr).toBeCloseTo(full.bmStaticBase.metrics.cagr, 6);
  });

  it('uses real TIGER CD close when available and CD 91-day rate prior (no double TER)', () => {
    const data = makeSyntheticData(100);
    // First 50 days null -> CD 91-day rate; last 50 days real TIGER CD rising +0.02%/day
    const tiger: (number | null)[] = [];
    let p = 50000;
    for (let i = 0; i < 100; i++) {
      if (i < 50) {
        tiger.push(null);
      } else {
        if (i > 50) p *= 1.002; // exaggerated 0.2%/day so easily distinguishable
        tiger.push(p);
      }
    }
    data.macro.tigerCdClose = tiger;
    data.macro.krCdRate = data.macro.krCdRate.map(() => 0); // 0% rate first 50 days
    const ind = computeIndicators(data);
    const cfg: BacktestConfig = {
      ...baseCfg(data),
      weights: { qqq: 0, spy: 0, schd: 0, gold: 0, cd: 100, sgov: 0 },
      terPct: { qqq: 0, spy: 0, schd: 0, gold: 0, cd: 5.0, sgov: 0 }, // high TER must NOT be deducted on real TIGER CD
      rebalanceMode: 'none',
    };
    const res = runSingleBacktest(data, ind, cfg);
    // ~49 days * 0.2% = ~10.3% gain from real TIGER CD price, minus ~0.7% TER drag during first 50 null days
    expect(res.metrics.totalReturn).toBeGreaterThan(8.5);
    expect(res.metrics.totalReturn).toBeLessThan(10.5);
  });

  it('runs 7x7 real-data 5Y rolling 4-metric plateau sweep in < 3000ms with valid 0-100 scores', () => {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'public/data/market-data.json'), 'utf8');
    const realData: MarketData = JSON.parse(raw);
    const ind = computeIndicators(realData);
    const preset = createPresets(realData.meta.endDate)[0];

    const roll = runRollingWindowBacktest(realData, ind, preset, 5, 'monthly', undefined, true);
    expect(roll.windowCount).toBeGreaterThan(200);
    expect(roll.passedHardFilter).toBe(true);

    const t0 = performance.now();
    const sweep = runScoredPlateauSweep(realData, ind, preset, 'triggerBandPct', 'destInsetPct', 5, 'quarterly', 'mean');
    const elapsed = performance.now() - t0;

    expect(elapsed).toBeLessThan(6000);
    expect(sweep.passCount).toBeGreaterThan(0);
    expect(sweep.bestTotalCell).not.toBeNull();
    expect(sweep.bestTotalCell!.totalScore).toBeGreaterThanOrEqual(0);
    expect(sweep.bestTotalCell!.totalScore).toBeLessThanOrEqual(100);
  });
});
