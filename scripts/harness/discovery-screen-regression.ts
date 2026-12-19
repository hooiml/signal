import assert from 'node:assert/strict';
import { defaultDiscoveryFilterState, discoveryRankChanges, filterDiscoveryRows, matchDiscoveryFilters } from '../../src/lib/research/discover-v9';
import { matchRules, parseScreenRules } from '../../src/lib/research/discovery-screen';
import { screenVisit, readVisits, nextVisits, compareScreen } from '../../src/lib/research/discovery-screen-visits';
import { candidateSummary } from '../../src/components/v9/discovery-evidence-text';
import type { DiscoveryResponse, QualityDiscoveryResult } from '../../src/lib/types/research-discovery';

export function checkDiscoveryScreens(row: (changes: Partial<QualityDiscoveryResult>) => QualityDiscoveryResult) {
    const start = '2026-12-01T23:59:00Z';
    const end = '2026-12-02T00:01:00Z';
    const rules = { minScore: 86, minQuality: 88, stage: 'confirmed', valuation: 'fair', min3m: 18, max6m: 28 } as const;
    assert.deepEqual(parseScreenRules(rules), rules);
    for (const invalid of [null, [], { minQuality: '87' }, { minScore: 101 }, { max3m: Infinity }, { min6m: 1, max6m: 0 },
        { coverage: 'missing' }, { stage: 'constructor' }, { valuation: 'unavailable' }, { earningsDays: 21 }, { other: true }]) {
        assert.equal(parseScreenRules(invalid), null);
    }
    assert.equal(matchRules(row({}), rules), 'matches');
    assert.equal(matchRules(row({}), { coverage: 'full' }), 'unknown');
    assert.equal(matchRules(row({ qualityScore: null }), { minQuality: 0 }), 'unknown');
    assert.equal(matchRules(row({ qualityScore: null }), { minQuality: 0, min3m: 25 }), 'outside-filters');
    assert.equal(matchDiscoveryFilters(row({ qualityScore: null }), {
        ...defaultDiscoveryFilterState, sector: 'Energy', rules: { minQuality: 0 },
    }, new Set()), 'outside-filters');
    assert.equal(matchRules(row({ momentum3MonthPercent: 0 }), { max3m: 0 }), 'unknown');
    assert.equal(matchRules(row({ momentum3MonthPercent: 0, momentum3MonthAvailable: true }), { max3m: 0 }), 'matches');
    assert.equal(matchRules(row({ momentum6MonthAvailable: false }), rules), 'unknown');
    assert.equal(matchRules(row({ momentum3MonthPercent: -5 }), { min3m: -10, max3m: -5 }), 'matches');
    assert.equal(matchRules(row({ qualityScore: 87 }), rules), 'outside-filters');
    assert.equal(matchRules(row({}), { earningsDays: 7 }, start), 'unknown');
    const catalyst = { date: '2026-12-02', type: 'earnings', source: 'Nasdaq earnings calendar',
        timing: 'time-not-supplied', fiscalQuarterEnding: null, epsForecast: null } as const;
    const dated = row({ catalyst });
    assert.equal(matchRules(dated, { earningsDays: 0 }, start), 'outside-filters');
    assert.equal(matchRules(dated, { earningsDays: 1 }, start), 'matches');
    assert.equal(matchRules(dated, { earningsDays: 0 }, end), 'matches');
    assert.equal(matchRules(row({ nextEarnings: { ...catalyst, date: '2027-01-20' } }), { earningsDays: 20 }, start), 'unknown');
    assert.equal(matchRules(dated, { earningsDays: 7 }, '2026-12-03'), 'unknown');
    assert.equal(matchRules(row({ catalyst: { ...catalyst, date: '2026-02-30' } }), { earningsDays: 20 }, '2026-02-25'), 'unknown');
    const gaps = candidateSummary(row({ momentum3MonthAvailable: false, qualityScore: null }));
    assert.doesNotMatch(gaps.standout, /18\.0%/);
    assert.match(gaps.investigate, /could not score/);
    assert.match(candidateSummary(row({ flags: ['Abnormal volume spike'], volumeSpikeRatio: 5 })).investigate, /5×/);
    const universe = ['MSFT', 'NVDA', 'CAT', 'AMD', 'IBM'];
    const scan = (generatedAt: string, checkedSymbols = universe): DiscoveryResponse => ({
        generatedAt, rankingVersion: '1', universeSize: universe.length, scannedCount: universe.length,
        scanCoverage: { universe, checkedSymbols }, warnings: [], candidates: [], contenders: [],
        emergingCandidates: [], performance: [], historySnapshotCount: 0,
    });
    const preset = { ...defaultDiscoveryFilterState, name: 'Test', rules: { minQuality: 80 }, hideSaved: true };
    const before = [row({ qualityScore: 79 }), row({ symbol: 'NVDA' }), row({ symbol: 'CAT' }),
        row({ symbol: 'AMD' }), row({ symbol: 'IBM' })];
    const after = [row({}), row({ symbol: 'NVDA', qualityScore: 79 }), row({ symbol: 'CAT', qualityScore: null }),
        row({ symbol: 'IBM', qualityScore: 55 })];
    assert.deepEqual(filterDiscoveryRows(after, preset, new Set()).map(r => r.symbol), ['MSFT']);
    assert.equal(discoveryRankChanges(null, 'candidates', [], preset, new Set()), null);
    const first = screenVisit(scan(start), before, [preset])!;
    const second = screenVisit(scan(end, universe.slice(0, 4)), after, [preset])!;
    const history = nextVisits({ current: first }, second)!;
    assert.deepEqual(compareScreen(history, preset, new Set()), {
        entered: ['MSFT'], exited: ['NVDA'], missing: ['CAT', 'IBM'], ranking: ['AMD'], partial: true, date: start,
    });
    assert.deepEqual(compareScreen(history, preset, new Set(['NVDA']))?.exited, []);
    const combined = { ...preset, rules: { minScore: 80, minQuality: 70 } };
    const prior = screenVisit(scan(start), [row({})], [combined])!;
    const incomplete = screenVisit(scan(end, universe.slice(1)), [row({ qualityScore: null, discoveryScore: 55 })], [combined])!;
    const gap = compareScreen({ current: incomplete, previous: prior }, combined, new Set());
    assert.deepEqual(gap?.exited, []);
    assert.deepEqual(gap?.missing, ['MSFT']);
    assert.equal(compareScreen({ current: first }, preset, new Set()), null);
    assert.equal(compareScreen(history, { ...preset, rules: { minScore: 80 } }, new Set()), null);
    assert.equal(screenVisit({ ...scan(start), scanCoverage: undefined }, before, [preset]), null);
    assert.equal(screenVisit({ ...scan(start), rankingVersion: undefined }, before, [preset]), null);
    assert.deepEqual(nextVisits(history, second), history);
    assert.equal(nextVisits(history, first), null);
    assert.equal(nextVisits({ current: first }, { ...second, scope: 'other' })?.previous, undefined);
    assert.deepEqual(readVisits(JSON.stringify(history)), history);
    assert.equal(readVisits('{'), null);
    assert.equal(readVisits(JSON.stringify({ current: second, previous: second })), null);
    assert.equal(readVisits(JSON.stringify({ current: { ...second, screens: [{ key: 'bad', readings: [['MSFT', 'yes']] }] } })), null);
}
