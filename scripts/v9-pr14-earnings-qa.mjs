import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:4314';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const output = '.tmp/v9-pr14-qa';
await mkdir(output, { recursive: true });
const cache = new Map();
function loadTs(file) {
    const absolute = path.resolve(file);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const mod = { exports: {} };
    cache.set(absolute, mod);
    const req = id => loadTs(`${id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id)}.ts`);
    const code = ts.transpileModule(readFileSync(absolute, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function('require', 'module', 'exports', code)(req, mod, mod.exports);
    return mod.exports;
}
const { createResearchRecord } = loadTs('src/lib/research/records.ts');
const fixture = marketRequestFixture();
const usSignal = await (await fixture.route.GET(fixture.request('market=US&mode=standard&enableSocial=false'))).json();
const mySignal = await (await fixture.route.GET(fixture.request('market=MY&mode=standard&enableSocial=false'))).json();
const now = '2026-12-01T12:00:00.000Z';
const records = [['AAPL', 'US'], ['MSFT', 'US'], ['ZZZZ', 'US'], ['OUT', 'US'], ['UNHELD', 'US'], ['AAPL', 'MY'], ['DISABLED', 'US']].map(([symbol, market]) => {
    const record = createResearchRecord({ symbol, market, companyName: `${symbol} ${market}` });
    return { ...record, notes: 'private fixture note', monitoringRules: { ...record.monitoringRules, earningsWithinDays: symbol === 'DISABLED' ? null : 7 } };
});
const holding = (accountLabel, market, symbol, quantity, currency) => ({ accountLabel, market, symbol, quantity, currency, averageCost: 10, importedAt: now, provenanceLabel: 'Fixture' });
const snapshot = { version: 1, updatedAt: now, holdings: [
    holding('Core', 'US', 'AAPL', 2, 'USD'), holding('Second', 'US', 'AAPL', 1, 'USD'),
    holding('Core', 'US', 'MSFT', 1, 'USD'), holding('Core', 'US', 'ZZZZ', 1, 'USD'),
    holding('Core', 'US', 'OUT', 1, 'USD'), holding('Bursa', 'MY', 'AAPL', 10, 'MYR'),
], cashBalances: [{ accountLabel: 'Core', currency: 'USD', balance: 5000, importedAt: now, provenanceLabel: 'Fixture' }] };
const quotes = { 'US:AAPL': [100, 'USD'], 'US:MSFT': [200, 'USD'], 'US:OUT': [100, 'USD'], 'MY:AAPL': [20, 'MYR'] };
const event = (symbol, displayDate) => ({ id: `${symbol}-${displayDate}`, symbol, market: 'US', type: 'earnings', title: 'Earnings announcement', detail: 'Fixture', source: 'Nasdaq earnings calendar', sourceDate: displayDate, displayDate, timezone: 'UTC', freshness: 'scheduled', urgency: 'upcoming', targetHref: `/research?ticker=${symbol}&tab=events`, earningsTiming: 'time-not-supplied' });
const events = [event('AAPL', '2026-12-01'), event('MSFT', '2026-12-07'), event('ZZZZ', '2026-12-04'), event('OUT', '2026-12-08')];
const report = { checks: [], failures: [], errors: [], requests: [], quoteRequests: [] };
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
let mode = 'success';
async function setup(width, { large = false } = {}) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && !message.text().includes('502')) report.errors.push(message.text()); });
    await page.clock.install({ time: new Date(now) });
    const localRecords = large ? [...records, ...Array.from({ length: 51 }, (_, i) => {
        const record = createResearchRecord({ symbol: `B${String(i).padStart(2, '0')}`, market: 'US', companyName: `Fixture ${i}` });
        return { ...record, monitoringRules: { ...record.monitoringRules, earningsWithinDays: 7 } };
    }), { ...createResearchRecord({ symbol: 'ZEND', market: 'US', companyName: 'Second batch' }), monitoringRules: { ...records[0].monitoringRules } }, { ...createResearchRecord({ symbol: 'SIXTEENCHARSTOCK', market: 'US', companyName: 'Long symbol' }), monitoringRules: { ...records[0].monitoringRules } }] : records;
    const localSnapshot = large ? { ...snapshot, holdings: [...snapshot.holdings, holding('Core', 'US', 'ZEND', 1, 'USD')] } : snapshot;
    await context.addInitScript(data => localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(data)), localSnapshot);
    await context.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: true, unlocked: true } } });
        if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: localRecords, archivedSymbols: [] } });
        if (url.pathname === '/api/signals/v2') return route.fulfill({ json: url.searchParams.get('market') === 'MY' ? mySignal : usSignal });
        if (url.pathname === '/api/research/quotes' && req.method() === 'POST') {
            report.quoteRequests.push(req.postDataJSON());
            return route.fulfill({ json: { success: true, data: { fetchedAt: now, items: req.postDataJSON().map(({ market, symbol }) => {
                const value = symbol === 'ZEND' ? [50, 'USD'] : quotes[`${market}:${symbol}`];
                return value ? { success: true, data: { symbol, market, providerSymbol: symbol, fetchedAt: now, quote: { name: symbol, currency: value[1], price: value[0], dailyChangePercent: 0, fiftyTwoWeekHigh: 200, observedAt: now } } } : { success: false, symbol, market, error: 'Unavailable' };
            }) } } });
        }
        if (url.pathname === '/api/research/calendar') {
            report.requests.push({ url: url.toString(), method: req.method(), body: req.postDataJSON() });
            if (mode === 'fail' || (mode === 'partial' && req.postDataJSON().some(item => item.symbol === 'ZEND'))) return route.fulfill({ status: 502, json: { success: false, error: 'Fixture unavailable' } });
            const ticker = url.searchParams.get('ticker');
            const permitted = new Set(req.postDataJSON().map(item => item.symbol));
            const responseEvents = [...events, ...(large ? [event('ZEND', '2026-12-02')] : [])].filter(item => permitted.has(item.symbol) && (!ticker || item.symbol === ticker));
            return route.fulfill({ json: { success: true, data: { generatedAt: now, rangeDays: 30, timezone: 'UTC', events: mode === 'empty' ? [] : responseEvents, macroEvents: [], warnings: mode === 'warning' ? ['Fixture provider warning'] : [] } } });
        }
        return route.fulfill({ json: { success: true, data: {} } });
    });
    return { context, page };
}
async function check(name, fn) {
    try { await fn(); report.checks.push(name); console.log(`PASS ${name}`); }
    catch (error) { report.failures.push({ name, error: error.stack }); console.error(`FAIL ${name}: ${error.message}`); }
}

