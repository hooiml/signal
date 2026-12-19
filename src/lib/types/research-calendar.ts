import type { ResearchMarket } from './research';
import type { EarningsSource } from './research-discovery';

export const researchCalendarRanges = [30, 90] as const;
export const researchCalendarEventTypes = ['review', 'earnings', 'stale'] as const;
export const researchCalendarFreshness = ['scheduled', 'overdue'] as const;
export const researchCalendarEarningsTimings = ['pre-market', 'after-hours', 'time-not-supplied'] as const;
export const researchMacroCategories = ['monetary-policy', 'inflation', 'employment', 'growth'] as const;
export const researchMacroSources = ['Federal Reserve', 'U.S. Bureau of Labor Statistics', 'U.S. Bureau of Economic Analysis', 'OpenDOSM', 'Bank Negara Malaysia'] as const;
export const researchMacroIndicators = ['cpi', 'jobs', 'gdp', 'pce'] as const;
export const researchMacroReleaseStages = ['advance', 'second', 'third'] as const;

export type ResearchCalendarRange = typeof researchCalendarRanges[number];
export type ResearchCalendarEventType = typeof researchCalendarEventTypes[number];
export type ResearchCalendarFreshness = typeof researchCalendarFreshness[number];
export type ResearchCalendarEarningsTiming = typeof researchCalendarEarningsTimings[number];
export type ResearchMacroCategory = typeof researchMacroCategories[number];
export type ResearchMacroSource = typeof researchMacroSources[number];
export type ResearchMacroIndicator = typeof researchMacroIndicators[number];
export type ResearchMacroReleaseStage = typeof researchMacroReleaseStages[number];
export type ResearchCalendarFilterValue = 'ALL';

export type ResearchCalendarInput = {
    readonly symbol: string;
    readonly market: ResearchMarket;
    readonly nextReviewAt: string | null;
    readonly lastReviewedAt: string | null;
    readonly reviewAgeDays: number | null;
    readonly earningsWithinDays: number | null;
};

export type ResearchCalendarCatalyst = {
    readonly symbol: string;
    readonly date: string;
    readonly type: 'earnings';
    readonly timing: ResearchCalendarEarningsTiming;
    readonly fiscalQuarterEnding: string | null;
    readonly epsForecast: string | null;
    readonly source: EarningsSource;
};

export type ResearchCalendarEvent = {
    readonly id: string;
    readonly symbol: string;
    readonly market: ResearchMarket;
    readonly type: ResearchCalendarEventType;
    readonly title: string;
    readonly detail: string;
    readonly source: 'Research journal' | EarningsSource;
    readonly sourceDate: string;
    readonly displayDate: string;
    readonly timezone: 'UTC';
    readonly freshness: ResearchCalendarFreshness;
    readonly urgency: 'action' | 'upcoming';
    readonly targetHref: string;
    readonly earningsTiming?: ResearchCalendarEarningsTiming;
};

export type ResearchMacroEvent = {
    readonly id: string;
    readonly market: ResearchMarket;
    readonly category: ResearchMacroCategory;
    readonly title: string;
    readonly date: string;
    readonly timeLabel: string | null;
    readonly source: ResearchMacroSource;
    readonly sourceUrl: string;
    readonly detail: string;
    readonly trackedSymbols: readonly string[];
    readonly indicator?: ResearchMacroIndicator;
    readonly releaseStage?: ResearchMacroReleaseStage;
    readonly previousDate?: string;
};

export type ResearchCalendarResponse = {
    readonly generatedAt: string;
    readonly rangeDays: ResearchCalendarRange;
    readonly timezone: 'UTC';
    readonly events: readonly ResearchCalendarEvent[];
    readonly discoveryEarnings?: readonly ResearchCalendarEvent[];
    readonly macroEvents: readonly ResearchMacroEvent[];
    readonly warnings: readonly string[];
};

export type ResearchCalendarQuery = {
    readonly rangeDays: ResearchCalendarRange;
    readonly market: ResearchMarket | ResearchCalendarFilterValue;
    readonly ticker: string | ResearchCalendarFilterValue;
    readonly type: ResearchCalendarEventType | ResearchCalendarFilterValue;
    readonly discoverySymbols?: readonly string[];
};
