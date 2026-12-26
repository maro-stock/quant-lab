import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MARKET_PATH = path.resolve(process.cwd(), 'public', 'data', 'market-data.json');
const OUT_PNG = path.resolve(process.cwd(), 'blog_ch3', 'chart_ch3_0_schd_vs_sp500_5y_rolling.png');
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

    const f = hA + hB;
    finals.push(f);
    mdds.push(mdd);
    pts.push({ endDate: d.dates[s + winD], val: f });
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
const rGold = run5050('gold');
const n = rSchd.pts.length;
const mddDiff = Math.abs(rSp.medMdd) - Math.abs(rSchd.medMdd);

const fmtMan = (v) => `${Math.round(v / 10_000).toLocaleString()}만`;

const W = 1240;
const H = 680;
const padL = 104;
const padR = 285;
const padT = 152;
const padB = 82;
const pw = W - padL - padR;
const ph = H - padT - padB;

const allVals = [...rSchd.pts, ...rSp.pts, ...rGold.pts].map((p) => p.val);
const yMin = 10_000_000;
const yMax = Math.ceil((Math.max(...allVals) * 1.08) / 5_000_000) * 5_000_000;

const xOf = (idx) => padL + (idx / Math.max(1, n - 1)) * pw;
const yOf = (val) => padT + (1 - (val - yMin) / (yMax - yMin)) * ph;

const yTicks = [];
for (let v = 10_000_000; v <= yMax; v += 5_000_000) {
  yTicks.push({ val: v, text: `${Math.round(v / 10_000).toLocaleString()}만` });
}

const gridSvg = yTicks
  .map((tk) => {
    const y = yOf(tk.val);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + pw}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1.3" stroke-dasharray="4 3" />
      <text x="${padL - 14}" y="${(y + 6).toFixed(1)}" text-anchor="end" font-size="16" fill="#475569" font-weight="700">${tk.text}</text>
    `;
  })
  .join('');

const xTicks = [];
let lastYr = '';
for (let i = 0; i < n; i++) {
  const yr = rSchd.pts[i].endDate.slice(0, 4);
  if (yr !== lastYr) {
    xTicks.push({ idx: i, text: yr });
    lastYr = yr;
  }
}
const xTickSvg = xTicks
  .map((tk) => {
    const x = xOf(tk.idx);
    return `
      <line x1="${x.toFixed(1)}" y1="${padT + ph}" x2="${x.toFixed(1)}" y2="${padT + ph + 7}" stroke="#64748b" stroke-width="1.3" />
      <text x="${x.toFixed(1)}" y="${padT + ph + 30}" text-anchor="middle" font-size="16" fill="#334155" font-weight="700">${tk.text}</text>
    `;
  })
  .join('');

const series = [
  {
    pts: rGold.pts,
    color: '#ca8a04',
    width: 2.5,
    dash: '4 4',
    endTitle: `중앙 ${fmtMan(rGold.medFinal)}`,
    endSub: `KRX금 · MDD ${rGold.medMdd.toFixed(1)}%`,
  },
  {
    pts: rSp.pts,
    color: '#ea580c',
    width: 2.7,
    dash: '7 5',
    endTitle: `중앙 ${fmtMan(rSp.medFinal)}`,
    endSub: `S&P500 · MDD ${rSp.medMdd.toFixed(1)}%`,
  },
  {
    pts: rSchd.pts,
    color: '#1d4ed8',
    width: 3.8,
    ptsOnly: false,
    endTitle: `중앙 ${fmtMan(rSchd.medFinal)}`,
    endSub: `SCHD · MDD ${rSchd.medMdd.toFixed(1)}% (+${mddDiff.toFixed(1)}%p)`,
  },
];

const pathsSvg = series
  .map((ser) => {
    const dStr = ser.pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.val).toFixed(1)}`)
      .join(' ');
    const last = ser.pts[ser.pts.length - 1];
    return `
      <path d="${dStr}" fill="none" stroke="${ser.color}" stroke-width="${ser.width}" stroke-linejoin="round" stroke-linecap="round" ${
        ser.dash ? `stroke-dasharray="${ser.dash}"` : ''
      } />
      <circle cx="${xOf(n - 1).toFixed(1)}" cy="${yOf(last.val).toFixed(1)}" r="5.5" fill="${ser.color}" stroke="#ffffff" stroke-width="2" />
    `;
  })
  .join('');

