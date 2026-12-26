import { CRISIS_PERIODS, HARD_FILTER_MAX_ANNUAL_REBALANCES } from '../data/presets';
import {
  AccountType,
  BacktestConfig,
  BacktestMetrics,
  CrisisResult,
  Indicators,
  MarketData,
  PlateauAggMode,
  RollingSlideMode,
  RollingWindowPoint,
  RollingWindowSummary,
  RollingWindowYears,
  ScoringHeatmapCell,
  ScoringPlateauResult,
  SweepParamKey,
} from '../types/backtest';
import {
  buildDateEpochs,
  findDateRange,
  getBenchmark100Weights,
  normalizeWeights,
  runFastWindowMetrics,
  runSingleBacktest,
  weightsToArray,
} from './backtestEngine';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * Math.max(0, Math.min(1, p));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function median(sorted: number[]): number {
  return percentile(sorted, 0.5);
}

export interface TwoTrackResult {
  track10Y: {
    strategy: BacktestMetrics;
    bm100: BacktestMetrics;
    bmStatic: BacktestMetrics;
    bmMonthly: BacktestMetrics;
  };
  track25Y: {
    strategy: BacktestMetrics;
    bm100: BacktestMetrics;
    bmStatic: BacktestMetrics;
    bmMonthly: BacktestMetrics;
  };
  inSample: {
    range: string;
    strategy: BacktestMetrics;
    bm100: BacktestMetrics;
    bmStatic: BacktestMetrics;
  };
  outOfSample: {
    range: string;
    strategy: BacktestMetrics;
    bm100: BacktestMetrics;
    bmStatic: BacktestMetrics;
  };
}

export function runTwoTrackAndSplit(
  data: MarketData,
  indicators: Indicators,
  config: BacktestConfig,
  splitYear: number,
): TwoTrackResult {
  const endDate = data.meta.endDate;
  const bm100W = getBenchmark100Weights(config.weights);

  const runBundle = (start: string, end: string) => {
    const c: BacktestConfig = { ...config, startDate: start, endDate: end };
    return {
      strategy: runSingleBacktest(data, indicators, c).metrics,
      bm100: runSingleBacktest(data, indicators, c, 'BM1', bm100W, 'none', true).metrics,
      bmStatic: runSingleBacktest(data, indicators, c, 'BM2', c.weights, 'none', true).metrics,
      bmMonthly: runSingleBacktest(data, indicators, c, 'BM3', c.weights, 'monthly', true).metrics,
    };
  };

  const track10YStart = '2016-01-01';
  const track25YStart = data.meta.startDate;
  const splitEnd = `${splitYear - 1}-12-31`;
  const splitStart = `${splitYear}-01-01`;

  return {
    track10Y: runBundle(track10YStart, endDate),
    track25Y: runBundle(track25YStart, endDate),
    inSample: {
      range: `${track25YStart} ~ ${splitEnd}`,
      ...runBundle(track25YStart, splitEnd),
    },
    outOfSample: {
      range: `${splitStart} ~ ${endDate}`,
      ...runBundle(splitStart, endDate),
    },
  };
}

