import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import type { ResearchQuarterly, ResearchSnapshot, SecQuarter } from '../types/research-snapshot';
import { verifiedResearchInstrument } from './instrument-classification';
import { researchEvidenceCutoff } from './retrieval-time';
import { revenueConcepts } from './sec-financial-facts';
import { nextResearchReading } from './v10-research-reading';
import { validQuarterly } from './v1063-quarterly';
import { validQuarterlyTrend } from './v1082-quarterly-trend';

export const quarterlyQuestionKey = 'signal-v10-quarterly-questions-v1';
export const quarterlyQuestionsChanged = 'signal:quarterly-questions-changed';
export const quarterlyQuestionLimit = 12;
export const quarterlyQuestionLength = 240;
export const quarterlyMetrics = { growth: 'Sales growth (YoY)', margin: 'Operating margin' };
type Metric = keyof typeof quarterlyMetrics;
type Period = ResearchQuarterly['fiscalPeriod'];
type Evidence = Pick<ResearchQuarterly, 'cik' | 'fiscalPeriod' | 'revenueConcept'> &
    Pick<SecQuarter, 'start' | 'end' | 'filed' | 'form' | 'accession' | 'revenue'> & {
        fetchedAt: string;
        // Year-ago sales for growth, same-quarter operating income for margin.
        input: number;
        priorEnd: string | null;
        priorAccession: string | null;
        value: number;
    };
export type QuarterlyQuestion = {
    market: 'US';
    symbol: string;
    text: string;
    metric: Metric;
    direction: 'higher' | 'lower';
    threshold?: number;
    savedAt: string;
    baseline: Evidence;
    target: { fiscalPeriod: Period; start: string };
    reviews?: QuarterReview[];
};
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Draft = Pick<QuarterlyQuestion, 'text' | 'metric' | 'direction' | 'threshold'>;
type Result = {
    kind: 'waiting' | 'revision' | 'unavailable' | 'met' | 'missed';
    status: string;
    latest: Evidence | null;
    checkedLater?: true;
};
const day = 86_400_000;
const storageLimit = 128000;
const validAccession = (value: unknown) => typeof value === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(value);
const nextPeriod = { Q1: 'Q2', Q2: 'Q3', Q3: 'Q4', Q4: 'Q1' } as const;
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / day;

// A fiscal year number is not supplied. Identify the quarter by its exact start, even for 53-week years.
export function nextFiscalQuarter({ fiscalPeriod, end }: Pick<Evidence, 'fiscalPeriod' | 'end'>) {
    return { fiscalPeriod: nextPeriod[fiscalPeriod], start: new Date(Date.parse(end) + day).toISOString().slice(0, 10) };
}

function percentage(metric: Metric, revenue: number, input: number) {
    if (metric === 'growth') return input > 0 ? (revenue - input) * 100 / input : null;
    return revenue > 0 ? input * 100 / revenue : null;
}

export function quarterlyEvidence(snapshot: ResearchSnapshot | null, metric: Metric, now: number): Evidence | null {
    if (!snapshot?.quarterly || !validQuarterly(snapshot.quarterly, snapshot)) return null;
    return quarterFigure(snapshot, snapshot.quarterly, metric, now);
}

function quarterFigure(snapshot: ResearchSnapshot, pair: Omit<ResearchQuarterly, 'operatingCashYtd' | 'cashComparison'>,
    metric: Metric, now: number): Evidence | null {
    if (snapshot.market !== 'US' || verifiedResearchInstrument(snapshot.quote, now) !== 'EQUITY'
        || nextResearchReading({ snapshot: null, checkedAt: 0 }, snapshot, now, true).issue) return null;
    const { cik, revenueConcept, fiscalPeriod, current, prior } = pair;
    const { start, end, filed, form, accession, revenue, operatingIncome } = current;
    const cutoff = researchEvidenceCutoff(snapshot.fetchedAt, now);
    const input = metric === 'growth' ? prior?.revenue : operatingIncome;
    if (!cutoff || !parseMarketReportDate(filed, cutoff) || input == null) return null;
    const value = percentage(metric, revenue, input);
    if (value === null || !Number.isFinite(value)) return null;
    const comparison = metric === 'growth' ? prior : null;
    return { cik, revenueConcept, fiscalPeriod, start, end, filed, form, accession, revenue, fetchedAt: snapshot.fetchedAt,
        input, priorEnd: comparison?.end ?? null, priorAccession: comparison?.accession ?? null, value };
}

