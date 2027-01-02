import { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Gauge,
  PieChart,
  Layers,
  ExternalLink,
  ArrowRight,
  ShieldCheck,
  FlaskConical,
} from 'lucide-react';
import {
  FEAR_GREED_SIGNALS,
  isPreviewQuery,
  isSignalPublished,
} from '../data/fearGreedSignals';
import type { AiPredictionReport } from '../types/aiPrediction';
import type { FearGreedSnapshot } from '../types/fearGreed';

export default function HubApp() {
  const [aiReport, setAiReport] = useState<AiPredictionReport | null>(null);
  const [signalSnap, setSignalSnap] = useState<FearGreedSnapshot | null>(null);
  const previewMode = useMemo(() => isPreviewQuery(), []);
  const hySpec = useMemo(() => FEAR_GREED_SIGNALS.find((s) => s.id === 'hy_spread'), []);
  const hyPublished = hySpec ? isSignalPublished(hySpec, previewMode) : false;

  useEffect(() => {
    fetch(`./data/ai-prediction-report.json?t=${Date.now()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setAiReport(json))
      .catch(() => setAiReport(null));

    fetch(`./data/fear-greed-snapshot.json?t=${Date.now()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setSignalSnap(json))
      .catch(() => setSignalSnap(null));
  }, []);

  const defaultMode = aiReport?.modes.find((m) => m.id === aiReport.defaultModeId) ?? aiReport?.modes[0];
  const rfTest = defaultMode?.withCost.models.rf_deep.test;
  const bhTest = defaultMode?.withCost.models.buy_hold.test;

  const vixBadge =
    signalSnap?.vix.light === 'buy_trigger'
      ? { text: '빨간불 · 매수 발동', cls: 'text-rose-400' }
      : signalSnap?.vix.light === 'watch' || signalSnap?.vix.light === 'caution'
        ? { text: '노란불 · 경계', cls: 'text-amber-300' }
        : { text: '초록불 · 평시 안정', cls: 'text-emerald-400' };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100">
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        {/* Hero */}
        <header className="mb-12 space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-300">
            <FlaskConical className="h-3.5 w-3.5" />
            퀀트 백테스트 실험실
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            직접 검증하는 투자 전략 리포트
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
            말뿐인 투자 공식이 아니라 <strong className="text-slate-200">데이터로 이론을 먼저 검증하고, 실제 계좌에 그대로 적용해 성과를 추적·평가</strong>하는 투자 실험실임.
          </p>
        </header>

        {/* Experiments Grid */}
        <div className="grid gap-5 md:grid-cols-2">
          {/* Card 1: AI Prediction */}
          <a
            href="./ai-prediction/"
            className="group relative flex flex-col justify-between rounded-2xl border border-rose-500/30 bg-gradient-to-br from-[#141928] to-[#1a1324] p-6 transition hover:border-rose-400/60 hover:shadow-xl hover:shadow-rose-500/10 md:col-span-2"
          >
            <div>
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
                  <Brain className="h-6 w-6" />
                </div>
                <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                  실전 검증
                </span>
              </div>
              <h2 className="text-xl font-bold text-white transition group-hover:text-rose-200">
                AI로 주가 예측, 실전에서 가능할까?
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
                머신러닝(랜덤포레스트)과 딥러닝(신경망 MLP)에 27년 치 나스닥100 데이터를 정직하게 학습시켰음.
                4개 분할 시점(2012·2015·2018·2021)과 매년 재학습(Walk-Forward)까지 직접 눌러보며 확인 가능함.
              </p>

              {rfTest && bhTest && defaultMode && (
                <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-black/25 p-4 sm:grid-cols-4">
                  <div>
                    <div className="text-[11px] text-slate-400">머신러닝 AI 실전 MDD</div>
                    <div className="mt-0.5 text-lg font-bold text-rose-400">{rfTest.mddPct.toFixed(1)}%</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">머신러닝 AI 회복 기간</div>
                    <div className="mt-0.5 text-lg font-bold text-rose-300">
                      {rfTest.maxRecoveryDays.toLocaleString()}일
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">주가 예상 적중률</div>
                    <div className="mt-0.5 text-lg font-bold text-slate-100">{rfTest.hitRatePct.toFixed(1)}%</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">나스닥 존버 MDD (참고)</div>
                    <div className="mt-0.5 text-lg font-bold text-emerald-400">{bhTest.mddPct.toFixed(1)}%</div>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center gap-1.5 text-sm font-semibold text-rose-300 transition group-hover:translate-x-1">
              실험 결과 직접 눌러보기
              <ArrowRight className="h-4 w-4" />
            </div>
          </a>

          {/* Card 2 (Directly below AI Prediction): Fear & Greed Buy Traffic Light */}
          <a
            href={previewMode ? './fear-greed-signals/?preview=1' : './fear-greed-signals/'}
            className="group relative flex flex-col justify-between rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#141928] to-[#1c1a16] p-6 transition hover:border-amber-400/60 hover:shadow-xl hover:shadow-amber-500/10 md:col-span-2"
          >
            <div>
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                  <Gauge className="h-6 w-6" />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                    {hyPublished ? '3종 검증 완료 · VIX 1위' : '2종 검증 완료 · VIX 1위'}
                  </span>
                  <span className="rounded-full border border-slate-600/60 bg-slate-800/70 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                    {hyPublished ? '종합 결합편 예정' : '하이일드 1/4 정오 공개'}
                  </span>
                </div>
              </div>
              <h2 className="text-xl font-bold text-white transition group-hover:text-amber-200">
                공포탐욕지수 매수 신호등
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
                {hyPublished
                  ? '평소 리밸런싱 룰은 유지하고, 극단적 공포가 터졌을 때만 예외 매수 후 원복하는 신호등을 지표별로 검증함. VIX ≥ 35는 효과 우수(연금저축), 나스닥 200일선·하이일드 스프레드는 단독 비추천으로 정리됨.'
                  : '평소 리밸런싱 룰은 유지하고, 극단적 공포가 터졌을 때만 예외 매수 후 원복하는 신호등을 지표별로 검증함. VIX ≥ 35는 효과 우수(연금저축), 나스닥 200일선은 단독 비추천으로 정리됐고 하이일드 스프레드도 1월 4일 정오 공개 예정임.'}
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-black/25 p-4 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-slate-400">현재 VIX 신호등</div>
                  <div className={`mt-0.5 text-sm font-bold sm:text-base ${vixBadge.cls}`}>
                    {vixBadge.text}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">현재 VIX / VIX3M</div>
                  <div className="mt-0.5 text-lg font-bold text-white">
                    {signalSnap
                      ? `${signalSnap.vix.value.toFixed(1)} / ${signalSnap.vix.vix3m?.toFixed(1) ?? '-'}`
                      : '-'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">연금저축 (VIX≥35 · 금 유지)</div>
                  <div className="mt-0.5 text-lg font-bold text-emerald-400">효과 우수 (7억 7,799만)</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">중개형 ISA (3년차 금지)</div>
                  <div className="mt-0.5 text-lg font-bold text-amber-300">효과 미미</div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-1.5 text-sm font-semibold text-amber-300 transition group-hover:translate-x-1">
              신호등 상세 결과 열기
              <ArrowRight className="h-4 w-4" />
            </div>
          </a>

          {/* Left Bottom Card: Pension Tracker */}
          <a
            href="https://maro-stock.github.io/Pension-tracker/#pension"
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col justify-between rounded-2xl border border-[#1f2a40] bg-[#111726] p-6 transition hover:border-emerald-500/50 hover:shadow-lg hover:shadow-emerald-500/10"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <PieChart className="h-5 w-5" />
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  실시간 · 70:20:10
                </span>
              </div>
              <h2 className="text-lg font-bold text-white transition group-hover:text-emerald-200">
                연금저축 자산배분 트래커
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                나스닥100 70 · 미국배당다우 20 · KRX금현물 10 비중으로 운용 중인 실전 연금저축 계좌를 총액 1,000만 원 기준으로 환산해 실시간 추적함.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-sm font-semibold text-emerald-400 transition group-hover:translate-x-1">
              새 탭에서 열기
              <ExternalLink className="h-3.5 w-3.5" />
            </div>
          </a>

          {/* Right Bottom Card: ISA Tracker */}
          <a
            href="https://maro-stock.github.io/Pension-tracker/#isa"
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col justify-between rounded-2xl border border-[#1f2a40] bg-[#111726] p-6 transition hover:border-sky-500/50 hover:shadow-lg hover:shadow-sky-500/10"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                  <Layers className="h-5 w-5" />
                </div>
                <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-sky-300">
                  실시간 · 60:20:20
                </span>
              </div>
              <h2 className="text-lg font-bold text-white transition group-hover:text-sky-200">
                ISA 자산배분 트래커
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                나스닥100 60 · KRX금현물 20 · CD금리 20 비중으로 운용 중인 3년 만기 중개형 ISA 계좌를 총액 1,000만 원 기준으로 환산해 실시간 추적함.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-sm font-semibold text-sky-400 transition group-hover:translate-x-1">
              새 탭에서 열기
              <ExternalLink className="h-3.5 w-3.5" />
            </div>
          </a>
        </div>

        {/* Common Verification Rules */}
        <footer className="mt-12 rounded-2xl border border-[#1f2a40] bg-[#0f1523] p-5">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold text-slate-200">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            모든 실험 공통 검증 원칙 (backtest_config.json 강제 적용)
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            ① 신호 발생 후 익일 시가(<code className="text-slate-300">next_open</code>) 체결 ·
            ② 원화(KRW) 환노출 + 미국 배당세 15% + 수수료·슬리피지 반영 ·
            ③ 롤링(중앙값·하위 10%) 검증 ·
            ④ 학습/검증 분리 및 4대 위기(2000·2008·2020·2022) 포함 ·
            ⑤ MDD와 회복 기간을 수익률보다 최상단에 우선 표시
          </p>
        </footer>
      </div>
    </div>
  );
}
