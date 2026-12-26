import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { marketRequestFixture } from './market-request-fixture.mjs';
import { calibrationFixture, historyFixture } from './v1033-fixture.mjs';

const file = new URL('../../src/components/v9/V10HistoryEvidence.tsx', import.meta.url);
const requireModule = createRequire(file);
const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
});
const compiled = {};
new Function('require', 'exports', outputText)(id => id.endsWith('.module.css') ? {} :
    requireModule(id.startsWith('@/') ? '../../' + id.slice(2) + '.ts' : id), compiled);
const render = (calibration, props) => renderToStaticMarkup(createElement(compiled.V10HistoryEvidence, {
    market: 'US', mode: 'standard', points: [], recalculated: false, calibration, ...props,
}));

const market = marketRequestFixture({ providerOverrides: {} });
const response = await market.route.GET(market.request('market=US&mode=standard&enableSocial=true'));
const { json } = historyFixture(await response.json());
const signal = market.parseSignal(json, 'US', 'standard');
const calibration = signal.metadata.historical_validation;
const points = signal.metadata.score_history.map(({ date, score, origin }) => ({ date, value: score, origin }));
const html = render(calibration, { points, recalculated: true });
assert.match(render(undefined, { points: [{ date: '2026-02-03', value: 60 }] }), /1 recorded score · 3 Feb 2026.*1 unknown origin/);
assert.match(html, /3 recalculated scores.*Source records · 2 observed · 1 reconstructed/);
assert.match(html, /5 snapshots · 1 timeline-only excluded · 4 eligible/);
assert.match(html, /7-day outcomes.*3 of 4.*1 without outcome.*2 observed · 1 reconstructed.*2 Jan 2026 – 22 Jan 2026/);
assert.match(html, /30-day outcomes.*2 of 4.*2 without outcome.*1 observed · 1 reconstructed.*2 Jan 2026 – 5 Jan 2026/);
assert.match(html, /No out-of-sample validation or forecast/);
assert.doesNotMatch(html, /%|accuracy|positive return|NaN/);

for (const invalid of [undefined, { ...calibration, mode: 'contrarian' }, { ...calibration, benchmark_symbol: 'FIXTURE' },
    { ...calibration, model_version: '2.1.0' }, { ...calibration, timeline_only_snapshot_count: 6 },
    { ...calibration, observed_snapshot_count: 2 }]) {
    assert.match(render(invalid), /Matching calibration unavailable/);
}
assert.match(render(calibration, { market: 'MY' }), /Matching calibration unavailable/);
assert.match(render({ ...calibration, benchmark_symbol: 'FBM KLCI' }, { market: 'MY' }), /Full FBM KLCI sample/);
const invalidDate = calibrationFixture();
invalidDate.timeline[0].date = '2026-02-30';
assert.match(render(invalidDate), /Matching calibration unavailable/);
for (const change of [
    c => c.horizons.shift(),
    c => c.horizons.push(c.horizons[0]),
    c => c.horizons[0].baseline.observed_count++,
    c => { c.horizons[0].observations[1] = c.horizons[0].observations[0]; },
    c => { c.horizons[0].observations[0].score = 40; },
    c => { c.timeline.find(row => row.date === '2026-01-22').model_version = '2.1.0'; },
]) {
    const broken = calibrationFixture();
    change(broken);
    assert.match(render(broken), /7-day outcomes.*Coverage unavailable.*30-day outcomes.*2 of 4/);
}
const empty = calibrationFixture();
empty.horizons[0].observations = [];
empty.horizons[0].baseline = { sample_count: 0, observed_count: 0, reconstructed_count: 0 };
assert.match(render(empty), /Matching calibration unavailable/);
empty.horizons[1].observations = [];
empty.horizons[1].baseline = { sample_count: 0, observed_count: 0, reconstructed_count: 0 };
assert.match(render(empty), /0 of 4.*4 without outcome/);
empty.timeline_only_snapshot_count = empty.snapshot_count;
assert.match(render(empty), /No eligible snapshots. Outcome coverage is unknown/);
assert.doesNotMatch(render(empty), /<progress/);
console.log('V10.33 history evidence regression passed (synthetic data only)');
