'use client';

import { useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { ResearchWatchlistV8 } from '@/components/v8/ResearchHomeV8';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import { comparisonListingKey } from '@/lib/research/comparison-pins';
import { watchlistReview, type WatchlistSort } from '@/lib/research/watchlist-review';
import { useReviewDay } from '@/lib/research/use-review-day';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { AcceptedResearchEvidence, ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { V9Navigation } from './v9-navigation';
import type { V9AlertsScanState } from './useV9AlertsScan';
import type { V9QuoteBatchStatus } from './useV9QuoteBatch';
import { V9WatchlistInsights, watchlistInsight } from './V9WatchlistInsights';
import { V9WeeklyReview } from './V9WeeklyReview';
import styles from './v9-workspace.module.css';

type Listing = Pick<ResearchRecord, 'symbol' | 'market'>;
type WeeklySession = {
    listings: Listing[];
    saved: number;
    skipped: Listing[];
    finishedEarly: boolean;
};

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
    portfolioHoldings,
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
    readonly portfolioHoldings: PortfolioHoldingsLoadResult | null;
    readonly onReload: () => void;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
    readonly onSavedOwner: (record: ResearchRecord) => void;
    readonly onStageEvidence: (symbol: string, market: ResearchMarket, evidence: AcceptedResearchEvidence) => void;
    readonly isUnsaved: (record: ResearchRecord) => boolean;
}) {
    const href = useContext(V9Navigation)!;
    const searchParams = useSearchParams();
    const health = watchlistInsight(searchParams.get('health'));
    const [query, setQuery] = useState('');
    const [market, setMarket] = useState('All');
    const [sort, setSort] = useState<WatchlistSort>('saved');
    const view = searchParams.get('reviewFilter') === 'due' ? 'due' : 'all';
    const setView = (next: 'all' | 'due') => {
        if (view === next) return;
        const url = new URL(window.location.href);
        if (next === 'due') url.searchParams.set('reviewFilter', 'due');
        else url.searchParams.delete('reviewFilter');
        window.history.pushState(null, '', url);
    };
    const [triggeredOnly, setTriggeredOnly] = useState(false);
    const [heldOnly, setHeldOnly] = useState(false);
    const [comparisonKeys, setComparisonKeys] = useState<readonly string[]>([]);
    const [session, setSession] = useState<WeeklySession | null>(null);
    const recapTitle = useRef<HTMLHeadingElement>(null);
    const comparisonStatus = useRef<HTMLParagraphElement>(null);
    const today = useReviewDay();
    const reviewedOrSkipped = session ? session.saved + session.skipped.length : 0;
    const complete = !!session && (session.finishedEarly || reviewedOrSkipped === session.listings.length);
    useEffect(() => {
        if (complete) recapTitle.current?.focus();
    }, [complete]);

    const toggleTriggered = () => {
        const next = !triggeredOnly;
        setTriggeredOnly(next);
        if (next && records?.length && alertsScan.status !== 'ready' && alertsScan.status !== 'loading') {
            alertsScan.scan();
        }
    };

    const status = error ? <p className={styles.watchlistStatus} role="alert">{error}{records && ' Previously loaded watchlist records remain visible.'}</p>
        : loading && records ? <p className={styles.watchlistStatus} role="status">Refreshing your watchlist…</p> : null;

    const triggeredFilterActive = triggeredOnly && alertsScan.status === 'ready';
    const heldListings = new Set(portfolioHoldings?.snapshot?.holdings.map(({ market, symbol }) => researchListingKey(market, symbol)));
    const savedListings = new Map(records?.map(record => [researchListingKey(record.market, record.symbol), record]));
    const canCompare = new Set([...savedListings.values()].map(comparisonListingKey)).size >= 2;
    const selectedKeys = comparisonKeys.filter(key => savedListings.has(key));
    if (records && selectedKeys.length !== comparisonKeys.length) setComparisonKeys(selectedKeys);
    const first = savedListings.get(selectedKeys[0]);
    const second = savedListings.get(selectedKeys[1]);
    const firstIdentity = first && comparisonListingKey(first);
    const compareHref = first && second ? href('research', {
        ticker: first.symbol, market: first.market, tab: 'compare', compareFirst: selectedKeys[0], comparePeer: selectedKeys[1],
    }) : null;
    const holdingsUnavailable = portfolioHoldings?.status === 'invalid' || portfolioHoldings?.status === 'unavailable';
    const emptyMessage = heldOnly && holdingsUnavailable ? 'Accepted portfolio holdings could not be read.'
        : heldOnly && !heldListings.size ? 'No accepted portfolio holdings on this device.'
            : triggeredFilterActive && !heldOnly ? 'No saved stocks currently have triggered rules or active alert conditions.' : undefined;

    // The list and its filters outlive the access check. Only an owner session ends on access loss.
    if (session && (!owner || health)) setSession(null);
    if (session && owner && !health && !complete) {
        const listing = session.listings[reviewedOrSkipped];
        const record = savedListings.get(researchListingKey(listing.market, listing.symbol));
        return <V9WeeklyReview key={researchListingKey(listing.market, listing.symbol)} listing={listing} record={record}
            position={reviewedOrSkipped + 1} total={session.listings.length} theme={theme}
            onSkip={() => setSession({ ...session, skipped: [...session.skipped, listing] })}
            onFinish={() => setSession({ ...session, finishedEarly: true })}
            onSaved={saved => {
                onSavedOwner(saved);
                setSession(current => current === session ? { ...session, saved: session.saved + 1 } : current);
            }} />;
    }

    const remainingDue = session && complete && records ? session.listings.filter(({ market, symbol }) => {
        const record = savedListings.get(researchListingKey(market, symbol));
        return record && watchlistReview(record, today).dueThisWeek;
    }).length : null;

    return <section className={`${styles.card} ${styles.watchlistView}`} aria-labelledby="v9-watchlist-title">
        <div className={styles.sectionHead}>
            <div>
                <h1 id="v9-watchlist-title" className={styles.heroTitle}>Watchlist</h1>
                {records && <p>{owner ? 'Owner workspace · Saved research' : 'Guest workspace · Saved on this device'}</p>}
            </div>
            {!health && records && records.length > 0 && (
                <div className={styles.watchlistFilterBar}>
                    <button type="button" className={styles.watchlistFilterBtn} aria-pressed={heldOnly}
                        disabled={!portfolioHoldings} onClick={() => setHeldOnly(!heldOnly)}>Held in portfolio</button>
                    <button
                        type="button"
                        className={styles.watchlistFilterBtn}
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
        {owner && session && complete && <section className={styles.card} aria-labelledby="weekly-recap-title">
            <div className={styles.dueHead}>
                <div>
                    <h2 id="weekly-recap-title" ref={recapTitle} tabIndex={-1}>Weekly review recap</h2>
                    <p>{session.finishedEarly && 'Finished early · '}{session.saved} saved · {session.skipped.length} skipped · {remainingDue === null ? 'Due count unavailable' : `${remainingDue} remaining due this week`}</p>
                </div>
                <Link className={styles.textLink} href={href('research', { tab: 'watchlist', health: 'changes' })}>Watchlist Insights</Link>
            </div>
            {session.skipped.length > 0 && <div className={styles.dueActions}>
                <span>Skipped listings</span>
                {session.skipped.map(({ market, symbol }) => <Link key={researchListingKey(market, symbol)} className={styles.textLink}
                    href={href('research', { ticker: symbol, market, tab: 'review' })}>{market} · {symbol}</Link>)}
            </div>}
        </section>}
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
            onStartWeeklyReview={ordered => setSession({
                listings: ordered.map(({ market, symbol }) => ({ market, symbol })), saved: 0, skipped: [], finishedEarly: false,
            })}
            quotes={quotes}
            quoteStatus={quoteStatus}
            quoteError={quoteError}
            extraFilter={heldOnly || triggeredFilterActive ? record => {
                const key = researchListingKey(record.market, record.symbol);
                return (!heldOnly || heldListings.has(key)) && (!triggeredFilterActive || alertsScan.matchedListings.has(key));
            } : undefined}
            onClearExtraFilter={() => { setHeldOnly(false); setTriggeredOnly(false); }}
            extraEmptyMessage={emptyMessage}
            listAction={canCompare && <div className={styles.watchlistCompare}>
                <p ref={comparisonStatus} role="status" tabIndex={-1}>{first
                    ? `${first.symbol} (${first.market})${second ? ` · ${second.symbol} (${second.market})` : ' selected for Compare'}`
                    : 'Select two stocks to compare.'}</p>
                {compareHref && <Link prefetch={false} className={styles.ghostBtn} href={compareHref}>Compare selected stocks</Link>}
                {first && <button type="button" className={styles.textLink} onClick={() => {
                    setComparisonKeys([]);
                    comparisonStatus.current?.focus();
                }}>Clear selection</button>}
            </div>}
            rowAction={canCompare ? record => {
                const key = researchListingKey(record.market, record.symbol);
                const checked = selectedKeys.includes(key);
                return <label className={styles.watchlistCompareChoice}>
                    <input type="checkbox" checked={checked}
                        disabled={!checked && (selectedKeys.length === 2 || comparisonListingKey(record) === firstIdentity)}
                        aria-label={`Select ${record.symbol} (${record.market}) for Compare`}
                        onChange={() => setComparisonKeys(checked ? selectedKeys.filter(selected => selected !== key) : [...selectedKeys, key])} />
                    Select for Compare
                </label>;
            } : undefined}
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
