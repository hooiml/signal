import { getCalibrationZone, type SimilarScoreOutcome } from '../../lib/market-calibration';

export function getOutcomeDistribution({ cohort, baseline, observations, state }: SimilarScoreOutcome) {
    const median = baseline?.median_forward_return_pct;
    if (!cohort || median == null || state === 'insufficient' || state === 'unavailable') return null;

    const selected = observations.filter(observation => getCalibrationZone(observation.score) === cohort.zone);
    const observedCount = selected.filter(observation => observation.origin === 'observed').length;
    if (!selected.length || selected.length !== cohort.sample_count || observedCount !== cohort.observed_count) return null;
    if (new Set(selected.map(observation => observation.date)).size !== selected.length) return null;

    selected.sort((left, right) => left.forward_return_pct - right.forward_return_pct || left.date.localeCompare(right.date));
    const minimum = Math.min(0, median, selected[0].forward_return_pct);
    const maximum = Math.max(0, median, selected[selected.length - 1].forward_return_pct);
    const position = (value: number) => minimum === maximum ? 50 : 100 * (value - minimum) / (maximum - minimum);

    // Stack adjacent dots so repeated or close returns stay individually selectable.
    const rowEnds: number[] = [];
    const dots = selected.map(observation => {
        const x = position(observation.forward_return_pct);
        const availableRow = rowEnds.findIndex(end => x - end >= 12.5);
        const row = availableRow < 0 ? rowEnds.length : availableRow;
        rowEnds[row] = x;
        return { observation, x, row };
    });

    return { dots, rowCount: rowEnds.length, minimum, maximum, median, medianX: position(median) };
}
