'use client';

import { useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { parseResearchAlertsResponse, researchAlertsErrorMessage } from '@/components/v6/ResearchAlertsV6';
import { buildResearchAlertRequest, monitoredAlertRecords, researchAlertLimit } from '@/lib/research/alert-request';
import { researchListingKey } from '@/lib/research/listing-identity';
import { V9FindStock, V9Navigation, useV10 } from '@/components/v9/v9-navigation';
import { DiscoveryLoadingRows } from '../v9/DiscoveryScanSummary';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchAlert, ResearchAlertsResponse } from '@/lib/types/research-alert';
import { researchHref, retrievedAt } from './research-connected-data';
import { SavedListingScope, useSavedListingScope } from './SavedListingScope';
import styles from './research-discover.module.css';

const severityLabel: Record<ResearchAlert['severity'], string> = { risk: 'Risk', watch: 'Watch', opportunity: 'Opportunity' };
const severityOrder: Record<ResearchAlert['severity'], number> = { risk: 0, watch: 1, opportunity: 2 };

export function useResearchAlertRead(body: string, count: number, enabled: boolean) {
    const [result, setResult] = useState<{ body: string; data: ResearchAlertsResponse | null; error: string } | null>(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        fetch('/api/research/alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal })
            .then(async response => {
                if (!response.ok) throw new Error('Alert request failed.');
                return parseResearchAlertsResponse(await response.json(), count);
            })
            .then(data => { if (!controller.signal.aborted) setResult({ body, data, error: '' }); })
            .catch(cause => { if (!controller.signal.aborted) setResult({ body, data: null, error: researchAlertsErrorMessage(cause) }); });
        return () => controller.abort();
    }, [enabled, body, count, attempt]);
    const current = result?.body === body ? result : null;
    return { current, retry: () => { setResult(null); setAttempt(value => value + 1); } };
}

