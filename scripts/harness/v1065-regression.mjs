import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { load, rankFixture } from './v1065-fixture.mjs';

const { parseDiscoveryResponseV6: parse } = load('src/components/v6/research-discovery-response-v6.ts');
const { discoveryRankEvidence, defaultDiscoveryFilterState } = load('src/lib/research/discover-v9.ts');
const entries = (fixture, symbol = 'AAPL', list = 'candidates', filters = {}) =>
    discoveryRankEvidence(parse(fixture), list, symbol, { ...defaultDiscoveryFilterState, ...filters }, new Set());
const fixture = rankFixture(stored => {
    assert.deepEqual(stored[2].components, { trendScore: 96, qualityScore: 82, earlyTrendStage: 'confirmed' });
    assert.equal(stored.at(-1).recoveryCandidates[0].components, undefined);
});
const apple = entries(fixture, 'AAPL', 'candidates', { sector: 'Technology' });
const { evidence, currentRank } = apple[0].move;
assert.equal(apple[0].rank, 3);
assert.equal(currentRank, 1);
assert.deepEqual(evidence.score, { before: 91, after: 90, delta: -1 });
assert.equal(evidence.passed, 2, 'Published ranks include peers outside the sector filter');
assert.equal(entries(fixture, 'LLY')[0].move.evidence.passedBy, 1);
assert.equal(entries(fixture, 'CAT')[0].move, undefined);
assert.equal(entries(fixture, 'AAPL', 'candidates', { sector: 'Healthcare' })[0].move, undefined);
const early = entries(fixture, 'LLY', 'earlyCandidates')[0].move.evidence;
assert.deepEqual([early.before.earlyTrendStage, early.after.earlyTrendStage, early.passed], ['confirmed', 'emerging', 1]);

const mixed = rankFixture(stored => {
    stored[0].symbol = 'IBM';
    stored[4].symbol = 'MSFT';
});
const swapped = entries(mixed, 'CAT');
assert.equal(swapped[0].move, undefined, 'No attribution for a flat rank');
const gain = entries(mixed)[0].move.evidence;
assert.deepEqual([gain.passed, gain.leftAhead], [1, 1]);
const opposed = rankFixture((stored, data) => {
    data.candidates = [data.candidates[3], ...data.candidates.slice(0, 3)];
    Object.assign(data.candidates[0], { trendScore: 100, qualityScore: 100, discoveryScore: 100 });
});
const crossing = entries(opposed)[0].move.evidence;
assert.deepEqual([crossing.passed, crossing.passedBy], [2, 1]);
const flat = rankFixture(stored => {
    Object.assign(stored[2], { discoveryScore: 90, components: { trendScore: 91, qualityScore: 87 } });
});
assert.equal(entries(flat)[0].move.evidence.score.delta, 0);

for (const change of [{ rankingVersion: 'legacy' }, { market: 'MY' }, { universe: [...fixture.data.scanCoverage.universe].reverse() }]) {
    assert.deepEqual(entries(rankFixture(stored => Object.assign(stored.at(-1).scan.scope, change))), []);
}
const rankOnly = { currentRank: 1 };
for (const edit of [
    stored => { delete stored[2].components; },
    stored => { stored[2].components.qualityScore = null; },
    stored => { stored[2].components.trendScore = 101; },
    stored => { stored[2].components.trendScore = 40; },
    stored => { stored.at(-1).scannedSymbols = stored.at(-1).scannedSymbols.slice(0, -1); },
    stored => { stored.at(-1).scan.coveredSymbols = stored.at(-1).scan.coveredSymbols.slice(0, -1); },
    (_, data) => { data.candidates[0].qualityScore = null; },
]) assert.deepEqual(entries(rankFixture(edit))[0].move, rankOnly);
for (const edit of [
    data => { data.scanComparison = null; },
    data => { data.rankingVersion = 'new'; },
    data => { data.scanComparison.candidates[2].components.trendScore = -1; },
    data => { data.scanComparison.previousGeneratedAt = '2026-10-15T00:00:00.000Z'; },
    data => { data.scanComparison.previousScannedSymbols[6] = 'OTHER'; },
    data => { data.rankHistory[0].candidates[0].symbol = 'IBM'; },
    data => { data.rankHistory[0].checkedCandidates = []; },
]) {
    const changed = rankFixture();
    edit(changed.data);
    assert.deepEqual(entries(changed)[0].move, rankOnly);
}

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
const render = (symbol, value = true) => renderToStaticMarkup(createElement(V10Context.Provider, { value },
    createElement(view.DiscoveryRankHistory, { columns: [{ symbol, entries: entries(fixture, symbol) }] })));
assert.match(render('AAPL'), /Why the rank moved.*#3 → #1.*Trend \(65%\) 96 → 91 \(-3.25 pts\).*Quality \(35%\) 82 → 87 \(\+1.75 pts\).*Passed 2 stocks/);
assert.match(render('NVDA'), /#2 → #3.*Rank change only/);
assert.doesNotMatch(render('NVDA'), /Trend|Quality|moved ahead/);
assert.doesNotMatch(render('AAPL', false), /Why the rank moved/);
console.log('V10.65 scan components, coverage, peer crossings, rank-only fallback and history rendering passed.');
