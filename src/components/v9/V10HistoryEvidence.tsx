import { useMemo } from 'react';
import type { Market, Mode, Point } from '@/components/shared/market-display';
import { MARKET_SCORE_MODEL_VERSION, type CalibrationResult } from '@/lib/market-calibration';
import { marketReadingLabel, marketTimestampLabel } from '@/lib/market-display';
import { parseMarketReportDate } from '@/lib/market-observation-date';
import { tierForMarketScore } from '@/lib/market-sensitivity';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { earlierRegimes, pairedScores, scorePeriods } from '@/components/v9/score-regimes';
import styles from './v10-history-evidence.module.css';

function scoreDates(rows: readonly { date: string }[]) {
    if (!rows.length) return null;
    let first = rows[0].date;
    let last = first;
    for (const { date } of rows) {
        if (date < first) first = date;
        if (date > last) last = date;
    }
    return first === last ? marketTimestampLabel(first) : `${marketTimestampLabel(first)} – ${marketTimestampLabel(last)}`;
}

// The signal reader checks field types. Reconcile the totals against the actual
// outcome rows before describing coverage. Chart dates are a separate sample.
function coverage(calibration: CalibrationResult | undefined, market: Market, mode: Mode) {
    if (!calibration || calibration.mode !== mode || calibration.model_version !== MARKET_SCORE_MODEL_VERSION
        || calibration.benchmark_symbol !== (market === 'US' ? 'VOO' : 'FBM KLCI')) return null;
    const { snapshot_count: total, timeline_only_snapshot_count: excluded, timeline } = calibration;
    const eligible = total - excluded;
    if (eligible < 0 || calibration.observed_snapshot_count + calibration.reconstructed_snapshot_count !== total
        || timeline.length > total || timeline.some(row => !parseMarketReportDate(row.date, calibration.generated_at))) return null;
    const scores = new Map(timeline.map(row => [row.date, row]));
    const observedScores = timeline.filter(row => row.origin === 'observed').length;
    if (scores.size !== timeline.length || observedScores > calibration.observed_snapshot_count
        || timeline.length - observedScores > calibration.reconstructed_snapshot_count) return null;

    const horizons = ([7, 30] as const).map(days => {
        const matches = calibration.horizons.filter(item => item.days === days);
        if (matches.length !== 1) return { days, sample: null };
        const { observations, baseline } = matches[0];
        const observed = observations.filter(row => row.origin === 'observed').length;
        const count = observations.length;
        if (count > eligible || baseline.sample_count !== count || baseline.observed_count !== observed
            || baseline.reconstructed_count !== count - observed || new Set(observations.map(row => row.date)).size !== count
            || observations.some(row => {
                const score = scores.get(row.date);
                return !score || score.model_version !== calibration.model_version
                    || score.origin !== row.origin || score.score !== row.score || score.tier !== row.tier;
            })) return { days, sample: null };
        return { days, sample: { count, observed, dates: scoreDates(observations) }, observations };
    });
    // Both horizons use the same benchmark series and the first close on or after the target.
    const [week, month] = horizons;
    if (week.observations && month.observations) {
        const dates = new Set(week.observations.map(row => row.date));
        if (month.observations.some(row => !dates.has(row.date))) return null;
    }
    return { total, excluded, eligible, horizons, benchmark: calibration.benchmark_symbol, dates: scoreDates(timeline) };
}

