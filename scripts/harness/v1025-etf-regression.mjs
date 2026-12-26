import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { parseEtfCsv, etfSample, buildEtfExposure, etfAccounts } = load('src/lib/portfolio/etf-exposure.ts');
const { reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');
const today = '2025-04-02';
const parse = csv => parseEtfCsv(csv, today);
const [, first] = etfSample.split('\n');
const csv = etfSample + '\nUS,NEXT,USD,2025-03-31,n-port,Synthetic filing,US,DEMOA,10,pct';
const file = parse('\uFEFF' + csv.replaceAll('\n', '\r\n'));
assert.equal(file.funds.size, 2);
const fund = file.funds.get('US:DEMOETF');
assert.deepEqual([fund.mapped, fund.unmapped, fund.weights.size], [92.5, 5, 2]);
assert.equal(file.funds.get('US:NEXT').source, 'n-port');
for (const [bad, message] of [
    ['', /header/],
    [csv + '\n' + first.replace('DEMOA', 'demoa'), /Duplicate/],
    [csv.replace('2025-03-31', '2025-02-29'), /date/],
    [csv.replace('2025-03-31', '2025-04-03'), /date/],
    [csv.replace('2025-03-31', '2025-03-30'), /one holdings date/],
    [csv.replace('USD', 'MYR'), /Conflicting/],
    [csv.replace('USD', 'EUR'), /Currency/],
    [csv.replace('issuer', 'guessed'), /source/],
    [csv.replace('Synthetic example', ''), /source/],
    [csv.replace('DEMOA', 'DEMOETF'), /itself/],
    [csv.replace('DEMOA', '=1+1'), /unsupported/],
    [csv.replace('MY,1234', 'JP,1234'), /Market/],
    [csv.replace('12.5', '15.000001'), /exceeds/],
    [csv.replace('pct', 'fraction'), /pct/],
    [csv.replace('12.5', '-1'), /positive/],
    [csv.replace('12.5', '0'), /positive/],
    [csv.replace('12.5', '1e2'), /positive/],
    [csv.replace('12.5', '1.0000001'), /positive/],
    ['x'.repeat(1_000_001), /1 MB/],
]) assert.throws(() => parse(bad), message);
assert.equal(parse(csv.replace('12.5', '15')).funds.get('US:DEMOETF').mapped, 95);

const holding = (symbol, accountLabel = 'Core', currency = 'USD', market = 'US') =>
    ({ accountLabel, symbol, market, currency, quantity: 2, averageCost: 99 });
const holdings = [holding('DEMOETF'), holding('NEXT'), holding('DEMOA', 'core'), holding('OTHER'), holding('1234'),
    holding('DEMOA', 'Separate'), holding('DEMOETF', 'Core', 'MYR')];
const quote = (price, instrumentType = 'ETF') => ({ price, instrumentType, currency: 'USD', observedAt: '2025-04-02T01:00:00Z' });
const quotes = new Map([['US:DEMOETF', quote(200)], ['US:NEXT', quote(50)], ['US:DEMOA', quote(10, 'EQUITY')], ['US:OTHER', quote(15)]]);
const groups = etfAccounts(reconcilePortfolioHoldings({ holdings }, holdings, quotes));
assert.equal(groups.size, 3);
const core = groups.get('Core · USD');
const build = (input = file, positions = core, prices = quotes) => buildEtfExposure(input, positions, prices);
const report = build();
assert.deepEqual(report.issues, ['US:OTHER · Missing fund holdings']);
assert.equal(report.matched.size, 2);
const [overlap, indirect] = report.rows;
assert.deepEqual([overlap.target, overlap.direct.value, overlap.indirect, overlap.total], ['US:DEMOA', 20, 60, 80]);
assert.deepEqual(overlap.via.map(leg => leg.value), [50, 10]);
assert.deepEqual([indirect.target, indirect.direct, indirect.total], ['MY:1234', undefined, 320]);
assert.equal(build(file, groups.get('Separate · USD')).rows.length, 0);
assert.match(build(file, groups.get('Core · MYR')).issues.join(), /currency mismatch/);
assert.throws(() => build(file, [...core, ...groups.get('Separate · USD')]), /one account/);
const conflict = build(file, core, new Map([['US:DEMOETF', quote(200, 'EQUITY')]]));
assert.match(conflict.issues.join(), /Conflicting/);
assert.equal(conflict.rows[0].total, 30);
const nested = build(parse(csv.replace('MY,1234', 'US,NEXT')));
assert.equal(nested.rows.find(row => row.target === 'US:NEXT').total, 420);
assert.equal(nested.rows.find(row => row.target === 'US:DEMOA').total, 80, 'Never expand second-level units');
const noPrices = build(file, etfAccounts(reconcilePortfolioHoldings({ holdings }, [])).get('Core · USD'), new Map());
assert.equal(noPrices.rows[0].direct.issue, 'No saved match');
assert.equal(noPrices.rows[0].total, null);
assert.equal(noPrices.rows[0].via.length, 2);
assert.equal(build(parse(csv.replace('12.5', '0.000001'))).rows[0].via[0].percent, 0.000001);
const reprice = (key, change, input = file) => {
    const prices = new Map(quotes);
    prices.set(key, { ...prices.get(key), ...change });
    return build(input, etfAccounts(reconcilePortfolioHoldings({ holdings }, holdings, prices)).get('Core · USD'), prices).rows[0];
};
const mixed = reprice('US:DEMOA', { observedAt: '2025-04-01T20:00:00Z' });
assert.deepEqual([mixed.mixedDates, mixed.indirect, mixed.total], [true, 60, null]);
assert.equal(reprice('US:NEXT', { observedAt: '2025-04-01T20:00:00Z' }).indirect, null);
for (const change of [{ observedAt: null }, { observedAt: '2025-04-03' }, { observedAt: '2025-03-30' }, { currency: 'EUR' }, { price: null }]) {
    const row = reprice('US:DEMOETF', change);
    assert.ok(row.via[0].issue);
    assert.deepEqual([row.indirect, row.total], [null, null]);
}
assert.equal(reprice('US:DEMOA', { price: null }).total, null);
const earlier = parse(csv.replaceAll('2025-03-31', '2025-03-01'));
assert.equal(reprice('US:DEMOA', { observedAt: '2025-03-28' }, earlier).direct.issue, 'Stale price');
assert.equal(reprice('US:DEMOA', { observedAt: '2025-03-29' }, earlier).direct.issue, null);
const stale = build(parse(csv.replaceAll('2025-03-31', '2025-01-01')));
assert.deepEqual([stale.stale, stale.rows[0].indirect, stale.rows[0].total], [true, null, null]);
assert.equal(build(parse(csv.replaceAll('2025-03-31', '2025-01-02'))).stale, false);
console.log('V10.25 ETF import, coverage, dated overlap and account isolation passed.');
