import { marketEvidenceDay } from './market-evidence-coverage';
import type { SignalConfig } from './signal-config';
import type { MarketSignal } from './types/signal-v2';

type PulseSnapshot = {
    readonly snapshotDate: string;
    readonly savedAt?: string;
    readonly history?: readonly { readonly date: string }[];
};

export function getLivePulseSnapshot(signal: MarketSignal | null): PulseSnapshot | null {
    const persistence = signal?.metadata.snapshot_persistence;
    const snapshotDate = marketEvidenceDay(signal?.metadata.score_delta?.snapshot_date)
        ?? (persistence?.status === 'persisted' ? marketEvidenceDay(persistence.snapshot_date) : null);
    if (!snapshotDate) return null;

    const savedAt = persistence?.status === 'persisted' && persistence.snapshot_date === snapshotDate
        ? persistence.updated_at : undefined;
    const history = signal?.metadata.score_history;
    return {
        snapshotDate,
        savedAt: typeof savedAt === 'string' && savedAt.includes('T') && marketEvidenceDay(savedAt) ? savedAt : undefined,
        history,
    };
}

type DailyPoint = {
    date: string;
    value: number;
    modelVersion?: string | null;
    newsEligibilityVersion?: number;
    origin?: 'observed' | 'reconstructed';
};

/** Use the raw endpoints of the visible series, before chart smoothing. */
export function getLongerTermComparison(
    signal: MarketSignal, config: SignalConfig, points: readonly DailyPoint[], basis: 'recorded' | 'recalculated',
): { date: string; delta: number } | null {
    const first = points[0];
    const last = points.at(-1);
    if (!first || !last || first.date >= last.date || first.date === signal.metadata.score_delta?.previous_date
        || last.date !== getLivePulseSnapshot(signal)?.snapshotDate || last.origin !== 'observed'
        || !isScore(first.value) || !isScore(last.value) || !isScore(signal.composite_score)
        || signal.metadata.market !== config.market || signal.mode !== config.mode
        || signal.metadata.source_included !== config.enableSocial) return null;

    if (basis === 'recalculated') {
        if (config.market !== 'US' || config.mode !== 'standard' || config.enableSocial) return null;
    } else {
        if (!first.modelVersion?.trim() || first.modelVersion !== last.modelVersion
            || (signal.metadata.scoring_model_version !== undefined && last.modelVersion !== signal.metadata.scoring_model_version)
            || last.value !== signal.composite_score) return null;
        if (config.market === 'MY' && config.enableSocial && (!last.newsEligibilityVersion
            || last.newsEligibilityVersion !== first.newsEligibilityVersion
            || last.newsEligibilityVersion !== signal.metadata.my_news_eligibility_version)) return null;
    }
    return { date: first.date, delta: last.value - first.value };
}

/** Only a demonstrably older, otherwise valid snapshot warrants a cache bypass. */
export function isOlderPulse(signal: MarketSignal, config: SignalConfig, previous?: PulseSnapshot | null) {
    if (!previous) return false;
    const next = getLivePulseSnapshot(signal);
    if (!next) return false;
    const older = next.snapshotDate < previous.snapshotDate || (next.snapshotDate === previous.snapshotDate
        && !!next.savedAt && !!previous.savedAt && Date.parse(next.savedAt) < Date.parse(previous.savedAt));
    return older && isCompletePulse(signal, config, { snapshotDate: next.snapshotDate, history: previous.history });
}

/** Replacing an archived reading requires a complete score and history point of its own. */
export function isCompletePulse(signal: MarketSignal | null, config: SignalConfig, previous?: PulseSnapshot | null): boolean {
    if (!signal || signal.metadata.market !== config.market || signal.mode !== config.mode
        || (signal.metadata.source_included ?? config.enableSocial) !== config.enableSocial
        || !Number.isFinite(signal.composite_score)
        || !Object.values(signal.components).some(component => component.enabled && component.weight > 0)) return false;
    if (!previous) return true;

    const snapshot = getLivePulseSnapshot(signal);
    if (!snapshot || snapshot.snapshotDate < previous.snapshotDate) return false;
    if (snapshot.snapshotDate === previous.snapshotDate && previous.savedAt
        && (!snapshot.savedAt || Date.parse(snapshot.savedAt) < Date.parse(previous.savedAt))) return false;

    let current: NonNullable<MarketSignal['metadata']['score_history']>[number] | undefined;
    let hasEarlierPoint = false;
    for (const point of signal.metadata.score_history ?? []) {
        if (point.date > snapshot.snapshotDate) return false;
        if (point.date < snapshot.snapshotDate) hasEarlierPoint = true;
        if (point.date === snapshot.snapshotDate && (!current || point.origin === 'observed')) current = point;
    }
    return current !== undefined && current.origin !== 'reconstructed'
        && current.score === signal.composite_score && current.tier === signal.tier
        && (hasEarlierPoint || !previous.history?.some(point => point.date < previous.snapshotDate));
}

const isScore = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;

/** Both settings are evaluated by the scorer on the inputs of this one response. */
export function socialScoreExplanation(signal: MarketSignal, enabled: boolean): string | null {
    const toggle = signal.metadata.counterfactuals?.source_toggle;
    if (signal.metadata.market !== 'US' || signal.metadata.source_included !== enabled
        || toggle?.source !== 'social' || toggle.active !== enabled
        || toggle.current_score !== signal.composite_score) return null;

    const { with_source_score: included, without_source_score: excluded } = toggle;
    if (included === null && excluded === null && toggle.unavailable_reason && !signal.components.social) {
        return enabled
            ? 'No usable social reading. With social on, its weight uses the neutral fallback of 50/100.'
            : 'No usable social reading. Social is off for this score.';
    }
    if (!isScore(included) || !isScore(excluded) || toggle.unavailable_reason
        || (enabled ? included : excluded) !== signal.composite_score
        || Boolean(signal.components.social?.enabled && signal.components.social.weight > 0) !== enabled) return null;

    const withSocial = Math.round(included);
    const withoutSocial = Math.round(excluded);
    const reading = enabled ? 'This score includes the social reading.' : 'Social is available and excluded from the current score.';
    const equal = withSocial === withoutSocial ? ' Both settings give the same rounded score.' : '';
    return `Score with social ${withSocial}/100. Without social ${withoutSocial}/100. ${reading}${equal}`;
}
