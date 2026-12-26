import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import type { ResearchMarket } from '../types/research';
import { ideaQuestions, selectedResearchIdea } from './discovery-questions';
import { isAnnualShareSpan } from './metric-provenance';
import { researchEvidenceCutoff } from './retrieval-time';
import type { ListingVisit } from './v10-listing-visit';

export const questionKey = 'signal-v10-research-questions-v1';
export const questionV2Key = 'signal-v10-research-questions-v2';
export const questionsChanged = 'signal:research-questions-changed';
export const questionLimit = 12;
export const questionLength = 240;
export const annualMetrics = {
    revenue: 'Revenue', income: 'Net income', flow: 'Free cash flow', margin: 'Operating margin', conversion: 'Cash conversion',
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
    threshold?: number;
    baseline: Evidence;
};

export function ideaQuestionDraft(params: Pick<URLSearchParams, 'getAll'>, current: ListingVisit) {
    const idea = selectedResearchIdea(params, current);
    if (idea !== 'quality' && idea !== 'improving') return null;
    const metric: QuestionMetric = idea === 'quality' ? 'conversion' : 'revenue';
    return { text: ideaQuestions[idea], metric };
}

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
    let value: number | null;
    if (metric === 'conversion') {
        const { flow, income } = visit.annual;
        if (flowStart !== incomeStart || flow === null || !Number.isFinite(flow)
            || income === null || !Number.isFinite(income) || income <= 0) return null;
        value = flow * 100 / income;
    } else value = visit.annual[metric];
    if (value === null) return null;
    const start = visit.market === 'MY' ? null : {
        revenue: revenueStart, margin: revenueStart, income: incomeStart, flow: flowStart, conversion: incomeStart,
    }[metric];
    const evidence = { period, source, currency, start, value, fetchedAt: visit.fetchedAt };
    return validEvidence(evidence, visit.market, marketClockTime(visit.visitedAt)) ? evidence : null;
}

function isQuestion(item: unknown, now: number): item is ResearchQuestion {
    if (!item || typeof item !== 'object') return false;
    const { market, symbol, savedAt, text, metric, direction, threshold, baseline } = item as ResearchQuestion;
    const saved = marketClockTime(savedAt);
    // Older revenue and margin baselines can still be opened and cleared without a recorded start.
    const allowMissingStart = metric === 'revenue' || metric === 'margin';
    return (market === 'US' || market === 'MY') && typeof symbol === 'string' && /^[A-Z0-9.-]{1,15}$/.test(symbol)
        && saved <= now && typeof text === 'string' && !!text.trim() && text.length <= questionLength
        && typeof metric === 'string' && Object.hasOwn(annualMetrics, metric)
        && (threshold === undefined || Number.isFinite(threshold))
        && (direction === 'higher' || direction === 'lower') && !!baseline && validEvidence(baseline, market, saved, allowMissingStart);
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function questionStorageKey({ metric, threshold }: Pick<ResearchQuestion, 'metric' | 'threshold'>) {
    return metric === 'conversion' || threshold !== undefined ? questionV2Key : questionKey;
}

export function isQuestionStorageKey(key: string | null) {
    return key === null || key === questionKey || key === questionV2Key;
}

function readQuestionStore(store: Store, key: ReturnType<typeof questionStorageKey>, now: number): ResearchQuestion[] {
    const raw = store.getItem(key);
    if (raw === null) return [];
    const items: unknown = raw.length <= 24000 && JSON.parse(raw);
    if (!Array.isArray(items) || items.length > questionLimit
        || !items.every(item => isQuestion(item, now) && questionStorageKey(item) === key)
        || new Set(items.map(item => item.savedAt)).size !== items.length) throw new Error('Invalid saved questions');
    return items;
}

function readQuestionStores(store: Store, now: number) {
    return {
        [questionKey]: readQuestionStore(store, questionKey, now),
        [questionV2Key]: readQuestionStore(store, questionV2Key, now),
    };
}

function mergeQuestions(stores: ReturnType<typeof readQuestionStores>) {
    return [...stores[questionKey], ...stores[questionV2Key]]
        .sort((a, b) => marketClockTime(b.savedAt) - marketClockTime(a.savedAt));
}

export function readQuestions(store: Store, now: number): ResearchQuestion[] {
    return mergeQuestions(readQuestionStores(store, now));
}

export function saveQuestion(store: Store, input: Omit<ResearchQuestion, 'savedAt'>, now = Date.now()) {
    const { market, symbol, text, metric, direction, threshold, baseline } = input;
    const question: ResearchQuestion = { market, symbol, text, metric, direction, baseline, savedAt: new Date(now).toISOString() };
    if (threshold !== undefined) question.threshold = threshold;
    const stores = readQuestionStores(store, now);
    const key = questionStorageKey(question);
    const items = stores[key];
    if (!isQuestion(question, now) || !validEvidence(baseline, market, now)
        || stores[questionKey].length + stores[questionV2Key].length >= questionLimit
        || items.some(item => item.savedAt === question.savedAt))
        throw new Error('Cannot add this question');
    stores[key] = [question, ...items];
    store.setItem(key, JSON.stringify(stores[key]));
    return mergeQuestions(stores);
}

export function clearQuestion(store: Store, target: string | ResearchQuestion | null, now = Date.now()) {
    if (target === null) {
        // An explicit clear can recover malformed storage without touching unrelated keys.
        store.removeItem(questionV2Key);
        store.removeItem(questionKey);
        return [];
    }
    const stores = readQuestionStores(store, now);
    const savedAt = typeof target === 'string' ? target : target.savedAt;
    const keys: ReturnType<typeof questionStorageKey>[] = typeof target === 'string'
        ? ([questionKey, questionV2Key] as const).filter(key => stores[key].some(item => item.savedAt === savedAt))
        : [questionStorageKey(target)];
    if (keys.length > 1) throw new Error('Ambiguous saved question');
    const [key] = keys;
    if (key) {
        const items = stores[key];
        const next = items.filter(item => item.savedAt !== savedAt);
        if (next.length !== items.length) {
            if (next.length) store.setItem(key, JSON.stringify(next));
            else store.removeItem(key);
            stores[key] = next;
        }
    }
    return mergeQuestions(stores);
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
    const target = question.threshold ?? baseline.value;
    const met = direction === 'higher' ? latest.value > target : latest.value < target;
    return { latest, status: met ? 'New period · criterion met' : 'New period · criterion not met' };
}
