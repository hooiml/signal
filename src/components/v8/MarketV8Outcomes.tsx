'use client';

import { selectSimilarScoreOutcomes, type SimilarScoreOutcome } from '@/lib/market-calibration';
import type { MarketSignal } from '@/lib/types/signal-v2';
import styles from './market-v8-outcomes.module.css';
import { describeOutcomeRateComparison, getOutcomePeriodDetails, HISTORICAL_OUTCOME_CAVEAT } from './market-v8-outcome-distribution';
import { MarketMobileSection } from './MarketMobileSection';
import { fullDate } from './MarketV8ConnectedData';
import { V8EmptyState } from './V8Primitives';
import pulseStyles from '@/components/v9/v9-market-pulse.module.css';

const percent = (value: number | null) => value === null ? 'Unavailable' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}%`;
const precisePercent = new Intl.NumberFormat('en', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const plotPercent = (value: number) => `${precisePercent.format(value)}%`;
const points = (value: number, digits: 0 | 1) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(digits)} pts`;
const tone = (value: number | null) => value === null ? 'flat' : value > 0 ? 'up' : value < 0 ? 'down' : 'flat';

function DirectionBar({ days, up, baseline }: { days: number; up: number; baseline?: number | null }) {
    return <div className={`${styles.direction} ${baseline !== undefined ? pulseStyles.outcomeDirection : ''}`} data-testid={`outcome-direction-${days}`}>
        <div className={styles.directionLabels}><span><b>{up}%</b> went up</span><span><b>{100 - up}%</b> flat or down</span></div>
        <div className={styles.track} aria-hidden="true"><span style={{ width: `${up}%` }} />{baseline != null && <i className={pulseStyles.outcomeMarker} data-testid={`outcome-baseline-marker-${days}`} style={{ left: `${baseline}%` }} />}</div>
    </div>;
}

function Horizon({ outcome, showDistribution, pulse }: { outcome: SimilarScoreOutcome; showDistribution: boolean; pulse: boolean }) {
    const { days, cohort, baseline } = outcome;
    const { periods, middleRange } = (showDistribution ? getOutcomePeriodDetails(outcome) : null) ?? {};
    const comparison = showDistribution ? describeOutcomeRateComparison(outcome, 'The benchmark') : null;
    const cohortRate = cohort?.positive_return_rate_pct;
    const baselineRate = baseline?.positive_return_rate_pct;
    const cohortUp = cohortRate == null ? null : Math.round(cohortRate);
    const baselineUp = baselineRate == null ? null : Math.round(baselineRate);
    // Compare the reported whole percentages so equal displayed rates have a zero gap.
    const rateGap = cohortUp === null || baselineUp === null ? null : cohortUp - baselineUp;
    return <article data-testid={`similar-score-outcome-${days}`}>
        <h3>{days === 7 ? 'One week later' : 'One month later'}</h3>
        {cohort && <p className={styles.coverage} data-testid={`outcome-coverage-${days}`}>
            <strong>{cohort.sample_count} comparable {cohort.sample_count === 1 ? 'period' : 'periods'}</strong> · {cohort.observed_count} observed · {cohort.reconstructed_count} reconstructed
        </p>}
        {outcome.state === 'unavailable' || !cohort ? <V8EmptyState message="No usable comparable score periods with benchmark returns are available for this horizon." />
            : outcome.state === 'insufficient' ? <V8EmptyState message={`At least ${outcome.minimumSampleSize} comparable periods are needed to summarise returns.`} />
                : <>
                    {showDistribution ? <>
                        {cohortUp === null
                            ? <p>Up rate unavailable</p>
                            : <DirectionBar days={days} up={cohortUp} baseline={pulse ? baselineUp : undefined} />}
                        {!pulse && <p><strong>{percent(cohort.median_forward_return_pct)}</strong> median return</p>}
                        <p className={styles.coverage} data-testid={`outcome-baseline-${days}`}>
                            {baseline ? <><strong>All-score baseline</strong> · {baseline.sample_count} periods · {baselineUp === null ? 'up rate unavailable' : `${baselineUp}% up`}{!pulse && ` · ${percent(baseline.median_forward_return_pct)} median return`}</>
                                : 'All-score baseline unavailable.'}
                        </p>
                        {pulse && <p className={pulseStyles.outcomeRateGap} data-testid={`outcome-rate-gap-${days}`}>
                            {rateGap === null ? 'Percentage-point gap unavailable' : <>
                                <strong>{rateGap > 0 ? '+' : rateGap < 0 ? '−' : ''}{Math.abs(rateGap)}</strong> percentage {Math.abs(rateGap) === 1 ? 'point' : 'points'} vs all scores
                            </>}
                        </p>}
                        {pulse && <div className={pulseStyles.outcomeMedian} role="group" aria-label="Median return comparison">
                            <b>Median return</b><span>Periods</span><span>Return</span>
                            <span>Similar scores</span><span>{cohort.sample_count}</span><span data-direction={tone(cohort.median_forward_return_pct)}>{percent(cohort.median_forward_return_pct)}</span>
                            {baseline && <><span>All scores</span><span>{baseline.sample_count}</span><span>{percent(baseline.median_forward_return_pct)}</span></>}
                        </div>}
                    </> : <dl>
                        <div><dt>Median return</dt><dd data-direction={tone(cohort.median_forward_return_pct)}>{percent(cohort.median_forward_return_pct)}</dd>{baseline && <small>all scores {percent(baseline.median_forward_return_pct)} · {points((cohort.median_forward_return_pct ?? 0) - (baseline.median_forward_return_pct ?? 0), 1)}</small>}</div>
                        <div><dt>Positive periods</dt><dd>{cohort.positive_return_rate_pct === null ? '—' : `${cohort.positive_return_rate_pct}%`}</dd>{baseline && <small>all scores {baseline.positive_return_rate_pct === null ? '—' : `${baseline.positive_return_rate_pct}%`} · {points((cohort.positive_return_rate_pct ?? 0) - (baseline.positive_return_rate_pct ?? 0), 0)}</small>}</div>
                    </dl>}
                    {!showDistribution && <p className={styles.coverage}>{baseline ? `Baseline covers ${baseline.sample_count} all-score periods.` : 'All-score baseline unavailable.'}</p>}
                    {showDistribution && <details className={styles.sample}><summary>Individual period returns</summary>
                        {comparison && <p data-testid={`outcome-comparison-${days}`}>{comparison}</p>}
                        {middleRange && <p data-testid={`outcome-middle-range-${days}`}>Middle 50% of returns ranged from <strong>{plotPercent(middleRange[0])} to {plotPercent(middleRange[1])}</strong> (25th to 75th percentile).</p>}
                        {periods ? <ul className={styles.periods} aria-label="Individual past periods" tabIndex={0}>
                            {periods.map(row => <li key={row.date}><time dateTime={row.date}>{fullDate(row.date)}</time><b>{plotPercent(row.forward_return_pct)}</b><span>{row.origin === 'observed' ? 'Observed' : 'Reconstructed'}</span></li>)}
                        </ul> : <p>Individual returns unavailable.</p>}
                    </details>}
                </>}
    </article>;
}

