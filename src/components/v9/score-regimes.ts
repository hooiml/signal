import type { Market, Point } from '@/components/shared/market-display';
import type { CalibrationObservation } from '@/lib/market-calibration';
import type { MarketSignal, SignalTier } from '@/lib/types/signal-v2';

type Period = {
    first: Point;
    last: Point;
    tier: SignalTier;
    partial: boolean;
    days: number;
};

const day = 86_400_000;

// The chart supplies ascending dates with observed duplicates already preferred.
export function scorePeriods(points: readonly Point[], tierOf: (point: Point) => SignalTier | null,
    recalculated: boolean, requireNewsVersion: boolean) {
    const periods: Period[] = [];
    let missing = 0;
    for (let index = points.length - 1; index >= 0; index--) {
        const point = points[index];
        const tier = tierOf(point);
        if (!tier) continue;
        const partial = recalculated && Boolean(point.recalculatedV220?.missing_inputs.length);
        const period = periods.at(-1);
        const next = period?.first;
        const distance = next ? (Date.parse(next.date) - Date.parse(point.date)) / day : 0;
        if (distance > 1) missing += distance - 1;
        if (period && next && !next.breakBefore && period.tier === tier && period.partial === partial
            && point.origin && point.origin === next.origin
            && (recalculated || (point.modelVersion?.trim() && point.modelVersion === next.modelVersion
                && (!requireNewsVersion || point.newsEligibilityVersion)
                && point.newsEligibilityVersion === next.newsEligibilityVersion))
            && distance === 1) {
            period.first = point;
            period.days++;
        } else {
            periods.push({ first: point, last: point, tier, partial, days: 1 });
        }
    }
    return { periods, missing };
}

type Horizon = { days: 7 | 30; observations?: readonly CalibrationObservation[] };

// Pick the first visible date before consulting any later price or outcome.
// Never move the anchor to a later day with a more complete return.
export function earlierRegimes(periods: readonly Period[], horizons: readonly Horizon[], model: string,
    requireNewsVersion: boolean, generatedAt: string) {
    const latest = periods[0];
    if (!latest || latest.last.origin !== 'observed' || latest.last.modelVersion !== model
        || (requireNewsVersion && latest.last.newsEligibilityVersion !== 1)) return null;
    // The payload has no trade timestamps. A later calibration could include closes
    // unavailable on the chart's last day, even for nominally mature horizons.
    const cutoff = Date.parse(generatedAt);
    if (!Number.isFinite(cutoff) || cutoff >= Date.parse(latest.last.date) + day) return null;
    const outcomes = horizons.map(({ days, observations }) => ({
        days, byDate: observations && new Map(observations.map(row => [row.date, row])),
    }));
    const matches = periods.slice(1).filter(({ first, tier }) => tier === latest.tier && first.origin
        && first.modelVersion === model && first.newsEligibilityVersion === latest.last.newsEligibilityVersion);
    const groups = (['observed', 'reconstructed'] as const).map(origin => {
        const rows = matches.filter(({ first }) => first.origin === origin).map(period => {
            const { first, tier } = period;
            const returns = outcomes.map(({ days, byDate }) => {
                const row = byDate?.get(first.date);
                return row && row.origin === origin && row.score === first.value && row.tier === tier
                    && Number.isFinite(row.forward_return_pct) && Date.parse(first.date) + days * day <= cutoff
                    ? row.forward_return_pct : null;
            });
            return { ...period, returns };
        });
        const samples = outcomes.map(({ days, byDate }, index) => ({
            days, count: byDate ? rows.filter(row => row.returns[index] !== null).length : null,
        }));
        return { origin, rows, samples };
    });
    return { latest, groups, excluded: periods.length - 1 - matches.length };
}

type History = MarketSignal['metadata']['score_history'];

function uniqueObservations(history: NonNullable<History>) {
    const observations = new Map<string, typeof history[number] | null>();
    for (const row of history) {
        if (row.origin === 'observed') observations.set(row.date, observations.has(row.date) ? null : row);
    }
    return observations;
}

// The chart has already collapsed duplicate dates. Check both original histories before comparing.
export function pairedScores(points: readonly Point[], current: History, other: History, market: Market,
    enableSocial: boolean, model: string) {
    if (!points.length || !current?.length || !other?.length) return [];
    const active = uniqueObservations(current);
    const peers = uniqueObservations(other);
    return points.flatMap(point => {
        const peer = peers.get(point.date);
        const row = active.get(point.date);
        if (!row || row.score !== point.value || row.model_version !== model
            || !peer || point.origin !== 'observed' || point.modelVersion !== model || peer.model_version !== model
            || (enableSocial && (market === 'MY' ? point.newsEligibilityVersion : peer.my_news_eligibility_version) !== 1)
            || ![point.value, peer.score].every(value => Number.isFinite(value) && value >= 0 && value <= 100)) return [];
        return [{ date: point.date, us: market === 'US' ? point.value : peer.score, my: market === 'MY' ? point.value : peer.score }];
    });
}
