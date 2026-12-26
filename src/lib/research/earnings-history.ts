import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import { addUtcDays } from './calendar-reviews';

// Offline receipts only. A calendar estimate, journal edit or filing date cannot establish a release.
type Listing = { market: string; symbol: string; listingId: string };
export type EpsReceipt = Listing & {
    kind: 'issuer-release' | 'consensus';
    source: string;
    period: string;
    start: string;
    end: string;
    basis: string;
    shareBasis: string;
    currency: string;
    eps: number;
    publishedAt: string;
    receivedAt: string;
};
type Session = { openAt: string; closeAt: string };
export type EarningsHistoryInput = {
    listing: Listing;
    asOf: string;
    receipts: readonly EpsReceipt[];
    calendar?: {
        listingId: string;
        version: string;
        receivedAt: string;
        sessions: ReadonlyMap<string, Session | null>;
    };
    bars: readonly (Listing & {
        date: string; close: number; currency: string; basis: string;
        vintage: string; receivedAt: string; comparable: boolean;
    })[];
};

const eastern = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});
function easternDate(time: number) {
    const parts = Object.fromEntries(eastern.formatToParts(time).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

const sameListing = (a: Listing, b: Listing) =>
    a.market === b.market && a.symbol === b.symbol && a.listingId === b.listingId;

function reaction(input: EarningsHistoryInput, release: number, cutoff: number) {
    const { calendar, bars, listing } = input;
    const gap = (reason: string) => ({ reason, returnPct: null });
    if (!calendar?.version.trim() || calendar.listingId !== listing.listingId
        || !(marketClockTime(calendar.receivedAt) <= cutoff)) return gap('unknown calendar');
    const { sessions } = calendar;

    // Choose both sessions before reading any prices. Only an explicit null proves a closure.
    function endpoint(step: -1 | 1) {
        for (let day = easternDate(release); sessions.has(day); day = addUtcDays(day, step)) {
            const session = sessions.get(day);
            if (session === null) continue;
            if (!session) return null;
            const open = marketClockTime(session.openAt);
            const close = marketClockTime(session.closeAt);
            if (!(open < close) || easternDate(open) !== day || easternDate(close) !== day) return null;
            if (release >= open && release <= close) return null;
            if (step === -1 ? close < release : open > release) return { day, close, closeAt: session.closeAt };
        }
        return null;
    }
    const before = endpoint(-1);
    const after = endpoint(1);
    if (!before || !after) return gap('unknown session or intraday release');
    if (after.close > cutoff) return gap('pending close');

    function priceAt(session: NonNullable<ReturnType<typeof endpoint>>) {
        const matches = bars.filter(bar => sameListing(listing, bar) && bar.date === session.day
            && !(marketClockTime(bar.receivedAt) > cutoff));
        if (matches.length !== 1) return null;
        const [bar] = matches;
        return bar.currency === 'USD' && bar.basis === 'regular-split-only' && bar.comparable === true
            && bar.vintage.trim() && marketClockTime(bar.receivedAt) >= session.close
            && Number.isFinite(bar.close) && bar.close > 0 ? bar : null;
    }
    const start = priceAt(before);
    const end = priceAt(after);
    if (!start || !end || start.vintage !== end.vintage) return gap('missing or incomparable closes');
    const returnPct = 100 * (end.close / start.close - 1);
    if (!Number.isFinite(returnPct)) return gap('invalid return');
    return { reason: null, returnPct, start, end, calendarVersion: calendar.version, calendarReceivedAt: calendar.receivedAt,
        beforeCloseAt: before.closeAt, afterCloseAt: after.closeAt };
}

function preReleaseEstimates(known: readonly EpsReceipt[], report: EpsReceipt) {
    const release = marketClockTime(report.publishedAt);
    return known.filter(row => row.kind === 'consensus' && row.start === report.start && row.end === report.end
        && row.shareBasis === report.shareBasis && !(marketClockTime(row.receivedAt) >= release)
        && !(marketClockTime(row.publishedAt) >= release))
        .sort((a, b) => marketClockTime(b.publishedAt) - marketClockTime(a.publishedAt));
}

export function earningsHistory(input: EarningsHistoryInput) {
    const { listing, receipts } = input;
    const cutoff = marketClockTime(input.asOf);
    if (!Number.isFinite(cutoff) || listing.market !== 'US' || !listing.listingId.trim()
        || !/^[A-Z0-9.-]{1,15}$/.test(listing.symbol)) throw new Error('Invalid earnings listing or cutoff');

    // Limit the history to reports available by the cutoff. Never count a later receipt as a gap.
    // Keep malformed clocks in scope for rejection, so they cannot hide a conflicting receipt.
    const known = receipts.filter(row => sameListing(listing, row) && row.period === 'quarter'
        && row.basis === 'GAAP diluted' && row.currency === 'USD' && !(marketClockTime(row.receivedAt) > cutoff));
    const reports = known.filter(row => row.kind === 'issuer-release' && !(marketClockTime(row.publishedAt) > cutoff));
    const periods = [...new Set(reports.map(report => report.end))].sort().reverse();
    const rows = periods.map(end => {
        const gap = (reason: string, report?: EpsReceipt) => ({ end, reason, report, outcome: null, reaction: null });
        const matches = reports.filter(row => row.end === end);
        if (matches.length !== 1) return gap('ambiguous report');
        const [report] = matches;
        const release = marketClockTime(report.publishedAt);
        if (!parseMarketReportDate(report.start) || !parseMarketReportDate(end) || report.start >= end
            || !(release <= marketClockTime(report.receivedAt)) || end >= easternDate(release)
            || !report.source.trim() || !report.shareBasis.trim() || !Number.isFinite(report.eps)) return gap('invalid report');

        const estimates = preReleaseEstimates(known, report);
        if (estimates.some(row => !(marketClockTime(row.publishedAt) <= marketClockTime(row.receivedAt))))
            return gap('invalid estimate clock');
        const [estimate, prior] = estimates;
        if (!estimate) return gap('no comparable pre-release estimate', report);
        if (prior && marketClockTime(prior.publishedAt) === marketClockTime(estimate.publishedAt))
            return gap('ambiguous estimate', report);
        if (!estimate.source.trim() || !Number.isFinite(estimate.eps)) return gap('invalid estimate');

        const difference = report.eps - estimate.eps;
        if (!Number.isFinite(difference)) return gap('invalid difference');
        const percent = estimate.eps === 0 ? null : 100 * (difference / Math.abs(estimate.eps));
        const previous = prior && prior.source === estimate.source && Number.isFinite(prior.eps)
            && Number.isFinite(estimate.eps - prior.eps)
            && (!estimates[2] || marketClockTime(estimates[2].publishedAt) !== marketClockTime(prior.publishedAt))
            ? prior : null;
        return { end, reason: null, report, estimate, difference, previous,
            surprisePct: Number.isFinite(percent) ? percent : null,
            outcome: difference > 0 ? 'beat' : difference < 0 ? 'miss' : 'in line',
            reaction: reaction(input, release, cutoff) };
    });
    return { listing, asOf: input.asOf, rows, comparable: rows.filter(row => row.outcome !== null).length,
        beats: rows.filter(row => row.outcome === 'beat').length,
        misses: rows.filter(row => row.outcome === 'miss').length,
        inLine: rows.filter(row => row.outcome === 'in line').length,
        reactions: rows.filter(row => row.reaction?.returnPct != null).length };
}
