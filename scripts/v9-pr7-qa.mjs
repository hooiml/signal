import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { emptyEarningsCalendarFixture, researchReadFixture, researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { checkCitation } from './qa/v9-pr7-citation.mjs';
import { checkPeers } from './qa/v9-pr7-peers.mjs';
import { checkPins } from './qa/v9-pr54-pins.mjs';
import { checkGuestPacket, checkInsights } from './qa/v9-pr7-insights.mjs';
import { checkBackup, checkGuestPreview } from './qa/v9-pr7-continuity.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const output = '.tmp/v9-pr7';
await mkdir(output, { recursive: true });
const research = researchReadFixture();
const [template] = research.parseWatchlist(await (await research.route.GET()).json());
const market = marketRequestFixture();
const chart = { interval: '1d', points: Array.from({ length: 100 }, (_, i) => ({
    time: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    open: 100 + i, high: 103 + i, low: 98 + i, close: 101 + i, volume: 10000,
    ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null,
    rsi14: null, macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null,
    anchoredVwap: null, adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null,
})) };

async function setup(browser, width, owner) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: width === 768 ? 'dark' : 'light', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const records = ['AAPL', 'NVDA', 'MSFT', '1155'].map(symbol => ({
        ...structuredClone(template), symbol, market: symbol === '1155' ? 'MY' : 'US', companyName: 'Fixture ' + symbol,
    }));
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) errors.push(message.text()); });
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
        if (path === '/api/research/quotes') return ok({ fetchedAt: template.updatedAt, items: [] });
        if (path === '/api/research/calendar') return route.fulfill({ json: emptyEarningsCalendarFixture(req, url) });
        if (path.startsWith('/api/research/filings/')) return ok({ symbol, cik: '0000320193', issuer: 'QA', filings: [] });
        if (path === '/api/analytics/events') return ok({});
        errors.push('Unexpected fixture request ' + req.method() + ' ' + path);
        return route.fulfill({ status: 404, json: { success: false, error: 'Outside fixture' } });
    });
    return { page, base, context, records, owner, errors, requests, output, width };
}

const checks = [
    ['citation-owner', true, checkCitation], ['citation-guest', false, checkCitation],
    ['peers', true, checkPeers], ['insights', true, checkInsights],
    ['pins-owner', true, checkPins], ['pins-guest', false, checkPins],
    ['backup', true, checkBackup], ['owner-preview', false, checkGuestPreview], ['guest-export', false, checkGuestPacket],
];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const results = [];
try {
    for (const width of [1280, 768, 375]) {
        for (const [name, owner, check] of checks) {
            if (process.argv[2] && !process.argv.slice(2).includes(name)) continue;
            const fixture = await setup(browser, width, owner);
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
