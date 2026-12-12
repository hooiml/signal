import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { chartProvenanceFixture } from './harness/research-improvements-regression.mjs';
import { emptyEarningsCalendarFixture, researchReadFixture, researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { checkCitation } from './qa/v9-pr7-citation.mjs';
import { checkPeers } from './qa/v9-pr7-peers.mjs';
import { checkPins } from './qa/v9-pr54-pins.mjs';
import { checkPaletteActions } from './qa/v9-palette-actions.mjs';
import { checkWatchlistCompare } from './qa/v9-pr48-watchlist.mjs';
import { checkOwnerPacket } from './qa/v9-pr47-packet.mjs';
import { checkMonitoringHandoff } from './qa/v9-pr47-monitoring.mjs';
import { checkGuestPacket, checkInsights, checkJournal } from './qa/v9-pr7-insights.mjs';
import { checkBackup, checkGuestPreview } from './qa/v9-pr7-continuity.mjs';
import { isolatedSnapshot } from './harness/research-improvements-regression.mjs';
import { checkReviewConfirmation } from './qa/v9-review-confirmation.mjs';
import { checkFilingReviewCount } from './qa/v9-filing-review-count.mjs';
import { checkSinceReview } from './qa/v9-since-review.mjs';
import { checkResearchDepth } from './qa/v9-research-depth.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const output = '.tmp/v9-pr7';
await mkdir(output, { recursive: true });
const research = researchReadFixture();
const [template] = research.parseWatchlist(await (await research.route.GET()).json());
const market = marketRequestFixture();
const { appendResearchReview } = isolatedSnapshot().load('src/lib/research/records.ts');
const chart = { interval: '1d', points: Array.from({ length: 100 }, (_, i) => ({
    time: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    open: 100 + i, high: 103 + i, low: 98 + i, close: 101 + i, volume: 10000,
    ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null,
    rsi14: null, macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null,
    anchoredVwap: null, adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null,
})) };

async function setup(browser, width, owner, scenario) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: width === 768 ? 'dark' : 'light', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const records = ['AAPL', 'NVDA', 'MSFT', '1155'].map(symbol => ({
        ...structuredClone(template), symbol, market: symbol === '1155' ? 'MY' : 'US', companyName: 'Fixture ' + symbol,
    }));
    if (scenario === 'review-confirmation') records.push({ ...structuredClone(template), symbol: 'AAPL', market: 'MY', companyName: 'Fixture MY AAPL' });
    const reviewFixture = { fail: false, attempts: [] };
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) errors.push(message.text()); });
    page.on('console', message => { if (scenario.startsWith('depth-') && message.type() === 'warning' && message.text() !== 'Service Worker registration blocked by Playwright') errors.push('Console warning: ' + message.text()); });
    page.on('requestfailed', request => { if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url() + ' ' + request.failure()?.errorText); });
    page.on('request', request => {
        if (new URL(request.url()).pathname.startsWith('/api/')) requests.push({ path: new URL(request.url()).pathname, method: request.method(), body: request.postData() });
    });
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url()), path = url.pathname;
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!path.startsWith('/api/')) return route.continue();
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (path === '/api/owner/session') return ok({ configured: true, unlocked: owner });
        if (path === '/api/research/watchlist' && req.method() === 'GET' && owner) return ok(records);
        if (scenario === 'review-confirmation' && path.startsWith('/api/research/watchlist/') && req.method() === 'PATCH' && owner) {
            const draft = req.postDataJSON();
            assert.equal(draft.mode, 'review');
            reviewFixture.attempts.push(draft);
            if (reviewFixture.fail) return route.fulfill({ status: 503, json: { success: false, error: 'Fixture save failed' } });
            const saved = appendResearchReview({ ...draft, revision: draft.revision + 1 }, '2026-10-21T10:15:00.000Z');
            const index = records.findIndex(record => record.symbol === saved.symbol && record.market === saved.market);
            assert.notEqual(index, -1);
            records[index] = saved;
            return ok(saved);
        }
        if (path === '/api/signals/v2') return route.fulfill({ json: await (await market.route.GET(market.request(url.search.slice(1)))).json() });
        const symbol = decodeURIComponent(path.split('/').at(-1));
        const listingMarket = url.searchParams.get('market') || 'US';
        if (path.startsWith('/api/research/symbol/')) {
            const data = structuredClone(researchSnapshotFixture.data);
            Object.assign(data, { symbol, market: listingMarket, chart });
            Object.assign(data.quote, { name: 'Fixture ' + symbol, currency: listingMarket === 'US' ? 'USD' : 'MYR', observedAt: data.fetchedAt });
            return ok(data);
        }
        if (path.startsWith('/api/research/chart/')) return ok({ symbol, market: listingMarket, fetchedAt: template.updatedAt, chart });
        if (path === '/api/research/search') return ok([]);
        if (path.startsWith('/api/research/benchmark/')) return ok(researchSnapshotFixture.data.benchmark);
        if (path.startsWith('/api/research/valuation-plan/') && req.method() === 'GET' && owner) {
            return route.fulfill({ status: 409, json: { success: false, code: 'VALUATION_ASSIGNMENT_REQUIRED' } });
        }
        if (path === '/api/research/quotes') return ok({ fetchedAt: template.updatedAt, items: [] });
        if (path === '/api/research/calendar') return route.fulfill({ json: emptyEarningsCalendarFixture(req, url) });
        if (path.startsWith('/api/research/filings/')) return ok({ symbol, cik: '0000320193', issuer: 'QA', filings: [] });
        if (path === '/api/analytics/events') return ok({});
        errors.push('Unexpected fixture request ' + req.method() + ' ' + path);
        return route.fulfill({ status: 404, json: { success: false, error: 'Outside fixture' } });
    });
    return { page, base, context, records, owner, errors, requests, output, width, reviewFixture };
}

