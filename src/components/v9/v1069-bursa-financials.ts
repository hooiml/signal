import { parseMarketReportDate } from '@/lib/market-observation-date';
import { alignedBalanceSheet } from '@/lib/research/balance-sheet';
import { annualAmountComparison, compactFinancialAmount, financialPercentage } from '@/lib/research/financial-display';
import { annualReportingDates } from '@/lib/research/metric-provenance';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import type { bursaSectors } from './bursa-sample';

type Sector = typeof bursaSectors[number]['name'];

// Bursa sector membership alone cannot establish that Yahoo classifies both as peers.
const classifications = {
    'Financial Services': { sector: 'Financial Services', industry: /^Banks - (Regional|Diversified)$/i },
    'Utilities': { sector: 'Utilities', industry: /^Utilities - (Regulated Electric|Independent Power Producers|Diversified)$/i },
    'Telecommunications & Media': { sector: 'Communication Services', industry: /^Telecom Services$/i },
};

function annual(snapshot: ResearchSnapshot) {
    const { fundamentals: f, fetchedAt } = snapshot;
    const [end, prior] = annualReportingDates(f).reverse();
    const row = f.history.find(item => item.reportingPeriod === end);
    if (!row || !parseMarketReportDate(end, fetchedAt) || end !== f.reportingPeriod
        || f.history.some(item => !parseMarketReportDate(item.reportingPeriod, fetchedAt))
        || f.source !== 'Yahoo Finance' || row.source !== f.source || row.currency !== 'MYR') return null;

    const change = annualAmountComparison(f, 'annualRevenue');
    const revenue = row.annualRevenue === f.annualRevenue && row.annualRevenue !== null && row.annualRevenue > 0;
    const growth = revenue && change?.percentage != null && change.previous.reportingPeriod === prior
        && row.comparisonPeriod === prior && row.comparisonRevenue === change.previous.annualRevenue
        && row.revenueGrowthPercent === f.revenueGrowthPercent
        && row.revenueGrowthPercent === Number(change.percentage.toFixed(1)) ? row.revenueGrowthPercent : null;
    return { f, row, end, prior, growth, revenue };
}

type Annual = NonNullable<ReturnType<typeof annual>>;

function debtToCash({ f, end, row }: Annual) {
    const balance = alignedBalanceSheet(f);
    if (!balance || balance.currency !== 'MYR' || balance.reportingPeriod !== end
        || balance.debt !== row.debt || balance.cash !== row.cash || balance.debt < 0 || balance.cash <= 0) return null;
    const ratio = balance.debt / balance.cash;
    return Number.isFinite(ratio) ? ratio : null;
}

// Called only after both selected issuers and equity classifications are confirmed.
export function bursaFinancials(sector: Sector, first: ResearchSnapshot, second: ResearchSnapshot) {
    const expected = classifications[sector];
    const pair = [first, second];
    const [a, b] = pair.map(annual);
    const dates = `Fiscal year ends · ${first.symbol} ${a?.end ?? 'unavailable'} / ${second.symbol} ${b?.end ?? 'unavailable'}`;
    const gap = (issue: string) => ({ issue, dates });
    const [industry, other] = pair.map(stock => stock.quote.classification?.industry?.trim());
    if (!industry || !other || pair.some(stock => stock.quote.classification?.sector?.trim() !== expected.sector)) {
        return gap('Both companies need a confirmed sector and industry.');
    }
    if (industry.toLowerCase() !== other.toLowerCase()) {
        return gap(`Industries differ. ${first.symbol} · ${industry} / ${second.symbol} · ${other}.`);
    }
    if (!expected.industry.test(industry)) return gap('This industry is unsupported for the selected pair.');
    if (!a || !b) return gap('Both companies need dated annual figures in MYR from Yahoo Finance.');
    if (a.end !== b.end) return gap('Fiscal year ends differ.');

    const rows: { label: string; values: string[] | null }[] = [];
    const add = (label: string, read: (item: Annual) => number | null, format: (n: number) => string) => {
        const left = read(a), right = read(b);
        rows.push({ label, values: left === null || right === null ? null : [format(left), format(right)] });
    };
    add('Revenue growth', item => a.prior === b.prior ? item.growth : null, financialPercentage);
    const banks = sector === 'Financial Services';
    if (banks) {
        add('Net income', ({ f, row }) => f.annualNetIncome === row.annualNetIncome
            && !f.annualCurrencyMismatches?.some(item => item.reportingPeriod === row.reportingPeriod && item.field === 'annualNetIncome')
            ? row.annualNetIncome : null, n => compactFinancialAmount(n, 'MYR'));
    } else {
        add('Operating margin', ({ f, row, revenue }) => revenue && f.operatingMarginPercent === row.operatingMarginPercent
            ? row.operatingMarginPercent : null, financialPercentage);
        add('Debt / cash', debtToCash, n => n.toFixed(2) + '×');
    }
    return { industry, banks, end: a.end, prior: rows[0].values ? a.prior : null, rows };
}
