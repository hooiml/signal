import { marketClockTime } from '../market-observation-date';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { verifiedResearchInstrument } from './instrument-classification';
import { researchClockSkewMs } from './retrieval-time';

export type ResearchReading = {
    snapshot: ResearchSnapshot | null;
    checkedAt: number;
    issue?: string;
    lastVerified?: string;
};

export const listingCheckWarnings = {
    throttled: 'This listing was checked recently. Retry in 30 seconds.',
    saturated: 'Listing checks are busy. Retry in 30 seconds.',
    provider: 'Yahoo Finance could not complete the listing check.',
};

function listingIssue({ quote, fetchedAt, warnings }: ResearchSnapshot, now: number) {
    const classification = quote.classification;
    const type = quote.instrumentType?.toUpperCase();
    if (!classification) {
        const warning = Object.values(listingCheckWarnings).find(warning => warnings.includes(warning));
        if (warning) return warning;
    }
    if (!type && !classification) return 'Both the quote type and the exact listing classification are missing.';
    if (!type) return 'The quote did not identify the instrument type.';
    if (!classification || classification.source !== 'Yahoo Finance') return 'No usable classification was returned for this exact listing.';
    if (type !== classification.instrumentType) {
        const label = type === 'ETF' || type === 'EQUITY' ? type : 'another instrument type';
        return `The quote reports ${label}, but the listing reports ${classification.instrumentType}.`;
    }
    const retrieved = marketClockTime(classification.retrievedAt);
    if (!Number.isFinite(retrieved) || retrieved > now + researchClockSkewMs) return 'The classification date could not be verified.';
    if (verifiedResearchInstrument(quote, now) === 'unknown') {
        return `The listing classification expired. It was retrieved on ${new Date(retrieved).toISOString().slice(0, 10)} UTC.`;
    }
    const fetched = marketClockTime(fetchedAt);
    if (!Number.isFinite(fetched) || fetched > now + researchClockSkewMs) return 'The research snapshot date could not be verified.';
    if (now - fetched > 2 * 86_400_000) return 'The research snapshot is more than two days old.';
}

// Keep price history after a failed refresh, but remove eligibility for every
// consumer that independently checks the snapshot. Never merge old financials.
export function nextResearchReading(previous: ResearchReading, result: ResearchSnapshot | null, now: number, v10: boolean): ResearchReading {
    const prior = previous.snapshot;
    const priorTime = Date.parse(prior?.fetchedAt ?? '');
    const nextTime = Date.parse(result?.fetchedAt ?? '');
    const older = Number.isFinite(priorTime) && (!Number.isFinite(nextTime) || nextTime < priorTime)
        && (!v10 || priorTime <= now + researchClockSkewMs);
    const snapshot = older || !result ? prior : result;
    if (!v10 || !snapshot) return { snapshot, checkedAt: now };
    const issue = !result ? 'The research request failed before the listing could be checked.'
        : older ? 'The refresh did not return a current snapshot.' : listingIssue(snapshot, now);
    if (issue) return {
        snapshot: {
            ...snapshot,
            quote: { ...snapshot.quote, classification: null },
            valuation: { ...snapshot.valuation, priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null },
        },
        checkedAt: now, issue, lastVerified: previous.lastVerified,
    };
    const classified = snapshot.quote.classification?.retrievedAt;
    return { snapshot, checkedAt: now, lastVerified: classified && new Date(classified).toISOString().slice(0, 10) };
}
