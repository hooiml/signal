'use client';

import { useEffect, useState } from 'react';
import { compareSameScoreDates } from '@/lib/market-same-score';
import type { SignalConfig } from '@/lib/signal-config';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { parseMarketReplaySnapshot, type MarketReplaySnapshot, type MarketReplaySummary } from '@/lib/types/market-replay';
import { formatMarketDates, fullDate } from './MarketConnectedData';
import { signed, type Point } from './market-display';
import { readData, ReadFailure, readPolicies } from './read-data';
import styles from './market-connected.module.css';
import pulse from '@/components/v9/v9-market-pulse.module.css';

type Props = {
    point: Point;
    snapshot: MarketReplaySnapshot | null;
    loadingSnapshot: boolean;
    config: SignalConfig;
    v10?: boolean;
    calibration?: MarketSignal['metadata']['historical_validation'];
    summaries?: readonly MarketReplaySummary[];
    snapshots?: Readonly<Record<string, MarketReplaySnapshot>>;
    states?: Readonly<Record<string, 'pending' | 'loaded' | 'failed' | 'unavailable'>>;
    indexError: string;
    retryIndex: () => void;
};

export function MarketSameScoreComparison({ point, snapshot, loadingSnapshot, config, v10, calibration, summaries, snapshots, states, indexError, retryIndex }: Props) {
    const [choice, setChoice] = useState('');
    const rounded = Math.round(point.value);
    const matches = summaries?.filter(row => row.date !== point.date && Math.round(row.score) === rounded)
        .sort((a, b) => b.date.localeCompare(a.date));
    const selected = matches?.find(row => row.date === choice)
        ?? matches?.find(row => row.origin === 'observed' && row.hasFullEvidence) ?? matches?.[0];
    const indexedPoint = summaries?.find(row => row.date === point.date);
    let notice = '';
    if (loadingSnapshot) notice = 'Loading the selected reading…';
    else if (!snapshot || point.origin !== 'observed' || indexedPoint?.hasFullEvidence === false) {
        notice = `${fullDate(point.date)} has no recorded indicator components available for comparison.`;
    } else if (snapshot.summary.score !== point.value || (indexedPoint && (indexedPoint.score !== point.value
        || indexedPoint.updatedAt !== snapshot.summary.updatedAt || indexedPoint.origin !== snapshot.summary.origin))) {
        notice = 'The archive has changed since this reading was selected. Reopen Market Pulse to compare the updated records.';
    } else if (!summaries) notice = indexError || 'Loading archived dates…';
    else if (!selected) notice = `No other date in this archive has a rounded score of ${rounded}.`;
    else if (!selected.hasFullEvidence || selected.origin !== 'observed') {
        notice = `${fullDate(selected.date)} has no recorded indicator components.`;
    }

    return <section aria-label={v10 ? 'Same-score outcomes' : 'Same score, different drivers'} className={`${styles.sameScore} ${pulse.sameScore}`}
        id={v10 ? 'v10-same-score' : undefined} tabIndex={v10 ? -1 : undefined}>
        <h2>{v10 ? 'Same-score outcomes' : 'Same score, different drivers'}</h2>
        {selected && <label>Compare with archived date
            <select value={selected.date} onChange={event => setChoice(event.target.value)}>
                {matches?.map(row => <option key={row.date} value={row.date}>{fullDate(row.date)} · {rounded}/100</option>)}
            </select>
        </label>}
        {notice ? <div className={pulse.trustNotice} data-state={loadingSnapshot || (!summaries && !indexError) ? 'loading' : indexError ? 'error' : undefined} role="status"><p>{notice}</p>
            {!summaries && indexError && <button type="button" onClick={retryIndex}>Retry archived dates</button>}
        </div> : snapshot && selected && <RecordedPair key={`${selected.date}:${selected.score}:${selected.updatedAt}`}
            primary={snapshot} selected={selected} cached={snapshots?.[selected.date]} pending={states?.[selected.date] === 'pending'}
            config={config} />}
        {v10 && !notice && selected && <>
            <h3>Subsequent benchmark returns</h3>
            {calibration?.horizons.length ? <>
                <p>{calibration.benchmark_name} · Calibration model {calibration.model_version}. Returns are shown where the recorded date and score match.</p>
                <table className={styles.zoneTable}>
                    <thead><tr><th scope="col">Horizon</th><th scope="col">{fullDate(point.date)}</th><th scope="col">{fullDate(selected.date)}</th></tr></thead>
                    <tbody>{calibration.horizons.map(horizon => <tr key={horizon.days}>
                        <th scope="row">{horizon.days} days</th>
                        {[indexedPoint, selected].map((summary, index) => {
                            const observation = summary && horizon.observations.find(row =>
                                row.date === summary.date && row.score === summary.score && row.origin === 'observed');
                            return <td key={index}>{observation ? `${signed(observation.forward_return_pct)}%` : 'Unavailable'}</td>;
                        })}
                    </tr>)}</tbody>
                </table>
            </> : <p>Benchmark returns are unavailable for this configuration.</p>}
        </>}
    </section>;
}

