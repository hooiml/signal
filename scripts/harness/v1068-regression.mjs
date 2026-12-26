import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { pullbackFixture } from './v1054-fixture.mjs';
import { laterPullbackFixture } from './v1068-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6: parse } = load('src/components/v6/research-discovery-response-v6.ts');
const { qualityPullbacks } = load('src/lib/research/discovery-pullbacks.ts');
const history = load('src/components/v9/use-pullback-history.ts');
const store = new Map();
const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key) };
const scan = parse(pullbackFixture());
const later = parse(laterPullbackFixture());
const recordPullbacks = (store, matches, data, today = later.generatedAt) => history.recordPullbacks(store, matches, data, today);
const pullbackOutcomes = (samples, data, today = later.generatedAt) => history.pullbackOutcomes(samples, data, today);
const original = structuredClone([scan, later]);
const matches = qualityPullbacks(scan.candidates, scan).matches;
const saved = recordPullbacks(storage, matches, scan);
assert.equal(saved.length, 1);
assert.equal(saved[0].symbol, 'AAPL');
assert.equal(saved[0].date, '2026-11-25');
assert.deepEqual(recordPullbacks(storage, matches, scan), saved);
assert.deepEqual(pullbackOutcomes(saved, scan), []);
assert.deepEqual(qualityPullbacks([later.candidates[0]], later), { matches: [], financialGaps: 0, priceGaps: 0 });
assert.deepEqual(recordPullbacks(storage, [], later), saved);
const [result] = pullbackOutcomes(saved, later);
assert.equal(result.price, 102);
assert.equal(result.change.toFixed(1), '7.4');
assert.equal(result.risk, 'increased · moderate → high');
assert.equal(result.margin, 'weakened · 24.0% (2025-12-31) → 17.0% (2026-12-31)');
assert.deepEqual([scan, later], original);

function outcome(edit) {
    const payload = laterPullbackFixture();
    const row = payload.data.candidates[0];
    edit(row, payload.data, row.qualityCoverage.checks.find(item => item.key === 'operatingMarginPercent'));
    return pullbackOutcomes(saved, parse(payload))[0];
}
for (const [reason, edit] of Object.entries({
    'missing alignment': (_, data) => delete data.dailyChanges.alignedSymbols,
    'other listing': (_, data) => data.dailyChanges.alignedSymbols = ['MSFT'],
    'wrong Eastern date': row => row.priceObservedAt = '2027-02-12T01:00:00Z',
    'future price': row => row.priceObservedAt = '2027-02-12T23:00:00Z',
    'zero price': row => row.price = 0,
    'unchecked listing': (_, data) => data.scanCoverage.checkedSymbols = ['LLY'],
    'no share proof': row => delete row.valuation.secShare,
    'unknown split history': row => row.valuation.gap = 'split-coverage-unavailable',
    'coverage starts after pullback': row => Object.assign(row.valuation.secShare,
        { reportingDate: '2026-12-31', filedDate: '2027-01-29' }),
})) {
    const current = outcome(edit);
    assert.equal(current.price, null, reason);
    assert.equal(current.change, null, reason);
    assert.equal(current.margin, result.margin, reason);
}
const split = pullbackOutcomes(saved, parse(laterPullbackFixture(true)))[0];
assert.equal(split.priceGap, 'Split detected');
assert.equal(split.change, null);
assert.equal(split.risk, result.risk);
assert.equal(split.margin, result.margin);
assert.equal(outcome(row => row.riskMissingChecks = ['volumeSpikeRatio']).risk, null);
assert.equal(outcome(row => delete row.riskMissingChecks).risk, null);
assert.equal(outcome(row => row.risk = 'low').risk, 'decreased · moderate → low');
assert.equal(outcome(row => delete row.qualityCoverage).margin, null);
assert.equal(outcome((_, __, check) => check.reportingPeriods = ['2027-12-31']).margin, null);
assert.equal(outcome((_, __, check) => check.reportingPeriods = ['2026-06-30']).margin, null);
assert.match(outcome((_, __, check) => check.reportingPeriods = ['2025-12-31']).margin, /Same period/);
assert.match(outcome((_, __, check) => Object.assign(check, { reportingPeriods: ['2025-12-31'], value: 24 })).margin, /No newer/);
assert.equal(outcome((_, data) => data.rankingVersion = '5'), undefined);
assert.equal(outcome((_, data) => delete data.rankTimeline).price, 102);
assert.equal(outcome((_, data) => data.recoveryCandidates = data.candidates.splice(0, 1)).price, 102);
assert.equal(outcome((_, data) => data.candidates.shift()).priceGap, 'Outside the loaded lists');
assert.equal(outcome((_, data) => delete data.dailyChanges), undefined);
const multiple = pullbackFixture();
multiple.data.candidates[1].price = 94;
const group = parse(multiple);
const two = recordPullbacks(storage, qualityPullbacks(group.candidates, group).matches, group);
assert.deepEqual(pullbackOutcomes(two, later).map(item => [item.sample.symbol, item.price]), [['AAPL', 102], ['LLY', null]]);

