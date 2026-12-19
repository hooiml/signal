'use client';

import { useEffect, useState } from 'react';
import type { ResearchMarket } from '../types/research';
import type { ResearchCalendarEvent } from '../types/research-calendar';
import { parseResearchCalendarResponse } from './calendar-response';
import { earningsCalendarInput, nextEarningsEvent } from './earnings-ticket';
import { researchPanelCoverage } from './reading-display';

export function useListingEarnings(symbol: string | null, market: ResearchMarket, today?: string) {
    const supported = researchPanelCoverage(market).earningsDates;
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<{ key: string; event: ResearchCalendarEvent | null; failed: boolean } | null>(null);
    const key = `${market}:${symbol}:${attempt}:${today ?? ''}`;
    // Leaving Overview cancels the read. Returning starts with a pending ticket.
    if (!symbol && result) setResult(null);

    useEffect(() => {
        if (!supported || !symbol) return;
        const controller = new AbortController();
        const fail = () => setResult({ key, event: null, failed: true });
        const timeout = setTimeout(() => { controller.abort(); fail(); }, 15_000);
        fetch(`/api/research/calendar?range=30&type=earnings&market=${market}&ticker=${encodeURIComponent(symbol)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(earningsCalendarInput(symbol, market)), signal: controller.signal,
        }).then(async response => {
            if (!response.ok) throw new Error('Earnings request failed.');
            return parseResearchCalendarResponse(await response.json());
        }).then(data => {
            if (controller.signal.aborted) return;
            const event = nextEarningsEvent(data, symbol, market, today ?? new Date().toISOString().slice(0, 10));
            setResult({ key, event, failed: false });
        }).catch(() => { if (!controller.signal.aborted) fail(); })
            .finally(() => clearTimeout(timeout));
        return () => { clearTimeout(timeout); controller.abort(); };
    }, [key, market, supported, symbol, today]);

    return { supported, current: symbol && result?.key === key ? result : null, retry: () => setAttempt(value => value + 1) };
}

export type ListingEarnings = ReturnType<typeof useListingEarnings>;
