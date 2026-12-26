import { AssetId, BacktestConfig, CrisisPeriod } from '../types/backtest';

// 장기 테스트용 합성 데이터(미국 원ETF × 원/달러) 일할 차감 기본 TER (연 %)
// 주식·배당 0.09%~0.19%, 금현물 0.15%~0.25%, CD금리 0.02%~0.05%
export const DEFAULT_TER_PCT: Record<AssetId, number> = {
  qqq: 0.15,
  spy: 0.12,
  schd: 0.18,
  gold: 0.2,
  cd: 0.04,
  sgov: 0.09,
};

export const HARD_FILTER_MAX_ANNUAL_REBALANCES = 18;

export const STRATEGY_COLORS = [
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#a78bfa',
  '#fb923c',
  '#2dd4bf',
  '#60a5fa',
];

export const CRISIS_PERIODS: CrisisPeriod[] = [
  {
    id: 'dotcom',
    name: '닷컴 버블',
    startDate: '2000-03-01',
    endDate: '2002-10-31',
    description: '나스닥 -80% 폭락과 장기 침체 (2000~2002)',
  },
  {
    id: 'gfc',
    name: '글로벌 금융위기',
    startDate: '2007-10-01',
    endDate: '2009-03-31',
    description: '리먼 사태·VIX 80 돌파·원/달러 1,570원 급등',
  },
  {
    id: 'covid',
    name: '코로나 쇼크',
    startDate: '2020-02-15',
    endDate: '2020-06-30',
    description: '역대 최단기 급락 후 초고속 V자 반등',
  },
  {
    id: 'inflation2022',
    name: '2022 인플레 하락장',
    startDate: '2022-01-01',
    endDate: '2022-12-31',
    description: '금리 급등·주식/채권 동반 하락 (CD·달러 방어력 검증)',
  },
  {
    id: 'bot2024',
    name: '2024~최근 봇 변동성',
    startDate: '2024-07-01',
    endDate: '2099-12-31',
    description: '엔캐리 청산·관세·알고리즘 연쇄 투매 구간',
  },
];

function defaultCostModel() {
  return {
    costMode: 'dynamic' as const,
    commissionPct: 0.01,
    normalSlippagePct: 0.04,
    stressSlippagePct: 0.12,
    flatRoundTripPct: 0.18,
    terDataMode: 'synthetic_us_fx' as const,
  };
}

function defaultStage1() {
  return {
    enabled: true,
    triggerBandPct: 2.0,
    destMode: 'inset' as const,
    destInsetPct: 0.25, // 뱅가드 200/175 정책: ±2.00%p 이탈 → ±1.75%p 부분 복귀
    destRatioPct: 75,
  };
}

function defaultStage2() {
  return {
    enabled: true,
    trendIndex: 'qqq' as const,
    trendBufferPct: 2.5,
    trendConfirmDays: 3,
    vixRatioEntry: 1.02,
    vixRatioExit: 0.91,
    pre2007VixFallback: true,
    q1DeployPct: 75,
    q2DeepDdPct: -20,
    q2DeepDeployPct: 25,
    q3DeployPct: 100,
    q3HoldDays: 40,
  };
}

export function createPresets(endDate: string): BacktestConfig[] {
  return [
    {
      id: 'preset_qqq_spy_cd',
      name: '조합 1: 나스닥+S&P+CD (40:40:20)',
      description: '표준 균형형 40:40:20 · 뱅가드 200/175 부분 복귀 + 200MA×VIX/VIX3M 2×2 매트릭스',
      weights: { qqq: 40, spy: 40, schd: 0, gold: 0, cd: 20, sgov: 0 },
      initialCapital: 50_000_000,
      monthlyContribution: 0,
      startDate: '1999-03-10',
      endDate,
      currency: 'KRW',
      accountType: 'pension',
      isaExemptLimit: 2_000_000,
      applyUsDivTax: true,
      generalTaxCap250: false,
      terPct: { ...DEFAULT_TER_PCT },
      costModel: defaultCostModel(),
      goldKimchiDragPct: 0,
      rebalanceMode: 'two_gear_hysteresis',
      cooldownDays: 12,
      stage1: defaultStage1(),
      stage2: defaultStage2(),
    },
    {
      id: 'preset_qqq_schd_cd',
      name: '조합 2: 나스닥+SCHD+CD (40:40:20)',
      description: '한국판 SCHD 배당성장 페어 (40:40:20) · 미국 배당세 15% 선차감 복리 누수 비교',
      weights: { qqq: 40, spy: 0, schd: 40, gold: 0, cd: 20, sgov: 0 },
      initialCapital: 50_000_000,
      monthlyContribution: 0,
      startDate: '1999-03-10',
      endDate,
      currency: 'KRW',
      accountType: 'pension',
      isaExemptLimit: 2_000_000,
      applyUsDivTax: true,
      generalTaxCap250: false,
      terPct: { ...DEFAULT_TER_PCT },
      costModel: defaultCostModel(),
      goldKimchiDragPct: 0,
      rebalanceMode: 'two_gear_hysteresis',
      cooldownDays: 12,
      stage1: defaultStage1(),
      stage2: defaultStage2(),
    },
    {
      id: 'preset_qqq_gold_cd',
      name: '조합 3: 나스닥+KRX금+CD (40:40:20)',
      description: 'KRX 금현물 페어 (40:40:20) · 배당세 누수 0원, 금 슬리피지 0.12% 반영',
      weights: { qqq: 40, spy: 0, schd: 0, gold: 40, cd: 20, sgov: 0 },
      initialCapital: 50_000_000,
      monthlyContribution: 0,
      startDate: '1999-03-10',
      endDate,
      currency: 'KRW',
      accountType: 'pension',
      isaExemptLimit: 2_000_000,
      applyUsDivTax: true,
      generalTaxCap250: false,
      terPct: { ...DEFAULT_TER_PCT },
      costModel: defaultCostModel(),
      goldKimchiDragPct: 0,
      rebalanceMode: 'two_gear_hysteresis',
      cooldownDays: 12,
      stage1: defaultStage1(),
      stage2: defaultStage2(),
    },
    {
      id: 'preset_monthly_ref',
      name: '참고: 월말 1회 달력 (40:40:20)',
      description: '기어 없음 · 나스닥+S&P+CD 40:40:20 월말 단순 리밸런싱 비교군',
      weights: { qqq: 40, spy: 40, schd: 0, gold: 0, cd: 20, sgov: 0 },
      initialCapital: 50_000_000,
      monthlyContribution: 0,
      startDate: '1999-03-10',
      endDate,
      currency: 'KRW',
      accountType: 'pension',
      isaExemptLimit: 2_000_000,
      applyUsDivTax: true,
      generalTaxCap250: false,
      terPct: { ...DEFAULT_TER_PCT },
      costModel: defaultCostModel(),
      goldKimchiDragPct: 0,
      rebalanceMode: 'monthly',
      cooldownDays: 0,
      stage1: { ...defaultStage1(), enabled: false },
      stage2: { ...defaultStage2(), enabled: false },
    },
  ];
}
