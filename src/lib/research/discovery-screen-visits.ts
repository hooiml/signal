import type { DiscoveryResponse, QualityDiscoveryResult } from '../types/research-discovery';
import { matchDiscoveryFilters, type DiscoveryFilterState } from './discover-v9';
import {
    coverageLabels, customScreenScore, describeRules, earningsOffset, matchRules, ranges, stageLabels, valuationLabels,
    type ScreenMatch, type ScreenRules,
} from './discovery-screen';

export type Preset = DiscoveryFilterState & { name: string };
type Reading = [string, ScreenMatch];
type Rule = Exclude<keyof ScreenRules, 'trendWeight'>;
type Miss = [symbol: string, rule: Rule, value: number | string];
type Visit = {
    date: string;
    scope: string;
    checked: string[];
    partial: boolean;
    screens: { key: string; readings: Reading[]; misses?: Miss[]; inputGaps?: string[] }[];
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

function ruleValue(row: QualityDiscoveryResult, rules: ScreenRules, rule: Rule, date: string) {
    const checks = row.qualityCoverage?.checks;
    switch (rule) {
        case 'minScore': return row.discoveryScore;
        case 'minQuality': return row.qualityScore;
        case 'minCustomScore': return customScreenScore(row, rules.trendWeight!);
        case 'min3m': case 'max3m': return row.momentum3MonthPercent;
        case 'min6m': case 'max6m': return row.momentum6MonthPercent;
        case 'minRevenueGrowth': return checks?.find(c => c.key === 'revenueGrowthPercent')?.value;
        case 'minGrossMargin': return checks?.find(c => c.key === 'grossMarginPercent')?.value;
        case 'minOperatingMargin': return checks?.find(c => c.key === 'operatingMarginPercent')?.value;
        case 'maxShareChange': return checks?.find(c => c.key === 'shareChangePercent')?.value;
        case 'earningsDays': return earningsOffset(row.catalyst?.date, date);
        case 'stage': return row.earlyTrendStage;
        case 'valuation': return row.valuation.guardrail;
        case 'coverage': return matchRules(row, { coverage: 'full' }) === 'matches' ? 'full' : 'partial';
    }
}

// A failed screen can mask missing inputs. Removing just the failed threshold
// must give a verified match, including sector, risk and any custom weights.
function singleMiss(row: QualityDiscoveryResult, preset: Preset, date: string): Miss | null {
    const { rules } = preset;
    if (!rules) return null;
    for (const key of Object.keys(rules) as (keyof ScreenRules)[]) {
        if (key === 'trendWeight') continue;
        const remaining = { ...rules };
        delete remaining[key];
        if (matchDiscoveryFilters(row, { ...preset, rules: remaining }, emptyWatchlist, date) !== 'matches') continue;
        const value = ruleValue(row, rules, key, date);
        if (value != null && validValue(key, value)) return [row.symbol, key, value];
    }
    return null;
}

// An explicit failure takes precedence over 'unknown' in the combined result.
// Check inputs separately only when a failure could have hidden a gap.
function hasInputGap(row: QualityDiscoveryResult, preset: Preset, date: string) {
    if ((preset.lowRiskOnly && row.risk === undefined) || (preset.sector !== 'all' && row.sector === undefined)) return true;
    const { rules } = preset;
    if (!rules) return false;
    return (Object.keys(rules) as (keyof ScreenRules)[]).some(key => {
        const isolated = key === 'minCustomScore' ? { minCustomScore: rules.minCustomScore, trendWeight: rules.trendWeight }
            : { [key]: rules[key] };
        return matchRules(row, isolated, date) === 'unknown';
    });
}

function validValue(rule: keyof ScreenRules, value: number | string) {
    if (rule === 'stage') return typeof value === 'string' && Object.hasOwn(stageLabels, value);
    if (rule === 'valuation') return typeof value === 'string' && Object.hasOwn(valuationLabels, value);
    if (rule === 'coverage') return value === 'full' || value === 'partial';
    if (typeof rule !== 'string' || rule === 'trendWeight' || !Object.hasOwn(ranges, rule)
        || typeof value !== 'number' || !Number.isFinite(value)) return false;
    const [, min, max] = ranges[rule];
    return min !== 0 || (Number.isInteger(value) && value >= min && value <= max);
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
        screens: presets.map(preset => {
            // Store only public results. Apply today's watchlist to both observations at display time.
            const misses: Miss[] = [];
            const inputGaps: string[] = [];
            const readings = evidence.map((row): Reading => {
                const status = matchDiscoveryFilters(row, preset, emptyWatchlist, data.generatedAt);
                if (status === 'outside-filters' && checked.includes(row.symbol)) {
                    const miss = singleMiss(row, preset, data.generatedAt);
                    if (miss) misses.push(miss);
                    else if (hasInputGap(row, preset, data.generatedAt)) inputGaps.push(row.symbol);
                }
                return [row.symbol, status];
            });
            // An empty list distinguishes measured visits from older records without this check.
            return { key: screenKey(preset), readings, inputGaps, ...(misses.length && { misses }) };
        }),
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
            && new Set(screen.readings.map(([symbol]: Reading) => symbol)).size === screen.readings.length
            && (screen.misses === undefined || (Array.isArray(screen.misses) && screen.misses.length <= screen.readings.length
                && screen.misses.every((miss: Miss) => Array.isArray(miss) && miss.length === 3
                    && visit.checked.includes(miss[0]) && validValue(miss[1], miss[2])
                    && screen.readings.some(([ticker, status]: Reading) => ticker === miss[0] && status === 'outside-filters'))
                && new Set(screen.misses.map(([symbol]: Miss) => symbol)).size === screen.misses.length))
            && (screen.inputGaps === undefined || (Array.isArray(screen.inputGaps) && screen.inputGaps.length <= screen.readings.length
                && new Set(screen.inputGaps).size === screen.inputGaps.length
                && screen.inputGaps.every((symbol: string) => visit.checked.includes(symbol)
                    && !screen.misses?.some(([ticker]: Miss) => ticker === symbol)
                    && screen.readings.some(([ticker, status]: Reading) => ticker === symbol && status === 'outside-filters')))))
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
        const observations = new Map<string, ScreenMatch>();
        const matches = [];
        let unverified = 0;
        for (const [symbol, status] of screen.readings) {
            if (preset.hideSaved && saved.has(symbol)) continue;
            // A failed rule can mask an input gap. Older visits only prove complete
            // inputs for a miss when they recorded the single failed rule.
            const gap = status === 'outside-filters' && (screen.inputGaps?.includes(symbol)
                ?? !screen.misses?.some(([ticker]) => ticker === symbol));
            if (gap || status === 'unknown' || !visit.checked.includes(symbol)) {
                observations.set(symbol, 'unknown');
                unverified++;
                continue;
            }
            observations.set(symbol, status);
            known.add(symbol);
            if (status === 'matches') matches.push(symbol);
        }
        runs.push({ visit, known, matches, unverified, observations });
    }
    return runs;
}