// Right-hand end labels with generous vertical spacing (minGap = 62px)
const labels = series.map((ser) => {
  const rawY = yOf(ser.pts[ser.pts.length - 1].val);
  return { color: ser.color, rawY, adjY: rawY, endTitle: ser.endTitle, endSub: ser.endSub };
});
labels.sort((a, b) => a.rawY - b.rawY);
const minGap = 62;
for (let i = 1; i < labels.length; i++) {
  if (labels[i].adjY - labels[i - 1].adjY < minGap) {
    labels[i].adjY = labels[i - 1].adjY + minGap;
  }
}
const bottomLim = padT + ph - 12;
if (labels[labels.length - 1].adjY > bottomLim) {
  const sh = labels[labels.length - 1].adjY - bottomLim;
  for (let i = labels.length - 1; i >= 0; i--) {
    labels[i].adjY -= sh;
    if (i > 0 && labels[i].adjY - labels[i - 1].adjY < minGap) {
      labels[i - 1].adjY = labels[i].adjY - minGap;
    }
  }
}
const endLabelsSvg = labels
  .map((it) => {
    const lx = padL + pw + 16;
    const conn =
      Math.abs(it.adjY - it.rawY) > 6
        ? `<path d="M${padL + pw + 2},${it.rawY.toFixed(1)} L${padL + pw + 11},${it.adjY.toFixed(1)}" stroke="${it.color}" stroke-width="1.3" stroke-opacity="0.65" fill="none" />`
        : '';
    return `
      ${conn}
      <text x="${lx}" y="${(it.adjY - 3).toFixed(1)}" font-size="18.5" font-weight="800" fill="${it.color}">${it.endTitle}</text>
      <text x="${lx}" y="${(it.adjY + 19).toFixed(1)}" font-size="14.5" font-weight="700" fill="#475569">${it.endSub}</text>
    `;
  })
  .join('');

const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${W}px;
    height: ${H}px;
    background: #ffffff;
    font-family: 'Malgun Gothic', '맑은 고딕', 'Noto Sans KR', sans-serif;
    overflow: hidden;
    position: relative;
  }
  .header { position: absolute; left: 44px; right: 44px; top: 28px; }
  .title { font-size: 29px; font-weight: 800; color: #0f172a; letter-spacing: -0.6px; }
  .subtitle { margin-top: 8px; font-size: 16.5px; color: #475569; font-weight: 600; }
  .legend {
    position: absolute;
    left: ${padL}px;
    top: 108px;
    display: flex;
    gap: 28px;
    font-size: 17px;
    font-weight: 800;
    color: #0f172a;
    white-space: nowrap;
  }
  .leg-item { display: inline-flex; align-items: center; gap: 9px; }
  .footer {
    position: absolute;
    left: 44px;
    right: 44px;
    bottom: 16px;
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    color: #64748b;
    border-top: 1px solid #e2e8f0;
    padding-top: 9px;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="title">나스닥100 짝꿍별 5년 평가액 비교 (2012~2026)</div>
    <div class="subtitle">초기 1,000만 원 · 50:50 비중 (현금 없음) · 120개 5년 구간 · 가로축은 만기 연도</div>
  </div>

  <div class="legend">
    <span class="leg-item"><span style="display:inline-block;width:28px;border-top:4px solid #1d4ed8;"></span>나스닥 + SCHD (50:50)</span>
    <span class="leg-item"><span style="display:inline-block;width:28px;border-top:3px dashed #ea580c;"></span>나스닥 + S&amp;P500 (50:50)</span>
    <span class="leg-item"><span style="display:inline-block;width:28px;border-top:3px dotted #ca8a04;"></span>나스닥 + KRX금 (50:50)</span>
  </div>

  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${gridSvg}
    <line x1="${padL}" y1="${padT + ph}" x2="${padL + pw}" y2="${padT + ph}" stroke="#64748b" stroke-width="1.5" />
    ${xTickSvg}
    ${pathsSvg}
    ${endLabelsSvg}
  </svg>

  <div class="footer">
    <span>데이터: Yahoo Finance(QQQ·VOO·SCHD·GLD) · FRED(DEXKOUS)</span>
    <span>원화(KRW) 환노출 · 미국 배당세 15% 차감 · ±5%p 리밸런싱</span>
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
      '--window-size=1240,680',
      `--screenshot=${OUT_PNG}`,
      `file:///${tmpHtml.replace(/\\/g, '/')}`,
    ],
    { stdio: 'pipe' },
  );
} finally {
  if (fs.existsSync(tmpHtml)) fs.unlinkSync(tmpHtml);
}

console.log('Generated:', OUT_PNG);
console.log('SCHD 50:50 -> Med:', fmtMan(rSchd.medFinal), '| MDD:', rSchd.medMdd.toFixed(2)+'%');
console.log('S&P  50:50 -> Med:', fmtMan(rSp.medFinal), '| MDD:', rSp.medMdd.toFixed(2)+'%');
console.log('GOLD 50:50 -> Med:', fmtMan(rGold.medFinal), '| MDD:', rGold.medMdd.toFixed(2)+'%');
console.log('MDD diff (SCHD vs S&P): +' + mddDiff.toFixed(2) + '%p');
