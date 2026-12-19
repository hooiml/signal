import type { ResearchCalendarResponse } from '../types/research-calendar';
import {
    DISCOVERY_EARNINGS_UNAVAILABLE_WARNING, EARNINGS_COVERAGE_PARTIAL_WARNING, isEarningsSource,
    type DiscoveryCatalyst, type DiscoveryResponse, type QualityDiscoveryResult,
} from '../types/research-discovery';
import { isResearchCalendarDate, isResearchCalendarSymbol } from './calendar-input';
import { addUtcDays, inRange } from './calendar-reviews';
import { earningsEvent } from './earnings-ticket';
import { nearTermCatalyst } from './discovery-screen';

export const isEarningsWarning = (warning: string) =>
    warning === DISCOVERY_EARNINGS_UNAVAILABLE_WARNING || warning === EARNINGS_COVERAGE_PARTIAL_WARNING;

export type DiscoveryEarnings = {
    scan: DiscoveryResponse;
    day: string;
    symbols: string[];
    dates: Map<string, DiscoveryCatalyst>;
    retainedAt: Map<string, string>;
    checkedAt: string;
    pending: boolean;
    warning?: string;
};

export function scanEarnings(scan: DiscoveryResponse, day: string, previous?: DiscoveryEarnings): DiscoveryEarnings {
    const rows = [...scan.candidates, ...scan.contenders, ...scan.emergingCandidates, ...(scan.recoveryCandidates ?? [])];
    const symbols = [...new Set(rows.map(row => row.symbol).filter(isResearchCalendarSymbol))].sort();
    const dates = new Map<string, DiscoveryCatalyst>();
    const retainedAt = new Map<string, string>();
    const end = addUtcDays(day, 90);
    let warning = scan.warnings.find(isEarningsWarning);
    for (const { symbol, catalyst: legacy, nextEarnings: catalyst = legacy } of rows) {
        if (!catalyst || !isResearchCalendarSymbol(symbol)) continue;
        if (!isResearchCalendarDate(catalyst.date) || !inRange(catalyst.date, day, end)) {
            warning = EARNINGS_COVERAGE_PARTIAL_WARNING;
            continue;
        }
        dates.set(symbol, catalyst);
        if (scan.generatedAt.slice(0, 10) !== day) retainedAt.set(symbol, scan.generatedAt);
    }
    const pending = symbols.length > 0 && (!!warning || rows.some(row => row.nextEarnings === undefined) || scan.generatedAt.slice(0, 10) !== day);
    // A newer price ranking can have worse earnings coverage. Keep only still-current, overlapping estimates.
    if (pending && previous?.day === day) for (const symbol of symbols) {
        const prior = previous.dates.get(symbol);
        if (prior && !dates.has(symbol) && inRange(prior.date, day, end)) {
            dates.set(symbol, prior);
            retainedAt.set(symbol, previous.retainedAt.get(symbol) ?? previous.checkedAt);
        }
    }
    return { scan, day, symbols, dates, retainedAt, checkedAt: scan.generatedAt, pending, warning };
}

export function earlierEstimates(current: DiscoveryEarnings, refreshed?: Map<string, DiscoveryCatalyst>) {
    const retained = new Map<string, string>();
    for (const symbol of current.dates.keys()) {
        if (!refreshed?.has(symbol)) retained.set(symbol, current.retainedAt.get(symbol) ?? current.checkedAt);
    }
    return retained;
}

export function canReuseEarnings(state: DiscoveryEarnings, now: number) {
    const age = now - Date.parse(state.checkedAt);
    return !state.pending && !state.warning && !state.retainedAt.size
        && age >= -60_000 && age < 3_600_000 && state.day === new Date(now).toISOString().slice(0, 10);
}

export function calendarEarnings(current: DiscoveryEarnings, calendar: ResearchCalendarResponse): DiscoveryEarnings {
    const { discoveryEarnings, generatedAt, warnings } = calendar;
    const end = addUtcDays(current.day, 90);
    if (!discoveryEarnings || calendar.rangeDays !== 90 || generatedAt.slice(0, 10) !== current.day
        || Date.parse(generatedAt) < Date.parse(current.checkedAt)
        || calendar.events.length || calendar.macroEvents.length || warnings.some(w => w !== EARNINGS_COVERAGE_PARTIAL_WARNING)) {
        throw new Error('Discovery earnings unavailable.');
    }
    const supplied = new Map<string, DiscoveryCatalyst>();
    for (const event of discoveryEarnings) {
        if (!current.symbols.includes(event.symbol) || supplied.has(event.symbol) || event.type !== 'earnings'
            || event.market !== 'US' || !isEarningsSource(event.source) || event.sourceDate !== event.displayDate
            || !inRange(event.displayDate, current.day, end)) throw new Error('Unexpected Discovery earnings event.');
        supplied.set(event.symbol, {
            date: event.displayDate, type: 'earnings', source: event.source, timing: event.earningsTiming ?? 'time-not-supplied',
            fiscalQuarterEnding: null, epsForecast: null,
        });
    }
    // A complete empty result supersedes earlier estimates. A gap or failed read cannot do that.
    const dates = warnings.length ? new Map([...current.dates, ...supplied]) : supplied;
    const retainedAt = warnings.length ? earlierEstimates(current, supplied) : new Map<string, string>();
    return { ...current, dates, retainedAt, checkedAt: generatedAt, pending: false, warning: warnings[0] };
}

export function applyDiscoveryEarnings({ scan, dates, warning, day }: DiscoveryEarnings) {
    const enrich = <T extends QualityDiscoveryResult>(row: T): T => {
        const nextEarnings = dates.get(row.symbol) ?? null;
        return { ...row, nextEarnings, catalyst: nearTermCatalyst(nextEarnings, scan.generatedAt) };
    };
    const warnings = scan.warnings.filter(w => !isEarningsWarning(w));
    if (warning) warnings.push(warning);
    const data: DiscoveryResponse = {
        ...scan, warnings,
        candidates: scan.candidates.map(enrich), contenders: scan.contenders.map(enrich),
        emergingCandidates: scan.emergingCandidates.map(enrich), recoveryCandidates: scan.recoveryCandidates?.map(enrich),
    };
    const end = addUtcDays(day, 90);
    const events = [...dates].flatMap(([symbol, catalyst]) =>
        earningsEvent({ symbol, market: 'US' }, { ...catalyst, symbol }, day, end) ?? []);
    return { data, events };
}
