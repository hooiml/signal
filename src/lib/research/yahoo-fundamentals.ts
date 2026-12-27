import type { ResearchMarket } from '../types/research';
import type { AnnualCurrencyMismatch, FiveYearIncomeBase, ResearchFundamentalPeriod } from '../types/research-snapshot';
import { isAnnualShareSpan } from './metric-provenance';
import { toYahooSymbol } from './yahoo-research';

const seriesToField = {
    annualTotalRevenue: 'annualRevenue',
    annualGrossProfit: 'grossProfit',
    annualOperatingIncome: 'operatingIncome',
    annualNetIncome: 'annualNetIncome',
    annualFreeCashFlow: 'freeCashFlow',
    annualTotalDebt: 'debt',
    annualCashCashEquivalentsAndShortTermInvestments: 'cash',
    annualDilutedAverageShares: 'shares',
} as const;

type SeriesName = keyof typeof seriesToField;
type DraftPeriod = {
    annualRevenue: number | null;
    grossProfit: number | null;
    operatingIncome: number | null;
    annualNetIncome: number | null;
    freeCashFlow: number | null;
    debt: number | null;
    cash: number | null;
    shares: number | null;
};

export type DatedOrdinaryShares = {
    readonly count: number;
    readonly date: string;
    readonly source: 'Yahoo Finance';
};

export type YahooFundamentalHistory = {
    readonly history: readonly ResearchFundamentalPeriod[];
    readonly annualCurrencyMismatches: readonly AnnualCurrencyMismatch[];
    readonly fiveYearIncomeBase?: FiveYearIncomeBase;
    readonly ordinaryShares: DatedOrdinaryShares | null;
    readonly historyError: string | null;
};

const emptyPeriod = (): DraftPeriod => ({
    annualRevenue: null,
    grossProfit: null,
    operatingIncome: null,
    annualNetIncome: null,
    freeCashFlow: null,
    debt: null,
    cash: null,
    shares: null,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const ratio = (numerator: number | null, denominator: number | null) =>
    numerator === null || denominator === null || denominator === 0
        ? null
        : Number(((numerator / denominator) * 100).toFixed(1));

const change = (current: number | null, previous: number | null) =>
    current === null || previous === null || previous === 0
        ? null
        : Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));

type YahooAnnuals = Pick<YahooFundamentalHistory, 'history' | 'annualCurrencyMismatches' | 'fiveYearIncomeBase'>;

