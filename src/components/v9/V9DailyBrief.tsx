'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useEffect, useRef, useState } from 'react';
import { getIndicatorDisplayName } from '@/lib/indicator-registry';
import { buildMarketBrief, type MarketBrief } from '@/lib/market-brief';
import { marketReadingLabel, marketTimestampLabel } from '@/lib/market-display';
import { marketEvidenceCoverage } from '@/lib/market-evidence-coverage';
import type { SignalConfig, MarketRegion } from '@/lib/signal-config';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { getLivePulseSnapshot } from '@/lib/v9-live-market-pulse';
import { pulseConflict, pulseScoreChange } from '@/lib/v9-pulse-context';
import { briefIndexMoves, pulseHeadlines } from './V9MarketPulse';
import { useV9MarketSignal, type SignalSlot } from './useV9MarketSignal';
import { BriefAttention } from './BriefAttention';
import { V9SettingsSourceHealth } from './V9SettingsSourceHealth';
import { SavedQuoteSummary, saveBrief, type BriefEnhancements } from './V10BriefTools';
import { useBriefEvidence, type BriefWorkspace } from './useBriefEvidence';
import styles from './v9-daily-brief.module.css';

const timeZone = 'Asia/Kuala_Lumpur';
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const dateLabel = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const published = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function BriefSummary({ signal, brief, snapshotDate }: { signal: MarketSignal; brief: MarketBrief; snapshotDate?: string }) {
    const hasAssessment = brief.status !== 'unavailable';
    const mode = signal.mode === 'standard' ? 'Momentum' : 'Contrarian';
    const reason = brief.reasons[0];
    const inputName = (key: string) => signal.components[key]?.display_name ?? getIndicatorDisplayName(key);
    const coverage = marketEvidenceCoverage(signal, brief.referenceDate);
    const scoreChange = hasAssessment ? pulseScoreChange(signal, brief) : null;
    const gap = brief.reasons.find(({ code }) => code === 'missing' || code === 'stale' || code === 'unknown-date');

    return <>
        <section className={styles.lead}>
            <div className={styles.meta}>
                <span>{mode}</span>
                <span>{snapshotDate ? <>Snapshot · <time dateTime={snapshotDate}>{marketTimestampLabel(snapshotDate)}</time> UTC</>
                    : 'Snapshot date unavailable'}</span>
            </div>
            <h3 className={styles.reading}>{hasAssessment ? <>
                <span className={styles.score}>{signal.composite_score}<span>/100</span></span>
                {marketReadingLabel(signal.tier)}
            </> : 'Assessment unavailable'}</h3>
            {brief.status === 'limited' ? <p className={styles.evidence}>
                <strong>Limited evidence.</strong>{' '}
                {reason?.code === 'missing' && reason.key ? `${inputName(reason.key)} unavailable.` : reason?.text}
            </p> : hasAssessment ? <p className={styles.evidence}>
                {coverage.freshKeys.length} of {coverage.configuredCount} inputs were fresh at capture.
            </p> : <p className={styles.evidence}>{reason?.text ?? brief.conclusion}</p>}
        </section>
        <section className={styles.change}>
            <h3>What changed</h3>
            {!scoreChange && brief.comparisonDate && ['configuration', 'compatibility-unknown', 'unavailable'].includes(brief.change.code) && (
                <p>Earlier snapshot · <time dateTime={brief.comparisonDate}>{brief.comparisonDate}</time></p>
            )}
            {scoreChange && <p>
                {scoreChange.delta === 0 ? 'Score unchanged'
                    : `Score ${scoreChange.delta > 0 ? 'up' : 'down'} ${Math.abs(scoreChange.delta)} ${Math.abs(scoreChange.delta) === 1 ? 'point' : 'points'}`}
                {' '}since <time dateTime={scoreChange.previous_date}>{marketTimestampLabel(scoreChange.previous_date)}</time> UTC.
            </p>}
            <p>{brief.change.shortText ?? brief.change.text}</p>
        </section>
        {brief.watch.length > 0 && <section className={styles.change}>
            <h3>What to watch</h3>
            <ul>{brief.watch.map(item => {
                if (!item.key) return <li key={item.text}>{item.text}</li>;
                const name = inputName(item.key);
                return <li key={item.text}>{gap && item.key === gap.key
                    ? gap.code === 'missing' ? `Next reading for ${name}` : `A verified fresh reading for ${name}`
                    : item.key === (brief.conflictKey ?? brief.supportKey) ? `${name} category change in ${mode}` : item.text}</li>;
            })}</ul>
        </section>}
    </>;
}

