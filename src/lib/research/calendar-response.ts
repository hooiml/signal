import {
    researchCalendarEventTypes,
    researchCalendarFreshness,
    researchCalendarEarningsTimings,
    researchCalendarRanges,
    researchMacroCategories,
    researchMacroIndicators,
    researchMacroReleaseStages,
    researchMacroSources,
    type ResearchCalendarEvent,
    type ResearchCalendarResponse,
    type ResearchMacroEvent,
    type ResearchMacroIndicator,
    type ResearchMacroReleaseStage,
} from '../types/research-calendar';
import { isResearchCalendarDate, ResearchCalendarInputError } from './calendar-input';
import { isEarningsSource } from '../types/research-discovery';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const parseEvent = (value: unknown): ResearchCalendarEvent => {
    if (!isRecord(value)) throw new ResearchCalendarInputError('Invalid research calendar event.');
    if (typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 120) throw new ResearchCalendarInputError('Invalid calendar event id.');
    if (typeof value.symbol !== 'string' || !/^[A-Z0-9.-]{1,15}$/.test(value.symbol)) throw new ResearchCalendarInputError('Invalid calendar event symbol.');
    if (value.market !== 'US' && value.market !== 'MY') throw new ResearchCalendarInputError('Invalid calendar event market.');
    if (typeof value.type !== 'string' || !researchCalendarEventTypes.includes(value.type as ResearchCalendarEvent['type'])) throw new ResearchCalendarInputError('Invalid calendar event type.');
    if (typeof value.title !== 'string' || value.title.length === 0 || value.title.length > 160) throw new ResearchCalendarInputError('Invalid calendar event title.');
    if (typeof value.detail !== 'string' || value.detail.length > 500) throw new ResearchCalendarInputError('Invalid calendar event detail.');
    if (typeof value.sourceDate !== 'string' || !isResearchCalendarDate(value.sourceDate)) throw new ResearchCalendarInputError('Invalid calendar event source date.');
    if (typeof value.displayDate !== 'string' || !isResearchCalendarDate(value.displayDate)) throw new ResearchCalendarInputError('Invalid calendar event display date.');
    if (value.timezone !== 'UTC') throw new ResearchCalendarInputError('Invalid calendar event timezone.');
    if (typeof value.freshness !== 'string' || !researchCalendarFreshness.includes(value.freshness as ResearchCalendarEvent['freshness'])) throw new ResearchCalendarInputError('Invalid calendar event freshness.');
    if (value.urgency !== 'action' && value.urgency !== 'upcoming') throw new ResearchCalendarInputError('Invalid calendar event urgency.');
    if (value.earningsTiming !== undefined && (value.type !== 'earnings' || typeof value.earningsTiming !== 'string' || !researchCalendarEarningsTimings.includes(value.earningsTiming as NonNullable<ResearchCalendarEvent['earningsTiming']>))) throw new ResearchCalendarInputError('Invalid earnings timing.');
    if (value.type === 'earnings' ? !isEarningsSource(value.source) || value.market !== 'US' : value.source !== 'Research journal') throw new ResearchCalendarInputError('Invalid calendar event source.');
    const target = typeof value.targetHref === 'string' ? /^\/research\?ticker=([A-Z0-9.-]+)(?:&market=(US|MY))?&tab=(overview&review=edit|events)$/.exec(value.targetHref) : null;
    if (!target || target[1] !== value.symbol || (target[2] !== undefined && target[2] !== value.market)
        || target[3] !== (value.type === 'earnings' ? 'events' : 'overview&review=edit')) throw new ResearchCalendarInputError('Invalid calendar event destination.');
    return value as ResearchCalendarEvent;
};

