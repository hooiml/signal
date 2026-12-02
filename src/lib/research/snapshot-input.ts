import { researchBenchmarkReturnBases, researchBenchmarkStatuses, type ResearchSnapshot } from '../types/research-snapshot';
import type { ResearchQuoteBatchResult } from '../types/research-quote';
import { isAnnualFactDuration } from './metric-provenance';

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

const isMetricProvenance = (value: unknown) => isRecord(value)
    && ['debt', 'cash', 'shares', 'shareChange'].every(key => {
        const metric = value[key];
        return isRecord(metric) && Array.isArray(metric.reportingPeriods) && metric.reportingPeriods.length <= 2
            && metric.reportingPeriods.every(isReportingDate)
            && new Set(metric.reportingPeriods).size === metric.reportingPeriods.length
            && (metric.currency === null || (typeof metric.currency === 'string' && /^[A-Za-z]{3}$/.test(metric.currency)));
    });

const isResearchQuote = (value: unknown): value is ResearchSnapshot['quote'] => {
    if (!isRecord(value)) return false;
    const classification = value.classification;
    const validClassification = classification === undefined || classification === null || (isRecord(classification)
        && classification.source === 'Yahoo Finance'
        && (classification.instrumentType === 'EQUITY' || classification.instrumentType === 'ETF')
        && isNullableString(classification.sector) && isNullableString(classification.industry)
        && typeof classification.retrievedAt === 'string' && Number.isFinite(Date.parse(classification.retrievedAt)));
    return validClassification && (value.instrumentType === undefined || isNullableString(value.instrumentType))
        && (value.observedAt === undefined || value.observedAt === null || (typeof value.observedAt === 'string' && Number.isFinite(Date.parse(value.observedAt))))
        && isNullableString(value.name)
        && isNullableString(value.currency)
        && hasNullableNumbers(value, ['price', 'dailyChangePercent'])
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

const isFundamentalPeriod = (value: unknown): value is ResearchSnapshot['fundamentals']['history'][number] =>
    isRecord(value)
    && typeof value.reportingPeriod === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value.reportingPeriod)
    && (value.comparisonPeriod === undefined || value.comparisonPeriod === null || (typeof value.comparisonPeriod === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.comparisonPeriod)))
    && (value.comparableAnnual === undefined || typeof value.comparableAnnual === 'boolean')
    && (value.shareBasis === undefined || value.shareBasis === 'diluted average' || value.shareBasis === 'outstanding')
    && (value.sourceUrl === undefined || isNullableString(value.sourceUrl))
    && ['comparisonRevenue', 'comparisonShares'].every(key => value[key] === undefined || isNullableNumber(value[key]))
    && typeof value.currency === 'string'
    && value.currency.length >= 3
    && value.currency.length <= 8
    && (value.source === 'SEC EDGAR' || value.source === 'Yahoo Finance')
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

const isResearchSnapshot = (value: unknown): value is ResearchSnapshot => {
    if (!isRecord(value) || !isRecord(value.benchmark) || !isRecord(value.quote) || !isRecord(value.fundamentals)
        || !isRecord(value.valuation) || !isRecord(value.technicals) || !isRecord(value.chart)) return false;
    const benchmark = value.benchmark;
    const annualSource = value.fundamentals.source;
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
            || (typeof value.valuation.shareCount === 'number' && Number.isSafeInteger(value.valuation.shareCount) && value.valuation.shareCount > 0))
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
        && isNullableString(value.fundamentals.reportingPeriod)
        && (value.fundamentals.source === null || value.fundamentals.source === 'SEC EDGAR' || value.fundamentals.source === 'Yahoo Finance')
        && Array.isArray(value.fundamentals.history)
        && value.fundamentals.history.length <= 5
        && value.fundamentals.history.every(isFundamentalPeriod)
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
    return payload.data;
};

export const parseResearchChartResponse = (payload: unknown): ResearchSnapshot['chart'] => {
    if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data) || !isResearchChart(payload.data.chart)) {
        throw new ResearchSnapshotInputError(isRecord(payload) && typeof payload.error === 'string' ? payload.error : 'Unable to load chart history.');
    }
    return payload.data.chart;
};

export const parseResearchQuoteResponse = (payload: unknown): ResearchSnapshot['quote'] => {
    if (!isRecord(payload) || !isRecord(payload.data) || !isResearchQuote(payload.data.quote)) {
        throw new ResearchSnapshotInputError(isRecord(payload) && typeof payload.error === 'string' ? payload.error : 'Unable to load live quote.');
    }
    return payload.data.quote;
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
    return payload.data.items;
};
