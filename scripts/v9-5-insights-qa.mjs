import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { checkPortfolioIntelligence } from './qa/v9-9-portfolio.mjs';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { researchReadFixture, researchSnapshotFixture } from './harness/research-read-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3195';
assert.ok(['http://127.0.0.1:3195', 'http://127.0.0.1:3199'].includes(new URL(base).origin));
const output = '.tmp/v9-5';
await mkdir(output, { recursive: true });
const research = researchReadFixture();
const { createResearchRecord } = research.load('src/lib/research/records.ts');
const record = (symbol, market) => createResearchRecord({ symbol, market, companyName: `Fixture ${symbol}` });
const records = [record('AAPL', 'US'), record('MSFT', 'US'), record('1155', 'MY'), record('NVDA', 'US')];
const initial = { ...records[0], reviewedAt: '2026-08-01T00:00:00Z', whyInterested: 'Synthetic decision',
    decisionJournal: { ...records[0].decisionJournal, decision: 'Watch', confidence: 'medium', observedPrice: 100, observedCurrency: 'USD' } };
records[0].reviewHistory = Array.from({ length: 5 }, (_, i) => [
    { ...initial, id: `decision-${i}` },
    { ...initial, id: `review-${i}`, reviewedAt: '2026-08-21T00:00:00Z',
        decisionJournal: { ...initial.decisionJournal, priorReviewId: `decision-${i}`, priorOutcome: 'correct', observedPrice: 110 + i } },
]).flat();
const common = { importedAt: '2026-09-10T10:00:00Z', provenanceLabel: 'Synthetic QA' };
const holdings = { version: 1, updatedAt: common.importedAt, cashBalances: [], holdings: [
    { ...common, accountLabel: 'Core US', market: 'US', symbol: 'AAPL', quantity: 20, averageCost: 195, currency: 'USD' },
    { ...common, accountLabel: 'Second account', market: 'US', symbol: 'AAPL', quantity: 5, averageCost: 195, currency: 'USD' },
    { ...common, accountLabel: 'Core US', market: 'US', symbol: 'MSFT', quantity: 10, averageCost: 400, currency: 'USD' },
    { ...common, accountLabel: 'Core US', market: 'US', symbol: 'NVDA', quantity: 5, averageCost: 110, currency: 'USD' },
    { ...common, accountLabel: 'Bursa', market: 'MY', symbol: '1155', quantity: 1000, averageCost: 9.8, currency: 'MYR' },
] };
const prices = { 'US:AAPL': [228.5, 'USD'], 'US:MSFT': [430, 'USD'], 'MY:1155': [10.6, 'MYR'] };
const market = marketRequestFixture();
const signals = Object.fromEntries(await Promise.all(['US', 'MY'].map(async m =>
    [m, await (await market.route.GET(market.request(`market=${m}&mode=standard&enableSocial=false`))).json()])));
