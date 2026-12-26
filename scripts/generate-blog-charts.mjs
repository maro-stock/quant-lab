import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MARKET_PATH = path.resolve(process.cwd(), 'public', 'data', 'market-data.json');
const CH2_DIR = path.resolve(process.cwd(), 'blog_ch2');
const CH3_DIR = path.resolve(process.cwd(), 'blog_ch3');
fs.mkdirSync(CH2_DIR, { recursive: true });
fs.mkdirSync(CH3_DIR, { recursive: true });

// Remove outdated chart files from previous draft
for (const old of ['chart1_pension_cumul_2012_2026.png', 'chart2_isa_3y_rolling.png', 'chart3_pension_20y_rolling.png']) {
  const p = path.join(CH2_DIR, old);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}

const CHROME_PATH = fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const d = JSON.parse(fs.readFileSync(MARKET_PATH, 'utf8'));

function fmtKrwShort(v) {
  if (v >= 100_000_000) {
    const eok = Math.floor(v / 100_000_000);
    const man = Math.round((v % 100_000_000) / 10_000);
    return man > 0 ? `${eok}억 ${man.toLocaleString()}만` : `${eok}억`;
  }
  return `${Math.round(v / 10_000).toLocaleString()}만`;
}

function fmtManExact(v) {
  return `${Math.round(v / 10_000).toLocaleString()}만 원`;
}

function simulateCumulative(startDate, wQ, wS, wG, wC, mode = 'band5', monthlyDca = 0) {
  const i0 = d.dates.findIndex((x) => x >= startDate);
  let hQ = 10_000_000 * wQ;
  let hS = 10_000_000 * wS;
  let hG = 10_000_000 * wG;
  let hC = 10_000_000 * wC;
  let invested = 10_000_000;
  let pk = 10_000_000;
  let unitNav = 1.0;
  let pkNav = 1.0;
  let mdd = 0;
  let prevM = d.dates[i0].slice(5, 7);
  let prevY = d.dates[i0].slice(0, 4);
  const pts = [{ date: d.dates[i0], val: 10_000_000, inv: 10_000_000 }];

  for (let i = i0 + 1; i < d.dates.length; i++) {
    const p = i - 1;
    const fx = d.macro.usdkrw[i] / d.macro.usdkrw[p];
    const vb = hQ + hS + hG + hC;
    hQ *= (d.assets.qqq.close[i] / d.assets.qqq.close[p]) * (1 + d.assets.qqq.divYield[i] * 0.85) * (1 - 0.0015 / 252) * fx;
    hS *= (d.assets.schd.close[i] / d.assets.schd.close[p]) * (1 + d.assets.schd.divYield[i] * 0.85) * (1 - 0.0018 / 252) * fx;
    hG *= (d.assets.gold.close[i] / d.assets.gold.close[p]) * (1 - 0.002 / 252) * fx;
    if (hC > 0) {
      const tc = d.macro.tigerCdClose;
      if (tc && tc[p] && tc[i]) hC *= tc[i] / tc[p];
      else hC *= (1 + d.macro.krCdRate[p] / 100 / 252) * (1 - 0.0004 / 252);
    }

    const curM = d.dates[i].slice(5, 7);
    const curY = d.dates[i].slice(0, 4);
    const isM = curM !== prevM;
    const isY = curY !== prevY;
    prevM = curM;
    prevY = curY;

    const tot = hQ + hS + hG + hC;
    const md =
      Math.max(
        Math.abs(hQ / tot - wQ),
        Math.abs(hS / tot - wS),
        Math.abs(hG / tot - wG),
        Math.abs(hC / tot - wC),
      ) * 100;
    const doReb = mode === 'annual' ? isY : mode === 'band5' ? md >= 5 : false;
    if (doReb) {
      const dQ = Math.abs(tot * wQ - hQ);
      const dS = Math.abs(tot * wS - hS);
      const dG = Math.abs(tot * wG - hG);
      const dC = Math.abs(tot * wC - hC);
      if ((dQ + dS + dG + dC) / 2 / tot >= 0.002) {
        const vx = d.macro.vix[p];
        const fEq = (0.01 + (vx >= 25 ? 0.12 : 0.04)) / 100;
        const fG = (0.01 + 0.12) / 100;
        const fee = (dQ + dS + dC) * fEq + dG * fG;
        const net = tot - fee;
        hQ = net * wQ;
        hS = net * wS;
        hG = net * wG;
        hC = net * wC;
      }
    }

    const va = hQ + hS + hG + hC;
    unitNav *= va / vb;
    if (unitNav > pkNav) pkNav = unitNav;
    const dd = (unitNav / pkNav - 1) * 100;
    if (dd < mdd) mdd = dd;

    if (monthlyDca > 0 && isM) {
      invested += monthlyDca;
      const t = hQ + hS + hG + hC;
      const dq = Math.max(0, (t + monthlyDca) * wQ - hQ);
      const ds = Math.max(0, (t + monthlyDca) * wS - hS);
      const dg = Math.max(0, (t + monthlyDca) * wG - hG);
      const dc = Math.max(0, (t + monthlyDca) * wC - hC);
      const sd = dq + ds + dg + dc;
      if (sd > 0) {
        hQ += (monthlyDca * dq) / sd;
        hS += (monthlyDca * ds) / sd;
        hG += (monthlyDca * dg) / sd;
        hC += (monthlyDca * dc) / sd;
      } else {
        hQ += monthlyDca * wQ;
        hS += monthlyDca * wS;
        hG += monthlyDca * wG;
        hC += monthlyDca * wC;
      }
    }

    if (hQ + hS + hG + hC > pk) pk = hQ + hS + hG + hC;
    if (i % 5 === 0 || i === d.dates.length - 1) {
      pts.push({ date: d.dates[i], val: hQ + hS + hG + hC, inv: invested });
    }
  }
  const finalVal = hQ + hS + hG + hC;
  const yrs = (Date.parse(d.dates[d.dates.length - 1]) - Date.parse(d.dates[i0])) / (365.25 * 86_400_000);
  const cagr = (Math.pow(unitNav, 1 / yrs) - 1) * 100;
  return { pts, finalVal, invested, cagr, mdd };
}

