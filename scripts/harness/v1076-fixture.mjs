import { ideaFixture } from './v1050-ideas-fixture.mjs';
import { peerFixture } from '../qa/v1067-fixture.mjs';

export const scan = structuredClone(ideaFixture);
const { candidates, contenders, generatedAt } = scan.data;
const [nvda] = contenders;
const extra = (symbol, discoveryScore) => ({ ...nvda, symbol, name: 'Fixture ' + symbol, discoveryScore });
contenders.unshift(extra('IBM', 84), extra('AMD', 83), extra('INTC', 82), extra('ORCL', 81));
Object.assign(nvda, { risk: 'moderate', momentum3MonthPercent: 0, momentum3MonthAvailable: false });
const universe = [...candidates, ...contenders].map(row => row.symbol);
Object.assign(scan.data, { universeSize: universe.length, scannedCount: universe.length,
    scanCoverage: { universe, checkedSymbols: universe }, rankingVersion: 'fixture-v1076' });

export const filters = minScore => ({
    sector: 'Technology', lowRiskOnly: true, hideSaved: true, rules: { minScore, min3m: 5 },
});

export function reading(symbol) {
    const response = peerFixture(symbol, generatedAt);
    const { quote, fundamentals } = response.data;
    if (symbol === 'MSFT' || symbol === 'AMD') quote.classification.industry = 'Software';
    if (symbol === 'INTC') fundamentals.history[0].netIncomePeriodStart = '2024-07-02';
    if (symbol === 'ORCL') quote.instrumentType = quote.classification.instrumentType = 'ETF';
    return response;
}
