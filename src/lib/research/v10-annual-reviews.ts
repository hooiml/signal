import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import { isAnnualShareSpan } from './metric-provenance';
import { researchEvidenceCutoff } from './retrieval-time';
import type { ListingVisit } from './v10-listing-visit';
import { inboxGroups, inboxRows } from './v10-research-inbox';
import { questionStorageKey, readQuestions, type ResearchQuestion } from './v10-research-questions';

export const annualReviewKey = 'signal-v10-annual-reviews-v1';
export const annualReviewLimit = 48;
const maxLength = 48000;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Evidence = ResearchQuestion['baseline'];
export type AnnualReview = {
    id: string;
    baseline: Evidence;
    latest: Evidence;
    met: boolean;
    reviewedAt: string;
    carriedAt: string | null;
};
export type ReviewAction = 'review' | 'carry' | 'undo';

// A v1 and a v2 question can share a timestamp. Never copy private text into the review log.
function identity(question: ResearchQuestion) {
    const { savedAt, market, symbol, metric, direction, threshold } = question;
    return JSON.stringify([questionStorageKey(question), savedAt, market, symbol, metric, direction, threshold]);
}

function evidence({ period, start, source, currency, value, fetchedAt }: Evidence): Evidence {
    return { period, start, source, currency, value, fetchedAt };
}

function validStep(question: ResearchQuestion, previous: AnnualReview | undefined, review: AnnualReview, now: number) {
    const { baseline, latest, reviewedAt, carriedAt, met } = review;
    const at = marketClockTime(reviewedAt);
    const cutoff = researchEvidenceCutoff(latest.fetchedAt, at);
    const target = question.threshold ?? baseline.value;
    return (!previous || !!previous.carriedAt)
        && at >= marketClockTime(previous?.carriedAt ?? question.savedAt) && at <= now
        && (carriedAt === null || (marketClockTime(carriedAt) >= at && marketClockTime(carriedAt) <= now))
        && JSON.stringify(evidence(baseline)) === JSON.stringify(evidence(previous?.latest ?? question.baseline))
        && latest.source === baseline.source && latest.currency === baseline.currency && Number.isFinite(latest.value)
        && !!cutoff && !!parseMarketReportDate(latest.period, cutoff)
        && marketClockTime(latest.fetchedAt) > marketClockTime(baseline.fetchedAt)
        && isAnnualShareSpan(baseline.period, latest.period)
        && (question.market === 'MY' ? latest.start === null
            : !!baseline.start && !!latest.start && !!parseMarketReportDate(latest.start, cutoff)
                && isAnnualShareSpan(latest.start, latest.period) && Date.parse(latest.start) - Date.parse(baseline.period) === 86_400_000)
        && met === (question.direction === 'higher' ? latest.value > target : latest.value < target);
}

function writeReviews(store: Store, reviews: AnnualReview[]) {
    const raw = JSON.stringify(reviews);
    if (reviews.length > annualReviewLimit || raw.length > maxLength) throw new Error('Annual review history full');
    if (reviews.length) store.setItem(annualReviewKey, raw);
    else store.removeItem(annualReviewKey);
}

export function readAnnualReviews(store: Store, questions: ResearchQuestion[], now: number, questionsChanged = false): AnnualReview[] {
    const raw = store.getItem(annualReviewKey);
    if (raw === null) return [];
    if (questionsChanged && !questions.length) {
        store.removeItem(annualReviewKey);
        return [];
    }
    const items: unknown = raw.length <= maxLength && JSON.parse(raw);
    if (!Array.isArray(items) || items.length > annualReviewLimit) throw new Error('Invalid annual reviews');
    const reviews: AnnualReview[] = [];
    const last = new Map<string, AnnualReview>();
    for (const item of items) {
        if (!item || typeof item.id !== 'string') throw new Error('Invalid annual review');
        const question = questions.find(candidate => identity(candidate) === item.id);
        if (!question) continue; // An older tab may have removed the original question.
        const { id, baseline, latest, met, reviewedAt, carriedAt } = item as AnnualReview;
        const review = { id, baseline: evidence(baseline), latest: evidence(latest), met, reviewedAt, carriedAt };
        if (!validStep(question, last.get(id), review, now)) throw new Error('Invalid annual review');
        reviews.push(review);
        last.set(id, review);
    }
    if (questionsChanged && reviews.length !== items.length) writeReviews(store, reviews);
    return reviews;
}

export function annualInboxRows(questions: ResearchQuestion[], reviews: AnnualReview[], visits: ListingVisit[],
    current: ListingVisit | null, refreshed: ReadonlyMap<string, ListingVisit | null>) {
    const questionsWithHistory = questions.map(original => {
        const id = identity(original);
        const history = reviews.filter(review => review.id === id);
        const last = history.at(-1);
        const active = last?.carriedAt ? last : history.at(-2);
        const question = active?.carriedAt ? { ...original, baseline: active.latest, savedAt: active.carriedAt } : original;
        return { original, history, question, last };
    });
    const rows = inboxRows(questionsWithHistory.map(entry => entry.question), visits, current, refreshed);
    return rows.map((row, index) => {
        const { original, history, last } = questionsWithHistory[index];
        const frozen = last && !last.carriedAt ? {
            group: 'Reviewed' as const, latest: last.latest, reason: last.met ? 'Criterion met' : 'Criterion not met',
        } : null;
        return { ...row, ...frozen, original, history };
    });
}

export function changeAnnualReview(store: Store, row: ReturnType<typeof annualInboxRows>[number], action: ReviewAction, now = Date.now()) {
    const questions = readQuestions(store, now);
    const reviews = readAnnualReviews(store, questions, now);
    const id = identity(row.original);
    const history = reviews.filter(review => review.id === id);
    const original = questions.find(question => identity(question) === id);
    if (!original || JSON.stringify(original) !== JSON.stringify(row.original) || JSON.stringify(history) !== JSON.stringify(row.history))
        throw new Error('Question or review changed');
    const last = history.at(-1);
    const timestamp = new Date(now).toISOString();
    if (action === 'review' && row.group === inboxGroups[0] && row.latest) {
        const review = { id, baseline: evidence(row.question.baseline), latest: evidence(row.latest),
            met: row.reason === 'New period · criterion met', reviewedAt: timestamp, carriedAt: null };
        if (!validStep(original, last, review, now)) throw new Error('Unverified annual result');
        reviews.push(review);
    } else if (action === 'carry' && last && !last.carriedAt) {
        last.carriedAt = timestamp;
    } else if (action === 'undo' && last) {
        if (last.carriedAt) last.carriedAt = null;
        else reviews.splice(reviews.indexOf(last), 1);
    } else throw new Error('Invalid annual review action');
    writeReviews(store, reviews);
    return reviews;
}