// Current market conditions and explicit review triggers across saved securities. Review prompts, not trade signals.
export function ResearchAlertsV8({ records, portfolioHoldings, workspace, onSelect, mobile = false }: { records: readonly ResearchRecord[] | null; portfolioHoldings?: PortfolioHoldingsLoadResult | null; workspace: 'checking' | 'guest' | 'owner'; onSelect: (symbol: string, market: ResearchMarket) => void; mobile?: boolean }) {
    const v9Href = useContext(V9Navigation);
    const v10 = useV10();
    const findStock = useContext(V9FindStock);
    const monitored = useMemo(() => monitoredAlertRecords(records ?? []), [records]);
    const body = useMemo(() => JSON.stringify(buildResearchAlertRequest(monitored, monitored)), [monitored]);
    const hasRecords = !!records?.length;
    const listingScope = useSavedListingScope(monitored, portfolioHoldings);
    const { scopedRecords, scope, listingKeys } = listingScope;
    const showScope = portfolioHoldings !== undefined;
    const { current, retry } = useResearchAlertRead(body, monitored.length, hasRecords);
    const inScope = ({ market, symbol }: { market: ResearchMarket; symbol: string }) => !showScope || listingKeys.has(researchListingKey(market, symbol));
    const alerts = (current?.data?.alerts ?? []).filter(inScope).sort((left, right) => severityOrder[left.severity] - severityOrder[right.severity] || left.symbol.localeCompare(right.symbol));
    const triggers = (current?.data?.triggerCoverage ?? []).filter(inScope);
    const partial = !!current?.data && current.data.monitoredCount < monitored.length;
    useEffect(() => {
        if (!v10 || !current?.data) return;
        const params = new URLSearchParams(window.location.search);
        const rule = params.get('alertRule');
        if (!rule) return;
        const link = document.getElementById('monitor-' + params.get('scanFor') + '-' + rule);
        const details = link?.closest('details');
        if (details && link) { details.open = true; link.focus(); }
    }, [current?.data, v10]);
    const compact = !!v9Href && mobile && showScope;
    const saved = new Set((records ?? []).map(({ market, symbol }) => researchListingKey(market, symbol)));
    const excluded = portfolioHoldings?.snapshot?.holdings.some(({ market, symbol }) => !saved.has(researchListingKey(market, symbol)));
    const counts = (['risk', 'watch', 'opportunity'] as const).map(severity => {
        const count = alerts.filter(alert => alert.severity === severity).length;
        const plural = { risk: 'risks', watch: 'watch alerts', opportunity: 'opportunities' };
        return { count, label: `${count} ${compact && count > 1 ? plural[severity] : severity}` };
    });
    const monitoredCount = current?.data?.monitoredCount ?? 0;
    const scopeCount = scope !== 'all' ? `${scopedRecords.length} saved in scope`
        : compact ? `${monitoredCount} stock${monitoredCount === 1 ? '' : 's'} monitored` : `${monitoredCount} monitored`;
    const firstListing = showScope ? scopedRecords[0] : records?.[0];
    return <div className={styles.alerts}>
        {compact ? <p className={styles.meta}>Review price, trend and earnings alerts for saved stocks{workspace === 'owner' ? ' and your numeric review triggers' : ''}. Alerts aren’t buy or sell signals.</p>
            : <p className={styles.meta}>Checks your saved securities for price, trend and earnings conditions{workspace === 'owner' ? ' and the numeric review triggers you set' : ''}. These are prompts to review, not buy or sell signals.</p>}
        {showScope && hasRecords && <SavedListingScope {...listingScope} holdings={portfolioHoldings} compact={compact && !!current?.data} />}
        {!records ? <><p role="status">Loading saved securities…</p>{v9Href && <DiscoveryLoadingRows view="alerts" />}</>
            : !hasRecords ? v9Href && findStock ? <>
                <p>{compact ? 'Save a stock in Research to start monitoring it. Alerts update when you open this tab or run a scan.'
                    : 'Open a stock in Research and save it to your watchlist. Signal checks saved stocks when you open Alerts or run a scan.'}</p>
                {!!portfolioHoldings?.snapshot?.holdings.length && <p className={styles.meta}>Portfolio-only listings are outside this check.</p>}
                {(portfolioHoldings?.status === 'invalid' || portfolioHoldings?.status === 'unavailable') &&
                    <p className={styles.meta} role="status">Portfolio holdings could not be read on this device.</p>}
                <div className={styles.filterBar}>
                    <button type="button" className={styles.secondary} onClick={findStock}>Search stocks</button>
                    <Link className={styles.link} href={v9Href('discover', { market: 'US', discover: 'trending' })}>Browse Trending</Link>
                </div>
            </> : <p className={styles.meta}>Save a security to start monitoring it here.</p>
                : !current ? <><p role="status">Checking {monitored.length} saved securities… This reads current market data and can take a little while.</p>
                    {v9Href && <DiscoveryLoadingRows view="alerts" />}</>
                    : current.error ? <p role="alert">{current.error} <button className={styles.secondary} onClick={retry}>Retry</button></p>
                        : current.data && <>
                            {compact && saved.size > researchAlertLimit && <p className={styles.meta}>Only the first {researchAlertLimit} distinct saved listings are checked.</p>}
                            {compact && excluded && <p className={styles.meta}>Portfolio-only listings are excluded.</p>}
                            {compact && partial && <p className={styles.meta}>Partial results · {monitoredCount} of {monitored.length} saved listings checked across all scopes.</p>}
                            <div className={styles.resultHead}><p className={styles.meta}>{compact
                                ? <>{alerts.length > 0 && <><strong>{counts.filter(item => item.count).map(item => item.label).join(' · ')}</strong> · </>}{scopeCount}</>
                                : <>{scopeCount} · {counts.map(item => item.label).join(' · ')} · checked {retrievedAt(current.data.generatedAt)}</>}</p></div>
                            {compact && current.data.warnings.map(warning => <p key={warning} className={styles.meta}>{warning}</p>)}
                            {alerts.length === 0 ? scopedRecords.length === 0
                                ? listingScope.available && <p className={styles.meta}>No saved listings in this scope.</p>
                                : showScope && (partial || current.data.warnings.length > 0)
                                    ? <p className={styles.meta}>No active conditions reported in the available results.</p>
                                    : <p className={styles.meta}>No active conditions right now for {scopedRecords.map(record => `${record.symbol} (${record.market})`).join(', ')}.</p>
                                : <ul className={styles.alertList}>{alerts.map(alert => <li key={alert.id} data-severity={alert.severity}>
                                    <span className={styles.badge} data-type={alert.severity}>{severityLabel[alert.severity]}</span>
                                    <button className={styles.link} onClick={() => onSelect(alert.symbol, alert.market)}>{alert.symbol} ({alert.market})</button>
                                    <span><b>{alert.title}</b><small>{alert.detail}</small></span>
                                </li>)}</ul>}
                            {compact && <details className={styles.small} data-alert-details="">
                                <summary>Check details</summary>
                                <p>Checked {retrievedAt(current.data.generatedAt)} · {counts.map(item => item.label).join(' · ')}</p>
                                <p>Checks the first {researchAlertLimit} distinct saved listings. Portfolio-only listings are excluded.</p>
                            </details>}
                            {workspace === 'owner' && firstListing && <details className={styles.small}><summary>Your review triggers · {triggers.filter(trigger => trigger.status === 'matched').length} matched of {triggers.length}</summary>
                                {triggers.length === 0 ? (
                                    <>
                                        <p className={styles.meta}>No numeric review triggers set. Add up to 10 per security in its monitoring rules.</p>
                                        {v9Href && (
                                            <Link href={v9Href('research', { ticker: firstListing.symbol, market: firstListing.market, tab: 'monitoring' })}>Add monitoring rules →</Link>
                                        )}
                                    </>
                                ) : (
                                    <ul className={styles.triggerList}>{triggers.map(trigger => (
                                        <li key={`${trigger.market}:${trigger.symbol}-${trigger.rule.id}`}>
                                            <span>
                                                <b>{trigger.symbol} ({trigger.market})</b> · {trigger.title} · <i>{trigger.status === 'matched' ? 'matched' : trigger.status === 'not-matched' ? 'active' : trigger.status}</i>
                                            </span>
                                            {v9Href && (
                                                <Link
                                                    className={styles.triggerLink}
                                                    id={v10 ? 'monitor-' + trigger.market + ':' + trigger.symbol + '-' + trigger.rule.id : undefined}
                                                    href={v9Href('research', { ticker: trigger.symbol, market: trigger.market, tab: 'monitoring', ...(v10 && { alertRule: trigger.rule.id }) })}
                                                    data-testid={`alert-trigger-link-${trigger.market}-${trigger.symbol}-${trigger.rule.id}`}
                                                >
                                                    Monitoring →
                                                </Link>
                                            )}
                                        </li>
                                    ))}</ul>
                                )}
                                {!v9Href && (
                                    <a href={researchHref(firstListing.symbol, 'alerts', firstListing.market)} target="_blank" rel="noopener noreferrer">Manage triggers in the Research workspace (new tab) ↗</a>
                                )}
                            </details>}
                            {!compact && current.data.warnings.map(warning => <p key={warning} className={styles.meta}>{warning}</p>)}
                        </>}
        {!showScope && !!records && records.length > researchAlertLimit && <p className={styles.meta}>Monitoring the first {monitored.length} saved securities.</p>}
    </div>;
}
