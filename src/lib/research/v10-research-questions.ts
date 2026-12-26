import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import type { ResearchMarket } from '../types/research';
import { isAnnualShareSpan } from './metric-provenance';
import { researchEvidenceCutoff } from './retrieval-time';
import type { ListingVisit } from './v10-listing-visit';

export const questionKey = 'signal-v10-research-questions-v1';
export const questionLimit = 12;
export const questionLength = 240;
export const annualMetrics = {
    revenue: 'Revenue', income: 'Net income', flow: 'Free cash flow', margin: 'Operating margin',
};
export type QuestionMetric = keyof typeof annualMetrics;
export type Direction = 'higher' | 'lower';

type Evidence = Pick<NonNullable<ListingVisit['annual']>, 'period' | 'currency' | 'source'> & {
    fetchedAt: string;
    start: string | null;
    value: number;
};
export type ResearchQuestion = {
    market: ResearchMarket;
    symbol: string;
    savedAt: string;
    text: string;
    metric: QuestionMetric;
    direction: Direction;
    baseline: Evidence;
};

function validEvidence(evidence: Evidence, market: ResearchMarket, now: number, allowMissingStart = false) {
    const { source, currency, period, start, value, fetchedAt } = evidence;
    const cutoff = researchEvidenceCutoff(fetchedAt, now);
    const us = market === 'US';
    if (!cutoff || !parseMarketReportDate(period, cutoff) || !Number.isFinite(value)
        || source !== (us ? 'SEC EDGAR' : 'Yahoo Finance') || currency !== (us ? 'USD' : 'MYR')) return false;
    if (!us || (allowMissingStart && start === null)) return start === null;
    return !!start && !!parseMarketReportDate(start, cutoff) && isAnnualShareSpan(start, period);
}

// Only the current reading can supply a baseline. Never carry a figure over from a previous visit.
export function questionEvidence(visit: ListingVisit | null, metric: QuestionMetric): Evidence | null {
    if (!visit?.annual || visit.annualOrigin) return null;
    const { period, source, currency, revenueStart, incomeStart, flowStart } = visit.annual;
    const value = visit.annual[metric];
    if (value === null) return null;
    const start = visit.market === 'MY' ? null : { revenue: revenueStart, margin: revenueStart, income: incomeStart, flow: flowStart }[metric];
    const evidence = { period, source, currency, start, value, fetchedAt: visit.fetchedAt };
    return validEvidence(evidence, visit.market, marketClockTime(visit.visitedAt)) ? evidence : null;
}

function isQuestion(item: unknown, now: number): item is ResearchQuestion {
    if (!item || typeof item !== 'object') return false;
    const { market, symbol, savedAt, text, metric, direction, baseline } = item as ResearchQuestion;
    const saved = marketClockTime(savedAt);
    // Older revenue and margin baselines can still be opened and cleared without a recorded start.
    const allowMissingStart = metric === 'revenue' || metric === 'margin';
    return (market === 'US' || market === 'MY') && typeof symbol === 'string' && /^[A-Z0-9.-]{1,15}$/.test(symbol)
        && saved <= now && typeof text === 'string' && !!text.trim() && text.length <= questionLength
        && typeof metric === 'string' && Object.hasOwn(annualMetrics, metric)
        && (direction === 'higher' || direction === 'lower') && !!baseline && validEvidence(baseline, market, saved, allowMissingStart);
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readQuestions(store: Store, now: number): ResearchQuestion[] {
    const raw = store.getItem(questionKey);
    if (raw === null) return [];
    const items: unknown = raw.length <= 24000 && JSON.parse(raw);
    if (!Array.isArray(items) || items.length > questionLimit || !items.every(item => isQuestion(item, now))
        || new Set(items.map(item => item.savedAt)).size !== items.length) throw new Error('Invalid saved questions');
    return items;
}

export function saveQuestion(store: Store, input: Omit<ResearchQuestion, 'savedAt'>, now = Date.now()) {
    const { market, symbol, text, metric, direction, baseline } = input;
    const question = { market, symbol, text, metric, direction, baseline, savedAt: new Date(now).toISOString() };
    const items = readQuestions(store, now);
    if (!isQuestion(question, now) || !validEvidence(baseline, market, now)
        || items.length >= questionLimit || items.some(item => item.savedAt === question.savedAt))
        throw new Error('Cannot add this question');
    const next = [question, ...items];
    store.setItem(questionKey, JSON.stringify(next));
    return next;
}

export function clearQuestion(store: Store, savedAt: string | null, now = Date.now()) {
    const next = savedAt === null ? [] : readQuestions(store, now).filter(item => item.savedAt !== savedAt);
    if (next.length) store.setItem(questionKey, JSON.stringify(next));
    else store.removeItem(questionKey);
    return next;
}

export function compareQuestion(question: ResearchQuestion, current: ListingVisit | null) {
    const { baseline, metric, direction, market, symbol } = question;
    if (!current || market !== current.market || symbol !== current.symbol)
        return { latest: null, status: 'Open the saved listing to check this question.' };
    const latest = questionEvidence(current, metric);
    if (!latest) return { latest, status: 'Unverified. A comparable annual figure is unavailable.' };
    if (!validEvidence(baseline, market, marketClockTime(question.savedAt)))
        return { latest, status: 'Unverified. The saved figure needs a verified full-year span.' };
    const elapsed = marketClockTime(latest.fetchedAt) - marketClockTime(baseline.fetchedAt);
    if (elapsed < 0 || latest.period < baseline.period)
        return { latest, status: 'Unverified. This reading is older than the saved one.' };
    if (latest.period === baseline.period && latest.start !== baseline.start)
        return { latest, status: 'Unverified. This reading covers a different fiscal span.' };
    if (latest.period === baseline.period && latest.value === baseline.value)
        return { latest, status: 'Waiting for a newer annual period.' };
    if (elapsed === 0) return { latest, status: 'Unverified. Different figures have the same retrieval time.' };
    if (latest.period === baseline.period)
        return { latest, status: 'Same period, revised figure. A newer filing is unverified.' };
    if (!isAnnualShareSpan(baseline.period, latest.period)
        || (latest.start && Date.parse(latest.start) - Date.parse(baseline.period) !== 86_400_000))
        return { latest, status: 'New period, but the years are not consecutive. Comparison unverified.' };
    const met = direction === 'higher' ? latest.value > baseline.value : latest.value < baseline.value;
    return { latest, status: met ? 'New period · criterion met' : 'New period · criterion not met' };
}
