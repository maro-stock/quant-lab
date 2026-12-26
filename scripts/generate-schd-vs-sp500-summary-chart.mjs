import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MARKET_PATH = path.resolve(process.cwd(), 'public', 'data', 'market-data.json');
const OUT_PNG = path.resolve(process.cwd(), 'blog_ch3', 'chart_ch4_schd_vs_sp500_summary.png');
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

    finals.push(hA + hB);
    mdds.push(mdd);
  }

  const med = (a) => {
    const sorted = [...a].sort((u, v) => u - v);
    return sorted[Math.floor(sorted.length / 2)];
  };

  return {
    cohorts: finals.length,
    medFinal: med(finals),
    medMdd: med(mdds),
  };
}

const rSchd = run5050('schd');
const rSp = run5050('spy');

const schdMan = Math.round(rSchd.medFinal / 10_000);
const spMan = Math.round(rSp.medFinal / 10_000);
const diffMan = Math.abs(spMan - schdMan);
const mddDiff = Math.abs(rSp.medMdd) - Math.abs(rSchd.medMdd);

const fmtMan = (v) => `${v.toLocaleString()}만 원`;
const fmtMdd = (v) => `${v.toFixed(1)}%`;
const fmtDiff = `${mddDiff.toFixed(1)}%p`;

// SVG helper for rounded-top bar
function roundedTopBar(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
}

// SVG helper for rounded-bottom bar (hanging down from y)
function roundedBottomBar(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y} L${x + w},${y} L${x + w},${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} L${x + rr},${y + h} Q${x},${y + h} ${x},${y + h - rr} Z`;
}

// Left chart (Valuation: 0 to 2,600만)
const CW = 472;
const CH = 344;
const lPadL = 62;
const lPadR = 22;
const lPadT = 44;
const lPadB = 62;
const lPw = CW - lPadL - lPadR;
const lPh = CH - lPadT - lPadB;
const lMax = 26_000_000;
const lyOf = (val) => lPadT + (1 - val / lMax) * lPh;

const lTicks = [
  { val: 0, text: '0' },
  { val: 10_000_000, text: '1,000만' },
  { val: 20_000_000, text: '2,000만' },
];

const lGridSvg = lTicks
  .map((tk) => {
    const y = lyOf(tk.val);
    const isBase = tk.val === 0;
    return `
      <line x1="${lPadL}" y1="${y.toFixed(1)}" x2="${lPadL + lPw}" y2="${y.toFixed(1)}"
        stroke="${isBase ? '#64748b' : '#e2e8f0'}" stroke-width="${isBase ? '1.6' : '1.2'}"
        ${isBase ? '' : 'stroke-dasharray="4 3"'} />
      <text x="${lPadL - 10}" y="${(y + 5).toFixed(1)}" text-anchor="end" font-size="13" fill="#64748b" font-weight="700">${tk.text}</text>
    `;
  })
  .join('');

const lBw = 104;
const lCx1 = lPadL + 104;
const lCx2 = lPadL + 284;
const lY1 = lyOf(rSchd.medFinal);
const lY2 = lyOf(rSp.medFinal);
const lBase = lyOf(0);

const lBarsSvg = `
  <path d="${roundedTopBar(lCx1 - lBw / 2, lY1, lBw, lBase - lY1, 9)}" fill="#2563eb" />
  <text x="${lCx1}" y="${(lY1 - 12).toFixed(1)}" text-anchor="middle" font-size="19" font-weight="800" fill="#1d4ed8">${fmtMan(schdMan)}</text>
  <text x="${lCx1}" y="${(lBase + 27).toFixed(1)}" text-anchor="middle" font-size="15.5" font-weight="800" fill="#0f172a">나스닥+SCHD</text>
  <text x="${lCx1}" y="${(lBase + 46).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#64748b">50 : 50</text>

  <path d="${roundedTopBar(lCx2 - lBw / 2, lY2, lBw, lBase - lY2, 9)}" fill="#ea580c" />
  <text x="${lCx2}" y="${(lY2 - 12).toFixed(1)}" text-anchor="middle" font-size="19" font-weight="800" fill="#c2410c">${fmtMan(spMan)}</text>
  <text x="${lCx2}" y="${(lBase + 27).toFixed(1)}" text-anchor="middle" font-size="15.5" font-weight="800" fill="#0f172a">나스닥+S&amp;P500</text>
  <text x="${lCx2}" y="${(lBase + 46).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#64748b">50 : 50</text>
