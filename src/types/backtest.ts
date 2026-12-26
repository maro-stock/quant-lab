export type EquityAssetId = 'qqq' | 'spy' | 'schd' | 'gold';
export type CashAssetId = 'cd' | 'sgov';
export type AssetId = EquityAssetId | CashAssetId;

export const ALL_ASSETS: AssetId[] = ['qqq', 'spy', 'schd', 'gold', 'cd', 'sgov'];
export const EQUITY_ASSETS: EquityAssetId[] = ['qqq', 'spy', 'schd', 'gold'];

export const ASSET_META: Record<
  AssetId,
  { name: string; shortName: string; color: string; isUsd: boolean; isEquity: boolean; description: string }
> = {
  qqq: {
    name: '나스닥100 (QQQ)',
    shortName: '나스닥100',
    color: '#38bdf8',
    isUsd: true,
    isEquity: true,
    description: '미국 기술·성장주 대표 지수 (달러 환노출)',
  },
  spy: {
    name: 'S&P500 (SPY)',
    shortName: 'S&P500',
    color: '#818cf8',
    isUsd: true,
    isEquity: true,
    description: '미국 대형주 500개 시장 대표 지수 (달러 환노출)',
  },
  schd: {
    name: '한국판 SCHD (미국배당다우존스)',
    shortName: 'SCHD',
    color: '#34d399',
    isUsd: true,
    isEquity: true,
    description: '배당성장 가치주 (2011 이전 DVY→DIA 역추정 연결, 배당세 15% 반영)',
  },
  gold: {
    name: 'KRX 금현물 (GLD)',
    shortName: 'KRX금',
    color: '#fbbf24',
    isUsd: true,
    isEquity: true,
    description: '안전자산 금 (배당세 0%, 슬리피지 0.10~0.15%, 2004 이전 GC=F 연결)',
  },
  cd: {
    name: 'CD금리액티브 (KRW)',
    shortName: 'CD금리',
    color: '#94a3b8',
    isUsd: false,
    isEquity: false,
    description: '원화 초단기 현금성 자산 (폭락장 총알)',
  },
  sgov: {
    name: 'SGOV 초단기미채 (USD)',
    shortName: 'SGOV',
    color: '#2dd4bf',
    isUsd: true,
    isEquity: false,
    description: '달러 초단기 국채 (T-Bill 3M + 달러 환노출)',
  },
};

export type MarketRegime =
  | 'Q1_BULL_PANIC'
  | 'Q2_BEAR_PANIC'
  | 'Q2_BEAR_CONTANGO'
  | 'Q3_BREAKOUT_DEPLOY'
  | 'Q4_BULL_CALM';

export const ALL_REGIMES: MarketRegime[] = [
  'Q1_BULL_PANIC',
  'Q2_BEAR_PANIC',
  'Q2_BEAR_CONTANGO',
  'Q3_BREAKOUT_DEPLOY',
  'Q4_BULL_CALM',
];

export const REGIME_META: Record<
  MarketRegime,
  { label: string; shortLabel: string; action: string; color: string; bgClass: string }
> = {
  Q1_BULL_PANIC: {
    label: '200MA 위 + 백워데이션',
    shortLabel: 'Q1 단기패닉',
    action: '상승장 속 봇 투매 → CD 총알 적극 투입',
    color: '#10b981',
    bgClass: 'border-emerald-500/40 bg-emerald-500/10',
  },
  Q2_BEAR_PANIC: {
    label: '200MA 아래 + 백워데이션',
    shortLabel: 'Q2 구조적하락',
    action: '방어 모드 (총알 보존, 깊은 낙폭만 소량 분할)',
    color: '#f43f5e',
    bgClass: 'border-rose-500/40 bg-rose-500/10',
  },
  Q2_BEAR_CONTANGO: {
    label: '200MA 아래 + 콘탱고',
    shortLabel: 'Q2b 하락대기',
    action: '추세 회복 대기 (돌파 신호까지 총알 보존)',
    color: '#f59e0b',
    bgClass: 'border-amber-500/40 bg-amber-500/10',
  },
  Q3_BREAKOUT_DEPLOY: {
    label: '200MA 상향 돌파 + 콘탱고',
    shortLabel: 'Q3 돌파투입',
    action: '하락장 종료 확인 → 잔여 CD 총알 본격 투입',
    color: '#38bdf8',
    bgClass: 'border-sky-500/40 bg-sky-500/10',
  },
  Q4_BULL_CALM: {
    label: '200MA 위 + 콘탱고 (안도)',
    shortLabel: 'Q4 평온강세',
    action: '1단 기어(200/175)만 작동 · 상단 익절로 CD 재장전',
    color: '#818cf8',
    bgClass: 'border-indigo-500/40 bg-indigo-500/10',
  },
};

