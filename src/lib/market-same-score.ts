import { getIndicatorBaseWeights, INDICATOR_REGISTRY } from './indicator-registry';
import { MARKET_SCORE_MODEL_VERSION } from './market-calibration';
import { parseMarketReportDate } from './market-observation-date';
import { calculateDriverChanges } from './signal-change';
import type { SignalConfig } from './signal-config';
import type { MarketReplayComponent, MarketReplaySnapshot } from './types/market-replay';

type RecordedComponent = MarketReplayComponent & { rawValue: number; score: number; weight: number };

type SameScoreComparison = {
    gap: string | null;
    coverage: readonly string[];
    changes: readonly { key: string; name: string; before: number; after: number; delta: number }[];
};

const close = (a: number, b: number) => Math.abs(a - b) < 0.00001;
const percent = (weight: number) => new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 }).format(weight);
const validScore = (score: number) => Number.isFinite(score) && score >= 0 && score <= 100;
const sourceCoverage = (value: unknown) => value === 'strong' || value === 'moderate' || value === 'limited' ? value : null;

function isRecordedComponent(component: MarketReplayComponent): component is RecordedComponent {
    const { key, displayName, rawValue, score, weight } = component;
    return Object.hasOwn(INDICATOR_REGISTRY, key) && !!displayName.trim()
        && typeof rawValue === 'number' && Number.isFinite(rawValue)
        && typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100
        && typeof weight === 'number' && Number.isFinite(weight) && weight > 0 && weight <= 1;
}

function recordedEvidence(snapshot: MarketReplaySnapshot, config: SignalConfig) {
    const { components, metadata, summary } = snapshot;
    if (!components.length || !components.every(isRecordedComponent)) return null;
    const byKey = new Map(components.map(component => [component.key, component]));
    if (byKey.size !== components.length) return null;

    // The saved weight distribution is a separate record of which indicators scored.
    const recordedWeights = metadata.weight_distribution;
    if (recordedWeights !== undefined && (!recordedWeights || typeof recordedWeights !== 'object' || Array.isArray(recordedWeights)
        || Object.entries(recordedWeights).length !== byKey.size
        || Object.entries(recordedWeights).some(([key, weight]) => typeof weight !== 'number'
            || !close(weight, byKey.get(key)?.weight ?? NaN)))) return null;

    // Check the current model's configuration without projecting its weights onto older archives.
    if (metadata.scoring_model_version === MARKET_SCORE_MODEL_VERSION) {
        const configured = getIndicatorBaseWeights(config.market, {
            enableSocial: config.enableSocial,
            vixValue: byKey.get('vix')?.rawValue,
        });
        if (components.some(({ key, weight }) => !close(weight, configured[key]))) return null;
    }

    const weight = components.reduce((sum, component) => sum + component.weight, 0);
    if (weight > 1 && !close(weight, 1)) return null;
    const points = components.reduce((sum, item) => sum + item.score * item.weight, 0);
    const rawScore = points + Math.max(0, 1 - weight) * 50;
    // Replay order can differ from the scorer's sum order at a half-point boundary.
    if (Math.abs(rawScore - Math.round(summary.score)) > 0.5 + 1e-10) return null;
    return { components, byKey, weight };
}