`;

// Right chart (MDD: 0% down to -30%)
const rPadL = 50;
const rPadR = 122;
const rPadT = 26;
const rPadB = 62;
const rPw = CW - rPadL - rPadR;
const rPh = CH - rPadT - rPadB;
const rMin = -30;
const ryOf = (pct) => rPadT + (pct / rMin) * rPh;

const rTicks = [
  { val: 0, text: '0%' },
  { val: -10, text: '-10%' },
  { val: -20, text: '-20%' },
  { val: -30, text: '-30%' },
];

const rGridSvg = rTicks
  .map((tk) => {
    const y = ryOf(tk.val);
    const isBase = tk.val === 0;
    return `
      <line x1="${rPadL}" y1="${y.toFixed(1)}" x2="${rPadL + rPw}" y2="${y.toFixed(1)}"
        stroke="${isBase ? '#64748b' : '#e2e8f0'}" stroke-width="${isBase ? '1.6' : '1.2'}"
        ${isBase ? '' : 'stroke-dasharray="4 3"'} />
      <text x="${rPadL - 10}" y="${(y + 5).toFixed(1)}" text-anchor="end" font-size="13" fill="#64748b" font-weight="700">${tk.text}</text>
    `;
  })
  .join('');

const rBw = 94;
const rCx1 = rPadL + 74;
const rCx2 = rPadL + 224;
const rTop = ryOf(0);
const rBot1 = ryOf(rSchd.medMdd);
const rBot2 = ryOf(rSp.medMdd);
const rFloor = ryOf(-30);

const bracketX = rCx2 + rBw / 2 + 16;
const midGapY = (rBot1 + rBot2) / 2;
const guideEnd = bracketX;

const rBarsSvg = `
  <!-- Shaded difference band behind callout -->
  <rect x="${rCx2 + rBw / 2}" y="${rBot1.toFixed(1)}" width="${(bracketX - (rCx2 + rBw / 2)).toFixed(1)}" height="${(rBot2 - rBot1).toFixed(1)}" fill="#dbeafe" fill-opacity="0.7" />

  <!-- Subtle dashed guide lines at -19.5% and -23.5% -->
  <line x1="${(rCx1 + rBw / 2).toFixed(1)}" y1="${rBot1.toFixed(1)}" x2="${guideEnd.toFixed(1)}" y2="${rBot1.toFixed(1)}" stroke="#2563eb" stroke-width="1.6" stroke-dasharray="5 4" />
  <line x1="${(rCx2 + rBw / 2).toFixed(1)}" y1="${rBot2.toFixed(1)}" x2="${guideEnd.toFixed(1)}" y2="${rBot2.toFixed(1)}" stroke="#ea580c" stroke-width="1.3" stroke-dasharray="4 3" stroke-opacity="0.7" />

  <!-- Bars -->
  <path d="${roundedBottomBar(rCx1 - rBw / 2, rTop, rBw, rBot1 - rTop, 9)}" fill="#2563eb" />
  <text x="${rCx1}" y="${(rBot1 + 26).toFixed(1)}" text-anchor="middle" font-size="19" font-weight="800" fill="#1d4ed8">${fmtMdd(rSchd.medMdd)}</text>
  <text x="${rCx1}" y="${(rFloor + 27).toFixed(1)}" text-anchor="middle" font-size="15.5" font-weight="800" fill="#0f172a">나스닥+SCHD</text>
  <text x="${rCx1}" y="${(rFloor + 46).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#64748b">50 : 50</text>

  <path d="${roundedBottomBar(rCx2 - rBw / 2, rTop, rBw, rBot2 - rTop, 9)}" fill="#ea580c" />
  <text x="${rCx2}" y="${(rBot2 + 26).toFixed(1)}" text-anchor="middle" font-size="19" font-weight="800" fill="#c2410c">${fmtMdd(rSp.medMdd)}</text>
  <text x="${rCx2}" y="${(rFloor + 27).toFixed(1)}" text-anchor="middle" font-size="15.5" font-weight="800" fill="#0f172a">나스닥+S&amp;P500</text>
  <text x="${rCx2}" y="${(rFloor + 46).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#64748b">50 : 50</text>

  <!-- Right-side vertical bracket + callout -->
  <path d="M${(bracketX - 6).toFixed(1)},${rBot1.toFixed(1)} L${bracketX.toFixed(1)},${rBot1.toFixed(1)} L${bracketX.toFixed(1)},${rBot2.toFixed(1)} L${(bracketX - 6).toFixed(1)},${rBot2.toFixed(1)}" fill="none" stroke="#1d4ed8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
  <rect x="${(bracketX + 9).toFixed(1)}" y="${(midGapY - 15).toFixed(1)}" width="102" height="30" rx="8" fill="#eff6ff" stroke="#93c5fd" stroke-width="1.2" />
  <text x="${(bracketX + 60).toFixed(1)}" y="${(midGapY + 5).toFixed(1)}" text-anchor="middle" font-size="13.5" font-weight="800" fill="#1d4ed8">${fmtDiff} 덜 빠짐</text>
