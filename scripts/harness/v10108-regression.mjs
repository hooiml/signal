import assert from 'node:assert/strict';
import { load } from './v1063-fixture.mjs';
import { comparisonFixture } from './v1088-fixture.mjs';

const { parseResearchSnapshotResponse: parse } = load('src/lib/research/snapshot-input.ts');
const { commonQuarter, quarterGap } = load('src/lib/research/v1088-common-quarter.ts');
const first = parse(comparisonFixture('AAPL'));
const peer = state => parse(comparisonFixture('NVDA', state));
const dates = result => result.matches.map(match => match.current.end);
const full = commonQuarter(first, peer());
const ends = ['2026-06-30', '2026-03-31', '2025-12-31', '2025-09-30'];
assert.deepEqual(dates(full), ends);
assert.equal(full.match, full.matches[0]);
assert.deepEqual(dates(commonQuarter(peer('rollover'), first)), ends.slice(0, 3));
assert.deepEqual(dates(commonQuarter(first, peer('legacy'))), ends.slice(0, 1));
assert.deepEqual(dates(commonQuarter(first, peer('apart'))), []);
assert.equal(commonQuarter(first, { ...first, symbol: 'OTHER' }), null);
assert.equal(commonQuarter(first, { ...peer(), market: 'MY' }), null);

// An equal fiscal label or end date alone cannot establish either span.
for (const period of ['current', 'prior']) for (const field of ['start', 'end']) {
    const other = peer();
    other.quarterlyTrend.quarters[2].comparison[period][field] = field === 'start'
        ? (period === 'current' ? '2026-01-02' : '2025-01-02')
        : (period === 'current' ? '2026-03-30' : '2025-03-30');
    assert.deepEqual(dates(commonQuarter(first, other)), [ends[0], ...ends.slice(2)]);
}
const skipped = peer();
skipped.quarterlyTrend.quarters[2].comparison.prior = null;
skipped.quarterlyTrend.quarters[3].comparison = null;
assert.deepEqual(dates(commonQuarter(first, skipped)), ends.slice(2), 'Do not backfill from standalone');
const [march, september] = commonQuarter(first, peer('gaps')).matches;
assert.deepEqual(march.stocks.map((stock, i) => stock.slot - september.stocks[i].slot), [2, 2]);
assert.equal(quarterGap(march, september, 'sales'), 'Widened from 0 to 10 pp');
assert.equal(quarterGap(march, september, 'margin'), 'Unavailable for 2025-09-30 and 2026-03-31');

const [june, previous] = full.matches;
assert.equal(quarterGap(june, previous, 'margin'), 'Unchanged at 0 pp · Tied');
const values = (match, a, b) => ({ ...match, stocks: match.stocks.map((stock, i) => ({ ...stock, sales: i ? b : a })) });
const before = values(previous, -2, -7);
const change = (a, b) => quarterGap(values(june, a, b), before, 'sales');
assert.equal(change(-7, -2), 'Unchanged at 5 pp · NVDA overtook AAPL');
assert.equal(change(-1, 2), 'Narrowed from 5 to 3 pp · NVDA overtook AAPL');
assert.equal(change(1, 8), 'Widened from 5 to 7 pp · NVDA overtook AAPL');
assert.equal(change(1.004, 1.001), 'Narrowed from 5 to 0 pp · Tied');
assert.equal(change(5.01, 0.01), 'Unchanged at 5 pp');
assert.equal(change(null, 0), 'Unavailable for 2026-06-30');
assert.equal(quarterGap(june, values(previous, 0, null), 'sales'), 'Unavailable for 2026-03-31');
console.log('V10.108 matched spans, order, gaps, ties, crossovers and missing readings passed.');
