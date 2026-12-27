import { marketClockTime, parseMarketReportDate } from '../../lib/market-observation-date';
import { researchEvidenceCutoff } from '../../lib/research/retrieval-time';
import type { ResearchSnapshot } from '../../lib/types/research-snapshot';
import { scanMomentum, type DiscoveryOrigin } from './discover-research-origin';

const day = 86_400_000;
const positive = (price: number) => Number.isFinite(price) && price > 0;
const change = (start: number, end: number) => Number((((end - start) / start) * 100).toFixed(1));

// Only a live, scoped Discover handoff can supply the prices. Keep the chart's original candles.
export function matchScanDates(origin: DiscoveryOrigin | Pick<DiscoveryOrigin, 'symbol'> | undefined, snapshot: ResearchSnapshot, now: number) {
    if (!origin || snapshot.market !== 'US' || snapshot.symbol !== origin.symbol) return;
    if (!('price' in origin)) return { reason: 'Reopen this stock from Discover to check the original prices.' };
    const basis = origin[scanMomentum];
    if (!basis) return { reason: 'This scan lacks verified 3M dates or prices.' };
    const { start, startClose, end, endpoint, percent } = basis;
    const observed = marketClockTime(origin.observedAt);
    const cutoff = researchEvidenceCutoff(snapshot.fetchedAt, now);
    const age = marketClockTime(origin.generatedAt) - observed;
    const span = Date.parse(end) - Date.parse(start);
    if (!parseMarketReportDate(start) || !parseMarketReportDate(end) || !(span >= 63 * day && span <= 120 * day)
        || !researchEvidenceCutoff(origin.generatedAt, now) || !cutoff || !(observed <= Date.parse(cutoff))
        || !(age >= 0 && age < 8 * day) || origin.observedAt?.slice(0, 10) !== end
        || !positive(startClose) || !positive(origin.price) || change(startClose, origin.price) !== percent) {
        return { reason: 'The scan dates and prices do not reproduce the 3M return.' };
    }

    const { chart, quote } = snapshot;
    if (quote.currency !== 'USD' || (chart.provenance && chart.provenance.currency !== 'USD')) {
        return { reason: 'The scan needs USD prices.' };
    }
    const current = marketClockTime(quote.observedAt);
    if (current > observed) return { reason: `Research has a newer price than the ${end} scan ${endpoint}.` };
    if (current !== observed || quote.price !== origin.price) {
        return { reason: `The ${end} scan ${endpoint} is missing or has changed.` };
    }

    // The chart can omit an incomplete candle even when the scan has its close.
    const last = chart.points.at(-1);
    if (last?.time !== end) return { reason: `The chart does not end on ${end}.` };
    const first = chart.points.findIndex(point => point.time === start);
    if (first < 0) return { reason: `The ${start} starting close is missing.` };
    const points = chart.points.slice(first);
    if (points.length > 64 || points.some((point, index) =>
        !parseMarketReportDate(point.time) || !positive(point.close) || (index > 0 && point.time <= points[index - 1].time))) {
        return { reason: `The chart has inconsistent daily prices from ${start} to ${end}.` };
    }
    if (points[0].close !== startClose) return { reason: `The ${start} closing price has changed.` };
    if (endpoint === 'close' && last.close !== origin.price) {
        return { reason: `The ${end} chart price differs from the scan ${endpoint}.` };
    }
    return { points, start, startClose, end, endPrice: origin.price, endClose: last.close, endpoint, percent };
}
