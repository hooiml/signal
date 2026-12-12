'use client';

import { useEffect, useRef, useState } from 'react';
import { buildMarketBrief } from '@/lib/market-brief';
import type { SignalConfig, MarketRegion } from '@/lib/signal-config';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { getLivePulseSnapshot } from '@/lib/v9-live-market-pulse';
import { pulseBriefSummary, pulseHeadlines } from './V9MarketPulse';
import { useV9MarketSignal, type SignalSlot } from './useV9MarketSignal';
import { BriefAttention } from './BriefAttention';
import { useBriefEvidence, type BriefWorkspace } from './useBriefEvidence';
import styles from './v9-daily-brief.module.css';

const seenKey = 'signal-v9-daily-brief-day';
const timeZone = 'Asia/Kuala_Lumpur';
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const dateLabel = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const published = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
let lastSeen = '';

function seen(day: string) {
    try { return lastSeen === day || localStorage.getItem(seenKey) === day; }
    catch { return lastSeen === day; }
}

function markSeen(day: string) {
    lastSeen = day;
    try { localStorage.setItem(seenKey, day); } catch { /* Keep the in-memory dismissal for this visit. */ }
}

function BriefContent({ signal, receivedAt, day }: { signal: MarketSignal; receivedAt: string; day: string }) {
    const snapshot = getLivePulseSnapshot(signal);
    const brief = buildMarketBrief(signal, snapshot?.snapshotDate ?? receivedAt);
    const summary = pulseBriefSummary(signal, brief);
    const articles = pulseHeadlines(signal, receivedAt);
    const current = articles.filter(item => item.time !== null && dayKey.format(item.time) === day);
    const earlier = articles.filter(item => !current.includes(item));
    return <>
        <section className={styles.lead}>
            <div className={styles.meta}>
                <span>{signal.mode === 'standard' ? 'Momentum' : 'Contrarian'}</span>
                <span>{snapshot ? `Snapshot · ${snapshot.snapshotDate} UTC` : 'Snapshot date unavailable'}</span>
            </div>
            <h3>{summary.headline}</h3>
            <p>{summary.text}</p>
        </section>
        <section className={styles.change}>
            <h3>What changed</h3>
            <p>{brief.change.text}</p>
            {brief.watch.length > 0 && <>
                <h3>What to watch</h3>
                <ul>{brief.watch.map(item => <li key={item.text}>{item.text}</li>)}</ul>
            </>}
        </section>
        <div className={styles.newsHeader}><h3>Today’s headlines</h3><small>Times in MYT</small></div>
        {current.length === 0 && <p>No headlines dated today for this market.</p>}
        {[current, earlier].map((items, index) => items.length > 0 && <section key={index}>
            {index === 1 && <h3>Earlier or undated</h3>}
            {items.map((item, i) => <article className={styles.story} key={i}>
                <small>{item.source || 'Source unavailable'} · {item.time === null ? 'Date unavailable' : published.format(item.time)}</small>
                {item.link ? <a href={item.link} target="_blank" rel="noreferrer">{item.title} <span aria-hidden="true">↗</span></a>
                    : <strong>{item.title}</strong>}
            </article>)}
        </section>)}
    </>;
}

type Props = BriefWorkspace & {
    market: MarketRegion | null;
    onChange: (market: MarketRegion | null) => void;
    config: SignalConfig;
    ready: boolean;
    online: boolean;
    pulse: SignalSlot | null;
    onRetryPulse: () => void;
};

