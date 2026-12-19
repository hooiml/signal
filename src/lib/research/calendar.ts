import type {
    ResearchCalendarCatalyst,
    ResearchCalendarEvent,
    ResearchCalendarInput,
    ResearchCalendarQuery,
    ResearchCalendarRange,
    ResearchCalendarResponse,
    ResearchMacroEvent,
} from '../types/research-calendar';
import { earningsCoverageWarning, fetchUpcomingCatalysts, type UpcomingCatalysts } from './catalysts';
import { researchListingKey } from './listing-identity';
import { fetchResearchMacroCalendar } from './macro-calendar';

const utcDate = (date: Date): string => date.toISOString().slice(0, 10);

const addUtcDays = (date: string, days: number): string => {
    const value = new Date(`${date}T00:00:00.000Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return utcDate(value);
};

const inRange = (date: string, start: string, end: string): boolean => date >= start && date <= end;

type CalendarListing = Pick<ResearchCalendarInput, 'symbol' | 'market'>;

const listingHref = ({ symbol, market }: CalendarListing) => `/research?ticker=${encodeURIComponent(symbol)}&market=${market}`;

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

const earningsEvent = (input: CalendarListing, catalyst: ResearchCalendarCatalyst, start: string, end: string): ResearchCalendarEvent | null => {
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

const eventOrder = (left: ResearchCalendarEvent, right: ResearchCalendarEvent) =>
    left.displayDate.localeCompare(right.displayDate)
    || Number(right.urgency === 'action') - Number(left.urgency === 'action')
    || left.symbol.localeCompare(right.symbol)
    || left.type.localeCompare(right.type)
    || left.market.localeCompare(right.market);

export const filterResearchCalendarEvents = (
    events: readonly ResearchCalendarEvent[],
    filters: Pick<ResearchCalendarQuery, 'market' | 'ticker' | 'type'>,
): readonly ResearchCalendarEvent[] => events.filter((event) =>
    (filters.market === 'ALL' || event.market === filters.market)
    && (filters.ticker === 'ALL' || event.symbol === filters.ticker)
    && (filters.type === 'ALL' || event.type === filters.type));

export const buildResearchCalendar = ({ inputs, catalysts, macroEvents, now, rangeDays, warnings = [] }: {
    readonly inputs: readonly ResearchCalendarInput[];
    readonly catalysts: readonly ResearchCalendarCatalyst[];
    readonly macroEvents: readonly ResearchMacroEvent[];
    readonly now: Date;
    readonly rangeDays: ResearchCalendarRange;
    readonly warnings?: readonly string[];
}): ResearchCalendarResponse => {
    const start = utcDate(now);
    const end = addUtcDays(start, rangeDays);
    const usInputBySymbol = new Map(inputs.filter((input) => input.market === 'US').map((input) => [input.symbol, input]));
    const events: ResearchCalendarEvent[] = [];
    for (const input of inputs) {
        const review = scheduledReviewEvent(input, start, end);
        if (review) events.push(review);
        const stale = staleReviewEvent(input, start, end);
        if (stale) events.push(stale);
    }
    for (const catalyst of catalysts) {
        const input = usInputBySymbol.get(catalyst.symbol);
        if (!input) continue;
        const event = earningsEvent(input, catalyst, start, end);
        if (event) events.push(event);
    }
    const unique = [...new Map(events.map((event) => [event.id, event])).values()].sort(eventOrder);
    return {
        generatedAt: now.toISOString(),
        rangeDays,
        timezone: 'UTC',
        events: unique,
        macroEvents,
        warnings: [...new Set(warnings)].slice(0, 5),
    };
};

export const getResearchCalendar = async (
    inputs: readonly ResearchCalendarInput[],
    query: ResearchCalendarQuery,
    now = new Date(),
    catalystFetcher: typeof fetchUpcomingCatalysts = fetchUpcomingCatalysts,
    macroFetcher: typeof fetchResearchMacroCalendar = fetchResearchMacroCalendar,
): Promise<ResearchCalendarResponse> => {
    const earningsOnly = query.type === 'earnings';
    const selectedInputs = inputs.filter((input) =>
        (query.market === 'ALL' || input.market === query.market)
        && (query.ticker === 'ALL' || input.symbol === query.ticker));
    const savedSymbols = (query.type === 'ALL' || earningsOnly ? selectedInputs : [])
        .filter((input) => input.market === 'US' && input.earningsWithinDays !== null)
        .map((input) => input.symbol);
    const discoverySymbols = query.type === 'ALL' && query.market === 'ALL' && query.ticker === 'ALL' ? query.discoverySymbols : undefined;
    const usSymbols = [...new Set([...savedSymbols, ...(discoverySymbols ?? [])])];
    const emptyCatalysts: UpcomingCatalysts = { catalysts: new Map(), coverage: 'complete' };
    const [catalystResult, macroResult] = await Promise.allSettled([
        usSymbols.length > 0 ? catalystFetcher(usSymbols, query.rangeDays, now) : Promise.resolve(emptyCatalysts),
        earningsOnly ? Promise.resolve({ events: [], warnings: [] }) : macroFetcher(inputs, query.rangeDays, now),
    ]);
    const upcoming = catalystResult.status === 'fulfilled'
        ? catalystResult.value
        : { ...emptyCatalysts, coverage: 'unavailable' as const };
    const savedSymbolSet = new Set(savedSymbols);
    const catalysts: ResearchCalendarCatalyst[] = [...upcoming.catalysts.entries()]
        .filter(([symbol]) => savedSymbolSet.has(symbol)).map(([symbol, catalyst]) => ({ symbol, ...catalyst }));
    const earningsWarning = earningsCoverageWarning(upcoming.coverage);
    const macroEvents = macroResult.status === 'fulfilled' ? macroResult.value.events : [];
    const calendar = buildResearchCalendar({
        inputs: selectedInputs,
        catalysts,
        macroEvents,
        now,
        rangeDays: query.rangeDays,
        warnings: [
            ...(earningsWarning ? [earningsWarning] : []),
            ...(macroResult.status === 'rejected' ? ['Macro-event coverage is temporarily unavailable.'] : macroResult.value.warnings),
        ],
    });
    const start = utcDate(now);
    const end = addUtcDays(start, query.rangeDays);
    const discoveryEarnings = discoverySymbols?.flatMap((symbol) => {
        const catalyst = upcoming.catalysts.get(symbol);
        if (!catalyst) return [];
        const event = earningsEvent({ symbol, market: 'US' }, { symbol, ...catalyst }, start, end);
        return event ? [event] : [];
    }).sort(eventOrder);
    return {
        ...calendar,
        events: filterResearchCalendarEvents(calendar.events, query),
        macroEvents: calendar.macroEvents.filter((event) => query.market === 'ALL' || event.market === query.market),
        ...(discoveryEarnings ? { discoveryEarnings } : {}),
    };
};
