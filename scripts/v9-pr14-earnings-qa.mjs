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
    holding('Core', 'US', 'OUT', 1, 'USD'), holding('FX desk', 'US', 'AAPL', 5, 'MYR'),
    holding('Bursa', 'MY', 'AAPL', 6, 'MYR'), holding('Retirement', 'MY', 'AAPL', 4, 'MYR'),
], cashBalances: [{ accountLabel: 'Core', currency: 'USD', balance: 5000, importedAt: now, provenanceLabel: 'Fixture' }] };
const quotes = { 'US:AAPL': [100, 'USD'], 'US:MSFT': [200, 'USD'], 'US:OUT': [100, 'USD'], 'MY:AAPL': [20, 'MYR'] };
const event = (symbol, displayDate) => ({ id: `${symbol}-${displayDate}`, symbol, market: 'US', type: 'earnings', title: 'Earnings announcement', detail: 'Fixture', source: 'Nasdaq earnings calendar', sourceDate: displayDate, displayDate, timezone: 'UTC', freshness: 'scheduled', urgency: 'upcoming', targetHref: `/research?ticker=${symbol}&tab=events`, earningsTiming: 'time-not-supplied' });
const events = [event('AAPL', '2026-12-01'), event('MSFT', '2026-12-07'), event('ZZZZ', '2026-12-04'),
    event('OUT', '2026-12-08'), event('UNHELD', '2026-12-30')];