export function V9DailyBrief({ market, onChange, config, ready, online, pulse, onRetryPulse, ...workspace }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [visit, setVisit] = useState({ day: '', pending: false });
    const [revision, setRevision] = useState(0);
    const selected = market ?? config.market;
    const shared = selected === config.market ? pulse : null;
    const other = useV9MarketSignal({ ...config, market: selected },
        ready && online && !shared && (!!market || visit.pending), revision);
    const { signal, receivedAt, loading, error } = shared ?? other;
    const viewingPulse = pulse !== null;
    const evidence = useBriefEvidence(workspace, market, visit.day, online);

    useEffect(() => {
        let timer: number;
        function checkDay() {
            window.clearTimeout(timer);
            if (document.visibilityState !== 'visible') return;
            const day = dayKey.format(new Date());
            if (visit.day !== day) {
                if (visit.day) {
                    if (viewingPulse && online) onRetryPulse();
                    setRevision(value => value + 1);
                }
                setVisit({ day, pending: !seen(day) });
            }
            const midnight = Date.parse(day + 'T00:00:00+08:00') + 86_400_000;
            timer = window.setTimeout(checkDay, Math.max(1, midnight - Date.now()));
        }
        timer = window.setTimeout(checkDay, 0);
        document.addEventListener('visibilitychange', checkDay);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', checkDay);
        };
    }, [visit.day, viewingPulse, online, onRetryPulse]);

    useEffect(() => {
        if (!market || !dialog.current) return;
        if (!dialog.current.open) dialog.current.showModal();
        markSeen(dayKey.format(new Date()));
    }, [market, visit.day]);

    useEffect(() => {
        if (!visit.pending || market || !ready || !online || loading || error || !signal || !receivedAt) return;
        const snapshot = getLivePulseSnapshot(signal);
        const saved = Date.parse(snapshot?.savedAt ?? '');
        const dated = Number.isFinite(saved) ? dayKey.format(saved) : snapshot?.snapshotDate;
        if (dated !== visit.day && !pulseHeadlines(signal, receivedAt).some(item => item.time !== null && dayKey.format(item.time) === visit.day)) return;
        const frame = requestAnimationFrame(() => {
            if (!seen(visit.day) && document.visibilityState === 'visible' && !document.querySelector('dialog[open], [popover]:popover-open')
                && document.activeElement === document.body) onChange(config.market);
            setVisit({ day: visit.day, pending: false });
        });
        return () => cancelAnimationFrame(frame);
    }, [market, visit, ready, online, loading, error, signal, receivedAt, config.market, onChange]);

    return <dialog ref={dialog} className={styles.drawer} aria-labelledby="daily-brief-title"
        onClose={() => { onChange(null); setVisit({ day: dayKey.format(new Date()), pending: false }); }}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        {market && <div className={styles.sheet}>
            <header>
                <div className={styles.heading}>
                    <div><small>{visit.day && dateLabel.format(new Date(visit.day + 'T12:00:00+08:00'))} · MYT</small>
                        <h2 id="daily-brief-title">Daily market brief</h2></div>
                    <button type="button" aria-label="Close daily market brief" onClick={() => dialog.current?.close()}>
                        <svg width="18" height="18" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>
                    </button>
                </div>
                <div role="group" aria-label="Brief market" className={styles.switcher}>
                    {(['US', 'MY'] as const).map(value => <button key={value} type="button" aria-pressed={market === value}
                        onClick={() => onChange(value)}>{value === 'US' ? 'US Market' : 'Malaysia · Bursa'}</button>)}
                </div>
            </header>
            <div className={styles.body} key={market} tabIndex={0}>
                {online && <BriefAttention {...workspace} market={market} day={visit.day} evidence={evidence}
                    close={() => dialog.current?.close()} />}
                {!online ? <p role="status">You’re offline. Reconnect to load the latest brief.</p>
                    : !ready || loading ? <p role="status">Loading market brief…</p>
                        : error || !signal || !receivedAt ? <div role="alert"><p>The latest brief is unavailable.</p>
                            <button type="button" onClick={shared ? onRetryPulse : () => setRevision(value => value + 1)}>Try again</button></div>
                            : <BriefContent signal={signal} receivedAt={receivedAt} day={visit.day} />}
            </div>
            <footer><span>Once daily on this device</span>
                <button type="button" onClick={() => dialog.current?.close()}>Close</button>
            </footer>
        </div>}
    </dialog>;
}
