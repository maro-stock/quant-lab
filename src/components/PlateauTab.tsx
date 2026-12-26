import { useState } from 'react';
import { Grid3X3, Play, Sparkles, CheckCircle, AlertTriangle } from 'lucide-react';
import { HARD_FILTER_MAX_ANNUAL_REBALANCES } from '../data/presets';
import { SWEEP_PARAM_META, applySweepParam, runScoredPlateauSweep } from '../engine/analytics';
import {
  BacktestConfig,
  Indicators,
  MarketData,
  PlateauAggMode,
  RollingSlideMode,
  RollingWindowYears,
  ScoringHeatmapCell,
  ScoringPlateauResult,
  SweepParamKey,
} from '../types/backtest';
import { formatNum, formatPct } from '../utils/format';

interface PlateauTabProps {
  data: MarketData;
  indicators: Indicators;
  config: BacktestConfig;
  onApplyConfig: (next: BacktestConfig) => void;
}

function scoreColor(score: number, passed: boolean): string {
  if (!passed) return 'rgba(30, 41, 59, 0.72)';
  const t = Math.max(0, Math.min(1, score / 100));
  if (t < 0.5) {
    const k = t * 2;
    const r = Math.round(127 + k * (180 - 127));
    const g = Math.round(29 + k * (115 - 29));
    const b = Math.round(45 + k * (25 - 45));
    return `rgba(${r}, ${g}, ${b}, 0.85)`;
  }
  const k = (t - 0.5) * 2;
  const r = Math.round(180 + k * (16 - 180));
  const g = Math.round(115 + k * (185 - 115));
  const b = Math.round(25 + k * (129 - 25));
  return `rgba(${r}, ${g}, ${b}, 0.9)`;
}

