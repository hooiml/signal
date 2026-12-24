'use client';

import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { watchlistReview, type WatchlistReview } from '@/lib/research/watchlist-review';
import { checkedSavedListings, researchListingKey } from '@/lib/research/listing-identity';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchAlert } from '@/lib/types/research-alert';
import { V9Navigation, useV10 } from './v9-navigation';
import { compareAlerts, type V9AlertsScanState } from './useV9AlertsScan';
import styles from './v9-workspace.module.css';

const severityLabel: Record<ResearchAlert['severity'], string> = {
    risk: 'Risk',
    watch: 'Watch',
    opportunity: 'Opportunity',
};

const reviewBadgeLabel = (review: WatchlistReview): string => {
    if (review.status === 'overdue') return 'Overdue';
    if (review.status === 'today') return 'Due today';
    return review.date ? `Due ${review.date}` : 'Due this week';
};

const rowLimit = 6;
const stocks = (count: number) => count === 1 ? '1 stock' : `${count} stocks`;

function alertResults(scan: V9AlertsScanState) {
    const { data, monitoredCount, sortedAlerts, matchedTriggers, matchedListings } = scan;
    if (!data || scan.status !== 'ready') return null;

    // A structured match normally appears in both arrays. Keep coverage-only matches too.
    const listed = new Set(sortedAlerts.flatMap(alert => alert.structuredTrigger
        ? [researchListingKey(alert.market, alert.symbol) + ':' + alert.structuredTrigger.rule.id] : []));
    const rows = [...sortedAlerts];
    // Older responses can omit the structured rule object on an alert.
    const unlinked = sortedAlerts.filter(alert => alert.kind === 'structured-trigger' && !alert.structuredTrigger);
    for (const match of matchedTriggers) {
        const key = researchListingKey(match.market, match.symbol) + ':' + match.rule.id;
        if (listed.has(key)) continue;
        listed.add(key);
        const index = unlinked.findIndex(alert => alert.market === match.market && alert.symbol === match.symbol
            && alert.title === match.title && alert.detail === match.detail);
        if (index >= 0) {
            unlinked.splice(index, 1);
            continue;
        }
        rows.push({ ...match, kind: 'structured-trigger', id: key, structuredTrigger: match });
    }

    if (rows.length > sortedAlerts.length) rows.sort(compareAlerts);
    const checked = data.monitoredCount;
    const unavailable = data.triggerCoverage.filter(rule => rule.status === 'unavailable');
    const incomplete = checked !== monitoredCount || unavailable.length > 0 || data.warnings.length > 0;
    const coverage = checked === monitoredCount ? `Prices for ${stocks(checked)}` : `Prices for ${checked} of ${stocks(monitoredCount)}`;
    const summary = rows.length
        ? `${rows.length} ${rows.length === 1 ? 'alert' : 'alerts'} on ${stocks(matchedListings.size)}`
        : 'No alerts found in available data.';
    const reasons: string[] = [];
    if (unavailable.length) {
        const first = unavailable[0];
        reasons.push(unavailable.length === 1
            ? `1 rule couldn’t be checked for ${first.symbol} · ${first.market}.`
            : `${unavailable.length} rules couldn’t be checked.`);
    }
    return { rows, incomplete, coverage, summary, reasons, unavailable, warnings: data.warnings };
}

