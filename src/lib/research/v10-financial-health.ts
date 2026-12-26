import type { ResearchSnapshot } from '../types/research-snapshot';
import { businessQuality, splitGap } from './business-quality';
import { annualMarginComparison } from './financial-display';
import { annualReportingDates, isAnnualShareSpan } from './metric-provenance';

type Annual = ReturnType<typeof businessQuality>['rows'][number];
type Unit = 'money' | 'percent' | 'shares';

function comparison(label: string, unit: Unit, before: number | null, after: number | null, issue: string | null = null) {
    if (issue || before == null || after == null || !Number.isFinite(after - before)) {
        return { label, issue: issue ?? 'Missing annual figures' } as const;
    }
    const change = unit === 'shares' ? (after - before) / before * 100 : after - before;
    if (!Number.isFinite(change)) return { label, issue: 'Change unavailable' } as const;
    return { label, unit, before, after, change, issue: null } as const;
}

function conversion({ row, income, flow }: Annual) {
    if (income == null || income <= 0 || flow == null
        || (row.source === 'SEC EDGAR' && row.netIncomePeriodStart !== row.cashFlowInputs?.operatingStart)) return null;
    return flow / income * 100;
}

export function annualShareChange(snapshot: ResearchSnapshot, latest: Annual, previous: Annual) {
    const { row, shares } = latest;
    const prior = previous.row;
    const start = prior.reportingPeriod, end = row.reportingPeriod;
    const filing = row.secShare, priorFiling = prior.secShare;
    // Separate filings may report the weighted averages on different sides of a split.
    const splitEnd = row.source === 'SEC EDGAR' && filing && priorFiling && filing.accession !== priorFiling.accession
        ? (filing.filedDate > priorFiling.filedDate ? filing.filedDate : priorFiling.filedDate) : end;
    const issue = !shares || !Number.isFinite(row.shareChangePercent)
        || (row.source === 'SEC EDGAR' && [prior, row].some(item => {
            const from = item.secShare?.periodStart;
            return !item.secShare || item.secShare.filedDate < item.reportingPeriod
                || (shares.basis === 'diluted average' && (!from || !isAnnualShareSpan(from, item.reportingPeriod)
                    || (item === row && Date.parse(from) - Date.parse(start) !== 86_400_000)));
        })) ? 'Comparable share counts unavailable' : splitGap(snapshot.chart, row.currency, start, splitEnd);
    return comparison('Share count', 'shares', prior.shares, row.shares, issue);
}

export function financialHealth(snapshot: ResearchSnapshot, now: number) {
    const f = snapshot.fundamentals;
    if (!f.history?.length) return null;
    const [latest, previous] = businessQuality(snapshot, now).rows;
    const [end, start] = annualReportingDates(f).reverse();
    // The two displayed dates include currency-only observations. Never skip one to find a pair.
    if (!latest || !previous || latest.row.reportingPeriod !== end || previous.row.reportingPeriod !== start
        || latest.row.comparableAnnual === false
        || (latest.row.comparisonPeriod !== undefined && latest.row.comparisonPeriod !== start)) return null;

    const { row, shares } = latest;
    const prior = previous.row;
    const debt = comparison('Debt', 'money', previous.balance.debt, latest.balance.debt,
        previous.balance.debt == null || latest.balance.debt == null
            || previous.balance.debt < 0 || latest.balance.debt < 0 ? 'Annual debt unavailable'
            : previous.balance.debtBasis !== latest.balance.debtBasis ? 'Debt definition changed' : null);
    const incomeIssue = latest.income == null || previous.income == null || latest.income !== f.annualNetIncome
        || (row.source === 'SEC EDGAR' && (!row.netIncomePeriodStart
            || Date.parse(row.netIncomePeriodStart) - Date.parse(start) !== 86_400_000))
        ? 'Comparable annual earnings unavailable' : null;
    const income = comparison('Net income', 'money', previous.income, latest.income, incomeIssue);
    const before = conversion(previous), after = conversion(latest);
    const cash = comparison('Cash conversion', 'percent', before, after,
        incomeIssue || latest.flow !== f.freeCashFlow || before == null || after == null
            ? 'Needs matching free cash flow and positive earnings in both years' : null);
    function margin(label: string, field: 'grossMarginPercent' | 'operatingMarginPercent') {
        const valid = (row.source !== 'SEC EDGAR' || ([row, prior].every(item =>
            item.netIncomePeriodStart && isAnnualShareSpan(item.netIncomePeriodStart, item.reportingPeriod))
            && !!row.netIncomePeriodStart && Date.parse(row.netIncomePeriodStart) - Date.parse(start) === 86_400_000))
            && row.annualRevenue === f.annualRevenue
            && (row.comparisonRevenue === undefined || row.comparisonRevenue === prior.annualRevenue)
            && [prior, row].every(item =>
                item.annualRevenue != null && Number.isFinite(item.annualRevenue) && item.annualRevenue > 0)
            && annualMarginComparison(f, field);
        return comparison(label, 'percent', prior[field], row[field], valid ? null : 'Needs comparable margins and positive revenue');
    }
    const shareChange = annualShareChange(snapshot, latest, previous);
    return {
        start, end, currency: row.currency, source: row.source,
        debtBasis: debt.issue === null ? latest.balance.debtBasis : null,
        shareBasis: shareChange.issue ? null : shares?.basis,
        debtUpIncomeDown: debt.issue === null && income.issue === null && debt.change > 0 && income.change < 0,
        metrics: [debt, income, cash, margin('Gross margin', 'grossMarginPercent'),
            margin('Operating margin', 'operatingMarginPercent'),
            shareChange],
    };
}
