import { getCalibrationZone, type CalibrationCohort, type CalibrationObservation, type SimilarScoreOutcome } from '../../lib/market-calibration';

export const HISTORICAL_OUTCOME_CAVEAT = 'Historical frequencies describe past returns. Periods can overlap, returns exclude transaction costs, and the results lack forward validation.';

export function describeOutcomeRateComparison({ cohort, baseline, state }: SimilarScoreOutcome, benchmark: string) {
    if (state === 'insufficient' || state === 'unavailable' || !cohort || !baseline
        || cohort.positive_return_rate_pct === null || baseline.positive_return_rate_pct === null
        || baseline.sample_count < cohort.sample_count) return null;

    const similar = Math.round(cohort.positive_return_rate_pct);
    const all = Math.round(baseline.positive_return_rate_pct);
    if (similar === all) return `${benchmark} rose equally often after similar scores and across all scores in this sample (both round to ${all}%).`;

    const frequency = similar > all ? 'more often' : 'less often';
    return `${benchmark} rose ${frequency} after similar scores (${similar}%) than across all scores (${all}%) in this sample.`;
}

export function getOutcomePeriodDetails({ cohort, observations, state }: SimilarScoreOutcome) {
    if (!cohort || state === 'insufficient' || state === 'unavailable') return null;

    const selected = observations.filter(observation => getCalibrationZone(observation.score) === cohort.zone);
    const observedCount = selected.filter(observation => observation.origin === 'observed').length;
    if (!selected.length || selected.length !== cohort.sample_count || observedCount !== cohort.observed_count) return null;
    if (new Set(selected.map(observation => observation.date)).size !== selected.length) return null;

    const middleRange = getOutcomeMiddleRange(cohort, selected);
    return { periods: selected.sort((left, right) => right.date.localeCompare(left.date)), middleRange };
}

function getOutcomeMiddleRange(cohort: CalibrationCohort, periods: readonly CalibrationObservation[]) {
    const returns = periods.map(period => period.forward_return_pct);
    const upRate = Math.round((returns.filter(value => value > 0).length / returns.length) * 100);
    const average = Number((returns.reduce((sum, value) => sum + value, 0) / returns.length).toFixed(2));
    returns.sort((left, right) => left - right);
    const middle = Math.floor(returns.length / 2);
    const median = returns.length % 2 === 0
        ? Number(((returns[middle - 1] + returns[middle]) / 2).toFixed(2))
        : returns[middle];
    if (upRate !== cohort.positive_return_rate_pct || median !== cohort.median_forward_return_pct
        || (cohort.average_forward_return_pct !== null && average !== cohort.average_forward_return_pct)
        || (cohort.worst_forward_return_pct !== null && returns[0] !== cohort.worst_forward_return_pct)
        || (cohort.best_forward_return_pct !== null && returns.at(-1) !== cohort.best_forward_return_pct)) return null;

    const percentile = (fraction: number) => {
        const index = (returns.length - 1) * fraction;
        const lower = Math.floor(index);
        const upper = Math.ceil(index);
        return returns[lower] + (returns[upper] - returns[lower]) * (index - lower);
    };
    return [percentile(0.25), percentile(0.75)] as const;
}
