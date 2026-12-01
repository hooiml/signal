import { parseMarketReportDate } from './market-observation-date';
import { calculateDriverChanges, type DriverContribution } from './signal-change';
import type { SignalConfig } from './signal-config';
import type { MarketReplayComponent, MarketReplaySnapshot } from './types/market-replay';

type HistoryPoint = {
    date: string;
    value: number;
    origin?: 'observed' | 'reconstructed';
    modelVersion?: string | null;
    breakBefore?: boolean;
};

type DailyInflection = {
    previous: HistoryPoint;
    current: HistoryPoint;
    scoreDelta: number;
};

export type ScoreHistoryTurningPoint = {
    date: string;
    previousDate: string;
    scoreDelta: number;
    driverName: string;
    driverDelta: number;
};

const dayMs = 24 * 60 * 60 * 1_000;

/** Rank moves within the visible recorded series, skipping multi-day gaps and known model changes. */
export function getScoreHistoryInflections(points: readonly HistoryPoint[]): DailyInflection[] {
    const candidates: DailyInflection[] = [];
    for (let index = 1; index < points.length; index++) {
        const previous = points[index - 1];
        const current = points[index];
        const scoreDelta = current.value - previous.value;
        if (current.breakBefore || previous.origin !== 'observed' || current.origin !== 'observed'
            || (previous.modelVersion && current.modelVersion && previous.modelVersion !== current.modelVersion)
            || !parseMarketReportDate(previous.date) || !parseMarketReportDate(current.date)
            || Date.parse(current.date) - Date.parse(previous.date) !== dayMs
            || !Number.isFinite(scoreDelta) || scoreDelta === 0) continue;
        candidates.push({ previous, current, scoreDelta });
    }
    return candidates.sort((a, b) => Math.abs(b.scoreDelta) - Math.abs(a.scoreDelta)
        || b.current.date.localeCompare(a.current.date)).slice(0, 2);
}

export function matchesRecordedTurningPoint(snapshot: MarketReplaySnapshot | undefined, point: HistoryPoint): snapshot is MarketReplaySnapshot {
    return !!snapshot && snapshot.summary.date === point.date && snapshot.summary.score === point.value
        && snapshot.summary.origin === 'observed' && snapshot.summary.hasFullEvidence
        && (!point.modelVersion || snapshot.metadata.scoring_model_version === point.modelVersion);
}

function componentContribution(component: MarketReplayComponent): DriverContribution | null {
    const { key, displayName, rawValue, score, weight } = component;
    if (!key || !displayName || rawValue === null || !Number.isFinite(rawValue)
        || score === null || !Number.isFinite(score) || score < 0 || score > 100
        || weight === null || !Number.isFinite(weight) || weight < 0 || weight > 1) return null;
    return { key, name: displayName, contribution: score * weight };
}

export function scoreHistoryTurningPoint(
    inflection: DailyInflection,
    snapshots: Readonly<Record<string, MarketReplaySnapshot>>,
    config: SignalConfig,
): ScoreHistoryTurningPoint | null {
    const { previous, current, scoreDelta } = inflection;
    const before = snapshots[previous.date];
    const after = snapshots[current.date];
    if (!matchesRecordedTurningPoint(before, previous) || !matchesRecordedTurningPoint(after, current)) return null;

    const model = before.metadata.scoring_model_version;
    if (typeof model !== 'string' || !model.trim() || model !== after.metadata.scoring_model_version) return null;
    const newsVersion = before.metadata.my_news_eligibility_version;
    if (config.market === 'MY' && config.enableSocial && (typeof newsVersion !== 'number'
        || !Number.isInteger(newsVersion) || newsVersion < 1 || newsVersion !== after.metadata.my_news_eligibility_version)) return null;

    const previousByKey = new Map(before.components.map(component => [component.key, component]));
    const previousDrivers: DriverContribution[] = [];
    const currentDrivers: DriverContribution[] = [];
    for (const component of after.components) {
        const prior = previousByKey.get(component.key);
        if (!prior || prior.displayName !== component.displayName || (prior.unit ?? null) !== (component.unit ?? null)) continue;
        const previousDriver = componentContribution(prior);
        const currentDriver = componentContribution(component);
        if (previousDriver && currentDriver) {
            previousDrivers.push(previousDriver);
            currentDrivers.push(currentDriver);
        }
    }

    const driver = calculateDriverChanges(currentDrivers, previousDrivers).find(change =>
        Math.sign(change.delta) === Math.sign(scoreDelta) && Math.abs(change.delta) >= 0.005,
    );
    return driver ? { date: current.date, previousDate: previous.date, scoreDelta, driverName: driver.name, driverDelta: driver.delta } : null;
}
