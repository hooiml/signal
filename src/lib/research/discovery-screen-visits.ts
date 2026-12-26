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
export type Visits = { current: Visit; previous?: Visit; older?: Visit[] };
export const maxScreenVisits = 5;
const maxStoredLength = 80000;
const symbolPattern = /^[A-Z0-9.-]{1,15}$/;
const maxUniverse = 250;
const emptyWatchlist = new Set<string>();

export const starterScreens = [
    { name: 'Quality momentum', rules: { minQuality: 70, min3m: 0, min6m: 0 } },
    { name: 'Early uptrend', rules: { stage: 'emerging', coverage: 'full' } },
    { name: 'Upcoming earnings', rules: { earningsDays: 7 } },
] satisfies Pick<Preset, 'name' | 'rules'>[];

export function visitSequence({ current, previous, older }: Visits) {
    return previous ? [current, previous, ...(older ?? [])] : [current];
}

export function screenKey({ name, sector, lowRiskOnly, hideSaved, rules }: Preset) {
    const key = [name, sector, lowRiskOnly, hideSaved, Object.entries(rules ?? {}).sort()];
    // Older scans could record retained earnings dates before the refresh completed.
    if (rules?.earningsDays !== undefined) key.push('fresh-earnings-v1');
    return JSON.stringify(key);
}

export function screenVisit(
    data: DiscoveryResponse, rows: readonly QualityDiscoveryResult[], presets: readonly Preset[],
    retainedAt?: ReadonlyMap<string, string>,
): Visit | null {
    const coverage = data.scanCoverage;
    if (!coverage || !data.rankingVersion || data.rankingVersion.length > 100 || !Number.isFinite(Date.parse(data.generatedAt))
        || !coverage.universe.length || coverage.universe.length > maxUniverse || !coverage.universe.every(s => symbolPattern.test(s))
        || rows.length > 20 || new Set(rows.map(row => row.symbol)).size !== rows.length) return null;
    const checked = [...coverage.checkedSymbols];
    const universe = new Set(coverage.universe);
    if (universe.size !== coverage.universe.length || checked.length !== new Set(checked).size
        || !checked.every(symbol => universe.has(symbol)) || !rows.every(row => universe.has(row.symbol))) return null;
    // Earlier estimates remain visible in the scan but cannot establish a match on this visit.
    const evidence = retainedAt?.size ? rows.map(row => retainedAt.has(row.symbol)
        ? { ...row, catalyst: null, nextEarnings: null } : row) : rows;
    return {
        date: data.generatedAt,
        scope: JSON.stringify([data.rankingVersion, [...coverage.universe].sort()]),
        checked,
        partial: checked.length < coverage.universe.length,
        screens: presets.map(preset => ({
            key: screenKey(preset),
            // Store only public results. Apply today's watchlist to both observations at display time.
            readings: evidence.map(row => [row.symbol, matchDiscoveryFilters(row, preset, emptyWatchlist, data.generatedAt)]),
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
        && new Set(visit.checked).size === visit.checked.length
        && Array.isArray(visit.screens) && visit.screens.length <= 12 && visit.screens.every(screen =>
            typeof screen?.key === 'string' && Array.isArray(screen.readings) && screen.readings.length <= 20
            && screen.readings.every((pair: unknown) => Array.isArray(pair) && pair.length === 2
                && typeof pair[0] === 'string' && symbolPattern.test(pair[0])
                && ['matches', 'outside-filters', 'unknown'].includes(pair[1]))
            && new Set(screen.readings.map(([symbol]: Reading) => symbol)).size === screen.readings.length)
        && new Set(visit.screens.map(screen => screen.key)).size === visit.screens.length;
}

export function readVisits(raw: string | null): Visits | null {
    if (!raw || raw.length > maxStoredLength) return null;
    try {
        const data = JSON.parse(raw);
        if (!validVisit(data?.current) || (data.previous !== undefined && !validVisit(data.previous))
            || (data.older !== undefined && (!data.previous || !Array.isArray(data.older)
                || data.older.length > maxScreenVisits - 2 || !data.older.every(validVisit)))) return null;
        const visits = visitSequence(data);
        const [version, universe] = JSON.parse(data.current.scope);
        if (typeof version !== 'string' || !version || version.length > 100 || !Array.isArray(universe)
            || !universe.length || universe.length > maxUniverse || new Set(universe).size !== universe.length
            || !universe.every(symbol => typeof symbol === 'string' && symbolPattern.test(symbol))) return null;
        const symbols = new Set(universe);
        if (visits.every((visit, i) => visit.scope === data.current.scope
            && (!i || Date.parse(visit.date) < Date.parse(visits[i - 1].date))
            && visit.partial === (visit.checked.length < symbols.size)
            && visit.checked.every(symbol => symbols.has(symbol))
            && visit.screens.every(screen => screen.readings.every(([symbol]) => symbols.has(symbol))))) return data;
    } catch { /* A damaged comparison cache cannot establish a baseline. */ }
    return null;
}

export function nextVisits(stored: Visits | null, current: Visit): Visits | null {
    if (!stored) return { current };
    const diff = Date.parse(current.date) - Date.parse(stored.current.date);
    if (diff < 0) return null;
    if (current.scope !== stored.current.scope) return { current };
    // Prune deleted or edited screens, even when the scan timestamp has not changed.
    const keys = new Set(current.screens.map(screen => screen.key));
    const start = diff === 0 ? 1 : 0;
    const earlier = visitSequence(stored).slice(start, start + maxScreenVisits - 1)
        .map(visit => ({ ...visit, screens: visit.screens.filter(screen => keys.has(screen.key)) }));
    // Keep the v1 current/previous pair readable by older clients and respect its size limit.
    const [previous, ...older] = earlier;
    if (!previous) return { current };
    while (older.length && JSON.stringify({ current, previous, older }).length > maxStoredLength) older.pop();
    if (!older.length && JSON.stringify({ current, previous }).length > maxStoredLength) return { current };
    return older.length ? { current, previous, older } : { current, previous };
}

export function screenRuns(visits: Visits, preset: Preset, saved: ReadonlySet<string>) {
    const key = screenKey(preset);
    const runs = [];
    for (const visit of visitSequence(visits)) {
        const screen = visit.screens.find(item => item.key === key);
        if (!screen) break;
        const known = new Set<string>();
        const matches = [];
        let unverified = 0;
        for (const [symbol, status] of screen.readings) {
            if (preset.hideSaved && saved.has(symbol)) continue;
            if (status === 'unknown' || !visit.checked.includes(symbol)) {
                unverified++;
                continue;
            }
            known.add(symbol);
            if (status === 'matches') matches.push(symbol);
        }
        runs.push({ visit, known, matches, unverified });
    }
    return runs;
}

// Compare only the shared, verified population of one completed scan.
export function compareSavedScreens(current: Visit, left: Preset, right: Preset, saved: ReadonlySet<string>) {
    const [a] = screenRuns({ current }, left, saved);
    const [b] = screenRuns({ current }, right, saved);
    if (!a || !b) return null;
    const known = [...a.known].filter(symbol => b.known.has(symbol));
    return {
        comparable: known.length,
        both: known.filter(symbol => a.matches.includes(symbol) && b.matches.includes(symbol)),
        leftOnly: known.filter(symbol => a.matches.includes(symbol) && !b.matches.includes(symbol)),
        rightOnly: known.filter(symbol => b.matches.includes(symbol) && !a.matches.includes(symbol)),
    };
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
