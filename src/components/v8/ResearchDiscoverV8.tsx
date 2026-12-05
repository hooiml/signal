'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { parseDiscoveryResponseV6 } from '@/components/v6/research-discovery-response-v6';
import type { DiscoveryResponse } from '@/lib/types/research-discovery';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { ResearchAlertsV8 } from './ResearchAlertsV8';
import { ResearchCalendarV8 } from './ResearchCalendarV8';
import { ResearchEarlyTrendsV8 } from './ResearchEarlyTrendsV8';
import { ResearchPickerV8 } from './ResearchPickerV8';
import { ResearchTrendingV8, ScanStatus } from './ResearchTrendingV8';
import { discoverViews, type DiscoverView } from './discover-view';
import { retrievedAt } from './research-v8-connected-data';
import styles from './research-discover-v8.module.css';
import type { EarningsCalendarTarget } from '@/lib/research/earnings-ticket';
import type { ScanParams } from '@/components/v9/discover-scan-navigation';

const labels: Record<DiscoverView, string> = { trending: 'Trending', early: 'Early trends', picker: 'Stock Picker', calendar: 'Calendar', alerts: 'Alerts' };

export type DiscoveryScan = { data: DiscoveryResponse | null; error: string; retry: () => void };

// Retain one validated public scan across client-side navigation in this document.
let lastCompletedScan: DiscoveryResponse | null = null;
type ScanState = Omit<DiscoveryScan, 'retry'> & { status: 'checking' | 'ready' | 'unchanged' | 'newer' | 'failed' };

function useDiscoveryScan(enabled: boolean) {
    const [scan, setScan] = useState<ScanState>(() => ({ data: lastCompletedScan, status: 'checking', error: '' }));
    const request = useRef<AbortController | null>(null);
    const check = useCallback(async () => {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        const previous = lastCompletedScan;
        setScan({ data: previous, status: 'checking', error: '' });
        try {
            const response = await fetch('/api/research/discovery', { signal: controller.signal });
            const payload: unknown = await response.json();
            if (!response.ok) {
                const message = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
                    ? payload.error : 'The trend scan is unavailable.';
                throw new Error(message || 'The trend scan is unavailable.');
            }
            const incoming = parseDiscoveryResponseV6(payload);
            const generated = Date.parse(incoming.generatedAt);
            if (!Number.isFinite(generated)) throw new Error('The scan date is unavailable.');
            if (controller.signal.aborted) return;
            if (!lastCompletedScan || generated > Date.parse(lastCompletedScan.generatedAt)) lastCompletedScan = incoming;
            const data = lastCompletedScan;
            const status = previous === null ? 'ready' : data === previous ? 'unchanged' : 'newer';
            setScan({ data, status, error: '' });
        } catch (cause) {
            if (!controller.signal.aborted) setScan({
                data: lastCompletedScan, status: 'failed',
                error: cause instanceof Error ? cause.message : 'The trend scan is unavailable.',
            });
        } finally {
            if (request.current === controller) request.current = null;
        }
    }, []);
    useEffect(() => {
        if (!enabled) return;
        void check();
        return () => {
            request.current?.abort();
            request.current = null;
        };
    }, [enabled, check]);
    return { ...scan, retry: check };
}

