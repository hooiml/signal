'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useRef, useState, type ReactNode } from 'react';
import { computeVixStress } from '@/components/shared/MarketStressTest';
import { indexName } from '@/components/shared/MarketContextSummary';
import { signed } from '@/components/shared/market-display';
import chartStyles from '@/components/shared/market.module.css';
import { marketReadingLabel, marketTimestampLabel } from '@/lib/market-display';
import { getIndicatorBaseWeights, getIndicatorDisplayName } from '@/lib/indicator-registry';
import { marketEvidenceDay } from '@/lib/market-evidence-coverage';
import { computeScoreAnatomy } from '@/lib/market-score-anatomy';
import { MARKET_SCORE_TIER_THRESHOLDS } from '@/lib/market-score-thresholds';
import { tierForMarketScore } from '@/lib/market-sensitivity';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { getLivePulseSnapshot } from '@/lib/v9-live-market-pulse';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import type { pulseWaterfall } from '@/lib/v9-pulse-context';
import { V9MarketGauge } from './V9MarketGauge';
import loading from './v9-loading.module.css';
import styles from './v9-market-pulse.module.css';
import v10Styles from './v10-market.module.css';

const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const placeholder = `${loading.bone} ${styles.placeholder}`;
const indexMoves = (signal: MarketSignal) => (signal.metadata.index_trend ?? []).filter(index => Number.isFinite(index.changePercent));
const direction = (value: number) => value > 0 ? 'up' : value < 0 ? 'down' : 'neutral';

export function pulseMetricKey(market: MarketSignal['metadata']['market'], key: string, unit?: string | null) {
    if (market !== 'MY' || key !== 'vix' || unit === 'VIX points') return key;
    return unit === 'scaled model points' ? 'fx' : undefined;
}

export function V9PulseTicker({ market, signal, pending = false, v10 = false, savedPulse, actions }: {
    market: 'US' | 'MY'; signal?: MarketSignal | null; pending?: boolean; v10?: boolean; savedPulse?: SavedMarketPulse | null; actions?: ReactNode;
}) {
    const indices = signal ? indexMoves(signal) : [];
    const snapshot = signal && getLivePulseSnapshot(signal);
    const displayDate = snapshot?.snapshotDate ?? savedPulse?.snapshotDate;
    const savedAt = snapshot?.savedAt ?? savedPulse?.savedAt;
    if (v10) {
        const indexNameForTicker = (symbol: string) => symbol === '^IXIC' ? 'Nasdaq' : symbol === '^DJI' ? 'Dow' : indexName(symbol);
        return <div className={`${styles.ticker} ${v10Styles.ticker}`}>
            {pending ? <ul className={v10Styles.indexLoading} aria-label="Loading index moves" aria-busy="true">
                {Array.from({ length: market === 'US' ? 4 : 2 }, (_, i) =>
                    <li key={i} aria-hidden="true"><span className={placeholder} /><span className={placeholder} /></li>)}
            </ul> : indices.length > 0 ? <ul aria-label="Index moves">
                {indices.map(({ symbol, price, changePercent }) => <li key={symbol}>
                    <span>{indexNameForTicker(symbol)}</span>
                    {Number.isFinite(price) && <b>{number.format(price)}</b>}
                    <span data-direction={direction(changePercent)}>{signed(changePercent)}%</span>
                </li>)}
            </ul> : <span>Index moves unavailable</span>}
            <details className={v10Styles.tickerDetail}>
                <summary><span className={v10Styles.snapshotDot} aria-hidden="true" />{displayDate ? <>{!snapshot && savedPulse ? 'Saved' : 'Snapshot'} · <time dateTime={displayDate}>{shortDate.format(new Date(displayDate))}</time></> : 'Snapshot'}<span aria-hidden="true">⌄</span></summary>
                <div>
                    <p>{displayDate ? <>Observed <time dateTime={displayDate}>{marketTimestampLabel(displayDate)}</time> UTC</> : 'Snapshot date unavailable'}</p>
                    {!indices.length && <p>{pending ? 'Loading index moves…' : 'Index moves unavailable'}</p>}
                    {savedAt && <p>Saved <time dateTime={savedAt}>{marketTimestampLabel(savedAt)}</time></p>}
                    {indices.length > 0 && <dl>{indices.map(({ symbol, price, changePercent }) => <div key={symbol}>
                        <dt>{indexNameForTicker(symbol)}</dt><dd>{Number.isFinite(price) && `${number.format(price)} · `}<span data-direction={direction(changePercent)}>{signed(changePercent)}%</span></dd>
                    </div>)}</dl>}
                    {actions}
                </div>
            </details>
        </div>;
    }
    return <div className={styles.ticker}>
        <span className={styles.kicker}>{market === 'US' ? 'US markets' : 'Malaysia markets'}</span>
        {pending ? <ul className={styles.tickerPlaceholder} aria-hidden="true">
            {Array.from({ length: market === 'US' ? 4 : 2 }, (_, index) => <li key={index}><span className={placeholder} /><span className={placeholder} /></li>)}
        </ul> : indices.length > 0 ? <ul aria-label="Index moves">
            {indices.map(({ symbol, changePercent }) => <li key={symbol}>
                <b>{symbol === '^IXIC' ? 'Nasdaq' : symbol === '^DJI' ? 'Dow' : indexName(symbol)}</b>
                <span data-direction={direction(changePercent)}><span aria-hidden="true">{changePercent > 0 ? '↗ ' : changePercent < 0 ? '↘ ' : ''}</span>{signed(changePercent)}%</span>
            </li>)}
        </ul> : <span>Index moves unavailable</span>}
        <span className={styles.tickerDate}>{pending && !displayDate ? <span className={placeholder} aria-hidden="true" /> : displayDate
            ? <>Snapshot · <time dateTime={displayDate}>{shortDate.format(new Date(displayDate))}</time>
                {snapshot?.savedAt && <> · Saved <time dateTime={snapshot.savedAt}>{snapshot.savedAt.slice(0, 10) !== displayDate && shortDate.format(new Date(snapshot.savedAt)) + ' '}{time.format(new Date(snapshot.savedAt))} UTC</time></>}</>
            : 'Snapshot date unavailable'}</span>
    </div>;
}

