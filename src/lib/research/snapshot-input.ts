import { researchBenchmarkReturnBases, researchBenchmarkStatuses, type ResearchSnapshot } from '../types/research-snapshot';
import { researchBalanceConcepts, secShareConcepts, secShareLabel, type ResearchBalanceFact, type ResearchBalanceInputs, type SecShareProvenance } from '../types/research-snapshot';
import type { ResearchQuoteBatchResult } from '../types/research-quote';
import { marketClockTime } from '../market-observation-date';
import { resolveSecBalanceSheet } from './balance-sheet';
import { validWorkingCapital } from './v1064-working-capital';
import { validQuarterly } from './v1063-quarterly';
import { validQuarterlyTrend } from './v1082-quarterly-trend';
import { readResearchChartProvenance } from './chart-provenance';
import { researchPriceCurrency } from './price-format';
import { netIncomeConcepts, revenueConcepts } from './sec-financial-facts';
import { inlineShareCount, isAnnualFactDuration, isAnnualShareSpan, isSecAnnualShareFilingForm, isSecShareCount, isSecShareFilingForm } from './metric-provenance';

export class ResearchSnapshotInputError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ResearchSnapshotInputError';
    }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isNullableNumber = (value: unknown) =>
    value === null || (typeof value === 'number' && Number.isFinite(value));

const isNullableString = (value: unknown) => value === null || typeof value === 'string';

const isReportingDate = (value: unknown): value is string => typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;

export function isSecShareProvenance(value: unknown): value is SecShareProvenance {
    return isRecord(value) && value.source === 'SEC EDGAR' && value.unit === 'shares'
        && (value.sourceUrl === undefined || typeof value.sourceUrl === 'string')
        && (value.inline !== undefined ? inlineShareCount(value) !== null
            : !value.sourceUrl?.startsWith('https://www.sec.gov/Archives/')
            && secShareConcepts.some(({ namespace, concept, basis }) => value.namespace === namespace && value.concept === concept && value.basis === basis))
        && isReportingDate(value.reportingDate) && isReportingDate(value.filedDate) && value.reportingDate <= value.filedDate
        && isSecShareFilingForm(value.form) && typeof value.accession === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(value.accession)
        && (value.basis !== 'diluted average' ? value.periodStart === undefined
            : isReportingDate(value.periodStart) && isAnnualShareSpan(value.periodStart, value.reportingDate));
}

function hasValidSecValuationShare(
    valuation: Record<string, unknown>,
    fundamentals: Record<string, unknown>,
    market: unknown,
    symbol: string,
): boolean {
    const metrics = fundamentals.metricProvenance;
    const selected = isRecord(metrics) && isRecord(metrics.shares) ? metrics.shares.secShare : undefined;
    const used = valuation.secShare;
    if (selected === undefined && used === undefined) return true; // Earlier snapshots have no SEC filing provenance.
    if (market !== 'US' || fundamentals.source !== 'SEC EDGAR' || !isSecShareCount(fundamentals.shares)
        || !isSecShareProvenance(selected) || selected.basis === 'diluted average'
        || (selected.inline && (selected.inline.symbol !== symbol || inlineShareCount(selected) !== fundamentals.shares))) return false;
    const ratiosUnavailable = ['marketCap', 'priceSales', 'priceEarnings', 'freeCashFlowYieldPercent'].every(key => valuation[key] === null);
    if (used === undefined) return valuation.shareCount == null && ratiosUnavailable;
    if (valuation.shareCount === 0 && !ratiosUnavailable) return false;
    if (!isSecShareProvenance(used) || used.basis !== selected.basis) return false;
    const components = used.inline;
    return (!selected.inline || (valuation.shareBasis === secShareLabel(selected) && components?.symbol === symbol
            && Object.entries(selected.inline).every(([key, value]) => Reflect.get(components, key) === value)))
        && used.namespace === selected.namespace && used.concept === selected.concept && used.accession === selected.accession
        && used.reportingDate === selected.reportingDate && used.filedDate === selected.filedDate && used.form === selected.form
        && used.sourceUrl === selected.sourceUrl && valuation.shareCount === fundamentals.shares
        && valuation.shareDate === used.reportingDate && valuation.shareSource === used.source;
}

