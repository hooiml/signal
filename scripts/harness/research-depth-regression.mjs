import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { researchSnapshotFixture } from './research-read-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseSecCompanyFacts } = load('src/lib/research/sec-edgar.ts');
const { parseYahooFundamentalTimeseries } = load('src/lib/research/yahoo-fundamentals.ts');
const { businessQuality, splitGap } = load('src/lib/research/business-quality.ts');
const { freezeReviewFinancials } = load('src/lib/research/review-financials.ts');
const { financialChanges } = load('src/lib/research/financial-changes.ts');
const { parseResearchUpdateInput, parseResearchRecord } = load('src/lib/research/input.ts');
const { createResearchRecord, prepareStoredResearchRecord, appendResearchReview } = load('src/lib/research/records.ts');
const now = Date.parse('2026-05-02T10:00:00Z');
const reviewedAt = '2026-03-02T11:00:00Z';
const listing = { market: 'US', symbol: 'ABC', companyName: 'Synthetic' };
const bookmark = createResearchRecord({ ...listing, saveOnly: true });

function snapshot(year, fetchedAt, price) {
    const years = Array.from({ length: 6 }, (_, i) => year - i);
    const facts = (value, duration = true, unit = 'USD') => ({ units: { [unit]: years.map(y => ({
        val: value(y - 2020), ...(duration && { start: y + '-01-01' }), end: y + '-12-31',
        filed: (y + 1) + '-02-01', accn: '0000000001-' + String(y).slice(-2) + '-000001', form: '10-K', fp: 'FY',
    })) } });
    const fundamentals = parseSecCompanyFacts({ facts: { 'us-gaap': {
        Revenues: facts(i => 1000 * i), OperatingIncomeLoss: facts(i => 200 * i),
        NetIncomeLoss: facts(i => i * 100), NetCashProvidedByUsedInOperatingActivities: facts(i => i * 20),
        PaymentsToAcquirePropertyPlantAndEquipment: facts(() => 90),
        LongTermDebt: facts(i => 100 - i * 10, false), CashAndCashEquivalentsAtCarryingValue: facts(i => i * 10, false),
        WeightedAverageNumberOfDilutedSharesOutstanding: facts(i => 100 + i * 10, true, 'shares'),
        CommonStockSharesOutstanding: facts(() => 100, false, 'shares'),
    } } });
    return { ...structuredClone(researchSnapshotFixture.data), ...listing, fetchedAt, fundamentals,
        quote: { price, observedAt: fetchedAt, currency: 'USD', instrumentType: 'EQUITY',
            classification: { retrievedAt: fetchedAt, source: 'Yahoo Finance', instrumentType: 'EQUITY' } },
        valuation: { priceEarnings: price * 100 / fundamentals.annualNetIncome, shareCount: 100, shareDate: fundamentals.reportingPeriod,
            shareBasis: 'SEC outstanding shares', shareSource: 'SEC EDGAR', secShare: fundamentals.metricProvenance.shares.secShare,
            reportingPeriod: fundamentals.reportingPeriod, source: 'Yahoo Finance + SEC EDGAR' },
        chart: { points: [], provenance: { source: 'Yahoo Finance', currency: 'USD',
            splits: { dates: [], coverage: { startDate: '2020-01-01', endDate: fetchedAt.slice(0, 10) } } } },
    };
}

