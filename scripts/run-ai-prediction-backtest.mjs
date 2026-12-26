import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, 'backtest_config.json'), 'utf8'));
const MARKET = JSON.parse(fs.readFileSync(path.join(ROOT, CONFIG.reporting.data_path), 'utf8'));
const OUT_PATH = path.join(ROOT, 'public', 'data', 'ai-prediction-report.json');

const dates = MARKET.dates;
const N = dates.length;
const qOpen = MARKET.assets.qqq.open;
const qClose = MARKET.assets.qqq.close;
const qDiv = MARKET.assets.qqq.divYield;
const usdkrw = MARKET.macro.usdkrw;
const vix = MARKET.macro.vix;
const hySpread = MARKET.macro.hySpread;
const krCdRate = MARKET.macro.krCdRate;
const tigerCdClose = MARKET.macro.tigerCdClose;

const INIT_CAP = CONFIG.account_and_costs.initial_capital_krw; // 10,000,000
const US_DIV_TAX = CONFIG.account_and_costs.us_dividend_tax_rate; // 0.15
const COMM = CONFIG.account_and_costs.commission_one_way_pct / 100; // 0.0001
const SLIP_NORM = CONFIG.account_and_costs.slippage_normal_one_way_pct / 100; // 0.0004
const SLIP_STRESS = CONFIG.account_and_costs.slippage_stress_one_way_pct / 100; // 0.0012
const VIX_STRESS = CONFIG.account_and_costs.stress_vix_threshold; // 25
const TER_QQQ = CONFIG.account_and_costs.ter_annual_pct.qqq / 100; // 0.0015
const TER_CD = CONFIG.account_and_costs.ter_annual_pct.cd / 100; // 0.0004

const FEATURE_NAMES = [
  'ret1',
  'ret5',
  'ret20',
  'ret60',
  'distMa20',
  'distMa60',
  'distMa200',
  'rsi14',
  'macdHist',
  'vol20',
  'volRatio5_20',
  'overnightGap',
  'intradayRet',
  'vixLevel',
  'vixChg5',
  'hySpread',
  'krwChg20',
];
const NUM_FEATURES = FEATURE_NAMES.length; // 17
const WARMUP = 205;

// Seeded PRNG (mulberry32) for 100% reproducible training
function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Compute 17 strictly causal end-of-day features using data <= day t
function buildFeaturesAndLabels() {
  const ma20 = new Float64Array(N);
  const ma60 = new Float64Array(N);
  const ma200 = new Float64Array(N);
  const dailyRet = new Float64Array(N);
  const rsi14 = new Float64Array(N);
  const macdHist = new Float64Array(N);

  let s20 = 0;
  let s60 = 0;
  let s200 = 0;
  for (let i = 0; i < N; i++) {
    s20 += qClose[i];
    if (i >= 20) s20 -= qClose[i - 20];
    ma20[i] = i >= 19 ? s20 / 20 : qClose[i];

    s60 += qClose[i];
    if (i >= 60) s60 -= qClose[i - 60];
    ma60[i] = i >= 59 ? s60 / 60 : qClose[i];

    s200 += qClose[i];
    if (i >= 200) s200 -= qClose[i - 200];
    ma200[i] = i >= 199 ? s200 / 200 : qClose[i];

    dailyRet[i] = i > 0 ? qClose[i] / qClose[i - 1] - 1 : 0;
  }

  // Wilder RSI(14)
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < N; i++) {
    const chg = qClose[i] - qClose[i - 1];
    const gain = chg > 0 ? chg : 0;
    const loss = chg < 0 ? -chg : 0;
    if (i <= 14) {
      avgGain += gain / 14;
      avgLoss += loss / 14;
    } else {
      avgGain = (avgGain * 13 + gain) / 14;
      avgLoss = (avgLoss * 13 + loss) / 14;
    }
    const rs = avgLoss > 1e-12 ? avgGain / avgLoss : 100;
    rsi14[i] = 100 - 100 / (1 + rs);
  }

  // MACD(12, 26, 9) histogram normalized by close
  let ema12 = qClose[0];
  let ema26 = qClose[0];
  let sig9 = 0;
  for (let i = 0; i < N; i++) {
    const c = qClose[i];
    ema12 = ema12 + (2 / 13) * (c - ema12);
    ema26 = ema26 + (2 / 27) * (c - ema26);
    const macd = ema12 - ema26;
    sig9 = sig9 + (2 / 10) * (macd - sig9);
    macdHist[i] = (macd - sig9) / c;
  }

  const features = new Float64Array(N * NUM_FEATURES);
  const labels = new Int8Array(N); // y[t] = (open[t+2] > open[t+1]) ? 1 : 0

  for (let t = WARMUP; t < N; t++) {
    const off = t * NUM_FEATURES;
    features[off + 0] = qClose[t] / qClose[t - 1] - 1;
    features[off + 1] = qClose[t] / qClose[t - 5] - 1;
    features[off + 2] = qClose[t] / qClose[t - 20] - 1;
    features[off + 3] = qClose[t] / qClose[t - 60] - 1;
    features[off + 4] = qClose[t] / ma20[t] - 1;
    features[off + 5] = qClose[t] / ma60[t] - 1;
    features[off + 6] = qClose[t] / ma200[t] - 1;
    features[off + 7] = (rsi14[t] - 50) / 50;
    features[off + 8] = macdHist[t];

    // 20-day & 5-day realized volatility
    let m20 = 0;
    for (let k = t - 19; k <= t; k++) m20 += dailyRet[k];
    m20 /= 20;
    let v20 = 0;
    for (let k = t - 19; k <= t; k++) {
      const d = dailyRet[k] - m20;
      v20 += d * d;
    }
    const std20 = Math.sqrt(v20 / 20);

    let m5 = 0;
    for (let k = t - 4; k <= t; k++) m5 += dailyRet[k];
    m5 /= 5;
    let v5 = 0;
    for (let k = t - 4; k <= t; k++) {
      const d = dailyRet[k] - m5;
      v5 += d * d;
    }
    const std5 = Math.sqrt(v5 / 5);

    features[off + 9] = std20 * Math.sqrt(252);
    features[off + 10] = std20 > 1e-8 ? std5 / std20 : 1;
    features[off + 11] = qOpen[t] / qClose[t - 1] - 1;
    features[off + 12] = qClose[t] / qOpen[t] - 1;
    features[off + 13] = vix[t] / 100;
    features[off + 14] = vix[t - 5] > 0 ? vix[t] / vix[t - 5] - 1 : 0;
    features[off + 15] = (hySpread[t] ?? 4.5) / 10;
    features[off + 16] = usdkrw[t - 20] > 0 ? usdkrw[t] / usdkrw[t - 20] - 1 : 0;

    if (t + 2 < N) {
      labels[t] = qOpen[t + 2] > qOpen[t + 1] ? 1 : 0;
    }
  }

  return { features, labels, ma200 };
}

