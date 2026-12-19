import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { researchSnapshotFixture } from './research-read-fixture.mjs';

const { load } = isolatedSnapshot();
const { sinceReview } = load('src/lib/research/since-review.ts');
const { createResearchRecord, appendResearchReview } = load('src/lib/research/records.ts');
const { buildResearchEvidence } = load('src/lib/research/assistant.ts');
const now = Date.parse('2026-04-08T22:00:00Z');
const observedAt = '2026-04-08T20:00:00Z';
const reviewedAt = '2026-03-01T21:00:00Z';
const listing = { symbol: 'AAPL', market: 'US', companyName: 'Fixture' };
const bookmark = createResearchRecord({ ...listing, saveOnly: true });
const snapshot = structuredClone(researchSnapshotFixture.data);
const coverage = { startDate: '2026-02-27', endDate: '2026-04-08' };
Object.assign(snapshot, { ...listing, fetchedAt: observedAt, chart: {
    interval: '1d', provenance: { source: 'Yahoo Finance', currency: 'USD', splits: { dates: [], coverage } },
    points: [coverage.startDate, '2026-03-02', coverage.endDate].map(time => ({ time, close: 90 })),
} });
Object.assign(snapshot.quote, { currency: 'USD', price: 125, observedAt });
Object.assign(snapshot.fundamentals, { source: 'SEC EDGAR', revenueGrowthPercent: 0, reportingPeriod: '2025-12-31' });
const frozen = buildResearchEvidence({ ...snapshot, fundamentals: {
    ...snapshot.fundamentals, revenueGrowthPercent: 8.02, reportingPeriod: '2024-12-31',
} }).find(source => source.id === 'revenue-growth');
const finding = { id: 'growth', acceptedAt: '2026-02-27T15:00:00Z', sources: [frozen] };
const rule = { id: 'level', purpose: 'thesis-invalidation', enabled: true, metric: 'price', operator: 'above', threshold: 100 };
const factor = { factor: 'interest-rates', direction: 'mixed', materiality: 'high', evidenceDate: '2026-02-01', evidenceNote: 'Funding' };
const prior = appendResearchReview(bookmark, '2026-02-01T00:00:00Z');
const record = appendResearchReview({
    ...prior, whyInterested: 'Frozen reasoning', acceptedEvidence: [finding],
    factorAssumptions: { ...bookmark.factorAssumptions, assumptions: [factor] },
    monitoringRules: { ...bookmark.monitoringRules, structuredTriggers: { version: 1, migrationState: 'current', rules: [rule] } },
    decisionJournal: { ...bookmark.decisionJournal, observedPrice: 100, observedCurrency: 'USD' },
}, reviewedAt);
record.reviewHistory.reverse();
record.decisionJournal = { ...record.decisionJournal, observedPrice: 900 };
record.monitoringRules = bookmark.monitoringRules;
record.whyInterested = 'Later text';
record.acceptedEvidence = [];
record.factorAssumptions = { ...record.factorAssumptions, assumptions: [{ ...factor, direction: 'harmed-when-rises' }] };
record.updatedAt = observedAt;
const current = record.reviewHistory[1];
const compare = (review = {}, data = {}, time = now) => sinceReview({
    ...record, reviewHistory: [record.reviewHistory[0], { ...current, ...review }],
}, { ...snapshot, ...data }, time, true);
const original = structuredClone({ record, snapshot });
const result = sinceReview(record, snapshot, now, true);
assert.equal(result.review.whyInterested, 'Frozen reasoning');
assert.equal(result.price.change, 25);
assert.equal(result.anchor.reviewClose.time, '2026-03-02');
assert.equal(result.conditions[0].result, 'Newly met');
assert.equal(result.assumptions[0].status, 'Assumption edited');
assert.equal(result.facts[0].change, -8);
assert.equal(result.facts[0].current, 0);
for (const lead of [1_000, 600_000]) {
    const skewed = compare({}, { fetchedAt: new Date(now + lead).toISOString() });
    assert.equal(skewed.price.change, 25);
    assert.equal(skewed.facts[0].change, -8);
}
for (const fetchedAt of [new Date(now + 600_001).toISOString(), 'invalid', '2026-02-30T00:00:00Z', '2026-04-08T20:00:00']) {
    const invalid = compare({}, { fetchedAt });
    assert.equal(invalid.price.change, null);
    assert.equal(invalid.facts[0].change, null);
}
assert.equal(compare({}, { fetchedAt: '2026-04-08T19:59:59Z' }).price.change, null);
assert.equal(compare({}, { fetchedAt: '2026-04-08T22:01:00Z',
    quote: { ...snapshot.quote, observedAt: '2026-04-08T22:00:01Z' } }).price.change, null);
const tomorrow = '2026-04-09';
const crossingMidnight = compare({ acceptedEvidence: [{ ...finding, sources: [{ ...frozen, reportingPeriod: '2025-04-09' }] }] },
    { fetchedAt: `${tomorrow}T00:00:01Z`, fundamentals: { ...snapshot.fundamentals, reportingPeriod: tomorrow } },
    Date.parse('2026-04-08T23:59:59Z'));