function simulateRolling(startDate, winYears, wQ, wS, wG, wC, mode = 'annual') {
  const i0 = d.dates.findIndex((x) => x >= startDate);
  const winD = winYears * 252;
  const pts = [];
  const finals = [];
  const mdds = [];
  let losses = 0;

  for (let s = i0; s + winD < d.dates.length; s += 21) {
    let hQ = 10_000_000 * wQ;
    let hS = 10_000_000 * wS;
    let hG = 10_000_000 * wG;
    let hC = 10_000_000 * wC;
    let pk = 10_000_000;
    let mdd = 0;
    let prevY = d.dates[s].slice(0, 4);

    for (let i = s + 1; i <= s + winD; i++) {
      const p = i - 1;
      const fx = d.macro.usdkrw[i] / d.macro.usdkrw[p];
      hQ *= (d.assets.qqq.close[i] / d.assets.qqq.close[p]) * (1 + d.assets.qqq.divYield[i] * 0.85) * (1 - 0.0015 / 252) * fx;
      hS *= (d.assets.schd.close[i] / d.assets.schd.close[p]) * (1 + d.assets.schd.divYield[i] * 0.85) * (1 - 0.0018 / 252) * fx;
      hG *= (d.assets.gold.close[i] / d.assets.gold.close[p]) * (1 - 0.002 / 252) * fx;
      if (hC > 0) {
        const tc = d.macro.tigerCdClose;
        if (tc && tc[p] && tc[i]) hC *= tc[i] / tc[p];
        else hC *= (1 + d.macro.krCdRate[p] / 100 / 252) * (1 - 0.0004 / 252);
      }
      const curY = d.dates[i].slice(0, 4);
      const isY = curY !== prevY;
      prevY = curY;

      const tot = hQ + hS + hG + hC;
      const md =
        Math.max(
          Math.abs(hQ / tot - wQ),
          Math.abs(hS / tot - wS),
          Math.abs(hG / tot - wG),
          Math.abs(hC / tot - wC),
        ) * 100;
      const doReb = mode === 'annual' ? isY : mode === 'band5' ? md >= 5 : false;
      if (doReb) {
        const dQ = Math.abs(tot * wQ - hQ);
        const dS = Math.abs(tot * wS - hS);
        const dG = Math.abs(tot * wG - hG);
        const dC = Math.abs(tot * wC - hC);
        if ((dQ + dS + dG + dC) / 2 / tot >= 0.002) {
          const vx = d.macro.vix[p];
          const fEq = (0.01 + (vx >= 25 ? 0.12 : 0.04)) / 100;
          const fG = (0.01 + 0.12) / 100;
          const fee = (dQ + dS + dC) * fEq + dG * fG;
          const net = tot - fee;
          hQ = net * wQ;
          hS = net * wS;
          hG = net * wG;
          hC = net * wC;
        }
      }
      const endT = hQ + hS + hG + hC;
      if (endT > pk) pk = endT;
      const dd = (endT / pk - 1) * 100;
      if (dd < mdd) mdd = dd;
    }
    const f = hQ + hS + hG + hC;
    if (f < 10_000_000) losses++;
    finals.push(f);
    mdds.push(mdd);
    pts.push({ startDate: d.dates[s], endDate: d.dates[s + winD], val: f });
  }
  const fSort = [...finals].sort((a, b) => a - b);
  const mSort = [...mdds].sort((a, b) => a - b);
  const med = (a) => a[Math.floor(a.length / 2)];
  const p10 = (a) => a[Math.floor(a.length * 0.1)];
  return {
    pts,
    count: finals.length,
    medFinal: med(fSort),
    p10Final: p10(fSort),
    minFinal: fSort[0],
    maxFinal: fSort[fSort.length - 1],
    medCagr: (Math.pow(med(fSort) / 10_000_000, 1 / winYears) - 1) * 100,
    medMdd: med(mSort),
    p10Mdd: p10(mSort),
    lossPct: (losses / finals.length) * 100,
  };
}

function estimateTextWidth(str, fontSize) {
  let w = 0;
  for (const ch of str) {
    if (/[가-힣]/.test(ch)) w += fontSize * 0.98;
    else if (/[A-Z0-9%]/.test(ch)) w += fontSize * 0.65;
    else w += fontSize * 0.48;
  }
  return w;
}

