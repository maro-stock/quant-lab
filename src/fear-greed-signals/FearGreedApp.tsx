import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Gauge,
  Info,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  ReferenceLine,
} from 'recharts';
import {
  FEAR_GREED_SIGNALS,
  isPreviewQuery,
  isSignalPublished,
} from '../data/fearGreedSignals';
import type {
  AccountSignalResult,
  FearGreedSnapshot,
  IndicatorSignalSpec,
  ThresholdRow,
  TrafficLightState,
} from '../types/fearGreed';

type SignalId = IndicatorSignalSpec['id'];

function fmtMan(man: number): string {
  const abs = Math.abs(man);
  const sign = man < 0 ? '-' : '';
  if (abs >= 10_000) {
    const eok = Math.floor(abs / 10_000);
    const rem = abs % 10_000;
    if (rem === 0) return `${sign}${eok}억 원`;
    return `${sign}${eok}억 ${rem.toLocaleString()}만 원`;
  }
  return `${sign}${Math.round(abs).toLocaleString()}만 원`;
}

function fmtAxisMan(man: number): string {
  if (man >= 10_000) {
    return `${(man / 10_000).toFixed(2)}억`;
  }
  return `${Math.round(man).toLocaleString()}만`;
}

function parseHashId(): SignalId | null {
  const raw = window.location.hash.replace(/^#/, '').trim();
  const match = FEAR_GREED_SIGNALS.find((s) => s.id === raw);
  return match ? match.id : null;
}

const LIGHT_STYLE: Record<
  TrafficLightState,
  {
    border: string;
    bg: string;
    badge: string;
    vixLabel: string;
    ma200Label: string;
    hyLabel: string;
  }
> = {
  buy_trigger: {
    border: 'border-rose-500/50',
    bg: 'from-rose-500/15 to-[#111726]',
    badge: 'bg-rose-500/20 text-rose-200',
    vixLabel: '빨간불 · 예외 매수 발동',
    ma200Label: '빨간불 · 과매도 (-10%↓)',
    hyLabel: '빨간불 · 6.0%↑ 신용경색',
  },
  watch: {
    border: 'border-amber-500/40',
    bg: 'from-amber-500/10 to-[#111726]',
    badge: 'bg-amber-500/20 text-amber-200',
    vixLabel: '노란불 · 경계 관찰',
    ma200Label: '주황불 · 0~-10% 대기',
    hyLabel: '주황불 · 4~6% 대기',
  },
  caution: {
    border: 'border-amber-500/30',
    bg: 'from-amber-500/10 to-[#111726]',
    badge: 'bg-amber-500/15 text-amber-200',
    vixLabel: '노란불 · 원복 대기/관망',
    ma200Label: '주황불 · 0~-10% 대기',
    hyLabel: '주황불 · 4~6% 대기',
  },
  normal_restore: {
    border: 'border-emerald-500/35',
    bg: 'from-emerald-500/10 to-[#111726]',
    badge: 'bg-emerald-500/20 text-emerald-200',
    vixLabel: '초록불 · 평시 안정',
    ma200Label: '초록불 · 평시 유지',
    hyLabel: '초록불 · 평시 유지',
  },
};

const BAR_COLOR: Record<ThresholdRow['kind'], string> = {
  base: '#64748b',
  control: '#14b8a6',
  candidate: '#6366f1',
  warning: '#f59e0b',
  selected: '#38bdf8',
  benchmark: '#10b981',
};

const STATUS_CHIP: Record<IndicatorSignalSpec['status'], string> = {
  adopted: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  conditional: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  rejected: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  planned: 'bg-slate-700/50 text-slate-300 border-slate-600/50',
};

const VERDICT_BADGE_STYLE: Record<AccountSignalResult['verdictStatus'], string> = {
  adopted: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
  conditional: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
  rejected: 'text-rose-300 bg-rose-500/15 border-rose-500/30',
};

function TrafficLightDots({ state }: { state: TrafficLightState | 'planned' }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-full border border-white/10 bg-black/40 p-1.5">
      <span
        className={`h-2.5 w-2.5 rounded-full ${
          state === 'buy_trigger'
            ? 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.85)]'
            : 'bg-rose-950/70'
        }`}
      />
      <span
        className={`h-2.5 w-2.5 rounded-full ${
          state === 'watch' || state === 'caution'
            ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.8)]'
            : 'bg-amber-950/70'
        }`}
      />
      <span
        className={`h-2.5 w-2.5 rounded-full ${
          state === 'normal_restore'
            ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]'
            : 'bg-emerald-950/70'
        }`}
      />
    </div>
  );
}