export function runCrisisStressTests(
  data: MarketData,
  indicators: Indicators,
  config: BacktestConfig,
): CrisisResult[] {
  const bm100W = getBenchmark100Weights(config.weights);
  return CRISIS_PERIODS.filter((p) => p.startDate < data.meta.endDate).map((period) => {
    const effEnd = period.endDate > data.meta.endDate ? data.meta.endDate : period.endDate;
    const krwCfg: BacktestConfig = {
      ...config,
      startDate: period.startDate,
      endDate: effEnd,
      currency: 'KRW',
      monthlyContribution: 0,
    };
    const usdCfg: BacktestConfig = { ...krwCfg, currency: 'USD' };

    const stratKrw = runSingleBacktest(data, indicators, krwCfg).metrics;
    const stratUsd = runSingleBacktest(data, indicators, usdCfg).metrics;
    const bm100Krw = runSingleBacktest(data, indicators, krwCfg, 'BM1', bm100W, 'none', true).metrics;
    const bmStaticKrw = runSingleBacktest(data, indicators, krwCfg, 'BM2', krwCfg.weights, 'none', true).metrics;
    const bmMonthlyKrw = runSingleBacktest(data, indicators, krwCfg, 'BM3', krwCfg.weights, 'monthly', true).metrics;

    let sIdx = 0;
    while (sIdx < data.dates.length - 1 && data.dates[sIdx] < period.startDate) sIdx++;
    let eIdx = data.dates.length - 1;
    while (eIdx > sIdx && data.dates[eIdx] > effEnd) eIdx--;
    const fxStart = data.macro.usdkrw[sIdx];
    const fxEnd = data.macro.usdkrw[eIdx];
    const fxReturnPct = fxStart > 0 ? (fxEnd / fxStart - 1) * 100 : 0;

    return {
      period: { ...period, endDate: effEnd },
      strategyKrw: stratKrw,
      strategyUsd: stratUsd,
      bm100Krw,
      bmStaticKrw,
      bmMonthlyKrw,
      fxReturnPct,
      fxShieldMddDelta: stratKrw.mdd - stratUsd.mdd,
    };
  });
}

/**
 * Rolling Window Backtest across fixed 3Y / 5Y / 7Y windows sliding monthly (21d) or quarterly (63d).
 * Computes Median, P10 worst-tail, TTR (incl. Open Drawdown), Hard Filter (<=18/yr), and Win Rates vs BM1 & BM2.
 */
