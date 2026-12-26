import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { marketRequestFixture } from './market-request-fixture.mjs';

const requireModule = createRequire(import.meta.url);
const src = new URL('../../src/', import.meta.url);
function load(file) {
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    const compiled = { exports: {} };
    const resolve = id => {
        if (id.endsWith('.module.css')) return {};
        if (id.startsWith('@/')) return load(new URL(id.slice(2) + '.ts', src));
        if (id.startsWith('.')) return load(new URL(id + '.ts', file));
        return requireModule(id);
    };
    new Function('require', 'module', 'exports', outputText)(resolve, compiled, compiled.exports);
    return compiled.exports;
}

const { scoreSimulation } = load(new URL('lib/v10-score-simulator.ts', src));
const { calculateCompositeScoreV2 } = load(new URL('lib/sentiment-calculator-v2.ts', src));
const { normalizeV220Vix, normalizeV220PutCall, normalizeV220Aaii } = load(new URL('lib/market-score-v220.ts', src));
const { V10ScoreSimulator } = load(new URL('components/v9/V10ScoreSimulator.tsx', src));
const { V10ScoreRegimeHistory } = load(new URL('components/v9/V10ScoreRegimeHistory.tsx', src));
const { scoreComparisons, archivedBackdrop } = load(new URL('components/v9/score-history-comparison.ts', src));
const input = (name, value, score, unit) => ({ name, display_name: name, value, score, enabled: true, metadata: { unit } });
const vix = (value, unit = 'VIX points') => input('vix', value, normalizeV220Vix(value), unit);
const ratio = value => input('put_call', value, normalizeV220PutCall(value), 'put/call ratio');
const survey = value => input('aaii', value, normalizeV220Aaii(value), '% bullish');
const config = { market: 'US', mode: 'standard', enableSocial: false };
function fixture(inputs, options = config) {
    const signal = calculateCompositeScoreV2(inputs, options);
    signal.metadata.scoring_model_version = '2.2.0';
    return signal;
}

const us = fixture([vix(24), ratio(.9), survey(35)]);
const before = structuredClone(us);
const draft = { vix: '40', put_call: '1.1', aaii: '30' };
const changed = scoreSimulation(us, draft).hypothetical;
assert.deepEqual(changed, calculateCompositeScoreV2([vix(40), ratio(1.1), survey(30)], config));
assert.equal(changed.components.vix.weight, .6);
assert.notEqual(changed.composite_score, us.composite_score);
assert.deepEqual(us, before);
assert.equal(scoreSimulation(us, {}).hypothetical.composite_score, 50);
for (const invalid of [{ vix: '' }, { vix: '4' }, { vix: 'NaN' }, { put_call: '0' }, { aaii: '101' }]) {
    assert.equal(scoreSimulation(us, invalid).hypothetical, null);
}
for (const mutate of [
    signal => { signal.metadata.scoring_model_version = 'legacy'; },
    signal => { delete signal.metadata.source_included; },
    signal => { signal.components.vix.weight += .01; },
    signal => { signal.composite_score++; },
]) {
    const mismatch = structuredClone(us);
    mutate(mismatch);
    assert.equal(scoreSimulation(mismatch, draft), null);
}
assert.equal(scoreSimulation(fixture([vix(24, 'unverified')]), draft), null);
const partial = fixture([vix(24)], { ...config, mode: 'contrarian', enableSocial: true });
const stress = scoreSimulation(partial, draft).hypothetical;
assert.equal(stress.tier, 'buy');
assert.equal(stress.metadata.coverage_adjustment.neutral_points, 20);
const my = fixture([vix(24, 'scaled model points'), input('klci_trend', 60, 55, '% of 52w range')], { ...config, market: 'MY' });
const proxy = scoreSimulation(my, { vix: '45', klci_trend: '0' });
assert.deepEqual(proxy.fields.map(field => field.item.name), ['vix']);
assert.equal(proxy.hypothetical.components.klci_trend.score, 55);
assert.equal(proxy.hypothetical.components.vix.weight, my.components.vix.weight);
assert.equal(scoreSimulation(my, { vix: '81' }).hypothetical, null);
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const html = render(V10ScoreSimulator, { signal: us, ready: true, date: '2026-12-24' });
assert.match(html, /Hypothetical score simulator.*Current score.*50\/100.*Hypothetical score 50\/100.*Reset to current inputs/);
assert.equal(html.match(/type="number"/g)?.length, 3);
assert.doesNotMatch(render(V10ScoreSimulator, { signal: us, ready: false }), /<input/);