function fitScaler(features, indices) {
  const mean = new Float64Array(NUM_FEATURES);
  const std = new Float64Array(NUM_FEATURES);
  const count = indices.length;
  for (let i = 0; i < count; i++) {
    const off = indices[i] * NUM_FEATURES;
    for (let j = 0; j < NUM_FEATURES; j++) mean[j] += features[off + j];
  }
  for (let j = 0; j < NUM_FEATURES; j++) mean[j] /= Math.max(1, count);
  for (let i = 0; i < count; i++) {
    const off = indices[i] * NUM_FEATURES;
    for (let j = 0; j < NUM_FEATURES; j++) {
      const d = features[off + j] - mean[j];
      std[j] += d * d;
    }
  }
  for (let j = 0; j < NUM_FEATURES; j++) {
    const s = Math.sqrt(std[j] / Math.max(1, count));
    std[j] = s > 1e-8 ? s : 1;
  }
  return { mean, std };
}

function transformMatrix(features, count, scaler) {
  const out = new Float64Array(count * NUM_FEATURES);
  for (let i = 0; i < count; i++) {
    const off = i * NUM_FEATURES;
    for (let j = 0; j < NUM_FEATURES; j++) {
      let z = (features[off + j] - scaler.mean[j]) / scaler.std[j];
      if (z > 6) z = 6;
      else if (z < -6) z = -6;
      out[off + j] = z;
    }
  }
  return out;
}

// ---------- Random Forest (CART Bagging with Gini impurity) ----------
function trainDecisionTree(X, y, idxs, maxDepth, minLeaf, mtry, rng) {
  function build(nodeIdxs, depth) {
    const n = nodeIdxs.length;
    let pos = 0;
    for (let i = 0; i < n; i++) pos += y[nodeIdxs[i]];
    const p = n > 0 ? pos / n : 0.5;
    if (depth >= maxDepth || n < minLeaf * 2 || pos === 0 || pos === n) {
      return { leaf: true, p };
    }
    const parentGini = 1 - p * p - (1 - p) * (1 - p);

    // Pick mtry unique features without replacement
    const fPool = [];
    for (let f = 0; f < NUM_FEATURES; f++) fPool.push(f);
    for (let k = 0; k < mtry; k++) {
      const pick = k + Math.floor(rng() * (NUM_FEATURES - k));
      const tmp = fPool[k];
      fPool[k] = fPool[pick];
      fPool[pick] = tmp;
    }

    let bestGain = 1e-9;
    let bestFeat = -1;
    let bestThresh = 0;

    // 8 quantile thresholds per selected feature
    const vals = new Float64Array(n);
    for (let k = 0; k < mtry; k++) {
      const f = fPool[k];
      for (let i = 0; i < n; i++) vals[i] = X[nodeIdxs[i] * NUM_FEATURES + f];
      vals.sort();
      let prevT = NaN;
      for (let q = 1; q <= 8; q++) {
        const qIdx = Math.min(n - 1, Math.floor((q * n) / 9));
        const th = vals[qIdx];
        if (th === prevT) continue;
        prevT = th;

        let lCount = 0;
        let lPos = 0;
        for (let i = 0; i < n; i++) {
          const idx = nodeIdxs[i];
          if (X[idx * NUM_FEATURES + f] <= th) {
            lCount++;
            lPos += y[idx];
          }
        }
        const rCount = n - lCount;
        if (lCount < minLeaf || rCount < minLeaf) continue;
        const rPos = pos - lPos;
        const lp = lPos / lCount;
        const rp = rPos / rCount;
        const lGini = 1 - lp * lp - (1 - lp) * (1 - lp);
        const rGini = 1 - rp * rp - (1 - rp) * (1 - rp);
        const weighted = (lCount * lGini + rCount * rGini) / n;
        const gain = parentGini - weighted;
        if (gain > bestGain) {
          bestGain = gain;
          bestFeat = f;
          bestThresh = th;
        }
      }
    }

    if (bestFeat === -1) return { leaf: true, p };

    const leftIdxs = [];
    const rightIdxs = [];
    for (let i = 0; i < n; i++) {
      const idx = nodeIdxs[i];
      if (X[idx * NUM_FEATURES + bestFeat] <= bestThresh) leftIdxs.push(idx);
      else rightIdxs.push(idx);
    }
    return {
      leaf: false,
      f: bestFeat,
      th: bestThresh,
      left: build(leftIdxs, depth + 1),
      right: build(rightIdxs, depth + 1),
    };
  }
  return build(idxs, 0);
}

