import { reviewUtcDate, type SavedDecisionTimeline } from './outcome-analytics';
import { minimumDecisionCohortSize } from './paper-decisions';
import { normalizeCurrencyCode } from './price-format';
import type { ResearchAction } from '../types/research';

export const reviewHorizons = ['0–30 days', '31–90 days', '91+ days'] as const;

type Observation = {
    key: string;
    symbol: string;
    decision: ResearchAction;
    start: string;
    end: string;
    days: number;
    from: number;
    to: number;
    change: number;
};

// savedDecisionTimelines orders linked assessments newest first, breaking ties by ID.
export function recordedPriceChanges(timeline: readonly SavedDecisionTimeline[]) {
    const seen = new Set<string>();
    const horizons = reviewHorizons.map(label => ({
        label, excluded: 0, groups: new Map<string, Observation[]>(),
    }));
    for (const item of timeline) {
        if (item.status !== 'reviewed' || item.review.decisionJournal.priorOutcome === 'unresolved') continue;
        const id = JSON.stringify([item.market, item.symbol, item.original.id]);
        if (seen.has(id)) continue;
        seen.add(id);
        const start = reviewUtcDate(item.original.reviewedAt);
        const end = reviewUtcDate(item.review.reviewedAt);
        const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
        const horizon = horizons[days <= 30 ? 0 : days <= 90 ? 1 : 2];
        const { observedPrice: from, observedCurrency, decision } = item.original.decisionJournal;
        const { observedPrice: to, observedCurrency: endCurrency } = item.review.decisionJournal;
        const currency = normalizeCurrencyCode(observedCurrency ?? '');
        if (!currency || currency !== normalizeCurrencyCode(endCurrency ?? '') ||
            from === null || from <= 0 || to === null || to < 0 || !Number.isFinite((to - from) / from * 100)) {
            horizon.excluded++;
            continue;
        }
        const group = `${item.market} · ${currency}`;
        const observations = horizon.groups.get(group) ?? [];
        observations.push({ key: item.key, symbol: item.symbol, decision, start, end, days, from, to, change: (to - from) / from * 100 });
        horizon.groups.set(group, observations);
    }
    return horizons;
}

// Input is a single market, currency and horizon, newest resolved reviews first.
export function repeatedDirections(observations: readonly Observation[]) {
    const samples = new Map<ResearchAction, Map<string, Observation>>();
    for (const item of observations) {
        const listings = samples.get(item.decision) ?? new Map<string, Observation>();
        if (!listings.has(item.symbol)) listings.set(item.symbol, item);
        samples.set(item.decision, listings);
    }
    return [...samples].flatMap(([decision, listings]) => {
        const total = listings.size;
        if (total < minimumDecisionCohortSize) return [];
        const sample = [...listings.values()];
        const up = sample.filter(item => item.change > 0).length;
        const down = sample.filter(item => item.change < 0).length;
        const count = Math.max(up, down);
        return count / total >= 0.8 ? [{ decision, total, count, direction: up > down ? 'higher' : 'lower' }] : [];
    });
}

export function summarizeChanges(observations: readonly Observation[]) {
    const summary = (label: string, sample: readonly Observation[]) => {
        const changes = sample.map(item => item.change).sort((a, b) => a - b);
        const count = changes.length;
        const middle = Math.floor(count / 2);
        const median = count < minimumDecisionCohortSize ? null
            : count % 2 ? changes[middle] : (changes[middle - 1] + changes[middle]) / 2;
        return { label, count, median };
    };
    const decisions = [...new Set(observations.map(item => item.decision))].sort();
    return [summary('All decisions', observations), ...decisions.map(decision =>
        summary(decision, observations.filter(item => item.decision === decision)))];
}