function RecordedPair({ primary, selected, cached, pending, config }: {
    primary: MarketReplaySnapshot;
    selected: MarketReplaySummary;
    cached?: MarketReplaySnapshot;
    pending: boolean;
    config: SignalConfig;
}) {
    const { date } = selected;
    const query = new URLSearchParams({ market: config.market, mode: config.mode, enableSocial: String(config.enableSocial), date }).toString();
    const [attempt, setAttempt] = useState(0);
    const [record, setRecord] = useState<MarketReplaySnapshot | null>(null);
    const [error, setError] = useState('');
    const cachedMatch = cached?.summary.score === selected.score && cached.summary.updatedAt === selected.updatedAt ? cached : null;
    useEffect(() => {
        if (cachedMatch || pending) return;
        const controller = new AbortController();
        void (async () => {
            try {
                const detail = parseMarketReplaySnapshot(await readData(`/api/signals/replay?${query}`, controller.signal, readPolicies.archive));
                if (!controller.signal.aborted) setRecord(detail);
            } catch (cause) {
                if (!controller.signal.aborted) setError(cause instanceof ReadFailure && cause.status === 404
                    ? `Recorded indicator components are unavailable for ${fullDate(date)}.` : `Could not load the archived reading for ${fullDate(date)}.`);
            }
        })();
        return () => controller.abort();
    }, [attempt, cachedMatch, date, pending, query]);

    const other = cachedMatch ?? record;
    if (!other) return <div className={pulse.trustNotice} data-state={error ? 'error' : 'loading'} role="status"><p>{error || 'Loading the comparison reading…'}</p>
        {error && <button type="button" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Retry comparison</button>}
    </div>;
    if (other.summary.date !== date || other.summary.score !== selected.score || other.summary.updatedAt !== selected.updatedAt) {
        return <p role="status">The comparison record differs from the archived date or score selected.</p>;
    }

    const [earlier, later] = primary.summary.date < date ? [primary, other] : [other, primary];
    const { changes, coverage, gap } = compareSameScoreDates(earlier, later, config);
    const visibleChanges = changes.slice(0, 3);
    const maxDelta = Math.max(1, ...visibleChanges.map(change => Math.abs(change.delta)));
    return <div aria-live="polite">
        <p>{fullDate(earlier.summary.date)} to {fullDate(later.summary.date)} · Both scores round to {Math.round(selected.score)}.</p>
        {coverage.map(line => <p key={line}>{formatMarketDates(line)}</p>)}
        {gap ? <p>{formatMarketDates(gap)}</p> : changes.length ? <>
            <h3>Largest contribution changes</h3>
            <ol aria-label="Largest contribution changes">{visibleChanges.map(change => <li key={change.key}>
                <span>{change.name}<small>{change.before.toFixed(2)} → {change.after.toFixed(2)} pts</small></span>
                <span className={pulse.deltaTrack} aria-hidden="true"><i data-direction={change.delta < 0 ? 'down' : 'up'} style={{ [change.delta < 0 ? 'right' : 'left']: '50%', width: `${Math.abs(change.delta) / maxDelta * 50}%` }} /></span>
                <strong data-direction={change.delta < 0 ? 'down' : 'up'}>{signed(change.delta)} pts</strong>
            </li>)}</ol>
        </> : <p>The recorded contributions were unchanged to two decimal places.</p>}
    </div>;
}
