'use client';

import { useEffect, useMemo, useState } from 'react';
import { DISCOVERY_EARNINGS_UNAVAILABLE_WARNING, type DiscoveryResponse } from '../types/research-discovery';
import { applyDiscoveryEarnings, calendarEarnings, canReuseEarnings, earlierEstimates, scanEarnings, type DiscoveryEarnings } from './discovery-earnings';
import { readCalendar } from './use-calendar-read';
import { useReviewDay } from './use-review-day';

// Like the completed scan, only the anonymous result survives navigation within this document.
let lastSuccess: DiscoveryEarnings | undefined;

function initialEarnings(scan: DiscoveryResponse, day: string, previous?: DiscoveryEarnings) {
    if (lastSuccess?.scan === scan && lastSuccess.day === day) return lastSuccess;
    return scanEarnings(scan, day, previous ?? lastSuccess);
}

export function useDiscoveryEarnings(scan: DiscoveryResponse | null, linkedTicket = false) {
    const day = useReviewDay();
    const [state, setState] = useState(() => scan ? initialEarnings(scan, day) : undefined);
    if (scan && (scan !== state?.scan || day !== state.day)) setState(initialEarnings(scan, day, state));

    useEffect(() => {
        if (linkedTicket || !state?.pending || !scan || state.scan !== scan) return;
        const controller = new AbortController();
        const fail = () => setState({ ...state, retainedAt: earlierEstimates(state), pending: false, warning: DISCOVERY_EARNINGS_UNAVAILABLE_WARNING });
        const timer = setTimeout(() => { controller.abort(); fail(); }, 15_000);
        const query = new URLSearchParams({ range: '90', type: 'earnings', discoverySymbols: state.symbols.join(',') });
        void readCalendar(query.toString(), '[]', 90, controller.signal).then(calendar => {
            if (controller.signal.aborted) return;
            const next = calendarEarnings(state, calendar);
            if (!next.warning) lastSuccess = next;
            setState(next);
        }).catch(() => {
            if (!controller.signal.aborted) fail();
        }).finally(() => clearTimeout(timer));
        return () => { controller.abort(); clearTimeout(timer); };
    }, [scan, state, linkedTicket]);

    return useMemo(() => scan && state?.scan === scan && state.day === day && state.symbols.length ? {
        canReuse: (now: number) => canReuseEarnings(state, now),
        retainedAt: state.retainedAt,
        ...applyDiscoveryEarnings(state), total: state.symbols.length, pending: state.pending, warning: state.warning, checkedAt: state.checkedAt,
        retry: () => setState(current => current && !current.pending ? { ...current, pending: true } : current),
    } : undefined, [scan, day, state]);
}

export type DiscoveryEarningsRead = NonNullable<ReturnType<typeof useDiscoveryEarnings>>;
