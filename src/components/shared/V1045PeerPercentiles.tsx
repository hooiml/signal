'use client';

import { useState } from 'react';
import { peerPercentiles } from '@/lib/research/v1045-peer-percentiles';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v1045-peer-percentiles.module.css';

function display(value: number | null, unit: string) {
    if (value === null) return '—';
    return unit === 'pp' ? `${value > 0 ? '+' : ''}${value.toFixed(2)} pp` : value.toFixed(2) + unit;
}

export function V1045PeerPercentiles({ subject, peers, now }: {
    subject: ResearchSnapshot;
    peers: readonly ResearchSnapshot[];
    now: number;
}) {
    const [sectorOnly, setSectorOnly] = useState(false);
    const result = peerPercentiles(subject, peers, sectorOnly, now);
    if (typeof result === 'string') return <p className={styles.notice}>Percentiles unavailable for {subject.symbol} · {result}.</p>;
    const { current, rows, excluded, included } = result;
    return <section className={styles.panel} aria-label="Financial percentiles">
        <div className={styles.heading}>
            <h3>Financial percentiles</h3>
            <label><input type="checkbox" checked={sectorOnly} onChange={event => setSectorOnly(event.target.checked)} />
                Same sector only · {current.sector}</label>
        </div>
        <p role="status">{included} of {peers.length} loaded peers match before metric checks · Year ended {current.period} · {current.currency} · {current.source}</p>
        {excluded.length > 0 && <p>Excluded · {excluded.join(' / ')}</p>}
        <p>Percentiles show the share of selected peers ranked below {current.symbol}, with half credit for ties.
            Each needs at least two comparable peers. Expand a metric to check its sample.</p>
        {included > 0 && rows.map(({ label, higher, value, unit, basis, sample, omitted, median, percentile }) =>
            <details key={label}>
                <summary>
                    <span>{label}<small>{higher ? 'Higher ranks first' : 'Lower ranks first'}</small></span>
                    <span><small>{current.symbol}</small>{display(value, unit)}
                        {unit === 'pp' && value !== null && <small>{value > 0 ? 'Improved' : value < 0 ? 'Deteriorated' : 'Unchanged'}</small>}</span>
                    <span><small>Peer median</small>{display(median, unit)}</span>
                    <span><small>Percentile</small><strong>{percentile ?? '—'}</strong> · n={sample.length}</span>
                </summary>
                {value === null ? <p>{current.symbol} lacks comparable inputs for this metric.</p> : <>
                    {basis && <p>{unit === 'pp' || label === 'Revenue growth' ? 'Prior year ended ' : ''}{basis}</p>}
                    {sample.length > 0 && <p>{sample.map(peer => peer.symbol + ' ' + display(peer.value, unit)).join(' · ')}</p>}
                    {omitted.length > 0 && <p>Excluded · {omitted.join(' / ')}</p>}
                </>}
            </details>)}
        {included > 0 && <p>Yahoo Finance supplies classifications and quotes. Cash conversion divides free cash flow by positive net income.
            Changes compare consecutive years in percentage points (pp). A change describes the metric alone.</p>}
    </section>;
}
