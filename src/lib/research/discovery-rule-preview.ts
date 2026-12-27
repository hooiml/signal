import { matchDiscoveryFilters, type DiscoveryFilterState } from './discover-v9';
import { parseScreenRules, ranges, type ScreenRow } from './discovery-screen';

export function previewRuleChange(
    current: DiscoveryFilterState, draft: DiscoveryFilterState, rows: readonly ScreenRow[],
    savedSymbols: ReadonlySet<string>, generatedAt: string, retainedAt?: ReadonlyMap<string, string>,
) {
    const before = current.rules ?? {};
    const after = draft.rules ?? {};
    const changed = (Object.keys(ranges) as (keyof typeof ranges)[]).filter(key => before[key] !== after[key]);
    if (!changed.length || changed.length > 2 || current.sector !== draft.sector || current.hideSaved !== draft.hideSaved
        || current.lowRiskOnly !== draft.lowRiskOnly || before.stage !== after.stage
        || before.coverage !== after.coverage || before.valuation !== after.valuation) return null;

    function change(key: keyof typeof ranges) {
        return { key, before: before[key], after: after[key] };
    }
    // A valid pair can have an invalid intermediate range or a score without its weight.
    function alone(key: keyof typeof ranges) {
        const rules = { ...before };
        if (after[key] === undefined) delete rules[key];
        else rules[key] = after[key];
        const valid = parseScreenRules(rules);
        return valid && { ...current, rules: valid };
    }
    const [first, second] = changed;
    const pair = changed.length === 2 ? {
        first: { ...change(first), entered: [] as string[] },
        second: { ...change(second), entered: [] as string[] },
        both: [] as string[], either: [] as string[], unclear: [] as string[],
    } : null;
    const firstOnly = pair && alone(first);
    const secondOnly = pair && alone(second);
    const entered: string[] = [];
    const exited: string[] = [];
    const unknown: string[] = [];
    for (const row of rows) {
        // A retained estimate is display-only evidence for this comparison, on both sides.
        const reading = retainedAt?.has(row.symbol) ? { ...row, catalyst: null, nextEarnings: null } : row;
        const match = (filters: DiscoveryFilterState | null) =>
            filters ? matchDiscoveryFilters(reading, filters, savedSymbols, generatedAt) : 'unknown';
        const from = match(current);
        const to = match(draft);
        if (from === 'unknown' || to === 'unknown') unknown.push(row.symbol);
        else if (from === to) continue;
        else if (to === 'outside-filters') exited.push(row.symbol);
        else {
            entered.push(row.symbol);
            if (!pair) continue;
            const a = match(firstOnly);
            const b = match(secondOnly);
            if (a === 'unknown' || b === 'unknown') pair.unclear.push(row.symbol);
            else if (a === 'matches' && b === 'matches') pair.either.push(row.symbol);
            else if (a === 'matches') pair.first.entered.push(row.symbol);
            else if (b === 'matches') pair.second.entered.push(row.symbol);
            else pair.both.push(row.symbol);
        }
    }
    const totals = { entered, exited, unknown };
    return pair ? { ...totals, pair } : { ...totals, ...change(first) };
}