const parseMacroEvent = (value: unknown, today: string): ResearchMacroEvent => {
    if (!isRecord(value)) throw new ResearchCalendarInputError('Invalid macro calendar event.');
    if (typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 160) throw new ResearchCalendarInputError('Invalid macro event id.');
    if (value.market !== 'US' && value.market !== 'MY') throw new ResearchCalendarInputError('Invalid macro event market.');
    if (typeof value.category !== 'string' || !researchMacroCategories.includes(value.category as ResearchMacroEvent['category'])) throw new ResearchCalendarInputError('Invalid macro event category.');
    if (typeof value.title !== 'string' || value.title.length === 0 || value.title.length > 200) throw new ResearchCalendarInputError('Invalid macro event title.');
    if (typeof value.date !== 'string' || !isResearchCalendarDate(value.date)) throw new ResearchCalendarInputError('Invalid macro event date.');
    if (value.timeLabel !== null && (typeof value.timeLabel !== 'string' || value.timeLabel.length > 40)) throw new ResearchCalendarInputError('Invalid macro event release time.');
    if (typeof value.source !== 'string' || !researchMacroSources.includes(value.source as ResearchMacroEvent['source'])) throw new ResearchCalendarInputError('Invalid macro event source.');
    if (typeof value.sourceUrl !== 'string' || !/^https:\/\/(www\.federalreserve\.gov|www\.bls\.gov|www\.bea\.gov|open\.dosm\.gov\.my|www\.bnm\.gov\.my)\//.test(value.sourceUrl)) throw new ResearchCalendarInputError('Invalid macro event source URL.');
    if (typeof value.detail !== 'string' || value.detail.length > 500) throw new ResearchCalendarInputError('Invalid macro event detail.');
    if (!Array.isArray(value.trackedSymbols) || value.trackedSymbols.length > 50 || value.trackedSymbols.some((symbol) => typeof symbol !== 'string' || !/^[A-Z0-9.-]{1,15}$/.test(symbol))) throw new ResearchCalendarInputError('Invalid macro event tracked symbols.');
    if (value.indicator !== undefined && !researchMacroIndicators.includes(value.indicator as ResearchMacroIndicator)) throw new ResearchCalendarInputError('Invalid macro indicator.');
    if (value.releaseStage !== undefined && (value.indicator !== 'gdp' || !researchMacroReleaseStages.includes(value.releaseStage as ResearchMacroReleaseStage))) throw new ResearchCalendarInputError('Invalid macro release stage.');
    if (value.previousDate !== undefined && (typeof value.previousDate !== 'string' || !isResearchCalendarDate(value.previousDate) || value.previousDate >= value.date || value.previousDate >= today)) throw new ResearchCalendarInputError('Invalid previous macro release date.');
    return value as ResearchMacroEvent;
};

export const parseResearchCalendarResponse = (value: unknown): ResearchCalendarResponse => {
    if (!isRecord(value) || value.success !== true || !isRecord(value.data)) throw new ResearchCalendarInputError('Invalid research calendar response.');
    const data = value.data;
    if (typeof data.generatedAt !== 'string' || Number.isNaN(Date.parse(data.generatedAt))) throw new ResearchCalendarInputError('Invalid calendar generated timestamp.');
    if (typeof data.rangeDays !== 'number' || !researchCalendarRanges.includes(data.rangeDays as ResearchCalendarResponse['rangeDays'])) throw new ResearchCalendarInputError('Invalid calendar range.');
    if (data.timezone !== 'UTC') throw new ResearchCalendarInputError('Invalid calendar timezone.');
    if (!Array.isArray(data.events) || data.events.length > 250) throw new ResearchCalendarInputError('Invalid calendar event collection.');
    if (data.discoveryEarnings !== undefined && (!Array.isArray(data.discoveryEarnings) || data.discoveryEarnings.length > 50)) throw new ResearchCalendarInputError('Invalid discovery earnings collection.');
    const discoveryEarnings = data.discoveryEarnings?.map(parseEvent);
    if (discoveryEarnings?.some((event) => event.type !== 'earnings')) throw new ResearchCalendarInputError('Invalid discovery earnings event.');
    if (!Array.isArray(data.macroEvents) || data.macroEvents.length > 250) throw new ResearchCalendarInputError('Invalid macro event collection.');
    if (!Array.isArray(data.warnings) || data.warnings.some((warning) => typeof warning !== 'string')) throw new ResearchCalendarInputError('Invalid calendar warnings.');
    const generatedAt = new Date(data.generatedAt).toISOString();
    return {
        generatedAt,
        rangeDays: data.rangeDays as ResearchCalendarResponse['rangeDays'],
        timezone: 'UTC',
        events: data.events.map(parseEvent),
        ...(discoveryEarnings === undefined ? {} : { discoveryEarnings }),
        macroEvents: data.macroEvents.map((event) => parseMacroEvent(event, generatedAt.slice(0, 10))),
        warnings: data.warnings,
    };
};
