import { HARD_FILTER_MAX_ANNUAL_REBALANCES } from '../data/presets';
import {
  ALL_ASSETS,
  ALL_REGIMES,
  ASSET_META,
  AssetId,
  BacktestConfig,
  BacktestResult,
  CostModelConfig,
  DailyPoint,
  EquityAssetId,
  FastWindowMetrics,
  FullBacktestOutput,
  Indicators,
  MarketData,
  MarketRegime,
  RebalanceEvent,
  RebalanceReason,
  RegimeStat,
  VanguardStage1Config,
} from '../types/backtest';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function normalizeWeights(raw: Record<AssetId, number>): Record<AssetId, number> {
  let sum = 0;
  const out = {} as Record<AssetId, number>;
  for (const a of ALL_ASSETS) {
    const v = Math.max(0, Number.isFinite(raw[a]) ? raw[a] : 0);
    out[a] = v;
    sum += v;
  }
  if (sum <= 0) {
    out.qqq = 0.4;
    out.spy = 0.4;
    out.cd = 0.2;
    return out;
  }
  for (const a of ALL_ASSETS) {
    out[a] = out[a] / sum;
  }
  return out;
}

export function weightsToArray(w: Record<AssetId, number>): number[] {
  return ALL_ASSETS.map((a) => w[a]);
}

export function findDateRange(dates: string[], startDate: string, endDate: string): [number, number] {
  let startIdx = 0;
  for (let i = 0; i < dates.length; i++) {
    if (dates[i] >= startDate) {
      startIdx = i;
      break;
    }
  }
  let endIdx = dates.length - 1;
  for (let i = dates.length - 1; i >= startIdx; i--) {
    if (dates[i] <= endDate) {
      endIdx = i;
      break;
    }
  }
  if (endIdx <= startIdx) {
    return [0, dates.length - 1];
  }
  return [startIdx, endIdx];
}

const DAY_MS = 86_400_000;
function daysBetween(t1: number, t2: number): number {
  return Math.max(0, (t2 - t1) / DAY_MS);
}

/**
 * Compute destination band (decimal, e.g. 0.0175 for ±1.75%p) for Vanguard 200/175 rule.
 */
export function computeDestBandDecimal(stage1: VanguardStage1Config): number {
  const trigger = Math.max(0, stage1.triggerBandPct);
  if (stage1.destMode === 'inset') {
    return Math.max(0, trigger - Math.max(0, stage1.destInsetPct)) / 100;
  }
  return Math.max(0, (trigger * clamp(stage1.destRatioPct, 0, 100)) / 100) / 100;
}

/**
 * Simplex-bounded Vanguard 200/175 projection:
 * Move each drifting asset ONLY back to ±destBand from its target weight,
 * keeping portfolio weights summing strictly to 1.0.
 */
export function computeVanguardDestinationArray(
  curW: readonly number[],
  targetW: readonly number[],
  destBandDec: number,
  outW: number[],
): void {
  const n = curW.length;
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const t = targetW[k];
    if (t <= 0 && curW[k] <= 0) {
      outW[k] = 0;
    } else {
      const clamped = clamp(curW[k], Math.max(0, t - destBandDec), Math.min(1, t + destBandDec));
      outW[k] = clamped;
      sum += clamped;
    }
  }

  let residual = 1.0 - sum;
  if (residual > 1e-12) {
    let capSum = 0;
    for (let k = 0; k < n; k++) {
      if (targetW[k] > outW[k]) capSum += targetW[k] - outW[k];
    }
    if (capSum > 1e-12) {
      for (let k = 0; k < n; k++) {
        if (targetW[k] > outW[k]) {
          outW[k] += residual * ((targetW[k] - outW[k]) / capSum);
        }
      }
    } else {
      for (let k = 0; k < n; k++) {
        outW[k] += residual * targetW[k];
      }
    }
  } else if (residual < -1e-12) {
    const excess = -residual;
    let capSum = 0;
    for (let k = 0; k < n; k++) {
      if (outW[k] > targetW[k]) capSum += outW[k] - targetW[k];
    }
    if (capSum > 1e-12) {
      for (let k = 0; k < n; k++) {
        if (outW[k] > targetW[k]) {
          outW[k] -= excess * ((outW[k] - targetW[k]) / capSum);
        }
      }
    } else {
      const norm = 1 / Math.max(1e-12, sum);
      for (let k = 0; k < n; k++) outW[k] *= norm;
    }
  }

  // Final micro-normalization for exact floating-point sum = 1.0
  let s2 = 0;
  for (let k = 0; k < n; k++) {
    if (outW[k] < 0) outW[k] = 0;
    s2 += outW[k];
  }
  if (s2 > 0 && Math.abs(s2 - 1.0) > 1e-10) {
    for (let k = 0; k < n; k++) outW[k] /= s2;
  }
}

export function computeVanguardTargetWeights(
  curW: Record<AssetId, number>,
  targetW: Record<AssetId, number>,
  destBandDec: number,
): Record<AssetId, number> {
  const curArr = weightsToArray(curW);
  const tgtArr = weightsToArray(targetW);
  const outArr = new Array<number>(ALL_ASSETS.length).fill(0);
  computeVanguardDestinationArray(curArr, tgtArr, destBandDec, outArr);
  const res = {} as Record<AssetId, number>;
  for (let k = 0; k < ALL_ASSETS.length; k++) {
    res[ALL_ASSETS[k]] = outArr[k];
  }
  return res;
}

/**
 * Per-side fee + slippage rate (decimal) for a single trade leg.
 * Dynamic mode applies higher stress slippage when VIX >= 25 or trading KRX gold.
 */
export function computeLegFeeRate(assetIdx: number, vixVal: number, costModel: CostModelConfig): number {
  if (costModel.costMode === 'flat_roundtrip') {
    return (Math.max(0, costModel.flatRoundTripPct) / 2) / 100;
  }
  const isGold = assetIdx === 3; // ALL_ASSETS[3] === 'gold'
  const isStress = isGold || vixVal >= 25;
  const slip = isStress ? costModel.stressSlippagePct : costModel.normalSlippagePct;
  return Math.max(0, costModel.commissionPct + slip) / 100;
}

