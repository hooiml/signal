import type { PortfolioCurrency } from '../types/portfolio-holdings';
import type { PortfolioTransactionSnapshot } from '../types/portfolio-transactions';

const basis = 'close-after-flows-including-cash';
export const performanceFileLimit = 512 * 1024;
type Flow = { id: string; date: string; type: 'deposit' | 'withdrawal' | 'dividend'; cents: number };
type Benchmark = { source: string; currency: PortfolioCurrency; basis: string; levels: Map<string, number> };
export type PerformanceBook = {
    account: string; currency: PortfolioCurrency; from: string; to: string; complete: boolean;
    values: Map<string, number>; flows: Flow[]; ledger: boolean; benchmark: Benchmark | null;
};
type Period = { label: string; from: string; to: string };

export const performanceSample = [{
    account: 'Synthetic USD', currency: 'USD', basis, complete: true, from: '2022-12-31', to: '2023-12-31',
    valuations: [
        { date: '2022-12-31', value: 1000 }, { date: '2023-01-15', value: 1200 },
        { date: '2023-01-31', value: 1260 }, { date: '2023-12-31', value: 1320 },
    ],
    flows: [
        { id: 'd1', date: '2023-01-15', type: 'deposit', amount: 200 },
        { id: 'c1', date: '2023-01-29', type: 'dividend', amount: 10 },
    ],
    benchmark: {
        source: 'Synthetic total return index', currency: 'USD', basis: 'total-return-close',
        levels: [{ date: '2022-12-31', value: 100 }, { date: '2023-01-31', value: 103 }, { date: '2023-12-31', value: 108 }],
    },
}, {
    account: 'Synthetic MYR', currency: 'MYR', basis, complete: true, from: '2022-12-31', to: '2023-12-31',
    valuations: [{ date: '2022-12-31', value: 500 }, { date: '2023-12-31', value: 450 }],
    flows: [{ id: 'w1', date: '2023-12-31', type: 'withdrawal', amount: 50 }],
}];

function record(value: unknown, keys: string): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || Object.keys(value).some(key => !keys.split(' ').includes(key))) {
        throw new Error('Unexpected fields. Follow the JSON template.');
    }
    return value as Record<string, unknown>;
}

function rows(value: unknown, min = 0): unknown[] {
    if (!Array.isArray(value) || value.length < min || value.length > 4000) {
        throw new Error(`Expected a list of ${min} to 4,000 entries.`);
    }
    return value;
}

function label(value: unknown) {
    if (typeof value !== 'string' || !value.trim() || value.length > 120) throw new Error('Missing or invalid text label.');
    return value.trim();
}

function currency(value: unknown) {
    if (value !== 'USD' && value !== 'MYR') throw new Error('Use USD or MYR.');
    return value;
}

function day(value: unknown, today: string) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01'
        || value > today || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
        throw new Error('Use real YYYY-MM-DD dates from 1900 through today (UTC).');
    }
    return value;
}

function cents(value: unknown) {
    if (typeof value !== 'number' || value < 0 || value > 1e10 || Math.round(value * 100) / 100 !== value) {
        throw new Error('Use nonnegative amounts up to 10 billion with at most two decimal places.');
    }
    return Math.round(value * 100);
}

function points(input: unknown, today: string, index = false) {
    const values = new Map<string, number>();
    for (const entry of rows(input, 2)) {
        const row = record(entry, 'date value');
        const date = day(row.date, today);
        if (values.has(date)) throw new Error('Duplicate value on ' + date + '.');
        if (index) {
            if (typeof row.value !== 'number' || !(row.value >= 0.000001 && row.value <= 1e10)) {
                throw new Error('Use positive benchmark levels from 0.000001 through 10 billion.');
            }
            values.set(date, row.value);
        } else values.set(date, cents(row.value));
    }
    return values;
}

function parseBook(input: unknown, today: string, ledger: () => PortfolioTransactionSnapshot | null): PerformanceBook {
    const row = record(input, 'account currency basis complete from to valuations flows benchmark');
    const account = label(row.account);
    const code = currency(row.currency);
    const from = day(row.from, today);
    const to = day(row.to, today);
    if (from >= to || row.basis !== basis || typeof row.complete !== 'boolean') {
        throw new Error('Check the date range, closing basis and complete flag against the template.');
    }
    const values = points(row.valuations, today);
    if ([...values.keys()].some(date => date < from || date > to)) throw new Error('Valuation outside the declared dates.');
    let source = row.flows;
    if (source === 'ledger') {
        const matches = ledger()?.transactions.filter(tx => tx.currency === code
            && tx.accountLabel.trim().toLowerCase() === account.toLowerCase() && tx.occurredOn > from && tx.occurredOn <= to);
        if (!matches?.length) throw new Error('No matching saved transactions in this account, currency and period.');
        source = matches.filter(tx => ['deposit', 'withdrawal', 'dividend'].includes(tx.type))
            .map(tx => ({ id: tx.id, date: tx.occurredOn, type: tx.type, amount: tx.amount }));
    }
    const ids = new Set<string>();
    const flows = rows(source).map((entry): Flow => {
        const flow = record(entry, 'id date type amount');
        const id = label(flow.id);
        const date = day(flow.date, today);
        const amount = cents(flow.amount);
        if (ids.has(id.toLowerCase()) || !amount || date <= from || date > to
            || (flow.type !== 'deposit' && flow.type !== 'withdrawal' && flow.type !== 'dividend')) {
            throw new Error('Check flow IDs, types, positive amounts and dates after opening through closing.');
        }
        ids.add(id.toLowerCase());
        return { id, date, type: flow.type, cents: amount };
    }).sort((a, b) => a.date.localeCompare(b.date));
    let benchmark: Benchmark | null = null;
    if (row.benchmark !== undefined) {
        const series = record(row.benchmark, 'source currency basis levels');
        benchmark = { source: label(series.source), currency: currency(series.currency), basis: label(series.basis),
            levels: points(series.levels, today, true) };
    }
    return { account, currency: code, from, to, complete: row.complete, values, flows, ledger: row.flows === 'ledger', benchmark };
}

