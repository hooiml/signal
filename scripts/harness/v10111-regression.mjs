import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';
import { calendar, estimate, items, now, records, snapshot, today } from '../qa/v10111-fixture.mjs';

const { load } = researchReadFixture();
const { createResearchRecord } = load('src/lib/research/records.ts');
const { parseResearchCalendarResponse } = load('src/lib/research/calendar-response.ts');
const { parseResearchQuoteBatchResponse } = load('src/lib/research/snapshot-input.ts');
const { reconcilePortfolioHoldings, buildPortfolioActualSummary, parsePortfolioHoldingsSnapshot } = load('src/lib/portfolio/holdings.ts');
const { earningsExposure } = load('src/lib/portfolio/earnings-exposure.ts');
const { earningsConcentration, earningsWeight } = load('src/lib/portfolio/earnings-concentration.ts');
const saved = records.map(record => createResearchRecord(record));
const parsed = parseResearchQuoteBatchResponse({ success: true, data: { fetchedAt: now, items } });
const quotes = new Map(parsed.filter(item => item.success).map(({ data }) => [data.market + ':' + data.symbol, data.quote]));
const portfolio = parsePortfolioHoldingsSnapshot(snapshot);
const rows = reconcilePortfolioHoldings(portfolio, saved, quotes);
const summaries = buildPortfolioActualSummary(portfolio, rows);
const { events } = parseResearchCalendarResponse(calendar);
const exposure = overrides => earningsExposure({ today, events, ...overrides }, 30, saved, rows, summaries, quotes);
const { currencies: [myr, usd], watchlist } = exposure();
const calculate = (span, group = usd) => earningsConcentration(today, group, span);
assert.deepEqual(watchlist, { total: 1, reporting: 1, gaps: 0 });
assert.equal(usd.summary.knownMarketValue, 600);
assert.equal(usd.summary.missingMarketValues, 1);
assert.deepEqual(usd.gaps, ['US:GAP · no earnings date supplied']);
assert.equal(myr.summary.knownMarketValue, 20);
assert.deepEqual(calculate(3, myr).peaks, [], 'No cross-currency or cross-market estimate');
const daily = calculate(1);
assert.equal(daily.days.length, 30);
assert.equal(daily.days[29].date, '2027-01-23');
assert.deepEqual(daily.days[0].companies.map(item => [item.name, item.sector, item.value]), [['Fixture AAPL', 'Technology', 200]]);
assert.equal(daily.days[1].companies.length, 0, 'Unpriced estimate excluded');
assert.equal(daily.days[5].companies.length, 0, 'Only earliest estimate per listing');
assert.deepEqual(daily.peaks, [{ start: 0, cents: 20000 }, { start: 2, cents: 20000 }]);
assert.deepEqual(calculate(3).peaks, [{ start: 0, cents: 40000 }]);
assert.deepEqual(calculate(7).peaks, [{ start: 0, cents: 50000 }]);
assert.equal(earningsWeight(400, usd.summary.knownMarketValue), '66.7%');
assert.equal(earningsWeight(0.01, 600), '<0.1%');

const end = exposure({ events: [
    estimate('AAPL', '2026-12-24'), estimate('AAPL', '2027-01-23'), estimate('MSFT', '2027-01-24'),
    estimate('NVDA', '2027-01-21'), estimate('GAP', '2027-01-17'),
] }).currencies[1];
assert.deepEqual(calculate(1, end).peaks, [{ start: 29, cents: 20000 }]);
assert.deepEqual(calculate(3, end).peaks, [{ start: 27, cents: 30000 }]);
assert.deepEqual(calculate(7, end).peaks, [{ start: 23, cents: 40000 }]);
const partial = exposure({ partial: new Set(['GAP']), unavailable: new Set(['AAPL', 'NVDA']) }).currencies[1];
assert.ok(partial.gaps.includes('US:GAP · Calendar coverage incomplete'));
assert.deepEqual(calculate(3, partial).peaks, [0, 1, 2].map(start => ({ start, cents: 20000 })));
const missing = exposure({ events: [] }).currencies[1];
assert.equal(missing.hasShare, false);
assert.deepEqual(calculate(7, missing).peaks, [], 'Missing estimates cannot form a zero peak');
assert.deepEqual(calculate(1, { ...usd, summary: { ...usd.summary, knownMarketValue: 0 } }).peaks, []);

// Two amounts that add to the same number of cents must tie even when binary fractions differ.
const fractional = { ...usd, reporting: [0.1, 0.2, 0.3].map((value, index) => ({
    value, event: estimate(['AAPL', 'MSFT', 'NVDA'][index], index === 2 ? '2028-03-01' : '2028-02-29'),
})) };
assert.deepEqual(earningsConcentration('2028-02-28', fractional, 1).peaks, [{ start: 1, cents: 30 }, { start: 2, cents: 30 }]);
fractional.reporting[2].value = 0.31;
assert.deepEqual(earningsConcentration('2028-02-28', fractional, 1).peaks, [{ start: 2, cents: 31 }]);
console.log('PASS V10.111 earnings concentration');
