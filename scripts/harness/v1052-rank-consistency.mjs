import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { discoveryFixture } from './discover-rankings-fixture.mjs';

const { load } = isolatedSnapshot();
const { encodeDiscoverySnapshot, parseDiscoverySnapshot, selectDiscoveryRankHistory } = load('src/lib/research/discovery-history.ts');
const { defaultDiscoveryFilterState, discoveryCandidateRankHistory } = load('src/lib/research/discover-v9.ts');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { rankConsistency } = load('src/components/v9/discovery-rank-consistency.ts');
const [a, b] = discoveryFixture.data.candidates;
const universe = [a.symbol, b.symbol];
const scope = { market: 'US', rankingVersion: 'fixture', universe };
const scan = { scope, coveredSymbols: universe, filterEvidence: [a, b] };
const time = hours => new Date(Date.parse(discoveryFixture.data.generatedAt) - hours * 3600000).toISOString();
const snapshot = (hours, rows, changes = {}) => parseDiscoverySnapshot(time(hours),
    encodeDiscoverySnapshot(rows, [b], universe, { ...scan, ...changes }));
const archive = [
    snapshot(7, [a]), snapshot(5, [a]), snapshot(4, [a]), snapshot(6, [a]), snapshot(3, []),
    snapshot(2, [a], { coveredSymbols: [a.symbol] }), snapshot(2, []), snapshot(0, []), snapshot(-1, []),
    ...[{ market: 'MY' }, { rankingVersion: 'older' }, { universe: [...universe].reverse() }, { universe: [a.symbol] }]
        .map(change => snapshot(1, [], { scope: { ...scope, ...change } })),
    parseDiscoverySnapshot(time(1), encodeDiscoverySnapshot([a], [], universe)),
];
const selected = selectDiscoveryRankHistory(time(0), scan, archive);
assert.deepEqual(selected.map(row => row.generatedAt), [2, 3, 4, 5, 6].map(time));
const history = parseDiscoveryResponseV6({ success: true, data: { ...discoveryFixture.data,
    rankHistory: [{ generatedAt: 'invalid' }, { generatedAt: time(-1) }, ...selected.toReversed(), selected[0]],
} }).rankHistory;
assert.deepEqual(history, selected);
const readings = (symbol, list = 'candidates', filters = defaultDiscoveryFilterState, scans = history) =>
    discoveryCandidateRankHistory(scans, list, symbol, filters, new Set());
const apple = readings(a.symbol);
const lilly = readings(b.symbol);
assert.deepEqual(rankConsistency(apple),
    { scans: 5, appearances: 4, longest: 2, unranked: 1, unknown: 0, outside: 0, entered: false });
assert.deepEqual(rankConsistency(lilly),
    { scans: 5, appearances: 1, longest: 1, unranked: 3, unknown: 1, outside: 0, entered: false });
assert.equal(rankConsistency(readings(b.symbol, 'earlyCandidates')).longest, 5);
assert.equal(rankConsistency(apple.slice(0, 1)).scans, 2);
assert.equal(rankConsistency(apple.slice(1)).longest, 3, 'An older run can exceed the current run');
assert.equal(rankConsistency(apple.slice(1)).entered, true);
const damaged = readings(a.symbol, 'candidates', undefined, [{ ...history[0], candidates: null }, ...history.slice(2)]);
assert.deepEqual(rankConsistency(damaged),
    { scans: 5, appearances: 4, longest: 3, unranked: 0, unknown: 1, outside: 0, entered: false });
const outside = readings(a.symbol, 'candidates', { ...defaultDiscoveryFilterState, lowRiskOnly: true },
    [{ ...history[0], candidates: [{ ...history[0].candidates[0], risk: 'high' }] }, ...history.slice(2)]);
assert.deepEqual(rankConsistency(outside),
    { scans: 5, appearances: 4, longest: 3, unranked: 0, unknown: 0, outside: 1, entered: false });

// Render the shared component under the actual workspace context, without a browser.
const fileName = 'src/components/v9/DiscoveryRankHistory.tsx';
const compiled = ts.transpileModule(readFileSync(fileName, 'utf8'), { fileName, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
} });
const view = {};
new Function('require', 'exports', compiled.outputText)(id => {
    if (id === 'react/jsx-runtime') return jsx;
    if (id.endsWith('.css')) return { default: {} };
    return load(id.replace(/^@\//, 'src/').replace(/^\.\//, 'src/components/v9/') + '.ts');
}, view);
const { V10Context } = load('src/components/v9/v9-navigation.ts');
const render = (entries, value = true) => renderToStaticMarkup(createElement(V10Context.Provider, { value },
    createElement(view.DiscoveryRankHistory, { columns: [{ symbol: a.symbol, entries }] })));
assert.match(render(apple), /Ranked in 4 of 5 scans.*Longest run 2/);
assert.equal(render(apple).match(/data-rank-status=/g).length, 5);
assert.match(render(apple.slice(1)), /Re-entered since the previous scan/);
assert.match(render(apple.slice(1, 2)), /New entrant since the previous scan/);
assert.doesNotMatch(render(damaged), /New entrant|Re-entered/);
assert.match(render(outside), /1 outside filters/);
assert.match(render([]), /No comparable earlier scans/);
assert.doesNotMatch(render([]), /data-rank-consistency/);
assert.doesNotMatch(render(apple, false), /data-rank-consistency|Longest run/);
console.log('V10.52 rank consistency, coverage, entry and V9 fallback passed.');
