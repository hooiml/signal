import { qualityFixture } from './v1044-fixture.mjs';

export function growthFixture(fetchedAt, market = 'US') {
    const response = qualityFixture(fetchedAt, market);
    const { fundamentals: f, chart } = response.data;
    chart.provenance.splits.coverage.startDate = '2023-06-30';
    for (const [index, row] of f.history.entries()) {
        const prior = f.history[index + 1];
        const shares = [125, 100, 125][index];
        const freeCashFlow = [50, -50, 100][index];
        Object.assign(row, { annualNetIncome: index === 0 ? 150 : 100, freeCashFlow,
            shares, shareBasis: 'diluted average', shareChangePercent: [25, -20, null][index],
            comparableAnnual: !!prior, comparisonPeriod: prior?.reportingPeriod ?? null,
            comparisonShares: [100, 125, null][index] });
        if (market === 'US') {
            row.netIncomeConcept = 'NetIncomeLoss';
            row.cashFlowInputs.operatingCashFlow = freeCashFlow + 10;
            const debt = row.balanceSheet.reportedDebt;
            row.secShare = { source: row.source, namespace: 'us-gaap', unit: 'shares',
                concept: 'WeightedAverageNumberOfDilutedSharesOutstanding', basis: row.shareBasis,
                reportingDate: row.reportingPeriod, periodStart: row.netIncomePeriodStart,
                filedDate: debt.filed, accession: debt.accession, form: debt.form };
        }
    }
    if (market === 'US') chart.provenance.splits.coverage.endDate = f.history[0].secShare.filedDate;
    Object.assign(f, f.history[0]);
    return response;
}
