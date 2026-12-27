import Link from 'next/link';
import { useContext } from 'react';
import { quarterlyInboxRow, quarterlyMetrics, quarterReviewLimit } from '@/lib/research/v1086-quarterly-questions';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { V9Navigation } from './v9-navigation';
import layout from './v9-workspace.module.css';
import styles from './v10-research-questions.module.css';

type Row = ReturnType<typeof quarterlyInboxRow>;
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });

export function V1087QuarterReview({ row, pending, change }: {
    row: Row;
    pending: boolean;
    change: (action: 'review' | 'carry' | 'undo') => void;
}) {
    const href = useContext(V9Navigation);
    const { question, result, history, group } = row;
    const { metric, baseline, symbol, text, direction, threshold, target } = question;
    const last = history.at(-1);
    const prior = history.filter(entry => entry.carriedAt);
    const full = history.length >= quarterReviewLimit;

    return <article>
        <small>US {symbol} · {quarterlyMetrics[metric]} · Fiscal {target.fiscalPeriod} starting {target.start}</small>
        <strong>{text}</strong>
        <p>Look for {direction} than {number.format(threshold ?? baseline.value)}%</p>
        <p>Baseline {baseline.end} · {number.format(baseline.value)}%
            {result.latest && result.kind !== 'waiting' && <> → {result.latest.end} · {number.format(result.latest.value)}%</>}</p>
        <p>{result.status}</p>
        {last && !last.carriedAt && <small>Reviewed {formatResearchTimestamp(last.reviewedAt)}. Carry forward to test the next quarter
            {threshold !== undefined ? ' with the same threshold.' : ' against this result.'}</small>}
        {prior.length > 0 && <details>
            <summary>Previous quarterly reviews · {prior.length}</summary>
            {prior.map(item => <p key={item.latest.end}>Fiscal {item.latest.fiscalPeriod} starting {item.latest.start}<br />
                {item.baseline.end} · {number.format(item.baseline.value)}%
                {' → '}{item.latest.end} · {number.format(item.latest.value)}% · {item.status}</p>)}
        </details>}
        {full && group === 'New comparable evidence' && <p>All {quarterReviewLimit} quarterly reviews are in use. Save a new question to continue.</p>}
        <div className={styles.actions}>
            {group === 'New comparable evidence' && <button type="button" className={layout.primaryBtn}
                disabled={pending || full} onClick={() => change('review')}>Mark reviewed</button>}
            {last && !last.carriedAt && <button type="button" className={layout.primaryBtn}
                onClick={() => change('carry')}>Carry forward</button>}
            {last && <button type="button" className={layout.ghostBtn}
                onClick={() => change('undo')}>{last.carriedAt ? 'Undo carry' : 'Undo review'}</button>}
            {href && <Link prefetch={false} href={href('research', { market: 'US', ticker: symbol, tab: 'overview' })
                + '#v1086-quarterly-questions'}>Open US {symbol} quarterly questions</Link>}
        </div>
    </article>;
}
