'use client';

import { useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { buildResearchAlertRequest, monitoredAlertRecords, researchAlertLimit } from '@/lib/research/alert-request';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchAlert } from '@/lib/types/research-alert';
import { useResearchAlertRead } from '../shared/ResearchAlerts';
import { useSavedListingScope } from '../shared/SavedListingScope';
import { retrievedAt } from '../shared/research-connected-data';
import legacy from '../shared/research-discover.module.css';
import { TrackingContext } from './V10Tracking';
import { V9FindStock, V9Navigation } from './v9-navigation';
import styles from './v10-discover-tools.module.css';

const severities = ['risk', 'watch', 'opportunity'] as const;
const filters = ['all', ...severities, 'rules'] as const;
const names = { all: 'All alerts', risk: 'Risk', watch: 'Watch', opportunity: 'Opportunity', rules: 'Rules' };
type Filter = typeof filters[number];
type Source = 'all' | 'saved' | 'held' | 'watchlist' | 'tracked';

export function V10Alerts({ records, watchlistUnavailable, portfolioHoldings, workspace, onSelect }: {
    records: readonly ResearchRecord[] | null;
    watchlistUnavailable?: boolean;
    portfolioHoldings?: PortfolioHoldingsLoadResult | null;
    workspace: 'checking' | 'guest' | 'owner';
    onSelect: (symbol: string, market: ResearchMarket) => void;
}) {
    const href = useContext(V9Navigation)!;
    const findStock = useContext(V9FindStock);
    const tracking = useContext(TrackingContext);
    const tracked = tracking?.listings ?? [];
    const [source, setSource] = useState<Source>('all');
    const [market, setMarket] = useState<ResearchMarket | 'all'>('all');
    const [filter, setFilter] = useState<Filter>('all');
    const [checkedTracked, setCheckedTracked] = useState<typeof tracked | null>(null);
    const monitored = monitoredAlertRecords(records ?? []);
    const savedBody = JSON.stringify(buildResearchAlertRequest(monitored, monitored));
    const trackedBody = JSON.stringify(buildResearchAlertRequest(tracked.map(listing => ({ ...listing, targetBuyZone: '', lastReviewedAt: null })), []));
    const savedRead = useResearchAlertRead(savedBody, monitored.length, monitored.length > 0);
    const trackedCheckRequested = tracked.length > 0 && checkedTracked === tracked;
    const { current: trackedCheck, retry: retryTracked } = useResearchAlertRead(trackedBody, tracked.length, trackedCheckRequested);
    const showSaved = source !== 'tracked';
    const showTracked = source === 'all' || source === 'tracked';
    const { listingKeys, setScope, available, scopedRecords } = useSavedListingScope(monitored, portfolioHoldings);
    const saved = savedRead.current?.data;
    const trackedResult = trackedCheckRequested ? trackedCheck?.data : null;
    const trackedError = trackedCheckRequested ? trackedCheck?.error : '';
    const checkingTracked = trackedCheckRequested && !trackedCheck;
    const savedStatus = watchlistUnavailable ? 'Saved listing coverage unavailable'
        : records === null ? 'Loading saved listings…'
            : saved ? `${saved.monitoredCount} of ${monitored.length} saved listings checked`
                : savedRead.current?.error ? 'Saved check failed' : monitored.length ? 'Checking saved listings…' : '0 saved listings';
    const trackedStatus = trackedResult ? `${trackedResult.monitoredCount} of ${tracked.length} tracked listings checked`
        : trackedError ? 'Tracked check failed'
            : checkingTracked ? 'Checking tracked listings…'
                : tracked.length ? `${tracked.length} tracked · check needed` : '0 tracked listings';

    function selectSource(next: Source) {
        setSource(next);
        setScope(next === 'held' || next === 'watchlist' ? next : 'all');
    }

    const matchesMarket = (item: { market: ResearchMarket }) => market === 'all' || item.market === market;
    const trackedInScope = showTracked ? tracked.filter(matchesMarket).length : 0;
    const trackedAwaiting = trackedInScope > 0 && !trackedCheckRequested;
    const trackedPartial = trackedResult && trackedResult.monitoredCount < tracked.length;
    const savedPartial = showSaved && saved && saved.monitoredCount < monitored.length;
    const incomplete = (showSaved && (watchlistUnavailable || savedRead.current?.error || savedPartial))
        || (trackedInScope > 0 && (trackedAwaiting || checkingTracked || trackedError || trackedPartial));
    const checkTracked = tracked.length > 0 && <button type="button" className={legacy.secondary}
        aria-disabled={checkingTracked || undefined} onClick={() => {
            if (checkingTracked) return;
            setCheckedTracked(tracked);
            retryTracked();
        }}>
        {checkingTracked ? 'Checking tracked stocks…' : trackedError ? 'Retry tracked check' : 'Check tracked stocks'}
    </button>;
    const savedInScope = (item: { symbol: string; market: ResearchMarket }) => showSaved && matchesMarket(item)
        && listingKeys.has(researchListingKey(item.market, item.symbol));
    const queue = new Map<string, ResearchAlert>();
    const trackedKeys = new Set(tracked.map(({ symbol, market }) => researchListingKey(market, symbol)));
    if (showTracked) {
        trackedResult?.alerts.filter(item => matchesMarket(item) && trackedKeys.has(researchListingKey(item.market, item.symbol)))
            .forEach(alert => queue.set(alert.id, alert));
    }
    saved?.alerts.filter(savedInScope).forEach(alert => queue.set(alert.id, alert));
    const alerts = [...queue.values()].sort((left, right) => severities.indexOf(left.severity) - severities.indexOf(right.severity)
        || left.symbol.localeCompare(right.symbol) || left.market.localeCompare(right.market));
    function matchesFilter(alert: ResearchAlert, choice: Filter) {
        return choice === 'all' || (choice === 'rules' ? alert.kind === 'structured-trigger' : alert.severity === choice);
    }
    const visible = alerts.filter(alert => matchesFilter(alert, filter));
    const waiting = workspace === 'owner' ? (saved?.triggerCoverage ?? []).filter(item => savedInScope(item) && item.status !== 'matched') : [];
    const firstSaved = showSaved ? scopedRecords.find(matchesMarket) : undefined;
    const keys = new Set((records ?? []).map(({ symbol, market }) => researchListingKey(market, symbol)));

    useEffect(() => {
        if (!saved) return;
        const params = new URLSearchParams(window.location.search);
        const rule = params.get('alertRule');
        if (!rule) return;
        const link = document.getElementById('monitor-' + params.get('scanFor') + '-' + rule);
        const details = link?.closest('details');
        if (details && link) { details.open = true; link.focus(); }
        else link?.focus();
    }, [saved]);

    return <div className={styles.tools} data-testid="v10-alerts">
        <section className={styles.panel} aria-label="Alert filters">
            <div className={styles.fields}>
                <label>Listings<select value={source} onChange={event => selectSource(event.target.value as Source)}>
                    <option value="all">Saved + tracked</option>
                    <option value="saved">All saved</option>
                    <option value="held" disabled={!available}>Held in portfolio</option>
                    <option value="watchlist" disabled={!available}>Watchlist only</option>
                    <option value="tracked">Tracked ({tracked.length})</option>
                </select></label>
                <label>Market<select value={market} onChange={event => setMarket(event.target.value as ResearchMarket | 'all')}>
                    <option value="all">All markets</option><option value="US">US</option><option value="MY">MY</option>
                </select></label>
            </div>
            <div className={styles.chips} role="group" aria-label="Filter alerts by severity or rules">
                {filters.map(choice => <button type="button" key={choice} aria-pressed={choice === filter}
                    onClick={() => setFilter(choice)}>{names[choice]} {alerts.filter(alert => matchesFilter(alert, choice)).length}</button>)}
            </div>
            <details className={styles.coverage}>
                <summary>
                    {showSaved && savedStatus}{showSaved && showTracked && ' · '}{showTracked && trackedStatus}
                    <span>Coverage</span>
                </summary>
                <p>Alerts are prompts to review. Coverage counts are across markets and filters.</p>
                {showSaved && <>
                    <p>Checks up to {researchAlertLimit} saved listings. Portfolio-only listings are excluded.</p>
                    {!available && <p>{portfolioHoldings ? 'Portfolio holdings could not be read on this device.' : 'Loading portfolio holdings…'}</p>}
                    {keys.size > monitored.length && <p>{keys.size - monitored.length} saved listings are beyond the check limit.</p>}
                    {saved && <p>Saved check {retrievedAt(saved.generatedAt)}.</p>}
                    {saved?.warnings.map(warning => <p key={warning}>{warning}</p>)}
                </>}
                {showTracked && <>
                    <p>Tracked checks cover current market conditions. Saved review rules are shown with saved listings.</p>
                    {trackedResult && <p>Tracked check {retrievedAt(trackedResult.generatedAt)}.</p>}
                    {trackedResult?.warnings.map(warning => <p key={warning}>{warning}</p>)}
                </>}
            </details>
        </section>
        <section className={styles.panel} aria-label="Review queue">
            <div className={styles.panelHead}><h3>Review queue <small>{visible.length}</small></h3>
                <Link href={href('discover', { discover: 'calendar' })}>Calendar</Link></div>
            {showSaved && savedRead.current?.error && <p role="alert">{savedRead.current.error} <button type="button" onClick={savedRead.retry}>Retry saved check</button></p>}
            {savedPartial && <p role="status">Some saved listings could not be checked. <button type="button" onClick={savedRead.retry}>Retry saved check</button></p>}
            {trackedInScope > 0 && <div className={styles.trackedCheck}>
                {trackedAwaiting && <p role="status">{trackedInScope} tracked {trackedInScope === 1 ? 'stock is' : 'stocks are'} awaiting a check.</p>}
                {checkingTracked && <p role="status">Checking tracked listings…</p>}
                {trackedError && <p role="alert">Tracked alerts are unavailable. {trackedError}</p>}
                {trackedPartial && <p role="status">Some tracked stocks could not be checked. Coverage may be incomplete for this selection.</p>}
                {checkTracked}
            </div>}
            {visible.length ? <ul className={styles.queue}>
                {visible.map(alert => {
                    const rule = alert.structuredTrigger?.rule.id;
                    const label = <><b>{alert.symbol} · {alert.market} · {alert.title}</b><small>{alert.detail}</small></>;
                    return <li key={alert.id}>
                        <span className={legacy.badge} data-type={alert.severity}>{names[alert.severity]}</span>
                        {rule ? <Link id={`monitor-${alert.market}:${alert.symbol}-${rule}`}
                            data-testid={`alert-trigger-link-${alert.market}-${alert.symbol}-${rule}`}
                            href={href('research', { ticker: alert.symbol, market: alert.market, tab: 'monitoring', alertRule: rule })}>{label}</Link>
                            : <button type="button" onClick={() => onSelect(alert.symbol, alert.market)}>{label}</button>}
                    </li>;
                })}
            </ul> : showSaved && !watchlistUnavailable && (records === null || (monitored.length > 0 && !savedRead.current))
                ? <p>Checking saved listings…</p>
                : !incomplete &&
                    <p>No alerts reported in this selection.</p>}
            {showSaved && records?.length === 0 && !watchlistUnavailable && findStock && <button type="button"
                className={legacy.secondary} onClick={findStock}>Search stocks to save</button>}
            {workspace === 'owner' && firstSaved && (filter === 'all' || filter === 'rules') && <details className={styles.coverage}>
                <summary>Other monitoring rules <span>{waiting.length}</span></summary>
                {waiting.length ? <ul className={styles.waiting}>{waiting.map(item => <li key={`${item.market}:${item.symbol}-${item.rule.id}`}>
                    <Link id={`monitor-${item.market}:${item.symbol}-${item.rule.id}`}
                        data-testid={`alert-trigger-link-${item.market}-${item.symbol}-${item.rule.id}`}
                        href={href('research', { ticker: item.symbol, market: item.market, tab: 'monitoring', alertRule: item.rule.id })}>
                        {item.symbol} ({item.market}) · {item.title} · {item.status === 'not-matched' ? 'Waiting' : item.status}
                    </Link>
                </li>)}</ul> : <p>No waiting rules in this selection.</p>}
                <Link href={href('research', { ticker: firstSaved.symbol, market: firstSaved.market, tab: 'monitoring' })}>Manage monitoring rules</Link>
            </details>}
        </section>
        <section className={styles.panel} aria-label="Tracked in Discover">
            <div className={styles.panelHead}><h3>Tracked in Discover <small>{tracked.length}</small></h3>
                <Link href={href('discover', { market: 'US', discover: 'trending' })}>Trending</Link></div>
            <p>Choose Track in a stock preview to follow it until reload.</p>
            {tracked.map(listing => <div className={styles.trackedRow} key={researchListingKey(listing.market, listing.symbol)}>
                <button type="button" className={legacy.link} onClick={() => onSelect(listing.symbol, listing.market)}>{listing.symbol} ({listing.market})</button>
                <button type="button" className={legacy.secondary} aria-label={`Stop tracking ${listing.symbol} (${listing.market})`}
                    onClick={() => tracking?.toggle(listing)}>Stop tracking</button>
            </div>)}
            {trackedInScope === 0 && checkTracked}
        </section>
    </div>;
}
