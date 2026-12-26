import type { ResearchRecord } from '@/lib/types/research';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import { quoteGaps } from './workspace-quotes';
import styles from './v9-workspace.module.css';

export function V10QuoteStatus({ batch, records }: {
    batch: V9QuoteBatchState;
    records: readonly ResearchRecord[];
}) {
    if (batch.status === 'idle') return null;
    const busy = batch.status === 'loading';
    const checked = Date.parse(batch.fetchedAt ?? '');
    const gaps = quoteGaps(batch.results);
    const omitted = batch.status === 'ready'
        ? new Set(records.map(record => record.market + ':' + record.symbol.trim().toUpperCase())).size - batch.results.length : 0;
    const status = busy ? 'Checking watchlist quotes…'
        : batch.error ? 'Watchlist quote request failed'
        : Number.isFinite(checked) ? 'Watchlist quotes checked ' + new Date(checked).toLocaleString()
        : 'Watchlist quote check time unavailable';
    return <section className={styles.quoteCheck} aria-label="Watchlist quote source">
        <span role="status">{status}{batch.stale && ' · Refresh due'}</span>
        {(gaps.length > 0 || omitted > 0) && <details>
            <summary>Quote gaps ({gaps.length + omitted})</summary>
            <ul>
                {gaps.map(gap => <li key={gap}>{gap}</li>)}
                {omitted > 0 && <li>{omitted} outside the 50-listing request limit</li>}
            </ul>
        </details>}
        <button type="button" className={styles.textLink} aria-disabled={busy}
            onClick={() => { if (!busy) batch.retry(); }}>Refresh watchlist quotes</button>
    </section>;
}
