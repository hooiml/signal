'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { getScoreHistoryInflections, matchesRecordedTurningPoint, scoreHistoryTurningPoint, type ScoreHistoryTurningPoint } from '@/lib/market-history-turning-points';
import { marketTimestampLabel } from '@/lib/market-display';
import type { SignalConfig } from '@/lib/signal-config';
import { parseMarketReplaySnapshot, type MarketReplaySnapshot } from '@/lib/types/market-replay';
import { signed, type Point } from './market-display';
import { ReadFailure, readData, readPolicies } from './read-data';
import styles from './score-history-turning-points.module.css';

type ReplayLookup = MarketReplaySnapshot | 'missing' | 'failed';
type TurningPointArchive = { key: string; attempt: number; byDate: Record<string, ReplayLookup> };

export function useScoreHistoryTurningPoints(
    points: readonly Point[],
    config: SignalConfig,
    enabled: boolean,
    cached?: Readonly<Record<string, MarketReplaySnapshot>>,
) {
    const candidates = enabled ? getScoreHistoryInflections(points) : [];
    const requested = [...new Map(candidates.flatMap(({ previous, current }) => [
        [previous.date, previous] as const,
        [current.date, current] as const,
    ])).values()].sort((a, b) => a.date.localeCompare(b.date));
    const query = new URLSearchParams({ market: config.market, mode: config.mode, enableSocial: String(config.enableSocial) }).toString();
    const requestKey = requested.length ? `${query}:${JSON.stringify(requested.map(point => [point.date, point.value, point.modelVersion ?? null]))}` : '';
    const [attempt, setAttempt] = useState(0);
    const [loaded, setLoaded] = useState<TurningPointArchive>();
    const currentArchive = loaded?.key === requestKey ? loaded : undefined;
    // Archive progress can satisfy the callouts without restarting their bounded request.
    const pendingRequests = useEffectEvent(() => requested.filter(point => {
        const result = currentArchive?.byDate[point.date];
        const retryFailed = result === 'failed' && currentArchive?.attempt !== attempt;
        return (!result || retryFailed) && !matchesRecordedTurningPoint(cached?.[point.date], point);
    }));

    useEffect(() => {
        if (!requestKey) return;
        const pending = pendingRequests();
        if (!pending.length) return;
        const controller = new AbortController();
        void (async () => {
            const results = await Promise.all(pending.map(async (point): Promise<[string, ReplayLookup]> => {
                const { date } = point;
                try {
                    const snapshot = parseMarketReplaySnapshot(await readData(`/api/signals/replay?${query}&date=${date}`, controller.signal, readPolicies.archive));
                    if (snapshot.summary.date !== date || snapshot.summary.score !== point.value) return [date, 'failed'];
                    return [date, matchesRecordedTurningPoint(snapshot, point) ? snapshot : 'missing'];
                } catch (error) {
                    return [date, error instanceof ReadFailure && error.status === 404 ? 'missing' : 'failed'];
                }
            }));
            if (!controller.signal.aborted) setLoaded(previous => ({
                key: requestKey,
                attempt,
                byDate: { ...(previous?.key === requestKey ? previous.byDate : {}), ...Object.fromEntries(results) },
            }));
        })();
        return () => controller.abort();
    }, [attempt, query, requestKey]);

    const snapshots = { ...cached };
    let unavailable = false;
    for (const point of requested) {
        const result = currentArchive?.byDate[point.date];
        if (result === 'failed' && !matchesRecordedTurningPoint(cached?.[point.date], point)) unavailable = true;
        if (result && typeof result === 'object') snapshots[point.date] = result;
    }
    const turningPoints = candidates.flatMap(candidate => {
        const turningPoint = scoreHistoryTurningPoint(candidate, snapshots, config);
        return turningPoint ? [turningPoint] : [];
    });
    const retrying = unavailable && currentArchive?.attempt !== attempt;
    return {
        turningPoints,
        unavailable,
        retrying,
        retry: () => { if (unavailable && !retrying) setAttempt(value => value + 1); },
    };
}

export function ScoreHistoryTurningPointCallouts({ turningPoints, onSelect, unavailable, retrying, onRetry, pulse = false, v10 = false }: {
    readonly pulse?: boolean;
    readonly v10?: boolean;
    readonly turningPoints: readonly ScoreHistoryTurningPoint[];
    readonly onSelect: (date: string) => void;
    readonly unavailable?: boolean;
    readonly retrying?: boolean;
    readonly onRetry?: () => void;
}) {
    return <>
        {turningPoints.length > 0 && <ul className={styles.callouts} data-pulse={pulse || undefined} aria-label="Score history turning points" data-testid="score-history-turning-points">
            {turningPoints.map(point => (
                <li key={point.date}>
                    <button type="button" onClick={() => onSelect(point.date)} data-date={point.date} data-testid="score-history-turning-point"
                        data-direction={pulse ? (point.scoreDelta > 0 ? 'up' : 'down') : undefined}
                        aria-label={pulse ? `Replay ${marketTimestampLabel(point.date)}. Score ${signed(point.scoreDelta, 0)} points since ${marketTimestampLabel(point.previousDate)}. ${point.driverName} contribution changed by ${signed(point.driverDelta)} points.` : undefined}>
                        {pulse ? <>
                            <span className={styles.move} aria-hidden="true">
                                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M2 12 6 8l3 2 5-6m-5 0h5v5" />
                                </svg>
                            </span>
                            <span className={styles.reading}>
                                <span><time dateTime={point.date}>{marketTimestampLabel(point.date)}</time> <b>{signed(point.scoreDelta, 0)} score pts{v10 && ' · Turning point'}</b></span>
                                <span>{point.driverName} <span>contributed {signed(point.driverDelta)} pts</span></span>
                            </span>
                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
                        </> : <>
                        <span className={styles.date}><time dateTime={point.date}>{marketTimestampLabel(point.date)}</time> <b>{signed(point.scoreDelta, 0)} score pts</b></span>
                        <span><span className={styles.label}>Archived contribution · </span>{point.driverName} {signed(point.driverDelta)} pts</span>
                        </>}
                    </button>
                </li>
            ))}
        </ul>}
        {unavailable && <div className={styles.archiveIssue}>
            <p role="status" data-testid="score-history-turning-points-status">{retrying ? 'Retrying archived drivers…' : 'Some turning-point drivers could not be loaded.'}</p>
            {onRetry && <button type="button" aria-disabled={retrying} onClick={onRetry} data-testid="score-history-turning-points-retry">Retry drivers</button>}
        </div>}
    </>;
}