/** The replay index and requests supply the common market, mode and source scope. */
export function compareSameScoreDates(earlier: MarketReplaySnapshot, later: MarketReplaySnapshot, config: SignalConfig): SameScoreComparison {
    const unavailable = (gap: string, coverage: readonly string[] = []): SameScoreComparison => ({ gap, coverage, changes: [] });
    const first = earlier.summary;
    const second = later.summary;
    if (!parseMarketReportDate(first.date) || !parseMarketReportDate(second.date) || first.date >= second.date
        || !validScore(first.score) || !validScore(second.score) || Math.round(first.score) !== Math.round(second.score)) {
        return unavailable('Choose two distinct archived dates with the same rounded score.');
    }
    if ([first, second].some(summary => summary.origin !== 'observed' || !summary.hasFullEvidence)) {
        return unavailable('Recorded indicator evidence is unavailable for at least one of these dates.');
    }

    const firstModel = earlier.metadata.scoring_model_version;
    const secondModel = later.metadata.scoring_model_version;
    const firstNewsPolicy = earlier.metadata.my_news_eligibility_version;
    const secondNewsPolicy = later.metadata.my_news_eligibility_version;
    const usesNews = config.market === 'MY' && config.enableSocial;
    const knownVersion = (version: unknown) => typeof version === 'string' && !!version.trim();
    const knownPolicy = (version: unknown) => typeof version === 'number' && Number.isSafeInteger(version) && version > 0;
    if (!knownVersion(firstModel) || !knownVersion(secondModel)
        || (usesNews && (!knownPolicy(firstNewsPolicy) || !knownPolicy(secondNewsPolicy)))) {
        return unavailable('The archived scoring model or evidence-policy version is unavailable for at least one date.');
    }
    if (firstModel !== secondModel || (usesNews && firstNewsPolicy !== secondNewsPolicy)) {
        return unavailable('The scoring configuration changed between these dates.');
    }

    const before = recordedEvidence(earlier, config);
    const after = recordedEvidence(later, config);
    if (!before || !after) {
        const missing = [!before && first.date, !after && second.date].filter(Boolean).join(' and ');
        return unavailable(`The recorded indicator breakdown for ${missing} is incomplete or cannot be reconciled with the archived score.`);
    }

    const coverage = [close(before.weight, after.weight)
        ? `Recorded indicators covered ${percent(before.weight)} of scoring weight on both dates.`
        : `Recorded indicators covered ${percent(before.weight)} of scoring weight on ${first.date} and ${percent(after.weight)} on ${second.date}.`];
    const earlierCoverage = sourceCoverage(earlier.signalQuality.source_coverage);
    const laterCoverage = sourceCoverage(later.signalQuality.source_coverage);
    if (earlierCoverage && laterCoverage && earlierCoverage !== laterCoverage) {
        coverage.push(`Recorded source coverage changed from ${earlierCoverage} to ${laterCoverage}.`);
    }
    const gained = after.components.filter(component => !before.byKey.has(component.key)).map(component => component.displayName);
    const lost = before.components.filter(component => !after.byKey.has(component.key)).map(component => component.displayName);
    if (gained.length) coverage.push(`Added to recorded coverage on ${second.date} · ${gained.join(', ')}.`);
    if (lost.length) coverage.push(`Missing from recorded coverage on ${second.date} · ${lost.join(', ')}.`);
    if (!close(before.weight, 1) || !close(after.weight, 1) || gained.length || lost.length) {
        return unavailable('Archived indicator coverage differs or is incomplete. Attribution requires comparable recorded components on both dates.', coverage);
    }
    if (after.components.some(component => {
        const prior = before.byKey.get(component.key);
        return prior?.displayName !== component.displayName || (prior?.unit ?? null) !== (component.unit ?? null);
    })) {
        return unavailable('At least one archived indicator has a different name or unit between the two dates.', coverage);
    }
    if (after.components.some(({ key, weight }) => !close(weight, before.byKey.get(key)?.weight ?? NaN))) {
        coverage.push('The recorded indicator weights changed between these dates.');
    }

    const drivers = (components: readonly RecordedComponent[]) => components.map(({ key, displayName, weight, score }) =>
        ({ key, name: displayName, contribution: score * weight }));
    const changes = calculateDriverChanges(drivers(after.components), drivers(before.components))
        .filter(change => Math.abs(change.delta) >= 0.005)
        .map(({ key, name, previous_contribution, current_contribution, delta }) =>
            ({ key, name, before: previous_contribution, after: current_contribution, delta }));
    return { gap: null, coverage, changes };
}
