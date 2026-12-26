import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { peerFixture } from '../qa/v1045-fixture.mjs';
import { growthFixture } from '../qa/v1071-fixture.mjs';

const { load } = isolatedSnapshot();
const { impliedGrowthBasis } = load('src/lib/research/v1059-implied-growth.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { parseYahooFundamentalTimeseries } = load('src/lib/research/yahoo-fundamentals.ts');
const fetched = '2026-02-09T08:00:00Z';
const history = response => {
    const basis = impliedGrowthBasis(parseResearchSnapshotResponse(response), Date.parse(fetched));
    assert.equal(typeof basis, 'object', String(basis));
    return basis.history;
};
const us = growthFixture(fetched, 7);
const five = growthFixture(fetched, 5);
assert.deepEqual(us.data.fundamentals.history, five.data.fundamentals.history);
assert.equal(us.data.fundamentals.history.length, 5);
assert.equal(us.data.fundamentals.history[4].revenueGrowthPercent, null);
assert.equal(us.data.fundamentals.fiveYearIncomeBase.reportingPeriod, '2020-06-30');
const [threeYear, fiveYear] = history(us);
assert.deepEqual(history(us).map(item => item.start), ['2022-06-30', '2020-06-30']);
assert.equal(threeYear.years, 3);
assert.equal(fiveYear.years, 5);
assert.ok(Math.abs(threeYear.annualPercent - (2 ** (1 / 3) - 1) * 100) < 1e-10);
assert.ok(Math.abs(fiveYear.annualPercent - (4 ** (1 / 5) - 1) * 100) < 1e-10);
assert.deepEqual(history(five), [threeYear]);
assert.deepEqual(history(growthFixture(fetched, 4)), [threeYear]);
assert.deepEqual(history(growthFixture(fetched, 3)), []);

for (const val of [0, -20]) {
    assert.deepEqual(history(growthFixture(fetched, 6, g => { g.NetIncomeLoss.units.USD[3].val = val; })), [fiveYear]);
    assert.deepEqual(history(growthFixture(fetched, 6, g => { g.NetIncomeLoss.units.USD[5].val = val; })), [threeYear]);
}
for (const edit of [
    g => { g.NetIncomeLoss.units.USD[5].accn = '0000000001-20-000009'; },
    g => { g.NetIncomeLoss.units.USD[5].start = '2019-08-01'; },
    g => { g.NetIncomeLoss.units.USD.splice(5, 1); },
    g => { g.NetIncomeLoss.units.USD.push({ ...g.NetIncomeLoss.units.USD[5], val: 99 }); },
    g => { g.NetIncomeLossAvailableToCommonStockholdersBasic = { units: { USD: [g.NetIncomeLoss.units.USD[5]] } }; },
    g => { g.Revenues.units.USD.splice(4, 1); },
]) {
    const response = growthFixture(fetched, 7, edit);
    assert.equal(response.data.fundamentals.fiveYearIncomeBase, undefined, String(edit));
    assert.deepEqual(history(response), [threeYear]);
}
for (const edit of [
    g => { g.NetIncomeLoss.units.USD.splice(2, 1); },
    g => { g.Revenues.units.USD.splice(1, 1); },
    g => { g.NetIncomeLossAvailableToCommonStockholdersBasic = { units: { USD: [g.NetIncomeLoss.units.USD[3]] } }; },
    g => { g.Revenues.units.USD[2].start = g.NetIncomeLoss.units.USD[2].start = '2022-07-02'; },
]) assert.deepEqual(history(growthFixture(fetched, 6, edit)), [], String(edit));

const legacy = structuredClone(us);
delete legacy.data.fundamentals.fiveYearIncomeBase;
for (const row of legacy.data.fundamentals.history) delete row.netIncomeConcept;
assert.deepEqual(history(legacy), []);
const invalid = structuredClone(us);
invalid.data.fundamentals.fiveYearIncomeBase.currency = 'EUR';
assert.throws(() => parseResearchSnapshotResponse(invalid), /free-source data/);
const wrongYear = structuredClone(us);
wrongYear.data.fundamentals.fiveYearIncomeBase.reportingPeriod = '2020-06-29';
assert.deepEqual(history(wrongYear), [threeYear]);

const my = peerFixture('1111', fetched);
const rows = my.data.fundamentals.history;
rows.push(...[2023, 2022].map(year => ({ ...rows[1], reportingPeriod: year + '-06-30', annualNetIncome: 160 })));
assert.ok(Math.abs(history(my)[0].annualPercent - (0.5 ** (1 / 3) - 1) * 100) < 1e-10);
rows[2].comparisonPeriod = '2021-06-30';
assert.deepEqual(history(my), []);
rows[2].comparisonPeriod = '2022-06-30';
rows[3].currency = 'USD';
assert.deepEqual(history(my), []);

function yahooHistory(count = 6, edit = () => {}, currency = 'MYR') {
    const annual = values => values.slice(0, count).map((raw, index) => ({
        asOfDate: `${2025 - index}-06-30`, periodType: '12M', currencyCode: currency, reportedValue: { raw },
    }));
    const figures = {
        annualTotalRevenue: annual([1100, 1000, 950, 900, 850, 800]),
        annualNetIncome: annual([80, 72, 65, 40, 30, 20]),
    };
    edit(figures);
    const result = Object.entries(figures).map(([name, entries]) => ({ meta: { type: [name] }, [name]: entries }));
    return parseYahooFundamentalTimeseries({ timeseries: { result } }, currency);
}

const mySix = peerFixture('1111', fetched);
const yahooSix = yahooHistory();
Object.assign(mySix.data.fundamentals, yahooSix);
assert.equal(yahooSix.history.length, 5);
assert.equal(yahooSix.history[4].revenueGrowthPercent, null);
assert.equal(yahooSix.history[4].comparisonRevenue, null);
assert.deepEqual(yahooSix.fiveYearIncomeBase, {
    reportingPeriod: '2020-06-30', annualNetIncome: 20, source: 'Yahoo Finance', currency: 'MYR',
});
assert.deepEqual(history(mySix), [threeYear, fiveYear]);
assert.deepEqual(history({ ...mySix, data: { ...mySix.data,
    fundamentals: { ...mySix.data.fundamentals, ...yahooHistory(5), fiveYearIncomeBase: undefined },
} }), [threeYear]);
for (const edit of [
    figures => { figures.annualNetIncome.pop(); },
    figures => { figures.annualNetIncome[5].currencyCode = 'USD'; },
    figures => { figures.annualNetIncome[5].reportedValue.raw = 0; },
    figures => { figures.annualNetIncome[5].reportedValue.raw = -20; },
    figures => { figures.annualNetIncome[5].asOfDate = figures.annualTotalRevenue[5].asOfDate = '2019-06-30'; },
    figures => { figures.annualNetIncome[5].asOfDate = figures.annualTotalRevenue[5].asOfDate = '2020-06-31'; },
    figures => { figures.annualNetIncome.splice(4, 1); },
    figures => { figures.annualNetIncome.push({ ...figures.annualNetIncome[5], reportedValue: { raw: 99 } }); },
]) assert.equal(yahooHistory(6, edit).fiveYearIncomeBase, undefined, String(edit));
assert.equal(yahooHistory(6, undefined, 'USD').fiveYearIncomeBase, undefined);
for (const edit of [
    base => { base.currency = 'USD'; },
    base => { base.source = 'SEC EDGAR'; },
    base => { base.netIncomeConcept = 'NetIncomeLoss'; },
    base => { base.annualNetIncome = 0; },
]) {
    const snapshot = structuredClone(mySix);
    edit(snapshot.data.fundamentals.fiveYearIncomeBase);
    assert.throws(() => parseResearchSnapshotResponse(snapshot), /free-source data/);
}
const myGap = structuredClone(mySix);
myGap.data.fundamentals.fiveYearIncomeBase.reportingPeriod = '2019-06-30';
myGap.data.fundamentals.history[4].comparisonPeriod = '2019-06-30';
assert.deepEqual(history(myGap), [threeYear]);
console.log('V10.71 passed SEC and MY five-year eligibility, exact fiscal intervals and invalid bases.');
