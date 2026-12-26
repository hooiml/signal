import { healthFixture } from './v1026-fixture.mjs';

export function peerFixture(symbol, fetchedAt) {
    const response = healthFixture(fetchedAt);
    const { data } = response;
    const { quote, fundamentals: f, valuation } = data;
    data.symbol = symbol;
    data.chart.provenance.splits.coverage.endDate = fetchedAt.slice(0, 10);
    const otherSector = symbol === '3333';
    Object.assign(quote.classification, { sector: otherSector ? 'Industrials' : 'Technology',
        industry: otherSector ? 'Machinery' : 'Software' });
    const price = symbol === '2222' ? 12 : otherSector ? 8 : 10;
    Object.assign(quote, { name: 'Fixture ' + symbol, price, observedAt: fetchedAt });
    const [current] = f.history;
    Object.assign(current, { cash: 60, annualRevenue: 1100, revenueGrowthPercent: 10,
        operatingMarginPercent: symbol === '2222' ? 5 : otherSector ? 20 : 10 });
    Object.assign(f, current);
    Object.assign(valuation, { shareCount: 100, shareBasis: 'Yahoo dated ordinary shares', shareSource: 'Yahoo Finance',
        shareDate: current.reportingPeriod, reportingPeriod: current.reportingPeriod, source: current.source,
        marketCap: price * 100, priceEarnings: price * 100 / 80, priceSales: Number((price / 11).toFixed(2)),
        freeCashFlowYieldPercent: Number((40 / price).toFixed(2)) });
    return response;
}
