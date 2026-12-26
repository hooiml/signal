import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { warningInput } from './v1058-fixture.mjs';
import { automaticFixture, companyFacts } from './v1064-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse: parse, ResearchSnapshotInputError } = load('src/lib/research/snapshot-input.ts');
const { financialQualityWithWarnings } = load('src/lib/research/v1058-financial-warnings.ts');
const when = '2026-01-15T00:00:00.000Z';
const report = (snapshot, draft = '') => financialQualityWithWarnings(snapshot, Date.parse(when), draft, true);
const fixture = (edit = () => {}) => {
    const payload = companyFacts();
    edit(payload.facts['us-gaap'], payload);
    return parse(automaticFixture(when, payload));
};
const counts = result => result.timeline.coverage.map(item => item.count);
const read = snapshot => snapshot.fundamentals.history[0].workingCapital;
const original = fixture();
const copy = structuredClone(original);
const auto = report(original);
assert.deepEqual(counts(auto), [2, 2, 2]);
assert.deepEqual(auto.timeline.runs.map(r => [r.check, r.pairs.length]), [['Inventory', 2], ['Profit', 2], ['Receivables', 1]]);
const latest = auto.timeline.runs[0].pairs[1];
assert.equal(latest.Inventory.growth, 50);
assert.equal(latest.Inventory.spread, auto.years[0].metrics.find(m => m.label === 'Inventory vs sales').value);
assert.equal(latest.after.source.href, 'https://www.sec.gov/Archives/edgar/data/1/000000000125000001/0000000001-25-000001-index.htm');
assert.match(latest.before.source.href, /0000000001-24-000001-index.htm$/);
assert.equal(latest.after.reference, undefined);
assert.equal(latest.after.balances.inventory.sec, 150);
assert.equal(latest.after.balances.inventory.manual, undefined);
assert.deepEqual(original, copy);

// A current, consolidated instant must share every filing key with annual sales.
for (const change of [
    { start: '2024-07-01' }, { segment: 'East' }, { dimensions: {} }, { axis: 'Region' }, { member: 'Division' },
    { end: '2025-06-29' }, { form: '10-Q' }, { fp: 'Q4' }, { form: '10-K/A' }, { filed: '2025-08-16' },
    { accn: '0000000001-25-000002' }, { accn: null }, { val: -1 }, { val: '150' }, { val: Infinity },
]) {
    const snapshot = fixture(g => Object.assign(g.InventoryNet.units.USD[0], change));
    assert.equal(read(snapshot).inventory, undefined, JSON.stringify(change));
    assert.deepEqual(counts(report(snapshot)), [2, 1, 2]);
}
const missing = fixture(g => {
    g.InventoryNet.units.EUR = [g.InventoryNet.units.USD.shift()];
    g.InventoryFinishedGoods = { units: { USD: g.InventoryNet.units.EUR } };
    g.AccountsReceivableGrossCurrent = g.AccountsReceivableNetCurrent;
    delete g.AccountsReceivableNetCurrent;
});
assert.equal(read(missing), undefined);
assert.deepEqual(counts(report(missing)), [0, 1, 2]);
assert.deepEqual(counts(report(missing, warningInput(report(missing).template))), [2, 2, 2]);
assert.equal(read(fixture((_, payload) => { payload.cik = 2; })), undefined);
assert.equal(read(parse(automaticFixture(when, companyFacts(), 'https://example.com/CIK0000000001.json'))), undefined);
const amended = fixture(g => {
    const amendment = { filed: '2025-09-01', form: '10-K/A', accn: '0000000001-25-000002' };
    for (const key of ['Revenues', 'InventoryNet']) {
        const rows = g[key].units.USD;
        rows.push({ ...rows[0], ...amendment });
    }
});
assert.equal(read(amended).receivables, undefined);
assert.match(report(amended).timeline.figures[0].source.href, /000002-index.htm$/);

const draft = warningInput(auto.template);
const differentSales = fixture(g => {
    g.RevenueFromContractWithCustomerExcludingAssessedTax = { units: { USD: [g.Revenues.units.USD.shift()] } };
});
assert.equal(differentSales.fundamentals.history[0].annualRevenueConcept, 'RevenueFromContractWithCustomerExcludingAssessedTax');
assert.deepEqual(counts(report(differentSales)), [1, 1, 2]);
assert.deepEqual(counts(report(differentSales, draft)), [1, 1, 2]);
const invalidSales = automaticFixture(when);
invalidSales.data.fundamentals.history[0].annualRevenueConcept = 'Other';
assert.throws(() => parse(invalidSales), ResearchSnapshotInputError);
assert.deepEqual(counts(report(original, draft)), [2, 2, 2]);
const conflict = report(original, draft.replace('inventory=100', 'inventory=101'));
assert.deepEqual(counts(conflict), [2, 0, 2]);
assert.deepEqual(conflict.timeline.figures[1].balances.inventory, { sec: 100, manual: 101, conflict: true, value: undefined });
assert.equal(conflict.years[0].metrics.find(m => m.label === 'Inventory growth').value, null);
assert.deepEqual(report(original, draft.replace('USD', 'MYR')).timeline, auto.timeline);
const duplicate = val => fixture(g => {
    const rows = g.InventoryNet.units.USD;
    rows.push({ ...rows[0], val });
});
assert.equal(read(duplicate(150)).inventory, 150);
assert.equal(read(duplicate(151)).inventory, 'conflict');
assert.deepEqual(counts(report(duplicate(151), draft)), [2, 1, 2]);
assert.deepEqual(counts(report(fixture(g => { g.InventoryNet.units.USD[1].val = 0; }))), [2, 1, 2]);
const gap = fixture(g => { g.Revenues.units.USD[0].start = '2024-07-02'; });
assert.deepEqual(counts(report(gap)), [1, 1, 2]);
const otherIssuer = fixture();
otherIssuer.fundamentals.history[0].sourceUrl = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000002.json';
assert.deepEqual(counts(report(otherIssuer)), [1, 1, 2]);
const mixed = report(missing, draft).timeline.runs.find(r => r.check === 'Inventory').pairs[1];
assert.equal(mixed.before.balances.inventory.sec, 100);
assert.equal(mixed.after.balances.inventory.manual, 150);
assert.equal(mixed.after.balances.inventory.sec, undefined);
const declining = fixture(g => {
    g.InventoryNet.units.USD[0].val = 90;
    g.Revenues.units.USD[0].val = 600;
});
declining.fundamentals.annualRevenue = 600;
assert.equal(report(declining).timeline.runs.find(r => r.check === 'Inventory').last, '2024-06-30');
const noIncome = fixture();
delete noIncome.fundamentals.history[0].netIncomePeriodStart;
assert.deepEqual(counts(report(noIncome)), [2, 2, 1]);
const financial = fixture();
financial.quote.classification.industry = 'Banks';
assert.ok(report(financial).issue);
for (const change of [
    { inventory: -1 }, { inventory: '150' }, { inventory: null }, { inventory: Infinity },
    { receivables: {} }, { form: '10-Q' }, { currency: 'EUR' }, { reportingPeriod: '2025-06-29' },
    { accession: '0000000001-25-000002' }, { filed: '2025-02-30' }, { filed: '2026-02-01' },
    { filed: '2025-06-29' }, { href: 'https://example.com/' },
]) {
    const response = automaticFixture(when);
    Object.assign(read(response.data), change);
    assert.throws(() => parse(response), ResearchSnapshotInputError);
}
console.log('V10.64 automatic financial warnings regression passed.');
