import { parseMarketReportDate } from '../market-observation-date';
import type { HistoricalValuationObservation, HistoricalValuationReport } from '../types/historical-valuation';
import { historicalValuationLimits, HISTORICAL_VALUATION_PRICE_CONVENTION } from './historical-valuation';
import { isAnnualShareSpan } from './metric-provenance';
import { researchEvidenceCutoff } from './retrieval-time';

export type ValuationMetricKey = 'priceEarnings' | 'priceSales' | 'freeCashFlowYield';
export type ValuationWindow = 'all' | 3 | 5;

function alignedMultiple(row: HistoricalValuationObservation, key: ValuationMetricKey, cutoff: string) {
    const { reportedDilutedShares: shares, splitAdjustmentFactor: factor, splitAdjustedShares: adjusted,
        marketCapitalization: cap, priceDate, price, fiscalPeriodStart: start, fiscalPeriodEnd: end, filedAt } = row;
    if (row.isAmendment || row.restatementStatus !== 'original' || row.priceCurrency !== 'USD'
        || row.priceConvention !== HISTORICAL_VALUATION_PRICE_CONVENTION
        || ![start, end, filedAt, priceDate].every(date => parseMarketReportDate(date, cutoff))
        || !isAnnualShareSpan(start, end) || filedAt <= end || !priceDate || priceDate <= filedAt
        || Date.parse(priceDate) - Date.parse(filedAt) > historicalValuationLimits.maxPriceGapDays * 86_400_000
        || !shares || shares < 0 || !factor || factor < 0 || !adjusted || adjusted < 0 || !price || price < 0 || !cap || cap < 0
        || row[key].unavailableReason !== null || row[key].value === null || !Number.isFinite(row[key].value)) return null;
    // The report rounds the factor, adjusted shares and close independently to two decimals.
    if (Math.abs(adjusted - shares * factor) > .005 * (shares + 1)
        || Math.abs(cap - adjusted * price) > .005 * (adjusted + price + 1)) return null;
    const hasFact = (label: string, value: number | null, unit = 'USD') => row.facts.some(fact =>
        fact.label === label && fact.value === value && fact.unit === unit && fact.accession === row.accession
        && fact.filedAt === filedAt && fact.fiscalStart === start && fact.fiscalEnd === end);
    if (!hasFact('Diluted weighted-average shares', shares, 'shares')) return null;
    const value = row[key].value;
    if (key === 'freeCashFlowYield') {
        if (row.operatingCashFlow == null || row.capitalExpenditure == null
            || !hasFact('Operating cash flow', row.operatingCashFlow) || !hasFact('Capital expenditure', row.capitalExpenditure)
            || row.freeCashFlow !== row.operatingCashFlow - row.capitalExpenditure
            || Math.abs(value * cap - row.freeCashFlow * 100) > .005 * (cap + Math.abs(value) + 1)) return null;
    } else {
        const earnings = key === 'priceEarnings';
        const amount = earnings ? row.annualNetIncome : row.annualRevenue;
        if (amount == null || amount <= 0 || !hasFact(earnings ? 'Net income' : 'Revenue', amount)
            || Math.abs(value * amount - cap) > .005 * (amount + 1)) return null;
    }
    return value;
}

// One original filing per fiscal year. Amendments remain in the complete evidence table.
export function historicalValuationBand(report: HistoricalValuationReport, filings: readonly HistoricalValuationObservation[],
    key: ValuationMetricKey, now: number) {
    const cutoff = researchEvidenceCutoff(report.generatedAt, now);
    if (!cutoff || report.market !== 'US' || report.priceConvention !== HISTORICAL_VALUATION_PRICE_CONVENTION
        || report.capabilities.periodCorrectFundamentals.status === 'unavailable'
        || report.capabilities.historicalPrices.status === 'unavailable') return null;
    const originals = filings.filter(row => row.form === '10-K').sort((a, b) => b.fiscalPeriodEnd.localeCompare(a.fiscalPeriodEnd));
    const values: number[] = [];
    for (const [index, row] of originals.entries()) {
        const newer = originals[index - 1];
        const value = alignedMultiple(row, key, cutoff);
        if (value === null || originals.some(other => other !== row
            && (other.fiscalPeriodEnd === row.fiscalPeriodEnd || other.accession === row.accession))
            || (newer && (!isAnnualShareSpan(row.fiscalPeriodEnd, newer.fiscalPeriodEnd)
                || Date.parse(newer.fiscalPeriodStart) - Date.parse(row.fiscalPeriodEnd) !== 86_400_000
                || row.filedAt >= newer.filedAt))) break;
        values.push(value);
    }
    if (values.length < 3) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const low = sorted[0], high = sorted[sorted.length - 1];
    const middle = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    const position = (value: number) => high === low ? 50 : (value - low) / (high - low) * 100;
    return { low, high, median, latest: values[0], count: values.length, first: originals[values.length - 1],
        last: originals[0], medianPosition: position(median), latestPosition: position(values[0]) };
}

export function historicalValuationWindow(report: HistoricalValuationReport, metric: ValuationMetricKey, years: ValuationWindow) {
    const end = new Date(report.generatedAt).toISOString().slice(0, 10);
    let start: string | null = null;
    if (years !== 'all') {
        const cutoff = new Date(end);
        const month = cutoff.getUTCMonth();
        cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
        // February 29 rolls into March in a non-leap cutoff year.
        if (cutoff.getUTCMonth() !== month) cutoff.setUTCDate(0);
        start = cutoff.toISOString().slice(0, 10);
    }

    const filings = report.observations.filter(obs => obs.filedAt <= end && (start === null || obs.filedAt >= start))
        .sort((a, b) => b.filedAt.localeCompare(a.filedAt) || b.id.localeCompare(a.id));
    const chronological = [...filings].reverse().flatMap(observation => {
        const value = observation[metric].value;
        return value === null || !Number.isFinite(value) ? [] : [{ observation, value }];
    });
    const sorted = chronological.map(item => item.value).sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const stats = sorted.length ? {
        low: sorted[0],
        median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
        high: sorted[sorted.length - 1],
        maxMag: Math.max(1, ...sorted.map(value => Math.abs(value))),
    } : null;
    return { start, end, filings, chronological, stats };
}
