import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const discovery = load('src/components/v9/malaysia-discovery.ts');
const { malaysiaListings, searchMalaysia } = discovery;
const { parseSecuritySearch } = load('src/lib/research/security-search.ts');
const { parseYahooFundamentalTimeseries } = load('src/lib/research/yahoo-fundamentals.ts');
const { selectDiscoveryRankHistory, DISCOVERY_RANKING_VERSION } = load('src/lib/research/discovery-history.ts');

// A MY listing alone cannot turn a USD annual figure into an MYR input or inherit US ranks.
const annual = { asOfDate: '2025-12-31', periodType: '12M', reportedValue: { raw: 10 } };
const figures = parseYahooFundamentalTimeseries({ timeseries: { result: [
    { meta: { type: ['annualTotalRevenue'] }, annualTotalRevenue: [{ ...annual, currencyCode: 'MYR' }] },
    { meta: { type: ['annualNetIncome'] }, annualNetIncome: [{ ...annual, currencyCode: 'USD' }] },
] } }, 'MYR');
assert.equal(figures.history[0].annualRevenue, 10);
assert.equal(figures.history[0].annualNetIncome, null);
assert.equal(figures.annualCurrencyMismatches[0].currency, 'USD');
const scope = { market: 'MY', universe: ['1155'], rankingVersion: DISCOVERY_RANKING_VERSION };
const history = ['US', 'MY'].map((market, index) => ({
    generatedAt: `2026-01-0${index + 5}T10:00:00Z`, scanScope: { ...scope, market }, candidates: [],
}));
assert.deepEqual(selectDiscoveryRankHistory('2026-01-07T10:00:00Z', { scope, coveredSymbols: [] }, history)
    .map(item => item.generatedAt), [history[1].generatedAt]);

const records = [
    { market: 'US', symbol: 'MAYBANK', companyName: 'US namesake' },
    { market: 'MY', symbol: 'MAYBANK', companyName: 'Saved bank' },
    { market: 'MY', symbol: '5347.KL', companyName: 'Saved utility' },
    { market: 'MY', symbol: 'KLCI', companyName: 'Index' },
];
assert.deepEqual(malaysiaListings(records, '', []).map(row => row.symbol), ['MAYBANK', '5347.KL', '1295']);
assert.deepEqual(malaysiaListings(records, ' 1155.kl ', []).map(row => row.symbol), ['MAYBANK']);
assert.equal(malaysiaListings(records, 'Tenaga', [])[0].providerSymbol, '5347.KL');
assert.equal(malaysiaListings(records, 'US namesake', []).length, 0);
const aliases = [...records, { market: 'MY', symbol: '1155', companyName: 'Second saved identity' }];
assert.deepEqual(malaysiaListings(aliases, 'maybank', []).map(row => row.symbol), ['MAYBANK', '1155']);

const stock = { symbol: '1155.KL', exchange: 'KLS', quoteType: 'EQUITY', longname: 'Bank' };
const data = parseSecuritySearch({ quotes: [
    stock, { ...stock, symbol: '0001.KL', quoteType: 'ETF' }, { ...stock, symbol: 'BAD.KL', exchange: 'NYQ' },
    { ...stock, symbol: 'AAPL', exchange: 'NMS' }, { ...stock, symbol: 'INDEX.KL', quoteType: 'INDEX' },
] }, 'MY');
assert.deepEqual(data.map(item => item.symbol), ['1155.KL', '0001.KL']);
const originalFetch = globalThis.fetch;
let response = data;
let requests = 0;
globalThis.fetch = async url => {
    requests++;
    assert.equal(url, '/api/research/search?market=MY&q=bank+%26+fund');
    return Response.json({ success: true, data: response });
};
try {
    const lookup = () => searchMalaysia('bank & fund', new AbortController().signal);
    await assert.rejects(searchMalaysia('?', new AbortController().signal));
    assert.equal(requests, 0);
    assert.deepEqual(malaysiaListings(records, 'bank & fund', await lookup()).map(row => [row.symbol, row.source]),
        [['MAYBANK', 'Saved'], ['0001.KL', 'ETF']]);
    response = [{ ...data[0], market: 'US' }];
    await assert.rejects(lookup(), /invalid/i);
    response = [{ ...data[0], symbol: 'AAPL' }];
    await assert.rejects(lookup(), /Invalid Malaysia/);
    response = [];
    assert.deepEqual(await lookup(), []);
    const cancelled = AbortSignal.abort();
    await assert.rejects(searchMalaysia('bank & fund', cancelled));
    assert.equal(requests, 4);
} finally {
    globalThis.fetch = originalFetch;
}

