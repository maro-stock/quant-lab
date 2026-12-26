import { DEFAULT_TER_PCT, HARD_FILTER_MAX_ANNUAL_REBALANCES } from '../data/presets';
import {
  AssetId,
  BacktestConfig,
  Indicators,
  MarketData,
  ScoringPlateauResult,
} from '../types/backtest';
import { runRollingWindowBacktest, runScoredPlateauSweep } from './analytics';
import { buildDateEpochs, findDateRange, getBenchmark100Weights } from './backtestEngine';

export const REPORT_START_DATE = '2012-01-01';
export const REPORT_INITIAL_CAPITAL = 10_000_000; // 1,000만 원 고정
export const REPORT_WINDOW_YEARS = 5 as const;
export const REPORT_SLIDE_MODE = 'monthly' as const;

export type ComboGroupId = 'combo_sp500' | 'combo_schd' | 'combo_gold' | 'combo_mix4';
export type StrategyVariantId =
  | 'two_gear_200_175'
  | 'two_gear_400_300'
  | 'two_gear_600_450'
  | 'stage1_only_400_300'
  | 'monthly_calendar';

export const COMBO_GROUP_META: Record<ComboGroupId, { label: string; shortLabel: string; color: string; desc: string }> = {
  combo_sp500: {
    label: '나스닥100 + S&P500 + CD금리',
    shortLabel: 'S&P500 페어',
    color: '#38bdf8',
    desc: 'TIGER 미국나스닥100(QQQ) + TIGER 미국S&P500(VOO) + TIGER CD금리투자KIS',
  },
  combo_schd: {
    label: '나스닥100 + SCHD + CD금리',
    shortLabel: 'SCHD 페어',
    color: '#34d399',
    desc: 'TIGER 미국나스닥100(QQQ) + SOL 미국배당다우존스(SCHD) + TIGER CD금리투자KIS (배당세 15%)',
  },
  combo_gold: {
    label: '나스닥100 + KRX금 + CD금리',
    shortLabel: 'KRX금 페어',
    color: '#fbbf24',
    desc: 'TIGER 미국나스닥100(QQQ) + ACE KRX금현물(GLD) + TIGER CD금리투자KIS (배당세 0%)',
  },
  combo_mix4: {
    label: '4자산 분산형 (주식+금+CD)',
    shortLabel: '4자산 분산',
    color: '#a78bfa',
    desc: '나스닥100 + S&P500/SCHD + KRX금현물 + CD금리투자KIS 혼합 분산',
  },
};

export const VARIANT_META: Record<StrategyVariantId, { label: string; shortLabel: string; desc: string }> = {
  two_gear_200_175: {
    label: '2단 기어 표준 (200/175)',
    shortLabel: '2단 표준',
    desc: '뱅가드 ±2.0%p→±1.75%p + 200MA×VIX/VIX3M + 12일 쿨다운',
  },
  two_gear_400_300: {
    label: '2단 기어 균형 (±4%/3%)',
    shortLabel: '2단 균형',
    desc: '뱅가드 ±4.0%p→±3.0%p + 200MA×VIX/VIX3M + 12일 쿨다운',
  },
  two_gear_600_450: {
    label: '2단 기어 와이드 (±6%/4.5%)',
    shortLabel: '2단 와이드',
    desc: '뱅가드 ±6.0%p→±4.5%p + 200MA×VIX/VIX3M + 15일 쿨다운',
  },
  stage1_only_400_300: {
    label: '1단 기어 단독 (±4%/3%)',
    shortLabel: '1단 단독',
    desc: '2단 국면 매트릭스 OFF · 뱅가드 부분복귀만 작동 (12일 쿨다운)',
  },
  monthly_calendar: {
    label: '월말 1회 달력 기준',
    shortLabel: '월말 달력',
    desc: '기어 OFF · 매월 말 목표 비중 전체 복귀',
  },
};

