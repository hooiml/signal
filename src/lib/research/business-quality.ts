import { parseMarketReportDate } from '../market-observation-date';
import { researchEvidenceCutoff } from './retrieval-time';
import type { ResearchChart, ResearchFundamentalPeriod as Period, ResearchSnapshot } from '../types/research-snapshot';
import { resolveSecBalanceSheet } from './balance-sheet';
import { coversSplitPeriod } from './chart-provenance';
import { isAnnualShareSpan } from './metric-provenance';

export function splitGap(chart: ResearchChart, currency: string, start: string, end: string) {
    const provenance = chart.provenance;
    const splits = provenance?.splits;
    if (!Array.isArray(splits?.dates) || provenance?.currency !== currency) return 'Split coverage unavailable';
    const split = splits.dates.find(date => parseMarketReportDate(date) && date >= start && date <= end);
    if (split) return `Split reported ${split}`;
    return coversSplitPeriod(splits.dates, splits.coverage, start, end) ? null : 'Split coverage incomplete';
}

function annualBalance(row: Period, fetchedAt: string) {
    if (row.source === 'Yahoo Finance') return {
        cash: row.cash, debt: row.debt, debtBasis: 'total debt' as const,
        cashFiling: null, debtFiling: null, aligned: true,
    };
    const sheet = row.balanceSheet;
    const resolved = sheet && resolveSecBalanceSheet(sheet);
    const debt = resolved?.debt;
    const cash = sheet?.cash;
    const valid = (fact: typeof debt, value: number | null) => fact && fact.value === value
        && fact.currency === row.currency && fact.reportingPeriod === row.reportingPeriod
        && fact.filed >= row.reportingPeriod && parseMarketReportDate(fact.filed, fetchedAt)
        && fact.accession && /^\d{10}-\d{2}-\d{6}$/.test(fact.accession);
    const debtFact = valid(debt, row.debt) ? debt : null;
    const cashFact = valid(cash, row.cash) && cash?.concept === 'CashAndCashEquivalentsAtCarryingValue' ? cash : null;
    const concept = debtFact === sheet?.reportedDebt ? sheet?.reportedDebt?.concept : sheet?.currentDebt?.concept;
    return {
        debt: debtFact?.value ?? null, cash: cashFact?.value ?? null,
        debtBasis: concept?.includes('FinanceLease') ? 'long-term debt with leases' as const : 'long-term debt' as const,
        debtFiling: debtFact?.accession ?? null, cashFiling: cashFact?.accession ?? null,
        aligned: resolved?.evidence.netCashGap === null,
    };
}

function sharePair(row: Period, previous: Period | undefined, fetchedAt: string) {
    if (!previous || !row.shareBasis || row.shareBasis !== previous.shareBasis || row.comparableAnnual === false
        || (row.source === 'Yahoo Finance' && row.shareBasis !== 'diluted average')
        || !row.shares || !previous.shares || row.shares < 0 || previous.shares < 0
        || row.shareChangePercent === null || (row.comparisonPeriod !== undefined && row.comparisonPeriod !== previous.reportingPeriod)
        || (row.comparisonShares !== undefined && row.comparisonShares !== previous.shares)) return null;
    if (row.source === 'SEC EDGAR' && ![row, previous].every(item => item.secShare
        && item.secShare.basis === item.shareBasis && item.secShare.reportingDate === item.reportingPeriod
        && parseMarketReportDate(item.secShare.filedDate, fetchedAt))) return null;
    const change = (row.shares - previous.shares) / previous.shares * 100;
    if (!Number.isFinite(change) || Math.abs(row.shareChangePercent - change) > 0.050001) return null;
    return { basis: row.shareBasis, previous: previous.reportingPeriod, change: Number(change.toFixed(1)),
        filing: row.secShare?.accession ?? null, previousFiling: previous.secShare?.accession ?? null };
}

// Anchor on the declared latest annual row. Never bridge a missing year or fall back to
// current balance-sheet amounts, which can be from a different (quarterly) filing.
export function businessQuality(snapshot: ResearchSnapshot, now: number) {
    const { fundamentals: f } = snapshot;
    const fetchedAt = researchEvidenceCutoff(snapshot.fetchedAt, now);
    if (!fetchedAt) return { rows: [], interrupted: f.history.length > 0 };
    const history = [...f.history].sort((a, b) => b.reportingPeriod.localeCompare(a.reportingPeriod));
    const periods: Period[] = [];
    for (const row of history.slice(0, 5)) {
        const newer = periods.at(-1);
        if (!parseMarketReportDate(row.reportingPeriod, fetchedAt)
            || row.source !== f.source || row.source !== (snapshot.market === 'MY' ? 'Yahoo Finance' : 'SEC EDGAR')
            || row.currency !== (snapshot.market === 'MY' ? 'MYR' : 'USD')
            || history.filter(item => item.reportingPeriod === row.reportingPeriod).length !== 1
            || (newer ? !isAnnualShareSpan(row.reportingPeriod, newer.reportingPeriod) : row.reportingPeriod !== f.reportingPeriod)) break;
        periods.push(row);
    }
    const rows = periods.map((row, i) => {
        const balance = annualBalance(row, fetchedAt);
        const netDebt = balance.aligned && balance.debt !== null && balance.cash !== null
            ? balance.debt - balance.cash : null;
        const inputs = row.cashFlowInputs;
        const flow = row.source === 'Yahoo Finance' || (inputs && inputs.operatingStart === inputs.capitalStart
            && inputs.capitalExpenditure >= 0
            && isAnnualShareSpan(inputs.operatingStart, row.reportingPeriod)
            && inputs.operatingCashFlow - inputs.capitalExpenditure === row.freeCashFlow) ? row.freeCashFlow : null;
        const income = row.source === 'Yahoo Finance' || (row.netIncomePeriodStart
            && isAnnualShareSpan(row.netIncomePeriodStart, row.reportingPeriod)) ? row.annualNetIncome : null;
        return { row, flow, income, balance, netDebt, shares: sharePair(row, periods[i + 1], fetchedAt) };
    });
    return { rows, interrupted: periods.length < Math.min(history.length, 5) };
}