const report = { checks: [], failures: [], errors: [] };
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
async function check(name, run) {
    try { await run(); report.checks.push(name); console.log('PASS', name); }
    catch (error) { report.failures.push({ name, error: error.stack || String(error) }); console.error('FAIL', name, error.message); }
}
async function setup(width, theme) {
    const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 }, colorScheme: theme, serviceWorkers: 'block' });
    await context.addInitScript(({ holdings, theme }) => {
        if (!localStorage.getItem('signal-portfolio-holdings-v1')) localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(holdings));
        localStorage.setItem('signal-v8-theme-v1', theme);
    }, { holdings, theme });
    const requests = [], errors = [];
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin !== new URL(base).origin) { errors.push(`External request ${req.method()} ${url.origin}`); return route.abort(); }
        if (!url.pathname.startsWith('/api/')) return route.continue();
        requests.push(`${req.method()} ${url.pathname}${url.search}`);
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (url.pathname === '/api/owner/session') return ok({ configured: true, unlocked: true });
        if (url.pathname === '/api/research/watchlist' && req.method() === 'GET') return ok(records);
        if (url.pathname === '/api/signals/v2') return route.fulfill({ json: signals[url.searchParams.get('market') === 'MY' ? 'MY' : 'US'] });
        if (url.pathname === '/api/signals/internals') return ok({ market: url.searchParams.get('market') || 'US', available: false, updatedAt: null, items: [] });
        if (url.pathname === '/api/signals/fear-greed') return ok({ available: false, reason: 'Fixture' });
        if (url.pathname === '/api/research/calendar' && req.method() === 'POST') return ok({
            generatedAt: '2026-09-16T12:00:00Z', rangeDays: 30, timezone: 'UTC', events: [], macroEvents: [], warnings: [],
        });
        if (url.pathname.startsWith('/api/research/chart/')) return ok({
            symbol: decodeURIComponent(url.pathname.split('/').at(-1)), market: url.searchParams.get('market') || 'US',
            fetchedAt: '2026-09-16T12:00:00Z', chart: { interval: '1d', points: researchSnapshotFixture.data.chart.points },
        });
        if (url.pathname === '/api/research/quotes' && req.method() === 'POST') return ok({
            fetchedAt: '2026-09-14T10:00:00Z', items: req.postDataJSON().map(({ symbol, market }) => {
                const found = prices[`${market}:${symbol}`];
                return found ? { success: true, data: { symbol, market, providerSymbol: symbol, fetchedAt: '2026-09-14T10:00:00Z',
                    quote: { name: symbol, price: found[0], currency: found[1], dailyChangePercent: 0, observedAt: '2026-09-14T10:00:00Z' } } }
                    : { success: false, symbol, market, error: 'Synthetic quote unavailable' };
            }),
        });
        errors.push(`Unexpected API ${req.method()} ${url.pathname}`);
        return route.fulfill({ status: 404, json: { success: false, error: 'Outside fixture' } });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date('2026-09-16T12:00:00Z'));
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('Service Worker registration blocked')) errors.push(m.text()); });
    page.on('requestfailed', r => { if (!r.failure()?.errorText.includes('ERR_ABORTED')) errors.push(`Failed ${r.url()} ${r.failure()?.errorText}`); });
    return { context, page, requests, errors };
}
async function noOverflow(page, section) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Document overflow');
    const bad = await section.locator('*').evaluateAll(nodes => nodes.filter(el => {
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        if (!r.width || !r.height || s.position === 'absolute' || s.position === 'fixed') return false;
        return r.left < -1 || r.right > innerWidth + 1 || (el.scrollWidth > el.clientWidth + 2 && !['auto', 'scroll'].includes(s.overflowX));
    }).map(el => `${el.tagName} ${el.textContent?.trim().slice(0, 80)}`).slice(0, 5));
    assert.deepEqual(bad, [], 'Section elements remain within viewport and do not clip');
    const lines = section.locator('summary > span:has(> b), div:has(> strong), label:has(select)');
    assert.ok(await lines.count(), 'Geometry targets are present');
    const overlaps = await lines.evaluateAll(lines => lines.flatMap(line => {
        const boxes = [...line.children].map(el => ({ text: el.textContent?.trim(), rect: el.getBoundingClientRect() })).filter(x => x.rect.width && x.rect.height);
        return boxes.flatMap((a, i) => boxes.slice(i + 1).filter(b =>
            Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left) > 1 &&
            Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top) > 1)
            .map(b => `${a.text} overlaps ${b.text}`));
    }));
    assert.deepEqual(overlaps, [], 'Nested line contents do not overlap');
}
async function interactionBaseline(page, requests) {
    return { count: requests.length, storage: await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }])) };
}
async function unchanged(page, requests, baseline) {
    assert.equal(requests.length, baseline.count, 'Interaction made an API request');
    assert.equal(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }])), baseline.storage, 'Interaction changed browser storage');
}
async function capture(page, section, surface, width, theme) {
    if (width === 375) {
        await section.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 84));
        assert.ok(await section.evaluate(el => el.getBoundingClientRect().top >= 80), 'Panel top remains visible below page chrome');
        const control = section.locator('summary, select').first();
        assert.ok(await control.evaluate(el => {
            const rect = el.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return hit && (el.contains(hit) || hit.contains(el));
        }), 'Page chrome does not obscure the first panel control');
        await page.screenshot({ path: `${output}/${surface}-viewport-${width}-${theme}.png` });
    }
    await section.screenshot({ path: `${output}/${surface}-${width}-${theme}.png`,
        style: 'header, nav { visibility: hidden !important; }' });
}
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const { context, page, requests, errors } = await setup(width, theme);
        await check(`portfolio ${width} ${theme}`, async () => {
            await page.goto(`${base}/v9?view=portfolio`);
            const section = page.getByRole('region', { name: 'Concentration and contributors' });
            await section.waitFor();
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            const baseline = await interactionBaseline(page, requests);
            const currency = section.locator(':scope > details > summary');
            assert.equal(await currency.count(), 2, 'Separate USD and MYR groups');
            for (const summary of await currency.all()) if (!(await summary.locator('..').evaluate(el => el.open))) await summary.press('Enter');
            const listing = section.locator('details details > summary');
            assert.equal(await listing.count(), 3, 'One disclosure per priced listing');
            for (const summary of await listing.all()) if (!(await summary.locator('..').evaluate(el => el.open))) await summary.press('Enter');
            const text = await section.innerText();
            assert.match(text, /USD/); assert.match(text, /MYR/); assert.match(text, /57\.1%/);
            assert.match(text, /100%/); assert.match(text, /2 of 3 listings priced/); assert.match(text, /1 of 1 listings priced/);
            assert.match(text, /837\.50/); assert.match(text, /Second account/); assert.match(text, /NVDA/);
            await unchanged(page, requests, baseline);
            await noOverflow(page, section);
            await capture(page, section, 'portfolio', width, theme);
        });
        await check(`recorded outcomes ${width} ${theme}`, async () => {
            await page.goto(`${base}/v9?view=research&tab=watchlist&health=evidence&market=US`);
            await page.getByRole('link', { name: 'Decision Outcomes' }).press('Enter');
            assert.equal(await page.getByRole('region', { name: 'Recorded price changes' }).count(), 0);
            await page.getByRole('button', { name: 'View timeline and outcomes' }).press('Enter');
            const section = page.getByRole('region', { name: 'Recorded price changes' });
            await section.waitFor();
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            const select = section.getByLabel('Review horizon');
            assert.deepEqual((await select.locator('option').allTextContents()).map(s => s.trim()), ['0–30 days', '31–90 days', '91+ days']);
            const baseline = await interactionBaseline(page, requests);
            let text = await section.innerText();
            assert.match(text, /US/); assert.match(text, /USD/); assert.match(text, /Watch/);
            assert.doesNotMatch(text, /After “Watch”/);
            const table = section.getByRole('table', { name: 'US · USD recorded price changes' });
            for (const name of ['All decisions', 'Watch']) {
                const row = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
                assert.deepEqual((await row.locator('th, td').allTextContents()).map(s => s.trim()), [name, '5', '+12.00%']);
            }
            await select.focus(); await select.press('End');
            text = await section.innerText();
            assert.match(text, /No resolved decisions in this horizon/);
            await select.press('Home');
            for (const summary of await section.locator('summary').all()) if (await summary.isVisible() && !(await summary.locator('..').evaluate(el => el.open))) await summary.press('Enter');
            assert.match(await section.innerText(), /2026-08-01/); assert.match(await section.innerText(), /2026-08-21/);
            await unchanged(page, requests, baseline);
            await noOverflow(page, section);
            await capture(page, section, 'outcomes', width, theme);
        });
        if (process.argv.includes('--portfolio-intelligence')) {
            await check(`portfolio intelligence ${width} ${theme}`, () => checkPortfolioIntelligence({
                page, base, records, record, width, theme, noOverflow,
            }));
        }
        report.errors.push(...errors.map(error => `${width} ${theme}: ${error}`));
        await context.close();
    }
} finally {
    await browser.close();
    await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
}
if (report.failures.length || report.errors.length) process.exitCode = 1;
