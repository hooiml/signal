'use client';

import { selectSimilarScoreOutcomes, type SimilarScoreOutcome } from '@/lib/market-calibration';
import type { MarketSignal } from '@/lib/types/signal-v2';
import styles from './market-v8-outcomes.module.css';
import { describeOutcomeRateComparison, getOutcomePeriodDetails } from './market-v8-outcome-distribution';
import { MarketMobileSection } from './MarketMobileSection';
import { fullDate } from './MarketV8ConnectedData';
import { V8EmptyState } from './V8Primitives';

const percent = (value: number | null) => value === null ? 'Unavailable' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}%`;
const precisePercent = new Intl.NumberFormat('en', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const plotPercent = (value: number) => `${precisePercent.format(value)}%`;
const points = (value: number, digits: 0 | 1) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(digits)} pts`;
const tone = (value: number | null) => value === null ? 'flat' : value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
const evidence: Record<SimilarScoreOutcome['state'], string> = { established: 'Established', preliminary: 'Preliminary', insufficient: 'Insufficient', unavailable: 'Unavailable' };

function DirectionBar({ days, up }: { days: number; up: number }) {
    return <div className={styles.direction} data-testid={`outcome-direction-${days}`}>
        <div className={styles.directionLabels}><span><b>{up}%</b> went up</span><span><b>{100 - up}%</b> flat or down</span></div>
        <div className={styles.track} aria-hidden="true"><span style={{ width: `${up}%` }} /></div>
    </div>;
}

function Horizon({ outcome, benchmark, showDistribution }: { outcome: SimilarScoreOutcome; benchmark: string; showDistribution: boolean }) {
    const { days, cohort, baseline } = outcome;
    const { periods, middleRange } = (showDistribution ? getOutcomePeriodDetails(outcome) : null) ?? {};
    const comparison = showDistribution ? describeOutcomeRateComparison(outcome, benchmark) : null;
    return <article data-testid={`similar-score-outcome-${days}`}>
        <header><h3>{days === 7 ? 'One week later' : 'One month later'}</h3><span className={styles.tag} data-state={outcome.state}>Evidence: {evidence[outcome.state]}</span></header>
        {outcome.state === 'unavailable' || !cohort ? <V8EmptyState message="No usable comparable score periods with benchmark returns are available for this horizon." />
            : outcome.state === 'insufficient' ? <V8EmptyState message={<>Only {cohort.sample_count} comparable {cohort.sample_count === 1 ? 'period is' : 'periods are'} available; {outcome.minimumSampleSize} are needed before outcomes are summarised.</>} />
                : <>
                    {showDistribution && cohort.positive_return_rate_pct !== null ? <>
                        <DirectionBar days={days} up={Math.round(cohort.positive_return_rate_pct)} />
                        {comparison && <p data-testid={`outcome-comparison-${days}`}>{comparison}</p>}
                        <p>Median return <strong>{percent(cohort.median_forward_return_pct)}</strong></p>
                        {baseline && <small>Median return across all scores {percent(baseline.median_forward_return_pct)}.</small>}
                    </> : <dl>
                        <div><dt>Median return</dt><dd data-direction={tone(cohort.median_forward_return_pct)}>{percent(cohort.median_forward_return_pct)}</dd>{baseline && <small>all scores {percent(baseline.median_forward_return_pct)} · {points((cohort.median_forward_return_pct ?? 0) - (baseline.median_forward_return_pct ?? 0), 1)}</small>}</div>
                        <div><dt>Positive periods</dt><dd>{cohort.positive_return_rate_pct === null ? '—' : `${cohort.positive_return_rate_pct}%`}</dd>{baseline && <small>all scores {baseline.positive_return_rate_pct === null ? '—' : `${baseline.positive_return_rate_pct}%`} · {points((cohort.positive_return_rate_pct ?? 0) - (baseline.positive_return_rate_pct ?? 0), 0)}</small>}</div>
                    </dl>}
                    <details className={styles.sample}><summary>{cohort.sample_count} similar-score periods</summary><p>{cohort.observed_count} observed · {cohort.reconstructed_count} reconstructed{baseline ? ` · compared with ${baseline.sample_count} all-score periods` : ' · all-score baseline unavailable'}. Overlapping observations, before costs.</p>
                        {middleRange && <p data-testid={`outcome-middle-range-${days}`}>Middle 50% of returns ranged from <strong>{plotPercent(middleRange[0])} to {plotPercent(middleRange[1])}</strong> (25th to 75th percentile).</p>}
                        {showDistribution && (periods ? <ul className={styles.periods} aria-label="Individual past periods" tabIndex={0}>
                            {periods.map(row => <li key={row.date}><time dateTime={row.date}>{fullDate(row.date)}</time><b>{plotPercent(row.forward_return_pct)}</b><span>{row.origin === 'observed' ? 'Observed' : 'Reconstructed'}</span></li>)}
                        </ul> : <p>Individual returns unavailable.</p>)}
                    </details>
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
    const range = (week.cohort ?? outcomes[1].cohort)?.label;
    const summary = !week.cohort || week.state === 'unavailable' ? 'One-week outcomes unavailable'
        : week.state === 'insufficient' ? `One-week evidence insufficient · ${week.cohort.sample_count}/${week.minimumSampleSize} periods needed`
            : `${showDistribution && week.cohort.positive_return_rate_pct !== null ? `Up after one week in ${Math.round(week.cohort.positive_return_rate_pct)}% of periods` : `One-week median ${percent(week.cohort.median_forward_return_pct)}`} · ${week.cohort.sample_count} periods · ${evidence[week.state].toLowerCase()} evidence`;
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
            <div><span className={styles.eyebrow}>Historical outcomes</span><h2 id="market-outcomes-title">{showDistribution ? `How often did the market go up after scores like ${signal.composite_score}?` : `After scores like today’s ${signal.composite_score}`}</h2></div>
            <button className={styles.link} onClick={onHistory}>Full historical calibration →</button>
        </div>
        <p className={styles.meta}>{showDistribution
            ? <>{calibration.benchmark_name} returns after past scores in the same range{range && ` (${range})`}. Each bar represents all comparable periods for that timeframe.</>
            : <>{calibration.benchmark_name} returns after comparable past scores, compared with all eligible scores. Descriptive history, not a prediction.</>}</p>
        <div className={styles.horizons} data-empty={allEmpty}>{outcomes.map(outcome => <Horizon key={outcome.days} outcome={outcome} benchmark={calibration.benchmark_name} showDistribution={showDistribution} />)}</div>
        </div>
    </MarketMobileSection>;
}
