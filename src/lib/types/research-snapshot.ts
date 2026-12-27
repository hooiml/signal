import type { ResearchMarket } from './research';

export const researchBenchmarkStatuses = ['outperformed', 'lagged', 'in-line', 'unavailable', 'not-applicable'] as const;
export const researchBenchmarkReturnBases = ['adjusted close', 'close'] as const;

export type ResearchBenchmarkStatus = typeof researchBenchmarkStatuses[number];
export type ResearchBenchmarkReturnBasis = typeof researchBenchmarkReturnBases[number];

export type ResearchBenchmark = {
    readonly baselineSymbol: 'VOO';
    readonly baselineName: 'Vanguard S&P 500 ETF';
    readonly period: '1Y'; // Requested provider range; use window dates for the actual comparison.
    readonly windowStart?: string | null;
    readonly windowEnd?: string | null;
    readonly commonSessions?: number;
    readonly candidateReturnPercent: number | null;
    readonly baselineReturnPercent: number | null;
    readonly relativeReturnPercent: number | null;
    readonly returnBasis: ResearchBenchmarkReturnBasis | null;
    readonly status: ResearchBenchmarkStatus;
};

export type ResearchChartPoint = {
    readonly time: string;
    readonly open: number;
    readonly high: number;
    readonly low: number;
    readonly close: number;
    readonly volume: number | null;
    readonly ma50: number | null;
    readonly ma200: number | null;
    readonly ema20: number | null;
    readonly ema50: number | null;
    readonly sma200: number | null;
    readonly averageVolume20: number | null;
    readonly rsi14: number | null;
    readonly macd: number | null;
    readonly macdSignal: number | null;
    readonly macdHistogram: number | null;
    readonly atr14: number | null;
    readonly atrPercent14: number | null;
    readonly anchoredVwap: number | null;
    readonly adx14: number | null;
    readonly plusDi14: number | null;
    readonly minusDi14: number | null;
    readonly supertrend: number | null;
    readonly supertrendDirection: 1 | -1 | null;
};

export type ResearchChartProvenance = {
    readonly source: 'Yahoo Finance';
    readonly currency: string | null;
    readonly exchangeTimezone: string | null;
    // Evidence applies to this candle only. The dates of all chart points remain UTC dates.
    readonly regularSession: {
        readonly date: string;
        readonly startsAt: string;
        readonly endsAt: string;
        readonly confirmedAt: string | null;
    } | null;
    readonly splits: {
        readonly source?: 'Nasdaq split calendar';
        readonly dates: readonly string[];
        readonly coverage: { readonly startDate: string; readonly endDate: string } | null;
    };
};

export type ResearchChart = {
    readonly interval: '1d';
    readonly points: readonly ResearchChartPoint[];
    readonly provenance?: ResearchChartProvenance;
};

export type AnnualCurrencyMismatch = {
    readonly reportingPeriod: string;
    readonly field: 'annualNetIncome' | 'freeCashFlow';
    readonly value: number | null;
    readonly currency: string;
    readonly sourceUrl?: string;
    readonly cashFlowInputs?: AnnualCashFlowInputs;
};

// Both SEC inputs use the row's currency and reporting end. Different starts preclude a total.
export type AnnualCashFlowInputs = {
    readonly operatingStart: string;
    readonly capitalStart: string;
    readonly operatingCashFlow: number;
    readonly capitalExpenditure: number;
};

export const researchBalanceConcepts = {
    cash: ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'],
    currentDebt: ['LongTermDebtCurrent', 'LongTermDebtAndFinanceLeaseObligationsCurrent'],
    noncurrentDebt: ['LongTermDebtNoncurrent', 'LongTermDebtAndFinanceLeaseObligationsNoncurrent'],
    reportedDebt: ['LongTermDebt', 'LongTermDebtAndFinanceLeaseObligations'],
} as const;

export type ResearchBalanceFact = {
    readonly value: number;
    readonly reportingPeriod: string;
    readonly currency: string;
    readonly concept: string;
    readonly filed: string;
    readonly form: string;
    readonly accession: string | null;
};

export type ResearchBalanceInputs = Readonly<Record<keyof typeof researchBalanceConcepts, ResearchBalanceFact | null>>;
export type ResearchBalanceGap = 'missing' | 'date' | 'currency' | 'basis';
export type ResearchBalanceSheet = ResearchBalanceInputs & {
    readonly debtGap: ResearchBalanceGap | null;
    readonly netCashGap: ResearchBalanceGap | null;
};