export interface SpliceRecord {
  fromProxy: string;
  toPrimary: string;
  spliceDate: string;
}

export interface MarketDataMeta {
  updatedAt: string;
  startDate: string;
  endDate: string;
  tradingDays: number;
  isRealData: boolean;
  sources: Record<string, string>;
  splices: {
    spy?: SpliceRecord[];
    schd: SpliceRecord[];
    gold: SpliceRecord[];
    hySpread?: SpliceRecord[];
  };
}

export interface AssetSeries {
  close: number[];
  divYield: number[];
}

export interface MarketData {
  meta: MarketDataMeta;
  dates: string[];
  assets: Record<EquityAssetId, AssetSeries>;
  macro: {
    usdkrw: number[];
    vix: number[];
    vix3m: (number | null)[];
    hySpread: (number | null)[];
    krCdRate: number[];
    usTbillRate: number[];
    tigerCdClose?: (number | null)[];
  };
}

export interface Indicators {
  qqqSma200: (number | null)[];
  qqqDisparity200: (number | null)[];
  spySma200: (number | null)[];
  spyDisparity200: (number | null)[];
  qqqSpyRatioDisparity200: (number | null)[];
  qqqSchdRatioDisparity200: (number | null)[];
  qqqGoldRatioDisparity200: (number | null)[];
  qqqDrawdownExpanding: number[];
  spyDrawdownExpanding: number[];
  qqqDrawdown252: number[];
  vixRatio: (number | null)[];
}

export type CurrencyMode = 'KRW' | 'USD';
export type AccountType = 'pension' | 'isa' | 'general';
export type RebalanceMode = 'two_gear_hysteresis' | 'monthly' | 'quarterly' | 'none';
export type CostMode = 'dynamic' | 'flat_roundtrip';
export type TerDataMode = 'synthetic_us_fx' | 'domestic_adjusted';
export type DestMode = 'inset' | 'ratio';
export type TrendIndex = 'qqq' | 'spy';

export interface CostModelConfig {
  costMode: CostMode;
  commissionPct: number; // 편도 0.004% ~ 0.015% (증권거래세 0%)
  normalSlippagePct: number; // 평시 편도 0.03% ~ 0.05%
  stressSlippagePct: number; // 급락장(VIX >= 25) 및 KRX 금현물 편도 0.10% ~ 0.15%
  flatRoundTripPct: number; // 단순화 왕복 일괄 0.15% ~ 0.20%
  terDataMode: TerDataMode; // synthetic_us_fx: 일할 차감 / domestic_adjusted: 추가 차감 0%
}

export interface VanguardStage1Config {
  enabled: boolean;
  triggerBandPct: number; // Δ_trigger: ±2.0%p ~ ±8.0%p (기본 ±2.0%p)
  destMode: DestMode; // 'inset' (경계선 안쪽 X%p) | 'ratio' (이탈폭의 Y% 지점)
  destInsetPct: number; // 경계선 안쪽 여백 0.25%p ~ 2.0%p (기본 0.25%p → ±1.75%p)
  destRatioPct: number; // 이탈폭의 50% ~ 85% 지점 (기본 75% → ±1.50%p)
}

