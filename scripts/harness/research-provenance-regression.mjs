import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { researchSnapshotFixture } from './research-read-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { annualCashFlowFacts } from '../qa/v9-pr21-annual-fixture.mjs';

// Exercise actual parsing, adapters and presentation with isolated providers; no SQL/network.
const modules = new Map();
const moduleOverrides = new Map();
function load(file) {
    const absolute = path.resolve(file);
    if (moduleOverrides.has(absolute)) return moduleOverrides.get(absolute);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const compiled = { exports: {} };
    modules.set(absolute, compiled);
    const require = id => {
        if (id.endsWith('.module.css')) return {};
        if (id === 'next/cache') return { unstable_cache: fn => fn };
        if (['./OverviewPanelV6', './ResearchPanelsV6', './ResearchChartV6'].includes(id)) return { [id.slice(2)]: () => null };
        if (id === './ResearchReadinessStripV6') return { ResearchReadinessStripV6: () => null, useResearchReadinessV6: () => ({ nextGap: { destination: 'review', label: 'Review research' } }) };
        if (!id.startsWith('.') && !id.startsWith('@/')) return createRequire(absolute)(id);
        const resolved = id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id);
        return load(existsSync(`${resolved}.ts`) ? `${resolved}.ts` : `${resolved}.tsx`);
    };
    const code = ts.transpileModule(readFileSync(absolute, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, fileName: absolute,
    }).outputText;
    new Function('require', 'module', 'exports', code)(require, compiled, compiled.exports);
    return compiled.exports;
}

const { parseSecCompanyFacts } = load('src/lib/research/sec-edgar.ts');
const cashPeriods = parseSecCompanyFacts(annualCashFlowFacts());
assert.equal(cashPeriods.freeCashFlow, null, 'A shared fiscal end cannot reconcile USD cash flows with different starts.');
assert.deepEqual(cashPeriods.history.map(row => row.freeCashFlow), [null, -25, 0],
    'Keep negative and zero totals from exact annual pairs, including the amendment to the matching span.');
assert.deepEqual(cashPeriods.history.map(row => row.cashFlowInputs), [
    { operatingStart: '2025-01-01', capitalStart: '2025-02-01', operatingCashFlow: 200, capitalExpenditure: 30 },
    { operatingStart: '2024-01-01', capitalStart: '2024-01-01', operatingCashFlow: 0, capitalExpenditure: 25 },
    { operatingStart: '2023-01-01', capitalStart: '2023-01-01', operatingCashFlow: 50, capitalExpenditure: 50 },
]);
const fact = (val, end, annual = false) => ({ val, end, filed: '2026-08-01', form: annual ? '10-K' : '10-Q', fp: annual ? 'FY' : 'Q2', ...(annual ? { start: `${end.slice(0, 4)}-01-01` } : {}) });
const usd = (...entries) => ({ units: { USD: entries } });
const shares = (...entries) => ({ units: { shares: entries } });
const shareInstant = (val, end, filed, form, accn, fp) => ({ val, end, filed, form, accn, ...(fp && { fp }) });
const fundamentals = parseSecCompanyFacts({ facts: { 'us-gaap': {
    Revenues: usd(fact(1200, '2025-12-31', true), fact(1000, '2024-12-31', true)),
    NetIncomeLoss: usd(fact(90, '2024-12-31', true)),
    NetCashProvidedByUsedInOperatingActivities: usd(fact(100, '2025-12-31', true)),
    PaymentsToAcquirePropertyPlantAndEquipment: usd(fact(40, '2025-12-31', true)),
    LongTermDebtCurrent: usd(fact(20, '2026-06-30')),
    LongTermDebtNoncurrent: usd(fact(80, '2026-03-31')),
    CashAndCashEquivalentsAtCarryingValue: usd(fact(0, '2026-06-30'), fact(70, '2025-12-31', true)),
    CommonStockSharesOutstanding: shares(
        shareInstant(115, '2026-06-30', '2026-08-01', '10-Q', '0001111111-26-000009'),
        shareInstant(110, '2025-12-31', '2026-02-20', '10-K', '0001111111-26-000005', 'FY'),
        shareInstant(100, '2024-12-31', '2025-02-20', '10-K', '0001111111-25-000005', 'FY'),
    ),
} } });
assert.equal(fundamentals.annualRevenue, 1200);
assert.equal(fundamentals.annualNetIncome, null, 'An older annual value is never carried into the aligned current annual summary.');
assert.equal(fundamentals.freeCashFlow, 60);
assert.equal(fundamentals.debt, null, 'Mixed balance-sheet dates withhold total debt.');
assert.deepEqual(fundamentals.metricProvenance.debt, { reportingPeriods: ['2026-03-31', '2026-06-30'], currency: null });
assert.equal(fundamentals.balanceSheet.debtGap, 'date');
assert.equal(fundamentals.balanceSheet.netCashGap, 'date');
assert.deepEqual(
    [fundamentals.balanceSheet.currentDebt, fundamentals.balanceSheet.noncurrentDebt].map(({ value, reportingPeriod }) => [value, reportingPeriod]),
    [[20, '2026-06-30'], [80, '2026-03-31']],
);
assert.equal(fundamentals.cash, 0);
assert.deepEqual(fundamentals.metricProvenance.cash.reportingPeriods, ['2026-06-30']);
assert.equal(fundamentals.shares, 115);
assert.deepEqual(fundamentals.metricProvenance.shares.reportingPeriods, ['2026-06-30']);
assert.equal(fundamentals.shareChangePercent, 10);
assert.deepEqual(fundamentals.metricProvenance.shareChange.reportingPeriods, ['2024-12-31', '2025-12-31']);

