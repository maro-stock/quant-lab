export type AiModelId = 'rf_deep' | 'rf_reg' | 'mlp' | 'ma200' | 'buy_hold';

export interface AiModelMeta {
  id: AiModelId;
  label: string;
  subtitle: string;
  color: string;
  role: 'ai' | 'ai_reg' | 'rule' | 'benchmark';
}

export interface RiskMetrics {
  mddPct: number;
  maxRecoveryDays: number;
  openDrawdown: boolean;
  hitRatePct: number;
  annualSwitches: number;
  totalSwitches: number;
  qqqExposurePct: number;
  cagrPct: number;
  totalReturnPct: number;
  finalValueKRW: number;
  costDragKRW?: number;
}

export interface RollingStats {
  windows: number;
  winYears: number;
  mddMedianPct: number;
  mddP10Pct: number;
  maxRecoveryMedianDays: number;
  maxRecoveryP10Days: number;
  cagrMedianPct: number;
  cagrP10Pct: number;
  finalMedianKRW: number;
  finalP10KRW: number;
}

export interface CrisisStat {
  id: string;
  year: number;
  name: string;
  phase: 'train' | 'test' | 'mixed' | 'n/a';
  mddPct: number;
  maxRecoveryDays: number;
  periodReturnPct: number;
}

export interface ModelModeResult {
  full: RiskMetrics;
  train: RiskMetrics | null;
  test: RiskMetrics;
  rolling3Y: RollingStats | null;
  rolling5Y: RollingStats | null;
  crises: CrisisStat[];
}

export interface SeriesPoint {
  date: string;
  rf_deep: number;
  rf_reg: number;
  mlp: number;
  ma200: number;
  buy_hold: number;
}

export interface CostVariantData {
  models: Record<AiModelId, ModelModeResult>;
  fullSeries: SeriesPoint[];
  testSeries: SeriesPoint[];
}

export interface AiModeResult {
  id: string;
  label: string;
  isWalkForward: boolean;
  trainStartDate: string | null;
  trainEndDate: string | null;
  splitDate: string;
  testStartDate: string;
  testEndDate: string;
  withCost: CostVariantData;
  noCost: CostVariantData;
}

export interface AiPredictionReport {
  generatedAt: string;
  configSnapshot: {
    fillPrice: string;
    signalLagDays: number;
    currency: string;
    initialCapitalKRW: number;
    usDividendTaxRate: number;
    commissionOneWayPct: number;
    slippageNormalPct: number;
    slippageStressPct: number;
    stressVixThreshold: number;
    terQqqAnnualPct: number;
    terCdAnnualPct: number;
    dataStartDate: string;
    dataEndDate: string;
  };
  featureNames: string[];
  modelsMeta: AiModelMeta[];
  defaultModeId: string;
  modes: AiModeResult[];
}
