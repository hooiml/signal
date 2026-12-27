import type { ResearchBalanceGap, SecShareProvenance } from './research-snapshot';

export type DiscoveryRisk = 'low' | 'moderate' | 'high';
export type DiscoveryCategory = 'quality compounder' | 'cyclical acceleration' | 'turnaround' | 'momentum only' | 'fundamentally unsupported' | 'unconfirmed';
export type EarlyTrendStage = 'emerging' | 'confirmed' | 'extended' | 'not ready';
export type ValuationGuardrail = 'attractive' | 'fair' | 'expensive' | 'extreme' | 'unavailable';
export const discoveryValuationGaps = {
    'sec-unavailable': 'SEC financial data could not be checked.',
    unverified: 'SEC filings did not establish an unambiguous outstanding share count.',
    split: 'A split occurred after the reported share count.',
    'quote-before-share': 'The quote predates the share count filing.',
    'quote-date-unavailable': 'The quote has no verified date.',
    'split-coverage-unavailable': 'Split history does not cover the full period from the share count to the quote.',
} as const;

export const discoveryTechnicalRiskKeys = [
    'averageDollarVolume', 'maxDailyMovePercent', 'volumeSpikeRatio', 'distanceFromMa50Percent', 'annualizedVolatilityPercent',
] as const;
export type DiscoveryTechnicalRiskKey = (typeof discoveryTechnicalRiskKeys)[number];

export const discoveryQualityKeys = [
    'revenueGrowthPercent', 'grossMarginPercent', 'operatingMarginPercent', 'freeCashFlow', 'debt', 'cash', 'shareChangePercent',
] as const;
export type DiscoveryQualityKey = (typeof discoveryQualityKeys)[number];

export type DiscoveryQualityCheck = {
    readonly key: DiscoveryQualityKey;
    readonly reportingPeriods: readonly string[];
    readonly currency?: string;
} & (
    | { readonly value: number; readonly missingReason: null }
    | { readonly value: null; readonly missingReason: string }
);

export type DiscoveryQualityCoverage = {
    readonly availableCount: number;
    readonly checks: readonly DiscoveryQualityCheck[];
    readonly balanceComparisonGap?: ResearchBalanceGap;
};

export const earningsSources = ['Nasdaq earnings calendar', 'Fizland earnings calendar'] as const;
export type EarningsSource = typeof earningsSources[number];
export const isEarningsSource = (value: unknown): value is EarningsSource => earningsSources.some(source => source === value);
export const fizlandCalendarUrl = 'https://fizland.com/digests/upcoming-us-earnings-and-macro-calendar';

export type DiscoveryCatalyst = {
    readonly date: string;
    readonly type: 'earnings';
    readonly timing: 'pre-market' | 'after-hours' | 'time-not-supplied';
    readonly fiscalQuarterEnding: string | null;
    readonly epsForecast: string | null;
    readonly source: EarningsSource;
};

export type InstitutionalOwnershipBuyer = {
    readonly name: string;
    readonly reportDate: string;
    readonly sharesHeld: number;
    readonly sharesAdded: number;
    readonly positionChangePercent: number | null;
    readonly newPosition: boolean;
    readonly marketValueThousands: number | null;
    readonly sourceUrl: string | null;
};

export type InstitutionalOwnershipEvidence = {
    readonly activity: 'increases-led' | 'mixed' | 'decreases-led';
    readonly institutionalOwnershipPercent: number | null;
    readonly increasedShares: number | null;
    readonly decreasedShares: number | null;
    readonly reportPeriod: string | null;
    readonly buyers: readonly InstitutionalOwnershipBuyer[];
    readonly source: 'Nasdaq institutional holdings';
    readonly sourceUrl: string;
};

export type DiscoveryCandidate = {
    readonly symbol: string;
    readonly name: string;
    readonly price: number;
    readonly priceObservedAt?: string;
    readonly momentum3MonthPercent: number;
    readonly momentum3MonthBasis?: {
        readonly start: string;
        readonly startClose: number;
        readonly end: string;
        readonly endpoint: 'quote' | 'close';
    };
    readonly momentum6MonthPercent: number;
    readonly momentum3MonthAvailable?: boolean;
    readonly momentum6MonthAvailable?: boolean;
    readonly distanceFromMa50Percent: number;
    readonly averageDollarVolume: number;
    readonly volumeSpikeRatio: number;
    readonly maxDailyMovePercent: number;
    readonly annualizedVolatilityPercent: number;
    readonly aboveMa50: boolean;
    readonly aboveMa200: boolean;
};

