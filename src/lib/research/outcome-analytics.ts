import type {
    ResearchAction,
    ResearchDecisionConfidence,
    ResearchDecisionOutcome,
    ResearchMarket,
    ResearchRecord,
    ResearchReviewSnapshot,
} from '../types/research';
import type { ResearchChart, ResearchChartPoint } from '../types/research-snapshot';
import { researchListingKey } from './listing-identity';
import { normalizeCurrencyCode } from './price-format';

const checklistSize = 9;
const dayMs = 24 * 60 * 60 * 1000;

export type ResearchOutcomeAssessment = {
    readonly symbol: string;
    readonly market: ResearchMarket;
    readonly assessedReviewId: string;
    readonly assessmentReviewId: string;
    readonly decision: ResearchAction;
    readonly confidence: ResearchDecisionConfidence;
    readonly outcome: Exclude<ResearchDecisionOutcome, 'unresolved'>;
    readonly reviewedAt: string;
    readonly assessedAt: string;
    readonly daysToAssessment: number;
    readonly priceChangePercent: number | null;
    readonly checklistCompletionPercent: number;
    readonly scheduledReviewAt: string | null;
    readonly assessedOnTime: boolean | null;
};

export type ResearchOutcomeGroup = {
    readonly label: string;
    readonly assessed: number;
    readonly correct: number;
    readonly mixed: number;
    readonly incorrect: number;
};

export type ResearchOutcomeAnalytics = {
    readonly recordedDecisions: number;
    readonly reviewedDecisions: number;
    readonly pendingDecisions: number;
    readonly assessedDecisions: number;
    readonly unresolvedDecisions: number;
    readonly assessmentRecords: number;
    readonly unlinkedAssessmentRecords: number;
    readonly correct: number;
    readonly mixed: number;
    readonly incorrect: number;
    readonly scheduledAssessments: number;
    readonly onTimeAssessments: number;
    readonly averageChecklistCompletionPercent: number | null;
    readonly assessments: readonly ResearchOutcomeAssessment[];
    readonly byDecision: readonly ResearchOutcomeGroup[];
    readonly byConfidence: readonly ResearchOutcomeGroup[];
    readonly byMarket: readonly ResearchOutcomeGroup[];
};

const parseTime = (value: string): number | null => {
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : null;
};

const daysBetween = (from: string, to: string): number => {
    const start = parseTime(from);
    const end = parseTime(to);
    if (start === null || end === null || end < start) return 0;
    return Math.max(0, Math.round((end - start) / dayMs));
};

const checklistCompletion = (review: ResearchReviewSnapshot): number =>
    Math.round((Object.values(review.checklist).filter(Boolean).length / checklistSize) * 100);

const priceChange = (from: number | null, to: number | null): number | null => {
    if (from === null || to === null || from <= 0 || to < 0) return null;
    return Number((((to - from) / from) * 100).toFixed(2));
};

type AuthoredDecision = ResearchReviewSnapshot & {
    readonly decisionJournal: ResearchReviewSnapshot['decisionJournal'] & { readonly decision: ResearchAction };
};

const isAuthoredDecision = (review: ResearchReviewSnapshot): review is AuthoredDecision =>
    review.decisionJournal.decision !== 'Not recorded';

export type SavedDecisionTimeline = {
    readonly key: string;
    readonly symbol: string;
    readonly market: ResearchMarket;
} & (
    | { readonly status: 'pending'; readonly original: AuthoredDecision; readonly review: null }
    | { readonly status: 'reviewed'; readonly original: AuthoredDecision; readonly review: ResearchReviewSnapshot }
    | { readonly status: 'missing-original' | 'invalid-link'; readonly original: null; readonly review: ResearchReviewSnapshot }
);

/** Keep each assessment, including links whose original is missing or ineligible. */
export function savedDecisionTimelines(records: readonly ResearchRecord[]): SavedDecisionTimeline[] {
    const listings = new Map<string, Pick<ResearchRecord, 'symbol' | 'market'> & {
        reviews: Map<string, ResearchReviewSnapshot>;
    }>();
    for (const { symbol, market, reviewHistory } of records) {
        const listing = researchListingKey(market, symbol);
        const entry = listings.get(listing) ?? { symbol, market, reviews: new Map<string, ResearchReviewSnapshot>() };
        for (const review of reviewHistory) entry.reviews.set(review.id, review);
        listings.set(listing, entry);
    }

    const timelines: SavedDecisionTimeline[] = [];
    for (const [listing, { symbol, market, reviews }] of listings) {
        const linked = new Set<string>();
        for (const review of reviews.values()) {
            const { priorReviewId, priorOutcome, outcomeNote } = review.decisionJournal;
            if (!priorReviewId && priorOutcome === 'unresolved' && !outcomeNote.trim()) continue;
            const original = priorReviewId ? reviews.get(priorReviewId) : undefined;
            const key = `${listing}:review:${review.id}`;
            if (original && isAuthoredDecision(original) && Date.parse(original.reviewedAt) < Date.parse(review.reviewedAt)) {
                timelines.push({ key, symbol, market, status: 'reviewed', original, review });
                linked.add(original.id);
            } else {
                timelines.push({ key, symbol, market, status: original ? 'invalid-link' : 'missing-original', original: null, review });
            }
        }
        for (const original of reviews.values()) {
            if (linked.has(original.id) || !isAuthoredDecision(original)) continue;
            timelines.push({ key: `${listing}:pending:${original.id}`, symbol, market, status: 'pending', original, review: null });
        }
    }
    const latest = (item: SavedDecisionTimeline) => Date.parse((item.review ?? item.original).reviewedAt);
    return timelines.sort((a, b) => {
        const byTime = latest(b) - latest(a) || Number(!!b.review) - Number(!!a.review);
        if (byTime) return byTime;
        if (a.review && b.review && a.review.id !== b.review.id) return a.review.id < b.review.id ? 1 : -1;
        return a.key.localeCompare(b.key);
    });
}