const isMetricProvenance = (value: unknown) => isRecord(value)
    && ['debt', 'cash', 'shares', 'shareChange'].every(key => {
        const metric = value[key];
        return isRecord(metric) && Array.isArray(metric.reportingPeriods) && metric.reportingPeriods.length <= 2
            && metric.reportingPeriods.every(isReportingDate)
            && new Set(metric.reportingPeriods).size === metric.reportingPeriods.length
            && (metric.secShare === undefined || (key === 'shares' && isSecShareProvenance(metric.secShare)
                && metric.secShare.basis !== 'diluted average' && metric.currency === null
                && metric.reportingPeriods.length === 1 && metric.reportingPeriods[0] === metric.secShare.reportingDate))
            && (metric.currency === null || (typeof metric.currency === 'string' && /^[A-Za-z]{3}$/.test(metric.currency)));
    });

const isValidClassification = (classification: unknown) =>
    classification === undefined || classification === null || (isRecord(classification)
        && classification.source === 'Yahoo Finance'
        && (classification.instrumentType === 'EQUITY' || classification.instrumentType === 'ETF')
        && isNullableString(classification.sector) && isNullableString(classification.industry)
        && typeof classification.retrievedAt === 'string' && Number.isFinite(Date.parse(classification.retrievedAt)));

const isResearchQuote = (value: unknown): value is ResearchSnapshot['quote'] => {
    if (!isRecord(value)) return false;
    return isValidClassification(value.classification) && (value.instrumentType === undefined || isNullableString(value.instrumentType))
        && (value.observedAt === undefined || value.observedAt === null || (typeof value.observedAt === 'string' && Number.isFinite(Date.parse(value.observedAt))))
        && isNullableString(value.name)
        && isNullableString(value.currency)
        && hasNullableNumbers(value, ['price', 'dailyChangePercent'])
        && (value.recentCloses === undefined || (Array.isArray(value.recentCloses)
            && value.recentCloses.length >= 2 && value.recentCloses.length <= 5
            && value.recentCloses.every(close => typeof close === 'number' && Number.isFinite(close) && close > 0)))
        && (value.fiftyTwoWeekHigh === undefined || isNullableNumber(value.fiftyTwoWeekHigh));
};

const isBenchmarkStatus = (value: unknown) => typeof value === 'string' && researchBenchmarkStatuses.some((status) => status === value);
const isBenchmarkReturnBasis = (value: unknown) => typeof value === 'string' && researchBenchmarkReturnBases.some((basis) => basis === value);

const hasNullableNumbers = (value: Record<string, unknown>, keys: readonly string[]) =>
    keys.every((key) => isNullableNumber(value[key]));

function hasValidCashFlowInputs(inputs: unknown, end: unknown, total: unknown) {
    if (!isRecord(inputs) || !isReportingDate(end) || !isReportingDate(inputs.operatingStart) || !isReportingDate(inputs.capitalStart)
        || !isAnnualFactDuration(inputs.operatingStart, end) || !isAnnualFactDuration(inputs.capitalStart, end)
        || typeof inputs.operatingCashFlow !== 'number' || !Number.isFinite(inputs.operatingCashFlow)
        || typeof inputs.capitalExpenditure !== 'number' || !Number.isFinite(inputs.capitalExpenditure)) return false;
    return total === (inputs.operatingStart === inputs.capitalStart
        ? inputs.operatingCashFlow - inputs.capitalExpenditure : null);
}

function isBalanceFact(value: unknown, concepts: readonly string[]): value is ResearchBalanceFact | null {
    return value === null || (isRecord(value)
        && typeof value.value === 'number' && Number.isFinite(value.value)
        && isReportingDate(value.reportingPeriod) && isReportingDate(value.filed) && value.reportingPeriod <= value.filed
        && typeof value.concept === 'string' && concepts.includes(value.concept)
        && typeof value.currency === 'string' && /^[A-Z]{3}$/.test(value.currency)
        && typeof value.form === 'string' && Boolean(value.form.trim())
        && (value.accession === null || (typeof value.accession === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(value.accession))));
}

const isBalanceInputs = (value: unknown): value is ResearchBalanceInputs & Record<string, unknown> =>
    isRecord(value) && Object.entries(researchBalanceConcepts).every(([role, concepts]) => isBalanceFact(value[role], concepts));

