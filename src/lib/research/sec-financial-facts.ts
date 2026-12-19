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

// ProfitLoss includes outside interests. Do not represent a known consolidated
// amount as shareholder income when no attributable numerator was reported.
export function shareholderIncome<T extends { concept: string }>(income: T | null, outside: { value: number } | null) {
    return income?.concept === 'ProfitLoss' && outside && outside.value !== 0 ? null : income;
}
