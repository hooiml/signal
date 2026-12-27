import { discoveryFixture } from './discover-rankings-fixture.mjs';
import { researchSnapshotFixture } from './research-read-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { parseYahooResearchChart } = load('src/lib/research/yahoo-research.ts');
const generatedAt = '2026-12-24T21:30:00.000Z';
const end = '2026-12-24';
const timestamp = [];
for (let time = Date.parse('2026-01-02T14:30:00Z'); time <= Date.parse(generatedAt); time += 86400000) {
    const date = new Date(time);
    if (![0, 6].includes(date.getUTCDay()) && !date.toISOString().startsWith('2026-11-26')) timestamp.push(time / 1000);
}
// The three PANW walkthrough prices on a synthetic AAPL fixture with one market holiday.
const close = timestamp.map((_, index) => 200 + index);
close[close.length - 66] = 393.29998779296875;
close[close.length - 64] = 374.739990234375;
close[close.length - 1] = 500.95001220703125;

export function provider(overrides = {}) {
    const meta = { symbol: 'AAPL', currency: 'USD', range: '5y', dataGranularity: '1d',
        regularMarketTime: Date.parse(end + 'T21:00:00Z') / 1000, regularMarketPrice: 500.95, ...overrides };
    const quote = { open: close, high: close, low: close, close, volume: close.map(() => 1000000) };
    return parseYahooResearchChart({ chart: { result: [{ meta, timestamp, indicators: { quote: [quote] } }] } },
        true, { symbol: 'AAPL', trailingYear: true });
}

export function scanFixture() {
    const data = provider();
    const snapshot = structuredClone(researchSnapshotFixture);
    snapshot.data.fetchedAt = generatedAt;
    Object.assign(snapshot.data.quote, { price: data.price, observedAt: data.observedAt });
    snapshot.data.chart.points = data.chart.points;
    const scan = structuredClone(discoveryFixture);
    scan.data.generatedAt = generatedAt;
    Object.assign(scan.data.candidates[0], {
        price: data.price, priceObservedAt: data.observedAt, momentum3MonthAvailable: true, momentum3MonthPercent: 33.7,
        momentum3MonthBasis: { start: '2026-09-25', startClose: close.at(-64), end, endpoint: 'quote' },
        reasons: ['3-month momentum +33.7%'],
    });
    return { scan, snapshot };
}