export type DiscoveryResult = DiscoveryCandidate & {
    readonly trendScore: number;
    readonly riskScore: number;
    readonly risk: DiscoveryRisk;
    readonly reasons: readonly string[];
    readonly flags: readonly string[];
    /** Presentation coverage only. The scan keeps its existing inputs for scores and filters. */
    readonly riskMissingChecks?: readonly DiscoveryTechnicalRiskKey[];
};

export type QualityDiscoveryResult = DiscoveryResult & {
    readonly qualityScore: number | null;
    readonly qualityCoverage?: DiscoveryQualityCoverage;
    readonly discoveryScore: number;
    readonly category: DiscoveryCategory;
    readonly qualityReasons: readonly string[];
    readonly sector: string;
    readonly sectorRelativeStrengthPercent: number;
    readonly scoreChange1Day: number | null;
    readonly scoreChange1Week: number | null;
    readonly scoreChange1Month: number | null;
    readonly rankChange1Week: number | null;
    readonly firstSeenAt: string;
    readonly isNewToRankedList?: boolean;
    readonly earlyTrendStage: EarlyTrendStage;
    readonly valuation: {
        readonly gap?: keyof typeof discoveryValuationGaps;
        readonly splitSource?: 'Nasdaq split calendar';
        readonly secShare?: SecShareProvenance;
        readonly guardrail: ValuationGuardrail;
        readonly priceEarnings: number | null;
        readonly priceSales: number | null;
        readonly freeCashFlowYieldPercent: number | null;
    };
    readonly catalyst: DiscoveryCatalyst | null;
    /** Next estimate through day 90. Legacy catalyst and scoring stay within 20 days. */
    readonly nextEarnings?: DiscoveryCatalyst | null;
    readonly ownership: InstitutionalOwnershipEvidence | null;
};

export type DiscoveryContender = QualityDiscoveryResult & {
    readonly contenderReason: string;
};

export type DiscoveryPerformance = {
    readonly period: '1D' | '1W' | '1M';
    readonly averageReturnPercent: number | null;
    readonly trackedCount: number;
    readonly winnerCount: number;
};

export type DiscoveryRankComponents = {
    readonly trendScore: number;
    readonly qualityScore: number;
    readonly earlyTrendStage?: 'emerging' | 'confirmed';
};

export type DiscoveryComparisonRow = {
    readonly symbol: string;
    readonly rank: number;
    /** Older comparison responses only include ranks and filter inputs. */
    readonly discoveryScore?: number;
    readonly components?: DiscoveryRankComponents;
    readonly sector: string;
    readonly risk: DiscoveryRisk;
};

export type DiscoveryRankedList = 'candidates' | 'earlyCandidates';

export type DiscoveryRankHistoryCoverage = Pick<DiscoveryComparisonRow, 'symbol'>
    & Partial<Pick<DiscoveryComparisonRow, 'sector' | 'risk'>>;

export type DiscoveryRankHistoryRow = DiscoveryRankHistoryCoverage & Pick<DiscoveryComparisonRow, 'rank'>;

export type DiscoveryRankHistoryScan = {
    readonly generatedAt: string;
    /** Only checked listings with quote and chart dates aligned to this US session. */
    readonly session?: { readonly date: string; readonly previousDate: string; readonly alignedSymbols: readonly string[] };
    readonly candidates: readonly DiscoveryRankHistoryRow[] | null;
    readonly earlyCandidates: readonly DiscoveryRankHistoryRow[] | null;
    /** Symbols with enough ranking inputs to verify absence, with recorded filter evidence when available. */
    readonly checkedCandidates: readonly DiscoveryRankHistoryCoverage[];
};

export type DiscoveryTimelineRow = DiscoveryRankHistoryRow & {
    readonly discoveryScore?: number;
    readonly price?: number;
    readonly priceObservedAt?: string;
};

export type DiscoveryTimelineDay = {
    readonly generatedAt: string;
    readonly candidates: readonly DiscoveryTimelineRow[] | null;
    readonly earlyCandidates: readonly DiscoveryTimelineRow[] | null;
    readonly checkedCandidates: readonly DiscoveryRankHistoryCoverage[];
};