function hasValidBalanceSheet(owner: Record<string, unknown>, annualCurrency?: string) {
    const inputs = owner.balanceSheet;
    if (inputs === undefined) return true;
    if (owner.source !== 'SEC EDGAR' || !isBalanceInputs(inputs)) return false;
    const { evidence, debt, metricProvenance } = resolveSecBalanceSheet({
        cash: inputs.cash, currentDebt: inputs.currentDebt, noncurrentDebt: inputs.noncurrentDebt, reportedDebt: inputs.reportedDebt,
    });
    const recordedProvenance = owner.metricProvenance;
    if (recordedProvenance !== undefined) {
        if (!isRecord(recordedProvenance)) return false;
        const matches = Object.entries(metricProvenance).every(([key, expected]) => {
            const actual = recordedProvenance[key];
            return isRecord(actual) && actual.currency === expected.currency
                && Array.isArray(actual.reportingPeriods) && actual.reportingPeriods.length === expected.reportingPeriods.length
                && actual.reportingPeriods.every((date, index) => date === expected.reportingPeriods[index]);
        });
        if (!matches) return false;
    }
    const amount = (fact: Pick<ResearchBalanceFact, 'value' | 'currency'> | null) =>
        fact && (!annualCurrency || fact.currency === annualCurrency) ? fact.value : null;
    const components = [inputs.cash, inputs.currentDebt, inputs.noncurrentDebt, inputs.reportedDebt];
    return inputs.debtGap === evidence.debtGap && inputs.netCashGap === evidence.netCashGap
        && owner.cash === amount(inputs.cash) && owner.debt === amount(debt)
        && (!annualCurrency || components.every(fact => !fact || fact.reportingPeriod === owner.reportingPeriod));
}

const isFiveYearIncomeBase = (value: unknown, market: unknown, annualSource: unknown) => isRecord(value)
    && value.source === annualSource && isReportingDate(value.reportingPeriod)
    && typeof value.annualNetIncome === 'number' && Number.isFinite(value.annualNetIncome) && value.annualNetIncome > 0
    && ((market === 'US' && value.source === 'SEC EDGAR' && value.currency === 'USD'
        && isReportingDate(value.netIncomePeriodStart) && isAnnualShareSpan(value.netIncomePeriodStart, value.reportingPeriod)
        && netIncomeConcepts.some(concept => concept === value.netIncomeConcept))
        || (market === 'MY' && value.source === 'Yahoo Finance' && value.currency === 'MYR'
            && value.netIncomePeriodStart === undefined && value.netIncomeConcept === undefined));

const isFundamentalPeriod = (value: unknown): value is ResearchSnapshot['fundamentals']['history'][number] =>
    isRecord(value)
    && typeof value.reportingPeriod === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value.reportingPeriod)
    && (value.comparisonPeriod === undefined || value.comparisonPeriod === null || (typeof value.comparisonPeriod === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.comparisonPeriod)))
    && (value.comparableAnnual === undefined || typeof value.comparableAnnual === 'boolean')
    && (value.annualRevenuePeriodStart === undefined || (value.source === 'SEC EDGAR' && value.annualRevenue != null
        && isReportingDate(value.annualRevenuePeriodStart) && isAnnualFactDuration(value.annualRevenuePeriodStart, value.reportingPeriod)))
    && (value.netIncomePeriodStart === undefined || (value.source === 'SEC EDGAR' && value.annualNetIncome != null
        && isReportingDate(value.netIncomePeriodStart) && isAnnualFactDuration(value.netIncomePeriodStart, value.reportingPeriod)))
    && (value.netIncomeConcept === undefined || (value.netIncomePeriodStart !== undefined
        && netIncomeConcepts.some(concept => concept === value.netIncomeConcept)))
    && (value.shareBasis === undefined || value.shareBasis === 'diluted average' || value.shareBasis === 'outstanding')
    && (value.secShare === undefined || (value.source === 'SEC EDGAR' && isSecShareCount(value.shares)
        && isSecShareProvenance(value.secShare) && value.secShare.basis === value.shareBasis
        && value.secShare.reportingDate === value.reportingPeriod && isSecAnnualShareFilingForm(value.secShare.form)
        && (value.secShare.basis === 'diluted average' || value.secShare.concept === 'CommonStockSharesOutstanding')))
    && (value.sourceUrl === undefined || isNullableString(value.sourceUrl))
    && (value.annualRevenueConcept === undefined || (value.annualRevenuePeriodStart !== undefined
        && revenueConcepts.some(concept => concept === value.annualRevenueConcept)))
    && (value.annualRevenueAccession === undefined || (value.source === 'SEC EDGAR' && value.annualRevenue != null
        && typeof value.annualRevenueAccession === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(value.annualRevenueAccession)))
    && ['comparisonRevenue', 'comparisonShares'].every(key => value[key] === undefined || isNullableNumber(value[key]))
    && typeof value.currency === 'string'
    && value.currency.length >= 3
    && value.currency.length <= 8
    && (value.source === 'SEC EDGAR' || value.source === 'Yahoo Finance')
    && hasValidBalanceSheet(value, value.currency)
    && (value.cashFlowInputs === undefined || (value.source === 'SEC EDGAR' && value.currency === 'USD'
        && hasValidCashFlowInputs(value.cashFlowInputs, value.reportingPeriod, value.freeCashFlow)))
    && hasNullableNumbers(value, [
        'annualRevenue', 'revenueGrowthPercent', 'grossMarginPercent', 'operatingMarginPercent',
        'annualNetIncome', 'freeCashFlow', 'debt', 'cash', 'shares', 'shareChangePercent',
    ]);

