import { useEffect, useState } from 'react';
import { Award, ListOrdered, Grid3X3, RefreshCw, Activity, ArrowLeft } from 'lucide-react';
import { LeaderboardView } from './components/LeaderboardView';
import { ReportOverview } from './components/ReportOverview';
import { SimplePlateauView } from './components/SimplePlateauView';
import { ExperimentReport } from './engine/experimentSuite';

type ViewId = 'overview' | 'leaderboard' | 'plateau';

export default function App() {
  const [report, setReport] = useState<ExperimentReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewId>('overview');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const loadReport = async () => {
    try {
      let res = await fetch(`../data/experiment-report.json?t=${Date.now()}`);
      if (!res.ok) {
        res = await fetch(`/data/experiment-report.json?t=${Date.now()}`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: ExperimentReport = await res.json();
      setReport(json);
      setError(null);
    } catch (e) {
      setError(
        `백테스트 리포트(experiment-report.json)를 불러오지 못했습니다: ${e instanceof Error ? e.message : '알 수 없는 오류'}`,
      );
    }
  };

  useEffect(() => {
    loadReport();
  }, []);

  const handleRefresh = async () => {
    setIsSyncing(true);
    setSyncMsg(null);
    try {
      const res = await fetch('/api/refresh-data', { method: 'POST' });
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error(body.error || '재계산 실패');
      await loadReport();
      setSyncMsg('최신 데이터 동기화 및 135개 재계산 완료');
      setTimeout(() => setSyncMsg(null), 4000);
    } catch (e) {
      setSyncMsg(`오류: ${e instanceof Error ? e.message : '개발 서버 확인 필요'}`);
      setTimeout(() => setSyncMsg(null), 5000);
    } finally {
      setIsSyncing(false);
    }
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0f19] p-6 text-slate-200">
        <div className="max-w-md space-y-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
          <p className="text-sm font-semibold text-rose-200">{error}</p>
          <button
            onClick={loadReport}
            className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
          >
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0f19] text-slate-300">
        <div className="space-y-2 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-sky-500 border-t-transparent" />
          <p className="text-sm font-medium">135개 포트폴리오 롤링 백테스트 결과 불러오는 중...</p>
        </div>
      </div>
    );
  }

  const navItems: { id: ViewId; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: '핵심 결론 리포트', icon: <Award className="h-4 w-4" /> },
    { id: 'leaderboard', label: `전체 ${report.totalTested}개 순위표`, icon: <ListOrdered className="h-4 w-4" /> },
    { id: 'plateau', label: '파라미터 안정 평원', icon: <Grid3X3 className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100">
      {/* Clean Executive Header */}
      <header className="sticky top-0 z-30 border-b border-[#1f2a40] bg-[#0b0f19]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <a
              href="../"
              className="flex items-center gap-1 rounded-lg border border-[#24324d] bg-[#131a2a] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-sky-500/50 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              실험실 홈
            </a>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 shadow-lg shadow-sky-500/20">
              <Activity className="h-4 w-4 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">
                연금저축 ETF 최적 조합 백테스트 리포트
              </h1>
              <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                <span>{report.periodStart} ~ {report.periodEnd} (15년)</span>
                <span>·</span>
                <span>5년 롤링 (1개월 이동, {report.windowCount}개 구간)</span>
                <span>·</span>
                <span className="font-semibold text-sky-300">초기 1,000만 원 고정</span>
              </div>
            </div>
          </div>

          <button
            onClick={handleRefresh}
            disabled={isSyncing}
            className="flex items-center gap-1.5 rounded-lg border border-[#24324d] bg-[#131a2a] px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:border-sky-500/50 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? '재계산 중...' : '최신 데이터 재계산'}
          </button>
        </div>

        {/* Simple 3-tab nav */}
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 border-t border-[#1a2438] px-4 py-2 sm:px-6">
          <nav className="flex flex-wrap gap-1.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setView(item.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  view === item.id
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/40'
                    : 'text-slate-400 hover:bg-[#131a2a] hover:text-slate-200'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
          {syncMsg && <span className="text-[11px] text-emerald-400">{syncMsg}</span>}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {view === 'overview' && (
          <ReportOverview report={report} onJumpToLeaderboard={() => setView('leaderboard')} />
        )}
        {view === 'leaderboard' && <LeaderboardView report={report} />}
        {view === 'plateau' && <SimplePlateauView report={report} />}

        <footer className="mt-8 border-t border-[#1a2438] pt-4 text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              리포트 생성 시각: {new Date(report.generatedAt).toLocaleString('ko-KR')} · 연금저축 과세이연(양도세 0%, 미국 배당세 15% 선차감) · 실부담비용 및 급락장 슬리피지 반영
            </span>
            <span>과거 데이터 기반 시뮬레이션 결과이며 미래 수익을 보장하지 않습니다.</span>
          </div>
        </footer>
      </main>
    </div>
  );
}