export type DiscoveryRankTimeline = {
    readonly market: 'US';
    readonly universe: readonly string[];
    readonly rankingVersion: string;
    readonly days: readonly DiscoveryTimelineDay[];
};

export type DiscoveryRankMove = {
    readonly currentRank: number;
    readonly evidence?: {
        readonly list: DiscoveryRankedList;
        readonly before: DiscoveryRankComponents;
        readonly after: DiscoveryRankComponents;
        readonly score: { readonly before: number; readonly after: number; readonly delta: number };
        readonly passed: number;
        readonly passedBy: number;
        readonly enteredAhead: number;
        readonly leftAhead: number;
    };
};

export type DiscoveryRankHistoryEntry = {
    readonly generatedAt: string;
    readonly sessionDates?: { readonly current: string; readonly earlier: string };
} & (
    | { readonly status: 'ranked'; readonly rank: number; readonly move?: DiscoveryRankMove }
    | { readonly status: 'unranked' | 'unknown' | 'outside-filters'; readonly rank: null }
);

export type DiscoveryScanComparison = {
    readonly previousGeneratedAt: string;
    readonly componentVersion?: string;
    readonly candidates: readonly DiscoveryComparisonRow[] | null;
    readonly earlyCandidates: readonly DiscoveryComparisonRow[] | null;
    /** Symbols with enough ranking input coverage to check for absence. */
    readonly previousScannedSymbols: readonly string[];
    readonly currentScannedSymbols: readonly string[];
    readonly partialCoverage: boolean;
};

export type DiscoveryDailyChanges = {
    readonly date: string;
    readonly previousDate: string;
    /** Current listings whose quote and chart endpoints match this session pair. */
    readonly alignedSymbols?: readonly string[];
    readonly comparison: DiscoveryScanComparison | null;
    /** Only listings with all five checks on both dates have an entry. */
    readonly warningHistory: readonly {
        readonly symbol: string;
        readonly warnings: readonly {
            readonly key: DiscoveryTechnicalRiskKey;
            readonly status: 'new' | 'persistent' | 'resolved';
            readonly sessions: number;
        }[];
    }[];
};

export type DiscoveryResponse = {
    readonly generatedAt: string;
    readonly rankingVersion?: string;
    readonly universeSize: number;
    readonly scannedCount: number;
    /** Current scan scope and evidence sufficient to confirm absence from a ranked list. */
    readonly scanCoverage?: {
        readonly universe: readonly string[];
        readonly checkedSymbols: readonly string[];
        /** Symbols excluded because price and trading inputs were unavailable. */
        readonly missingSymbols?: readonly string[];
        /** Chart-eligible symbols with incomplete SEC ranking evidence. */
        readonly partialSymbols?: readonly string[];
        /** Current scan only. Why a measured symbol did not rank in Trending. */
        readonly unrankedReasons?: Readonly<Record<string, string>>;
    };
    readonly candidates: readonly QualityDiscoveryResult[];
    readonly contenders: readonly DiscoveryContender[];
    readonly emergingCandidates: readonly QualityDiscoveryResult[];
    readonly recoveryCandidates?: readonly QualityDiscoveryResult[];
    readonly performance: readonly DiscoveryPerformance[];
    readonly historySnapshotCount: number;
    readonly scanComparison?: DiscoveryScanComparison | null;
    readonly dailyChanges?: DiscoveryDailyChanges;
    readonly rankHistory?: readonly DiscoveryRankHistoryScan[];
    /** Latest comparable scan per earlier UTC day. Omitted for unavailable or legacy history. */
    readonly rankTimeline?: DiscoveryRankTimeline;
    readonly warnings: readonly string[];
};

export const DISCOVERY_NDJSON_TYPE = 'application/x-ndjson';
export const DISCOVERY_EARNINGS_UNAVAILABLE_WARNING = 'Upcoming earnings coverage is temporarily unavailable.';
export const EARNINGS_COVERAGE_PARTIAL_WARNING = 'Upcoming earnings coverage is partial. Some dates could not be checked.';

export type DiscoveryStreamEvent =
    | { readonly phase: 'ranked' | 'complete'; readonly data: DiscoveryResponse }
    | { readonly phase: 'error'; readonly error: string };