export function readPerformance(text: string, ledger: () => PortfolioTransactionSnapshot | null = () => null,
    today = new Date().toISOString().slice(0, 10)) {
    if (text.length > performanceFileLimit) throw new Error('File exceeds 512 KiB.');
    let data: unknown;
    let fields = 0;
    try {
        data = JSON.parse(text, (_, value: unknown) => {
            if (value && typeof value === 'object' && !Array.isArray(value)) fields += Object.keys(value).length;
            return value;
        });
    } catch { throw new Error('Invalid JSON. Start with the template.'); }
    // JSON.parse silently keeps the last duplicate key, including conflicting completeness declarations.
    const separators = text.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length - 1;
    if (fields !== separators) throw new Error('Duplicate JSON field. Use each field once.');
    if (!Array.isArray(data) || !data.length || data.length > 2) throw new Error('Provide one book per currency, up to two.');
    const books = data.map(book => parseBook(book, today, ledger));
    if (new Set(books.map(book => book.currency)).size !== books.length) throw new Error('Use one account per currency.');
    return books;
}

export function performancePeriods({ from, to }: PerformanceBook, frequency: 'all' | 'annual' | 'monthly'): Period[] {
    if (frequency === 'all') return [{ label: 'Full range', from, to }];
    const periods: Period[] = [];
    const step = frequency === 'annual' ? 12 : 1;
    const end = new Date(to);
    const month = step === 12 ? 11 : end.getUTCMonth();
    const close = (offset: number) => new Date(Date.UTC(end.getUTCFullYear(), month + 1 - offset, 0)).toISOString().slice(0, 10);
    for (let offset = 0; close(offset + step) >= from; offset += step) {
        const last = close(offset);
        if (last <= to) periods.push({ from: close(offset + step), to: last, label: last.slice(0, step === 12 ? 4 : 7) });
    }
    return periods;
}

// After combining same-day amounts, one sign change guarantees at most one positive discount-factor root.
function xirr(open: number, from: string, payments: Map<string, number>) {
    const cash = [...payments].filter(([, value]) => value !== 0).map(([date, value]) => ({
        years: (Date.parse(date) - Date.parse(from)) / (365 * 86400000), value,
    }));
    let positive = false;
    for (const { value } of cash) {
        if (value > 0) positive = true;
        else if (positive) return null;
    }
    if (!positive) return null;
    const npv = (rate: number) => cash.reduce((sum, p) => sum + p.value * Math.exp(-rate * p.years), -open);
    let low = -13;
    let high = 13;
    if (!(npv(low) > 0 && npv(high) < 0)) return null;
    for (let i = 0; i < 80; i++) {
        const mid = (low + high) / 2;
        if (npv(mid) > 0) low = mid;
        else high = mid;
    }
    const result = Math.expm1(high);
    const residual = npv(Math.log1p(result));
    return Math.abs(residual) <= open * 1e-8 ? result : null;
}

export function periodPerformance(book: PerformanceBook, period: Period) {
    const { from, to } = period;
    const opening = book.values.get(from);
    const closing = book.values.get(to);
    const flows = book.flows.filter(flow => flow.date > from && flow.date <= to);
    const payments = new Map<string, number>();
    const totals = { deposit: 0, withdrawal: 0, dividend: 0 };
    for (const flow of flows) {
        totals[flow.type] += flow.cents;
        if (flow.type !== 'dividend') payments.set(flow.date, (payments.get(flow.date) ?? 0)
            + (flow.type === 'deposit' ? -flow.cents : flow.cents));
    }
    const net = totals.deposit - totals.withdrawal;
    const summary = { opening, closing, ...totals, net, flows,
        change: book.complete && opening !== undefined && closing !== undefined ? closing - opening - net : null };
    if (!book.complete) return { ...summary, reason: 'History is marked incomplete.', returns: null };
    if (!opening || closing === undefined) {
        return { ...summary, reason: 'Need a positive opening value and an exact closing value.', returns: null };
    }
    for (const [date, value] of book.values) {
        if (date > from && date < to && value === 0) {
            return { ...summary, reason: 'Zero account value on ' + date + '.', returns: null };
        }
    }
    payments.set(to, (payments.get(to) ?? 0) + closing);
    let previous = opening;
    let growth = 1;
    for (const [date, payment] of payments) {
        const after = book.values.get(date);
        if (after === undefined) return { ...summary, reason: 'Missing closing valuation on ' + date + '.', returns: null };
        const before = date === to ? payment : after + payment;
        if (before <= 0) {
            return { ...summary, reason: 'Nonpositive investment base on ' + date + '.', returns: null };
        }
        growth *= before / previous;
        previous = after;
    }
    if (!Number.isFinite(growth) || growth <= 0) return { ...summary, reason: 'Growth outside numeric range.', returns: null };
    const index = book.benchmark;
    const start = index?.levels.get(from);
    const end = index?.levels.get(to);
    const benchmark = index?.currency === book.currency && index.basis === 'total-return-close' && start && end
        ? end / start - 1 : null;
    return { ...summary, reason: null, returns: { twr: growth - 1, xirr: xirr(opening, from, payments), benchmark } };
}
