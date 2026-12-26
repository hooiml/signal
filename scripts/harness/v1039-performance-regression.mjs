import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const performance = load('src/lib/portfolio/dated-performance.ts');
const { readPerformance, performanceSample, performancePeriods, periodPerformance, performanceFileLimit } = performance;
const { createPortfolioTransactionImportSnapshot } = load('src/lib/portfolio/transactions.ts');
const [usd] = performanceSample;
const read = (items, provider) => readPerformance(JSON.stringify(items), provider, '2025-01-01');
const book = (overrides, provider) => read([{ ...usd, ...overrides }], provider)[0];
const report = (input, frequency = 'all', index = 0) => periodPerformance(input, performancePeriods(input, frequency)[index]);
const near = (value, expected) => assert.ok(typeof value === 'number' && Math.abs(value - expected) < 1e-9, String(value));
const [first, second] = read(performanceSample, () => assert.fail('Unexpected ledger read'));
const full = report(first);
assert.deepEqual([full.deposit, full.withdrawal, full.dividend, full.net, full.change], [20000, 0, 1000, 20000, 12000]);
near(full.returns.twr, 0.1);
near(full.returns.benchmark, 0.08);
const r = full.returns.xirr;
near(-1000 - 200 / (1 + r) ** (15 / 365) + 1320 / (1 + r), 0);
assert.deepEqual(report(first, 'annual'), full);
assert.equal(performancePeriods(first, 'monthly').length, 12);
assert.equal(report(first, 'monthly').returns, null);
const january = report(first, 'monthly', 11);
near(january.returns.twr, 0.05);
near(january.returns.benchmark, 0.03);
assert.equal(january.change, 6000);
assert.equal(report(second).change, 0);
near(report(second).returns.xirr, 0);
near(report(second).returns.twr, 0);
assert.equal(report(second).returns.benchmark, null);
assert.equal(report(book({ complete: false })).change, null);
assert.equal(report(book({ complete: false })).returns, null);
assert.equal(report(book({ valuations: usd.valuations.slice(1) })).returns, null);
assert.equal(report(book({ valuations: usd.valuations.slice(0, -1) })).returns, null);
const gap = report(book({ valuations: usd.valuations.filter(x => x.date !== '2023-01-15') }));
assert.equal(gap.change, 12000);
assert.equal(gap.returns, null);
assert.match(gap.reason, /2023-01-15/);
for (const override of [{ currency: 'MYR' }, { basis: 'price-only' }, { levels: usd.benchmark.levels.slice(1) }]) {
    const { returns } = report(book({ benchmark: { ...usd.benchmark, ...override } }));
    near(returns.twr, 0.1);
    assert.equal(returns.benchmark, null);
}

const val = (date, value) => ({ date, value });
const flow = (id, date, type, amount) => ({ id, date, type, amount });
const simple = { valuations: [val(usd.from, 100), val(usd.to, 110)], flows: [] };
near(report(book(simple)).returns.xirr, 0.1);
near(report(book({ ...simple, valuations: [val(usd.from, 100), val(usd.to, 50)] })).returns.xirr, -0.5);
const distribution = report(book({ valuations: [val(usd.from, 100), val(usd.to, 100)], flows: [
    flow('cash', usd.to, 'dividend', 10), flow('payout', usd.to, 'withdrawal', 10),
] }));
assert.equal(distribution.change, 1000);
near(distribution.returns.twr, 0.1);
near(distribution.returns.xirr, 0.1);
const sameDay = [flow('in', '2023-01-15', 'deposit', 100), flow('out', '2023-01-15', 'withdrawal', 100)];
assert.equal(report(book({ ...simple, flows: sameDay })).returns, null);
near(report(book({ flows: sameDay, valuations: [...simple.valuations, val('2023-01-15', 105)] })).returns.twr, 0.1);
assert.equal(report(book({ ...simple, flows: [flow('in', usd.to, 'deposit', 111)] })).returns, null);
assert.equal(report(book({ ...simple, valuations: [val(usd.from, 0), val(usd.to, 110)] })).returns, null);
assert.equal(report(book({ ...simple, valuations: [...simple.valuations, val('2023-03-31', 0)] })).returns, null);
const leap = book({ from: '2024-01-31', to: '2024-03-14', flows: [],
    valuations: [val('2024-01-31', 100), val('2024-02-29', 101), val('2024-03-14', 150)] });
assert.deepEqual(performancePeriods(leap, 'annual'), []);
assert.deepEqual(performancePeriods(leap, 'monthly'), [{ from: '2024-01-31', to: '2024-02-29', label: '2024-02' }]);
near(report(leap, 'monthly').returns.xirr, 1.01 ** (365 / 29) - 1);

