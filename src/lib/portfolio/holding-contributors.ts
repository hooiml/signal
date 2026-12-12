import { groupPortfolioHoldingsByStock, type PortfolioReconciledHolding } from './holdings';
import type { PortfolioCurrency } from '../types/portfolio-holdings';

// Reconcile to the displayed account values in cents, including zero quotes.
export function holdingContributors(rows: readonly PortfolioReconciledHolding[], currency: PortfolioCurrency) {
    const groups = groupPortfolioHoldingsByStock(rows.filter(row => row.holding.currency === currency));
    const priced = [];
    const gaps = [];
    let total = 0;
    for (const positions of groups.values()) {
        const accounts = positions.flatMap(({ holding, marketValue, costBasis }) => {
            if (marketValue === null) return [];
            const value = Math.round(marketValue * 100);
            const cost = Math.round(costBasis * 100);
            return [{ account: holding.accountLabel, cost, value, gain: value - cost }];
        });
        // A listing has one shared quote across accounts in this currency.
        if (!accounts.length) {
            gaps.push(positions[0]);
            continue;
        }
        const value = accounts.reduce((sum, account) => sum + account.value, 0);
        const gain = accounts.reduce((sum, account) => sum + account.gain, 0);
        total += value;
        priced.push({ first: positions[0], accounts, value, gain });
    }
    priced.sort((a, b) => b.value - a.value);
    const top = priced.slice(0, 3).reduce((sum, listing) => sum + listing.value, 0);
    return {
        gaps,
        biggestContributor: priced.length ? priced.reduce((biggest, item) =>
            Math.abs(item.gain) > Math.abs(biggest.gain) ? item : biggest) : null,
        topThreeShare: total > 0 ? top / total : null,
        priced: priced.map(listing => ({ ...listing, share: total ? listing.value / total : null })),
    };
}
