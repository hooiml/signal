import assert from 'node:assert/strict';
import { reviewFixture, reviewMarker } from '../qa/v1087-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { inboxReading } = load('src/lib/research/v10-research-inbox.ts');
const { clearQuestion, questionEvidence, questionKey, questionV2Key, readQuestions, saveQuestion } =
    load('src/lib/research/v10-research-questions.ts');
const { annualInboxRows, annualReviewKey, annualReviewLimit, changeAnnualReview, readAnnualReviews } =
    load('src/lib/research/v10-annual-reviews.ts');

const data = new Map();
const store = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, raw) => data.set(key, raw),
    removeItem: key => data.delete(key),
};
let now = Date.parse('2026-01-05T00:00:00Z');
const reading = (stage, market = 'US') => {
    const time = now - (stage === 'saved' ? 60000 : stage === 'amended' ? 0 : 10000);
    return inboxReading(parseResearchSnapshotResponse(reviewFixture(new Date(time).toISOString(), stage, market)), now);
};
function add(metric, threshold, market = 'US', direction = 'higher') {
    const saved = reading('saved', market);
    return saveQuestion(store, { market, symbol: saved.symbol, text: reviewMarker, metric, threshold, direction,
        baseline: questionEvidence(saved, metric) }, now - 20000).find(q => q.metric === metric && q.market === market);
}
const sales = add('revenue');
const cash = add('conversion', 50);
assert.equal(sales.savedAt, cash.savedAt);
now++;
const margin = add('margin', 0, 'MY', 'lower');
const originals = [data.get(questionKey), data.get(questionV2Key)];
const questions = () => readQuestions(store, now);
const reviews = (changed = false) => readAnnualReviews(store, questions(), now, changed);
const row = (question, current = reading('next', question.market), refreshed = new Map()) =>
    annualInboxRows([question], reviews(), [], current, refreshed)[0];
const update = (entry, action) => changeAnnualReview(store, entry, action, ++now);
const next = reading('next');
const amended = reading('amended');
assert.equal(row(sales, amended).reason, 'New period · criterion not met');
for (const visit of [null, reading('missing'), reading('revision'), reading('short'), reading('saved'),
    reading('next', 'MY'), { ...next, symbol: 'MSFT' }, { ...next, annualOrigin: next }]) {
    assert.throws(() => update(row(sales, visit), 'review'));
}
assert.throws(() => update(row(sales, next, new Map([['US:AAPL', null]])), 'review'));
assert.throws(() => update(row(sales), 'carry'));
assert.equal(data.has(annualReviewKey), false);
const open = row(sales);
assert.throws(() => changeAnnualReview({ ...store, setItem() { throw new Error('quota'); } }, open, 'review', now), /quota/);
assert.equal(data.has(annualReviewKey), false);
update(open, 'review');
assert.throws(() => update(open, 'review'), /changed/);
const frozen = row(sales, amended);
assert.equal(frozen.group, 'Reviewed');
assert.equal(frozen.reason, 'Criterion met');
assert.equal(frozen.latest.value, 1100);
assert.deepEqual(frozen.question.baseline, sales.baseline);
assert.equal(row(sales, null).reason, frozen.reason);
assert.equal(row(cash).group, 'New comparable evidence');
update(row(cash), 'review');
update(row(margin), 'review');
assert.equal(row(margin).reason, 'Criterion met');
assert.equal(row(cash).reason, 'Criterion not met');
assert.equal(data.get(annualReviewKey).includes(reviewMarker), false);
update(frozen, 'carry');
assert.throws(() => update(frozen, 'carry'), /changed/);
assert.match(row(sales, amended).reason, /revised/);
assert.equal(row(sales).group, 'Unchanged evidence');
assert.deepEqual(row(sales).question.baseline, frozen.latest);
assert.deepEqual(row(sales).history[0].baseline, sales.baseline);
assert.equal(row(sales).history[0].met, true);
update(row(cash), 'carry');
assert.equal(row(cash).question.threshold, 50);
assert.equal(row(cash).question.baseline.value, 50);
assert.equal(row(margin).question.threshold, 0);
assert.deepEqual([data.get(questionKey), data.get(questionV2Key)], originals);

const good = data.get(annualReviewKey);
for (const raw of ['{', ' '.repeat(48001), '{}', JSON.stringify(Array(annualReviewLimit + 1).fill(null))]) {
    data.set(annualReviewKey, raw);
    assert.throws(() => reviews());
    assert.throws(() => update(frozen, 'carry'));
    assert.equal(data.get(annualReviewKey), raw);
}
for (const corrupt of [
    r => { r.met = false; }, r => { r.baseline.value++; }, r => { r.latest.currency = 'MYR'; },
    r => { r.latest.start = '2024-07-02'; }, r => { r.latest.fetchedAt = r.baseline.fetchedAt; },
    r => { r.latest.value = null; }, r => { r.carriedAt = sales.savedAt; }, r => { r.reviewedAt = '2099-01-01T00:00:00Z'; },
]) {
    const records = JSON.parse(good);
    corrupt(records[0]);
    data.set(annualReviewKey, JSON.stringify(records));
    assert.throws(() => reviews());
}
data.set(annualReviewKey, good);
update(row(sales), 'undo');
assert.equal(row(sales).group, 'Reviewed');
update(row(sales), 'undo');
assert.equal(row(sales, amended).reason, 'New period · criterion not met');
assert.equal(row(cash).history.length, 1);
const stale = row(margin);
clearQuestion(store, margin, now);
assert.throws(() => update(stale, 'carry'));
assert.equal(reviews(true).length, 1);
assert.equal(JSON.parse(data.get(annualReviewKey)).length, 1);

// Repeat a threshold test across consecutive years and fill the bounded history without evicting an outcome.
function following(year) {
    now = Date.parse(`${year}-09-05T00:00:00Z`);
    const timestamp = new Date(now).toISOString();
    return { ...next, visitedAt: timestamp, fetchedAt: timestamp, annual: { ...next.annual, period: `${year}-06-30`,
        incomeStart: `${year - 1}-07-01`, flowStart: `${year - 1}-07-01`, income: 100, flow: year === 2026 ? 60 : 55 } };
}
for (let i = 1; i < annualReviewLimit; i++) {
    const visit = following(2025 + i);
    assert.equal(row(cash, visit).reason, 'New period · criterion met');
    update(row(cash, visit), 'review');
    update(row(cash, visit), 'carry');
}
const full = data.get(annualReviewKey);
assert.throws(() => update(row(cash, following(2025 + annualReviewLimit)), 'review'), /full/);
assert.equal(data.get(annualReviewKey), full);
assert.equal(reviews()[0].met, false);
assert.deepEqual([data.get(questionKey), data.get(questionV2Key)], originals.map((raw, index) =>
    index ? JSON.stringify(JSON.parse(raw).filter(q => q.market === 'US')) : raw));
update(row(cash), 'undo');
update(row(cash), 'undo');
assert.equal(reviews().length, annualReviewLimit - 1);
clearQuestion(store, null, now);
assert.deepEqual(reviews(true), []);
assert.equal(data.size, 0);
console.log('V10.87 annual inbox review regressions passed.');