export const reviewUtcDate = (timestamp: string) => new Date(timestamp).toISOString().slice(0, 10);

export type DecisionPriceConvention = 'exact-utc' | 'prior-session';
export const decisionMarketZone = { US: 'America/New_York', MY: 'Asia/Kuala_Lumpur' } as const;
export const maxSessionShiftDays = 4;
type CloseSeries = readonly Pick<ResearchChartPoint, 'time' | 'close'>[];
type PriceHistory = CloseSeries | ResearchChart;

function indexCloses(history: PriceHistory) {
    const series = 'points' in history ? history.points : history;
    const regularSession = 'points' in history ? history.provenance?.regularSession : null;
    const closes = new Map<string, number | null>();
    let latestSession = '';
    for (const { time, close } of series) {
        const day = Date.parse(time);
        if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== time) continue;
        closes.set(time, !closes.has(time) && Number.isFinite(close) && close > 0 ? close : null);
    }
    for (const [date, close] of closes) {
        const weekday = new Date(date).getUTCDay();
        if (close !== null && weekday > 0 && weekday < 6 && date > latestSession) latestSession = date;
    }
    return { closes, latestSession, regularSession };
}

function confirmsCompletion(series: ReturnType<typeof indexCloses>, date: string, cutoff: number) {
    if (series.latestSession > date) return true;
    const evidence = series.regularSession;
    return evidence?.date === date && evidence.confirmedAt !== null && Date.parse(evidence.confirmedAt) <= cutoff;
}

export function decisionPeriodReturns(
    originalAt: string, reviewedAt: string,
    stock: PriceHistory, benchmark: PriceHistory,
    policy?: { convention: DecisionPriceConvention; market: ResearchMarket },
) {
    const security = indexCloses(stock);
    const index = indexCloses(benchmark);
    const localDate = policy?.convention === 'prior-session'
        ? new Intl.DateTimeFormat('sv-SE', { timeZone: decisionMarketZone[policy.market],
            year: 'numeric', month: '2-digit', day: '2-digit' }) : null;
    const endpoint = (at: string) => {
        const time = parseTime(at);
        if (time === null) return { date: null, shift: null, issue: 'Invalid saved timestamp.' };
        if (!localDate) return { date: reviewUtcDate(at), shift: 0, issue: null };
        // A legacy date or unzoned wall time cannot establish the market-local cutoff.
        if (!/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(at))
            return { date: null, shift: null, issue: 'The saved timestamp needs a time and UTC offset.' };
        const localDay = Date.parse(localDate.format(time));
        for (let shift = 1; shift <= maxSessionShiftDays; shift++) {
            const day = new Date(localDay - shift * dayMs);
            if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
            const date = day.toISOString().slice(0, 10);
            if (!security.closes.has(date) || !index.closes.has(date)) continue;
            if (security.closes.get(date) === null || index.closes.get(date) === null)
                return { date: null, shift: null, issue: `Invalid or ambiguous close on ${date}.` };
            if (!confirmsCompletion(security, date, time) || !confirmsCompletion(index, date, time))
                return { date: null, shift: null, issue: `Session completion unconfirmed for ${date}.` };
            return { date, shift, issue: null };
        }
        return { date: null, shift: null, issue: `No common session in the prior ${maxSessionShiftDays} calendar days.` };
    };
    const start = endpoint(originalAt);
    const end = endpoint(reviewedAt);
    const dates = [start.date, end.date].filter(date => date !== null);
    const missing = (series: typeof security) => [...new Set(dates.filter(date => series.closes.get(date) == null))];
    const stockMissing = missing(security);
    const benchmarkMissing = missing(index);
    const distinct = start.date !== null && end.date !== null && start.date < end.date;
    const change = (series: typeof security) => {
        if (!start.date || !end.date || !distinct || stockMissing.length || benchmarkMissing.length) return null;
        return priceChange(series.closes.get(start.date) ?? null, series.closes.get(end.date) ?? null);
    };
    return { start, end, distinct, stock: { change: change(security), missing: stockMissing },
        benchmark: { change: change(index), missing: benchmarkMissing } };
}

