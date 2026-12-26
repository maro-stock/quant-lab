import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ALL_ASSETS,
  ALL_REGIMES,
  ASSET_META,
  BacktestConfig,
  FullBacktestOutput,
  Indicators,
  MarketData,
  REGIME_META,
  RebalanceReason,
} from '../types/backtest';
import {
  downsampleIndices,
  formatKrwCompact,
  formatNum,
  formatPct,
  formatRecoveryDays,
} from '../utils/format';

interface DashboardTabProps {
  output: FullBacktestOutput;
  data: MarketData;
  indicators: Indicators;
  config: BacktestConfig;
}

type SignalView = 'vixRatio' | 'trendDisp' | 'vix' | 'drawdown' | 'usdkrw';

const REASON_LABELS: Record<RebalanceReason, { text: string; badge: string }> = {
  stage1_vanguard: { text: '1단 200/175', badge: 'bg-indigo-500/20 text-indigo-300' },
  stage2_q1_panic: { text: 'Q1 단기패닉', badge: 'bg-emerald-500/20 text-emerald-300' },
  stage2_q2_deep: { text: 'Q2 깊은낙폭', badge: 'bg-teal-500/25 text-teal-200' },
  stage2_q2_defend: { text: 'Q2 방어전환', badge: 'bg-rose-500/20 text-rose-300' },
  stage2_q3_breakout: { text: 'Q3 돌파투입', badge: 'bg-sky-500/20 text-sky-300' },
  stage2_q4_calm: { text: 'Q4 강세복귀', badge: 'bg-purple-500/20 text-purple-300' },
  calendar: { text: '정기 리밸런싱', badge: 'bg-slate-500/25 text-slate-300' },
};

