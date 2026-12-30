import { useEffect, useState } from 'react';
import {
  Brain,
  PieChart,
  Layers,
  ExternalLink,
  ArrowRight,
  ShieldCheck,
  FlaskConical,
} from 'lucide-react';
import type { AiPredictionReport } from '../types/aiPrediction';

export default function HubApp() {
  const [aiReport, setAiReport] = useState<AiPredictionReport | null>(null);

  useEffect(() => {
    fetch(`./data/ai-prediction-report.json?t=${Date.now()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setAiReport(json))
      .catch(() => setAiReport(null));
  }, []);

  const defaultMode = aiReport?.modes.find((m) => m.id === aiReport.defaultModeId) ?? aiReport?.modes[0];
  const rfTest = defaultMode?.withCost.models.rf_deep.test;
  const bhTest = defaultMode?.withCost.models.buy_hold.test;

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
            말뿐인 투자 공식이 아니라 <strong className="text-slate-200">익일 시가 체결 · 원화(KRW) 환노출 · 미국 배당세 15% · 실제 수수료·슬리피지 · 롤링 검증</strong> 원칙으로 돌려본 실험들을 독립 페이지로 공개함.
          </p>
        </header>

        {/* Experiments Grid */}
        <div className="grid gap-5 md:grid-cols-2">
          {/* Featured Card: AI Prediction */}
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
                  NEW · 실전 검증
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

          {/* Left Card: Pension Tracker */}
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

          {/* Right Card: ISA Tracker */}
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