const { parseResearchSnapshotResponse, parseResearchQuoteResponse } = load('src/lib/research/snapshot-input.ts');
const instant = (val, fields = {}) => ({
    val, end: '2025-12-31', filed: '2026-02-02', form: '10-K', fp: 'FY', accn: '0000000001-26-000001', ...fields,
});
const balanceGaap = {
    Revenues: usd(instant(500, { start: '2025-01-01' })),
    LongTermDebtCurrent: usd(instant(20)),
    LongTermDebtNoncurrent: usd(instant(-20)),
    CashAndCashEquivalentsAtCarryingValue: usd(instant(-5), instant(300, { dimension: 'segment' }), instant(400, { start: '' })),
};
const withBalance = changes => parseSecCompanyFacts({ facts: { 'us-gaap': { ...balanceGaap, ...changes } } });
const matchedBalance = withBalance({});
assert.deepEqual([matchedBalance.cash, matchedBalance.debt, matchedBalance.balanceSheet.netCashGap], [-5, 0, null]);
assert.deepEqual(
    [matchedBalance.history[0].cash, matchedBalance.history[0].debt, matchedBalance.history[0].balanceSheet.netCashGap],
    [-5, 0, null],
);
for (const [changes, gap] of [
    [{ LongTermDebtNoncurrent: { units: { CAD: [instant(80)] } } }, 'currency'],
    [{ LongTermDebtNoncurrent: undefined, LongTermDebtAndFinanceLeaseObligationsNoncurrent: usd(instant(80)) }, 'basis'],
    [{ LongTermDebtNoncurrent: usd(instant(80, { accn: '0000000001-26-000002' })) }, 'basis'],
]) {
    const { debt, balanceSheet } = withBalance(changes);
    assert.deepEqual([debt, balanceSheet.debtGap, balanceSheet.netCashGap, balanceSheet.noncurrentDebt.value], [null, gap, gap, 80]);
}
const currentMismatch = withBalance({
    LongTermDebt: usd(instant(80)),
    CashAndCashEquivalentsAtCarryingValue: usd(instant(-5), instant(100, {
        end: '2026-06-30', filed: '2026-08-01', form: '10-Q', fp: 'Q2', accn: '0000000001-26-000003',
    })),
});
assert.deepEqual([currentMismatch.cash, currentMismatch.debt, currentMismatch.balanceSheet.netCashGap], [100, 80, 'date']);
assert.deepEqual(currentMismatch.metricProvenance.debt.reportingPeriods, ['2025-12-31']);
assert.deepEqual(
    [currentMismatch.history[0].cash, currentMismatch.history[0].debt, currentMismatch.history[0].balanceSheet.netCashGap],
    [-5, 80, null],
    'An older aligned annual period stays readable under its own date and never supplies latest-period cash.',
);
const olderReportedTotal = withBalance({
    LongTermDebt: usd(instant(80)),
    LongTermDebtCurrent: usd(instant(30, {
        end: '2026-06-30', filed: '2026-08-01', form: '10-Q', fp: 'Q2', accn: '0000000001-26-000003',
    })),
});
assert.deepEqual(
    [olderReportedTotal.debt, olderReportedTotal.balanceSheet.debtGap, olderReportedTotal.balanceSheet.reportedDebt.value],
    [null, 'date', 80],
);
assert.equal(olderReportedTotal.history[0].debt, 80);
const currencyMismatch = withBalance({ CashAndCashEquivalentsAtCarryingValue: { units: { EUR: [instant(100)] } } });
assert.deepEqual([currencyMismatch.cash, currencyMismatch.debt, currencyMismatch.balanceSheet.netCashGap], [100, 0, 'currency']);
const cashUnavailable = withBalance({ CashAndCashEquivalentsAtCarryingValue: undefined });
assert.deepEqual([cashUnavailable.cash, cashUnavailable.debt, cashUnavailable.balanceSheet.netCashGap], [null, 0, 'missing']);
const restrictedCash = withBalance({
    CashAndCashEquivalentsAtCarryingValue: undefined,
    CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents: usd(instant(200)),
});
assert.deepEqual([restrictedCash.cash, restrictedCash.debt, restrictedCash.balanceSheet.netCashGap], [200, 0, 'basis']);
const negativeDebt = withBalance({ LongTermDebt: usd(instant(-10)) });
assert.deepEqual([negativeDebt.debt, negativeDebt.balanceSheet.netCashGap], [-10, null]);
const withoutAccession = val => instant(val, { accn: undefined });
const noFilingDebtComponents = withBalance({
    LongTermDebtCurrent: usd(withoutAccession(20)),
    LongTermDebtNoncurrent: usd(withoutAccession(80)),
});
assert.deepEqual(
    [noFilingDebtComponents.debt, noFilingDebtComponents.balanceSheet.debtGap,
        noFilingDebtComponents.balanceSheet.currentDebt.value, noFilingDebtComponents.balanceSheet.noncurrentDebt.value],
    [null, 'basis', 20, 80],
);
const noFilingCashAndDebt = withBalance({
    CashAndCashEquivalentsAtCarryingValue: usd(withoutAccession(100)),
    LongTermDebtCurrent: undefined,
    LongTermDebtNoncurrent: undefined,
    LongTermDebt: usd(withoutAccession(80)),
});
assert.deepEqual([noFilingCashAndDebt.cash, noFilingCashAndDebt.debt, noFilingCashAndDebt.balanceSheet.netCashGap], [100, 80, 'basis']);
for (const amounts of [[100, 80], [80, 100]]) {
    const conflictingCash = withBalance({
        CashAndCashEquivalentsAtCarryingValue: usd(
            ...amounts.map(value => instant(value)),
            instant(60, { end: '2024-12-31' }),
        ),
    });
    assert.deepEqual([conflictingCash.cash, conflictingCash.history[0].cash, conflictingCash.balanceSheet.netCashGap], [null, null, 'missing']);
    const conflictingDebt = withBalance({ LongTermDebtCurrent: usd(...amounts.map(value => instant(value))) });
    assert.deepEqual([conflictingDebt.debt, conflictingDebt.history[0].debt, conflictingDebt.balanceSheet.currentDebt], [null, null, null]);
}
const duplicateCash = withBalance({ CashAndCashEquivalentsAtCarryingValue: usd(instant(0), instant(0)) });
assert.deepEqual([duplicateCash.cash, duplicateCash.balanceSheet.netCashGap], [0, null]);
for (const directDebt of [
    usd(instant(80, { filed: '2026-02-01', accn: '0000000001-26-000002' })),
    { units: { CAD: [instant(80)] } },
]) {
    const compatiblePair = withBalance({ LongTermDebt: directDebt });
    assert.deepEqual(
        [compatiblePair.debt, compatiblePair.balanceSheet.netCashGap, compatiblePair.balanceSheet.reportedDebt.value],
        [0, null, 80], 'A verified pair on the same date can supply debt when a separate total is incompatible with cash.',
    );
    assert.equal(compatiblePair.history[0].debt, 0);
}
const newerReportedTotal = withBalance({
    LongTermDebt: usd(instant(80, { end: '2026-06-30', filed: '2026-08-01', form: '10-Q', fp: 'Q2' })),
});
assert.deepEqual([newerReportedTotal.debt, newerReportedTotal.balanceSheet.netCashGap], [80, 'date']);
const { balanceSheetCushion } = load('src/lib/research/financial-display.ts');
const { buildPeerBenchmark } = load('src/lib/research/peer-benchmark.ts');
const { buildResearchEvidence } = load('src/lib/research/assistant.ts');
const snapshotWith = fundamentals => ({ ...researchSnapshotFixture.data, fundamentals });
const peerRatio = f => buildPeerBenchmark(snapshotWith(f), []).metrics.find(metric => metric.key === 'debtToCash').subjectValue;
const aligned = withBalance({ CashAndCashEquivalentsAtCarryingValue: usd(instant(100)), LongTermDebt: usd(instant(80)) });
assert.equal(balanceSheetCushion(aligned).netCash, 20);
assert.equal(peerRatio(aligned), 0.8);
assert.equal(buildResearchEvidence(snapshotWith(aligned)).find(item => item.id === 'net-cash').reportingPeriod, '2025-12-31');
assert.equal(balanceSheetCushion(matchedBalance).netCash, -5);
assert.equal(balanceSheetCushion({
    ...noFilingCashAndDebt, balanceSheet: { ...noFilingCashAndDebt.balanceSheet, netCashGap: null },
}), null, 'Downstream arithmetic checks the filing even when a supplied gap claims alignment.');
for (const f of [currentMismatch, olderReportedTotal, currencyMismatch, restrictedCash, noFilingDebtComponents, noFilingCashAndDebt]) {
    assert.equal(balanceSheetCushion(f), null);
    assert.equal(peerRatio(f), null);
    assert.equal(buildResearchEvidence(snapshotWith(f)).some(item => item.id === 'net-cash'), false);
}
const balancePayload = structuredClone(researchSnapshotFixture);
balancePayload.data.fundamentals = matchedBalance;
assert.deepEqual(parseResearchSnapshotResponse(balancePayload).fundamentals.balanceSheet, matchedBalance.balanceSheet);
for (const corrupt of [
    f => { f.cash = null; },
    f => { f.debt = 10; },
    f => { f.metricProvenance.cash.reportingPeriods = ['2025-09-30']; },
    f => { f.metricProvenance.debt.currency = 'EUR'; },
    f => { f.balanceSheet.noncurrentDebt.accession = '0000000001-26-000002'; },
    f => { f.history[0].balanceSheet.cash.reportingPeriod = '2024-12-31'; },
]) {
    const invalid = structuredClone(balancePayload);
    corrupt(invalid.data.fundamentals);
    assert.throws(() => parseResearchSnapshotResponse(invalid));
}
const cashPayload = structuredClone(researchSnapshotFixture);
cashPayload.data.fundamentals = cashPeriods;
assert.deepEqual(parseResearchSnapshotResponse(cashPayload).fundamentals.history, cashPeriods.history);
for (const corrupt of [
    row => { row.freeCashFlow = 170; },
    row => { row.cashFlowInputs.capitalStart = '2025-02-30'; },
    row => { row.cashFlowInputs.capitalStart = '2025-12-01'; },
    row => { row.cashFlowInputs.operatingCashFlow = null; },
    row => { row.currency = 'EUR'; },
]) {
    const invalid = structuredClone(cashPayload);
    corrupt(invalid.data.fundamentals.history[0]);
    assert.throws(() => parseResearchSnapshotResponse(invalid));
}
const payload = structuredClone(researchSnapshotFixture);
payload.data.fundamentals = fundamentals;
payload.data.quote = { ...payload.data.quote, observedAt: '2026-10-20T20:00:00.000Z' };
assert.deepEqual(parseResearchSnapshotResponse(payload).fundamentals.metricProvenance, fundamentals.metricProvenance);
for (const corrupt of [
    metric => { metric.reportingPeriods = ['2026-02-30']; },
    metric => { metric.reportingPeriods = ['2026-06-30', '2026-06-30']; },
    metric => { metric.reportingPeriods = '2026-06-30'; },
    metric => { metric.currency = 'unknown currency'; },
]) {
    const invalid = structuredClone(payload);
    corrupt(invalid.data.fundamentals.metricProvenance.debt);
    assert.throws(() => parseResearchSnapshotResponse(invalid));
}
const legacy = structuredClone(payload);
delete legacy.data.fundamentals.metricProvenance;
for (const row of legacy.data.fundamentals.history) delete row.cashFlowInputs;
assert.doesNotThrow(() => parseResearchSnapshotResponse(legacy), 'Older snapshots remain readable without invented provenance.');
assert.throws(() => parseResearchQuoteResponse({ data: { quote: { ...payload.data.quote, observedAt: 'unknown' } } }));
const { researchMetricPeriodLabel, formatResearchTimestamp } = load('src/lib/research/metric-provenance.ts');
assert.equal(researchMetricPeriodLabel(legacy.data.fundamentals, 'debt'), 'Reporting date unavailable');
assert.match(researchMetricPeriodLabel(fundamentals, 'debt'), /2026-03-31 and 2026-06-30; dates differ/);
assert.equal(formatResearchTimestamp(null), 'Unavailable');
assert.match(formatResearchTimestamp(payload.data.quote.observedAt), /20 Oct 2026.*20:00 UTC/);

