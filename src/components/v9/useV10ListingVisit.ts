import { useEffect, useMemo, useState } from 'react';
import { isEarningsSource } from '@/lib/types/research-discovery';
import type { ResearchMarket } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import type { ListingEarnings } from '@/lib/research/use-listing-earnings';
import {
    listingVisitChanges, listingVisitReading,
    previousListingVisit, recordListingVisit, type ListingVisit,
} from '@/lib/research/v10-listing-visit';

type VisitBaseline = { previous: ListingVisit | null; available: boolean };

export function useV10ListingVisit(enabled: boolean, overview: boolean, symbol: string, market: ResearchMarket, snapshot: ResearchSnapshot | null,
    equity: boolean, now: number, earnings: ListingEarnings, chart?: ResearchSnapshot['chart']) {
    const [baseline, setBaseline] = useState<VisitBaseline | null>(null);
    const calendar = earnings.current;
    const event = calendar?.event;
    const date = event?.symbol === symbol && event.market === market && event.type === 'earnings'
        && event.sourceDate === event.displayDate ? event.displayDate : null;
    const source = date && isEarningsSource(event?.source) ? event.source : null;
    const timing = event?.earningsTiming;
    const isEmpty = event === null;
    const calendarReady = earnings.supported && !!calendar && !calendar.failed && !calendar.partial;

    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        // Read the previous visit once. The comparison stays fixed while this listing is open.
        queueMicrotask(() => {
            if (cancelled) return;
            try {
                setBaseline({ previous: previousListingVisit(window.sessionStorage, { market, symbol }, Date.now()), available: true });
            } catch {
                setBaseline({ previous: null, available: false });
            }
        });
        return () => { cancelled = true; };
    }, [enabled, market, symbol]);

    const current = useMemo(() => {
        if (!enabled || !overview || !snapshot || snapshot.symbol !== symbol || snapshot.market !== market) return null;
        const estimate = calendarReady && date && source
            ? { date, source, ...(timing === 'pre-market' || timing === 'after-hours' ? { timing } : {}) }
            : calendarReady && isEmpty ? null : undefined;
        return listingVisitReading(snapshot, equity, now, estimate);
    }, [calendarReady, date, enabled, equity, isEmpty, market, now, overview, snapshot, source, symbol, timing]);

    useEffect(() => {
        if (!current || !baseline?.available) return;
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return;
            try {
                recordListingVisit(window.sessionStorage, current);
            } catch {
                setBaseline({ previous: baseline.previous, available: false });
            }
        });
        return () => { cancelled = true; };
    }, [baseline, current]);

    const previous = baseline?.previous ?? null;
    const comparison = previous && current && snapshot && listingVisitChanges(previous, current, chart ?? snapshot.chart);
    return { previous, current, comparison, available: baseline?.available ?? null };
}

export type V10ListingVisit = ReturnType<typeof useV10ListingVisit>;