function BriefMarketContext({ signal, brief }: { signal: MarketSignal; brief: MarketBrief }) {
    if (brief.status === 'unavailable') return null;
    const conflict = pulseConflict(signal, brief);
    const context = briefIndexMoves(signal);
    if (!conflict && !context) return null;
    return <section className={styles.change}>
        <h3>Market context</h3>
        {conflict && <p>{conflict}</p>}
        {context && <p>{context}.</p>}
    </section>;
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
    enhancements?: BriefEnhancements;
    market: MarketRegion | null;
    onChange: (market: MarketRegion | null) => void;
    config: SignalConfig;
    ready: boolean;
    online: boolean;
    pulse: SignalSlot | null;
    onRetryPulse: () => void;
};

export function V9DailyBrief({ market, onChange, config, ready, online, pulse, onRetryPulse, enhancements, ...workspace }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const content = useRef<HTMLDivElement>(null);
    const [day, setDay] = useState('');
    const [revision, setRevision] = useState(0);
    const selected = market ?? config.market;
    const shared = selected === config.market ? pulse : null;
    const other = useV9MarketSignal({ ...config, market: selected,
        enableSocial: enhancements && selected !== config.market ? enhancements.otherSource : config.enableSocial },
        ready && online && !shared && !!market, revision);
    const { signal, receivedAt, loading, error } = shared ?? other;
    const viewingPulse = pulse !== null;
    const evidence = useBriefEvidence(workspace, market, day, online);
    const reading = market && online && ready && day && !loading && !error && signal && receivedAt ? { signal, receivedAt } : null;
    const snapshotDate = reading ? getLivePulseSnapshot(reading.signal)?.snapshotDate : undefined;
    const brief = reading ? buildMarketBrief(reading.signal, snapshotDate ?? reading.receivedAt) : null;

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

    function closeBrief() {
        // The native close event is queued and can arrive after a quick reopen.
        dialog.current?.close();
        onChange(null);
    }

    return <dialog ref={dialog} className={styles.drawer} aria-labelledby="daily-brief-title"
        onCancel={event => { event.preventDefault(); closeBrief(); }}
        onClick={event => { if (event.target === event.currentTarget) closeBrief(); }}>
        {market && <div className={styles.sheet}>
            <header>
                <div className={styles.heading}>
                    <div><small>{day && dateLabel.format(new Date(day + 'T12:00:00+08:00'))} · MYT</small>
                        <h2 id="daily-brief-title">Daily market brief</h2></div>
                    <ActionIconButton icon="close" label="Close daily market brief" onClick={closeBrief} />
                </div>
                <div role="group" aria-label="Brief market" className={styles.switcher}>
                    {(['US', 'MY'] as const).map(value => <button key={value} type="button" aria-pressed={market === value}
                        onClick={() => onChange(value)}>{value === 'US' ? 'US Market' : 'Malaysia · Bursa'}</button>)}
                </div>
            </header>
            <div ref={content} className={styles.body} key={market} tabIndex={0}>
                {!online ? <p role="status">You’re offline. Reconnect to load the latest brief.</p>
                    : !ready || !day || loading ? <p role="status">Loading market brief…</p>
                        : reading && brief ? <BriefSummary signal={reading.signal} brief={brief} snapshotDate={snapshotDate} />
                            : <div role="alert"><p>The latest brief is unavailable.</p>
                                <button type="button" onClick={shared ? onRetryPulse : () => setRevision(value => value + 1)}>Try again</button></div>}
                {online && <BriefAttention {...workspace} market={market} day={day} evidence={evidence}
                    close={closeBrief} />}
                {online && enhancements && (workspace.access === 'guest' || workspace.access === 'owner') &&
                    <SavedQuoteSummary records={workspace.records} market={market} batch={enhancements.quoteBatch} />}
                {reading && brief && <BriefMarketContext signal={reading.signal} brief={brief} />}
                {enhancements && <V9SettingsSourceHealth theme={enhancements.isDark ? 'dark' : 'light'} />}
                {reading && <BriefHeadlines {...reading} day={day} />}
            </div>
            <footer>{enhancements ? <button type="button" disabled={!reading || !brief}
                onClick={() => content.current && saveBrief(content.current, market, day)}>Save brief (.md)</button> : <span>Today starts at midnight MYT</span>}
                <button type="button" onClick={closeBrief}>Close</button>
            </footer>
        </div>}
    </dialog>;
}
