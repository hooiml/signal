import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { createPortfolioImportSnapshot, reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');
const { parseResearchQuoteBatchResponse } = load('src/lib/research/snapshot-input.ts');
const exposure = load('src/lib/portfolio/position-exposure.ts');
const { accountExposures, priceStress, dividendProjection } = exposure;
const { parseDividendCashFlowSnapshot } = load('src/lib/portfolio/dividend-cashflow.ts');
const today = '2026-12-26';
const updatedAt = today + 'T00:00:00Z';
const holding = (symbol, quantity, accountLabel = 'Core', currency = 'USD', market = 'US') =>
    ({ symbol, quantity, accountLabel, market, currency, averageCost: 42, importedAt: updatedAt });
const holdings = [
    holding('ABC', 2), holding('DEF', 1), holding('FUND', 1), holding('GAP', 3), holding('ZERO', 1),
    holding('ABC', 7, 'Other'), holding('ABC', 5, 'Core', 'MYR', 'MY'), holding('NONE', 1, 'Unpriced'),
];
const snapshot = createPortfolioImportSnapshot({ holdings, cashBalances: [
    { accountLabel: 'Core', currency: 'USD', balance: 500 },
] }, 'Local fixture', updatedAt);
const item = (symbol, price, currency, instrumentType, market = 'US') => ({
    success: true, data: { symbol, market, providerSymbol: symbol, fetchedAt: updatedAt, quote: {
        name: symbol, price, currency, dailyChangePercent: null,
        classification: instrumentType ? { source: 'Yahoo Finance', instrumentType, sector: 'Technology',
            industry: null, retrievedAt: updatedAt } : null,
    } },
});
const items = [item('ABC', 30, 'USD', 'EQUITY'), item('DEF', 10, 'USD', 'EQUITY'), item('FUND', 30, 'USD', 'ETF'),
    item('GAP', 40, 'MYR'), item('ZERO', 0, 'USD'), item('ABC', 16, 'MYR', null, 'MY')];
const results = parseResearchQuoteBatchResponse({ success: true, data: { fetchedAt: updatedAt, items } });
const quotes = new Map(results.map(({ data }) => [data.market + ':' + data.symbol, data.quote]));
const rows = reconcilePortfolioHoldings(snapshot, holdings.slice(0, -1), quotes);
const before = structuredClone(rows);
const [usd, other, myr, unavailable] = accountExposures(rows, quotes);
assert.deepEqual(usd.sectors, [['Technology', 7000], ['ETF', 3000], ['Unknown', 0]]);
assert.deepEqual(usd.missing, ['US:GAP']);
assert.deepEqual([usd.cents, other.cents, myr.cents], [10000, 21000, 8000]);
assert.deepEqual(priceStress(usd, 'sector:Technology', 20), { count: 2, exposed: 7000, loss: 1400, after: 8600 });
assert.equal(priceStress(usd, 'US:ABC', 10).loss, 600);
assert.equal(priceStress(myr, 'MY:ABC', 10).loss, 800);
assert.equal(priceStress(usd, 'US:GAP', 10), null);
assert.equal(priceStress(unavailable, 'all', 10), null);
assert.equal(priceStress(usd, 'all', 101), null);
assert.equal(priceStress(usd, 'all', NaN), null);
assert.deepEqual(rows, before);

let sequence = 0;
const payment = (row, paymentDate, amountPerShare) => ({
    id: String(++sequence).padStart(36, '0'), revision: 1, kind: 'dividend', status: 'declared', source: 'user-entered',
    accountLabel: row.accountLabel, market: row.market, symbol: row.symbol, currency: row.currency,
    declarationDate: null, exDate: today, recordDate: null, paymentDate, amountPerShare,
    providerEvidence: null, createdAt: updatedAt, updatedAt, notes: '',
});
const saved = parseDividendCashFlowSnapshot({ version: 1, revision: 1, updatedAt, history: [], events: [
    payment(holdings[0], today, 0.25), payment(holdings[0], today, 0.25),
    payment(holdings[3], '2027-03-25', 0.1), payment(holdings[0], '2027-03-26', 99),
    payment(holdings[0], '2026-12-25', 99), payment(holdings[0], null, 99),
    payment(holdings[0], today, null), payment(holding('ABC', 5, 'Core', 'USD', 'MY'), today, 99),
    payment(holdings[5], today, 1), payment(holdings[6], today, 2),
] });
const project = account => dividendProjection(account, snapshot, saved.events, today);
assert.deepEqual([project(usd).gross, project(other).gross, project(myr).gross, project(unavailable).gross], [80, 700, 1000, null]);
assert.equal(project(usd).covered, 2);
assert.equal(project(usd).end, '2027-03-25');
const repeated = [0.25, 0.35].map(rate => ({
    ...payment(holdings[0], today, rate), source: 'provider-confirmed', providerEvidence: { providerEventId: 'same-event' },
}));
const ambiguous = dividendProjection(usd, snapshot, repeated, today);
assert.equal(ambiguous.gross, null);
assert.equal(ambiguous.excluded.filter(line => line.includes('conflicting payment records')).length, 2);
assert.equal(dividendProjection(usd, snapshot, [repeated[0], repeated[0]], today).gross, 50);
assert.equal(dividendProjection(usd, snapshot, [{ ...saved.events[0], kind: 'cash-flow' }], today).gross, null);
for (const reason of ['missing payment date', 'no matching holding', 'missing amount', 'possible duplicate']) {
    assert.ok(project(usd).excluded.some(line => line.includes(reason)), reason);
}

// Exercise the component with a local read stub, without a browser or provider.
const fileName = 'src/components/v9/V10PortfolioExposure.tsx';
const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
const component = {};
let storage = { status: 'ready', snapshot: saved };
new Function('require', 'exports', outputText)(id => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return runtime;
    if (id === '@/lib/portfolio/position-exposure') return exposure;
    if (id === './V10PortfolioRisk') return { V10PortfolioRisk: () => null };
    if (id === '@/lib/portfolio/dividend-cashflow-client') return { loadDividendCashFlowSnapshot: () => storage };
    assert.ok(id.endsWith('.module.css'), id);
    return { default: {} };
}, component);
const render = (pending, positions = rows) => renderToStaticMarkup(React.createElement(component.V10PortfolioExposure,
    { rows: positions, quotes, snapshot, today, pending }));
const html = render(false);
assert.match(html, /Technology · 70\.0% · USD 70\.00/);
assert.match(html, /USD 100\.00 → USD 90\.00/);
assert.match(html, /USD 0.80/);
assert.match(html, /3 shares × USD 0.1 = USD 0.3/);
assert.doesNotMatch(html, /MYR 10.00|USD 7.00/);
assert.doesNotMatch(render(true), /Price stress test/);
assert.match(render(false, rows.filter(row => row.holding.accountLabel === 'Unpriced')), /No positive priced value/);
assert.match(render(false, rows.filter(row => row.holding.currency === 'MYR')), /MYR 10.00/);
storage = { status: 'invalid', snapshot: null, message: 'Invalid local events' };
assert.match(render(false), /Dividend projection unavailable. Invalid local events/);
console.log('Account exposure, price stress and local dividend fixtures passed.');