// Exercise the real route, calculator and client parser with network and SQL isolated.
const fixtureApi = marketRequestFixture({ providerOverrides: {} });
for (const [market, mode, unit] of [['US', 'standard', 'VIX points'], ['MY', 'contrarian', 'scaled model points']]) {
    const response = await fixtureApi.route.GET(fixtureApi.request(`market=${market}&mode=${mode}&enableSocial=true`));
    const signal = fixtureApi.parseSignal(await response.json(), market, mode);
    const initial = structuredClone(signal);
    const count = fixtureApi.calls.length;
    const scenario = scoreSimulation(signal, { vix: '40' });
    assert.equal(scenario.fields.find(field => field.item.name === 'vix').unit, unit);
    assert.notEqual(scenario.hypothetical.composite_score, signal.composite_score);
    assert.deepEqual(signal, initial);
    assert.equal(fixtureApi.calls.length, count);
}

const point = (date, value) => ({ date, value, origin: 'observed', modelVersion: '2.2.0' });
const latest = point('2026-12-24', 70);
const earlier = point('2026-12-17', 45);
const points = [point('2026-09-25', 55), point('2026-11-24', 60), earlier, latest];
const benchmark = { label: 'VOO', points: [{ date: earlier.date, close: 100 }, { date: latest.date, close: 95 }] };
const matches = scoreComparisons(points, false, false, benchmark);
assert.deepEqual(matches.map(row => row.days), [7, 30, 90]);
assert.deepEqual(matches.map(row => row.pct), [-5, null, null]);
assert.equal(matches[0].diverged, true);
assert.equal(scoreComparisons(points, false, false, { points: [...benchmark.points, benchmark.points[0]] })[0].pct, null);
assert.equal(scoreComparisons(points, false, true).length, 0);
for (const changes of [{ date: '2026-12-16' }, { modelVersion: null }, { modelVersion: '2.1.0' },
    { origin: 'reconstructed' }, { newsEligibilityVersion: 2 }, { value: NaN }]) {
    assert.deepEqual(scoreComparisons([{ ...earlier, ...changes }, latest], false, false), []);
}
const recalculated = points.map(row => ({ ...row, recalculatedV220: { score: row.value, missing_inputs: [] } }));
assert.equal(scoreComparisons(recalculated, true, false).length, 3);
recalculated.at(-1).recalculatedV220.missing_inputs.push('vix');
assert.equal(scoreComparisons(recalculated, true, false).length, 0);

const summary = { date: latest.date, score: 70, origin: 'observed', hasFullEvidence: true, updatedAt: '2026-12-24T22:00:00Z' };
const snapshot = {
    summary, metadata: { scoring_model_version: '2.2.0' },
    components: [{ key: 'vix', rawValue: 18, unit: 'VIX points', timestampBasis: 'observed', lastUpdated: '2026-12-24T20:00:00Z' }],
    indexTrend: [{ symbol: 'SPX', changePercent: 1.2 }],
    interpretationContext: { regime: 'Risk-On Momentum' }, signalQuality: { market_regime: 'Risk-On Momentum' },
};
const archive = { samples: [summary], snapshots: { [latest.date]: snapshot } };
assert.equal(archivedBackdrop(latest, archive, false), 'Risk-On Momentum');
for (const changes of [{ summary: { ...summary, updatedAt: 'changed' } }, { metadata: {} }, { indexTrend: [] },
    { indexTrend: [{ symbol: 'SPX', changePercent: null }] }, { signalQuality: {} },
    { components: [{ ...snapshot.components[0], timestampBasis: 'retrieved' }] },
    { components: [{ ...snapshot.components[0], lastUpdated: '2026-12-23T20:00:00Z' }] }]) {
    assert.equal(archivedBackdrop(latest, { ...archive, snapshots: { [latest.date]: { ...snapshot, ...changes } } }, false), null);
}
assert.match(render(V10ScoreRegimeHistory, { points, archive, benchmark, mode: 'standard' }), /Archived backdrop.*Risk-On Momentum.*VOO -5.00%.*Opposite directions/);
assert.doesNotMatch(render(V10ScoreRegimeHistory, { points: recalculated, archive, recalculated: true }), /Archived backdrop/);
console.log('V10.12 score simulator, comparisons and archived backdrop passed');