export function screenConsistency(runs: ReturnType<typeof screenRuns>) {
    // Lead with current matches, but keep earlier and never-matched stocks selectable.
    const symbols = new Set(runs.flatMap(run => run.matches));
    for (const run of runs) for (const symbol of run.observations.keys()) symbols.add(symbol);
    return [...symbols].map(symbol => {
        const scans = runs.map(({ visit, observations }) => ({
            date: visit.date,
            status: observations.get(symbol) ?? 'unknown',
            checked: visit.checked.includes(symbol),
            ranked: observations.has(symbol),
        }));
        const matches = scans.filter(scan => scan.status === 'matches').length;
        const verified = scans.filter(scan => scan.status !== 'unknown').length;
        return { symbol, matches, verified, unknown: scans.length - verified, scans };
    });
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

function formatValue(rule: Rule, value: number | string) {
    if (rule === 'stage') return stageLabels[value as keyof typeof stageLabels];
    if (rule === 'valuation') return valuationLabels[value as keyof typeof valuationLabels];
    if (rule === 'coverage') return coverageLabels[value as keyof typeof coverageLabels];
    if (rule === 'earningsDays') return `${value} ${value === 1 ? 'day' : 'days'}`;
    return ['minQuality', 'minScore', 'minCustomScore'].includes(rule) ? String(value) : `${value}%`;
}

function failedRule(rule: Rule, before: Miss[2], target: ScreenRules[Rule]) {
    if (typeof target === 'string') return typeof before === 'string' && before !== target;
    if (typeof before !== 'number' || target === undefined) return false;
    return rule.startsWith('max') || rule === 'earningsDays' ? before > target : before < target;
}

function ruleLabel(rule: Rule, target: ScreenRules[Rule]) {
    return rule === 'minCustomScore' ? `Custom score ≥ ${target}` : describeRules({ [rule]: target })[0];
}

type ExitReason = { symbol: string; kind: 'rule' | 'ranking' | 'unknown'; text: string };

// A previous match stores no values. Report only failures measured on the loaded scan.
function explainExit(
    symbol: string, current: Visit, latest: Visit['screens'][number], partial: boolean,
    preset: Preset, row?: QualityDiscoveryResult,
): ExitReason {
    const unknown = (text: string): ExitReason => ({ symbol, kind: 'unknown', text });
    if (partial || !current.checked.includes(symbol)) return unknown('A partial scan cannot confirm an exit.');
    const status = latest.readings.find(([ticker]) => ticker === symbol)?.[1];
    if (!status && !row) {
        return { symbol, kind: 'ranking', text: 'Checked but no longer ranked on this list. The scan cannot show which filters it meets.' };
    }
    if (status === 'unknown' || latest.inputGaps?.includes(symbol)) {
        return unknown('The latest scan lacks a required reading.');
    }
    if (!row || !latest.inputGaps || status !== 'outside-filters' || hasInputGap(row, preset, current.date)
        || matchDiscoveryFilters(row, preset, emptyWatchlist, current.date) !== status) {
        return unknown('The loaded readings cannot verify the saved result.');
    }
    const misses = [];
    if (preset.sector !== 'all' && row.sector.trim() !== preset.sector) misses.push(`Sector is ${row.sector}. Required sector is ${preset.sector}.`);
    if (preset.lowRiskOnly && row.risk !== 'low') misses.push(`Risk is ${row.risk}. Low risk is required.`);
    const rules = preset.rules ?? {};
    for (const rule of Object.keys(rules) as (keyof ScreenRules)[]) {
        if (rule === 'trendWeight') continue;
        const value = ruleValue(row, rules, rule, current.date);
        if (value != null && validValue(rule, value) && failedRule(rule, value, rules[rule])) {
            misses.push(`${formatValue(rule, value)} now · ${ruleLabel(rule, rules[rule])}`);
        }
    }
    return misses.length ? { symbol, kind: 'rule', text: misses.join(' · ') }
        : unknown('No failed rule could be verified.');
}

export function compareScreenRules(
    visits: Visits, preset: Preset, saved: ReadonlySet<string>, rows: readonly QualityDiscoveryResult[],
) {
    const { previous, current } = visits;
    if (!previous || previous.scope !== current.scope || !(Date.parse(previous.date) < Date.parse(current.date))) return null;
    const changes = compareScreen(visits, preset, saved);
    if (!changes) return null;
    const { rules } = preset;
    const key = screenKey(preset);
    const prior = previous.screens.find(screen => screen.key === key)!;
    const latest = current.screens.find(screen => screen.key === key)!;
    const earlier = new Map(prior.readings);
    const exitReasons: ExitReason[] = [];
    for (const symbol of [...changes.exited, ...changes.ranking, ...changes.missing]) {
        if (earlier.get(symbol) !== 'matches' || !previous.checked.includes(symbol)) continue;
        const reason = explainExit(symbol, current, latest, changes.partial, preset, rows.find(row => row.symbol === symbol));
        exitReasons.push(reason);
        if (reason.kind === 'unknown' && !changes.missing.includes(symbol)) {
            changes.exited = changes.exited.filter(ticker => ticker !== symbol);
            changes.ranking = changes.ranking.filter(ticker => ticker !== symbol);
            changes.missing.push(symbol);
        }
    }
    const newlyRanked: string[] = [];
    const newCoverage: string[] = [];
    const changedInputs: string[] = [];
    const unknown: string[] = [];
    const cleared = [];
    for (const [symbol, status] of latest.readings) {
        if (status !== 'matches' || !current.checked.includes(symbol) || (preset.hideSaved && saved.has(symbol))) continue;
        const previousStatus = earlier.get(symbol);
        const checked = previous.checked.includes(symbol);
        if (checked && previousStatus === 'matches') continue;
        const row = rows.find(candidate => candidate.symbol === symbol);
        if (!prior.inputGaps || !latest.inputGaps || !row || matchDiscoveryFilters(row, preset, saved, current.date) !== 'matches') {
            unknown.push(symbol);
            continue;
        }
        if (!checked || previousStatus === 'unknown' || prior.inputGaps.includes(symbol)) {
            newCoverage.push(symbol);
            continue;
        }
        if (!previousStatus) {
            newlyRanked.push(symbol);
            continue;
        }
        // Only a measured near miss can identify one specific rule. The second reading is in the loaded scan.
        const miss = prior.misses?.find(([ticker]) => ticker === symbol);
        if (!miss) {
            changedInputs.push(symbol);
            continue;
        }
        const [, rule, before] = miss;
        if (!rules || !Object.hasOwn(rules, rule) || !failedRule(rule, before, rules[rule])) {
            unknown.push(symbol);
            continue;
        }
        const target = rules[rule];
        const after = ruleValue(row, rules, rule, current.date);
        if (after == null || !validValue(rule, after) || failedRule(rule, after, target)) {
            unknown.push(symbol);
            continue;
        }
        const label = ruleLabel(rule, target);
        cleared.push({ symbol, label, before: formatValue(rule, before), after: formatValue(rule, after) });
    }
    return { ...changes, cleared, newlyRanked, newCoverage, changedInputs, unknown, exitReasons };
}