export const parseYahooFundamentalTimeseries = (
    payload: unknown,
    expectedCurrency: string,
): YahooAnnuals => {
    if (!isRecord(payload) || !isRecord(payload.timeseries)
        || !Array.isArray(payload.timeseries.result)
        || (payload.timeseries.error !== undefined && payload.timeseries.error !== null)) {
        throw new Error('Yahoo Finance returned an invalid fundamentals response.');
    }
    const periods = new Map<string, DraftPeriod>();
    const mismatches: AnnualCurrencyMismatch[] = [];
    const conflictingIncome = new Set<string>();
    for (const value of payload.timeseries.result) {
        if (!isRecord(value) || !isRecord(value.meta)
            || !Array.isArray(value.meta.type)
            || value.meta.type.length !== 1
            || typeof value.meta.type[0] !== 'string'
            || (!(value.meta.type[0] in seriesToField)
                && value.meta.type[0] !== 'annualOrdinarySharesNumber'
                && value.meta.type[0] !== 'quarterlyOrdinarySharesNumber')) {
            throw new Error('Yahoo Finance returned an invalid fundamentals series.');
        }
        if (!(value.meta.type[0] in seriesToField)) continue;
        const seriesName = value.meta.type[0] as SeriesName;
        const entries = value[seriesName] === undefined ? [] : value[seriesName];
        if (!Array.isArray(entries)) throw new Error('Yahoo Finance returned an invalid fundamentals series.');
        for (const entry of entries) {
            if (!isRecord(entry) || typeof entry.asOfDate !== 'string'
                || !/^\d{4}-\d{2}-\d{2}$/.test(entry.asOfDate)
                || entry.periodType !== '12M'
                || typeof entry.currencyCode !== 'string'
                || !isRecord(entry.reportedValue)
                || typeof entry.reportedValue.raw !== 'number'
                || !Number.isFinite(entry.reportedValue.raw)) {
                throw new Error('Yahoo Finance returned an invalid annual fundamental value.');
            }
            const field = seriesToField[seriesName];
            if (seriesName !== 'annualDilutedAverageShares' && entry.currencyCode !== expectedCurrency) {
                if ((field === 'annualNetIncome' || field === 'freeCashFlow') && isReportingDate(entry.asOfDate) && /^[A-Za-z]{3}$/.test(entry.currencyCode)) {
                    mismatches.push({ reportingPeriod: entry.asOfDate, field, currency: entry.currencyCode, value: entry.reportedValue.raw });
                }
                continue;
            }
            const period = periods.get(entry.asOfDate) ?? emptyPeriod();
            if (field === 'annualNetIncome' && period.annualNetIncome !== null && period.annualNetIncome !== entry.reportedValue.raw) {
                conflictingIncome.add(entry.asOfDate);
            }
            period[field] = entry.reportedValue.raw;
            periods.set(entry.asOfDate, period);
        }
    }
    const sorted = [...periods.entries()]
        .sort(([left], [right]) => right.localeCompare(left))
        .slice(0, 6);
    const displayPeriods = sorted.slice(0, 5);
    const base = sorted[5];
    const baseIncome = base?.[1].annualNetIncome;
    const fiveYearIncomeBase: FiveYearIncomeBase | undefined = expectedCurrency === 'MYR' && base
        && baseIncome != null && baseIncome > 0
        && sorted.every(([date, period], index) => isReportingDate(date)
            && period.annualNetIncome !== null && !conflictingIncome.has(date)
            && (index === 0 || isAnnualShareSpan(date, sorted[index - 1][0])))
        && !mismatches.some(item => item.field === 'annualNetIncome' && item.reportingPeriod >= base[0]
            && item.reportingPeriod < sorted[0][0] && periods.get(item.reportingPeriod)?.annualNetIncome == null)
        ? { reportingPeriod: base[0], annualNetIncome: baseIncome, source: 'Yahoo Finance', currency: 'MYR' }
        : undefined;
    const history = displayPeriods.map(([reportingPeriod, period], index): ResearchFundamentalPeriod => {
        const previousEntry = displayPeriods[index + 1];
        const previous = previousEntry?.[1] ?? null;
        // Allow 52/53-week fiscal years, but never a missing year or changed short period.
        const comparableAnnual = previousEntry != null && isAnnualShareSpan(previousEntry[0], reportingPeriod);
        return {
            reportingPeriod,
            comparisonPeriod: previousEntry?.[0] ?? fiveYearIncomeBase?.reportingPeriod ?? null,
            comparisonRevenue: previous?.annualRevenue ?? null,
            comparisonShares: previous?.shares ?? null,
            comparableAnnual: comparableAnnual || (!previousEntry && fiveYearIncomeBase !== undefined),
            shareBasis: 'diluted average',
            currency: expectedCurrency,
            source: 'Yahoo Finance',
            annualRevenue: period.annualRevenue,
            revenueGrowthPercent: comparableAnnual ? change(period.annualRevenue, previous?.annualRevenue ?? null) : null,
            grossMarginPercent: ratio(period.grossProfit, period.annualRevenue),
            operatingMarginPercent: ratio(period.operatingIncome, period.annualRevenue),
            annualNetIncome: conflictingIncome.has(reportingPeriod) ? null : period.annualNetIncome,
            freeCashFlow: period.freeCashFlow,
            debt: period.debt,
            cash: period.cash,
            shares: period.shares,
            shareChangePercent: comparableAnnual ? change(period.shares, previous?.shares ?? null) : null,
        };
    });
    // Preserve the original units for display without feeding them into ratios or annual changes.
    const annualCurrencyMismatches = mismatches.filter(item => periods.get(item.reportingPeriod)?.[item.field] == null)
        .sort((a, b) => b.reportingPeriod.localeCompare(a.reportingPeriod)).slice(0, 10);
    return { history, annualCurrencyMismatches, ...(fiveYearIncomeBase && { fiveYearIncomeBase }) };
};