// What the benchmark did after past readings close to today's score, against every eligible reading.
export function MarketV8Outcomes({ signal, onHistory, compactWhenEmpty = false, showDistribution = false, pulse = false }: { signal: MarketSignal; onHistory: () => void; compactWhenEmpty?: boolean; showDistribution?: boolean; pulse?: boolean }) {
    const calibration = signal.metadata.historical_validation;
    if (!calibration) return null;
    const benchmark = calibration.benchmark_symbol;
    const outcomes = selectSimilarScoreOutcomes(signal.composite_score, calibration);
    const allEmpty = outcomes.every(outcome => outcome.state === 'insufficient' || outcome.state === 'unavailable');
    const week = outcomes[0];
    const range = (week.cohort ?? outcomes[1].cohort)?.label;
    const summary = !week.cohort || week.state === 'unavailable' ? 'One-week outcomes unavailable'
        : week.state === 'insufficient' ? `One-week outcomes · ${week.cohort.sample_count} of ${week.minimumSampleSize} required periods`
            : `${showDistribution && week.cohort.positive_return_rate_pct !== null ? `Up after one week in ${Math.round(week.cohort.positive_return_rate_pct)}% of past periods` : `One-week median ${percent(week.cohort.median_forward_return_pct)}`} · ${week.cohort.sample_count} comparable periods`;
    const collapsedSummary = showDistribution
        ? `${benchmark} · ${summary} · Not forward-validated`
        : week.state === 'insufficient' || week.state === 'unavailable' ? summary : `${summary}. Periods can overlap. No forward validation.`;
    const cardClass = `${styles.card}${pulse ? ` ${pulseStyles.outcomes}` : ''}`;
    if (compactWhenEmpty && allEmpty && outcomes.every(outcome => !outcome.cohort?.sample_count)) {
        return <section className={cardClass} data-testid="similar-score-outcomes" aria-label="Historical outcomes">
            <div className={styles.heading}>
                <div>
                    <span className={styles.eyebrow}>Historical outcomes{showDistribution && ` · ${benchmark}`}</span>
                    <p className={styles.meta}>No usable comparable {showDistribution ? '' : `${calibration.benchmark_name} `}periods are available. At least {week.minimumSampleSize ?? 5} are needed to summarise returns.</p>
                    {showDistribution && <p className={styles.meta}>Historical frequency · Not forward-validated</p>}
                </div>
                <button className={styles.link} onClick={onHistory}>Full historical calibration →</button>
            </div>
        </section>;
    }
    return <MarketMobileSection name="outcomes" title="Historical outcomes" summary={summary} collapsedSummary={collapsedSummary} className={cardClass}>
        <div data-testid="similar-score-outcomes">
            <div className={styles.heading}>
                <div>
                    <span className={pulse ? pulseStyles.kicker : styles.eyebrow}>Historical outcomes{showDistribution && !pulse && ` · ${benchmark}`}</span>
                    <h2 id="market-outcomes-title">{pulse ? `How did ${benchmark} perform after similar scores?` : `After scores like today’s ${signal.composite_score}`}</h2>
                </div>
                <button className={styles.link} onClick={onHistory}>Full historical calibration →</button>
            </div>
            <p className={styles.meta}>{showDistribution
                ? <>{pulse ? `Score ${signal.composite_score}` : 'Historical frequency'}{range && ` · ${range}`} · Not forward-validated</>
                : <>{calibration.benchmark_name} returns after comparable past scores, compared with all eligible scores.</>}</p>
            {!showDistribution && <p className={styles.meta}>{HISTORICAL_OUTCOME_CAVEAT}</p>}
            <div className={styles.horizons} data-empty={allEmpty}>{outcomes.map(outcome => <Horizon key={outcome.days} outcome={outcome} showDistribution={showDistribution} pulse={pulse} />)}</div>
            {showDistribution && <details className={styles.sample}>
                <summary>Return methodology</summary>
                <p>Historical frequencies describe past returns. Periods can overlap and returns exclude transaction costs.</p>
            </details>}
        </div>
    </MarketMobileSection>;
}