export function PendingMarketDrivers() {
    return <div className={styles.pendingDrivers} aria-hidden="true">
        {[0, 1].map(index => <div key={index}><span className={placeholder} /><span className={placeholder} /></div>)}
        <span className={placeholder} />
    </div>;
}

export function V9PulsePendingRail({ mode, upcomingEvents, v10 }: { mode: MarketSignal['mode']; upcomingEvents: ReactNode; v10?: boolean }) {
    if (v10) return <section className={`${styles.sentiment} ${v10Styles.sentiment}`} aria-label="Market assessment" aria-busy="true">
        <header className={styles.sentimentHead}><h2>Market sentiment</h2></header>
        <V9MarketGauge score={null} mode={mode} tone="neutral" label="" />
        <div className={v10Styles.pendingEvidence} aria-hidden="true">
            <span className={placeholder} />
            <div><b>Evidence coverage</b><span className={placeholder} /><span className={placeholder} /></div>
        </div>
        {upcomingEvents}
        <div className={styles.scoreActions} aria-hidden="true"><span className={placeholder} /><span className={placeholder} /></div>
    </section>;
    return <section className={`${styles.sentiment} ${styles.savedSentiment}`} aria-label="Market assessment" aria-busy="true">
        <header className={styles.sentimentHead}><h2>Market sentiment</h2></header>
        <V9MarketGauge score={null} mode={mode} tone="neutral" label="" />
        {upcomingEvents}
        <PendingMarketDrivers />
        <div className={styles.placeholderCoverage} aria-hidden="true"><span className={placeholder} /><span className={placeholder} /></div>
    </section>;
}

export function V9PulsePendingChart({ v10 }: { v10?: boolean }) {
    if (v10) return <div className={`${chartStyles.chart} ${styles.chart} ${styles.pendingHistoryChart}`} data-compact aria-hidden="true">
        <div className={`${chartStyles.chartTopline} ${styles.chartReadout}`}>
            <span className={placeholder} /><span className={placeholder} /><span className={placeholder} />
        </div>
        <div className={styles.axisCaptions}><span className={placeholder} /></div>
        <div className={styles.pendingPlot} data-testid="score-history-plot" />
        <div className={styles.pendingDates}><span className={placeholder} /><span className={placeholder} /></div>
    </div>;
    return <div className={styles.chartPlaceholder} aria-hidden="true">
        <div><span className={placeholder} /><span className={placeholder} /><span className={placeholder} /></div>
        <span />
        <div><span className={placeholder} /><span className={placeholder} /><span className={placeholder} /></div>
    </div>;
}

