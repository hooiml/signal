import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const dependency = createRequire(import.meta.url);
const ts = dependency('typescript');
const React = dependency('react');
const { renderToStaticMarkup } = dependency('react-dom/server');

function compile(file, resolve, element) {
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        fileName: file,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
            jsx: ts.JsxEmit.React, jsxFactory: 'element', jsxFragmentFactory: 'Fragment' },
    });
    const exports = {};
    new Function('exports', 'require', 'element', 'Fragment', outputText)(exports, resolve, element, React.Fragment);
    return exports;
}

function research(id) {
    if (id.startsWith('../types/')) return compile('src/lib/research/' + id + '.ts', research);
    return compile('src/lib/research/' + id.split('/').at(-1) + '.ts', research);
}
const visits = research('discovery-screen-visits');

// Seed the two nullable states because server rendering skips effects and browser storage.
function render(filters, { mobile = false, v10 = true, saved = null, history = null, watchlistStatus = 'ready' } = {}) {
    const buttons = new Map();
    const initial = [saved, history];
    let next;
    function element(tag, props, ...children) {
        if (tag === 'button') buttons.set(props['aria-label'] ?? children[0]?.props?.children ?? children[0], props.onClick);
        return React.createElement(tag, props, ...children);
    }
    function resolve(id) {
        if (id === 'react') return { ...React, useState(value) { return React.useState(value === null ? initial.shift() : value); } };
        if (id === './v9-navigation') return { useV10: () => v10 };
        if (id.endsWith('.css')) return { default: {} };
        if (id === './DiscoveryScreenRules') return compile('src/components/v9/DiscoveryScreenRules.tsx', resolve, element);
        if (id === '@/components/shared/research-connected-data') return { retrievedAt: date => date };
        if (id.endsWith('discovery-screen-visits')) return visits;
        return research(id);
    }
    const { DiscoveryScanFilters } = compile('src/components/v9/DiscoveryScanFilters.tsx', resolve, element);
    const html = renderToStaticMarkup(React.createElement(DiscoveryScanFilters, {
        filters, setFilters: value => { next = value; }, label: 'Filter candidates', list: 'trending',
        sectors: ['Energy'], rows: [{ symbol: 'TEST', sector: 'Energy', risk: 'low' }],
        scan: { watchlistStatus, data: { generatedAt: history?.current?.date } }, savedSymbols: new Set(), mobileCount: mobile ? 0 : undefined,
    }));
    return { html, click(name) {
        assert.ok(buttons.has(name), `Missing button: ${name}`);
        next = undefined;
        buttons.get(name)();
        return next;
    } };
}

const quick = { sector: 'Energy', lowRiskOnly: true, hideSaved: true };
const filters = { ...quick, rules: { max3m: 0, minScore: 75, min3m: -5, earningsDays: 0 } };
const desktop = render(filters);
assert.match(desktop.html, /More filters \(3\)/);
assert.match(desktop.html, /1 ranked stock lacks required evidence/);
assert.doesNotMatch(desktop.html, /Remove (Energy|Hide saved stocks|No risk warnings)/);
assert.deepEqual(desktop.click('Remove 3M ≥ -5% and ≤ 0%'), { ...quick, rules: { minScore: 75, earningsDays: 0 } });
const reset = desktop.click('Reset all filters');
assert.deepEqual(reset, { sector: 'all', lowRiskOnly: false, hideSaved: false });
assert.doesNotMatch(render(reset).html, /Reset all filters|Active filters/);
const last = render({ ...quick, rules: { minScore: 75 } });
const noRules = last.click('Remove Score ≥ 75');
assert.deepEqual(noRules, { ...quick, rules: undefined });
assert.deepEqual(render(noRules).click('Reset all filters'), reset);
const ranges = render({ ...quick, rules: { min3m: 0, max6m: 4, min6m: 1.5 } });
assert.deepEqual(ranges.click('Remove 6M ≥ 1.5% and ≤ 4%'), { ...quick, rules: { min3m: 0 } });
const phone = render(filters, { mobile: true });
assert.match(phone.html, /Filters \(6\)/);
assert.deepEqual(phone.click('Remove 3M ≤ 0%'), { ...quick, rules: { minScore: 75, min3m: -5, earningsDays: 0 } });
assert.deepEqual(phone.click('Reset all filters'), reset);
assert.match(render(quick, { mobile: true }).html, /Filters \(2\)/);
assert.doesNotMatch(render(filters, { v10: false }).html, /Remove Score|Reset all filters/);

const blocked = render(filters, { saved: 'blocked' });
assert.match(blocked.html, /Device storage is unavailable/);
assert.doesNotMatch(blocked.html, /Save filters/);
for (const { name, rules } of visits.starterScreens) {
    assert.deepEqual(research('discovery-screen').parseScreenRules(rules), rules);
    assert.deepEqual(blocked.click(name), { ...quick, rules });
}
assert.doesNotMatch(render(filters, { saved: [], v10: false }).html, /Starter screens/);