function SimilarPeriods({ comparison, benchmark }: {
    comparison: NonNullable<ReturnType<typeof earlierRegimes>>; benchmark: string;
}) {
    const { latest, groups, excluded } = comparison;
    return <>
        <p><strong>{marketReadingLabel(latest.tier)} · {latest.last.value}/100</strong> on {marketTimestampLabel(latest.last.date)}.
            {' '}Earlier periods in this range must share its score band and model v{latest.last.modelVersion}.
            {' '}{excluded} other {excluded === 1 ? 'period' : 'periods'} excluded.</p>
        <p>{benchmark} returns from the first visible score in each period. Dates may be clipped by the chart range.
            {' '}Windows can overlap. Missing or unfinished outcomes show as —.</p>
        {groups.map(({ origin, rows, samples }) => <div className={styles.cases} key={origin}>
            <h4>{origin === 'observed' ? 'Observed' : 'Reconstructed'} · {rows.length} matching {rows.length === 1 ? 'period' : 'periods'}</h4>
            {rows.length > 0 && <>
                <p>{samples.map(({ days, count }) => count === null ? `${days}d unavailable`
                    : `${days}d measured ${count} of ${rows.length}`).join(' · ')}{rows.length > 4 && ' · Latest 4 shown'}</p>
                <dl>{rows.slice(0, 4).map(({ first, last, days, returns }) => <div key={first.date}>
                    <dt>{marketTimestampLabel(first.date)}{days > 1 && ` – ${marketTimestampLabel(last.date)}`}
                        {' '}· {days} {days === 1 ? 'day' : 'days'} · start {first.value}/100</dt>
                    <dd>{returns.map((value, index) => <span key={samples[index].days}>{samples[index].days}d{' '}
                        <strong>{value === null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(2)}%`}</strong></span>)}</dd>
                </div>)}</dl>
            </>}
        </div>)}
    </>;
}

export function V10HistoryEvidence({ points, recalculated, market, mode, calibration, currentHistory, otherMarketHistory, enableSocial }: {
    points: readonly Point[]; recalculated: boolean; market: Market; mode: Mode; calibration?: CalibrationResult;
    currentHistory: MarketSignal['metadata']['score_history'];
    otherMarketHistory?: MarketSignal['metadata']['score_history']; enableSocial?: boolean;
}) {
    const study = useMemo(() => coverage(calibration, market, mode), [calibration, market, mode]);
    const observed = points.filter(point => point.origin === 'observed').length;
    const reconstructed = points.filter(point => point.origin === 'reconstructed').length;
    const unknown = points.length - observed - reconstructed;
    const recorded = recalculated ? [] : points.filter(point => parseMarketReportDate(point.date)
        && Number.isFinite(point.value) && point.value >= 0 && point.value <= 100);
    const requireNews = market === 'MY' && enableSocial !== false;
    const comparison = study && calibration && recorded.length && parseMarketReportDate(calibration.generated_at.slice(0, 10))
        ? earlierRegimes(scorePeriods(recorded, point => tierForMarketScore(point.value, mode), false, requireNews).periods,
            study.horizons, calibration.model_version, requireNews, calibration.generated_at) : null;
    const pairs = pairedScores(recorded, currentHistory, otherMarketHistory, market, enableSocial !== false, MARKET_SCORE_MODEL_VERSION);
    const latestPair = pairs.at(-1);
    const sameBand = pairs.filter(({ us, my }) => tierForMarketScore(us, mode) === tierForMarketScore(my, mode)).length;
    return <section className={styles.evidence} aria-label="Score history evidence">
        <h3>Score history evidence</h3>
        <p><strong>Selected range</strong> · {points.length} {recalculated ? 'recalculated' : 'recorded'} {points.length === 1 ? 'score' : 'scores'}
            {points.length > 0 && <> · {scoreDates(points)}<br />
                {recalculated && 'Source records · '}{observed} observed · {reconstructed} reconstructed
                {unknown > 0 && <> · {unknown} unknown origin</>}</>}</p>
        <h4>Retrospective validation coverage</h4>
        {!study ? <p>Matching calibration unavailable for this configuration.</p> : <>
            <p>Full {study.benchmark} sample · {study.total} snapshots · {study.excluded} timeline-only excluded · {study.eligible} eligible.
                {study.dates && <><br />Scores paired with prices · {study.dates}</>}</p>
            {study.eligible === 0 ? <p>No eligible snapshots. Outcome coverage is unknown.</p> :
                <dl className={styles.horizons}>
                    {study.horizons.map(({ days, sample }) => <div key={days}>
                        <dt>{days}-day outcomes</dt>
                        {!sample ? <dd>Coverage unavailable</dd> : <dd>
                            <strong>{sample.count} of {study.eligible}</strong> · {study.eligible - sample.count} without outcome
                            <progress aria-label={`${days}-day outcome coverage`} value={sample.count} max={study.eligible} />
                            {sample.dates && <>{sample.observed} observed · {sample.count - sample.observed} reconstructed<br />
                                Score dates · {sample.dates}</>}
                        </dd>}
                    </div>)}
                </dl>}
            <p>Chart filters and recalculations do not change this sample. Model or source mismatches can make scores timeline-only.
                {' '}Eligible v{MARKET_SCORE_MODEL_VERSION} scores need two benchmark prices. Missing prices and unfinished periods are grouped together.</p>
        </>}
        <p>Small samples and reconstructed inputs add uncertainty. Periods can overlap. Returns exclude trading costs.
            {' '}No out-of-sample validation or forecast.</p>
        <details className={styles.comparison}>
            <summary>Compare earlier score periods</summary>
            {recalculated ? <p>Choose As recorded to compare stored scores and their measured outcomes.</p> : <>
                {comparison && study ? <SimilarPeriods comparison={comparison} benchmark={study.benchmark} />
                    : <p>The latest score must be observed under v{MARKET_SCORE_MODEL_VERSION}, with matching calibration generated on or before that day.</p>}
                <h4>US vs Malaysia · observed scores</h4>
                {latestPair ? <p>{pairs.length} of {points.length} chart dates paired · same band on {sameBand} of {pairs.length}.<br />
                    Latest pair · {marketTimestampLabel(latestPair.date)} ·{' '}
                    <strong>US {latestPair.us}/100 · Malaysia {latestPair.my}/100</strong><br />
                    Same date, lens, source setting and model. Local inputs and trading hours differ.</p>
                    : <p>{otherMarketHistory ? 'No compatible observed dates in this range.'
                        : 'Open both markets in this workspace with the same lens and source setting to check for shared dates.'}</p>}
            </>}
        </details>
    </section>;
}
