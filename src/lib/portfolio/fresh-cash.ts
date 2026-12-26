import { entryGuardrailDistances } from '../research/financial-display';
import type { InvestmentPolicy } from '../research/investment-policy';
import type { PortfolioCurrency, PortfolioHoldingsSnapshot } from '../types/portfolio-holdings';
import type { ResearchMarket } from '../types/research';
import { portfolioCurrenciesMatch } from './holding-quote';
import { normalizeAccountKey, parsePortfolioFiniteNumber } from './holdings';
import { simulatePortfolioScenario, type PortfolioSimulationResearchInput } from './simulation';

export type CashAllocation = { listing: string; amount: string; price: string };

export function deploymentListings(snapshot: PortfolioHoldingsSnapshot, research: readonly PortfolioSimulationResearchInput[], account: string) {
    const listings = new Map<string, {
        market: ResearchMarket; symbol: string; currencies: Set<string>; research?: PortfolioSimulationResearchInput;
    }>();
    for (const input of research) {
        const { market, symbol } = input.record;
        listings.set(`${market}:${symbol}`, { market, symbol, currencies: new Set(), research: input });
    }
    // Prefer the exact account's holding when another account uses a different denomination.
    for (const row of snapshot.holdings) {
        const key = `${row.market}:${row.symbol}`;
        const item = listings.get(key) ?? { market: row.market, symbol: row.symbol, currencies: new Set<string>() };
        item.currencies.add(row.currency);
        listings.set(key, item);
    }
    for (const row of snapshot.holdings) {
        if (normalizeAccountKey(row.accountLabel) === normalizeAccountKey(account)) {
            listings.get(`${row.market}:${row.symbol}`)!.currencies = new Set([row.currency]);
        }
    }
    return listings;
}

export function guardrailComparison(input: PortfolioSimulationResearchInput | undefined, currency: PortfolioCurrency, price: number) {
    const plan = input?.record.positionPlan;
    const entry = plan?.plannedEntryPrice;
    if (!entry || entry <= 0) return 'No saved target entry.';
    if (!portfolioCurrenciesMatch(plan.currency, currency)) return 'Saved target entry currency differs or is unknown.';
    const gap = entryGuardrailDistances(price > 0 ? price : null, null, entry, null, null).targetToEntryPercent;
    return `Saved target entry ${currency} ${entry}${gap === null ? '' : ` · assumed price ${Math.abs(gap).toFixed(1)}% ${gap < 0 ? 'below' : gap > 0 ? 'above' : 'from target'}`}.`;
}

function moneyCents(text: string, label: string) {
    const value = parsePortfolioFiniteNumber(text, label, { positive: true });
    const cents = Math.round(value * 100);
    if (!Number.isSafeInteger(cents) || cents / 100 !== value) {
        throw new Error(`${label} must be a positive currency amount with at most two decimal places.`);
    }
    return cents;
}

export function planFreshCash(
    snapshot: PortfolioHoldingsSnapshot, research: readonly PortfolioSimulationResearchInput[], policy: InvestmentPolicy,
    account: string, currency: PortfolioCurrency, deposit: string, rows: readonly CashAllocation[],
) {
    try {
        if (!account || ![...snapshot.holdings, ...snapshot.cashBalances].some(row => row.accountLabel === account)) {
            throw new Error('Choose an account from the accepted holdings.');
        }
        const total = moneyCents(deposit, 'New cash');
        if (rows.length < 2 || rows.length > 3) throw new Error('Choose two or three listings.');
        const listings = deploymentListings(snapshot, research, account);
        let spent = 0;
        const legs = rows.map((row, i) => {
            const item = listings.get(row.listing);
            const prefix = `Allocation ${i + 1}`;
            if (!item) throw new Error(`${prefix}: select a held or saved listing.`);
            const quoted = item.research?.quote?.currency || item.research?.record.positionPlan.currency;
            if (item.currencies.size ? !item.currencies.has(currency) : !portfolioCurrenciesMatch(quoted, currency)) {
                throw new Error(`${prefix}: listing currency ${[...item.currencies].join('/') || quoted || 'unknown'} is incompatible with ${currency}.`);
            }
            const amount = moneyCents(row.amount, `${prefix} amount`);
            const price = parsePortfolioFiniteNumber(row.price, `${prefix} assumed price`, { positive: true });
            const quantity = Number((amount / 100 / price).toFixed(8));
            if (quantity <= 0 || Number((quantity * price).toFixed(2)) !== amount / 100) {
                throw new Error(`${prefix}: allocation cannot be represented at this price with eight quantity decimals.`);
            }
            spent += amount;
            return { id: String(i + 1), accountLabel: account, symbol: item.symbol, market: item.market,
                currency, side: 'buy', quantity, assumedPrice: price };
        });
        if (spent > total) throw new Error('Allocations exceed the hypothetical new cash.');
        const result = simulatePortfolioScenario(snapshot, legs, research, policy, undefined, { accountLabel: account, currency, amount: total / 100 });
        if (result.status !== 'ready') {
            const errors = new Set([...result.warnings, ...result.legs.flatMap(leg => leg.errors)]);
            throw new Error([...errors].join(' '));
        }
        return { result, remainder: (total - spent) / 100, error: '' };
    } catch (error) {
        return { result: null, remainder: null, error: error instanceof Error ? error.message : 'Unable to calculate this scenario.' };
    }
}
