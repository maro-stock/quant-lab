import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Award, CheckCircle2, Info, Rocket, Shield, TrendingUp } from 'lucide-react';
import {
  COMBO_GROUP_META,
  ExperimentCandidateResult,
  ExperimentReport,
} from '../engine/experimentSuite';
import { formatPct } from '../utils/format';

interface ReportOverviewProps {
  report: ExperimentReport;
  onJumpToLeaderboard: () => void;
}

function fmtMan(val: number): string {
  return `${Math.round(val / 10_000).toLocaleString()}만 원`;
}

function WinnerCard({
  rankBadge,
  title,
  subtitle,
  icon,
  accentClass,
  cand,
  reason,
  selected,
  onSelect,
}: {
  rankBadge: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  accentClass: string;
  cand: ExperimentCandidateResult;
  reason: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      onClick={onSelect}
      className={`flex flex-col rounded-2xl border p-5 text-left transition ${accentClass} ${
        selected ? 'ring-2 ring-white/70' : 'hover:border-slate-500'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/30">{icon}</div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{rankBadge}</span>
            <h3 className="text-base font-bold text-white">{title}</h3>
          </div>
        </div>
        <span className="rounded-full bg-black/30 px-2.5 py-1 font-mono text-xs font-bold text-white tabular-nums">
          {cand.totalScore.toFixed(1)}점
        </span>
      </div>

      <div className="mt-3 rounded-xl bg-black/25 p-3">
        <div className="text-xs font-semibold text-white">{cand.groupLabel} · {cand.allocLabel}</div>
        <div className="mt-0.5 text-[11px] text-slate-300">{cand.variantLabel} · {subtitle}</div>

        <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-white/10 pt-2.5 tabular-nums">
          <div>
            <div className="text-[10px] text-slate-400">1,000만 원 → 5년 후 (중앙값)</div>
            <div className="text-xl font-extrabold text-white">{fmtMan(cand.medianFinalKrw)}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-slate-400">하위 10% 최악 시점</div>
            <div className="text-sm font-bold text-amber-300">{fmtMan(cand.p10FinalKrw)}</div>
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-2 text-center text-[11px] tabular-nums">
        <div className="rounded-lg bg-black/20 py-1.5">
          <div className="text-[9px] text-slate-400">CAGR</div>
          <div className="font-bold text-sky-300">{formatPct(cand.medianCagr, 1)}</div>
        </div>
        <div className="rounded-lg bg-black/20 py-1.5">
          <div className="text-[9px] text-slate-400">MDD</div>
          <div className="font-bold text-rose-300">{formatPct(cand.medianMdd, 1)}</div>
        </div>
        <div className="rounded-lg bg-black/20 py-1.5">
          <div className="text-[9px] text-slate-400">회복(TTR)</div>
          <div className="font-bold text-white">{cand.medianTtrDays}일</div>
        </div>
        <div className="rounded-lg bg-black/20 py-1.5">
          <div className="text-[9px] text-slate-400">연 횟수</div>
          <div className="font-bold text-emerald-300">{cand.meanAnnualRebalances.toFixed(1)}회</div>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-slate-300">{reason}</p>
    </button>
  );
}

export function ReportOverview({ report, onJumpToLeaderboard }: ReportOverviewProps) {
  const byId = (id: string) => report.candidates.find((c) => c.id === id) ?? report.candidates[0];
  const wOverall = byId(report.winners.overallId);
  const wGrowth = byId(report.winners.growthId);
  const wDefense = byId(report.winners.defensiveId);

  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(report.winners.overallId);

  const cohortSeries = report.cohortSeriesById[selectedSeriesId] ?? [];
  const selectedCand = byId(selectedSeriesId);

  const scatterData = useMemo(
    () =>
      report.candidates
        .filter((c) => c.passedHardFilter)
        .map((c) => ({
          id: c.id,
          name: c.fullName,
          group: c.group,
          mddAbs: Number(Math.abs(c.medianMdd).toFixed(2)),
          cagr: c.medianCagr,
          score: c.totalScore,
          finalMan: Math.round(c.medianFinalKrw / 10_000),
          color: COMBO_GROUP_META[c.group].color,
        })),
    [report.candidates],
  );

  const coreBarData = report.core404020Comparison.map((c) => ({
    name: `${c.groupLabel}\n(${c.allocLabel})`,
    shortName: c.groupLabel,
    medianMan: Math.round(c.medianFinalKrw / 10_000),
    p10Man: Math.round(c.p10FinalKrw / 10_000),
    color: COMBO_GROUP_META[c.group].color,
  }));

  const selectableCohortIds = [
    { id: wOverall.id, label: `🏆 종합1위: ${wOverall.groupLabel} (${wOverall.allocLabel})` },
    { id: wGrowth.id, label: `🚀 수익성: ${wGrowth.groupLabel} (${wGrowth.allocLabel})` },
    { id: wDefense.id, label: `🛡️ 방어형: ${wDefense.groupLabel} (${wDefense.allocLabel})` },
    ...report.core404020Comparison.map((c) => ({
      id: c.id,
      label: `표준 ${c.groupLabel} (${c.allocLabel})`,
    })),
  ].filter((item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx);

  return (
    <div className="space-y-6">
      {/* 1. Top 3 Winners */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-white">최종 추천 포트폴리오 TOP 3</h2>
            <p className="text-xs text-slate-400">
              총 <strong>{report.totalTested}개</strong> 조합을 <strong>{report.windowCount}개의 5년 롤링 구간</strong>에 자동 테스트해 고른 최적의 답안입니다. (카드를 클릭하면 아래 5년 추이 차트가 바뀝니다)
            </p>
          </div>
          <button
            onClick={onJumpToLeaderboard}
            className="text-xs font-medium text-sky-400 hover:text-sky-300"
          >
            전체 135개 결과 순위표 보기 →
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <WinnerCard
            rankBadge="종합 1위 · 최적 밸런스"
            title="가장 무난한 추천 조합"
            subtitle="수익·낙폭·회복·안정성 균형"
            icon={<Award className="h-5 w-5 text-amber-300" />}
            accentClass="border-amber-500/50 bg-gradient-to-br from-amber-500/15 via-[#131a2a] to-[#131a2a]"
            cand={wOverall}
            selected={selectedSeriesId === wOverall.id}
            onSelect={() => setSelectedSeriesId(wOverall.id)}
            reason={`비교군 1(50:50 거치) 승률 ${wOverall.winRateVsBm1.toFixed(0)}%, 비교군 2(동일비중 거치) 승률 ${wOverall.winRateVsBm2.toFixed(0)}%. 연 ${wOverall.meanAnnualRebalances.toFixed(1)}회 매매로 18회 한도를 여유롭게 통과했습니다.`}
          />
          <WinnerCard
            rankBadge="수익성 추천 · 고성장"
            title="수익 극대화형 조합"
            subtitle="MDD -28% 이내 최고 복리"
            icon={<Rocket className="h-5 w-5 text-sky-300" />}
            accentClass="border-sky-500/50 bg-gradient-to-br from-sky-500/15 via-[#131a2a] to-[#131a2a]"
            cand={wGrowth}
            selected={selectedSeriesId === wGrowth.id}
            onSelect={() => setSelectedSeriesId(wGrowth.id)}
            reason={`1,000만 원 5년 중앙값이 ${fmtMan(wGrowth.medianFinalKrw)}로 가장 높습니다. 상승장 복리를 챙기면서도 2단 기어로 하락장 낙폭을 제어했습니다.`}
          />
          <WinnerCard
            rankBadge="방어·안정 추천 · 멘탈형"
            title="가장 편한 숙면 조합"
            subtitle="최저 낙폭 · 최단 회복"
            icon={<Shield className="h-5 w-5 text-emerald-300" />}
            accentClass="border-emerald-500/50 bg-gradient-to-br from-emerald-500/15 via-[#131a2a] to-[#131a2a]"
            cand={wDefense}
            selected={selectedSeriesId === wDefense.id}
            onSelect={() => setSelectedSeriesId(wDefense.id)}
            reason={`중간 최대 낙폭(MDD)이 ${formatPct(wDefense.medianMdd, 1)}에 불과하며 회복 기간도 ${wDefense.medianTtrDays}일로 가장 짧습니다. 하위 10% 최악 시점에서도 ${fmtMan(wDefense.p10FinalKrw)}를 지켰습니다.`}
          />
        </div>
      </section>

      {/* 2. Test Conditions & Proxy Mapping (Plain Korean) */}
      <section className="rounded-2xl border border-[#1f2a40] bg-[#131a2a] p-5">
        <div className="mb-3 flex items-center gap-2">
          <Info className="h-4 w-4 text-sky-400" />
          <h3 className="text-sm font-bold text-white">어떤 조건으로 테스트했나요? (고정 기준 & 실제 ETF 매핑)</h3>
        </div>
        <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
          <div className="space-y-1.5 text-slate-300">
            <div><span className="text-slate-400">• 검증 기간:</span> <strong className="text-white">{report.periodStart} ~ {report.periodEnd}</strong> (약 15년 실데이터)</div>
            <div><span className="text-slate-400">• 검증 방식:</span> <strong className="text-white">5년 롤링 윈도우 · 1개월 슬라이드</strong> (총 {report.windowCount}개 구간 전수 검사)</div>
            <div><span className="text-slate-400">• 초기 거치금:</span> <strong className="text-white">1,000만 원 고정</strong> (연금저축 계좌 · 양도세 0% · 미국 배당세 15% 차감)</div>
            <div><span className="text-slate-400">• 거래비용:</span> 편도 수수료 0.01% + 평시 0.04% / <span className="text-amber-300">급락장(VIX≥25)·금현물 0.12%</span></div>
            <div><span className="text-slate-400">• 테스트 범위:</span> 4개 자산군 × 27개 비중 × 5개 리밸런싱 규칙 = <strong className="text-sky-300">{report.totalTested}개 조합</strong> ({report.passCount}개 하드필터 통과)</div>
          </div>
          <div className="space-y-1.5 text-slate-300">
            <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-sky-400 shrink-0" /><span>TIGER 미국나스닥100 → <strong>QQQ</strong> (100% 실데이터 × 환율)</span></div>
            <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-indigo-400 shrink-0" /><span>TIGER 미국S&amp;P500 → <strong>VOO</strong> (100% 실데이터 × 환율)</span></div>
            <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" /><span>SOL 미국배당다우존스 → <strong>SCHD</strong> (100% 실데이터, 배당세 15% 차감)</span></div>
            <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-amber-400 shrink-0" /><span>ACE KRX금현물 → <strong>GLD</strong> (배당세 0%, 슬리피지 할증 반영)</span></div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span>
                TIGER CD금리투자KIS(합성) →{' '}
                <strong>{report.tigerCdStartDate ? `${report.tigerCdStartDate}~ 실주가` : 'CD 91일 금리'}</strong> + 이전 기간 <strong>CD 91일 금리</strong> 대체
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Core 40:40:20 Pair Comparison */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-[#1f2a40] bg-[#131a2a] p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-white">핵심 자산 조합 정면 비교 (동일 2단 기어 균형 ±4%/3%)</h3>
            <p className="text-[11px] text-slate-400">
              1,000만 원 거치 시 5년 뒤 중앙값 vs 하위 10% 최악 시점 평가액
            </p>
          </div>
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={coreBarData} margin={{ top: 8, right: 12, left: 6, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
                <XAxis dataKey="shortName" tick={{ fill: '#cbd5e1', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={(v) => `${v}만`} width={58} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 12 }}
                  formatter={(v: number, n: string) => [`${v.toLocaleString()}만 원`, n === 'medianMan' ? '5년 중앙값' : '하위 10% 최악']}
                />
                <Bar dataKey="medianMan" name="medianMan" radius={[6, 6, 0, 0]}>
                  {coreBarData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
                <Bar dataKey="p10Man" name="p10Man" fill="#475569" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-[#1f2a40] text-[10px] text-slate-400">
                <tr>
                  <th className="py-1.5">조합</th>
                  <th className="py-1.5 text-right">5년 중앙값</th>
                  <th className="py-1.5 text-right">CAGR</th>
                  <th className="py-1.5 text-right">MDD</th>
                  <th className="py-1.5 text-right">TTR</th>
                  <th className="py-1.5 text-right">점수</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a2438]">
                {report.core404020Comparison.map((c) => (
                  <tr key={c.id} className="hover:bg-[#182135]">
                    <td className="py-2 font-medium text-slate-200">{c.groupLabel} ({c.allocLabel})</td>
                    <td className="py-2 text-right font-bold text-white">{fmtMan(c.medianFinalKrw)}</td>
                    <td className="py-2 text-right text-sky-300">{formatPct(c.medianCagr, 1)}</td>
                    <td className="py-2 text-right text-rose-300">{formatPct(c.medianMdd, 1)}</td>
                    <td className="py-2 text-right text-slate-300">{c.medianTtrDays}일</td>
                    <td className="py-2 text-right font-bold text-amber-300">{c.totalScore.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Risk-Return Scatter Map */}
        <div className="rounded-2xl border border-[#1f2a40] bg-[#131a2a] p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-white">전체 PASS 조합의 위험-수익 지도 (MDD vs CAGR)</h3>
            <p className="text-[11px] text-slate-400">
              왼쪽 위(낮은 낙폭 · 높은 수익률)에 있을수록 우수한 조합입니다.
            </p>
          </div>
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
                <XAxis
                  type="number"
                  dataKey="mddAbs"
                  name="MDD 크기"
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  tickFormatter={(v) => `-${v}%`}
                  domain={['auto', 'auto']}
                  label={{ value: '낙폭 MDD (오른쪽이 더 깊음)', position: 'insideBottom', offset: -4, fill: '#64748b', fontSize: 10 }}
                />
                <YAxis
                  type="number"
                  dataKey="cagr"
                  name="CAGR"
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  tickFormatter={(v) => `${v}%`}
                  domain={['auto', 'auto']}
                  width={48}
                />
                <ZAxis type="number" dataKey="score" range={[40, 140]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 11 }}
                  formatter={(_v: number, _n: string, item: { payload?: { name: string; cagr: number; mddAbs: number; finalMan: number; score: number } }) => {
                    const p = item.payload;
                    if (!p) return ['', ''];
                    return [`CAGR ${p.cagr}% · MDD -${p.mddAbs}% · 5년 ${p.finalMan.toLocaleString()}만 · ${p.score}점`, p.name];
                  }}
                />
                <Scatter data={scatterData}>
                  {scatterData.map((pt, idx) => (
                    <Cell key={idx} fill={pt.color} fillOpacity={0.8} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-300">
            {(Object.keys(COMBO_GROUP_META) as (keyof typeof COMBO_GROUP_META)[]).map((k) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: COMBO_GROUP_META[k].color }} />
                {COMBO_GROUP_META[k].shortLabel}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Rebalancing Variant Showdown */}
      <section className="rounded-2xl border border-[#1f2a40] bg-[#131a2a] p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-white">리밸런싱 방식 대결 (동일 나스닥+S&amp;P+CD 40:40:20 기준)</h3>
          <p className="text-[11px] text-slate-400">
            같은 비중이라도 <strong>2단 기어</strong> vs <strong>1단 기어 단독</strong> vs <strong>월말 달력</strong> vs <strong>단순 거치(비교군 1·2)</strong>의 실제 차이
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 tabular-nums">
          {report.variantShowdownOn404020.map((v) => (
            <div
              key={v.label}
              className={`rounded-xl border p-3 ${
                v.kind === 'strategy'
                  ? 'border-[#1f2a40] bg-[#0d1320]'
                  : 'border-dashed border-slate-600/60 bg-[#0b0f19]'
              }`}
            >
              <div className="text-[11px] font-semibold text-white">{v.shortLabel}</div>
              <div className="mt-1 text-base font-extrabold text-sky-300">{fmtMan(v.medianFinalKrw)}</div>
              <div className="mt-1 text-[10px] text-slate-300">CAGR {formatPct(v.medianCagr, 1)}</div>
              <div className="text-[10px] text-rose-300">MDD {formatPct(v.medianMdd, 1)}</div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                <span>연 {v.annualRebalances.toFixed(1)}회</span>
                {v.kind === 'strategy' && (
                  <span className={v.passedHardFilter ? 'text-emerald-400' : 'text-rose-400'}>
                    {v.passedHardFilter ? 'PASS' : 'FAIL'}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. 5-Year Rolling 10M KRW Cohort Trajectory */}
      <section className="rounded-2xl border border-[#1f2a40] bg-[#131a2a] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-sky-400" />
            <div>
              <h3 className="text-sm font-bold text-white">어느 달에 1,000만 원을 넣어도 5년 뒤 얼마였을까?</h3>
              <p className="text-[11px] text-slate-400">
                선택 조합: <strong>{selectedCand.fullName}</strong> (가로축: 5년 투자 종료월)
              </p>
            </div>
          </div>
          <select
            value={selectedSeriesId}
            onChange={(e) => setSelectedSeriesId(e.target.value)}
            className="rounded-lg border border-[#24324d] bg-[#0b0f19] px-3 py-1.5 text-xs text-slate-100"
          >
            {selectableCohortIds.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={cohortSeries} margin={{ top: 10, right: 16, left: 10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2a40" />
              <XAxis dataKey="endDate" tick={{ fill: '#64748b', fontSize: 10 }} minTickGap={45} />
              <YAxis
                tick={{ fill: '#64748b', fontSize: 10 }}
                tickFormatter={(v) => `${Math.round(Number(v) / 10_000).toLocaleString()}만`}
                width={68}
              />
              <ReferenceLine
                y={10_000_000}
                stroke="#475569"
                strokeDasharray="4 4"
                label={{ value: '원금 1,000만', fill: '#94a3b8', fontSize: 10, position: 'insideTopLeft' }}
              />
              <Tooltip
                contentStyle={{ backgroundColor: '#0f1626', border: '1px solid #2d3c59', borderRadius: 8, fontSize: 12 }}
                labelFormatter={(d) => `5년 투자 종료: ${d}`}
                formatter={(v: number, n: string) => [
                  fmtMan(v),
                  n === 'finalKrw'
                    ? '선택 조합'
                    : n === 'bm1FinalKrw'
                    ? '비교군 1 (50:50 거치)'
                    : '비교군 2 (동일비중 거치)',
                ]}
              />
              <Line type="monotone" dataKey="finalKrw" stroke="#38bdf8" strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="bm1FinalKrw" stroke="#94a3b8" strokeWidth={1.4} strokeDasharray="4 3" dot={false} />
              <Line type="monotone" dataKey="bm2FinalKrw" stroke="#f59e0b" strokeWidth={1.4} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