const before = snapshot(2024, '2026-03-01T12:00:00Z', 32);
const after = snapshot(2025, '2026-05-01T12:00:00Z', 50);
const frozen = freezeReviewFinancials(before, Date.parse(reviewedAt));
assert.equal(frozen.valuation.pe, 8);
assert.equal(frozen.flow, -10);
const input = parseResearchUpdateInput({ reviewFinancials: frozen });
const stored = prepareStoredResearchRecord(bookmark, input, 'review');
const read = parseResearchRecord(JSON.parse(JSON.stringify(stored)));
assert.deepEqual(read.reviewHistory[0].reviewFinancials, frozen);
const malformed = structuredClone(read);
malformed.reviewHistory[0].reviewFinancials.shares.previous = '2021-12-31';
assert.equal(parseResearchRecord(malformed).reviewHistory[0].reviewFinancials, undefined);
assert.equal('reviewFinancials' in read, false);
assert.equal(prepareStoredResearchRecord(bookmark, input, 'settings').reviewHistory.length, 0);
assert.equal(prepareStoredResearchRecord(stored, {}, 'review').reviewHistory[0].reviewFinancials, undefined);
for (const patch of [{ version: 9 }, { currency: 'MYR' }, { extra: [] }, { debt: Infinity }, { incomeStart: null },
    { cashFiling: 'invalid' }, { valuation: { ...frozen.valuation, observedAt: reviewedAt } },
    { shares: { ...frozen.shares, previous: '2020-12-31' } }]) {
    assert.throws(() => parseResearchUpdateInput({ reviewFinancials: { ...frozen, ...patch } }), /Invalid review financials/);
}
for (const patch of [{ symbol: 'XYZ' }, { market: 'MY' }, { retrieved: after.fetchedAt }])
    assert.equal(appendResearchReview(bookmark, reviewedAt, { ...frozen, ...patch }).reviewHistory[0].reviewFinancials, undefined);
const review = appendResearchReview(bookmark, reviewedAt, frozen).reviewHistory[0];
const compare = (current = after, baseline = frozen) => financialChanges({ ...review, reviewFinancials: baseline }, current, now, current.chart);
const metrics = (data, baseline) => Object.fromEntries(compare(data, baseline).metrics.map(m => [m.label, m.delta]));
const quality = data => businessQuality(data, now).rows;
assert.equal(quality(after).length, 5);
for (const lead of [1_000, 600_000, 600_001]) {
    const fetchedAt = new Date(now + lead).toISOString();
    assert.equal(quality({ ...after, symbol: 'MSFT', fetchedAt }).length, lead <= 600_000 ? 5 : 0);
}
for (const fetchedAt of ['invalid', '2026-02-30T01:00:00Z', '2026-05-02', '2026-05-02T10:00:00'])
    assert.equal(quality({ ...after, fetchedAt }).length, 0);
assert.equal(businessQuality(after, Infinity).rows.length, 0);
assert.equal(businessQuality(snapshot(2025, '2025-12-31T00:00:01Z', 50), Date.parse('2025-12-30T23:59:59Z')).rows.length, 0);
assert.equal(quality(after)[0].netDebt, 0);
assert.equal(quality(after)[0].row.operatingMarginPercent, 20);
assert.equal(quality(after)[4].shares, null);
assert.deepEqual(metrics(after), { 'Free cash flow': 20, Debt: -10, Cash: 10, 'Share change': 7.1 - 7.7, 'P/E': 2, 'Net income': 100 });
assert.match(compare(after, null).reason, /No annual figures/);
assert.match(compare(before).reason, /after this review/);
assert.match(compare(after, { ...frozen, period: '2022-12-31' }).reason, /not consecutive/);
assert.match(compare(after, { ...frozen, currency: 'MYR' }).reason, /currency/);
assert.match(compare(after, { ...frozen, source: 'Yahoo Finance' }).reason, /source/);
assert.equal(metrics(after, { ...frozen, debtBasis: 'long-term debt with leases' }).Debt, null);
assert.equal(metrics(after, { ...frozen, shares: { ...frozen.shares, basis: 'outstanding' } })['Share change'], null);
assert.equal(metrics(after, { ...frozen, income: null, incomeStart: null, valuation: null })['Net income'], null);
const revised = snapshot(2024, after.fetchedAt, 32);
revised.fundamentals.history[0].annualNetIncome = 411;
assert.equal(compare(revised).same, true);
assert.equal(metrics(revised)['Net income'], 11);
assert.equal(metrics(revised)['P/E'], null, 'Inconsistent valuation denominator');
const changedBasis = structuredClone(after);
changedBasis.fundamentals.history[0].balanceSheet.reportedDebt.concept = 'LongTermDebtAndFinanceLeaseObligations';
assert.equal(metrics(changedBasis).Debt, null);
assert.equal(metrics(changedBasis).Cash, 10);
const splitYear = structuredClone(before);
splitYear.chart.provenance.splits.dates = ['2024-04-01'];
assert.equal(freezeReviewFinancials(splitYear, Date.parse(reviewedAt)).shares, null);
const changedPeriod = structuredClone(revised);
changedPeriod.fundamentals.history[0].netIncomePeriodStart = '2024-01-03';
assert.equal(metrics(changedPeriod)['Net income'], null);
for (const patch of [{ currency: 'MYR' }, { observedAt: before.fetchedAt }]) {
    const data = { ...after, quote: { ...after.quote, ...patch } };
    assert.equal(metrics(data)['P/E'], null);
    assert.equal(metrics(data).Cash, 10);
}
for (const [start, end] of [['2026-02-30', '2026-03-01'], ['2026-04-01', '2026-03-01']])
    assert.equal(splitGap(after.chart, 'USD', start, end), 'Split coverage incomplete');
