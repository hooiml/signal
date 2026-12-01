import { getCalibrationZone, type SimilarScoreOutcome } from '../../lib/market-calibration';

export function getOutcomePeriods({ cohort, observations, state }: SimilarScoreOutcome) {
    if (!cohort || state === 'insufficient' || state === 'unavailable') return null;

    const selected = observations.filter(observation => getCalibrationZone(observation.score) === cohort.zone);
    const observedCount = selected.filter(observation => observation.origin === 'observed').length;
    if (!selected.length || selected.length !== cohort.sample_count || observedCount !== cohort.observed_count) return null;
    if (new Set(selected.map(observation => observation.date)).size !== selected.length) return null;

    return selected.sort((left, right) => right.date.localeCompare(left.date));
}
