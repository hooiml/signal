import { marketClockTime, parseMarketReportDate } from './market-observation-date';
import { parseStoredComponentReadings, type StoredComponentReading } from './signal-change';
import type { SignalConfig } from './signal-config';
import type { MarketReplayIndex, MarketReplaySnapshot } from './types/market-replay';
import type { SavedMarketPulse } from './v9-market-pulse';

/** Only the weight recorded with the observation can describe historical coverage. */
function archivedIndicators(config: SignalConfig, savedAt: string, readings: readonly StoredComponentReading[]) {
    const seen = new Set<string>();
    const valid = readings.filter((item): item is StoredComponentReading & { raw_value: number } => {
        if (seen.has(item.key) || !item.name.trim() || item.raw_value === null || !Number.isFinite(item.raw_value)
            || !(item.score >= 0 && item.score <= 100 && item.weight > 0 && item.weight <= 1)) return false;
        if (item.key === 'news' && (config.market !== 'MY' || !config.enableSocial)) return false;
        if (item.key === 'social' && (config.market !== 'US' || !config.enableSocial)) return false;
        seen.add(item.key);
        return true;
    });
    if (valid.reduce((total, item) => total + item.weight, 0) > 1.000001) return [];
    return valid.map(item => {
        const date = item.last_updated;
        const observed = item.timestamp_basis === 'observed' && date
            && (parseMarketReportDate(date, savedAt) || marketClockTime(date) <= Date.parse(savedAt));
        return {
            key: item.key, name: item.name, value: item.raw_value, unit: item.unit,
            score: item.score, weight: item.weight, observedAt: observed ? date : null,
        };
    });
}

export function savedIndicators(config: SignalConfig, savedAt: string, components: unknown) {
    if (!components || typeof components !== 'object' || Array.isArray(components)) return [];
    const readings = Object.entries(components).flatMap(([key, value]) =>
        parseStoredComponentReadings({ [key]: value }) ?? []);
    return archivedIndicators(config, savedAt, readings);
}

/** A client-side switch into Market may have no server-rendered archive. */
export function latestArchivedPulse(index: MarketReplayIndex, config: SignalConfig, now: number): SavedMarketPulse | null {
    if (index.market !== config.market || index.mode !== config.mode || index.enableSocial !== config.enableSocial) return null;
    const rows = index.summaries.filter(row => parseMarketReportDate(row.date)
        && Number.isInteger(row.score) && row.score >= 0 && row.score <= 100
        && (row.origin === 'reconstructed' || row.hasFullEvidence))
        .sort((a, b) => b.date.localeCompare(a.date));
    const latest = rows.find(row => row.origin === 'observed' && marketClockTime(row.updatedAt) >= Date.parse(row.date)
        && marketClockTime(row.updatedAt) <= now);
    if (!latest) return null;
    const history = rows.filter(row => row === latest || row.date < latest.date).slice(0, 90).reverse()
        .map(({ date, score, tier, origin, coverageNote }) => ({ date, score, tier, origin, coverageNote }));
    return { config, snapshotDate: latest.date, savedAt: latest.updatedAt, score: latest.score, tier: latest.tier, history };
}

export function replayIndicators(pulse: SavedMarketPulse, snapshot: MarketReplaySnapshot) {
    const { summary } = snapshot;
    if (!summary.hasFullEvidence || summary.origin !== 'observed' || summary.date !== pulse.snapshotDate
        || summary.score !== pulse.score || summary.tier !== pulse.tier
        || marketClockTime(summary.updatedAt) !== marketClockTime(pulse.savedAt)) return [];
    return archivedIndicators(pulse.config, pulse.savedAt, snapshot.components.flatMap(item =>
        item.score === null || item.weight === null ? [] : [{
            key: item.key, name: item.displayName, raw_value: item.rawValue, unit: item.unit,
            weight: item.weight, score: item.score, last_updated: item.lastUpdated, timestamp_basis: item.timestampBasis,
        }]));
}
