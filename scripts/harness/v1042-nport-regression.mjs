import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { nportFixture } from './v1042-nport-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseEtfCsv, compareEtfWeights, buildEtfExposure } = load('src/lib/portfolio/etf-exposure.ts');
const { reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');

await nportFixture(async ({ latest, earlier, log, run, tsv, lots }) => {
    const parse = text => parseEtfCsv(text, '2025-06-02');
    const file = parse(latest);
    const previous = parse(earlier);
    const fund = 'US:DEMOETF';
    const peer = 'US:NEXT';
    const compare = prior => compareEtfWeights(file, fund, peer, prior);
    assert.doesNotMatch(latest + log, /OMIT-ME|ZZ0000000001|UNKNOWN|DUPE/);
    assert.match(log, /1 nonpositive or blank/);
    assert.equal(file.asOf, '2025-03-31');
    assert.equal(file.funds.get(fund).reference, 'S000000001 C000000001 0000000001-25-000002 filed 2025-05-29');
    assert.deepEqual([...file.funds.get(fund).weights], [['US:DEMOA', 12.5], ['US:DEMOB', 20], [peer, 10]]);
    assert.equal(file.funds.get(fund).unmapped, 35);
    const result = compare(previous);
    assert.deepEqual([result.shared, result.overlap, result.rows[0].change], [1, 10, 3]);
    assert.equal(result.rows[1].change, null);
    const reversed = compareEtfWeights(file, peer, fund, previous);
    assert.equal(reversed.issue, 'Fund absent from the earlier file.');
    assert.equal(reversed.overlap, result.overlap);
    const peerOnly = reversed.rows.find(item => item.target === 'US:DEMOB');
    assert.deepEqual([peerOnly.current, peerOnly.across, peerOnly.common, peerOnly.change], [undefined, 20, null, null]);
    assert.match(compare(file).issue, /earlier/);
    assert.match(compare(parse(earlier.replaceAll('S000000001', 'S000000003'))).issue, /series/);
    assert.match(compare(parse(earlier.replaceAll('C000000001', 'C000000003'))).issue, /class/);
    const identity = 'S000000001 C000000001';
    for (const incomplete of ['free text', 'S000000001', 'C000000001', identity + '-extra']) {
        const current = parse(latest.replaceAll(identity, incomplete));
        const prior = parse(earlier.replaceAll(identity, incomplete));
        const invalid = compareEtfWeights(current, fund, peer, prior);
        assert.match(invalid.issue, /series and class/);
        assert.ok(invalid.rows.every(item => item.before === undefined && item.change === null));
        assert.equal(invalid.overlap, result.overlap);
    }
    const issuer = text => parse(text.replaceAll(',n-port,', ',issuer,').replaceAll(identity, 'Issuer file'));
    assert.match(compare(issuer(earlier)).issue, /series and class/);
    assert.equal(compareEtfWeights(issuer(latest), fund, peer, issuer(earlier)).rows[0].change, 3);
    assert.match(compare(parse(earlier.replaceAll('USD', 'MYR'))).issue, /currency/);
    const holdings = ['DEMOETF', 'NEXT', 'DEMOA'].map(symbol => ({
        symbol, market: 'US', accountLabel: 'Core', currency: 'USD', quantity: 2, averageCost: 8,
    }));
    const quotes = new Map(holdings.map(({ symbol }, i) => ['US:' + symbol, {
        currency: 'USD', observedAt: '2025-06-02T16:00:00Z', price: [200, 50, 10][i], instrumentType: i === 2 ? 'EQUITY' : 'ETF',
    }]));
    const positions = reconcilePortfolioHoldings({ holdings }, holdings, quotes);
    const exposure = data => buildEtfExposure(data, positions, quotes).rows.find(row => row.target === 'US:DEMOA');
    const row = exposure(file);
    assert.deepEqual([row.direct.value, row.indirect, row.total], [20, 60, 80], 'Nested NEXT units must not expand');
    assert.equal(exposure(previous).total, null);
    assert.throws(() => run('latest'), /EEXIST/);
    assert.throws(() => run('bad', '2025-02-28'), /No public report/);
    assert.throws(() => run('bad', '2025-03-31', 'UNKNOWN'), /unique SEC class/);
    await tsv('FUND_REPORTED_HOLDING', [...lots, lots[2]]);
    assert.throws(() => run('bad'), /ambiguous holding/);
    lots[2][2] = '100';
    await tsv('FUND_REPORTED_HOLDING', lots);
    assert.throws(() => run('bad'), /exceeds 100%/);
    lots[2][2] = 'NaN';
    await tsv('FUND_REPORTED_HOLDING', lots);
    assert.throws(() => run('bad'), /Invalid PERCENTAGE/);
    await tsv('IDENTIFIERS', [['HOLDING_ID']]);
    await tsv('FUND_REPORTED_HOLDING', lots.slice(0, 1));
    assert.throws(() => run('bad'), /unique columns/);
});
console.log('V10.42 SEC TSV normalization, coverage, comparisons and exposure passed.');