try {
    for (const width of [1280, 768, 375]) {
        mode = 'success';
        const { context, page } = await setup(width);
        await check(`earnings exposure ${width}px`, async () => {
            await page.goto(`${base}/v9?view=portfolio`, { waitUntil: 'domcontentloaded' });
            const region = page.getByRole('region', { name: 'Earnings in the next seven days' });
            await region.waitFor();
            await region.getByRole('link', { name: /AAPL.*2026-12-01/ }).waitFor();
            const text = await region.innerText();
            assert.match(text, /MSFT/);
            assert.match(text, /ZZZZ/);
            assert.doesNotMatch(text, /OUT/);
            assert.match(text, /USD · 83\.3% of priced holdings with listed earnings/);
            assert.match(text, /\$500\.00 reporting \/ \$600\.00 in priced holdings/);
            assert.match(text, /MYR · Share unavailable[\s\S]*MYR\s*200\.00 in priced holdings/);
            assert.match(text, /MYR/);
            assert.match(text, /estimat|unconfirmed/i);
            assert.match(text, /unavailable|missing|without/i);
            assert.match(text, /MYR · Share unavailable/);
            assert.equal(await region.getByRole('link', { name: /AAPL.*2026-12-01/ }).count(), 1);
            assert.match(text, /ZZZZ[\s\S]*price unavailable/);
            await region.getByText('Missing earnings coverage (1)').click();
            assert.match(await region.innerText(), /MY:AAPL · market outside Calendar coverage/);
            const request = report.requests.at(-1);
            const requestUrl = new URL(request.url);
            assert.equal(request.method, 'POST');
            assert.equal(requestUrl.searchParams.get('range'), '30');
            assert.equal(requestUrl.searchParams.get('type'), 'earnings');
            assert.equal(requestUrl.searchParams.get('market'), 'US');
            assert.deepEqual(request.body.map(item => `${item.market}:${item.symbol}`).sort(), ['US:AAPL', 'US:MSFT', 'US:OUT', 'US:UNHELD', 'US:ZZZZ']);
            for (const item of request.body) assert.deepEqual(item, { symbol: item.symbol, market: 'US', nextReviewAt: null, lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: 30 });
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'horizontal overflow');
            await region.screenshot({ path: `${output}/earnings-${width}.png` });
            await region.getByRole('link', { name: /AAPL.*2026-12-01/ }).click();
            await page.waitForURL(url => url.searchParams.get('view') === 'discover');
            const target = new URL(page.url());
            assert.equal(target.searchParams.get('discover'), 'calendar');
            assert.equal(target.searchParams.get('ticker'), 'AAPL');
            assert.equal(target.searchParams.get('market'), 'US');
            assert.equal(target.searchParams.get('calendarDate'), '2026-12-01');
            await page.getByRole('region', { name: 'Selected day' }).getByText('Earnings announcement').waitFor();
            assert.match(await page.getByRole('region', { name: 'Selected day' }).innerText(), /AAPL/);
        });
        await context.close();
    }
    mode = 'fail';
    const { context, page } = await setup(1280);
    await check('calendar failure and retry', async () => {
        await page.goto(`${base}/v9?view=portfolio`, { waitUntil: 'domcontentloaded' });
        const region = page.getByRole('region', { name: 'Earnings in the next seven days' });
        await region.getByText('Calendar coverage unavailable.').waitFor();
        assert.match(await region.innerText(), /Share unavailable/);
        mode = 'success';
        await region.getByRole('button', { name: 'Retry earnings' }).click();
        await region.getByRole('link', { name: /AAPL.*2026-12-01/ }).waitFor();
    });
    await context.close();
    for (const state of ['empty', 'warning']) {
        mode = state;
        const fixturePage = await setup(1280);
        await check(`calendar ${state} coverage`, async () => {
            await fixturePage.page.goto(`${base}/v9?view=portfolio`, { waitUntil: 'domcontentloaded' });
            const region = fixturePage.page.getByRole('region', { name: 'Earnings in the next seven days' });
            if (state === 'warning') await region.getByRole('button', { name: 'Retry earnings' }).waitFor();
            else await region.getByText(/Missing earnings coverage/).first().waitFor();
            const text = await region.innerText();
            assert.match(text, /Share unavailable/);
            assert.doesNotMatch(text, /0\.0% of priced holdings/);
        });
        await fixturePage.context.close();
    }
    mode = 'success';
    const beforeBatches = report.requests.length;
    const beforeQuotes = report.quoteRequests.length;
    const largePage = await setup(1280, { large: true });
    await check('more than 50 saved listings include held second-batch event', async () => {
        await largePage.page.goto(`${base}/v9?view=portfolio`, { waitUntil: 'domcontentloaded' });
        const region = largePage.page.getByRole('region', { name: 'Earnings in the next seven days' });
        await region.getByRole('link', { name: /ZEND.*2026-12-02/ }).waitFor();
        const batches = report.requests.slice(beforeBatches);
        assert.equal(batches.length, 2);
        assert.ok(batches.every(batch => batch.body.length <= 50));
        assert.ok(batches[1].body.some(item => item.symbol === 'ZEND'));
        assert.ok(!batches.flatMap(batch => batch.body).some(item => item.symbol === 'SIXTEENCHARSTOCK'));
        assert.ok(!report.quoteRequests.slice(beforeQuotes).flat().some(item => item.symbol === 'ZEND'));
        assert.match(await region.innerText(), /ZEND[\s\S]*price unavailable/);
        assert.match(await region.innerText(), /\$300\.00 reporting \/ \$300\.00 in priced holdings/);
    });
    await largePage.context.close();
    mode = 'partial';
    const partialPage = await setup(1280, { large: true });
    await check('partial batch failure retains successful events', async () => {
        await partialPage.page.goto(`${base}/v9?view=portfolio`, { waitUntil: 'domcontentloaded' });
        const region = partialPage.page.getByRole('region', { name: 'Earnings in the next seven days' });
        await region.getByRole('button', { name: 'Retry earnings' }).waitFor();
        await region.getByRole('link', { name: /AAPL.*2026-12-01/ }).waitFor();
        assert.equal(await region.getByRole('link', { name: /ZEND/ }).count(), 0);
        const details = region.locator('details', { hasText: 'ZEND' });
        await details.locator('summary').click();
        assert.match(await details.innerText(), /ZEND.*Calendar request failed/i);
    });
    await partialPage.context.close();
} finally {
    await browser.close();
    await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
}
if (report.failures.length || report.errors.length) process.exitCode = 1;