function validQuestion(item: QuarterlyQuestion, now: number) {
    if (!item?.baseline || !item.target) return false;
    const { market, symbol, savedAt, text, metric, direction, threshold, baseline: b, target } = item;
    const saved = marketClockTime(savedAt);
    const cutoff = researchEvidenceCutoff(b.fetchedAt, saved);
    if (!cutoff || saved > now || market !== 'US' || typeof symbol !== 'string' || !/^[A-Z0-9.-]{1,15}$/.test(symbol)
        || symbol === '.' || symbol === '..' || typeof text !== 'string' || !text.trim() || text.length > quarterlyQuestionLength
        || (metric !== 'growth' && metric !== 'margin') || (direction !== 'higher' && direction !== 'lower')
        || (threshold !== undefined && !Number.isFinite(threshold))) return false;
    if (typeof b.cik !== 'string' || !/^\d{10}$/.test(b.cik) || !Number(b.cik)
        || !revenueConcepts.some(name => name === b.revenueConcept)
        || typeof b.fiscalPeriod !== 'string' || !Object.hasOwn(nextPeriod, b.fiscalPeriod)
        || !validAccession(b.accession)
        || (b.fiscalPeriod === 'Q4' ? b.form !== '10-K' && b.form !== '10-K/A' : b.form !== '10-Q' && b.form !== '10-Q/A')
        || !parseMarketReportDate(b.filed, cutoff) || !parseMarketReportDate(b.end, b.filed) || !parseMarketReportDate(b.start, b.end)
        || days(b.start, b.end) + 1 < 84 || days(b.start, b.end) + 1 > 98 || days(b.end, b.filed) > 120
        || !Number.isFinite(b.revenue) || !Number.isFinite(b.input) || !Number.isFinite(b.value)
        || b.value !== percentage(metric, b.revenue, b.input)) return false;
    const next = nextFiscalQuarter(b);
    return target.fiscalPeriod === next.fiscalPeriod && target.start === next.start
        && (metric === 'margin' ? b.priorEnd === null && b.priorAccession === null
            : validAccession(b.priorAccession) && b.priorEnd !== null && !!parseMarketReportDate(b.priorEnd)
            && days(b.priorEnd, b.end) >= 357 && days(b.priorEnd, b.end) <= 371);
}

export function readQuarterlyQuestions(store: Pick<Store, 'getItem'>, now = Date.now()): QuarterlyQuestion[] {
    const raw = store.getItem(quarterlyQuestionKey);
    if (raw === null) return [];
    const items: unknown = raw.length <= storageLimit && JSON.parse(raw);
    if (!Array.isArray(items) || items.length > quarterlyQuestionLimit
        || !items.every(item => validQuestion(item, now) && validReviews(item, now))
        || new Set(items.map(item => item.savedAt)).size !== items.length) throw new Error('Invalid quarterly questions');
    return items;
}

export function saveQuarterlyQuestion(store: Store, snapshot: ResearchSnapshot, draft: Draft, now = Date.now()) {
    const { text, metric, direction, threshold } = draft;
    const baseline = quarterlyEvidence(snapshot, metric, now);
    const items = readQuarterlyQuestions(store, now);
    if (!baseline || items.length >= quarterlyQuestionLimit) throw new Error('Cannot save quarterly question');
    const question: QuarterlyQuestion = { market: 'US', symbol: snapshot.symbol, savedAt: new Date(now).toISOString(),
        text: text.trim(), metric, direction, threshold, baseline, target: nextFiscalQuarter(baseline) };
    if (!validQuestion(question, now) || items.some(item => item.savedAt === question.savedAt))
        throw new Error('Invalid quarterly question');
    const next = [question, ...items];
    writeQuarterlyQuestions(store, next);
    return next;
}

function writeQuarterlyQuestions(store: Store, next: QuarterlyQuestion[]) {
    const raw = JSON.stringify(next);
    if (raw.length > storageLimit) throw new Error('Quarterly questions exceed the storage limit');
    if (next.length) store.setItem(quarterlyQuestionKey, raw);
    else store.removeItem(quarterlyQuestionKey);
}