// Render the actual view switch. The US scan is a sentinel, never a data source for Malaysia.
const navigation = load('src/components/v9/v9-navigation.ts');
const requireModule = createRequire(import.meta.url);
let params;
const imports = {
    './v9-navigation': navigation,
    './malaysia-discovery': discovery,
    './v1099-bursa-return': load('src/components/v9/v1099-bursa-return.ts'),
    '@/components/shared/workspace-read': load('src/components/shared/workspace-read.ts'),
    './useV9OwnerResearch': { useV9OwnerResearch: () => ({}) },
    'next/navigation': { useRouter: () => ({}), useSearchParams: () => params },
    '@/components/shared/discover-view': load('src/components/shared/discover-view.ts'),
    '@/components/shared/ResearchDiscover': { ResearchDiscoverV8: () => 'US scan mounted' },
    '@/components/OwnerAccessNotice': {}, '@/lib/research/guest-workspace': {}, '@/lib/research/earnings-ticket': {},
};
function compile(name) {
    const view = { exports: {} };
    const { outputText } = ts.transpileModule(readFileSync(`src/components/v9/${name}.tsx`, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    new Function('require', 'module', 'exports', outputText)(id => id.endsWith('.css') ? {}
        : imports[id] ?? (id.startsWith('@/lib/') ? load(`src/${id.slice(2)}.ts`) : requireModule(id)), view, view.exports);
    return view.exports;
}
imports['./V10MalaysiaDiscover'] = compile('V10MalaysiaDiscover');
const { V9DiscoverView } = compile('V9DiscoverView');
function render(query, v10 = true, watchlistUnavailable = false) {
    params = new URLSearchParams(query);
    const href = (view, options) => navigation.workspaceHref(view, { market: 'US', mode: 'standard', enableSocial: false }, options, v10 ? '/v10' : '/v9');
    return renderToStaticMarkup(createElement(navigation.V10Context.Provider, { value: v10 },
        createElement(navigation.V9Navigation.Provider, { value: href },
            createElement(V9DiscoverView, { records, workspace: 'guest', watchlistUnavailable }))));
}
// The V10 .page > .heading rule clips the header to 1px. Links must be outside it.
for (const list of ['trending', 'early']) {
    const scan = render(`discover=${list}`);
    const malaysia = render(`discover=malaysia&returnList=${list}&market=MY`);
    for (const page of [scan, malaysia]) {
        const header = page.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0];
        assert.ok(header);
        assert.doesNotMatch(header, /<a\b/, 'The visually hidden Discover header cannot host navigation');
    }
    assert.match(scan, new RegExp(`market=MY[^"]*discover=malaysia[^"]*returnList=${list}[^"]*">Explore Malaysia`));
    assert.match(malaysia, new RegExp(`market=US[^"]*discover=${list}[^"]*">US `));
}
const html = render('discover=malaysia&returnList=early&market=MY&scanRow=AAPL');
assert.doesNotMatch(html, /US scan mounted|US namesake|scanRow|fromScan|AAPL/);
assert.match(html, /view=research[^"]*market=MY[^"]*ticker=MAYBANK/);
assert.match(html, /market=US[^"]*discover=early/);
assert.match(html, /09:00–12:30 and 14:30–17:00 MYT/);
assert.match(html, /require a confirmed MYR quote/);
assert.match(render('discover=malaysia', true, true), /Watchlist unavailable.*ticker=1155/);
assert.doesNotMatch(render('discover=malaysia', true, true), /Saved bank/);
assert.match(render('discover=malaysia', false), /US scan mounted/);
assert.doesNotMatch(render('discover=trending', false), /Explore Malaysia/);
console.log('Malaysia Discover fixtures passed for listing identity, scoped search, recovery and Research navigation.');
