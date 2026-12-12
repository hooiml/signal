import { marketTimestampLabel } from '@/lib/market-display';
import { metricForIndicator } from '@/lib/learn/metric-links';
import type { MarketReplaySnapshot } from '@/lib/types/market-replay';
import { fullDate } from './MarketV8ConnectedData';
import { MetricGlossary } from './MetricGlossary';
import styles from './market-v8.module.css';
import pulseStyles from '@/components/v9/v9-market-pulse.module.css';

export function MarketSnapshotEvidence({ date, snapshot, loading, error, coverageNote, onRetry, pulse = false }: {
    date: string;
    snapshot: MarketReplaySnapshot | null;
    loading: boolean;
    error: string;
    coverageNote?: string | null;
    onRetry: () => void;
    pulse?: boolean;
}) {
    return <section className={`${styles.panel}${pulse ? ` ${pulseStyles.archivedEvidence}` : ''}`} aria-label="Archived indicator evidence" aria-busy={loading}>
        <h2>Evidence for {fullDate(date)}</h2>
        {loading ? <p className={pulse ? pulseStyles.trustNotice : undefined} data-state={pulse ? 'loading' : undefined} role="status">Loading this archived record…</p> : snapshot ? <>
            <p>{snapshot.summary.coverageNote ?? 'Observed snapshot. Individual source timestamps remain distinct from snapshot capture.'}</p>
            <div className={`${styles.contextList}${pulse ? ` ${pulseStyles.evidenceWells}` : ''}`}>{snapshot.components.map(item => <details key={item.key}>
                <summary><span><b>{item.displayName}</b><small>Raw {item.rawValue ?? 'unavailable'} {item.unit ?? '· unit unavailable'} · normalized {item.score ?? 'unavailable'} / 100</small></span><span aria-hidden="true">＋</span></summary>
                <p><MetricGlossary metric={metricForIndicator(item.key)}>{item.displayName}</MetricGlossary></p>
                <dl className={`${styles.keyValues} ${styles.observationTimes}`}>
                    <div><dt>Stored weight</dt><dd>{item.weight === null ? 'Unavailable' : `${(item.weight * 100).toFixed(1)}%`}
                        {pulse && item.weight !== null && <span className={pulseStyles.frequencyTrack} aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, item.weight * 100))}%` }} /></span>}
                    </dd></div>
                    <div><dt>Contribution</dt><dd>{item.score === null || item.weight === null ? 'Unavailable' : `${(item.score * item.weight).toFixed(2)} points`}</dd></div>
                    <div><dt>{item.timestampBasis === 'observed' ? 'Observed' : item.timestampBasis === 'retrieved' ? 'Retrieved' : 'Recorded time · basis unavailable'}</dt><dd>{marketTimestampLabel(item.lastUpdated)}</dd></div>
                    {item.timestampBasis === 'observed' && item.retrievedAt && <div><dt>Retrieved</dt><dd>{marketTimestampLabel(item.retrievedAt)}</dd></div>}
                </dl>
            </details>)}</div>
        </> : <div className={styles.unavailable}>
            <b>Historical indicator records unavailable</b>
            <p>This date retains its stored score only.</p>
            {coverageNote && <p>{coverageNote}</p>}
            {error && <p role="status">{error} <button type="button" onClick={onRetry}>Retry snapshot</button></p>}
        </div>}
    </section>;
}
