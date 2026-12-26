import type { DividendCashFlowEvent } from '../types/dividend-cashflow';
import type { PortfolioHoldingsSnapshot } from '../types/portfolio-holdings';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { manualRate, staleFx } from './account-valuation';
import type { PortfolioReconciledHolding } from './holdings';
import { accountExposures, dividendProjection } from './position-exposure';

export const neutralShocks = {
    us: '0', my: '0', sector: '', extra: '0', cut: '0', fx: '0', rate: '', date: '',
};

export function shockPositions(snapshot: PortfolioHoldingsSnapshot, holdings: readonly PortfolioReconciledHolding[],
    quotes: ReadonlyMap<string, ResearchSnapshot['quote']>, events: readonly DividendCashFlowEvent[], today: string) {
    const excluded: string[] = [];
    const positions = accountExposures(holdings, quotes).flatMap(account => {
        const { accountLabel, currency } = account;
        const projection = dividendProjection(account, snapshot, events, today);
        excluded.push(...projection.excluded.map(reason => accountLabel + ' · ' + currency + ' · ' + reason));
        const income = new Map<string, number>();
        for (const payment of projection.payments) {
            income.set(payment.listing, (income.get(payment.listing) ?? 0) + Math.round(payment.grossAmount * 100));
        }
        const missing = account.missing.map(listing => ({ listing, cents: null, sector: 'Unknown' }));
        return [...account.priced, ...missing].map(position => ({
            ...position, currency, accountLabel, income: income.get(position.listing) ?? null,
        }));
    });
    const sectors = [...new Set(positions.map(row => row.sector))].filter(name => name !== 'Unknown').sort();
    return { positions, sectors, excluded };
}

type Change = { before: number; after: number };
const change = (cents: number | null, factor: number): Change | null =>
    cents === null ? null : { before: cents, after: Math.round(cents * factor) };

// Keep gaps distinct from zero. Round each position once per currency so the rows reconcile.
function total(values: (Change | null)[]) {
    const known = values.filter(value => value !== null);
    if (!known.length) return null;
    return known.reduce((sum, value) => ({
        before: sum.before + value.before, after: sum.after + value.after,
    }), { before: 0, after: 0 });
}

const percent = (text: string) => /^[+-]?\d+(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : NaN;

export function previewShocks(data: ReturnType<typeof shockPositions>, draft: typeof neutralShocks, malaysiaToday: string) {
    const { positions, sectors } = data;
    const [us, my, extra, cut, fx] = [draft.us, draft.my, draft.extra, draft.cut, draft.fx].map(percent);
    if (![us, my, extra, cut].every(value => value >= 0 && value <= 100))
        return { error: 'Enter drops and cuts from 0 to 100% with up to two decimals.' } as const;
    if ((extra || draft.sector) && !sectors.includes(draft.sector))
        return { error: 'Choose an available sector or clear the extra drop.' } as const;
    if (!(fx > -100 && fx <= 100))
        return { error: 'Enter a USD move above −100% and up to +100% with up to two decimals.' } as const;

    const rate = manualRate(draft.date, draft.rate, malaysiaToday);
    const afterRate = rate && Number((rate.myrPerUsd * (100 + fx) / 100).toFixed(10));
    const fxError = (fx || draft.rate || draft.date) && (!rate || !afterRate || afterRate < 0.01 || afterRate > 100)
        ? 'FX paused. Both rates must be 0.01–100 MYR per USD. Enter up to six decimals and a valid date through today in Malaysia.' : '';
    const convert = (value: Change | null) => value && rate && afterRate && !fxError ? {
        before: Math.round(value.before * rate.myrPerUsd), after: Math.round(value.after * afterRate),
    } : null;
    const rows = positions.map(position => {
        const marketDrop = position.listing.startsWith('US:') ? us : my;
        const sectorDrop = position.sector === draft.sector ? extra : 0;
        const value = change(position.cents, (100 - marketDrop) * (100 - sectorDrop) / 10000);
        const income = change(position.income, (100 - cut) / 100);
        const usd = position.currency === 'USD';
        return { ...position, marketDrop, sectorDrop, value, income,
            myrValue: usd ? convert(value) : value, myrIncome: usd ? convert(income) : income };
    });
    const groups = [...new Set(rows.map(row => row.currency))].map(currency => {
        const members = rows.filter(row => row.currency === currency);
        return { currency, members, value: total(members.map(row => row.value)), income: total(members.map(row => row.income)),
            myrValue: total(members.map(row => row.myrValue)), myrIncome: total(members.map(row => row.myrIncome)) };
    });
    const combined = rate && afterRate !== null && !fxError && groups.some(group => group.currency === 'USD') ? {
        rate, afterRate, stale: staleFx(rate, malaysiaToday),
        value: total(rows.map(row => row.myrValue)), income: total(rows.map(row => row.myrIncome)),
    } : null;
    const totals = [...groups, ...(combined ? [combined] : [])];
    if (totals.some(group => [group.value, group.income].some(amount =>
        amount && (!Number.isSafeInteger(amount.before) || !Number.isSafeInteger(amount.after)))))
        return { error: 'These amounts exceed the safe range for cent calculations.' } as const;
    return { groups, combined, fxError };
}
