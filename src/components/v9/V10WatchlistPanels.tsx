import { useState, type ReactNode, type RefObject } from 'react';
import Link from 'next/link';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { formatResearchPrice } from '@/lib/research/price-format';
import { reviewWeekEnd, sortWatchlist, watchlistReview, type WatchlistReview } from '@/lib/research/watchlist-review';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { researchListingKey } from '@/lib/research/listing-identity';
import { maxWatchlistName, type useV10WatchlistLists } from './useV10WatchlistLists';
import styles from './v10-watchlist.module.css';

const icons = {
    clock: <><circle cx="12" cy="12" r="9.5" /><path d="M12 7v5l3 2" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></>,
    folder: <path d="M3 6.5a1.5 1.5 0 0 1 1.5-1.5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" />,
    compare: <path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 4-2 5-4m3-4c1-2 2-4 4-4h3m-4-4 4 4-4 4" />,
    review: <><path d="M8 4h-3v16h14v-16h-3M8 3h8v4H8z" /><path d="m8 13 2 2 5-5" /></>,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" />,
} as const;

export function V10WatchlistIcon({ name }: { readonly name: keyof typeof icons }) {
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

export function V10WatchlistManager({ dialog, listing, data, onReload, loading }: {
    readonly dialog: RefObject<HTMLDialogElement | null>;
    readonly listing: Pick<ResearchRecord, 'market' | 'symbol'> | null;
    readonly data: ReturnType<typeof useV10WatchlistLists>;
    readonly onReload: () => void;
    readonly loading: boolean;
}) {
    const [editing, setEditing] = useState('');
    const [name, setName] = useState('');
    const [removing, setRemoving] = useState('');
    const key = listing ? researchListingKey(listing.market, listing.symbol) : null;
    const reset = () => { setEditing(''); setName(''); setRemoving(''); };
    return <dialog ref={dialog} className={styles.dialog} aria-labelledby="v10-list-dialog-title" onClose={reset}
        onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div className={styles.dialogBody}>
            <header><h2 id="v10-list-dialog-title">{listing ? `Lists for ${listing.symbol} (${listing.market})` : 'Manage lists'}</h2>
                <button type="button" className={styles.outlined} onClick={() => dialog.current?.close()}>Close</button></header>
            <p>Lists and favorites are saved in this browser for this workspace.</p>
            {key && <label className={styles.membership}><input type="checkbox" checked={data.favorites.includes(key)}
                disabled={!data.ready} onChange={() => void data.toggleFavorite(key)} />Favorites</label>}
            {data.lists.length > 0 && <ul className={styles.listNames}>{data.lists.map(list => <li key={list.id}>
                {key ? <label className={styles.membership}><input type="checkbox" checked={list.listings.includes(key)}
                    onChange={() => void data.toggleMembership(list.id, key)} />{list.name}</label> : <>
                    <b>{list.name}</b>
                    {removing === list.id ? <div><button type="button" className={styles.outlined} onClick={async () => {
                        if (await data.deleteList(list.id)) reset();
                    }}>Delete list</button><button type="button" className={styles.outlined} onClick={() => setRemoving('')}>Cancel</button></div> : <div>
                        <button type="button" className={styles.outlined} aria-label={`Rename ${list.name}`} onClick={() => { setEditing(list.id); setName(list.name); }}>Rename</button>
                        <button type="button" className={styles.outlined} aria-label={`Delete ${list.name}`} onClick={() => setRemoving(list.id)}>Delete</button>
                    </div>}
                </>}
            </li>)}</ul>}
            <form className={styles.listEditor} onSubmit={async event => {
                event.preventDefault();
                if (await data.saveList(editing, name)) reset();
            }}>
                <label>{editing ? 'Rename list' : 'New list name'}<input value={name} maxLength={maxWatchlistName} required
                    onChange={event => setName(event.target.value)} /></label>
                <button type="submit" className={styles.solid} disabled={!name.trim() || !data.ready}>{editing ? 'Save name' : 'Create list'}</button>
                {editing && <button type="button" className={styles.outlined} onClick={reset}>Cancel</button>}
            </form>
            {data.error && <p role="alert">{data.error}</p>}
            {!key && <button type="button" className={styles.textAction} onClick={onReload} disabled={loading}>
                {loading ? 'Refreshing…' : 'Reload watchlist'}</button>}
        </div>
    </dialog>;
}

export const v10ReviewDate = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeZone: 'UTC',
});

export function V10WatchlistReviewBadge({ review, reviewed }: {
    readonly review: WatchlistReview | null;
    readonly reviewed?: boolean;
}) {
    const status = !review ? 'none'
        : reviewed && (review.status === 'unscheduled' || (review.status === 'upcoming' && !review.dueThisWeek))
        ? 'current' : review.status;
    const label = status === 'overdue' ? 'Overdue' : status === 'today' ? 'Due today' : status === 'current'
        ? 'Current' : status === 'upcoming' ? 'Upcoming' : status === 'unscheduled' ? 'Unscheduled' : 'No review schedule';
    return <span className={styles.reviewBadge} data-status={status}>{label}</span>;
}

