import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { questionFixture } from '../qa/v1061-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { parseSecCompanyFacts } = load('src/lib/research/sec-edgar.ts');
const { listingVisitReading, readListingVisits } = load('src/lib/research/v10-listing-visit.ts');
const { questionKey, questionLimit, questionEvidence, compareQuestion, readQuestions, saveQuestion, clearQuestion } =
    load('src/lib/research/v10-research-questions.ts');
const now = Date.parse('2026-01-05T00:00:00Z');
const reading = (stage, market = 'US') => {
    const time = stage === 'saved' ? now : now + 86400000;
    const snapshot = parseResearchSnapshotResponse(questionFixture(new Date(time).toISOString(), stage, market));
    return listingVisitReading(snapshot, true, time, null);
};
const shortDuration = reading('short');
const secShortFact = { start: '2024-08-05', end: '2025-06-30', val: 1100, fp: 'FY', form: '10-K', filed: '2025-08-15' };
const secHistory = parseSecCompanyFacts({ facts: { 'us-gaap': {
    Revenues: { units: { USD: [secShortFact] } },
    OperatingIncomeLoss: { units: { USD: [{ ...secShortFact, val: 110 }] } },
} } });
assert.equal(secHistory.history[0].annualRevenuePeriodStart, secShortFact.start);
assert.equal(secHistory.history[0].operatingMarginPercent, 10);
const shortResponse = questionFixture(shortDuration.fetchedAt, 'short');
shortResponse.data.fundamentals = secHistory;
const secSnapshot = parseResearchSnapshotResponse(shortResponse);
const secVisit = listingVisitReading(secSnapshot, true, Date.parse(shortDuration.visitedAt), null);
assert.equal(secVisit.annual.revenueStart, secShortFact.start);
assert.equal(readListingVisits(JSON.stringify([secVisit]), Date.parse(secVisit.visitedAt))[0].annual.revenueStart, secShortFact.start);
const storage = new Map([['unrelated', 'keep']]);
const store = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, data) => storage.set(key, data),
    removeItem: key => storage.delete(key),
};
const first = reading('saved');
const next = reading('next');
const input = (visit, metric = 'revenue', direction = 'higher') => ({
    market: visit.market, symbol: visit.symbol, text: 'Will sales grow?', metric, direction,
    baseline: questionEvidence(visit, metric),
});
assert.deepEqual(readQuestions(store, now), []);
assert.equal(storage.size, 1);
const [question] = saveQuestion(store, { ...input(first), quote: 'excluded', notes: 'private' }, now);
const prior = storage.get(questionKey);
assert.equal(question.baseline.start, '2023-07-01');
assert.doesNotMatch(prior, /quote|price|private|notes|earnings/);
assert.deepEqual(readQuestions(store, now), [question]);
const compare = (current, saved = question) => compareQuestion(saved, current);
const quote = reading('quote');
assert.notEqual(first.price.value, quote.price.value);
assert.match(compare(quote).status, /Waiting/);
assert.match(compare(reading('revision')).status, /Same period.*unverified/);
assert.match(compare(reading('missing')).status, /Unverified/);
assert.match(compare({ ...next, fetchedAt: first.fetchedAt }).status, /same retrieval time/);
assert.match(compare({ ...next, fetchedAt: '2025-12-15T00:00:00Z' }).status, /older/);
assert.equal(compare(next).status, 'New period · criterion met');
assert.equal(compare(next).latest.value, 1100);
assert.equal(question.baseline.value, 1000);
assert.equal(compare(next, { ...question, direction: 'lower' }).status, 'New period · criterion not met');
for (const metric of ['revenue', 'margin']) {
    const saved = { ...question, ...input(first, metric, 'higher') };
    assert.equal(questionEvidence(secVisit, metric), null);
    assert.match(compare(secVisit, saved).status, /Unverified/);
    assert.match(compare(shortDuration, saved).status, /Unverified/);
    assert.match(compare({ ...next, annual: { ...next.annual, revenueStart: '2024-07-02' } }, saved).status, /not consecutive/);
    assert.match(compare({ ...next, annual: { ...next.annual, revenueStart: null } }, saved).status, /Unverified/);
    assert.match(compare({ ...quote, annual: { ...quote.annual, revenueStart: '2023-07-02' } }, saved).status, /different fiscal span/);
    const legacy = { ...saved, baseline: { ...saved.baseline, start: null } };
    assert.throws(() => saveQuestion(store, legacy, now + 1));
    storage.set(questionKey, JSON.stringify([legacy]));
    assert.deepEqual(readQuestions(store, now), [legacy]);
    assert.match(compare(next, legacy).status, /saved figure needs a verified full-year span/);
    assert.deepEqual(clearQuestion(store, legacy.savedAt, now), []);
}
storage.set(questionKey, prior);
for (const changed of [{ market: 'MY' }, { symbol: 'MSFT' }, { symbol: 'AAPL.KL' }, { annual: null },
    { annualOrigin: first }]) assert.equal(compare({ ...next, ...changed }).latest, null);