export function savedCoverageLabel(saved: SavedMarketPulse) {
    if (!saved.indicators?.length) return 'Recorded coverage unavailable';
    const coverage = saved.indicators.reduce((sum, item) => sum + item.weight, 0);
    return `Recorded coverage · ${number.format(coverage * 100)}% of score weight`;
}

export function V9PulseIndicatorSlots({ market, social, pending, saved, v10 }: {
    market: 'US' | 'MY'; social: boolean; pending: boolean; saved?: SavedMarketPulse; v10?: boolean;
}) {
    const keys = Object.entries(getIndicatorBaseWeights(market, { enableSocial: social }))
        .filter(([, weight]) => weight > 0).sort((a, b) => b[1] - a[1]).slice(0, v10 ? 4 : 3).map(([key]) => key);
    if (v10) {
        const indicators = saved?.indicators ?? [];
        const note = saved?.history.find(point => point.date === saved.snapshotDate)?.coverageNote;
        const slots = [...new Set([...indicators.map(item => item.key), ...keys])];
        return <section className={`${styles.indicators} ${styles.indicatorSlots}`} aria-label="Explore indicators"
            aria-busy={pending} data-testid={saved ? 'v9-archived-indicators' : undefined}>
            <div className={styles.panelHead}><h2>{saved ? 'Archived indicators' : 'Scored indicators'}</h2>
                {saved && <time dateTime={saved.snapshotDate}>{marketTimestampLabel(saved.snapshotDate)}</time>}
            </div>
            <div className={styles.indicatorGrid}>
                {slots.map(key => {
                    const item = indicators.find(entry => entry.key === key);
                    return <article key={key} className={styles.indicatorSlot} data-signal-metric={item && pulseMetricKey(market, key, item.unit)}>
                        <h3>{item?.name ?? getIndicatorDisplayName(key)}</h3>
                        {item ? <>
                            <strong>{number.format(item.value)} {item.unit || '· Unit not recorded'}</strong>
                            <span>Score {number.format(item.score)}/100 · Weight {number.format(item.weight * 100)}%</span>
                            <span>{item.observedAt ? <>Observed <time dateTime={item.observedAt}>{marketTimestampLabel(item.observedAt)}</time></> : 'Observation date unknown'}</span>
                        </> : pending ? <><span className={placeholder} /><span className={placeholder} /></> : <p>No saved observation</p>}
                    </article>;
                })}
            </div>
            {saved && <p>{savedCoverageLabel(saved)}. {note}</p>}
        </section>;
    }
    if (saved && (!pending || saved.indicators?.length)) {
        const indicators = saved.indicators ?? [];
        const note = saved.history.find(point => point.date === saved.snapshotDate)?.coverageNote;
        return <section className={`${styles.indicators} ${styles.indicatorSlots}`} aria-label="Explore indicators" aria-busy={pending} data-testid="v9-archived-indicators">
            <div className={styles.panelHead}><h2>Archived indicators</h2><time dateTime={saved.snapshotDate}>{marketTimestampLabel(saved.snapshotDate)}</time></div>
            <p>{savedCoverageLabel(saved)}. {note}</p>
            <div className={styles.indicatorGrid}>
                {indicators.map(item => <article key={item.key} className={styles.indicatorSlot} data-signal-metric={pulseMetricKey(market, item.key, item.unit)}>
                    <h3>{item.name}</h3>
                    <strong>{number.format(item.value)} {item.unit || '· Unit not recorded'}</strong>
                    <span>Score {number.format(item.score)}/100 · Weight {number.format(item.weight * 100)}%</span>
                    <span>{item.observedAt ? <>Observed <time dateTime={item.observedAt}>{marketTimestampLabel(item.observedAt)}</time></> : 'Observation date unknown'}</span>
                </article>)}
            </div>
        </section>;
    }
    return <section className={`${styles.indicators} ${styles.indicatorSlots}`} aria-label="Explore indicators" aria-busy={pending}>
        <div className={styles.panelHead}><h2>Scored indicators</h2></div>
        <div className={styles.indicatorGrid} aria-hidden="true">
            {keys.map(key => <article key={key} className={styles.indicatorSlot}>
                <span className={placeholder} /><span className={placeholder} /><span className={placeholder} />
            </article>)}
        </div>
    </section>;
}

