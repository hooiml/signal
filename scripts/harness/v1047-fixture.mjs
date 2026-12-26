import { researchReadFixture } from './research-read-fixture.mjs';

export function personalFixture() {
    const { load } = researchReadFixture();
    const { createResearchRecord, appendResearchReview } = load('src/lib/research/records.ts');
    const { parseResearchRecord } = load('src/lib/research/input.ts');
    const { earningsEvent } = load('src/lib/research/earnings-ticket.ts');
    const { parseResearchQuoteBatchResponse } = load('src/lib/research/snapshot-input.ts');
    const now = Date.now();
    const stamp = days => new Date(now + days * 86_400_000).toISOString();
    const date = days => stamp(days).slice(0, 10);
    const year = new Date(now).getUTCFullYear() - 2;
    const identity = { symbol: 'AAPL', market: 'US' };
    const base = createResearchRecord({ ...identity, companyName: 'Fixture', saveOnly: true });
    const annual = (y, income) => ({
        ...identity, version: 1, retrieved: y + '-02-01T00:00:00Z', source: 'SEC EDGAR', currency: 'USD',
        period: (y - 1) + '-12-31', incomeStart: (y - 1) + '-01-01', income, flow: null, flowStart: null,
        cash: null, debt: null, debtBasis: 'long-term debt', cashFiling: null, debtFiling: null, shares: null, valuation: null,
    });
    const first = appendResearchReview(base, year + '-03-01T00:00:00Z', annual(year, 800));
    const reviewed = appendResearchReview(first, (year + 1) + '-03-01T00:00:00Z', annual(year + 1, 450));
    const record = parseResearchRecord({
        ...reviewed, updatedAt: stamp(-3), targetBuyZone: 'USD 90–100',
        decisionJournal: { ...base.decisionJournal, nextReviewAt: date(-1) },
        monitoringRules: { ...base.monitoringRules, reviewAgeDays: null },
        factorAssumptions: { version: 1, migrationState: 'current', assumptions: [{
            factor: 'usd-myr-fx', direction: 'harmed-when-rises', materiality: 'high',
            evidenceNote: 'PRIVATE_NOTE', evidenceDate: date(-2), evidenceId: null,
        }] },
    });
    const snapshot = (days, quantity) => ({
        version: 1, updatedAt: stamp(days), cashBalances: [], holdings: [{
            ...identity, accountLabel: 'PRIVATE_ACCOUNT', quantity, averageCost: 42, currency: 'USD',
            importedAt: stamp(days), provenanceLabel: 'Fixture',
        }],
    });
    const holdings = { status: 'ready', snapshot: snapshot(-1, 15), previous: snapshot(-4, 10) };
    const event = earningsEvent(record, { date: date(10), timing: 'after-hours', source: 'Nasdaq earnings calendar' }, date(0), date(30));
    const calendar = { generatedAt: stamp(0), rangeDays: 30, timezone: 'UTC', events: [event], macroEvents: [], warnings: [] };
    const quote = { name: 'Fixture', price: 99, currency: 'USD', dailyChangePercent: -10, observedAt: stamp(0),
        openingGap: { closeDate: date(-1), close: 110, openDate: date(0), open: 100 } };
    const quotes = { success: true, data: { fetchedAt: stamp(0), items: [{ success: true,
        data: { ...identity, providerSymbol: 'AAPL', quote, fetchedAt: stamp(0) } }] } };
    const batch = { status: 'ready', quotes: new Map([['US:AAPL', parseResearchQuoteBatchResponse(quotes)[0].data.quote]]) };
    return { load, record, holdings, calendar, quotes, batch, now, date, stamp };
}
