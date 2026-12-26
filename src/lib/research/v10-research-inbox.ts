import type { ResearchSnapshot } from '../types/research-snapshot';
import { verifiedResearchInstrument } from './instrument-classification';
import { researchListingKey } from './listing-identity';
import { listingVisitReading, type ListingVisit } from './v10-listing-visit';
import { compareQuestion, type ResearchQuestion } from './v10-research-questions';
import { nextResearchReading } from './v10-research-reading';

type Listing = Pick<ResearchQuestion, 'market' | 'symbol'>;
export const inboxKey = ({ market, symbol }: Listing) => researchListingKey(market, symbol);

export function inboxListings(questions: ResearchQuestion[]) {
    const listings = new Map<string, Listing>();
    for (const { market, symbol } of questions) {
        if (symbol !== '.' && symbol !== '..') listings.set(inboxKey({ market, symbol }), { market, symbol });
    }
    return listings;
}

export function inboxReading(snapshot: ResearchSnapshot, now: number) {
    const checked = nextResearchReading({ snapshot: null, checkedAt: 0 }, snapshot, now, true);
    const equity = !checked.issue && verifiedResearchInstrument(snapshot.quote, now) === 'EQUITY';
    return listingVisitReading(snapshot, equity, now, undefined);
}

export function statementAnchor(metric: ResearchQuestion['metric']) {
    if (metric === 'revenue') return 'v10-reported-revenue';
    if (metric === 'margin') return 'v10-annual-margins';
    return 'v9-profit-title';
}

export const inboxGroups = ['New comparable evidence', 'Unchanged evidence', 'Missing coverage'] as const;

export function inboxRows(questions: ResearchQuestion[], visits: ListingVisit[], current: ListingVisit | null,
    refreshed: ReadonlyMap<string, ListingVisit | null>) {
    const loaded = new Map(visits.map(visit => [inboxKey(visit), visit]));
    if (current) loaded.set(inboxKey(current), current);
    return questions.map(question => {
        const key = inboxKey(question);
        const refresh = refreshed.get(key);
        const visit = loaded.get(key);
        const useLoaded = refresh === undefined || (refresh && visit && Date.parse(visit.visitedAt) > Date.parse(refresh.visitedAt));
        const older = !useLoaded && refresh && visit && Date.parse(refresh.fetchedAt) < Date.parse(visit.fetchedAt);
        const reading = older ? null : useLoaded ? visit : refresh;
        const { latest, status } = compareQuestion(question, reading ?? null);
        // V10.61 exposes the verdict as text. Only its conclusive outcomes belong outside coverage gaps.
        const group = status === 'New period · criterion met' || status === 'New period · criterion not met'
            ? inboxGroups[0] : status === 'Waiting for a newer annual period.' ? inboxGroups[1] : inboxGroups[2];
        const reason = refresh === null ? 'Refresh failed. Try this listing again.'
            : older ? 'The refresh returned an older reading. Try again later.'
            : !reading ? 'No reading in this tab. Refresh this listing to check.' : status;
        return { question, latest, group, reason };
    });
}
