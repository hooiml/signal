import { researchListingKey } from '../research/listing-identity';
import type { DividendCashFlowEvent, DividendPlanningEvent } from '../types/dividend-cashflow';
import type { PortfolioCurrency, PortfolioImportedHolding } from '../types/portfolio-holdings';
import type { PortfolioTransaction } from '../types/portfolio-transactions';
import { portfolioCashIdentity } from './holdings';
import { dividendConflicts } from './dividend-conflicts';

type Account = {
    key: string;
    accountLabel: string;
    currency: PortfolioCurrency;
    holdings: PortfolioImportedHolding[];
    receipts: PortfolioTransaction[];
    plans: DividendPlanningEvent[];
};

export function dividendAccounts(holdings: readonly PortfolioImportedHolding[], transactions: readonly PortfolioTransaction[],
    events: readonly DividendCashFlowEvent[]) {
    const accounts = new Map<string, Account>();
    function group(row: Pick<Account, 'accountLabel' | 'currency'>): Account {
        const key = portfolioCashIdentity(row);
        const account = accounts.get(key) ?? {
            key, accountLabel: row.accountLabel, currency: row.currency, holdings: [], receipts: [], plans: [],
        };
        accounts.set(key, account);
        return account;
    }
    for (const holding of holdings) group(holding).holdings.push(holding);
    for (const row of transactions) if (row.type === 'dividend') group(row).receipts.push(row);
    for (const event of events) if (event.kind === 'dividend') group(event).plans.push(event);
    return [...accounts.values()];
}

export function incomeYears(account: Account, today: string) {
    const years = new Set([today.slice(0, 4)]);
    for (const row of account.receipts) years.add(row.occurredOn.slice(0, 4));
    for (const plan of account.plans) if (plan.paymentDate) years.add(plan.paymentDate.slice(0, 4));
    return [...years].sort().reverse();
}

const listingOf = (item: Pick<DividendPlanningEvent, 'market' | 'symbol'>) => researchListingKey(item.market, item.symbol);
const cents = (amount: number) => Math.round(Number(amount.toFixed(2)) * 100);
const monthIndex = (date: string) => Number(date.slice(5, 7)) - 1;

export function dividendIncome(account: Account, year: string, today: string) {
    const months = Array.from({ length: 12 }, () => ({ received: 0, expected: 0 }));
    const gaps: string[] = [];
    const byListing = new Map<string, number>();
    const paid = new Set<string>();
    const payments: { date: string; listing: string; quantity: number; rate: number; gross: number; status: string }[] = [];
    const currentYear = today.slice(0, 4);
    const through = year === currentYear ? today.slice(5) : '12-31';
    const priorYear = String(Number(year) - 1).padStart(4, '0');
    let received = 0;
    let previous = 0;
    let expected = 0;
    for (const row of account.receipts) {
        const date = row.occurredOn;
        if (!row.symbol || !row.market || date > today) continue;
        const listing = listingOf({ market: row.market, symbol: row.symbol });
        paid.add(listing + '/' + date);
        const prior = date.startsWith(priorYear) && date.slice(5) <= through && year <= currentYear;
        if (!prior && !date.startsWith(year)) continue;
        const amount = cents(row.amount);
        if (amount < 1 || !Number.isSafeInteger((prior ? previous : received) + amount)) {
            gaps.push(listing + ' · ' + date + ' · receipt outside supported cent precision');
            continue;
        }
        if (prior) {
            previous += amount;
            continue;
        }
        received += amount;
        months[monthIndex(date)].received += amount;
        byListing.set(listing, (byListing.get(listing) ?? 0) + amount);
    }

    // Compare only unambiguous calendar months. Cash amounts cannot establish per-share changes.
    const periods = new Map<string, DividendPlanningEvent[]>();
    const conflict = dividendConflicts(account.plans);
    for (const plan of account.plans) {
        const listing = listingOf(plan);
        const date = plan.paymentDate;
        if (!date) {
            gaps.push(listing + ' · missing payment date');
            continue;
        }
        const period = listing + '/' + date.slice(0, 7);
        const rows = periods.get(period) ?? [];
        rows.push(plan);
        periods.set(period, rows);
    }
    let comparisons = 0;
    const reductions: { listing: string; from: string; to: string; before: number; after: number }[] = [];
    const seen = new Set<string>();
    for (const plan of account.plans) {
        const date = plan.paymentDate;
        if (!date || !date.startsWith(year)) continue;
        const listing = listingOf(plan);
        const key = listing + '/' + date;
        const rows = periods.get(listing + '/' + date.slice(0, 7))!;
        const rate = plan.amountPerShare;
        if (conflict(plan)) {
            gaps.push(listing + ' · ' + date + ' · conflicting payment records');
            continue;
        }
        if (seen.has(key)) {
            gaps.push(listing + ' · ' + date + ' · possible duplicate');
            continue;
        }
        if (rate === null) {
            gaps.push(listing + ' · ' + date + ' · missing amount per share');
            continue;
        }
        seen.add(key);
        const prior = periods.get(listing + '/' + priorYear + date.slice(4, 7));
        if (rows.length === 1 && prior?.length === 1 && !conflict(prior[0]) && prior[0].paymentDate
            && prior[0].paymentDate <= today && prior[0].amountPerShare !== null) {
            comparisons++;
            if (rate < prior[0].amountPerShare) {
                reductions.push({ listing, from: prior[0].paymentDate, to: date, before: prior[0].amountPerShare, after: rate });
            }
        }
        if (paid.has(key)) {
            gaps.push(listing + ' · ' + date + ' · same-day receipt takes precedence');
            continue;
        }
        if (date < today) {
            gaps.push(listing + ' · ' + date + ' · past plan without a same-day receipt');
            continue;
        }
        const holding = account.holdings.find(item => listingOf(item) === listing);
        if (!holding) {
            gaps.push(listing + ' · ' + date + ' · no matching holding');
            continue;
        }
        const gross = cents(holding.quantity * rate);
        if (gross < 1 || !Number.isSafeInteger(expected + gross)) {
            gaps.push(listing + ' · ' + date + ' · gross outside supported cent precision');
            continue;
        }
        expected += gross;
        months[monthIndex(date)].expected += gross;
        payments.push({ date, listing, quantity: holding.quantity, rate, gross, status: plan.status });
    }
    return {
        months, received, expected, previous, through, priorYear, gaps, payments, reductions, comparisons,
        growth: received && previous ? (received / previous - 1) * 100 : null,
        concentration: [...byListing].sort((a, b) => b[1] - a[1]),
    };
}

export function incomeScenario(received: number, target: string, price: string) {
    const parse = (input: string) => {
        if (!/^\d{1,12}(\.\d{1,2})?$/.test(input)) return null;
        const value = cents(Number(input));
        return value > 0 ? value : null;
    };
    const goal = parse(target);
    const unitPrice = parse(price);
    return {
        invalidGoal: !!target && !goal,
        invalidPrice: !!price && !unitPrice,
        progress: goal && received ? received / goal * 100 : null,
        remaining: goal && received ? Math.max(0, goal - received) : null,
        shares: unitPrice && received ? received / unitPrice : null,
    };
}
