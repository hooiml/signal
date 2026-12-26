import { defaultInvestmentPolicy } from '../research/investment-policy';
import type { PortfolioHoldingsSnapshot } from '../types/portfolio-holdings';
import {
    buildPortfolioActualSummary, portfolioActualWeightPercent, portfolioCashIdentity,
    type PortfolioReconciledHolding,
} from './holdings';
import { simulatePortfolioScenario, type PortfolioSimulationLegInput } from './simulation';

export type RebalanceDraft = Readonly<Record<string, { quantity?: string; target?: string }>>;

export function rebalanceGroups(snapshot: PortfolioHoldingsSnapshot, rows: readonly PortfolioReconciledHolding[]) {
    const groups = new Map<string, PortfolioReconciledHolding[]>();
    for (const row of rows) {
        const key = portfolioCashIdentity(row.holding);
        const positions = groups.get(key) ?? [];
        positions.push(row);
        groups.set(key, positions);
    }
    return [...groups].map(([key, members]) => {
        const { accountLabel, currency } = members[0].holding;
        // The simulator matches labels exactly. Use the first spelling throughout this preview only.
        const positions = members.map(row => ({ ...row, holding: { ...row.holding, accountLabel } }));
        const cashBalances = snapshot.cashBalances.filter(cash => portfolioCashIdentity(cash) === key)
            .map(cash => ({ ...cash, accountLabel }));
        const book = { ...snapshot, holdings: positions.map(row => row.holding), cashBalances };
        return { key, accountLabel, currency, book, positions, summary: buildPortfolioActualSummary(book, positions)[0] };
    });
}

type Group = ReturnType<typeof rebalanceGroups>[number];
const listingId = ({ market, symbol }: { market: string; symbol: string }) => `${market}:${symbol}`;
const roundShares = (value: number) => Number(value.toFixed(8));
const drift = (weight: number | null, target: number | null) =>
    weight === null || target === null ? null : Number((weight - target).toFixed(2));

export function previewRebalance({ book, positions, summary }: Group, drafts: RebalanceDraft) {
    const complete = !summary.missingMarketValues && summary.totalKnownValue > 0 && Number.isFinite(summary.totalKnownValue);
    const legs: PortfolioSimulationLegInput[] = [];
    let targetTotal = 0;
    let error = '';
    const rows = positions.map(row => {
        const { holding, currentPrice } = row;
        const id = listingId(holding);
        const draft = drafts[id];
        const targetText = draft?.target ?? '';
        const target = targetText ? Number(targetText) : null;
        const weight = complete ? portfolioActualWeightPercent(row, summary) : null;
        const priced = currentPrice !== null && currentPrice > 0;
        let quantity = holding.quantity;
        if (target !== null) {
            if (!/^\d*\.?\d+$/.test(targetText) || target > 100) {
                error = `${holding.symbol} needs a target between 0% and 100%.`;
            } else if (!complete || !priced) {
                error = 'Targets require complete prices and a positive account value.';
            } else {
                targetTotal += target;
                quantity = roundShares(summary.totalKnownValue * (target / 100) / currentPrice);
            }
        }
        if (draft?.quantity) {
            quantity = Number(draft.quantity);
            if (!/^(?:\d+|\d*\.\d{1,8})$/.test(draft.quantity) || !Number.isFinite(quantity)) {
                error = `${holding.symbol} needs a non-negative share count with up to eight decimal places.`;
            }
        }
        const change = quantity === 0 ? -holding.quantity : roundShares(quantity - holding.quantity);
        if (change !== 0) {
            if (!priced) error = `${holding.symbol} needs a positive matching quote.`;
            else legs.push({ id, accountLabel: holding.accountLabel, market: holding.market, symbol: holding.symbol,
                currency: holding.currency, side: change > 0 ? 'buy' : 'sell', quantity: Math.abs(change), assumedPrice: currentPrice });
        }
        return { id, holding, currentPrice, weight, target, beforeDrift: drift(weight, target) };
    });
    if (targetTotal > 100 + 1e-10) error = 'Combined targets cannot exceed 100%.';

    const research = positions.flatMap(({ researchRecord, currentPrice, holding, quoteObservedAt }) => researchRecord ? [{
        record: researchRecord, sector: '',
        quote: { price: currentPrice, currency: holding.currency, observedAt: quoteObservedAt },
    }] : []);
    const simulation = error ? null : simulatePortfolioScenario(book, legs, research, defaultInvestmentPolicy);
    if (simulation?.status === 'invalid') {
        error = simulation.warnings[0] ?? simulation.legs.flatMap(leg => leg.errors)[0] ?? 'Check proposed quantities.';
    }
    const after = error ? null : simulation?.after;
    const cashAfter = after?.buckets[0].cashBalance ?? null;
    const byListing = new Map(after?.positions.map(position => [listingId(position), position]));
    // The simulation settles the aggregate once. Keep each leg's sub-cent value visible.
    const effects = new Map(simulation?.legs.map(leg => [leg.id,
        leg.quantity !== null && leg.assumedPrice !== null
            ? leg.quantity * leg.assumedPrice * (leg.side === 'buy' ? -1 : 1) : null]));
    return {
        error, complete, cashAfter,
        cashDelta: cashAfter === null ? null : Number((cashAfter - summary.cashBalance).toFixed(2)),
        rows: rows.map(row => {
            const next = byListing.get(row.id);
            const afterWeight = after && complete ? (next ? next.weightPercent : 0) : null;
            return { ...row, afterWeight, afterDrift: drift(afterWeight, row.target),
                afterQuantity: !after ? null : effects.has(row.id) ? next?.quantity ?? 0 : row.holding.quantity,
                cashDelta: after ? effects.get(row.id) ?? 0 : null };
        }),
    };
}
