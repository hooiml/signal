'use client';

import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { selectSimilarScoreOutcomes, type SimilarScoreOutcome } from '@/lib/market-calibration';
import type { MarketSignal } from '@/lib/types/signal-v2';
import styles from './market-v8-outcomes.module.css';
import { getOutcomeDistribution } from './market-v8-outcome-distribution';
import { MarketMobileSection } from './MarketMobileSection';
import { fullDate } from './MarketV8ConnectedData';
import { V8EmptyState } from './V8Primitives';

const percent = (value: number | null) => value === null ? 'Unavailable' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}%`;
const precisePercent = new Intl.NumberFormat('en', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const plotPercent = (value: number) => `${precisePercent.format(value)}%`;
const points = (value: number, digits: 0 | 1) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(digits)} pts`;
const tone = (value: number | null) => value === null ? 'flat' : value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
const evidence: Record<SimilarScoreOutcome['state'], string> = { established: 'Established', preliminary: 'Preliminary', insufficient: 'Insufficient', unavailable: 'Unavailable' };

function ReturnDistribution({ days, distribution }: { days: SimilarScoreOutcome['days']; distribution: NonNullable<ReturnType<typeof getOutcomeDistribution>> }) {
    const chart = useRef<HTMLDivElement>(null);
    const instructionsId = useId();
    const [selectedDate, setSelectedDate] = useState<string>();
    const { dots, minimum, maximum, median, medianX, rowCount } = distribution;
    const readouts = useMemo(() => dots.map(({ observation }) =>
        `${fullDate(observation.date)} · ${plotPercent(observation.forward_return_pct)} · ${observation.origin === 'observed' ? 'Observed' : 'Reconstructed'} score`), [dots]);
    const selected = Math.max(0, dots.findIndex(({ observation }) => observation.date === selectedDate));

    function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
        const next = event.key === 'ArrowLeft' ? Math.max(0, selected - 1)
            : event.key === 'ArrowRight' ? Math.min(dots.length - 1, selected + 1)
                : event.key === 'Home' ? 0 : event.key === 'End' ? dots.length - 1 : null;
        if (next === null) return;
        event.preventDefault();
        chart.current?.querySelectorAll<HTMLButtonElement>('[data-outcome-dot]')[next]?.focus();
    }

    return <figure className={styles.distribution} data-testid={`historical-return-distribution-${days}`}>
        <figcaption>Each dot is one past period <span>· all-score median {plotPercent(median)}</span></figcaption>
        <span className="sr-only" id={instructionsId}>Use the left and right arrow keys to browse returns. Home and End go to the lowest and highest returns.</span>
        <div className={styles.distributionScroll}>
            <div className={styles.distributionPlot} style={{ height: `${rowCount * 24 + 4}px` }} role="group" aria-label={`${days}-day historical returns`} aria-describedby={instructionsId} onKeyDown={moveFocus} ref={chart}>
                <span className={styles.distributionMedian} style={{ left: `${medianX}%` }} data-all-score-median aria-hidden="true" />
                {dots.map(({ observation, x, row }, index) => <button
                    type="button"
                    key={observation.date}
                    className={styles.distributionDot}
                    style={{ left: `${x}%`, top: `${row * 24 + 2}px` }}
                    data-outcome-dot
                    data-origin={observation.origin}
                    data-direction={tone(observation.forward_return_pct)}
                    aria-label={readouts[index]}
                    aria-pressed={index === selected}
                    tabIndex={index === selected ? 0 : -1}
                    onFocus={() => setSelectedDate(observation.date)}
                    onClick={() => setSelectedDate(observation.date)}
                />)}
            </div>
        </div>
        {minimum !== maximum && <div className={styles.distributionAxis} aria-hidden="true"><span>{plotPercent(minimum)}</span><span>{plotPercent(maximum)}</span></div>}
        <p className={styles.distributionReadout} data-outcome-readout aria-live="polite">{readouts[selected]}</p>
    </figure>;
}