export function runRollingWindowBacktest(
  data: MarketData,
  indicators: Indicators,
  config: BacktestConfig,
  windowYears: RollingWindowYears,
  slideMode: RollingSlideMode,
  cachedEpochs?: Float64Array,
  useFullHistory = false,
): RollingWindowSummary {
  const epochs = cachedEpochs ?? buildDateEpochs(data.dates);
  const [rangeStart, rangeEnd] = useFullHistory
    ? [0, data.dates.length - 1]
    : findDateRange(data.dates, config.startDate, config.endDate);

  const winDays = windowYears * 252;
  const step = slideMode === 'monthly' ? 21 : 63;

  const bm1W = weightsToArray(normalizeWeights(getBenchmark100Weights(config.weights)));
  const bm2W = weightsToArray(normalizeWeights(config.weights));

  const points: RollingWindowPoint[] = [];
  const sCagrs: number[] = [];
  const sMdds: number[] = [];
  const sTtrs: number[] = [];
  const b1Cagrs: number[] = [];
  const b1Mdds: number[] = [];
  const b1Ttrs: number[] = [];
  const b2Cagrs: number[] = [];
  const b2Mdds: number[] = [];
  const b2Ttrs: number[] = [];
  let sumAnnReb = 0;
  let openDdCount = 0;
  let winsBm1 = 0;
  let winsBm2 = 0;

  for (let i0 = rangeStart; i0 + winDays <= rangeEnd; i0 += step) {
    const i1 = i0 + winDays;
    const s = runFastWindowMetrics(data, indicators, config, i0, i1, epochs);
    const b1 = runFastWindowMetrics(data, indicators, config, i0, i1, epochs, bm1W, 'none', true);
    const b2 = runFastWindowMetrics(data, indicators, config, i0, i1, epochs, bm2W, 'none', true);

    sCagrs.push(s.cagr);
    sMdds.push(s.mdd);
    sTtrs.push(s.ttrDays);
    b1Cagrs.push(b1.cagr);
    b1Mdds.push(b1.mdd);
    b1Ttrs.push(b1.ttrDays);
    b2Cagrs.push(b2.cagr);
    b2Mdds.push(b2.mdd);
    b2Ttrs.push(b2.ttrDays);

    sumAnnReb += s.annualRebalances;
    if (s.isOpenDrawdown) openDdCount += 1;
    if (s.cagr >= b1.cagr) winsBm1 += 1;
    if (s.cagr >= b2.cagr) winsBm2 += 1;

    points.push({
      startDate: data.dates[i0],
      endDate: data.dates[i1],
      strategyCagr: s.cagr,
      bm1Cagr: b1.cagr,
      bm2Cagr: b2.cagr,
      strategyMdd: s.mdd,
      bm1Mdd: b1.mdd,
      bm2Mdd: b2.mdd,
      strategyTtr: s.ttrDays,
      isOpenDrawdown: s.isOpenDrawdown,
      annualRebalances: s.annualRebalances,
    });
  }

  const cnt = points.length;
  if (cnt === 0) {
    return {
      windowYears,
      slideMode,
      windowCount: 0,
      medianCagr: 0,
      p10Cagr: 0,
      meanCagr: 0,
      maxCagr: 0,
      medianMdd: 0,
      p10Mdd: 0,
      medianTtrDays: 0,
      p90TtrDays: 0,
      openDrawdownPct: 0,
      meanAnnualRebalances: 0,
      passedHardFilter: true,
      winRateVsBm1: 0,
      winRateVsBm2: 0,
      bm1MedianCagr: 0,
      bm1MedianMdd: 0,
      bm1MedianTtr: 0,
      bm2MedianCagr: 0,
      bm2MedianMdd: 0,
      bm2MedianTtr: 0,
      points: [],
    };
  }

  const sCagrSort = [...sCagrs].sort((a, b) => a - b);
  const sMddSort = [...sMdds].sort((a, b) => a - b); // most negative first -> p10 is worst 10%
  const sTtrSort = [...sTtrs].sort((a, b) => a - b);
  const b1CagrSort = [...b1Cagrs].sort((a, b) => a - b);
  const b1MddSort = [...b1Mdds].sort((a, b) => a - b);
  const b1TtrSort = [...b1Ttrs].sort((a, b) => a - b);
  const b2CagrSort = [...b2Cagrs].sort((a, b) => a - b);
  const b2MddSort = [...b2Mdds].sort((a, b) => a - b);
  const b2TtrSort = [...b2Ttrs].sort((a, b) => a - b);

  const meanAnnualRebalances = sumAnnReb / cnt;

  return {
    windowYears,
    slideMode,
    windowCount: cnt,
    medianCagr: median(sCagrSort),
    p10Cagr: percentile(sCagrSort, 0.1),
    meanCagr: sCagrs.reduce((a, b) => a + b, 0) / cnt,
    maxCagr: sCagrSort[cnt - 1],
    medianMdd: median(sMddSort),
    p10Mdd: percentile(sMddSort, 0.1),
    medianTtrDays: Math.round(median(sTtrSort)),
    p90TtrDays: Math.round(percentile(sTtrSort, 0.9)),
    openDrawdownPct: (openDdCount / cnt) * 100,
    meanAnnualRebalances,
    passedHardFilter: meanAnnualRebalances <= HARD_FILTER_MAX_ANNUAL_REBALANCES,
    winRateVsBm1: (winsBm1 / cnt) * 100,
    winRateVsBm2: (winsBm2 / cnt) * 100,
    bm1MedianCagr: median(b1CagrSort),
    bm1MedianMdd: median(b1MddSort),
    bm1MedianTtr: Math.round(median(b1TtrSort)),
    bm2MedianCagr: median(b2CagrSort),
    bm2MedianMdd: median(b2MddSort),
    bm2MedianTtr: Math.round(median(b2TtrSort)),
    points,
  };
}

export const SWEEP_PARAM_META: Record<
  SweepParamKey,
  { label: string; unit: string; values: number[]; format: (v: number) => string }
