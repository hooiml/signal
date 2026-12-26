export function shockFixture(load) {
    const { createPortfolioImportSnapshot } = load('src/lib/portfolio/holdings.ts');
    const { parseDividendCashFlowSnapshot } = load('src/lib/portfolio/dividend-cashflow.ts');
    const { createResearchRecord } = load('src/lib/research/records.ts');
    const now = '2026-09-14T12:00:00.000Z';
    const us = { accountLabel: 'Fixture core', market: 'US', currency: 'USD', symbol: 'AAPL', quantity: 2, averageCost: 35 };
    const my = { ...us, market: 'MY', currency: 'MYR', symbol: '1155', quantity: 10 };
    const snapshot = createPortfolioImportSnapshot({
        holdings: [us, my, { ...us, symbol: 'UNSAVED' }],
        cashBalances: [{ accountLabel: us.accountLabel, currency: 'USD', balance: 200 }],
    }, 'Fixture', now);
    const records = [us, my].map(({ symbol, market }) => createResearchRecord({ symbol, market, companyName: symbol }));
    const items = records.map(({ market, symbol }) => ({
        success: true, data: { symbol, market, providerSymbol: market === 'US' ? symbol : symbol + '.KL', fetchedAt: now,
            quote: { name: symbol, currency: market === 'US' ? 'USD' : 'MYR', price: market === 'US' ? 50 : 10,
                dailyChangePercent: 0, observedAt: now } },
    }));
    const payment = ({ market, currency, symbol, accountLabel }, amountPerShare, id) => ({
        kind: 'dividend', market, currency, symbol, accountLabel, amountPerShare, status: 'confirmed', source: 'user-entered',
        declarationDate: null, recordDate: null, exDate: null, paymentDate: '2026-10-01', providerEvidence: null,
        id: 'a0000000-0000-4000-8000-00000000000' + id, revision: 1, notes: '', createdAt: now, updatedAt: now,
    });
    const dividends = parseDividendCashFlowSnapshot({ version: 1, revision: 3, updatedAt: now, history: [],
        events: [payment(us, 2, 1), payment(my, 1, 2), payment(us, 2, 3)] });
    return { now, snapshot, dividends, records, items };
}