function trainRandomForest(X, y, trainIdxs, { numTrees = 40, maxDepth = 10, minLeaf = 5, mtry = 4 }, rng) {
  const trees = [];
  const n = trainIdxs.length;
  for (let t = 0; t < numTrees; t++) {
    const boot = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      boot[i] = trainIdxs[Math.floor(rng() * n)];
    }
    trees.push(trainDecisionTree(X, y, boot, maxDepth, minLeaf, mtry, rng));
  }
  return trees;
}

function predictTree(node, X, rowOff) {
  let cur = node;
  while (!cur.leaf) {
    cur = X[rowOff + cur.f] <= cur.th ? cur.left : cur.right;
  }
  return cur.p;
}

function predictForestProbs(trees, X, startIdx, endIdx) {
  const probs = new Float32Array(N);
  const invT = 1 / trees.length;
  for (let t = startIdx; t <= endIdx; t++) {
    const off = t * NUM_FEATURES;
    let sum = 0;
    for (let k = 0; k < trees.length; k++) sum += predictTree(trees[k], X, off);
    probs[t] = sum * invT;
  }
  return probs;
}

// ---------- Deep Learning MLP (17 -> 24 ReLU -> 12 ReLU -> 1 Sigmoid, Adam + L2) ----------
function trainAndPredictMLP(Xscaled, y, trainIdxs, predStart, predEnd, rng) {
  const H1 = 24;
  const H2 = 12;
  const D = NUM_FEATURES;
  const lr = 0.005;
  const l2 = 1e-4;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;
  const epochs = 45;
  const batchSize = 64;

  // Box-Muller normal
  const randn = () => {
    const u = Math.max(1e-12, rng());
    const v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  // Parameter arrays
  const initW = (rows, cols) => {
    const s = Math.sqrt(2 / cols);
    const a = new Float64Array(rows * cols);
    for (let i = 0; i < a.length; i++) a[i] = randn() * s;
    return a;
  };
  const W1 = initW(H1, D);
  const b1 = new Float64Array(H1);
  const W2 = initW(H2, H1);
  const b2 = new Float64Array(H2);
  const W3 = initW(1, H2);
  const b3 = new Float64Array(1);

  const params = [W1, b1, W2, b2, W3, b3];
  const m = params.map((p) => new Float64Array(p.length));
  const v = params.map((p) => new Float64Array(p.length));
  const g = params.map((p) => new Float64Array(p.length));

  const shuffled = [...trainIdxs];
  const h1 = new Float64Array(H1);
  const h2 = new Float64Array(H2);
  const dh2 = new Float64Array(H2);
  const dh1 = new Float64Array(H1);

  let step = 0;
  for (let ep = 0; ep < epochs; ep++) {
    // Fisher-Yates shuffle
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    for (let bs = 0; bs < shuffled.length; bs += batchSize) {
      const be = Math.min(shuffled.length, bs + batchSize);
      const bLen = be - bs;
      for (let pIdx = 0; pIdx < g.length; pIdx++) g[pIdx].fill(0);

      for (let bi = bs; bi < be; bi++) {
        const idx = shuffled[bi];
        const xOff = idx * D;
        const target = y[idx];

        // Forward
        for (let i = 0; i < H1; i++) {
          let z = b1[i];
          const wOff = i * D;
          for (let j = 0; j < D; j++) z += W1[wOff + j] * Xscaled[xOff + j];
          h1[i] = z > 0 ? z : 0;
        }
        for (let i = 0; i < H2; i++) {
          let z = b2[i];
          const wOff = i * H1;
          for (let j = 0; j < H1; j++) z += W2[wOff + j] * h1[j];
          h2[i] = z > 0 ? z : 0;
        }
        let logit = b3[0];
        for (let j = 0; j < H2; j++) logit += W3[j] * h2[j];
        if (logit > 20) logit = 20;
        else if (logit < -20) logit = -20;
        const prob = 1 / (1 + Math.exp(-logit));

        // Backward (BCE + sigmoid => dL/dlogit = prob - target)
        const dOut = prob - target;
        g[5][0] += dOut;
        for (let j = 0; j < H2; j++) {
          g[4][j] += dOut * h2[j];
          dh2[j] = h2[j] > 0 ? dOut * W3[j] : 0;
        }
        for (let i = 0; i < H2; i++) {
          const di = dh2[i];
          if (di === 0) continue;
          g[3][i] += di;
          const wOff = i * H1;
          for (let j = 0; j < H1; j++) {
            g[2][wOff + j] += di * h1[j];
          }
        }
        for (let j = 0; j < H1; j++) {
          if (h1[j] <= 0) {
            dh1[j] = 0;
            continue;
          }
          let sum = 0;
          for (let i = 0; i < H2; i++) sum += dh2[i] * W2[i * H1 + j];
          dh1[j] = sum;
        }
        for (let i = 0; i < H1; i++) {
          const di = dh1[i];
          if (di === 0) continue;
          g[1][i] += di;
          const wOff = i * D;
          for (let j = 0; j < D; j++) {
            g[0][wOff + j] += di * Xscaled[xOff + j];
          }
        }
      }

      // Adam update
      step++;
      const invB = 1 / bLen;
      const b1c = 1 - Math.pow(beta1, step);
      const b2c = 1 - Math.pow(beta2, step);
      for (let pIdx = 0; pIdx < params.length; pIdx++) {
        const P = params[pIdx];
        const G = g[pIdx];
        const M = m[pIdx];
        const V = v[pIdx];
        const isWeight = pIdx === 0 || pIdx === 2 || pIdx === 4;
        for (let k = 0; k < P.length; k++) {
          const grad = G[k] * invB + (isWeight ? l2 * P[k] : 0);
          M[k] = beta1 * M[k] + (1 - beta1) * grad;
          V[k] = beta2 * V[k] + (1 - beta2) * grad * grad;
          const mHat = M[k] / b1c;
          const vHat = V[k] / b2c;
          P[k] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
        }
      }
    }
  }

  const probs = new Float32Array(N);
  for (let t = predStart; t <= predEnd; t++) {
    const xOff = t * D;
    for (let i = 0; i < H1; i++) {
      let z = b1[i];
      const wOff = i * D;
      for (let j = 0; j < D; j++) z += W1[wOff + j] * Xscaled[xOff + j];
      h1[i] = z > 0 ? z : 0;
    }
    for (let i = 0; i < H2; i++) {
      let z = b2[i];
      const wOff = i * H1;
      for (let j = 0; j < H1; j++) z += W2[wOff + j] * h1[j];
      h2[i] = z > 0 ? z : 0;
    }
    let logit = b3[0];
    for (let j = 0; j < H2; j++) logit += W3[j] * h2[j];
    probs[t] = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, logit))));
  }
  return probs;
}