export function ResearchDiscoverV8({ initialView, activeView, scanParams, onViewChange, calendarTarget, defaultOpen, embedded = false, records, workspace, onSelect, onSaveToWatchlist }: { initialView?: DiscoverView; activeView?: DiscoverView; scanParams?: ScanParams; onViewChange?: (view: DiscoverView) => void; calendarTarget?: EarningsCalendarTarget; defaultOpen: boolean; embedded?: boolean; records: readonly ResearchRecord[] | null; workspace: 'checking' | 'guest' | 'owner'; onSelect: (symbol: string, market: ResearchMarket) => void; onSaveToWatchlist?: (symbol: string, name: string) => Promise<{ ok: boolean; error?: string }> }) {
    const [expanded, setOpen] = useState(defaultOpen || !!initialView);
    // On the Research home, Discover is a tab beside the watchlist and is always open.
    const open = embedded || expanded;
    const [localView, setView] = useState<DiscoverView>(initialView ?? 'trending');
    const view = activeView ?? localView;
    const scanEnabled = open && view !== 'alerts' && !(view === 'calendar' && calendarTarget);
    const scan = useDiscoveryScan(scanEnabled);
    const ref = useRef<HTMLDetailsElement>(null);
    useEffect(() => { if (initialView) ref.current?.scrollIntoView({ block: 'start' }); }, [initialView]);
    function changeView(next: DiscoverView) {
        if (onViewChange) { onViewChange(next); return; }
        setView(next);
        const url = new URL(window.location.href);
        url.searchParams.set('discover', next);
        window.history.replaceState(null, '', url);
    }
    function select(symbol: string, market: ResearchMarket) {
        if (onViewChange) { onSelect(symbol, market); return; }
        // Reading a stock leaves Discover; a reload should not reopen and scroll to it.
        const url = new URL(window.location.href);
        url.searchParams.delete('discover'); url.searchParams.delete('calendarDate'); url.hash = '';
        window.history.replaceState(null, '', url);
        setOpen(false);
        onSelect(symbol, market);
    }
    const savedSymbols = (records ?? []).filter(record => record.market === 'US').map(record => record.symbol);
    const content = <>
        <div className={styles.views} role="tablist" aria-label="Discover views">{discoverViews.map(value => <button key={value} role="tab" id={`discover-tab-${value}`} aria-selected={view === value} aria-controls="discover-panel" onClick={() => changeView(value)}>{labels[value]}</button>)}</div>
        <div id="discover-panel" role="tabpanel" aria-labelledby={`discover-tab-${view}`} className={styles.body}>
            {scanEnabled && scan.data && <div className={styles.scanRefresh}>
                <div>
                    <span>Scan from <time dateTime={scan.data.generatedAt}>{retrievedAt(scan.data.generatedAt)}</time></span>
                    <small>Checks use the one-hour scan cache.</small>
                    <span role={scan.status === 'failed' ? 'alert' : 'status'}>{scan.status === 'checking' && 'Checking for a newer scan…'}
                        {scan.status === 'unchanged' && 'No newer scan is available.'}
                        {scan.status === 'newer' && 'Showing a newer scan.'}
                        {scan.status === 'failed' && <>Could not check for a newer scan. <span>{scan.error}</span></>}
                    </span>
                </div>
                <button className={styles.secondary} disabled={scan.status === 'checking'} onClick={scan.retry}>Check for a newer scan</button>
            </div>}
            {scanEnabled && view === 'calendar' && !scan.data && scan.error && <ScanStatus scan={scan} />}
            {view === 'trending' && <ResearchTrendingV8 scan={scan} scanParams={scanParams} savedSymbols={savedSymbols} onSelect={symbol => select(symbol, 'US')} onSaveToWatchlist={onSaveToWatchlist} />}
            {view === 'early' && <ResearchEarlyTrendsV8 scan={scan} scanParams={scanParams} savedSymbols={savedSymbols} onSelect={symbol => select(symbol, 'US')} onSaveToWatchlist={onSaveToWatchlist} />}
            {view === 'picker' && <ResearchPickerV8 scan={scan} savedSymbols={savedSymbols} onSelect={symbol => select(symbol, 'US')} onSaveToWatchlist={onSaveToWatchlist} />}
            {view === 'calendar' && <ResearchCalendarV8 key={calendarTarget ? `${calendarTarget.market}:${calendarTarget.symbol}:${calendarTarget.date}` : 'watchlist'} target={calendarTarget} records={records} trending={scan.data} onSelect={select} />}
            {view === 'alerts' && <ResearchAlertsV8 records={records} workspace={workspace} onSelect={select} />}
        </div>
    </>;
    if (embedded) return <div id="discover" className={`${styles.discover} ${styles.embedded}`} data-testid="research-discover">{content}</div>;
    return <details ref={ref} id="discover" className={styles.discover} open={open} onToggle={event => setOpen(event.currentTarget.open)} data-testid="research-discover">
        <summary><b>Discover</b><span>Trending and early-trend stocks, a Stock Picker, earnings dates and alerts</span></summary>
        {content}
    </details>;
}