const preset = { ...reset, name: 'Quality', rules: { minQuality: 70 }, hideSaved: true };
const legacy = { ...reset, name: 'All' };
const universe = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'];
function visit(day, scores, checkedSymbols = universe, presets = [preset, legacy]) {
    const rows = Object.entries(scores).map(([symbol, qualityScore]) => ({ symbol, qualityScore }));
    return visits.screenVisit({
        generatedAt: `2026-12-0${day}T04:00:00Z`, rankingVersion: 'fixture', scanCoverage: { universe, checkedSymbols },
    }, rows, presets);
}
const first = visit(1, { AAA: 69, BBB: 90, CCC: 88, DDD: 94, EEE: 77 });
const second = visit(2, { BBB: 30, AAA: 82 });
const third = visit(3, { BBB: 40, AAA: 95, CCC: null, EEE: 70 }, universe.slice(0, 4));
const old = { current: second, previous: first };
const history = visits.nextVisits(visits.readVisits(JSON.stringify(old)), third);
assert.deepEqual(visits.visitSequence(history), [third, second, first]);
assert.deepEqual(visits.nextVisits(history, third), history);
assert.equal(visits.nextVisits(history, second), null);
assert.equal(visits.readVisits(JSON.stringify({ ...old, older: [first] })), null);
assert.equal(visits.readVisits(JSON.stringify({ ...history, older: [{ ...first, scope: 'other' }] })), null);
assert.equal(visits.readVisits(JSON.stringify({ ...history, older: [{ ...first, partial: true }] })), null);
assert.equal(visit(4, {}, ['AAA', 'AAA']), null);
const runs = visits.screenRuns(history, preset, new Set(['BBB']));
assert.deepEqual(runs.map(run => run.matches), [['AAA'], ['AAA'], ['CCC', 'DDD', 'EEE']]);
assert.equal(runs[0].unverified, 2);
assert.deepEqual(visits.compareScreen({ current: third, previous: runs[2].visit }, preset, new Set()), {
    entered: ['AAA'], exited: ['BBB'], missing: ['CCC', 'EEE'], ranking: ['DDD'], date: first.date, partial: true,
});
assert.deepEqual(visits.screenRuns(history, legacy, new Set(['BBB']))[0].matches, ['BBB', 'AAA', 'CCC']);
assert.deepEqual(visits.readVisits(JSON.stringify(history)), history);
const panel = render(reset, { saved: [preset], history }).html;
assert.match(panel, /Compare Quality with an earlier scan/);
assert.match(panel, /Partial scan coverage/);
assert.match(panel, /2 unverified/);
assert.match(panel, /2 stocks checked and ranked/);
assert.match(panel, /No confirmed match changes/);
assert.match(render(reset, { saved: [preset], history, watchlistStatus: 'error' }).html, /Watchlist unavailable/);
assert.match(render(reset, { saved: [legacy], history: 'Visit history is unavailable.' }).html, /Visit history is unavailable/);

let retained = history;
for (let day = 4; day <= 7; day++) retained = visits.nextVisits(retained, visit(day, { AAA: 78 }));
assert.deepEqual(visits.visitSequence(retained).map(run => run.date.slice(8, 10)), ['07', '06', '05', '04', '03']);
const edited = { ...preset, rules: { minQuality: 75 } };
const revised = visits.nextVisits(retained, visit(7, { AAA: 78 }, universe, [edited, legacy]));
assert.equal(visits.screenRuns(revised, edited, new Set()).length, 1);
assert.equal(visits.screenRuns(revised, legacy, new Set()).length, 5);
assert.ok(visits.visitSequence(revised).every(run => run.screens.every(screen => screen.key !== visits.screenKey(preset))));
const changed = { ...third, date: '2026-12-08T00:00:00Z', scope: JSON.stringify(['new', universe]) };
assert.deepEqual(visits.nextVisits(revised, changed), { current: changed });

// The existing v1 cache has an 80,000-character limit. Large histories drop the oldest runs first.
const largeUniverse = Array.from({ length: 250 }, (_, i) => String(i).padStart(15, 'A'));
const manyPresets = Array.from({ length: 12 }, (_, i) => ({ ...preset, name: 'Quality ' + i }));
let large = null;
for (let day = 1; day <= 5; day++) {
    const current = visits.screenVisit({
        generatedAt: `2026-12-0${day}T00:00:00Z`, rankingVersion: 'fixture',
        scanCoverage: { universe: largeUniverse, checkedSymbols: largeUniverse },
    }, largeUniverse.slice(0, 20).map(symbol => ({ symbol, qualityScore: 50 })), manyPresets);
    large = visits.nextVisits(large, current);
    assert.deepEqual(visits.readVisits(JSON.stringify(large)), large);
}
assert.ok(visits.visitSequence(large).length < 5);
assert.equal(large.current.date, '2026-12-05T00:00:00Z');
assert.equal(large.previous.date, '2026-12-04T00:00:00Z');

