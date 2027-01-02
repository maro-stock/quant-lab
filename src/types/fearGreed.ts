export type SignalStatus = 'adopted' | 'conditional' | 'rejected' | 'planned';

export interface ThresholdRow {
  key: string;
  label: string;
  shortLabel: string;
  finalMan: number;
  mddPct: number;
  kind: 'base' | 'control' | 'candidate' | 'selected' | 'warning' | 'benchmark';
  note?: string;
}

export interface AccountSignalResult {
  id: 'pension' | 'isa';
  accountLabel: string;
  horizonLabel: string;
  verdictBadge: string;
  overviewBadge: string;
  overviewSub: string;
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
  chipLabel: string;
  status: SignalStatus;
  /** Optional ISO timestamp with timezone (e.g. '2027-01-04T12:00:00+09:00'). Before this time, shown as planned unless ?preview=1 */
  publishAt?: string;
  plannedTitle?: string;
  plannedSummaryLine?: string;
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

export interface Ma200HistoryPoint {
  date: string;
  gapPct: number;
}

export interface HyHistoryPoint {
  date: string;
  value: number;
}

export type TrafficLightState = 'buy_trigger' | 'watch' | 'caution' | 'normal_restore';

export interface FearGreedSnapshot {
  generatedAt: string;
  latestDate: string;
  vix: {
    value: number;
    vix3m: number | null;
    ratio: number | null;
    isInverted: boolean;
    light: TrafficLightState;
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
    light?: TrafficLightState;
    lightLabel?: string;
  };
  hySpreadPreview: {
    value: number | null;
    light?: TrafficLightState;
    lightLabel?: string;
  };
  vixHistory: VixHistoryPoint[];
  ma200History?: Ma200HistoryPoint[];
  hyHistory?: HyHistoryPoint[];
}
