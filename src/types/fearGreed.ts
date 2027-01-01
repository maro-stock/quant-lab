export type SignalStatus = 'adopted' | 'conditional' | 'rejected' | 'planned';

export interface ThresholdRow {
  key: string;
  label: string;
  shortLabel: string;
  finalMan: number;
  mddPct: number;
  kind: 'base' | 'control' | 'candidate' | 'selected' | 'warning';
  note?: string;
}

export interface AccountSignalResult {
  id: 'pension' | 'isa';
  accountLabel: string;
  horizonLabel: string;
  verdictBadge: string;
  verdictStatus: 'adopted' | 'conditional' | 'rejected';
  basePortfolio: string;
  actionRule: string;
  testBasis: string;
  selectedLabel: string;
  selectedFinalMan: number;
  selectedMddPct: number;
  baseFinalMan: number;
  baseMddPct: number;
  fixedControlLabel: string;
  fixedControlFinalMan: number;
  fixedControlMddPct: number;
  deltaVsBaseMan: number;
  deltaVsControlMan: number;
  summaryNote: string;
  rejectedNote: string;
  yDomain: [number, number];
  rows: ThresholdRow[];
}

export interface IndicatorSignalSpec {
  id: 'vix' | 'ma200' | 'hy_spread';
  order: number;
  shortName: string;
  title: string;
  badge: string;
  status: SignalStatus;
  summaryLine: string;
  entryRule: string;
  exitRule: string;
  corePrinciple: string;
  accounts?: {
    pension: AccountSignalResult;
    isa: AccountSignalResult;
  };
  conceptBullets: string[];
  roadmapNote?: string;
  plannedQuestions?: string[];
}

export interface VixHistoryPoint {
  date: string;
  vix: number;
  vix3m: number | null;
}

export interface FearGreedSnapshot {
  generatedAt: string;
  latestDate: string;
  vix: {
    value: number;
    vix3m: number | null;
    ratio: number | null;
    isInverted: boolean;
    light: 'buy_trigger' | 'watch' | 'caution' | 'normal_restore';
    lightLabel: string;
    entryThreshold: number;
    exitVixThreshold: number;
    exitRatioThreshold: number;
    episodesSince2008: number;
    allInvertedSince2008: boolean;
  };
  ma200Preview: {
    qqqClose: number;
    qqqMa200: number;
    gapPct: number;
    isAboveMa200: boolean;
  };
  hySpreadPreview: {
    value: number | null;
  };
  vixHistory: VixHistoryPoint[];
}
