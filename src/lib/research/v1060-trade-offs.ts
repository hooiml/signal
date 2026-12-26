import type { ResearchSnapshot } from '../types/research-snapshot';
import { annualReportingDates } from './metric-provenance';
import { peerPercentiles } from './v1045-peer-percentiles';

export const tradeOffMetrics = [
    ['Operating margin', 'Operating income divided by positive revenue.'],
    ['Cash conversion', 'Free cash flow divided by positive net income. Free cash flow is operating cash flow less capital spending.'],
    ['Gross margin', 'Gross profit divided by positive revenue.'],
] as const;

type Difference = {
    label: string;
    values: { symbol: string; value: number }[];
    gap: number;
};

function explain([largest, next]: Difference[]) {
    if (!largest) return 'No metric has comparable figures for every selection.';
    if (!largest.gap) return 'The available metrics are equal at the displayed precision.';
    const numbers = largest.values.map(item => item.value);
    const high = largest.values.filter(item => item.value === Math.max(...numbers));
    const low = largest.values.filter(item => item.value === Math.min(...numbers));
    const label = largest.label.toLowerCase();
    if (next?.gap) {
        const other = (symbol: string) => next.values.find(item => item.symbol === symbol)!.value;
        for (const a of high) for (const b of low) {
            if (other(a.symbol) < other(b.symbol)) {
                return `${a.symbol} has higher ${label} but lower ${next.label.toLowerCase()} than ${b.symbol}.`;
            }
        }
    }
    const names = (group: typeof high) => group.map(item => item.symbol).join(' and ');
    return `${largest.label} is higher for ${names(high)} than for ${names(low)}.`;
}

export function compareTradeOffs(stocks: readonly ResearchSnapshot[], now: number) {
    if (stocks.length < 2 || stocks.length > 3) return { issue: 'Choose two or three stocks.' };
    const [first, ...others] = stocks;
    const industries = stocks.map(stock => stock.quote.classification?.industry?.trim());
    if (industries.some(industry => !industry)) return { issue: 'Industry data is missing for one or more stocks.' };
    if (new Set(industries.map(industry => industry?.toLowerCase())).size > 1) {
        return { issue: 'Industries differ. ' + stocks.map((stock, i) => stock.symbol + ' · ' + industries[i]).join(' / ') };
    }
    const periods = stocks.map(stock => annualReportingDates(stock.fundamentals).at(-1));
    if (periods.some(period => !period)) return { issue: 'An annual reporting date is missing.' };
    if (new Set(periods).size > 1) return { issue: 'Fiscal year ends differ. Compare the reporting dates before interpreting the figures.' };
    const starts = stocks.map(stock => stock.fundamentals.history.find(row => row.reportingPeriod === periods[0])?.netIncomePeriodStart);
    if (stocks.every(stock => stock.market === 'US') && (!starts[0] || new Set(starts).size > 1)) {
        return { issue: 'Fiscal year starts differ or are missing. ' +
            stocks.map((stock, i) => stock.symbol + ' ' + (starts[i] ?? 'unavailable')).join(' · ') };
    }

    // Reuse the annual input checks, never the percentile or a partial sample.
    const report = peerPercentiles(first, others, true, now);
    if (typeof report === 'string') return { issue: first.symbol + ' · ' + report };
    if (report.excluded.length) return { issue: report.excluded.join(' / ') };
    const rows: Difference[] = [];
    const missing: string[] = [];
    for (const [label] of tradeOffMetrics) {
        const metric = report.rows.find(item => item.label === label);
        if (metric?.value == null || metric.sample.length !== others.length) {
            missing.push(label);
            continue;
        }
        const values = [{ symbol: first.symbol, value: metric.value }, ...metric.sample];
        const numbers = values.map(item => item.value);
        const gap = Number((Math.max(...numbers) - Math.min(...numbers)).toFixed(2));
        if (Number.isFinite(gap)) rows.push({ label, values, gap });
        else missing.push(label);
    }
    rows.sort((a, b) => b.gap - a.gap);
    const { period, source } = report.current;
    const basis = `${industries[0]} · ${starts[0] ? starts[0] + ' to ' + period : 'Year ended ' + period} · ${source}`;
    return { basis, headline: explain(rows), rows: rows.slice(0, 2), missing };
}