export const secShareConcepts = [
    { namespace: 'us-gaap', concept: 'WeightedAverageNumberOfDilutedSharesOutstanding', basis: 'diluted average' },
    { namespace: 'dei', concept: 'EntityCommonStockSharesOutstanding', basis: 'outstanding' },
    { namespace: 'us-gaap', concept: 'EntityCommonStockSharesOutstanding', basis: 'outstanding' },
    { namespace: 'us-gaap', concept: 'CommonStockSharesOutstanding', basis: 'outstanding' },
] as const;

// Reviewed economic rights are issuer-specific. Never infer equivalence from class names.
export const secClassIssuers = { MA: '0001141391', UPS: '0001090727', V: '0001403161' } as const;
export type SecClassSymbol = keyof typeof secClassIssuers;

export type SecShareProvenance = (typeof secShareConcepts[number] | {
    readonly namespace: 'v';
    readonly concept: 'SharesOutstandingAsConvertedBasis';
    readonly basis: 'as-converted';
}) & {
    readonly inline?: {
        readonly symbol: 'MA' | 'UPS';
        readonly classA: number;
        readonly classB: number;
    } | {
        readonly symbol: 'V';
        readonly millions: number;
    };
    readonly source: 'SEC EDGAR';
    readonly sourceUrl?: string;
    readonly unit: 'shares';
    readonly reportingDate: string;
    readonly periodStart?: string;
    readonly filedDate: string;
    readonly form: string;
    readonly accession: string;
};

export const secShareLabel = (share: SecShareProvenance) => share.basis === 'as-converted'
    ? 'SEC Class A equivalents (rounded, includes preferred)'
    : share.inline ? 'SEC Class A + B outstanding shares' : 'SEC outstanding shares';

// Both closing balances share the annual sales filing. A conflict is not a missing input.
export type AnnualWorkingCapital = {
    readonly reportingPeriod: string;
    readonly currency: 'USD';
    readonly accession: string;
    readonly form: string;
    readonly filed: string;
    readonly receivables?: number | 'conflict';
    readonly inventory?: number | 'conflict';
};

export type ResearchFundamentalPeriod = {
    readonly reportingPeriod: string;
    readonly sourceUrl?: string | null;
    readonly comparisonPeriod?: string | null;
    readonly comparisonRevenue?: number | null;
    readonly comparisonShares?: number | null;
    readonly comparableAnnual?: boolean;
    readonly shareBasis?: 'diluted average' | 'outstanding';
    readonly secShare?: SecShareProvenance;
    readonly currency: string;
    readonly source: 'SEC EDGAR' | 'Yahoo Finance';
    readonly annualRevenue: number | null;
    readonly annualRevenuePeriodStart?: string;
    readonly annualRevenueAccession?: string;
    readonly annualRevenueConcept?: string;
    readonly workingCapital?: AnnualWorkingCapital;
    readonly revenueGrowthPercent: number | null;
    readonly grossMarginPercent: number | null;
    readonly operatingMarginPercent: number | null;
    readonly annualNetIncome: number | null;
    readonly netIncomePeriodStart?: string;
    readonly netIncomeConcept?: string;
    readonly freeCashFlow: number | null;
    readonly cashFlowInputs?: AnnualCashFlowInputs;
    readonly balanceSheet?: ResearchBalanceSheet;
    readonly debt: number | null;
    readonly cash: number | null;
    readonly shares: number | null;
    readonly shareChangePercent: number | null;
};

// The additional annual observation is only a baseline for five-year net income growth.
export type FiveYearIncomeBase = {
    readonly reportingPeriod: string;
    readonly annualNetIncome: number;
} & ({
    readonly netIncomePeriodStart: string;
    readonly netIncomeConcept: string;
    readonly source: 'SEC EDGAR';
    readonly currency: 'USD';
} | {
    readonly netIncomePeriodStart?: never;
    readonly netIncomeConcept?: never;
    readonly source: 'Yahoo Finance';
    readonly currency: 'MYR';
});

// Dates belong to the facts used for each value, not the response retrieval time.
// A derived total can retain more than one component date; an empty list means unknown.
export type ResearchMetricProvenance = {
    readonly reportingPeriods: readonly string[];
    readonly currency: string | null;
    readonly secShare?: SecShareProvenance;
};

export type ResearchFundamentalProvenance = Readonly<Record<'debt' | 'cash' | 'shares' | 'shareChange', ResearchMetricProvenance>>;

