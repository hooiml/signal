import { marketClockTime, parseMarketReportDate } from '@/lib/market-observation-date';
import { researchListingKey } from '@/lib/research/listing-identity';
import { formatResearchPrice } from '@/lib/research/price-format';
import type { ResearchStructuredTriggerEvaluation } from '@/lib/research/structured-triggers';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchAlertsResponse } from '@/lib/types/research-alert';
import type { V9QuoteBatchState } from './useV9QuoteBatch';

const dayMs = 86_400_000;

export function briefOpeningMoves(listings: readonly ResearchRecord[], batch: V9QuoteBatchState, utcDay: string) {
    let covered = 0;
    const moves = [];
    for (const { symbol, market } of listings) {
        const quote = batch.quotes.get(researchListingKey(market, symbol));
        const gap = quote?.openingGap;
        // The quote parser validates adjacent bars, currency and observation at retrieval.
        // A batch can stay mounted across UTC midnight, so age it again for this brief.
        if (!gap || gap.openDate > utcDay || Date.parse(utcDay) - Date.parse(gap.openDate) > 4 * dayMs) continue;
        covered++;
        const change = (gap.open - gap.close) / gap.close * 100;
        if (change === 0) continue;
        const amount = Math.abs(change) < .01 ? '<0.01' : Math.abs(change).toFixed(2);
        moves.push({
            symbol, date: gap.openDate, magnitude: Math.abs(change),
            title: `Overnight gap ${change > 0 ? 'up' : 'down'} ${amount}%`,
            reason: `${gap.closeDate} close ${formatResearchPrice(gap.close, quote.currency)} → open ${formatResearchPrice(gap.open, quote.currency)}`,
        });
    }
    return { covered, moves };
}

export type ThesisCheck = ReadonlyMap<string, { time: number; matched: boolean }>;

function datedObservation({ observed, rule }: ResearchStructuredTriggerEvaluation, time: number) {
    if (!observed?.observedAt || !Number.isFinite(observed.value)) return false;
    const stamp = parseMarketReportDate(observed.observedAt)
        ? Date.parse(observed.observedAt) : marketClockTime(observed.observedAt);
    if (!Number.isFinite(stamp)) return false;
    const age = Math.floor(time / dayMs) - Math.floor(stamp / dayMs);
    if (rule.metric === 'earnings-within-days') return age <= 0 && age >= -90;
    if (stamp > time) return false;
    // Match the evaluator's observation windows. Age rules intentionally measure old evidence.
    if (rule.metric === 'research-age-days' || rule.metric === 'evidence-age-days') return true;
    return age <= (rule.metric === 'revenue-growth-percent' ? 550 : 4);
}

// Compare only explicit evaluations of the same saved rule. A missing result never clears a match.
export function briefThesisChecks(listings: readonly ResearchRecord[], scan: ResearchAlertsResponse | null, previous: ThesisCheck | null) {
    const time = marketClockTime(scan?.generatedAt);
    const check = new Map<string, { time: number; matched: boolean }>();
    const highlights = [];
    let incomplete = false;
    for (const record of listings) {
        const { symbol, market } = record;
        const details = [];
        let active = false;
        for (const rule of record.monitoringRules.structuredTriggers.rules) {
            if (!rule.enabled || rule.purpose !== 'thesis-invalidation') continue;
            const key = [market, symbol, rule.id, rule.metric, rule.operator, rule.threshold].join(':');
            const prior = previous?.get(key);
            // Carry forward only unchanged, enabled rules, even when the entire check failed.
            if (prior) check.set(key, prior);
            if (!scan) continue;
            const rows = scan.triggerCoverage.filter(row => row.market === market && row.symbol === symbol
                && row.rule.enabled && row.rule.id === rule.id && row.rule.purpose === rule.purpose
                && row.rule.metric === rule.metric && row.rule.operator === rule.operator && row.rule.threshold === rule.threshold);
            const row = rows[0];
            if (rows.length !== 1 || !Number.isFinite(time) || !datedObservation(row, time)
                || (row.status !== 'matched' && row.status !== 'not-matched')) {
                incomplete = true;
                continue;
            }
            const matched = row.status === 'matched';
            if (!prior || prior.time < time) check.set(key, { time, matched });
            const before = prior && prior.time < time ? prior.matched : undefined;
            if (!matched && !before) continue;
            active ||= matched;
            const label = !matched ? 'No longer matched' : before === false ? 'Newly matched'
                : before === true ? 'Still matched' : 'Matched';
            details.push(`${label} · ${row.detail}`);
        }
        if (details.length) highlights.push({ symbol, active, details });
    }
    return { check, highlights, incomplete };
}