interface RegimeState {
  trendState: 'ABOVE' | 'BELOW';
  volState: 'CONTANGO' | 'BACKWARDATION';
  aboveStreak: number;
  belowStreak: number;
  pendingBreakoutDeploy: boolean;
  q3RemainingDays: number;
  regime: MarketRegime;
}

function initRegimeState(
  config: BacktestConfig,
  data: MarketData,
  indicators: Indicators,
  initSigIdx: number,
): RegimeState {
  const dispArr = config.stage2.trendIndex === 'spy' ? indicators.spyDisparity200 : indicators.qqqDisparity200;
  const disp = dispArr[initSigIdx];
  const trendState: 'ABOVE' | 'BELOW' = disp !== null && disp < 0 ? 'BELOW' : 'ABOVE';

  let volState: 'CONTANGO' | 'BACKWARDATION' = 'CONTANGO';
  const vr = indicators.vixRatio[initSigIdx];
  if (vr !== null) {
    if (vr > config.stage2.vixRatioEntry) volState = 'BACKWARDATION';
  } else if (config.stage2.pre2007VixFallback && data.macro.vix[initSigIdx] >= 25) {
    volState = 'BACKWARDATION';
  }

  let regime: MarketRegime = 'Q4_BULL_CALM';
  if (trendState === 'ABOVE') {
    regime = volState === 'BACKWARDATION' ? 'Q1_BULL_PANIC' : 'Q4_BULL_CALM';
  } else {
    regime = volState === 'BACKWARDATION' ? 'Q2_BEAR_PANIC' : 'Q2_BEAR_CONTANGO';
  }

  return {
    trendState,
    volState,
    aboveStreak: 0,
    belowStreak: 0,
    pendingBreakoutDeploy: false,
    q3RemainingDays: 0,
    regime,
  };
}

function updateRegimeState(
  st: RegimeState,
  config: BacktestConfig,
  data: MarketData,
  indicators: Indicators,
  sigIdx: number,
): boolean {
  const s2 = config.stage2;
  if (!s2.enabled) {
    const prev = st.regime;
    st.regime = 'Q4_BULL_CALM';
    return prev !== st.regime;
  }

  const prevRegime = st.regime;
  const dispArr = s2.trendIndex === 'spy' ? indicators.spyDisparity200 : indicators.qqqDisparity200;
  const disp = dispArr[sigIdx];
  const buf = Math.max(0, s2.trendBufferPct);
  const cDays = Math.max(1, s2.trendConfirmDays);

  if (disp !== null) {
    if (disp >= buf) {
      st.aboveStreak += 1;
      st.belowStreak = 0;
    } else if (disp <= -buf) {
      st.belowStreak += 1;
      st.aboveStreak = 0;
    } else {
      st.aboveStreak = 0;
      st.belowStreak = 0;
    }

    if (st.trendState === 'BELOW' && st.aboveStreak >= cDays) {
      st.trendState = 'ABOVE';
      st.pendingBreakoutDeploy = true;
    } else if (st.trendState === 'ABOVE' && st.belowStreak >= cDays) {
      st.trendState = 'BELOW';
      st.pendingBreakoutDeploy = false;
      st.q3RemainingDays = 0;
    }
  }

  // Schmitt trigger for VIX/VIX3M (fallback to VIX level pre-2007-12 if enabled)
  const vr = indicators.vixRatio[sigIdx];
  if (vr !== null) {
    if (st.volState === 'CONTANGO' && vr > s2.vixRatioEntry) {
      st.volState = 'BACKWARDATION';
    } else if (st.volState === 'BACKWARDATION' && vr < s2.vixRatioExit) {
      st.volState = 'CONTANGO';
    }
  } else if (s2.pre2007VixFallback) {
    const vx = data.macro.vix[sigIdx];
    if (st.volState === 'CONTANGO' && vx >= 25) {
      st.volState = 'BACKWARDATION';
    } else if (st.volState === 'BACKWARDATION' && vx <= 20) {
      st.volState = 'CONTANGO';
    }
  }

  if (st.trendState === 'ABOVE') {
    if (st.volState === 'BACKWARDATION') {
      st.regime = 'Q1_BULL_PANIC';
    } else {
      if (st.pendingBreakoutDeploy) {
        st.pendingBreakoutDeploy = false;
        st.q3RemainingDays = Math.max(1, s2.q3HoldDays);
      }
      if (st.q3RemainingDays > 0) {
        st.regime = 'Q3_BREAKOUT_DEPLOY';
        st.q3RemainingDays -= 1;
      } else {
        st.regime = 'Q4_BULL_CALM';
      }
    }
  } else {
    st.regime = st.volState === 'BACKWARDATION' ? 'Q2_BEAR_PANIC' : 'Q2_BEAR_CONTANGO';
  }

  return st.regime !== prevRegime;
}

function fillRegimeTargetArray(
  baseW: readonly number[],
  regime: MarketRegime,
  config: BacktestConfig,
  ddVal: number,
  outW: number[],
): number {
  let deployFrac = 0;
  if (config.stage2.enabled) {
    if (regime === 'Q1_BULL_PANIC') {
      deployFrac = clamp(config.stage2.q1DeployPct / 100, 0, 1);
    } else if (regime === 'Q2_BEAR_PANIC') {
      if (ddVal <= config.stage2.q2DeepDdPct) {
        deployFrac = clamp(config.stage2.q2DeepDeployPct / 100, 0, 1);
      }
    } else if (regime === 'Q3_BREAKOUT_DEPLOY') {
      deployFrac = clamp(config.stage2.q3DeployPct / 100, 0, 1);
    }
  }

  for (let k = 0; k < 6; k++) outW[k] = baseW[k];

  if (deployFrac > 0) {
    const eqSum = baseW[0] + baseW[1] + baseW[2] + baseW[3];
    const cashSum = baseW[4] + baseW[5];
    if (eqSum > 1e-6 && cashSum > 1e-6) {
      const moveAmt = cashSum * deployFrac;
      for (let k = 0; k < 4; k++) {
        outW[k] = baseW[k] + moveAmt * (baseW[k] / eqSum);
      }
      for (let k = 4; k < 6; k++) {
        outW[k] = baseW[k] - moveAmt * (baseW[k] / cashSum);
      }
    }
  }

  return deployFrac;
}

