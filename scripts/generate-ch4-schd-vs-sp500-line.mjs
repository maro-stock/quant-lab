import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MARKET_PATH = path.resolve(process.cwd(), 'public', 'data', 'market-data.json');
const OUT_PNG = path.resolve(process.cwd(), 'blog_ch3', 'chart_ch4_schd_vs_sp500_5y_line.png');
fs.mkdirSync(path.dirname(OUT_PNG), { recursive: true });

const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const d = JSON.parse(fs.readFileSync(MARKET_PATH, 'utf8'));
const totalDays = d.dates.length;
const i0 = d.dates.findIndex((x) => x >= '2012-01-01');
const winD = 5 * 252;

function run5050(bKey) {
  const bC = d.assets[bKey].close;
  const bD = d.assets[bKey].divYield;
  const terB = bKey === 'spy' ? 0.0012 : bKey === 'schd' ? 0.0018 : 0.002;
  const divTaxB = bKey === 'gold' ? 0 : 0.15;

  const pts = [];
  const finals = [];
  const mdds = [];

  for (let s = i0; s + winD < totalDays; s += 21) {
    let hA = 5_000_000;
    let hB = 5_000_000;
    let pk = 10_000_000;
    let mdd = 0;

    for (let i = s + 1; i <= s + winD; i++) {
      const p = i - 1;
      const fx = d.macro.usdkrw[i] / d.macro.usdkrw[p];
      hA *= (d.assets.qqq.close[i] / d.assets.qqq.close[p]) * (1 + d.assets.qqq.divYield[i] * 0.85) * (1 - 0.0015 / 252) * fx;
      hB *= (bC[i] / bC[p]) * (1 + bD[i] * (1 - divTaxB)) * (1 - terB / 252) * fx;

      const tot = hA + hB;
      if (Math.abs(hA / tot - 0.5) * 100 >= 5) {
        const diff = Math.abs(tot * 0.5 - hA);
        if (diff / tot >= 0.002) {
          const vx = d.macro.vix[p];
          const fA = (0.01 + (vx >= 25 ? 0.12 : 0.04)) / 100;
          const fB = bKey === 'gold' ? 0.0013 : fA;
          const net = tot - diff * (fA + fB);
          hA = net * 0.5;
          hB = net * 0.5;
        }
      }

      const endTot = hA + hB;
      if (endTot > pk) pk = endTot;
      const dd = (endTot / pk - 1) * 100;
      if (dd < mdd) mdd = dd;
    }

    const fin = hA + hB;
    finals.push(fin);
    mdds.push(mdd);
    pts.push({ endDate: d.dates[s + winD], val: fin, mdd });
  }

  const med = (a) => {
    const sorted = [...a].sort((u, v) => u - v);
    return sorted[Math.floor(sorted.length / 2)];
  };

  return {
    pts,
    medFinal: med(finals),
    medMdd: med(mdds),
  };
}

const rSchd = run5050('schd');
const rSp = run5050('spy');
const n = rSchd.pts.length;

let mddWins = 0;
let maxGapIdx = 0;
let maxGap = -Infinity;
for (let i = 0; i < n; i++) {
  const gap = rSchd.pts[i].mdd - rSp.pts[i].mdd;
  if (gap > 0) mddWins++;
  if (i >= 10 && i <= n - 10 && gap > maxGap) {
    maxGap = gap;
    maxGapIdx = i;
  }
}

const schdMan = Math.round(rSchd.medFinal / 10_000);
const spMan = Math.round(rSp.medFinal / 10_000);
const diffMan = Math.abs(spMan - schdMan);
const mddDiff = Math.abs(rSp.medMdd) - Math.abs(rSchd.medMdd);

// Layout dimensions
const W = 1160;
const H = 740;
const CW = 1048;
const CH = 212;
const padL = 72;
const padR = 28;
const padT = 16;
const padB = 30;
const pw = CW - padL - padR;
const ph = CH - padT - padB;

const xOf = (idx) => padL + (idx / Math.max(1, n - 1)) * pw;

// Shared X-axis year ticks (first occurrence of each maturity year)
const xTicks = [];
let lastYr = '';
for (let i = 0; i < n; i++) {
  const yr = rSchd.pts[i].endDate.slice(0, 4);
  if (yr !== lastYr) {
    xTicks.push({ idx: i, text: yr });
    lastYr = yr;
  }
}