for (const changed of [{ revenue: null }, { revenue: Infinity }, { currency: 'MYR' }, { source: 'Yahoo Finance' },
    { period: '2025-02-29' }, { period: '2026-06-30' }, { period: '2023-06-30' }, { period: '2025-01-01' }]) {
    assert.doesNotMatch(compare({ ...next, annual: { ...next.annual, ...changed } }).status, /criterion/);
}
const result = (metric, value) => compare({ ...next, annual: { ...next.annual, [metric]: value } },
    { ...question, ...input(first, metric, 'lower') });
assert.match(result('margin', -2).status, /criterion met/);
assert.match(result('income', 0).status, /criterion met/);
assert.match(result('flow', 100).status, /criterion not met/);
assert.match(compare({ ...next, annual: { ...next.annual, flowStart: '2024-07-02' } },
    { ...question, ...input(first, 'flow') }).status, /unverified/);
assert.equal(storage.get(questionKey), prior, 'Revisits never rewrite the saved baseline or resolve a question');
const [other] = saveQuestion(store, input(reading('saved', 'MY'), 'income', 'lower'), now + 1);
assert.equal(other.baseline.currency, 'MYR');
assert.equal(other.baseline.source, 'Yahoo Finance');
assert.match(compare(reading('next', 'MY'), other).status, /criterion met/);
assert.deepEqual(clearQuestion(store, question.savedAt, now + 1), [other]);
assert.throws(() => clearQuestion({ ...store, removeItem() { throw Error('blocked'); } }, null, now));
assert.throws(() => saveQuestion({ ...store, setItem() { throw Error('full'); } }, input(first), now + 2));
assert.deepEqual(readQuestions(store, now + 2), [other]);
for (let i = 2; i <= questionLimit; i++) saveQuestion(store, input(first), now + i);
assert.throws(() => saveQuestion(store, input(first), now + 100));
assert.equal(readQuestions(store, now + 100).length, questionLimit);
for (const bad of [{ text: ' ' }, { text: 'x'.repeat(241) }, { market: 'UK' }, { symbol: 'AAPL&x' },
    { savedAt: '2026-02-29T00:00:00Z' }, { savedAt: next.visitedAt }, { direction: 'any' }, { metric: 'price' },
    { baseline: { ...question.baseline, value: null } }, { baseline: { ...question.baseline, period: '2027-06-30' } }]) {
    storage.set(questionKey, JSON.stringify([{ ...question, ...bad }]));
    assert.throws(() => readQuestions(store, now));
}
storage.set(questionKey, '{');
assert.throws(() => saveQuestion(store, input(first), now));
assert.equal(storage.get(questionKey), '{');
clearQuestion(store, null, now);
assert.deepEqual([...storage], [['unrelated', 'keep']]);
console.log('V10.61 research question regressions passed.');