export function PlateauTab({ data, indicators, config, onApplyConfig }: PlateauTabProps) {
  const [xParam, setXParam] = useState<SweepParamKey>('triggerBandPct');
  const [yParam, setYParam] = useState<SweepParamKey>('destInsetPct');
  const [windowYears, setWindowYears] = useState<RollingWindowYears>(5);
  const [slideMode, setSlideMode] = useState<RollingSlideMode>('quarterly');
  const [plateauAgg, setPlateauAgg] = useState<PlateauAggMode>('mean');
  const [result, setResult] = useState<ScoringPlateauResult | null>(null);
  const [hoveredCell, setHoveredCell] = useState<ScoringHeatmapCell | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [appliedToast, setAppliedToast] = useState<string | null>(null);

  const paramKeys = Object.keys(SWEEP_PARAM_META) as SweepParamKey[];

  const handleRun = () => {
    setIsRunning(true);
    setTimeout(() => {
      const t0 = performance.now();
      try {
        const res = runScoredPlateauSweep(data, indicators, config, xParam, yParam, windowYears, slideMode, plateauAgg);
        setResult(res);
        setHoveredCell(res.bestTotalCell ?? res.cells[0][0]);
        setElapsedMs(Math.round(performance.now() - t0));
      } finally {
        setIsRunning(false);
      }
    }, 20);
  };

  const applyCell = (cell: ScoringHeatmapCell) => {
    if (!result) return;
    let next = applySweepParam(config, result.xParam, cell.xVal);
    next = applySweepParam(next, result.yParam, cell.yVal);
    onApplyConfig(next);
    setAppliedToast(
      `적용 완료: ${SWEEP_PARAM_META[result.xParam].label}=${SWEEP_PARAM_META[result.xParam].format(cell.xVal)}, ${SWEEP_PARAM_META[result.yParam].label}=${SWEEP_PARAM_META[result.yParam].format(cell.yVal)}`,
    );
    setTimeout(() => setAppliedToast(null), 3500);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Grid3X3 className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">
                롤링 윈도우 4대 채점 & 평원(Plateau) 탐색기
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              하드 필터(연평균 리밸런싱 ≤{HARD_FILTER_MAX_ANNUAL_REBALANCES}회) 통과 셀만 0–100점 정규화 ·{' '}
              <strong>CAGR(30%) + MDD 역산(25%) + TTR 역산(20%, Open DD 포함) + 3×3 평원점수(25%)</strong>
            </p>
          </div>
          <button
            onClick={handleRun}
            disabled={isRunning || xParam === yParam}
            className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow transition hover:bg-emerald-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {isRunning ? '49개 조합 롤링 스윕 중...' : '7×7 롤링 4대 채점 실행'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[10px] text-slate-400">X축 파라미터</span>
            <select
              value={xParam}
              onChange={(e) => setXParam(e.target.value as SweepParamKey)}
              className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1.5 text-[11px] text-slate-100"
            >
              {paramKeys.map((k) => (
                <option key={k} value={k}>
                  {SWEEP_PARAM_META[k].label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[10px] text-slate-400">Y축 파라미터</span>
            <select
              value={yParam}
              onChange={(e) => setYParam(e.target.value as SweepParamKey)}
              className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1.5 text-[11px] text-slate-100"
            >
              {paramKeys.map((k) => (
                <option key={k} value={k}>
                  {SWEEP_PARAM_META[k].label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[10px] text-slate-400">롤링 윈도우</span>
            <select
              value={windowYears}
              onChange={(e) => setWindowYears(Number(e.target.value) as RollingWindowYears)}
              className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1.5 text-[11px] text-slate-100"
            >
              <option value={3}>3년 윈도우</option>
              <option value={5}>5년 윈도우 (권장)</option>
              <option value={7}>7년 윈도우</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[10px] text-slate-400">슬라이드 간격</span>
            <select
              value={slideMode}
              onChange={(e) => setSlideMode(e.target.value as RollingSlideMode)}
              className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1.5 text-[11px] text-slate-100"
            >
              <option value="quarterly">1분기씩 이동 (초고속)</option>
              <option value="monthly">1개월씩 이동 (정밀)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[10px] text-slate-400">3×3 평원 집계</span>
            <select
              value={plateauAgg}
              onChange={(e) => setPlateauAgg(e.target.value as PlateauAggMode)}
              className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1.5 text-[11px] text-slate-100"
            >
              <option value="mean">3×3 인접 평균 (표준)</option>
              <option value="min">3×3 인접 최솟값 (보수적)</option>
            </select>
          </label>
        </div>

        {xParam === yParam && (
          <p className="text-xs text-amber-400">X축과 Y축 파라미터는 서로 다르게 선택해주세요.</p>
        )}
        {appliedToast && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            <CheckCircle className="h-4 w-4" />
            {appliedToast}
          </div>
        )}
      </div>

      {!result ? (
        <div className="rounded-xl border border-dashed border-[#2d3c59] bg-[#131a2a]/60 py-16 text-center text-xs text-slate-400">
          상단의 <strong>7×7 롤링 4대 채점 실행</strong> 버튼을 눌러 전체 25년+ 롤링 구간에서 과최적화 없는 종합 100점 평원을 탐색하세요.
        </div>
      ) : (
        <>
          {result.passCount === 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              모든 조합(49개)이 연평균 리밸런싱 {HARD_FILTER_MAX_ANNUAL_REBALANCES}회 초과로 실격되었습니다. 좌측에서 공통 쿨다운(10~15일) 또는 이탈 임계치를 넓혀 다시 탐색하세요.
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {/* 7x7 Heatmap */}
            <div className="overflow-x-auto rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4 xl:col-span-2">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-white">
                  {SWEEP_PARAM_META[result.yParam].label} (Y) × {SWEEP_PARAM_META[result.xParam].label} (X)
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  PASS {result.passCount}/{result.totalCells} · {elapsedMs !== null ? `${elapsedMs}ms` : ''} · 클릭 시 즉시 적용
                </span>
              </div>

              <table className="w-full min-w-[500px] border-separate border-spacing-1 text-center text-[11px] tabular-nums">
                <thead>
                  <tr>
                    <th className="w-20 text-[10px] font-normal text-slate-400">Y \ X</th>
                    {result.xValues.map((xv) => (
                      <th key={xv} className="py-1 font-medium text-slate-300">
                        {SWEEP_PARAM_META[result.xParam].format(xv)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.cells.map((row, yIdx) => (
                    <tr key={result.yValues[yIdx]}>
                      <th className="pr-2 text-right font-medium text-slate-300">
                        {SWEEP_PARAM_META[result.yParam].format(result.yValues[yIdx])}
                      </th>
                      {row.map((cell) => {
                        const isBestTotal =
                          result.bestTotalCell !== null &&
                          cell.xIdx === result.bestTotalCell.xIdx &&
                          cell.yIdx === result.bestTotalCell.yIdx;
                        return (
                          <td key={`${cell.yIdx}-${cell.xIdx}`} className="p-0">
                            <button
                              onMouseEnter={() => setHoveredCell(cell)}
                              onClick={() => applyCell(cell)}
                              style={{ backgroundColor: scoreColor(cell.totalScore, cell.passedHardFilter) }}
                              className={`relative flex h-14 w-full flex-col items-center justify-center rounded-md text-xs font-bold text-white shadow-sm transition hover:scale-105 ${
                                isBestTotal ? 'ring-2 ring-white ring-offset-1 ring-offset-[#131a2a]' : ''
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
                              {isBestTotal && (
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

            {/* Best Total & Score Breakdown */}
            <div className="space-y-3">
              {result.bestTotalCell && (
                <div className="space-y-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4" />
                      종합 1등 평원 조합
                    </span>
                    <span className="font-mono text-sm text-white">
                      {result.bestTotalCell.totalScore.toFixed(1)} / 100점
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-slate-200 tabular-nums">
                    <div>
                      {SWEEP_PARAM_META[result.xParam].label}:{' '}
                      <strong className="text-white">
                        {SWEEP_PARAM_META[result.xParam].format(result.bestTotalCell.xVal)}
                      </strong>
                    </div>
                    <div>
                      {SWEEP_PARAM_META[result.yParam].label}:{' '}
                      <strong className="text-white">
                        {SWEEP_PARAM_META[result.yParam].format(result.bestTotalCell.yVal)}
                      </strong>
                    </div>
                    <div className="pt-1 text-[11px] text-slate-300">
                      중앙 CAGR {formatPct(result.bestTotalCell.medianCagr, 2)} · MDD{' '}
                      {formatPct(result.bestTotalCell.medianMdd, 2)} · TTR {result.bestTotalCell.medianTtrDays}일 · 연{' '}
                      {result.bestTotalCell.meanAnnualRebalances.toFixed(1)}회
                    </div>
                  </div>
                  <button
                    onClick={() => applyCell(result.bestTotalCell!)}
                    className="w-full rounded-lg bg-emerald-600 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
                  >
                    종합 1등 조합 좌측에 적용
                  </button>
                </div>
              )}

              {hoveredCell && (
                <div className="space-y-2.5 rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-200">선택 셀 4대 점수 분해</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        hoveredCell.passedHardFilter
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {hoveredCell.passedHardFilter ? 'PASS' : 'FAIL 실격'}
                    </span>
                  </div>

                  {/* Weight bars */}
                  {[
                    { label: 'CAGR (30%)', score: hoveredCell.scoreCagr, contrib: hoveredCell.scoreCagr * 0.3, color: '#38bdf8' },
                    { label: 'MDD 역산 (25%)', score: hoveredCell.scoreMdd, contrib: hoveredCell.scoreMdd * 0.25, color: '#f43f5e' },
                    { label: 'TTR 역산 (20%)', score: hoveredCell.scoreTtr, contrib: hoveredCell.scoreTtr * 0.2, color: '#f59e0b' },
                    { label: '3×3 평원 (25%)', score: hoveredCell.scorePlateau, contrib: hoveredCell.scorePlateau * 0.25, color: '#10b981' },
                  ].map((item) => (
                    <div key={item.label} className="space-y-0.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">{item.label}</span>
                        <span className="text-slate-200">
                          {item.score.toFixed(1)}점 (+{item.contrib.toFixed(1)})
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0b0f19]">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(0, Math.min(100, item.score))}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </div>
                  ))}

                  <div className="grid grid-cols-2 gap-1.5 border-t border-[#1f2a40] pt-2 text-[11px]">
                    <div className="rounded bg-[#0d1320] p-2">
                      <div className="text-slate-400">하위 10% CAGR</div>
                      <div className="font-bold text-slate-200">{formatPct(hoveredCell.p10Cagr, 2)}</div>
                    </div>
                    <div className="rounded bg-[#0d1320] p-2">
                      <div className="text-slate-400">미회복(Open DD)</div>
                      <div className="font-bold text-amber-300">{hoveredCell.openDrawdownPct.toFixed(1)}%</div>
                    </div>
                    <div className="rounded bg-[#0d1320] p-2">
                      <div className="text-slate-400">비교군1 승률</div>
                      <div className="font-bold text-emerald-400">{formatPct(hoveredCell.winRateVsBm1, 1)}</div>
                    </div>
                    <div className="rounded bg-[#0d1320] p-2">
                      <div className="text-slate-400">연평균 횟수</div>
                      <div className="font-bold text-slate-200">{formatNum(hoveredCell.meanAnnualRebalances, 1)}회</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
