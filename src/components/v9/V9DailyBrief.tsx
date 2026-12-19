'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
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

const timeZone = 'Asia/Kuala_Lumpur';
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const dateLabel = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const published = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function BriefSummary({ signal, receivedAt }: { signal: MarketSignal; receivedAt: string }) {
    const snapshot = getLivePulseSnapshot(signal);
    const brief = buildMarketBrief(signal, snapshot?.snapshotDate ?? receivedAt);
    const summary = pulseBriefSummary(signal, brief);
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
    </>;
}

function BriefHeadlines({ signal, receivedAt, day }: { signal: MarketSignal; receivedAt: string; day: string }) {
    const articles = pulseHeadlines(signal, receivedAt);
    const current = articles.filter(item => item.time !== null && dayKey.format(item.time) === day);
    const earlier = articles.filter(item => !current.includes(item));
    return <>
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
    const [day, setDay] = useState('');
    const [revision, setRevision] = useState(0);
    const selected = market ?? config.market;
    const shared = selected === config.market ? pulse : null;
    const other = useV9MarketSignal({ ...config, market: selected },
        ready && online && !shared && !!market, revision);
    const { signal, receivedAt, loading, error } = shared ?? other;
    const viewingPulse = pulse !== null;
    const evidence = useBriefEvidence(workspace, market, day, online);
    const reading = online && ready && day && !loading && !error && signal && receivedAt ? { signal, receivedAt } : null;

    useEffect(() => {
        let timer: number;
        function checkDay() {
            window.clearTimeout(timer);
            if (document.visibilityState !== 'visible') return;
            const today = dayKey.format(new Date());
            if (day !== today) {
                if (day) {
                    if (viewingPulse && online) onRetryPulse();
                    setRevision(value => value + 1);
                }
                setDay(today);
            }
            const midnight = Date.parse(today + 'T00:00:00+08:00') + 86_400_000;
            timer = window.setTimeout(checkDay, Math.max(1, midnight - Date.now()));
        }
        timer = window.setTimeout(checkDay, 0);
        document.addEventListener('visibilitychange', checkDay);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', checkDay);
        };
    }, [day, viewingPulse, online, onRetryPulse]);

    useEffect(() => {
        if (!market || !dialog.current) return;
        if (!dialog.current.open) dialog.current.showModal();
    }, [market]);

    return <dialog ref={dialog} className={styles.drawer} aria-labelledby="daily-brief-title"
        onClose={() => onChange(null)}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        {market && <div className={styles.sheet}>
            <header>
                <div className={styles.heading}>
                    <div><small>{day && dateLabel.format(new Date(day + 'T12:00:00+08:00'))} · MYT</small>
                        <h2 id="daily-brief-title">Daily market brief</h2></div>
                    <ActionIconButton icon="close" label="Close daily market brief" onClick={() => dialog.current?.close()} />
                </div>
                <div role="group" aria-label="Brief market" className={styles.switcher}>
                    {(['US', 'MY'] as const).map(value => <button key={value} type="button" aria-pressed={market === value}
                        onClick={() => onChange(value)}>{value === 'US' ? 'US Market' : 'Malaysia · Bursa'}</button>)}
                </div>
            </header>
            <div className={styles.body} key={market} tabIndex={0}>
                {!online ? <p role="status">You’re offline. Reconnect to load the latest brief.</p>
                    : !ready || !day || loading ? <p role="status">Loading market brief…</p>
                        : reading ? <BriefSummary {...reading} />
                            : <div role="alert"><p>The latest brief is unavailable.</p>
                                <button type="button" onClick={shared ? onRetryPulse : () => setRevision(value => value + 1)}>Try again</button></div>}
                {online && <BriefAttention {...workspace} market={market} day={day} evidence={evidence}
                    close={() => dialog.current?.close()} />}
                {reading && <BriefHeadlines {...reading} day={day} />}
            </div>
            <footer><span>Today starts at midnight MYT</span>
                <button type="button" onClick={() => dialog.current?.close()}>Close</button>
            </footer>
        </div>}
    </dialog>;
}