export interface MatrixStage2Config {
  enabled: boolean;
  trendIndex: TrendIndex; // 'qqq' | 'spy'
  trendBufferPct: number; // 200MA ±2% ~ 3% 히스테리시스 버퍼 (기본 2.5%)
  trendConfirmDays: number; // 연속 확인 거래일 (기본 3일)
  vixRatioEntry: number; // 백워데이션 진입 (> 1.00 ~ 1.05, 기본 1.02)
  vixRatioExit: number; // 콘탱고 해제 (< 0.90 ~ 0.92, 기본 0.91)
  pre2007VixFallback: boolean; // VIX3M 부재(2007-12 이전) 시 VIX≥25 / ≤20 대체
  q1DeployPct: number; // 200MA 위 + 백워데이션 CD 적극 투입 % (기본 75%)
  q2DeepDdPct: number; // 200MA 아래 + 백워데이션 깊은 낙폭 기준 % (기본 -20%)
  q2DeepDeployPct: number; // 깊은 낙폭 시 소량 분할 투입 % (기본 25%)
  q3DeployPct: number; // 200MA 상향 돌파 + 콘탱고 잔여 CD 투입 % (기본 100%)
  q3HoldDays: number; // 상향 돌파 투입 유지 거래일 (기본 40일)
}

export interface BacktestConfig {
  id: string;
  name: string;
  description?: string;
  weights: Record<AssetId, number>; // 표준 균형형 40:40:20
  initialCapital: number; // KRW
  monthlyContribution: number; // KRW
  startDate: string;
  endDate: string;
  currency: CurrencyMode;
  accountType: AccountType;
  isaExemptLimit: number; // 2_000_000 or 4_000_000
  applyUsDivTax: boolean; // 미국 배당세 15% 선차감
  generalTaxCap250: boolean; // 일반계좌 연 250만원 한도 내 매도 제한
  terPct: Record<AssetId, number>; // 합성 데이터용 연 실부담비용률 (%)
  costModel: CostModelConfig;
  goldKimchiDragPct: number; // 선택형 금 김치프리미엄 드래그 (연 %)
  rebalanceMode: RebalanceMode;
  cooldownDays: number; // 리밸런싱 후 10~15 거래일 쿨다운 (기본 12일)
  stage1: VanguardStage1Config;
  stage2: MatrixStage2Config;
}

export type RebalanceReason =
  | 'stage1_vanguard'
  | 'stage2_q1_panic'
  | 'stage2_q2_deep'
  | 'stage2_q2_defend'
  | 'stage2_q3_breakout'
  | 'stage2_q4_calm'
  | 'calendar';

export interface RebalanceEvent {
  date: string;
  reason: RebalanceReason;
  regime: MarketRegime;
  detail: string;
  turnoverPct: number; // 편도 회전율 (%)
  costKrw: number;
  effectiveFeePct: number; // 적용된 편도 평균 수수료+슬리피지 (%)
  weightsAfter: Record<AssetId, number>;
  portfolioValue: number;
}

export interface DailyPoint {
  idx: number;
  date: string;
  valuePreTax: number;
  valueAfterTax: number;
  drawdownPct: number;
  investedCapital: number;
  weights: Record<AssetId, number>;
  regime: MarketRegime;
}

export interface RegimeStat {
  days: number;
  rebalances: number;
}

export interface BacktestMetrics {
  cagr: number;
  totalReturn: number;
  mdd: number;
  volatility: number;
  sharpe: number;
  sortino: number;
  calmar: number;
  maxRecoveryDays: number; // TTR (Open Drawdown 포함)
  isCurrentlyUnderwater: boolean; // Open Drawdown 여부
  annualTurnover: number; // 연평균 편도 회전율 (%)
  rebalanceCount: number;
  annualRebalances: number; // 연평균 리밸런싱 횟수 (하드필터: <= 18회 통과)
  passedHardFilter: boolean; // annualRebalances <= 18
  totalTradingCost: number;
  totalDividendTax: number;
  totalCapitalGainsTax: number;
  totalInvested: number;
  finalValuePreTax: number;
  finalValueAfterTax: number;
  years: number;
  regimeStats: Record<MarketRegime, RegimeStat>;
}

export interface FastWindowMetrics {
  cagr: number;
  totalReturn: number;
  mdd: number;
  ttrDays: number; // Open Drawdown 반드시 포함
  isOpenDrawdown: boolean;
  rebalanceCount: number;
  annualRebalances: number;
}

export interface BacktestResult {
  label: string;
  metrics: BacktestMetrics;
  series: DailyPoint[];
  events: RebalanceEvent[];
}