export function V9PulseContext({ signal, onExplore }: { signal: MarketSignal; onExplore: () => void }) {
    const indices = indexMoves(signal);
    const up = indices.filter(index => index.changePercent > 0).length;
    const down = indices.filter(index => index.changePercent < 0).length;
    return <section className={styles.context} aria-label="Market context">
        <div className={styles.panelHead}>
            <div>
                <h2>Market indexes</h2>
                <p>{indices.length ? `${up} rose · ${down} fell${indices.length > up + down ? ` · ${indices.length - up - down} unchanged` : ''}` : 'Index moves unavailable'} · Outside the score</p>
            </div>
            <button type="button" className={styles.link} onClick={onExplore}>Explore market context ↗</button>
        </div>
        {indices.length > 0 && <ul>
            {indices.map(index => <li key={index.symbol}>
                <b>{indexName(index.symbol)}</b>
                <span><strong>{Number.isFinite(index.price) ? number.format(index.price) : 'Price unavailable'}</strong><span data-direction={direction(index.changePercent)}>{signed(index.changePercent)}%</span></span>
            </li>)}
        </ul>}
        {signal.metadata.interpretation_context?.breadth_note && <p>{signal.metadata.interpretation_context.breadth_note}</p>}
    </section>;
}

export function V9PulseBreakdown({ signal, verified, social }: { signal: MarketSignal; verified: boolean; social: boolean }) {
    if (!verified) return <section className={styles.breakdown}><p>Score contributions are unavailable because the reading and input weights could not be reconciled.</p></section>;
    const { items } = computeScoreAnatomy(signal, new Set());
    const ordered = [...items].sort((a, b) => b.weight - a.weight);
    const maximum = Math.max(1, ...items.map(item => Math.abs(item.impact)));
    const hasNegative = items.some(item => item.impact < 0);
    const center = hasNegative ? 50 : 12;
    const net = items.reduce((sum, item) => sum + item.impact, 0);
    return <section className={styles.breakdown} aria-label="Score breakdown">
        <p>Start at 50 and add each input’s contribution.</p>
        <dl>
            {ordered.map(item => <div key={item.key}>
                <dt>{item.name}</dt>
                <dd className={styles.contributionTrack} aria-hidden="true">
                    <span className={styles.contributionZero} style={{ left: `${center}%` }} />
                    <span className={styles.contributionBar} data-direction={direction(item.impact)} style={{
                        [item.impact < 0 ? 'right' : 'left']: `${item.impact < 0 ? 100 - center : center}%`,
                        width: `${Math.abs(item.impact) / maximum * (hasNegative ? 49 : 83)}%`,
                    }} />
                </dd>
                <dd data-direction={direction(item.impact)}>{signed(item.impact, 2)}</dd>
            </div>)}
        </dl>
        <p>{!social && `${signal.metadata.market === 'MY' ? 'News' : 'Social'} is switched off. `}The final score is rounded.</p>
        <div className={styles.breakdownTotal}><b>50 baseline {net < 0 ? '−' : '+'} {Math.abs(net).toFixed(2)} pts</b><strong>{signal.composite_score} / 100</strong></div>
    </section>;
}

export function pulseHeadlines(signal: MarketSignal, receivedAt?: string) {
    const received = Date.parse(receivedAt ?? '');
    return (signal.metadata.articles ?? []).flatMap(article => {
        const time = Date.parse(article.pubDate ?? '');
        if (!article.title.trim() || time > received) return [];
        let link: string | null = null;
        if (article.url) {
            try {
                const url = new URL(article.url);
                if (url.protocol === 'https:' || url.protocol === 'http:') link = url.href;
            } catch { /* A headline without a valid link remains readable. */ }
        }
        return [{ ...article, time: Number.isFinite(time) ? time : null, link }];
    }).sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
}