const isChartPoint = (value: unknown) => isRecord(value)
    && typeof value.time === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value.time)
    && ['open', 'high', 'low', 'close'].every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]))
    && hasNullableNumbers(value, [
        'volume', 'ma50', 'ma200', 'ema20', 'ema50', 'sma200', 'averageVolume20', 'rsi14',
        'macd', 'macdSignal', 'macdHistogram', 'atr14', 'atrPercent14', 'anchoredVwap',
        'adx14', 'plusDi14', 'minusDi14', 'supertrend',
    ]);

const isSupertrendDirection = (value: unknown): value is 1 | -1 | null => value === null || value === 1 || value === -1;

const isResearchChart = (value: unknown): value is ResearchSnapshot['chart'] => isRecord(value)
    && value.interval === '1d'
    && Array.isArray(value.points)
    && value.points.every((point) => isChartPoint(point) && isSupertrendDirection(point.supertrendDirection));

function validatedChart(chart: ResearchSnapshot['chart']): ResearchSnapshot['chart'] {
    if (chart.provenance === undefined) return chart;
    const { provenance, ...prices } = chart;
    const validated = readResearchChartProvenance(provenance, chart.points);
    return validated ? { ...prices, provenance: validated } : prices;
}

const isResearchSnapshot = (value: unknown): value is ResearchSnapshot => {
    if (!isRecord(value) || !isRecord(value.benchmark) || !isRecord(value.quote) || !isRecord(value.fundamentals)
        || !isRecord(value.valuation) || !isRecord(value.technicals) || !isRecord(value.chart)) return false;
    const benchmark = value.benchmark;
    const annualSource = value.fundamentals.source;
    const fetchedAt = value.fetchedAt;
    return typeof value.symbol === 'string'
        && (value.market === 'US' || value.market === 'MY')
        && typeof value.fetchedAt === 'string'
        && value.benchmark.baselineSymbol === 'VOO'
        && value.benchmark.baselineName === 'Vanguard S&P 500 ETF'
        && value.benchmark.period === '1Y'
        && ['windowStart', 'windowEnd'].every(key => benchmark[key] === undefined || benchmark[key] === null || (typeof benchmark[key] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(benchmark[key])))
        && (value.benchmark.commonSessions === undefined || (Number.isInteger(value.benchmark.commonSessions) && Number(value.benchmark.commonSessions) >= 0))
        && hasNullableNumbers(value.benchmark, ['candidateReturnPercent', 'baselineReturnPercent', 'relativeReturnPercent'])
        && (value.benchmark.returnBasis === null || isBenchmarkReturnBasis(value.benchmark.returnBasis))
        && isBenchmarkStatus(value.benchmark.status)
        && (value.valuation.shareCount === undefined || value.valuation.shareCount === null
            || (value.valuation.secShare !== undefined ? isSecShareCount(value.valuation.shareCount)
                : typeof value.valuation.shareCount === 'number' && Number.isSafeInteger(value.valuation.shareCount) && value.valuation.shareCount > 0))
        && (value.valuation.shareDate === undefined || value.valuation.shareDate === null || isReportingDate(value.valuation.shareDate))
        && (value.valuation.shareSource === undefined || value.valuation.shareSource === null
            || value.valuation.shareSource === 'Yahoo Finance' || value.valuation.shareSource === 'SEC EDGAR')
        && (value.quote.instrumentType === undefined || isNullableString(value.quote.instrumentType))
        && (value.quote.observedAt === undefined || isNullableString(value.quote.observedAt))
        && isNullableString(value.quote.name)
        && isNullableString(value.quote.currency)
        && hasNullableNumbers(value.quote, ['price', 'dailyChangePercent'])
        && (value.quote.fiftyTwoWeekHigh === undefined || isNullableNumber(value.quote.fiftyTwoWeekHigh))
        && hasNullableNumbers(value.fundamentals, [
            'revenueGrowthPercent', 'grossMarginPercent', 'operatingMarginPercent', 'freeCashFlow',
            'debt', 'cash', 'shares', 'annualRevenue', 'annualNetIncome', 'shareChangePercent',
        ])
        && (value.fundamentals.metricProvenance === undefined || isMetricProvenance(value.fundamentals.metricProvenance))
        && hasValidSecValuationShare(value.valuation, value.fundamentals, value.market, value.symbol)
        && hasValidBalanceSheet(value.fundamentals)
        && isNullableString(value.fundamentals.reportingPeriod)
        && (value.fundamentals.source === null || value.fundamentals.source === 'SEC EDGAR' || value.fundamentals.source === 'Yahoo Finance')
        && Array.isArray(value.fundamentals.history)
        && value.fundamentals.history.length <= 5
        && typeof fetchedAt === 'string'
        && value.fundamentals.history.every(row => isFundamentalPeriod(row)
            && (row.workingCapital === undefined || (value.market === 'US' && annualSource === 'SEC EDGAR'
                && validWorkingCapital(row, fetchedAt))))
        && (value.fundamentals.fiveYearIncomeBase === undefined
            || isFiveYearIncomeBase(value.fundamentals.fiveYearIncomeBase, value.market, annualSource))
        && (value.fundamentals.annualCurrencyMismatches === undefined || (Array.isArray(value.fundamentals.annualCurrencyMismatches)
            && value.fundamentals.annualCurrencyMismatches.length <= 10
            && value.fundamentals.annualCurrencyMismatches.every(item => isRecord(item) && isReportingDate(item.reportingPeriod)
                && (item.field === 'annualNetIncome' || item.field === 'freeCashFlow')
                && typeof item.currency === 'string' && /^[A-Za-z]{3}$/.test(item.currency)
                && (item.sourceUrl === undefined || typeof item.sourceUrl === 'string')
                && (item.cashFlowInputs === undefined || (annualSource === 'SEC EDGAR' && item.field === 'freeCashFlow' && typeof item.value === 'number'
                    && hasValidCashFlowInputs(item.cashFlowInputs, item.reportingPeriod, item.value)))
                && isNullableNumber(item.value))))
        && new Set(value.fundamentals.history.map((period) => period.reportingPeriod)).size === value.fundamentals.history.length
        && hasNullableNumbers(value.valuation, [
            'marketCap', 'priceEarnings', 'priceSales', 'freeCashFlowYieldPercent', 'netCash',
        ])
        && isNullableString(value.valuation.reportingPeriod)
        && isNullableString(value.valuation.source)
        && hasNullableNumbers(value.technicals, [
            'ma50', 'ma200', 'rsi14', 'macd', 'low52Week', 'high52Week',
            'averageVolume20', 'support', 'resistance',
        ])
        && isResearchChart(value.chart)
        && Array.isArray(value.sources) && value.sources.every((source) => typeof source === 'string')
        && Array.isArray(value.warnings) && value.warnings.every((warning) => typeof warning === 'string');
};