export function clearQuarterlyQuestion(store: Store, savedAt: string | null, now = Date.now()) {
    const next = savedAt === null ? [] : readQuarterlyQuestions(store, now).filter(item => item.savedAt !== savedAt);
    writeQuarterlyQuestions(store, next);
    return next;
}

export function evaluateQuarterlyQuestion(question: QuarterlyQuestion, snapshot: ResearchSnapshot | null, now = Date.now()): Result {
    if (!Number.isFinite(now) || !validQuestion(question, now) || !validReviews(question, now))
        return { kind: 'unavailable', status: 'Unavailable. The saved question could not be verified.', latest: null };
    // The editor always shows the original test, even after the inbox carries it forward.
    const first = question.reviews?.[0];
    if (first) return reviewedQuarter(question, first);
    if (!snapshot || snapshot.market !== question.market || snapshot.symbol !== question.symbol)
        return { kind: 'unavailable', status: 'Open the saved US listing to check this question.', latest: null };
    const { quarterlyTrend: trend, quarterly } = snapshot;
    const { target, metric } = question;
    // The last slot belongs to the reported-quarter path. It may be blank (e.g. annual-only Q4).
    if (trend && (!quarterly || validQuarterly(quarterly, snapshot)) && validQuarterlyTrend(trend, snapshot)) {
        const match = trend.quarters.slice(0, -1).find(slot => slot.fiscalPeriod === target.fiscalPeriod
            && slot.comparison?.current.start === target.start)?.comparison;
        if (match) {
            // One filing may show this quarter and its year-ago comparison,
            // but cannot establish another fiscal quarter at the same time.
            const conflict = trend.quarters.some(({ comparison }) => comparison && comparison !== match
                && (comparison.current.accession === match.current.accession
                    || comparison.prior?.accession === match.current.accession));
            if (conflict || match.current.accession === quarterly?.current.accession)
                return { kind: 'unavailable', status: 'Unavailable. Conflicting quarters share a filing.', latest: null };
            return compareQuarter(question, quarterFigure(snapshot, match, metric, now), new Date(now).toISOString());
        }
        if (!quarterly || quarterly.current.start > target.start)
            return { kind: 'unavailable', status: 'Unavailable. The loaded history cannot verify this target quarter.', latest: null };
    }
    return compareQuarter(question, quarterlyEvidence(snapshot, metric, now));
}

function compareQuarter(question: QuarterlyQuestion, latest: Evidence | null, checkedLaterAt?: string): Result {
    const unavailable = (status: string): Result => ({ kind: 'unavailable', status, latest: null });
    const { baseline, target, metric, direction } = question;
    if (!latest) return unavailable(metric === 'growth' ? 'Unavailable. Comparable year-ago sales and current sales are required.'
        : 'Unavailable. This quarter needs operating income and positive sales.');
    if (latest.cik !== baseline.cik || latest.revenueConcept !== baseline.revenueConcept)
        return unavailable('Unavailable. The issuer or sales definition changed.');
    const elapsed = marketClockTime(latest.fetchedAt) - marketClockTime(baseline.fetchedAt);
    if (elapsed < 0 || latest.end < baseline.end || latest.filed < baseline.filed)
        return unavailable('Unavailable. This reading is older than the saved one.');
    if (latest.end === baseline.end && latest.start === baseline.start && latest.fiscalPeriod === baseline.fiscalPeriod) {
        if (latest.priorEnd !== baseline.priorEnd) return unavailable('Unavailable. The year-ago period changed.');
        if (latest.input === baseline.input && latest.revenue === baseline.revenue) {
            if (elapsed > 0 && latest.form.endsWith('/A') && latest.accession !== baseline.accession)
                return { kind: 'revision', latest, status: 'Amended filing for the saved quarter. The figures are unchanged.' };
            return { kind: 'waiting', latest, status: 'Waiting for the next quarter.' };
        }
        if (elapsed > 0) return { kind: 'revision', latest, status: 'Revised figures for the saved quarter. The test is still open.' };
    }
    if (elapsed === 0) return unavailable('Unavailable. Conflicting readings have the same retrieval time.');
    if (latest.fiscalPeriod !== target.fiscalPeriod || latest.start !== target.start
        || latest.accession === baseline.accession || latest.filed <= baseline.filed)
        return unavailable('Unavailable. The latest filing does not establish the named next quarter.');
    const threshold = question.threshold ?? baseline.value;
    const met = direction === 'higher' ? latest.value > threshold : latest.value < threshold;
    const label = checkedLaterAt ? `Checked later on ${checkedLaterAt.slice(0, 10)} UTC` : 'New quarter';
    return { kind: met ? 'met' : 'missed', latest, status: `${label} · ${met ? 'criterion met' : 'criterion not met'}`,
        ...(checkedLaterAt && { checkedLater: true }) };
}