export interface ExperimentCandidateResult {
  id: string;
  group: ComboGroupId;
  groupLabel: string;
  allocLabel: string;
  weights: Record<AssetId, number>;
  variant: StrategyVariantId;
  variantLabel: string;
  fullName: string;
  windowCount: number;
  passedHardFilter: boolean;
  meanAnnualRebalances: number;
  medianCagr: number;
  p10Cagr: number;
  maxCagr: number;
  medianMdd: number;
  p10Mdd: number;
  medianTtrDays: number;
  openDrawdownPct: number;
  winRateVsBm1: number;
  winRateVsBm2: number;
  // Fixed 10,000,000 KRW 5-year outcomes (derived directly from 5Y rolling CAGR)
  medianFinalKrw: number;
  p10FinalKrw: number;
  maxFinalKrw: number;
  bm1MedianFinalKrw: number;
  bm2MedianFinalKrw: number;
  bm1MedianCagr: number;
  bm1MedianMdd: number;
  bm2MedianCagr: number;
  bm2MedianMdd: number;
  // 0~100 normalized scores across PASS candidates
  scoreCagr: number; // 30%
  scoreMdd: number; // 25%
  scoreTtr: number; // 20%
  scoreStability: number; // 25% (P10 CAGR + BM2 WinRate)
  totalScore: number;
}

export interface CohortSeriesPoint {
  startDate: string;
  endDate: string;
  finalKrw: number;
  bm1FinalKrw: number;
  bm2FinalKrw: number;
  cagr: number;
  mdd: number;
}

export interface ExperimentReport {
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  windowYears: 5;
  slideMode: 'monthly';
  windowCount: number;
  initialCapital: number;
  tigerCdStartDate: string | null;
  dataSources: Record<string, string>;
  totalTested: number;
  passCount: number;
  winners: {
    overallId: string;
    growthId: string;
    defensiveId: string;
  };
  core404020Comparison: ExperimentCandidateResult[];
  variantShowdownOn404020: {
    label: string;
    shortLabel: string;
    kind: 'strategy' | 'bm1' | 'bm2';
    medianCagr: number;
    p10Cagr: number;
    medianMdd: number;
    medianTtrDays: number;
    medianFinalKrw: number;
    annualRebalances: number;
    passedHardFilter: boolean;
  }[];
  candidates: ExperimentCandidateResult[];
  cohortSeriesById: Record<string, CohortSeriesPoint[]>;
  plateauSweeps: Record<'combo_sp500' | 'combo_schd' | 'combo_gold', ScoringPlateauResult>;
}

const PAIR_SPLITS: [number, number, number][] = [
  [40, 40, 20],
  [50, 30, 20],
  [30, 50, 20],
  [45, 45, 10],
  [50, 40, 10],
  [35, 35, 30],
  [30, 40, 30],
  [60, 20, 20],
];

const MIX4_ALLOCS: { label: string; weights: Record<AssetId, number> }[] = [
  { label: '나30·S&P30·금20·CD20', weights: { qqq: 30, spy: 30, schd: 0, gold: 20, cd: 20, sgov: 0 } },
  { label: '나35·S&P25·금20·CD20', weights: { qqq: 35, spy: 25, schd: 0, gold: 20, cd: 20, sgov: 0 } },
  { label: '나30·SCHD20·금30·CD20', weights: { qqq: 30, spy: 0, schd: 20, gold: 30, cd: 20, sgov: 0 } },
];

