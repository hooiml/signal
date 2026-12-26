import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import type { PortfolioCurrency, PortfolioHoldingsSnapshot } from '../types/portfolio-holdings';
import { buildPortfolioActualSummary, normalizeAccountKey, type PortfolioReconciledHolding } from './holdings';

export type FxRate = { date: string; myrPerUsd: number };

export const malaysiaDay = (now = Date.now()) => new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);
export const staleFx = (rate: FxRate, today: string) => Date.parse(today) - Date.parse(rate.date) > 3 * 86_400_000;

export function readRate(value: unknown, today: string): FxRate | null {
    if (!value || typeof value !== 'object' || !('date' in value) || !('myrPerUsd' in value)) return null;
    const { date, myrPerUsd } = value;
    if (typeof date !== 'string' || !parseMarketReportDate(date) || date < '1900-01-01' || date > today
        || typeof myrPerUsd !== 'number' || !Number.isFinite(myrPerUsd) || myrPerUsd < 0.01 || myrPerUsd > 100) return null;
    return { date, myrPerUsd };
}

export function manualRate(date: string, text: string, today: string) {
    return /^\d{1,3}(\.\d{1,6})?$/.test(text.trim()) ? readRate({ date, myrPerUsd: Number(text) }, today) : null;
}

const multiplier = (base: PortfolioCurrency, rate: FxRate) => base === 'MYR' ? rate.myrPerUsd : 1 / rate.myrPerUsd;
export const accountKey = normalizeAccountKey;

export function accountValuation(snapshot: PortfolioHoldingsSnapshot, rows: readonly PortfolioReconciledHolding[],
    account: string, base: PortfolioCurrency, rate: FxRate | null) {
    const key = accountKey(account);
    const matches = ({ accountLabel }: { accountLabel: string }) => !account || accountKey(accountLabel) === key;
    const positions = rows.filter(row => matches(row.holding));
    const cashBalances = snapshot.cashBalances.filter(matches);
    const books = buildPortfolioActualSummary({ ...snapshot, holdings: positions.map(row => row.holding), cashBalances }, positions);
    const priced = positions.filter(row => row.marketValue !== null).length;
    const unpriced = positions.length - priced;
    const needsFx = books.some(book => book.currency !== base && (book.knownMarketValue !== 0 || book.cashBalance !== 0));
    // A position rounded to zero can still have a cost to attribute at the entry rate.
    const showFx = needsFx || positions.some(row => row.holding.currency !== base && row.marketValue !== null && row.costBasis > 0);
    const factor = (currency: PortfolioCurrency) => currency === base || !needsFx ? 1 : rate ? multiplier(base, rate) : NaN;
    const securities = books.reduce((sum, book) => sum + book.knownMarketValue * factor(book.currency), 0);
    const cash = books.reduce((sum, book) => sum + book.cashBalance * factor(book.currency), 0);
    const total = securities + cash;
    const available = (priced > 0 || cashBalances.length > 0) && Number.isFinite(total);
    const exposure = books.map(book => {
        const known = positions.some(row => row.holding.currency === book.currency && row.marketValue !== null)
            || cashBalances.some(balance => balance.currency === book.currency);
        return {
            currency: book.currency,
            native: known ? book.totalKnownValue : null,
            share: known && available && total > 0 ? book.totalKnownValue * factor(book.currency) / total : null,
        };
    });
    return { positions, priced, unpriced, needsFx, showFx, exposure, total: available ? total : null,
        securities: available && priced ? securities : null, cash: available && cashBalances.length ? cash : null };
}

const listingDate = {
    US: new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }),
    MY: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }),
};

export function comparablePosition(row: PortfolioReconciledHolding, base: PortfolioCurrency, current: FxRate, today: string) {
    const observed = marketClockTime(row.quoteObservedAt);
    return row.holding.currency !== base && row.marketValue !== null && Number.isFinite(row.marketValue)
        && row.costBasis > 0 && Number.isFinite(row.costBasis) && observed <= Date.now()
        && listingDate[row.holding.market].format(observed) === current.date
        && !!readRate(current, today) && !staleFx(current, today);
}

// Compare the same position at two rates. Translate price changes at the current rate.
export function positionAttribution(row: PortfolioReconciledHolding, base: PortfolioCurrency,
    entry: FxRate, current: FxRate, today: string) {
    if (row.marketValue === null || !comparablePosition(row, base, current, today) || !readRate(entry, current.date)) return null;
    const now = multiplier(base, current);
    const price = (row.marketValue - row.costBasis) * now;
    const fx = row.costBasis * (now - multiplier(base, entry));
    return Number.isFinite(price + fx) ? { price, fx, change: price + fx } : null;
}
