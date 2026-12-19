import type { ResearchCalendarEvent, ResearchCalendarInput } from '../types/research-calendar';
import { researchListingKey } from './listing-identity';

export const utcDate = (date: Date): string => date.toISOString().slice(0, 10);

export const addUtcDays = (date: string, days: number): string => {
    const value = new Date(`${date}T00:00:00.000Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return utcDate(value);
};

export const inRange = (date: string, start: string, end: string): boolean => date >= start && date <= end;

type CalendarListing = Pick<ResearchCalendarInput, 'symbol' | 'market'>;

export const listingHref = ({ symbol, market }: CalendarListing) => `/research?ticker=${encodeURIComponent(symbol)}&market=${market}`;

const scheduledReviewEvent = (input: ResearchCalendarInput, start: string, end: string): ResearchCalendarEvent | null => {
    const sourceDate = input.nextReviewAt;
    if (sourceDate === null) return null;
    const overdue = sourceDate < start;
    const displayDate = overdue ? start : sourceDate;
    if (!inRange(displayDate, start, end)) return null;
    return {
        id: `${researchListingKey(input.market, input.symbol)}:review:${sourceDate}`,
        symbol: input.symbol,
        market: input.market,
        type: 'review',
        title: overdue ? 'Scheduled review overdue' : 'Scheduled research review',
        detail: overdue ? `The review scheduled for ${sourceDate} still needs attention.` : 'Review the thesis, valuation, invalidation, and saved decision.',
        source: 'Research journal',
        sourceDate,
        displayDate,
        timezone: 'UTC',
        freshness: overdue ? 'overdue' : 'scheduled',
        urgency: overdue ? 'action' : 'upcoming',
        targetHref: `${listingHref(input)}&tab=overview&review=edit`,
    };
};

const staleReviewEvent = (input: ResearchCalendarInput, start: string, end: string): ResearchCalendarEvent | null => {
    if (input.reviewAgeDays === null || input.lastReviewedAt === null) return null;
    const sourceDate = addUtcDays(input.lastReviewedAt, input.reviewAgeDays);
    if (sourceDate >= start) return null;
    const displayDate = start;
    if (!inRange(displayDate, start, end)) return null;
    return {
        id: `${researchListingKey(input.market, input.symbol)}:stale:${sourceDate}`,
        symbol: input.symbol,
        market: input.market,
        type: 'stale',
        title: 'Research review is stale',
        detail: `The ${input.reviewAgeDays}-day review deadline passed on ${sourceDate}.`,
        source: 'Research journal',
        sourceDate,
        displayDate,
        timezone: 'UTC',
        freshness: 'overdue',
        urgency: 'action',
        targetHref: `${listingHref(input)}&tab=overview&review=edit`,
    };
};

export function calendarReviewEvents(inputs: readonly ResearchCalendarInput[], start: string, end: string) {
    const events: ResearchCalendarEvent[] = [];
    for (const input of inputs) {
        const review = scheduledReviewEvent(input, start, end);
        if (review) events.push(review);
        const stale = staleReviewEvent(input, start, end);
        if (stale) events.push(stale);
    }
    return events;
}