export function briefIndexMoves(signal: MarketSignal) {
    const moves = indexMoves(signal).sort((a, b) => b.changePercent - a.changePercent);
    const gain = moves.find(item => item.changePercent >= .005);
    const loss = moves.findLast(item => item.changePercent <= -.005);
    return [
        gain && `${indexName(gain.symbol)} rose ${gain.changePercent.toFixed(2)}%`,
        loss && `${indexName(loss.symbol)} fell ${Math.abs(loss.changePercent).toFixed(2)}%`,
    ].filter(Boolean).join(', while ');
}

type Waterfall = ReturnType<typeof pulseWaterfall>;

function ScoreWaterfall({ reading }: { reading: Extract<Waterfall, { complete: true }> }) {
    const { previous, current, steps } = reading;
    const totals = [previous.score, ...steps.map(step => step.end)];
    const low = Math.min(...totals);
    const span = Math.max(...totals) - low;
    const position = (value: number) => span ? (value - low) / span * 100 : 50;
    const track = (start: number, end: number) => <td aria-hidden="true" data-direction={direction(end - start)}>
        <div className={v10Styles.stepTrack}>
            <i style={{ left: position(Math.min(start, end)) + '%', width: Math.abs(position(end) - position(start)) + '%' }} />
            <span style={{ left: position(end) + '%' }} />
        </div>
    </td>;
    return <>
        <p>Score {signed(reading.delta, 0)} pts since {marketTimestampLabel(previous.date)} · 2 observed snapshots · Model {current.model_version}</p>
        <table className={v10Styles.waterfall} aria-label="Score contribution waterfall">
            <thead><tr><th scope="col">Weighted input</th><th aria-hidden="true" /><th scope="col">Change</th><th scope="col">Total</th></tr></thead>
            <tbody>
                <tr><th scope="row">{marketTimestampLabel(previous.date)}</th>{track(previous.score, previous.score)}<td /><td>{previous.score}</td></tr>
                {steps.map(({ name, delta, start, end }, index) => <tr key={index}>
                    <th scope="row">{name}</th>
                    {track(start, end)}
                    <td data-direction={direction(delta)}>{delta !== 0 && Math.abs(delta) < .005 ? signed(delta, 6).replace(/0+$/, '') : signed(delta)} pts</td>
                    <td>{end.toFixed(2)}</td>
                </tr>)}
                <tr><th scope="row">{marketTimestampLabel(current.date)}</th>{track(current.score, current.score)}<td /><td>{current.score}</td></tr>
            </tbody>
        </table>
        <p>Missing inputs use 50/100. Totals use full precision. Rounding accounts for the difference between raw and reported changes.</p>
        <p>{reading.explanation}</p>
    </>;
}