function buildLineChartHtml({
  title,
  subtitle,
  footnote,
  rightFoot,
  series,
  xLabels,
  totalX,
  yMin,
  yMax,
  yTicks,
  refLines = [],
  shades = [],
  callouts = [],
  rightPad = 278,
}) {
  const W = 1240;
  const H = 680;
  const padL = 94;
  const padR = rightPad;
  const padT = 136;
  const padB = 78;
  const pw = W - padL - padR;
  const ph = H - padT - padB;

  const xOf = (idx) => padL + (idx / Math.max(1, totalX - 1)) * pw;
  const yOf = (val) => padT + (1 - (val - yMin) / (yMax - yMin)) * ph;

  const clipSvg = `<defs><clipPath id="plotClip"><rect x="${padL - 2}" y="${padT - 8}" width="${pw + 8}" height="${ph + 16}" /></clipPath></defs>`;

  const shadeSvg = shades
    .map((sh) => {
      const x1 = xOf(sh.iStart);
      const x2 = xOf(sh.iEnd);
      const w = Math.max(4, x2 - x1);
      return `
        <rect x="${x1.toFixed(1)}" y="${padT}" width="${w.toFixed(1)}" height="${ph}" fill="${sh.color}" />
        <text x="${(x1 + w / 2).toFixed(1)}" y="${padT + 22}" text-anchor="middle" font-size="14.5" font-weight="800" fill="#475569">${sh.label}</text>
      `;
    })
    .join('');

  const gridSvg = yTicks
    .map((tk) => {
      const y = yOf(tk.val);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + pw}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1.2" stroke-dasharray="4 3" />
        <text x="${padL - 12}" y="${(y + 5).toFixed(1)}" text-anchor="end" font-size="15" fill="#475569" font-weight="700">${tk.text}</text>
      `;
    })
    .join('');

  const xTickSvg = xLabels
    .map((tk) => {
      const x = xOf(tk.idx);
      return `
        <line x1="${x.toFixed(1)}" y1="${padT + ph}" x2="${x.toFixed(1)}" y2="${padT + ph + 7}" stroke="#94a3b8" stroke-width="1.2" />
        <text x="${x.toFixed(1)}" y="${padT + ph + 28}" text-anchor="middle" font-size="15" fill="#334155" font-weight="700">${tk.text}</text>
      `;
    })
    .join('');

  const refSvg = refLines
    .map((rl) => {
      const y = yOf(rl.val);
      const rw = estimateTextWidth(rl.label, 14) + 18;
      const lx = rl.align === 'right' ? padL + pw - rw - 8 : padL + 10;
      const rectY = rl.align === 'below' ? y + 4 : y - 24;
      const textY = rl.align === 'below' ? y + 20 : y - 8;
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + pw}" y2="${y.toFixed(1)}" stroke="${rl.color}" stroke-width="1.8" stroke-dasharray="7 4" />
        <rect x="${lx.toFixed(1)}" y="${rectY.toFixed(1)}" width="${rw.toFixed(1)}" height="22" rx="4" fill="#ffffff" fill-opacity="0.95" />
        <text x="${(lx + 9).toFixed(1)}" y="${textY.toFixed(1)}" font-size="14" font-weight="800" fill="${rl.color}">${rl.label}</text>
      `;
    })
    .join('');

  const pathsSvg = series
    .map((ser) => {
      const dStr = ser.pts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(p.xIdx).toFixed(1)},${yOf(p.val).toFixed(1)}`)
        .join(' ');
      const last = ser.pts[ser.pts.length - 1];
      return `
        <path d="${dStr}" fill="none" stroke="${ser.color}" stroke-width="${ser.width}" stroke-linejoin="round" stroke-linecap="round" ${
          ser.dash ? `stroke-dasharray="${ser.dash}"` : ''
        } />
        <circle cx="${xOf(last.xIdx).toFixed(1)}" cy="${yOf(last.val).toFixed(1)}" r="5" fill="${ser.color}" stroke="#ffffff" stroke-width="2" />
      `;
    })
    .join('');

  const labelItems = series.map((ser) => {
    const last = ser.pts[ser.pts.length - 1];
    return {
      color: ser.color,
      rawY: yOf(last.val),
      adjY: yOf(last.val),
      endTitle: ser.endTitle,
      endSub: ser.endSub,
    };
  });
  labelItems.sort((a, b) => a.rawY - b.rawY);
  const minGap = 52;
  for (let i = 1; i < labelItems.length; i++) {
    if (labelItems[i].adjY - labelItems[i - 1].adjY < minGap) {
      labelItems[i].adjY = labelItems[i - 1].adjY + minGap;
    }
  }
  const bottomLimit = padT + ph - 12;
  if (labelItems.length > 0 && labelItems[labelItems.length - 1].adjY > bottomLimit) {
    const shift = labelItems[labelItems.length - 1].adjY - bottomLimit;
    for (let i = labelItems.length - 1; i >= 0; i--) {
      labelItems[i].adjY -= shift;
      if (i > 0 && labelItems[i].adjY - labelItems[i - 1].adjY < minGap) {
        labelItems[i - 1].adjY = labelItems[i].adjY - minGap;
      }
    }
  }
  const endLabelsSvg = labelItems
    .map((it) => {
      const lx = padL + pw + 14;
      const connector =
        Math.abs(it.adjY - it.rawY) > 5
          ? `<path d="M${padL + pw + 2},${it.rawY.toFixed(1)} L${padL + pw + 10},${it.adjY.toFixed(1)}" stroke="${it.color}" stroke-width="1.2" stroke-opacity="0.6" fill="none" />`
          : '';
      return `
        ${connector}
        <text x="${lx}" y="${(it.adjY - 2).toFixed(1)}" font-size="16.5" font-weight="800" fill="${it.color}">${it.endTitle}</text>
        <text x="${lx}" y="${(it.adjY + 18).toFixed(1)}" font-size="13.5" font-weight="700" fill="#475569">${it.endSub}</text>
      `;
    })
    .join('');

  const calloutSvg = callouts
    .map((co) => {
      const cx = xOf(co.xIdx);
      const cy = yOf(co.val);
      const tx = cx + co.dx;
      const ty = cy + co.dy;
      const w1 = estimateTextWidth(co.text, 14.5);
      const w2 = co.subtext ? estimateTextWidth(co.subtext, 13) : 0;
      const bw = Math.max(w1, w2) + 28;
      const bh = co.subtext ? 54 : 32;
      return `
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="6" fill="${co.color}" stroke="#fff" stroke-width="2.2" />
        <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(tx + bw / 2).toFixed(1)}" y2="${(ty + bh / 2).toFixed(1)}" stroke="${co.color}" stroke-width="1.6" stroke-dasharray="4 3" />
        <rect x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh}" rx="8" fill="#ffffff" stroke="${co.color}" stroke-width="1.8" />
        <text x="${(tx + 14).toFixed(1)}" y="${(ty + 22).toFixed(1)}" font-size="14.5" font-weight="800" fill="${co.color}">${co.text}</text>
        ${co.subtext ? `<text x="${(tx + 14).toFixed(1)}" y="${(ty + 43).toFixed(1)}" font-size="13" font-weight="700" fill="#334155">${co.subtext}</text>` : ''}
      `;
    })
    .join('');

  const legendHtml = series
    .map(
      (s) => `
      <span style="display:inline-flex;align-items:center;gap:8px;margin-right:20px;font-size:15px;color:#0f172a;font-weight:800;">
        <span style="display:inline-block;width:24px;height:0;border-top:${s.width + 0.5}px ${s.dash ? 'dashed' : 'solid'} ${s.color};"></span>
        ${s.label}
      </span>`,
    )
    .join('');

  return `<!doctype html>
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
  .header { position: absolute; left: 38px; right: 38px; top: 24px; }
  .title { font-size: 26px; font-weight: 800; color: #0f172a; letter-spacing: -0.5px; }
  .subtitle { margin-top: 6px; font-size: 15px; color: #475569; font-weight: 600; }
  .legend { position: absolute; left: 94px; top: 96px; white-space: nowrap; }
  .footer {
    position: absolute; left: 38px; right: 38px; bottom: 14px;
    display: flex; justify-content: space-between;
    font-size: 12.5px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 8px;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="title">${title}</div>
    <div class="subtitle">${subtitle}</div>
  </div>
  <div class="legend">${legendHtml}</div>
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${clipSvg}
    ${shadeSvg}
    ${gridSvg}
    <line x1="${padL}" y1="${padT + ph}" x2="${padL + pw}" y2="${padT + ph}" stroke="#64748b" stroke-width="1.5" />
    ${xTickSvg}
    ${refSvg}
    <g clip-path="url(#plotClip)">${pathsSvg}</g>
    ${calloutSvg}
    ${endLabelsSvg}
  </svg>
  <div class="footer">
    <span>${footnote}</span>
    <span>${rightFoot}</span>
  </div>
</body>
</html>`;
}

function renderHtmlToPng(html, outPngPath) {
  const tmpHtml = outPngPath.replace(/\.png$/, '.tmp.html');
  fs.writeFileSync(tmpHtml, html, 'utf8');
  const fileUrl = `file:///${tmpHtml.replace(/\\/g, '/')}`;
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
        `--screenshot=${outPngPath}`,
        fileUrl,
      ],
      { stdio: 'pipe' },
    );
  } finally {
    if (fs.existsSync(tmpHtml)) fs.unlinkSync(tmpHtml);
  }
}