const { outputText, diagnostics } = ts.transpileModule(readFileSync('src/components/v9/V10QualityPullbacks.tsx', 'utf8'), {
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
assert.deepEqual(diagnostics, []);
const dependencies = {
    'react/jsx-runtime': jsx, react: { useState: () => [true, () => {}] },
    './discovery-evidence-text': load('src/components/v9/discovery-evidence-text.ts'),
    './v10-quality-pullbacks.module.css': { default: {} },
    '@/components/v9/use-pullback-history': { usePullbackHistory: (rows, data) =>
        ({ ...qualityPullbacks(rows, data), outcomes: pullbackOutcomes(saved, data) }) },
};
const component = {};
new Function('require', 'exports', outputText)(id => dependencies[id] ?? load('src/' + id.slice(2) + '.ts'), component);
const render = (data, rows = data.candidates.slice(1)) => renderToStaticMarkup(jsx.jsx(component.V10QualityPullbacks,
    { group: 'Leaders', rows, data }));
const html = render(later);
for (const text of ['After the pullback', 'AAPL · 2026-11-25 → 2027-02-12', 'Recovered to the sampled high',
    '+7.4%', 'Trading risk · increased', 'Operating margin · weakened']) assert.ok(html.includes(text), text);
for (const [price, label] of [[97, 'Partial rebound'], [95, 'Unchanged'], [90, 'Fell further']]) {
    const modified = structuredClone(later);
    modified.candidates[0].price = price;
    assert.ok(render(modified).includes(label));
}
const splitHtml = render(parse(laterPullbackFixture(true)));
assert.match(splitHtml, /Price · Split detected/);
assert.doesNotMatch(splitHtml, /Fell further|\$51\.00/);
const empty = { ...later, candidates: [], contenders: [], emergingCandidates: [], recoveryCandidates: [] };
const emptyHtml = render(empty, []);
assert.match(emptyHtml, /Past matches.*Price · Outside the loaded lists/);
assert.doesNotMatch(emptyHtml, /0\/0 measured|Preview pullback/);
assert.equal(render(scan, []), '');
const [key] = store.keys();
for (const raw of ['{', 'null', '[null]', JSON.stringify([{ ...saved[0], date: '2026-11-31' }])]) {
    store.set(key, raw);
    assert.deepEqual(recordPullbacks(storage, [], scan), []);
}
const crowded = Array.from({ length: 14 }, (_, i) => ({ ...matches[0], row: { ...matches[0].row, symbol: 'T' + i } }));
assert.equal(recordPullbacks(storage, crowded, scan).length, 10);
const lastDay = '2027-03-25T23:59:59Z';
const expired = '2027-03-26T00:00:00Z';
assert.equal(pullbackOutcomes(saved, later, lastDay).length, 1);
assert.equal(recordPullbacks(storage, [], later, lastDay).length, 10);
assert.deepEqual(pullbackOutcomes(saved, later, expired), []);
assert.deepEqual(recordPullbacks(storage, matches, scan, expired), []);
assert.equal(store.size, 0);
store.set(key, JSON.stringify(saved));
assert.deepEqual(recordPullbacks(storage, [], { ...later, dailyChanges: undefined }, expired), []);
assert.equal(store.size, 0);
console.log('V10.68 passed dated pullbacks, empty rankings, split gaps, calendar expiry and bounded history.');