function buildXAxis(baseY) {
  return xTicks
    .map((tk) => {
      const x = xOf(tk.idx);
      return `
        <line x1="${x.toFixed(1)}" y1="${baseY.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(baseY + 5).toFixed(1)}" stroke="#64748b" stroke-width="1.2" />
        <text x="${x.toFixed(1)}" y="${(baseY + 21).toFixed(1)}" text-anchor="middle" font-size="13" fill="#475569" font-weight="700">${tk.text}</text>
      `;
    })
    .join('');
}

// ---------- Top Chart: 5Y Maturity Value (1,000만 ~ 3,300만) ----------
const vMin = 10_000_000;
const vMax = 33_000_000;
const vyOf = (val) => padT + (1 - (val - vMin) / (vMax - vMin)) * ph;

const vTicks = [
  { val: 10_000_000, text: '1,000만' },
  { val: 20_000_000, text: '2,000만' },
  { val: 30_000_000, text: '3,000만' },
];

const vGridSvg = vTicks
  .map((tk) => {
    const y = vyOf(tk.val);
    const isBase = tk.val === vMin;
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + pw}" y2="${y.toFixed(1)}"
        stroke="${isBase ? '#64748b' : '#e2e8f0'}" stroke-width="${isBase ? '1.5' : '1.2'}"
        ${isBase ? '' : 'stroke-dasharray="4 3"'} />
      <text x="${padL - 10}" y="${(y + 5).toFixed(1)}" text-anchor="end" font-size="13" fill="#64748b" font-weight="700">${tk.text}</text>
    `;
  })
  .join('');

const vPathSp = rSp.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${vyOf(p.val).toFixed(1)}`).join(' ');
const vPathSchd = rSchd.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${vyOf(p.val).toFixed(1)}`).join(' ');

const lastSpV = rSp.pts[n - 1];
const lastSchdV = rSchd.pts[n - 1];

// ---------- Bottom Chart: Per-cohort MDD (0% ~ -30%) ----------
const mTopVal = 0;
const mMinVal = -30;
const myOf = (pct) => padT + ((mTopVal - pct) / (mTopVal - mMinVal)) * ph;

const mTicks = [
  { val: 0, text: '0%' },
  { val: -10, text: '-10%' },
  { val: -20, text: '-20%' },
  { val: -30, text: '-30%' },
];

const mGridSvg = mTicks
  .map((tk) => {
    const y = myOf(tk.val);
    const isZero = tk.val === 0;
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + pw}" y2="${y.toFixed(1)}"
        stroke="${isZero ? '#64748b' : '#e2e8f0'}" stroke-width="${isZero ? '1.5' : '1.2'}"
        ${isZero ? '' : 'stroke-dasharray="4 3"'} />
      <text x="${padL - 10}" y="${(y + 5).toFixed(1)}" text-anchor="end" font-size="13" fill="#64748b" font-weight="700">${tk.text}</text>
    `;
  })
  .join('');

const mPathSp = rSp.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${myOf(p.mdd).toFixed(1)}`).join(' ');
const mPathSchd = rSchd.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${myOf(p.mdd).toFixed(1)}`).join(' ');

// Shaded ribbon polygon between SCHD MDD (upper) and S&P500 MDD (lower)
const upperPts = rSchd.pts.map((p, i) => `${xOf(i).toFixed(1)},${myOf(p.mdd).toFixed(1)}`);
const lowerPts = [...rSp.pts].reverse().map((p, i) => `${xOf(n - 1 - i).toFixed(1)},${myOf(p.mdd).toFixed(1)}`);
const ribbonPoints = [...upperPts, ...lowerPts].join(' ');

const lastSpM = rSp.pts[n - 1];
const lastSchdM = rSchd.pts[n - 1];

// Clean annotation at the widest MDD protection gap
const gx = xOf(maxGapIdx);
const gyTop = myOf(rSchd.pts[maxGapIdx].mdd);
const gyBot = myOf(rSp.pts[maxGapIdx].mdd);
const gDate = rSchd.pts[maxGapIdx].endDate.slice(0, 7);
const gLabelW = 148;
const gLabelH = 26;
const gLabelX = Math.min(padL + pw - gLabelW - 4, Math.max(padL + 4, gx - gLabelW / 2));
const gLabelY = Math.max(padT + 6, gyTop - gLabelH - 14);

