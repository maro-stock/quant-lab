import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  AlertTriangle,
  Info,
  TrendingDown,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import type {
  AiPredictionReport,
  RiskMetrics,
} from '../types/aiPrediction';

function fmtMan(krw: number): string {
  const abs = Math.abs(krw);
  const sign = krw < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(1)}조 원`;
  if (abs >= 1e8) return `${sign}${(abs / 1e8).toFixed(1)}억 원`;
  return `${sign}${Math.round(abs / 10_000).toLocaleString()}만 원`;
}

function fmtAxisKRW(krw: number): string {
  if (krw >= 1e12) {
    const v = krw / 1e12;
    return v >= 100 ? `${Math.round(v).toLocaleString()}조` : `${v.toFixed(v >= 10 ? 0 : 1)}조`;
  }
  if (krw >= 1e8) {
    const v = krw / 1e8;
    return v >= 100 ? `${Math.round(v).toLocaleString()}억` : `${v.toFixed(v >= 10 ? 0 : 1)}억`;
  }
  return `${Math.round(krw / 10_000).toLocaleString()}만`;
}

function fmtRecoveryMain(days: number, open?: boolean): string {
  return `${days.toLocaleString()}일${open ? '+' : ''}`;
}

function fmtRecoverySub(days: number, open?: boolean): string {
  const yrs = days / 252;
  const approx = days >= 252 ? `약 ${yrs.toFixed(1)}년` : `${Math.max(1, Math.round(days / 21))}개월`;
  return open ? `${approx} · 미회복` : approx;
}

const PHASE_LABEL: Record<string, { text: string; cls: string }> = {
  train: { text: '모의고사(학습)', cls: 'bg-slate-700/60 text-slate-300' },
  test: { text: '실전(검증)', cls: 'bg-rose-500/20 text-rose-300' },
  mixed: { text: '경계 포함', cls: 'bg-amber-500/20 text-amber-300' },
  'n/a': { text: '구간 외', cls: 'bg-slate-800 text-slate-500' },
};

const FEATURE_GROUPS = [
  {
    name: '가격 추세 · 수익률 (7개)',
    items: '1일·5일·20일·60일 수익률, 20일·60일·200일 이동평균선 이격도',
  },
  {
    name: '모멘텀 지표 (2개)',
    items: 'RSI(14), MACD(12,26,9) 히스토그램',
  },
  {
    name: '변동성 · 캔들 (4개)',
    items: '20일 변동성, 단기/중기 변동성 비율(5/20일), 시가 갭, 장중 등락률',
  },
  {
    name: '거시 · 심리 지표 (4개)',
    items: 'VIX 지수, VIX 5일 변화율, 미국 하이일드 스프레드, 원/달러 20일 변화율',
  },
];

export default function AiPredictionApp() {
  const [report, setReport] = useState<AiPredictionReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modeId, setModeId] = useState<string>('split_2018');
  const [withCost, setWithCost] = useState<boolean>(true);
  const [zoomTestOnly, setZoomTestOnly] = useState<boolean>(true);
  const [showRegRf, setShowRegRf] = useState<boolean>(false);
  const [hiddenLines, setHiddenLines] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const load = async () => {
      try {
        let res = await fetch(`../data/ai-prediction-report.json?t=${Date.now()}`);
        if (!res.ok) res = await fetch(`/data/ai-prediction-report.json?t=${Date.now()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json: AiPredictionReport = await res.json();
        setReport(json);
        setModeId(json.defaultModeId || json.modes[0].id);
      } catch (e) {
        setError(e instanceof Error ? e.message : '리포트를 불러오지 못했습니다.');
      }
    };
    load();
  }, []);

  const activeMode = useMemo(
    () => report?.modes.find((m) => m.id === modeId) ?? report?.modes[0] ?? null,
    [report, modeId],
  );

  const variant = activeMode ? (withCost ? activeMode.withCost : activeMode.noCost) : null;
  const chartData = useMemo(() => {
    if (!variant || !activeMode) return [];
    if (activeMode.isWalkForward || zoomTestOnly) return variant.testSeries;
    return variant.fullSeries;
  }, [variant, activeMode, zoomTestOnly]);

  // Nearest sampled date for the ReferenceLine so Recharts always renders it
  const splitLineDate = useMemo(() => {
    if (!activeMode || activeMode.isWalkForward || zoomTestOnly || chartData.length === 0) {
      return null;
    }
    const exact = chartData.find((p) => p.date === activeMode.splitDate);
    if (exact) return exact.date;
    const after = chartData.find((p) => p.date >= activeMode.splitDate);
    return after?.date ?? null;
  }, [activeMode, zoomTestOnly, chartData]);

  const toggleLine = (id: string) => {
    setHiddenLines((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0f19] p-6 text-slate-200">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center text-sm text-rose-200">
          데이터 로딩 오류: {error}
        </div>
      </div>
    );
  }

  if (!report || !activeMode || !variant) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0f19] text-slate-300">
        <div className="space-y-2 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
          <p className="text-sm font-medium">AI 주가 예측 백테스트 결과 불러오는 중...</p>
        </div>
      </div>
    );
  }

  const primaryModels = report.modelsMeta.filter((m) => m.id !== 'rf_reg');
  const regMeta = report.modelsMeta.find((m) => m.id === 'rf_reg')!;
  const visibleMetas = showRegRf ? report.modelsMeta : primaryModels;

  const rfTest = variant.models.rf_deep.test;
  const rfTrain = variant.models.rf_deep.train;
  const mlpTest = variant.models.mlp.test;
  const bhTest = variant.models.buy_hold.test;
  const aiLostToBh = rfTest.cagrPct < bhTest.cagrPct && mlpTest.cagrPct < bhTest.cagrPct;

  const renderRiskCard = (meta: (typeof report.modelsMeta)[number]) => {
    const res = variant.models[meta.id];
    const t: RiskMetrics = res.test;
    const tr = res.train;
    const isAi = meta.role === 'ai' || meta.role === 'ai_reg';

    return (
      <div
        key={meta.id}
        className="flex flex-col justify-between rounded-2xl border border-[#1f2a40] bg-[#111726] p-4 sm:p-5"
        style={{ borderTopColor: meta.color, borderTopWidth: '3px' }}
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">{meta.label}</h3>
              <p className="mt-0.5 text-[11px] text-slate-400">{meta.subtitle}</p>
            </div>
            {isAi && tr && (
              <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                학습 {tr.hitRatePct.toFixed(0)}%→실전 {t.hitRatePct.toFixed(0)}%
              </span>
            )}
          </div>

          {/* Rule 5: MDD & Max Recovery Days FIRST */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-[#1d273c] bg-[#0b101d] p-3">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                최대 낙폭 (MDD)
              </div>
              <div className="mt-0.5 text-xl font-extrabold" style={{ color: meta.color }}>
                {t.mddPct.toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                최대 회복 기간
              </div>
              <div className="mt-0.5 whitespace-nowrap text-lg font-extrabold text-slate-100">
                {fmtRecoveryMain(t.maxRecoveryDays, t.openDrawdown)}
              </div>
              <div className="text-[10px] text-slate-400">
                {fmtRecoverySub(t.maxRecoveryDays, t.openDrawdown)}
              </div>
            </div>
          </div>

          {/* Hit rate & trading activity */}
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-[#161e31] px-2.5 py-2">
              <div className="text-[10px] text-slate-400">실전 방향 적중률</div>
              <div className="mt-0.5 font-bold text-slate-100">{t.hitRatePct.toFixed(1)}%</div>
            </div>
            <div className="rounded-lg bg-[#161e31] px-2.5 py-2">
              <div className="text-[10px] text-slate-400">연 평균 매매</div>
              <div className="mt-0.5 font-bold text-slate-100">
                {t.annualSwitches === 0 ? '0회 (존버)' : `${t.annualSwitches.toFixed(1)}회`}
              </div>
            </div>
          </div>
        </div>

        {/* Returns BELOW MDD & Recovery */}
        <div className="mt-3 border-t border-[#1e293b] pt-3">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] text-slate-400">실전 연복리 / 최종액</span>
            <div className="text-right">
              <span className="text-sm font-bold text-white">{t.cagrPct.toFixed(1)}%</span>
              <span className="ml-1.5 text-[11px] text-slate-400">({fmtMan(t.finalValueKRW)})</span>
            </div>
          </div>
          {withCost && typeof t.costDragKRW === 'number' && t.costDragKRW > 0 && (
            <div className="mt-1 flex items-center justify-between text-[11px] text-rose-300/90">
              <span>거래비용 손실</span>
              <span className="font-semibold">-{fmtMan(t.costDragKRW)}</span>
            </div>
          )}
          {isAi && tr && (
            <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
              <span>모의고사(학습) 성적</span>
              <span>
                MDD {tr.mddPct.toFixed(1)}% · 연 {tr.cagrPct.toFixed(1)}%
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#1f2a40] bg-[#0b0f19]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <a
              href="../"
              className="flex items-center gap-1 rounded-lg border border-[#24324d] bg-[#131a2a] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-sky-500/50 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              실험실 홈
            </a>
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
                <Brain className="h-4 w-4" />
              </div>
              <div>
                <h1 className="text-sm font-bold text-white sm:text-base">
                  AI로 주가 예측, 실전에서 가능할까?
                </h1>
                <p className="text-[11px] text-slate-400">
                  나스닥100({report.configSnapshot.dataStartDate} ~ {report.configSnapshot.dataEndDate}) · 익일 시가 체결 · 원화 환산
                </p>
              </div>
            </div>
          </div>

          <span className="rounded-full border border-[#26334d] bg-[#131a2a] px-2.5 py-1 text-[11px] font-medium text-slate-300">
            초기 1,000만 원 · 배당세 15% · {withCost ? '실제 비용 반영' : '거래비용 0원'}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Verdict Banner */}
        <section className="rounded-2xl border border-rose-500/30 bg-gradient-to-r from-rose-500/10 via-[#131a2a] to-[#111726] p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div className="space-y-1">
              <div className="text-sm font-bold text-white sm:text-base">
                [{activeMode.label}] 핵심 결론:{' '}
                {aiLostToBh
                  ? '모의고사(과거)에선 화려했지만 실전(미래) 적중률은 동전 던지기 수준이었습니다'
                  : '분할 시점을 바꿔 확인해도 AI는 잦은 매매와 거래비용, 비정상성 한계에 직면합니다'}
              </div>
              <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
                {rfTrain ? (
                  <>
                    머신러닝 AI는 학습 구간에서 적중률 <strong className="text-amber-300">{rfTrain.hitRatePct.toFixed(1)}%</strong> · 연복리{' '}
                    <strong className="text-amber-300">{rfTrain.cagrPct.toFixed(1)}%</strong>를 찍었지만, 한 번도 못 본 실전 구간에서는 적중률{' '}
                    <strong className="text-rose-300">{rfTest.hitRatePct.toFixed(1)}%</strong> · MDD{' '}
                    <strong className="text-rose-300">{rfTest.mddPct.toFixed(1)}%</strong>로 무너졌습니다.{' '}
                  </>
                ) : (
                  <>
                    매년 직전 10년 데이터로 AI를 새로 학습시켜도 실전 적중률은{' '}
                    <strong className="text-rose-300">{rfTest.hitRatePct.toFixed(1)}%</strong>(머신러닝) /{' '}
                    <strong className="text-purple-300">{mlpTest.hitRatePct.toFixed(1)}%</strong>(딥러닝)에 머물렀습니다.{' '}
                  </>
                )}
                아래에서 기준 연도를 직접 바꿔가며 체리피킹 여부를 확인해 보세요.
              </p>
            </div>
          </div>
        </section>

        {/* Controls Bar: Split Presets + Cost Toggle + View Toggle */}
        <section className="flex flex-col gap-3 rounded-2xl border border-[#1f2a40] bg-[#111726] p-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="mb-1.5 text-[11px] font-semibold text-slate-400">
              과거 / 미래 분할 시점 (체리피킹 방지용 5종 검증)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {report.modes.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setModeId(m.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    m.id === modeId
                      ? 'bg-sky-500 text-white shadow-sm shadow-sky-500/30'
                      : 'border border-[#24324d] bg-[#0b101d] text-slate-300 hover:border-sky-500/40 hover:text-white'
                  }`}
                >
                  {m.id === 'walk_forward'
                    ? '매년 재학습 (WF)'
                    : m.id.replace('split_', '') + '년 분할'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setWithCost((v) => !v)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                withCost
                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              {withCost ? '실제 비용 ON (수수료·슬리피지)' : '거래비용 0원 (이상향)'}
            </button>

            {!activeMode.isWalkForward && (
              <button
                onClick={() => setZoomTestOnly((v) => !v)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  zoomTestOnly
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                    : 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                }`}
              >
                {zoomTestOnly ? '실전 구간만 보기 (1,000만 시작)' : '모의고사 + 실전 전체 (과적합 포함)'}
              </button>
            )}
          </div>
        </section>

        {/* Risk-First Summary Cards */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <TrendingDown className="h-4 w-4 text-rose-400" />
              실전 검증 구간 핵심 성적표 ({activeMode.testStartDate} ~ {activeMode.testEndDate})
            </h2>
            <button
              onClick={() => setShowRegRf((v) => !v)}
              className="flex items-center gap-1 rounded-lg border border-[#24324d] bg-[#111726] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
            >
              {showRegRf ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              규제 머신러닝 AI (얕은 트리) {showRegRf ? '숨기기' : '함께 보기'}
            </button>
          </div>
          <div className={`grid gap-4 sm:grid-cols-2 ${showRegRf ? 'xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
            {visibleMetas.map(renderRiskCard)}
          </div>
        </section>

        {/* Main Interactive Line Chart */}
        <section className="rounded-2xl border border-[#1f2a40] bg-[#111726] p-4 sm:p-6">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-white">
                {activeMode.isWalkForward
                  ? '매년 재학습 (Walk-Forward) 실전 자산 곡선 (2010~2026)'
                  : zoomTestOnly
                    ? `실전 검증 구간 자산 곡선 (${activeMode.testStartDate} ~ ${activeMode.testEndDate})`
                    : '모의고사(과거 학습) vs 실전 수능(미래 검증) 반전 그래프'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {!activeMode.isWalkForward && !zoomTestOnly
                  ? '초기 1,000만 원 기준 (로그 스케일) · 학습 구간 과적합 폭주로 단위가 억~조 원까지 커집니다'
                  : '실전 시작일 1,000만 원 리베이스 기준 · 범례를 클릭하면 선을 켜고 끌 수 있습니다'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {visibleMetas.map((meta) => {
                const off = !!hiddenLines[meta.id];
                return (
                  <button
                    key={meta.id}
                    onClick={() => toggleLine(meta.id)}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      off
                        ? 'border-[#24324d] bg-[#0b101d] text-slate-500 opacity-60'
                        : 'border-white/10 bg-[#1a2234] text-slate-200'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: off ? '#475569' : meta.color }}
                    />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-[360px] w-full sm:h-[420px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 18, right: 20, left: 6, bottom: 8 }}>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d: string) => d.slice(0, 4)}
                  minTickGap={36}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                />
                <YAxis
                  scale={!activeMode.isWalkForward && !zoomTestOnly ? 'log' : 'auto'}
                  domain={['auto', 'auto']}
                  tickFormatter={(v: number) => fmtAxisKRW(v)}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  width={76}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  labelFormatter={(d: string) => `기준일: ${d}`}
                  formatter={(value: number, name: string) => {
                    const m = report.modelsMeta.find((x) => x.id === name);
                    return [fmtMan(value), m?.label ?? name];
                  }}
                />
                {splitLineDate && (
                  <ReferenceLine
                    x={splitLineDate}
                    stroke="#facc15"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    label={{
                      value: `← 학습 | 실전 (${activeMode.splitDate.slice(0, 4)}) →`,
                      position: 'top',
                      fill: '#fde047',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  />
                )}
                {!hiddenLines.buy_hold && (
                  <Line type="monotone" dataKey="buy_hold" stroke="#10b981" strokeWidth={2.4} dot={false} isAnimationActive={false} />
                )}
                {!hiddenLines.ma200 && (
                  <Line type="monotone" dataKey="ma200" stroke="#38bdf8" strokeWidth={2} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
                )}
                {showRegRf && !hiddenLines.rf_reg && (
                  <Line type="monotone" dataKey="rf_reg" stroke={regMeta.color} strokeWidth={1.8} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
                )}
                {!hiddenLines.mlp && (
                  <Line type="monotone" dataKey="mlp" stroke="#a855f7" strokeWidth={2.1} dot={false} isAnimationActive={false} />
                )}
                {!hiddenLines.rf_deep && (
                  <Line type="monotone" dataKey="rf_deep" stroke="#f43f5e" strokeWidth={2.3} dot={false} isAnimationActive={false} />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Out-of-Sample Rolling Table (Rule 3 & Rule 5: MDD & Recovery FIRST) */}
        <section className="rounded-2xl border border-[#1f2a40] bg-[#111726] p-4 sm:p-6">
          <h2 className="text-base font-bold text-white">
            실전 구간 롤링 백테스트 (3년 롤링 · 1개월 이동)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            단일 시작일 편차를 없앤 결과입니다. <strong>MDD·회복 기간</strong>을 수익률보다 먼저 배치했습니다.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#24324d] text-[11px] text-slate-400">
                  <th className="py-2.5 pr-3">전략</th>
                  <th className="px-2 py-2.5 text-right">구간 수</th>
                  <th className="px-2 py-2.5 text-right text-rose-300">MDD 중앙</th>
                  <th className="px-2 py-2.5 text-right text-rose-400">MDD 하위10%</th>
                  <th className="px-2 py-2.5 text-right">회복 중앙(일)</th>
                  <th className="px-2 py-2.5 text-right">회복 상위10%(일)</th>
                  <th className="px-2 py-2.5 text-right">연복리 중앙</th>
                  <th className="px-2 py-2.5 text-right">연복리 하위10%</th>
                  <th className="py-2.5 pl-2 text-right">3년 평가 중앙</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a2438]">
                {visibleMetas.map((meta) => {
                  const r = variant.models[meta.id].rolling3Y;
                  if (!r) return null;
                  return (
                    <tr key={meta.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 font-semibold text-white">
                        <span
                          className="mr-2 inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.label}
                      </td>
                      <td className="px-2 py-2.5 text-right text-slate-400">{r.windows}개</td>
                      <td className="px-2 py-2.5 text-right font-bold text-rose-300">{r.mddMedianPct.toFixed(1)}%</td>
                      <td className="px-2 py-2.5 text-right font-bold text-rose-400">{r.mddP10Pct.toFixed(1)}%</td>
                      <td className="px-2 py-2.5 text-right text-slate-200">{r.maxRecoveryMedianDays.toLocaleString()}일</td>
                      <td className="px-2 py-2.5 text-right text-slate-300">{r.maxRecoveryP10Days.toLocaleString()}일</td>
                      <td className="px-2 py-2.5 text-right font-semibold text-sky-300">{r.cagrMedianPct.toFixed(1)}%</td>
                      <td className="px-2 py-2.5 text-right text-slate-300">{r.cagrP10Pct.toFixed(1)}%</td>
                      <td className="py-2.5 pl-2 text-right text-slate-200">{fmtMan(r.finalMedianKRW)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4 Major Crises Table (Rule 4 & Rule 5) */}
        <section className="rounded-2xl border border-[#1f2a40] bg-[#111726] p-4 sm:p-6">
          <h2 className="text-base font-bold text-white">4대 주요 위기 국면별 성과 (2000 · 2008 · 2020 · 2022)</h2>
          <p className="mt-1 text-xs text-slate-400">
            각 위기가 학습(모의고사)에 포함됐는지, 실전(검증)에 속하는지 함께 표시했습니다.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {variant.models.buy_hold.crises.map((c, idx) => {
              const badge = PHASE_LABEL[c.phase] ?? PHASE_LABEL['n/a'];
              return (
                <div key={c.id} className="rounded-xl border border-[#1e293b] bg-[#0d1321] p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-white">
                      {c.year} {c.name}
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                      {badge.text}
                    </span>
                  </div>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#1f2a40] text-[10px] text-slate-500">
                        <th className="py-1 text-left">전략</th>
                        <th className="py-1 text-right">MDD</th>
                        <th className="py-1 text-right">회복(일)</th>
                        <th className="py-1 text-right">구간 수익률</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#172033]">
                      {visibleMetas.map((meta) => {
                        const cs = variant.models[meta.id].crises[idx];
                        if (!cs || cs.phase === 'n/a') {
                          return (
                            <tr key={meta.id}>
                              <td className="py-1.5 text-slate-400">{meta.label}</td>
                              <td colSpan={3} className="py-1.5 text-right text-slate-600">
                                평가 구간 외
                              </td>
                            </tr>
                          );
                        }
                        return (
                          <tr key={meta.id}>
                            <td className="py-1.5 font-medium text-slate-200">{meta.label}</td>
                            <td className="py-1.5 text-right font-bold text-rose-300">{cs.mddPct.toFixed(1)}%</td>
                            <td className="py-1.5 text-right text-slate-300">{cs.maxRecoveryDays}일</td>
                            <td
                              className={`py-1.5 text-right font-semibold ${
                                cs.periodReturnPct >= 0 ? 'text-emerald-400' : 'text-slate-300'
                              }`}
                            >
                              {cs.periodReturnPct >= 0 ? '+' : ''}
                              {cs.periodReturnPct.toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </section>

        {/* Transparent Methodology Card */}
        <section className="rounded-2xl border border-[#1f2a40] bg-[#0f1523] p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Info className="h-4 w-4 text-sky-400" />
            어떻게 공정하게 학습·검증했나요? (미래 참조 0%)
          </div>
          <div className="grid gap-4 text-xs leading-relaxed text-slate-300 md:grid-cols-2">
            <div className="space-y-2">
              <p>
                <strong className="text-white">왜 장 마감(종가) 데이터 17개를 쓰나요?</strong>
                <br />
                하루 장이 끝난 시점(t일)에 실제로 알 수 있는 모든 정보만 모아 &ldquo;내일 시가 → 모레 시가&rdquo; 방향을 예측하고,{' '}
                <strong className="text-sky-300">익일 시가(next_open)</strong>에 체결해야 미래 참조 없이 실전과 동일한 검증이 됩니다.
              </p>
              <p>
                <strong className="text-white">비용·세금 기준 (backtest_config.json):</strong>
                <br />
                원화(KRW) 환노출 · 미국 배당세 {(report.configSnapshot.usDividendTaxRate * 100).toFixed(0)}% · 편도 수수료{' '}
                {report.configSnapshot.commissionOneWayPct}% · 슬리피지 평시 {report.configSnapshot.slippageNormalPct}% / 급락(VIX≥
                {report.configSnapshot.stressVixThreshold}) {report.configSnapshot.slippageStressPct}% · QQQ 연보수{' '}
                {report.configSnapshot.terQqqAnnualPct}%.
              </p>
            </div>
            <div className="space-y-1.5 rounded-xl border border-[#1e293b] bg-[#0b101d] p-3.5">
              <div className="mb-1 font-bold text-slate-200">입력 피처 17개 (4개 그룹)</div>
              {FEATURE_GROUPS.map((g) => (
                <div key={g.name}>
                  <span className="font-semibold text-sky-300">{g.name}:</span>{' '}
                  <span className="text-slate-400">{g.items}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
