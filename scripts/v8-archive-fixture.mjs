import assert from 'node:assert/strict';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { researchReadFixture } from './harness/research-read-fixture.mjs';
import { fulfillEarningsCalendarRead } from './qa-earnings-calendar-fixture.mjs';

export async function archiveFixture() {
    const fixture = marketRequestFixture({ providerOverrides: {} });
    const { calculateMarketCalibration } = researchReadFixture().load('src/lib/market-calibration.ts');
    const summaries = Array.from({ length: 5 }, (_, i) => ({
        date: `2026-09-0${i + 1}`, score: 40 + i * 5, tier: 'neutral',
        origin: i === 1 || i === 2 ? 'reconstructed' : 'observed', hasFullEvidence: i % 2 === 0,
        coverageNote: null, updatedAt: '2026-09-12T00:00:00Z',
    }));
    // Calibration needs a full month and subsequent prices for the forward windows.
    const prices = Array.from({ length: 90 }, (_, i) => ({
        date: new Date(Date.UTC(2026, 6, i + 1)).toISOString().slice(0, 10), close: 100 + i,
    }));
    const snapshots = prices.slice(0, 50).map(({ date }, i) => ({
        date, score: 45 + i % 15, tier: 'neutral', origin: i % 2 ? 'observed' : 'reconstructed',
    }));
    const signal = async market => {
        const body = await (await fixture.route.GET(fixture.request(`market=${market}&mode=standard&enableSocial=true`))).json();
        body.data.metadata.score_history = summaries.map(({ date, score, tier, origin }) => ({ date, score, tier, origin }));
        body.data.metadata.historical_validation = calculateMarketCalibration({
            snapshots, prices, mode: 'standard', benchmarkSymbol: 'FIXTURE', benchmarkName: 'Synthetic benchmark',
            generatedAt: '2026-10-31T00:00:00Z',
        });
        fixture.parseSignal(body, market, 'standard');
        return body;
    };
    const observed = { success: true, data: {
        summary: summaries[0], confidenceLevel: 'medium', agreementPercent: 60, majoritySignal: 'neutral',
        components: [{ key: 'vix', displayName: 'VIX Index', unit: 'VIX points', rawValue: 20, score: 55, weight: .4, signal: 'neutral', lastUpdated: summaries[0].date }],
        scoreDrivers: [], indexTrend: [], signalQuality: {}, interpretationContext: {}, metadata: {},
    } };
    const index = { success: true, data: { market: 'US', mode: 'standard', enableSocial: true, summaries } };
    return { us: await signal('US'), my: await signal('MY'), index, observed };
}

export async function prepareMarketPage(page) {
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => localStorage.setItem('signal-v8-first-visit-v1', JSON.stringify({ version: 1, stage: 'skipped', revision: 0 })));
    await page.route('**/api/**', async route => {
        assert.equal(route.request().method(), 'GET');
        if (await fulfillEarningsCalendarRead(route)) return;
        const { pathname } = new URL(route.request().url());
        if (pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: false, unlocked: false } } });
        if (pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: [], archivedSymbols: [] } });
        return route.fallback();
    });
}

export async function openIndicator(page, key) {
    const tile = page.getByRole('region', { name: 'Explore indicators' }).locator(`[data-indicator="${key}"]`);
    const hasGlossary = await tile.getAttribute('data-glossary');
    await tile.click();
    if (hasGlossary) await page.locator('[data-glossary-panel]:popover-open').getByRole('button', { name: 'View indicator' }).press('Enter');
    const inspector = page.getByRole('dialog', { name: 'Indicator detail' })
        .or(page.getByRole('complementary', { name: 'Selected indicator' }));
    await inspector.waitFor();
    return inspector;
}