function Horizon({ outcome, showDistribution }: { outcome: SimilarScoreOutcome; showDistribution: boolean }) {
    const { cohort, baseline } = outcome;
    const distribution = showDistribution ? getOutcomeDistribution(outcome) : null;
    return <article data-testid={`similar-score-outcome-${outcome.days}`}>
        <header><h3>{outcome.days === 7 ? 'One week later' : 'One month later'}</h3><span className={styles.tag} data-state={outcome.state}>Evidence: {evidence[outcome.state]}</span></header>
        {outcome.state === 'unavailable' || !cohort ? <V8EmptyState message="No usable comparable score periods with benchmark returns are available for this horizon." />
            : outcome.state === 'insufficient' ? <V8EmptyState message={<>Only {cohort.sample_count} comparable {cohort.sample_count === 1 ? 'period is' : 'periods are'} available; {outcome.minimumSampleSize} are needed before outcomes are summarised.</>} />
                : <>
                    <dl>
                        <div><dt>Median return</dt><dd data-direction={tone(cohort.median_forward_return_pct)}>{percent(cohort.median_forward_return_pct)}</dd>{baseline && <small>all scores {percent(baseline.median_forward_return_pct)} · {points((cohort.median_forward_return_pct ?? 0) - (baseline.median_forward_return_pct ?? 0), 1)}</small>}</div>
                        <div><dt>Positive periods</dt><dd>{cohort.positive_return_rate_pct === null ? '—' : `${cohort.positive_return_rate_pct}%`}</dd>{baseline && <small>all scores {baseline.positive_return_rate_pct === null ? '—' : `${baseline.positive_return_rate_pct}%`} · {points((cohort.positive_return_rate_pct ?? 0) - (baseline.positive_return_rate_pct ?? 0), 0)}</small>}</div>
                    </dl>
                    {showDistribution && (distribution ? <ReturnDistribution days={outcome.days} distribution={distribution} /> : <p className={styles.distributionUnavailable}>Historical return distribution unavailable.</p>)}
                    <details className={styles.sample}><summary>{cohort.sample_count} similar-score periods</summary><p>{cohort.observed_count} observed · {cohort.reconstructed_count} reconstructed{baseline ? ` · compared with ${baseline.sample_count} all-score periods` : ' · all-score baseline unavailable'}. Overlapping observations, before costs.</p></details>
                </>}
    </article>;
}

// What the benchmark did after past readings close to today's score, against every eligible reading.
export function MarketV8Outcomes({ signal, onHistory, compactWhenEmpty = false, showDistribution = false }: { signal: MarketSignal; onHistory: () => void; compactWhenEmpty?: boolean; showDistribution?: boolean }) {
    const calibration = signal.metadata.historical_validation;
    if (!calibration) return null;
    const outcomes = selectSimilarScoreOutcomes(signal.composite_score, calibration);
    const allEmpty = outcomes.every(outcome => outcome.state === 'insufficient' || outcome.state === 'unavailable');
    const week = outcomes[0];
    const summary = !week.cohort || week.state === 'unavailable' ? 'One-week outcomes unavailable'
        : week.state === 'insufficient' ? `One-week evidence insufficient · ${week.cohort.sample_count}/${week.minimumSampleSize} periods needed`
            : `One-week median ${percent(week.cohort.median_forward_return_pct)} · ${week.cohort.sample_count} periods · ${evidence[week.state].toLowerCase()} evidence`;
    if (compactWhenEmpty && allEmpty) {
        return <section className={styles.card} data-testid="similar-score-outcomes" aria-label="Historical outcomes">
            <div className={styles.heading}>
                <div>
                    <span className={styles.eyebrow}>Historical outcomes</span>
                    <p className={styles.meta}>{summary}. Outcomes appear once at least {week.minimumSampleSize ?? 5} comparable {calibration.benchmark_name} periods are recorded.</p>
                </div>
                <button className={styles.link} onClick={onHistory}>Full historical calibration →</button>
            </div>
        </section>;
    }
    return <MarketMobileSection name="outcomes" title="Historical outcomes" summary={`${summary} · not a prediction`} className={styles.card}>
        <div data-testid="similar-score-outcomes">
        <div className={styles.heading}>
            <div><span className={styles.eyebrow}>Historical outcomes</span><h2 id="market-outcomes-title">After scores like today’s {signal.composite_score}</h2></div>
            <button className={styles.link} onClick={onHistory}>Full historical calibration →</button>
        </div>
        <p className={styles.meta}>{calibration.benchmark_name} returns after comparable past scores, compared with all eligible scores. Descriptive history, not a prediction.</p>
        <div className={styles.horizons} data-empty={allEmpty}>{outcomes.map(outcome => <Horizon key={outcome.days} outcome={outcome} showDistribution={showDistribution} />)}</div>
        </div>
    </MarketMobileSection>;
}