const report = { checks: [], failures: [], errors: [], requests: [], quoteRequests: [] };
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
let mode = 'success';
async function setup(width, { large = false, pendingCalendar } = {}) {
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
    const localSnapshot = large ? { ...snapshot, holdings: [
        ...snapshot.holdings, holding('Core', 'US', 'ZEND', 1, 'USD'), holding('Second', 'US', 'ZEND', 2, 'USD'),
    ] } : snapshot;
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
            if (pendingCalendar) await pendingCalendar;
            if (mode === 'fail' || (mode === 'partial' && req.postDataJSON().some(item => item.symbol === 'ZEND'))) return route.fulfill({ status: 502, json: { success: false, error: 'Fixture unavailable' } });
            const ticker = url.searchParams.get('ticker');
            const permitted = new Set(req.postDataJSON().map(item => item.symbol));
            const responseEvents = [...events, ...(large ? [event('ZEND', '2026-12-02')] : [])].filter(item =>
                permitted.has(item.symbol) && (!ticker || item.symbol === ticker) && (mode !== 'missing-aapl' || item.symbol !== 'AAPL')
            );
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

function earningsCurrency(region, currency) {
    return region.getByRole('heading', { level: 4, name: new RegExp(`^${currency} ·`) }).locator('..');
}

function pricedValue(text, currency, suffix = '') {
    if (text === '—' || text === 'Price unavailable') return null;
    const value = Number(text.replace(/[^\d.]/g, ''));
    const formatted = new Intl.NumberFormat('en', { style: 'currency', currency }).format(value);
    assert.equal(text.replace(/\s/g, ' '), `${formatted}${suffix}`.replace(/\s/g, ' '));
    return value;
}

async function checkStockHoldings(page, width) {
    const accounts = page.getByRole('radio', { name: 'By account', exact: true });
    const stocks = page.getByRole('radio', { name: 'By stock', exact: true });
    const accountTable = page.getByRole('region', { name: 'Imported holdings table' });
    assert.ok(await accounts.isChecked());
    const accountRows = await accountTable.locator('tbody tr').evaluateAll(rows => rows.map(row =>
        [...row.cells].map(cell => cell.innerText)
    ));
    assert.equal(accountRows.length, snapshot.holdings.length);
    const accountGroups = new Map();
    const accountTotals = { USD: 0, MYR: 0 };
    for (const [account, stock, quantity, averageCost, , , marketValue] of accountRows) {
        const [symbol, market] = stock.split('\n');
        const currency = averageCost.startsWith('$') ? 'USD' : 'MYR';
        const key = `${market}:${symbol} · ${currency}`;
        const value = pricedValue(marketValue, currency);
        accountTotals[currency] += value ?? 0;
        const group = accountGroups.get(key) ?? { currency, positions: [] };
        group.positions.push({ account, quantity: Number(quantity), value });
        accountGroups.set(key, group);
    }
    assert.deepEqual(accountTotals, { USD: 600, MYR: 200 });
    assert.deepEqual([...accountGroups.keys()].sort(), [
        'MY:AAPL · MYR', 'US:AAPL · MYR', 'US:AAPL · USD', 'US:MSFT · USD', 'US:OUT · USD', 'US:ZZZZ · USD',
    ]);
    assert.deepEqual(accountGroups.get('US:AAPL · USD').positions, [
        { account: 'Core', quantity: 2, value: 200 }, { account: 'Second', quantity: 1, value: 100 },
    ]);
    assert.deepEqual(accountGroups.get('US:AAPL · MYR').positions, [{ account: 'FX desk', quantity: 5, value: null }]);
    assert.deepEqual(accountGroups.get('US:ZZZZ · USD').positions, [{ account: 'Core', quantity: 1, value: null }]);

    const quoteCount = report.quoteRequests.length;
    const calendarCount = report.requests.length;
    await stocks.check();
    const stockRegion = page.getByRole('region', { name: 'Holdings by stock' });
    await stockRegion.waitFor();
    assert.equal(await accountTable.count(), 0);
    assert.equal(await stockRegion.locator('details').count(), accountGroups.size);
    assert.equal(await stockRegion.locator('details[open]').count(), 0);
    const stockTotals = { USD: 0, MYR: 0 };
    const byAccount = (a, b) => a.account.localeCompare(b.account);
    for (const [key, { currency, positions }] of accountGroups) {
        const summary = stockRegion.locator('summary').filter({ has: page.getByText(key, { exact: true }) });
        const [quantity, valueText] = await summary.locator('span').allInnerTexts();
        const combinedQuantity = positions.reduce((total, position) => total + position.quantity, 0);
        assert.equal(quantity, `${combinedQuantity} ${combinedQuantity === 1 ? 'share' : 'shares'}`);
        const value = pricedValue(valueText, currency, ' priced value');
        const pricedPositions = positions.filter(position => position.value !== null);
        assert.equal(value, pricedPositions.length ? pricedPositions.reduce((total, position) => total + position.value, 0) : null);
        if (value === null) assert.equal(valueText, 'Price unavailable');
        stockTotals[currency] += value ?? 0;

        if (width === 1280 && key === 'US:AAPL · USD') {
            await summary.focus();
            await summary.press('Enter');
        } else await summary.click();
        const table = summary.locator('..').getByRole('table');
        await table.waitFor();
        const expanded = await table.locator('tbody tr').evaluateAll(rows => rows.map(row =>
            [...row.cells].map(cell => cell.innerText)
        ));
        const stockPositions = expanded.map(([account, quantity, valueText]) => {
            const value = pricedValue(valueText, currency);
            if (value === null) assert.equal(valueText, 'Price unavailable');
            return { account, quantity: Number(quantity), value };
        });
        assert.deepEqual(stockPositions.sort(byAccount), [...positions].sort(byAccount));
    }
    assert.deepEqual(stockTotals, accountTotals);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'horizontal overflow');
    await stockRegion.screenshot({ path: `${output}/holdings-by-stock-${width}.png` });
    await accounts.check();
    await accountTable.waitFor();
    assert.equal(await stockRegion.count(), 0);
    assert.equal(report.quoteRequests.length, quoteCount);
    assert.equal(report.requests.length, calendarCount);
}

