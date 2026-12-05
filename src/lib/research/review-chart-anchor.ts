import type { CloseSeriesPoint, PeerOverlayInput } from './peer-overlay';
import type { ResearchReviewSnapshot } from '../types/research';

export type ReviewAnchorChoice = 'earliest' | 'latest';
const usable = (close: number) => Number.isFinite(close) && close > 0;

export function resolveReviewChartAnchor(
    choice: ReviewAnchorChoice | null,
    reviews: readonly Pick<ResearchReviewSnapshot, 'reviewedAt'>[] | undefined,
    points: readonly CloseSeriesPoint[],
    peers: readonly PeerOverlayInput[],
) {
    if (!choice || !reviews?.length) return null;
    const dates = reviews.map(review => review.reviewedAt.slice(0, 10)).sort();
    const reviewDay = choice === 'earliest' ? dates[0] : dates[dates.length - 1];
    const unavailable = (reason: string) => ({ reviewDay, reason, baseline: null, reviewClose: null });
    if (!points.length) return unavailable('No closing prices in this range.');
    if (reviewDay < points[0].time.slice(0, 10)) return unavailable('Review predates this chart range.');
    const first = points.findIndex(point => point.time.slice(0, 10) >= reviewDay);
    if (first < 0) return unavailable('No closing date on or after this review.');
    const reviewClose = points[first];
    if (!usable(reviewClose.close)) return unavailable('The baseline close is missing or invalid.');

    // Align loaded overlays on one observed day. Without joint coverage the stock
    // keeps its own baseline and each peer must independently match that exact day.
    const calendars = peers.map(peer => new Set(peer.points.filter(p => usable(p.close)).map(p => p.time.slice(0, 10))));
    const baseline = points.slice(first).find(point => usable(point.close)
        && calendars.every(calendar => calendar.has(point.time.slice(0, 10)))) ?? reviewClose;
    return { reviewDay, reason: null, baseline, reviewClose };
}
