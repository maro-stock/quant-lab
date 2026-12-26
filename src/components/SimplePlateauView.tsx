import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { COMBO_GROUP_META, ExperimentReport } from '../engine/experimentSuite';
import { ScoringHeatmapCell } from '../types/backtest';
import { formatPct } from '../utils/format';

interface SimplePlateauViewProps {
  report: ExperimentReport;
}

type SweepComboKey = 'combo_sp500' | 'combo_schd' | 'combo_gold';

function scoreColor(score: number, passed: boolean): string {
  if (!passed) return 'rgba(30, 41, 59, 0.72)';
  const t = Math.max(0, Math.min(1, score / 100));
  if (t < 0.5) {
    const k = t * 2;
    return `rgba(${Math.round(127 + k * 53)}, ${Math.round(29 + k * 86)}, ${Math.round(45 - k * 20)}, 0.85)`;
  }
  const k = (t - 0.5) * 2;
  return `rgba(${Math.round(180 - k * 164)}, ${Math.round(115 + k * 70)}, ${Math.round(25 + k * 104)}, 0.9)`;
}

export function SimplePlateauView({ report }: SimplePlateauViewProps) {
  const [combo, setCombo] = useState<SweepComboKey>('combo_sp500');
  const sweep = report.plateauSweeps[combo];
  const [hovered, setHovered] = useState<ScoringHeatmapCell | null>(sweep.bestTotalCell);

  const handleSelectCombo = (next: SweepComboKey) => {
    setCombo(next);
    setHovered(report.plateauSweeps[next].bestTotalCell);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1f2a40] bg-[#131a2a] p-4">
        <div>
          <h2 className="text-sm font-bold text-white">과적합 방지 · 파라미터 안정 평원 검증 (40:40:20 기준)</h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            이탈 임계치(Δ_trigger: ±2~8%p) × 경계선 안쪽 여백(Δ_inset: 0.25~2.0%p) 조합의 <strong>4대 종합 점수(100점)</strong>.
            진한 초록색 영역이 넓을수록 시장이 변해도 안정적입니다.
          </p>
        </div>

        <div className="flex gap-1.5 text-xs">
          {(['combo_sp500', 'combo_schd', 'combo_gold'] as SweepComboKey[]).map((k) => (
            <button
              key={k}
              onClick={() => handleSelectCombo(k)}
              className={`rounded-lg border px-3 py-1.5 font-medium transition ${
                combo === k
                  ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                  : 'border-[#1f2a40] bg-[#0b0f19] text-slate-400 hover:text-slate-200'
              }`}
            >
              {COMBO_GROUP_META[k].shortLabel}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="overflow-x-auto rounded-2xl border border-[#1f2a40] bg-[#131a2a] p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="font-semibold text-white">
              가로: 이탈 임계치 (Δ_trigger) · 세로: 경계 안쪽 여백 (Δ_inset)
            </span>
            <span className="text-[11px] text-slate-400">
              PASS {sweep.passCount}/{sweep.totalCells}개 (연 18회 이하)
            </span>
          </div>

          <table className="w-full min-w-[480px] border-separate border-spacing-1.5 text-center text-[11px] tabular-nums">
            <thead>
              <tr>
                <th className="w-20 text-[10px] font-normal text-slate-400">여백 \ 이탈</th>
                {sweep.xValues.map((xv) => (
                  <th key={xv} className="py-1 font-medium text-slate-300">
                    ±{xv.toFixed(1)}%p
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sweep.cells.map((row, yIdx) => (
                <tr key={sweep.yValues[yIdx]}>
                  <th className="pr-2 text-right font-medium text-slate-300">
                    {sweep.yValues[yIdx].toFixed(2)}%p
                  </th>
                  {row.map((cell) => {
                    const isBest =
                      sweep.bestTotalCell &&
                      cell.xIdx === sweep.bestTotalCell.xIdx &&
                      cell.yIdx === sweep.bestTotalCell.yIdx;
                    return (
                      <td key={`${cell.yIdx}-${cell.xIdx}`} className="p-0">
                        <button
                          onMouseEnter={() => setHovered(cell)}
                          onClick={() => setHovered(cell)}
                          style={{ backgroundColor: scoreColor(cell.totalScore, cell.passedHardFilter) }}
                          className={`relative flex h-14 w-full flex-col items-center justify-center rounded-lg text-xs font-bold text-white shadow-sm transition hover:scale-105 ${
                            isBest ? 'ring-2 ring-white ring-offset-1 ring-offset-[#131a2a]' : ''
                          }`}
                        >
                          {cell.passedHardFilter ? (
                            <>
                              <span>{cell.totalScore.toFixed(1)}점</span>
                              <span className="text-[9px] font-normal text-white/85">
                                {cell.medianCagr.toFixed(1)}% · {cell.meanAnnualRebalances.toFixed(1)}회
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="text-[10px] text-rose-300">FAIL</span>
                              <span className="text-[9px] font-normal text-slate-400">
                                {cell.meanAnnualRebalances.toFixed(1)}회/년
                              </span>
                            </>
                          )}
                          {isBest && (
                            <span className="absolute -right-1 -top-1 rounded bg-white px-1 text-[8px] font-bold text-slate-900">
                              1등
                            </span>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-3">
          {sweep.bestTotalCell && (
            <div className="space-y-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                <Sparkles className="h-4 w-4" />
                {COMBO_GROUP_META[combo].shortLabel} 추천 평원 값
              </div>
              <div className="text-sm font-bold text-white tabular-nums">
                ±{sweep.bestTotalCell.xVal.toFixed(1)}%p 이탈 → ±
                {Math.max(0, sweep.bestTotalCell.xVal - sweep.bestTotalCell.yVal).toFixed(2)}%p 부분 복귀
              </div>
              <div className="text-[11px] text-slate-300 tabular-nums">
                종합 {sweep.bestTotalCell.totalScore.toFixed(1)}점 · 중앙 CAGR {formatPct(sweep.bestTotalCell.medianCagr, 2)} · MDD{' '}
                {formatPct(sweep.bestTotalCell.medianMdd, 2)} · TTR {sweep.bestTotalCell.medianTtrDays}일
              </div>
            </div>
          )}

          {hovered && (
            <div className="space-y-2.5 rounded-2xl border border-[#1f2a40] bg-[#131a2a] p-4 text-xs tabular-nums">
              <div className="font-bold text-slate-200">
                선택 칸 점수 분해 (±{hovered.xVal.toFixed(1)}%p / 여백 {hovered.yVal.toFixed(2)}%p)
              </div>
              {[
                { label: 'CAGR 중앙값 (30%)', score: hovered.scoreCagr, color: '#38bdf8' },
                { label: 'MDD 역산 (25%)', score: hovered.scoreMdd, color: '#f43f5e' },
                { label: 'TTR 역산 (20%)', score: hovered.scoreTtr, color: '#f59e0b' },
                { label: '3×3 평원점수 (25%)', score: hovered.scorePlateau, color: '#10b981' },
              ].map((item) => (
                <div key={item.label} className="space-y-0.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">{item.label}</span>
                    <span className="text-slate-200">{item.score.toFixed(1)}점</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0b0f19]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(0, Math.min(100, item.score))}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              ))}
              <div className="border-t border-[#1f2a40] pt-2 text-[11px] text-slate-300">
                1,000만 원 5년 중앙값:{' '}
                <strong className="text-white">
                  {Math.round(
                    (10_000_000 * Math.pow(1 + hovered.medianCagr / 100, 5)) / 10_000,
                  ).toLocaleString()}
                  만 원
                </strong>{' '}
                · 연 {hovered.meanAnnualRebalances.toFixed(1)}회
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
