'use client';

import { useEffect, useState } from 'react';
import type { ResearchMarket } from '../types/research';
import type { ResearchCalendarRange, ResearchCalendarResponse } from '../types/research-calendar';
import { EARNINGS_COVERAGE_PARTIAL_WARNING } from '../types/research-discovery';
import { parseResearchCalendarResponse } from './calendar-response';
import { nextEarningsEvent } from './earnings-ticket';

type ReadResult = {
    key: string;
    attempt: number;
    data: ResearchCalendarResponse | null;
    event?: ResearchCalendarResponse['events'][number] | null;
    error: 'timeout' | 'unavailable' | 'partial' | null;
};

export async function readCalendar(query: string, body: string, range: ResearchCalendarRange, signal: AbortSignal) {
    const response = await fetch(`/api/research/calendar?${query}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal,
    });
    if (!response.ok) throw new Error('Calendar request failed.');
    const data = parseResearchCalendarResponse(await response.json());
    if (data.rangeDays !== range) throw new Error('Unexpected calendar range.');
    return data;
}

export function useCalendarRead(query: string | null, body: string, range: ResearchCalendarRange,
    listing?: { symbol: string; market: ResearchMarket; today: string }) {
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<ReadResult | null>(null);
    const { symbol, market, today } = listing ?? {};
    const key = `${query}:${body}:${today ?? ''}`;
    if (result && result.key !== key) setResult(null);
    useEffect(() => {
        if (!query) return;
        const controller = new AbortController();
        const fail = (error: NonNullable<ReadResult['error']>) => setResult(previous => ({
            key, attempt, data: previous?.key === key ? previous.data : null, error,
        }));
        const timeout = setTimeout(() => {
            controller.abort();
            fail('timeout');
        }, 15_000);
        async function read(query: string) {
            try {
                const data = await readCalendar(query, body, range, controller.signal);
                const event = symbol && market && today ? nextEarningsEvent(data, symbol, market, today, range) : null;
                if (!controller.signal.aborted) setResult({ key, attempt, data, event, error: null });
            } catch (error) {
                if (!controller.signal.aborted) {
                    fail(error instanceof Error && error.message === EARNINGS_COVERAGE_PARTIAL_WARNING ? 'partial' : 'unavailable');
                }
            } finally {
                clearTimeout(timeout);
            }
        }
        void read(query);
        return () => { clearTimeout(timeout); controller.abort(); };
    }, [key, attempt, query, body, range, symbol, market, today]);

    const current = result?.key === key ? result : null;
    const pending = !!query && current?.attempt !== attempt;
    return { data: current?.data, event: current?.event, pending, error: pending ? null : current?.error, retry: () => setAttempt(value => value + 1) };
}