// Retained dates can still appear in the overlay, but cannot establish a saved screen change.
const { scanEarnings, earlierEstimates, calendarEarnings, applyDiscoveryEarnings } = research('discovery-earnings');
const { EARNINGS_COVERAGE_PARTIAL_WARNING, DISCOVERY_EARNINGS_UNAVAILABLE_WARNING } = research('../types/research-discovery');
const upcoming = { ...reset, name: 'Soon', rules: { earningsDays: 7, minQuality: 70 } };
const estimate = (symbol, date) => ({
    symbol, qualityScore: symbol === 'CCC' ? 45 : 80,
    nextEarnings: { date, type: 'earnings', source: 'Nasdaq earnings calendar', timing: 'time-not-supplied' },
});
const baseScan = {
    generatedAt: '2026-12-01T03:00:00Z', rankingVersion: 'fixture', scanCoverage: { universe, checkedSymbols: universe },
    warnings: [], contenders: [], emergingCandidates: [],
    candidates: [estimate('AAA', '2026-12-13'), estimate('BBB', '2026-12-03'), estimate('CCC', '2026-12-02')],
};
function overlayVisit(state) {
    const { data } = applyDiscoveryEarnings(state);
    const visit = visits.screenVisit(data, data.candidates, [upcoming, preset], state.retainedAt);
    assert.equal(data.candidates[1].catalyst.date, state.dates.get('BBB').date, 'Keep the display overlay intact.');
    return visit;
}
const baseline = overlayVisit(scanEarnings(baseScan, '2026-12-01'));
// V10.9 saved both screens without recording whether the earnings dates were fresh.
function legacyKey({ name, sector, lowRiskOnly, hideSaved, rules }) {
    return JSON.stringify([name, sector, lowRiskOnly, hideSaved, Object.entries(rules ?? {}).sort()]);
}
const legacyScan = structuredClone(baseline);
legacyScan.screens[0].key = legacyKey(upcoming);
legacyScan.screens[1].key = legacyKey(preset);
const storedLegacy = visits.readVisits(JSON.stringify({ current: legacyScan }));
assert.ok(storedLegacy);
const today = { ...upcoming, rules: { earningsDays: 0 } };
assert.notEqual(visits.screenKey(today), legacyKey(today));
const retry = scanEarnings({
    ...baseScan, generatedAt: '2026-12-01T04:00:00Z', warnings: [DISCOVERY_EARNINGS_UNAVAILABLE_WARNING],
    candidates: [estimate('AAA', '2026-12-03'), estimate('BBB', '2026-12-13'), estimate('CCC', '2026-12-02')],
}, '2026-12-01');
const failed = overlayVisit({ ...retry, pending: false, retainedAt: earlierEstimates(retry) });
assert.deepEqual(failed.screens[0].readings, [['AAA', 'unknown'], ['BBB', 'unknown'], ['CCC', 'outside-filters']]);
assert.deepEqual(failed.screens[1].readings, baseline.screens[1].readings);
const comparison = current => visits.compareScreen({ current, previous: baseline }, upcoming, new Set());
assert.deepEqual(comparison(failed), {
    entered: [], exited: [], missing: ['BBB'], ranking: [], date: baseline.date, partial: false,
});
const partial = overlayVisit(calendarEarnings(retry, {
    generatedAt: '2026-12-01T04:05:00Z', rangeDays: 90, warnings: [EARNINGS_COVERAGE_PARTIAL_WARNING],
    events: [], macroEvents: [], discoveryEarnings: [{ symbol: 'AAA', market: 'US', type: 'earnings',
        source: 'Nasdaq earnings calendar', sourceDate: '2026-12-03', displayDate: '2026-12-03' }],
}));
assert.deepEqual(comparison(partial), { ...comparison(failed), entered: ['AAA'] });
const upgraded = visits.nextVisits(storedLegacy, partial);
assert.equal(visits.compareScreen(upgraded, upcoming, new Set()), null);
assert.equal(visits.screenRuns(upgraded, upcoming, new Set()).length, 1);
assert.equal(visits.screenRuns(upgraded, preset, new Set()).length, 2);
assert.deepEqual(partial.screens[0].readings, [['AAA', 'matches'], ['BBB', 'unknown'], ['CCC', 'outside-filters']]);
console.log('Discover active filters, starter screens and saved scan history passed.');
