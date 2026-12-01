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

export function getLongerTermComparison(
    signal: MarketSignal,
    snapshotDay: string | null,
): { readonly date: string; readonly delta: number } | null {
    const prevDay = marketEvidenceDay(signal.metadata.score_delta?.previous_date);
    const history = signal.metadata.score_history;
    const currentScore = Number.isFinite(signal.composite_score) ? signal.composite_score : null;
    if (!history || history.length === 0 || currentScore === null) return null;

    const refMs = snapshotDay ? Date.parse(`${snapshotDay}T00:00:00Z`) : Date.now();
    const valid = history
        .map(entry => ({
            date: marketEvidenceDay(entry.date) ?? entry.date,
            ms: Date.parse(entry.date),
            score: entry.score,
        }))
        .filter(entry =>
            Number.isFinite(entry.ms)
            && Number.isFinite(entry.score)
            && (!snapshotDay || entry.date < snapshotDay)
            && (!prevDay || entry.date !== prevDay),
        )
        .sort((a, b) => a.ms - b.ms);

    if (valid.length === 0) return null;
    const ninetyTwoDaysMs = 92 * 86_400_000;
    const inQuarter = valid.filter(entry => refMs - entry.ms <= ninetyTwoDaysMs);
    const baseline = inQuarter[0] ?? valid[0];
    if (!baseline) return null;
    return {
        date: baseline.date,
        delta: currentScore - baseline.score,
    };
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
