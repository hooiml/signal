import { useMemo, useState } from 'react';
import type { SavedDecisionTimeline } from '@/lib/research/outcome-analytics';
import { minimumDecisionCohortSize } from '@/lib/research/paper-decisions';
import { recordedPriceChanges, repeatedDirections, summarizeChanges } from '@/lib/research/recorded-price-changes';
import styles from './v9-insights.module.css';

const change = (value: number) => (value > 0 ? '+' : '') + value.toFixed(2) + '%';

export function V9RecordedPriceChanges({ timeline }: { timeline: readonly SavedDecisionTimeline[] }) {
    const horizons = useMemo(() => recordedPriceChanges(timeline), [timeline]);
    const [selection, setSelection] = useState('');
    const current = horizons.find(item => item.label === selection) ?? horizons.find(item => item.groups.size)
        ?? horizons.find(item => item.excluded);
    if (!current) return null;
    const count = [...current.groups.values()].reduce((sum, group) => sum + group.length, 0);
    return <section className={styles.panel} aria-label="Recorded price changes">
        <div className={styles.header}>
            <h2>Recorded price changes</h2>
            <label>Review horizon
                <select value={current.label} onChange={event => setSelection(event.target.value)}>
                    {horizons.map(({ label }) => <option key={label}>{label}</option>)}
                </select>
            </label>
        </div>
        <p>Compare each decision type with all decisions in the same market, currency and horizon. Each original counts once at its latest resolved review.</p>
        <p role="status">{count + current.excluded === 0 ? 'No resolved decisions in this horizon.'
            : `${count} of ${count + current.excluded} resolved decisions have comparable prices over ${current.label} (UTC).`}
            {current.excluded > 0 && ` Excluded ${current.excluded} with missing or invalid prices or unmatched currencies.`}</p>
        {[...current.groups].map(([group, observations]) => <div key={current.label + group} className={styles.sample}>
            <h3>{group}</h3>
            {repeatedDirections(observations).map(({ decision, count, total, direction }) =>
                <p key={decision}><strong>After “{decision}”</strong> the recorded price was {direction} at review for {count} of {total} listings.</p>)}
            <table aria-label={group + ' recorded price changes'}>
                <thead><tr><th scope="col">Decision</th><th scope="col">Sample</th><th scope="col">Median change</th></tr></thead>
                <tbody>{summarizeChanges(observations).map(({ label, median, count }) =>
                    <tr key={label}><th scope="row">{label}</th><td>{count}</td><td>{median === null ? 'Too few' : change(median)}</td></tr>)}</tbody>
            </table>
            <details>
                <summary>Review price pairs ({observations.length})</summary>
                {observations.map(item => <div className={styles.line} key={item.key}>
                    <strong>{item.symbol} · {item.decision}</strong>
                    <span>{item.start} → {item.end} · {item.days} {item.days === 1 ? 'day' : 'days'}</span>
                    <span>{item.from} → {item.to} · {change(item.change)}</span>
                </div>)}
            </details>
        </div>)}
        <p>Medians need {minimumDecisionCohortSize} price pairs per row. The same stock can recur and review periods can overlap.</p>
        <p>A repeated direction needs {minimumDecisionCohortSize} or more distinct listings with the same decision and at least 80% moving the same way. Only the latest comparable pair per listing counts here.</p>
        <p>Saved prices only, without adjustments for splits, dividends or fees. These changes don’t measure trading performance or validate future results.</p>
    </section>;
}