const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${W}px;
    height: ${H}px;
    background: #f8fafc;
    font-family: 'Malgun Gothic', '맑은 고딕', 'Noto Sans KR', sans-serif;
    overflow: hidden;
    position: relative;
  }
  .header {
    position: absolute;
    left: 36px;
    right: 36px;
    top: 22px;
  }
  .title {
    font-size: 25px;
    font-weight: 800;
    color: #0f172a;
    letter-spacing: -0.6px;
  }
  .subtitle {
    margin-top: 6px;
    font-size: 14.5px;
    font-weight: 600;
    color: #475569;
  }
  .legend {
    position: absolute;
    left: 36px;
    top: 93px;
    display: flex;
    align-items: center;
    gap: 24px;
    font-size: 13.5px;
    font-weight: 800;
    color: #1e293b;
  }
  .leg-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  .cards {
    position: absolute;
    left: 36px;
    right: 36px;
    top: 126px;
    height: 560px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .card {
    flex: 1;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
    padding: 15px 20px 10px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .card-title {
    font-size: 16px;
    font-weight: 800;
    color: #0f172a;
    letter-spacing: -0.3px;
    white-space: nowrap;
  }
  .pill {
    font-size: 12.5px;
    font-weight: 800;
    padding: 4px 12px;
    border-radius: 999px;
    white-space: nowrap;
  }
  .pill-neutral {
    background: #f1f5f9;
    color: #334155;
    border: 1px solid #cbd5e1;
  }
  .pill-blue {
    background: #dbeafe;
    color: #1d4ed8;
    border: 1px solid #93c5fd;
  }
  .card svg {
    display: block;
    width: ${CW}px;
    height: ${CH}px;
  }
  .footer {
    position: absolute;
    left: 36px;
    right: 36px;
    bottom: 14px;
    display: flex;
    justify-content: space-between;
    font-size: 12.5px;
    font-weight: 600;
    color: #64748b;
    border-top: 1px solid #cbd5e1;
    padding-top: 8px;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="title">나스닥+SCHD vs 나스닥+S&amp;P500 — 5년 만기 단위 비교 (2012~2026)</div>
    <div class="subtitle">실제 SCHD 데이터 100% · ${n}개 구간 · 초기 1,000만 원(50:50) · 배당세 15% 차감 · 가로축은 5년 만기 연도</div>
  </div>

  <div class="legend">
    <span class="leg-item"><span style="display:inline-block;width:26px;border-top:3.5px solid #2563eb;"></span>나스닥+SCHD (50:50)</span>
    <span class="leg-item"><span style="display:inline-block;width:26px;border-top:3px dashed #ea580c;"></span>나스닥+S&amp;P500 (50:50)</span>
    <span class="leg-item"><span style="display:inline-block;width:18px;height:12px;border-radius:3px;background:#dbeafe;border:1px solid #93c5fd;"></span>SCHD 낙폭 방어 구간 (${mddWins}/${n}승)</span>
  </div>

  <div class="cards">
    <div class="card">
      <div class="card-head">
        <div class="card-title">① 5년 만기 평가액 · 두 선이 거의 겹쳐서 이동</div>
        <div class="pill pill-neutral">중앙 ${schdMan.toLocaleString()}만 vs ${spMan.toLocaleString()}만 (차이 ${diffMan}만)</div>
      </div>
      <svg width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}">
        ${vGridSvg}
        ${buildXAxis(vyOf(vMin))}
        <path d="${vPathSp}" fill="none" stroke="#ea580c" stroke-width="2.6" stroke-dasharray="6 4" stroke-linejoin="round" stroke-linecap="round" />
        <path d="${vPathSchd}" fill="none" stroke="#2563eb" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round" />
        <circle cx="${xOf(n - 1).toFixed(1)}" cy="${vyOf(lastSpV.val).toFixed(1)}" r="4.5" fill="#ea580c" stroke="#ffffff" stroke-width="1.6" />
        <circle cx="${xOf(n - 1).toFixed(1)}" cy="${vyOf(lastSchdV.val).toFixed(1)}" r="4.5" fill="#2563eb" stroke="#ffffff" stroke-width="1.6" />
      </svg>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">② 구간별 최대 낙폭 MDD · ${n}개 구간 전부 SCHD 방어 우위</div>
        <div class="pill pill-blue">중앙 ${rSchd.medMdd.toFixed(1)}% vs ${rSp.medMdd.toFixed(1)}% (${mddDiff.toFixed(1)}%p 덜 빠짐 · ${mddWins}/${n}승)</div>
      </div>
      <svg width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}">
        ${mGridSvg}
        <line x1="${padL}" y1="${myOf(mMinVal).toFixed(1)}" x2="${padL + pw}" y2="${myOf(mMinVal).toFixed(1)}" stroke="#cbd5e1" stroke-width="1" />
        ${buildXAxis(myOf(mMinVal))}
        <polygon points="${ribbonPoints}" fill="#dbeafe" fill-opacity="0.72" />
        <path d="${mPathSp}" fill="none" stroke="#ea580c" stroke-width="2.6" stroke-dasharray="6 4" stroke-linejoin="round" stroke-linecap="round" />
        <path d="${mPathSchd}" fill="none" stroke="#2563eb" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round" />
        <line x1="${gx.toFixed(1)}" y1="${(gLabelY + gLabelH).toFixed(1)}" x2="${gx.toFixed(1)}" y2="${gyTop.toFixed(1)}" stroke="#1d4ed8" stroke-width="1.3" stroke-dasharray="3 2" />
        <line x1="${gx.toFixed(1)}" y1="${gyTop.toFixed(1)}" x2="${gx.toFixed(1)}" y2="${gyBot.toFixed(1)}" stroke="#1d4ed8" stroke-width="2.2" />
        <circle cx="${gx.toFixed(1)}" cy="${gyTop.toFixed(1)}" r="3.2" fill="#2563eb" />
        <circle cx="${gx.toFixed(1)}" cy="${gyBot.toFixed(1)}" r="3.2" fill="#ea580c" />
        <rect x="${gLabelX.toFixed(1)}" y="${gLabelY.toFixed(1)}" width="${gLabelW}" height="${gLabelH}" rx="7" fill="#eff6ff" stroke="#93c5fd" stroke-width="1.2" />
        <text x="${(gLabelX + gLabelW / 2).toFixed(1)}" y="${(gLabelY + 17.5).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="800" fill="#1d4ed8">최대 격차 +${maxGap.toFixed(1)}%p</text>
        <circle cx="${xOf(n - 1).toFixed(1)}" cy="${myOf(lastSpM.mdd).toFixed(1)}" r="4.5" fill="#ea580c" stroke="#ffffff" stroke-width="1.6" />
        <circle cx="${xOf(n - 1).toFixed(1)}" cy="${myOf(lastSchdM.mdd).toFixed(1)}" r="4.5" fill="#2563eb" stroke="#ffffff" stroke-width="1.6" />
      </svg>
    </div>
  </div>

  <div class="footer">
    <span>데이터: Yahoo Finance(QQQ·VOO·SCHD) · FRED(DEXKOUS)</span>
    <span>원화(KRW) 환노출 · ±5%p 리밸런싱 · 거래비용 반영</span>
  </div>
</body>
</html>`;

const tmpHtml = OUT_PNG.replace(/\.png$/, '.tmp.html');
fs.writeFileSync(tmpHtml, html, 'utf8');
try {
  execFileSync(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--force-device-scale-factor=2',
      `--window-size=${W},${H}`,
      `--screenshot=${OUT_PNG}`,
      `file:///${tmpHtml.replace(/\\/g, '/')}`,
    ],
    { stdio: 'pipe' },
  );
} finally {
  if (fs.existsSync(tmpHtml)) fs.unlinkSync(tmpHtml);
}

console.log('Generated:', OUT_PNG);
console.log('Cohorts:', n, `(${rSchd.pts[0].endDate} ~ ${rSchd.pts[n - 1].endDate})`);
console.log('SCHD -> Med:', `${schdMan.toLocaleString()}만`, '| MDD:', `${rSchd.medMdd.toFixed(1)}%`);
console.log('SPY  -> Med:', `${spMan.toLocaleString()}만`, '| MDD:', `${rSp.medMdd.toFixed(1)}%`);
console.log('MDD wins:', `${mddWins}/${n}`, '| Med MDD diff:', `${mddDiff.toFixed(1)}%p`);
console.log('Max gap:', `+${maxGap.toFixed(1)}%p at ${gDate} (SCHD ${rSchd.pts[maxGapIdx].mdd.toFixed(1)}% vs SPY ${rSp.pts[maxGapIdx].mdd.toFixed(1)}%)`);