export function V9PulseFooter({ signal, verified, social, loading, error, onRetry, onScenarios, v10 = false, waterfall }: {
    waterfall?: Waterfall | null;
    signal: MarketSignal; verified: boolean; social: boolean; loading: boolean; error: string; onRetry: () => void; onScenarios: () => void; v10?: boolean;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const openButton = useRef<HTMLButtonElement>(null);
    const [assumption, setAssumption] = useState<number | null>(null);
    const score = signal.composite_score;
    const { neutralLower, neutralUpper } = MARKET_SCORE_TIER_THRESHOLDS;
    const threshold = signal.mode === 'standard' && score >= neutralLower && score < neutralUpper ? neutralUpper - score : null;
    const leading = verified ? computeScoreAnatomy(signal, new Set()).items[0] : undefined;
    const vix = signal.components.vix;
    const canSimulate = verified && signal.metadata.market === 'US' && vix?.enabled && Number.isFinite(vix.value) && vix.weight > 0;
    const simulation = canSimulate ? computeVixStress({
        liveScore: score, liveVix: vix.value, simulatedVix: assumption, vixWeight: vix.weight, mode: signal.mode,
        signal: signal.metadata.source_included === undefined ? { ...signal, metadata: { ...signal.metadata, source_included: social } } : signal,
    }) : null;
    const tier = simulation ? tierForMarketScore(simulation.score, signal.mode) : 'neutral';
    const tone = tier.includes('buy') ? 'up' : tier.includes('sell') ? 'down' : 'neutral';
    return <div className={`${styles.stageFoot} ${v10 ? v10Styles.stageFoot : ''}`}>
        {v10 && (loading || error) ? null
            : loading ? <p className={styles.refreshNote} role="status">Refreshing market data. The previous reading remains visible with its original date.</p>
            : error ? <div className={styles.refreshNote} role="alert"><p><b>Refresh failed.</b> {error} Displaying the previous reading.</p><button type="button" className={styles.link} onClick={onRetry}>Retry</button></div>
            : waterfall ? <details className={v10Styles.movers}>
                <summary>{!waterfall.complete ? 'Score change · Incomplete'
                    : waterfall.largest ? <>Largest move · {waterfall.largest.name} <b data-direction={direction(waterfall.largest.delta)}>{signed(waterfall.largest.delta)} pts</b></>
                    : <>Score change · {signed(waterfall.delta, 0)} pts</>}</summary>
                <h3>What moved the score?</h3>
                {waterfall.complete ? <ScoreWaterfall reading={waterfall} /> : <p>{waterfall.reason}</p>}
                {threshold !== null && verified && <p>{threshold} {threshold === 1 ? 'point' : 'points'} to the constructive range.</p>}
                {leading && <p>{leading.name} contributes {signed(leading.impact, 2)} pts relative to neutral 50.</p>}
            </details> : <p>{threshold !== null && verified && <b>{threshold} {threshold === 1 ? 'point' : 'points'} to the constructive range. </b>}
            {leading && Math.abs(leading.impact) >= 0.005
                ? v10 ? <><b>{leading.name}</b> <strong data-direction={direction(leading.impact)}>{signed(leading.impact, 2)} pts</strong> vs neutral 50</>
                    : <span>{leading.name} contributed {signed(leading.impact, 2)} points relative to the neutral baseline of 50.</span>
                : <span>{verified ? 'Review input contributions in Breakdown.' : 'Review the evidence for this assessment.'}</span>}</p>}
        {simulation && <button ref={openButton} type="button" className={styles.coverage} onClick={() => { setAssumption(null); dialog.current?.showModal(); }}>Simulate VIX</button>}
        {simulation && <dialog ref={dialog} className={styles.scenarioDialog} aria-labelledby="pulse-simulate-vix" onClose={() => openButton.current?.focus()}>
            <header><h2 id="pulse-simulate-vix">Simulate VIX</h2><ActionIconButton icon="close" label="Close VIX simulation" onClick={() => dialog.current?.close()} /></header>
            <p>What if the VIX changed from {vix.value.toFixed(2)}? The scenario holds the other input readings fixed.</p>
            <div className={styles.simulatedGauge} aria-live="polite">
                <span className={styles.kicker}>Simulated score</span>
                <V9MarketGauge mode={signal.mode} score={simulation.score} label={marketReadingLabel(tier)} tone={tone} />
                <span>{signed(simulation.delta, 0)} pts vs snapshot ({score})</span>
            </div>
            <label className={styles.scenarioInput}><span>VIX scenario <strong>{(assumption ?? vix.value).toFixed(2)}</strong></span>
                <input type="range" min={Math.min(10, Math.floor(vix.value))} max={Math.max(45, Math.ceil(vix.value))} step="0.01"
                    value={assumption ?? vix.value} onChange={event => setAssumption(event.currentTarget.valueAsNumber)} />
            </label>
            <div className={styles.presets}>
                {[15, null, 28, 35].map(value => <button key={value ?? 'reset'} type="button" aria-pressed={value === assumption} onClick={() => setAssumption(value)}>{value ?? 'Reset'}</button>)}
            </div>
            <p>The snapshot stays at {score}. Model v2.2.0 increases the VIX weight above 25. {simulation.vixWeightPct !== undefined && `Simulated VIX weight is ${simulation.vixWeightPct}%.`}</p>
            <button type="button" className={styles.link} onClick={() => { dialog.current?.close(); onScenarios(); }}>Explore normalized score scenarios ↗</button>
        </dialog>}
    </div>;
}

export function V9PulseProvenance({ signal }: { signal: MarketSignal }) {
    const snapshot = getLivePulseSnapshot(signal);
    const day = marketEvidenceDay(snapshot?.snapshotDate);
    return <p className={styles.provenance}>{signal.metadata.market} snapshot{day ? <> · <time dateTime={day}>{shortDate.format(new Date(day))}</time></> : ' · Date unavailable'}
        {snapshot?.savedAt && <> · Saved at <time dateTime={snapshot.savedAt}>{time.format(new Date(snapshot.savedAt))} UTC</time></>}
    </p>;
}
