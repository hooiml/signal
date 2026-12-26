'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useState, type ReactNode } from 'react';
import { useReviewDay } from '@/lib/research/use-review-day';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { personalReviewDate } from '@/lib/research/review-lifecycle';
import { isResearchCalendarDate } from '@/lib/research/calendar-input';
import { reviewWeekEnd, sortWatchlist, watchlistHighProximity, watchlistReview, type WatchlistSort } from '@/lib/research/watchlist-review';
import type { V9QuoteBatchStatus } from '@/components/v9/useV9QuoteBatch';
import { V9WatchlistLoading } from '@/components/v9/V9WatchlistLoading';
import { V10IssuerMark } from '@/components/v9/V10IssuerMark';
import { V10WatchlistIcon, V10WatchlistReviewBadge, v10ReviewDate } from '@/components/v9/V10WatchlistPanels';
import watchlistV10 from '@/components/v9/v10-watchlist.module.css';
import { researchHref } from './research-connected-data';
import styles from './research-connected.module.css';
import loadingStyles from '../v9/v9-loading.module.css';
import watchlistV9 from '../v9/v9-watchlist.module.css';
import { V8SegmentedControl } from './SegmentedControl';

export type WatchlistView = 'all' | 'due';

export type WatchlistProps = {
    records: readonly ResearchRecord[] | null;
    status?: ReactNode;
    isUnsaved?: (record: ResearchRecord) => boolean;
    onOpen: (symbol: string, market: ResearchMarket) => void;
    owner: boolean;
    query: string;
    market: string;
    onQuery: (query: string) => void;
    onMarket: (market: string) => void;
    loading: boolean;
    onReload: () => void;
};