// ---------- Strict next_open Simulation Engine ----------
function simulateRange(signals, startSigIdx, endSigIdx, labels, { withCost }) {
  // For signal day t in [startSigIdx, endSigIdx], enter/hold position at open[t+1]
  // and earn return from open[t+1] to open[t+2] (endSigIdx + 2 < N).
  const maxSig = Math.min(endSigIdx, N - 3);
  const len = maxSig - startSigIdx + 2;
  const equity = new Float64Array(len);
  const eqDates = new Array(len);

  let val = INIT_CAP;
  let prevPos = -1; // first entry has no switch penalty
  let switches = 0;
  let hits = 0;
  let totalPreds = 0;
  let qqqDays = 0;

  equity[0] = val;
  eqDates[0] = dates[startSigIdx + 1];

  for (let t = startSigIdx; t <= maxSig; t++) {
    const pos = signals[t];
    if (pos === 1) qqqDays++;
    if (pos === labels[t]) hits++;
    totalPreds++;

    if (prevPos !== -1 && pos !== prevPos) {
      switches++;
      if (withCost) {
        const slip = vix[t] >= VIX_STRESS ? SLIP_STRESS : SLIP_NORM;
        const switchCost = (COMM + slip) + COMM; // QQQ leg (comm+slip) + CD leg (comm)
        val *= 1 - switchCost;
      }
    }
    prevPos = pos;

    const e = t + 1;
    const eNext = t + 2;
    let dayRet;
    if (pos === 1) {
      const fx = usdkrw[eNext] / usdkrw[e];
      const divNet = qDiv[e] * (1 - US_DIV_TAX);
      dayRet = (qOpen[eNext] / qOpen[e]) * (1 + divNet) * (1 - TER_QQQ / 252) * fx;
    } else {
      if (tigerCdClose[e] !== null && tigerCdClose[eNext] !== null && tigerCdClose[e] > 0) {
        dayRet = tigerCdClose[eNext] / tigerCdClose[e];
      } else {
        dayRet = 1 + (krCdRate[e] / 100 - TER_CD) / 252;
      }
    }
    val *= dayRet;
    const k = t - startSigIdx + 1;
    equity[k] = val;
    eqDates[k] = dates[eNext];
  }

  return {
    equity,
    eqDates,
    switches,
    hits,
    totalPreds,
    qqqDays,
  };
}

