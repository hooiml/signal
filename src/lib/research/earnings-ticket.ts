import type { ResearchMarket } from '../types/research';
import type { ResearchCalendarCatalyst, ResearchCalendarEvent, ResearchCalendarInput, ResearchCalendarRange, ResearchCalendarResponse } from '../types/research-calendar';
import { addUtcDays, inRange, listingHref } from './calendar-reviews';
import { researchListingKey } from './listing-identity';
import { EARNINGS_COVERAGE_PARTIAL_WARNING, isEarningsSource } from '../types/research-discovery';
import { isResearchCalendarDate } from './calendar-input';

export type EarningsCalendarTarget = { symbol: string; market: ResearchMarket; date: string };

export function parseEarningsCalendarTarget(symbol: string | undefined, market: string | undefined, date: string | undefined): EarningsCalendarTarget | undefined {
    if (!symbol || !/^[A-Z0-9.-]{1,15}$/.test(symbol) || (market !== 'US' && market !== 'MY') || !date || !isResearchCalendarDate(date)) return undefined;
    return { symbol, market, date };
}

export function earningsCalendarInput(symbol: string, market: ResearchMarket): ResearchCalendarInput[] {
    return [{ symbol, market, nextReviewAt: null, lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: 30 }];
}

type CalendarListing = Pick<ResearchCalendarInput, 'symbol' | 'market'>;

export const earningsEvent = (input: CalendarListing, catalyst: ResearchCalendarCatalyst, start: string, end: string): ResearchCalendarEvent | null => {
    if (!inRange(catalyst.date, start, end)) return null;
    const timing = catalyst.timing === 'pre-market' ? 'Before market open' : catalyst.timing === 'after-hours' ? 'After market close' : 'Timing not supplied';
    return {
        id: `${researchListingKey(input.market, input.symbol)}:earnings:${catalyst.date}`,
        symbol: input.symbol,
        market: input.market,
        type: 'earnings',
        title: 'Earnings announcement',
        detail: `${timing}${catalyst.fiscalQuarterEnding ? ` · Fiscal quarter ${catalyst.fiscalQuarterEnding}` : ''}${catalyst.epsForecast ? ` · EPS forecast ${catalyst.epsForecast}` : ''}`,
        source: catalyst.source,
        sourceDate: catalyst.date,
        displayDate: catalyst.date,
        timezone: 'UTC',
        freshness: 'scheduled',
        urgency: 'upcoming',
        targetHref: `${listingHref(input)}&tab=events`,
        earningsTiming: catalyst.timing,
    };
};

// Calendar sends the optional quarter and forecast as display text alongside timing.
// Keep the provider's units and precision. The ticket already labels timing separately.
export function earningsTicketContext(detail: string) {
    return detail.split(' · ').filter(part => part.startsWith('Fiscal quarter ') || part.startsWith('EPS forecast ')).join(' · ');
}

export function earningsCalendarWindow(data: Pick<ResearchCalendarResponse, 'generatedAt' | 'rangeDays'>) {
    const start = data.generatedAt.slice(0, 10);
    return { start, end: addUtcDays(start, data.rangeDays) };
}

export function nextEarningsEvent(data: ResearchCalendarResponse, symbol: string, market: ResearchMarket, today: string, range: ResearchCalendarRange = 30) {
    if (data.rangeDays !== range || data.events.some(event => event.symbol !== symbol || event.market !== market || event.type !== 'earnings' || !isEarningsSource(event.source) || event.sourceDate !== event.displayDate)) throw new Error('Earnings response did not match the selected security.');
    const { end } = earningsCalendarWindow(data);
    const event = data.events.filter(event => event.displayDate >= today && event.displayDate <= end)
        .sort((a, b) => a.displayDate.localeCompare(b.displayDate))[0] ?? null;
    if (data.warnings.some((warning) => warning !== EARNINGS_COVERAGE_PARTIAL_WARNING)) throw new Error('Earnings coverage is temporarily unavailable.');
    if (!event && data.warnings.length) throw new Error(EARNINGS_COVERAGE_PARTIAL_WARNING);
    return event;
}

export function reviewDateAfterEarnings(earningsDate: string): string {
    const date = new Date(`${earningsDate}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
}

export const earningsTimingLabel = (timing?: string) => timing === 'pre-market' ? 'before open' : timing === 'after-hours' ? 'after close' : 'time not supplied';
