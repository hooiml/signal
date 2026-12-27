import assert from 'node:assert/strict';
import { load } from './v1063-fixture.mjs';
import { trendFixture } from './v1082-fixture.mjs';
import { quarterlyQuestionFixture } from './v1086-fixture.mjs';

const { parseResearchSnapshotResponse: parse } = load('src/lib/research/snapshot-input.ts');
const {
    saveQuarterlyQuestion, readQuarterlyQuestions, evaluateQuarterlyQuestion, quarterlyInboxRow, updateQuarterReview,
} = load('src/lib/research/v1086-quarterly-questions.ts');
const savedAt = Date.parse('2026-11-20T01:00:00Z');
const checked = Date.parse('2026-12-02T01:00:00Z');
const iso = time => new Date(time).toISOString();
const saved = parse(quarterlyQuestionFixture(iso(savedAt)));
const history = (state = 'rollover', time = checked - 3600000 * 2) => parse(trendFixture(iso(time), state));
const late = history();
let raw = null;
const store = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
const draft = { text: 'Will sales growth turn positive?', direction: 'higher', metric: 'growth', threshold: 0 };
const [question] = saveQuarterlyQuestion(store, saved, draft, savedAt);
const [margin] = saveQuarterlyQuestion(store, saved, {
    text: 'Will the margin fall?', direction: 'lower', metric: 'margin',
}, savedAt + 1);
const before = raw;
const evaluate = (snapshot, item = question) => evaluateQuarterlyQuestion(item, snapshot, checked);
const result = evaluate(late);
assert.equal(late.quarterly.fiscalPeriod, 'Q1');
assert.equal(result.kind, 'missed'); // Latest growth is 10%, but the exact Q3 target is flat.
assert.equal(result.latest.value, 0);
assert.equal(result.latest.start, '2026-01-01');
assert.equal(result.latest.end, '2026-03-31');
assert.equal(result.latest.fetchedAt, '2026-12-01T23:00:00.000Z');
assert.equal(result.latest.accession, '0000000001-26-000005');
assert.equal(result.status, 'Checked later on 2026-12-02 UTC · criterion not met');
assert.equal(evaluate(late, margin).latest.value, 10);
assert.equal(evaluate(late, margin).kind, 'met');
assert.equal(evaluate(history('gaps')).latest.value, 0); // Annual filing with no standalone Q4.
assert.equal(evaluate(history('full')).latest.end, result.latest.end);
const edited = change => {
    const snapshot = structuredClone(late);
    const slot = snapshot.quarterlyTrend.quarters[1];
    change(slot.comparison, slot, snapshot);
    return snapshot;
};
for (const change of [
    (_, slot) => { slot.comparison = null; },
    (_, slot) => { slot.fiscalPeriod = 'Q2'; },
    pair => { pair.current.start = '2026-01-02'; },
    pair => { pair.cik = '0000000002'; },
    pair => { pair.revenueConcept = 'SalesRevenueNet'; },
    pair => { pair.current.form = '10-K'; },
    pair => { pair.current.filed = '2027-01-01'; },
    pair => { pair.prior.revenue = 0; },
    pair => { pair.current.accession = pair.prior.accession = question.baseline.accession; },
    pair => { pair.current.accession = pair.prior.accession = late.quarterly.current.accession; },
    pair => { pair.current.accession = pair.prior.accession = late.quarterlyTrend.quarters[2].comparison.current.accession; },
    (_, __, snapshot) => { snapshot.quote.classification = null; },
    (_, __, snapshot) => { snapshot.symbol = 'MSFT'; },
    (_, __, snapshot) => { delete snapshot.quarterlyTrend; },
]) {
    const snapshot = edited(change);
    assert.equal(evaluate(snapshot).kind, 'unavailable', String(change));
    assert.equal(evaluate(snapshot).latest, null);
    assert.throws(() => updateQuarterReview(store, question, snapshot, 'review', checked));
}
assert.equal(evaluate(edited(pair => { pair.prior = null; }), margin).kind, 'met');
assert.equal(evaluate(edited(pair => { pair.current.operatingIncome = null; }), margin).kind, 'unavailable');
assert.equal(evaluateQuarterlyQuestion(question, late, checked + 3 * 86400000).kind, 'unavailable');
assert.equal(evaluateQuarterlyQuestion(question, history('rollover', savedAt), savedAt).kind, 'unavailable');
assert.equal(raw, before);

const [, reviewed] = updateQuarterReview(store, question, late, 'review', checked);
const later = checked + 86400000;
const revised = history('rollover', later);
revised.quarterlyTrend.quarters[1].comparison.current.revenue = 400;
assert.equal(evaluateQuarterlyQuestion(question, revised, later).kind, 'met');
const [, restored] = readQuarterlyQuestions(store, later);
assert.deepEqual(restored, reviewed);
assert.deepEqual(evaluateQuarterlyQuestion(restored, revised, later), result);
const frozen = quarterlyInboxRow(restored, revised, later);
assert.equal(frozen.group, 'Reviewed');
assert.deepEqual(frozen.result, result);
assert.throws(() => updateQuarterReview(store, restored, revised, 'review', later));
assert.throws(() => updateQuarterReview(store, question, revised, 'review', later));
const [, carried] = updateQuarterReview(store, restored, null, 'carry', later);
const row = quarterlyInboxRow(carried, revised, later);
assert.deepEqual(row.question.target, { fiscalPeriod: 'Q4', start: '2026-04-01' });
assert.equal(row.question.baseline.value, 0);
assert.equal(row.history[0].status, result.status);
assert.equal(row.result.kind, 'met');
assert.equal(row.result.latest.form, '10-K');
assert.deepEqual(evaluateQuarterlyQuestion(carried, revised, later), result);
const [, undone] = updateQuarterReview(store, carried, null, 'undo', later);
assert.deepEqual(undone, restored);
updateQuarterReview(store, undone, null, 'undo', later);
assert.equal(raw, before);

// A V10.87 review without the optional history marker stays frozen in both views.
const next = parse(quarterlyQuestionFixture(iso(checked), 'next'));
const [, legacy] = updateQuarterReview(store, question, next, 'review', checked);
assert.equal(Object.hasOwn(legacy.reviews[0], 'checkedLater'), false);
assert.equal(evaluate(late, legacy).latest.value, 20);
assert.equal(quarterlyInboxRow(legacy, late, checked).result.status, 'New quarter · criterion met');
legacy.reviews[0].checkedLater = 'yes';
assert.throws(() => readQuarterlyQuestions({ getItem: () => JSON.stringify([legacy]) }, checked));
console.log('V10.96 exact delayed quarters, gaps, frozen reviews, carry and undo passed.');