export interface FullBacktestOutput {
  strategy: BacktestResult;
  bm100Equity: BacktestResult; // 비교군 1: 나스닥100 + 보완자산 50:50 거치
  bmStaticBase: BacktestResult; // 비교군 2: 표준 균형형 40:40:20 거치
  bmMonthly: BacktestResult; // 참고: 40:40:20 월말 달력 리밸런싱
}

export interface SavedStrategy {
  id: string;
  name: string;
  savedAt: string;
  color: string;
  config: BacktestConfig;
}

export interface CrisisPeriod {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  description: string;
}

export interface CrisisResult {
  period: CrisisPeriod;
  strategyKrw: BacktestMetrics;
  strategyUsd: BacktestMetrics;
  bm100Krw: BacktestMetrics;
  bmStaticKrw: BacktestMetrics;
  bmMonthlyKrw: BacktestMetrics;
  fxReturnPct: number;
  fxShieldMddDelta: number;
}

export type RollingWindowYears = 3 | 5 | 7;
export type RollingSlideMode = 'monthly' | 'quarterly';

export interface RollingWindowPoint {
  startDate: string;
  endDate: string;
  strategyCagr: number;
  bm1Cagr: number;
  bm2Cagr: number;
  strategyMdd: number;
  bm1Mdd: number;
  bm2Mdd: number;
  strategyTtr: number;
  isOpenDrawdown: boolean;
  annualRebalances: number;
}

export interface RollingWindowSummary {
  windowYears: RollingWindowYears;
  slideMode: RollingSlideMode;
  windowCount: number;
  medianCagr: number;
  p10Cagr: number;
  meanCagr: number;
  maxCagr: number;
  medianMdd: number;
  p10Mdd: number; // 하위 10% 최악 MDD (가장 깊은 음수)
  medianTtrDays: number;
  p90TtrDays: number; // 상위 10% 가장 긴 회복기간
  openDrawdownPct: number; // 종료일 미회복 구간 비율 (%)
  meanAnnualRebalances: number;
  passedHardFilter: boolean; // meanAnnualRebalances <= 18
  winRateVsBm1: number; // 비교군 1 대비 승률 (%)
  winRateVsBm2: number; // 비교군 2 대비 승률 (%)
  bm1MedianCagr: number;
  bm1MedianMdd: number;
  bm1MedianTtr: number;
  bm2MedianCagr: number;
  bm2MedianMdd: number;
  bm2MedianTtr: number;
  points: RollingWindowPoint[];
}

export type SweepParamKey =
  | 'triggerBandPct'
  | 'destInsetPct'
  | 'destRatioPct'
  | 'cooldownDays'
  | 'trendBufferPct'
  | 'vixRatioEntry'
  | 'vixRatioExit'
  | 'q1DeployPct'
  | 'cdWeightPct';

export type PlateauAggMode = 'mean' | 'min';

export interface ScoringHeatmapCell {
  xIdx: number;
  yIdx: number;
  xVal: number;
  yVal: number;
  passedHardFilter: boolean; // 연평균 리밸런싱 <= 18회
  meanAnnualRebalances: number;
  medianCagr: number;
  p10Cagr: number;
  medianMdd: number;
  medianTtrDays: number;
  openDrawdownPct: number;
  winRateVsBm1: number;
  winRateVsBm2: number;
  scoreCagr: number; // 0~100 (가중치 30%)
  scoreMdd: number; // 0~100 역산 (가중치 25%)
  scoreTtr: number; // 0~100 역산 (가중치 20%)
  base3Score: number; // 3개 지표 정규화 가중평균 (0~100)
  scorePlateau: number; // 3x3 인접 평균/최솟값 (가중치 25%)
  totalScore: number; // 최종 종합 점수 (0~100)
}

export interface ScoringPlateauResult {
  xParam: SweepParamKey;
  yParam: SweepParamKey;
  xValues: number[];
  yValues: number[];
  windowYears: RollingWindowYears;
  slideMode: RollingSlideMode;
  plateauAgg: PlateauAggMode;
  cells: ScoringHeatmapCell[][]; // [yIdx][xIdx]
  passCount: number;
  totalCells: number;
  bestTotalCell: ScoringHeatmapCell | null;
  bestCagrCell: ScoringHeatmapCell | null;
}
