'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { Fragment, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { ResearchWatchlistV8 } from '@/components/shared/ResearchWatchlist';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import { comparisonListingKey } from '@/lib/research/comparison-pins';
import { watchlistReview, type WatchlistSort } from '@/lib/research/watchlist-review';
import { useReviewDay } from '@/lib/research/use-review-day';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { AcceptedResearchEvidence, ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { useV10, V9FindStock, V9Navigation } from './v9-navigation';
import type { V9AlertsScanState } from './useV9AlertsScan';
import type { V9QuoteBatchStatus } from './useV9QuoteBatch';
import { V9WatchlistInsights, watchlistInsight } from './V9WatchlistInsights';
import { V9WeeklyReview } from './V9WeeklyReview';
import styles from './v9-workspace.module.css';
import watchlist from './v9-watchlist.module.css';
import loadingStyles from './v9-loading.module.css';
import { V9WatchlistLoading } from './V9WatchlistLoading';
import { V10QuoteCoverage, V10WatchlistIcon, V10WatchlistLayout, V10WatchlistManager, V10WatchlistRail, V10WeeklyCard } from './V10WatchlistPanels';
import { useV10WatchlistLists } from './useV10WatchlistLists';
import { V10WatchlistPlanDistances } from './V10WatchlistPlanDistances';
import v10Styles from './v10-watchlist.module.css';

type Listing = Pick<ResearchRecord, 'symbol' | 'market'>;

function WatchlistMoves({ records, quotes }: {
    records: readonly Listing[];
    quotes: ReadonlyMap<string, ResearchSnapshot['quote']>;
}) {
    const counts = { up: 0, flat: 0, down: 0, missing: 0 };
    for (const { market, symbol } of records) {
        const quote = quotes.get(`${market}:${symbol}`);
        const move = quote?.dailyChangePercent;
        if (quote?.price == null || move == null || !Number.isFinite(move)) counts.missing++;
        else if (move > 0) counts.up++;
        else if (move < 0) counts.down++;
        else counts.flat++;
    }
    if (counts.missing === records.length) return null;
    return <section className={watchlist.moves} aria-labelledby="watchlist-daily-moves">
        <div>
            <h2 id="watchlist-daily-moves">Daily moves</h2>
            <p>{records.length - counts.missing} of {records.length} saved with a move</p>
        </div>
        <div>
            <div className={watchlist.moveBar} aria-hidden="true">
                {Object.entries(counts).filter(([, count]) => count > 0).map(([tone, count]) =>
                    <span key={tone} data-tone={tone} style={{ flexGrow: count }} />)}
            </div>
            <div className={watchlist.moveCounts}>
                <span data-tone="up">{counts.up} up</span>
                <span>{counts.flat} flat</span>
                <span data-tone="down">{counts.down} down</span>
                {counts.missing > 0 && <span data-tone="missing">{counts.missing} unavailable</span>}
            </div>
        </div>
    </section>;
}

type WeeklySession = {
    listings: Listing[];
    saved: number;
    skipped: Listing[];
    finishedEarly: boolean;
    paused?: boolean;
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
    const findStock = useContext(V9FindStock);
    const v10 = useV10();
    const searchParams = useSearchParams();
    const health = watchlistInsight(searchParams.get('health'));
    const [query, setQuery] = useState('');
    const [market, setMarket] = useState('All');
    const [sort, setSort] = useState<WatchlistSort>('saved');
    const lists = useV10WatchlistLists(v10 && records !== null, owner);
    const [selection, setSelection] = useState<{ owner: boolean; id: string } | null>(null);
    const [listTarget, setListTarget] = useState<{ owner: boolean; listing: Listing | null } | null>(null);
    const listDialog = useRef<HTMLDialogElement>(null);
    const selectedList = selection?.owner === owner ? lists.lists.find(list => list.id === selection.id) : undefined;
    const listId = selection?.owner === owner && selection.id === 'favorites' ? 'favorites' : selectedList?.id ?? 'all';
    const listMembers = listId === 'favorites' ? lists.favorites : selectedList?.listings;
    const v10Members = searchParams.get('reviewFilter') === 'due' && owner ? undefined : listMembers;
    const openLists = (listing: Listing | null) => {
        setListTarget({ owner, listing });
        listDialog.current?.showModal();
    };
    const view = (!v10 || owner) && searchParams.get('reviewFilter') === 'due' ? 'due' : 'all';
    const setView = (next: 'all' | 'due') => {
        if (view === next) return;
        const url = new URL(window.location.href);
        if (next === 'due') url.searchParams.set('reviewFilter', 'due');
        else url.searchParams.delete('reviewFilter');
        window.history.pushState(null, '', url);
    };
    const [triggeredOnly, setTriggeredOnly] = useState(false);
    const [triggeredRecheck, setTriggeredRecheck] = useState<{
        records: readonly ResearchRecord[];
        matches: ReadonlySet<string>;
    } | null>(null);
    const [heldOnly, setHeldOnly] = useState(false);
    const [comparisonKeys, setComparisonKeys] = useState<readonly string[]>([]);
    const [session, setSession] = useState<WeeklySession | null>(null);
    const recapTitle = useRef<HTMLHeadingElement>(null);
    const comparisonStatus = useRef<HTMLParagraphElement>(null);
    const today = useReviewDay();
    const reviewedOrSkipped = session ? session.saved + session.skipped.length : 0;
    const complete = !!session && (session.finishedEarly || reviewedOrSkipped === session.listings.length);
    const activeSession = Boolean(session && owner && !health && !complete && !session.paused);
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
    const recheckTriggered = () => {
        if (records && alertsScan.status === 'ready') {
            setTriggeredRecheck({ records, matches: alertsScan.matchedListings });
        }
        alertsScan.scan();
    };

    const status = error ? <p className={styles.watchlistStatus} role="alert">{error}{records && ' Previously loaded watchlist records remain visible.'}</p>
        : loading && records ? <p className={styles.watchlistStatus} role="status">Refreshing your watchlist…</p> : null;

    const retainingCheck = alertsScan.status === 'loading' || alertsScan.status === 'error';
    if (triggeredRecheck && (!retainingCheck || triggeredRecheck.records !== records)) {
        setTriggeredRecheck(null);
    }
    const previousMatches = triggeredRecheck && retainingCheck && triggeredRecheck.records === records
        ? triggeredRecheck.matches : null;
    const triggeredMatches = alertsScan.status === 'ready' ? alertsScan.matchedListings : previousMatches;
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
            : triggeredOnly && triggeredMatches && !heldOnly ? previousMatches
                ? 'The previous check found no stocks with triggered rules or active alerts.'
                : 'No saved stocks currently have triggered rules or active alert conditions.' : undefined;

    const startWeeklyReview = (ordered: readonly ResearchRecord[]) => setSession({
        listings: ordered.map(({ market, symbol }) => ({ market, symbol })), saved: 0, skipped: [], finishedEarly: false,
    });
    const resumeWeeklyReview = () => setSession(current => current && { ...current, paused: false });
    const selectForCompare = (key: string) => setComparisonKeys(selectedKeys.includes(key)
        ? selectedKeys.filter(selected => selected !== key) : [...selectedKeys, key]);
    const dueRecords = v10 && owner ? (records ?? []).filter(record => watchlistReview(record, today).dueThisWeek) : [];
    const queueHref = href('research', { tab: 'watchlist', reviewFilter: 'due' });

    // The filters outlive the access check. An owner session ends on access loss.
    if (session && (!owner || (health && (!v10 || !session.paused)))) setSession(null);
    let weeklyReview = null;
    if (session && owner && !complete && (activeSession || (v10 && session.paused))) {
        const listing = session.listings[reviewedOrSkipped];
        const record = savedListings.get(researchListingKey(listing.market, listing.symbol));
        weeklyReview = <V9WeeklyReview key={researchListingKey(listing.market, listing.symbol)} listing={listing} record={record}
            position={reviewedOrSkipped + 1} total={session.listings.length} theme={theme}
            active={activeSession}
            onPause={v10 ? () => setSession({ ...session, paused: true }) : undefined}
            onSkip={() => setSession({ ...session, skipped: [...session.skipped, listing] })}
            onFinish={() => setSession({ ...session, finishedEarly: true })}
            onSaved={saved => {
                onSavedOwner(saved);
                setSession(current => current === session ? { ...session, saved: session.saved + 1 } : current);
            }} />;
    }
    if (!v10 && weeklyReview) return weeklyReview;

    const remainingDue = session && complete && records ? session.listings.filter(({ market, symbol }) => {
        const record = savedListings.get(researchListingKey(market, symbol));
        return record && watchlistReview(record, today).dueThisWeek;
    }).length : null;

    const empty = records?.length === 0 && !loading && !error;
    const showRail = v10 && records !== null && (records.length > 0 || session?.paused);
    const Layout = v10 && (records === null || showRail) ? V10WatchlistLayout : Fragment;
    const filters = !health && records && records.length > 0 && <div className={v10 ? v10Styles.filterActions : styles.watchlistFilterBar}>
        <button type="button" className={v10 ? v10Styles.outlined : styles.watchlistFilterBtn} aria-pressed={heldOnly}
            disabled={!portfolioHoldings} onClick={() => setHeldOnly(!heldOnly)}>Held in portfolio</button>
        <button type="button" className={v10 ? v10Styles.outlined : styles.watchlistFilterBtn} aria-pressed={triggeredOnly}
            data-testid="watchlist-triggered-filter" onClick={toggleTriggered}>
            <span>Triggered rules</span>
            {triggeredMatches && <span className={styles.triggeredCount}>{triggeredMatches.size}</span>}
        </button>
        {v10 && (heldOnly || triggeredOnly) && <button type="button" className={v10Styles.textAction} onClick={() => {
            setHeldOnly(false); setTriggeredOnly(false);
        }}>Clear filters</button>}
    </div>;
    return <>
    {weeklyReview && <div hidden={!activeSession}>{weeklyReview}</div>}
    <section className={v10 ? v10Styles.page : `${styles.card} ${styles.watchlistView} ${watchlist.view}`} aria-labelledby="v9-watchlist-title"
        hidden={activeSession}
        data-empty-watchlist={empty}>
        {v10 ? <div className={v10Styles.toolbar}>
            <h1 id="v9-watchlist-title" className={v10Styles.visuallyHidden}>Watchlist</h1>
            {owner ? <Link href={queueHref} className={v10Styles.reviewCue}>
                <V10WatchlistIcon name="clock" />{records ? dueRecords.length + ' due this week' : 'Review queue'}
            </Link> : <span className={v10Styles.reviewCue}>{records ? 'Saved on this device' : 'Saved research'}</span>}
            <div className={v10Styles.toolbarActions}>
                {findStock && (health || !empty) && <button type="button" className={`${v10Styles.outlined} ${v10Styles.findStocks}`} onClick={findStock}>
                    <V10WatchlistIcon name="search" /><span>Find stocks</span>
                </button>}
                <button type="button" className={v10Styles.outlined} aria-haspopup="dialog" disabled={!lists.ready}
                    onClick={() => openLists(null)}><V10WatchlistIcon name="folder" />Manage lists</button>
            </div>
            {records && <V10WatchlistManager key={String(owner)} dialog={listDialog}
                listing={listTarget?.owner === owner ? listTarget.listing : null} data={lists} onReload={onReload} loading={loading} />}
        </div> : <div className={watchlist.header}>
            <div>
                <h1 id="v9-watchlist-title" className={styles.heroTitle}>Watchlist</h1>
                {records && <p>{owner ? 'Owner workspace · Saved research' : 'Guest workspace · Saved on this device'}</p>}
            </div>
            {!health && empty && findStock &&
                <button type="button" className={styles.ghostBtn} onClick={findStock}>Search stocks</button>}
            {filters}
        </div>}
        <nav className={v10 ? v10Styles.nav : styles.underlineTabs} aria-label="Watchlist sections">
            <Link className={styles.uTab} href={href('research', { tab: 'watchlist' })} aria-current={!health && (!v10 || view === 'all') ? 'page' : undefined}>Saved stocks</Link>
            {v10 && owner && <Link className={styles.uTab} href={queueHref} aria-current={!health && view === 'due' ? 'page' : undefined}>Review queue</Link>}
            <Link className={styles.uTab} href={href('research', { tab: 'watchlist', health: health ?? 'changes' })} aria-current={health ? 'page' : undefined}>Insights</Link>
        </nav>
        {!v10 && !health && !!records?.length && (quoteStatus === 'ready' || (quoteStatus === 'loading' && quotes.size > 0)
            ? <WatchlistMoves records={records} quotes={quotes} />
            : quoteStatus === 'loading' && <div className={watchlist.moves}>
                <div><h2>Daily moves</h2><p>Loading quotes…</p></div>
                <span aria-hidden="true" className={`${loadingStyles.bone} ${watchlist.movePending}`} />
            </div>)}
        {health ? <>
            {status}
            {records ? <V9WatchlistInsights active={health} records={records} owner={owner} theme={theme} onOpenStock={onOpenStock} onStageEvidence={onStageEvidence} />
                : error ? <div><ActionIconButton icon="refresh" label="Reload watchlist" className={styles.ghostBtn} onClick={onReload} /></div>
                    : <V9WatchlistLoading message="Loading your watchlist…" />}
        </> : <>
        {owner && session && complete && <section className={`${styles.card} ${watchlist.recap}`} aria-labelledby="weekly-recap-title">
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
        {triggeredOnly && !!records?.length && (
            <div className={`${styles.triggeredStatusBar} ${watchlist.triggerState}`} role="status" data-testid="watchlist-triggered-status">
                {alertsScan.status === 'loading' ? (
                    <span>Checking {alertsScan.monitoredCount} saved stocks for triggered rules and active conditions…{previousMatches && ' Showing matches from the previous check.'}</span>
                ) : alertsScan.status === 'error' ? (
                    <>
                        <span>{alertsScan.error} {previousMatches
                            ? 'Showing matches from the previous check. These results may be out of date.'
                            : 'Showing the list without the triggered rules filter.'}</span>
                        <button type="button" className={styles.textLink} onClick={alertsScan.scan}>Retry check</button>
                    </>
                ) : alertsScan.status === 'ready' ? (
                    <>
                        <span>
                            Showing stocks with active alerts or matched monitoring rules ({alertsScan.matchedListings.size} of {alertsScan.data?.monitoredCount ?? alertsScan.monitoredCount} checked) · On-demand check
                        </span>
                        <div className={styles.triggeredStatusActions}>
                            <button type="button" className={styles.textLink} onClick={recheckTriggered}>Re-check</button>
                            <button type="button" className={styles.textLink} onClick={() => setTriggeredOnly(false)}>Clear filter</button>
                        </div>
                    </>
                ) : null}
            </div>
        )}
        {v10 && owner && view === 'all' && !!records?.length && <V10WatchlistPlanDistances
            records={records} quotes={quotes} status={quoteStatus} today={today} href={href} />}
        <Layout>
        <ResearchWatchlistV8
            workspace="v9"
            records={records}
            isUnsaved={isUnsaved}
            status={v10 && lists.error ? <>{status}<p className={styles.watchlistStatus} role="alert">{lists.error}</p></> : status}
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
            v10={v10 ? { filterActions: filters, onFindStock: empty ? findStock ?? undefined : undefined, listId, lists: lists.lists,
                onList: id => {
                    setSelection({ owner, id: id === 'due' ? 'all' : id });
                    setView(id === 'due' ? 'due' : 'all');
                },
                activeFilters: Number(heldOnly) + Number(triggeredOnly) + Number(market !== 'All') + Number(sort !== 'saved' && view !== 'due'),
            } : undefined}
            onStartWeeklyReview={session?.paused ? undefined : startWeeklyReview}
            quotes={quotes}
            quoteStatus={quoteStatus}
            quoteError={quoteError}
            extraFilter={heldOnly || (triggeredOnly && triggeredMatches) || v10Members ? record => {
                const key = researchListingKey(record.market, record.symbol);
                return (!heldOnly || heldListings.has(key)) && (!triggeredOnly || !triggeredMatches || triggeredMatches.has(key))
                    && (!v10Members || v10Members.includes(key));
            } : undefined}
            onClearExtraFilter={() => { setHeldOnly(false); setTriggeredOnly(false); setSelection(null); }}
            extraEmptyMessage={emptyMessage ?? (v10Members?.length === 0 ? 'No listings have been added to this list yet.' : undefined)}
            listAction={!v10 && canCompare && <div className={watchlist.compare}>
                <div className={watchlist.comparePrompt}>
                    <strong>Compare watchlist stocks</strong>
                    <p ref={comparisonStatus} role="status" tabIndex={-1}>{first
                        ? `${first.symbol} (${first.market})${second ? ` · ${second.symbol} (${second.market})` : ' selected for Compare'}`
                        : 'Select two stocks to compare.'}</p>
                </div>
                <div className={watchlist.compareSlots} aria-hidden="true">
                    <span data-selected={first ? '' : undefined}>{first?.symbol ?? '—'}</span>
                    <span data-selected={second ? '' : undefined}>{second?.symbol ?? '—'}</span>
                </div>
                {compareHref && <Link prefetch={false} className={styles.ghostBtn} href={compareHref}>Compare selected stocks</Link>}
                {first && <button type="button" className={styles.textLink} onClick={() => {
                    setComparisonKeys([]);
                    comparisonStatus.current?.focus();
                }}>Clear selection</button>}
            </div>}
            rowAction={canCompare || v10 ? record => {
                const key = researchListingKey(record.market, record.symbol);
                const checked = selectedKeys.includes(key);
                const disabled = !checked && (selectedKeys.length === 2 || comparisonListingKey(record) === firstIdentity);
                if (v10) return <>
                    <button type="button" className={`${v10Styles.iconAction} ${v10Styles.favorite}`} aria-pressed={lists.favorites.includes(key)}
                        disabled={!lists.ready} aria-label={`Favorite ${record.symbol} (${record.market})`} title="Favorite"
                        onClick={() => void lists.toggleFavorite(key)}><V10WatchlistIcon name="star" /></button>
                    <button type="button" className={v10Styles.iconAction} aria-haspopup="dialog" disabled={!lists.ready}
                        aria-label={`Manage lists for ${record.symbol} (${record.market})`} title="Manage lists"
                        onClick={() => openLists(record)}><V10WatchlistIcon name="folder" /></button>
                    {canCompare && <button type="button" className={v10Styles.iconAction} aria-pressed={checked} disabled={disabled}
                        aria-label={`Select ${record.symbol} (${record.market}) for Compare`} title="Select for Compare" onClick={() => selectForCompare(key)}>
                        <V10WatchlistIcon name="compare" />
                    </button>}
                </>;
                return <label className={`${styles.watchlistCompareChoice} ${watchlist.choice}`}>
                    <input type="checkbox" checked={checked}
                        disabled={disabled}
                        aria-label={`Select ${record.symbol} (${record.market}) for Compare`}
                        onChange={() => selectForCompare(key)} />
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
        {showRail && <V10WatchlistRail>
            <V10WeeklyCard due={dueRecords} today={today} owner={owner} queue={view === 'due'} queueHref={queueHref}
                paused={!!session?.paused} onStart={startWeeklyReview} onResume={resumeWeeklyReview} />
            {view === 'all' && records.length > 0 && <section className={v10Styles.compareCard} aria-labelledby="v10-watchlist-compare-title">
                <h2 id="v10-watchlist-compare-title">Compare watchlist stocks</h2>
                <p>{canCompare ? 'Select two listings using the compare icon.' : 'Save another listing to select a pair from your watchlist.'}</p>
                {canCompare && <div className={v10Styles.compareSlots} aria-live="polite">
                    {[first, second].map((record, index) => record
                        ? <button type="button" key={index} onClick={() => selectForCompare(selectedKeys[index])}
                            aria-label={`Remove ${record.symbol} (${record.market}) from selection`}>{record.symbol} ({record.market}) <span aria-hidden="true">×</span></button>
                        : <span key={index}>Stock {index + 1}</span>)}
                </div>}
                <Link prefetch={false} className={compareHref ? v10Styles.solid : v10Styles.railLink} href={compareHref ?? href('research', { tab: 'compare' })}>
                    {compareHref ? 'Compare selected stocks' : 'Open Compare'}
                </Link>
            </section>}
            {records.length > 0 && <V10QuoteCoverage records={records} quotes={quotes} pending={quoteStatus === 'loading' && !quotes.size} />}
        </V10WatchlistRail>}
        </Layout>
        {v10 && view === 'all' && first && <div className={v10Styles.mobileCompare} role="status">
            <span>{first.symbol} ({first.market}){second && ` / ${second.symbol} (${second.market})`}</span>
            {compareHref ? <Link prefetch={false} className={v10Styles.solid} href={compareHref}>Compare selected</Link> : <span>Select one more</span>}
        </div>}
        </>}
    </section></>;
}
