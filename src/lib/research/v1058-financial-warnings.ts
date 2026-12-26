import type { ResearchFundamentalPeriod, ResearchSnapshot } from '../types/research-snapshot';
import { businessQuality } from './business-quality';
import { toYahooSymbol } from './listing-identity';
import { financialQuality } from './v10-financial-quality';

function annualSource(row: ResearchFundamentalPeriod, snapshot: ResearchSnapshot) {
    if (row.source === 'Yahoo Finance') {
        const ticker = encodeURIComponent(toYahooSymbol(snapshot.symbol, snapshot.market));
        return { label: 'Yahoo Finance financials', href: `https://finance.yahoo.com/quote/${ticker}/financials/` };
    }
    const href = row.sourceUrl;
    if (href && /^https:\/\/(?:data\.sec\.gov\/api\/xbrl\/companyfacts\/CIK\d+\.json|(?:www\.)?sec\.gov\/Archives\/edgar\/data\/[\w./-]+)$/i.test(href))
        return { label: 'SEC EDGAR source', href };
    return { label: 'SEC EDGAR search', href: `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(snapshot.symbol)}` };
}

type Quality = Extract<ReturnType<typeof financialQuality>, { issue: null }>;
type Annual = ReturnType<typeof businessQuality>['rows'][number];

function earningsAndCash({ row, income, flow }: Annual, previous: Annual | undefined, latest: boolean, snapshot: ResearchSnapshot) {
    if (income == null || flow == null || !Number.isFinite(income) || !Number.isFinite(flow)) return null;
    if (latest && (income !== snapshot.fundamentals.annualNetIncome || flow !== snapshot.fundamentals.freeCashFlow)) return null;
    if (row.source === 'SEC EDGAR') {
        const start = row.netIncomePeriodStart;
        if (!start || start !== row.cashFlowInputs?.operatingStart || row.cashFlowInputs.capitalExpenditure < 0
            || (previous && Date.parse(start) - Date.parse(previous.row.reportingPeriod) !== 86_400_000)) return null;
    }
    return { income, flow };
}

function timeline(snapshot: ResearchSnapshot, now: number, report: Quality, draft: string) {
    const rows = businessQuality(snapshot, now).rows.slice(0, report.years.length + 1);
    // V10.44 validates the entire ordered template. Echo balances for evidence only.
    const lines = report.error ? [] : draft.split(/\r?\n/);
    const balances = (field: string) => lines.filter(line => line.startsWith(field + '='))
        .map(line => line.slice(field.length + 1).trim());
    const receivables = balances('receivables'), inventory = balances('inventory');
    const figures = rows.map((item, i) => ({
        date: item.row.reportingPeriod, source: annualSource(item.row, snapshot),
        sales: item.row.annualRevenue, Receivables: receivables[i], Inventory: inventory[i],
        reference: report.references.find(ref => ref.startsWith(item.row.reportingPeriod + ' · ')),
        cash: earningsAndCash(item, rows[i + 1], i === 0, snapshot),
    }));
    const comparisons = report.years.map((year, i) => {
        const before = figures[i + 1], after = figures[i];
        const metric = (label: string) => year.metrics.find(item => item.label === label)?.value;
        const balance = (name: 'Receivables' | 'Inventory') => {
            const growth = metric(name + ' growth'), spread = metric(name + ' vs sales'), sales = metric('Sales growth');
            if (growth == null || spread == null || sales == null || !before[name] || !after[name]) return null;
            return { flagged: growth > 0 && spread > 0, growth, sales, spread };
        };
        return {
            before, after,
            Receivables: balance('Receivables'), Inventory: balance('Inventory'),
            Profit: before.cash && after.cash ? {
                flagged: after.cash.income > before.cash.income && after.cash.flow < before.cash.flow,
            } : null,
        };
    }).reverse();

    const checks = ['Receivables', 'Inventory', 'Profit'] as const;
    const runs = checks.flatMap(check => {
        const groups: (typeof comparisons)[] = [];
        let current: typeof comparisons = [];
        for (const pair of comparisons) {
            if (!pair[check]?.flagged) {
                current = [];
                continue;
            }
            if (!current.length) groups.push(current);
            current.push(pair);
        }
        return groups.map(pairs => ({ check, pairs, first: pairs[0].after.date, last: pairs[pairs.length - 1].after.date }));
    }).sort((a, b) => b.last.localeCompare(a.last));
    const coverage = checks.map(check => ({ check, count: comparisons.filter(pair => pair[check]).length }));
    return { runs, coverage, total: comparisons.length, currency: rows[0].row.currency,
        start: figures[figures.length - 1].date, end: figures[0].date };
}

export type WarningTimeline = ReturnType<typeof timeline>;

export function financialQualityWithWarnings(snapshot: ResearchSnapshot, now: number, draft: string, open: boolean) {
    const report = financialQuality(snapshot, now, draft);
    if (report.issue !== null) return report;
    return { ...report, timeline: open ? timeline(snapshot, now, report, draft) : null };
}