function getDividendTaxRate(assetIdx: number, config: BacktestConfig): number {
  // ALL_ASSETS: 0=qqq, 1=spy, 2=schd, 3=gold, 4=cd, 5=sgov
  if (assetIdx >= 3) return 0;
  if (config.accountType === 'general') return 0.154;
  return config.applyUsDivTax ? 0.15 : 0;
}

function emptyRegimeStats(): Record<MarketRegime, RegimeStat> {
  const out = {} as Record<MarketRegime, RegimeStat>;
  for (const r of ALL_REGIMES) {
    out[r] = { days: 0, rebalances: 0 };
  }
  return out;
}

/**
 * Fast zero-allocation simulation over [startIdx, endIdx] for Rolling Window Backtest
 * and 7x7 Parameter Plateau Sweeps. Shares exact math helpers with runSingleBacktest.
 */
export function runFastWindowMetrics(
  data: MarketData,
  indicators: Indicators,
  config: BacktestConfig,
  startIdx: number,
  endIdx: number,
  dateEpochs: Float64Array,
  overrideWeights?: readonly number[],
  overrideRebalanceMode?: BacktestConfig['rebalanceMode'],
  overrideDisableGears = false,
): FastWindowMetrics {
  const rebMode = overrideRebalanceMode ?? config.rebalanceMode;
  const effConfig = overrideDisableGears
    ? {
        ...config,
        rebalanceMode: rebMode,
        stage1: { ...config.stage1, enabled: false },
        stage2: { ...config.stage2, enabled: false },
      }
    : config;

  const baseW = overrideWeights
    ? [
        overrideWeights[0],
        overrideWeights[1],
        overrideWeights[2],
        overrideWeights[3],
        overrideWeights[4],
        overrideWeights[5],
      ]
    : weightsToArray(normalizeWeights(config.weights));

  // Precompute equity close/div arrays for tight indexing
  const closes = [
    data.assets.qqq.close,
    data.assets.spy.close,
    data.assets.schd.close,
    data.assets.gold.close,
  ];
  const divs = [
    data.assets.qqq.divYield,
    data.assets.spy.divYield,
    data.assets.schd.divYield,
    data.assets.gold.divYield,
  ];
  const useTer = effConfig.costModel.terDataMode === 'synthetic_us_fx';
  const terFactors = [
    useTer ? 1 - effConfig.terPct.qqq / 100 / 252 : 1,
    useTer ? 1 - effConfig.terPct.spy / 100 / 252 : 1,
    useTer ? 1 - effConfig.terPct.schd / 100 / 252 : 1,
    (useTer ? 1 - effConfig.terPct.gold / 100 / 252 : 1) *
      (effConfig.goldKimchiDragPct > 0 ? 1 - effConfig.goldKimchiDragPct / 100 / 252 : 1),
    useTer ? 1 - effConfig.terPct.cd / 100 / 252 : 1,
    useTer ? 1 - effConfig.terPct.sgov / 100 / 252 : 1,
  ];
  const divTaxMults = [
    1 - getDividendTaxRate(0, effConfig),
    1 - getDividendTaxRate(1, effConfig),
    1 - getDividendTaxRate(2, effConfig),
    1,
  ];

  const isKrw = effConfig.currency === 'KRW';
  const usdkrw = data.macro.usdkrw;
  const vix = data.macro.vix;
  const krCdRate = data.macro.krCdRate;
  const tigerCdClose = data.macro.tigerCdClose;
  const usTbillRate = data.macro.usTbillRate;
  const ddArr =
    effConfig.stage2.trendIndex === 'spy' ? indicators.spyDrawdownExpanding : indicators.qqqDrawdownExpanding;

  const h = [baseW[0], baseW[1], baseW[2], baseW[3], baseW[4], baseW[5]];
  const curW = [0, 0, 0, 0, 0, 0];
  const targetW = [baseW[0], baseW[1], baseW[2], baseW[3], baseW[4], baseW[5]];
  const destW = [0, 0, 0, 0, 0, 0];
  const deltas = [0, 0, 0, 0, 0, 0];

  const triggerBandPct = effConfig.stage1.triggerBandPct;
  const destBandDec = computeDestBandDecimal(effConfig.stage1);
  const cooldownDays = Math.max(0, effConfig.cooldownDays);

  const regState = initRegimeState(effConfig, data, indicators, startIdx);
  let prevQ2DeepActive = false;
  let daysSinceLastRebalance = cooldownDays; // Allow immediate trigger if needed from day 1
  let rebalanceCount = 0;

  let peakVal = 1.0;
  let peakEpoch = dateEpochs[startIdx];
  let maxTtrDays = 0;
  let mddPct = 0;

  const dates = data.dates;
  let prevYear = dates[startIdx].slice(0, 4);
  let prevMonth = dates[startIdx].slice(5, 7);

  for (let i = startIdx + 1; i <= endIdx; i++) {
    const sigIdx = i - 1;
    const fxRatio = usdkrw[sigIdx] > 0 ? usdkrw[i] / usdkrw[sigIdx] : 1;

    // 1. Daily returns
    for (let k = 0; k < 4; k++) {
      if (h[k] <= 0) continue;
      const prevC = closes[k][sigIdx];
      const pRet = prevC > 0 ? closes[k][i] / prevC : 1;
      const netDiv = divs[k][i] * divTaxMults[k];
      h[k] *= pRet * (1 + netDiv) * terFactors[k] * (isKrw ? fxRatio : 1);
    }
    if (h[4] > 0) {
      const tPrev = tigerCdClose ? tigerCdClose[sigIdx] : null;
      const tCur = tigerCdClose ? tigerCdClose[i] : null;
      if (tPrev !== null && tCur !== null && tPrev > 0 && tCur > 0) {
        // Real TIGER CD금리투자KIS(합성) price already reflects TER -> 0% additional deduction
        h[4] *= (tCur / tPrev) * (isKrw ? 1 : 1 / fxRatio);
      } else {
        const rate = krCdRate[sigIdx] ?? 3.0;
        h[4] *= (1 + rate / 100 / 252) * terFactors[4] * (isKrw ? 1 : 1 / fxRatio);
      }
    }
    if (h[5] > 0) {
      const rate = usTbillRate[sigIdx] ?? 4.0;
      h[5] *= (1 + rate / 100 / 252) * terFactors[5] * (isKrw ? fxRatio : 1);
    }

    const totalVal = h[0] + h[1] + h[2] + h[3] + h[4] + h[5];
    const invTotal = totalVal > 0 ? 1 / totalVal : 0;
    for (let k = 0; k < 6; k++) curW[k] = h[k] * invTotal;

    // 2. Regime update (zero look-ahead: sigIdx = i - 1)
    const regimeChanged = updateRegimeState(regState, effConfig, data, indicators, sigIdx);
    const ddVal = ddArr[sigIdx];
    fillRegimeTargetArray(baseW, regState.regime, effConfig, ddVal, targetW);

    const q2DeepActive = regState.regime === 'Q2_BEAR_PANIC' && ddVal <= effConfig.stage2.q2DeepDdPct;
    const q2DeepTriggered = q2DeepActive && !prevQ2DeepActive;
    prevQ2DeepActive = q2DeepActive;

    daysSinceLastRebalance += 1;

    const curDate = dates[i];
    const curYear = curDate.slice(0, 4);
    const curMonth = curDate.slice(5, 7);
    const isMonthEnd = curMonth !== prevMonth;
    const isQuarterEnd =
      curYear !== prevYear || Math.floor((Number(curMonth) - 1) / 3) !== Math.floor((Number(prevMonth) - 1) / 3);
    prevYear = curYear;
    prevMonth = curMonth;

    let shouldRebalance = false;
    let useVanguardDest = false;

    if (rebMode === 'two_gear_hysteresis') {
      const canTrade = daysSinceLastRebalance >= cooldownDays;
      if (canTrade) {
        if (effConfig.stage2.enabled && (regimeChanged || q2DeepTriggered)) {
          // Regime transition action (except Q4_BULL_CALM lets Stage 1 handle gradual reload)
          if (regState.regime === 'Q4_BULL_CALM') {
            let maxDrift = 0;
            for (let k = 0; k < 6; k++) {
              const d = Math.abs(curW[k] - targetW[k]) * 100;
              if (d > maxDrift) maxDrift = d;
            }
            if (effConfig.stage1.enabled && maxDrift >= triggerBandPct) {
              shouldRebalance = true;
              useVanguardDest = true;
            }
          } else {
            shouldRebalance = true;
            useVanguardDest = false;
          }
        } else if (effConfig.stage1.enabled) {
          let maxDrift = 0;
          for (let k = 0; k < 6; k++) {
            const d = Math.abs(curW[k] - targetW[k]) * 100;
            if (d > maxDrift) maxDrift = d;
          }
          if (maxDrift >= triggerBandPct) {
            shouldRebalance = true;
            useVanguardDest = true;
          }
        }
      }
    } else if (rebMode === 'monthly' && isMonthEnd) {
      shouldRebalance = true;
    } else if (rebMode === 'quarterly' && isQuarterEnd) {
      shouldRebalance = true;
    }

    if (shouldRebalance && totalVal > 0) {
      if (useVanguardDest) {
        computeVanguardDestinationArray(curW, targetW, destBandDec, destW);
      } else {
        for (let k = 0; k < 6; k++) destW[k] = targetW[k];
      }

      let sumAbs = 0;
      let totalFee = 0;
      const vx = vix[sigIdx];
      for (let k = 0; k < 6; k++) {
        const d = destW[k] * totalVal - h[k];
        deltas[k] = d;
        const absD = Math.abs(d);
        sumAbs += absD;
        if (absD > 0) {
          totalFee += absD * computeLegFeeRate(k, vx, effConfig.costModel);
        }
      }

      const turnoverPct = (sumAbs * 0.5 * invTotal) * 100;
      if (turnoverPct >= 0.15) {
        for (let k = 0; k < 6; k++) h[k] += deltas[k];
        const postVal = h[0] + h[1] + h[2] + h[3] + h[4] + h[5];
        if (postVal > 0 && totalFee > 0) {
          const ff = Math.max(0, (postVal - totalFee) / postVal);
          for (let k = 0; k < 6; k++) h[k] *= ff;
        }
        rebalanceCount += 1;
        daysSinceLastRebalance = 0;
      }
    }

    // 3. Peak / MDD / TTR tracking
    const endVal = h[0] + h[1] + h[2] + h[3] + h[4] + h[5];
    if (endVal >= peakVal) {
      const rec = daysBetween(peakEpoch, dateEpochs[i]);
      if (rec > maxTtrDays) maxTtrDays = rec;
      peakVal = endVal;
      peakEpoch = dateEpochs[i];
    } else {
      const dd = (endVal / peakVal - 1) * 100;
      if (dd < mddPct) mddPct = dd;
    }
  }

  const finalVal = h[0] + h[1] + h[2] + h[3] + h[4] + h[5];
  let isOpenDrawdown = false;
  if (finalVal < peakVal) {
    isOpenDrawdown = true;
    const openDays = daysBetween(peakEpoch, dateEpochs[endIdx]);
    if (openDays > maxTtrDays) maxTtrDays = openDays;
  }

  const years = Math.max(1 / 365.25, daysBetween(dateEpochs[startIdx], dateEpochs[endIdx]) / 365.25);
  const totalReturn = (finalVal - 1) * 100;
  const cagr = years > 0.01 ? (Math.pow(Math.max(1e-6, finalVal), 1 / years) - 1) * 100 : totalReturn;

  return {
    cagr,
    totalReturn,
    mdd: mddPct,
    ttrDays: Math.round(maxTtrDays),
    isOpenDrawdown,
    rebalanceCount,
    annualRebalances: rebalanceCount / years,
  };
}

