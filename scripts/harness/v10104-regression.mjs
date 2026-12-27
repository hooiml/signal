import assert from 'node:assert/strict';
import { financialChecksFixture } from '../qa/v10104-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { rankedFinancialGap, usableQualityChecks, balanceComparisonWarning } = load('src/components/v9/discovery-evidence-text.ts');
const { candidates, contenders } = parseDiscoveryResponseV6(financialChecksFixture());
const [date, partial, complete, legacy] = candidates.map(row => row.qualityCoverage);
const before = structuredClone(candidates);

assert.deepEqual(rankedFinancialGap(date), {
    label: '5 of 6 checks usable',
    reasons: ['Financial inputs 7/7 reported. Cash and debt form one check.', 'Cash 30 Sept 2026 vs debt 30 Jun 2026 · comparison excluded'],
});
assert.equal(usableQualityChecks(date), '5/6 checks usable', 'Preview keeps its compact count');
assert.equal(balanceComparisonWarning(date), 'Cash Sept 2026 vs debt Jun 2026 · comparison excluded');
const missing = rankedFinancialGap(partial);
assert.equal(missing.label, '4 of 6 checks usable');
assert.match(missing.reasons.join(' '), /Operating margin · Requires annual operating income.*2026-06-30/);
assert.match(missing.reasons.join(' '), /Cash · No usable cash balance reported/);
assert.equal(rankedFinancialGap(complete), null, 'reported zeroes count and missing ownership is independent');
assert.equal(rankedFinancialGap(legacy).label, 'Inputs unknown');
assert.deepEqual(rankedFinancialGap(contenders[0].qualityCoverage), {
    label: '0 of 6 checks usable', reasons: ['Financial inputs 0/7 reported. Cash and debt form one check.', 'SEC fundamentals unavailable.'],
});

const replace = (coverage, key, fields) => ({ ...coverage,
    checks: coverage.checks.map(check => check.key === key ? { ...check, ...fields } : check) });
const bothMissing = replace({ ...partial, availableCount: 4 }, 'debt', { value: null, missingReason: 'Debt missing.' });
assert.equal(rankedFinancialGap(bothMissing).label, missing.label, 'missing both balances still removes just one check');
assert.match(rankedFinancialGap({ ...date, balanceComparisonGap: 'basis' }).reasons.join(' '), /incompatible filing/);
const currency = replace({ ...date, balanceComparisonGap: 'currency' }, 'cash', { currency: 'EUR' });
assert.match(rankedFinancialGap(currency).reasons.join(' '), /Cash EUR vs debt USD/);
for (const periods of [[], ['2026-02-31'], ['2026-06-30'], ['2026-09-30', '2026-08-31']]) {
    assert.equal(rankedFinancialGap(replace(date, 'cash', { reportingPeriods: periods })).reasons[1], 'Cash and debt reporting dates do not align');
}
assert.deepEqual(candidates, before);
console.log('V10.104 ranked financial checks passed for missing, incompatible, complete and unknown inputs.');