function makeBaseConfig(weights: Record<AssetId, number>, endDate: string, variant: StrategyVariantId): BacktestConfig {
  const base: BacktestConfig = {
    id: 'exp',
    name: 'exp',
    weights: { ...weights },
    initialCapital: REPORT_INITIAL_CAPITAL,
    monthlyContribution: 0,
    startDate: REPORT_START_DATE,
    endDate,
    currency: 'KRW',
    accountType: 'pension',
    isaExemptLimit: 2_000_000,
    applyUsDivTax: true,
    generalTaxCap250: false,
    terPct: { ...DEFAULT_TER_PCT },
    costModel: {
      costMode: 'dynamic',
      commissionPct: 0.01,
      normalSlippagePct: 0.04,
      stressSlippagePct: 0.12,
      flatRoundTripPct: 0.18,
      terDataMode: 'synthetic_us_fx',
    },
    goldKimchiDragPct: 0,
    rebalanceMode: 'two_gear_hysteresis',
    cooldownDays: 12,
    stage1: {
      enabled: true,
      triggerBandPct: 2.0,
      destMode: 'inset',
      destInsetPct: 0.25,
      destRatioPct: 75,
    },
    stage2: {
      enabled: true,
      trendIndex: 'qqq',
      trendBufferPct: 2.5,
      trendConfirmDays: 3,
      vixRatioEntry: 1.02,
      vixRatioExit: 0.91,
      pre2007VixFallback: true,
      q1DeployPct: 75,
      q2DeepDdPct: -20,
      q2DeepDeployPct: 25,
      q3DeployPct: 100,
      q3HoldDays: 40,
    },
  };

  if (variant === 'two_gear_400_300') {
    base.stage1.triggerBandPct = 4.0;
    base.stage1.destInsetPct = 1.0;
  } else if (variant === 'two_gear_600_450') {
    base.stage1.triggerBandPct = 6.0;
    base.stage1.destInsetPct = 1.5;
    base.cooldownDays = 15;
  } else if (variant === 'stage1_only_400_300') {
    base.stage1.triggerBandPct = 4.0;
    base.stage1.destInsetPct = 1.0;
    base.stage2.enabled = false;
  } else if (variant === 'monthly_calendar') {
    base.rebalanceMode = 'monthly';
    base.cooldownDays = 0;
    base.stage1.enabled = false;
    base.stage2.enabled = false;
  }

  return base;
}

function norm01(val: number, min: number, max: number, reverse = false): number {
  if (!Number.isFinite(val) || Math.abs(max - min) < 1e-9) return 50;
  const r = Math.max(0, Math.min(1, (val - min) / (max - min)));
  return (reverse ? 1 - r : r) * 100;
}

function cagrTo5YFinal(cagrPct: number): number {
  return Math.round(REPORT_INITIAL_CAPITAL * Math.pow(Math.max(0.01, 1 + cagrPct / 100), REPORT_WINDOW_YEARS));
}

function round2(v: number): number {
  return Number((Number.isFinite(v) ? v : 0).toFixed(2));
}

