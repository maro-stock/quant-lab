import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

async function main() {
  const entry = path.resolve(process.cwd(), 'scripts', '_report-runner.ts');
  const outBundle = path.resolve(process.cwd(), 'scripts', '.report-runner.mjs');

  const runnerSrc = `
import fs from 'node:fs';
import path from 'node:path';
import { computeIndicators } from '../src/engine/indicators';
import { runFullExperimentReport } from '../src/engine/experimentSuite';

const dataPath = path.resolve(process.cwd(), 'public', 'data', 'market-data.json');
const raw = fs.readFileSync(dataPath, 'utf8');
const marketData = JSON.parse(raw);

console.log('Running 135-experiment 5Y monthly rolling suite (2012-01 ~ ' + marketData.meta.endDate + ', 10,000,000 KRW)...');
const t0 = performance.now();
const indicators = computeIndicators(marketData);
const report = runFullExperimentReport(marketData, indicators);
const elapsed = ((performance.now() - t0) / 1000).toFixed(2);

const outPath = path.resolve(process.cwd(), 'public', 'data', 'experiment-report.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(report), 'utf8');

const fmt = (n) => Math.round(n / 10000).toLocaleString() + '만 원';
const byId = (id) => report.candidates.find((c) => c.id === id);

console.log('\\n=== EXPERIMENT REPORT COMPLETE (' + elapsed + 's) ===');
console.log('Period: ' + report.periodStart + ' ~ ' + report.periodEnd + ' | Windows: ' + report.windowCount + ' (5Y rolling, 1M slide)');
console.log('Tested: ' + report.totalTested + ' | PASS (<=18/yr): ' + report.passCount);
console.log('TIGER CD (357870.KS) real close from: ' + (report.tigerCdStartDate || 'none'));

const wOverall = byId(report.winners.overallId);
const wGrowth = byId(report.winners.growthId);
const wDef = byId(report.winners.defensiveId);

console.log('\\n[WINNERS]');
console.log('1) OVERALL #1 : ' + wOverall.fullName + ' | Score ' + wOverall.totalScore + ' | Median ' + fmt(wOverall.medianFinalKrw) + ' (' + wOverall.medianCagr + '%) | P10 ' + fmt(wOverall.p10FinalKrw) + ' | MDD ' + wOverall.medianMdd + '% | TTR ' + wOverall.medianTtrDays + 'd | Reb ' + wOverall.meanAnnualRebalances + '/yr');
console.log('2) GROWTH  #1 : ' + wGrowth.fullName + ' | Score ' + wGrowth.totalScore + ' | Median ' + fmt(wGrowth.medianFinalKrw) + ' (' + wGrowth.medianCagr + '%) | P10 ' + fmt(wGrowth.p10FinalKrw) + ' | MDD ' + wGrowth.medianMdd + '% | TTR ' + wGrowth.medianTtrDays + 'd | Reb ' + wGrowth.meanAnnualRebalances + '/yr');
console.log('3) DEFENSE #1 : ' + wDef.fullName + ' | Score ' + wDef.totalScore + ' | Median ' + fmt(wDef.medianFinalKrw) + ' (' + wDef.medianCagr + '%) | P10 ' + fmt(wDef.p10FinalKrw) + ' | MDD ' + wDef.medianMdd + '% | TTR ' + wDef.medianTtrDays + 'd | Reb ' + wDef.meanAnnualRebalances + '/yr');

console.log('\\n[CORE 40:40:20 COMPARISON (2단 기어 균형 ±4%/3%)]');
for (const c of report.core404020Comparison) {
  console.log(' - ' + c.fullName + ' | Score ' + c.totalScore + ' | Median ' + fmt(c.medianFinalKrw) + ' (' + c.medianCagr + '%) | MDD ' + c.medianMdd + '% | TTR ' + c.medianTtrDays + 'd | P10 ' + fmt(c.p10FinalKrw) + ' | WinBM2 ' + c.winRateVsBm2 + '%');
}

console.log('\\n[TOP 10 LEADERBOARD]');
for (let i = 0; i < Math.min(10, report.candidates.length); i++) {
  const c = report.candidates[i];
  console.log(' #' + (i+1) + ' ' + c.fullName + ' | Score ' + c.totalScore + ' | ' + fmt(c.medianFinalKrw) + ' (' + c.medianCagr + '%) | MDD ' + c.medianMdd + '% | TTR ' + c.medianTtrDays + 'd | Reb ' + c.meanAnnualRebalances + '/yr');
}

console.log('\\nSaved ' + outPath + ' (' + Math.round(fs.statSync(outPath).size / 1024) + ' KB)');
`;

  await fs.writeFile(entry, runnerSrc, 'utf8');
  try {
    await build({
      entryPoints: [entry],
      outfile: outBundle,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node20',
      logLevel: 'silent',
    });
    await import(`file://${outBundle.replace(/\\/g, '/')}?t=${Date.now()}`);
  } finally {
    await fs.rm(entry, { force: true });
    await fs.rm(outBundle, { force: true });
  }
}

main().catch((err) => {
  console.error('Failed to generate experiment report:', err);
  process.exit(1);
});