function computeRiskMetrics(equity, switches, hits, totalPreds, qqqDays) {
  const n = equity.length;
  const startVal = equity[0];
  const endVal = equity[n - 1];
  const years = Math.max(1 / 252, (n - 1) / 252);
  const cagrPct = (Math.pow(endVal / startVal, 1 / years) - 1) * 100;
  const totalReturnPct = (endVal / startVal - 1) * 100;

  let peak = equity[0];
  let peakIdx = 0;
  let mdd = 0;
  let maxRecDays = 0;
  let curRec = 0;
  let openDrawdown = false;

  for (let i = 1; i < n; i++) {
    if (equity[i] >= peak) {
      if (curRec > maxRecDays) maxRecDays = curRec;
      peak = equity[i];
      peakIdx = i;
      curRec = 0;
    } else {
      curRec = i - peakIdx;
      const dd = (equity[i] / peak - 1) * 100;
      if (dd < mdd) mdd = dd;
    }
  }
  if (curRec > 0) {
    openDrawdown = true;
    if (curRec > maxRecDays) maxRecDays = curRec;
  }

  return {
    mddPct: Number(mdd.toFixed(2)),
    maxRecoveryDays: maxRecDays,
    openDrawdown,
    hitRatePct: totalPreds > 0 ? Number(((hits / totalPreds) * 100).toFixed(2)) : 0,
    annualSwitches: Number((switches / years).toFixed(1)),
    totalSwitches: switches,
    qqqExposurePct: totalPreds > 0 ? Number(((qqqDays / totalPreds) * 100).toFixed(1)) : 0,
    cagrPct: Number(cagrPct.toFixed(2)),
    totalReturnPct: Number(totalReturnPct.toFixed(1)),
    finalValueKRW: Math.round(endVal),
  };
}

function computeRolling(equity, winYears) {
  const win = winYears * 252;
  if (equity.length <= win + 21) return null;
  const step = CONFIG.rolling.slide_step_trading_days; // 21
  const mdds = [];
  const recs = [];
  const cagrs = [];
  const finals = [];

  for (let s = 0; s + win < equity.length; s += step) {
    const startVal = equity[s];
    const endVal = equity[s + win];
    let peak = startVal;
    let peakIdx = s;
    let mdd = 0;
    let maxRec = 0;
    let curRec = 0;
    for (let i = s + 1; i <= s + win; i++) {
      if (equity[i] >= peak) {
        if (curRec > maxRec) maxRec = curRec;
        peak = equity[i];
        peakIdx = i;
        curRec = 0;
      } else {
        curRec = i - peakIdx;
        const dd = (equity[i] / peak - 1) * 100;
        if (dd < mdd) mdd = dd;
      }
    }
    if (curRec > maxRec) maxRec = curRec; // includes open drawdown

    const finalVal = (endVal / startVal) * INIT_CAP;
    const cagr = (Math.pow(endVal / startVal, 1 / winYears) - 1) * 100;
    mdds.push(mdd);
    recs.push(maxRec);
    cagrs.push(cagr);
    finals.push(finalVal);
  }

  const quantile = (arr, q) => {
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  };

  return {
    windows: mdds.length,
    winYears,
    mddMedianPct: Number(quantile(mdds, 0.5).toFixed(2)),
    mddP10Pct: Number(quantile(mdds, 0.1).toFixed(2)), // worse 10%
    maxRecoveryMedianDays: Math.round(quantile(recs, 0.5)),
    maxRecoveryP10Days: Math.round(quantile(recs, 0.9)), // worse 10% (longer)
    cagrMedianPct: Number(quantile(cagrs, 0.5).toFixed(2)),
    cagrP10Pct: Number(quantile(cagrs, 0.1).toFixed(2)),
    finalMedianKRW: Math.round(quantile(finals, 0.5)),
    finalP10KRW: Math.round(quantile(finals, 0.1)),
  };
}