export function runFullExperimentReport(data: MarketData, indicators: Indicators): ExperimentReport {
  const epochs = buildDateEpochs(data.dates);
  const [rStart, rEnd] = findDateRange(data.dates, REPORT_START_DATE, data.meta.endDate);
  const periodStart = data.dates[rStart];
  const periodEnd = data.dates[rEnd];

  const tigerCdIdx = data.macro.tigerCdClose ? data.macro.tigerCdClose.findIndex((v) => v !== null && v > 0) : -1;
  const tigerCdStartDate = tigerCdIdx >= 0 ? data.dates[tigerCdIdx] : null;

  const allocSpecs: { group: ComboGroupId; allocLabel: string; weights: Record<AssetId, number> }[] = [];

  for (const [q, c, cd] of PAIR_SPLITS) {
    allocSpecs.push({
      group: 'combo_sp500',
      allocLabel: `${q}:${c}:${cd}`,
      weights: { qqq: q, spy: c, schd: 0, gold: 0, cd, sgov: 0 },
    });
    allocSpecs.push({
      group: 'combo_schd',
      allocLabel: `${q}:${c}:${cd}`,
      weights: { qqq: q, spy: 0, schd: c, gold: 0, cd, sgov: 0 },
    });
    allocSpecs.push({
      group: 'combo_gold',
      allocLabel: `${q}:${c}:${cd}`,
      weights: { qqq: q, spy: 0, schd: 0, gold: c, cd, sgov: 0 },
    });
  }
  for (const m of MIX4_ALLOCS) {
    allocSpecs.push({
      group: 'combo_mix4',
      allocLabel: m.label,
      weights: m.weights,
    });
  }

  const variants: StrategyVariantId[] = [
    'two_gear_200_175',
    'two_gear_400_300',
    'two_gear_600_450',
    'stage1_only_400_300',
    'monthly_calendar',
  ];

  const candidates: ExperimentCandidateResult[] = [];
  const rawSeriesMap = new Map<string, CohortSeriesPoint[]>();
  let windowCount = 0;

  for (const alloc of allocSpecs) {
    for (const variant of variants) {
      const id = `${alloc.group}__${alloc.allocLabel}__${variant}`;
      const cfg = makeBaseConfig(alloc.weights, periodEnd, variant);
      const roll = runRollingWindowBacktest(data, indicators, cfg, REPORT_WINDOW_YEARS, REPORT_SLIDE_MODE, epochs, false);
      windowCount = roll.windowCount;

      const cand: ExperimentCandidateResult = {
        id,
        group: alloc.group,
        groupLabel: COMBO_GROUP_META[alloc.group].shortLabel,
        allocLabel: alloc.allocLabel,
        weights: alloc.weights,
        variant,
        variantLabel: VARIANT_META[variant].shortLabel,
        fullName: `${COMBO_GROUP_META[alloc.group].shortLabel} (${alloc.allocLabel}) · ${VARIANT_META[variant].shortLabel}`,
        windowCount: roll.windowCount,
        passedHardFilter: roll.passedHardFilter,
        meanAnnualRebalances: round2(roll.meanAnnualRebalances),
        medianCagr: round2(roll.medianCagr),
        p10Cagr: round2(roll.p10Cagr),
        maxCagr: round2(roll.maxCagr),
        medianMdd: round2(roll.medianMdd),
        p10Mdd: round2(roll.p10Mdd),
        medianTtrDays: roll.medianTtrDays,
        openDrawdownPct: round2(roll.openDrawdownPct),
        winRateVsBm1: round2(roll.winRateVsBm1),
        winRateVsBm2: round2(roll.winRateVsBm2),
        medianFinalKrw: cagrTo5YFinal(roll.medianCagr),
        p10FinalKrw: cagrTo5YFinal(roll.p10Cagr),
        maxFinalKrw: cagrTo5YFinal(roll.maxCagr),
        bm1MedianFinalKrw: cagrTo5YFinal(roll.bm1MedianCagr),
        bm2MedianFinalKrw: cagrTo5YFinal(roll.bm2MedianCagr),
        bm1MedianCagr: round2(roll.bm1MedianCagr),
        bm1MedianMdd: round2(roll.bm1MedianMdd),
        bm2MedianCagr: round2(roll.bm2MedianCagr),
        bm2MedianMdd: round2(roll.bm2MedianMdd),
        scoreCagr: 0,
        scoreMdd: 0,
        scoreTtr: 0,
        scoreStability: 0,
        totalScore: 0,
      };
      candidates.push(cand);

      rawSeriesMap.set(
        id,
        roll.points.map((pt) => ({
          startDate: pt.startDate,
          endDate: pt.endDate,
          finalKrw: cagrTo5YFinal(pt.strategyCagr),
          bm1FinalKrw: cagrTo5YFinal(pt.bm1Cagr),
          bm2FinalKrw: cagrTo5YFinal(pt.bm2Cagr),
          cagr: round2(pt.strategyCagr),
          mdd: round2(pt.strategyMdd),
        })),
      );
    }
  }

  // Score all PASS candidates (0~100 normalized)
  const passList = candidates.filter((c) => c.passedHardFilter);
  if (passList.length > 0) {
    let minCagr = Infinity, maxCagr = -Infinity;
    let minAbsMdd = Infinity, maxAbsMdd = -Infinity;
    let minTtr = Infinity, maxTtr = -Infinity;
    let minP10 = Infinity, maxP10 = -Infinity;
    let minWin2 = Infinity, maxWin2 = -Infinity;

    for (const c of passList) {
      if (c.medianCagr < minCagr) minCagr = c.medianCagr;
      if (c.medianCagr > maxCagr) maxCagr = c.medianCagr;
      const am = Math.abs(c.medianMdd);
      if (am < minAbsMdd) minAbsMdd = am;
      if (am > maxAbsMdd) maxAbsMdd = am;
      if (c.medianTtrDays < minTtr) minTtr = c.medianTtrDays;
      if (c.medianTtrDays > maxTtr) maxTtr = c.medianTtrDays;
      if (c.p10Cagr < minP10) minP10 = c.p10Cagr;
      if (c.p10Cagr > maxP10) maxP10 = c.p10Cagr;
      if (c.winRateVsBm2 < minWin2) minWin2 = c.winRateVsBm2;
      if (c.winRateVsBm2 > maxWin2) maxWin2 = c.winRateVsBm2;
    }

    for (const c of passList) {
      c.scoreCagr = round2(norm01(c.medianCagr, minCagr, maxCagr, false));
      c.scoreMdd = round2(norm01(Math.abs(c.medianMdd), minAbsMdd, maxAbsMdd, true));
      c.scoreTtr = round2(norm01(c.medianTtrDays, minTtr, maxTtr, true));
      const p10Score = norm01(c.p10Cagr, minP10, maxP10, false);
      const win2Score = norm01(c.winRateVsBm2, minWin2, maxWin2, false);
      c.scoreStability = round2(0.5 * p10Score + 0.5 * win2Score);
      c.totalScore = round2(0.3 * c.scoreCagr + 0.25 * c.scoreMdd + 0.2 * c.scoreTtr + 0.25 * c.scoreStability);
    }
  }

  // Sort leaderboard by totalScore desc (PASS first)
  candidates.sort((a, b) => {
    if (a.passedHardFilter !== b.passedHardFilter) return a.passedHardFilter ? -1 : 1;
    return b.totalScore - a.totalScore;
  });

  const sortedPass = candidates.filter((c) => c.passedHardFilter);
  const overallWinner = sortedPass[0] ?? candidates[0];

  // Growth winner: highest medianCagr among PASS with medianMdd >= -28% (fallback highest CAGR)
  const growthPool = sortedPass.filter((c) => c.medianMdd >= -28);
  const growthWinner =
    (growthPool.length > 0 ? growthPool : sortedPass).sort((a, b) => b.medianCagr - a.medianCagr)[0] ?? overallWinner;

  // Defensive winner: highest MDD(50%) + TTR(30%) + P10(20%) score among PASS
  const defensiveWinner =
    [...sortedPass].sort(
      (a, b) =>
        b.scoreMdd * 0.5 + b.scoreTtr * 0.3 + b.scoreStability * 0.2 -
        (a.scoreMdd * 0.5 + a.scoreTtr * 0.3 + a.scoreStability * 0.2),
    )[0] ?? overallWinner;

  // Re-pick standard 40:40:20 comparison using the best-scoring 2-gear variant (or two_gear_200_175)
  const core404020Comparison = [
    candidates.find((c) => c.group === 'combo_sp500' && c.allocLabel === '40:40:20' && c.variant === 'two_gear_400_300')!,
    candidates.find((c) => c.group === 'combo_schd' && c.allocLabel === '40:40:20' && c.variant === 'two_gear_400_300')!,
    candidates.find((c) => c.group === 'combo_gold' && c.allocLabel === '40:40:20' && c.variant === 'two_gear_400_300')!,
    candidates.find((c) => c.group === 'combo_mix4' && c.allocLabel === '나30·S&P30·금20·CD20' && c.variant === 'two_gear_400_300')!,
  ].filter(Boolean);

  // Rebalancing variant showdown on standard S&P500 40:40:20
  const base404020Sp = { qqq: 40, spy: 40, schd: 0, gold: 0, cd: 20, sgov: 0 };
  const bm1Roll = runRollingWindowBacktest(
    data,
    indicators,
    makeBaseConfig(getBenchmark100Weights(base404020Sp), periodEnd, 'monthly_calendar'),
    REPORT_WINDOW_YEARS,
    REPORT_SLIDE_MODE,
    epochs,
    false,
  );
  const sp404020Variants = variants.map((v) =>
    candidates.find((c) => c.group === 'combo_sp500' && c.allocLabel === '40:40:20' && c.variant === v)!,
  );
  const refSp = sp404020Variants[0];
  const variantShowdownOn404020: ExperimentReport['variantShowdownOn404020'] = [
    ...sp404020Variants.map((c) => ({
      label: VARIANT_META[c.variant].label,
      shortLabel: VARIANT_META[c.variant].shortLabel,
      kind: 'strategy' as const,
      medianCagr: c.medianCagr,
      p10Cagr: c.p10Cagr,
      medianMdd: c.medianMdd,
      medianTtrDays: c.medianTtrDays,
      medianFinalKrw: c.medianFinalKrw,
      annualRebalances: c.meanAnnualRebalances,
      passedHardFilter: c.passedHardFilter,
    })),
    {
      label: '비교군 1 (QQQ 50 : VOO 50 거치)',
      shortLabel: '비교군1 거치',
      kind: 'bm1',
      medianCagr: round2(bm1Roll.bm1MedianCagr),
      p10Cagr: round2(bm1Roll.p10Cagr),
      medianMdd: round2(bm1Roll.bm1MedianMdd),
      medianTtrDays: bm1Roll.bm1MedianTtr,
      medianFinalKrw: cagrTo5YFinal(bm1Roll.bm1MedianCagr),
      annualRebalances: 0,
      passedHardFilter: true,
    },
    {
      label: '비교군 2 (40:40:20 거치 무조정)',
      shortLabel: '비교군2 거치',
      kind: 'bm2',
      medianCagr: refSp.bm2MedianCagr,
      p10Cagr: refSp.p10Cagr,
      medianMdd: refSp.bm2MedianMdd,
      medianTtrDays: refSp.medianTtrDays,
      medianFinalKrw: refSp.bm2MedianFinalKrw,
      annualRebalances: 0,
      passedHardFilter: true,
    },
  ];

  // Store cohort series for winners + core 40:40:20 comparisons (keeps JSON lean ~180KB)
  const seriesKeepIds = new Set<string>([
    overallWinner.id,
    growthWinner.id,
    defensiveWinner.id,
    ...core404020Comparison.map((c) => c.id),
  ]);
  const cohortSeriesById: Record<string, CohortSeriesPoint[]> = {};
  for (const id of seriesKeepIds) {
    const ser = rawSeriesMap.get(id);
    if (ser) cohortSeriesById[id] = ser;
  }

  // 3x 7x7 Rolling 5Y Quarterly-Slide Plateau Sweeps (using 2012-01 ~ endDate!)
  const sweepCfgSp = makeBaseConfig({ qqq: 40, spy: 40, schd: 0, gold: 0, cd: 20, sgov: 0 }, periodEnd, 'two_gear_200_175');
  const sweepCfgSchd = makeBaseConfig({ qqq: 40, spy: 0, schd: 40, gold: 0, cd: 20, sgov: 0 }, periodEnd, 'two_gear_200_175');
  const sweepCfgGold = makeBaseConfig({ qqq: 40, spy: 0, schd: 0, gold: 40, cd: 20, sgov: 0 }, periodEnd, 'two_gear_200_175');

  // Restrict market data slice to >= 2011-01-01 (gives 200MA warmup right before 2012-01-01!)
  const warmupStartIdx = Math.max(0, rStart - 220);
  const sliceData: MarketData = {
    meta: {
      ...data.meta,
      startDate: data.dates[warmupStartIdx],
    },
    dates: data.dates.slice(warmupStartIdx, rEnd + 1),
    assets: {
      qqq: {
        close: data.assets.qqq.close.slice(warmupStartIdx, rEnd + 1),
        divYield: data.assets.qqq.divYield.slice(warmupStartIdx, rEnd + 1),
      },
      spy: {
        close: data.assets.spy.close.slice(warmupStartIdx, rEnd + 1),
        divYield: data.assets.spy.divYield.slice(warmupStartIdx, rEnd + 1),
      },
      schd: {
        close: data.assets.schd.close.slice(warmupStartIdx, rEnd + 1),
        divYield: data.assets.schd.divYield.slice(warmupStartIdx, rEnd + 1),
      },
      gold: {
        close: data.assets.gold.close.slice(warmupStartIdx, rEnd + 1),
        divYield: data.assets.gold.divYield.slice(warmupStartIdx, rEnd + 1),
      },
    },
    macro: {
      usdkrw: data.macro.usdkrw.slice(warmupStartIdx, rEnd + 1),
      vix: data.macro.vix.slice(warmupStartIdx, rEnd + 1),
      vix3m: data.macro.vix3m.slice(warmupStartIdx, rEnd + 1),
      hySpread: data.macro.hySpread.slice(warmupStartIdx, rEnd + 1),
      krCdRate: data.macro.krCdRate.slice(warmupStartIdx, rEnd + 1),
      usTbillRate: data.macro.usTbillRate.slice(warmupStartIdx, rEnd + 1),
      tigerCdClose: data.macro.tigerCdClose ? data.macro.tigerCdClose.slice(warmupStartIdx, rEnd + 1) : undefined,
    },
  };
  const sliceInd: Indicators = {
    qqqSma200: indicators.qqqSma200.slice(warmupStartIdx, rEnd + 1),
    qqqDisparity200: indicators.qqqDisparity200.slice(warmupStartIdx, rEnd + 1),
    spySma200: indicators.spySma200.slice(warmupStartIdx, rEnd + 1),
    spyDisparity200: indicators.spyDisparity200.slice(warmupStartIdx, rEnd + 1),
    qqqSpyRatioDisparity200: indicators.qqqSpyRatioDisparity200.slice(warmupStartIdx, rEnd + 1),
    qqqSchdRatioDisparity200: indicators.qqqSchdRatioDisparity200.slice(warmupStartIdx, rEnd + 1),
    qqqGoldRatioDisparity200: indicators.qqqGoldRatioDisparity200.slice(warmupStartIdx, rEnd + 1),
    qqqDrawdownExpanding: indicators.qqqDrawdownExpanding.slice(warmupStartIdx, rEnd + 1),
    spyDrawdownExpanding: indicators.spyDrawdownExpanding.slice(warmupStartIdx, rEnd + 1),
    qqqDrawdown252: indicators.qqqDrawdown252.slice(warmupStartIdx, rEnd + 1),
    vixRatio: indicators.vixRatio.slice(warmupStartIdx, rEnd + 1),
  };

  const plateauSweeps = {
    combo_sp500: runScoredPlateauSweep(sliceData, sliceInd, sweepCfgSp, 'triggerBandPct', 'destInsetPct', 5, 'quarterly', 'mean'),
    combo_schd: runScoredPlateauSweep(sliceData, sliceInd, sweepCfgSchd, 'triggerBandPct', 'destInsetPct', 5, 'quarterly', 'mean'),
    combo_gold: runScoredPlateauSweep(sliceData, sliceInd, sweepCfgGold, 'triggerBandPct', 'destInsetPct', 5, 'quarterly', 'mean'),
  };

  return {
    generatedAt: new Date().toISOString(),
    periodStart,
    periodEnd,
    windowYears: REPORT_WINDOW_YEARS,
    slideMode: REPORT_SLIDE_MODE,
    windowCount,
    initialCapital: REPORT_INITIAL_CAPITAL,
    tigerCdStartDate,
    dataSources: data.meta.sources,
    totalTested: candidates.length,
    passCount: passList.length,
    winners: {
      overallId: overallWinner.id,
      growthId: growthWinner.id,
      defensiveId: defensiveWinner.id,
    },
    core404020Comparison,
    variantShowdownOn404020,
    candidates,
    cohortSeriesById,
    plateauSweeps,
  };
}

export function getHardFilterLimit(): number {
  return HARD_FILTER_MAX_ANNUAL_REBALANCES;
}
