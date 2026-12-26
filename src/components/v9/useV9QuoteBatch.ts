'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createQuoteReader, quoteBody } from './workspace-quotes';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchQuoteBatchResult } from '@/lib/types/research-quote';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';

export type V9QuoteBatchStatus = 'idle' | 'loading' | 'ready' | 'error';

export type V9QuoteBatchState = {
    readonly quotes: ReadonlyMap<string, ResearchSnapshot['quote']>;
    readonly results: readonly ResearchQuoteBatchResult[];
    readonly status: V9QuoteBatchStatus;
    readonly error: string;
    readonly fetchedAt: string | null;
    readonly stale?: boolean;
    readonly retry: () => void;
};

/**
 * Shared quote hydration for Portfolio, Watchlist and the visible desktop sidebar.
 * Requests quotes strictly for saved watchlist records (capped at 50) without exposing local holdings.
 */
export function useV9QuoteBatch(
    records: readonly ResearchRecord[] | null,
    enabled: boolean,
    scope?: string,
    surface?: string,
): V9QuoteBatchState {
    const [attempt, setAttempt] = useState(0);
    const cacheScope = records?.length ? scope : undefined;
    const reader = useMemo(() => createQuoteReader(!!cacheScope), [cacheScope]);
    const body = useMemo(() => enabled ? quoteBody(records) : '', [enabled, records]);
    const visit = useMemo(() => ({ body, attempt, reader, surface }), [body, attempt, reader, surface]);
    const [result, setResult] = useState<{
        readonly visit: typeof visit;
        readonly results: readonly ResearchQuoteBatchResult[];
        readonly fetchedAt: string | null;
        readonly error: string;
        readonly stale?: boolean;
    } | null>(null);

    useEffect(() => {
        if (!visit.body) return;
        let active = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const request = visit.reader.read(visit.body);
        request.promise.then(({ results, fetchedAt, expires }) => {
            if (!active) return;
            const remaining = expires - Date.now();
            const next = { visit, results, fetchedAt, error: '' };
            setResult({ ...next, stale: !!cacheScope && remaining <= 0 });
            if (cacheScope && remaining > 0) {
                timer = setTimeout(() => {
                    if (active) setResult({ ...next, stale: true });
                }, remaining);
            }
        }).catch(() => {
            if (active) setResult({ visit, results: [], fetchedAt: null, error: 'Live quotes are temporarily unavailable.' });
        });
        return () => {
            active = false;
            clearTimeout(timer);
            request.release();
        };
    }, [visit, cacheScope]);

    const current = body && result?.visit === visit ? result : null;
    const status: V9QuoteBatchStatus = !body
        ? 'idle'
        : !current
            ? 'loading'
            : current.error
                ? 'error'
                : 'ready';

    const results = current?.results;
    const quotes = useMemo(() => {
        const map = new Map<string, ResearchSnapshot['quote']>();
        for (const item of results ?? []) {
            if (item.success) {
                map.set(`${item.data.market}:${item.data.symbol}`, item.data.quote);
            }
        }
        return map;
    }, [results]);

    const retry = useCallback(() => {
        reader.clear();
        setAttempt(value => value + 1);
    }, [reader]);

    return {
        quotes,
        results: current?.results ?? [],
        status,
        error: current?.error ?? '',
        fetchedAt: current?.fetchedAt ?? null,
        stale: current?.stale,
        retry,
    };
}
