import { isResearchCalendarSymbol } from '../research/calendar-input';
import { addUtcDays } from '../research/calendar-reviews';
import { researchListingKey } from '../research/listing-identity';
import type { ResearchMarket, ResearchRecord } from '../types/research';
import type { ResearchCalendarEvent } from '../types/research-calendar';
import { isEarningsSource } from '../types/research-discovery';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { portfolioSector } from './holding-sector';
import { groupPortfolioHoldingsByStock, type PortfolioActualCurrencySummary, type PortfolioReconciledHolding } from './holdings';

type Calendar = {
    today: string;
    events: readonly ResearchCalendarEvent[];
    unavailable?: ReadonlySet<string>;
    partial?: ReadonlySet<string>;
};

export function earningsExposure(calendar: Calendar, days: 7 | 14 | 30, records: readonly ResearchRecord[],
    rows: readonly PortfolioReconciledHolding[], summaries: readonly PortfolioActualCurrencySummary[],
    quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>) {
    const lastDay = addUtcDays(calendar.today, days - 1);
    // Keep later dates so a known date outside the window is distinct from a missing date.
    const nextByListing = new Map<string, ResearchCalendarEvent>();
    for (const event of calendar.events) {
        if (event.type !== 'earnings' || !isEarningsSource(event.source) || event.market !== 'US'
            || event.sourceDate !== event.displayDate || event.sourceDate < calendar.today) continue;
        const key = researchListingKey(event.market, event.symbol);
        const previous = nextByListing.get(key);
        if (!previous || event.sourceDate < previous.sourceDate) nextByListing.set(key, event);
    }
    function coverageGap(market: ResearchMarket, record: ResearchRecord | null, event: ResearchCalendarEvent | undefined) {
        if (market !== 'US') return 'market outside Calendar coverage';
        if (!record) return 'no saved match';
        const { symbol } = record;
        if (record.monitoringRules.earningsWithinDays === null) return 'earnings monitoring off';
        if (!isResearchCalendarSymbol(symbol)) return 'symbol outside Calendar coverage';
        if (calendar.unavailable?.has(symbol)) return 'Calendar request failed';
        if (calendar.partial?.has(symbol) && (!event || event.sourceDate > lastDay)) return 'Calendar coverage incomplete';
        if (!event) return 'no earnings date supplied';
    }

    const watchlistOnly = new Map(records.map(record => [researchListingKey(record.market, record.symbol), record]));
    const currencies = summaries.flatMap(summary => {
        const groups = groupPortfolioHoldingsByStock(rows.filter(row => row.holding.currency === summary.currency));
        if (!groups.size) return [];
        const gaps: string[] = [];
        const reporting = [];
        const sectors = new Map<string, number>();
        let reportingValue = 0;
        for (const positions of groups.values()) {
            const { holding, researchRecord } = positions[0];
            const key = researchListingKey(holding.market, holding.symbol);
            watchlistOnly.delete(key);
            const event = nextByListing.get(key);
            const gap = coverageGap(holding.market, researchRecord, event);
            if (gap) gaps.push(`${key} · ${gap}`);
            if (gap || !event || event.sourceDate > lastDay) continue;
            const sector = portfolioSector(holding.market, holding.symbol, quotes?.get(key));
            const priced = positions.flatMap(row => row.marketValue === null ? [] : [Math.round(row.marketValue * 100)]);
            const value = priced.length ? priced.reduce((sum, cents) => sum + cents, 0) / 100 : null;
            reporting.push({ event, name: researchRecord?.companyName || holding.symbol, sector, value });
            if (value !== null) {
                reportingValue += value;
                sectors.set(sector, (sectors.get(sector) ?? 0) + value);
            }
        }
        reporting.sort((a, b) => a.event.sourceDate.localeCompare(b.event.sourceDate) || a.event.symbol.localeCompare(b.event.symbol));
        const hasShare = summary.knownMarketValue > 0 && (reportingValue > 0 || (!summary.missingMarketValues && !gaps.length));
        return [{ summary, reporting, reportingValue, hasShare, gaps, sectors: [...sectors].sort((a, b) => b[1] - a[1]) }];
    });
    const watchlist = { total: watchlistOnly.size, reporting: 0, gaps: 0 };
    for (const [key, record] of watchlistOnly) {
        const event = nextByListing.get(key);
        if (coverageGap(record.market, record, event)) watchlist.gaps++;
        else if (event && event.sourceDate <= lastDay) watchlist.reporting++;
    }
    return { lastDay, nextByListing, currencies, watchlist };
}