function computeCrisisStats(fullEquity, fullDates, splitDate) {
  return CONFIG.crisis_periods.map((c) => {
    const sIdx = fullDates.findIndex((d) => d >= c.start_date);
    let eIdx = -1;
    for (let i = fullDates.length - 1; i >= 0; i--) {
      if (fullDates[i] <= c.end_date) {
        eIdx = i;
        break;
      }
    }
    if (sIdx === -1 || eIdx <= sIdx) {
      return {
        id: c.id,
        year: c.year,
        name: c.name,
        phase: 'n/a',
        mddPct: 0,
        maxRecoveryDays: 0,
        periodReturnPct: 0,
      };
    }
    let peak = fullEquity[sIdx];
    let peakIdx = sIdx;
    let mdd = 0;
    let maxRec = 0;
    let curRec = 0;
    for (let i = sIdx + 1; i <= eIdx; i++) {
      if (fullEquity[i] >= peak) {
        if (curRec > maxRec) maxRec = curRec;
        peak = fullEquity[i];
        peakIdx = i;
        curRec = 0;
      } else {
        curRec = i - peakIdx;
        const dd = (fullEquity[i] / peak - 1) * 100;
        if (dd < mdd) mdd = dd;
      }
    }
    if (curRec > maxRec) maxRec = curRec;

    const phase =
      c.end_date < splitDate ? 'train' : c.start_date >= splitDate ? 'test' : 'mixed';
    return {
      id: c.id,
      year: c.year,
      name: c.name,
      phase,
      mddPct: Number(mdd.toFixed(2)),
      maxRecoveryDays: maxRec,
      periodReturnPct: Number(((fullEquity[eIdx] / fullEquity[sIdx] - 1) * 100).toFixed(1)),
    };
  });
}

function sampleSeries(eqDates, eqByModel, extraKeepDate) {
  const n = eqDates.length;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const isLast = i === n - 1;
    const isSplit = extraKeepDate && eqDates[i] === extraKeepDate;
    if (i % 5 === 0 || isLast || isSplit) {
      const row = { date: eqDates[i] };
      for (const [k, arr] of Object.entries(eqByModel)) {
        row[k] = Math.round(arr[i]);
      }
      rows.push(row);
    }
  }
  return rows;
}

const MODELS_META = [
  { id: 'rf_deep', label: '머신러닝 AI', subtitle: '랜덤포레스트 (depth 10)', color: '#f43f5e', role: 'ai' },
  { id: 'rf_reg', label: '규제 머신러닝 AI', subtitle: '얕은 랜덤포레스트 (depth 4)', color: '#fb923c', role: 'ai_reg' },
  { id: 'mlp', label: '딥러닝 AI', subtitle: '신경망 MLP (17→24→12→1)', color: '#a855f7', role: 'ai' },
  { id: 'ma200', label: '단순 1줄 규칙', subtitle: '200일 이동평균선 추세', color: '#38bdf8', role: 'rule' },
  { id: 'buy_hold', label: '그냥 존버', subtitle: '나스닥100 거치 (예측 0회)', color: '#10b981', role: 'benchmark' },
];

