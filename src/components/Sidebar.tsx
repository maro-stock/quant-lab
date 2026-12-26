import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  PieChart,
  SlidersHorizontal,
  ShieldCheck,
  Zap,
  BookmarkPlus,
} from 'lucide-react';
import {
  ALL_ASSETS,
  ASSET_META,
  AccountType,
  AssetId,
  BacktestConfig,
  CostMode,
  DestMode,
  RebalanceMode,
  TerDataMode,
  TrendIndex,
} from '../types/backtest';

interface SidebarProps {
  config: BacktestConfig;
  minDate: string;
  maxDate: string;
  onChange: (updater: (prev: BacktestConfig) => BacktestConfig) => void;
  onSaveStrategy: () => void;
}

function AccordionSection({
  title,
  icon,
  defaultOpen = true,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-[#1f2a40]">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-200 transition hover:bg-[#182135]"
      >
        <span className="flex items-center gap-2">
          {icon}
          {title}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        )}
      </button>
      {open && <div className="space-y-3 px-4 pb-4 pt-1 text-xs">{children}</div>}
    </div>
  );
}

function NumberField({
  label,
  value,
  step = 1,
  min,
  max,
  suffix,
  onChange,
  title,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  onChange: (v: number) => void;
  title?: string;
}) {
  return (
    <label className="flex flex-col gap-1" title={title}>
      <span className="text-[11px] text-slate-400">{label}</span>
      <div className="flex items-center rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1 focus-within:border-sky-500">
        <input
          type="number"
          className="w-full bg-transparent text-xs text-slate-100 outline-none tabular-nums"
          value={Number.isFinite(value) ? value : 0}
          step={step}
          min={min}
          max={max}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        {suffix && <span className="ml-1 shrink-0 text-[10px] text-slate-500">{suffix}</span>}
      </div>
    </label>
  );
}

