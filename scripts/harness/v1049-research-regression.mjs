import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { discoveryFixture } from './discover-rankings-fixture.mjs';
import { researchSnapshotFixture } from './research-read-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { discoveryOrigin, researchScan, releaseResearchScan } = load('src/components/v9/discover-research-origin.ts');
const { scanControls, scanReturn } = load('src/components/v9/discover-scan-navigation.ts');
const { nextResearchReading, listingCheckWarnings } = load('src/lib/research/v10-research-reading.ts');
const { verifiedResearchInstrument } = load('src/lib/research/instrument-classification.ts');
const params = new URLSearchParams('sector=Technology&scanMarket=MY&fromScan=trending&scanRow=AAPL&idea=quality');
const scope = JSON.stringify(['MY', 'trending', scanControls(params)]);
const row = structuredClone(discoveryFixture.data.candidates[0]);
const origin = discoveryOrigin({ row, generatedAt: discoveryFixture.data.generatedAt, group: 'Leaders',
    list: 'Trending', warnings: [], gaps: [], rank: 1, earningsPending: false });
discoveryOrigin.remember(scope, origin);
row.reasons[0] = 'Replacement scan';
assert.equal(researchScan(scope, 'US', 'AAPL').reasons[0], discoveryFixture.data.candidates[0].reasons[0]);
assert.equal(researchScan(scope, 'MY', 'AAPL'), undefined);
assert.equal(researchScan(scope, 'US', 'MSFT'), undefined);
assert.equal(researchScan(scope + 'changed', 'US', 'AAPL'), undefined);
assert.deepEqual(scanReturn(params, 'US', 'AAPL', true).discover,
    { sector: 'Technology', discover: 'trending', market: 'MY', scanRow: 'AAPL' });
releaseResearchScan(origin);
assert.equal(researchScan(scope, 'US', 'AAPL'), undefined);
discoveryOrigin.remember(scope, { ...origin, generatedAt: '2026-02-31T00:00:00Z' });
assert.equal(researchScan(scope, 'US', 'AAPL'), undefined);

const now = Date.parse('2026-12-15T12:00:00Z');
const date = days => new Date(now - days * 86_400_000).toISOString();
const initial = { snapshot: null, checkedAt: 0 };
const snapshot = structuredClone(researchSnapshotFixture.data);
snapshot.fetchedAt = date(0);
snapshot.valuation.priceEarnings = 31.2;
const classification = { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: 'Technology',
    industry: 'Hardware', retrievedAt: date(1) };
Object.assign(snapshot.quote, { classification, instrumentType: 'EQUITY' });
const read = (previous, result) => nextResearchReading(previous, result, now, true);
const verified = read(initial, snapshot);
const instrument = reading => verifiedResearchInstrument(reading.snapshot.quote, reading.checkedAt);
assert.equal(instrument(verified), 'EQUITY');
assert.equal(verified.lastVerified, '2026-12-14');
for (const [patch, reason] of [
    [{ classification: null }, /exact listing/],
    [{ instrumentType: null }, /quote did not/],
    [{ classification: { ...classification, retrievedAt: date(3) } }, /expired.*2026-12-12/],
    [{ classification: { ...classification, retrievedAt: date(-1) } }, /date could not/],
    [{ classification: { ...classification, instrumentType: 'ETF' } }, /EQUITY.*ETF/],
    [{ instrumentType: 'ETF' }, /ETF.*EQUITY/],
]) {
    const result = { ...snapshot, quote: { ...snapshot.quote, ...patch } };
    const failed = read(verified, result);
    assert.match(failed.issue, reason);
    assert.equal(failed.lastVerified, verified.lastVerified);
    assert.equal(instrument(failed), 'unknown');
    assert.equal(failed.snapshot.valuation.priceEarnings, null);
    assert.equal(read(initial, result).lastVerified, undefined);
    const retry = structuredClone(snapshot);
    retry.valuation.priceEarnings = null;
    const recovered = read(failed, retry);
    assert.equal(instrument(recovered), 'EQUITY');
    assert.equal(recovered.snapshot.valuation.priceEarnings, null);
    assert.equal(recovered.issue, undefined);
}
assert.equal(instrument(read(initial, { ...snapshot, quote: { ...snapshot.quote,
    instrumentType: 'ETF', classification: { ...classification, instrumentType: 'ETF' } } })), 'ETF');