export function ResearchWatchlistV8({
    records, status, isUnsaved, onOpen, owner, query, market, onQuery, onMarket, loading, onReload,
    sort, onSort, view, onView, onOpenDiscover, reviewHref = (symbol, market) => researchHref(symbol, 'review', market),
    actionClassName = styles.actionButton,
    quotes, quoteStatus, quoteError,
    extraFilter, onClearExtraFilter, extraEmptyMessage, onStartWeeklyReview,
    listAction, rowAction, workspace, v10,
}: WatchlistProps & {
    sort: WatchlistSort;
    onSort: (sort: WatchlistSort) => void;
    view: WatchlistView;
    onView: (view: WatchlistView) => void;
    onOpenDiscover: () => void;
    reviewHref?: (symbol: string, market: ResearchMarket) => string;
    actionClassName?: string;
    quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>;
    quoteStatus?: V9QuoteBatchStatus;
    quoteError?: string;
    extraFilter?: (record: ResearchRecord) => boolean;
    onClearExtraFilter?: () => void;
    extraEmptyMessage?: string;
    onStartWeeklyReview?: (ordered: readonly ResearchRecord[]) => void;
    listAction?: ReactNode;
    rowAction?: (record: ResearchRecord) => ReactNode;
    workspace?: 'v9';
    v10?: {
        readonly filterActions?: ReactNode;
        readonly onFindStock?: () => void;
        readonly listId: string;
        readonly lists: readonly { id: string; name: string }[];
        readonly onList: (id: string) => void;
        readonly activeFilters: number;
    };
}) {
    const [filtersOpen, setFiltersOpen] = useState(false);
    const today = useReviewDay();
    const liveQuotes = quotes !== undefined;
    const matches = (records ?? []).filter(record =>
        (market === 'All' || record.market === market)
        && `${record.symbol} ${record.companyName}`.toLowerCase().includes(query.trim().toLowerCase())
        && (!extraFilter || extraFilter(record))
    );
    const due = owner ? matches.filter(record => watchlistReview(record, today).dueThisWeek) : [];
    const queue = owner && view === 'due';
    const hasMoveQuotes = liveQuotes && matches.some(record => {
        const quote = quotes.get(`${record.market}:${record.symbol}`);
        return typeof quote?.dailyChangePercent === 'number' && Number.isFinite(quote.dailyChangePercent);
    });
    const hasHighQuotes = liveQuotes && matches.some(record => watchlistHighProximity(quotes.get(`${record.market}:${record.symbol}`)) !== null);

    const effectiveSort: WatchlistSort = queue
        ? 'review'
        : !owner && sort === 'review'
            ? 'saved'
            : (sort === 'move' && !hasMoveQuotes) || (sort === 'high' && !hasHighQuotes)
                ? 'saved'
                : sort;

    const ordered = sortWatchlist(queue ? due : matches, effectiveSort, today, quotes);

    const sortNote = !liveQuotes
        ? 'Price sorting is unavailable: saved records do not include current quotes, 52-week highs or daily percentage changes.'
        : quoteStatus === 'loading'
            ? 'Loading live quotes for price sorting…'
            : quoteStatus === 'error'
                ? `${quoteError || 'Live quotes are unavailable.'} Saved and review sorting remain available.`
                : hasMoveQuotes || hasHighQuotes
                    ? 'Price sorts use live quotes; missing values sort last. Currencies are not combined.'
                    : 'Live quotes returned no price-change or 52-week-high figures for these stocks.';

    if (v10 && records?.length === 0) return <section className={`${watchlistV10.listCard} ${watchlistV10.emptyStart}`} aria-labelledby="v10-saved-listings">
        <h2 id="v10-saved-listings">{queue ? 'No reviews scheduled' : 'Your watchlist is empty.'}</h2>
        {status}
        <p>Open a stock in Research and choose {owner ? 'Save stock' : 'Save to watchlist'} to add it here.</p>
        {!owner && <p>Guest bookmarks have no review schedule or review history.</p>}
        <div className={watchlistV10.emptyActions}>
            {v10.onFindStock && <button type="button" className={watchlistV10.solid} onClick={v10.onFindStock}>Find stocks</button>}
            <button type="button" className={watchlistV10.outlined} onClick={onOpenDiscover}>Open Discover</button>
        </div>
    </section>;

    if (v10) return <section className={watchlistV10.listCard} aria-labelledby="v10-saved-listings">
        <div className={watchlistV10.controls}>
            <h2 id="v10-saved-listings">{queue ? 'Scheduled reviews' : 'Saved listings'}</h2>
            {status}
            {!!records?.length && <>
            <div className={watchlistV10.fields}>
                <label>Filter saved listings<span className={watchlistV10.searchField}><V10WatchlistIcon name="search" />
                    <input type="search" value={query} onChange={event => onQuery(event.target.value)} placeholder="Ticker or name" />
                </span></label>
                <label>List<select value={queue ? 'due' : v10.listId} onChange={event => v10.onList(event.target.value)}>
                    <option value="all">All saved</option>
                    <option value="favorites">Favorites</option>
                    {owner && <option value="due">Due this week</option>}
                    {v10.lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}
                </select></label>
            </div>
            <button type="button" className={`${watchlistV10.outlined} ${watchlistV10.filterToggle}`} aria-expanded={filtersOpen}
                aria-controls="v10-watchlist-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
                Filters{v10.activeFilters > 0 ? ` (${v10.activeFilters})` : ''}
            </button>
            <div className={watchlistV10.secondaryFilters} id="v10-watchlist-filters" data-open={filtersOpen}>
                <div className={watchlistV10.fields}>
                <label>Market<select value={market} onChange={event => onMarket(event.target.value)}>
                    <option value="All">All markets</option><option>US</option><option>MY</option>
                </select></label>
                <label>Sort by<select value={effectiveSort} disabled={queue} onChange={event => onSort(event.target.value as WatchlistSort)}
                    aria-describedby={records?.length ? 'v10-watchlist-sort-note' : undefined}>
                    <option value="saved">Saved order</option><option value="symbol">Symbol A–Z</option>
                    {owner && <option value="review">Review due · oldest first</option>}
                    <option value="high" disabled={!hasHighQuotes}>Closest to 52-week high</option>
                    <option value="move" disabled={!hasMoveQuotes}>Biggest daily % move</option>
                </select></label>
                </div>
                {v10.filterActions}
            </div>
            {queue && <p className={watchlistV10.listNote}>Overdue and scheduled reviews through {reviewWeekEnd(today)} (Sunday, UTC). Review-age deadlines enter after they pass.</p>}
            {queue && ordered.length > 0 && onStartWeeklyReview && <button type="button" className={watchlistV10.solid}
                onClick={() => onStartWeeklyReview(ordered)}>Start weekly review</button>}
            </>}
        </div>
        {records ? <>
            <div className={watchlistV10.caption}>
                <span role="status">{ordered.length} of {records.length} listings{queue && ordered.length > 0 && ' · Oldest due first'}</span>
                {!queue && <span>Quote currency · Daily move</span>}
            </div>
            {ordered.length > 0 ? <ul className={watchlistV10.list} data-queue={queue || undefined}>
                {ordered.map(record => {
                    const key = record.market + ':' + record.symbol;
                    const review = owner ? watchlistReview(record, today) : null;
                    const quote = quotes?.get(key);
                    const move = quote?.dailyChangePercent;
                    const highProximity = watchlistHighProximity(quote);
                    const reviewedOn = owner ? personalReviewDate(record) : null;
                    const reviewDate = review?.date ?? (reviewedOn && isResearchCalendarDate(reviewedOn) ? reviewedOn : null);
                    return <li key={key} data-testid="watchlist-row" data-symbol={record.symbol} data-market={record.market}>
                        <button type="button" className={watchlistV10.listing} onClick={() => onOpen(record.symbol, record.market)}>
                            <V10IssuerMark symbol={record.symbol} size={34} />
                            <span><strong>{record.symbol} <small>{record.market}</small> <span className={watchlistV10.openCue} aria-hidden="true">›</span></strong>
                                <span>{record.companyName || record.symbol}{isUnsaved?.(record) && ' · Unsaved note'}</span></span>
                        </button>
                        {!queue && <div className={watchlistV10.price} data-testid={quote?.price != null ? 'watchlist-row-quote' : undefined}
                            title={highProximity !== null ? highProximity.toFixed(1) + '% vs 52W high' : quote?.observedAt ?? undefined}>
                            {quote?.price != null ? <>
                                <strong>{quote.currency && quote.currency + ' '}{quote.price.toFixed(2)}</strong>
                                {typeof move === 'number' && Number.isFinite(move)
                                    ? <span data-tone={move > 0 ? 'up' : move < 0 ? 'down' : undefined}>{move >= 0 ? '+' : '−'}{Math.abs(move).toFixed(2)}%</span>
                                    : <span>Move unavailable</span>}
                                <span>{quote.observedAt ? <time dateTime={quote.observedAt}>{quote.observedAt.slice(0, 10)}</time> : 'Date unavailable'}</span>
                            </> : <span>{quoteStatus === 'loading' ? 'Loading quote…' : 'Price unavailable'}</span>}
                        </div>}
                        <div className={watchlistV10.review}>
                            <V10WatchlistReviewBadge review={review} reviewed={Boolean(reviewedOn)} />
                            {reviewDate && <time dateTime={reviewDate} title={review?.kind === 'stale' ? 'Review age deadline'
                                : review?.date ? 'Scheduled review (UTC)' : 'Last personal review (UTC)'}>
                                {v10ReviewDate.format(new Date(reviewDate + 'T00:00:00Z'))}</time>}
                        </div>
                        <div className={watchlistV10.rowActions}>
                            {owner && <a className={watchlistV10.iconAction} href={reviewHref(record.symbol, record.market)} target="_blank" rel="noopener noreferrer"
                                data-attention={review?.status === 'overdue' || review?.status === 'today' || undefined}
                                title="Open review" aria-label={`Start review for ${record.symbol} · ${record.market} (new tab)`}>
                                {queue ? 'Open review' : <V10WatchlistIcon name="review" />}
                            </a>}
                            {!queue && rowAction?.(record)}
                        </div>
                    </li>;
                })}
            </ul> : <div className={watchlistV10.empty}>
                <b>{extraEmptyMessage ?? (queue ? 'No reviews due this week match these filters.' : 'No watchlist stocks match these filters.')}</b>
                <button type="button" className={watchlistV10.outlined} onClick={() => {
                    onQuery(''); onMarket('All'); onView('all'); onClearExtraFilter?.();
                }}>Show all saved stocks</button>
            </div>}
        </> : status ? <div className={watchlistV10.empty}>
            <ActionIconButton icon="refresh" label="Reload watchlist" className={watchlistV10.outlined} disabled={loading} busy={loading} onClick={onReload} />
        </div> : <V9WatchlistLoading message="Loading your watchlist…" layout="list" />}
        {!!records?.length && <p id="v10-watchlist-sort-note" className={quoteStatus === 'error' ? watchlistV10.listNote : watchlistV10.visuallyHidden}>{sortNote}</p>}
    </section>;

    return <>
            {status}
            <div className={styles.homeControls} data-workspace={workspace}>
                <label>Find in watchlist<input type="search" value={query} onChange={event => onQuery(event.target.value)} placeholder="Company or ticker" /></label>
                <label>Market<select value={market} onChange={event => onMarket(event.target.value)}><option>All</option><option>US</option><option>MY</option></select></label>
                <label>Sort watchlist<select value={effectiveSort} disabled={queue} onChange={event => onSort(event.target.value as WatchlistSort)} aria-describedby={records?.length ? 'watchlist-sort-note' : undefined}>
                    <option value="saved">Saved order</option><option value="symbol">Symbol A–Z</option>
                    {owner && <option value="review">Review due · oldest first</option>}
                    <option value="high" disabled={!hasHighQuotes}>{hasHighQuotes ? 'Closest to 52-week high' : liveQuotes && quoteStatus === 'loading' ? 'Closest to 52-week high · loading…' : 'Closest to 52-week high · unavailable'}</option>
                    <option value="move" disabled={!hasMoveQuotes}>{hasMoveQuotes ? 'Biggest daily % move' : liveQuotes && quoteStatus === 'loading' ? 'Biggest daily % move · loading…' : 'Biggest daily % move · unavailable'}</option>
                </select></label>
                <ActionIconButton icon="refresh" label="Reload watchlist" className={actionClassName} disabled={loading} busy={loading} onClick={onReload} />
            </div>
            {!!records?.length && <p id="watchlist-sort-note" className={styles.homeNote}>{sortNote}</p>}
            {owner ? <>
                <V8SegmentedControl kind="pressed" label="Watchlist view" legendClassName={styles.homeLegend} className={styles.homeViews} value={view} onChange={onView} options={[
                    { value: 'all', label: 'All saved' },
                    { value: 'due', label: <>Due this week <span className={styles.homeCount}>{records ? due.length : '…'}</span></> },
                ]} />
                <p className={styles.homeNote}>Overdue reviews and scheduled reviews through {reviewWeekEnd(today)} (Sunday, UTC). Review-age deadlines enter after they pass. Counts follow your search and market filters.</p>
            </> : records !== null && <p className={styles.homeNote}>Guest bookmarks have no review schedule or review history.</p>}
            {records && records.length === 0 && <div className={styles.homeEmpty}>
                <b>Your watchlist is empty.</b>
                <p>Search for a company above and choose {workspace === 'v9' ? 'Save to watchlist' : 'Save stock'}, or find ideas in Discover.</p>
                <button type="button" className={actionClassName} onClick={onOpenDiscover}>Open Discover</button>
            </div>}
            {!!records?.length && <>
            <p className={styles.homeNote} role="status">Showing {ordered.length} of {records.length} loaded stocks{queue ? ' · oldest due first' : ''}.</p>
            {queue && ordered.length > 0 && onStartWeeklyReview && <button type="button" className={actionClassName}
                onClick={() => onStartWeeklyReview(ordered)}>Start weekly review</button>}
            {!ordered.length && <div className={styles.homeEmpty}><b>{extraEmptyMessage ?? (queue ? 'No reviews due this week match these filters.' : 'No watchlist stocks match these filters.')}</b><button type="button" className={actionClassName} onClick={() => { onQuery(''); onMarket('All'); onView('all'); onClearExtraFilter?.(); }}>Show all saved stocks</button></div>}
            {listAction}
            <ul className={styles.homeList} data-quotes={liveQuotes || undefined} data-workspace={workspace}>{ordered.map(record => {
                const review = owner ? watchlistReview(record, today) : null;
                const quote = liveQuotes ? quotes.get(`${record.market}:${record.symbol}`) : undefined;
                const highProx = liveQuotes ? watchlistHighProximity(quote) : null;
                return <li key={`${record.market}:${record.symbol}`} data-testid="watchlist-row" data-symbol={record.symbol} data-market={record.market}>
                <button type="button" onClick={() => onOpen(record.symbol, record.market)}>
                    {workspace === 'v9' && <i className={styles.listingMark} aria-hidden="true">{record.symbol.slice(0, 2)}</i>}
                    <b>{record.symbol}</b>
                    <span>{record.companyName || record.symbol}</span>
                    <small>{record.market}{isUnsaved?.(record) ? ' · Unsaved note' : ''}</small>
                    <span aria-hidden="true">↗</span>
                </button>
                {liveQuotes && quote && quote.price !== null && (
                    <div className={styles.homeQuote} data-testid="watchlist-row-quote">
                        <strong>{quote.currency ? `${quote.currency} ` : ''}{quote.price.toFixed(2)}</strong>
                        {typeof quote.dailyChangePercent === 'number' && Number.isFinite(quote.dailyChangePercent) && (
                            <span className={styles.homeMove} data-tone={quote.dailyChangePercent >= 0 ? 'up' : 'down'}>
                                {quote.dailyChangePercent >= 0 ? '+' : '−'}{Math.abs(quote.dailyChangePercent).toFixed(2)}%
                            </span>
                        )}
                        {highProx !== null && (
                            <small>{highProx >= -0.05 ? 'At 52W high' : `${highProx.toFixed(1)}% vs 52W high`}</small>
                        )}
                    </div>
                )}
                {workspace === 'v9' && quoteStatus === 'loading' && quote?.price == null && (
                    <span aria-hidden="true" className={watchlistV9.quotePending}><span className={loadingStyles.bone} /></span>
                )}
                <div className={styles.homeReview} data-review-status={workspace === 'v9' ? review?.status : undefined}>
                    <div><b>{!review ? 'No review schedule' : review.status === 'overdue' ? 'Overdue' : review.status === 'today' ? 'Due today' : review.status === 'upcoming' ? 'Upcoming' : 'No scheduled review'}</b>
                        {review?.date && <><time dateTime={review.date}>{review.date} UTC</time><small>{review.kind === 'stale' ? 'Review age deadline passed' : 'Scheduled review'}</small></>}
                    </div>
                    {owner && <a href={reviewHref(record.symbol, record.market)} target="_blank" rel="noopener noreferrer" aria-label={`Start review for ${record.symbol} · ${record.market} (new tab)`}>Start review ↗</a>}
                </div>
                {rowAction?.(record)}
            </li>;
            })}</ul></>}
            {!records && !status && (workspace === 'v9' ? <V9WatchlistLoading message="Loading your watchlist…" layout="list" />
                : <p role="status">Loading your watchlist…</p>)}
    </>;
}