// SEC outstanding share provenance and the independent annual dilution series.
{
    const sourceUrl = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0001111111.json';
    const source = (val, end, filed, accn) => shareInstant(val, end, filed, '10-Q', accn);
    const original = source(118, '2026-07-24', '2026-07-26', '0001111111-26-000008');
    const amendment = { ...original, val: 120, filed: '2026-08-01', form: '10-Q/A', accn: '0001111111-26-000009' };
    const annualShare = (val, end, filed, accn) => shareInstant(val, end, filed, '10-K', accn, 'FY');
    const weighted = [
        { ...annualShare(110, '2025-12-31', '2026-02-20', '0001111111-26-000005'), start: '2025-01-01' },
        { ...annualShare(100, '2024-12-31', '2025-02-20', '0001111111-25-000005'), start: '2024-01-01' },
    ];
    const dei = { EntityCommonStockSharesOutstanding: shares(original, amendment) };
    const gaap = {
        Revenues: usd(fact(1200, '2025-12-31', true), fact(1000, '2024-12-31', true)),
        NetIncomeLoss: usd(fact(120, '2025-12-31', true), fact(90, '2024-12-31', true)),
        NetCashProvidedByUsedInOperatingActivities: usd(fact(200, '2025-12-31', true)),
        PaymentsToAcquirePropertyPlantAndEquipment: usd(fact(80, '2025-12-31', true)),
        CommonStockSharesOutstanding: shares(
            annualShare(107, '2025-12-31', '2026-02-20', '0001111111-26-000005'),
            annualShare(97, '2024-12-31', '2025-02-20', '0001111111-25-000005'),
        ),
        WeightedAverageNumberOfDilutedSharesOutstanding: shares(...weighted, { ...weighted[0], start: '2025-02-15', val: 777 }),
    };
    const parseShares = (deiFacts, gaapFacts = gaap) => parseSecCompanyFacts({ facts: { dei: deiFacts, 'us-gaap': gaapFacts } }, sourceUrl);
    const financials = parseShares(dei);
    const { annualDilutedEpsGrowth, annualShareSeries } = load('src/lib/research/financial-display.ts');
    const selected = {
        source: 'SEC EDGAR', sourceUrl, namespace: 'dei', concept: 'EntityCommonStockSharesOutstanding', unit: 'shares',
        reportingDate: amendment.end, filedDate: amendment.filed, form: amendment.form, accession: amendment.accn, basis: 'outstanding',
    };
    assert.equal(parseSecCompanyFacts({ facts: { dei } }, sourceUrl).shares, 120, 'A DEI-only response supplies outstanding shares.');
    assert.equal(financials.shares, 120);
    assert.deepEqual(financials.metricProvenance.shares.secShare, selected, 'The selected amendment carries its full origin and point-in-time basis.');
    const alternate = { ...gaap, EntityCommonStockSharesOutstanding: shares({ ...amendment, val: 125 }) };
    assert.equal(parseShares(dei, alternate).shares, 120, 'At the same date, prefer DEI over alternative representations.');
    alternate.EntityCommonStockSharesOutstanding = shares({ ...amendment, end: '2026-07-25', val: 125 });
    assert.equal(parseShares(dei, alternate).shares, 125, 'A newer supported GAAP observation can still take precedence.');
    assert.deepEqual(parseShares({ EntityCommonStockSharesOutstanding: shares(amendment, original, amendment) }).metricProvenance.shares.secShare,
        selected, 'Filing amendments and exact duplicates select the same reading in any order.');
    const ambiguous = { EntityCommonStockSharesOutstanding: shares(amendment, { ...amendment, val: 39 }) };
    assert.equal(parseShares(ambiguous).shares, null, 'Conflicting top-ranked counts are never added or selected arbitrarily.');
    const classOnly = { EntityCommonStockSharesOutstanding: shares(
        { ...amendment, val: 39, dimensions: { StatementClassOfStockAxis: 'ClassAMember' } },
        { ...amendment, val: 81, dimensions: { StatementClassOfStockAxis: 'ClassBMember' } },
    ) };
    const annualOnly = { ...gaap, CommonStockSharesOutstanding: undefined };
    assert.equal(parseShares(classOnly, annualOnly).shares, null, 'Explicit share classes and weighted averages cannot supply outstanding shares.');
    const invalidMetadata = { EntityCommonStockSharesOutstanding: { units: {
        shares: [
            { ...amendment, accn: null }, { ...amendment, end: '2026-07-32' }, { ...amendment, end: '2026-08-02' },
            { ...amendment, start: '2026-07-01' }, { ...amendment, form: 'unverified' },
        ],
        pure: [amendment],
    } } };
    assert.equal(parseShares(invalidMetadata, annualOnly).shares, null, 'An unsupported unit, duration, form, accession or date cannot establish a verified count.');
    assert.deepEqual(financials.history.map(row => [row.shares, row.shareBasis, row.secShare.periodStart]),
        [[110, 'diluted average', '2025-01-01'], [100, 'diluted average', '2024-01-01']]);
    assert.equal(financials.shareChangePercent, 10);
    assert.equal(annualShareSeries(financials).shareBasisLabel, 'Annual diluted average shares');
    assert.equal(annualDilutedEpsGrowth(financials.history).toFixed(2), '21.21');
    const shortenedIncome = parseShares(dei, { ...gaap, Revenues: usd(
        { ...fact(1200, '2025-12-31', true), start: '2025-02-01' }, fact(1000, '2024-12-31', true),
    ), NetIncomeLoss: usd(
        { ...fact(120, '2025-12-31', true), start: '2025-02-01' }, fact(90, '2024-12-31', true),
    ) });
    assert.equal(shortenedIncome.history[0].annualNetIncome, 120);
    assert.equal(annualDilutedEpsGrowth(shortenedIncome.history), null, 'SEC income and diluted shares must cover the same fiscal duration.');
    assert.equal(annualDilutedEpsGrowth(financials.history.map(row => ({ ...row, netIncomePeriodStart: undefined }))), null,
        'Legacy SEC periods without the income start cannot establish diluted EPS growth.');
    const mixedAnnual = parseShares(dei, { ...gaap, WeightedAverageNumberOfDilutedSharesOutstanding: shares(weighted[0]) });
    assert.deepEqual(mixedAnnual.history.map(row => row.shareBasis), ['diluted average', 'outstanding']);
    assert.equal(mixedAnnual.shareChangePercent, null);
    assert.equal(annualShareSeries(mixedAnnual), null, 'The annual comparison and chart never combine different share bases.');
    assert.equal(annualDilutedEpsGrowth(mixedAnnual.history), null, 'Learn does not use a fiscal-end share count to estimate diluted EPS.');
    const zeroAnnual = parseShares(dei, {
        ...gaap, WeightedAverageNumberOfDilutedSharesOutstanding: shares({ ...weighted[0], val: 0 }, weighted[1]),
    });
    assert.deepEqual(annualShareSeries(zeroAnnual).points.map(point => [point.shares, point.heightPercent]), [[100, 100], [0, 0]],
        'A genuine zero is the latest annual share point.');

    const { parseYahooResearchChart } = load('src/lib/research/yahoo-research.ts');
    const seconds = day => Date.parse(`${day}T20:00:00Z`) / 1000;
    const chartPayload = ({ start = '2026-07-24', end = '2026-08-03', observed = end, currency = 'USD', events = { splits: {} }, closes = [10, 10, 10] } = {}) =>
        ({ chart: { result: [{
            meta: { symbol: 'SHAR', range: '5y', dataGranularity: '1d', shortName: 'Share fixture', regularMarketPrice: 10, currency, ...(observed && { regularMarketTime: seconds(observed) }) },
            timestamp: [seconds(start), seconds('2026-07-29'), seconds(end)], indicators: { quote: [{ open: closes, close: closes, high: closes, low: closes }] },
            events,
        }] } });
    const basePayload = chartPayload();
    const baseQuote = parseYahooResearchChart(basePayload, true);
    assert.deepEqual(baseQuote.splitCoverage, { startDate: '2026-07-24', endDate: '2026-08-03' },
        'The actual split-enabled response provides bounds even when a recent listing returns short history.');
    assert.equal(parseYahooResearchChart(basePayload).splitCoverage, undefined, 'A chart without requested split events cannot establish coverage.');
    let providerPayload = basePayload;
    let availableFacts = financials;
    const providerOverrides = {
        'sec-edgar.ts': { fetchSecFundamentals: async () => availableFacts },
        'security-classification.ts': { getSecurityClassification: async () => null },
    };
    const stubbedPaths = Object.keys(providerOverrides).map(name => path.resolve('src/lib/research', name));
    stubbedPaths.forEach((providerPath, index) => moduleOverrides.set(providerPath, Object.values(providerOverrides)[index]));
    const originalFetch = globalThis.fetch;
    const originalNow = Date.now;
    let longerHistory;
    let longerReads = 0;
    try {
        globalThis.fetch = async (url, options) => {
            if (new URL(url).searchParams.has('period1')) {
                longerReads++;
                const query = new URL(url).searchParams;
                assert.equal(query.get('events'), 'splits');
                assert.equal(query.get('interval'), '1d');
                assert.equal(query.get('includeAdjustedClose'), 'false');
                assert.equal(Number(query.get('period2')), Date.parse('2026-08-04') / 1000);
                assert.equal(Number(query.get('period2')) - Number(query.get('period1')), 40 * 365 * 86400);
                assert.equal(options.redirect, 'error');
                assert.ok(options.signal instanceof AbortSignal);
                return longerHistory(options.signal);
            }
            assert.equal(String(url), 'https://query1.finance.yahoo.com/v8/finance/chart/SHAR?interval=1d&range=5y&events=splits');
            return Response.json(providerPayload);
        };
        const { GET } = load('src/app/api/research/symbol/[symbol]/route.ts');
        const read = async () => {
            const response = await GET(new Request('http://localhost/api/research/symbol/SHAR?market=US&benchmark=defer'),
                { params: Promise.resolve({ symbol: 'SHAR' }) });
            assert.equal(response.status, 200);
            return parseResearchSnapshotResponse(await response.json());
        };
        const snapshot = await read();
        assert.deepEqual(snapshot.valuation.secShare, selected);
        const ratios = snapshot => [
            snapshot.valuation.marketCap, snapshot.valuation.priceEarnings, snapshot.valuation.priceSales, snapshot.valuation.freeCashFlowYieldPercent,
        ];
        assert.deepEqual(ratios(snapshot), [1200, 10, 1, 10], 'Current valuation uses the DEI count and USD annual financials.');
        for (const corrupt of [
            data => { data.valuation.shareCount = 110; },
            data => { delete data.valuation.secShare; data.valuation.shareCount = null; },
            data => { data.valuation.secShare.namespace = 'us-gaap'; },
            data => { data.fundamentals.history[0].secShare.periodStart = '2025-02-30'; },
            data => { data.fundamentals.metricProvenance.shares.secShare.unit = 'pure'; },
        ]) {
            const invalid = structuredClone(snapshot);
            corrupt(invalid);
            assert.throws(() => parseResearchSnapshotResponse({ success: true, data: invalid }));
        }
        const noEvents = chartPayload();
        delete noEvents.chart.result[0].events;
        const invalidEvents = [
            {}, null, { splits: null }, { splits: [] },
            { splits: { bad: { date: 'unknown' } } },
            { splits: { bad: { date: 1_800_000_000_000 } } }, // Milliseconds in a Unix-seconds field.
        ];
        for (const payload of [noEvents, ...invalidEvents.map(events => chartPayload({ events }))]) {
            providerPayload = payload;
            const uncovered = await read();
            assert.deepEqual(ratios(uncovered), [null, null, null, null]);
            assert.equal(uncovered.fundamentals.shares, 120);
            assert.equal(uncovered.valuation.shareCount, null);
            assert.equal(uncovered.chart.provenance.splits.coverage, null);
            assert.match(uncovered.warnings.join(' '), /split coverage does not span/);
        }
        providerPayload = chartPayload({ currency: 'CAD' });
        assert.deepEqual(ratios(await read()), [1200, null, null, null], 'Market capitalization uses the quote currency while USD SEC ratios require a USD quote.');
        const splitOn = day => ({ [seconds(day)]: { date: seconds(day), numerator: 2, denominator: 1 } });
        for (const corrupt of [
            row => { row.meta.symbol = 'OTHER'; },
            row => { row.meta.range = '1y'; },
            row => { row.meta.dataGranularity = '1wk'; },
            row => { row.timestamp.reverse(); },
            row => { row.timestamp[1] = null; },
            row => { row.timestamp[1] = row.timestamp[0]; },
            row => { row.timestamp[0] = seconds('2026-07-15'); },
            row => { row.indicators.quote[0].close = [10, null, 10]; },
            row => { row.indicators.quote[0].close = [10, 10]; },
            row => { row.events.splits = splitOn('2026-07-23'); },
            row => { row.events.splits = splitOn('2026-08-04'); },
            row => { row.events.splits = { bad: { date: seconds(amendment.end), numerator: 2, denominator: 1 } }; },
            row => { row.events.splits = splitOn(amendment.end); row.events.splits[seconds(amendment.end)].denominator = 0; },
        ]) {
            providerPayload = chartPayload();
            corrupt(providerPayload.chart.result[0]);
            const invalid = await read();
            assert.deepEqual(ratios(invalid), [null, null, null, null]);
            assert.equal(invalid.chart.provenance.splits.coverage, null);
        }
        providerPayload = chartPayload({ events: { splits: splitOn('2024-12-16') } });
        const extended = providerPayload.chart.result[0];
        extended.timestamp = Array.from({ length: 601 }, (_, i) => seconds('2026-08-03') - (600 - i) * 86400);
        const prices = extended.timestamp.map((_, i) => i < 236 ? 999 : 10);
        extended.indicators.quote = [{ open: prices, high: prices, low: prices, close: prices, volume: prices }];
        const recovered = await read();
        assert.deepEqual(ratios(recovered), [1200, 10, 1, 10], 'An explicit earlier split establishes evidence without crossing the share date.');
        assert.deepEqual(recovered.chart.provenance.splits, { dates: ['2024-12-16'],
            coverage: { startDate: '2024-12-11', endDate: '2026-08-03' } });
        assert.equal(recovered.chart.points.length, 365);
        assert.equal(recovered.chart.points[0].time, '2025-08-04');
        assert.equal(recovered.chart.points[0].ma50, null, 'Older prices never seed the technical series.');
        assert.equal(recovered.technicals.high52Week, 10);
        const { splitGap } = load('src/lib/research/business-quality.ts');
        assert.equal(splitGap(recovered.chart, 'USD', '2024-12-31', '2025-12-31'), null);
        assert.match(splitGap(recovered.chart, 'USD', '2024-12-11', '2025-12-11'), /Split reported 2024-12-16/);
        assert.match(splitGap(recovered.chart, 'USD', '2023-12-31', '2024-12-10'), /incomplete/);
        const validHistory = structuredClone(providerPayload);
        delete extended.events;
        extended.indicators.adjclose = [{ adjclose: prices }];
        assert.deepEqual(ratios(await read()), [null, null, null, null], 'Equal closes and adjusted closes cannot certify a missing map.');
        assert.equal(longerReads, 0, 'Missing listing metadata, existing events and malformed maps cannot request a replacement.');
        const longPayload = () => {
            const row = structuredClone(extended);
            row.meta.range = '';
            row.timestamp.unshift(row.meta.firstTradeDate);
            row.indicators = { quote: [{ close: row.timestamp.map(() => 777) }] };
            row.events = { splits: splitOn('2024-12-10') };
            return { chart: { error: null, result: [row] } };
        };
        Object.assign(extended.meta, { instrumentType: 'EQUITY', exchangeTimezoneName: 'America/New_York',
            firstTradeDate: seconds('2024-12-10'), exchangeName: 'NMS' });
        longerHistory = () => Response.json(longPayload());
        const restored = await read();
        assert.deepEqual(ratios(restored), [1200, 10, 1, 10]);
        assert.equal(restored.chart.provenance.source, 'Yahoo Finance');
        assert.deepEqual(restored.chart.provenance.splits, { dates: [], coverage: recovered.chart.provenance.splits.coverage });
        assert.deepEqual(restored.chart.points, recovered.chart.points);
        assert.deepEqual(restored.technicals, recovered.technicals);
        assert.equal(splitGap(restored.chart, 'USD', '2024-12-31', '2025-12-31'), null);
        assert.equal(annualShareSeries(financials, restored.chart).cumulativeChangePercent, 10);
        assert.equal(annualShareSeries(financials).cumulativeChangePercent, null);
        assert.equal(annualShareSeries(financials).points.at(-1).shareChangePercent, null);
        const unsigned = structuredClone(financials);
        delete unsigned.history[1].secShare;
        assert.equal(annualShareSeries(unsigned, restored.chart).cumulativeChangePercent, null);
        const { fetchYahooResearchChart } = load('src/lib/research/yahoo-research.ts');
        const fullChart = await fetchYahooResearchChart('SHAR', 'US', '5y');
        assert.deepEqual(fullChart.provenance.splits, restored.chart.provenance.splits);
        assert.equal(fullChart.points.length, 601);
        assert.equal(longerReads, 1, 'Chart and snapshot reuse the same verified event history.');
        const { sinceReview } = load('src/lib/research/since-review.ts');
        const { createResearchRecord, appendResearchReview } = load('src/lib/research/records.ts');
        const saved = createResearchRecord({ symbol: 'SHAR', market: 'US', companyName: 'Fixture', saveOnly: true });
        const review = appendResearchReview({ ...saved, decisionJournal: { ...saved.decisionJournal,
            observedPrice: 8, observedCurrency: 'USD' } }, '2025-12-30T20:00:00Z');
        const priceChange = snapshot => sinceReview(review, snapshot, Date.parse(snapshot.fetchedAt), true).price.change;
        assert.equal(priceChange(restored), 25);
        extended.events = { splits: { bad: {} } };
        assert.equal((await read()).valuation.marketCap, null);
        delete extended.events;
        extended.indicators.quote[0].close = [...prices];
        extended.indicators.quote[0].close[350] = null;
        assert.equal((await read()).valuation.marketCap, null);
        extended.indicators.quote[0].close = prices;
        assert.equal(longerReads, 1, 'Cached evidence never rescues a malformed primary response.');
        for (const corrupt of [
            row => { delete row.events; },
            row => { row.events.splits = {}; },
            row => { row.meta.symbol = 'OTHER'; },
            row => { delete row.meta.symbol; },
            row => { row.meta.dataGranularity = '1mo'; },
            row => { row.meta.currency = 'CAD'; },
            row => { row.meta.firstTradeDate++; },
            row => { row.meta.exchangeName = 'NYQ'; },
            row => { row.timestamp.pop(); row.indicators.quote[0].close.pop(); },
            row => { row.timestamp.splice(117, 1); row.indicators.quote[0].close.splice(117, 1); },
            row => { row.indicators.quote[0].close[45] = null; },
            row => { row.events.splits.bad = { date: seconds('2024-12-10') }; },
            row => { row.events.splits[seconds('2024-12-10')].numerator = 0; },
        ]) {
            extended.meta.firstTradeDate++;
            longerHistory = () => {
                const payload = longPayload();
                corrupt(payload.chart.result[0]);
                return Response.json(payload);
            };
            const unavailable = await read();
            assert.deepEqual(ratios(unavailable), [null, null, null, null]);
            assert.equal(unavailable.chart.provenance.splits.coverage, null);
            assert.equal(annualShareSeries(financials, unavailable.chart).cumulativeChangePercent, null);
            assert.equal(priceChange(unavailable), null);
        }
        extended.meta.firstTradeDate++;
        longerHistory = () => new Response(null, { status: 429 });
        assert.equal((await read()).valuation.shareCount, null);
        const controller = new AbortController();
        let pendingBody;
        longerHistory = signal => ({ status: 200, json: () => {
            pendingBody = signal;
            controller.abort();
            return Promise.reject(signal.reason);
        } });
        const { fetchYahooResearch } = load('src/lib/research/yahoo-research.ts');
        const aborted = await fetchYahooResearch('SHAR', 'US', controller.signal, '5y');
        assert.ok(pendingBody.aborted);
        assert.equal(aborted.splitCoverage, undefined);
        assert.equal(aborted.price, 10);
        longerHistory = () => {
            const payload = longPayload();
            payload.chart.result[0].events.splits = { ...splitOn('2025-04-01'), ...splitOn('2026-08-03') };
            return Response.json(payload);
        };
        const crossing = await read();
        assert.match(crossing.warnings.join(' '), /A chart split occurred/);
        assert.equal(crossing.valuation.shareCount, null);
        assert.equal(priceChange(crossing), null);
        assert.equal(annualShareSeries(financials, crossing.chart).points.at(-1).shareChangePercent, null);
        assert.match(splitGap(crossing.chart, 'USD', '2024-12-31', '2025-12-31'), /Split reported 2025-04-01/);
        providerPayload = chartPayload({ events: { splits: splitOn(amendment.end) } });
        assert.deepEqual(ratios(await read()), [1200, 10, 1, 10], 'Only splits after the share reporting date invalidate that count.');
        providerPayload = chartPayload({ events: { splits: splitOn('2026-08-03') } });
        assert.deepEqual(ratios(await read()), [null, null, null, null], 'The quote day is included in the split check.');
        const split = splitOn('2026-07-26');
        providerPayload = chartPayload({ events: { splits: split } });
        assert.deepEqual(ratios(await read()), [null, null, null, null], 'A split between the share date and quote withholds share-based valuation.');
        providerPayload = chartPayload({ events: { splits: { ...split, bad: {} } } });
        const partial = await read();
        assert.deepEqual(ratios(partial), [null, null, null, null]);
        assert.match(partial.warnings.join(' '), /A chart split occurred/);
        assert.deepEqual(partial.chart.provenance.splits, { dates: ['2026-07-26'], coverage: null });
        providerPayload = chartPayload({ observed: '2026-07-10' });
        assert.deepEqual(ratios(await read()), [null, null, null, null], 'A quote before the dated share observation cannot use it.');
        providerPayload = chartPayload({ observed: '2026-07-28' });
        assert.deepEqual(ratios(await read()), [null, null, null, null], 'A quote before a selected amendment cannot use its unpublished share value.');
        providerPayload = chartPayload({ observed: null });
        const undated = await read();
        assert.deepEqual(ratios(undated), [null, null, null, null], 'Undated quotes cannot establish split coverage.');
        assert.match(undated.warnings.join(' '), /quote observation date is unavailable/);
        providerPayload = chartPayload({ end: '2026-08-02', observed: '2026-08-03' });
        assert.deepEqual(ratios(await read()), [null, null, null, null], 'Split coverage must extend through the quote day.');
        providerPayload = chartPayload({ closes: [null, null, 10] });
        const short = await read();
        assert.deepEqual(short.chart.provenance.splits.coverage, { startDate: '2026-08-03', endDate: '2026-08-03' });
        assert.deepEqual(ratios(short), [null, null, null, null], 'A timestamp without a positive close cannot extend coverage to the share date.');
        providerPayload = validHistory;
        availableFacts = parseShares({ EntityCommonStockSharesOutstanding: shares(
            source(55, '2025-07-01', '2025-07-28', '0001111111-25-000008'),
        ) }, annualOnly);
        const stale = await read();
        assert.ok(stale.chart.provenance.splits.coverage, 'The longer annual evidence must not extend the SEC valuation window.');
        assert.equal(stale.fundamentals.shares, 55, 'Keep the older dated count inspectable.');
        assert.deepEqual(ratios(stale), [null, null, null, null], 'An SEC share date before the returned 1Y chart cannot rule out missed splits.');
        assert.match(stale.warnings.join(' '), /split coverage does not span the SEC share reporting date/);
        providerPayload = basePayload;
        availableFacts = parseShares(ambiguous);
        assert.deepEqual(ratios(await read()), [null, null, null, null], 'Ambiguity is not repaired with the annual weighted average.');
        availableFacts = parseShares({ EntityCommonStockSharesOutstanding: shares({ ...amendment, val: 0 }) });
        const zero = await read();
        assert.equal(zero.valuation.shareCount, 0);
        assert.deepEqual(ratios(zero), [null, null, null, null], 'A reported zero remains visible and cannot supply a positive share denominator.');
        availableFacts = parseShares({ EntityCommonStockSharesOutstanding: shares({ ...amendment, val: 120.5 }) });
        assert.equal((await read()).valuation.marketCap, 1205, 'Retain precision for a decimal SEC share value.');

        // Calendar recovery requires two verified Yahoo omissions and matching public windows.
        let now = Date.parse('2026-08-04T01:00:00Z'); // Still Monday in New York.
        Date.now = () => now;
        extended.meta.firstTradeDate++;
        providerPayload = { chart: { result: [extended], error: null } };
        availableFacts = financials;
        const calendar = [];
        for (let time = seconds('2026-04-24'); time <= seconds('2026-08-04'); time += 86400) {
            const day = new Date(time * 1000);
            if (day.getUTCDay() % 6 === 0) continue;
            const date = day.toISOString().slice(0, 10);
            const executionDate = `${day.getUTCMonth() + 1}/${date.slice(8)}/2026`;
            const symbol = date === '2026-05-04' ? 'EARLY' : date === '2026-07-31' ? 'LATE' : date === '2026-08-04' ? 'SHAR' : 'OTHER';
            calendar.push({ date, row: { symbol, name: 'Company', executionDate, ratio: ['EARLY', 'LATE'].includes(symbol) ? '2 : 1' : '1:10' } });
        }
        const requests = [];
        let change = () => {};
        let wrongControl = false;
        const yahooFetch = globalThis.fetch;
        longerHistory = () => {
            const result = longPayload();
            delete result.chart.result[0].events;
            return Response.json(result);
        };
        globalThis.fetch = async (url, options) => {
            const { hostname, searchParams, pathname } = new URL(url);
            if (hostname === 'api.nasdaq.com') {
                const start = searchParams.get('date');
                requests.push(start);
                const payload = { message: null, status: { rCode: 200, bCodeMessage: null, developerMessage: null },
                    data: { asOf: 'Mon, Aug 3, 2026', headers: { symbol: 'SYMBOL', ratio: 'RATIO', executionDate: 'EFFECTIVE DATE' },
                        rows: calendar.filter(item => item.date >= start).map(item => ({ ...item.row })).reverse() } };
                change(payload, start);
                return Response.json(payload);
            }
            if (searchParams.get('range') === '1y') {
                const symbol = pathname.split('/').at(-1);
                requests.push(symbol);
                const date = calendar.find(item => item.row.symbol === symbol).date;
                const row = structuredClone(extended);
                Object.assign(row.meta, { symbol, range: '1y' });
                const eventDate = wrongControl ? '2026-07-30' : date;
                row.events = { splits: splitOn(eventDate) };
                row.events.splits[seconds(eventDate)].splitRatio = '2:1';
                return Response.json({ chart: { error: null, result: [row] } });
            }
            return yahooFetch(url, options);
        };
        const [recent, recentChart] = await Promise.all([read(), fetchYahooResearchChart('SHAR', 'US', '5y')]);
        assert.deepEqual(requests.sort(), ['2026-04-24', '2026-05-01', 'EARLY', 'LATE']);
        assert.deepEqual(recent.chart.provenance.splits, { dates: [], source: 'Nasdaq split calendar',
            coverage: { startDate: '2026-05-01', endDate: '2026-08-03' } });
        assert.deepEqual(recentChart.provenance.splits, recent.chart.provenance.splits);
        const inflated = structuredClone(recent);
        inflated.chart.provenance.splits.coverage.startDate = '2021-08-03';
        assert.equal(parseResearchSnapshotResponse({ success: true, data: inflated }).chart.provenance.splits.coverage, null);
        assert.equal(recent.chart.provenance.source, 'Yahoo Finance');
        assert.ok(recent.sources.includes('Nasdaq split calendar'));
        const { ChartProvenance } = load('src/components/ResearchChartProvenance.tsx');
        assert.match(renderToStaticMarkup(React.createElement(ChartProvenance, { provenance: recent.chart.provenance })),
            /Nasdaq split calendar.*2026-05-01.*2026-08-03/);
        assert.deepEqual(recent.chart.points, restored.chart.points);
        assert.deepEqual(recent.technicals, restored.technicals);
        assert.deepEqual(ratios(recent), [1200, 10, 1, 10]);
        assert.equal(annualShareSeries(financials, recent.chart).cumulativeChangePercent, null);
        assert.equal(priceChange(recent), null);
        availableFacts = parseShares({ EntityCommonStockSharesOutstanding: shares({ ...amendment, end: '2026-04-30' }) }, gaap);
        const outside = await read();
        assert.equal(outside.valuation.marketCap, null);
        assert.match(outside.warnings.join(' '), /Nasdaq split coverage/);
        availableFacts = financials;
        extended.events = { splits: { ...split, bad: {} } };
        assert.equal((await read()).valuation.marketCap, null, 'A cached calendar never replaces a known Yahoo veto.');
        delete extended.events;
        for (const corrupt of [
            p => { p.data.rows = []; },
            p => { p.data.rows.splice(-15); },
            p => { p.data.rows.splice(0, 12); },
            p => { p.data.rows.splice(20, 12); },
            p => { p.data.rows.push(p.data.rows[3]); },
            p => { p.data.asOf = 'Tue, Aug 4, 2026'; },
            p => { p.data.hasMore = true; },
            p => { p.status.rCode = 206; },
            p => { p.data.rows[0].executionDate = '6/31/2026'; },
            p => { p.data.rows[0].ratio = '1:0'; },
            p => { p.data.rows[0].symbol = ''; },
            (p, start) => { if (start === '2026-05-01') p.data.rows[5].ratio = '1:15'; },
            (p, start) => { if (start === '2026-05-01') p.data.rows.splice(23, 1); },
            () => { wrongControl = true; },
        ]) {
            now += 301_000;
            change = corrupt;
            const rejected = await read();
            assert.equal(rejected.chart.provenance.splits.coverage, null, String(corrupt));
            assert.equal(rejected.valuation.marketCap, null);
            assert.equal(rejected.quote.price, 10);
        }
        wrongControl = false;
        now += 301_000;
        change = p => { Object.assign(p.data.rows[1], { symbol: 'SHAR', ratio: '5%' }); };
        const distribution = await read();
        assert.deepEqual(distribution.chart.provenance.splits.dates, ['2026-08-03']);
        assert.equal(distribution.valuation.marketCap, null);
        assert.match(distribution.warnings.join(' '), /Nasdaq reported a split/);
        now += 301_000;
        const cancellation = new AbortController();
        change = () => cancellation.abort();
        const cancelled = await fetchYahooResearch('SHAR', 'US', cancellation.signal, '5y');
        assert.equal(cancelled.splitCoverage, undefined);
        assert.equal(cancelled.price, 10);
    } finally {
        globalThis.fetch = originalFetch;
        Date.now = originalNow;
        stubbedPaths.forEach(providerPath => moduleOverrides.delete(providerPath));
        modules.delete(path.resolve('src/lib/research/snapshot.ts'));
    }
}

