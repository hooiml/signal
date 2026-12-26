import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { marketRequestFixture } from './market-request-fixture.mjs';
import { regimeFixture, regimeResponse } from './v1038-fixture.mjs';

const requireModule = createRequire(import.meta.url);
function load(file) {
    const source = readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    const compiled = {};
    new Function('require', 'exports', outputText)(id => id.endsWith('.module.css') ? {}
        : id.startsWith('@/') ? load(id.slice(2) + '.ts') : requireModule(id), compiled);
    return compiled;
}
const { V10HistoryEvidence } = load('components/v9/V10HistoryEvidence.tsx');
const { V10ScoreRegimeHistory } = load('components/v9/V10ScoreRegimeHistory.tsx');
const { pairedScores } = load('components/v9/score-regimes.ts');
const fixture = marketRequestFixture({ providerOverrides: {} });
for (const market of ['US', 'MY']) {
    const response = await fixture.route.GET(fixture.request(`market=${market}&mode=standard&enableSocial=true`));
    const { json } = regimeResponse(market, await response.json());
    const signal = fixture.parseSignal(json, market, 'standard');
    const last = signal.metadata.score_history.at(-1);
    assert.equal(signal.metadata.score_history.length, 9);
    assert.equal(last.date, signal.metadata.score_delta.snapshot_date);
    assert.equal(last.score, signal.composite_score);
    assert.equal(last.tier, signal.tier);
}

const { score_history, historical_validation: calibration } = regimeFixture();
const points = score_history.map(row => ({
    date: row.date, value: row.score, modelVersion: row.model_version, origin: row.origin,
}));
const peer = regimeFixture('MY', 62).score_history;
const defaults = { points, currentHistory: score_history, calibration, mode: 'standard', market: 'US', enableSocial: true, recalculated: false };
const render = props => renderToStaticMarkup(createElement(V10HistoryEvidence, { ...defaults, ...props }))
    .split('Compare earlier score periods')[1].replace(/<[^>]+>/g, ' ');
const html = render({ otherMarketHistory: peer });
assert.match(html, /Neutral · 45\/100.*2 other periods excluded/);
assert.match(html, /Observed · 3 matching periods.*7d measured 2 of 3 · 30d measured 1 of 3/);
assert.match(html, /25 Aug 2026.*\+3\.00%.*—.*20 Jul 2026.*—.*—.*20 Jun 2026 – 21 Jun 2026 · 2 days · start 50\/100.*\+10\.00%.*-5\.00%/);
assert.match(html, /Reconstructed · 1 matching period.*2 Jul 2026.*0\.00%.*-2\.00%/);
assert.match(html, /7 of 9 chart dates paired · same band on 5 of 7.*US 45\/100 · Malaysia 62\/100/);
assert.doesNotMatch(html, /21 Jun 2026 · 1 day|30 Jul 2026|NaN|Infinity/);
const recent = renderToStaticMarkup(createElement(V10ScoreRegimeHistory, defaults));
assert.match(recent, /4 of 7 periods.*76 missing calendar days.*2 days.*11 Sept? 2026.*12 Sept? 2026/);
assert.match(render({ points: points.slice(-3) }), /Observed · 1 matching period.*30d measured 0 of 1/);
assert.match(render({ recalculated: true }), /Choose As recorded/);
for (const props of [
    { calibration: undefined }, { mode: 'contrarian' }, { market: 'MY' },
    { calibration: { ...calibration, generated_at: '2026-09-13T01:00:00Z' } },
    { points: points.slice(0, -2) },
    ...[{ origin: 'reconstructed' }, { modelVersion: null }, { modelVersion: '2.1.0' }].map(change => ({
        points: [...points.slice(0, -1), { ...points.at(-1), ...change }],
    })),
]) assert.doesNotMatch(render(props), /%|measured [0-9]/);
const broken = structuredClone(calibration);
broken.horizons[0].observations.push(broken.horizons[0].observations[0]);
assert.match(render({ calibration: broken }), /7d unavailable · 30d measured 1 of 3/);
const immature = structuredClone(calibration);
const month = immature.horizons[1];
month.observations.push({ ...immature.horizons[0].observations.find(row => row.date === '2026-08-25'), forward_return_pct: 99 });
month.baseline.sample_count++;
month.baseline.observed_count++;
assert.doesNotMatch(render({ calibration: immature }), /99\.00%/);
const mismatch = points.map(point => point.date === '2026-06-20' ? { ...point, value: 52 } : point);
assert.doesNotMatch(render({ points: mismatch }), /\+10\.00%|-5\.00%/, 'No substitution of later dates');
const pair = (rows, social = true) => pairedScores(points.slice(-1), score_history, rows, 'US', social, '2.2.0');
for (const change of [{ origin: 'reconstructed' }, { model_version: null }, { date: '2026-09-10' },
    { my_news_eligibility_version: 2 }, { my_news_eligibility_version: undefined }]) {
    assert.deepEqual(pair([{ ...peer.at(-1), ...change }]), []);
}
assert.deepEqual(pair([peer.at(-1), peer.at(-1)]), []);
assert.equal(pair([{ ...peer.at(-1), my_news_eligibility_version: undefined }], false).length, 1);
assert.match(render({ otherMarketHistory: [] }), /No compatible observed dates/);
assert.match(render({}), /Open both markets/);
const my = regimeFixture('MY', 62);
const malaysia = {
    market: 'MY', currentHistory: peer, otherMarketHistory: score_history, calibration: my.historical_validation,
    points: my.score_history.map(row => ({ date: row.date, value: row.score, origin: row.origin,
        modelVersion: row.model_version, newsEligibilityVersion: row.my_news_eligibility_version })),
};
assert.match(render(malaysia), /FBM KLCI returns.*7 of 9 chart dates paired · same band on 5 of 7.*US 45\/100 · Malaysia 62\/100/);
const ambiguous = [{ ...score_history.at(-1), score: 53 }, ...score_history];
for (const props of [{ currentHistory: ambiguous, otherMarketHistory: peer }, { ...malaysia, otherMarketHistory: ambiguous }]) {
    assert.match(render(props), /6 of 9 chart dates paired/);
    assert.doesNotMatch(render(props), /US 45\/100 · Malaysia 62\/100/);
}
const withReconstruction = [{ ...score_history.at(-1), origin: 'reconstructed' }, ...score_history];
assert.match(render({ currentHistory: withReconstruction, otherMarketHistory: peer }), /7 of 9 chart dates paired/);
assert.doesNotMatch(render({ ...malaysia, points: malaysia.points.map(point => ({ ...point, newsEligibilityVersion: 2 })) }),
    /FBM KLCI returns|Latest pair/);
console.log('V10.38 score periods, observed pairs and retrospective outcomes passed (synthetic only)');
