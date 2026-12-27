import { matchDiscoveryFilters, type DiscoveryFilterState } from './discover-v9';
import { ranges, type ScreenRow } from './discovery-screen';

export function previewRuleChange(
    current: DiscoveryFilterState, draft: DiscoveryFilterState, rows: readonly ScreenRow[],
    savedSymbols: ReadonlySet<string>, generatedAt: string, retainedAt?: ReadonlyMap<string, string>,
) {
    const before = current.rules ?? {};
    const after = draft.rules ?? {};
    const changed = (Object.keys(ranges) as (keyof typeof ranges)[]).filter(key => before[key] !== after[key]);
    if (changed.length !== 1 || current.sector !== draft.sector || current.hideSaved !== draft.hideSaved
        || current.lowRiskOnly !== draft.lowRiskOnly || before.stage !== after.stage
        || before.coverage !== after.coverage || before.valuation !== after.valuation) return null;

    const [key] = changed;
    const entered: string[] = [];
    const exited: string[] = [];
    const unknown: string[] = [];
    for (const row of rows) {
        // A retained estimate is display-only evidence for this comparison, on both sides.
        const reading = retainedAt?.has(row.symbol) ? { ...row, catalyst: null, nextEarnings: null } : row;
        const from = matchDiscoveryFilters(reading, current, savedSymbols, generatedAt);
        const to = matchDiscoveryFilters(reading, draft, savedSymbols, generatedAt);
        if (from === 'unknown' || to === 'unknown') unknown.push(row.symbol);
        else if (from !== to) (to === 'matches' ? entered : exited).push(row.symbol);
    }
    return { key, before: before[key], after: after[key], entered, exited, unknown };
}
