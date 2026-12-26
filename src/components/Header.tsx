import {
  Activity,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { HARD_FILTER_MAX_ANNUAL_REBALANCES } from '../data/presets';
import { BacktestConfig, MarketDataMeta } from '../types/backtest';

interface HeaderProps {
  meta: MarketDataMeta;
  presets: BacktestConfig[];
  activePresetId: string;
  config: BacktestConfig;
  annualRebalances: number;
  passedHardFilter: boolean;
  isSyncing: boolean;
  syncMessage: string | null;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onSelectPreset: (preset: BacktestConfig) => void;
  onQuickTrack: (track: '10y' | '25y') => void;
  onCurrencyChange: (currency: 'KRW' | 'USD') => void;
  onRefreshData: () => void;
}

export function Header({
  meta,
  presets,
  activePresetId,
  config,
  annualRebalances,
  passedHardFilter,
  isSyncing,
  syncMessage,
  sidebarOpen,
  onToggleSidebar,
  onSelectPreset,
  onQuickTrack,
  onCurrencyChange,
  onRefreshData,
}: HeaderProps) {
  const is10Y = config.startDate === '2016-01-01';
  const is25Y = config.startDate <= meta.startDate;

  return (
    <header className="sticky top-0 z-30 border-b border-[#1f2a40] bg-[#0b0f19]/95 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleSidebar}
            className="rounded-lg border border-[#1f2a40] bg-[#131a2a] p-1.5 text-slate-300 transition hover:border-sky-500/50 hover:text-white"
            title={sidebarOpen ? '설정 패널 닫기' : '설정 패널 열기'}
          >
            {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 shadow-lg shadow-sky-500/20">
              <Activity className="h-4 w-4 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white sm:text-base">
                연금저축 2단 기어·히스테리시스 퀀트 백테스터
              </h1>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                뱅가드 200/175 부분 복귀 · 200MA×VIX/VIX3M 2×2 매트릭스 · 롤링 윈도우 4대 채점
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Hard Filter live badge */}
          <div
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
              passedHardFilter
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/50 bg-rose-500/15 text-rose-300'
            }`}
            title={`하드 필터: 연평균 리밸런싱 ${HARD_FILTER_MAX_ANNUAL_REBALANCES}회 이하 통과 (월 평균 1.5회 이하)`}
          >
            {passedHardFilter ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
            <span>{passedHardFilter ? 'PASS' : 'FAIL 실격'}</span>
            <span className="font-normal opacity-90">
              연 {annualRebalances.toFixed(1)}회 / {HARD_FILTER_MAX_ANNUAL_REBALANCES}회
            </span>
          </div>

          {/* 2-Track quick switcher */}
          <div className="flex overflow-hidden rounded-lg border border-[#1f2a40] bg-[#131a2a] text-xs">
            <button
              onClick={() => onQuickTrack('10y')}
              className={`px-2.5 py-1.5 font-medium transition ${
                is10Y ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="2016-01-01 ~ 최신 (알고리즘 봇 시장 튜닝)"
            >
              최근 10년 (봇)
            </button>
            <button
              onClick={() => onQuickTrack('25y')}
              className={`border-l border-[#1f2a40] px-2.5 py-1.5 font-medium transition ${
                is25Y ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-400 hover:text-slate-200'
              }`}
              title={`${meta.startDate} ~ 최신 (닷컴·금융위기 포함 생존 테스트)`}
            >
              25년+ (전체)
            </button>
          </div>

          {/* Currency toggle */}
          <div className="flex overflow-hidden rounded-lg border border-[#1f2a40] bg-[#131a2a] text-xs">
            <button
              onClick={() => onCurrencyChange('KRW')}
              className={`px-2.5 py-1.5 font-medium transition ${
                config.currency === 'KRW' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              KRW 환노출
            </button>
            <button
              onClick={() => onCurrencyChange('USD')}
              className={`border-l border-[#1f2a40] px-2.5 py-1.5 font-medium transition ${
                config.currency === 'USD' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              USD
            </button>
          </div>

          {/* Data badge & Sync */}
          <div className="flex items-center gap-1.5 rounded-lg border border-[#1f2a40] bg-[#131a2a] px-2.5 py-1 text-[11px]">
            {meta.isRealData ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span className={meta.isRealData ? 'text-slate-300' : 'text-amber-300'}>
              {meta.isRealData ? `실데이터 ${meta.endDate}` : '오프라인 폴백'}
            </span>
            <button
              onClick={onRefreshData}
              disabled={isSyncing}
              className="ml-1 flex items-center gap-1 rounded bg-[#1f2a40] px-1.5 py-0.5 text-[10px] font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? '동기화' : '동기화'}
            </button>
          </div>
        </div>
      </div>

      {/* 3 Core 40:40:20 combinations + Monthly Reference */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-[#1a2438] bg-[#0e1422] px-4 py-1.5">
        <span className="mr-1 text-[11px] font-medium text-slate-500">표준 균형형(40:40:20):</span>
        {presets.map((p) => {
          const active = activePresetId === p.id;
          return (
            <button
              key={p.id}
              onClick={() => onSelectPreset(p)}
              title={p.description}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                active
                  ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                  : 'border-[#1f2a40] bg-[#131a2a] text-slate-400 hover:border-slate-600 hover:text-slate-200'
              }`}
            >
              {p.name}
            </button>
          );
        })}
        {syncMessage && <span className="ml-auto text-[11px] text-emerald-400">{syncMessage}</span>}
      </div>
    </header>
  );
}