// Annual investor cash flows -100, +360, -431, +171.60 have roots at 10%, 20% and 30%.
const multiple = report(book({ from: '2020-12-31', to: '2023-12-31',
    valuations: [val('2020-12-31', 100), val('2021-12-31', 40), val('2022-12-31', 471), val('2023-12-31', 171.6)],
    flows: [flow('back', '2022-12-31', 'deposit', 431), flow('paid', '2021-12-31', 'withdrawal', 360)] }));
assert.equal(multiple.returns.xirr, null);
near(multiple.returns.twr, 4 * 171.6 / 471 - 1);
const extreme = report(book({ from: '2023-12-30', flows: [], valuations: [val('2023-12-30', 1), val(usd.to, 100)] }));
assert.equal(extreme.returns.xirr, null);

const tx = { accountLabel: usd.account.toLowerCase(), currency: 'USD', market: null, symbol: null, quantity: null,
    occurredOn: '2023-01-15', amount: 200, type: 'deposit' };
const saved = createPortfolioTransactionImportSnapshot({ transactions: [
    { ...tx, id: '1' }, { ...tx, id: '2', currency: 'MYR' }, { ...tx, id: '3', accountLabel: 'Other' },
    { ...tx, id: '4', occurredOn: usd.from }, { ...tx, id: '5', occurredOn: '2024-01-01' },
    { ...tx, id: '6', type: 'fee' }, { ...tx, id: '7', type: 'dividend', market: 'US', symbol: 'AAPL', amount: 10 },
] }, 'Test');
const ledger = book({ flows: 'ledger' }, () => saved);
assert.deepEqual(report(ledger).returns, full.returns);
assert.equal(report(ledger).dividend, 1000);
assert.equal(report(book({ flows: 'ledger', complete: false }, () => saved)).returns, null);
assert.throws(() => book({ flows: 'ledger' }), /No matching/);
assert.throws(() => book({ flows: 'ledger', account: 'Missing' }, () => saved), /No matching/);
assert.throws(() => readPerformance('!'), /Invalid JSON/);
assert.throws(() => readPerformance(JSON.stringify([usd]).replace('"complete":true', '"complete":false,"complete":true')), /Duplicate JSON/);
assert.equal(book({ account: 'Account: "Alpha"' }).account, 'Account: "Alpha"');
assert.throws(() => readPerformance(' '.repeat(performanceFileLimit + 1)), /512/);
assert.throws(() => read([usd, usd]), /one account/);
for (const invalid of [
    { extra: true }, { complete: undefined }, { complete: 'true' }, { basis: 'estimated' }, { currency: 'EUR' },
    { from: '2022-02-29' }, { to: '2030-01-01' }, { from: usd.to }, { flows: null },
    { valuations: [...usd.valuations, usd.valuations[0]] }, { flows: [usd.flows[0], usd.flows[0]] },
    { benchmark: { ...usd.benchmark, levels: [val(usd.from, 0), val(usd.to, 110)] } },
    ...[{ amount: -1 }, { amount: 0.001 }, { amount: '20' }, { amount: 1e15 }, { type: 'buy' },
        { date: usd.from }, { date: '2024-01-01' }, { currency: 'MYR' }].map(change => ({ flows: [{ ...usd.flows[0], ...change }] })),
]) assert.throws(() => book(invalid));
// The rendered download must remain a usable, unconfirmed template. Opening the panel needs no ledger.
const fileName = 'src/components/v9/V10DatedPerformance.tsx';
const { outputText, diagnostics } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
assert.deepEqual(diagnostics, []);
const component = {};
new Function('require', 'exports', outputText)(id => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return runtime;
    if (id === '@/lib/portfolio/dated-performance') return performance;
    if (id === '@/lib/portfolio/transactions-client') return { loadPortfolioTransactionSnapshot: () => assert.fail('Ledger read') };
    assert.ok(id.endsWith('.module.css'), id);
    return { default: {} };
}, component);
const html = renderToStaticMarkup(React.createElement(component.V10DatedPerformance));
assert.doesNotMatch(html, /Time-weighted return/);
const template = readPerformance(decodeURIComponent(html.match(/href="data:application\/json;charset=utf-8,([^"]+)"/)[1]));
assert.equal(template.length, 2);
assert.ok(template.every(item => !item.complete && report(item).returns === null));
console.log('PASS V10.39 dated performance, calendar boundaries, exact flows, returns, ledger isolation and template');
