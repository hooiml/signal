import type { DiscoveryCatalyst } from '../types/research-discovery';
import { isResearchCalendarSymbol } from './calendar-input';
import { addUtcDays } from './calendar-reviews';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export type EarningsDay = {
    date: string;
    fetchedAt: number;
    rows: [string, DiscoveryCatalyst][];
};

// A failed day must not be cached as an empty one. Carry usable siblings past the cache.
export class IncompleteWeek extends Error {
    constructor(readonly days: EarningsDay[]) {
        super('Fizland returned an incomplete earnings week.');
    }
}

const parseDay = (day: unknown, date: string): EarningsDay | null => {
    if (!isRecord(day) || day.date !== date || day.failed !== false || !Array.isArray(day.events)
        || typeof day.fetchedAt !== 'string') return null;
    const fetchedAt = Date.parse(day.fetchedAt);
    if (!Number.isFinite(fetchedAt) || new Date(fetchedAt).toISOString() !== day.fetchedAt) return null;
    const rows: EarningsDay['rows'] = [];
    for (const event of day.events) {
        if (!isRecord(event) || event.date !== date || typeof event.ticker !== 'string'
            || !isResearchCalendarSymbol(event.ticker) || event.fetchedAt !== day.fetchedAt
            || (event.status !== 'estimated' && event.status !== 'confirmed')
            || (event.session !== 'before' && event.session !== 'after' && event.session !== 'unknown')
            || (event.epsForecast !== null && !Number.isFinite(event.epsForecast))) return null;
        rows.push([event.ticker, {
            type: 'earnings', date, source: 'Fizland earnings calendar',
            timing: event.session === 'before' ? 'pre-market' : event.session === 'after' ? 'after-hours' : 'time-not-supplied',
            fiscalQuarterEnding: null,
            epsForecast: event.epsForecast === null ? null : String(event.epsForecast),
        }]);
    }
    return { date, fetchedAt, rows };
};

export const fetchFizlandWeek = async (start: string, signal: AbortSignal): Promise<EarningsDay[]> => {
    const response = await fetch(`https://fizland.com/api/report-calendar?start=${start}`, {
        headers: { Accept: 'application/json' }, cache: 'no-store', signal,
    });
    if (!response.ok) throw new Error(`Fizland earnings calendar failed (${response.status}).`);
    const payload: unknown = await response.json();
    signal.throwIfAborted();
    if (!isRecord(payload) || payload.start !== start || !Array.isArray(payload.days) || payload.days.length !== 7) {
        throw new Error('Invalid Fizland earnings week.');
    }
    const days = payload.days.map((day, index) => parseDay(day, addUtcDays(start, index))).filter(day => day !== null);
    if (days.length !== 7) throw new IncompleteWeek(days);
    return days;
};