const findDateIdx = (pts, dt) => {
  const idx = pts.findIndex((p) => p.date >= dt);
  return idx >= 0 ? idx : pts.length - 1;
};
const findEndIdx = (pts, dt) => {
  const idx = pts.findIndex((p) => p.endDate >= dt);
  return idx >= 0 ? idx : pts.length - 1;
};

// ===== CH2-1: 15Y Cumulative Cash vs Stock (2012~2026, 1,000만 원) =====
const ch2_st100 = simulateCumulative('2012-01-01', 0.5, 0.5, 0, 0, 'band5');
const ch2_cd10 = simulateCumulative('2012-01-01', 0.5, 0.4, 0, 0.1, 'band5');
const ch2_cd20 = simulateCumulative('2012-01-01', 0.4, 0.4, 0, 0.2, 'band5');
const ch2_cd30 = simulateCumulative('2012-01-01', 0.3, 0.4, 0, 0.3, 'band5');

const xTicksCh2_1 = [];
let lastYr = '';
for (let i = 0; i < ch2_st100.pts.length; i++) {
  const yr = ch2_st100.pts[i].date.slice(0, 4);
  if (yr !== lastYr && Number(yr) % 2 === 0) {
    xTicksCh2_1.push({ idx: i, text: yr });
    lastYr = yr;
  }
}
const maxCh2_1 = Math.ceil((Math.max(...ch2_st100.pts.map((p) => p.val)) * 1.1) / 20_000_000) * 20_000_000;
const yTicksCh2_1 = [{ val: 10_000_000, text: '1,000만' }];
for (let v = 20_000_000; v <= maxCh2_1; v += 20_000_000) {
  yTicksCh2_1.push({ val: v, text: v >= 100_000_000 ? `${(v / 100_000_000).toFixed(1)}억` : `${(v / 10_000).toLocaleString()}만` });
}

