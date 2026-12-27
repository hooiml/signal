import type { ResearchSnapshot } from '../types/research-snapshot';
import { quarterlyChanges } from './v1082-quarterly-trend';

// Snapshot validation orders the four slots oldest first. A standalone report
// can also exist without a trend, but must never fill a gap in a supplied trend.
function reports(stock: ResearchSnapshot) {
    const quarters = stock.quarterlyTrend
        ? stock.quarterlyTrend.quarters.flatMap(slot => slot.comparison ? [slot.comparison] : []).reverse()
        : stock.quarterly ? [stock.quarterly] : [];
    const end = quarters[0]?.current.end;
    return { quarters, latest: { symbol: stock.symbol, end, through: stock.quarterlyTrend?.through ?? end } };
}

export function commonQuarter(first: ResearchSnapshot, second: ResearchSnapshot) {
    if (first.market !== 'US' || second.market !== 'US' || first.symbol === second.symbol) return null;
    const a = reports(first);
    const b = reports(second);
    if (a.quarters.length && a.quarters[0].cik === b.quarters[0]?.cik) return null;
    const latest = [a.latest, b.latest];

    for (const left of a.quarters) {
        const { current, prior } = left;
        if (!prior) continue;
        const right = b.quarters.find(other => other.current.start === current.start && other.current.end === current.end
            && other.prior?.start === prior.start && other.prior.end === prior.end);
        if (right) return {
            latest,
            match: { current, prior, stocks: [left, right].map((quarter, i) => ({
                symbol: latest[i].symbol, quarter, ...quarterlyChanges(quarter),
            })) },
        };
    }
    return { latest, match: null };
}