async function checkChartProvenance({ page, base }) {
    const reads = [];
    const fixtures = [
        { symbol: 'AAPL', source: 'Yahoo Finance · USD · America/New_York', coverage: /Reported splits · 2026-08-26/, close: /Regular-session close for 2026-08-27 confirmed/ },
        { symbol: 'NVDA', source: 'Yahoo Finance · USD · America/New_York', coverage: /No splits reported in this interval/, close: /Regular-session close for 2026-08-27 confirmed/ },
        { symbol: 'MSFT', source: 'Yahoo Finance · Currency unavailable · America/New_York', coverage: /Split coverage unknown/, close: /Regular-session close unconfirmed for 2026-08-27/ },
        { symbol: 'EMPTY', source: 'Yahoo Finance · Currency unavailable · Exchange time zone unavailable', coverage: /Split coverage unknown/, close: /Regular-session close unconfirmed\./ },
    ];
    const responses = new Map();
    for (const { symbol } of fixtures) {
        const response = await chartProvenanceFixture(symbol);
        assert.equal(response.status, 200);
        responses.set(symbol, await response.json());
    }
    await page.route('**/api/research/chart/**', route => {
        const url = new URL(route.request().url());
        const symbol = url.pathname.split('/').at(-1);
        reads.push({ symbol, market: url.searchParams.get('market') });
        return route.fulfill({ json: responses.get(symbol) });
    });
    for (const { symbol, source, coverage, close } of fixtures) {
        await page.goto(`${base}/v9?view=research&ticker=${symbol}&market=US&tab=overview`);
        const panel = page.getByRole('region', { name: 'Security price and key metrics' });
        const summary = panel.getByText('Chart data source', { exact: true });
        const range = panel.getByRole('group', { name: 'Chart range' });
        await range.waitFor();
        assert.equal(await summary.count(), 0, 'Legacy chart displays prices without provenance');
        await range.getByRole('button', { name: '5Y' }).press('Enter');
        await summary.press('Enter');
        const details = summary.locator('..');
        await details.getByText(source, { exact: true }).waitFor();
        await details.getByText(coverage).waitFor();
        await details.getByText(close).waitFor();
        const price = source.includes('Currency unavailable') ? '110.00' : 'USD 110.00';
        await panel.locator('#research-price-chart').getByText(price, { exact: true }).first().waitFor();
        assert.ok(await details.evaluate(element => element.scrollWidth <= element.clientWidth + 1), 'Chart provenance fits the panel');
    }
    await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=technicals`);
    const technicals = page.getByTestId('research-technicals');
    await technicals.getByText('Chart data source', { exact: true }).press('Enter');
    await technicals.getByText('Reported splits · 2026-08-26', { exact: true }).waitFor();
    await technicals.getByText(/Price axis and open\/high\/low\/close values: USD/).waitFor();
    assert.deepEqual(reads, [...fixtures.map(({ symbol }) => symbol), 'AAPL'].map(symbol => ({ symbol, market: 'US' })));
}

const checks = [
    ['depth-owner', true, checkResearchDepth], ['depth-guest', false, checkResearchDepth],
    ['since-review-owner', true, checkSinceReview], ['since-review-guest', false, checkSinceReview],
    ['palette-owner', true, checkPaletteActions], ['palette-guest', false, checkPaletteActions],
    ['filing-count-owner', true, checkFilingReviewCount], ['filing-count-guest', false, checkFilingReviewCount],
    ['review-confirmation', true, checkReviewConfirmation],
    ['citation-owner', true, checkCitation], ['citation-guest', false, checkCitation],
    ['peers', true, checkPeers], ['insights', true, checkInsights],
    ['journal-owner', true, checkJournal], ['journal-guest', false, checkJournal],
    ['chart-provenance', true, checkChartProvenance],
    ['pins-owner', true, checkPins], ['pins-guest', false, checkPins],
    ['watchlist-owner', true, checkWatchlistCompare], ['watchlist-guest', false, checkWatchlistCompare],
    ['backup', true, checkBackup], ['owner-preview', false, checkGuestPreview], ['guest-export', false, checkGuestPacket],
    ['owner-export', true, checkOwnerPacket],
    ['monitoring-owner', true, checkMonitoringHandoff], ['monitoring-guest', false, checkMonitoringHandoff],
];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const results = [];
try {
    for (const width of [1280, 768, 375]) {
        for (const [name, owner, check] of checks) {
            if (process.argv[2] && !process.argv.slice(2).includes(name)) continue;
            const fixture = await setup(browser, width, owner, name);
            try {
                await check(fixture);
                assert.deepEqual(fixture.errors, []);
                assert.ok(await fixture.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Document overflow');
                results.push({ name, width, passed: true });
                console.log('PASS', width, name);
            } catch (error) {
                results.push({ name, width, passed: false, error: error.message, browserErrors: fixture.errors });
                console.error('FAIL', width, name, error.stack, fixture.errors);
                process.exitCode = 1;
            } finally { await fixture.context.close(); }
        }
    }
} finally {
    await browser.close();
    await writeFile(output + '/report' + (process.argv[2] ? '-' + process.argv.slice(2).join('-') : '') + '.json', JSON.stringify(results, null, 2));
}