const groupAssessments = (
    assessments: readonly ResearchOutcomeAssessment[],
    labels: readonly string[],
    select: (assessment: ResearchOutcomeAssessment) => string,
): readonly ResearchOutcomeGroup[] => labels.map((label) => {
    const group = assessments.filter((assessment) => select(assessment) === label);
    return {
        label,
        assessed: group.length,
        correct: group.filter((assessment) => assessment.outcome === 'correct').length,
        mixed: group.filter((assessment) => assessment.outcome === 'mixed').length,
        incorrect: group.filter((assessment) => assessment.outcome === 'incorrect').length,
    };
}).filter((group) => group.assessed > 0);

export const buildResearchOutcomeAnalytics = (
    records: readonly ResearchRecord[],
): ResearchOutcomeAnalytics => {
    const assessments: ResearchOutcomeAssessment[] = [];
    const reviewed = new Set<string>();
    const latestResolved = new Map<string, ResearchOutcomeAssessment>();
    let pendingDecisions = 0;
    let assessmentRecords = 0;
    let unlinkedAssessmentRecords = 0;

    // The timeline orders newest first, with assessment IDs descending at equal timestamps.
    for (const { status, symbol, market, original, review } of savedDecisionTimelines(records)) {
        if (status === 'pending') {
            pendingDecisions += 1;
            continue;
        }
        assessmentRecords += 1;
        if (status !== 'reviewed') {
            unlinkedAssessmentRecords += 1;
            continue;
        }
        const decisionKey = `${researchListingKey(market, symbol)}:${original.id}`;
        reviewed.add(decisionKey);
        const outcome = review.decisionJournal.priorOutcome;
        if (outcome === 'unresolved') continue;

        const scheduledReviewAt = original.decisionJournal.nextReviewAt;
        const scheduledTime = scheduledReviewAt ? parseTime(scheduledReviewAt + 'T23:59:59.999Z') : null;
        const assessedTime = parseTime(review.reviewedAt);
        const originalCurrency = normalizeCurrencyCode(original.decisionJournal.observedCurrency ?? '');
        const reviewCurrency = normalizeCurrencyCode(review.decisionJournal.observedCurrency ?? '');
        const assessment: ResearchOutcomeAssessment = {
            symbol,
            market,
            assessedReviewId: original.id,
            assessmentReviewId: review.id,
            decision: original.decisionJournal.decision,
            confidence: original.decisionJournal.confidence,
            outcome,
            reviewedAt: original.reviewedAt,
            assessedAt: review.reviewedAt,
            daysToAssessment: daysBetween(original.reviewedAt, review.reviewedAt),
            priceChangePercent: originalCurrency !== null && originalCurrency === reviewCurrency
                ? priceChange(original.decisionJournal.observedPrice, review.decisionJournal.observedPrice) : null,
            checklistCompletionPercent: checklistCompletion(original),
            scheduledReviewAt,
            assessedOnTime: scheduledTime === null || assessedTime === null ? null : assessedTime <= scheduledTime,
        };
        assessments.push(assessment);
        if (!latestResolved.has(decisionKey)) latestResolved.set(decisionKey, assessment);
    }

    const decisions = [...latestResolved.values()];
    const correct = decisions.filter((assessment) => assessment.outcome === 'correct').length;
    const mixed = decisions.filter((assessment) => assessment.outcome === 'mixed').length;
    const incorrect = decisions.filter((assessment) => assessment.outcome === 'incorrect').length;
    const scheduled = decisions.filter((assessment) => assessment.assessedOnTime !== null);
    const checklistTotal = decisions.reduce((sum, assessment) => sum + assessment.checklistCompletionPercent, 0);

    return {
        recordedDecisions: reviewed.size + pendingDecisions,
        reviewedDecisions: reviewed.size,
        pendingDecisions,
        assessedDecisions: decisions.length,
        unresolvedDecisions: reviewed.size - decisions.length,
        assessmentRecords,
        unlinkedAssessmentRecords,
        correct,
        mixed,
        incorrect,
        scheduledAssessments: scheduled.length,
        onTimeAssessments: scheduled.filter((assessment) => assessment.assessedOnTime).length,
        averageChecklistCompletionPercent: decisions.length === 0
            ? null
            : Math.round(checklistTotal / decisions.length),
        assessments,
        byDecision: groupAssessments(
            decisions,
            ['Ready', 'DCA', 'Wait for price', 'Watch', 'Avoid'],
            (assessment) => assessment.decision,
        ),
        byConfidence: groupAssessments(
            decisions,
            ['high', 'medium', 'low', 'unrecorded'],
            (assessment) => assessment.confidence,
        ),
        byMarket: groupAssessments(
            decisions,
            ['US', 'MY'],
            (assessment) => assessment.market,
        ),
    };
};
