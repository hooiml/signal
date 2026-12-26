'use client';

import type { ResearchMarket } from '../types/research';
import { earningsCalendarInput, earningsCalendarWindow } from './earnings-ticket';
import { researchPanelCoverage } from './reading-display';
import { useCalendarRead } from './use-calendar-read';

export function useListingEarnings(symbol: string | null, market: ResearchMarket, today = new Date().toISOString().slice(0, 10)) {
    const supported = researchPanelCoverage(market).earningsDates;
    const query = supported && symbol ? `range=30&type=earnings&market=${market}&ticker=${encodeURIComponent(symbol)}` : null;
    const body = symbol ? JSON.stringify(earningsCalendarInput(symbol, market)) : '[]';
    const read = useCalendarRead(query, body, 30, symbol ? { symbol, market, today } : undefined);
    const current = !query || read.pending ? null : {
        calendarWindow: read.data && !read.error ? earningsCalendarWindow(read.data) : null,
        event: read.event, failed: !!read.error, timedOut: read.error === 'timeout',
        partial: read.error === 'partial' || !!read.data?.warnings.length,
    };
    return { supported, current, retry: read.retry };
}

export type ListingEarnings = ReturnType<typeof useListingEarnings>;
