import type { ResearchSnapshot } from '../types/research-snapshot';
import { quarterlyChanges } from './v1082-quarterly-trend';

// Snapshot validation orders the four slots oldest first. A standalone report
// can also exist without a trend, but must never fill a gap in a supplied trend.
function reports(stock: ResearchSnapshot) {
    const slots = stock.quarterlyTrend?.quarters ?? [{ comparison: stock.quarterly }];
    const quarters = slots.flatMap(({ comparison }, slot) => comparison ? [{ quarter: comparison, slot }] : []).reverse();
    const end = quarters[0]?.quarter.current.end;
    return { quarters, latest: { symbol: stock.symbol, end, through: stock.quarterlyTrend?.through ?? end } };
}

export function commonQuarter(first: ResearchSnapshot, second: ResearchSnapshot) {
    if (first.market !== 'US' || second.market !== 'US' || first.symbol === second.symbol) return null;
    const a = reports(first);
    const b = reports(second);
    if (a.quarters.length && a.quarters[0].quarter.cik === b.quarters[0]?.quarter.cik) return null;
    const latest = [a.latest, b.latest];

    const matches = a.quarters.flatMap(left => {
        const { current, prior } = left.quarter;
        if (!prior) return [];
        const right = b.quarters.find(({ quarter: other }) => other.current.start === current.start && other.current.end === current.end
            && other.prior?.start === prior.start && other.prior.end === prior.end);
        if (!right) return [];
        return [{ current, prior, stocks: [left, right].map(({ quarter, slot }, i) => ({
            symbol: latest[i].symbol, slot, quarter, ...quarterlyChanges(quarter),
        })) }];
    });
    return { latest, matches, match: matches[0] ?? null };
}

type Match = NonNullable<ReturnType<typeof commonQuarter>>['matches'][number];
type Metric = 'sales' | 'margin';
const precision = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, useGrouping: false });

// Use the table's two-decimal readings so invisible differences cannot break a tie.
function spread({ stocks }: Match, metric: Metric) {
    const [a, b] = stocks.map(stock => stock[metric]);
    if (a === null || b === null) return null;
    const difference = Number(precision.format(a)) - Number(precision.format(b));
    if (!Number.isFinite(difference)) return null;
    return { gap: Number(precision.format(Math.abs(difference))), higher: difference > 0 ? stocks[0].symbol : stocks[1].symbol };
}

export function quarterGap(match: Match, previous: Match, metric: Metric) {
    const now = spread(match, metric);
    const then = spread(previous, metric);
    if (!now || !then) {
        const missing = [!then && previous.current.end, !now && match.current.end].filter(Boolean);
        return 'Unavailable for ' + missing.join(' and ');
    }
    const change = now.gap === then.gap ? `Unchanged at ${now.gap} pp`
        : `${now.gap > then.gap ? 'Widened' : 'Narrowed'} from ${then.gap} to ${now.gap} pp`;
    if (!now.gap) return change + ' · Tied';
    if (then.gap && now.higher !== then.higher) return change + ` · ${now.higher} overtook ${then.higher}`;
    return change;
}
