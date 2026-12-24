'use client';

import { useEffect, useRef, useState } from 'react';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { readResearchSnapshot } from '@/components/shared/read-research-snapshot';
import { reviewWeekEnd, watchlistReview } from '@/lib/research/watchlist-review';
import { useReviewDay } from '@/lib/research/use-review-day';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { useV9OwnerResearch } from './useV9OwnerResearch';
import { V9DueComparison, V9ReviewPanel } from './V9ResearchReview';
import styles from './v9-workspace.module.css';
import watchlist from './v9-watchlist.module.css';
import { V9WatchlistLoading } from './V9WatchlistLoading';

export function V9WeeklyReview({ listing: { symbol, market }, record, position, total, theme, active = true, onPause, onSaved, onSkip, onFinish }: {
    listing: Pick<ResearchRecord, 'symbol' | 'market'>;
    record?: ResearchRecord;
    position: number;
    total: number;
    theme: ResearchThemeV6;
    active?: boolean;
    onPause?: () => void;
    onSaved: (saved: ResearchRecord) => void;
    onSkip: () => void;
    onFinish: () => void;
}) {
    const heading = useRef<HTMLHeadingElement>(null);
    const [snapshot, setSnapshot] = useState<ResearchSnapshot | null>();
    const [attempt, setAttempt] = useState(0);
    const [reviewWithoutSnapshot, setReviewWithoutSnapshot] = useState(false);
    const writer = useV9OwnerResearch(true, onSaved);
    const today = useReviewDay();
    const due = record && watchlistReview(record, today);
    const scheduled = record?.decisionJournal.nextReviewAt;
    const weekEnd = reviewWeekEnd(today);
    const completesSchedule = !!(scheduled && weekEnd && scheduled <= weekEnd);

    useEffect(() => {
        if (active) heading.current?.focus();
    }, [active]);

    useEffect(() => {
        const controller = new AbortController();
        readResearchSnapshot(symbol, market, controller.signal)
            .then(result => { if (!controller.signal.aborted) setSnapshot(result); })
            .catch(() => { if (!controller.signal.aborted) setSnapshot(null); });
        return () => controller.abort();
    }, [attempt, market, symbol]);

    return <section className={`${styles.researchStack} ${styles.weeklyReview}`} aria-label="Weekly review session">
        <header className={`${styles.card} ${watchlist.session}`}>
            <p role="status">Weekly review · {position} of {total}</p>
            <div className={styles.dueHead}>
                <h2 ref={heading} tabIndex={-1}>{market} · {symbol}{record?.companyName && ` · ${record.companyName}`}</h2>
                <div className={styles.dueActions}>
                    {onPause && <button type="button" className={styles.ghostBtn} disabled={writer.saving} onClick={onPause}>Pause review</button>}
                    <button type="button" className={styles.ghostBtn} disabled={writer.saving} onClick={onSkip}>Skip for now</button>
                    <button type="button" className={styles.ghostBtn} disabled={writer.saving} onClick={onFinish}>Finish</button>
                </div>
            </div>
            <progress aria-label="Listings reviewed or skipped" max={total} value={position - 1} />
        </header>
        {!record ? <p role="status">This listing is no longer in your watchlist.</p>
            : snapshot === undefined ? <V9WatchlistLoading message={`Loading ${symbol} research…`} /> : <>
                <V9DueComparison record={record} snapshot={snapshot} title="Then vs now"
                    detail={due?.date ? `${due.kind === 'stale' ? 'Review age deadline' : 'Scheduled review'} · ${due.date} UTC` : 'No scheduled review'} />
                {snapshot === null && !reviewWithoutSnapshot ? <div className={styles.card}>
                    <p role="alert">Could not load current research for {market} · {symbol}.</p>
                    <div className={styles.dueActions}>
                        <button type="button" className={styles.ghostBtn} onClick={() => {
                            setSnapshot(undefined);
                            setAttempt(value => value + 1);
                        }}>Retry research data</button>
                        <button type="button" className={styles.ghostBtn} onClick={() => setReviewWithoutSnapshot(true)}>Review without current data</button>
                    </div>
                </div> : <>
                    {completesSchedule && <p>Saving completes the review scheduled for {scheduled}. You can set a new date in Decision.</p>}
                    <V9ReviewPanel record={record} snapshot={snapshot} theme={theme} writer={writer} completesSchedule={completesSchedule} saveLabel="Save and continue" />
                </>}
            </>}
    </section>;
}
