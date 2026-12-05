import { summarizePortfolioFactors } from '../research/factor-exposure';
import { parseInvestmentPolicy, type InvestmentPolicy } from '../research/investment-policy';
import type { PortfolioSimulationResearchInput, PortfolioSimulationResult, PortfolioSimulationState } from './simulation';

type AllocationComparison = {
    readonly label: string;
    readonly before: number | null;
    readonly after: number | null;
    readonly limit: number;
    readonly status: 'Crosses limit' | 'Clears limit' | 'Still above limit' | 'Comparison unavailable';
};

const listingKey = (listing: { readonly market: string; readonly symbol: string }) =>
    `${listing.market} · ${listing.symbol}`;

export function buildPortfolioSimulationPreviews(
    result: PortfolioSimulationResult,
    researchInputs: readonly PortfolioSimulationResearchInput[],
    policyInput: InvestmentPolicy,
) {
    const policy = parseInvestmentPolicy(policyInput);
    const research = new Map(researchInputs.map(({ record }) => [listingKey(record), record]));

    return result.after.buckets.map(({ accountLabel, currency }) => {
        const summarize = (state: PortfolioSimulationState) => {
            const bucket = state.buckets.find(row => row.accountLabel === accountLabel && row.currency === currency);
            const positions = state.positions.filter(row => row.accountLabel === accountLabel && row.currency === currency);
            const sectorWeights = new Map(bucket?.sectors.map(({ label, weightPercent }) => [label, weightPercent]));
            const sectors = new Map<string, number | null>();
            for (const { sector } of positions) {
                if (sector !== null) sectors.set(sector, sectorWeights.get(sector) ?? null);
            }
            const factors = summarizePortfolioFactors(positions.map(position => ({
                cells: Object.fromEntries((research.get(listingKey(position))?.factorAssumptions.assumptions ?? [])
                    .map(assumption => [assumption.factor, { assumption, marketValue: position.marketValue }])),
            })), bucket?.knownInvestedValue ?? 0);
            return {
                singles: new Map(positions.filter(row => row.researchMatched)
                    .map(row => [listingKey(row), row.weightPercent] as const)),
                sectors,
                factors,
                pricedValue: bucket?.knownInvestedValue ?? 0,
                missingValues: bucket?.missingMarketValues ?? 0,
                positionCount: positions.length,
                weightsAvailable: positions.length === 0 || Boolean(bucket && bucket.missingMarketValues === 0 && bucket.totalKnownValue > 0),
            };
        };
        const before = summarize(result.before);
        const after = summarize(result.after);
        const compare = (
            previous: ReadonlyMap<string, number | null>,
            next: ReadonlyMap<string, number | null>,
            limit: number,
        ): AllocationComparison[] =>
            [...new Set([...previous.keys(), ...next.keys()])].flatMap(label => {
                const previousWeight = before.weightsAvailable ? previous.get(label) ?? 0 : null;
                const nextWeight = after.weightsAvailable ? next.get(label) ?? 0 : null;
                const previousBreach = previousWeight !== null && previousWeight > limit;
                const nextBreach = nextWeight !== null && nextWeight > limit;
                if (!previousBreach && !nextBreach) return [];
                return [{
                    label,
                    before: previousWeight,
                    after: nextWeight,
                    limit,
                    status: previousWeight === null || nextWeight === null ? 'Comparison unavailable'
                        : previousBreach && nextBreach ? 'Still above limit'
                            : nextBreach ? 'Crosses limit' : 'Clears limit',
                }];
            });
        return {
            accountLabel,
            currency,
            before,
            after,
            singles: compare(before.singles, after.singles, policy.maxSingleAllocationPercent),
            sectors: compare(before.sectors, after.sectors, policy.maxSectorAllocationPercent),
        };
    });
}
