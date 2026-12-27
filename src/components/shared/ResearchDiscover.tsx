'use client';

import dynamic from 'next/dynamic';
import { useV10 } from '../v9/v9-navigation';
import { V10Rankings, V10RankingsLoading } from '../v9/V10Rankings';
import { V10DataNotice } from '../v9/V10DataNotice';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useResearchPhone } from './use-research-phone';
import { ActionIconButton } from '@/components/ActionIconButton';
import type { DiscoveryResponse, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { discoveryUrl, readRankingStream } from './workspace-read';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { ResearchTrendingV8, ScanStatus } from './ResearchTrending';
import { discoverViews, type DiscoverView } from './discover-view';
import { readDiscoveryScan } from './discovery-scan-response';
import { useDiscoveryEarnings, type DiscoveryEarningsRead } from '@/lib/research/use-discovery-earnings';
import { retrievedAt } from './research-connected-data';
import styles from './research-discover.module.css';
import type { EarningsCalendarTarget } from '@/lib/research/earnings-ticket';
import type { ScanParams } from '@/components/v9/discover-scan-navigation';
import { DiscoveryScanLoading, DiscoveryScanSummary, ScanCacheNote } from '@/components/v9/DiscoveryScanSummary';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';

const loadingAlerts = () => <p role="status">Loading alerts…</p>;
const V10Alerts = dynamic(() => import('../v9/V10Alerts').then(module => module.V10Alerts), { loading: loadingAlerts });
const ResearchAlertsV8 = dynamic(() => import('./ResearchAlerts').then(module => module.ResearchAlertsV8), { loading: loadingAlerts });
const ResearchCalendarV8 = dynamic(() => import('./ResearchCalendar').then(module => module.ResearchCalendarV8), {
    loading: () => <p role="status">Loading calendar…</p>,
});
const ResearchPickerV8 = dynamic(() => import('./ResearchPicker').then(module => module.ResearchPickerV8), {
    loading: () => <p role="status">Loading stock picker…</p>,
});
const ResearchEarlyTrendsV8 = dynamic(() => import('./ResearchEarlyTrends').then(module => module.ResearchEarlyTrendsV8), {
    loading: () => <p role="status">Loading early trends…</p>,
});

const labels: Record<DiscoverView, string> = { trending: 'Trending', early: 'Early trends', picker: 'Stock Picker', calendar: 'Calendar', alerts: 'Alerts' };

export type ScanLayout = 'standard' | 'compact' | 'expanded';

export type DiscoveryScan = { data: DiscoveryResponse | null; enrichmentPending: boolean; earningsPending?: boolean; retainedAt?: ReadonlyMap<string, string>; watchlistStatus?: 'loading' | 'error' | 'ready'; error: string; retry: () => void };

// Retain one validated public scan across client-side navigation in this document.
let lastCompletedScan: DiscoveryResponse | null = null;
type ScanState = Omit<DiscoveryScan, 'retry' | 'enrichmentPending'> & {
    ranked?: DiscoveryResponse;
    status: 'checking' | 'ready' | 'unchanged' | 'newer' | 'failed';
};
export type DiscoveryScanStatus = ScanState['status'];

const newerThan = (scan: DiscoveryResponse, completed: DiscoveryResponse | null) =>
    !completed || Date.parse(scan.generatedAt) > Date.parse(completed.generatedAt);

function useDiscoveryScan(enabled: boolean, progressive: boolean) {
    const [scan, setScan] = useState<ScanState>(() => ({ data: lastCompletedScan, status: 'checking', error: '' }));
    const request = useRef<AbortController | null>(null);
    const check = useCallback(async () => {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        const previous = lastCompletedScan;
        const isCurrent = () => !controller.signal.aborted && request.current === controller;
        setScan({ data: previous, status: 'checking', error: '' });
        try {
            const response = progressive
                ? await readRankingStream(controller.signal)
                : await fetch(discoveryUrl, { signal: controller.signal });
            if (!isCurrent()) return;
            const incoming = await readDiscoveryScan(response, controller.signal, ranked => {
                if (progressive && isCurrent() && newerThan(ranked, lastCompletedScan)) {
                    setScan({ data: lastCompletedScan, ranked, status: 'checking', error: '' });
                }
            });
            if (!isCurrent()) return;
            if (newerThan(incoming, lastCompletedScan)) lastCompletedScan = incoming;
            const data = lastCompletedScan;
            const status = previous === null ? 'ready' : data === previous ? 'unchanged' : 'newer';
            setScan({ data, status, error: '' });
        } catch (cause) {
            if (isCurrent()) setScan({
                data: lastCompletedScan, status: 'failed',
                error: cause instanceof Error ? cause.message : 'The trend scan is unavailable.',
            });
        } finally {
            if (request.current === controller) request.current = null;
        }
    }, [progressive]);
    useEffect(() => {
        if (!enabled) return;
        void check();
        return () => {
            request.current?.abort();
            request.current = null;
            setScan(current => current.ranked ? { data: lastCompletedScan, status: 'checking', error: '' } : current);
        };
    }, [enabled, check]);
    return { ...scan, retry: check };
}

function EarningsCoverage({ earnings }: { earnings: DiscoveryEarningsRead }) {
    const { events, total, pending, warning, retainedAt, checkedAt } = earnings;
    const scope = `${total} stock${total === 1 ? '' : 's'}`;
    const complete = !pending && !warning;
    return <span role="status">Discovery earnings · All lists · 90 days · {pending ? 'Checking dates… ' : warning && `${warning} `}
        {complete || events.length ? `${events.length} of ${scope} with estimates` : scope}
        {(complete || events.length > retainedAt.size) && <> · Last checked <time dateTime={checkedAt}>{retrievedAt(checkedAt)}</time></>}
    </span>;
}

function RankedRefreshPreview({ scan, view }: { scan: DiscoveryResponse; view: 'trending' | 'early' }) {
    const rows = view === 'trending' ? [...scan.candidates.slice(0, 10), ...scan.contenders.slice(0, 10)] : scan.emergingCandidates;
    const visibleCount = 3;
    function rankRow(row: QualityDiscoveryResult, index: number) {
        return <li key={row.symbol}><span className={styles.rank}>#{index + 1}</span> <b>{row.symbol}</b> · {row.name} · Score {row.discoveryScore}</li>;
    }
    return <section className={styles.newerRankings} aria-label="Preview newer rankings" data-testid="discover-newer-rankings">
        <h3>Preview newer rankings</h3>
        <p className={styles.meta}>Unfiltered {labels[view]} rankings · <time dateTime={scan.generatedAt}>{retrievedAt(scan.generatedAt)}</time></p>
        <p className={styles.meta} role="status">Holder filings and earnings are loading.</p>
        {rows.length > 0 ? <ul>{rows.slice(0, visibleCount).map(rankRow)}</ul> : <p>No ranked candidates in this list.</p>}
        {rows.length > visibleCount && <details>
            <summary>Show {rows.length - visibleCount} more rankings</summary>
            <ul>{rows.slice(visibleCount).map((row, index) => rankRow(row, index + visibleCount))}</ul>
        </details>}
    </section>;
}

export function ResearchDiscoverV8({ initialView, activeView, scanParams, onViewChange, calendarTarget, defaultOpen, embedded = false, progressive = false, records, watchlistUnavailable, portfolioHoldings, workspace, onSelect, onSaveToWatchlist }: { initialView?: DiscoverView; activeView?: DiscoverView; scanParams?: ScanParams; onViewChange?: (view: DiscoverView) => void; calendarTarget?: EarningsCalendarTarget; defaultOpen: boolean; embedded?: boolean; progressive?: boolean; watchlistUnavailable?: boolean; records: readonly ResearchRecord[] | null; portfolioHoldings?: PortfolioHoldingsLoadResult | null; workspace: 'checking' | 'guest' | 'owner'; onSelect: (symbol: string, market: ResearchMarket) => void; onSaveToWatchlist?: (symbol: string, name: string) => Promise<{ ok: boolean; error?: string }> }) {
    const [expanded, setOpen] = useState(defaultOpen || !!initialView);
    // On the Research home, Discover is a tab beside the watchlist and is always open.
    const open = embedded || expanded;
    const [localView, setView] = useState<DiscoverView>(initialView ?? 'trending');
    const view = activeView ?? localView;
    const phone = useResearchPhone();
    const v10 = useV10() && embedded && progressive;
    const v10Ranked = v10 && (view === 'trending' || view === 'early');
    const [detailsFor, setDetailsFor] = useState<DiscoverView | null>(null);
    const briefScan = embedded && progressive && (view === 'picker' || (view === 'calendar' && !calendarTarget));
    const layout: ScanLayout = briefScan || (phone && embedded && progressive && (view === 'trending' || view === 'early'))
        ? (detailsFor === view ? 'expanded' : 'compact') : 'standard';
    const [focusedTab, setFocusedTab] = useState<DiscoverView | null>(null);
    const scanEnabled = open && view !== 'alerts' && !(view === 'calendar' && calendarTarget);
    const { ranked, data: completed, status, error, retry } = useDiscoveryScan(scanEnabled, progressive);
    const linkedTicket = open && view === 'calendar' && !!calendarTarget;
    const earnings = useDiscoveryEarnings(progressive && (scanEnabled || linkedTicket) ? completed : null, linkedTicket);
    const scan: DiscoveryScan = { data: earnings?.data ?? completed ?? ranked ?? null, earningsPending: earnings?.pending, retainedAt: earnings?.retainedAt,
        enrichmentPending: !completed && Boolean(ranked), watchlistStatus: watchlistUnavailable ? 'error' : records === null ? 'loading' : 'ready', error, retry };
    const listKey = status === 'failed' && !completed ? 'failed' : 'current';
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
    const scanInfo = <>
            {scanEnabled && completed && !(v10Ranked && view === 'trending') && <div className={styles.scanRefresh} data-discover-scan-status={progressive ? status : undefined} data-scan-layout={layout} data-scan-brief={briefScan || undefined}>
                <div>
                    <span data-scan-timestamp="">{briefScan ? <strong>Price scan </strong> : layout === 'standard' ? 'Scan from ' : 'Scan · '}
                        <time dateTime={completed.generatedAt}>{retrievedAt(completed.generatedAt).replace(', ', ',\n')}</time>
                    </span>
                    <ScanCacheNote key={completed.generatedAt} generatedAt={completed.generatedAt} compact={layout === 'compact'} />
                    <span role={status === 'failed' ? 'alert' : 'status'}>{status === 'checking' && 'Checking for a newer scan…'}
                        {status === 'unchanged' && 'No newer scan is available.'}
                        {status === 'newer' && 'Showing a newer scan.'}
                        {progressive && layout !== 'compact' && view !== 'trending' && view !== 'early' && status === 'ready' && completed.universeSize > 0 && completed.scannedCount === completed.universeSize && 'Price scan complete.'}
                        {status === 'failed' && <>Could not check for a newer scan. <span>{error}</span></>}
                    </span>
                    {briefScan && !completed.universeSize && <small data-incomplete-scan="">Price coverage unknown.</small>}
                    {completed.scannedCount < completed.universeSize && <small data-incomplete-scan="">Partial scan · {completed.universeSize - completed.scannedCount} missing. Rankings may change.</small>}
                    {(!embedded || (view !== 'trending' && view !== 'early')) && !!completed.scanCoverage?.partialSymbols?.length &&
                        <small>Incomplete financial evidence for {completed.scanCoverage.partialSymbols.length} shortlisted stocks</small>}
                </div>
                {!v10Ranked && layout !== 'standard' && <button type="button" data-scan-toggle="" aria-expanded={layout === 'expanded'}
                    onClick={() => setDetailsFor(layout === 'expanded' ? null : view)}>{briefScan ? 'Scan details' : 'Details'}</button>}
                {!v10Ranked && embedded && (view === 'trending' || view === 'early') && <DiscoveryScanSummary data={completed} early={view === 'early'} compact={layout === 'compact'} />}
                <ActionIconButton icon="refresh" label="Check for a newer scan" className={styles.secondary}
                    disabled={status === 'checking'} busy={status === 'checking'} onClick={retry} />
            </div>}
            {scanEnabled && earnings && (v10Ranked || layout !== 'compact' || earnings.warning || earnings.retainedAt.size > 0 || earnings.pending) && <div className={styles.earningsStatus} data-testid="discovery-earnings">
                <EarningsCoverage earnings={earnings} />
                {earnings.retainedAt.size > 0 && <details>
                    <summary>{earnings.retainedAt.size} earlier {earnings.retainedAt.size === 1 ? 'estimate' : 'estimates'} may be stale</summary>
                    <ul>{[...earnings.retainedAt].map(([symbol, timestamp]) =>
                        <li key={symbol}>{symbol} · Last checked {retrievedAt(timestamp)}</li>)}</ul>
                </details>}
                {!earnings.pending && <button type="button" className={styles.link} onClick={earnings.retry}>
                    {earnings.warning ? 'Retry Discovery earnings' : 'Refresh earnings'}
                </button>}
            </div>}
    </>;
    const content = <>
        <div className={styles.views} role="tablist" aria-label="Discover views"
            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusedTab(null); }}>
            {discoverViews.map((value, index) => <button key={value} role="tab" aria-label={v10 ? labels[value] : undefined} id={`discover-tab-${value}`}
                tabIndex={(focusedTab ?? view) === value ? 0 : -1} aria-selected={view === value} aria-controls="discover-panel"
                onFocus={() => setFocusedTab(value)}
                onClick={() => changeView(value)}
                onKeyDown={event => {
                    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                    const count = discoverViews.length;
                    const next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1
                        : event.key === 'ArrowRight' ? (index + 1) % count
                            : event.key === 'ArrowLeft' ? (index + count - 1) % count : null;
                    if (next === null) return;
                    event.preventDefault();
                    // Manual activation keeps arrow navigation from triggering requests or history entries.
                    document.getElementById(`discover-tab-${discoverViews[next]}`)?.focus();
                }}>{v10 && phone ? ({ early: 'Early', trending: 'Trending', picker: 'Picker', calendar: 'Calendar', alerts: 'Alerts' })[value] : labels[value]}</button>)}
        </div>
        <div id="discover-panel" role="tabpanel" data-scan-view={embedded ? view : undefined} aria-labelledby={`discover-tab-${view}`} className={styles.body}>
            {!v10Ranked && scanInfo}
            {!v10Ranked && scanEnabled && completed && ranked && (view === 'trending' || view === 'early') && <RankedRefreshPreview scan={ranked} view={view} />}
            {!v10Ranked && scanEnabled && !completed && !error && (view === 'trending' || view === 'early') && (
                embedded && progressive ? <DiscoveryScanLoading ranked={ranked} early={view === 'early'} /> :
                    scan.enrichmentPending && <p role="status" className={styles.meta}>Ranked results are ready. Holder filings and earnings are loading.</p>
            )}
            {scanEnabled && view === 'calendar' && !completed && scan.error && <ScanStatus scan={scan} />}
            {v10Ranked && (view === 'trending' || view === 'early') ? (scan.data ?
                <V10Rankings key={view} list={view} params={scanParams} data={scan.data} scan={scan} status={status}
                    newerRankings={completed && ranked && <RankedRefreshPreview scan={ranked} view={view} />}
                    mobile={phone} saved={savedSymbols} onSelect={symbol => select(symbol, 'US')} onSave={onSaveToWatchlist}>
                    {scanInfo}
                </V10Rankings> : error ? <V10DataNotice title="No completed scan is available." action="Retry scan" onAction={retry}>{error}</V10DataNotice> : <V10RankingsLoading list={view} />) : <>
                {view === 'trending' && <ResearchTrendingV8 key={listKey} layout={layout} scan={scan} scanParams={scanParams} savedSymbols={savedSymbols} onSelect={symbol => select(symbol, 'US')} onSaveToWatchlist={onSaveToWatchlist} />}
                {view === 'early' && <ResearchEarlyTrendsV8 key={listKey} layout={layout} scan={scan} scanParams={scanParams} savedSymbols={savedSymbols} onSelect={symbol => select(symbol, 'US')} onSaveToWatchlist={onSaveToWatchlist} />}
            </>}
            {view === 'picker' && <ResearchPickerV8 scan={scan} savedSymbols={records === null ? undefined : savedSymbols} onSelect={symbol => select(symbol, 'US')} onSaveToWatchlist={onSaveToWatchlist} />}
            {view === 'calendar' && <ResearchCalendarV8 key={calendarTarget ? `${calendarTarget.market}:${calendarTarget.symbol}:${calendarTarget.date}` : 'watchlist'} target={calendarTarget} records={records} trending={scan.data}
                discoveryEarnings={earnings}
                watchlistUnavailable={watchlistUnavailable}
                trendingPending={progressive && scanEnabled && !completed && !scan.error} portfolioHoldings={portfolioHoldings} onSelect={select} />}
            {view === 'alerts' && (v10
                ? <V10Alerts records={records} watchlistUnavailable={watchlistUnavailable} portfolioHoldings={portfolioHoldings} workspace={workspace} onSelect={select} />
                : <ResearchAlertsV8 mobile={phone && embedded && progressive} records={records} portfolioHoldings={portfolioHoldings} workspace={workspace} onSelect={select} />)}
        </div>
    </>;
    if (embedded) return <div id="discover" className={`${styles.discover} ${styles.embedded}`} data-testid="research-discover">{content}</div>;
    return <details ref={ref} id="discover" className={styles.discover} open={open} onToggle={event => setOpen(event.currentTarget.open)} data-testid="research-discover">
        <summary><b>Discover</b><span>Trending and early-trend stocks, a Stock Picker, earnings dates and alerts</span></summary>
        {content}
    </details>;
}