export function V10WeeklyCard({ due, today, owner, queue, queueHref, paused, onStart, onResume }: {
    readonly due: readonly ResearchRecord[];
    readonly today: string;
    readonly owner: boolean;
    readonly queue: boolean;
    readonly queueHref: string;
    readonly paused: boolean;
    readonly onStart: (records: readonly ResearchRecord[]) => void;
    readonly onResume: () => void;
}) {
    const weekEnd = reviewWeekEnd(today);
    const overdue = due.filter(record => watchlistReview(record, today).status === 'overdue').length;
    return <section className={styles.weeklyCard} aria-labelledby="v10-watchlist-weekly-title">
        <header><h2 id="v10-watchlist-weekly-title">Weekly review</h2><span><V10WatchlistIcon name="clock" /></span></header>
        {owner ? <>
            <p className={styles.dueNumber}><strong>{due.length}</strong> {due.length === 1 ? 'review' : 'reviews'} due this week</p>
            <p>{overdue} overdue{weekEnd && ' · Week ending ' + v10ReviewDate.format(new Date(weekEnd + 'T00:00:00Z')) + ' (UTC)'}</p>
            {!queue && due.length > 0 && <ul className={styles.duePreview}>{due.slice(0, 3).map(record =>
                <li key={record.market + ':' + record.symbol}>
                    <b>{record.symbol} ({record.market})</b>
                    <V10WatchlistReviewBadge review={watchlistReview(record, today)} />
                </li>)}</ul>}
            {!queue && (paused || due.length > 0) && <button type="button" className={styles.solid}
                onClick={paused ? onResume : () => onStart(sortWatchlist(due, 'review', today))}>
                {paused ? 'Resume weekly review' : 'Start weekly review'}
            </button>}
            {queue && paused && <button type="button" className={styles.solid} onClick={onResume}>Resume weekly review</button>}
            {!queue && <Link href={queueHref} className={styles.railLink}><span aria-hidden="true">›</span> View review queue</Link>}
        </> : <p>Guest bookmarks have no review schedule or review history.</p>}
    </section>;
}

export function V10QuoteCoverage({ records, quotes, pending }: {
    readonly records: readonly ResearchRecord[];
    readonly quotes: ReadonlyMap<string, ResearchSnapshot['quote']>;
    readonly pending: boolean;
}) {
    const counts = { up: 0, flat: 0, down: 0, missing: 0 };
    const observed: string[] = [];
    const gaps = [];
    for (const { market, symbol } of records) {
        const quote = quotes.get(researchListingKey(market, symbol));
        const gap = quote?.openingGap;
        if (gap) gaps.push({ market, symbol, gap, currency: quote.currency, change: (gap.open - gap.close) / gap.close * 100 });
        const move = quote?.dailyChangePercent;
        if (quote?.price != null && quote.observedAt && Number.isFinite(Date.parse(quote.observedAt))) observed.push(quote.observedAt);
        if (quote?.price == null || move == null || !Number.isFinite(move)) counts.missing++;
        else if (move > 0) counts.up++;
        else if (move < 0) counts.down++;
        else counts.flat++;
    }
    const timestamps = observed.sort((a, b) => Date.parse(a) - Date.parse(b));
    const latest = timestamps[timestamps.length - 1];
    gaps.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
    const label = (key: string) => key === 'missing' ? 'unavailable' : key;
    return <section className={styles.quoteCard} aria-labelledby="v10-watchlist-quotes-title">
        <h2 id="v10-watchlist-quotes-title">Quote coverage</h2>
        <p>{pending ? 'Checking available quotes…' : records.length - counts.missing + ' of ' + records.length + ' saved with a daily move'}</p>
        {records.length > 0 && <div className={styles.moveBar} aria-hidden="true">
            {Object.entries(counts).filter(([, count]) => count > 0).map(([key, count]) =>
                <span key={key} data-tone={key} style={{ flexGrow: count }} />)}
        </div>}
        <div className={styles.moveCounts}>
            {Object.entries(counts).filter(([key, count]) => key !== 'missing' || count > 0).map(([key, count]) =>
                <span key={key} data-tone={key}>{count} {label(key)}</span>)}
        </div>
        {latest && <p>Latest quote · <time dateTime={latest}>{formatResearchTimestamp(latest)}</time></p>}
        {!pending && (gaps.length ? <details className={styles.gaps}>
            <summary>Overnight gaps · {gaps.length} of {records.length} saved</summary>
            <p>Previous close to next open, largest moves first. Opens up to four days old. Splits can affect prices.</p>
            <ul>{gaps.map(({ market, symbol, currency, gap, change }) =>
                <li key={researchListingKey(market, symbol)}>
                    <div><b>{symbol} ({market})</b>
                        <strong data-tone={change > 0 ? 'up' : change < 0 ? 'down' : 'flat'}>{change > 0 ? '+' : ''}{change.toFixed(2)}%</strong>
                    </div>
                    <div><time dateTime={gap.closeDate}>{v10ReviewDate.format(new Date(gap.closeDate))} close</time>
                        <span>{formatResearchPrice(gap.close, currency)}</span></div>
                    <div><time dateTime={gap.openDate}>{v10ReviewDate.format(new Date(gap.openDate))} open</time>
                        <span>{formatResearchPrice(gap.open, currency)}</span></div>
                </li>)}</ul>
        </details> : <p>Overnight gaps unavailable. A prior close and an open within the last four days are required.</p>)}
    </section>;
}

export function V10WatchlistRail({ children }: { readonly children: ReactNode }) {
    return <aside className={styles.rail} aria-label="Watchlist summary">{children}</aside>;
}

export function V10WatchlistLayout({ children }: { readonly children: ReactNode }) {
    return <div className={styles.layout}>{children}</div>;
}