> = {
  triggerBandPct: {
    label: '1단 이탈 임계치 (Δ_trigger)',
    unit: '%p',
    values: [2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0],
    format: (v) => `±${v.toFixed(1)}%p`,
  },
  destInsetPct: {
    label: '1단 경계 안쪽 여백 (Δ_inset)',
    unit: '%p',
    values: [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0],
    format: (v) => `${v.toFixed(2)}%p`,
  },
  destRatioPct: {
    label: '1단 복귀 비율 (% of Δ_trigger)',
    unit: '%',
    values: [50, 55, 60, 65, 70, 75, 85],
    format: (v) => `${v}%`,
  },
  cooldownDays: {
    label: '공통 쿨다운 (거래일)',
    unit: '일',
    values: [0, 5, 8, 10, 12, 15, 20],
    format: (v) => `${v}일`,
  },
  trendBufferPct: {
    label: '200MA 히스테리시스 버퍼',
    unit: '%',
    values: [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0],
    format: (v) => `±${v.toFixed(1)}%`,
  },
  vixRatioEntry: {
    label: 'VIX/VIX3M 백워데이션 진입',
    unit: '',
    values: [0.98, 1.0, 1.02, 1.04, 1.06, 1.08, 1.1],
    format: (v) => `${v.toFixed(2)}`,
  },
  vixRatioExit: {
    label: 'VIX/VIX3M 콘탱고 해제',
    unit: '',
    values: [0.86, 0.88, 0.9, 0.91, 0.92, 0.94, 0.96],
    format: (v) => `${v.toFixed(2)}`,
  },
  q1DeployPct: {
    label: 'Q1 상승장 패닉 총알투입',
    unit: '%',
    values: [25, 40, 50, 65, 75, 90, 100],
    format: (v) => `${v}%`,
  },
  cdWeightPct: {
    label: 'CD금리액티브 기본 비중',
    unit: '%',
    values: [0, 10, 15, 20, 25, 30, 40],
    format: (v) => `${v}%`,
  },
};

export function applySweepParam(config: BacktestConfig, key: SweepParamKey, value: number): BacktestConfig {
  const next: BacktestConfig = {
    ...config,
    weights: { ...config.weights },
    terPct: { ...config.terPct },
    costModel: { ...config.costModel },
    stage1: { ...config.stage1 },
    stage2: { ...config.stage2 },
  };

  switch (key) {
    case 'triggerBandPct':
      next.stage1.triggerBandPct = value;
      break;
    case 'destInsetPct':
      next.stage1.destMode = 'inset';
      next.stage1.destInsetPct = value;
      break;
    case 'destRatioPct':
      next.stage1.destMode = 'ratio';
      next.stage1.destRatioPct = value;
      break;
    case 'cooldownDays':
      next.cooldownDays = Math.round(value);
      break;
    case 'trendBufferPct':
      next.stage2.trendBufferPct = value;
      break;
    case 'vixRatioEntry':
      next.stage2.vixRatioEntry = value;
      if (next.stage2.vixRatioExit >= value) {
        next.stage2.vixRatioExit = Math.max(0.8, Number((value - 0.1).toFixed(2)));
      }
      break;
    case 'vixRatioExit':
      next.stage2.vixRatioExit = value;
      break;
    case 'q1DeployPct':
      next.stage2.q1DeployPct = value;
      break;
    case 'cdWeightPct': {
      const rem = 100 - value;
      const eqKeys = ['qqq', 'spy', 'schd', 'gold'] as const;
      const eqSum = eqKeys.reduce((s, k) => s + next.weights[k], 0);
      next.weights.cd = value;
      next.weights.sgov = 0;
      if (eqSum > 0) {
        for (const k of eqKeys) next.weights[k] = (next.weights[k] / eqSum) * rem;
      } else {
        next.weights.qqq = rem / 2;
        next.weights.spy = rem / 2;
      }
      break;
    }
  }
  return next;
}

function norm01(val: number, min: number, max: number, reverse = false): number {
  if (Math.abs(max - min) < 1e-9) return 50;
  const r = (val - min) / (max - min);
  const clamped = Math.max(0, Math.min(1, r));
  return (reverse ? 1 - clamped : clamped) * 100;
}

/**
 * 7x7 Rolling-Window 4-Metric Normalized Scoring Sweep:
 * - Hard Filter: meanAnnualRebalances <= 18 (exceed -> FAIL / 실격)
 * - CAGR (30%) + MDD 역산 (25%) + TTR 역산 Open DD 포함 (20%) + 3x3 Plateau Score (25%) = 100점
 */
