import assert from 'node:assert/strict';
import { questionFixture } from '../qa/v1061-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { readResearchSnapshot } = load('src/components/shared/read-research-snapshot.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { readListingVisits } = load('src/lib/research/v10-listing-visit.ts');
const { questionEvidence, readQuestions, saveQuestion, clearQuestion, questionKey } = load('src/lib/research/v10-research-questions.ts');
const { inboxListings, inboxReading, inboxRows, statementAnchor } = load('src/lib/research/v10-research-inbox.ts');

const now = Date.parse('2026-01-05T00:00:00Z');
const fixture = (stage, market = 'US') => questionFixture(new Date(stage === 'saved' ? now - 86400000 : now).toISOString(), stage, market);
const reading = (stage, market) => inboxReading(parseResearchSnapshotResponse(fixture(stage, market)), now);
const data = new Map();
const store = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
};
const text = 'SyntheticPrivateQuestion';
let savedAt = now - 1000;
function add(market, metric, symbol = market === 'US' ? 'AAPL' : '1155') {
    return saveQuestion(store, { market, symbol, text, metric, direction: 'higher',
        baseline: questionEvidence(reading('saved', market), metric) }, ++savedAt)[0];
}
const sales = add('US', 'revenue');
const income = add('US', 'income');
const malaysia = add('MY', 'flow');
const alias = add('US', 'margin', '1155');
const original = data.get(questionKey);
const questions = readQuestions(store, now);
const listings = inboxListings(questions);
assert.deepEqual([...listings.values()], [
    { market: 'US', symbol: '1155' }, { market: 'MY', symbol: '1155' }, { market: 'US', symbol: 'AAPL' },
]);
assert.equal(inboxListings(['.', '..'].map(symbol => ({ ...sales, symbol }))).size, 0);
assert.equal(statementAnchor(sales.metric), 'v10-reported-revenue');
assert.equal(statementAnchor(alias.metric), 'v10-annual-margins');
assert.equal(statementAnchor(malaysia.metric), 'v9-profit-title');
assert.equal(statementAnchor(income.metric), 'v9-profit-title');

const next = reading('next');
const quote = reading('quote');
const visits = readListingVisits(JSON.stringify([reading('quote', 'MY'), quote]), now);
const grouped = inboxRows(questions, visits, next, new Map());
assert.deepEqual(grouped.map(row => row.group), [
    'Missing coverage', 'Unchanged evidence', 'New comparable evidence', 'New comparable evidence',
]);
assert.match(grouped[2].reason, /criterion not met/);
assert.match(grouped[3].reason, /criterion met/);
assert.equal(grouped[3].latest.value, 1100);
const row = (current, refresh = new Map()) => inboxRows([sales], [], current, refresh)[0];
const cold = row(null);
assert.equal(cold.group, 'Missing coverage');
assert.match(cold.reason, /No reading in this tab/);
assert.equal(row(null, new Map([['US:AAPL', next]])).group, 'New comparable evidence');
assert.equal(row(quote).group, 'Unchanged evidence');
assert.equal(row({ ...next, annual: { ...next.annual, revenue: 1000 } }).group, 'New comparable evidence');
assert.match(row(reading('revision')).reason, /revised/);
for (const gap of [null, reading('missing'), reading('short'), reading('revision'), reading('next', 'MY'),
    { ...next, annualOrigin: quote }, { ...next, fetchedAt: sales.baseline.fetchedAt },
    { ...next, annual: { ...next.annual, revenueStart: '2024-07-02' } }]) {
    assert.equal(row(gap).group, 'Missing coverage');
}
const unknown = fixture('next');
delete unknown.data.quote.classification;
assert.equal(row(inboxReading(parseResearchSnapshotResponse(unknown), now)).group, 'Missing coverage');
const stale = fixture('next');
stale.data.fetchedAt = new Date(now - 3 * 86400000).toISOString();
assert.equal(inboxReading(parseResearchSnapshotResponse(stale), now).annual, null);
assert.equal(row(quote, new Map([['US:AAPL', next]])).group, 'New comparable evidence');
assert.match(row(next, new Map([['US:AAPL', reading('saved')]])).reason, /older reading/);
assert.equal(row(next, new Map([['US:AAPL', null]])).group, 'Missing coverage');
assert.equal(row(quote, new Map([['MY:AAPL', next]])).group, 'Unchanged evidence');
for (const [direction, threshold, met] of [
    ['higher', 1050, true], ['higher', 1100, false], ['lower', 1150, true], ['lower', 1100, false],
]) {
    const [result] = inboxRows([{ ...sales, direction, threshold }], [], next, new Map());
    assert.equal(result.group, 'New comparable evidence');
    assert.equal(result.reason, met ? 'New period · criterion met' : 'New period · criterion not met');
}

const originalFetch = globalThis.fetch;
const calls = [];
try {
    let payload = fixture('next', 'MY');
    globalThis.fetch = async (url, init) => {
        calls.push(url);
        assert.equal(init.body, undefined);
        assert.doesNotMatch(JSON.stringify(init), /SyntheticPrivateQuestion/);
        return Response.json(payload);
    };
    const { market, symbol } = listings.get('MY:1155');
    const read = () => readResearchSnapshot(symbol, market, new AbortController().signal);
    const refreshed = new Map([['MY:1155', inboxReading(await read(), now)]]);
    assert.deepEqual(calls, ['/api/research/symbol/1155?market=MY&benchmark=defer']);
    const result = inboxRows(questions, visits, next, refreshed);
    assert.equal(result[1].group, 'New comparable evidence');
    assert.deepEqual(result.filter((_, i) => i !== 1), grouped.filter((_, i) => i !== 1));
    payload = fixture('next');
    await assert.rejects(read, /did not match/);
    payload = { success: true, data: {} };
    await assert.rejects(read);
} finally {
    globalThis.fetch = originalFetch;
}
assert.equal(data.get(questionKey), original);
assert.equal(inboxListings(clearQuestion(store, sales.savedAt, now)).size, 3);
assert.equal(inboxListings(clearQuestion(store, income.savedAt, now)).size, 2);
assert.deepEqual(inboxRows(clearQuestion(store, null, now), visits, next, new Map()), []);
assert.equal(data.size, 0);
console.log('V10.74 research inbox regressions passed.');