try {
    for (const width of [1280, 768, 375]) {
        mode = 'success';
        const { context, page } = await setup(width);
        const region = page.getByRole('region', { name: 'Earnings in the next seven days' });
        await check(`earnings exposure ${width}px`, async () => {
            await page.goto(`${base}/v9?view=portfolio`, { waitUntil: 'domcontentloaded' });
            const usd = earningsCurrency(region, 'USD');
            const myr = earningsCurrency(region, 'MYR');
            await usd.getByRole('heading', { name: 'USD · 83.3% of priced holdings with listed earnings · 0 listings missing earnings coverage', exact: true }).waitFor();
            await myr.getByRole('heading', { name: 'MYR · Share unavailable · 1 listing missing earnings coverage', exact: true }).waitFor();
            await myr.getByText(/MYR\s*200\.00 in priced holdings · cash excluded/).waitFor();
            const text = await region.innerText();
            assert.match(text, /MSFT/);
            assert.match(text, /ZZZZ/);
            assert.doesNotMatch(text, /OUT/);
            assert.equal(await usd.getByText('$500.00 reporting / $600.00 in priced holdings · cash excluded', { exact: true }).count(), 1);
            assert.equal(await usd.locator('details').count(), 0);
            assert.match(text, /estimat|unconfirmed/i);
            assert.equal(await usd.getByRole('link', { name: /AAPL.*2026-12-01/ }).count(), 1);
            assert.match(text, /ZZZZ[\s\S]*price unavailable/);
            assert.match(text, /Watchlist only · 2 listings · 0 with estimates in this window · 1 missing coverage/);
            assert.match(await usd.innerText(), /By sector · Technology 83\.3%/);
            assert.match(await usd.innerText(), /AAPL.*Technology · 50\.0%/);
            const macro = new URL(await region.getByRole('link', { name: /scheduled macro events/ }).getAttribute('href'), base);
            assert.equal(macro.searchParams.get('discover'), 'calendar');
            assert.ok(!macro.searchParams.has('ticker') && !macro.searchParams.has('calendarDate'));
            await myr.getByText('Missing earnings coverage (1)', { exact: true }).click();
            assert.deepEqual(await myr.locator('details li').allInnerTexts(), ['MY:AAPL · market outside Calendar coverage']);
            const request = report.requests.at(-1);
            const requestUrl = new URL(request.url);
            assert.equal(request.method, 'POST');
            assert.equal(requestUrl.searchParams.get('range'), '30');
            assert.equal(requestUrl.searchParams.get('type'), 'earnings');
            assert.equal(requestUrl.searchParams.get('market'), 'US');
            assert.deepEqual(request.body.map(item => `${item.market}:${item.symbol}`).sort(), ['US:AAPL', 'US:MSFT', 'US:OUT', 'US:UNHELD', 'US:ZZZZ']);
            for (const item of request.body) assert.deepEqual(item, { symbol: item.symbol, market: 'US', nextReviewAt: null, lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: 30 });
            assert.deepEqual(report.quoteRequests.at(-1), [
                { market: 'MY', symbol: 'AAPL' }, { market: 'US', symbol: 'AAPL' }, { market: 'US', symbol: 'DISABLED' },
                { market: 'US', symbol: 'MSFT' }, { market: 'US', symbol: 'OUT' }, { market: 'US', symbol: 'UNHELD' }, { market: 'US', symbol: 'ZZZZ' },
            ]);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'horizontal overflow');
            await region.screenshot({ path: `${output}/earnings-${width}.png` });
        });
        await check(`event windows reuse the existing calendar and quotes ${width}px`, async () => {
            const counts = [report.requests.length, report.quoteRequests.length];
            const window = page.getByRole('group', { name: 'Upcoming events and earnings' });
            const week = window.getByRole('radio', { name: '7 days', exact: true });
            assert.ok(await week.isChecked());
            await week.press('ArrowRight');
            const fortnight = page.getByRole('region', { name: 'Earnings in the next 14 days' });
            await fortnight.getByRole('link', { name: /OUT.*2026-12-08/ }).waitFor();
            assert.match(await fortnight.innerText(), /USD · 100\.0% of priced holdings/);
            assert.match(await fortnight.innerText(), /2026-12-01 to 2026-12-14/);
            await window.getByRole('radio', { name: '30 days' }).check();
            const month = page.getByRole('region', { name: 'Earnings in the next 30 days' });
            await month.getByText(/1 with estimates in this window/).waitFor();
            assert.match(await month.innerText(), /\$600\.00 reporting \/ \$600\.00 in priced holdings/);
            assert.doesNotMatch(await month.innerText(), /UNHELD/);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
            await week.check();
            await region.waitFor();
            assert.deepEqual([report.requests.length, report.quoteRequests.length], counts);
        });
        await check(`holdings by stock ${width}px`, () => checkStockHoldings(page, width));
        await check(`earnings Calendar handoff ${width}px`, async () => {
            await earningsCurrency(region, 'USD').getByRole('link', { name: /AAPL.*2026-12-01/ }).click();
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
    const { promise: pendingCalendar, resolve: releaseCalendar } = Promise.withResolvers();
    const { context, page } = await setup(1280, { pendingCalendar });
    const region = page.getByRole('region', { name: 'Earnings in the next seven days' });
    const usd = earningsCurrency(region, 'USD');
    await check('calendar loading withholds missing earnings counts', async () => {
        try {
            await page.goto(`${base}/v9?view=portfolio`, { waitUntil: 'domcontentloaded' });
            await region.getByText('Checking earnings coverage…', { exact: true }).waitFor();
            await usd.getByText('$600.00 in priced holdings · cash excluded', { exact: true }).waitFor();
            assert.deepEqual((await region.getByRole('heading', { level: 4 }).allInnerTexts()).sort(), ['MYR · Share unavailable', 'USD · Share unavailable']);
            assert.equal(await region.locator('details').count(), 0);
        } finally {
            releaseCalendar();
        }
    });
    await check('calendar unavailable and retry', async () => {
        await region.getByText('Calendar coverage unavailable.').waitFor();
        await usd.getByRole('heading', { name: 'USD · Share unavailable · 4 listings missing earnings coverage', exact: true }).waitFor();
        assert.equal(await usd.getByText('$600.00 in priced holdings · cash excluded', { exact: true }).count(), 1);
        await usd.getByText('Missing earnings coverage (4)', { exact: true }).click();
        assert.deepEqual((await usd.locator('details li').allInnerTexts()).sort(), [
            'US:AAPL · Calendar request failed', 'US:MSFT · Calendar request failed',
            'US:OUT · Calendar request failed', 'US:ZZZZ · Calendar request failed',
        ]);
        mode = 'success';
        await region.getByRole('button', { name: 'Retry earnings' }).click();
        await usd.getByRole('heading', { name: 'USD · 83.3% of priced holdings with listed earnings · 0 listings missing earnings coverage', exact: true }).waitFor();
    });
    await context.close();
    for (const state of ['empty', 'warning']) {
        mode = state;
        const fixturePage = await setup(1280);
        await check(`calendar ${state} coverage`, async () => {
            await fixturePage.page.goto(`${base}/v9?view=portfolio`, { waitUntil: 'domcontentloaded' });
            const region = fixturePage.page.getByRole('region', { name: 'Earnings in the next seven days' });
            if (state === 'warning') await region.getByRole('button', { name: 'Retry earnings' }).waitFor();
            const usd = earningsCurrency(region, 'USD');
            await usd.getByRole('heading', { name: 'USD · Share unavailable · 4 listings missing earnings coverage', exact: true }).waitFor();
            await usd.getByText('Missing earnings coverage (4)', { exact: true }).click();
            assert.match(await usd.locator('details').innerText(), state === 'empty' ? /no earnings date supplied/ : /Calendar request failed/);
        });
        await fixturePage.context.close();
    }
    mode = 'missing-aapl';
    const missingDatePage = await setup(1280);
    await check('a priced listing without an earnings date stays in the denominator', async () => {
        await missingDatePage.page.goto(`${base}/v9?view=portfolio`, { waitUntil: 'domcontentloaded' });
        const region = missingDatePage.page.getByRole('region', { name: 'Earnings in the next seven days' });
        const usd = earningsCurrency(region, 'USD');
        await usd.getByRole('heading', { name: 'USD · 33.3% of priced holdings with listed earnings · 1 listing missing earnings coverage', exact: true }).waitFor();
        assert.equal(await usd.getByText('$200.00 reporting / $600.00 in priced holdings · cash excluded', { exact: true }).count(), 1);
        await usd.getByText('Missing earnings coverage (1)', { exact: true }).click();
        assert.deepEqual(await usd.locator('details li').allInnerTexts(), ['US:AAPL · no earnings date supplied']);
    });
    await missingDatePage.context.close();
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
        const usd = earningsCurrency(region, 'USD');
        await region.getByRole('button', { name: 'Retry earnings' }).waitFor();
        await usd.getByRole('link', { name: /AAPL.*2026-12-01/ }).waitFor();
        assert.equal(await region.getByRole('link', { name: /ZEND/ }).count(), 0);
        await usd.getByRole('heading', { name: 'USD · 100.0% of priced holdings with listed earnings · 4 listings missing earnings coverage', exact: true }).waitFor();
        assert.equal(await usd.getByText('$300.00 reporting / $300.00 in priced holdings · cash excluded', { exact: true }).count(), 1);
        await usd.getByText('Missing earnings coverage (4)', { exact: true }).click();
        assert.deepEqual((await usd.locator('details li').allInnerTexts()).sort(), [
            'US:MSFT · Calendar request failed', 'US:OUT · Calendar request failed',
            'US:ZEND · Calendar request failed', 'US:ZZZZ · Calendar request failed',
        ]);
    });
    await partialPage.context.close();
} finally {
    await browser.close();
    await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
}
if (report.failures.length || report.errors.length) process.exitCode = 1;
