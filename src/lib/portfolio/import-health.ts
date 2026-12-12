import { portfolioCashIdentity, portfolioHoldingIdentity, type PortfolioReconciledHolding } from './holdings';
import type { PortfolioHoldingsSnapshot } from '../types/portfolio-holdings';
import type { PortfolioTransaction } from '../types/portfolio-transactions';

const day = 86_400_000;
const cents = (amount: number) => Math.round(Number(amount.toFixed(2)) * 100);

function priceGap(row: PortfolioReconciledHolding, now: number) {
    if (row.unpricedReason) return {
        'unmatched-listing': 'No saved match',
        'missing-quote': 'Price unavailable',
        'currency-mismatch': 'Currency mismatch',
        'missing-currency': 'Currency unavailable',
    }[row.unpricedReason];
    const observed = Date.parse(row.quoteObservedAt ?? '');
    if (!Number.isFinite(observed) || observed > now) return 'Observation date unknown or in the future';
    return Math.floor(now / day) - Math.floor(observed / day) > 4 ? 'Stale quote' : null;
}

// Import times are not valuation dates. Reprice both sets of quantities at one observation.
export function importHealth(snapshot: PortfolioHoldingsSnapshot, previous: PortfolioHoldingsSnapshot | undefined,
    rows: readonly PortfolioReconciledHolding[], transactions: readonly PortfolioTransaction[], now: number) {
    const prior = previous && previous.updatedAt < snapshot.updatedAt ? previous : null;
    const accounts = new Map([...snapshot.holdings, ...snapshot.cashBalances].map(item => [portfolioCashIdentity(item), item]));
    const byListing = new Map(rows.map(row => [portfolioHoldingIdentity(row.holding), row.holding]));
    const changedCurrency = new Set<string>();
    for (const old of prior?.holdings ?? []) {
        const current = byListing.get(portfolioHoldingIdentity(old));
        if (current?.currency !== old.currency) {
            changedCurrency.add(portfolioCashIdentity(old));
            if (current) changedCurrency.add(portfolioCashIdentity(current));
        }
    }
    return [...accounts].map(([key, { accountLabel, currency }]) => {
        const oldRows = prior?.holdings.filter(item => portfolioCashIdentity(item) === key) ?? [];
        const oldCash = prior?.cashBalances.find(item => portfolioCashIdentity(item) === key);
        const cash = snapshot.cashBalances.find(item => portfolioCashIdentity(item) === key);
        const reason = !prior ? 'No earlier snapshot' : changedCurrency.has(key) ? 'Listing or currency changed'
            : !oldRows.length && !oldCash ? 'New account or currency' : null;
        const old = new Map(oldRows.map(item => [portfolioHoldingIdentity(item), item]));
        const positions = rows.filter(row => portfolioCashIdentity(row.holding) === key).map(row => {
            const holding = row.holding;
            const before = old.get(portfolioHoldingIdentity(holding));
            const gap = priceGap(row, now);
            const value = gap || row.marketValue === null ? null : cents(row.marketValue);
            const priorValue = reason || value === null || row.currentPrice === null ? null
                : cents((before?.quantity ?? 0) * row.currentPrice);
            return { holding, before, gap, observed: row.quoteObservedAt, value, priorValue,
                change: priorValue === null || value === null ? null : value - priorValue,
                cost: cents(row.costBasis), retained: holding.importedAt !== snapshot.updatedAt };
        }).sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0));
        const total = positions.reduce((sum, item) => sum + (item.value ?? 0), 0);
        const priorTotal = positions.reduce((sum, item) => sum + (item.priorValue ?? 0), 0);
        const covered = positions.filter(item => item.value !== null).length;
        const flows = !prior || reason ? [] : transactions.filter(item => portfolioCashIdentity(item) === key &&
            (item.type === 'deposit' || item.type === 'withdrawal') &&
            item.occurredOn > prior.updatedAt.slice(0, 10) && item.occurredOn < snapshot.updatedAt.slice(0, 10));
        return {
            key, accountLabel, currency, reason, positions, covered, total, priorTotal,
            priorCount: oldRows.length, priorCovered: positions.filter(item => item.before && item.priorValue !== null).length,
            costChange: reason ? null : positions.reduce((sum, item) => sum + item.cost, 0)
                - oldRows.reduce((sum, item) => sum + cents(item.quantity * item.averageCost), 0),
            cashChange: !reason && cash && oldCash ? cents(cash.balance) - cents(oldCash.balance) : null,
            flows, netRecorded: flows.length ? flows.reduce((sum, item) =>
                sum + (item.type === 'deposit' ? 1 : -1) * cents(item.amount), 0) : null,
        };
    });
}
