import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { annualCashFlowFacts } from '../qa/v9-pr21-annual-fixture.mjs';

const { load } = isolatedSnapshot();
const navigation = load('src/components/v9/v9-navigation.ts');
const fileName = 'src/components/v9/V9ProfitAndCashFlow.tsx';
const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
const view = {};
const localRequire = createRequire(import.meta.url);
new Function('require', 'exports', outputText)(id => {
    if (id.endsWith('.module.css')) return { default: { statementTrack: 'statementTrack' } };
    if (id === './v9-navigation') return navigation;
    if (id.startsWith('@/')) return load(`src/${id.slice(2)}.ts`);
    return localRequire(id);
}, view);

function annual(year, annualNetIncome, freeCashFlow) {
    const start = `${year}-01-01`;
    return {
        reportingPeriod: `${year}-12-31`, source: 'SEC EDGAR', currency: 'USD',
        sourceUrl: 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json',
        annualNetIncome, netIncomePeriodStart: start, freeCashFlow,
        cashFlowInputs: { operatingStart: start, capitalStart: start, operatingCashFlow: freeCashFlow + 10, capitalExpenditure: 10 },
    };
}
const latest = annual(2025, 100, -50);
const prior = annual(2024, 0, 25);
const first = annual(2023, 50, 50);
function render(history, { v10 = true, market = 'US', annualCurrencyMismatches = [], summary = history[0],
    assessmentTime = Date.parse('2026-02-15T00:00:00Z') } = {}) {
    const snapshot = {
        market, symbol: 'ABC', fetchedAt: '2026-02-15T00:00:00Z',
        fundamentals: {
            history, annualCurrencyMismatches, source: summary?.source, reportingPeriod: summary?.reportingPeriod,
            annualNetIncome: summary?.annualNetIncome, freeCashFlow: summary?.freeCashFlow,
            annualRevenue: summary?.annualRevenue, grossMarginPercent: summary?.grossMarginPercent,
            operatingMarginPercent: summary?.operatingMarginPercent,
        },
    };
    return renderToStaticMarkup(createElement(navigation.V10Context.Provider, { value: v10 },
        createElement(view.V9ProfitAndCashFlow, { snapshot, assessmentTime })));
}
const bars = html => html.split('</section>')[0].match(/class="statementTrack"/g)?.length ?? 0;
const salesBars = html => html.split('</section>')[1]?.match(/class="statementTrack"/g)?.length ?? 0;
const html = render([latest, prior, first]);
assert.equal(bars(html), 6);
assert.match(html, /same USD scale across 3 consecutive years/);
assert.ok(html.includes(latest.sourceUrl));
assert.deepEqual([...html.matchAll(/<span style="width:([^"]+)"/g)].map(match => match[1]), [
    '50%;left:50%', '25%;left:25%', '0%;left:50%', '12.5%;left:50%', '25%;left:50%', '25%;left:50%',
]);
assert.equal(bars(render([latest, prior, first], { v10: false })), 0);
assert.equal(bars(render([latest, prior], { summary: { ...latest, annualNetIncome: 99 } })), 0);
assert.equal(bars(render([latest, prior, prior])), 0);
assert.equal(bars(render([{ ...latest, comparableAnnual: false }, prior])), 0);
assert.equal(bars(render([{ ...latest, comparisonPeriod: first.reportingPeriod }, prior])), 0);
const zeros = render([annual(2025, 0, 0), annual(2024, 0, 0)]);
assert.equal(zeros.match(/width:0%;left:50%/g)?.length, 4);
assert.equal(bars(render([latest, prior, { ...first, freeCashFlow: null }])), 4);
for (const row of [
    first, { ...prior, currency: 'EUR' }, { ...prior, source: 'Yahoo Finance' },
    { ...prior, annualNetIncome: null }, { ...prior, netIncomePeriodStart: '2024-01-02' },
    { ...prior, cashFlowInputs: { ...prior.cashFlowInputs, capitalStart: '2024-02-01' } },
]) assert.equal(bars(render([latest, row, annual(2022, 1, 2)])), 0);
const mismatch = render([latest, prior], {
    annualCurrencyMismatches: [{ reportingPeriod: '2025-06-30', field: 'annualNetIncome', currency: 'EUR', value: 99 }],
});
assert.equal(bars(mismatch), 0);
assert.match(mismatch, /EUR 99.*Incompatible currency/);
assert.match(render([]), /Annual history unavailable/);

const { parseSecCompanyFacts } = load('src/lib/research/sec-edgar.ts');
const facts = annualCashFlowFacts();
const gaap = facts.facts['us-gaap'];
gaap.NetIncomeLoss = structuredClone(gaap.Revenues);
const misaligned = render(parseSecCompanyFacts(facts).history);
assert.equal(bars(misaligned), 0, 'SEC capital spending starts a month late');
assert.equal(salesBars(misaligned), 3, 'Revenue is independent of the cash-flow inputs');
gaap.PaymentsToAcquirePropertyPlantAndEquipment.units.USD[0].start = '2025-01-01';
const sec = parseSecCompanyFacts(facts);
assert.equal(bars(render(sec.history, { summary: sec })), 6);

const { parseYahooFundamentalTimeseries } = load('src/lib/research/yahoo-fundamentals.ts');
const result = Object.entries({ annualTotalRevenue: 100, annualNetIncome: 30, annualFreeCashFlow: -5 }).map(([name, raw]) => ({
    meta: { type: [name] }, [name]: [2024, 2025].map(year => ({
        asOfDate: `${year}-12-31`, periodType: '12M', currencyCode: 'MYR', reportedValue: { raw },
    })),
}));
const { history } = parseYahooFundamentalTimeseries({ timeseries: { result } }, 'MYR');
const malaysia = render(history, { market: 'MY' });
assert.equal(bars(malaysia), 4);
assert.match(malaysia, /same MYR scale.*Yahoo Finance financials/);
const sales = [latest, prior, first].map((row, index) => ({
    ...row, annualRevenue: 100 - index * 10, grossMarginPercent: 40, operatingMarginPercent: [0, -20, 10][index],
}));
const trends = render(sales);
const futureSnapshot = render(sales, { assessmentTime: Date.parse('2026-02-14T23:45:00Z') });
assert.equal(bars(futureSnapshot), 0);
assert.equal(salesBars(futureSnapshot), 0);
assert.equal(salesBars(trends), 9);
assert.match(trends, /Revenue and margins.*Revenue in USD.*-20%<span.*?width:25%;left:25%/);
assert.equal(salesBars(render(sales, { v10: false })), 0);
assert.equal(salesBars(render([sales[0], { ...sales[1], operatingMarginPercent: null }, sales[2]])), 6);
assert.equal(salesBars(render([sales[0], { ...sales[1], currency: 'MYR' }, sales[2]])), 0);
assert.equal(salesBars(render([sales[0], sales[2]])), 0);
assert.equal(salesBars(render(sales, { summary: { ...sales[0], grossMarginPercent: 30 } })), 6);
assert.equal(salesBars(render(sales, { summary: { ...sales[0], annualRevenue: 91 } })), 0);
const extended = render([...sales, ...[2022, 2021].map(year => ({ ...sales[2], ...annual(year, 25, 40) }))]);
assert.equal(bars(extended), 6);
assert.equal(salesBars(extended), 15);
assert.equal(salesBars(malaysia), 2);
console.log('Statement trend regression passed');