assert.match(read(initial, { ...snapshot, fetchedAt: date(3) }).issue, /two days/);
for (const result of [null, { ...snapshot, fetchedAt: date(1) }]) {
    const failed = read(verified, result);
    assert.equal(failed.snapshot.chart, snapshot.chart);
    assert.equal(failed.snapshot.valuation.priceEarnings, null);
    assert.equal(verified.snapshot.valuation.priceEarnings, 31.2);
    assert.equal(instrument(failed), 'unknown');
    assert.equal(instrument(verified), 'EQUITY');
}
assert.equal(nextResearchReading(verified, { ...snapshot, fetchedAt: date(1) }, now, false).snapshot, snapshot);

// Model the normal cache as a separate store that retains its miss after the provider recovers.
let clock = now;
let appleAvailable = false;
const searches = [];
const dailyCache = new Map();
const apple = { symbol: 'AAPL', market: 'US', instrumentType: 'EQUITY', sector: 'Technology', industry: 'Hardware' };
const mocks = {
    'next/cache': { revalidateTag: (tag, options) => {
        assert.deepEqual(options, { expire: 0 });
        dailyCache.delete(tag.replace(/^research-classification:/, ''));
    }, unstable_cache: (lookup, _, options) => async (symbol, market) => {
        const key = `${market}:${symbol}`;
        assert.deepEqual(options.tags, ['research-classification:' + key]);
        if (!dailyCache.has(key)) dailyCache.set(key, await lookup(symbol, market));
        return dailyCache.get(key);
    } },
    './security-search': { searchSecurities: async (symbol, market) => {
        searches.push(`${market}:${symbol}`);
        if (symbol === 'FAIL') throw new Error('Internal provider detail');
        if (symbol === '1155.KL' && market === 'MY') return [{ ...apple, symbol, market, sector: 'Financial Services' }];
        if (symbol === 'AAPL' && !appleAvailable) return [];
        return [apple];
    } },
};
function fixtureModule(file, imports) {
    const exports = {};
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const require = id => imports[id] ?? load('src/lib/research/' + id + '.ts');
    class FixtureDate extends Date {
        constructor(value = clock) { super(value); }
        static now() { return clock; }
    }
    new Function('require', 'exports', 'Date', code)(require, exports, FixtureDate);
    return exports;
}
const security = fixtureModule('src/lib/research/security-classification.ts', mocks);
const lookup = security.getSecurityClassification;
// Run the real client reader, route and snapshot assembly with local transport and free-source fixtures.
const assembly = fixtureModule('src/lib/research/snapshot.ts', {
    './security-classification': security,
    './yahoo-research': { fetchYahooResearch: async () => ({ ...snapshot.quote, chart: snapshot.chart,
        technicals: snapshot.technicals, history: { closes: [], adjustedCloses: [], volumes: [] } }) },
    './sec-edgar': { fetchSecFundamentals: async () => snapshot.fundamentals },
});
const route = fixtureModule('src/app/api/research/symbol/[symbol]/route.ts', {
    'next/server': { NextResponse: Response }, '@/lib/research/snapshot': assembly,
});
const symbolRequest = (url, symbol) => route.GET(new Request('http://localhost' + url), { params: Promise.resolve({ symbol }) });
const { readResearchSnapshot } = fixtureModule('src/components/shared/read-research-snapshot.ts', {
    '@/lib/research/snapshot-input': load('src/lib/research/snapshot-input.ts'),
    './read-data': { readPolicies: { provider: {} } },
    './workspace-read': {
        snapshotUrl: load('src/components/shared/workspace-read.ts').snapshotUrl,
        readWorkspaceData: async url => {
            const response = await symbolRequest(url, url.match(/\/([^/]+)\?/)[1]);
            assert.equal(response.status, 200);
            return response.json();
        },
    },
});
const signal = new AbortController().signal;
const request = (symbol, market = 'US', retry = false) => readResearchSnapshot(symbol, market, signal, retry);
for (const option of ['=', '=force', '=Retry', '=retry&classification=retry', '=retry&classification=force']) {
    const response = await symbolRequest(`/api/research/symbol/AAPL?market=US&classification${option}`, 'AAPL');
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /Invalid classification option/);
}
assert.equal(searches.length, 0);
const missing = await request('AAPL');
assert.equal(missing.quote.classification, null);
assert.match(read(initial, missing).issue, /No usable classification/);
appleAvailable = true;
clock += 5_000;
const retries = await Promise.all(Array.from({ length: 10 }, () => request('AAPL', 'US', true)));
const recovered = retries[0].quote.classification;
assert.equal(dailyCache.has('US:AAPL'), false);
assert.deepEqual(recovered, { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: 'Technology',
    industry: 'Hardware', retrievedAt: new Date(clock).toISOString() });