export type SecQuarter = {
    readonly start: string;
    readonly end: string;
    readonly filed: string;
    readonly accession: string;
    readonly form: '10-Q' | '10-Q/A' | '10-K' | '10-K/A';
    readonly revenue: number;
    readonly operatingIncome: number | null;
    readonly netIncome: number | null;
};

export type ResearchQuarterly = {
    readonly cik: string;
    readonly currency: 'USD';
    readonly fiscalPeriod: 'Q1' | 'Q2' | 'Q3' | 'Q4';
    readonly revenueConcept: string;
    readonly current: SecQuarter;
    readonly prior: SecQuarter | null;
    readonly operatingCashYtd: { readonly start: string; readonly value: number } | null;
    // Both columns inherit their end date and filing from the corresponding quarter.
    readonly cashComparison?: {
        readonly currentNetIncome: number;
        readonly priorStart: string;
        readonly priorOperatingCash: number;
        readonly priorNetIncome: number;
    };
};

export type ResearchQuarterlyTrend = {
    readonly through: string;
    readonly quarters: readonly {
        readonly fiscalYear: number;
        readonly fiscalPeriod: ResearchQuarterly['fiscalPeriod'];
        readonly comparison: Omit<ResearchQuarterly, 'operatingCashYtd' | 'cashComparison'> | null;
    }[];
};

export type ResearchSnapshot = {
    readonly quarterly?: ResearchQuarterly;
    readonly quarterlyTrend?: ResearchQuarterlyTrend;
    readonly symbol: string;
    readonly market: ResearchMarket;
    readonly fetchedAt: string;
    readonly benchmark: ResearchBenchmark;
    readonly quote: {
        readonly instrumentType?: string | null;
        readonly sharesOutstanding?: number | null;
        readonly classification?: {
            readonly source: 'Yahoo Finance';
            readonly instrumentType: 'EQUITY' | 'ETF';
            readonly sector: string | null;
            readonly industry: string | null;
            readonly retrievedAt: string;
        } | null;
        readonly observedAt?: string | null;
        readonly name: string | null;
        readonly currency: string | null;
        readonly price: number | null;
        readonly dailyChangePercent: number | null;
        /** Adjacent daily bars from the same listing and quote currency. */
        readonly openingGap?: {
            readonly closeDate: string;
            readonly close: number;
            readonly openDate: string;
            readonly open: number;
        };
        /** Up to five consecutive daily closes, oldest first, when supplied by the quote feed. */
        readonly recentCloses?: readonly number[];
        readonly fiftyTwoWeekHigh?: number | null;
    };
    readonly fundamentals: {
        readonly metricProvenance?: ResearchFundamentalProvenance;
        readonly balanceSheet?: ResearchBalanceSheet;
        readonly revenueGrowthPercent: number | null;
        readonly grossMarginPercent: number | null;
        readonly operatingMarginPercent: number | null;
        readonly freeCashFlow: number | null;
        readonly debt: number | null;
        readonly cash: number | null;
        readonly shares: number | null;
        readonly annualRevenue: number | null;
        readonly annualNetIncome: number | null;
        readonly reportingPeriod: string | null;
        readonly shareChangePercent: number | null;
        readonly source: ResearchFundamentalPeriod['source'] | null;
        readonly history: readonly ResearchFundamentalPeriod[];
        readonly fiveYearIncomeBase?: FiveYearIncomeBase;
        readonly annualCurrencyMismatches?: readonly AnnualCurrencyMismatch[];
    };
    readonly valuation: {
        readonly secShare?: SecShareProvenance;
        readonly shareBasis?: string | null;
        readonly shareCount?: number | null;
        readonly shareDate?: string | null;
        readonly shareSource?: 'Yahoo Finance' | 'SEC EDGAR' | null;
        readonly marketCap: number | null;
        readonly priceEarnings: number | null;
        readonly priceSales: number | null;
        readonly freeCashFlowYieldPercent: number | null;
        readonly netCash: number | null;
        readonly reportingPeriod: string | null;
        readonly source: string | null;
    };
    readonly technicals: {
        readonly ma50: number | null;
        readonly ma200: number | null;
        readonly rsi14: number | null;
        readonly macd: number | null;
        readonly low52Week: number | null;
        readonly high52Week: number | null;
        readonly averageVolume20: number | null;
        readonly support: number | null;
        readonly resistance: number | null;
    };
    readonly chart: ResearchChart;
    readonly sources: readonly string[];
    readonly warnings: readonly string[];
};
