import { parseMarketReportDate } from '@/lib/market-observation-date';
import { alignedBalanceSheet } from '@/lib/research/balance-sheet';
import { annualAmountComparison, compactFinancialAmount, financialPercentage } from '@/lib/research/financial-display';
import { annualReportingDates } from '@/lib/research/metric-provenance';
import type { ResearchFundamentalPeriod, ResearchSnapshot } from '@/lib/types/research-snapshot';
import type { bursaSectors } from './bursa-sample';

type Sector = typeof bursaSectors[number]['name'];

// Bursa sector membership alone cannot establish that Yahoo classifies both as peers.
const classifications = {
    'Financial Services': { sector: 'Financial Services', industry: /^Banks - (Regional|Diversified)$/i },
    'Utilities': { sector: 'Utilities', industry: /^Utilities - (Regulated Electric|Independent Power Producers|Diversified)$/i },
    'Telecommunications & Media': { sector: 'Communication Services', industry: /^Telecom Services$/i },
};

function annualPeriod(f: ResearchSnapshot['fundamentals'], row: ResearchFundamentalPeriod, prior: string | undefined) {
    const end = row.reportingPeriod;
    const latest = end === f.reportingPeriod;
    // Only the latest row has separate summary values and balance provenance.
    const current = latest ? f : row;
    const change = annualAmountComparison(latest ? f : { ...f, reportingPeriod: end, annualRevenue: row.annualRevenue }, 'annualRevenue');
    const revenue = row.annualRevenue === current.annualRevenue && row.annualRevenue !== null && row.annualRevenue > 0;
    const growth = revenue && change?.percentage != null && change.previous.reportingPeriod === prior
        && row.comparisonPeriod === prior && row.comparisonRevenue === change.previous.annualRevenue
        && row.revenueGrowthPercent === current.revenueGrowthPercent
        && row.revenueGrowthPercent === Number(change.percentage.toFixed(1)) ? row.revenueGrowthPercent : null;
    return { f, current, row, end, prior, growth, revenue, latest };
}

type Annual = ReturnType<typeof annualPeriod>;

function annual(snapshot: ResearchSnapshot) {
    const { fundamentals: f, fetchedAt } = snapshot;
    const dates = annualReportingDates(f).reverse();
    const end = dates[0];
    if (!end || end !== f.reportingPeriod || f.source !== 'Yahoo Finance'
        || f.history.some(item => !parseMarketReportDate(item.reportingPeriod, fetchedAt))) return null;
    const periods = new Map<string, Annual>();
    dates.forEach((date, index) => {
        const row = f.history.find(item => item.reportingPeriod === date);
        if (row?.source === f.source && row.currency === 'MYR') {
            periods.set(date, annualPeriod(f, row, dates[index + 1]));
        }
    });
    return periods.has(end) ? { end, periods } : null;
}

function debtToCash({ f, end, row, latest }: Annual) {
    if (row.debt === null || row.cash === null || row.debt < 0 || row.cash <= 0) return null;
    if (latest) {
        const balance = alignedBalanceSheet(f);
        if (!balance || balance.currency !== 'MYR' || balance.reportingPeriod !== end
            || balance.debt !== row.debt || balance.cash !== row.cash) return null;
    }
    const ratio = row.debt / row.cash;
    return Number.isFinite(ratio) ? ratio : null;
}

function comparePeriod(a: Annual, b: Annual, banks: boolean) {
    const rows: { label: string; values: string[] | null }[] = [];
    const add = (label: string, read: (item: Annual) => number | null, format: (n: number) => string) => {
        const left = read(a), right = read(b);
        rows.push({ label, values: left === null || right === null ? null : [format(left), format(right)] });
    };
    add('Revenue growth', item => a.prior === b.prior ? item.growth : null, financialPercentage);
    if (banks) {
        add('Net income', ({ f, current, row }) => current.annualNetIncome === row.annualNetIncome
            && !f.annualCurrencyMismatches?.some(item => item.reportingPeriod === row.reportingPeriod && item.field === 'annualNetIncome')
            ? row.annualNetIncome : null, n => compactFinancialAmount(n, 'MYR'));
    } else {
        add('Operating margin', ({ current, row, revenue }) => revenue && current.operatingMarginPercent === row.operatingMarginPercent
            ? row.operatingMarginPercent : null, financialPercentage);
        add('Debt / cash', debtToCash, n => n.toFixed(2) + '×');
    }
    return { end: a.end, prior: rows[0].values ? a.prior : null, rows };
}

// Called only after both selected issuers and equity classifications are confirmed.
export function bursaFinancials(sector: Sector, first: ResearchSnapshot, second: ResearchSnapshot) {
    const expected = classifications[sector];
    const pair = [first, second];
    const [a, b] = pair.map(annual);
    const dates = `Fiscal year ends · ${first.symbol} ${a?.end ?? 'unavailable'} / ${second.symbol} ${b?.end ?? 'unavailable'}`;
    const gap = (issue: string) => ({ issue, dates });
    const [industry, other] = pair.map(stock => stock.quote.classification?.industry?.trim()
        .replace(/\s*[-–—]\s*/g, ' - ').replace(/\s+/g, ' '));
    if (!industry || !other || pair.some(stock => stock.quote.classification?.sector?.trim() !== expected.sector)) {
        return gap('Both companies need a confirmed sector and industry.');
    }
    if (industry.toLowerCase() !== other.toLowerCase()) {
        return gap(`Industries differ. ${first.symbol} · ${industry} / ${second.symbol} · ${other}.`);
    }
    if (!expected.industry.test(industry)) return gap('This industry is unsupported for the selected pair.');
    if (!a || !b) return gap('Both companies need dated annual figures in MYR from Yahoo Finance.');

    const banks = sector === 'Financial Services';
    const periods = [];
    for (const [end, left] of a.periods) {
        const right = b.periods.get(end);
        if (!right) continue;
        const period = comparePeriod(left, right, banks);
        if (period.rows.some(row => row.values)) periods.push(period);
        if (periods.length === 3) break;
    }
    if (!periods.length) return gap(a.end !== b.end ? 'Fiscal year ends differ.' : 'No shared year has figures for both companies.');
    const latest = periods[0];
    const latestDates = latest.end !== a.end || latest.end !== b.end ? dates : null;
    return { industry, banks, latestDates, periods, ...latest };
}