function evaluateMode(modeId, label, splitDate, isWalkForward, features, labels, ma200) {
  const t0 = Date.now();
  const endSigIdx = N - 3;
  const splitIdx = dates.findIndex((d) => d >= splitDate);

  // Build full signals array for each model
  const sigs = {
    rf_deep: new Int8Array(N),
    rf_reg: new Int8Array(N),
    mlp: new Int8Array(N),
    ma200: new Int8Array(N),
    buy_hold: new Int8Array(N),
  };

  for (let t = WARMUP; t <= endSigIdx; t++) {
    sigs.ma200[t] = qClose[t] > ma200[t] ? 1 : 0;
    sigs.buy_hold[t] = 1;
  }

  let simStartSig = WARMUP;
  let actualSplitDate = splitDate;

  if (!isWalkForward) {
    // Strictly causal train/test split: label y[t] uses open[t+2], so train <= splitIdx - 3
    const trainEnd = splitIdx - 3;
    const trainIdxs = [];
    for (let t = WARMUP; t <= trainEnd; t++) trainIdxs.push(t);
    const scaler = fitScaler(features, trainIdxs);
    const Xscaled = transformMatrix(features, N, scaler);

    const seedBase = Number(splitDate.slice(0, 4)) * 100;
    const rfDeep = trainRandomForest(Xscaled, labels, trainIdxs, { numTrees: 40, maxDepth: 10, minLeaf: 5, mtry: 4 }, createRng(seedBase + 1));
    const rfReg = trainRandomForest(Xscaled, labels, trainIdxs, { numTrees: 40, maxDepth: 4, minLeaf: 30, mtry: 4 }, createRng(seedBase + 2));

    const pDeep = predictForestProbs(rfDeep, Xscaled, WARMUP, endSigIdx);
    const pReg = predictForestProbs(rfReg, Xscaled, WARMUP, endSigIdx);
    const pMlp = trainAndPredictMLP(Xscaled, labels, trainIdxs, WARMUP, endSigIdx, createRng(seedBase + 3));

    for (let t = WARMUP; t <= endSigIdx; t++) {
      sigs.rf_deep[t] = pDeep[t] > 0.5 ? 1 : 0;
      sigs.rf_reg[t] = pReg[t] > 0.5 ? 1 : 0;
      sigs.mlp[t] = pMlp[t] > 0.5 ? 1 : 0;
    }
    actualSplitDate = dates[splitIdx];
  } else {
    // Walk-Forward: every Jan from 2010 to 2026, retrain strictly on prior 10 years (~2520 days)
    const wfStartIdx = dates.findIndex((d) => d >= '2010-01-01');
    simStartSig = wfStartIdx;
    actualSplitDate = dates[wfStartIdx];
    const startYear = 2010;
    const endYear = Number(dates[endSigIdx].slice(0, 4));
    const lookback = 252 * 10;

    for (let yr = startYear; yr <= endYear; yr++) {
      const yStart = dates.findIndex((d) => d >= `${yr}-01-01`);
      if (yStart === -1 || yStart > endSigIdx) continue;
      let yEnd = endSigIdx;
      for (let i = yStart; i <= endSigIdx; i++) {
        if (Number(dates[i].slice(0, 4)) > yr) {
          yEnd = i - 1;
          break;
        }
      }
      const trEnd = yStart - 3;
      const trStart = Math.max(WARMUP, trEnd - lookback);
      const trainIdxs = [];
      for (let t = trStart; t <= trEnd; t++) trainIdxs.push(t);
      const scaler = fitScaler(features, trainIdxs);
      const Xscaled = transformMatrix(features, N, scaler);

      const rfDeep = trainRandomForest(Xscaled, labels, trainIdxs, { numTrees: 30, maxDepth: 10, minLeaf: 5, mtry: 4 }, createRng(yr * 10 + 1));
      const rfReg = trainRandomForest(Xscaled, labels, trainIdxs, { numTrees: 30, maxDepth: 4, minLeaf: 30, mtry: 4 }, createRng(yr * 10 + 2));

      const pDeep = predictForestProbs(rfDeep, Xscaled, yStart, yEnd);
      const pReg = predictForestProbs(rfReg, Xscaled, yStart, yEnd);
      const pMlp = trainAndPredictMLP(Xscaled, labels, trainIdxs, yStart, yEnd, createRng(yr * 10 + 3));

      for (let t = yStart; t <= yEnd; t++) {
        sigs.rf_deep[t] = pDeep[t] > 0.5 ? 1 : 0;
        sigs.rf_reg[t] = pReg[t] > 0.5 ? 1 : 0;
        sigs.mlp[t] = pMlp[t] > 0.5 ? 1 : 0;
      }
    }
  }

  const outByCost = {};
  for (const costFlag of [true, false]) {
    const costKey = costFlag ? 'withCost' : 'noCost';
    const modelStats = {};
    const fullEqMap = {};
    const testEqMap = {};
    let fullDatesRef = null;
    let testDatesRef = null;

    for (const meta of MODELS_META) {
      const mId = meta.id;
      const fullSim = simulateRange(sigs[mId], simStartSig, endSigIdx, labels, { withCost: costFlag });
      fullDatesRef = fullSim.eqDates;
      fullEqMap[mId] = fullSim.equity;

      let trainMetrics = null;
      let testMetrics = null;
      let testSim = null;

      if (!isWalkForward) {
        const trainSim = simulateRange(sigs[mId], WARMUP, splitIdx - 1, labels, { withCost: costFlag });
        testSim = simulateRange(sigs[mId], splitIdx, endSigIdx, labels, { withCost: costFlag });
        trainMetrics = computeRiskMetrics(trainSim.equity, trainSim.switches, trainSim.hits, trainSim.totalPreds, trainSim.qqqDays);
        testMetrics = computeRiskMetrics(testSim.equity, testSim.switches, testSim.hits, testSim.totalPreds, testSim.qqqDays);
      } else {
        testSim = fullSim;
        testMetrics = computeRiskMetrics(fullSim.equity, fullSim.switches, fullSim.hits, fullSim.totalPreds, fullSim.qqqDays);
      }

      testDatesRef = testSim.eqDates;
      testEqMap[mId] = testSim.equity;

      const fullMetrics = computeRiskMetrics(fullSim.equity, fullSim.switches, fullSim.hits, fullSim.totalPreds, fullSim.qqqDays);
      const rolling3Y = computeRolling(testSim.equity, 3);
      const rolling5Y = computeRolling(testSim.equity, 5);
      const crises = computeCrisisStats(fullSim.equity, fullSim.eqDates, actualSplitDate);

      modelStats[mId] = {
        full: fullMetrics,
        train: trainMetrics,
        test: testMetrics,
        rolling3Y,
        rolling5Y,
        crises,
      };
    }

    outByCost[costKey] = {
      models: modelStats,
      fullSeries: sampleSeries(fullDatesRef, fullEqMap, actualSplitDate),
      testSeries: sampleSeries(testDatesRef, testEqMap, null),
    };
  }

  // Attach costDragKRW (noCost - withCost) on withCost test/full
  for (const meta of MODELS_META) {
    const mId = meta.id;
    const wc = outByCost.withCost.models[mId];
    const nc = outByCost.noCost.models[mId];
    wc.test.costDragKRW = nc.test.finalValueKRW - wc.test.finalValueKRW;
    wc.full.costDragKRW = nc.full.finalValueKRW - wc.full.finalValueKRW;
    nc.test.costDragKRW = 0;
    nc.full.costDragKRW = 0;
  }

  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`[Done] ${modeId} (${label}) in ${elapsed}s`);

  return {
    id: modeId,
    label,
    isWalkForward,
    trainStartDate: isWalkForward ? null : dates[WARMUP],
    trainEndDate: isWalkForward ? null : dates[splitIdx - 1],
    splitDate: actualSplitDate,
    testStartDate: isWalkForward ? dates[simStartSig] : dates[splitIdx],
    testEndDate: dates[endSigIdx + 2],
    ...outByCost,
  };
}

