import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Landmark, Trash2, Upload } from 'lucide-react';
import { runAccountTaxComparison, runRollingWindowBacktest } from '../engine/analytics';
import { buildDateEpochs, runSingleBacktest } from '../engine/backtestEngine';
import { BacktestConfig, Indicators, MarketData, SavedStrategy } from '../types/backtest';
import { downsampleIndices, formatKrwCompact, formatNum, formatPct } from '../utils/format';

interface ComparisonTabProps {
  data: MarketData;
  indicators: Indicators;
  config: BacktestConfig;
  savedStrategies: SavedStrategy[];
  onLoadStrategy: (s: SavedStrategy) => void;
  onDeleteStrategy: (id: string) => void;
}

export function ComparisonTab({
  data,
  indicators,
  config,
  savedStrategies,
  onLoadStrategy,
  onDeleteStrategy,
}: ComparisonTabProps) {
  const strategyRuns = useMemo(() => {
    const epochs = buildDateEpochs(data.dates);
    return savedStrategies.map((s) => {
      const alignedCfg: BacktestConfig = {
        ...s.config,
        startDate: config.startDate,
        endDate: config.endDate,
        currency: config.currency,
        initialCapital: config.initialCapital,
        monthlyContribution: config.monthlyContribution,
      };
      return {
        saved: s,
        result: runSingleBacktest(data, indicators, alignedCfg, s.name),
        rolling5Y: runRollingWindowBacktest(data, indicators, alignedCfg, 5, 'quarterly', epochs, true),
      };
    });
  }, [
    savedStrategies,
    data,
    indicators,
    config.startDate,
    config.endDate,
    config.currency,
    config.initialCapital,
    config.monthlyContribution,
  ]);

  const overlayChartData = useMemo(() => {
    if (strategyRuns.length === 0) return [];
    const baseLen = strategyRuns[0].result.series.length;
    const idxs = downsampleIndices(baseLen, 240);
    return idxs.map((k) => {
      const row: Record<string, string | number> = {
        date: strategyRuns[0].result.series[k].date,
      };
      strategyRuns.forEach((sr) => {
        const pt = sr.result.series[Math.min(k, sr.result.series.length - 1)];
        row[sr.saved.id] = Math.round(pt.valueAfterTax);
      });
      return row;
    });
  }, [strategyRuns]);

  const taxSim = useMemo(() => runAccountTaxComparison(data, indicators, config), [data, indicators, config]);

  const taxChartData = taxSim.map((t) => ({
    name: t.label.replace(' (', '\n('),
    finalVal: Math.round(t.metrics.finalValueAfterTax),
  }));

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
        <div>
          <h2 className="text-sm font-semibold text-white">
            핵심 3종 조합(40:40:20) 및 저장 전략 비교 ({strategyRuns.length}개)
          </h2>
          <p className="text-[11px] text-slate-400">
            누적 곡선은 현재 선택 기간({config.startDate} ~ {config.endDate}) 기준, 표의 <strong>5년 롤링 중앙값</strong>은 전체 25년+ 데이터 기준 공정 비교입니다.
          </p>
        </div>

        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={overlayChartData} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
              <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 10 }} minTickGap={45} />
              <YAxis
                scale="log"
                domain={['auto', 'auto']}
                tick={{ fill: '#64748b', fontSize: 10 }}
                tickFormatter={(v) => formatKrwCompact(Number(v), config.currency)}
                width={78}
              />
              <Tooltip
                contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 11 }}
                formatter={(v: number, id: string) => {
                  const found = strategyRuns.find((sr) => sr.saved.id === id);
                  return [formatKrwCompact(v, config.currency), found?.saved.name || id];
                }}
              />
              {strategyRuns.map((sr) => (
                <Line
                  key={sr.saved.id}
                  type="monotone"
                  dataKey={sr.saved.id}
                  stroke={sr.saved.color}
                  strokeWidth={2}
                  dot={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="border-b border-[#1f2a40] bg-[#0e1422] text-[11px] text-slate-400">
              <tr>
                <th className="px-3 py-2.5">전략명</th>
                <th className="px-3 py-2.5 text-right">전체 CAGR</th>
                <th className="px-3 py-2.5 text-right">전체 MDD</th>
                <th className="px-3 py-2.5 text-right">5년롤링 중앙CAGR</th>
                <th className="px-3 py-2.5 text-right">5년롤링 MDD</th>
                <th className="px-3 py-2.5 text-right">5년롤링 TTR</th>
                <th className="px-3 py-2.5 text-right">연 횟수 (≤18)</th>
                <th className="px-3 py-2.5 text-right">배당세 누수</th>
                <th className="px-3 py-2.5 text-right">세후 최종자산</th>
                <th className="px-3 py-2.5 text-right">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1a2438] tabular-nums">
              {strategyRuns.map(({ saved, result, rolling5Y }) => (
                <tr key={saved.id} className="hover:bg-[#182135]">
                  <td className="px-3 py-2.5 font-medium text-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: saved.color }} />
                      <span>{saved.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-sky-400">{formatPct(result.metrics.cagr, 2)}</td>
                  <td className="px-3 py-2.5 text-right text-rose-400">{formatPct(result.metrics.mdd, 2)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-sky-300">
                    {formatPct(rolling5Y.medianCagr, 2)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-rose-300">{formatPct(rolling5Y.medianMdd, 2)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-300">{rolling5Y.medianTtrDays}일</td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        rolling5Y.passedHardFilter
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {formatNum(rolling5Y.meanAnnualRebalances, 1)}회 {rolling5Y.passedHardFilter ? 'PASS' : 'FAIL'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right text-amber-300">
                    {formatKrwCompact(result.metrics.totalDividendTax, config.currency)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold text-white">
                    {formatKrwCompact(result.metrics.finalValueAfterTax, config.currency)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => onLoadStrategy(saved)}
                        className="rounded bg-[#1f2a40] p-1 text-sky-300 hover:bg-sky-500/20"
                        title="이 전략 불러오기"
                      >
                        <Upload className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteStrategy(saved.id)}
                        className="rounded bg-[#1f2a40] p-1 text-rose-300 hover:bg-rose-500/20"
                        title="삭제"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Account Tax 5-Way Simulator */}
      <div className="space-y-3 rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
        <div className="flex items-center gap-2">
          <Landmark className="h-4 w-4 text-purple-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">계좌별 절세 시뮬레이터 (연금저축 vs ISA vs 일반 해외주식)</h2>
            <p className="text-[11px] text-slate-400">
              현재 활성 전략(<strong>{config.name}</strong>)을 5가지 세제 환경에 동일 적용한 세후 수령액 비교
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={taxChartData} margin={{ top: 8, right: 16, left: 10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} interval={0} />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  tickFormatter={(v) => formatKrwCompact(Number(v), config.currency)}
                  width={78}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 11 }}
                  formatter={(v: number) => [formatKrwCompact(v, config.currency), '세후 최종자산']}
                />
                <Bar dataKey="finalVal" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1f2a40] bg-[#0e1422] text-[11px] text-slate-400">
                <tr>
                  <th className="px-3 py-2">계좌 유형</th>
                  <th className="px-3 py-2 text-right">배당세</th>
                  <th className="px-3 py-2 text-right">양도/종료세</th>
                  <th className="px-3 py-2 text-right">세후 자산</th>
                  <th className="px-3 py-2 text-right">일반계좌 대비</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a2438] tabular-nums">
                {taxSim.map((item) => (
                  <tr key={item.label} className="hover:bg-[#182135]">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-100">{item.label}</div>
                      <div className="text-[10px] text-slate-400">{item.taxRuleSummary}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right text-amber-300/90">
                      {formatKrwCompact(item.metrics.totalDividendTax, config.currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-rose-300">
                      {formatKrwCompact(item.metrics.totalCapitalGainsTax, config.currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-white">
                      {formatKrwCompact(item.metrics.finalValueAfterTax, config.currency)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-semibold ${
                        item.netAdvantageVsGeneral > 0
                          ? 'text-emerald-400'
                          : item.netAdvantageVsGeneral < 0
                          ? 'text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {item.netAdvantageVsGeneral === 0
                        ? '기준'
                        : `${item.netAdvantageVsGeneral > 0 ? '+' : ''}${formatKrwCompact(
                            item.netAdvantageVsGeneral,
                            config.currency,
                          )}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