export function V9AttentionPopover({
    records,
    workspace,
    utcDay,
    alertsScan,
}: {
    readonly records: readonly ResearchRecord[] | null;
    readonly workspace: 'checking' | 'guest' | 'owner';
    readonly utcDay: string;
    readonly alertsScan: V9AlertsScanState;
}) {
    const v9Href = useContext(V9Navigation)!;
    const v10 = useV10();
    const [open, setOpen] = useState(false);
    const wrapRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    const popoverId = useId();

    const dueReviews = useMemo(() => {
        if (workspace !== 'owner' || !records?.length) return [];
        return records
            .map(record => ({ record, review: watchlistReview(record, utcDay) }))
            .filter(entry => entry.review.dueThisWeek)
            .sort((left, right) => {
                const leftDate = left.review.date ?? '9999-99-99';
                const rightDate = right.review.date ?? '9999-99-99';
                return leftDate.localeCompare(rightDate) || left.record.symbol.localeCompare(right.record.symbol);
            });
    }, [records, utcDay, workspace]);

    const results = alertResults(alertsScan);
    const saved = checkedSavedListings(records ?? []);
    const bothMarkets = saved.some(record => record.market !== saved[0].market);
    const capped = records && records.length > saved.length
        && new Set(records.map(record => researchListingKey(record.market, record.symbol))).size > saved.length;

    useEffect(() => {
        if (!open) return;
        closeRef.current?.focus({ preventScroll: true });
        const onPointerDown = (event: PointerEvent) => {
            if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('pointerdown', onPointerDown);
        return () => document.removeEventListener('pointerdown', onPointerDown);
    }, [open]);

    function closePopover() {
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
    }

    function scanAlerts() {
        closeRef.current?.focus({ preventScroll: true });
        alertsScan.scan();
    }

    const triggerLabel = [
        'Reviews and alerts',
        dueReviews.length > 0 && `${dueReviews.length} ${dueReviews.length === 1 ? 'review' : 'reviews'} due`,
        results?.incomplete && 'Incomplete check',
        results?.coverage, results?.summary,
        alertsScan.status === 'error' && 'Check failed',
    ].filter(Boolean).join(' · ');

    return (
        <div
            ref={wrapRef}
            className={styles.attentionWrap}
            onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
            }}
            onKeyDown={event => {
                if (open && event.key === 'Escape') {
                    event.preventDefault();
                    closePopover();
                }
            }}
        >
            <button
                ref={triggerRef}
                type="button"
                className={styles.attentionTrigger}
                aria-label={triggerLabel}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-controls={open ? popoverId : undefined}
                data-open={open}
                data-testid="attention-trigger"
                onClick={() => setOpen(prev => !prev)}
            >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0" />
                </svg>
                {(dueReviews.length > 0 || !!results?.rows.length) && (
                    <span className={v10 && dueReviews.length ? styles.dueCount : styles.attentionDot} data-testid="attention-dot" aria-hidden="true">{v10 && dueReviews.length > 0 && dueReviews.length}</span>
                )}
            </button>

            {open && (
                <div
                    id={popoverId}
                    className={styles.attentionPopover}
                    role="dialog"
                    aria-label="Reviews and alerts"
                    data-testid="attention-popover"
                >
                    <div className={styles.attentionHead}>
                        <h2>Reviews and alerts</h2>
                        <button
                            ref={closeRef}
                            type="button"
                            className={styles.attentionClose}
                            aria-label="Close reviews and alerts"
                            onClick={closePopover}
                        >
                            ✕
                        </button>
                    </div>

                    <section className={styles.attentionSection} aria-label="Due reviews">
                        <div className={styles.attentionSubhead}>
                            <span>Due reviews{workspace === 'owner' && records && ` · ${dueReviews.length}`}</span>
                            {dueReviews.length > rowLimit && <span>Showing {rowLimit} of {dueReviews.length}</span>}
                        </div>
                        {workspace === 'checking' ? (
                            <p className={styles.attentionEmpty}>Loading saved research…</p>
                        ) : workspace !== 'owner' ? (
                            <p className={styles.attentionEmpty}>Guest bookmarks have no review schedule.</p>
                        ) : !records ? (
                            <p className={styles.attentionEmpty}>Saved research unavailable.</p>
                        ) : dueReviews.length === 0 ? (
                            <p className={styles.attentionEmpty}>No reviews overdue or due this week.</p>
                        ) : (
                            <ul className={styles.attentionList}>
                                {dueReviews.slice(0, rowLimit).map(({ record, review }) => (
                                    <li key={`${record.market}:${record.symbol}`}>
                                        <Link
                                            className={styles.attentionRowLink}
                                            href={v9Href('research', { ticker: record.symbol, market: record.market, tab: 'review' })}
                                            onClick={() => setOpen(false)}
                                        >
                                            <span className={styles.attentionRowMain}>
                                                <b>{record.symbol} · {record.market}</b>
                                                <small>{record.companyName || record.symbol}</small>
                                            </span>
                                            <span className={styles.attentionBadge} data-tone={review.status === 'overdue' ? 'risk' : 'watch'}>
                                                {reviewBadgeLabel(review)}
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <section className={styles.attentionSection} aria-label="On-demand alerts">
                        <div className={styles.attentionSubhead}>
                            <span>Alerts</span>
                            {(results || alertsScan.status === 'error') && (
                                <button type="button" className={styles.textLink} onClick={scanAlerts}>
                                    {results ? 'Check again' : 'Retry'}
                                </button>
                            )}
                        </div>
                        {workspace === 'checking' ? (
                            <p className={styles.attentionEmpty}>Loading saved stocks…</p>
                        ) : !records ? (
                            <p className={styles.attentionEmpty}>Watchlist unavailable.</p>
                        ) : !saved.length ? (
                            <p className={styles.attentionEmpty}>Save a stock to check alerts.</p>
                        ) : alertsScan.status === 'idle' ? (
                            <div className={styles.attentionPrompt}>
                                <p className={styles.attentionEmpty}>
                                    {capped ? 'First ' : ''}{stocks(saved.length)} {bothMarkets ? 'across both markets' : `in ${saved[0].market}`}.
                                    {' '}Alerts run only when you check.
                                </p>
                                <button type="button" className={styles.attentionActionBtn} onClick={scanAlerts}>
                                    Check alerts
                                </button>
                            </div>
                        ) : null}
                        <div role="status" aria-atomic="true" className={results?.incomplete || alertsScan.status === 'error' ? styles.attentionError : styles.attentionEmpty}>
                            {alertsScan.status === 'loading' && <>Checking {stocks(saved.length)}…</>}
                            {alertsScan.status === 'error' && alertsScan.error}
                            {results && capped && <p>First {stocks(saved.length)} only</p>}
                            {results && (results.incomplete ? (
                                <>
                                    <strong>Incomplete check · {results.coverage}</strong>
                                    <p>{results.reasons.join(' ')} {results.summary}</p>
                                </>
                            ) : <>{results.coverage} · {results.summary}</>)}
                        </div>
                        {results && (
                            <>
                                {(results.warnings.length > 0 || results.unavailable.length > 0) && (
                                    <details className={styles.attentionDetails}>
                                        <summary>Coverage details</summary>
                                        {results.warnings.map((warning, index) => <p key={index}>{warning}</p>)}
                                        {results.unavailable.map(trigger => (
                                            <p key={`${trigger.market}:${trigger.symbol}:${trigger.rule.id}`}>
                                                {trigger.symbol} · {trigger.market} · {trigger.detail}
                                            </p>
                                        ))}
                                    </details>
                                )}
                                {results.rows.length > rowLimit && (
                                    <p className={styles.attentionEmpty}>Showing {rowLimit} of {results.rows.length} alerts</p>
                                )}
                                {results.rows.length > 0 && (
                                    <ul className={styles.attentionList}>
                                        {results.rows.slice(0, rowLimit).map(alert => (
                                            <li key={alert.id}>
                                                <Link
                                                    className={styles.attentionRowLink}
                                                    href={v9Href('research', {
                                                        ticker: alert.symbol,
                                                        market: alert.market,
                                                        ...(alert.kind === 'structured-trigger' ? { tab: 'monitoring' } : {}),
                                                    })}
                                                    onClick={() => setOpen(false)}
                                                >
                                                    <span className={styles.attentionRowMain}>
                                                        <b>{alert.symbol} · {alert.market} · {alert.title}</b>
                                                        <small>{alert.detail}</small>
                                                    </span>
                                                    <span className={styles.attentionBadge} data-tone={alert.severity}>
                                                        {severityLabel[alert.severity]}
                                                    </span>
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </>
                        )}
                    </section>

                    <div className={styles.attentionFoot}>
                        <Link
                            className={styles.textLink}
                            href={v9Href('research', { tab: 'watchlist' })}
                            onClick={() => setOpen(false)}
                        >
                            Watchlist →
                        </Link>
                        <Link
                            className={styles.textLink}
                            href={v9Href('discover', { discover: 'alerts' })}
                            onClick={() => setOpen(false)}
                        >
                            Discover alerts →
                        </Link>
                    </div>
                </div>
            )}
        </div>
    );
}
