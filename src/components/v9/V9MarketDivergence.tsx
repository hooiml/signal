'use client';

import { Fragment, useEffect, useState } from 'react';
import type { FearGreedHistoryPoint } from '@/app/api/signals/fear-greed/route';
import { readData, readPolicies } from '@/components/shared/read-data';
import { compareMarketDivergence, MARKET_DIVERGENCE_THRESHOLD, US_MOMENTUM_ARCHIVE } from '@/lib/market-divergence';
import { parseMarketReplayIndex, type MarketReplayIndex } from '@/lib/types/market-replay';
import styles from './v9-workspace.module.css';
import pulse from './v9-market-pulse.module.css';

export function V9MarketDivergence({ history }: { readonly history: readonly FearGreedHistoryPoint[] }) {
    const [opened, setOpened] = useState(false);
    const [index, setIndex] = useState<MarketReplayIndex | 'unavailable' | null>(null);

    useEffect(() => {
        if (!opened || history.length === 0) return;
        const controller = new AbortController();
        readData(US_MOMENTUM_ARCHIVE, controller.signal, readPolicies.archive)
            .then(parseMarketReplayIndex)
            .then(archive => {
                if (archive.market !== 'US' || archive.mode !== 'standard' || archive.enableSocial) {
                    throw new Error('Unexpected archive configuration.');
                }
                if (!controller.signal.aborted) setIndex(archive);
            })
            .catch(() => { if (!controller.signal.aborted) setIndex('unavailable'); });
        return () => controller.abort();
    }, [opened, history.length]);

    const points = index && index !== 'unavailable' ? compareMarketDivergence(index, history) : [];

    return (
        <details className={`${styles.v9Divergence} ${pulse.divergence}`} onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
            <summary>Signal vs CNN divergence</summary>
            <p className={styles.v9FngNote}>US Momentum · Social off · As recorded. Gap is Signal minus CNN, on the 0–100 scales. Gaps of {MARKET_DIVERGENCE_THRESHOLD} points or more in either direction are notable.</p>
            {!history.length ? <p className={styles.v9FngNote}>No comparable observations. CNN history is unavailable.</p>
                : index === 'unavailable' ? <p role="status" className={styles.v9FngNote}>Recorded US score history is unavailable.</p>
                    : !index ? <p role="status" className={styles.v9FngNote}>Loading recorded US scores…</p>
                        : points.length === 0 ? <p role="status" className={styles.v9FngNote}>No comparable observations on matching UTC dates.</p>
                            : <div className={styles.v9DivergenceTable} role="region" aria-label="Matched divergence readings" tabIndex={0}>
                                <table aria-label="Signal minus CNN on matching UTC dates">
                                    <thead><tr><th scope="col">UTC date</th><th scope="col">Signal</th><th scope="col">CNN</th><th scope="col">Gap</th></tr></thead>
                                    <tbody>{points.map((point, index) => (
                                        <Fragment key={point.date}>
                                            {index > 0 && Date.parse(points[index - 1].date) - Date.parse(point.date) > 86_400_000
                                                && <tr className={styles.v9DivergenceGap}><td colSpan={4}>No paired readings between these dates</td></tr>}
                                            <tr data-notable={point.notable ? 'true' : undefined}>
                                                <th scope="row"><time dateTime={point.date}>{point.date}</time></th>
                                                <td>{point.signal}</td><td>{point.cnn}</td>
                                                <td>{point.gap > 0 ? '+' : ''}{point.gap}{point.notable && <small>Notable</small>}
                                                    <span className={pulse.deltaTrack} aria-hidden="true"><i data-direction={point.gap < 0 ? 'down' : 'up'} style={{ [point.gap < 0 ? 'right' : 'left']: '50%', width: `${Math.abs(point.gap) * .5}%` }} /></span>
                                                </td>
                                            </tr>
                                        </Fragment>
                                    ))}</tbody>
                                </table>
                            </div>}
        </details>
    );
}