for (const patch of [{ dates: ['2026-04-01'] }, { coverage: null }, { dates: ['2019-01-01'] },
    { dates: ['2024-02-30'] }, { coverage: { startDate: '2020-01-01', endDate: '2026-06-31' } }]) {
    const data = structuredClone(after);
    Object.assign(data.chart.provenance.splits, patch);
    assert.equal(metrics(data)['P/E'], null);
    if (patch.dates?.[0] !== '2026-04-01') {
        assert.equal(metrics(data)['Share change'], null);
        assert.equal(freezeReviewFinancials(data, now).valuation, null);
        assert.equal(metrics(data).Cash, 10);
    }
}
for (const patch of [{ reportingPeriod: '2023-12-31' }, { reportingPeriod: '2024-02-30' }, { currency: 'MYR' }, { source: 'Yahoo Finance' }]) {
    const data = structuredClone(after);
    Object.assign(data.fundamentals.history[1], patch);
    assert.equal(quality(data).length, 1);
    assert.equal(quality(data)[0].shares, null);
}
const missing = structuredClone(after);
const row = missing.fundamentals.history[0];
row.balanceSheet.cash.accession = '0000000001-25-000009';
row.cashFlowInputs.capitalStart = '2025-01-02';
row.shares = null;
assert.equal(quality(missing)[0].netDebt, null);
assert.equal(quality(missing)[0].flow, null);
assert.equal(metrics(missing)['Share change'], null);
assert.equal(metrics(missing)['Free cash flow'], null);
assert.equal(freezeReviewFinancials({ ...after, quote: { ...after.quote, instrumentType: 'ETF' } }, now), undefined);
const result = Object.entries({ annualTotalRevenue: 100, annualFreeCashFlow: 0, annualTotalDebt: 5,
    annualCashCashEquivalentsAndShortTermInvestments: 8, annualDilutedAverageShares: 10 }).map(([name, raw]) => ({
    meta: { type: [name] }, [name]: [2024, 2025].map(year => ({ asOfDate: year + '-12-31', periodType: '12M',
        currencyCode: 'MYR', reportedValue: { raw } })),
}));
const { history } = parseYahooFundamentalTimeseries({ timeseries: { result } }, 'MYR');
const my = { ...after, market: 'MY', fundamentals: { ...history[0], history } };
assert.equal(quality(my)[0].netDebt, -3);
assert.equal(quality(my)[0].flow, 0);
assert.equal(quality(my)[0].shares.change, 0);
assert.equal(quality(my)[0].income, null);
assert.equal(quality({ ...my, market: 'US' }).length, 0);
assert.equal(quality({ ...after, fetchedAt: '2027-01-01T00:00:00Z' }).length, 0);
console.log('Research depth regression passed.');