export function runScoredPlateauSweep(
  data: MarketData,
  indicators: Indicators,
  config: BacktestConfig,
  xParam: SweepParamKey,
  yParam: SweepParamKey,
  windowYears: RollingWindowYears,
  slideMode: RollingSlideMode,
  plateauAgg: PlateauAggMode = 'mean',
): ScoringPlateauResult {
  const epochs = buildDateEpochs(data.dates);
  const xValues = SWEEP_PARAM_META[xParam].values;
  const yValues = SWEEP_PARAM_META[yParam].values;
  const cells: ScoringHeatmapCell[][] = [];
  const passCells: ScoringHeatmapCell[] = [];

  for (let yIdx = 0; yIdx < yValues.length; yIdx++) {
    const row: ScoringHeatmapCell[] = [];
    for (let xIdx = 0; xIdx < xValues.length; xIdx++) {
      let c = applySweepParam(config, xParam, xValues[xIdx]);
      c = applySweepParam(c, yParam, yValues[yIdx]);
      const roll = runRollingWindowBacktest(data, indicators, c, windowYears, slideMode, epochs, true);
      const cell: ScoringHeatmapCell = {
        xIdx,
        yIdx,
        xVal: xValues[xIdx],
        yVal: yValues[yIdx],
        passedHardFilter: roll.passedHardFilter,
        meanAnnualRebalances: roll.meanAnnualRebalances,
        medianCagr: roll.medianCagr,
        p10Cagr: roll.p10Cagr,
        medianMdd: roll.medianMdd,
        medianTtrDays: roll.medianTtrDays,
        openDrawdownPct: roll.openDrawdownPct,
        winRateVsBm1: roll.winRateVsBm1,
        winRateVsBm2: roll.winRateVsBm2,
        scoreCagr: 0,
        scoreMdd: 0,
        scoreTtr: 0,
        base3Score: 0,
        scorePlateau: 0,
        totalScore: 0,
      };
      row.push(cell);
      if (cell.passedHardFilter) passCells.push(cell);
    }
    cells.push(row);
  }

  // Min-max normalize ONLY across PASS cells
  if (passCells.length > 0) {
    let minCagr = Infinity, maxCagr = -Infinity;
    let minAbsMdd = Infinity, maxAbsMdd = -Infinity;
    let minTtr = Infinity, maxTtr = -Infinity;
    for (const c of passCells) {
      if (c.medianCagr < minCagr) minCagr = c.medianCagr;
      if (c.medianCagr > maxCagr) maxCagr = c.medianCagr;
      const absMdd = Math.abs(c.medianMdd);
      if (absMdd < minAbsMdd) minAbsMdd = absMdd;
      if (absMdd > maxAbsMdd) maxAbsMdd = absMdd;
      if (c.medianTtrDays < minTtr) minTtr = c.medianTtrDays;
      if (c.medianTtrDays > maxTtr) maxTtr = c.medianTtrDays;
    }

    for (const c of passCells) {
      if (passCells.length === 1) {
        c.scoreCagr = 100;
        c.scoreMdd = 100;
        c.scoreTtr = 100;
      } else {
        c.scoreCagr = norm01(c.medianCagr, minCagr, maxCagr, false);
        c.scoreMdd = norm01(Math.abs(c.medianMdd), minAbsMdd, maxAbsMdd, true);
        c.scoreTtr = norm01(c.medianTtrDays, minTtr, maxTtr, true);
      }
      c.base3Score = (0.3 * c.scoreCagr + 0.25 * c.scoreMdd + 0.2 * c.scoreTtr) / 0.75;
    }
  }

  // 3x3 Plateau Score & Final Weighted Sum (30% CAGR + 25% MDD + 20% TTR + 25% Plateau)
  let bestTotalCell: ScoringHeatmapCell | null = null;
  let bestCagrCell: ScoringHeatmapCell | null = null;

  for (let y = 0; y < yValues.length; y++) {
    for (let x = 0; x < xValues.length; x++) {
      const c = cells[y][x];
      if (!c.passedHardFilter) {
        c.scorePlateau = 0;
        c.totalScore = 0;
        continue;
      }
      const neighbors: number[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = y + dy;
          const nx = x + dx;
          if (ny >= 0 && ny < yValues.length && nx >= 0 && nx < xValues.length) {
            // FAIL neighbors contribute 0 to penalize cliffs near overtrading boundaries
            neighbors.push(cells[ny][nx].passedHardFilter ? cells[ny][nx].base3Score : 0);
          }
        }
      }
      if (plateauAgg === 'min') {
        c.scorePlateau = Math.min(...neighbors);
      } else {
        c.scorePlateau = neighbors.reduce((a, b) => a + b, 0) / neighbors.length;
      }
      c.totalScore = 0.3 * c.scoreCagr + 0.25 * c.scoreMdd + 0.2 * c.scoreTtr + 0.25 * c.scorePlateau;

      if (!bestTotalCell || c.totalScore > bestTotalCell.totalScore) bestTotalCell = c;
      if (!bestCagrCell || c.medianCagr > bestCagrCell.medianCagr) bestCagrCell = c;
    }
  }

  return {
    xParam,
    yParam,
    xValues,
    yValues,
    windowYears,
    slideMode,
    plateauAgg,
    cells,
    passCount: passCells.length,
    totalCells: xValues.length * yValues.length,
    bestTotalCell,
    bestCagrCell,
  };
}