assert.ok(retries.every(result => result.quote.classification.retrievedAt === recovered.retrievedAt));
assert.deepEqual(searches, ['US:AAPL', 'US:AAPL']);
assert.deepEqual((await request('AAPL')).quote.classification, recovered);
assert.equal(instrument(nextResearchReading(initial, await request('AAPL'), clock, true)), 'EQUITY');

const issueFor = async (symbol, reason) => {
    const result = await request(symbol, 'US', true);
    assert.equal(result.quote.classification, null);
    assert.equal(nextResearchReading(initial, result, clock, true).issue, reason);
    assert.ok(!result.warnings.includes('Internal provider detail'));
};
await issueFor('AAPL', listingCheckWarnings.throttled);
await issueFor('MSFT', 'No usable classification was returned for this exact listing.');
await issueFor('FAIL', listingCheckWarnings.provider);
await issueFor('FAIL', listingCheckWarnings.throttled);
assert.equal(await lookup('AAPL', 'MY'), null);
const maybank = await lookup('MAYBANK', 'MY', true);
assert.equal(maybank.sector, 'Financial Services');
assert.deepEqual(await lookup('1155.KL', 'MY'), maybank);
assert.deepEqual(searches, ['US:AAPL', 'US:AAPL', 'US:AAPL', 'US:MSFT', 'US:FAIL', 'MY:AAPL.KL', 'MY:1155.KL', 'MY:1155.KL']);

for (let i = 0; i < 12; i++) assert.equal(await lookup(`X${i}`, 'US', true), null);
await issueFor('SATURATED', listingCheckWarnings.saturated);
assert.equal(searches.length, 20);
clock += 30_000;
assert.deepEqual(await lookup('AAPL', 'US'), recovered);
assert.equal(searches.length, 20);
assert.equal(await lookup('SATURATED', 'US', true), null);
assert.equal(searches.length, 21);

// Two independent modules share only the daily cache. Both positive and negative retries supersede older reads.
const other = fixtureModule('src/lib/research/security-classification.ts', mocks).getSecurityClassification;
appleAvailable = false;
assert.equal(await other('AAPL', 'US', true), null);
assert.equal(await lookup('AAPL', 'US'), null);
assert.equal(searches.length, 23);
appleAvailable = true;
assert.equal((await lookup('AAPL', 'US', true)).instrumentType, 'EQUITY');
assert.equal((await other('AAPL', 'US')).instrumentType, 'EQUITY');
assert.equal((await lookup('AAPL', 'US')).instrumentType, 'EQUITY');
assert.deepEqual(await other('1155.KL', 'MY'), maybank);
assert.equal(searches.length, 25);
console.log('V10.49 scan handoff, failed classification, bounded retries and shared cache recovery passed offline.');