export function Sidebar({ config, minDate, maxDate, onChange, onSaveStrategy }: SidebarProps) {
  const weightSum = ALL_ASSETS.reduce((s, a) => s + config.weights[a], 0);
  const effectiveDestBand =
    config.stage1.destMode === 'inset'
      ? Math.max(0, config.stage1.triggerBandPct - config.stage1.destInsetPct)
      : Math.max(0, (config.stage1.triggerBandPct * config.stage1.destRatioPct) / 100);

  const normalizeWeightBtn = () => {
    if (weightSum <= 0) return;
    onChange((prev) => {
      const next = { ...prev.weights };
      let running = 0;
      ALL_ASSETS.forEach((a, idx) => {
        if (idx === ALL_ASSETS.length - 1) {
          next[a] = Math.max(0, Math.round((100 - running) * 10) / 10);
        } else {
          const val = Math.round(((prev.weights[a] / weightSum) * 100) * 10) / 10;
          next[a] = val;
          running += val;
        }
      });
      return { ...prev, weights: next };
    });
  };

  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-r border-[#1f2a40] bg-[#101624] lg:w-[320px] lg:overflow-y-auto">
      <div className="border-b border-[#1f2a40] p-3">
        <button
          onClick={onSaveStrategy}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          현재 전략 비교함에 저장
        </button>
      </div>

      {/* 1. Portfolio & Period */}
      <AccordionSection title="포트폴리오 (40:40:20) & 기간" icon={<PieChart className="h-3.5 w-3.5 text-sky-400" />} defaultOpen>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-slate-400">시작일</span>
            <input
              type="date"
              min={minDate}
              max={config.endDate}
              value={config.startDate}
              onChange={(e) => onChange((p) => ({ ...p, startDate: e.target.value }))}
              className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-sky-500"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-slate-400">종료일</span>
            <input
              type="date"
              min={config.startDate}
              max={maxDate}
              value={config.endDate}
              onChange={(e) => onChange((p) => ({ ...p, endDate: e.target.value }))}
              className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-sky-500"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="초기 거치금"
            value={Math.round(config.initialCapital / 10_000)}
            step={500}
            min={100}
            suffix="만원"
            onChange={(v) => onChange((p) => ({ ...p, initialCapital: Math.max(100, v) * 10_000 }))}
          />
          <NumberField
            label="월 적립금 (DCA)"
            value={Math.round(config.monthlyContribution / 10_000)}
            step={50}
            min={0}
            suffix="만원"
            onChange={(v) => onChange((p) => ({ ...p, monthlyContribution: Math.max(0, v) * 10_000 }))}
          />
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-300">목표 기본 비중</span>
            <div className="flex items-center gap-1.5">
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  Math.abs(weightSum - 100) < 0.2 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                합계 {weightSum.toFixed(0)}%
              </span>
              {Math.abs(weightSum - 100) >= 0.2 && (
                <button
                  onClick={normalizeWeightBtn}
                  className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300 hover:bg-amber-500/30"
                >
                  100% 맞춤
                </button>
              )}
            </div>
          </div>

          {ALL_ASSETS.map((a: AssetId) => {
            const meta = ASSET_META[a];
            return (
              <div key={a} className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 text-slate-300" title={meta.description}>
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                    {meta.shortName}
                  </span>
                  <span className="font-mono text-slate-200 tabular-nums">{config.weights[a].toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={config.weights[a]}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      weights: { ...p.weights, [a]: Number(e.target.value) },
                    }))
                  }
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#1f2a40]"
                />
              </div>
            );
          })}
        </div>
      </AccordionSection>

      {/* 2. 1단 기어 (Vanguard 200/175) & 공통 쿨다운 */}
      <AccordionSection
        title="1단 기어 (뱅가드 200/175)"
        icon={<SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400" />}
        defaultOpen
      >
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-slate-400">리밸런싱 방식</span>
          <select
            value={config.rebalanceMode}
            onChange={(e) => onChange((p) => ({ ...p, rebalanceMode: e.target.value as RebalanceMode }))}
            className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
          >
            <option value="two_gear_hysteresis">2단 기어 + 뱅가드 200/175 (명세 표준)</option>
            <option value="monthly">월말 1회 달력 기준 (참고 비교군)</option>
            <option value="quarterly">분기말 1회 달력 기준</option>
            <option value="none">리밸런싱 없음 (Buy & Hold)</option>
          </select>
        </label>

        {config.rebalanceMode === 'two_gear_hysteresis' && (
          <>
            <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-200">
              <span>1단 기어 상시 비중 조절 사용</span>
              <input
                type="checkbox"
                checked={config.stage1.enabled}
                onChange={(e) =>
                  onChange((p) => ({ ...p, stage1: { ...p.stage1, enabled: e.target.checked } }))
                }
                className="accent-emerald-500"
              />
            </label>

            {config.stage1.enabled && (
              <div className="space-y-2 rounded-lg border border-[#1f2a40] bg-[#0d1320] p-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    label="이탈 임계치 (Δ_trigger)"
                    value={config.stage1.triggerBandPct}
                    step={0.5}
                    min={1.0}
                    max={15.0}
                    suffix="%p"
                    onChange={(v) =>
                      onChange((p) => ({ ...p, stage1: { ...p.stage1, triggerBandPct: Math.max(0.5, v) } }))
                    }
                    title="목표 비중에서 이 폭만큼 이탈 시 발동 (탐색 권장 2.0~8.0%p)"
                  />
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-400">복귀 목표 방식</span>
                    <select
                      value={config.stage1.destMode}
                      onChange={(e) =>
                        onChange((p) => ({ ...p, stage1: { ...p.stage1, destMode: e.target.value as DestMode } }))
                      }
                      className="rounded-md border border-[#24324d] bg-[#0b0f19] px-1.5 py-1 text-[11px] text-slate-100"
                    >
                      <option value="inset">경계선 안쪽 X%p</option>
                      <option value="ratio">이탈폭의 Y% 지점</option>
                    </select>
                  </label>
                </div>

                {config.stage1.destMode === 'inset' ? (
                  <NumberField
                    label="경계선 안쪽 여백 (Δ_inset)"
                    value={config.stage1.destInsetPct}
                    step={0.25}
                    min={0.1}
                    max={5.0}
                    suffix="%p"
                    onChange={(v) =>
                      onChange((p) => ({ ...p, stage1: { ...p.stage1, destInsetPct: Math.max(0, v) } }))
                    }
                    title="기본 0.25%p → ±2.00%p 이탈 시 ±1.75%p까지만 부분 복귀"
                  />
                ) : (
                  <NumberField
                    label="복귀 경계 비율 (% of Δ_trigger)"
                    value={config.stage1.destRatioPct}
                    step={5}
                    min={0}
                    max={95}
                    suffix="%"
                    onChange={(v) =>
                      onChange((p) => ({
                        ...p,
                        stage1: { ...p.stage1, destRatioPct: Math.min(95, Math.max(0, v)) },
                      }))
                    }
                    title="이탈폭의 50~85% 지점까지만 부분 복귀"
                  />
                )}

                <div className="rounded bg-emerald-500/10 px-2 py-1.5 text-[11px] text-emerald-300 tabular-nums">
                  규칙: <strong>±{config.stage1.triggerBandPct.toFixed(2)}%p</strong> 이탈 시 →{' '}
                  <strong>±{effectiveDestBand.toFixed(2)}%p</strong> 까지만 부분 복귀
                </div>
              </div>
            )}

            <NumberField
              label="공통 쿨다운 (과매매 방지)"
              value={config.cooldownDays}
              step={1}
              min={0}
              max={60}
              suffix="거래일"
              onChange={(v) => onChange((p) => ({ ...p, cooldownDays: Math.max(0, Math.round(v)) }))}
              title="리밸런싱 실행 후 10~15거래일 재실행 방지 (하드필터: 연 18회 이하)"
            />
          </>
        )}
      </AccordionSection>

      {/* 3. 2단 기어 (200MA × VIX/VIX3M 2x2 Matrix) */}
      <AccordionSection
        title="2단 기어 (200MA × VIX/VIX3M)"
        icon={<Zap className="h-3.5 w-3.5 text-amber-400" />}
        defaultOpen={false}
      >
        <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-200">
          <span className="font-semibold text-amber-300">2×2 국면 매트릭스 활성화</span>
          <input
            type="checkbox"
            checked={config.stage2.enabled}
            onChange={(e) =>
              onChange((p) => ({ ...p, stage2: { ...p.stage2, enabled: e.target.checked } }))
            }
            className="accent-amber-500"
          />
        </label>

        {config.stage2.enabled && (
          <div className="space-y-2.5 rounded-lg border border-[#1f2a40] bg-[#0d1320] p-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] text-slate-400">200MA 기준 지수</span>
                <select
                  value={config.stage2.trendIndex}
                  onChange={(e) =>
                    onChange((p) => ({ ...p, stage2: { ...p.stage2, trendIndex: e.target.value as TrendIndex } }))
                  }
                  className="rounded border border-[#24324d] bg-[#0b0f19] px-1.5 py-1 text-[11px] text-slate-100"
                >
                  <option value="qqq">나스닥100 (QQQ)</option>
                  <option value="spy">S&P500 (SPY)</option>
                </select>
              </label>
              <NumberField
                label="연속 확인"
                value={config.stage2.trendConfirmDays}
                step={1}
                min={1}
                max={10}
                suffix="일"
                onChange={(v) =>
                  onChange((p) => ({ ...p, stage2: { ...p.stage2, trendConfirmDays: Math.max(1, Math.round(v)) } }))
                }
              />
              <NumberField
                label="200MA 버퍼 (±)"
                value={config.stage2.trendBufferPct}
                step={0.5}
                min={0.5}
                max={8}
                suffix="%"
                onChange={(v) => onChange((p) => ({ ...p, stage2: { ...p.stage2, trendBufferPct: Math.max(0, v) } }))}
              />
              <NumberField
                label="Q3 돌파 유지"
                value={config.stage2.q3HoldDays}
                step={5}
                min={5}
                max={120}
                suffix="일"
                onChange={(v) => onChange((p) => ({ ...p, stage2: { ...p.stage2, q3HoldDays: Math.max(5, Math.round(v)) } }))}
                title="상향 돌파 투입 후 1단 기어로 재장전하기 전 유지 거래일"
              />
            </div>

            <div className="border-t border-[#1f2a40] pt-2">
              <div className="mb-1 text-[10px] font-medium text-sky-300">VIX/VIX3M 슈미트 트리거</div>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label="백워데이션 진입 (>)"
                  value={config.stage2.vixRatioEntry}
                  step={0.01}
                  min={0.95}
                  max={1.2}
                  onChange={(v) => onChange((p) => ({ ...p, stage2: { ...p.stage2, vixRatioEntry: v } }))}
                />
                <NumberField
                  label="콘탱고 해제 (<)"
                  value={config.stage2.vixRatioExit}
                  step={0.01}
                  min={0.8}
                  max={1.0}
                  onChange={(v) => onChange((p) => ({ ...p, stage2: { ...p.stage2, vixRatioExit: v } }))}
                />
              </div>
              <label className="mt-2 flex cursor-pointer items-center justify-between text-[10px] text-slate-400">
                <span>2007-12 이전 VIX≥25/≤20 대체</span>
                <input
                  type="checkbox"
                  checked={config.stage2.pre2007VixFallback}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      stage2: { ...p.stage2, pre2007VixFallback: e.target.checked },
                    }))
                  }
                  className="accent-sky-500"
                />
              </label>
            </div>

            <div className="border-t border-[#1f2a40] pt-2">
              <div className="mb-1 text-[10px] font-medium text-emerald-300">국면별 CD 총알 투입 비율</div>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label="Q1 단기패닉 투입"
                  value={config.stage2.q1DeployPct}
                  step={5}
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={(v) => onChange((p) => ({ ...p, stage2: { ...p.stage2, q1DeployPct: Math.min(100, Math.max(0, v)) } }))}
                />
                <NumberField
                  label="Q3 돌파 본격투입"
                  value={config.stage2.q3DeployPct}
                  step={5}
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={(v) => onChange((p) => ({ ...p, stage2: { ...p.stage2, q3DeployPct: Math.min(100, Math.max(0, v)) } }))}
                />
                <NumberField
                  label="Q2 깊은낙폭 기준"
                  value={config.stage2.q2DeepDdPct}
                  step={2}
                  min={-50}
                  max={-5}
                  suffix="%"
                  onChange={(v) => onChange((p) => ({ ...p, stage2: { ...p.stage2, q2DeepDdPct: v } }))}
                />
                <NumberField
                  label="Q2 소량 분할투입"
                  value={config.stage2.q2DeepDeployPct}
                  step={5}
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={(v) => onChange((p) => ({ ...p, stage2: { ...p.stage2, q2DeepDeployPct: Math.min(100, Math.max(0, v)) } }))}
                />
              </div>
            </div>
          </div>
        )}
      </AccordionSection>

      {/* 4. Cost & Tax Model */}
      <AccordionSection
        title="연금저축 비용 · 세금 · TER"
        icon={<ShieldCheck className="h-3.5 w-3.5 text-purple-400" />}
        defaultOpen={false}
      >
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-slate-400">운용 계좌 유형</span>
          <select
            value={config.accountType}
            onChange={(e) => onChange((p) => ({ ...p, accountType: e.target.value as AccountType }))}
            className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1.5 text-xs text-slate-100"
          >
            <option value="pension">연금저축 (양도세 0% 과세이연)</option>
            <option value="isa">중개형 ISA (9.9% 분리과세)</option>
            <option value="general">일반 해외주식 (22% 양도세)</option>
          </select>
        </label>

        {config.accountType !== 'general' && (
          <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-300">
            <span>미국 배당세 15% 선차감 (SCHD 비교)</span>
            <input
              type="checkbox"
              checked={config.applyUsDivTax}
              onChange={(e) => onChange((p) => ({ ...p, applyUsDivTax: e.target.checked }))}
              className="accent-purple-500"
            />
          </label>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-slate-400">거래비용 모델 (증권거래세 0%)</span>
          <select
            value={config.costModel.costMode}
            onChange={(e) =>
              onChange((p) => ({ ...p, costModel: { ...p.costModel, costMode: e.target.value as CostMode } }))
            }
            className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1.5 text-xs text-slate-100"
          >
            <option value="dynamic">국면별 정밀 모델 (VIX≥25·금 할증)</option>
            <option value="flat_roundtrip">왕복 일괄 단순화 (0.15~0.20%)</option>
          </select>
        </label>

        {config.costModel.costMode === 'dynamic' ? (
          <div className="grid grid-cols-3 gap-1.5">
            <NumberField
              label="수수료(편도)"
              value={config.costModel.commissionPct}
              step={0.002}
              min={0}
              max={0.2}
              suffix="%"
              onChange={(v) => onChange((p) => ({ ...p, costModel: { ...p.costModel, commissionPct: Math.max(0, v) } }))}
            />
            <NumberField
              label="평시 슬립"
              value={config.costModel.normalSlippagePct}
              step={0.01}
              min={0}
              max={0.3}
              suffix="%"
              onChange={(v) => onChange((p) => ({ ...p, costModel: { ...p.costModel, normalSlippagePct: Math.max(0, v) } }))}
            />
            <NumberField
              label="급락·금"
              value={config.costModel.stressSlippagePct}
              step={0.01}
              min={0}
              max={0.5}
              suffix="%"
              onChange={(v) => onChange((p) => ({ ...p, costModel: { ...p.costModel, stressSlippagePct: Math.max(0, v) } }))}
            />
          </div>
        ) : (
          <NumberField
            label="왕복 일괄 비용 (매도+매수)"
            value={config.costModel.flatRoundTripPct}
            step={0.01}
            min={0}
            max={1.0}
            suffix="%"
            onChange={(v) => onChange((p) => ({ ...p, costModel: { ...p.costModel, flatRoundTripPct: Math.max(0, v) } }))}
          />
        )}

        <label className="flex flex-col gap-1 border-t border-[#1f2a40] pt-2">
          <span className="text-[11px] text-slate-400">ETF 실부담비용률(TER) 차감 기준</span>
          <select
            value={config.costModel.terDataMode}
            onChange={(e) =>
              onChange((p) => ({
                ...p,
                costModel: { ...p.costModel, terDataMode: e.target.value as TerDataMode },
              }))
            }
            className="rounded-md border border-[#24324d] bg-[#0b0f19] px-2 py-1.5 text-xs text-slate-100"
          >
            <option value="synthetic_us_fx">합성 데이터 (일할 TER 추가 차감)</option>
            <option value="domestic_adjusted">국내 상장 수정주가 (추가 차감 0%)</option>
          </select>
        </label>

        {config.costModel.terDataMode === 'synthetic_us_fx' && (
          <div className="grid grid-cols-3 gap-1.5">
            {ALL_ASSETS.map((a) => (
              <NumberField
                key={a}
                label={ASSET_META[a].shortName}
                value={config.terPct[a]}
                step={0.01}
                min={0}
                max={2}
                onChange={(v) => onChange((p) => ({ ...p, terPct: { ...p.terPct, [a]: Math.max(0, v) } }))}
              />
            ))}
          </div>
        )}
      </AccordionSection>
    </aside>
  );
}
