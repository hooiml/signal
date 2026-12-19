import type { ResearchChart, ResearchChartProvenance } from '../types/research-snapshot';
import { isResearchCalendarDate } from './calendar-input';
import { researchPriceCurrency } from './price-format';

const record = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;

function chartExchangeTimezone(value: unknown): string | null {
    if (typeof value !== 'string' || !/^(?:UTC|[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)$/.test(value)) return null;
    try {
        new Intl.DateTimeFormat('en', { timeZone: value });
        return value;
    } catch {
        return null;
    }
}

const calendarDate = (value: unknown): value is string => typeof value === 'string'
    && isResearchCalendarDate(value);

export function splitCalendarStart(endDate: string) {
    const month = new Date(endDate);
    month.setUTCMonth(month.getUTCMonth() - 3, 1);
    return month.toISOString().slice(0, 10);
}

export function coversSplitPeriod(
    dates: readonly string[] | undefined, coverage: ResearchChartProvenance['splits']['coverage'] | undefined,
    start: string, end: string,
) {
    return !!coverage && Array.isArray(dates) && calendarDate(start) && calendarDate(end)
        && calendarDate(coverage.startDate) && calendarDate(coverage.endDate)
        && coverage.startDate <= start && start <= end && end <= coverage.endDate
        && dates.every(date => calendarDate(date) && coverage.startDate <= date && date <= coverage.endDate);
}

const isoTimestamp = (value: unknown): value is string => typeof value === 'string'
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

function readSession(value: unknown, points: ResearchChart['points']): ResearchChartProvenance['regularSession'] {
    const { date, startsAt, endsAt, confirmedAt } = record(value) ?? {};
    const latest = points.at(-1);
    if (!calendarDate(date) || !isoTimestamp(startsAt) || !isoTimestamp(endsAt)
        || !startsAt.startsWith(date) || !endsAt.startsWith(date) || startsAt >= endsAt
        || latest?.time !== date || latest.close <= 0 || points.filter(point => point.time === date).length !== 1) return null;
    return { date, startsAt, endsAt, confirmedAt: isoTimestamp(confirmedAt)
        && confirmedAt.startsWith(date) && confirmedAt >= endsAt ? confirmedAt : null };
}

function readSplits(value: unknown): ResearchChartProvenance['splits'] {
    const splits = record(value);
    const inputDates: unknown[] | null = Array.isArray(splits?.dates) ? splits.dates : null;
    const dates = inputDates?.filter(calendarDate) ?? [];
    const { startDate, endDate } = record(splits?.coverage) ?? {};
    const source = splits?.source;
    const coverage = inputDates?.length === dates.length && calendarDate(startDate) && calendarDate(endDate)
        && (source === undefined || (source === 'Nasdaq split calendar' && startDate >= splitCalendarStart(endDate)))
        && coversSplitPeriod(dates, { startDate, endDate }, startDate, endDate) ? { startDate, endDate } : null;
    return { dates: [...new Set(dates)].sort(), coverage, ...(source === 'Nasdaq split calendar' && { source }) };
}

/** Invalid optional metadata should never discard otherwise valid daily prices. */
export function readResearchChartProvenance(value: unknown, points: ResearchChart['points']): ResearchChartProvenance | undefined {
    const input = record(value);
    if (input?.source !== 'Yahoo Finance') return undefined;
    return {
        source: input.source,
        currency: researchPriceCurrency(input.currency),
        exchangeTimezone: chartExchangeTimezone(input.exchangeTimezone),
        regularSession: readSession(input.regularSession, points),
        splits: readSplits(input.splits),
    };
}