export interface TaxComparisonItem {
  accountType: AccountType;
  label: string;
  taxRuleSummary: string;
  metrics: BacktestMetrics;
  netAdvantageVsGeneral: number;
}

export function runAccountTaxComparison(
  data: MarketData,
  indicators: Indicators,
  config: BacktestConfig,
): TaxComparisonItem[] {
  const variants: {
    accountType: AccountType;
    label: string;
    taxRuleSummary: string;
    isaExemptLimit: number;
    generalCap: boolean;
  }[] = [
    {
      accountType: 'pension',
      label: '연금저축 계좌',
      taxRuleSummary: '매매차익 과세이연(0%) · 미국 배당세 15% 선차감',
      isaExemptLimit: 0,
      generalCap: false,
    },
    {
      accountType: 'isa',
      label: '중개형 ISA (일반형)',
      taxRuleSummary: '순이익 200만 원 비과세 · 초과분 9.9% 분리과세',
      isaExemptLimit: 2_000_000,
      generalCap: false,
    },
    {
      accountType: 'isa',
      label: '중개형 ISA (서민형)',
      taxRuleSummary: '순이익 400만 원 비과세 · 초과분 9.9% 분리과세',
      isaExemptLimit: 4_000_000,
      generalCap: false,
    },
    {
      accountType: 'general',
      label: '일반 해외주식 (22%)',
      taxRuleSummary: '연 250만 원 공제 후 양도세 22% · 배당세 15.4%',
      isaExemptLimit: 0,
      generalCap: false,
    },
    {
      accountType: 'general',
      label: '일반 해외주식 (250만 한도 매도)',
      taxRuleSummary: '연간 실현차익 250만 원 이내 매도 제한 (양도세 0원)',
      isaExemptLimit: 0,
      generalCap: true,
    },
  ];

  const results = variants.map((v) => {
    const c: BacktestConfig = {
      ...config,
      accountType: v.accountType,
      isaExemptLimit: v.isaExemptLimit,
      generalTaxCap250: v.generalCap,
    };
    return {
      ...v,
      metrics: runSingleBacktest(data, indicators, c).metrics,
    };
  });

  const baseGeneralFinal = results[3].metrics.finalValueAfterTax;
  return results.map((r) => ({
    accountType: r.accountType,
    label: r.label,
    taxRuleSummary: r.taxRuleSummary,
    metrics: r.metrics,
    netAdvantageVsGeneral: r.metrics.finalValueAfterTax - baseGeneralFinal,
  }));
}
