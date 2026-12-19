import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import { secShareLabel, type ResearchSnapshot } from '../types/research-snapshot';
import { businessQuality, splitGap } from './business-quality';
import { verifiedResearchInstrument } from './instrument-classification';
import { isAnnualShareSpan } from './metric-provenance';
import { calculateValuation } from './valuation';

function valuationEvidence(snapshot: ResearchSnapshot, currency: string, period: string, income: number | null) {
    const { quote, valuation: v, chart, fetchedAt } = snapshot;
    const observedAt = quote.observedAt;
    const basis = v.shareBasis;
    const shareDate = v.shareDate;
    if (!income || income <= 0 || !observedAt || !(marketClockTime(observedAt) <= marketClockTime(fetchedAt))
        || !shareDate || !parseMarketReportDate(shareDate, observedAt) || quote.currency !== currency
        || !v.shareCount || v.reportingPeriod !== period || period > observedAt.slice(0, 10)
        || splitGap(chart, currency, shareDate, observedAt.slice(0, 10))) return null;
    if (snapshot.fundamentals.source === 'SEC EDGAR') {
        if (v.secShare?.basis !== 'outstanding' || basis !== secShareLabel(v.secShare)
            || v.shareSource !== 'SEC EDGAR' || v.source !== 'Yahoo Finance + SEC EDGAR' || v.secShare.reportingDate !== shareDate
            || !parseMarketReportDate(v.secShare.filedDate, observedAt)) return null;
    } else if (v.shareSource !== 'Yahoo Finance' || v.source !== 'Yahoo Finance'
        || basis !== 'Yahoo dated ordinary shares') return null;
    const pe = calculateValuation({ price: quote.price, shares: v.shareCount, annualNetIncome: income,
        annualRevenue: null, freeCashFlow: null, netCash: null }).priceEarnings;
    return pe && pe === v.priceEarnings ? { pe, basis, shareDate, observedAt, filing: v.secShare?.accession ?? null } : null;
}

// A bounded, versioned projection of the displayed snapshot. Only an explicit
// review save carries this into history. Never reconstruct it for older records.
export function freezeReviewFinancials(snapshot: ResearchSnapshot, now: number) {
    if (verifiedResearchInstrument(snapshot.quote, now) !== 'EQUITY') return undefined;
    const latest = businessQuality(snapshot, now).rows[0];
    if (!latest) return undefined;
    const { row, flow, income, balance, shares } = latest;
    const { source, currency, reportingPeriod: period } = row;
    return {
        version: 1 as const, symbol: snapshot.symbol, market: snapshot.market, retrieved: snapshot.fetchedAt,
        period, source, currency, flow, income,
        flowStart: flow !== null ? row.cashFlowInputs?.operatingStart ?? null : null,
        incomeStart: income !== null ? row.netIncomePeriodStart ?? null : null,
        cash: balance.cash, debt: balance.debt, debtBasis: balance.debtBasis,
        cashFiling: balance.cashFiling, debtFiling: balance.debtFiling,
        shares: shares && snapshot.chart.provenance?.splits.dates.some(date => date >= shares.previous && date <= period)
            ? null : shares,
        valuation: valuationEvidence(snapshot, currency, period, income),
    };
}

export type ReviewFinancials = NonNullable<ReturnType<typeof freezeReviewFinancials>>;

const object = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
const amount = (value: unknown) => value === null || Number.isFinite(value);
const clock = (value: unknown): value is string =>
    typeof value === 'string' && value.length <= 40 && Number.isFinite(marketClockTime(value));
const filing = (value: unknown) => typeof value === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(value);

export function validReviewFinancials(value: unknown): value is ReviewFinancials {
    if (!object(value) || value.version !== 1 || Object.keys(value).length !== 18
        || typeof value.symbol !== 'string' || !/^[A-Z0-9.-]{1,20}$/.test(value.symbol)
        || (value.market !== 'US' && value.market !== 'MY') || !clock(value.retrieved)
        || typeof value.period !== 'string' || !parseMarketReportDate(value.period, value.retrieved)
        || ![value.flow, value.income, value.cash, value.debt].every(amount)) return false;
    const { shares, valuation, period, retrieved } = value;
    const sec = value.source === 'SEC EDGAR';
    if (sec) {
        if (value.market !== 'US' || value.currency !== 'USD'
            || (value.debtBasis !== 'long-term debt' && value.debtBasis !== 'long-term debt with leases')
            || (value.cash === null ? value.cashFiling !== null : !filing(value.cashFiling))
            || (value.debt === null ? value.debtFiling !== null : !filing(value.debtFiling))) return false;
        for (const [metric, start] of [[value.flow, value.flowStart], [value.income, value.incomeStart]]) {
            if (metric === null ? start !== null : typeof start !== 'string' || !parseMarketReportDate(start)
                || !isAnnualShareSpan(start, period)) return false;
        }
    } else if (value.source !== 'Yahoo Finance' || value.market !== 'MY' || value.currency !== 'MYR'
        || value.debtBasis !== 'total debt' || value.cashFiling !== null || value.debtFiling !== null
        || value.flowStart !== null || value.incomeStart !== null) return false;
    if (shares !== null && (!object(shares) || Object.keys(shares).length !== 5
        || (sec ? !filing(shares.filing) || !filing(shares.previousFiling) : shares.filing !== null || shares.previousFiling !== null)
        || (shares.basis !== 'diluted average' && !(sec && shares.basis === 'outstanding'))
        || typeof shares.previous !== 'string' || !parseMarketReportDate(shares.previous)
        || !isAnnualShareSpan(shares.previous, period) || !Number.isFinite(shares.change))) return false;
    return valuation === null || (object(valuation) && Object.keys(valuation).length === 5
        && typeof value.income === 'number' && value.income > 0
        && typeof valuation.pe === 'number' && Number.isFinite(valuation.pe) && valuation.pe > 0
        && (sec ? (valuation.basis === 'SEC outstanding shares' || (valuation.basis === 'SEC Class A + B outstanding shares'
            && (value.symbol === 'MA' || value.symbol === 'UPS'))) && filing(valuation.filing)
            : valuation.basis === 'Yahoo dated ordinary shares' && valuation.filing === null)
        && clock(valuation.observedAt) && marketClockTime(valuation.observedAt) <= marketClockTime(retrieved)
        && period <= valuation.observedAt.slice(0, 10) && !!parseMarketReportDate(valuation.shareDate, valuation.observedAt));
}
