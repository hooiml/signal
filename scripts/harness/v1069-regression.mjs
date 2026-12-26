import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { bursaAnnualFixture } from '../qa/v1069-fixture.mjs';

const { compareBursa } = isolatedSnapshot().load('src/components/v9/bursa-sample.ts');
const now = Date.parse('2026-09-17T08:00:00Z');
const originalNow = Date.now, originalFetch = globalThis.fetch;
const pairs = {
    Utilities: ['5347', '6742'],
    'Financial Services': ['1155', '1295'],
    'Telecommunications & Media': ['6947', '6012'],
};
async function run(edit = () => {}, sector = 'Utilities') {
    const codes = pairs[sector], reads = [];
    globalThis.fetch = async url => {
        reads.push(url);
        const code = url.split('/').at(-1).split('?')[0];
        const response = bursaAnnualFixture(code, now);
        if (code === codes[1]) edit(response.data, response.data.fundamentals, response.data.fundamentals.history[0]);
        return Response.json(response);
    };
    const result = await compareBursa(sector, new AbortController().signal);
    assert.deepEqual(reads, codes.map(code => '/api/research/symbol/' + code + '?market=MY&benchmark=defer'));
    return result;
}
try {
    Date.now = () => now;
    for (const sector of Object.keys(pairs)) {
        const { financials } = await run(undefined, sector);
        assert.equal(financials.end, '2025-12-31');
        assert.equal(financials.prior, '2024-12-31');
        assert.deepEqual(financials.rows[0], { label: 'Revenue growth', values: ['12%', '-5%'] });
        assert.deepEqual(financials.rows.slice(1), sector === 'Financial Services'
            ? [{ label: 'Net income', values: ['MYR 8 million', 'MYR -1 million'] }]
            : [{ label: 'Operating margin', values: ['10%', '-2%'] }, { label: 'Debt / cash', values: ['0.00×', '3.00×'] }]);
    }
    for (const edit of [
        s => s.market = 'US', s => s.symbol = '5347', s => s.quote.name = 'Unknown',
        s => s.quote.classification.instrumentType = 'ETF', s => s.fetchedAt = '2026-09-17T08:05:00Z',
    ]) {
        const result = await run(edit);
        assert.ok(result.gap && !('financials' in result));
    }
    for (const [edit, reason] of [
        [s => s.quote.price = null, /no confirmed MYR price/],
        [s => s.quote.currency = 'USD', /no confirmed MYR price/],
        [s => s.quote.observedAt = null, /invalid quote date/],
        [s => s.quote.observedAt = '2026-09-12T00:00:00Z', /old or invalid quote date/],
        [s => s.quote.observedAt = '2026-09-16T15:59:59Z', /Quote dates differ/],
    ]) {
        const result = await run(edit);
        assert.match(result.gap, reason);
        assert.ok(!('prices' in result));
        assert.equal(result.financials.end, '2025-12-31');
        assert.deepEqual(result.financials.rows[0].values, ['12%', '-5%']);
    }
    const bothGaps = await run((s, _, row) => {
        s.quote.price = null;
        row.currency = 'USD';
    });
    assert.match(bothGaps.gap, /no confirmed MYR price/);
    assert.match(bothGaps.financials.issue, /annual figures in MYR/);
    for (const [edit, reason] of [
        [s => s.quote.classification.industry = null, /industry/],
        [s => s.quote.classification.sector = 'Financial Services', /sector/],
        [s => s.quote.classification.industry = 'Utilities - Diversified', /Industries differ/],
        [(_, f, row) => row.currency = 'USD', /MYR/],
        [(_, f, row) => row.source = 'SEC EDGAR', /Yahoo Finance/],
        [(_, f) => f.history = [], /annual/],
        [(_, f) => f.reportingPeriod = '2024-12-31', /annual/],
        [(_, f, row) => f.reportingPeriod = row.reportingPeriod = '2026-12-31', /annual/],
        [(_, f, row) => f.reportingPeriod = row.reportingPeriod = '2025-02-30', /annual/],
        [(_, f, row) => f.reportingPeriod = row.reportingPeriod = '2025-06-30', /Fiscal year ends differ/],
        [(_, f) => f.annualCurrencyMismatches = [{ reportingPeriod: '2026-06-30', field: 'annualNetIncome', currency: 'USD', value: 1 }], /annual/],
    ]) {
        const result = await run(edit);
        assert.equal(result.prices.size, 2);
        assert.match(result.financials.issue, reason);
        assert.match(result.financials.dates, /5347 2025-12-31/);
        if (result.financials.issue.includes('ends differ')) assert.match(result.financials.dates, /6742 2025-06-30/);
        assert.ok(!result.financials.rows);
    }
    const bank = await run((_, f) => {
        f.annualCurrencyMismatches = [{ reportingPeriod: '2025-12-31', field: 'annualNetIncome', currency: 'USD', value: 1 }];
    }, 'Financial Services');
    assert.deepEqual(bank.financials.rows[1], { label: 'Net income', values: null });
    for (const [index, edit] of [
        [0, (_, f) => f.history.pop()],
        [0, (_, f) => f.history[1].currency = 'USD'],
        [0, (_, f, row) => row.comparisonPeriod = f.history[1].reportingPeriod = '2024-12-30'],
        [0, (_, f, row) => row.comparisonPeriod = f.history[1].reportingPeriod = '2023-12-31'],
        [0, (_, f, row) => row.comparisonRevenue = f.history[1].annualRevenue = 0],
        [0, (_, f, row) => row.comparableAnnual = false],
        [0, (_, f, row) => row.revenueGrowthPercent = f.revenueGrowthPercent = 22],
        [1, (_, f) => f.operatingMarginPercent = null],
        [2, (_, f, row) => f.cash = row.cash = 0],
        [2, (_, f, row) => f.debt = row.debt = -5],
        [2, (_, f) => f.metricProvenance.debt.reportingPeriods = ['2025-06-30']],
        [2, (_, f) => f.metricProvenance.cash.currency = 'USD'],
        [2, (_, f) => f.debt = 0],
    ]) {
        const { financials } = await run(edit);
        assert.equal(financials.rows[index].values, null);
        assert.equal(financials.rows.filter(row => row.values).length, 2);
    }
} finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
}
console.log('PASS V10.69 · three pairs, two reads each, bank exclusions, independent price and annual gaps, metric coverage');