export function buildDateEpochs(dates: string[]): Float64Array {
  const arr = new Float64Array(dates.length);
  for (let i = 0; i < dates.length; i++) {
    arr[i] = Date.parse(`${dates[i]}T00:00:00Z`);
  }
  return arr;
}

export function runSingleBacktest(
  data: MarketData,
  indicators: Indicators,
  config: BacktestConfig,
  label = config.name,
  overrideWeights?: Record<AssetId, number>,
  overrideRebalanceMode?: BacktestConfig['rebalanceMode'],
  overrideDisableGears = false,
): BacktestResult {
  const [startIdx, endIdx] = findDateRange(data.dates, config.startDate, config.endDate);
  const rebMode = overrideRebalanceMode ?? config.rebalanceMode;
  const baseWObj = normalizeWeights(overrideWeights ?? config.weights);
  const baseW = weightsToArray(baseWObj);

  const effConfig: BacktestConfig = overrideDisableGears
    ? {
        ...config,
        rebalanceMode: rebMode,
        stage1: { ...config.stage1, enabled: false },
        stage2: { ...config.stage2, enabled: false },
      }
    : { ...config, rebalanceMode: rebMode };

  const initialVal = Math.max(1000, config.initialCapital);
  const holdings = new Array<number>(6);
  const costBasis = new Array<number>(6);
  for (let k = 0; k < 6; k++) {
    holdings[k] = initialVal * baseW[k];
    costBasis[k] = holdings[k];
  }

  let totalInvested = initialVal;
  let totalTradingCost = 0;
  let totalDividendTax = 0;
  let totalCapitalGainsTax = 0;
  let annualRealizedGain = 0;
  let totalOneWayTurnover = 0;
  let rebalanceCount = 0;

  let unitNav = 1.0;
  let peakNav = 1.0;
  let peakDateMs = Date.parse(`${data.dates[startIdx]}T00:00:00Z`);
  let maxRecoveryDays = 0;
  let isCurrentlyUnderwater = false;
  let mddPct = 0;

  const dailyReturns: number[] = [];
  const excessReturns: number[] = [];
  const series: DailyPoint[] = [];
  const events: RebalanceEvent[] = [];
  const regimeStats = emptyRegimeStats();

  const useTer = effConfig.costModel.terDataMode === 'synthetic_us_fx';
  const destBandDec = computeDestBandDecimal(effConfig.stage1);
  const cooldownDays = Math.max(0, effConfig.cooldownDays);
  const ddArr =
    effConfig.stage2.trendIndex === 'spy' ? indicators.spyDrawdownExpanding : indicators.qqqDrawdownExpanding;

  const regState = initRegimeState(effConfig, data, indicators, startIdx);
  let prevQ2DeepActive = false;
  let daysSinceLastRebalance = cooldownDays;

  const recordPoint = (idx: number, valPreTax: number, valAfterTax: number, nav: number) => {
    const weights = {} as Record<AssetId, number>;
    const denom = Math.max(1e-9, valPreTax);
    for (let k = 0; k < 6; k++) {
      weights[ALL_ASSETS[k]] = (holdings[k] / denom) * 100;
    }
    const dd = peakNav > 0 ? (nav / peakNav - 1) * 100 : 0;
    series.push({
      idx,
      date: data.dates[idx],
      valuePreTax: valPreTax,
      valueAfterTax: valAfterTax,
      drawdownPct: dd,
      investedCapital: totalInvested,
      weights,
      regime: regState.regime,
    });
  };

  recordPoint(startIdx, initialVal, initialVal, unitNav);

  const settleGeneralAnnualTax = () => {
    if (effConfig.accountType !== 'general') return;
    const taxable = Math.max(0, annualRealizedGain - 2_500_000);
    annualRealizedGain = 0;
    if (taxable <= 0) return;
    const tax = taxable * 0.22;
    totalCapitalGainsTax += tax;
    let remaining = tax;
    for (const c of [4, 5]) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, holdings[c]);
      if (holdings[c] > 0 && take > 0) {
        costBasis[c] *= 1 - take / holdings[c];
        holdings[c] -= take;
        remaining -= take;
      }
    }
    if (remaining > 0) {
      const eqSum = holdings.reduce((s, v) => s + v, 0);
      if (eqSum > 0) {
        const ratio = Math.max(0, (eqSum - remaining) / eqSum);
        for (let k = 0; k < 6; k++) {
          holdings[k] *= ratio;
          costBasis[k] *= ratio;
        }
      }
    }
  };

  const executeRebalance = (
    idx: number,
    destW: readonly number[],
    reason: RebalanceReason,
    detail: string,
  ) => {
    const totalVal = holdings.reduce((s, v) => s + v, 0);
    if (totalVal <= 0) return;

    const deltas = new Array<number>(6);
    for (let k = 0; k < 6; k++) {
      deltas[k] = totalVal * destW[k] - holdings[k];
    }

    if (effConfig.accountType === 'general' && effConfig.generalTaxCap250) {
      let projectedSellGain = 0;
      for (let k = 0; k < 6; k++) {
        if (deltas[k] < 0 && holdings[k] > 0) {
          const sellAmt = -deltas[k];
          const avgCostRatio = clamp(costBasis[k] / holdings[k], 0, 10);
          const gain = sellAmt * (1 - avgCostRatio);
          if (gain > 0) projectedSellGain += gain;
        }
      }
      const room = Math.max(0, 2_500_000 - annualRealizedGain);
      if (projectedSellGain > room && projectedSellGain > 0) {
        const scale = room / projectedSellGain;
        for (let k = 0; k < 6; k++) deltas[k] *= scale;
      }
    }

    let sumAbsDelta = 0;
    let tradeCost = 0;
    const vx = data.macro.vix[Math.max(startIdx, idx - 1)];
    for (let k = 0; k < 6; k++) {
      const absD = Math.abs(deltas[k]);
      sumAbsDelta += absD;
      if (absD > 0) {
        tradeCost += absD * computeLegFeeRate(k, vx, effConfig.costModel);
      }
    }
    const oneWayAmt = sumAbsDelta / 2;
    const turnoverPct = (oneWayAmt / totalVal) * 100;
    if (turnoverPct < 0.15) return;

    for (let k = 0; k < 6; k++) {
      const d = deltas[k];
      if (d < 0 && holdings[k] > 0) {
        const sellAmt = Math.min(holdings[k], -d);
        if (effConfig.accountType === 'general') {
          const gain = sellAmt * (1 - costBasis[k] / holdings[k]);
          annualRealizedGain += gain;
        }
        costBasis[k] *= Math.max(0, 1 - sellAmt / holdings[k]);
        holdings[k] -= sellAmt;
      } else if (d > 0) {
        holdings[k] += d;
        costBasis[k] += d;
      }
    }

    const postVal = holdings.reduce((s, v) => s + v, 0);
    if (postVal > 0 && tradeCost > 0) {
      const feeFactor = Math.max(0, (postVal - tradeCost) / postVal);
      for (let k = 0; k < 6; k++) holdings[k] *= feeFactor;
    }

    totalTradingCost += tradeCost;
    totalOneWayTurnover += oneWayAmt / totalVal;
    rebalanceCount += 1;
    regimeStats[regState.regime].rebalances += 1;
    daysSinceLastRebalance = 0;

    const finalVal = holdings.reduce((s, v) => s + v, 0);
    const weightsAfter = {} as Record<AssetId, number>;
    for (let k = 0; k < 6; k++) {
      weightsAfter[ALL_ASSETS[k]] = finalVal > 0 ? (holdings[k] / finalVal) * 100 : 0;
    }
    events.push({
      date: data.dates[idx],
      reason,
      regime: regState.regime,
      detail,
      turnoverPct,
      costKrw: tradeCost,
      effectiveFeePct: sumAbsDelta > 0 ? (tradeCost / sumAbsDelta) * 100 : 0,
      weightsAfter,
      portfolioValue: finalVal,
    });
  };

  const targetW = new Array<number>(6);
  const curW = new Array<number>(6);
  const destW = new Array<number>(6);
  const eqKeys: EquityAssetId[] = ['qqq', 'spy', 'schd', 'gold'];

  for (let i = startIdx + 1; i <= endIdx; i++) {
    const sigIdx = i - 1;
    const prevDate = data.dates[sigIdx];
    const curDate = data.dates[i];
    const prevMonth = prevDate.slice(5, 7);
    const curMonth = curDate.slice(5, 7);
    const prevYear = prevDate.slice(0, 4);
    const curYear = curDate.slice(0, 4);

    if (curYear !== prevYear && effConfig.accountType === 'general') {
      settleGeneralAnnualTax();
    }

    const valBeforeDay = holdings.reduce((s, v) => s + v, 0);
    const fxRatio = data.macro.usdkrw[sigIdx] > 0 ? data.macro.usdkrw[i] / data.macro.usdkrw[sigIdx] : 1;

    // Daily asset returns
    for (let k = 0; k < 4; k++) {
      if (holdings[k] <= 0) continue;
      const a = eqKeys[k];
      const ser = data.assets[a];
      const prevC = ser.close[sigIdx];
      const priceRet = prevC > 0 ? ser.close[i] / prevC : 1;
      const grossDiv = ser.divYield[i] ?? 0;
      const divTaxRate = getDividendTaxRate(k, effConfig);
      const netDiv = grossDiv * (1 - divTaxRate);
      const terFactor = useTer ? 1 - effConfig.terPct[a] / 100 / 252 : 1;
      const goldDrag =
        a === 'gold' && effConfig.goldKimchiDragPct > 0 ? 1 - effConfig.goldKimchiDragPct / 100 / 252 : 1;
      const fxMult = effConfig.currency === 'KRW' ? fxRatio : 1;
      if (grossDiv > 0 && divTaxRate > 0) {
        totalDividendTax += holdings[k] * priceRet * fxMult * grossDiv * divTaxRate;
      }
      holdings[k] *= priceRet * (1 + netDiv) * terFactor * goldDrag * fxMult;
    }

    if (holdings[4] > 0) {
      const tPrev = data.macro.tigerCdClose ? data.macro.tigerCdClose[sigIdx] : null;
      const tCur = data.macro.tigerCdClose ? data.macro.tigerCdClose[i] : null;
      let mult: number;
      if (tPrev !== null && tCur !== null && tPrev > 0 && tCur > 0) {
        // Real TIGER CD금리투자KIS(합성) price already reflects TER -> 0% additional deduction
        mult = tCur / tPrev;
      } else {
        const rate = data.macro.krCdRate[sigIdx] ?? 3.0;
        const terFactor = useTer ? 1 - effConfig.terPct.cd / 100 / 252 : 1;
        mult = (1 + rate / 100 / 252) * terFactor;
      }
      if (effConfig.currency === 'USD' && fxRatio > 0) mult *= 1 / fxRatio;
      holdings[4] *= mult;
    }
    if (holdings[5] > 0) {
      const rate = data.macro.usTbillRate[sigIdx] ?? 4.0;
      const terFactor = useTer ? 1 - effConfig.terPct.sgov / 100 / 252 : 1;
      let mult = (1 + rate / 100 / 252) * terFactor;
      if (effConfig.currency === 'KRW') mult *= fxRatio;
      holdings[5] *= mult;
    }

    const totalNow = holdings.reduce((s, v) => s + v, 0);
    for (let k = 0; k < 6; k++) curW[k] = totalNow > 0 ? holdings[k] / totalNow : 0;

    // 2단 기어 2x2 Matrix state update (zero look-ahead)
    const regimeChanged = updateRegimeState(regState, effConfig, data, indicators, sigIdx);
    regimeStats[regState.regime].days += 1;
    const ddVal = ddArr[sigIdx];
    const deployFrac = fillRegimeTargetArray(baseW, regState.regime, effConfig, ddVal, targetW);
    const q2DeepActive = regState.regime === 'Q2_BEAR_PANIC' && ddVal <= effConfig.stage2.q2DeepDdPct;
    const q2DeepTriggered = q2DeepActive && !prevQ2DeepActive;
    prevQ2DeepActive = q2DeepActive;

    daysSinceLastRebalance += 1;

    const isMonthEnd = curMonth !== prevMonth;
    const isQuarterEnd =
      curYear !== prevYear || Math.floor((Number(curMonth) - 1) / 3) !== Math.floor((Number(prevMonth) - 1) / 3);

    if (rebMode === 'two_gear_hysteresis') {
      if (daysSinceLastRebalance >= cooldownDays) {
        let maxDriftPct = 0;
        for (let k = 0; k < 6; k++) {
          const d = Math.abs(curW[k] - targetW[k]) * 100;
          if (d > maxDriftPct) maxDriftPct = d;
        }

        if (effConfig.stage2.enabled && (regimeChanged || q2DeepTriggered)) {
          if (regState.regime === 'Q1_BULL_PANIC') {
            const vr = indicators.vixRatio[sigIdx];
            executeRebalance(
              i,
              targetW,
              'stage2_q1_panic',
              `Q1 상승장 단기패닉 → CD 총알 ${(deployFrac * 100).toFixed(0)}% 투입 (${vr !== null ? `VIX/VIX3M=${vr.toFixed(2)}` : `VIX=${data.macro.vix[sigIdx].toFixed(1)}`})`,
            );
          } else if (regState.regime === 'Q2_BEAR_PANIC' && q2DeepTriggered) {
            executeRebalance(
              i,
              targetW,
              'stage2_q2_deep',
              `Q2 구조적하락 깊은낙폭(${ddVal.toFixed(1)}%) → CD ${(deployFrac * 100).toFixed(0)}% 소량 분할 투입`,
            );
          } else if (regState.regime === 'Q2_BEAR_PANIC' || regState.regime === 'Q2_BEAR_CONTANGO') {
            executeRebalance(
              i,
              targetW,
              'stage2_q2_defend',
              `Q2 방어 모드 전환 → 총알 보존 (${effConfig.stage2.trendIndex.toUpperCase()} 200MA 하회)`,
            );
          } else if (regState.regime === 'Q3_BREAKOUT_DEPLOY') {
            executeRebalance(
              i,
              targetW,
              'stage2_q3_breakout',
              `Q3 200MA 상향 돌파 + 콘탱고 → 잔여 CD ${(deployFrac * 100).toFixed(0)}% 본격 투입`,
            );
          } else if (effConfig.stage1.enabled && maxDriftPct >= effConfig.stage1.triggerBandPct) {
            computeVanguardDestinationArray(curW, targetW, destBandDec, destW);
            executeRebalance(
              i,
              destW,
              'stage2_q4_calm',
              `Q4 평온강세 전환 + 1단 기어 부분복귀 (괴리 ${maxDriftPct.toFixed(2)}%p → ±${(destBandDec * 100).toFixed(2)}%p)`,
            );
          }
        } else if (effConfig.stage1.enabled && maxDriftPct >= effConfig.stage1.triggerBandPct) {
          computeVanguardDestinationArray(curW, targetW, destBandDec, destW);
          executeRebalance(
            i,
            destW,
            'stage1_vanguard',
            `1단 기어(200/175) 부분복귀 (이탈 ${maxDriftPct.toFixed(2)}%p → 경계 ±${(destBandDec * 100).toFixed(2)}%p)`,
          );
        }
      }
    } else if (rebMode === 'monthly' && isMonthEnd) {
      executeRebalance(i, targetW, 'calendar', '월말 정기 리밸런싱 (전체 복귀)');
    } else if (rebMode === 'quarterly' && isQuarterEnd) {
      executeRebalance(i, targetW, 'calendar', '분기말 정기 리밸런싱 (전체 복귀)');
    }

    const valEndPreCash = holdings.reduce((s, v) => s + v, 0);
    const dayRet = valBeforeDay > 0 ? valEndPreCash / valBeforeDay - 1 : 0;
    dailyReturns.push(dayRet);
    const rfAnn =
      effConfig.currency === 'KRW' ? data.macro.krCdRate[sigIdx] ?? 3.0 : data.macro.usTbillRate[sigIdx] ?? 3.5;
    excessReturns.push(dayRet - rfAnn / 100 / 252);

    const curDateMs = Date.parse(`${curDate}T00:00:00Z`);
    unitNav *= 1 + dayRet;
    if (unitNav >= peakNav) {
      const recDays = daysBetween(peakDateMs, curDateMs);
      if (recDays > maxRecoveryDays) maxRecoveryDays = recDays;
      peakNav = unitNav;
      peakDateMs = curDateMs;
    } else {
      const dd = (unitNav / peakNav - 1) * 100;
      if (dd < mddPct) mddPct = dd;
    }

    if (effConfig.monthlyContribution > 0 && curMonth !== prevMonth) {
      const inflow = effConfig.monthlyContribution;
      totalInvested += inflow;
      const tot = holdings.reduce((s, v) => s + v, 0);
      const deficits = new Array<number>(6);
      let sumDef = 0;
      for (let k = 0; k < 6; k++) {
        const def = Math.max(0, (tot + inflow) * targetW[k] - holdings[k]);
        deficits[k] = def;
        sumDef += def;
      }
      for (let k = 0; k < 6; k++) {
        const add = sumDef > 0 ? inflow * (deficits[k] / sumDef) : inflow * targetW[k];
        holdings[k] += add;
        costBasis[k] += add;
      }
    }

    const valPreTax = holdings.reduce((s, v) => s + v, 0);
    let valAfterTax = valPreTax;
    if (effConfig.accountType === 'isa') {
      const netGain = valPreTax - totalInvested;
      valAfterTax = valPreTax - Math.max(0, netGain - effConfig.isaExemptLimit) * 0.099;
    }
    recordPoint(i, valPreTax, valAfterTax, unitNav);
  }

  if (effConfig.accountType === 'general') {
    settleGeneralAnnualTax();
    const lastPt = series[series.length - 1];
    const finalV = holdings.reduce((s, v) => s + v, 0);
    lastPt.valuePreTax = finalV;
    lastPt.valueAfterTax = finalV;
  }

  const finalPreTax = holdings.reduce((s, v) => s + v, 0);
  let finalAfterTax = finalPreTax;
  if (effConfig.accountType === 'isa') {
    const isaTax = Math.max(0, finalPreTax - totalInvested - effConfig.isaExemptLimit) * 0.099;
    totalCapitalGainsTax = isaTax;
    finalAfterTax = finalPreTax - isaTax;
    series[series.length - 1].valueAfterTax = finalAfterTax;
  }

  if (unitNav < peakNav) {
    isCurrentlyUnderwater = true;
    const endDateMs = Date.parse(`${data.dates[endIdx]}T00:00:00Z`);
    const openDays = daysBetween(peakDateMs, endDateMs);
    if (openDays > maxRecoveryDays) maxRecoveryDays = openDays;
  }

  const startMs = Date.parse(`${data.dates[startIdx]}T00:00:00Z`);
  const endMs = Date.parse(`${data.dates[endIdx]}T00:00:00Z`);
  const years = Math.max(1 / 365.25, daysBetween(startMs, endMs) / 365.25);
  const totalReturn = (unitNav - 1) * 100;
  const cagr = years > 0.01 ? (Math.pow(Math.max(1e-6, unitNav), 1 / years) - 1) * 100 : totalReturn;

  const nRet = dailyReturns.length;
  const meanDaily = nRet > 0 ? dailyReturns.reduce((s, r) => s + r, 0) / nRet : 0;
  const varDaily = nRet > 1 ? dailyReturns.reduce((s, r) => s + (r - meanDaily) ** 2, 0) / (nRet - 1) : 0;
  const volatility = Math.sqrt(varDaily * 252) * 100;

  const meanExcess = nRet > 0 ? excessReturns.reduce((s, r) => s + r, 0) / nRet : 0;
  const sharpe = volatility > 0.001 ? (meanExcess * 252) / (volatility / 100) : 0;

  const downVar = nRet > 0 ? dailyReturns.reduce((s, r) => s + (r < 0 ? r * r : 0), 0) / nRet : 0;
  const downDev = Math.sqrt(downVar * 252) * 100;
  const sortino = downDev > 0.001 ? (meanExcess * 252) / (downDev / 100) : 0;
  const calmar = Math.abs(mddPct) > 0.01 ? cagr / Math.abs(mddPct) : 0;
  const annualTurnover = years > 0 ? (totalOneWayTurnover / years) * 100 : 0;
  const annualRebalances = rebalanceCount / years;

  return {
    label,
    metrics: {
      cagr,
      totalReturn,
      mdd: mddPct,
      volatility,
      sharpe,
      sortino,
      calmar,
      maxRecoveryDays: Math.round(maxRecoveryDays),
      isCurrentlyUnderwater,
      annualTurnover,
      rebalanceCount,
      annualRebalances,
      passedHardFilter: annualRebalances <= HARD_FILTER_MAX_ANNUAL_REBALANCES,
      totalTradingCost,
      totalDividendTax,
      totalCapitalGainsTax,
      totalInvested,
      finalValuePreTax: finalPreTax,
      finalValueAfterTax: finalAfterTax,
      years,
      regimeStats,
    },
    series,
    events,
  };
}