const priorFetch = globalThis.fetch;
let providerReturnedAt = 0;
try {
    globalThis.fetch = async () => {
        await new Promise(resolve => setTimeout(resolve, 20));
        providerReturnedAt = Date.now();
        return new Response(JSON.stringify({ chart: { result: [{
            meta: { regularMarketPrice: 10.02, regularMarketTime: Date.parse(payload.data.quote.observedAt) / 1000, currency: 'GBp' },
            timestamp: [], indicators: { quote: [{ close: [], volume: [] }] },
        }] } }));
    };
    const returned = await load('src/lib/research/quote.ts').getResearchQuote('AAPL', 'US');
    assert.equal(returned.quote.observedAt, payload.data.quote.observedAt, 'Batch quote path retains the provider observation timestamp.');
    assert.equal(returned.quote.currency, 'GBp');
    assert.ok(Date.parse(returned.fetchedAt) >= providerReturnedAt, 'Retrieval time is recorded after the provider response, not before the request.');
} finally {
    globalThis.fetch = priorFetch;
}

const my = await isolatedSnapshot().snapshot().getResearchSnapshot('5347', 'MY', undefined, false);
assert.deepEqual(my.fundamentals.metricProvenance.shares.reportingPeriods, ['2025-12-31']);
assert.equal(my.valuation.marketCap, null, 'Annual diluted-average shares are still never substituted for quote outstanding shares.');