export const parseResearchSnapshotResponse = (payload: unknown): ResearchSnapshot => {
    if (!isRecord(payload)) throw new ResearchSnapshotInputError('Invalid research snapshot response.');
    if (payload.success !== true || !isResearchSnapshot(payload.data)) {
        throw new ResearchSnapshotInputError(typeof payload.error === 'string' ? payload.error : 'Unable to load free-source data.');
    }
    const chart = validatedChart(payload.data.chart);
    let snapshot = chart === payload.data.chart ? payload.data : { ...payload.data, chart };
    if (snapshot.quarterly !== undefined) {
        const { quarterly, ...annual } = snapshot;
        const candidate: unknown = quarterly;
        if (!validQuarterly(candidate, snapshot)) {
            // Reject an orphaned cash comparison independently of the reported quarter.
            const { cashComparison, ...base } = isRecord(candidate) ? candidate : {};
            snapshot = cashComparison !== undefined && validQuarterly(base, snapshot)
                ? { ...annual, quarterly: base } : annual;
        }
    }
    if (snapshot.quarterlyTrend !== undefined) {
        const { quarterlyTrend, ...rest } = snapshot;
        if (!validQuarterlyTrend(quarterlyTrend, snapshot)) snapshot = rest;
    }
    if (!isValidClassification(snapshot.quote.classification)) {
        return { ...snapshot, quote: { ...snapshot.quote, classification: null } };
    }
    return snapshot;
};

