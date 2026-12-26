import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load(file) {
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    new Function('exports', 'require', outputText)(exports, id => research(id.split('/').at(-1)));
    return exports;
}
const research = name => load('src/lib/research/' + name + '.ts');
const { customScreenScore, describeRules, matchRules, parseScreenRules } = research('discovery-screen');
const { defaultDiscoveryFilterState: defaults, filterDiscoveryRows } = research('discover-v9');
const { compareSavedScreens, compareScreen, nextVisits, readVisits, screenVisit } = research('discovery-screen-visits');
const { readScanFilters, writeScanFilters, scanReturn } = load('src/components/v9/discover-scan-navigation.ts');

const rules = { trendWeight: 25, minCustomScore: 65, minRevenueGrowth: 5.5, minGrossMargin: 30, minOperatingMargin: 0, maxShareChange: -1 };
assert.deepEqual(parseScreenRules(rules), rules);
assert.equal(describeRules(rules).length, 5);
for (const bad of [{ trendWeight: 0.1 }, { trendWeight: 101 }, { trendWeight: -1 }, { trendWeight: '25' },
    { minCustomScore: 0 }, { trendWeight: 0, minCustomScore: 101 }, { minRevenueGrowth: Infinity },
    { minGrossMargin: 101 }, { minOperatingMargin: null }, { maxShareChange: -101 }]) {
    assert.equal(parseScreenRules(bad), null);
}
const parameters = new URLSearchParams('fromScan=trending&scanMarket=US&scanRow=AAA');
writeScanFilters(parameters, 'trending', { ...defaults, rules });
assert.deepEqual(readScanFilters(parameters, 'early'), defaults);
const returned = scanReturn(parameters, 'US', 'AAA').discover;
assert.equal(returned.scanRow, 'AAA');
const fromIdea = new URLSearchParams(parameters);
fromIdea.set('view', 'research');
fromIdea.set('market', 'US');
fromIdea.set('ticker', 'AAA');
fromIdea.set('idea', 'quality');
const researchTabs = scanReturn(fromIdea, 'US', 'AAA', true);
assert.equal(researchTabs.research.idea, 'quality');
assert.ok(!('idea' in researchTabs.discover));
assert.equal(scanReturn(fromIdea, 'US', 'BBB', true), null);
assert.ok(!('idea' in scanReturn(fromIdea, 'US', 'AAA', false).research));
fromIdea.append('idea', 'emerging');
assert.ok(!('idea' in scanReturn(fromIdea, 'US', 'AAA', true).research));
assert.deepEqual(readScanFilters(new URLSearchParams(returned), 'trending'), { ...defaults, rules });
writeScanFilters(parameters, 'trending', defaults);
assert.equal(parameters.has('screen'), false);

function row(symbol, rank, growth, qualityScore = 60) {
    const checks = Object.entries({ shareChangePercent: -1, grossMarginPercent: 30, revenueGrowthPercent: growth, operatingMarginPercent: 0 })
        .map(([key, value]) => ({ key, value, missingReason: value === null ? 'Unavailable' : null }));
    return { symbol, rank, sector: 'Tech', risk: 'low', trendScore: 80, qualityScore, discoveryScore: 73, qualityCoverage: { checks } };
}
const rows = [row('AAA', 1, 5.5), row('BBB', 2, 3, 90), row('CCC', 3, 10, 40), row('DDD', 4, null), row('EEE', 5, 8)];
const [first] = rows;
assert.equal(customScreenScore(first, 25), 65);
assert.equal(customScreenScore({ trendScore: 1, qualityScore: 0 }, 50), 1);
assert.equal(customScreenScore({ trendScore: 80, qualityScore: null }, 100), 80);
assert.equal(customScreenScore({ qualityScore: 0 }, 0), 0);
assert.equal(customScreenScore({ trendScore: 80, qualityScore: null }, 99), null);
assert.equal(customScreenScore({ trendScore: NaN, qualityScore: 50 }, 50), null);
assert.equal(matchRules({ qualityScore: null }, { trendWeight: 0 }), 'unknown');
assert.equal(matchRules(first, rules), 'matches');
assert.equal(matchRules(first, { ...rules, minCustomScore: 66 }), 'outside-filters');
assert.equal(matchRules(first, { ...rules, minScore: 74 }), 'outside-filters');
for (const field of [{ minOperatingMargin: 1 }, { minGrossMargin: 31 }, { maxShareChange: -2 }, { minRevenueGrowth: 6 }]) {
    assert.equal(matchRules(first, field), 'outside-filters');
    assert.equal(matchRules({ symbol: 'LEGACY' }, field), 'unknown');
}
assert.equal(matchRules(rows[3], rules), 'unknown');
assert.equal(matchRules(rows[3], { ...rules, minGrossMargin: 31 }), 'outside-filters');
const none = new Set();
const matches = filterDiscoveryRows(rows, { ...defaults, rules }, none);
assert.deepEqual(matches.map(r => [r.symbol, r.rank, r.discoveryScore]), [['AAA', 1, 73], ['EEE', 5, 73]]);
assert.equal(matches[1], rows[4]);
assert.deepEqual(filterDiscoveryRows(rows, defaults, none), rows);

const quality = { ...defaults, name: 'Weighted', rules: { trendWeight: 25, minCustomScore: 65 } };
const revenue = { ...defaults, name: 'Revenue', rules: { minRevenueGrowth: 5.5 }, hideSaved: true };
const universe = rows.map(r => r.symbol);
const visit = (day, ranked, presets = [quality, revenue]) => screenVisit({
    generatedAt: '2026-12-0' + day + 'T00:00:00Z', rankingVersion: 'fixture',
    scanCoverage: { universe, checkedSymbols: universe.slice(0, -1) },
}, ranked, presets);
const current = visit(1, rows);
assert.deepEqual(compareSavedScreens(current, quality, revenue, none), {
    comparable: 3, both: ['AAA'], leftOnly: ['BBB'], rightOnly: ['CCC'],
});
assert.deepEqual(compareSavedScreens(current, quality, revenue, new Set(['AAA'])), {
    comparable: 2, both: [], leftOnly: ['BBB'], rightOnly: ['CCC'],
});
const next = visit(2, [row('AAA', 1, null), row('BBB', 2, 7), row('CCC', 3, 4), row('DDD', 4, 8)]);
const history = readVisits(JSON.stringify(nextVisits({ current }, next)));
assert.deepEqual(compareScreen(history, revenue, none), {
    entered: ['BBB'], exited: ['CCC'], missing: ['AAA', 'DDD', 'EEE'], ranking: [], partial: true, date: current.date,
});
const edited = { ...quality, rules: { ...quality.rules, trendWeight: 26 } };
assert.equal(compareSavedScreens(current, edited, revenue, none), null);
assert.equal(compareScreen(nextVisits(history, visit(3, rows, [edited, revenue])), edited, none), null);
console.log('V10.30 weighted screens, SEC filters, selection and comparable visits passed.');
