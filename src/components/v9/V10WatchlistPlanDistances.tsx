import Link from 'next/link';
import { formatResearchPrice } from '@/lib/research/price-format';
import { planDistanceLabel, watchlistPlanDistances } from '@/lib/research/watchlist-plan-distances';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import type { V9Href } from './v9-navigation';
import type { V9QuoteBatchStatus } from './useV9QuoteBatch';
import watchlist from './v10-watchlist.module.css';
import styles from './v10-watchlist-plan-distances.module.css';

export function V10WatchlistPlanDistances({ records, quotes, status, today, href }: {
    records: readonly ResearchRecord[];
    quotes: ReadonlyMap<string, ResearchSnapshot['quote']>;
    status: V9QuoteBatchStatus;
    today: string;
    href: V9Href;
}) {
    const rows = watchlistPlanDistances(records, quotes, today);
    const count = rows.filter(row => !row.reason).length;
    const pending = status === 'loading' || status === 'idle';
    return <details className={`${watchlist.listCard} ${styles.panel}`}>
        <summary>Plan distances <span role="status">{pending ? 'Loading quotes…' : status === 'error'
            ? 'Quotes unavailable' : `${count} of ${rows.length} comparable`}</span></summary>
        <p>All saved stocks, closest to entry or invalidation first. Positive means the quote is above the saved price.
            Quote dates are in UTC.</p>
        {!pending && <ol aria-label="Distances to saved prices">
            {rows.map(row => <li key={row.key} data-overdue={row.review.status === 'overdue' || undefined}>
                <div>
                    <Link prefetch={false} href={href('research', { ticker: row.symbol, market: row.market })}>
                        {row.symbol} · {row.market}
                    </Link>
                    <span>{row.reviewed ? <>Last reviewed <time>{row.reviewed}</time></> : 'No review recorded'}</span>
                    {(row.review.status === 'overdue' || row.review.status === 'today') &&
                        <span className={watchlist.reviewBadge} data-status={row.review.status}>
                            {row.review.status === 'today' ? 'Review due today' : <span>Review overdue <time>{row.review.date}</time></span>}
                        </span>}
                </div>
                <div>
                    <span>Quote</span>
                    <strong>{formatResearchPrice(row.price, row.quoteCurrency)}</strong>
                    <span>{row.quoteDate ?? 'Date unavailable'}</span>
                </div>
                {(['entry', 'invalidation'] as const).map(level => {
                    const percent = level === 'entry' ? row.entryPercent : row.invalidationPercent;
                    return <div key={level}>
                        <span>{level === 'entry' ? 'Entry' : 'Invalidation'}</span>
                        <strong>{row[level] === null ? 'No usable price' : formatResearchPrice(row[level], row.planCurrency)}</strong>
                        {percent !== null && <span data-nearest={Math.abs(percent) === row.nearest}>
                            {planDistanceLabel(percent)}
                        </span>}
                    </div>;
                })}
                {row.reason && <span className={styles.reason}>{row.reason}</span>}
            </li>)}
        </ol>}
    </details>;
}