const isReportingDate = (value: unknown): value is string => typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

/** Extract a dated ordinary-share count; diluted averages and issued/treasury values are excluded. */
export const parseYahooDatedOrdinaryShares = (
    payload: unknown,
    expectedSymbol: string,
    expectedCurrency: string,
    asOf = new Date(),
): DatedOrdinaryShares | null => {
    if (!isRecord(payload) || !isRecord(payload.timeseries) || !Array.isArray(payload.timeseries.result)
        || (payload.timeseries.error !== undefined && payload.timeseries.error !== null)) return null;
    const asOfDate = asOf.toISOString().slice(0, 10);
    const candidates: DatedOrdinaryShares[] = [];
    for (const value of payload.timeseries.result) {
        if (!isRecord(value) || !isRecord(value.meta) || !Array.isArray(value.meta.type)
            || value.meta.type.length !== 1 || !Array.isArray(value.meta.symbol)
            || value.meta.symbol.length !== 1 || value.meta.symbol[0] !== expectedSymbol) continue;
        const seriesName = value.meta.type[0];
        if (seriesName !== 'annualOrdinarySharesNumber' && seriesName !== 'quarterlyOrdinarySharesNumber') continue;
        const entries = value[seriesName];
        if (!Array.isArray(entries)) continue;
        const expectedPeriod = seriesName === 'annualOrdinarySharesNumber' ? '12M' : '3M';
        for (const entry of entries) {
            if (!isRecord(entry) || !isReportingDate(entry.asOfDate) || entry.asOfDate > asOfDate
                || entry.periodType !== expectedPeriod || entry.currencyCode !== expectedCurrency
                || !isRecord(entry.reportedValue) || typeof entry.reportedValue.raw !== 'number'
                || !Number.isSafeInteger(entry.reportedValue.raw) || entry.reportedValue.raw <= 0) continue;
            candidates.push({ count: entry.reportedValue.raw, date: entry.asOfDate, source: 'Yahoo Finance' });
        }
    }
    candidates.sort((left, right) => right.date.localeCompare(left.date));
    const latestDate = candidates[0]?.date;
    if (!latestDate) return null;
    const latestCounts = new Set(candidates.filter(candidate => candidate.date === latestDate).map(candidate => candidate.count));
    return latestCounts.size === 1 ? candidates[0] ?? null : null;
};

const requestedSeries = Object.keys(seriesToField).join(',');

export const fetchYahooFundamentalHistory = async (
    symbol: string,
    market: ResearchMarket,
): Promise<YahooFundamentalHistory> => {
    const providerSymbol = toYahooSymbol(symbol, market);
    const period2 = Math.floor(Date.now() / 1_000);
    const period1 = period2 - 10 * 366 * 24 * 60 * 60;
    const query = new URLSearchParams({
        symbol: providerSymbol,
        type: `${requestedSeries},annualOrdinarySharesNumber,quarterlyOrdinarySharesNumber`,
        period1: String(period1),
        period2: String(period2),
    });
    const response = await fetch(
        `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(providerSymbol)}?${query.toString()}`,
        {
            headers: {
                Accept: 'application/json',
                'User-Agent': 'Mozilla/5.0 Signal research dashboard',
            },
            next: { revalidate: 21_600 },
            signal: AbortSignal.timeout(15_000),
        },
    );
    if (!response.ok) throw new Error(`Yahoo Finance fundamentals request failed (${response.status}).`);
    const payload: unknown = await response.json();
    let annuals: YahooAnnuals = { history: [], annualCurrencyMismatches: [] };
    let historyError: string | null = null;
    try {
        annuals = parseYahooFundamentalTimeseries(payload, market === 'MY' ? 'MYR' : 'USD');
    } catch (error) {
        historyError = error instanceof Error ? error.message : 'Yahoo Finance annual fundamentals are invalid.';
    }
    return {
        ...annuals,
        ordinaryShares: market === 'MY' ? parseYahooDatedOrdinaryShares(payload, providerSymbol, 'MYR') : null,
        historyError,
    };
};
