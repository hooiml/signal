import type { ResearchMarket, ResearchReviewSnapshot } from '../types/research';
import { isResearchCalendarDate } from './calendar-input';
import type { SecFilingDiscoveryResult } from './sec-filing-selection';

export type FilingReviewContext = {
    readonly access: 'checking' | 'owner' | 'guest' | 'unavailable';
    readonly todayUtc: string;
};

const filingDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

// Only a completed review creates a snapshot. A bookmark also has a lastReviewedAt date.
export function latestFilingReviewDay(history: readonly Pick<ResearchReviewSnapshot, 'reviewedAt'>[], todayUtc: string) {
    const latest = Math.max(...history.map(({ reviewedAt }) =>
        isResearchCalendarDate(reviewedAt.slice(0, 10)) && /T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(reviewedAt)
            ? Date.parse(reviewedAt) : NaN));
    return Number.isFinite(latest) && new Date(latest).toISOString().slice(0, 10) <= todayUtc ? filingDay.format(latest) : null;
}

export function filingsSinceReview(
    market: ResearchMarket,
    context: FilingReviewContext,
    history: readonly Pick<ResearchReviewSnapshot, 'reviewedAt'>[],
    discovery: SecFilingDiscoveryResult | { status: 'loading' },
): string {
    if (market !== 'US') return 'SEC filing counts are unavailable for Malaysia.';
    if (discovery.status === 'degraded') return 'Filing count unavailable.';
    if (context.access === 'checking') return 'Checking saved review history…';
    if (context.access === 'guest') return 'Unlock owner research to compare filings with a saved review.';
    if (context.access !== 'owner') return 'Saved review data is unavailable.';
    if (!history.length) return 'No completed saved review for this listing.';
    if (discovery.status === 'loading') return 'Checking filings since your last review…';

    const reviewDate = latestFilingReviewDay(history, context.todayUtc);
    if (!reviewDate) return 'Saved review data is unavailable.';
    const after = new Set<string>();
    const sameDay = new Set<string>();
    let reachedBeforeReview = false;
    let incomplete = discovery.hasInvalidRows;
    for (const filing of discovery.filings) {
        if (filing.filingDate > context.todayUtc) {
            incomplete = true;
            continue;
        }
        // The ten-report window includes 20-F and 6-K, even though the count excludes them.
        if (filing.filingDate < reviewDate) reachedBeforeReview = true;
        if (filing.form !== '10-K' && filing.form !== '10-Q' && filing.form !== '8-K') continue;
        if (filing.filingDate === reviewDate) sameDay.add(filing.accessionNumber);
        if (filing.filingDate > reviewDate) after.add(filing.accessionNumber);
    }
    const partial = incomplete || !reachedBeforeReview || sameDay.size > 0;
    const scope = `10-K, 10-Q and 8-K since the ${reviewDate} review (Eastern time)`;
    const count = `${after.size} new filing${after.size === 1 ? '' : 's'}`;
    if (!partial) return `${count} · ${scope}.`;
    const reasons = [];
    if (!reachedBeforeReview) reasons.push('SEC returns up to ten recent reports across all supported forms. These results do not reach before the review.');
    if (incomplete) reasons.push('Some SEC entries could not be verified.');
    if (sameDay.size) reasons.push(`${sameDay.size} filed on the review date. Filing times are unavailable.`);
    const confirmed = after.size ? `At least ${count}` : 'New filing count uncertain';
    return `${confirmed} · ${scope}. Partial coverage. ${reasons.join(' ')}`;
}