renderHtmlToPng(
  buildLineChartHtml({
    title: '장기 계좌(연금저축): 현금 비중에 따른 15년 복리 차이 (2012~2026)',
    subtitle: '초기 1,000만 원 거치 · 평생 가져가는 계좌에 현금을 쌓아두면 복리 격차가 커짐',
    footnote: '데이터: Yahoo Finance(QQQ·SCHD·357870.KS) · FRED(DEXKOUS·CD91)',
    rightFoot: 'KRW 환노출 · 배당세 15% 차감 · ±5%p 리밸런싱',
    totalX: ch2_st100.pts.length,
    yMin: 0,
    yMax: maxCh2_1,
    yTicks: yTicksCh2_1,
    xLabels: xTicksCh2_1,
    refLines: [{ val: 10_000_000, label: '원금 1,000만 원', color: '#64748b', align: 'right' }],
    shades: [
      { iStart: findDateIdx(ch2_st100.pts, '2020-02-01'), iEnd: findDateIdx(ch2_st100.pts, '2020-06-30'), label: '코로나', color: 'rgba(244,63,94,0.09)' },
      { iStart: findDateIdx(ch2_st100.pts, '2022-01-01'), iEnd: findDateIdx(ch2_st100.pts, '2022-12-31'), label: '금리인상장', color: 'rgba(245,158,11,0.11)' },
    ],
    rightPad: 278,
    series: [
      {
        label: '주식 100% (50:50)',
        endTitle: fmtKrwShort(ch2_st100.finalVal),
        endSub: `현금 0% · 연 ${ch2_st100.cagr.toFixed(1)}%`,
        color: '#1d4ed8',
        width: 3.3,
        pts: ch2_st100.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '현금 10% (50:40:10)',
        endTitle: fmtKrwShort(ch2_cd10.finalVal),
        endSub: `현금 10% · 연 ${ch2_cd10.cagr.toFixed(1)}%`,
        color: '#0284c7',
        width: 2.3,
        pts: ch2_cd10.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '현금 20% (40:40:20)',
        endTitle: fmtKrwShort(ch2_cd20.finalVal),
        endSub: `현금 20% · 연 ${ch2_cd20.cagr.toFixed(1)}%`,
        color: '#059669',
        width: 2.3,
        pts: ch2_cd20.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '현금 30% (30:40:30)',
        endTitle: fmtKrwShort(ch2_cd30.finalVal),
        endSub: `현금 30% · 연 ${ch2_cd30.cagr.toFixed(1)}%`,
        color: '#64748b',
        width: 2.2,
        dash: '6 4',
        pts: ch2_cd30.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
    ],
  }),
  path.join(CH2_DIR, 'chart_ch2_1_cumul_cash_vs_stock.png'),
);

// ===== CH2-2: ISA 3-Year Rolling (1999~2026, 297 cohorts) =====
const isa_st100 = simulateRolling('1999-03-10', 3, 0.5, 0.5, 0, 0, 'band5');
const isa_cd20 = simulateRolling('1999-03-10', 3, 0.4, 0.4, 0, 0.2, 'band5');
const isa_cd30 = simulateRolling('1999-03-10', 3, 0.3, 0.4, 0, 0.3, 'band5');

const xTicksCh2_2 = [];
lastYr = '';
for (let i = 0; i < isa_st100.pts.length; i++) {
  const yr = isa_st100.pts[i].endDate.slice(0, 4);
  if (yr !== lastYr && Number(yr) % 3 === 0) {
    xTicksCh2_2.push({ idx: i, text: yr });
    lastYr = yr;
  }
}
let minIsaIdx = 0;
for (let i = 1; i < isa_st100.pts.length; i++) {
  if (isa_st100.pts[i].val < isa_st100.pts[minIsaIdx].val) minIsaIdx = i;
}

renderHtmlToPng(
  buildLineChartHtml({
    title: '단기 계좌(ISA 3년 만기): 1,000만 원의 3년 뒤 평가액 추이',
    subtitle: '1999~2026년 297개 구간 롤링 · 가로축은 3년 만기 종료 연도',
    footnote: '데이터: Yahoo Finance(QQQ · 2011 이전 SCHD=DVY→DIA) · FRED(DEXKOUS·CD91)',
    rightFoot: 'KRW 환노출 · 배당세 15% 차감 · ±5%p 리밸런싱',
    totalX: isa_st100.pts.length,
    yMin: 3_000_000,
    yMax: 25_000_000,
    yTicks: [
      { val: 5_000_000, text: '500만' },
      { val: 10_000_000, text: '1,000만' },
      { val: 15_000_000, text: '1,500만' },
      { val: 20_000_000, text: '2,000만' },
      { val: 25_000_000, text: '2,500만' },
    ],
    xLabels: xTicksCh2_2,
    refLines: [{ val: 10_000_000, label: '원금 1,000만 원 (이하 손실)', color: '#dc2626', align: 'right' }],
    shades: [
      { iStart: findEndIdx(isa_st100.pts, '2002-03-01'), iEnd: findEndIdx(isa_st100.pts, '2003-10-01'), label: '닷컴 만기', color: 'rgba(220,38,38,0.09)' },
      { iStart: findEndIdx(isa_st100.pts, '2008-09-01'), iEnd: findEndIdx(isa_st100.pts, '2010-03-01'), label: '금융위기', color: 'rgba(245,158,11,0.11)' },
    ],
    callouts: [
      {
        xIdx: minIsaIdx,
        val: isa_st100.pts[minIsaIdx].val,
        text: `주식100% 최악 ${fmtManExact(isa_st100.minFinal)}`,
        subtext: `현금30% 최악 ${fmtManExact(isa_cd30.minFinal)} (+204만 방어)`,
        dx: 32,
        dy: -18,
        color: '#dc2626',
      },
    ],
    rightPad: 278,
    series: [
      {
        label: '주식 100% (50:50)',
        endTitle: `중앙 ${fmtKrwShort(isa_st100.medFinal)}`,
        endSub: `손실확률 ${isa_st100.lossPct.toFixed(1)}% · P10 ${fmtKrwShort(isa_st100.p10Final)}`,
        color: '#dc2626',
        width: 2.1,
        dash: '5 3',
        pts: isa_st100.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '현금 20% (ISA 추천)',
        endTitle: `중앙 ${fmtKrwShort(isa_cd20.medFinal)}`,
        endSub: `손실확률 ${isa_cd20.lossPct.toFixed(1)}% · P10 ${fmtKrwShort(isa_cd20.p10Final)}`,
        color: '#1d4ed8',
        width: 3.1,
        pts: isa_cd20.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '현금 30% (안정형)',
        endTitle: `중앙 ${fmtKrwShort(isa_cd30.medFinal)}`,
        endSub: `손실확률 ${isa_cd30.lossPct.toFixed(1)}% · P10 ${fmtKrwShort(isa_cd30.p10Final)}`,
        color: '#059669',
        width: 2.4,
        pts: isa_cd30.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
    ],
  }),
  path.join(CH2_DIR, 'chart_ch2_2_isa_3y_rolling.png'),
);

// ===== CH3-1: 20Y Rolling Weight & Gold Comparison (1999~2026, annual rebalance) =====
const r20_100 = simulateRolling('1999-03-10', 20, 1.0, 0, 0, 0, 'none');
const r20_721 = simulateRolling('1999-03-10', 20, 0.7, 0.2, 0.1, 0, 'annual');
const r20_730 = simulateRolling('1999-03-10', 20, 0.7, 0.3, 0, 0, 'annual');
const r20_550 = simulateRolling('1999-03-10', 20, 0.5, 0.5, 0, 0, 'annual');

const xTicksCh3_1 = [];
lastYr = '';
for (let i = 0; i < r20_721.pts.length; i++) {
  const sYr = r20_721.pts[i].startDate.slice(2, 4);
  const eYr = r20_721.pts[i].endDate.slice(2, 4);
  if (sYr !== lastYr) {
    xTicksCh3_1.push({ idx: i, text: `'${sYr}→'${eYr}` });
    lastYr = sYr;
  }
}
const maxCh3_1 = Math.ceil((Math.max(...r20_100.pts.map((p) => p.val)) * 1.1) / 50_000_000) * 50_000_000;
const yTicksCh3_1 = [{ val: 10_000_000, text: '1,000만' }];
for (let v = 50_000_000; v <= maxCh3_1; v += 50_000_000) {
  yTicksCh3_1.push({ val: v, text: v >= 100_000_000 ? `${(v / 100_000_000).toFixed(1)}억` : `${(v / 10_000).toLocaleString()}만` });
}
let minCh3Idx = 0;
for (let i = 1; i < r20_100.pts.length; i++) {
  if (r20_100.pts[i].val < r20_100.pts[minCh3Idx].val) minCh3Idx = i;
}

renderHtmlToPng(
  buildLineChartHtml({
    title: '연금저축 20년 장기 검증: 1,000만 원의 20년 뒤 평가액 (1999~2026)',
    subtitle: '닷컴 상투 진입 포함 93개 구간 · 원금 손실 확률 0.0% · 연 1회 리밸런싱 기준',
    footnote: '데이터: Yahoo Finance(QQQ·GLD · 2011 이전 SCHD=DVY→DIA) · FRED(DEXKOUS)',
    rightFoot: 'KRW 환노출 · 배당세 15%(금 0%) · 금 슬리피지 0.12%',
    totalX: r20_721.pts.length,
    yMin: 0,
    yMax: maxCh3_1,
    yTicks: yTicksCh3_1,
    xLabels: xTicksCh3_1,
    refLines: [{ val: 10_000_000, label: '원금 1,000만 원', color: '#64748b', align: 'right' }],
    shades: [
      {
        iStart: r20_721.pts.findIndex((p) => p.startDate >= '2000-01-01'),
        iEnd: r20_721.pts.findIndex((p) => p.startDate >= '2001-12-01'),
        label: '닷컴 상투',
        color: 'rgba(220,38,38,0.08)',
      },
    ],
    callouts: [
      {
        xIdx: minCh3Idx,
        val: r20_100.pts[minCh3Idx].val,
        text: `나스닥100 최악 ${fmtKrwShort(r20_100.minFinal)} (-81%)`,
        subtext: `70:20:10 최악 ${fmtKrwShort(r20_721.minFinal)} · P10 ${fmtKrwShort(r20_721.p10Final)}`,
        dx: -16,
        dy: -125,
        color: '#dc2626',
      },
    ],
    rightPad: 280,
    series: [
      {
        label: '나스닥 100% 몰빵',
        endTitle: `중앙 ${fmtKrwShort(r20_100.medFinal)}`,
        endSub: `100:0 · 연 ${r20_100.medCagr.toFixed(1)}% (MDD -81%)`,
        color: '#dc2626',
        width: 2.0,
        dash: '6 4',
        pts: r20_100.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '나70:SCHD20:금10 (추천)',
        endTitle: `중앙 ${fmtKrwShort(r20_721.medFinal)}`,
        endSub: `70:20:10 · 연 ${r20_721.medCagr.toFixed(1)}%`,
        color: '#1d4ed8',
        width: 3.3,
        pts: r20_721.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '나70:SCHD30 (금0%)',
        endTitle: `중앙 ${fmtKrwShort(r20_730.medFinal)}`,
        endSub: `70:30 · 연 ${r20_730.medCagr.toFixed(1)}%`,
        color: '#0284c7',
        width: 2.2,
        pts: r20_730.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '나50:SCHD50 (균형)',
        endTitle: `중앙 ${fmtKrwShort(r20_550.medFinal)}`,
        endSub: `50:50 · 연 ${r20_550.medCagr.toFixed(1)}%`,
        color: '#059669',
        width: 2.2,
        pts: r20_550.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
    ],
  }),
  path.join(CH3_DIR, 'chart_ch3_1_20y_weights.png'),
);

// ===== CH3-2: 15Y Practical DCA (2012~2026, 초기 1,000만 + 월 50만 = 원금 1억 원) =====
const dca_721 = simulateCumulative('2012-01-01', 0.7, 0.2, 0.1, 0, 'annual', 500_000);
const dca_730 = simulateCumulative('2012-01-01', 0.7, 0.3, 0, 0, 'annual', 500_000);
const dca_550 = simulateCumulative('2012-01-01', 0.5, 0.5, 0, 0, 'annual', 500_000);

const xTicksCh3_2 = [];
lastYr = '';
for (let i = 0; i < dca_721.pts.length; i++) {
  const yr = dca_721.pts[i].date.slice(0, 4);
  if (yr !== lastYr && Number(yr) % 2 === 0) {
    xTicksCh3_2.push({ idx: i, text: yr });
    lastYr = yr;
  }
}
const maxCh3_2 = Math.ceil((Math.max(...dca_730.pts.map((p) => p.val)) * 1.1) / 100_000_000) * 100_000_000;
const yTicksCh3_2 = [];
for (let v = 100_000_000; v <= maxCh3_2; v += 100_000_000) {
  yTicksCh3_2.push({ val: v, text: `${(v / 100_000_000).toFixed(0)}억` });
}

renderHtmlToPng(
  buildLineChartHtml({
    title: '실전 적립식: 초기 1,000만 + 매월 50만 원 15년 누적 (2012~2026)',
    subtitle: '총 투자 원금 약 1억 원 · 무매도 부족종목 매수 + 연 1회 리밸런싱 기준',
    footnote: '데이터: Yahoo Finance(QQQ·SCHD·GLD) · FRED(DEXKOUS)',
    rightFoot: 'KRW 환노출 · 배당세 15%(금 0%) · 금 슬리피지 0.12%',
    totalX: dca_721.pts.length,
    yMin: 0,
    yMax: maxCh3_2,
    yTicks: [{ val: 0, text: '0' }, ...yTicksCh3_2],
    xLabels: xTicksCh3_2,
    shades: [
      { iStart: findDateIdx(dca_721.pts, '2020-02-01'), iEnd: findDateIdx(dca_721.pts, '2020-06-30'), label: '코로나', color: 'rgba(244,63,94,0.09)' },
      { iStart: findDateIdx(dca_721.pts, '2022-01-01'), iEnd: findDateIdx(dca_721.pts, '2022-12-31'), label: '금리인상장', color: 'rgba(245,158,11,0.11)' },
    ],
    rightPad: 278,
    series: [
      {
        label: '나70:SCHD30 (금0%)',
        endTitle: fmtKrwShort(dca_730.finalVal),
        endSub: `70:30 · MDD ${dca_730.mdd.toFixed(1)}%`,
        color: '#0284c7',
        width: 2.4,
        pts: dca_730.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '나70:SCHD20:금10 (추천)',
        endTitle: fmtKrwShort(dca_721.finalVal),
        endSub: `70:20:10 · MDD ${dca_721.mdd.toFixed(1)}%`,
        color: '#1d4ed8',
        width: 3.3,
        pts: dca_721.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '나50:SCHD50 (균형)',
        endTitle: fmtKrwShort(dca_550.finalVal),
        endSub: `50:50 · MDD ${dca_550.mdd.toFixed(1)}%`,
        color: '#059669',
        width: 2.3,
        pts: dca_550.pts.map((p, i) => ({ xIdx: i, val: p.val })),
      },
      {
        label: '누적 투자 원금',
        endTitle: fmtKrwShort(dca_721.invested),
        endSub: '원금 (1,000만 + 월 50만)',
        color: '#64748b',
        width: 2.0,
        dash: '6 4',
        pts: dca_721.pts.map((p, i) => ({ xIdx: i, val: p.inv })),
      },
    ],
  }),
  path.join(CH3_DIR, 'chart_ch3_2_dca_15y.png'),
);

console.log('=== CH2-1 (2012~2026 Cash vs Stock, 1,000만) ===');
console.log('  100% (50:50)   :', fmtManExact(ch2_st100.finalVal), '| CAGR', ch2_st100.cagr.toFixed(2)+'%', '| MDD', ch2_st100.mdd.toFixed(1)+'%');
console.log('  CD 10% (50:40:10):', fmtManExact(ch2_cd10.finalVal), '| CAGR', ch2_cd10.cagr.toFixed(2)+'%', '| MDD', ch2_cd10.mdd.toFixed(1)+'%');
console.log('  CD 20% (40:40:20):', fmtManExact(ch2_cd20.finalVal), '| CAGR', ch2_cd20.cagr.toFixed(2)+'%', '| MDD', ch2_cd20.mdd.toFixed(1)+'%');
console.log('  CD 30% (30:40:30):', fmtManExact(ch2_cd30.finalVal), '| CAGR', ch2_cd30.cagr.toFixed(2)+'%', '| MDD', ch2_cd30.mdd.toFixed(1)+'%');

console.log('=== CH2-2 (ISA 3Y Rolling, 1999~2026) ===');
console.log('  100% (50:50)   : Med', fmtManExact(isa_st100.medFinal), '| P10', fmtManExact(isa_st100.p10Final), '| Min', fmtManExact(isa_st100.minFinal), '| Loss', isa_st100.lossPct.toFixed(1)+'%');
console.log('  CD 20% (40:40:20): Med', fmtManExact(isa_cd20.medFinal), '| P10', fmtManExact(isa_cd20.p10Final), '| Min', fmtManExact(isa_cd20.minFinal), '| Loss', isa_cd20.lossPct.toFixed(1)+'%');
console.log('  CD 30% (30:40:30): Med', fmtManExact(isa_cd30.medFinal), '| P10', fmtManExact(isa_cd30.p10Final), '| Min', fmtManExact(isa_cd30.minFinal), '| Loss', isa_cd30.lossPct.toFixed(1)+'%');

console.log('=== CH3-1 (20Y Rolling, 1999~2026, Annual Rebal) ===');
console.log('  100:0    : Med', fmtManExact(r20_100.medFinal), '| P10', fmtManExact(r20_100.p10Final), '| Min', fmtManExact(r20_100.minFinal), '| CAGR', r20_100.medCagr.toFixed(2)+'%', '| MDD', r20_100.medMdd.toFixed(1)+'% (P10 '+r20_100.p10Mdd.toFixed(1)+'%)');
console.log('  70:20:10 : Med', fmtManExact(r20_721.medFinal), '| P10', fmtManExact(r20_721.p10Final), '| Min', fmtManExact(r20_721.minFinal), '| CAGR', r20_721.medCagr.toFixed(2)+'%', '| MDD', r20_721.medMdd.toFixed(1)+'% (P10 '+r20_721.p10Mdd.toFixed(1)+'%)');
console.log('  70:30:0  : Med', fmtManExact(r20_730.medFinal), '| P10', fmtManExact(r20_730.p10Final), '| Min', fmtManExact(r20_730.minFinal), '| CAGR', r20_730.medCagr.toFixed(2)+'%', '| MDD', r20_730.medMdd.toFixed(1)+'% (P10 '+r20_730.p10Mdd.toFixed(1)+'%)');
console.log('  50:50:0  : Med', fmtManExact(r20_550.medFinal), '| P10', fmtManExact(r20_550.p10Final), '| Min', fmtManExact(r20_550.minFinal), '| CAGR', r20_550.medCagr.toFixed(2)+'%', '| MDD', r20_550.medMdd.toFixed(1)+'% (P10 '+r20_550.p10Mdd.toFixed(1)+'%)');

console.log('=== CH3-2 (15Y DCA 2012~2026, 원금 ' + fmtManExact(dca_721.invested) + ') ===');
console.log('  70:30:0  :', fmtManExact(dca_730.finalVal), '| TWR CAGR', dca_730.cagr.toFixed(2)+'%', '| MDD', dca_730.mdd.toFixed(1)+'%');
console.log('  70:20:10 :', fmtManExact(dca_721.finalVal), '| TWR CAGR', dca_721.cagr.toFixed(2)+'%', '| MDD', dca_721.mdd.toFixed(1)+'%');
console.log('  50:50:0  :', fmtManExact(dca_550.finalVal), '| TWR CAGR', dca_550.cagr.toFixed(2)+'%', '| MDD', dca_550.mdd.toFixed(1)+'%');
console.log('DONE: 4 PNG charts generated.');
