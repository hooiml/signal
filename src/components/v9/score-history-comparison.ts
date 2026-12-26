import type { Point } from '@/components/shared/market-display';
import type { BenchmarkOverlaySeries } from '@/components/shared/MarketChart';
import { marketClockTime, parseMarketReportDate } from '@/lib/market-observation-date';
import type { MarketReplaySnapshot, MarketReplaySummary } from '@/lib/types/market-replay';

export type HistoryArchive = {
    samples: readonly MarketReplaySummary[];
    snapshots: Readonly<Record<string, MarketReplaySnapshot>>;
};

function exactClose(series: BenchmarkOverlaySeries, date: string) {
    const rows = series.points.filter(point => point.date === date);
    const close = rows[0]?.close;
    return rows.length === 1 && Number.isFinite(close) && close > 0 ? close : null;
}

// Compare only endpoints. Never substitute a nearby trading day or fill a missing score.
export function scoreComparisons(points: readonly Point[], recalculated: boolean, requireNewsVersion: boolean,
    benchmark?: BenchmarkOverlaySeries) {
    const latest = points.at(-1);
    const eligible = (point: Point) => point.origin === 'observed' && parseMarketReportDate(point.date)
        && Number.isFinite(point.value) && point.value >= 0 && point.value <= 100
        && (recalculated ? point.recalculatedV220?.score === point.value && !point.recalculatedV220.missing_inputs.length
            : point.modelVersion?.trim() && (!requireNewsVersion || point.newsEligibilityVersion));
    if (!latest || !eligible(latest)) return [];
    const close = benchmark && exactClose(benchmark, latest.date);
    return [7, 30, 90].flatMap(days => {
        const date = new Date(Date.parse(latest.date) - days * 86_400_000).toISOString().slice(0, 10);
        const prior = points.find(point => point.date === date);
        if (!prior || !eligible(prior) || (!recalculated && (prior.modelVersion !== latest.modelVersion
            || prior.newsEligibilityVersion !== latest.newsEligibilityVersion))) return [];
        const start = benchmark && exactClose(benchmark, date);
        const change = latest.value - prior.value;
        const raw = start && close ? (close / start - 1) * 100 : NaN;
        const pct = Number.isFinite(raw) ? Number(raw.toFixed(2)) : null;
        return [{ days, date, end: latest.date, change, pct, diverged: pct !== null && change * pct < 0 }];
    });
}

const regimes = new Set(['Risk-On Momentum', 'Risk-Off Negative', 'Mixed / Neutral', 'High-Volatility Stress']);

// Display only the recorded classification. Index moves belong to the snapshot,
// but have no independent observation clock. Never infer a regime from the score.
export function archivedBackdrop(point: Point, archive: HistoryArchive, requireNewsVersion: boolean) {
    const snapshot = archive.snapshots[point.date];
    const row = archive.samples.find(sample => sample.date === point.date);
    if (!snapshot || !row?.hasFullEvidence || row.origin !== 'observed' || row.score !== point.value
        || !row.updatedAt || row.updatedAt !== snapshot.summary.updatedAt || snapshot.summary.date !== point.date
        || snapshot.summary.score !== point.value || !snapshot.summary.hasFullEvidence || snapshot.summary.origin !== 'observed'
        || point.origin !== 'observed' || !point.modelVersion?.trim() || point.modelVersion !== snapshot.metadata.scoring_model_version
        || (requireNewsVersion && (!point.newsEligibilityVersion
            || point.newsEligibilityVersion !== snapshot.metadata.my_news_eligibility_version))) return null;
    const vix = snapshot.components.find(input => input.key === 'vix');
    const observed = marketClockTime(vix?.lastUpdated);
    if (vix?.timestampBasis !== 'observed' || vix.unit !== 'VIX points' || !vix.rawValue || vix.rawValue <= 0
        || !Number.isFinite(observed) || new Date(observed).toISOString().slice(0, 10) !== point.date) return null;
    const moves = snapshot.indexTrend;
    if (!moves.length || moves.some(move => typeof move.symbol !== 'string' || !move.symbol.trim()
        || !Number.isFinite(move.changePercent)) || new Set(moves.map(move => move.symbol)).size !== moves.length) return null;
    const regime = snapshot.interpretationContext.regime;
    return typeof regime === 'string' && regimes.has(regime) && regime === snapshot.signalQuality.market_regime ? regime : null;
}
