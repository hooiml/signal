import type { Mode, Point } from '@/components/shared/market-display';
import type { BenchmarkOverlaySeries } from '@/components/shared/MarketChart';
import { archivedBackdrop, scoreComparisons, type HistoryArchive } from '@/components/v9/score-history-comparison';
import { marketReadingLabel, marketTimestampLabel } from '@/lib/market-display';
import { parseMarketReportDate } from '@/lib/market-observation-date';
import { tierForMarketScore } from '@/lib/market-sensitivity';
import styles from './v10-score-regime-history.module.css';

type Period = {
    first: Point;
    last: Point;
    label: string;
    partial: boolean;
};

// Chart points arrive in date order with observed duplicates already preferred.
function recentPeriods(points: readonly Point[], mode: Mode, recalculated: boolean, requireNewsVersion: boolean) {
    const periods: Period[] = [];
    for (let index = points.length - 1; index >= 0; index--) {
        const point = points[index];
        if (!parseMarketReportDate(point.date) || !Number.isFinite(point.value) || point.value < 0 || point.value > 100) continue;
        const label = marketReadingLabel(tierForMarketScore(point.value, mode));
        const partial = recalculated && Boolean(point.recalculatedV220?.missing_inputs.length);
        const period = periods.at(-1);
        const next = period?.first;
        if (period && next && !next.breakBefore && period.label === label && period.partial === partial
            && point.origin && point.origin === next.origin
            && (recalculated || (point.modelVersion?.trim() && point.modelVersion === next.modelVersion
                && (!requireNewsVersion || point.newsEligibilityVersion)
                && point.newsEligibilityVersion === next.newsEligibilityVersion))
            && Date.parse(next.date) - Date.parse(point.date) === 86_400_000) {
            period.first = point;
        } else {
            if (periods.length === 4) break;
            periods.push({ first: point, last: point, label, partial });
        }
    }
    return periods;
}

export function V10ScoreRegimeHistory({ points, mode, recalculated, missingDates, benchmark, archive, requireNewsVersion = false }: {
    points: readonly Point[]; mode: Mode; recalculated: boolean; missingDates: number;
    benchmark?: BenchmarkOverlaySeries; archive?: HistoryArchive; requireNewsVersion?: boolean;
}) {
    const periods = recentPeriods(points, mode, recalculated, requireNewsVersion);
    const comparisons = scoreComparisons(points, recalculated, requireNewsVersion, benchmark);
    return <section className={styles.history} aria-label="Score regime history">
        <h3>Score regime history</h3>
        {periods.length ? <>
            <p>Latest {mode === 'contrarian' ? 'Contrarian' : 'Momentum'} score bands in this range. Gaps split periods.
                {' '}The full market backdrop also uses volatility and index moves.</p>
            <ol aria-label="Recent score bands, newest first">
                {periods.map(({ first, last, label, partial }) => {
                    const backdrop = archive && !recalculated && archivedBackdrop(last, archive, requireNewsVersion);
                    return <li key={last.date}>
                        <div>
                            <strong>{label}</strong> · {first !== last && 'last score '}{last.value}/100
                            <div>{first !== last && <><time dateTime={first.date}>{marketTimestampLabel(first.date)}</time> – </>}
                                <time dateTime={last.date}>{marketTimestampLabel(last.date)}</time></div>
                        </div>
                        <div>
                            {last.origin === 'observed' ? 'Observed' : last.origin === 'reconstructed' ? 'Reconstructed' : 'Origin unavailable'}
                            <div>{recalculated ? 'Recalculated with v2.2.0' : last.modelVersion ? `Model v${last.modelVersion}` : 'Model unknown'}
                                {partial && ' · Partial inputs'}</div>
                        </div>
                        {backdrop && <p>Archived backdrop on {marketTimestampLabel(last.date)} · {backdrop}</p>}
                    </li>;
                })}
            </ol>
            {comparisons.length ? <>
                <strong>{recalculated ? 'Recalculated changes from observed inputs' : 'Observed score changes'} to {marketTimestampLabel(comparisons[0].end)}</strong>
                <p>Only matching endpoints at 7, 30 or 90 days are shown. Gaps between dates are possible.</p>
                <dl>{comparisons.map(({ days, date, change, pct, diverged }) => <div key={days}>
                    <dt>{days} days · from {marketTimestampLabel(date)}</dt>
                    <dd>{change > 0 ? '+' : ''}{change} pts
                        {benchmark && <> · {benchmark.shortLabel ?? benchmark.label} {pct === null ? 'unavailable' : `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`}</>}
                        {diverged && <strong> · Opposite directions</strong>}</dd>
                </div>)}</dl>
            </> : <p>No comparable observed scores 7, 30 or 90 days before the latest reading in this range.</p>}
        </> : <p>No dated scores available in this range.</p>}
        {recalculated && missingDates > 0 && <p>{missingDates} {missingDates === 1 ? 'date has' : 'dates have'} no recalculated score.</p>}
    </section>;
}
