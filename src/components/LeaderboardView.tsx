import { useMemo, useState } from 'react';
import {
  COMBO_GROUP_META,
  ComboGroupId,
  ExperimentCandidateResult,
  ExperimentReport,
  StrategyVariantId,
  VARIANT_META,
} from '../engine/experimentSuite';
import { formatPct } from '../utils/format';

interface LeaderboardViewProps {
  report: ExperimentReport;
}

type SortKey = 'totalScore' | 'medianFinalKrw' | 'medianMdd' | 'p10FinalKrw' | 'medianTtrDays';

function fmtMan(val: number): string {
  return `${Math.round(val / 10_000).toLocaleString()}만 원`;
}

export function LeaderboardView({ report }: LeaderboardViewProps) {
  const [groupFilter, setGroupFilter] = useState<'all' | ComboGroupId>('all');
  const [variantFilter, setVariantFilter] = useState<'all' | StrategyVariantId>('all');
  const [passOnly, setPassOnly] = useState(true);
  const [sortBy, setSortBy] = useState<SortKey>('totalScore');
  const [selected, setSelected] = useState<ExperimentCandidateResult>(report.candidates[0]);

  const rows = useMemo(() => {
    const filtered = report.candidates.filter((c) => {
      if (passOnly && !c.passedHardFilter) return false;
      if (groupFilter !== 'all' && c.group !== groupFilter) return false;
      if (variantFilter !== 'all' && c.variant !== variantFilter) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'medianMdd') return b.medianMdd - a.medianMdd; // closer to 0 first
      if (sortBy === 'medianTtrDays') return a.medianTtrDays - b.medianTtrDays;
      return b[sortBy] - a[sortBy];
    });
  }, [report.candidates, groupFilter, variantFilter, passOnly, sortBy]);

  return (
    <div className="space-y-4">
      {/* Clean filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1f2a40] bg-[#131a2a] p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value as 'all' | ComboGroupId)}
            className="rounded-lg border border-[#24324d] bg-[#0b0f19] px-3 py-1.5 text-slate-100"
          >
            <option value="all">전체 자산 조합</option>
            {(Object.keys(COMBO_GROUP_META) as ComboGroupId[]).map((g) => (
              <option key={g} value={g}>
                {COMBO_GROUP_META[g].shortLabel}
              </option>
            ))}
          </select>

          <select
            value={variantFilter}
            onChange={(e) => setVariantFilter(e.target.value as 'all' | StrategyVariantId)}
            className="rounded-lg border border-[#24324d] bg-[#0b0f19] px-3 py-1.5 text-slate-100"
          >
            <option value="all">전체 리밸런싱 규칙</option>
            {(Object.keys(VARIANT_META) as StrategyVariantId[]).map((v) => (
              <option key={v} value={v}>
                {VARIANT_META[v].label}
              </option>
            ))}
          </select>

          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#24324d] bg-[#0b0f19] px-3 py-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={passOnly}
              onChange={(e) => setPassOnly(e.target.checked)}
              className="accent-emerald-500"
            />
            <span>PASS(연 18회 이하)만 보기</span>
          </label>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-400">정렬:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-lg border border-[#24324d] bg-[#0b0f19] px-3 py-1.5 text-slate-100"
          >
            <option value="totalScore">종합점수순 (100점)</option>
            <option value="medianFinalKrw">5년 중앙금액순</option>
            <option value="p10FinalKrw">하위 10% 최악방어순</option>
            <option value="medianMdd">낙폭(MDD) 방어순</option>
            <option value="medianTtrDays">회복기간(TTR) 최단순</option>
          </select>
        </div>
      </div>

      {/* Selected Detail Banner */}
      {selected && (
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-sky-500/40 bg-sky-500/10 p-4 text-xs sm:grid-cols-3 lg:grid-cols-6 tabular-nums">
          <div className="col-span-2 sm:col-span-3 lg:col-span-2">
            <div className="text-[10px] font-semibold uppercase text-sky-300">선택 조합 상세</div>
            <div className="mt-0.5 text-sm font-bold text-white">{selected.fullName}</div>
            <div className="mt-0.5 text-[11px] text-slate-300">
              비교군1 승률 {selected.winRateVsBm1.toFixed(0)}% · 비교군2 승률 {selected.winRateVsBm2.toFixed(0)}%
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">5년 중앙값 (원금 1,000만)</div>
            <div className="text-base font-bold text-white">{fmtMan(selected.medianFinalKrw)}</div>
            <div className="text-[10px] text-sky-300">CAGR {formatPct(selected.medianCagr, 2)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">하위 10% 최악 시점</div>
            <div className="text-base font-bold text-amber-300">{fmtMan(selected.p10FinalKrw)}</div>
            <div className="text-[10px] text-slate-400">CAGR {formatPct(selected.p10Cagr, 2)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">MDD / TTR</div>
            <div className="text-base font-bold text-rose-300">{formatPct(selected.medianMdd, 1)}</div>
            <div className="text-[10px] text-slate-300">회복 {selected.medianTtrDays}일</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">종합점수 / 연 횟수</div>
            <div className="text-base font-bold text-emerald-300">{selected.totalScore.toFixed(1)}점</div>
            <div className="text-[10px] text-slate-300">연 {selected.meanAnnualRebalances.toFixed(1)}회</div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#1f2a40] bg-[#131a2a]">
        <table className="w-full min-w-[920px] text-left text-xs tabular-nums">
          <thead className="border-b border-[#1f2a40] bg-[#0e1422] text-[11px] text-slate-400">
            <tr>
              <th className="px-3 py-3 text-center">순위</th>
              <th className="px-3 py-3">자산 조합 · 비중</th>
              <th className="px-3 py-3">리밸런싱 방식</th>
              <th className="px-3 py-3 text-right">종합점수</th>
              <th className="px-3 py-3 text-right">5년 중앙값</th>
              <th className="px-3 py-3 text-right">하위 10% 최악</th>
              <th className="px-3 py-3 text-right">CAGR</th>
              <th className="px-3 py-3 text-right">MDD</th>
              <th className="px-3 py-3 text-right">TTR</th>
              <th className="px-3 py-3 text-right">연 횟수</th>
              <th className="px-3 py-3 text-right">BM2 승률</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1a2438]">
            {rows.map((c, idx) => {
              const isSel = selected?.id === c.id;
              return (
                <tr
                  key={c.id}
                  onClick={() => setSelected(c)}
                  className={`cursor-pointer transition ${
                    isSel ? 'bg-sky-500/15' : 'hover:bg-[#182135]'
                  }`}
                >
                  <td className="px-3 py-2.5 text-center font-mono text-slate-400">{idx + 1}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2 font-medium text-white">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: COMBO_GROUP_META[c.group].color }}
                      />
                      <span>{c.groupLabel}</span>
                      <span className="rounded bg-[#1f2a40] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                        {c.allocLabel}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-300">{c.variantLabel}</td>
                  <td className="px-3 py-2.5 text-right font-bold text-amber-300">
                    {c.passedHardFilter ? `${c.totalScore.toFixed(1)}` : '-'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-white">{fmtMan(c.medianFinalKrw)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-300">{fmtMan(c.p10FinalKrw)}</td>
                  <td className="px-3 py-2.5 text-right text-sky-300">{formatPct(c.medianCagr, 1)}</td>
                  <td className="px-3 py-2.5 text-right text-rose-300">{formatPct(c.medianMdd, 1)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-300">{c.medianTtrDays}일</td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        c.passedHardFilter
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {c.meanAnnualRebalances.toFixed(1)}회
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right text-emerald-300">{c.winRateVsBm2.toFixed(0)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
