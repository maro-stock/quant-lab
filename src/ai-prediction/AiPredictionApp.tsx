import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Info,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type {
  AiModelId,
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

function fmtRecovery(days: number, open?: boolean): string {
  return `${days.toLocaleString()}일${open ? '+' : ''}`;
}

const CORE_IDS: AiModelId[] = ['rf_deep', 'mlp', 'buy_hold'];

const MODE_SHORT_LABEL: Record<string, string> = {
  split_2012: '2012',
  split_2015: '2015',
  split_2018: '2018 (기본)',
  split_2021: '2021',
  walk_forward: '매년 재학습',
};

const PHASE_LABEL: Record<string, { text: string; cls: string }> = {
  train: { text: '학습', cls: 'bg-slate-700/60 text-slate-300' },
  test: { text: '실전', cls: 'bg-rose-500/20 text-rose-300' },
  mixed: { text: '경계', cls: 'bg-amber-500/20 text-amber-300' },
  'n/a': { text: '제외', cls: 'bg-slate-800 text-slate-500' },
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
  const [showRegLine, setShowRegLine] = useState<boolean>(false);
  const [showMa200Line, setShowMa200Line] = useState<boolean>(false);
  const [showDetails, setShowDetails] = useState<boolean>(false);
  const [showMethod, setShowMethod] = useState<boolean>(false);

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
        setError(e instanceof Error ? e.message : '리포트를 불러오지 못함.');
      }
    };
    load();
  }, []);

  const activeMode = useMemo(
    () => report?.modes.find((m) => m.id === modeId) ?? report?.modes[0] ?? null,
    [report, modeId],
  );

  const variant = activeMode ? (withCost ? activeMode.withCost : activeMode.noCost) : null;
  const chartData = variant ? variant.testSeries : [];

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
          <p className="text-sm font-medium">결과를 불러오는 중...</p>
        </div>
      </div>
    );
  }

  const coreMetas = CORE_IDS.map((id) => report.modelsMeta.find((m) => m.id === id)!).filter(Boolean);
  const regMeta = report.modelsMeta.find((m) => m.id === 'rf_reg');
  const ma200Meta = report.modelsMeta.find((m) => m.id === 'ma200');
  const rfTrain = variant.models.rf_deep.train;
  const rfTest = variant.models.rf_deep.test;
  const rfRegTest = variant.models.rf_reg.test;
  const mlpTest = variant.models.mlp.test;
  const ma200Test = variant.models.ma200.test;
  const bhTest = variant.models.buy_hold.test;

  const yearLabel = activeMode.isWalkForward
    ? '매년 재학습 (2010~2026)'
    : `${activeMode.testStartDate.slice(0, 4)}~${activeMode.testEndDate.slice(0, 4)} 실전`;

  const renderSimpleCard = (meta: (typeof report.modelsMeta)[number]) => {
    const res = variant.models[meta.id];
    const t: RiskMetrics = res.test;
    const tr = res.train;
    const isAi = meta.role === 'ai';
    const isWinner = meta.id === 'buy_hold';

    return (
      <div
        key={meta.id}
        className={`flex flex-col rounded-2xl border bg-[#111726] p-6 ${
          isWinner ? 'border-emerald-500/40' : 'border-[#1f2a40]'
        }`}
        style={{ borderTopColor: meta.color, borderTopWidth: '3px' }}
      >
        {/* Title + badge row, then full-width single-line subtitle */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="whitespace-nowrap text-lg font-bold text-white">{meta.label}</h3>
            {isAi && tr && (
              <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                학습 {tr.hitRatePct.toFixed(0)}% → 실전 {t.hitRatePct.toFixed(0)}%
              </span>
            )}
            {isWinner && (
              <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                최종 1등
              </span>
            )}
          </div>
          <p className="mt-1 whitespace-nowrap text-xs text-slate-400">
            {meta.id === 'rf_deep' && '과거 차트 패턴을 외우는 트리 모델'}
            {meta.id === 'mlp' && '인공신경망으로 등락 예측'}
            {meta.id === 'buy_hold' && '예측·매매 없이 나스닥100 보유'}
          </p>
        </div>

        {/* Uniform 3-row metric stack: Returns -> MDD -> Hit Rate */}
        <div className="mt-4 space-y-2.5">
          {/* Row 1: Returns (same size & accent color as MDD, positioned FIRST) */}
          <div className="rounded-lg bg-[#0b101d] px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">실전 수익률</span>
              <div className="flex items-center gap-2 whitespace-nowrap">
                <span className="text-sm font-extrabold" style={{ color: meta.color }}>
                  연 {t.cagrPct >= 0 ? '+' : ''}
                  {t.cagrPct.toFixed(1)}%
                </span>
                <span className="text-slate-500">·</span>
                <span className="font-semibold text-slate-200">{fmtMan(t.finalValueKRW)}</span>
              </div>
            </div>
            <div className="mt-1 text-right text-[11px]">
              {isAi ? (
                withCost && typeof t.costDragKRW === 'number' && t.costDragKRW > 0 ? (
                  <span className="text-rose-300/80">
                    연 {Math.round(t.annualSwitches)}회 매매 · 비용 -{fmtMan(t.costDragKRW)}
                  </span>
                ) : (
                  <span className="text-slate-400">
                    연 {Math.round(t.annualSwitches)}회 매매 · 비용 0원 가정
                  </span>
                )
              ) : (
                <span className="text-slate-400">매매 0회 · 거래비용 0원</span>
              )}
            </div>
          </div>

          {/* Row 2: MDD & Recovery (same compact bar format) */}
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b101d] px-3.5 py-2.5 text-xs">
            <span className="text-slate-400">최대 낙폭(MDD)</span>
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span className="text-sm font-extrabold" style={{ color: meta.color }}>
                {t.mddPct.toFixed(1)}%
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-semibold text-slate-300">
                회복 {fmtRecovery(t.maxRecoveryDays, t.openDrawdown)}
              </span>
            </div>
          </div>

          {/* Row 3: Hit Rate (same compact bar format, neutral color on %) */}
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b101d] px-3.5 py-2.5 text-xs">
            <span className="shrink-0 whitespace-nowrap text-slate-400">주가 예상 적중률</span>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              {isAi ? (
                <>
                  <span className="text-sm font-extrabold text-slate-100">
                    {t.hitRatePct.toFixed(1)}%
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="font-semibold text-slate-400">내일 등락</span>
                </>
              ) : (
                <>
                  <span className="text-sm font-semibold text-slate-200">예측 안 함</span>
                  <span className="text-slate-500">·</span>
                  <span className="text-[11px] font-semibold text-slate-400">
                    상승 {t.hitRatePct.toFixed(1)}%
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100">
      {/* Minimal Header */}
      <header className="border-b border-[#1a2438] bg-[#0b0f19]/95">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <a
            href="../"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#24324d] bg-[#131a2a] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-sky-500/50 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            실험실 홈
          </a>
          <span className="text-xs text-slate-400">
            나스닥100 · 초기 1,000만 원 · 원화 환산 · 배당세 15%
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {/* Hero Verdict (10-second takeaway) */}
        <section className="space-y-3 text-center sm:text-left">
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            AI로 주가 예측, 실전에서 가능할까?
          </h1>
          <p className="text-base font-bold text-rose-300 sm:text-lg">
            모의고사(과거)에선 천재였지만, 실전(미래)에선 그냥 존버를 이기지 못함.
          </p>
          <p className="text-sm text-slate-400">
            {rfTrain ? (
              <>
                <strong className="text-slate-200">{yearLabel}</strong> 기준 · 머신러닝 AI는 학습 때 주가 예상 적중률{' '}
                <strong className="text-amber-300">{rfTrain.hitRatePct.toFixed(0)}%</strong>를 기록했지만 실전에선{' '}
                <strong className="text-rose-300">{rfTest.hitRatePct.toFixed(1)}%</strong>(동전 던지기 수준)에 그쳤고, 딥러닝 AI도{' '}
                <strong className="text-purple-300">{mlpTest.hitRatePct.toFixed(1)}%</strong>로 존버({fmtMan(bhTest.finalValueKRW)})에 완패했음.
              </>
            ) : (
              <>
                매년 직전 10년 데이터로 새로 학습시켜도 실전 주가 예상 적중률은 머신러닝{' '}
                <strong className="text-rose-300">{rfTest.hitRatePct.toFixed(1)}%</strong> · 딥러닝{' '}
                <strong className="text-purple-300">{mlpTest.hitRatePct.toFixed(1)}%</strong>에 머물렀음.
              </>
            )}
          </p>
        </section>

        {/* Simple Control Strip */}
        <section className="flex flex-col gap-3 rounded-2xl border border-[#1f2a40] bg-[#111726] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-slate-400">기준 연도:</span>
            {report.modes.map((m) => (
              <button
                key={m.id}
                onClick={() => setModeId(m.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  m.id === modeId
                    ? 'bg-sky-500 text-white'
                    : 'bg-[#0b101d] text-slate-300 hover:bg-[#1a2438] hover:text-white'
                }`}
              >
                {MODE_SHORT_LABEL[m.id] ?? m.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => setWithCost((v) => !v)}
            className={`inline-flex shrink-0 items-center justify-center rounded-lg border px-3.5 py-1.5 text-xs font-bold transition ${
              withCost
                ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            실제 수수료 반영: {withCost ? 'ON' : 'OFF (0원)'}
          </button>
        </section>

        {/* 3 Clean Comparison Cards ONLY */}
        <section className="grid gap-4 md:grid-cols-3">
          {coreMetas.map(renderSimpleCard)}
        </section>

        {/* Single Uncluttered Chart (3 core lines + 2 optional overlays) */}
        <section className="rounded-2xl border border-[#1f2a40] bg-[#111726] p-5 sm:p-6">
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-white sm:text-lg">
                실전 수익 비교 ({activeMode.testStartDate.slice(0, 4)}~{activeMode.testEndDate.slice(0, 4)})
                <span className="ml-2 text-xs font-normal text-slate-400">(1,000만 원 시작)</span>
              </h2>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-300">
                {coreMetas.map((m) => (
                  <span key={m.id} className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                    {m.label}
                  </span>
                ))}
                {showRegLine && regMeta && (
                  <span className="inline-flex items-center gap-1.5 text-orange-300">
                    <span
                      className="inline-block w-3.5 border-t-2 border-dashed"
                      style={{ borderColor: regMeta.color }}
                    />
                    {regMeta.label}
                  </span>
                )}
                {showMa200Line && ma200Meta && (
                  <span className="inline-flex items-center gap-1.5 text-sky-300">
                    <span
                      className="inline-block w-3.5 border-t-2 border-dotted"
                      style={{ borderColor: ma200Meta.color }}
                    />
                    {ma200Meta.label}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                onClick={() => setShowRegLine((v) => !v)}
                className={`rounded-lg border px-3 py-1.5 font-semibold transition ${
                  showRegLine
                    ? 'border-orange-400/60 bg-orange-500/15 text-orange-200'
                    : 'border-[#24324d] bg-[#0b101d] text-slate-400 hover:border-orange-400/40 hover:text-orange-200'
                }`}
              >
                {showRegLine ? '− ' : '+ '}규제 머신러닝 AI
              </button>
              <button
                onClick={() => setShowMa200Line((v) => !v)}
                title="종가가 최근 200일 평균선 위면 나스닥100 보유, 아래면 현금(CD금리) 대피"
                className={`rounded-lg border px-3 py-1.5 font-semibold transition ${
                  showMa200Line
                    ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                    : 'border-[#24324d] bg-[#0b101d] text-slate-400 hover:border-sky-400/40 hover:text-sky-200'
                }`}
              >
                {showMa200Line ? '− ' : '+ '}단순 1줄 규칙 (200일선)
              </button>
            </div>
          </div>

          <div className="h-[320px] w-full sm:h-[380px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 16, right: 16, left: 4, bottom: 6 }}>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d: string) => d.slice(0, 4)}
                  minTickGap={40}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 12 }}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tickFormatter={(v: number) => fmtAxisKRW(v)}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 12 }}
                  width={72}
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
                <Line
                  type="monotone"
                  dataKey="buy_hold"
                  stroke="#10b981"
                  strokeWidth={2.8}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="rf_deep"
                  stroke="#f43f5e"
                  strokeWidth={2.4}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="mlp"
                  stroke="#a855f7"
                  strokeWidth={2.2}
                  dot={false}
                  isAnimationActive={false}
                />
                {showRegLine && (
                  <Line
                    type="monotone"
                    dataKey="rf_reg"
                    stroke="#fb923c"
                    strokeWidth={2.2}
                    strokeDasharray="5 3"
                    dot={false}
                    isAnimationActive={false}
                  />
                )}
                {showMa200Line && (
                  <Line
                    type="monotone"
                    dataKey="ma200"
                    stroke="#38bdf8"
                    strokeWidth={2.2}
                    strokeDasharray="4 4"
                    dot={false}
                    isAnimationActive={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>

          <p className="mt-4 rounded-xl bg-[#0b101d] px-4 py-3 text-xs leading-relaxed text-slate-300">
            같은 날 1,000만 원으로 출발했을 때, 예측을 0번 한 &lsquo;그냥 존버&rsquo;({fmtMan(bhTest.finalValueKRW)})가 1년에 약{' '}
            {Math.round(rfTest.annualSwitches)}번씩 사고판 AI({fmtMan(rfTest.finalValueKRW)} · {fmtMan(mlpTest.finalValueKRW)})를 앞섰음.
            {showRegLine && (
              <>
                {' '}과적합을 억제한 <strong className="text-orange-300">규제 머신러닝 AI</strong>는 연 매매를{' '}
                {Math.round(rfRegTest.annualSwitches)}회로 줄이며 {fmtMan(rfRegTest.finalValueKRW)}(연 {rfRegTest.cagrPct.toFixed(1)}%)까지 존버 쪽으로 수렴하지만, 여전히 존버 아래에 머무름.
              </>
            )}
            {showMa200Line && (
              <>
                {' '}반면 1년에 {ma200Test.annualSwitches.toFixed(1)}회만 움직이는{' '}
                <strong className="text-sky-300">단순 1줄 규칙(200일선: 종가가 200일 평균 위면 보유, 아래면 CD금리 대피)</strong>은 MDD {ma200Test.mddPct.toFixed(1)}% ·{' '}
                {fmtMan(ma200Test.finalValueKRW)}(연 {ma200Test.cagrPct.toFixed(1)}%)로 복잡한 AI보다 오히려 안정적이었음.
              </>
            )}
          </p>
          <p className="mt-2 px-1 text-[11px] text-slate-400">
            ※ 단순 1줄 규칙(200일선): 매일 종가가 최근 200일 평균선 위면 나스닥100 보유, 아래면 현금(CD금리)으로 대피하는 추세 전략임.
          </p>
        </section>

        {/* Progressive Disclosure Accordions (Collapsed by default) */}
        <section className="space-y-3">
          {/* Accordion 1: Detailed Verification Data */}
          <div className="rounded-2xl border border-[#1f2a40] bg-[#111726]">
            <button
              onClick={() => setShowDetails((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
            >
              <span className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <BarChart3 className="h-4 w-4 text-sky-400" />
                상세 검증 데이터 보기
                <span className="hidden text-xs font-normal text-slate-400 sm:inline">
                  (3년 롤링 · 4대 위기 · 200일선/규제 AI 포함)
                </span>
              </span>
              {showDetails ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
              )}
            </button>

            {showDetails && (
              <div className="space-y-6 border-t border-[#1e293b] px-5 py-5">
                {/* Full 5-model summary */}
                <div>
                  <h3 className="mb-2 text-xs font-bold text-slate-200">
                    전체 5개 전략 비교 (단순 200일선 · 규제 AI 포함)
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#24324d] text-[11px] text-slate-400">
                          <th className="py-2 pr-3">전략</th>
                          <th className="px-2 py-2 text-right text-rose-300">MDD</th>
                          <th className="px-2 py-2 text-right">회복(일)</th>
                          <th className="px-2 py-2 text-right">예상 적중률</th>
                          <th className="px-2 py-2 text-right">연 매매</th>
                          <th className="px-2 py-2 text-right">연복리</th>
                          <th className="py-2 pl-2 text-right">최종액</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1a2438]">
                        {report.modelsMeta.map((meta) => {
                          const t = variant.models[meta.id].test;
                          return (
                            <tr key={meta.id}>
                              <td className="py-2 pr-3 font-semibold text-white">
                                <span
                                  className="mr-2 inline-block h-2 w-2 rounded-full"
                                  style={{ backgroundColor: meta.color }}
                                />
                                {meta.label}
                                <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                                  {meta.id === 'ma200'
                                    ? '종가 > 200일선 보유 · 아래면 CD 대피'
                                    : meta.subtitle}
                                </span>
                              </td>
                              <td className="px-2 py-2 text-right font-bold text-rose-300">
                                {t.mddPct.toFixed(1)}%
                              </td>
                              <td className="px-2 py-2 text-right text-slate-200">
                                {fmtRecovery(t.maxRecoveryDays, t.openDrawdown)}
                              </td>
                              <td className="px-2 py-2 text-right text-slate-200">
                                {meta.id === 'buy_hold' ? (
                                  <span className="text-slate-500">-</span>
                                ) : (
                                  `${t.hitRatePct.toFixed(1)}%`
                                )}
                              </td>
                              <td className="px-2 py-2 text-right text-slate-300">
                                {t.annualSwitches.toFixed(1)}회
                              </td>
                              <td className="px-2 py-2 text-right font-semibold text-sky-300">
                                {t.cagrPct.toFixed(1)}%
                              </td>
                              <td className="py-2 pl-2 text-right text-slate-200">
                                {fmtMan(t.finalValueKRW)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Rolling 3Y Table */}
                <div>
                  <h3 className="mb-2 text-xs font-bold text-slate-200">
                    실전 구간 3년 롤링 백테스트 (1개월 이동 · MDD/회복 우선)
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#24324d] text-[11px] text-slate-400">
                          <th className="py-2 pr-3">전략</th>
                          <th className="px-2 py-2 text-right">구간</th>
                          <th className="px-2 py-2 text-right text-rose-300">MDD 중앙</th>
                          <th className="px-2 py-2 text-right text-rose-400">MDD 하위10%</th>
                          <th className="px-2 py-2 text-right">회복 중앙</th>
                          <th className="px-2 py-2 text-right">회복 상위10%</th>
                          <th className="px-2 py-2 text-right">연복리 중앙</th>
                          <th className="py-2 pl-2 text-right">연복리 하위10%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1a2438]">
                        {report.modelsMeta.map((meta) => {
                          const r = variant.models[meta.id].rolling3Y;
                          if (!r) return null;
                          return (
                            <tr key={meta.id}>
                              <td className="py-2 pr-3 font-semibold text-white">{meta.label}</td>
                              <td className="px-2 py-2 text-right text-slate-400">{r.windows}개</td>
                              <td className="px-2 py-2 text-right font-bold text-rose-300">
                                {r.mddMedianPct.toFixed(1)}%
                              </td>
                              <td className="px-2 py-2 text-right font-bold text-rose-400">
                                {r.mddP10Pct.toFixed(1)}%
                              </td>
                              <td className="px-2 py-2 text-right text-slate-200">
                                {r.maxRecoveryMedianDays}일
                              </td>
                              <td className="px-2 py-2 text-right text-slate-300">
                                {r.maxRecoveryP10Days}일
                              </td>
                              <td className="px-2 py-2 text-right font-semibold text-sky-300">
                                {r.cagrMedianPct.toFixed(1)}%
                              </td>
                              <td className="py-2 pl-2 text-right text-slate-300">
                                {r.cagrP10Pct.toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 4 Major Crises */}
                <div>
                  <h3 className="mb-2 text-xs font-bold text-slate-200">
                    4대 위기 국면별 성과 (2000 · 2008 · 2020 · 2022)
                  </h3>
                  <div className="grid gap-3 md:grid-cols-2">
                    {variant.models.buy_hold.crises.map((c, idx) => {
                      const badge = PHASE_LABEL[c.phase] ?? PHASE_LABEL['n/a'];
                      return (
                        <div key={c.id} className="rounded-xl border border-[#1e293b] bg-[#0b101d] p-3.5">
                          <div className="mb-2 flex items-center justify-between">
                            <span className="text-xs font-bold text-white">
                              {c.year} {c.name}
                            </span>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                              {badge.text}
                            </span>
                          </div>
                          <table className="w-full text-[11px]">
                            <thead>
                              <tr className="border-b border-[#1f2a40] text-[10px] text-slate-500">
                                <th className="py-1 text-left">전략</th>
                                <th className="py-1 text-right">MDD</th>
                                <th className="py-1 text-right">회복</th>
                                <th className="py-1 text-right">수익률</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#162033]">
                              {coreMetas.map((meta) => {
                                const cs = variant.models[meta.id].crises[idx];
                                if (!cs || cs.phase === 'n/a') {
                                  return (
                                    <tr key={meta.id}>
                                      <td className="py-1 text-slate-400">{meta.label}</td>
                                      <td colSpan={3} className="py-1 text-right text-slate-600">
                                        구간 외
                                      </td>
                                    </tr>
                                  );
                                }
                                return (
                                  <tr key={meta.id}>
                                    <td className="py-1 text-slate-200">{meta.label}</td>
                                    <td className="py-1 text-right font-bold text-rose-300">
                                      {cs.mddPct.toFixed(1)}%
                                    </td>
                                    <td className="py-1 text-right text-slate-300">
                                      {cs.maxRecoveryDays}일
                                    </td>
                                    <td
                                      className={`py-1 text-right font-semibold ${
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
                </div>
              </div>
            )}
          </div>

          {/* Accordion 2: Methodology */}
          <div className="rounded-2xl border border-[#1f2a40] bg-[#111726]">
            <button
              onClick={() => setShowMethod((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
            >
              <span className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Info className="h-4 w-4 text-sky-400" />
                실험 기준 &amp; 입력 데이터 17개 보기
              </span>
              {showMethod ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
              )}
            </button>

            {showMethod && (
              <div className="grid gap-4 border-t border-[#1e293b] px-5 py-5 text-xs leading-relaxed text-slate-300 md:grid-cols-2">
                <div className="space-y-2">
                  <p>
                    <strong className="text-white">공정 검증 원칙 (미래 참조 0%)</strong>
                    <br />t일 장 마감까지 확정된 정보만 AI에 입력해 &ldquo;내일 시가 → 모레 시가&rdquo; 방향을 예측하고,{' '}
                    <strong className="text-sky-300">익일 시가(next_open)</strong>에 체결함. 정규화 통계도 학습 구간 것만 사용함.
                  </p>
                  <p>
                    <strong className="text-white">비용·세금 기준 (backtest_config.json)</strong>
                    <br />
                    원화(KRW) 환노출 · 미국 배당세 {(report.configSnapshot.usDividendTaxRate * 100).toFixed(0)}% · 편도 수수료{' '}
                    {report.configSnapshot.commissionOneWayPct}% · 슬리피지 평시 {report.configSnapshot.slippageNormalPct}% / 급락(VIX≥
                    {report.configSnapshot.stressVixThreshold}) {report.configSnapshot.slippageStressPct}% · QQQ 연보수{' '}
                    {report.configSnapshot.terQqqAnnualPct}%.
                  </p>
                </div>
                <div className="space-y-1.5 rounded-xl bg-[#0b101d] p-4">
                  <div className="mb-1 font-bold text-slate-200">입력 피처 17개 (4개 그룹)</div>
                  {FEATURE_GROUPS.map((g) => (
                    <div key={g.name}>
                      <span className="font-semibold text-sky-300">{g.name}:</span>{' '}
                      <span className="text-slate-400">{g.items}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