export function getBenchmark100Weights(baseWeights: Record<AssetId, number>): Record<AssetId, number> {
  const eqs: EquityAssetId[] = (['qqq', 'spy', 'schd', 'gold'] as EquityAssetId[])
    .filter((a) => baseWeights[a] > 0)
    .sort((a, b) => baseWeights[b] - baseWeights[a]);

  const out: Record<AssetId, number> = { qqq: 0, spy: 0, schd: 0, gold: 0, cd: 0, sgov: 0 };
  if (eqs.length >= 2) {
    out[eqs[0]] = 50;
    out[eqs[1]] = 50;
  } else if (eqs.length === 1) {
    out[eqs[0]] = 50;
    out[eqs[0] === 'qqq' ? 'spy' : 'qqq'] = 50;
  } else {
    out.qqq = 50;
    out.spy = 50;
  }
  return out;
}

export function getBenchmark100Label(weights: Record<AssetId, number>): string {
  const chosen = (Object.keys(weights) as AssetId[]).filter((a) => weights[a] > 0);
  if (chosen.length === 2) {
    return `${ASSET_META[chosen[0]].shortName} 50 : ${ASSET_META[chosen[1]].shortName} 50 거치`;
  }
  return '주식 1:1 거치';
}

export function runFullBacktest(
  data: MarketData,
  indicators: Indicators,
  config: BacktestConfig,
): FullBacktestOutput {
  const bm100Weights = getBenchmark100Weights(config.weights);
  const strategy = runSingleBacktest(data, indicators, config, config.name);
  const bm100Equity = runSingleBacktest(
    data,
    indicators,
    config,
    `비교군 1: ${getBenchmark100Label(bm100Weights)}`,
    bm100Weights,
    'none',
    true,
  );
  const bmStaticBase = runSingleBacktest(
    data,
    indicators,
    config,
    '비교군 2: 40:40:20 거치 (무조정)',
    config.weights,
    'none',
    true,
  );
  const bmMonthly = runSingleBacktest(
    data,
    indicators,
    config,
    '참고: 월말 달력 리밸런싱',
    config.weights,
    'monthly',
    true,
  );
  return { strategy, bm100Equity, bmStaticBase, bmMonthly };
}