assert.equal(crossingMidnight.facts[0].change, null, 'Clock tolerance must not admit a future annual report.');
assert.equal(crossingMidnight.price.change, 25);
assert.deepEqual({ record, snapshot }, original);
assert.match(sinceReview(bookmark, snapshot, now, true).gap, /No completed review/);
assert.equal(sinceReview({ ...record, market: 'MY' }, snapshot, now, true), null);
assert.equal(sinceReview({ ...record, symbol: 'MSFT' }, snapshot, now, true), null);
for (const date of ['2026-04-09T00:00:00Z', '2026-02-30T00:00:00Z', 'invalid', record.reviewHistory[0].reviewedAt])
    assert.match(compare({ reviewedAt: date }).gap, /unavailable/);
for (const patch of [{ observedPrice: null }, { observedPrice: 0 }, { observedCurrency: null }, { observedCurrency: 'MYR' }]) {
    const check = compare({ decisionJournal: { ...current.decisionJournal, ...patch } });
    assert.equal(check.price.change, null);
    assert.equal(check.conditions[0].result, 'No comparable pair');
}
const quote = patch => compare({}, { quote: { ...snapshot.quote, ...patch } });
for (const patch of [{ observedAt: null }, { observedAt: reviewedAt }, { observedAt: '2026-04-09T00:00:00Z' },
    { price: null }, { price: -1 }, { currency: null }, { currency: 'MYR' }]) assert.equal(quote(patch).price.change, null);
assert.equal(quote({ price: 100 }).price.change, 0);
assert.equal(quote({ price: 100 }).conditions[0].result, 'Unmet at both dates');
assert.equal(compare({}, {}, now + 6 * 86400000).conditions[0].result, 'Fresh quote unavailable');
assert.match(compare({}, {}, now + 6 * 86400000).price.reason, /Stale quote/);
for (const splits of [{ dates: [], coverage: null }, { dates: [], coverage: { ...coverage, startDate: '2026-03-02' } },
    { dates: ['2026-02-30'], coverage }, { dates: ['2026-01-01'], coverage },
    { dates: [], coverage: { ...coverage, endDate: '2026-04-31' } },
    { dates: [], coverage: { ...coverage, endDate: '2026-04-07' } },
    ...['2026-03-01', '2026-03-15', coverage.endDate].map(date => ({ dates: [date], coverage }))]) {
    const check = compare({}, { chart: { ...snapshot.chart, provenance: { ...snapshot.chart.provenance, splits } } });
    assert.equal(check.price.change, null);
    assert.equal(check.conditions[0].result, 'No comparable pair');
}
const fact = (patch, acceptedAt = finding.acceptedAt) =>
    compare({ acceptedEvidence: [{ ...finding, acceptedAt, sources: [{ ...frozen, ...patch }] }] }).facts[0];
for (const patch of [{ source: 'Yahoo Finance' }, { sourceUrl: 'https://example.invalid' }, { value: '8 dollars' },
    { value: '' }, { reportingPeriod: null }, { reportingPeriod: '2023-12-31' }, { reportingPeriod: '2026-01-30' },
    { id: 'free-cash-flow', value: 'MYR 2M' }]) assert.equal(fact(patch).change, null);
assert.equal(fact({}, observedAt).change, null);
assert.equal(fact({ value: '0.0%', reportingPeriod: '2025-12-31' }).change, 0);
assert.equal(sinceReview(record, snapshot, now, false).facts[0].change, null);
assert.equal(compare({}, { fundamentals: { ...snapshot.fundamentals, revenueGrowthPercent: null } }).facts[0].change, null);
for (const reportingPeriod of [null, '2025-09-30', '2024-02-30', '2026-12-31']) {
    const check = compare({}, { fundamentals: { ...snapshot.fundamentals, reportingPeriod } });
    assert.equal(check.facts[0].change, null, `Withhold when current period is ${reportingPeriod}`);
}
const margin = { ...frozen, id: 'operating-margin', label: 'Operating margin', value: '-1.5%' };
assert.equal(compare({ acceptedEvidence: [{ ...finding, sources: [margin] }] },
    { fundamentals: { ...snapshot.fundamentals, operatingMarginPercent: 2.04 } }).facts[0].change, 3.5);
const previousPrice = value => ({ ...current.decisionJournal, observedPrice: value });
assert.equal(compare({ decisionJournal: previousPrice(130) }).conditions[0].result, 'Met at both dates');
assert.equal(compare({ decisionJournal: previousPrice(130) }, { quote: { ...snapshot.quote, price: 100 } }).conditions[0].result, 'No longer met');
assert.equal(compare({ monitoringRules: bookmark.monitoringRules }).conditions.length, 0);
assert.equal(compare({ factorAssumptions: { ...current.factorAssumptions, migrationState: 'invalid-recovered' } }).assumptions, null);
assert.equal(sinceReview({ ...record, updatedAt: '2025-01-01T00:00:00Z' }, snapshot, now, true).assumptions, null);
assert.equal(sinceReview({ ...record, factorAssumptions: bookmark.factorAssumptions }, snapshot, now, true).assumptions[0].status, 'Removed');
assert.equal(compare({ factorAssumptions: bookmark.factorAssumptions }).assumptions[0].status, 'Added');
console.log('Since your review regression passed.');