function main() {
  console.log('=== AI Stock Prediction Backtest (next_open, KRW, 15% div tax, real costs) ===');
  console.log(`Data: ${dates[0]} ~ ${dates[N - 1]} (${N} days), warmup=${WARMUP}, features=${NUM_FEATURES}`);
  const tStart = Date.now();
  const { features, labels, ma200 } = buildFeaturesAndLabels();

  const modes = [
    evaluateMode('split_2012', '2012 분할 (실전 15년)', '2012-01-01', false, features, labels, ma200),
    evaluateMode('split_2015', '2015 분할 (실전 12년)', '2015-01-01', false, features, labels, ma200),
    evaluateMode('split_2018', '2018 분할 (기본 · 실전 9년)', '2018-01-01', false, features, labels, ma200),
    evaluateMode('split_2021', '2021 분할 (실전 6년)', '2021-01-01', false, features, labels, ma200),
    evaluateMode('walk_forward', '매년 재학습 (2010~2026)', '2010-01-01', true, features, labels, ma200),
  ];

  const report = {
    generatedAt: new Date().toISOString(),
    configSnapshot: {
      fillPrice: CONFIG.execution.fill_price,
      signalLagDays: CONFIG.execution.signal_lag_days,
      currency: CONFIG.account_and_costs.currency,
      initialCapitalKRW: INIT_CAP,
      usDividendTaxRate: US_DIV_TAX,
      commissionOneWayPct: CONFIG.account_and_costs.commission_one_way_pct,
      slippageNormalPct: CONFIG.account_and_costs.slippage_normal_one_way_pct,
      slippageStressPct: CONFIG.account_and_costs.slippage_stress_one_way_pct,
      stressVixThreshold: VIX_STRESS,
      terQqqAnnualPct: CONFIG.account_and_costs.ter_annual_pct.qqq,
      terCdAnnualPct: CONFIG.account_and_costs.ter_annual_pct.cd,
      dataStartDate: dates[WARMUP],
      dataEndDate: dates[N - 1],
    },
    featureNames: FEATURE_NAMES,
    modelsMeta: MODELS_META,
    defaultModeId: 'split_2018',
    modes,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(report), 'utf8');
  const sizeKb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`\nSaved ${OUT_PATH} (${sizeKb} KB) in ${((Date.now() - tStart) / 1000).toFixed(2)}s`);

  // Print risk-first summary (Rule 5: MDD & Max Recovery Days FIRST)
  console.log('\n--- Risk-First Summary (withCost, Out-of-Sample Test) ---');
  for (const m of modes) {
    console.log(`\n[${m.label}] (${m.testStartDate} ~ ${m.testEndDate})`);
    console.log('Model        | MDD      | RecDays | TrMDD    | HitRate | Sw/yr | CAGR   | Final(만) | CostDrag(만)');
    for (const meta of MODELS_META) {
      const s = m.withCost.models[meta.id];
      const t = s.test;
      const trMdd = s.train ? `${s.train.mddPct.toFixed(1)}%` : '   -  ';
      console.log(
        `${meta.id.padEnd(12)} | ${(`${t.mddPct.toFixed(1)}%`).padStart(8)} | ${String(t.maxRecoveryDays).padStart(7)} | ${trMdd.padStart(8)} | ${(`${t.hitRatePct.toFixed(1)}%`).padStart(7)} | ${String(t.annualSwitches).padStart(5)} | ${(`${t.cagrPct.toFixed(1)}%`).padStart(6)} | ${String(Math.round(t.finalValueKRW / 10000)).padStart(9)} | ${String(Math.round((t.costDragKRW || 0) / 10000)).padStart(11)}`,
      );
    }
    const bh = m.withCost.models.rf_deep.train;
    if (bh) {
      console.log(`  (Train accuracy check -> rf_deep: ${bh.hitRatePct}% / ${bh.cagrPct}% | rf_reg: ${m.withCost.models.rf_reg.train.hitRatePct}% / ${m.withCost.models.rf_reg.train.cagrPct}% | mlp: ${m.withCost.models.mlp.train.hitRatePct}% / ${m.withCost.models.mlp.train.cagrPct}%)`);
    }
  }
}

main();