export default function FearGreedApp() {
  const [snapshot, setSnapshot] = useState<FearGreedSnapshot | null>(null);
  const [selectedId, setSelectedId] = useState<SignalId | null>(() => parseHashId());
  const [accountTab, setAccountTab] = useState<'pension' | 'isa'>('pension');
  const [showConcept, setShowConcept] = useState<boolean>(false);
  const [showRoadmap, setShowRoadmap] = useState<boolean>(false);
  const previewMode = useMemo(() => isPreviewQuery(), []);

  useEffect(() => {
    const load = async () => {
      try {
        let res = await fetch(`../data/fear-greed-snapshot.json?t=${Date.now()}`);
        if (!res.ok) res = await fetch(`/data/fear-greed-snapshot.json?t=${Date.now()}`);
        if (!res.ok) return;
        const json: FearGreedSnapshot = await res.json();
        setSnapshot(json);
      } catch {
        setSnapshot(null);
      }
    };
    load();

    const onHash = () => setSelectedId(parseHashId());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const openSignal = (id: SignalId) => {
    setSelectedId(id);
    setAccountTab('pension');
    setShowConcept(false);
    setShowRoadmap(false);
    const search = window.location.search;
    window.history.replaceState(null, '', `${search}#${id}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const backToOverview = () => {
    setSelectedId(null);
    const search = window.location.search;
    window.history.replaceState(null, '', `${window.location.pathname}${search}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeSpec = useMemo(
    () => (selectedId ? FEAR_GREED_SIGNALS.find((s) => s.id === selectedId) ?? null : null),
    [selectedId],
  );

  const activePublished = activeSpec ? isSignalPublished(activeSpec, previewMode) : false;

  const activeAccount: AccountSignalResult | null =
    activePublished && activeSpec?.accounts ? activeSpec.accounts[accountTab] : null;

  const vixLightState: TrafficLightState = snapshot?.vix.light ?? 'normal_restore';
  const vixLightStyle = LIGHT_STYLE[vixLightState];

  const ma200LightState: TrafficLightState = useMemo(() => {
    if (!snapshot) return 'normal_restore';
    if (snapshot.ma200Preview.light) return snapshot.ma200Preview.light;
    if (snapshot.ma200Preview.gapPct <= -10) return 'buy_trigger';
    if (snapshot.ma200Preview.gapPct < 0) return 'watch';
    return 'normal_restore';
  }, [snapshot]);
  const ma200LightStyle = LIGHT_STYLE[ma200LightState];

  const hyLightState: TrafficLightState = useMemo(() => {
    if (!snapshot || snapshot.hySpreadPreview.value === null) return 'normal_restore';
    if (snapshot.hySpreadPreview.light) return snapshot.hySpreadPreview.light;
    if (snapshot.hySpreadPreview.value >= 6.0) return 'buy_trigger';
    if (snapshot.hySpreadPreview.value > 4.0) return 'watch';
    return 'normal_restore';
  }, [snapshot]);
  const hyLightStyle = LIGHT_STYLE[hyLightState];

  const renderVerdictCard = (acc: AccountSignalResult) => {
    const accentColor =
      acc.verdictStatus === 'adopted'
        ? '#34d399'
        : acc.verdictStatus === 'conditional'
          ? '#fbbf24'
          : '#fb7185';
    const borderCls =
      acc.verdictStatus === 'adopted'
        ? 'border-emerald-500/40'
        : acc.verdictStatus === 'conditional'
          ? 'border-amber-500/35'
          : 'border-rose-500/35';

    return (
      <div
        key={acc.id}
        className={`flex flex-col rounded-2xl border bg-[#111726] p-6 ${borderCls}`}
        style={{ borderTopColor: accentColor, borderTopWidth: '3px' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="whitespace-nowrap text-lg font-bold text-white">{acc.accountLabel}</h3>
          <span
            className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${VERDICT_BADGE_STYLE[acc.verdictStatus]}`}
          >
            {acc.verdictBadge}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-400">{acc.horizonLabel}</p>

        <div className="mt-4 space-y-2.5">
          <div className="rounded-lg bg-[#0b101d] px-3.5 py-2.5 text-xs">
            <div className="text-[11px] text-slate-400">예외 행동 규칙 ({acc.basePortfolio})</div>
            <div className="mt-1 font-bold text-slate-100">{acc.actionRule}</div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b101d] px-3.5 py-2.5 text-xs">
            <span className="shrink-0 text-slate-400">만기 수익 중앙값</span>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-sm font-extrabold" style={{ color: accentColor }}>
                {fmtMan(acc.selectedFinalMan)}
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-[11px] font-semibold text-slate-300">
                기본 {acc.deltaVsBaseMan >= 0 ? '+' : ''}
                {fmtMan(acc.deltaVsBaseMan)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b101d] px-3.5 py-2.5 text-xs">
            <span className="shrink-0 text-slate-400">최대 낙폭(MDD)</span>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-sm font-extrabold" style={{ color: accentColor }}>
                {acc.selectedMddPct.toFixed(1)}%
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-[11px] font-semibold text-slate-400">
                기본 {acc.baseMddPct.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b101d] px-3.5 py-2.5 text-xs">
            <span className="shrink-0 text-slate-400">단순 비중 고정 대비</span>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`text-sm font-extrabold ${
                  acc.deltaVsControlMan < 0
                    ? 'text-rose-300'
                    : acc.deltaVsControlMan > 0
                      ? 'text-slate-100'
                      : 'text-slate-300'
                }`}
              >
                {acc.deltaVsControlMan > 0
                  ? `+${fmtMan(acc.deltaVsControlMan)}`
                  : acc.deltaVsControlMan < 0
                    ? fmtMan(acc.deltaVsControlMan)
                    : '차이 없음 (0원)'}
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-[11px] font-semibold text-slate-400">타이밍 효과</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ---------- Overview Card (Simple 3-second Traffic Light + Account Verdict) ----------
  const renderOverviewCard = (sig: IndicatorSignalSpec) => {
    const published = isSignalPublished(sig, previewMode);
    const isVix = sig.id === 'vix';
    const isMa200 = sig.id === 'ma200';
    const isHy = sig.id === 'hy_spread';
    const isVerified = published && Boolean(sig.accounts);
    const effectiveStatus: IndicatorSignalSpec['status'] = published ? sig.status : 'planned';

    const lightState: TrafficLightState | 'planned' = !published
      ? 'planned'
      : isVix
        ? vixLightState
        : isMa200
          ? ma200LightState
          : hyLightState;

    const statusBadgeText = !published
      ? sig.publishAt
        ? '1/4 12:00 공개'
        : '검증 예정'
      : isVix
        ? vixLightStyle.vixLabel
        : isMa200
          ? ma200LightStyle.ma200Label
          : hyLightStyle.hyLabel;

    const statusBadgeCls = !published
      ? 'bg-slate-700/60 text-slate-300'
      : isVix
        ? vixLightStyle.badge
        : isMa200
          ? ma200LightStyle.badge
          : hyLightStyle.badge;

    const currentReading = isVix
      ? snapshot
        ? `현재 VIX ${snapshot.vix.value.toFixed(1)} · VIX3M ${snapshot.vix.vix3m?.toFixed(1) ?? '-'}`
        : '기준: VIX ≥ 35 진입'
      : isMa200
        ? snapshot
          ? `현재 QQQ $${snapshot.ma200Preview.qqqClose.toFixed(1)} · 이격도 ${snapshot.ma200Preview.gapPct >= 0 ? '+' : ''}${snapshot.ma200Preview.gapPct.toFixed(1)}%`
          : '기준: 200일선 -10% 이하'
        : isHy && published
          ? snapshot && snapshot.hySpreadPreview.value !== null
            ? `현재 스프레드 ${snapshot.hySpreadPreview.value.toFixed(2)}% · 진입 ≥ 6.0%`
            : '기준: 6.0%↑ 진입 · 4.0%↓ 원복'
          : snapshot && snapshot.hySpreadPreview.value !== null
            ? `참고: 현재 스프레드 ${snapshot.hySpreadPreview.value.toFixed(2)}%`
            : '미국 하이일드 신용 스프레드';

    const pension = isVerified ? sig.accounts?.pension : undefined;
    const isa = isVerified ? sig.accounts?.isa : undefined;

    const cardBorder =
      effectiveStatus === 'adopted'
        ? 'border-emerald-500/35 bg-gradient-to-b from-[#131b2c] to-[#111726] hover:border-emerald-400/60 hover:shadow-lg hover:shadow-emerald-500/10'
        : effectiveStatus === 'rejected'
          ? 'border-rose-500/30 bg-[#111726] hover:border-rose-400/55'
          : 'border-[#1f2a40] bg-[#111726] hover:border-sky-500/40';

    return (
      <button
        key={sig.id}
        type="button"
        onClick={() => openSignal(sig.id)}
        className={`group flex flex-col justify-between rounded-2xl border p-5 text-left transition hover:-translate-y-0.5 ${cardBorder}`}
      >
        <div>
          {/* Top row: Traffic light + Name + Live Status */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <TrafficLightDots state={lightState} />
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-500">신호등 0{sig.order}</div>
                <h2 className="whitespace-nowrap text-base font-extrabold text-white transition group-hover:text-sky-200">
                  {sig.shortName}
                </h2>
              </div>
            </div>
            <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold ${statusBadgeCls}`}>
              {statusBadgeText}
            </span>
          </div>

          {/* Current value line */}
          <div className="mt-3.5 rounded-lg bg-[#0b101d] px-3 py-2 text-xs font-medium text-slate-300">
            {currentReading}
          </div>

          {/* Account Applicability Verdict (연금저축 / 중개형 ISA) */}
          <div className="mt-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b101d] px-3 py-2.5">
              <div>
                <div className="text-xs font-bold text-slate-200">연금저축 (20년)</div>
                <div className="text-[10px] text-slate-400">
                  {pension ? pension.overviewSub : '백테스트 후 판정'}
                </div>
              </div>
              <span
                className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                  pension
                    ? VERDICT_BADGE_STYLE[pension.verdictStatus]
                    : 'border-slate-700/60 bg-slate-800/70 text-slate-400'
                }`}
              >
                {pension ? pension.overviewBadge : '검증 예정'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0b101d] px-3 py-2.5">
              <div>
                <div className="text-xs font-bold text-slate-200">중개형 ISA (3년)</div>
                <div className="text-[10px] text-slate-400">
                  {isa ? isa.overviewSub : '백테스트 후 판정'}
                </div>
              </div>
              <span
                className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  isa
                    ? VERDICT_BADGE_STYLE[isa.verdictStatus]
                    : 'border-slate-700/60 bg-slate-800/70 text-slate-400'
                }`}
              >
                {isa ? isa.overviewBadge : '검증 예정'}
              </span>
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div
          className={`mt-5 flex items-center justify-between border-t border-[#1e293b] pt-3 text-xs font-bold ${
            effectiveStatus === 'adopted'
              ? 'text-emerald-300'
              : isVerified
                ? 'text-slate-300 group-hover:text-sky-300'
                : 'text-slate-400 group-hover:text-sky-300'
          }`}
        >
          <span>{isVerified ? '상세 백테스트 결과 보기' : '공개 예정 안내 보기'}</span>
          <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
        </div>
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100">
      {/* Header */}
      <header className="border-b border-[#1a2438] bg-[#0b0f19]/95">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2">
            <a
              href={previewMode ? '../?preview=1' : '../'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#24324d] bg-[#131a2a] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-sky-500/50 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              실험실 홈
            </a>
            {selectedId && (
              <button
                type="button"
                onClick={backToOverview}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/20"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                신호등 목록
              </button>
            )}
          </div>
          <span className="text-xs text-slate-400">
            {snapshot ? `기준일: ${snapshot.latestDate} · ` : ''}연금저축 20년 · 중개형 ISA 3년
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {previewMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <span>
              <strong className="font-bold">미리보기 모드 (?preview=1)</strong> · 1월 4일 오후 12시 공개 예정인 &apos;하이일드 스프레드&apos; 편이 미리 열려 있음.
            </span>
            <span className="text-[11px] text-amber-300/80">일반 방문자에게는 정오 전까지 공개 예정으로 표시됨</span>
          </div>
        )}

        {/* ================= LEVEL 1: SIMPLE OVERVIEW ================= */}
        {!activeSpec && (
          <>
            <section className="space-y-3 text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-bold text-amber-300">
                <Gauge className="h-3.5 w-3.5" />
                공포탐욕지수 매수 신호등
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                어떤 공포 지표를 예외 매수 신호로 써도 될까?
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
                평소엔 기존 리밸런싱 룰을 유지하고, 극단적 공포 구간에서만 예외 매수 후 원복하는 신호등을 지표별로 검증함.
                <strong className="text-slate-200"> 각 지표를 클릭하면 상세 백테스트 결과가 열림.</strong>
              </p>
            </section>

            <section className="grid gap-5 md:grid-cols-3">
              {FEAR_GREED_SIGNALS.map(renderOverviewCard)}
            </section>

            <footer className="rounded-2xl border border-[#1f2a40] bg-[#0f1523] p-4 text-xs leading-relaxed text-slate-400">
              <span className="font-bold text-slate-200">공통 검증 원칙:</span> t일 종가 신호 → t+1일 체결 · 원화(KRW) 환노출 · 배당세 15% · 거래비용 반영 · 단순 비중 고정 대조군과 비교해 진짜 타이밍 효과가 있는 지표만 효과 우수로 분류함.
            </footer>
          </>
        )}

        {/* ================= LEVEL 2: INDICATOR DETAIL VIEW ================= */}
        {activeSpec && (
          <>
            {/* Quick Indicator Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              {FEAR_GREED_SIGNALS.map((sig) => {
                const isActive = sig.id === activeSpec.id;
                const sigPub = isSignalPublished(sig, previewMode);
                const chipStatus = sigPub ? sig.status : 'planned';
                const chipText = sigPub ? sig.chipLabel : '1/4 공개';
                return (
                  <button
                    key={sig.id}
                    type="button"
                    onClick={() => openSignal(sig.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      isActive
                        ? 'border-sky-400/70 bg-sky-500/15 text-white'
                        : 'border-[#24324d] bg-[#111726] text-slate-400 hover:border-slate-500 hover:text-slate-200'
                    }`}
                  >
                    <span className="text-slate-500">0{sig.order}</span>
                    <span>{sig.shortName}</span>
                    <span
                      className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${STATUS_CHIP[chipStatus]}`}
                    >
                      {chipText}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Detail Hero */}
            <section className="space-y-2.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {activePublished ? activeSpec.title : (activeSpec.plannedTitle ?? activeSpec.title)}
              </h1>
              <p className="text-sm font-bold text-sky-300 sm:text-base">
                {activePublished
                  ? activeSpec.summaryLine
                  : (activeSpec.plannedSummaryLine ?? activeSpec.summaryLine)}
              </p>
              <p className="text-xs leading-relaxed text-slate-400 sm:text-sm">
                {activeSpec.corePrinciple}
              </p>
            </section>

            {/* Live Banner for VIX */}
            {activeSpec.id === 'vix' && snapshot && (
              <section
                className={`rounded-2xl border bg-gradient-to-r p-5 ${vixLightStyle.border} ${vixLightStyle.bg}`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <TrafficLightDots state={vixLightState} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${vixLightStyle.badge}`}>
                          {vixLightStyle.vixLabel}
                        </span>
                        <span className="text-[11px] text-slate-400">기준일: {snapshot.latestDate}</span>
                      </div>
                      <div className="mt-1.5 text-sm font-bold text-white">{snapshot.vix.lightLabel}</div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-300">
                        <span>진입 규칙: <strong className="text-rose-300">{activeSpec.entryRule}</strong></span>
                        <span>원복 규칙: <strong className="text-emerald-300">{activeSpec.exitRule}</strong></span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-white/10 bg-black/30 p-3 text-center sm:min-w-[290px]">
                    <div>
                      <div className="text-[10px] text-slate-400">현재 VIX</div>
                      <div className="mt-0.5 text-lg font-extrabold text-white">
                        {snapshot.vix.value.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">VIX3M (3개월)</div>
                      <div className="mt-0.5 text-lg font-extrabold text-slate-200">
                        {snapshot.vix.vix3m !== null ? snapshot.vix.vix3m.toFixed(2) : '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">VIX / VIX3M</div>
                      <div
                        className={`mt-0.5 text-lg font-extrabold ${
                          snapshot.vix.isInverted
                            ? 'text-rose-400'
                            : snapshot.vix.ratio !== null && snapshot.vix.ratio <= 0.9
                              ? 'text-emerald-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {snapshot.vix.ratio !== null ? snapshot.vix.ratio.toFixed(2) : '-'}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Live Banner for MA200 */}
            {activeSpec.id === 'ma200' && snapshot && (
              <section
                className={`rounded-2xl border bg-gradient-to-r p-5 ${ma200LightStyle.border} ${ma200LightStyle.bg}`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <TrafficLightDots state={ma200LightState} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${ma200LightStyle.badge}`}>
                          {ma200LightStyle.ma200Label}
                        </span>
                        <span className="text-[11px] text-slate-400">기준일: {snapshot.latestDate}</span>
                      </div>
                      <div className="mt-1.5 text-sm font-bold text-white">
                        {snapshot.ma200Preview.lightLabel ?? '200일선 이격도 모니터링'}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-300">
                        <span>진입 기준: <strong className="text-rose-300">{activeSpec.entryRule}</strong></span>
                        <span>원복 기준: <strong className="text-emerald-300">{activeSpec.exitRule}</strong></span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-white/10 bg-black/30 p-3 text-center sm:min-w-[300px]">
                    <div>
                      <div className="text-[10px] text-slate-400">현재 QQQ</div>
                      <div className="mt-0.5 text-lg font-extrabold text-white">
                        ${snapshot.ma200Preview.qqqClose.toFixed(1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">200일 평균선</div>
                      <div className="mt-0.5 text-lg font-extrabold text-slate-200">
                        ${snapshot.ma200Preview.qqqMa200.toFixed(1)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">200일선 이격도</div>
                      <div
                        className={`mt-0.5 text-lg font-extrabold ${
                          snapshot.ma200Preview.gapPct <= -10
                            ? 'text-rose-400'
                            : snapshot.ma200Preview.gapPct < 0
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                        }`}
                      >
                        {snapshot.ma200Preview.gapPct >= 0 ? '+' : ''}
                        {snapshot.ma200Preview.gapPct.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Live Banner for HY Spread */}
            {activeSpec.id === 'hy_spread' && activePublished && snapshot && (
              <section
                className={`rounded-2xl border bg-gradient-to-r p-5 ${hyLightStyle.border} ${hyLightStyle.bg}`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <TrafficLightDots state={hyLightState} />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${hyLightStyle.badge}`}>
                          {hyLightStyle.hyLabel}
                        </span>
                        <span className="text-[11px] text-slate-400">기준일: {snapshot.latestDate}</span>
                      </div>
                      <div className="mt-1.5 text-sm font-bold text-white">
                        {snapshot.hySpreadPreview.lightLabel ?? '미국 하이일드 스프레드 모니터링'}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-300">
                        <span>진입 기준: <strong className="text-rose-300">{activeSpec.entryRule}</strong></span>
                        <span>원복 기준: <strong className="text-emerald-300">{activeSpec.exitRule}</strong></span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-white/10 bg-black/30 p-3 text-center sm:min-w-[300px]">
                    <div>
                      <div className="text-[10px] text-slate-400">현재 스프레드</div>
                      <div className="mt-0.5 text-lg font-extrabold text-white">
                        {snapshot.hySpreadPreview.value !== null
                          ? `${snapshot.hySpreadPreview.value.toFixed(2)}%`
                          : '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">원복 기준</div>
                      <div className="mt-0.5 text-lg font-extrabold text-emerald-400">≤ 4.0%</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">진입 기준</div>
                      <div className="mt-0.5 text-lg font-extrabold text-rose-400">≥ 6.0%</div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Shared Verified Detail Body (VIX, MA200, HY Spread) */}
            {activePublished && activeSpec.accounts && activeAccount && (
              <>
                <section className="grid gap-4 md:grid-cols-2">
                  {renderVerdictCard(activeSpec.accounts.pension)}
                  {renderVerdictCard(activeSpec.accounts.isa)}
                </section>

                {/* Threshold Sweep Comparison BarChart */}
                <section className="rounded-2xl border border-[#1f2a40] bg-[#111726] p-5 sm:p-6">
                  <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-base font-bold text-white sm:text-lg">
                        기준별 만기 수익 중앙값 비교
                        <span className="ml-2 text-xs font-normal text-slate-400">
                          ({activeAccount.accountLabel})
                        </span>
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">{activeAccount.testBasis}</p>
                    </div>

                    <div className="inline-flex rounded-lg border border-[#24324d] bg-[#0b101d] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setAccountTab('pension')}
                        className={`rounded-md px-3 py-1.5 font-bold transition ${
                          accountTab === 'pension'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        연금저축 (20년)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccountTab('isa')}
                        className={`rounded-md px-3 py-1.5 font-bold transition ${
                          accountTab === 'isa'
                            ? 'bg-amber-400 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        중개형 ISA (3년)
                      </button>
                    </div>
                  </div>

                  <div className="h-[290px] w-full sm:h-[320px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={activeAccount.rows}
                        margin={{ top: 14, right: 16, left: 6, bottom: 6 }}
                      >
                        <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="shortLabel"
                          stroke="#64748b"
                          tick={{ fill: '#cbd5e1', fontSize: 11.5, fontWeight: 700 }}
                        />
                        <YAxis
                          domain={activeAccount.yDomain}
                          tickFormatter={(v: number) => fmtAxisMan(v)}
                          stroke="#64748b"
                          tick={{ fill: '#94a3b8', fontSize: 11 }}
                          width={70}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: '#334155',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                          formatter={(value: number, _name: string, props: { payload?: ThresholdRow }) => {
                            const row = props.payload;
                            const mddText = row ? ` · MDD ${row.mddPct.toFixed(1)}%` : '';
                            return [`${fmtMan(value)}${mddText}`, '만기 수익 중앙값'];
                          }}
                          labelFormatter={(_l: string, payload) => {
                            const row = payload?.[0]?.payload as ThresholdRow | undefined;
                            return row?.label ?? '';
                          }}
                        />
                        <Bar dataKey="finalMan" radius={[8, 8, 0, 0]} isAnimationActive={false}>
                          {activeAccount.rows.map((row) => (
                            <Cell key={row.key} fill={BAR_COLOR[row.kind]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div
                    className={`mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 ${
                      activeAccount.rows.length >= 7 ? 'md:grid-cols-7' : 'md:grid-cols-6'
                    }`}
                  >
                    {activeAccount.rows.map((row) => (
                      <div
                        key={row.key}
                        className={`rounded-lg border px-2 py-2 text-center text-[11px] ${
                          row.kind === 'selected'
                            ? 'border-sky-400/60 bg-sky-500/10'
                            : row.kind === 'benchmark'
                              ? 'border-emerald-400/60 bg-emerald-500/10'
                              : row.kind === 'warning'
                                ? 'border-amber-500/40 bg-amber-500/5'
                                : 'border-[#1f2a40] bg-[#0b101d]'
                        }`}
                      >
                        <div className="font-bold text-slate-200">{row.shortLabel}</div>
                        <div className="mt-0.5 text-slate-400">MDD {row.mddPct.toFixed(1)}%</div>
                        {row.note && (
                          <div
                            className={`mt-0.5 text-[10px] font-semibold ${
                              row.kind === 'warning'
                                ? 'text-amber-300'
                                : row.kind === 'selected'
                                  ? 'text-sky-300'
                                  : row.kind === 'benchmark'
                                    ? 'text-emerald-300'
                                    : 'text-slate-500'
                            }`}
                          >
                            {row.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 space-y-2 rounded-xl bg-[#0b101d] px-4 py-3 text-xs leading-relaxed text-slate-300">
                    <p>
                      <CheckCircle2 className="mr-1.5 inline h-3.5 w-3.5 text-emerald-400" />
                      {activeAccount.summaryNote}
                    </p>
                    <p className="text-slate-400">
                      <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5 text-amber-400" />
                      {activeAccount.rejectedNote}
                    </p>
                  </div>
                </section>
              </>
            )}

            {/* VIX History Chart */}
            {activeSpec.id === 'vix' && snapshot && snapshot.vixHistory.length > 0 && (
              <section className="rounded-2xl border border-[#1f2a40] bg-[#111726] p-5 sm:p-6">
                <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-white sm:text-lg">
                      최근 VIX · VIX3M 흐름 (2020~{snapshot.latestDate.slice(0, 4)})
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      2008~{snapshot.latestDate.slice(0, 4)}년 VIX ≥ 35 발동 {snapshot.vix.episodesSince2008}회는{' '}
                      {snapshot.vix.allInvertedSince2008
                        ? '전부 VIX > VIX3M 역전 상태였음.'
                        : '대부분 역전 상태였음.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                      VIX (30일)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                      VIX3M (3개월)
                    </span>
                  </div>
                </div>

                <div className="h-[260px] w-full sm:h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={snapshot.vixHistory} margin={{ top: 14, right: 16, left: 0, bottom: 6 }}>
                      <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={(d: string) => d.slice(0, 4)}
                        minTickGap={42}
                        stroke="#64748b"
                        tick={{ fill: '#94a3b8', fontSize: 12 }}
                      />
                      <YAxis domain={[10, 'auto']} stroke="#64748b" tick={{ fill: '#94a3b8', fontSize: 11 }} width={42} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                        labelFormatter={(d: string) => `기준일: ${d}`}
                      />
                      <ReferenceLine
                        y={35}
                        stroke="#f43f5e"
                        strokeDasharray="5 4"
                        strokeWidth={1.6}
                        label={{ value: '진입 35', position: 'insideTopRight', fill: '#fda4af', fontSize: 11, fontWeight: 700 }}
                      />
                      <ReferenceLine
                        y={20}
                        stroke="#34d399"
                        strokeDasharray="5 4"
                        strokeWidth={1.4}
                        label={{ value: '원복 20', position: 'insideBottomRight', fill: '#6ee7b7', fontSize: 11, fontWeight: 700 }}
                      />
                      <Line type="monotone" dataKey="vix" name="VIX (30일)" stroke="#fb7185" strokeWidth={2} dot={false} isAnimationActive={false} />
                      <Line type="monotone" dataKey="vix3m" name="VIX3M (3개월)" stroke="#38bdf8" strokeWidth={1.8} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            {/* MA200 Gap History Chart */}
            {activeSpec.id === 'ma200' && snapshot?.ma200History && snapshot.ma200History.length > 0 && (
              <section className="rounded-2xl border border-[#1f2a40] bg-[#111726] p-5 sm:p-6">
                <div className="mb-4">
                  <h2 className="text-base font-bold text-white sm:text-lg">
                    최근 나스닥100(QQQ) 200일선 이격도 흐름 (2020~{snapshot.latestDate.slice(0, 4)})
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    0% 위는 평시 유지·원복, 0~-10%는 관망(대기) 구간, -10% 이하는 과매도 진입 후보 구간임.
                  </p>
                </div>

                <div className="h-[260px] w-full sm:h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={snapshot.ma200History} margin={{ top: 14, right: 16, left: 4, bottom: 6 }}>
                      <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={(d: string) => d.slice(0, 4)}
                        minTickGap={42}
                        stroke="#64748b"
                        tick={{ fill: '#94a3b8', fontSize: 12 }}
                      />
                      <YAxis
                        tickFormatter={(v: number) => `${v}%`}
                        stroke="#64748b"
                        tick={{ fill: '#94a3b8', fontSize: 11 }}
                        width={46}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                        labelFormatter={(d: string) => `기준일: ${d}`}
                        formatter={(v: number) => [`${v >= 0 ? '+' : ''}${v.toFixed(2)}%`, '200일선 이격도']}
                      />
                      <ReferenceLine
                        y={0}
                        stroke="#34d399"
                        strokeDasharray="5 4"
                        strokeWidth={1.5}
                        label={{ value: '원복 0%', position: 'insideTopRight', fill: '#6ee7b7', fontSize: 11, fontWeight: 700 }}
                      />
                      <ReferenceLine
                        y={-10}
                        stroke="#f43f5e"
                        strokeDasharray="5 4"
                        strokeWidth={1.6}
                        label={{ value: '과매도 -10%', position: 'insideBottomRight', fill: '#fda4af', fontSize: 11, fontWeight: 700 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="gapPct"
                        name="200일선 이격도"
                        stroke="#38bdf8"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            {/* HY Spread History Chart */}
            {activeSpec.id === 'hy_spread' && activePublished && snapshot?.hyHistory && snapshot.hyHistory.length > 0 && (
              <section className="rounded-2xl border border-[#1f2a40] bg-[#111726] p-5 sm:p-6">
                <div className="mb-4">
                  <h2 className="text-base font-bold text-white sm:text-lg">
                    최근 미국 하이일드 스프레드 흐름 (2020~{snapshot.latestDate.slice(0, 4)})
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    4.0% 이하는 평시 유지·원복, 4.0~6.0%는 대기 구간, 6.0% 이상은 신용 경색 진입 후보 구간임.
                  </p>
                </div>

                <div className="h-[260px] w-full sm:h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={snapshot.hyHistory} margin={{ top: 14, right: 16, left: 4, bottom: 6 }}>
                      <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={(d: string) => d.slice(0, 4)}
                        minTickGap={42}
                        stroke="#64748b"
                        tick={{ fill: '#94a3b8', fontSize: 12 }}
                      />
                      <YAxis
                        domain={[2, 'auto']}
                        tickFormatter={(v: number) => `${v}%`}
                        stroke="#64748b"
                        tick={{ fill: '#94a3b8', fontSize: 11 }}
                        width={46}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                        labelFormatter={(d: string) => `기준일: ${d}`}
                        formatter={(v: number) => [`${v.toFixed(2)}%`, '하이일드 스프레드']}
                      />
                      <ReferenceLine
                        y={6}
                        stroke="#f43f5e"
                        strokeDasharray="5 4"
                        strokeWidth={1.6}
                        label={{ value: '진입 6.0%', position: 'insideTopRight', fill: '#fda4af', fontSize: 11, fontWeight: 700 }}
                      />
                      <ReferenceLine
                        y={4}
                        stroke="#34d399"
                        strokeDasharray="5 4"
                        strokeWidth={1.5}
                        label={{ value: '원복 4.0%', position: 'insideBottomRight', fill: '#6ee7b7', fontSize: 11, fontWeight: 700 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="value"
                        name="하이일드 스프레드"
                        stroke="#fbbf24"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            {/* Detail Body: Planned or Scheduled */}
            {(!activePublished || activeSpec.status === 'planned') && (
              <section className="rounded-2xl border border-[#24324d] bg-[#111726] p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 rounded-full border border-slate-600/60 bg-slate-800/70 px-3 py-1 text-xs font-bold text-slate-200">
                    <Clock className="h-3.5 w-3.5 text-sky-400" />
                    {activeSpec.publishAt ? '1월 4일 오후 12시 공개 예정' : activeSpec.badge}
                  </div>
                  {snapshot && <span className="text-xs text-slate-400">기준일: {snapshot.latestDate}</span>}
                </div>

                {snapshot && activeSpec.id === 'hy_spread' && (
                  <div className="mt-5 rounded-xl border border-[#1f2a40] bg-[#0b101d] p-4">
                    <div className="text-[11px] text-slate-400">현재 미국 하이일드 스프레드 (참고치)</div>
                    <div className="mt-0.5 text-2xl font-extrabold text-white">
                      {snapshot.hySpreadPreview.value !== null ? `${snapshot.hySpreadPreview.value.toFixed(2)}%` : '-'}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      출처: FRED BAMLH0A0HYM2 (신용 위기 시 6~10% 이상 급등)
                    </p>
                  </div>
                )}

                <div className="mt-5 space-y-2">
                  <h2 className="text-sm font-bold text-white">검증 예정 핵심 질문</h2>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                    {(activeSpec.plannedQuestions ?? []).map((q) => (
                      <li key={q} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                        <span>{q}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {activeSpec.roadmapNote && (
                  <p className="mt-5 rounded-xl bg-[#0b101d] px-4 py-3 text-xs text-slate-400">
                    {activeSpec.roadmapNote}
                  </p>
                )}
              </section>
            )}

            {/* Collapsible Accordions */}
            <section className="space-y-3">
              <div className="rounded-2xl border border-[#1f2a40] bg-[#111726]">
                <button
                  type="button"
                  onClick={() => setShowConcept((v) => !v)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
                >
                  <span className="flex items-center gap-2 text-sm font-bold text-slate-100">
                    <Info className="h-4 w-4 text-sky-400" />
                    {activeSpec.shortName} 원리 &amp; 핵심 근거 정리
                  </span>
                  {showConcept ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>
                {showConcept && (
                  <div className="border-t border-[#1e293b] px-5 py-5">
                    <ol className="space-y-2.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                      {activeSpec.conceptBullets.map((line, i) => (
                        <li key={line} className="flex gap-2.5">
                          <span className="shrink-0 font-bold text-sky-400">{i + 1}.</span>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[#1f2a40] bg-[#111726]">
                <button
                  type="button"
                  onClick={() => setShowRoadmap((v) => !v)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
                >
                  <span className="flex items-center gap-2 text-sm font-bold text-slate-100">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    공통 검증 원칙 &amp; 추가 예정 신호등 로드맵
                  </span>
                  {showRoadmap ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>
                {showRoadmap && (
                  <div className="space-y-3 border-t border-[#1e293b] px-5 py-5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                    <p>
                      <strong className="text-white">검증 원칙 (전 편 공통):</strong> 평소 리밸런싱 룰은 그대로 두고, 지표가 극단적 공포에 들어섰을 때만 예외 매수 후 원복하는 방식임. t일 종가 신호 → t+1일 체결, 원화(KRW) 환노출, 미국 배당세 15%, 수수료·슬리피지 반영, 단순 비중 고정 대조군 비교까지 모두 통과한 지표만 효과 우수로 분류함.
                    </p>
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
