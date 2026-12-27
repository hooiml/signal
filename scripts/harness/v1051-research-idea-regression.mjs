import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import * as runtime from 'react/jsx-runtime';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { ideaFixture } from '../qa/v1051-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { selectedResearchIdea, researchIdeaEvidence, ideaQuestions } = load('src/lib/research/v10-research-idea.ts');
const fetchedAt = '2026-01-15T00:00:00.000Z';
const now = Date.parse(fetchedAt);
const read = () => parseResearchSnapshotResponse(ideaFixture(fetchedAt));
const snapshot = read();
const original = structuredClone(snapshot);
const query = 'view=research&market=US&ticker=AAPL&scanRow=AAPL&fromScan=trending&scanMarket=US&idea=quality';
const select = (query, source = snapshot) => selectedResearchIdea(new URLSearchParams(query), source);
assert.deepEqual(ideaQuestions, {
    emerging: 'Is the price trend broadening?',
    quality: 'Did cash flow keep up with earnings?',
    improving: 'Did business results improve too?',
});
for (const idea of Object.keys(ideaQuestions)) assert.equal(select(query.replace('quality', idea)), idea);
for (const [key, value] of new URLSearchParams(query)) {
    const params = new URLSearchParams(query);
    params.delete(key);
    assert.equal(select(params), null);
    params.set(key, value.toLowerCase() === value ? value.toUpperCase() : value.toLowerCase());
    assert.equal(select(params), null);
    assert.equal(select(query + '&' + key + '=' + value), null);
}
assert.equal(select(query, { ...snapshot, market: 'MY' }), null);
assert.equal(select(query.replace('scanMarket=US', 'scanMarket=MY')), 'quality');
assert.equal(select(query.replace('scanMarket=US', 'scanMarket=GB')), null);
assert.equal(select(query, { ...snapshot, symbol: 'MSFT' }), null);
assert.equal(select(query.replace('AAPL&fromScan', 'MSFT&fromScan')), null);
assert.equal(select(query.replace('quality', 'constructor')), null);
const evidence = (idea, data = snapshot, equity = true) => researchIdeaEvidence(idea, data, now, equity);
const quality = evidence('quality');
assert.match(quality.period, /SEC EDGAR · USD · Years ended 2024-06-30 → 2025-06-30/);
assert.match(quality.answer, /per dollar of earnings fell \(1 → 0.5\).*100 → 40.*100 → 80/);
assert.match(evidence('improving').answer, /Revenue rose \(900 → 1K\).*Net income fell/);
assert.match(evidence('quality', snapshot, false).answer, /verified equity/);
assert.equal(evidence('improving').period, quality.period);
assert.match(evidence('emerging').answer, /broadened.*0 of 2.*1 of 2/);
assert.match(evidence('emerging').period, /Yahoo Finance.*2025-12-15.*98.*50-day SMA 100.*2025-12-16.*105/);
assert.deepEqual(snapshot, original);

for (const edit of [
    f => f.history.splice(1, 1),
    f => { f.history[1].currency = 'EUR'; },
    f => { f.history[1].source = 'Yahoo Finance'; },
    f => { f.history[0].comparisonPeriod = '2023-06-30'; },
    f => { f.history[0].comparableAnnual = false; },
    f => f.history.push(f.history[1]),
    f => { f.annualCurrencyMismatches = [{ reportingPeriod: '2024-12-31' }]; },
]) {
    const data = read();
    edit(data.fundamentals);
    for (const idea of ['quality', 'improving']) {
        assert.match(evidence(idea, data).answer, /preceding annual period is missing/);
        assert.doesNotMatch(evidence(idea, data).answer, /rose|fell|2023/);
    }
}
const missing = read();
missing.fundamentals.history = [];
assert.match(evidence('quality', missing).answer, /latest SEC reporting period is missing/);
const mixed = read();
const [latest, prior] = mixed.fundamentals.history;
prior.cashFlowInputs.operatingStart = prior.cashFlowInputs.capitalStart = '2023-07-02';
assert.match(evidence('quality', mixed).answer, /Free cash flow is missing or misaligned for 2024-06-30/);
latest.cashFlowInputs.capitalStart = '2024-07-02';
assert.match(evidence('quality', mixed).answer, /2024-06-30 and 2025-06-30/);
prior.annualRevenue = null;
assert.match(evidence('improving', mixed).answer, /Revenue is missing.*2024-06-30.*Net income fell/);
latest.annualNetIncome = null;
assert.match(evidence('quality', mixed).answer, /Net income is missing.*2025-06-30/);
const positive = read();
positive.fundamentals.history[1].annualNetIncome = 250;
assert.match(evidence('quality', positive).answer, /earnings rose \(0.4 → 0.5\)/);
positive.fundamentals.history[1].annualNetIncome = 0;
assert.match(evidence('quality', positive).answer, /needs positive earnings/);
const price = read();
const [first, last] = price.chart.points;
first.close = 109;
assert.match(evidence('emerging', price).answer, /narrowed/);
last.sma200 = null;
assert.match(evidence('emerging', price).answer, /Missing.*2025-12-16/);
price.chart.points.shift();
assert.match(evidence('emerging', price).answer, /prior trading session is missing/);
price.chart.provenance.regularSession = { date: last.time, confirmedAt: null };
assert.match(evidence('emerging', price).answer, /unconfirmed/);
price.chart.points = [];
assert.match(evidence('emerging', price).answer, /unavailable/);

// Render the question in the actual Overview slot, leaving unrelated panels unmounted.
const view = {};
let v10 = true, params = new URLSearchParams(query);
const dependencies = {
    'react/jsx-runtime': runtime,
    'next/navigation': { useSearchParams: () => params },
    'next/link': { default: ({ href, children }) => runtime.jsx('a', { href, children }) },
    './v9-navigation': { useV10: () => v10 },
    './V9ResearchPriceLadder': { hasOverviewPriceLevels: () => false },
    '@/lib/research/financial-display': load('src/lib/research/financial-display.ts'),
    '@/lib/research/v10-research-idea': load('src/lib/research/v10-research-idea.ts'),
};
const { outputText } = ts.transpileModule(readFileSync('src/components/v9/V9ResearchOverview.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
new Function('require', 'exports', outputText)(id => dependencies[id] ?? { default: {} }, view);
function render() {
    const overview = view.V9ResearchOverview({ snapshot, instrument: 'EQUITY', assessmentTime: now, workspace: 'guest',
        earnings: { supported: true }, panelHref: tab => '?tab=' + tab });
    return renderToStaticMarkup(overview.props.children[0]);
}
assert.match(render(), /Did cash flow keep up with earnings\?.*financials#v9-profit-title.*tab=sources/);
params.set('idea', 'improving');
assert.match(render(), /financials#v10-reported-revenue/);
params.set('idea', 'emerging');
assert.match(render(), /tab=technicals/);
v10 = false;
assert.equal(render(), '');
v10 = true;
params = new URLSearchParams('ticker=AAPL');
assert.equal(render(), '');
console.log('V10.51 Research idea regressions passed.');