`;

const W = 1120;
const H = 600;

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
    top: 24px;
  }
  .title {
    font-size: 27px;
    font-weight: 800;
    color: #0f172a;
    letter-spacing: -0.6px;
  }
  .subtitle {
    margin-top: 6px;
    font-size: 15px;
    font-weight: 600;
    color: #475569;
  }
  .cards {
    position: absolute;
    left: 36px;
    right: 36px;
    top: 108px;
    height: 432px;
    display: flex;
    gap: 24px;
  }
  .card {
    flex: 1;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
    padding: 18px 20px 14px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .card-title {
    font-size: 15.5px;
    font-weight: 800;
    color: #0f172a;
    letter-spacing: -0.3px;
    white-space: nowrap;
  }
  .pill {
    font-size: 12px;
    font-weight: 800;
    padding: 4px 10px;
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
    <div class="title">나스닥+SCHD vs 나스닥+S&amp;P500 (5년 롤링 비교)</div>
    <div class="subtitle">2012~2026년 · ${rSchd.cohorts}개 구간 중앙값 · 초기 1,000만 원(50:50) · 배당세 15% 차감</div>
  </div>

  <div class="cards">
    <div class="card">
      <div class="card-head">
        <div class="card-title">① 5년 중앙 평가액 · 수익은 거의 동일</div>
        <div class="pill pill-neutral">차이 ${diffMan}만 원 (사실상 동일)</div>
      </div>
      <svg width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}">
        ${lGridSvg}
        ${lBarsSvg}
      </svg>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">② 최대 낙폭 MDD · 방어력은 ${fmtDiff} 압승</div>
        <div class="pill pill-blue">SCHD가 ${fmtDiff} 덜 빠짐</div>
      </div>
      <svg width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}">
        ${rGridSvg}
        ${rBarsSvg}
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
console.log('Cohorts:', rSchd.cohorts);
console.log('SCHD 50:50 -> Med:', fmtMan(schdMan), '| MDD:', fmtMdd(rSchd.medMdd));
console.log('S&P  50:50 -> Med:', fmtMan(spMan), '| MDD:', fmtMdd(rSp.medMdd));
console.log('Diff Final:', diffMan + '만 원 | MDD diff:', fmtDiff);
