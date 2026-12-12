import { useEffect, useState } from 'react';
import { isResearchCalendarSymbol } from '@/lib/research/calendar-input';
import { parseResearchCalendarResponse } from '@/lib/research/calendar-response';
import { earningsCalendarInput } from '@/lib/research/earnings-ticket';
import { latestFilingReviewDay } from '@/lib/research/filings-since-review';
import { checkedSavedListings } from '@/lib/research/listing-identity';
import { readRecentSecFilings } from '@/lib/research/sec-filing-selection';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { V9AlertsScanState } from './useV9AlertsScan';

export type BriefWorkspace = {
    records: readonly ResearchRecord[] | null;
    access: 'checking' | 'unavailable' | 'owner' | 'guest';
    utcDay: string;
    holdings: PortfolioHoldingsLoadResult | null;
    alerts: V9AlertsScanState;
};

async function readEarnings(symbols: string[], signal: AbortSignal) {
    const response = await fetch('/api/research/calendar?range=30&type=earnings&market=US', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
        body: JSON.stringify(symbols.flatMap(symbol => earningsCalendarInput(symbol, 'US'))),
    });
    if (!response.ok) throw new Error('Calendar unavailable');
    return parseResearchCalendarResponse(await response.json());
}

const readFilings = (symbols: string[], signal: AbortSignal) =>
    Promise.all(symbols.map(async symbol => ({ symbol, result: await readRecentSecFilings(symbol, signal) })));

// Keep the last settled public read across dismissal and market switches. Never poll a closed brief.
function useBriefRead<T>(enabled: boolean, scope: string, listings: string, read: (symbols: string[], signal: AbortSignal) => Promise<T>) {
    const [result, setResult] = useState<{ key: string; data: T | null } | null>(null);
    const key = scope + ':' + listings;
    const current = result?.key === key ? result : null;
    useEffect(() => {
        if (!enabled || !listings || current) return;
        const controller = new AbortController();
        let cancelled = false;
        const timeout = window.setTimeout(() => controller.abort(), 15_000);
        read(listings.split(','), controller.signal)
            .then(data => { if (!cancelled) setResult({ key, data }); })
            .catch(() => { if (!cancelled) setResult({ key, data: null }); })
            .finally(() => window.clearTimeout(timeout));
        return () => {
            cancelled = true;
            window.clearTimeout(timeout);
            controller.abort();
        };
    }, [current, enabled, key, listings, read]);
    return { data: current?.data, loading: enabled && !!listings && !current, retry: () => setResult(null) };
}

export function useBriefEvidence({ records, access, utcDay }: BriefWorkspace, market: ResearchMarket | null, day: string, online: boolean) {
    const saved = market && (access === 'owner' || access === 'guest') ? checkedSavedListings(records ?? []) : [];
    const us = market === 'US' ? saved.filter(record => record.market === 'US' && isResearchCalendarSymbol(record.symbol)) : [];
    const earnings = us.filter(record => record.monitoringRules.earningsWithinDays !== null);
    const reviews = new Map<string, string>();
    if (access === 'owner') for (const record of us) {
        const reviewed = latestFilingReviewDay(record.reviewHistory, utcDay);
        if (reviewed) reviews.set(record.symbol, reviewed);
    }
    const enabled = online && market === 'US' && !!day;
    const scope = `${access}:${day}:${utcDay}`;
    // Selection uses saved order only. Holdings must never determine which symbols leave the device.
    const calendar = useBriefRead(enabled, scope, earnings.map(record => record.symbol).join(','), readEarnings);
    const filings = useBriefRead(enabled, scope, [...reviews.keys()].slice(0, 3).join(','), readFilings);
    return { saved, reviews, calendar, filings };
}