export const parseResearchChartResponse = (payload: unknown): ResearchSnapshot['chart'] => {
    if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data) || !isResearchChart(payload.data.chart)) {
        throw new ResearchSnapshotInputError(isRecord(payload) && typeof payload.error === 'string' ? payload.error : 'Unable to load chart history.');
    }
    return validatedChart(payload.data.chart);
};

function validatedQuote(quote: ResearchSnapshot['quote'], fetchedAt: unknown) {
    const gap = quote.openingGap;
    if (gap === undefined) return quote;
    const observed = marketClockTime(quote.observedAt);
    const fetched = marketClockTime(fetchedAt);
    const day = 86_400_000;
    // Match Portfolio's four-UTC-day limit at retrieval. Older prices remain usable elsewhere.
    if (gap && researchPriceCurrency(quote.currency) && isReportingDate(gap.closeDate) && isReportingDate(gap.openDate)
        && gap.closeDate < gap.openDate && Date.parse(gap.openDate) - Date.parse(gap.closeDate) <= 7 * day
        && observed <= Math.min(fetched, Date.now()) && Math.floor(fetched / day) - Math.floor(observed / day) <= 4
        && new Date(observed).toISOString().startsWith(gap.openDate)
        && Number.isFinite(gap.open) && gap.open > 0 && Number.isFinite(gap.close) && gap.close > 0
        && Number.isFinite((gap.open - gap.close) / gap.close * 100)) return quote;
    return { ...quote, openingGap: undefined };
}

export const parseResearchQuoteResponse = (payload: unknown): ResearchSnapshot['quote'] => {
    if (!isRecord(payload) || !isRecord(payload.data) || !isResearchQuote(payload.data.quote)) {
        throw new ResearchSnapshotInputError(isRecord(payload) && typeof payload.error === 'string' ? payload.error : 'Unable to load live quote.');
    }
    return validatedQuote(payload.data.quote, payload.data.fetchedAt);
};

const isQuoteBatchResult = (value: unknown): value is ResearchQuoteBatchResult => {
    if (!isRecord(value) || typeof value.success !== 'boolean') return false;
    if (value.success) {
        return isRecord(value.data)
            && typeof value.data.symbol === 'string'
            && (value.data.market === 'US' || value.data.market === 'MY')
            && typeof value.data.providerSymbol === 'string'
            && typeof value.data.fetchedAt === 'string'
            && isResearchQuote(value.data.quote);
    }
    return typeof value.symbol === 'string'
        && (value.market === 'US' || value.market === 'MY')
        && typeof value.error === 'string';
};

export const parseResearchQuoteBatchResponse = (payload: unknown): readonly ResearchQuoteBatchResult[] => {
    if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data)
        || typeof payload.data.fetchedAt !== 'string'
        || !Array.isArray(payload.data.items)
        || payload.data.items.length > 50
        || !payload.data.items.every(isQuoteBatchResult)) {
        throw new ResearchSnapshotInputError(
            isRecord(payload) && typeof payload.error === 'string'
                ? payload.error
                : 'Unable to load live quotes.',
        );
    }
    return payload.data.items.map(item => {
        if (!item.success) return item;
        const quote = validatedQuote(item.data.quote, item.data.fetchedAt);
        return quote === item.data.quote ? item : { ...item, data: { ...item.data, quote } };
    });
};
