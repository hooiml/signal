import type { DiscoveryResponse, QualityDiscoveryResult } from '../types/research-discovery';
import { matchDiscoveryFilters, type DiscoveryFilterState } from './discover-v9';
import type { ScreenMatch } from './discovery-screen';

export type Preset = DiscoveryFilterState & { name: string };
type Reading = [string, ScreenMatch];
type Visit = {
    date: string;
    scope: string;
    checked: string[];
    partial: boolean;
    screens: { key: string; readings: Reading[] }[];
};
type Visits = { current: Visit; previous?: Visit };
const symbolPattern = /^[A-Z0-9.-]{1,15}$/;
const maxUniverse = 250;
const emptyWatchlist = new Set<string>();

export function screenKey({ name, sector, lowRiskOnly, hideSaved, rules }: Preset) {
    return JSON.stringify([name, sector, lowRiskOnly, hideSaved, Object.entries(rules ?? {}).sort()]);
}

export function screenVisit(data: DiscoveryResponse, rows: readonly QualityDiscoveryResult[], presets: readonly Preset[]): Visit | null {
    const coverage = data.scanCoverage;
    if (!coverage || !data.rankingVersion || data.rankingVersion.length > 100 || !Number.isFinite(Date.parse(data.generatedAt))
        || !coverage.universe.length || coverage.universe.length > maxUniverse || !coverage.universe.every(s => symbolPattern.test(s))
        || rows.length > 20 || new Set(rows.map(row => row.symbol)).size !== rows.length) return null;
    const checked = [...coverage.checkedSymbols];
    return {
        date: data.generatedAt,
        scope: JSON.stringify([data.rankingVersion, [...coverage.universe].sort()]),
        checked,
        partial: checked.length < coverage.universe.length,
        screens: presets.map(preset => ({
            key: screenKey(preset),
            // Store only public results. Apply today's watchlist to both observations at display time.
            readings: rows.map(row => [row.symbol, matchDiscoveryFilters(row, preset, emptyWatchlist, data.generatedAt)]),
        })),
    };
}

function validVisit(value: unknown): value is Visit {
    if (!value || typeof value !== 'object') return false;
    const visit = value as Visit;
    return typeof visit.date === 'string' && Number.isFinite(Date.parse(visit.date))
        && typeof visit.scope === 'string' && typeof visit.partial === 'boolean'
        && Array.isArray(visit.checked) && visit.checked.length <= maxUniverse
        && visit.checked.every(symbol => typeof symbol === 'string' && symbolPattern.test(symbol))
        && Array.isArray(visit.screens) && visit.screens.length <= 12 && visit.screens.every(screen =>
            typeof screen?.key === 'string' && Array.isArray(screen.readings) && screen.readings.length <= 20
            && screen.readings.every((pair: unknown) => Array.isArray(pair) && pair.length === 2
                && typeof pair[0] === 'string' && symbolPattern.test(pair[0])
                && ['matches', 'outside-filters', 'unknown'].includes(pair[1]))
            && new Set(screen.readings.map(([symbol]: Reading) => symbol)).size === screen.readings.length);
}

export function readVisits(raw: string | null): Visits | null {
    if (!raw || raw.length > 80000) return null;
    try {
        const data = JSON.parse(raw);
        if (validVisit(data?.current) && (data.previous === undefined || (validVisit(data.previous)
            && data.previous.scope === data.current.scope && Date.parse(data.previous.date) < Date.parse(data.current.date)))) return data;
    } catch { /* A damaged comparison cache cannot establish a baseline. */ }
    return null;
}

export function nextVisits(stored: Visits | null, current: Visit): Visits | null {
    if (!stored) return { current };
    const diff = Date.parse(current.date) - Date.parse(stored.current.date);
    if (diff < 0) return null;
    if (current.scope !== stored.current.scope) return { current };
    const previous = diff === 0 ? stored.previous : stored.current;
    if (!previous) return { current };
    // Prune deleted or edited screens, even when the scan timestamp has not changed.
    const keys = new Set(current.screens.map(screen => screen.key));
    return { current, previous: { ...previous, screens: previous.screens.filter(screen => keys.has(screen.key)) } };
}

export function compareScreen(visits: Visits, preset: Preset, saved: ReadonlySet<string>) {
    const { current, previous } = visits;
    const key = screenKey(preset);
    const before = previous?.screens.find(screen => screen.key === key);
    const after = current.screens.find(screen => screen.key === key);
    if (!previous || !before || !after) return null;
    const prior = new Map(before.readings);
    const latest = new Map(after.readings);
    const changes = { entered: [] as string[], exited: [] as string[], ranking: [] as string[], missing: [] as string[] };
    for (const symbol of new Set([...prior.keys(), ...latest.keys()])) {
        if (preset.hideSaved && saved.has(symbol)) continue;
        const a = prior.get(symbol);
        const b = latest.get(symbol);
        if (a !== 'matches' && b !== 'matches') continue;
        if (a === 'unknown' || b === 'unknown' || !previous.checked.includes(symbol) || !current.checked.includes(symbol)) {
            changes.missing.push(symbol);
        } else if (!a || !b) {
            changes.ranking.push(symbol);
        } else if (a !== b) {
            (b === 'matches' ? changes.entered : changes.exited).push(symbol);
        }
    }
    return { ...changes, date: previous.date, partial: previous.partial || current.partial };
}