// Keep the original question and its outcomes in one atomic storage write.
export const quarterReviewLimit = 8;
type QuarterReview = { latest: Evidence; reviewedAt: string; carriedAt: string | null; checkedLater?: true };
const reviewedQuarter = (question: QuarterlyQuestion, review: QuarterReview) =>
    compareQuarter(question, review.latest, review.checkedLater ? review.reviewedAt : undefined);
const advance = (question: QuarterlyQuestion, baseline: Evidence, savedAt: string): QuarterlyQuestion =>
    ({ ...question, reviews: undefined, baseline, savedAt, target: nextFiscalQuarter(baseline) });

function validReviews(original: QuarterlyQuestion, now: number) {
    const reviews = original.reviews;
    if (reviews === undefined) return true;
    if (!Array.isArray(reviews) || reviews.length > quarterReviewLimit) return false;
    let question = original;
    for (const [index, review] of reviews.entries()) {
        if (!review?.latest || typeof review.reviewedAt !== 'string'
            || (review.checkedLater !== undefined && review.checkedLater !== true)) return false;
        const reviewed = marketClockTime(review.reviewedAt);
        if (!Number.isFinite(reviewed) || reviewed < marketClockTime(question.savedAt)
            || !validQuestion(advance(question, review.latest, review.reviewedAt), now)) return false;
        const result = compareQuarter(question, review.latest);
        if (result.kind !== 'met' && result.kind !== 'missed') return false;
        if (review.carriedAt === null) return index === reviews.length - 1;
        const carried = marketClockTime(review.carriedAt);
        if (!Number.isFinite(carried) || carried < reviewed || carried > now) return false;
        question = advance(question, review.latest, review.carriedAt);
    }
    return true;
}

export function quarterlyInboxRow(original: QuarterlyQuestion, snapshot: ResearchSnapshot | null, now: number) {
    let question = original;
    const history = (original.reviews ?? []).map(review => {
        const previous = question;
        const status = reviewedQuarter(previous, review).status;
        if (review.carriedAt) question = advance(previous, review.latest, review.carriedAt);
        return { ...review, baseline: previous.baseline, status };
    });
    const last = history.at(-1);
    const frozen = last?.carriedAt === null;
    const result = frozen ? reviewedQuarter(question, last) : evaluateQuarterlyQuestion(question, snapshot, now);
    const group = frozen ? 'Reviewed' : result.kind === 'met' || result.kind === 'missed' ? 'New comparable evidence'
        : result.kind === 'waiting' ? 'Unchanged evidence' : 'Missing coverage';
    return { original, question, history, group, result };
}

export function updateQuarterReview(store: Store, original: QuarterlyQuestion, snapshot: ResearchSnapshot | null,
    action: 'review' | 'carry' | 'undo', now = Date.now()) {
    const questions = readQuarterlyQuestions(store, now);
    const saved = questions.find(row => row.savedAt === original.savedAt);
    if (!saved || JSON.stringify(saved) !== JSON.stringify(original)) throw new Error('Question changed');
    const { result, group } = quarterlyInboxRow(saved, snapshot, now);
    const reviews = saved.reviews ?? [];
    const last = reviews.at(-1);
    const timestamp = new Date(now).toISOString();
    if (action === 'review' && group === 'New comparable evidence' && result.latest) {
        reviews.push({ latest: result.latest, reviewedAt: timestamp, carriedAt: null,
            ...(result.checkedLater && { checkedLater: true }) });
    } else if (action === 'carry' && last?.carriedAt === null) {
        last.carriedAt = timestamp;
    } else if (action === 'undo' && last) {
        if (last.carriedAt) last.carriedAt = null;
        else reviews.pop();
    } else throw new Error('No eligible outcome');
    if (reviews.length) saved.reviews = reviews;
    else delete saved.reviews;
    if (!validReviews(saved, now)) throw new Error('Invalid quarter review');
    writeQuarterlyQuestions(store, questions);
    return questions;
}
