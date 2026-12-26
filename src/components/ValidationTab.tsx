import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Shield, ShieldAlert, ShieldCheck, TrendingUp } from 'lucide-react';
import { HARD_FILTER_MAX_ANNUAL_REBALANCES } from '../data/presets';
import {
  runCrisisStressTests,
  runRollingWindowBacktest,
  runTwoTrackAndSplit,
} from '../engine/analytics';
import {
  BacktestConfig,
  Indicators,
  MarketData,
  RollingSlideMode,
  RollingWindowYears,
} from '../types/backtest';
import { downsampleSeries, formatNum, formatPct, formatRecoveryDays } from '../utils/format';

interface ValidationTabProps {
  data: MarketData;
  indicators: Indicators;
  config: BacktestConfig;
}

export function ValidationTab({ data, indicators, config }: ValidationTabProps) {
  const [splitYear, setSplitYear] = useState(2016);
  const [windowYears, setWindowYears] = useState<RollingWindowYears>(5);
  const [slideMode, setSlideMode] = useState<RollingSlideMode>('monthly');
  const [useFullHistory, setUseFullHistory] = useState(true);

  const rolling = useMemo(
    () => runRollingWindowBacktest(data, indicators, config, windowYears, slideMode, undefined, useFullHistory),
    [data, indicators, config, windowYears, slideMode, useFullHistory],
  );

  const twoTrack = useMemo(
    () => runTwoTrackAndSplit(data, indicators, config, splitYear),
    [data, indicators, config, splitYear],
  );

  const crises = useMemo(
    () => runCrisisStressTests(data, indicators, config),
    [data, indicators, config],
  );

  const rollingChartData = useMemo(() => downsampleSeries(rolling.points, 220), [rolling.points]);

  const trackRows = [
    { label: 'Track 1 · 최근 10년 (2016~봇시장)', d: twoTrack.track10Y },
    { label: `Track 2 · 25년+ (${data.meta.startDate}~)`, d: twoTrack.track25Y },
    { label: `훈련 기간 (In-Sample: ${twoTrack.inSample.range})`, d: { ...twoTrack.inSample, bmMonthly: twoTrack.inSample.bmStatic } },
    { label: `검증 기간 (Out-of-Sample: ${twoTrack.outOfSample.range})`, d: { ...twoTrack.outOfSample, bmMonthly: twoTrack.outOfSample.bmStatic } },
  ];

  return (
    <div className="space-y-4">
      {/* Primary: Rolling Window Backtest */}
      <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                롤링 윈도우 백테스트 (시작/종료 시점 편차 제거)
              </h2>
              <p className="text-[11px] text-slate-400">
                고정 투자 기간({windowYears}년)을 {slideMode === 'monthly' ? '1개월(21거래일)' : '1분기(63거래일)'}씩 이동하며{' '}
                <strong>{rolling.windowCount}개</strong> 구간 전체의 중앙값·하위10%·TTR(Open DD 포함)·승률을 산출합니다.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex overflow-hidden rounded-lg border border-[#1f2a40] bg-[#0b0f19]">
              {([3, 5, 7] as RollingWindowYears[]).map((y, idx) => (
                <button
                  key={y}
                  onClick={() => setWindowYears(y)}
                  className={`px-2.5 py-1 ${idx > 0 ? 'border-l border-[#1f2a40]' : ''} ${
                    windowYears === y ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
                  }`}
                >
                  {y}년
                </button>
              ))}
            </div>

            <div className="flex overflow-hidden rounded-lg border border-[#1f2a40] bg-[#0b0f19]">
              <button
                onClick={() => setSlideMode('monthly')}
                className={`px-2.5 py-1 ${slideMode === 'monthly' ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-400'}`}
              >
                월별 슬라이드
              </button>
              <button
                onClick={() => setSlideMode('quarterly')}
                className={`border-l border-[#1f2a40] px-2.5 py-1 ${
                  slideMode === 'quarterly' ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-400'
                }`}
              >
                분기별
              </button>
            </div>

            <button
              onClick={() => setUseFullHistory((v) => !v)}
              className="rounded-lg border border-[#1f2a40] bg-[#0b0f19] px-2.5 py-1 text-[11px] text-slate-300 hover:border-sky-500/50"
            >
              {useFullHistory ? '전체 25년+ 기준' : '현재 선택기간 기준'}
            </button>
          </div>
        </div>

        {rolling.windowCount === 0 ? (
          <div className="rounded-lg bg-[#0d1320] py-10 text-center text-xs text-slate-400">
            선택된 데이터 기간이 {windowYears}년보다 짧습니다. <strong>전체 25년+ 기준</strong>으로 전환하거나 윈도우 길이를 줄여주세요.
          </div>
        ) : (
          <>
            {/* Summary cards */}
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3 xl:grid-cols-6 tabular-nums">
              <div className="rounded-lg border border-[#1f2a40] bg-[#0d1320] p-2.5">
                <div className="text-[10px] text-slate-400">CAGR 중앙값 / 하위10%</div>
                <div className="mt-0.5 text-sm font-bold text-sky-400">{formatPct(rolling.medianCagr, 2)}</div>
                <div className="text-[10px] text-slate-400">P10: {formatPct(rolling.p10Cagr, 2)}</div>
              </div>
              <div className="rounded-lg border border-[#1f2a40] bg-[#0d1320] p-2.5">
                <div className="text-[10px] text-slate-400">MDD 중앙값 / 하위10%</div>
                <div className="mt-0.5 text-sm font-bold text-rose-400">{formatPct(rolling.medianMdd, 2)}</div>
                <div className="text-[10px] text-slate-400">P10 최악: {formatPct(rolling.p10Mdd, 2)}</div>
              </div>
              <div className="rounded-lg border border-[#1f2a40] bg-[#0d1320] p-2.5">
                <div className="text-[10px] text-slate-400">TTR 중앙값 (Open DD 포함)</div>
                <div className="mt-0.5 text-sm font-bold text-amber-300">{rolling.medianTtrDays.toLocaleString()}일</div>
                <div className="text-[10px] text-slate-400">미회복 비율: {rolling.openDrawdownPct.toFixed(1)}%</div>
              </div>
              <div className="rounded-lg border border-[#1f2a40] bg-[#0d1320] p-2.5">
                <div className="text-[10px] text-slate-400">비교군 1 (50:50) 승률</div>
                <div className="mt-0.5 text-sm font-bold text-emerald-400">{formatPct(rolling.winRateVsBm1, 1)}</div>
                <div className="text-[10px] text-slate-400">BM1 중앙 {formatPct(rolling.bm1MedianCagr, 1)}</div>
              </div>
              <div className="rounded-lg border border-[#1f2a40] bg-[#0d1320] p-2.5">
                <div className="text-[10px] text-slate-400">비교군 2 (40:40:20) 승률</div>
                <div className="mt-0.5 text-sm font-bold text-indigo-300">{formatPct(rolling.winRateVsBm2, 1)}</div>
                <div className="text-[10px] text-slate-400">BM2 중앙 {formatPct(rolling.bm2MedianCagr, 1)}</div>
              </div>
              <div
                className={`rounded-lg border p-2.5 ${
                  rolling.passedHardFilter
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-rose-500/50 bg-rose-500/10'
                }`}
              >
                <div className="flex items-center gap-1 text-[10px] text-slate-300">
                  {rolling.passedHardFilter ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                  )}
                  하드필터 (≤{HARD_FILTER_MAX_ANNUAL_REBALANCES}회/년)
                </div>
                <div className={`mt-0.5 text-sm font-bold ${rolling.passedHardFilter ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {rolling.passedHardFilter ? 'PASS' : 'FAIL 실격'}
                </div>
                <div className="text-[10px] text-slate-300">평균 {rolling.meanAnnualRebalances.toFixed(1)}회/년</div>
              </div>
            </div>

            {/* Rolling CAGR Comparison Chart */}
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={rollingChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
                  <XAxis dataKey="endDate" tick={{ fill: '#64748b', fontSize: 10 }} minTickGap={45} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 10 }} tickFormatter={(v) => `${v}%`} width={48} />
                  <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 11 }}
                    formatter={(v: number, n: string) => [
                      `${v.toFixed(2)}%`,
                      n === 'strategyCagr'
                        ? '내 전략 (2단 기어)'
                        : n === 'bm1Cagr'
                        ? '비교군 1 (50:50 거치)'
                        : '비교군 2 (40:40:20 거치)',
                    ]}
                  />
                  <Line type="monotone" dataKey="strategyCagr" stroke="#38bdf8" strokeWidth={2.2} dot={false} />
                  <Line type="monotone" dataKey="bm1Cagr" stroke="#94a3b8" strokeWidth={1.3} strokeDasharray="4 3" dot={false} />
                  <Line type="monotone" dataKey="bm2Cagr" stroke="#f59e0b" strokeWidth={1.3} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>

      {/* 2-Track & Train/Test Split */}
      <div className="rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">2-Track 검증 & 훈련/검증 기간 분할</h2>
            <p className="text-[11px] text-slate-400">
              최근 10년 알고리즘 봇 시장 튜닝 결과가 25년+ 과거 위기 및 표본 외(Out-of-Sample) 구간에서도 일관되는지 확인
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <span>분할 기준 연도</span>
            <select
              value={splitYear}
              onChange={(e) => setSplitYear(Number(e.target.value))}
              className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1 text-xs text-slate-100"
            >
              {[2010, 2013, 2016, 2018, 2020].map((y) => (
                <option key={y} value={y}>
                  {y}년
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-[#1f2a40] bg-[#0e1422] text-[11px] text-slate-400">
              <tr>
                <th className="px-3 py-2.5">검증 구간</th>
                <th className="px-3 py-2.5 text-right">내 전략 CAGR</th>
                <th className="px-3 py-2.5 text-right">비교군1 CAGR</th>
                <th className="px-3 py-2.5 text-right">비교군2 CAGR</th>
                <th className="px-3 py-2.5 text-right">내 전략 MDD</th>
                <th className="px-3 py-2.5 text-right">비교군1 MDD</th>
                <th className="px-3 py-2.5 text-right">연 횟수</th>
                <th className="px-3 py-2.5 text-right">칼마</th>
                <th className="px-3 py-2.5 text-right">TTR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1a2438] tabular-nums">
              {trackRows.map((row) => (
                <tr key={row.label} className="hover:bg-[#182135]">
                  <td className="px-3 py-2.5 font-medium text-slate-200">{row.label}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-sky-400">{formatPct(row.d.strategy.cagr, 2)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-400">{formatPct(row.d.bm100.cagr, 2)}</td>
                  <td className="px-3 py-2.5 text-right text-amber-300/80">{formatPct(row.d.bmStatic.cagr, 2)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-rose-400">{formatPct(row.d.strategy.mdd, 2)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-400">{formatPct(row.d.bm100.mdd, 2)}</td>
                  <td className="px-3 py-2.5 text-right">{row.d.strategy.annualRebalances.toFixed(1)}회</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(row.d.strategy.calmar, 2)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-400">
                    {formatRecoveryDays(row.d.strategy.maxRecoveryDays, row.d.strategy.isCurrentlyUnderwater)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Crisis Stress Tests */}
      <div>
        <div className="mb-2 flex items-center gap-2">
          <Shield className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-white">역사적 위기 생존 테스트 & 달러 환노출 방패 효과</h2>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {crises.map((c) => {
            const shieldPos = c.fxShieldMddDelta > 0;
            return (
              <div key={c.period.id} className="space-y-2.5 rounded-xl border border-[#1f2a40] bg-[#131a2a] p-4">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white">{c.period.name}</h3>
                    <span className="font-mono text-[10px] text-slate-400">
                      {c.period.startDate} ~ {c.period.endDate}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">{c.period.description}</p>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#0d1320] p-2.5 text-xs tabular-nums">
                  <div>
                    <div className="text-[10px] text-slate-400">내 전략 (KRW 수익률)</div>
                    <div className={`font-bold ${c.strategyKrw.totalReturn >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatPct(c.strategyKrw.totalReturn, 1, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">내 전략 (KRW MDD)</div>
                    <div className="font-bold text-rose-400">{formatPct(c.strategyKrw.mdd, 1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">비교군 1 (50:50 거치)</div>
                    <div className="text-slate-300">
                      {formatPct(c.bm100Krw.totalReturn, 1, true)} / {formatPct(c.bm100Krw.mdd, 1)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">비교군 2 (40:40:20 거치)</div>
                    <div className="text-slate-300">
                      {formatPct(c.bmStaticKrw.totalReturn, 1, true)} / {formatPct(c.bmStaticKrw.mdd, 1)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#1f2a40] pt-2 text-[11px] tabular-nums">
                  <span className="text-slate-400">
                    원/달러:{' '}
                    <strong className={c.fxReturnPct >= 0 ? 'text-emerald-400' : 'text-slate-300'}>
                      {formatPct(c.fxReturnPct, 1, true)}
                    </strong>
                  </span>
                  <span className={`font-semibold ${shieldPos ? 'text-emerald-400' : 'text-amber-300'}`}>
                    환노출 방패 {shieldPos ? '+' : ''}
                    {c.fxShieldMddDelta.toFixed(1)}%p
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
