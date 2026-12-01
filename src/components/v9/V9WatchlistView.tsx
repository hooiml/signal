'use client';

import { useContext, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { ResearchWatchlistV8 } from '@/components/v8/ResearchHomeV8';
import type { WatchlistSort } from '@/lib/research/watchlist-review';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { AcceptedResearchEvidence, ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { V9Navigation } from './v9-navigation';
import type { V9AlertsScanState } from './useV9AlertsScan';
import type { V9QuoteBatchStatus } from './useV9QuoteBatch';
import { V9WatchlistInsights, watchlistInsight } from './V9WatchlistInsights';
import { V9WeeklyReview } from './V9WeeklyReview';
import styles from './v9-workspace.module.css';

export function V9WatchlistView({
    records,
    owner,
    theme,
    loading,
    error,
    quotes,
    quoteStatus,
    quoteError,
    alertsScan,
    onReload,
    onOpenStock,
    onSavedOwner,
    onStageEvidence,
    isUnsaved,
}: {
    readonly records: readonly ResearchRecord[] | null;
    readonly owner: boolean;
    readonly theme: ResearchThemeV6;
    readonly loading: boolean;
    readonly error?: string;
    readonly quotes: ReadonlyMap<string, ResearchSnapshot['quote']>;
    readonly quoteStatus: V9QuoteBatchStatus;
    readonly quoteError?: string;
    readonly alertsScan: V9AlertsScanState;
    readonly onReload: () => void;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
    readonly onSavedOwner: (record: ResearchRecord) => void;
    readonly onStageEvidence: (symbol: string, market: ResearchMarket, evidence: AcceptedResearchEvidence) => void;
    readonly isUnsaved: (record: ResearchRecord) => boolean;
}) {
    const href = useContext(V9Navigation)!;
    const health = watchlistInsight(useSearchParams().get('health'));
    const [query, setQuery] = useState('');
    const [market, setMarket] = useState('All');
    const [sort, setSort] = useState<WatchlistSort>('saved');
    const [view, setView] = useState<'all' | 'due'>('all');
    const [triggeredOnly, setTriggeredOnly] = useState(false);
    const [session, setSession] = useState<{ listings: Pick<ResearchRecord, 'symbol' | 'market'>[]; index: number } | null>(null);
    const title = useRef<HTMLHeadingElement>(null);

    function finishSession() {
        setSession(null);
        requestAnimationFrame(() => title.current?.focus());
    }

    const toggleTriggered = () => {
        const next = !triggeredOnly;
        setTriggeredOnly(next);
        if (next && records?.length && alertsScan.status !== 'ready' && alertsScan.status !== 'loading') {
            alertsScan.scan();
        }
    };

    const status = error ? <p className={styles.watchlistStatus} role="alert">{error}{records && ' Previously loaded watchlist records remain visible.'}</p>
        : loading && records ? <p className={styles.watchlistStatus} role="status">Refreshing your watchlist…</p> : null;

    const filterActive = triggeredOnly && alertsScan.status === 'ready';

    // The list and its filters outlive the access check. Only an owner session ends on access loss.
    if (session && (!owner || health)) setSession(null);
    if (session && owner && !health) {
        const listing = session.listings[session.index];
        const record = records?.find(item => item.market === listing.market && item.symbol === listing.symbol);
        return <V9WeeklyReview key={researchListingKey(listing.market, listing.symbol)} listing={listing} record={record}
            position={session.index + 1} total={session.listings.length} theme={theme}
            onSavedOwner={onSavedOwner} onFinish={finishSession} onAdvance={() => {
                if (session.index + 1 === session.listings.length) finishSession();
                else setSession({ ...session, index: session.index + 1 });
            }} />;
    }

    return <section className={`${styles.card} ${styles.watchlistView}`} aria-labelledby="v9-watchlist-title">
        <div className={styles.sectionHead}>
            <div>
                <h1 ref={title} tabIndex={-1} id="v9-watchlist-title" className={styles.heroTitle}>Watchlist</h1>
                {records && <p>{owner ? 'Owner workspace · Saved research' : 'Guest workspace · Saved on this device'}</p>}
            </div>
            {!health && records && records.length > 0 && (
                <div className={styles.watchlistFilterBar}>
                    <button
                        type="button"
                        className={styles.triggeredFilterBtn}
                        aria-pressed={triggeredOnly}
                        data-testid="watchlist-triggered-filter"
                        onClick={toggleTriggered}
                    >
                        <span>Triggered rules</span>
                        {alertsScan.status === 'ready' && (
                            <span className={styles.triggeredCount}>{alertsScan.matchedListings.size}</span>
                        )}
                    </button>
                </div>
            )}
        </div>
        <nav className={styles.underlineTabs} aria-label="Watchlist sections">
            <Link className={styles.uTab} href={href('research', { tab: 'watchlist' })} aria-current={!health ? 'page' : undefined}>Saved stocks</Link>
            <Link className={styles.uTab} href={href('research', { tab: 'watchlist', health: health ?? 'changes' })} aria-current={health ? 'page' : undefined}>Insights</Link>
        </nav>
        {health ? <>
            {status}
            {records ? <V9WatchlistInsights active={health} records={records} owner={owner} theme={theme} onOpenStock={onOpenStock} onStageEvidence={onStageEvidence} />
                : error ? <div><button type="button" className={styles.ghostBtn} onClick={onReload}>Reload watchlist</button></div>
                    : <p role="status">Loading your watchlist…</p>}
        </> : <>
        {triggeredOnly && (
            <div className={styles.triggeredStatusBar} role="status" data-testid="watchlist-triggered-status">
                {alertsScan.status === 'loading' ? (
                    <span>Checking {alertsScan.monitoredCount} saved stocks for triggered rules and active conditions…</span>
                ) : alertsScan.status === 'error' ? (
                    <>
                        <span>{alertsScan.error}</span>
                        <button type="button" className={styles.textLink} onClick={alertsScan.scan}>Retry check</button>
                    </>
                ) : alertsScan.status === 'ready' ? (
                    <>
                        <span>
                            Showing stocks with active alerts or matched monitoring rules ({alertsScan.matchedListings.size} of {alertsScan.data?.monitoredCount ?? alertsScan.monitoredCount} checked) · On-demand check
                        </span>
                        <div className={styles.triggeredStatusActions}>
                            <button type="button" className={styles.textLink} onClick={alertsScan.scan}>Re-check</button>
                            <button type="button" className={styles.textLink} onClick={() => setTriggeredOnly(false)}>Clear filter</button>
                        </div>
                    </>
                ) : null}
            </div>
        )}
        <ResearchWatchlistV8
            records={records}
            isUnsaved={isUnsaved}
            status={status}
            owner={owner}
            loading={loading}
            onReload={onReload}
            onOpen={onOpenStock}
            query={query}
            onQuery={setQuery}
            market={market}
            onMarket={setMarket}
            sort={sort}
            onSort={setSort}
            view={view}
            onView={setView}
            onStartWeeklyReview={ordered => setSession({ listings: ordered.map(({ market, symbol }) => ({ market, symbol })), index: 0 })}
            quotes={quotes}
            quoteStatus={quoteStatus}
            quoteError={quoteError}
            extraFilter={filterActive ? record => alertsScan.matchedListings.has(researchListingKey(record.market, record.symbol)) : undefined}
            onClearExtraFilter={triggeredOnly ? () => setTriggeredOnly(false) : undefined}
            extraEmptyMessage={filterActive ? 'No saved stocks currently have triggered rules or active alert conditions.' : undefined}
            actionClassName={styles.ghostBtn}
            reviewHref={(ticker, market) => href('research', { ticker, market, tab: 'review' })}
            onOpenDiscover={() => {
                window.history.pushState(null, '', href('discover'));
                window.scrollTo(0, 0);
            }}
        />
        </>}
    </section>;
}