const { createResearchRecord } = load('src/lib/research/records.ts');
const { createWatchlistItemV6 } = load('src/components/v6/research-records-v6.ts');
const { applyResearchQuoteV6, applyResearchSnapshotV6 } = load('src/components/v6/research-snapshot-v6.ts');
const { formatPriceV6 } = load('src/components/v6/research-v6.ts');
const record = createResearchRecord({ symbol: 'AAPL', market: 'US', companyName: 'Fixture', saveOnly: true });
const item = createWatchlistItemV6(record, 0);
const quote = { name: 'Fixture', price: 10.02, currency: 'MYR', dailyChangePercent: null, observedAt: '2026-10-20T20:00:00.000Z' };
assert.equal(formatPriceV6(applyResearchQuoteV6(item, quote)), '10.02 MYR', 'Provider currency is used even when different from the saved market.');
assert.equal(formatPriceV6(applyResearchQuoteV6(item, { ...quote, currency: 'GBp' })), '10.02 GBp');
assert.equal(formatPriceV6(applyResearchQuoteV6(item, { ...quote, currency: null })), '10.02 (currency not recorded)');
assert.equal(applyResearchQuoteV6(item, quote).dailyChange, undefined);
assert.equal(applyResearchQuoteV6(item, { ...quote, dailyChangePercent: 0 }).dailyChange, 0);
assert.match(applyResearchSnapshotV6(item, payload.data).debtLevel, /2026-03-31 and 2026-06-30/);

const { ResearchDetailV6 } = load('src/components/v6/ResearchDetailV6.tsx');
const noop = () => {};
const detail = recordOverride => renderToStaticMarkup(React.createElement(ResearchDetailV6, {
    ticker: item, records: [recordOverride], items: [item], record: recordOverride, theme: 'light', liveQuote: quote,
    liveQuoteRetrievedAt: '2026-10-21T10:00:00.000Z', activeTab: 'overview', startReview: false,
    stagedEvidence: null, workflowTemplateId: null, saving: false, saveError: null,
    onTabChange: noop, onReadinessNavigate: noop, onSave: noop, onReviewChange: noop, onSnapshot: noop, onSnapshotState: noop, onDelete: noop, presentation: 'v7',
}));
const bookmarked = detail(record);
assert.match(bookmarked, /Your saved decision · Not recorded/);
assert.match(bookmarked, /no personal review recorded/);
assert.match(bookmarked, /Daily change unavailable/);
assert.doesNotMatch(bookmarked, /\+0\.00%|Research reviewed|Decision · Watch/);
assert.match(bookmarked, /Quote observed.*20 Oct 2026.*20:00 UTC/);
assert.match(bookmarked, /Quote response retrieved.*21 Oct 2026.*10:00 UTC/);
const reviewed = detail({ ...record, decisionJournal: { ...record.decisionJournal, decision: 'Avoid' } });
assert.match(reviewed, /Your saved decision · Avoid/);
assert.match(reviewed, /Calculated checklist status: Watch/);

const oldBookmark = { ...record, lastReviewedAt: '2020-01-01' };
const { InvestmentPolicyGuardrailsV6 } = load('src/components/v6/InvestmentPolicyGuardrailsV6.tsx');
const policyMarkup = renderToStaticMarkup(React.createElement(InvestmentPolicyGuardrailsV6, {
    records: [oldBookmark], items: [item], theme: 'light', onOpen: noop,
}));
assert.match(policyMarkup, /Not reviewed/);
assert.match(policyMarkup, /1 record needs a dated personal review/);
assert.doesNotMatch(policyMarkup, /Reviewed \d+ days ago|null days|NaN days|>Within policy<\/span>|>0 violations<\/span>/);

const { ResearchMarketContextV6 } = load('src/components/v6/MarketResearchHandoffV6.tsx');
const handoff = { market: 'US', mode: 'standard', score: 60, tier: 'buy', freshness: 'fresh', coverage: 'strong', conflicts: [], snapshotAt: new Date().toISOString() };
const contextMarkup = records => renderToStaticMarkup(React.createElement(ResearchMarketContextV6, {
    handoff, items: [createWatchlistItemV6(records[0], 0)], records, theme: 'light', onOpen: noop,
}));
assert.match(contextMarkup([oldBookmark]), /0 owned or stale reviews/, 'The Market handoff does not count an old bookmark as a stale personal review.');
assert.match(contextMarkup([{ ...oldBookmark, decisionJournal: { ...oldBookmark.decisionJournal, decision: 'Watch' } }]), /1 owned or stale review/, 'Legacy authored decisions keep their stale-review priority.');

const { watchlist } = load('src/components/research/ResearchDashboardV2.tsx');
const { mergeSavedMarketExposureWatchlist } = load('src/components/v6/MarketWatchlistExposureV6.tsx');
const { buildMarketWatchlistExposure } = load('src/lib/research/market-exposure.ts');
const seededSymbol = watchlist.find(candidate => candidate.market === 'US').symbol;
const savedExposureRecords = [{ ...oldBookmark, symbol: seededSymbol }, { ...oldBookmark, symbol: 'BOOK' }];
const mappedExposure = mergeSavedMarketExposureWatchlist(savedExposureRecords, []);
const exposures = buildMarketWatchlistExposure({ metadata: { market: 'US', score_drivers: [] }, components: {} }, mappedExposure);
for (const symbol of [seededSymbol, 'BOOK']) {
    assert.equal(mappedExposure.find(candidate => candidate.symbol === symbol).lastReviewedAt, null, 'Both seeded replacements and added bookmarks retain missing authorship in the Exposure mapper.');
    assert.equal(exposures.find(candidate => candidate.symbol === symbol).reviewAgeDays, null);
    assert.equal(exposures.find(candidate => candidate.symbol === symbol).reviewStatus, 'not-reviewed');
}

