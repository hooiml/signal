// Priority within one filing. Contract revenue can exclude leases and other revenue.
export const revenueConcepts = [
    'Revenues',
    'RevenuesNetOfInterestExpense',
    'SalesRevenueNet',
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'RevenueFromContractWithCustomerIncludingAssessedTax',
] as const;

export const netIncomeConcepts = [
    'NetIncomeLossAvailableToCommonStockholdersDiluted',
    'NetIncomeLossAvailableToCommonStockholdersBasic',
    'NetIncomeLoss',
    'ProfitLoss',
] as const;
export const noncontrollingConcepts = ['NetIncomeLossAttributableToNoncontrollingInterest'] as const;
export const operatingCashConcepts = ['NetCashProvidedByUsedInOperatingActivities'] as const;
export const capexConcepts = ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets'] as const;

export const isEntityWide = (item: Record<string, unknown> | null) =>
    ['segment', 'dimensions', 'dimension', 'axis', 'member', 'class', 'shareClass']
        .every(key => item?.[key] == null);

type IncomeFact = {
    concept: string; value: number; start: string; end: string; accession: string | null; filed: string; form: string;
};

// Some filers use ProfitLoss as the numerator in their EPS note even when the
// equity statement separately reports noncontrolling activity. Verify the
// reported amount itself. Never estimate income by multiplying rounded EPS.
export function shareholderIncome<T extends IncomeFact>(
    income: T | null, outside: T | null, facts: Record<string, unknown>,
) {
    if (income?.concept !== 'ProfitLoss' || !outside || outside.value === 0) return income;
    if (!income.accession || income.accession !== outside.accession || income.value <= 0
        || income.start !== outside.start || income.end !== outside.end || income.filed !== outside.filed || income.form !== outside.form) return null;
    const read = (name: string, unit: string) => {
        const concept = facts[name] as { units?: Record<string, unknown> } | undefined;
        const rows = concept?.units?.[unit];
        if (!Array.isArray(rows) || rows.length > 500) return null;
        const matches = rows.filter(row => row?.accn === income.accession && row.start === income.start
            && row.end === income.end && row.filed === income.filed && row.form === income.form
            && row.fp === 'FY' && isEntityWide(row));
        const value: unknown = matches[0]?.val;
        return matches.length === 1 && typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
    };
    const basic = read('WeightedAverageNumberOfSharesOutstandingBasic', 'shares');
    const diluted = read('WeightedAverageNumberOfDilutedSharesOutstanding', 'shares');
    if (!basic || !diluted || diluted <= basic || !Number.isSafeInteger(basic) || !Number.isSafeInteger(diluted)) return null;
    const reconciles = (shares: number, eps: number | null) => eps !== null
        && Math.abs(income.value / shares - eps) < 0.005
        && Math.abs((income.value - outside.value) / shares - eps) > 0.005;
    return reconciles(basic, read('EarningsPerShareBasic', 'USD/shares'))
        && reconciles(diluted, read('EarningsPerShareDiluted', 'USD/shares')) ? income : null;
}
