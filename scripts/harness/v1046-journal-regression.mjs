import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { importJournal, mergeJournal, journalText, reviewQueue, breakdown, recurringMistakes, mistakeTags, dayAfter, journalBytes }
    = load('src/components/v9/decision-journal.ts');
const { discoveryOrigin } = load('src/components/v9/discover-research-origin.ts');
const { reviewFilePreview } = load('src/components/v9/discovery-review-file.ts');
const today = '2026-10-01';
const now = Date.parse(today + 'T21:00:00Z');
const empty = { entries: [], prices: [] };
const quote = (observedAt, price, symbol = 'ZZZZ') => ({ observedAt, price, symbol });
const entry = {
    symbol: 'ZZZZ', recordedAt: '2026-01-01', action: 'Buy', assessment: '', thesis: 'Private thesis',
    risks: 'Competition', confidence: 'High', target: 150, invalidation: 'Margin decline', reviewDate: '2026-04-01',
    strategy: 'Quality', mistakes: ['chasing'], reviewedOn: null,
};
const read = (...files) => importJournal(empty, files, now);
const file = (entries, prices = []) => journalText({ entries, prices });
const scan = date => discoveryOrigin({
    row: { symbol: 'BRK.B', price: date === '2026-01-01' ? 100 : 120, discoveryScore: 72,
        priceObservedAt: date + 'T19:00:00Z', reasons: [] },
    generatedAt: date + 'T20:00:00Z', group: 'Leaders', list: 'Trending', rank: 2,
    warnings: [], gaps: [], earningsPending: false,
});
const first = scan('2026-01-01');
const next = scan('2026-01-31');
const review = { assessment: 'Needs review', rationale: 'Legacy note' };
const original = reviewFilePreview(first, first, review, undefined, Date.parse('2026-01-01T21:00:00Z'));
const second = reviewFilePreview(first, next, review, JSON.parse(original), Date.parse('2026-01-31T21:00:00Z'));
const decisions = file([entry], [quote('2026-01-01', 80), quote('2026-01-30', 100), quote('2026-01-31', 800, 'OTHER')]);
const merged = read(original, second, decisions, decisions);
assert.equal(merged.entries.length, 3);
assert.equal(merged.prices.length, 5);
assert.equal(merged.entries[0].thesis, review.rationale);
assert.equal(merged.entries[0].assessment, review.assessment);
assert.equal(merged.entries[0].action, 'Review');
assert.deepEqual(read(journalText(merged)), merged);
assert.equal(reviewQueue(merged, today)[0].outcomes[0].change.toFixed(2), '20.00');
assert.equal(reviewQueue(merged, today)[2].outcomes[0].change, null);
const prices = file([], [quote('2026-01-31', 100), quote('2026-04-01', 60), quote('2026-06-30', 80)]);
const measured = read(decisions, prices);
assert.deepEqual(reviewQueue(measured, today)[0].outcomes.map(o => o.change), [25, -25, 0]);
assert.equal(dayAfter('2024-01-30', 30), '2024-02-29');
const stale = reviewFilePreview(first, first, review, undefined, Date.parse('2026-01-02T12:00:00Z'));
const later = file([], [quote('2026-01-02T12:00:01Z', 100, 'BRK.B'), quote('2026-01-02', 120, 'BRK.B'),
    quote('2026-02-01', 140, 'BRK.B')]);
assert.equal(reviewQueue(read(stale, later), today)[0].baseline, undefined);
const fresh = file([], [quote('2026-01-02T11:30:00Z', 112, 'BRK.B')]);
assert.equal(reviewQueue(read(stale, later, fresh), today)[0].outcomes[0].change, 25);
const upcoming = { ...entry, recordedAt: today, reviewDate: '2026-11-01', action: 'Avoid' };
const done = { ...entry, reviewedOn: '2026-04-02' };
const rows = reviewQueue(read(file([done, upcoming, { ...entry, symbol: 'WATCH', action: 'Watch', reviewDate: today }])), today);
assert.deepEqual(rows.map(row => row.status), ['Due', 'Upcoming', 'Reviewed']);
assert.ok(rows[1].outcomes.every(outcome => outcome.pending && outcome.change === null));
assert.deepEqual(mistakeTags(' Chasing, chasing, ,sizing'), ['chasing', 'sizing']);
assert.deepEqual(recurringMistakes([entry, { ...upcoming, mistakes: ['Chasing', 'sizing'] }]), [['chasing', 2]]);
const sample = Array.from({ length: 5 }, (_, i) => ({ ...entry, symbol: 'T' + i }));
const matched = sample.flatMap(({ symbol }) => [quote('2026-01-01', 100, symbol), quote('2026-01-31', 125, symbol)]);
for (const field of ['strategy', 'confidence']) {
    const groups = breakdown(reviewQueue(read(file([...sample, done, upcoming], matched), original), today), field);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].total, 6);
    assert.deepEqual(groups[0].samples[0], { days: 30, measured: 5, mean: 25 });
    assert.equal(groups[0].samples[1].mean, null);
    assert.equal(breakdown(reviewQueue(read(file(sample, matched.slice(0, -1))), today), field)[0].samples[0].mean, null);
}
for (const invalid of ['{}', 'null', 'not JSON', prices + ' '.repeat(journalBytes),
    file([]), original.replace('BRK.B', 'AAPL'), original.replace('USD', 'MYR'), prices.replace('USD', 'MYR'),
    prices.replace('"US"', '"MY"'), prices.replace('"version": 1', '"version": 2'),
    file([entry, { ...entry, thesis: 'Changed' }]), file([], [quote(today, 5), quote(today, 7)]),
    file(Array.from({ length: 201 }, (_, i) => ({ ...entry, symbol: 'S' + i }))),
    file([], Array.from({ length: 1501 }, (_, i) => quote(today, 1, 'S' + i))),
]) assert.throws(() => importJournal(merged, [prices, invalid], now));
assert.deepEqual(merged, read(original, second, decisions), 'Reject a bad batch without changing the open journal');
assert.throws(() => read(...Array(11).fill(prices)));
for (const change of [{ symbol: 'aapl' }, { price: 0 }, { price: -1 }, { price: Infinity }, { price: '5' },
    { observedAt: '2026-02-29' }, { observedAt: '2026-10-02' }, { observedAt: today + 'T22:00:00Z' }, { currency: 'MYR' }]) {
    assert.throws(() => mergeJournal(empty, { entries: [], prices: [{ ...quote(today, 1), ...change }] }, now));
}
for (const change of [{ action: 'Short' }, { strategy: ' ' }, { confidence: 'Sure' }, { thesis: ' ' },
    { recordedAt: '2026-10-02', reviewDate: '2026-10-05' }, { reviewDate: '2025-12-31' }, { reviewDate: '2026-02-30' },
    { reviewedOn: '2026-10-02' }, { target: -50 }, { risks: 'a'.repeat(4001) }, { mistakes: ['a', 'A'] },
    { mistakes: ['a'.repeat(41)] }, { upload: true }, { symbol: 'AAPL MY' }]) {
    assert.throws(() => read(file([{ ...entry, ...change }])));
}
console.log('V10.46 journal regression passed');
