// Exercise the accepted snapshot contracts in both the offline and browser checks.
export function incomeFixture(load, year) {
    const { createPortfolioImportSnapshot } = load('src/lib/portfolio/holdings.ts');
    const { createPortfolioTransactionImportSnapshot } = load('src/lib/portfolio/transactions.ts');
    const { parseDividendCashFlowSnapshot } = load('src/lib/portfolio/dividend-cashflow.ts');
    const date = year + '-01-01T00:00:00Z';
    const account = { accountLabel: 'Fixture core', market: 'US', currency: 'USD', symbol: 'ACME' };
    const holdings = createPortfolioImportSnapshot({
        holdings: [{ ...account, quantity: 12, averageCost: 30 }], cashBalances: [],
    }, 'Fixture', date);
    const receipt = (id, occurredOn, amount, extra = {}) => ({
        ...account, accountLabel: 'FIXTURE core', id, occurredOn, amount, type: 'dividend', quantity: null, ...extra,
    });
    const ledger = createPortfolioTransactionImportSnapshot({
        transactions: [
            receipt('prior', (year - 1) + '-01-01', 20),
            receipt('late', (year - 1) + '-12-31', 50),
            receipt('paid', year + '-01-01', 24),
            receipt('sold', year + '-01-01', 6, { symbol: 'SOLD' }),
            receipt('tax', year + '-01-01', 3, { type: 'tax' }),
            receipt('myr', year + '-01-01', 11, { currency: 'MYR' }),
            receipt('other', year + '-01-01', 90, { accountLabel: 'Fixture other' }),
        ],
    }, 'Fixture', date);
    const plan = (id, paymentDate, amountPerShare, extra = {}) => ({
        ...account, accountLabel: 'fixture CORE', kind: 'dividend', status: 'confirmed', source: 'user-entered',
        providerEvidence: null, revision: 1, declarationDate: null, recordDate: null, exDate: null, notes: '',
        paymentDate, amountPerShare, id: '00000000-0000-0000-0000-' + String(id).padStart(12, '0'),
        createdAt: date, updatedAt: date, ...extra,
    });
    const plans = parseDividendCashFlowSnapshot({
        version: 1, revision: 5, updatedAt: date, history: [], events: [
            plan(1, (year - 1) + '-01-02', 2),
            plan(2, year + '-01-01', 1.5),
            plan(3, year + '-12-31', 0.75, { status: 'declared' }),
            plan(4, null, 4, { exDate: year + '-12-01' }),
            plan(5, (year + 1) + '-02-02', 0.5),
        ],
    });
    return { holdings, ledger, plans, plan };
}
