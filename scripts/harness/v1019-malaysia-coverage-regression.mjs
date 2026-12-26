import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

// Render the real evidence navigation without loading charts, accounts or providers.
const { load } = isolatedSnapshot();
const navigation = load('src/components/v9/v9-navigation.ts');
const requireModule = createRequire(import.meta.url);
const view = { exports: {} };
const source = readFileSync('src/components/v9/V9ResearchDetails.tsx', 'utf8');
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
});
new Function('require', 'module', 'exports', outputText)(id => {
    if (id.endsWith('.module.css')) return {};
    if (id === './v9-navigation') return navigation;
    if (id === './useV9ResearchBenchmark') return { useV9ResearchBenchmark: snapshot => ({ snapshot }) };
    if (id === '@/components/shared/ResearchConnectedPanels') return { ResearchConnectedPanel: () => null };
    if (id === './V9ProfitAndCashFlow') return { V9ProfitAndCashFlow: () => null };
    if (id === './ResearchValuationReasoningV9') return { ResearchValuationReasoningV9: () => null };
    if (id === './V9ResearchLoading') return { ResearchLoadingBody: () => null };
    if (id.startsWith('@/lib/')) return load(`src/${id.slice(2)}.ts`);
    return requireModule(id);
}, view, view.exports);

function render({ symbol = 'MAYBANK', market = 'MY', detail = 'financials', instrument = 'EQUITY',
    reportingPeriod = '2025-12-31', v10 = true } = {}) {
    const href = tab => navigation.workspaceHref('research', { market, mode: 'standard', enableSocial: false },
        { ticker: symbol, market, tab }, v10 ? '/v10' : '/v9');
    return renderToStaticMarkup(createElement(navigation.V10Context.Provider, { value: v10 },
        createElement(view.exports.V9ResearchDetails, {
            symbol, market, detail, instrument, href, snapshot: { symbol, market, fundamentals: { reportingPeriod } },
            ownerRecord: null, error: '', loading: false,
        })));
}

const financials = render();
assert.match(financials, /Yahoo Finance symbol <strong>1155\.KL<\/strong>/);
assert.match(financials, /Bursa Malaysia for the year ended 2025-12-31/);
assert.match(financials, /SEC filing searches, filing-aligned valuations and earnings dates cover US listings only/);
assert.match(financials, /href="\/v10\?[^"]*market=MY[^"]*ticker=MAYBANK[^"]*tab=filings">Open Filings for the Bursa link/);
for (const reportingPeriod of [null, '2025-02-30']) {
    const valuation = render({ detail: 'valuation', symbol: '5347.KL', reportingPeriod });
    assert.match(valuation, /<strong>5347\.KL<\/strong>.*Annual reporting period unavailable/);
    assert.match(valuation, /market=MY[^"]*ticker=5347\.KL[^"]*tab=filings/);
    assert.doesNotMatch(valuation, /2025-02-30|year ended/);
}
assert.match(render({ symbol: '1295' }), /<strong>1295\.KL<\/strong>/);
const us = render({ market: 'US' });
assert.match(us, /market=US[^"]*ticker=MAYBANK[^"]*tab=filings">Issuer filings/);
for (const other of [us, render({ v10: false }), render({ instrument: 'ETF' }), render({ instrument: 'unknown' })]) {
    assert.doesNotMatch(other, /Bursa|Yahoo Finance symbol/);
}
console.log('V10 Malaysia financial coverage regression passed.');