export function DashboardTab({ output, data, indicators, config }: DashboardTabProps) {
  const [logScale, setLogScale] = useState(true);
  const [signalView, setSignalView] = useState<SignalView>('vixRatio');
  const [reasonFilter, setReasonFilter] = useState<string>('all');

  const { strategy, bm100Equity, bmStaticBase, bmMonthly } = output;

  const equityChartData = useMemo(() => {
    const idxs = downsampleIndices(strategy.series.length, 280);
    return idxs.map((k) => {
      const s = strategy.series[k];
      const b1 = bm100Equity.series[k];
      const b2 = bmStaticBase.series[k];
      const b3 = bmMonthly.series[k];
      return {
        date: s.date,
        strategy: Math.round(s.valueAfterTax),
        bm100: Math.round(b1.valueAfterTax),
        bmStatic: Math.round(b2.valueAfterTax),
        bmMonthly: Math.round(b3.valueAfterTax),
        ddStrategy: Number(s.drawdownPct.toFixed(2)),
        ddBm100: Number(b1.drawdownPct.toFixed(2)),
      };
    });
  }, [strategy, bm100Equity, bmStaticBase, bmMonthly]);

  const activeAssets = useMemo(
    () => ALL_ASSETS.filter((a) => config.weights[a] > 0 || strategy.series.some((pt) => pt.weights[a] > 0.5)),
    [config.weights, strategy.series],
  );

  const weightChartData = useMemo(() => {
    const idxs = downsampleIndices(strategy.series.length, 220);
    return idxs.map((k) => {
      const pt = strategy.series[k];
      const row: Record<string, string | number> = { date: pt.date };
      for (const a of activeAssets) row[a] = Number(pt.weights[a].toFixed(1));
      return row;
    });
  }, [strategy.series, activeAssets]);

  const signalChartData = useMemo(() => {
    const idxs = downsampleIndices(strategy.series.length, 240);
    return idxs.map((k) => {
      const dIdx = strategy.series[k].idx;
      let val: number | null = null;
      if (signalView === 'vixRatio') val = indicators.vixRatio[dIdx];
      else if (signalView === 'trendDisp')
        val =
          config.stage2.trendIndex === 'spy'
            ? indicators.spyDisparity200[dIdx]
            : indicators.qqqDisparity200[dIdx];
      else if (signalView === 'vix') val = data.macro.vix[dIdx];
      else if (signalView === 'drawdown')
        val =
          config.stage2.trendIndex === 'spy'
            ? indicators.spyDrawdownExpanding[dIdx]
            : indicators.qqqDrawdownExpanding[dIdx];
      else val = data.macro.usdkrw[dIdx];
      return {
        date: data.dates[dIdx],
        value: val !== null && Number.isFinite(val) ? Number(val.toFixed(2)) : null,
      };
    });
  }, [strategy.series, data, indicators, signalView, config.stage2.trendIndex]);

  const signalRefLines = useMemo(() => {
    if (signalView === 'vixRatio')
      return [
        { y: config.stage2.vixRatioEntry, color: '#ef4444', label: `백워데이션 진입 ${config.stage2.vixRatioEntry}` },
        { y: config.stage2.vixRatioExit, color: '#10b981', label: `콘탱고 해제 ${config.stage2.vixRatioExit}` },
      ];
    if (signalView === 'trendDisp')
      return [
        { y: config.stage2.trendBufferPct, color: '#10b981', label: `+${config.stage2.trendBufferPct}% 돌파` },
        { y: -config.stage2.trendBufferPct, color: '#ef4444', label: `-${config.stage2.trendBufferPct}% 하회` },
      ];
    if (signalView === 'vix')
      return [{ y: 25, color: '#f59e0b', label: '급락장 슬리피지 할증 (VIX 25)' }];
    if (signalView === 'drawdown')
      return [{ y: config.stage2.q2DeepDdPct, color: '#ef4444', label: `Q2 깊은낙폭 ${config.stage2.q2DeepDdPct}%` }];
    return [];
  }, [signalView, config.stage2]);

  const filteredEvents = useMemo(() => {
    if (reasonFilter === 'all') return strategy.events;
    return strategy.events.filter((e) => e.reason === reasonFilter);
  }, [strategy.events, reasonFilter]);

  const totalRegimeDays = ALL_REGIMES.reduce((s, r) => s + strategy.metrics.regimeStats[r].days, 0) || 1;
  const alphaVsBm1 = strategy.metrics.cagr - bm100Equity.metrics.cagr;
  const alphaVsBm2 = strategy.metrics.cagr - bmStaticBase.metrics.cagr;

  const kpiRows = [
    { label: '내 전략 (2단 기어)', res: strategy, highlight: true, badgeColor: 'bg-sky-500' },
    { label: '비교군 1 (50:50 거치, 현금없음)', res: bm100Equity, highlight: false, badgeColor: 'bg-slate-400' },
    { label: '비교군 2 (40:40:20 거치, 무조정)', res: bmStaticBase, highlight: false, badgeColor: 'bg-amber-500' },
    { label: '참고 (월말 1회 달력)', res: bmMonthly, highlight: false, badgeColor: 'bg-purple-400' },
  ];

  return (
    <div className="space-y-4">
      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
          <div className="text-[11px] font-medium text-slate-400">연평균 수익률 (CAGR)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-sky-400 tabular-nums">
              {formatPct(strategy.metrics.cagr, 2)}
            </span>
            <span className="text-[11px] text-slate-400">{strategy.metrics.years.toFixed(1)}년</span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-2 text-[11px] tabular-nums">
            <span className={alphaVsBm1 >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              비교군1 {formatPct(alphaVsBm1, 2, true)}p
            </span>
            <span className={alphaVsBm2 >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              비교군2 {formatPct(alphaVsBm2, 2, true)}p
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
          <div className="text-[11px] font-medium text-slate-400">최대 낙폭 (MDD) · TTR</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-400 tabular-nums">
              {formatPct(strategy.metrics.mdd, 2)}
            </span>
            <span className="text-[11px] text-slate-400">칼마 {formatNum(strategy.metrics.calmar, 2)}</span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-400 tabular-nums">
            TTR: {formatRecoveryDays(strategy.metrics.maxRecoveryDays, strategy.metrics.isCurrentlyUnderwater)}
          </div>
        </div>

        <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
          <div className="text-[11px] font-medium text-slate-400">리밸런싱 빈도 (하드필터 ≤18회/년)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold tabular-nums ${
                strategy.metrics.passedHardFilter ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {strategy.metrics.annualRebalances.toFixed(1)}회/년
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                strategy.metrics.passedHardFilter
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              {strategy.metrics.passedHardFilter ? 'PASS' : 'FAIL'}
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-400 tabular-nums">
            총 {strategy.metrics.rebalanceCount}회 · 연 회전율 {formatPct(strategy.metrics.annualTurnover, 1)}
          </div>
        </div>

        <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
          <div className="text-[11px] font-medium text-slate-400">세후 자산 / 거래·배당 누수</div>
          <div className="mt-1 text-xl font-bold text-white tabular-nums">
            {formatKrwCompact(strategy.metrics.finalValueAfterTax, config.currency)}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-400 tabular-nums">
            거래 {formatKrwCompact(strategy.metrics.totalTradingCost, config.currency)} · 배당세{' '}
            {formatKrwCompact(strategy.metrics.totalDividendTax, config.currency)}
          </div>
        </div>
      </div>

      {/* 2x2 Regime Matrix Occupancy Card */}
      {config.stage2.enabled && (
        <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              2단 기어 · 200MA × VIX/VIX3M 2×2 국면 체류 현황 ({config.stage2.trendIndex.toUpperCase()} 기준)
            </h2>
            <span className="text-[11px] text-slate-400">
              버퍼 ±{config.stage2.trendBufferPct}% ({config.stage2.trendConfirmDays}일 확인) · VIX/VIX3M &gt;
              {config.stage2.vixRatioEntry} / &lt;{config.stage2.vixRatioExit}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
            {ALL_REGIMES.map((r) => {
              const meta = REGIME_META[r];
              const stat = strategy.metrics.regimeStats[r];
              const pct = (stat.days / totalRegimeDays) * 100;
              return (
                <div key={r} className={`rounded-lg border p-2.5 ${meta.bgClass}`}>
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span style={{ color: meta.color }}>{meta.shortLabel}</span>
                    <span className="font-mono text-white tabular-nums">{pct.toFixed(1)}%</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-300">{meta.label}</div>
                  <div className="mt-1.5 text-[10px] text-slate-400">{meta.action}</div>
                  <div className="mt-1 text-[10px] font-medium text-slate-200 tabular-nums">
                    {stat.days.toLocaleString()}일 · 리밸런싱 {stat.rebalances}회
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mandatory Benchmarks Matrix */}
      <div className="overflow-x-auto rounded-xl border border-[#1f2a40] bg-[#131a2a]">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead>
            <tr className="border-b border-[#1f2a40] bg-[#0e1422] text-[11px] text-slate-400">
              <th className="px-4 py-2.5 font-medium">전략 / 비교군</th>
              <th className="px-3 py-2.5 text-right font-medium">CAGR</th>
              <th className="px-3 py-2.5 text-right font-medium">MDD</th>
              <th className="px-3 py-2.5 text-right font-medium">TTR (Open DD 포함)</th>
              <th className="px-3 py-2.5 text-right font-medium">소르티노</th>
              <th className="px-3 py-2.5 text-right font-medium">칼마</th>
              <th className="px-3 py-2.5 text-right font-medium">연 횟수</th>
              <th className="px-3 py-2.5 text-right font-medium">거래비용</th>
              <th className="px-3 py-2.5 text-right font-medium">배당/양도세</th>
              <th className="px-4 py-2.5 text-right font-medium">세후 자산</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1a2438] tabular-nums">
            {kpiRows.map(({ label, res, highlight, badgeColor }) => (
              <tr
                key={label}
                className={highlight ? 'bg-sky-500/5 font-medium text-white' : 'text-slate-300 hover:bg-[#182135]'}
              >
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${badgeColor}`} />
                    <span>{label}</span>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right text-sky-300">{formatPct(res.metrics.cagr, 2)}</td>
                <td className="px-3 py-2.5 text-right text-rose-400">{formatPct(res.metrics.mdd, 2)}</td>
                <td className="px-3 py-2.5 text-right text-slate-300">
                  {formatRecoveryDays(res.metrics.maxRecoveryDays, res.metrics.isCurrentlyUnderwater)}
                </td>
                <td className="px-3 py-2.5 text-right text-emerald-300">{formatNum(res.metrics.sortino, 2)}</td>
                <td className="px-3 py-2.5 text-right">{formatNum(res.metrics.calmar, 2)}</td>
                <td className="px-3 py-2.5 text-right">{res.metrics.annualRebalances.toFixed(1)}회</td>
                <td className="px-3 py-2.5 text-right text-slate-400">
                  {formatKrwCompact(res.metrics.totalTradingCost, config.currency)}
                </td>
                <td className="px-3 py-2.5 text-right text-amber-300">
                  {formatKrwCompact(res.metrics.totalDividendTax + res.metrics.totalCapitalGainsTax, config.currency)}
                </td>
                <td className="px-4 py-2.5 text-right font-semibold">
                  {formatKrwCompact(res.metrics.finalValueAfterTax, config.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Equity Curve */}
      <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">누적 자산 곡선 (세후 · 환율 · 동적 비용 반영)</h2>
            <p className="text-[11px] text-slate-400">
              {strategy.series[0]?.date} ~ {strategy.series[strategy.series.length - 1]?.date} ({config.currency}) ·{' '}
              {config.costModel.terDataMode === 'domestic_adjusted'
                ? '국내 수정주가 (추가 TER 0%)'
                : '합성 US×FX (일할 TER 차감)'}
            </p>
          </div>
          <div className="flex overflow-hidden rounded-lg border border-[#1f2a40] bg-[#0b0f19] text-[11px]">
            <button
              onClick={() => setLogScale(true)}
              className={`px-2.5 py-1 ${logScale ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'}`}
            >
              로그 스케일
            </button>
            <button
              onClick={() => setLogScale(false)}
              className={`border-l border-[#1f2a40] px-2.5 py-1 ${!logScale ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'}`}
            >
              선형 스케일
            </button>
          </div>
        </div>
        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={equityChartData} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
              <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} minTickGap={45} />
              <YAxis
                scale={logScale ? 'log' : 'auto'}
                domain={logScale ? ['auto', 'auto'] : [0, 'auto']}
                tick={{ fill: '#64748b', fontSize: 11 }}
                tickFormatter={(v) => formatKrwCompact(Number(v), config.currency)}
                width={78}
              />
              <Tooltip
                contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 12 }}
                formatter={(val: number, name: string) => {
                  const labels: Record<string, string> = {
                    strategy: '내 전략 (2단 기어)',
                    bm100: '비교군 1 (50:50 거치)',
                    bmStatic: '비교군 2 (40:40:20 거치)',
                    bmMonthly: '참고 (월말 달력)',
                  };
                  return [formatKrwCompact(val, config.currency), labels[name] || name];
                }}
              />
              <Line type="monotone" dataKey="strategy" stroke="#38bdf8" strokeWidth={2.4} dot={false} />
              <Line type="monotone" dataKey="bm100" stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
              <Line type="monotone" dataKey="bmStatic" stroke="#f59e0b" strokeWidth={1.5} dot={false} />
              <Line type="monotone" dataKey="bmMonthly" stroke="#a78bfa" strokeWidth={1.3} strokeDasharray="2 2" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Drawdown + Dynamic Weights */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
          <h3 className="mb-2 text-sm font-semibold text-white">고점 대비 낙폭 (Underwater Drawdown)</h3>
          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={equityChartData} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
                <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 10 }} minTickGap={45} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} tickFormatter={(v) => `${v}%`} width={48} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 11 }}
                  formatter={(v: number, n: string) => [`${v.toFixed(2)}%`, n === 'ddStrategy' ? '내 전략' : '비교군 1 (50:50)']}
                />
                <Area type="monotone" dataKey="ddBm100" stroke="#64748b" fill="#64748b" fillOpacity={0.12} strokeWidth={1} />
                <Area type="monotone" dataKey="ddStrategy" stroke="#f43f5e" fill="#f43f5e" fillOpacity={0.28} strokeWidth={1.6} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
          <h3 className="mb-2 text-sm font-semibold text-white">실제 자산 비중 변화 (CD 총알 투입·재장전)</h3>
          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weightChartData} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
                <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 10 }} minTickGap={45} />
                <YAxis domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} tickFormatter={(v) => `${v}%`} width={44} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 11 }}
                  formatter={(v: number, n: string) => [`${v}%`, ASSET_META[n as keyof typeof ASSET_META]?.shortName || n]}
                />
                {activeAssets.map((a) => (
                  <Area
                    key={a}
                    type="monotone"
                    stackId="1"
                    dataKey={a}
                    stroke={ASSET_META[a].color}
                    fill={ASSET_META[a].color}
                    fillOpacity={0.78}
                    strokeWidth={0.5}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Signal Monitor */}
      <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">2단 기어 핵심 지표 & 슈미트 트리거 임계선</h3>
          <div className="flex flex-wrap gap-1 text-[11px]">
            {(
              [
                ['vixRatio', 'VIX/VIX3M'],
                ['trendDisp', `${config.stage2.trendIndex.toUpperCase()} 200MA 이격`],
                ['vix', 'VIX (할증 기준)'],
                ['drawdown', `${config.stage2.trendIndex.toUpperCase()} 낙폭`],
                ['usdkrw', '원/달러 환율'],
              ] as [SignalView, string][]
            ).map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => setSignalView(id)}
                className={`rounded-md border px-2.5 py-1 transition ${
                  signalView === id
                    ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                    : 'border-[#1f2a40] bg-[#0b0f19] text-slate-400 hover:text-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="h-[210px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={signalChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
              <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 10 }} minTickGap={45} />
              <YAxis tick={{ fill: '#64748b', fontSize: 10 }} width={52} domain={['auto', 'auto']} />
              <Tooltip
                contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 11 }}
              />
              {signalRefLines.map((rl) => (
                <ReferenceLine
                  key={rl.label}
                  y={rl.y}
                  stroke={rl.color}
                  strokeDasharray="4 4"
                  label={{ value: rl.label, fill: rl.color, fontSize: 10, position: 'insideTopRight' }}
                />
              ))}
              <Line type="monotone" dataKey="value" stroke="#38bdf8" strokeWidth={1.6} dot={false} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Event Log */}
      <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">리밸런싱 & 기어 변속 로그 ({filteredEvents.length}건)</h3>
            <p className="text-[11px] text-slate-400">전일(t-1) 지표 확정 → 당일(t) 종가 체결 · 적용 편도 수수료+슬리피지 실측 표기</p>
          </div>
          <select
            value={reasonFilter}
            onChange={(e) => setReasonFilter(e.target.value)}
            className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2.5 py-1 text-xs text-slate-200"
          >
            <option value="all">전체 이벤트</option>
            <option value="stage1_vanguard">1단 200/175</option>
            <option value="stage2_q1_panic">Q1 단기패닉</option>
            <option value="stage2_q2_deep">Q2 깊은낙폭</option>
            <option value="stage2_q2_defend">Q2 방어전환</option>
            <option value="stage2_q3_breakout">Q3 돌파투입</option>
            <option value="stage2_q4_calm">Q4 강세복귀</option>
            <option value="calendar">정기 리밸런싱</option>
          </select>
        </div>

        <div className="max-h-[260px] overflow-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="sticky top-0 bg-[#0e1422] text-[11px] text-slate-400">
              <tr>
                <th className="px-3 py-2">일자</th>
                <th className="px-3 py-2">유형</th>
                <th className="px-3 py-2">사유 및 신호 상세</th>
                <th className="px-3 py-2 text-right">편도 회전율</th>
                <th className="px-3 py-2 text-right">적용 편도비용</th>
                <th className="px-3 py-2 text-right">거래비용</th>
                <th className="px-3 py-2 text-right">체결 후 자산</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1a2438] tabular-nums">
              {filteredEvents.slice(-100).reverse().map((ev, idx) => {
                const badge = REASON_LABELS[ev.reason];
                return (
                  <tr key={`${ev.date}-${idx}`} className="hover:bg-[#182135]">
                    <td className="px-3 py-2 font-mono text-slate-300">{ev.date}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${badge.badge}`}>
                        {badge.text}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-300">{ev.detail}</td>
                    <td className="px-3 py-2 text-right text-slate-200">{formatPct(ev.turnoverPct, 1)}</td>
                    <td className="px-3 py-2 text-right text-amber-300/90">{ev.effectiveFeePct.toFixed(3)}%</td>
                    <td className="px-3 py-2 text-right text-slate-400">
                      {formatKrwCompact(ev.costKrw, config.currency)}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-200">
                      {formatKrwCompact(ev.portfolioValue, config.currency)}
                    </td>
                  </tr>
                );
              })}
              {filteredEvents.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    선택한 기간 및 조건에서 발생한 리밸런싱 이벤트가 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