// Exercise the real request parsers and evaluators; replace only provider/SQL enrichment boundaries.
const snapshotRequests = [];
const catalystRequests = [];
const dualEarningsDate = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
const { earningsCoverageWarning, EARNINGS_COVERAGE_PARTIAL_WARNING } = load('src/lib/research/catalysts.ts');
let catalystCoverage = 'complete';
moduleOverrides.set(path.resolve('src/lib/research/snapshot.ts'), { getResearchSnapshot: async (symbol, market) => {
    snapshotRequests.push([market, symbol]);
    const snapshot = structuredClone(researchSnapshotFixture.data);
    if (symbol !== 'DUAL') return snapshot;
    const observedAt = new Date().toISOString();
    return {
        ...snapshot, symbol, market, fetchedAt: observedAt,
        quote: { ...snapshot.quote, observedAt, currency: market === 'MY' ? 'MYR' : 'USD', price: market === 'MY' ? 12 : 24 },
    };
} });
moduleOverrides.set(path.resolve('src/lib/research/catalysts.ts'), {
    earningsCoverageWarning,
    fetchUpcomingCatalysts: async (symbols) => {
        catalystRequests.push(symbols);
        const catalysts = symbols.includes('DUAL') ? new Map([['DUAL', {
            date: dualEarningsDate, type: 'earnings', timing: 'after-hours', fiscalQuarterEnding: null,
            epsForecast: null, source: 'Fizland earnings calendar',
        }]]) : new Map();
        return { coverage: catalystCoverage, catalysts };
    },
});
moduleOverrides.set(path.resolve('src/lib/research/macro-calendar.ts'), { fetchResearchMacroCalendar: async () => ({ events: [], warnings: [] }) });
moduleOverrides.set(path.resolve('src/lib/research/research-attention.ts'), { enrichResearchInboxWithAttention: async inbox => inbox });
const { buildResearchAlertRequest, monitoredAlertRecords } = load('src/lib/research/alert-request.ts');
const { buildResearchCalendarRequest } = load('src/lib/research/calendar-request.ts');
const monitoredBookmark = {
    ...oldBookmark,
    decisionJournal: { ...oldBookmark.decisionJournal, nextReviewAt: '2026-07-01' },
    monitoringRules: { ...oldBookmark.monitoringRules, earningsWithinDays: null, structuredTriggers: { version: 1, migrationState: 'current', rules: [
        { id: 'age', enabled: true, purpose: 'scheduled-evidence-review', metric: 'research-age-days', operator: 'above', threshold: 30 },
    ] } },
};
const alertBody = buildResearchAlertRequest([createWatchlistItemV6(monitoredBookmark, 0)], [monitoredBookmark]);
const alertsRoute = load('src/app/api/research/alerts/route.ts');
const inboxRoute = load('src/app/api/research/inbox/route.ts');
const calendarRoute = load('src/app/api/research/calendar/route.ts');
const ownerAccess = load('src/lib/owner-access.ts');
const originalOwnerSecret = process.env.OWNER_ACCESS_SECRET;
process.env.OWNER_ACCESS_SECRET = 'provenance-fixture-secret-0123456789abcdef';
try {
    const cookie = `${ownerAccess.ownerAccessCookieName}=${await ownerAccess.issueOwnerAccessToken(process.env.OWNER_ACCESS_SECRET)}`;
    const post = (route, body, authenticated = false) => new Request(`http://localhost/api/research/${route}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(authenticated ? { cookie } : {}) }, body: JSON.stringify(body),
    });
    const alerts = await alertsRoute.POST(post('alerts', alertBody));
    assert.equal(alerts.status, 200, 'The Alerts route accepts null as a missing authored-review date.');
    const coverage = (await alerts.json()).data.triggerCoverage;
    assert.equal(coverage[0].status, 'unavailable');
    assert.equal(coverage[0].market, 'US');
    assert.equal(coverage[0].observed, null);
    assert.match(coverage[0].detail, /no personal review is recorded/);

    const dualRecord = (market, threshold, lastReviewedAt) => {
        const saved = createResearchRecord({ symbol: 'DUAL', market, companyName: `Fixture ${market}` });
        return {
            ...saved, lastReviewedAt,
            monitoringRules: { ...saved.monitoringRules, reviewAgeDays: null, earningsWithinDays: market === 'US' ? 21 : null,
                structuredTriggers: { version: 1, migrationState: 'current', rules: [
                    { id: 'price', enabled: true, purpose: 'opportunity-review', metric: 'price', operator: 'above', threshold },
                    { id: 'earnings', enabled: true, purpose: 'scheduled-evidence-review', metric: 'earnings-within-days', operator: 'within', threshold: 7 },
                ] },
            },
        };
    };
    const us = dualRecord('US', 30, '2026-07-01');
    const my = dualRecord('MY', 10, '2026-07-02');
    const { parseWatchlist } = load('src/components/shared/research-connected-data.ts');
    const savedListings = parseWatchlist({ success: true, data: [us, my] });
    assert.deepEqual(savedListings.map(({ market, symbol }) => [market, symbol]), [['US', 'DUAL'], ['MY', 'DUAL']]);
    assert.throws(() => parseWatchlist({ success: true, data: [us, my, us] }), /Duplicate saved securities/);
    const monitored = monitoredAlertRecords([...savedListings, { ...us, symbol: ' dual ' }]);
    const dualBody = buildResearchAlertRequest(monitored, [my, us]);
    assert.deepEqual(
        dualBody.map(input => [input.market, input.symbol, input.lastReviewedAt, input.monitoringRules.structuredTriggers.rules[0].threshold]),
        [['US', 'DUAL', '2026-07-01', 30], ['MY', 'DUAL', '2026-07-02', 10]],
    );
    snapshotRequests.length = 0;
    catalystRequests.length = 0;
    const duplicate = await alertsRoute.POST(post('alerts', [dualBody[0], { ...dualBody[0], symbol: ' dual ' }]));
    assert.equal(duplicate.status, 400);
    assert.match((await duplicate.json()).error, /listings must be unique/i);
    assert.equal(snapshotRequests.length, 0, 'Reject a duplicate before reaching the snapshot provider.');
    assert.equal(catalystRequests.length, 0, 'Reject a duplicate before reaching the calendar provider.');

    const dualAlerts = await alertsRoute.POST(post('alerts', [{ ...dualBody[0], symbol: ' dual ' }, dualBody[1]]));
    assert.equal(dualAlerts.status, 200);
    const dualData = (await dualAlerts.json()).data;
    assert.equal(dualData.monitoredCount, 2);
    assert.deepEqual(snapshotRequests.splice(0), [['US', 'DUAL'], ['MY', 'DUAL']]);
    assert.deepEqual(catalystRequests.splice(0), [['DUAL']], 'Only the listed US security can use the earnings feed.');
    assert.deepEqual(
        dualData.triggerCoverage.map(entry => [entry.market, entry.symbol, entry.rule.id, entry.status]),
        [
            ['US', 'DUAL', 'price', 'not-matched'], ['US', 'DUAL', 'earnings', 'not-matched'],
            ['MY', 'DUAL', 'price', 'matched'], ['MY', 'DUAL', 'earnings', 'unavailable'],
        ],
    );
    assert.equal(dualData.triggerCoverage[0].observed.value, 24);
    assert.equal(dualData.triggerCoverage[1].observed.observedAt, dualEarningsDate);
    assert.equal(dualData.triggerCoverage[2].observed.value, 12);
    assert.equal(dualData.triggerCoverage[3].observed, null);
    assert.deepEqual(dualData.alerts.map(entry => [entry.market, entry.symbol, entry.kind]), [['MY', 'DUAL', 'structured-trigger']]);
    assert.deepEqual(dualData.alerts[0].structuredTrigger, dualData.triggerCoverage[2]);

    catalystCoverage = 'partial';
    const partialAlerts = (await (await alertsRoute.POST(post('alerts', dualBody))).json()).data;
    assert.ok(partialAlerts.warnings.includes(EARNINGS_COVERAGE_PARTIAL_WARNING));
    assert.equal(partialAlerts.triggerCoverage[1].status, 'unavailable', 'A later known date cannot clear a rule whose earlier window has gaps.');
    const wideEarningsRule = dualBody.map(input => ({ ...input, monitoringRules: { ...input.monitoringRules,
        structuredTriggers: { ...input.monitoringRules.structuredTriggers, rules: input.monitoringRules.structuredTriggers.rules
            .map(rule => rule.metric === 'earnings-within-days' ? { ...rule, threshold: 25 } : rule) },
    } }));
    const partialMatch = (await (await alertsRoute.POST(post('alerts', wideEarningsRule))).json()).data;
    assert.equal(partialMatch.triggerCoverage[1].status, 'matched', 'A supplied date can still match a wider rule within partial coverage.');
    assert.equal(partialMatch.triggerCoverage[1].observed.observedAt, dualEarningsDate);
    assert.equal(partialMatch.triggerCoverage[1].observed.source, 'Fizland earnings calendar');
    assert.match(partialMatch.triggerCoverage[1].observed.freshness, /estimated/);
    assert.equal(partialMatch.triggerCoverage[3].status, 'unavailable', 'MY rules remain outside US provider coverage.');
    catalystCoverage = 'complete';

    const { parseResearchAlertsResponse } = load('src/components/v6/ResearchAlertsV6.tsx');
    const parseAlerts = data => parseResearchAlertsResponse({ success: true, data });
    assert.deepEqual(parseAlerts(dualData), dualData);
    const [matched] = dualData.alerts;
    assert.throws(() => parseAlerts({ ...dualData, alerts: [{ ...matched, market: undefined }] }), /Invalid research alerts data/);
    assert.throws(() => parseAlerts({ ...dualData, alerts: [{ ...matched, market: 'US' }] }), /Invalid research alerts data/);
    assert.throws(() => parseAlerts({ ...dualData, triggerCoverage: [{ ...dualData.triggerCoverage[0], market: 'unknown' }] }), /Invalid research alerts data/);

    const bothMatch = dualBody.map(input => ({
        ...input, targetBuyZone: '10 - 30',
        monitoringRules: { ...input.monitoringRules, structuredTriggers: {
            ...input.monitoringRules.structuredTriggers, rules: [{ ...input.monitoringRules.structuredTriggers.rules[0], threshold: 10 }],
        } },
    }));
    const bothResponse = await alertsRoute.POST(post('alerts', bothMatch));
    assert.equal(bothResponse.status, 200);
    const matching = (await bothResponse.json()).data.alerts;
    assert.deepEqual(matching.map(entry => `${entry.market}:${entry.kind}`).sort(), [
        'MY:market-condition', 'MY:structured-trigger', 'US:market-condition', 'US:structured-trigger',
    ]);
    assert.equal(new Set(matching.map(entry => entry.id)).size, 4, 'Same-symbol alerts have different IDs when the market differs.');

    assert.equal((await inboxRoute.POST(post('inbox', alertBody))).status, 401, 'Nullable dates do not bypass the real Inbox owner boundary.');
    const inbox = await inboxRoute.POST(post('inbox', alertBody, true));
    assert.equal(inbox.status, 200, 'The authenticated Inbox route accepts the nullable authored date.');
    assert.equal((await inbox.json()).data.items.some(entry => entry.kind === 'stale'), false, 'No legacy or structured stale-review item is fabricated for the bookmark.');
    const dualInbox = await inboxRoute.POST(post('inbox', [{ ...dualBody[0], targetBuyZone: '20 - 30' }, dualBody[1]], true));
    assert.equal(dualInbox.status, 200);
    const { parseResearchInboxResponse } = load('src/lib/research/inbox-input.ts');
    const inboxEntries = parseResearchInboxResponse(await dualInbox.json()).items;
    assert.deepEqual(inboxEntries.map(entry => entry.title), ['Inside buy zone', 'Opportunity review', 'Earnings approaching']);
    assert.match(inboxEntries[0].detail, /Price 24\.00/);
    assert.equal(inboxEntries[2].eventDate, dualEarningsDate);
    assert.equal(inboxEntries[2].source, 'Fizland earnings calendar');
    for (const invalidDate of ['2026-02-30', undefined]) {
        const invalid = [{ ...alertBody[0], lastReviewedAt: invalidDate }];
        assert.equal((await alertsRoute.POST(post('alerts', invalid))).status, 400);
        assert.equal((await inboxRoute.POST(post('inbox', invalid, true))).status, 400);
    }
    const calendar = await calendarRoute.POST(post('calendar', buildResearchCalendarRequest([monitoredBookmark])));
    assert.equal(calendar.status, 200, 'The Calendar route accepts the nullable personal date.');
    const events = (await calendar.json()).data.events;
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'review');
    assert.equal(events[0].sourceDate, '2026-07-01', 'The explicit first-review schedule survives the request boundary unchanged.');
} finally {
    if (originalOwnerSecret === undefined) delete process.env.OWNER_ACCESS_SECRET;
    else process.env.OWNER_ACCESS_SECRET = originalOwnerSecret;
}

const { ResearchConnectedPanel } = load('src/components/shared/ResearchConnectedPanels.tsx');
const panel = (tab, snapshot) => renderToStaticMarkup(React.createElement(ResearchConnectedPanel, {
    tab, market: snapshot.market, snapshot, loading: false, advanced: false,
    onBenchmarkRequest: noop, benchmarkError: false, benchmarkLoading: false, chartRange: '1Y', setChartRange: noop, chartDate: null, setChartDate: noop,
}));
assert.match(panel('Financials', payload.data), /Components reported 2026-03-31 and 2026-06-30; dates differ/);
assert.match(panel('Financials', legacy.data), /Reporting date unavailable/);
assert.match(panel('Valuation', payload.data), /not historical ratios at the financial year end/);
assert.match(panel('Valuation', my), /Share reporting date unavailable/);

const { overviewMetricGap } = load('src/lib/research/overview-metric-gap.ts');
const { V9ResearchKeyMetrics } = load('src/components/v9/V9ResearchKeyMetrics.tsx');
const { V9ProfitAndCashFlow } = load('src/components/v9/V9ProfitAndCashFlow.tsx');
const overview = {
    ...researchSnapshotFixture.data,
    quote: { ...researchSnapshotFixture.data.quote, instrumentType: 'EQUITY', observedAt: '2026-08-01T20:00:00Z' },
    fundamentals: cashPeriods,
    valuation: { ...researchSnapshotFixture.data.valuation, marketCap: 1000, reportingPeriod: cashPeriods.reportingPeriod },
};
assert.deepEqual(overviewMetricGap(overview, 'freeCashFlowYieldPercent'), {
    reportingPeriod: '2025-12-31',
    status: 'unavailable', reason: 'Fiscal periods differ. Operating cash flow starts 2025-01-01. Capital spending starts 2025-02-01.',
    context: 'Fiscal year ended 2025-12-31 · Quote observed 1 Aug 2026, 20:00 UTC',
});
assert.match(renderToStaticMarkup(React.createElement(V9ProfitAndCashFlow, { snapshot: overview })), /fiscal periods differ\. Operating cash flow starts 2025-01-01\. Capital spending starts 2025-02-01/);
const cashCurrency = {
    ...overview,
    fundamentals: {
        ...fundamentals, freeCashFlow: null,
        annualCurrencyMismatches: ['CAD', 'USD'].map(currency => ({ currency, field: 'freeCashFlow', value: null, reportingPeriod: '2025-12-31' })),
    },
};
assert.match(overviewMetricGap(cashCurrency, 'freeCashFlowYieldPercent').reason, /capital spending use different currencies \(CAD and USD\)/);
const mismatchOnly = {
    ...cashCurrency, valuation: { ...cashCurrency.valuation, reportingPeriod: null },
    fundamentals: { ...cashCurrency.fundamentals, reportingPeriod: null, history: [] },
};
assert.equal(overviewMetricGap(mismatchOnly, 'freeCashFlowYieldPercent').reportingPeriod, '2025-12-31');
assert.match(overviewMetricGap(cashCurrency, 'priceEarnings').reason, /did not supply annual net income/);
for (const margin of ['grossMarginPercent', 'operatingMarginPercent']) {
    assert.match(overviewMetricGap(cashCurrency, margin).reason, /reason is unavailable/);
    const withAnnualRevenue = annualRevenue => ({ ...cashCurrency, fundamentals: { ...cashCurrency.fundamentals, annualRevenue } });
    assert.match(overviewMetricGap(withAnnualRevenue(null), margin).reason, /did not supply annual revenue/);
    assert.match(overviewMetricGap(withAnnualRevenue(0), margin).reason, /Annual revenue was zero/);
    assert.equal(overviewMetricGap({ ...cashCurrency, fundamentals: { ...cashCurrency.fundamentals, [margin]: 0 } }, margin), null);
}
assert.match(overviewMetricGap({ ...overview, quote: { ...overview.quote, currency: 'CAD' } }, 'priceEarnings').context, /Quote observed 1 Aug 2026, 20:00 UTC/);
for (const [annualNetIncome, wording] of [[0, 'zero'], [-20, 'negative']]) {
    const financial = { ...overview, fundamentals: { ...overview.fundamentals, annualNetIncome } };
    assert.equal(overviewMetricGap(financial, 'priceEarnings').reason, `Annual net income was ${wording}.`);
    assert.match(panel('Valuation', financial), /Annual net income is zero or negative/);
    assert.doesNotMatch(overviewMetricGap({ ...financial, valuation: { ...financial.valuation, reportingPeriod: '2022-12-31' } }, 'priceEarnings').reason, /negative|was zero/);
}
const comparison = { ...fundamentals.history[0], comparisonPeriod: '2023-12-31', comparableAnnual: false };
const unaligned = { ...overview, fundamentals: { ...fundamentals, revenueGrowthPercent: null, history: [comparison] } };
assert.deepEqual(overviewMetricGap(unaligned, 'revenueGrowthPercent'), {
    reportingPeriod: '2025-12-31',
    status: 'unavailable', reason: 'The reporting dates do not form a comparable annual pair.', context: 'Fiscal year ended 2025-12-31 · Comparison year ended 2023-12-31',
});
const zeroBaseline = { ...unaligned, fundamentals: { ...unaligned.fundamentals, history: [{ ...comparison, comparableAnnual: true, comparisonRevenue: 0 }] } };
assert.match(overviewMetricGap(zeroBaseline, 'revenueGrowthPercent').reason, /comparison year was zero/);
const undated = { ...researchSnapshotFixture.data, quote: { ...overview.quote, observedAt: null } };
assert.deepEqual(overviewMetricGap(undated, 'operatingMarginPercent'), {
    reportingPeriod: null,
    status: 'unavailable', reason: 'The reason is unavailable in this response.', context: '',
});
const { verifiedResearchInstrument } = load('src/lib/research/instrument-classification.ts');
const classifiedAt = '2026-08-02T00:00:00Z';
const classification = { source: 'Yahoo Finance', instrumentType: 'EQUITY', retrievedAt: classifiedAt, sector: null, industry: null };
const renderMetrics = snapshot => renderToStaticMarkup(React.createElement(V9ResearchKeyMetrics, {
    snapshot, instrument: verifiedResearchInstrument(snapshot.quote, Date.parse(classifiedAt)),
}));
const reported = {
    ...overview,
    quote: { ...overview.quote, classification },
    fundamentals: { ...overview.fundamentals, operatingMarginPercent: -2, revenueGrowthPercent: 0 },
    valuation: { ...overview.valuation, priceEarnings: 23, freeCashFlowYieldPercent: 0 },
};
assert.deepEqual([...renderMetrics(reported).matchAll(/<strong>([^<]+)<\/strong>/g)].map(([, value]) => value), ['23.0×', '0.00%', '-2.0%', '+0.0%']);
assert.match(renderMetrics({ ...reported, valuation: { ...reported.valuation, freeCashFlowYieldPercent: -2.5 } }), /<strong>-2\.50%<\/strong>/);

const fundQuote = { ...reported.quote, instrumentType: 'ETF', classification: { ...classification, instrumentType: 'ETF' } };
assert.equal(verifiedResearchInstrument(fundQuote, Date.parse(classifiedAt)), 'ETF');
for (const quote of [fundQuote, { ...fundQuote, classification: null }, { ...fundQuote, classification }]) {
    const metrics = renderMetrics({ ...reported, quote, technicals: { ...reported.technicals, low52Week: null, averageVolume20: 0 } });
    assert.match(metrics, /52-week closing low<\/small><strong>Unavailable/);
    assert.match(metrics, /20-session average volume<\/small><strong>0/);
    assert.doesNotMatch(metrics, /P\/E Ratio|Operating Margin|23\.0×/);
}
for (const quote of [{ ...fundQuote, instrumentType: null }, { ...fundQuote, classification: null }, { ...fundQuote, classification }]) {
    assert.equal(verifiedResearchInstrument(quote, Date.parse(classifiedAt)), 'unknown');
}
assert.equal(verifiedResearchInstrument(fundQuote, Date.parse('2026-08-05')), 'unknown');
assert.equal(verifiedResearchInstrument(fundQuote, Date.parse('2026-08-01')), 'unknown');
const malformedQuote = { ...fundQuote, instrumentType: 'INDEX', classification: { ...fundQuote.classification, instrumentType: 'INDEX' } };
const parsed = parseResearchSnapshotResponse({ success: true, data: { ...researchSnapshotFixture.data, quote: malformedQuote } });
assert.equal(parsed.quote.classification, null);
assert.equal(parsed.quote.price, fundQuote.price);
assert.deepEqual(parsed.chart, researchSnapshotFixture.data.chart);

// Exercise the V9 assessment against parsed annual statements and the independent calendar states.
const { V9ResearchEvidenceSummary } = load('src/components/v9/V9ResearchEvidenceSummary.tsx');
const annualPair = (latest, prior) => usd(...[latest, prior].map((value, index) => ({
    ...fact(value, `${2026 - index}-06-30`, true), start: `${2025 - index}-07-01`,
})));
const divergent = {
    ...overview, symbol: 'EXAMPLE', fetchedAt: classifiedAt,
    quote: { ...overview.quote, classification: { ...classification, sector: 'Technology', industry: 'Software' } },
    fundamentals: parseSecCompanyFacts({ facts: { 'us-gaap': {
        Revenues: annualPair(117800, 100000), NetIncomeLoss: annualPair(13134, 10000),
        NetCashProvidedByUsedInOperatingActivities: annualPair(15000, 13000),
        PaymentsToAcquirePropertyPlantAndEquipment: annualPair(5646, 3000),
    } } }),
    valuation: { ...researchSnapshotFixture.data.valuation, reportingPeriod: '2026-06-30' },
    warnings: ['Passive benchmark data is temporarily unavailable.', 'Yahoo split coverage does not span the SEC share reporting date through the current quote.'],
};
const renderEvidence = (snapshot, current = null) => renderToStaticMarkup(React.createElement(V9ResearchEvidenceSummary, {
    snapshot, now: Date.parse(classifiedAt), instrument: verifiedResearchInstrument(snapshot.quote, Date.parse(classifiedAt)),
    earnings: { supported: snapshot.market === 'US', current }, financialsHref: '/financials', valuationHref: '/valuation',
    filingsHref: '/filings', sourcesHref: '/sources', technicalsHref: '/technicals',
}));
const originalEvidence = structuredClone(divergent);
const assessmentHtml = renderEvidence(parseResearchSnapshotResponse({ success: true, data: divergent }));
const conditions = (html, preview = false) => {
    const detail = html.match(preview ? /<summary>What could change this\?<\/summary>(.*?)<\/details>/ : /<summary>What could change this assessment\?<\/summary>(.*?)<\/details>/);
    assert.ok(detail, 'Expected assessment disclosure');
    return detail[1];
};
assert.match(conditions(assessmentHtml), /Revenue growth \(17\.8%\) becomes a concern below 0%.*Annual net income \(USD 13,134\).*at zero or below.*Free cash flow \(USD 9,354\)/);
const estimate = { type: 'earnings', market: 'US', symbol: divergent.symbol, displayDate: '2026-08-10',
    sourceDate: '2026-08-10', source: 'Nasdaq earnings calendar' };
assert.match(conditions(renderEvidence(divergent, { event: estimate })), /2026-08-10 \(unconfirmed, Nasdaq earnings calendar\)/);
for (const event of [{ ...estimate, symbol: 'OTHER' }, { ...estimate, source: 'unknown' },
    { ...estimate, displayDate: '2026-08-01', sourceDate: '2026-08-01' }]) {
    assert.doesNotMatch(conditions(renderEvidence(divergent, { event })), /Earnings estimate/);
}
const zero = { ...divergent.fundamentals, revenueGrowthPercent: 0, annualNetIncome: 0, freeCashFlow: null };
assert.match(conditions(renderEvidence({ ...divergent, fundamentals: zero })), /growth \(0%\) becomes a concern below 0%.*net income .*becomes support above zero.*Free cash flow is unavailable/);
assert.match(conditions(renderEvidence({ ...divergent, fundamentals: { ...zero, revenueGrowthPercent: -0.001 } })),
    /growth \(-0.001%\) becomes support at 0% or above/);
const nonComparable = structuredClone(divergent);
nonComparable.fundamentals.history[0].comparableAnnual = false;
assert.doesNotMatch(conditions(renderEvidence(nonComparable)), /17\.8%/);
assert.match(assessmentHtml, /3 accounting checks available.*Year ended 2026-06-30/);
assert.match(assessmentHtml, /Net income rose 31\.34%\. Free cash flow stayed positive and fell 6\.46% year over year/);
assert.match(assessmentHtml, /None flagged by the current-period checks/);
assert.match(assessmentHtml, /Compare operating cash flow and capital spending with the year ended 2025-06-30.*href="\/financials#v9-profit-title"/);
assert.match(assessmentHtml, /href="\/valuation">Valuation ratios unavailable.*Yahoo split coverage.*href="\/sources"/);
assert.match(assessmentHtml, /Company classification · Technology · Software.*Checking earnings dates/);
assert.doesNotMatch(assessmentHtml, /Provider source notices|caused by|due to|buy or sell/i);
assert.deepEqual(divergent, originalEvidence);
assert.match(renderEvidence(divergent, { failed: true }), /Earnings dates unavailable/);
assert.match(renderEvidence(divergent, { event: null }), /No earnings date supplied/);
assert.match(renderEvidence(divergent, { event: {} }), /Earnings date unconfirmed/);
const priceOnly = renderEvidence({ ...divergent, fundamentals: researchSnapshotFixture.data.fundamentals, warnings: [] });
assert.match(priceOnly, /No accounting checks available.*cannot be assessed from the price alone/);
assert.doesNotMatch(conditions(priceOnly), /becomes/);
assert.doesNotMatch(priceOnly, /Cash-flow bridge|stayed positive/);
const partialValuation = { ...divergent, valuation: { ...divergent.valuation, marketCap: 500, priceSales: 4, freeCashFlowYieldPercent: 0 }, warnings: [] };
assert.match(renderEvidence(partialValuation), /3 accounting checks available.*Partial valuation.*Not supplied: P\/E\./);
assert.match(renderEvidence({ ...partialValuation, valuation: { ...partialValuation.valuation, priceEarnings: 5 } }), /Valuation measures available/);
const stale = renderEvidence({ ...divergent, fetchedAt: '2026-07-20T00:00:00Z' });
assert.match(stale, /older data.*refresh the available data/i);
assert.match(conditions(stale), /older than two days/);
assert.doesNotMatch(conditions(stale), /becomes/);
assert.doesNotMatch(stale, /Cash-flow bridge/);
const conflicting = structuredClone(divergent);
conflicting.fundamentals.history[0].sourceUrl = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json';
conflicting.fundamentals.history[1].sourceUrl = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000002.json';
assert.doesNotMatch(renderEvidence(conflicting), /31\.34%|6\.46%|Cash-flow bridge/);
for (const mutate of [
    f => f.history.pop(), f => f.history.push({ ...f.history[1] }), f => f.history[1].currency = 'CAD',
    f => f.history[1].source = 'Yahoo Finance', f => f.history[1].reportingPeriod = '2024-06-30',
    f => f.history[0].comparisonPeriod = '2024-06-30', f => f.history[0].comparableAnnual = false,
    f => f.history[0].netIncomePeriodStart = '2025-07-02', f => f.history[1].cashFlowInputs.capitalStart = '2024-08-01',
    f => f.history[1].freeCashFlow = null, f => f.history[1].annualNetIncome = 0,
    f => f.history[1].freeCashFlow = -1, f => f.annualNetIncome += 1,
]) {
    const copy = structuredClone(divergent);
    mutate(copy.fundamentals);
    const html = renderEvidence(copy);
    assert.doesNotMatch(html, /stayed positive|Cash-flow bridge/);
    assert.match(html, /Accounting limits/);
}
for (const value of [null, -1, 0, 10000, 12000]) {
    const copy = structuredClone(divergent);
    copy.fundamentals.freeCashFlow = copy.fundamentals.history[0].freeCashFlow = value;
    const html = renderEvidence(copy);
    assert.doesNotMatch(html, /stayed positive|Cash-flow bridge/);
    if (value === null) assert.match(html, /2 of 3 accounting checks available.*Free cash flow is unavailable/);
    else if (value <= 0) assert.match(html, /data-finding="concern".*Reported free cash flow was (zero|negative)/);
}
const noBridge = structuredClone(divergent);
delete noBridge.fundamentals.history[1].cashFlowInputs;
assert.match(renderEvidence(noBridge), /Compare operating cash flow.*href="\/filings"/);
const malaysia = structuredClone(divergent);
malaysia.market = 'MY';
malaysia.quote.currency = 'MYR';
malaysia.warnings = [];
malaysia.fundamentals.source = 'Yahoo Finance';
for (const row of malaysia.fundamentals.history) {
    Object.assign(row, { currency: 'MYR', source: 'Yahoo Finance' });
    delete row.cashFlowInputs;
    delete row.netIncomePeriodStart;
}
malaysia.fundamentals.annualNetIncome = malaysia.fundamentals.history[0].annualNetIncome = 12000;
assert.match(renderEvidence(malaysia), /Net income rose 20%.*Bursa report.*Earnings dates unavailable for Malaysia/);
assert.doesNotMatch(renderEvidence(malaysia), /href="\/filings"|Cash-flow bridge|What could change this assessment/);
for (const quote of [fundQuote, { ...fundQuote, classification: null },
    { ...divergent.quote, classification: { ...classification, sector: 'Financial Services', industry: 'Banks' } },
    { ...divergent.quote, classification: { ...classification, sector: 'Real Estate', industry: 'REIT - Retail' } }]) {
    const html = renderEvidence({ ...divergent, quote });
    assert.match(html, /data-status="unsupported"/);
    assert.doesNotMatch(html, /accounting checks available|Net income rose|Cash-flow bridge|What could change this assessment/);
}

const { V9DiscoverQuickPeekDrawer } = load('src/components/v9/V9DiscoverQuickPeekDrawer.tsx');
const { scoreDiscoveryCandidate } = load('src/lib/research/discovery-score.ts');
const scanRow = {
    symbol: 'EXAMPLE', price: 50, averageDollarVolume: 20_000_000, volumeSpikeRatio: 2, maxDailyMovePercent: 18,
    annualizedVolatilityPercent: 45, aboveMa50: true, aboveMa200: true, distanceFromMa50Percent: 3,
    momentum3MonthPercent: 10, momentum6MonthPercent: 0.001, momentum3MonthAvailable: true, momentum6MonthAvailable: true,
    earlyTrendStage: 'emerging', riskMissingChecks: [], category: 'unconfirmed', qualityScore: null, qualityReasons: [],
    valuation: { guardrail: 'unavailable', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null },
};
const peek = (changes, props) => conditions(renderToStaticMarkup(React.createElement(V9DiscoverQuickPeekDrawer, {
    list: 'candidates', generatedAt: new Date().toISOString(), history: [], ...props,
    row: scoreDiscoveryCandidate({ ...scanRow, ...changes }),
})), true);
assert.match(peek({}), /6M return was 0\.001%.*Recovery instead of Trending.*\$20,000,000.*Below \$20M.*Quality is unscored.*Recheck on the next completed scan/);
assert.match(peek({}, { list: 'earlyCandidates' }), /Recovery instead of Early trends/);
assert.match(peek({ aboveMa200: false, momentum6MonthPercent: 0 }), /at or below the 200-day average.*positive 6M return/);
assert.match(peek({ maxDailyMovePercent: 18.001 }), /just above 18%.*Above 18%.*clears this flag/);
assert.match(peek({ distanceFromMa50Percent: 27.6123483391 }), /was 27\.61%.*Above 25%/);
assert.match(peek({ momentum6MonthAvailable: false }), /Both 3M and 6M returns are needed/);
assert.doesNotMatch(peek({ riskMissingChecks: ['averageDollarVolume'] }), /\$20,000,000|qualify for Recovery/);
assert.match(peek({}, { generatedAt: '2020-01-01T00:00:00Z' }), /over an hour old/);
assert.match(peek({}, { generatedAt: undefined }), /Scan time unavailable/);

console.log('Research provenance regression passed: Overview accounting trends, coverage, metric gaps, balance periods, quote provenance, authored reviews, nullable route boundaries, and cross-market Alerts and Inbox evaluation.');
