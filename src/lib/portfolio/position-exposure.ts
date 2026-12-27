import { addUtcDays, inRange } from '../research/calendar-reviews';
import { researchListingKey } from '../research/listing-identity';
import type { DividendCashFlowEvent } from '../types/dividend-cashflow';
import type { PortfolioCurrency, PortfolioHoldingsSnapshot } from '../types/portfolio-holdings';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { calculateIllustrativeGrossDividend, filterDividendCashFlowEvents } from './dividend-cashflow';
import { dividendConflicts } from './dividend-conflicts';
import { portfolioSector } from './holding-sector';
import { portfolioCashIdentity, type PortfolioReconciledHolding } from './holdings';

type Position = { listing: string; cents: number; sector: string };
type AccountExposure = {
    key: string;
    accountLabel: string;
    currency: PortfolioCurrency;
    priced: Position[];
    missing: string[];
    cents: number;
};

export function accountExposures(rows: readonly PortfolioReconciledHolding[], quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>) {
    const accounts = new Map<string, AccountExposure>();
    for (const { holding, marketValue } of rows) {
        const { accountLabel, currency, market, symbol } = holding;
        const identity = portfolioCashIdentity(holding);
        const account: AccountExposure = accounts.get(identity) ?? {
            key: currency + ':' + accountLabel, accountLabel, currency, priced: [], missing: [], cents: 0,
        };
        accounts.set(identity, account);
        const listing = researchListingKey(market, symbol);
        if (marketValue === null) {
            account.missing.push(listing);
            continue;
        }
        const quote = quotes?.get(listing);
        const sector = quote?.classification?.instrumentType === 'ETF' || quote?.instrumentType === 'ETF'
            ? 'ETF' : portfolioSector(market, symbol, quote);
        const cents = Math.round(marketValue * 100);
        account.cents += cents;
        account.priced.push({ listing, cents, sector });
    }
    return [...accounts.values()].map(account => {
        const sectors = new Map<string, number>();
        for (const { sector, cents } of account.priced) sectors.set(sector, (sectors.get(sector) ?? 0) + cents);
        return { ...account, sectors: [...sectors].sort((a, b) => b[1] - a[1]) };
    });
}

function stressTarget(account: AccountExposure, target: string) {
    const affected = account.priced.filter(({ listing, sector }) =>
        target === 'all' || target === listing || target === 'sector:' + sector);
    const exposed = affected.reduce((sum, row) => sum + row.cents, 0);
    return { exposed, count: affected.length };
}

export function priceStress(account: AccountExposure, target: string, decline: number) {
    if (!Number.isInteger(decline) || decline < 0 || decline > 100) return null;
    const { exposed, count } = stressTarget(account, target);
    if (!count || account.cents === 0) return null;
    const loss = Math.round(exposed * decline / 100);
    return { exposed, loss, after: account.cents - loss, count };
}

export function reversePriceStress(account: AccountExposure, target: string, amount: string) {
    const selection = stressTarget(account, target);
    const { exposed, count } = selection;
    if (!count || !Number.isSafeInteger(exposed) || exposed < 0 ||
        !Number.isSafeInteger(account.cents) || account.cents < exposed) return { status: 'unavailable' } as const;
    if (!exposed) return { status: 'zero' } as const;
    const text = amount.trim();
    if (!text) return { status: 'empty', exposed } as const;
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return { status: 'invalid' } as const;
    // Build integer cents from the digits so decimal input never rounds across the 100% boundary.
    const [whole, fraction = ''] = text.split('.');
    const loss = Number(whole + fraction.padEnd(2, '0'));
    if (!Number.isSafeInteger(loss)) return { status: 'invalid' } as const;
    if (loss > exposed) return { status: 'unreachable', exposed } as const;
    return { status: 'ready', ...selection, loss, after: account.cents - loss, decline: loss / exposed * 100 } as const;
}

export function dividendProjection(account: AccountExposure, snapshot: PortfolioHoldingsSnapshot,
    events: readonly DividendCashFlowEvent[], today: string) {
    const end = addUtcDays(today, 89);
    const excluded: string[] = [];
    const seen = new Set<string>();
    const plans = filterDividendCashFlowEvents(events, account.accountLabel, account.currency)
        .filter(event => event.kind === 'dividend');
    const conflict = dividendConflicts(plans);
    const payments = plans.flatMap(event => {
        if (event.paymentDate && !inRange(event.paymentDate, today, end)) return [];
        const listing = researchListingKey(event.market, event.symbol);
        if (conflict(event)) {
            excluded.push(`${listing} · ${event.paymentDate ?? 'Undated'} · conflicting payment records`);
            return [];
        }
        const amount = calculateIllustrativeGrossDividend(event, snapshot);
        const key = [listing, event.paymentDate, event.amountPerShare].join('|');
        const sourceKey = event.providerEvidence && 'provider:' + event.providerEvidence.providerEventId;
        if (!event.paymentDate || !amount || seen.has(key) || (sourceKey && seen.has(sourceKey))) {
            const reason = !event.paymentDate ? 'missing payment date' : event.amountPerShare === null ? 'missing amount'
                : !amount ? 'no matching holding' : 'possible duplicate';
            excluded.push(`${listing} · ${event.paymentDate ?? 'Undated'} · ${reason}`);
            return [];
        }
        seen.add(key);
        if (sourceKey) seen.add(sourceKey);
        return [{ id: event.id, listing, date: event.paymentDate, status: event.status, ...amount }];
    });
    const gross = payments.length ? payments.reduce((sum, item) => sum + Math.round(item.grossAmount * 100), 0) : null;
    return { end, payments, gross, excluded, covered: new Set(payments.map(payment => payment.listing)).size };
}
