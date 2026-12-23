import assert from 'node:assert/strict';
import { chooseResearchSection } from './qa/v9-research-sections.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';
import { checkReviewChartAnchor } from './qa/v9-review-chart-anchor.mjs';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { emptyEarningsCalendarFixture, researchSnapshotFixture } from './harness/research-read-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const output = '.tmp/v9-research-ports'; await mkdir(output, { recursive: true });
const cache = new Map();
function load(file) {
    const absolute = path.resolve(file); if (cache.has(absolute)) return cache.get(absolute).exports;
    const mod = { exports: {} }; cache.set(absolute, mod);
    const require = id => {
        assert.ok(id.startsWith('.') || id.startsWith('@/'));
        const resolved = id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id);
        return load(`${resolved}.ts`);
    };
    const code = ts.transpileModule(readFileSync(absolute, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function('require', 'module', 'exports', code)(require, mod, mod.exports); return mod.exports;
}
const { createResearchRecord, prepareStoredResearchRecord } = load('src/lib/research/records.ts');
const pairs = [['ZZZ','US'],['AAPL','US'],['MSFT','US'],['NVDA','US'],['NET','US'],['VOO','US'],['1155','MY'],['5347','MY']];
const records = pairs.map(([symbol, market]) => createResearchRecord({ symbol, market, companyName: `Fixture ${symbol}` }));
records[1] = { ...records[1], decisionJournal: { ...records[1].decisionJournal, nextReviewAt: '2020-01-01' } };
const marketFixture = marketRequestFixture(); const signals = {};
for (const market of ['US','MY']) signals[market] = await (await marketFixture.route.GET(marketFixture.request(`market=${market}&mode=standard&enableSocial=true`))).json();
const report = { checks: [], failures: [], errors: [], warnings: [], requests: [], geometry: [] };
const points = Array.from({ length: 100 }, (_, i) => ({
    time: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 10000,
    ma50: 100 + i, ma200: 90 + i, ema20: 100 + i, ema50: 99 + i, sma200: 90 + i,
    averageVolume20: 10000, rsi14: 55, macd: 1, macdSignal: .8, macdHistogram: .2,
    atr14: 2, atrPercent14: 1, anchoredVwap: 100 + i, adx14: 25, plusDi14: 27,
    minusDi14: 18, supertrend: 99 + i, supertrendDirection: 1,
}));
function snapshotFor(symbol, market) {
    const data = structuredClone(researchSnapshotFixture.data);
    data.symbol = symbol; data.market = market;
    data.quote.name = `Fixture ${symbol}`; data.quote.currency = market === 'MY' ? 'MYR' : 'USD';
    data.quote.instrumentType = 'EQUITY';
    data.quote.classification = { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: null, industry: null, retrievedAt: new Date().toISOString() };
    if (market === 'MY') data.quote.price = 12.34;
    data.quote.observedAt = symbol === 'MSFT' ? null : '2026-09-10T12:00:00Z';
    const annual = {
        annualRevenue: 250000000000, annualNetIncome: 50000000000, freeCashFlow: 45000000000,
        revenueGrowthPercent: 8.7, grossMarginPercent: 40, operatingMarginPercent: 25,
        reportingPeriod: '2025-12-31', source: 'Yahoo Finance',
    };
    Object.assign(data.fundamentals, annual, { history: [{ ...annual, currency: data.quote.currency,
        debt: null, cash: null, shares: null, shareChangePercent: null }] });
    Object.assign(data.valuation, { priceEarnings: 22, marketCap: 1000000000000,
        reportingPeriod: '2025-12-31', source: 'Yahoo Finance' });
    return { success: true, data };
}
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
async function check(name, run) {
    try { await run(); report.checks.push(name); console.log(`PASS ${name}`); }
    catch (e) { report.failures.push({ name, error: e.stack }); console.error(`FAIL ${name}: ${e.message}`); }
}
const isMutation = r => r.method !== 'GET' && !(r.method === 'POST' && ['/api/research/quotes', '/api/research/calendar'].includes(r.path));
async function setup(width, theme, owner = false, options = {}) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(12000); const requests = [];
    let allowedSaveFailure = Boolean(options.expectedSaveFailure);
    page.on('pageerror', e => report.errors.push(e.message)); page.on('console', m => {
        if (m.type() === 'warning') report.warnings.push(m.text());
        if (m.type() !== 'error') return;
        if (allowedSaveFailure && m.text().includes('500 (Internal Server Error)') && m.location().url.includes('/api/research/watchlist/AAPL')) { allowedSaveFailure = false; return; }
        report.errors.push(m.text());
    });
    page.on('requestfailed', r => { if (!r.failure()?.errorText.includes('ERR_ABORTED')) report.errors.push(`${r.url()}: ${r.failure()?.errorText}`); });
    if (!owner) await context.addInitScript(items => {
        if (sessionStorage.getItem('v9-research-ports-seeded')) return;
        if (localStorage.getItem('signal.guest-research.v1') === null) {
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: '11111111-1111-4111-8111-111111111111', records: items,
            }));
        }
        sessionStorage.setItem('v9-research-ports-seeded', '1');
    }, pairs.map(([symbol, market]) => ({ symbol, market, companyName: `Fixture ${symbol}`, notes: '' })));
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        requests.push({ method: req.method(), path: url.pathname, query: url.search, body: req.postData() ? req.postDataJSON() : null }); report.requests.push(`${req.method()} ${url.pathname}${url.search}`);
        if (url.pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: owner, unlocked: owner } } });
        if (url.pathname === '/api/research/watchlist' && req.method() === 'GET') {
            if (options.watchlistGate) await options.watchlistGate;
            return route.fulfill({ json: { success: true, data: owner ? (options.records ?? records) : [], archivedSymbols: [] } });
        }
        if (url.pathname === '/api/signals/v2') return route.fulfill({ json: signals[url.searchParams.get('market') || 'US'] });
        if (url.pathname === '/api/signals/intraday') return route.fulfill({ json: { success: true, data: {
            market: url.searchParams.get('market'), mode: url.searchParams.get('mode'),
            enableSocial: url.searchParams.get('enableSocial') === 'true', day: new Date().toISOString().slice(0, 10),
            entries: [], hasEarlierCaptures: false,
        } } });
        if (url.pathname === '/api/signals/replay') return route.fulfill({ json: { success: true, data: { market: 'US', mode: 'standard', enableSocial: true, summaries: [] } } });
        if (url.pathname === '/api/signals/fear-greed' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { available: true, score: 31, rating: 'fear', previousClose: 35, oneWeekAgo: 44, oneMonthAgo: 56, updatedAt: '2026-09-12T00:00:00.000Z' } } });
        if (url.pathname === '/api/signals/internals' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { market: url.searchParams.get('market') || 'US', available: false, updatedAt: null, items: [] } } });
        if (url.pathname === '/api/research/search') {
            const market = url.searchParams.get('market'), symbol = market === 'MY' ? '5347.KL' : 'MSFT';
            return route.fulfill({ json: { success: true, source: 'Yahoo Finance', data: [{
                symbol, name: `Fixture ${symbol}`, market, exchange: market === 'MY' ? 'KLS' : 'NMS',
                instrumentType: 'EQUITY', sector: null, industry: null,
            }] } });
        }
        if (url.pathname.startsWith('/api/research/symbol/')) {
            const symbol = decodeURIComponent(url.pathname.split('/').at(-1));
            if (options.snapshot) return route.fulfill({ json: options.snapshot(symbol, url.searchParams.get('market')) });
            return route.fulfill({ json: snapshotFor(symbol, url.searchParams.get('market')) });
        }
        if (url.pathname.startsWith('/api/research/chart/')) return route.fulfill({ json: { success: true, data: {
            symbol: decodeURIComponent(url.pathname.split('/').at(-1)), market: url.searchParams.get('market'),
            fetchedAt: '2026-09-12T00:00:00Z', chart: { interval: '1d', points },
        } } });
        if (url.pathname.startsWith('/api/research/benchmark/')) return route.fulfill({ json: { success: true, data: researchSnapshotFixture.data.benchmark } });
        if (url.pathname.startsWith('/api/research/filings/')) return route.fulfill({ json: { success: true, data: { symbol: 'AAPL', cik: '0000320193', issuer: 'Fixture Apple', filings: [] } } });
        if (url.pathname === '/api/research/quotes' && req.method() === 'POST') return route.fulfill({ json: { success: true, data: { fetchedAt: '2026-09-12T10:00:00.000Z', items: [] } } });
        if (url.pathname === '/api/research/calendar' && req.method() === 'POST') {
            if (await fulfillPulseCalendarRead(route)) return;
            const calendar = emptyEarningsCalendarFixture(req, url);
            return route.fulfill({ json: options.calendar ? options.calendar(calendar, url) : calendar });
        }
        if (isMutation({ method: req.method(), path: url.pathname }) && options.mutation) return options.mutation(route, req, url);
        if (isMutation({ method: req.method(), path: url.pathname })) report.failures.push({ name: 'unexpected mutation', error: `${req.method()} ${url.pathname}` });
        return route.fulfill({ json: { success: false, error: 'Not in fixture' } });
    });
    return { context, page, requests };
}
async function checkClosingDecline(width) {
    const makePoints = closes => closes.map((close, i) => ({ ...points[0],
        time: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), close }));
    const windowSeries = makePoints(Array.from({ length: 70 }, (_, i) =>
        i === 0 || i === 2 ? 200 : i === 1 ? 80 : i >= 49 ? 90 : 120));
    let chartPoints = windowSeries;
    const fixture = await setup(width, 'light', false, { snapshot: (symbol, market) => {
        const result = snapshotFor(symbol, market);
        result.data.chart.points = chartPoints;
        return result;
    } });
    const page = fixture.page;
    const open = async () => {
        await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=overview`, { waitUntil: 'domcontentloaded' });
        const chart = page.locator('#research-price-chart');
        await chart.getByText('Largest closing decline').waitFor();
        return chart;
    };
    try {
        await check(`closing decline and chart interactions ${width}`, async () => {
            const chart = await open();
            const range = chart.getByRole('group', { name: 'Chart range' });
            const decline = chart.getByTestId('v9-chart-drawdown');
            await range.getByRole('button', { name: '1Y', exact: true }).click();
            await decline.getByText(/60\.00%/).waitFor();
            assert.match(await decline.innerText(), /2026-01-01/);
            assert.match(await decline.innerText(), /2026-01-02/);
            assert.match(await decline.innerText(), /2026-01-03/);
            for (const point of ['Peak', 'Trough', 'Recovery']) assert.equal(await chart.locator(`[data-drawdown-point="${point}"]`).count(), 1);
            assert.equal(await chart.locator('[data-drawdown-point="Peak"]').evaluate(node => getComputedStyle(node).pointerEvents), 'none');
            await range.getByRole('button', { name: '5Y', exact: true }).click();
            await decline.getByText('No closing decline in this window.', { exact: true }).waitFor();
            const historyReads = () => fixture.requests.filter(r => r.path === '/api/research/chart/AAPL').length;
            assert.equal(historyReads(), 1);
            await chooseResearchSection(page, 'Financials & valuation');
            await page.getByRole('region', { name: 'Financials & valuation' }).waitFor();
            await chart.waitFor({ state: 'detached' });
            await page.goBack();
            await decline.getByText('No closing decline in this window.', { exact: true }).waitFor();
            assert.equal(await range.getByRole('button', { name: '5Y', exact: true }).getAttribute('aria-pressed'), 'true');
            assert.equal(historyReads(), 1);
            await range.getByRole('button', { name: '1M', exact: true }).click();
            await decline.getByText(/25\.00%/).waitFor();
            assert.match(await decline.innerText(), /2026-02-18/);
            assert.match(await decline.innerText(), /2026-02-19/);
            await decline.getByText('Unrecovered within this window').waitFor();
            for (const point of ['Peak', 'Trough']) assert.equal(await chart.locator(`[data-drawdown-point="${point}"]`).count(), 1);
            assert.equal(await chart.locator('[data-drawdown-point="Recovery"]').count(), 0);
            const slider = chart.getByRole('slider');
            await slider.scrollIntoViewIfNeeded();
            const box = await slider.boundingBox(); assert.ok(box);
            await page.mouse.move(box.x + box.width * .25, box.y + box.height * .5);
            const hoverValue = await slider.getAttribute('aria-valuetext');
            await page.mouse.move(box.x + box.width * .75, box.y + box.height * .5);
            assert.notEqual(await slider.getAttribute('aria-valuetext'), hoverValue);
            await page.mouse.move(box.x + box.width * .25, box.y + box.height * .5);
            await page.mouse.down(); await page.mouse.move(box.x + box.width * .75, box.y + box.height * .5); await page.mouse.up();
            await chart.getByTestId('v9-chart-measurement').waitFor();
            await chart.getByRole('button', { name: 'Clear measure' }).click();
            await slider.focus(); await page.keyboard.press('Home'); await page.keyboard.press('Shift+ArrowRight');
            assert.match(await chart.getByTestId('v9-chart-measurement').innerText(), /2026-02-18/);
            await page.keyboard.press('Escape');
            assert.equal(await chart.getByTestId('v9-chart-measurement').count(), 0);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
            await decline.evaluate(node => node.scrollIntoView({ block: 'center' }));
            const geometry = await decline.evaluate(node => {
                const summary = node.getBoundingClientRect();
                const plot = node.closest('#research-price-chart').querySelector('svg[role="slider"]').getBoundingClientRect();
                return { summary: { left: summary.left, right: summary.right, top: summary.top, bottom: summary.bottom },
                    plot: { top: plot.top, bottom: plot.bottom }, viewport: { width: innerWidth, height: innerHeight } };
            });
            report.geometry.push({ width, ...geometry });
            assert.ok(geometry.summary.left >= 0 && geometry.summary.right <= width && geometry.summary.top >= 0 && geometry.summary.bottom <= 820,
                `Drawdown summary must be visible above mobile navigation: ${JSON.stringify(geometry)}`);
            assert.ok(geometry.plot.bottom <= geometry.summary.top + 1, `Plot and summary overlap: ${JSON.stringify(geometry)}`);
            await page.screenshot({ path: `${output}/closing-decline-${width}.png` });
        });
        for (const [name, closes, expected] of [
            ['flat', [100, 100, 100], 'No closing decline in this window.'],
            ['rising', [100, 110, 120], 'No closing decline in this window.'],
            ['sparse', [100], 'At least two closing prices are needed.'],
        ]) {
            await check(`closing decline ${name} ${width}`, async () => {
                chartPoints = makePoints(closes);
                const chart = await open();
                await chart.getByText(expected, { exact: true }).waitFor();
            });
        }
        assert.ok(!fixture.requests.some(isMutation));
    } finally { await fixture.context.close(); }
}
async function checkWeeklySession() {
    const dueRecords = [['AAPL','US'], ['AAPL','MY'], ['MSFT','US']].map(([symbol, market], index) => {
        const record = createResearchRecord({ symbol, market, companyName: `Weekly ${market} ${symbol}` });
        return { ...record, decisionJournal: { ...record.decisionJournal, nextReviewAt: `2020-01-0${index + 1}` } };
    });
    const originalDueRecords = structuredClone(dueRecords);
    let failNextSave = true;
    let releaseFailure;
    const failureGate = new Promise(resolve => { releaseFailure = resolve; });
    const weekly = await setup(1280, 'light', true, { records: dueRecords, expectedSaveFailure: true, mutation: async (route, req, url) => {
        if (req.method() !== 'PATCH' || !url.pathname.startsWith('/api/research/watchlist/')) {
            report.failures.push({ name: 'unexpected weekly mutation', error: `${req.method()} ${url.pathname}` });
            return route.fulfill({ status: 400, json: { success: false, error: 'Unexpected write' } });
        }
        const body = req.postDataJSON();
        if (failNextSave) { failNextSave = false; await failureGate; return route.fulfill({ status: 500, json: { success: false, error: 'Synthetic save failure' } }); }
        const index = dueRecords.findIndex(record => record.symbol === body.symbol && record.market === body.market);
        assert.ok(index >= 0); assert.equal(body.mode, 'review');
        const saved = prepareStoredResearchRecord(dueRecords[index], body, 'review');
        dueRecords[index] = { ...saved, revision: saved.revision + 1 };
        return route.fulfill({ json: { success: true, data: dueRecords[index] } });
    } });
    await check('weekly session retry, skip, finish and final save', async () => {
        const page = weekly.page;
        await page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: /Due this week/ }).click();
        await page.getByRole('button', { name: 'Start weekly review' }).click();
        const session = page.getByRole('region', { name: 'Weekly review session' });
        const progress = session.getByRole('status').filter({ hasText: 'Weekly review' });
        await progress.filter({ hasText: '1 of 3' }).waitFor();
        await session.getByRole('heading', { name: /US · AAPL/ }).waitFor();
        await session.getByRole('region', { name: 'Review due comparison' }).getByRole('heading', { name: 'Then vs now' }).waitFor();
        assert.match(await session.getByTestId('v9-due-review').innerText(), /USD/);
        const draft = session.locator('[data-review-step="thesis"] textarea:visible').first();
        await draft.fill('Weekly retry draft');
        await page.screenshot({ path: `${output}/weekly-session-1280.png`, fullPage: true });
        await session.getByRole('button', { name: 'Continue to Evidence' }).click();
        await session.getByRole('button', { name: 'Continue to Decision' }).click();
        await Promise.all([
            page.waitForRequest(r => r.method() === 'PATCH' && new URL(r.url()).pathname === '/api/research/watchlist/AAPL'),
            session.getByRole('button', { name: 'Save and continue' }).click(),
        ]);
        assert.ok(await session.getByRole('button', { name: 'Skip for now' }).isDisabled());
        assert.ok(await session.getByRole('button', { name: 'Finish' }).isDisabled());
        assert.match(await progress.innerText(), /1 of 3/);
        releaseFailure();
        await session.getByText('Synthetic save failure').waitFor();
        assert.match(await progress.innerText(), /1 of 3/);
        await session.getByRole('button', { name: /Thesis/ }).click();
        assert.equal(await draft.inputValue(), 'Weekly retry draft');
        await session.getByRole('button', { name: /Decision/ }).click();
        await session.getByRole('button', { name: 'Save and continue' }).click();
        await progress.filter({ hasText: '2 of 3' }).waitFor();
        await session.getByRole('heading', { name: /MY · AAPL/ }).waitFor();
        await session.getByRole('button', { name: 'Skip for now' }).click();
        await progress.filter({ hasText: '3 of 3' }).waitFor();
        await session.getByRole('heading', { name: /US · MSFT/ }).waitFor();
        await session.getByRole('button', { name: 'Finish' }).click();
        await page.getByRole('button', { name: 'Start weekly review' }).waitFor();
        const recap = page.getByRole('region', { name: 'Weekly review recap' });
        await recap.waitFor();
        assert.match(await recap.innerText(), /1 saved/);
        assert.match(await recap.innerText(), /1 skipped/);
        assert.match(await recap.innerText(), /2 remaining due/);
        assert.match(await recap.innerText(), /Finished early/);
        const skippedLink = recap.getByRole('link', { name: /MY.*AAPL/ });
        const skippedUrl = new URL(await skippedLink.getAttribute('href'), base);
        assert.equal(skippedUrl.pathname, '/v9');
        assert.equal(skippedUrl.searchParams.get('view'), 'research');
        assert.equal(skippedUrl.searchParams.get('ticker'), 'AAPL');
        assert.equal(skippedUrl.searchParams.get('market'), 'MY');
        assert.equal(skippedUrl.searchParams.get('tab'), 'review');
        const insightsUrl = new URL(await recap.getByRole('link', { name: /Watchlist Insights/ }).getAttribute('href'), base);
        assert.equal(insightsUrl.pathname, '/v9');
        assert.equal(insightsUrl.searchParams.get('tab'), 'watchlist');
        assert.equal(insightsUrl.searchParams.get('health'), 'changes');
        assert.equal(await recap.getByRole('heading', { name: 'Weekly review recap' }).evaluate(node => node === document.activeElement), true);
        await recap.screenshot({ path: `${output}/weekly-recap-1280.png` });
        assert.equal(dueRecords[1].decisionJournal.nextReviewAt, originalDueRecords[1].decisionJournal.nextReviewAt);
        assert.equal(dueRecords[2].decisionJournal.nextReviewAt, originalDueRecords[2].decisionJournal.nextReviewAt);
        assert.equal(await page.getByTestId('watchlist-row').count(), 2);
        assert.equal(weekly.requests.filter(isMutation).length, 2);
        for (const request of weekly.requests.filter(isMutation)) {
            assert.equal(request.path, '/api/research/watchlist/AAPL');
            assert.equal(request.body.market, 'US'); assert.equal(request.body.mode, 'review');
            assert.equal(request.body.decisionJournal.nextReviewAt, null);
            assert.equal(request.body.whyInterested, 'Weekly retry draft');
            assert.equal(request.body.revision, dueRecords.find(record => record.symbol === 'AAPL' && record.market === 'MY').revision);
        }
        await page.getByRole('button', { name: 'Start weekly review' }).click();
        assert.equal(await recap.count(), 0);
        await progress.filter({ hasText: '1 of 2' }).waitFor();
        await session.getByRole('heading', { name: /MY · AAPL/ }).waitFor();
        await session.getByRole('button', { name: 'Skip for now' }).click();
        await progress.filter({ hasText: '2 of 2' }).waitFor();
        await session.getByRole('heading', { name: /US · MSFT/ }).waitFor();
        await session.getByRole('button', { name: 'Continue to Evidence' }).click();
        await session.getByRole('button', { name: 'Continue to Decision' }).click();
        await session.getByText('Optional decision tracking').click();
        await session.getByLabel('Next review date').fill('2099-01-01');
        await session.getByRole('button', { name: 'Save and continue' }).click();
        await page.getByRole('button', { name: 'Start weekly review' }).waitFor();
        assert.match(await recap.innerText(), /1 saved.*1 skipped.*1 remaining due/s);
        assert.doesNotMatch(await recap.innerText(), /Finished early/);
        assert.equal(await page.getByTestId('watchlist-row').count(), 1);
        assert.deepEqual(weekly.requests.filter(isMutation).map(r => [r.method, r.path, r.body.market, r.body.mode]), [
            ['PATCH', '/api/research/watchlist/AAPL', 'US', 'review'], ['PATCH', '/api/research/watchlist/AAPL', 'US', 'review'], ['PATCH', '/api/research/watchlist/MSFT', 'US', 'review'],
        ]);
        assert.equal(weekly.requests.filter(isMutation)[2].body.decisionJournal.nextReviewAt, '2099-01-01');
        await page.getByRole('button', { name: 'Start weekly review' }).click();
        await progress.filter({ hasText: '1 of 1' }).waitFor();
        await session.getByRole('heading', { name: /MY · AAPL/ }).waitFor();
        await session.getByRole('button', { name: 'Skip for now' }).click();
        await page.getByRole('button', { name: 'Start weekly review' }).waitFor();
        assert.match(await recap.innerText(), /0 saved.*1 skipped.*1 remaining due/s);
        assert.doesNotMatch(await recap.innerText(), /Finished early/);
        assert.equal(await page.getByTestId('watchlist-row').count(), 1);
        assert.equal(weekly.requests.filter(isMutation).length, 3);
        await page.screenshot({ path: `${output}/weekly-session-due.png` });
    });
    releaseFailure();
    await weekly.context.close();
    for (const width of [768, 375]) {
        const responsive = await setup(width, 'light', true, { records: originalDueRecords });
        await check(`weekly session market filter and layout ${width}`, async () => {
            const page = responsive.page;
            await page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
            await page.getByTestId('watchlist-row').first().waitFor();
            await page.locator('label').filter({ hasText: /^Market/ }).locator('select').selectOption('MY');
            await page.waitForFunction(() => document.querySelectorAll('[data-testid="watchlist-row"]').length === 1);
            await page.getByRole('button', { name: /Due this week/ }).click();
            await page.getByRole('button', { name: 'Start weekly review' }).click();
            const session = page.getByRole('region', { name: 'Weekly review session' });
            await session.getByRole('heading', { name: /MY · AAPL/ }).waitFor();
            await session.getByRole('status').filter({ hasText: '1 of 1' }).waitFor();
            const comparison = session.getByTestId('v9-due-review');
            await comparison.getByRole('heading', { name: 'Then vs now' }).waitFor();
            assert.match(await comparison.innerText(), /MYR 12\.34/);
            const draft = session.locator('[data-review-step="thesis"] textarea:visible').first();
            await draft.waitFor(); await draft.fill(`MY draft ${width}`);
            assert.equal(await draft.inputValue(), `MY draft ${width}`);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            await page.screenshot({ path: `${output}/weekly-session-${width}.png`, fullPage: true });
            const next = session.getByRole('button', { name: 'Continue to Evidence' });
            const nextBox = await next.boundingBox();
            const navBox = await page.getByRole('navigation', { name: 'Mobile navigation' }).boundingBox();
            assert.ok(nextBox && navBox && nextBox.y + nextBox.height <= navBox.y, 'Editor action must stay above mobile navigation');
            await next.click();
            await session.getByRole('heading', { name: /Step 2 of 3/ }).waitFor();
            await session.getByRole('button', { name: 'Finish' }).click();
            const recap = page.getByRole('region', { name: 'Weekly review recap' });
            await recap.waitFor();
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            await recap.screenshot({ path: `${output}/weekly-recap-${width}.png` });
            assert.equal(await page.getByTestId('watchlist-row').count(), 1);
            assert.ok(!responsive.requests.some(isMutation));
        });
        await responsive.context.close();
    }
    const weeklyGuest = await setup(375, 'light');
    await check('guest cannot enter weekly session or write owner records', async () => {
        await weeklyGuest.page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
        await weeklyGuest.page.getByTestId('watchlist-row').first().waitFor();
        assert.equal(await weeklyGuest.page.getByRole('button', { name: 'Start weekly review' }).count(), 0);
        assert.equal(await weeklyGuest.page.getByRole('region', { name: 'Weekly review session' }).count(), 0);
        await weeklyGuest.page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=review`, { waitUntil: 'domcontentloaded' });
        await weeklyGuest.page.getByRole('link', { name: 'Unlock Signal' }).waitFor();
        assert.equal(await weeklyGuest.page.getByRole('button', { name: 'Use day after earnings' }).count(), 0);
        assert.equal(await weeklyGuest.page.getByLabel('Next review date').count(), 0);
        assert.ok(!weeklyGuest.requests.some(isMutation));
    });
    await weeklyGuest.context.close();
    const cadenceRecords = structuredClone(originalDueRecords);
    const cadence = await setup(1280, 'light', true, {
        records: cadenceRecords,
        calendar: (calendar, url) => {
            calendar.data.generatedAt = '2026-12-30T23:59:00.000Z';
            const symbol = url.searchParams.get('ticker');
            if (symbol === 'AAPL') calendar.data.events.push({
                id: 'AAPL-earnings-2026-12-31', symbol, market: 'US', type: 'earnings',
                title: 'Earnings announcement', detail: 'Fixture', source: 'Nasdaq earnings calendar',
                sourceDate: '2026-12-31', displayDate: '2026-12-31', timezone: 'UTC',
                freshness: 'scheduled', urgency: 'upcoming', targetHref: '/research?ticker=AAPL&market=US&tab=events',
                earningsTiming: 'time-not-supplied',
            });
            return calendar;
        },
        mutation: async (route, req) => {
            const body = req.postDataJSON();
            assert.equal(body.decisionJournal.nextReviewAt, '2027-01-01');
            const stored = prepareStoredResearchRecord(cadenceRecords[0], body, 'review');
            cadenceRecords[0] = { ...stored, revision: stored.revision + 1 };
            return route.fulfill({ json: { success: true, data: cadenceRecords[0] } });
        },
    });
    await check('earnings preset UTC year boundary, cancellation and missing coverage', async () => {
        const page = cadence.page;
        await page.clock.setFixedTime(new Date('2026-12-30T23:59:00Z'));
        await page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: /Due this week/ }).click();
        await page.getByRole('button', { name: 'Start weekly review' }).click();
        const session = page.getByRole('region', { name: 'Weekly review session' });
        const decision = async () => {
            await session.getByRole('button', { name: 'Continue to Evidence' }).click();
            await session.getByRole('button', { name: 'Continue to Decision' }).click();
            await session.getByText('Optional decision tracking').click();
        };
        await decision();
        await session.getByText('Estimated earnings: 2026-12-31 UTC').waitFor();
        await session.getByText('Review date: 2027-01-01 UTC').waitFor();
        await page.screenshot({ path: `${output}/weekly-earnings-preset-1280.png`, fullPage: true });
        await session.getByRole('button', { name: 'Use day after earnings' }).click();
        assert.equal(await session.getByLabel('Next review date').inputValue(), '2027-01-01');
        await session.getByRole('button', { name: 'Cancel', exact: true }).click();
        assert.ok(!cadence.requests.some(isMutation));
        assert.equal(cadenceRecords[0].decisionJournal.nextReviewAt, originalDueRecords[0].decisionJournal.nextReviewAt);
        await session.getByTestId('submit-research-review').click();
        await decision();
        assert.notEqual(await session.getByLabel('Next review date').inputValue(), '2027-01-01');
        await session.getByRole('button', { name: 'Use day after earnings' }).click();
        await session.getByRole('button', { name: 'Save and continue' }).click();
        await session.getByRole('heading', { name: /MY · AAPL/ }).waitFor();
        await decision();
        await session.getByText('Calendar earnings dates are unavailable for MY listings.').waitFor();
        assert.equal(await session.getByRole('button', { name: 'Use day after earnings' }).count(), 0);
        await session.getByRole('button', { name: 'Skip for now' }).click();
        await session.getByRole('heading', { name: /US · MSFT/ }).waitFor();
        await decision();
        await session.getByText('No earnings date in Calendar for the next 30 days.').waitFor();
        assert.equal(await session.getByRole('button', { name: 'Use day after earnings' }).count(), 0);
        await session.getByRole('button', { name: 'Finish' }).click();
        const cadenceRecap = page.getByRole('region', { name: 'Weekly review recap' });
        await cadenceRecap.waitFor();
        assert.match(await cadenceRecap.innerText(), /1 saved.*1 skipped.*3 remaining due/s);
        assert.match(await cadenceRecap.innerText(), /Finished early/);
        assert.equal(cadence.requests.filter(isMutation).length, 1);
        assert.ok(cadence.requests.filter(r => r.path === '/api/research/calendar').every(r => new URLSearchParams(r.query).get('market') === 'US'));
    });
    await cadence.context.close();
    let releaseWatchlist;
    const watchlistGate = new Promise(resolve => { releaseWatchlist = resolve; });
    const delayedFilter = await setup(375, 'light', true, { records: originalDueRecords, watchlistGate });
    await check('market filter survives delayed owner watchlist read', async () => {
        const page = delayedFilter.page;
        const pendingRead = page.waitForRequest(req => req.method() === 'GET' && new URL(req.url()).pathname === '/api/research/watchlist');
        await page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
        await pendingRead;
        await page.getByText('Loading your watchlist…').waitFor();
        const market = page.locator('label').filter({ hasText: /^Market/ }).locator('select');
        await market.selectOption('MY');
        assert.equal(await market.inputValue(), 'MY');
        assert.equal(await page.getByTestId('watchlist-row').count(), 0);
        await page.screenshot({ path: `${output}/weekly-pending-filter-375.png` });
        releaseWatchlist();
        await page.getByTestId('watchlist-row').first().waitFor();
        assert.equal(await market.inputValue(), 'MY');
        assert.equal(await page.getByTestId('watchlist-row').count(), 1);
        assert.equal(await page.getByTestId('watchlist-row').first().getAttribute('data-market'), 'MY');
        await page.getByRole('button', { name: /Due this week/ }).click();
        await page.getByRole('button', { name: 'Start weekly review' }).click();
        await page.getByRole('region', { name: 'Weekly review session' }).getByRole('heading', { name: /MY · AAPL/ }).waitFor();
        assert.ok(!delayedFilter.requests.some(isMutation));
    });
    releaseWatchlist();
    await delayedFilter.context.close();
    const staleBase = createResearchRecord({ symbol: 'STALE', market: 'US', companyName: 'Stale fixture' });
    const upcomingBase = createResearchRecord({ symbol: 'SOON', market: 'MY', companyName: 'Upcoming fixture' });
    const datedRecords = [
        { ...staleBase, lastReviewedAt: '2026-01-01', monitoringRules: { ...staleBase.monitoringRules, reviewAgeDays: 30 }, decisionJournal: { ...staleBase.decisionJournal, decision: 'Watch', nextReviewAt: '2099-01-01' } },
        { ...upcomingBase, decisionJournal: { ...upcomingBase.decisionJournal, nextReviewAt: '2026-12-04' } },
    ];
    const dated = await setup(1280, 'light', true, { records: datedRecords, mutation: async (route, req, url) => {
        assert.equal(req.method(), 'PATCH'); assert.equal(url.pathname, '/api/research/watchlist/STALE');
        const { mode, ...saved } = req.postDataJSON(); assert.equal(mode, 'review');
        assert.equal(saved.decisionJournal.nextReviewAt, '2099-01-01');
        const stored = prepareStoredResearchRecord(datedRecords[0], saved, 'review');
        datedRecords[0] = { ...stored, revision: stored.revision + 1 };
        return route.fulfill({ json: { success: true, data: datedRecords[0] } });
    } });
    await check('stale review preserves future appointment and upcoming review opens comparison', async () => {
        const page = dated.page;
        await page.clock.setFixedTime(new Date('2026-12-02T12:00:00Z'));
        await page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: /Due this week/ }).click();
        await page.getByRole('button', { name: 'Start weekly review' }).click();
        const session = page.getByRole('region', { name: 'Weekly review session' });
        await session.getByRole('heading', { name: /US · STALE/ }).waitFor();
        await session.getByText(/Review age deadline/).waitFor();
        await session.getByRole('button', { name: 'Continue to Evidence' }).click();
        await session.getByRole('button', { name: 'Continue to Decision' }).click();
        await session.getByRole('button', { name: 'Save and continue' }).click();
        await session.getByRole('heading', { name: /MY · SOON/ }).waitFor();
        await session.getByText(/Scheduled review · 2026-12-04/).waitFor();
        await session.getByRole('heading', { name: 'Then vs now' }).waitFor();
        await session.getByRole('button', { name: 'Finish' }).click();
        assert.equal(dated.requests.filter(isMutation).length, 1);
        assert.equal(await page.getByTestId('watchlist-row').count(), 1);
    });
    await dated.context.close();
    let snapshotReads = 0;
    const unavailable = await setup(1280, 'light', true, { records: originalDueRecords, snapshot: (symbol, market) => {
        snapshotReads += 1;
        return snapshotFor(symbol, snapshotReads === 1 || snapshotReads === 3 ? (market === 'US' ? 'MY' : 'US') : market);
    } });
    await check('weekly research identity mismatch, retry and review without data', async () => {
        const page = unavailable.page;
        await page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: /Due this week/ }).click();
        await page.getByRole('button', { name: 'Start weekly review' }).click();
        const session = page.getByRole('region', { name: 'Weekly review session' });
        await session.getByRole('alert').filter({ hasText: 'Could not load current research for US · AAPL' }).waitFor();
        assert.equal(await session.locator('[data-review-step="thesis"] textarea:visible').count(), 0);
        assert.match(await session.getByTestId('v9-due-review').innerText(), /Unavailable/);
        await session.getByRole('button', { name: 'Retry research data' }).click();
        await session.locator('[data-review-step="thesis"] textarea:visible').first().waitFor();
        assert.match(await session.getByTestId('v9-due-review').innerText(), /USD/);
        await session.getByRole('button', { name: 'Skip for now' }).click();
        await session.getByRole('alert').filter({ hasText: 'Could not load current research for MY · AAPL' }).waitFor();
        await session.getByRole('button', { name: 'Review without current data' }).click();
        await session.locator('[data-review-step="thesis"] textarea:visible').first().waitFor();
        assert.match(await session.getByTestId('v9-due-review').innerText(), /Unavailable/);
        await session.getByRole('button', { name: 'Finish' }).click();
        assert.equal(await page.getByTestId('watchlist-row').count(), 3);
        assert.ok(!unavailable.requests.some(isMutation));
    });
    await unavailable.context.close();
}
try {
    if (process.argv.includes('--review-anchor-only') || process.argv.length === 2) {
        await check('saved review chart anchors', () => checkReviewChartAnchor({
            setup, base, records, points, snapshotFor, prepareStoredResearchRecord, isMutation,
        }));
    }
    if (process.argv.includes('--closing-decline-only')) {
        for (const width of [1280, 768, 375]) await checkClosingDecline(width);
    } else if (!process.argv.includes('--review-anchor-only')) {
    if (!process.argv.includes('--weekly-only')) {
        for (const width of [1280, 768, 375]) await checkClosingDecline(width);
    }
    await checkWeeklySession();
    if (!process.argv.includes('--weekly-only')) {
    for (const width of [1280,768,375]) for (const theme of ['light','dark']) {
        const { context, page, requests } = await setup(width, theme);
        await check(`guest market/watchlist ${width} ${theme}`, async () => {
            await page.goto(`${base}/v9?market=US`, { waitUntil: 'domcontentloaded' });
            await page.getByRole('region', { name: 'Market assessment' }).waitFor();
            assert.equal(requests.filter(r => r.path.startsWith('/api/research/symbol/')).length, 0);
            await page.screenshot({ path: `${output}/home-${width}-${theme}.png` });
            await page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
            await page.waitForURL(url => url.searchParams.get('tab') === 'watchlist');
            const rows = page.getByTestId('watchlist-row'); await rows.first().waitFor(); assert.equal(await rows.count(), 8);
            assert.equal(requests.filter(r => r.path.startsWith('/api/research/symbol/')).length, 0);
            await page.getByLabel('Sort watchlist').selectOption('symbol');
            assert.deepEqual(await rows.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-symbol'))), ['1155','5347','AAPL','MSFT','NET','NVDA','VOO','ZZZ']);
            await page.locator('select').filter({ has: page.getByRole('option', { name: 'All', exact: true }) }).selectOption('MY'); assert.equal(await rows.count(), 2);
            assert.equal(await page.getByRole('link', { name: /Start review/ }).count(), 0);
            assert.equal(await page.getByRole('button', { name: /Due this week/ }).count(), 0);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
            await page.screenshot({ path: `${output}/watchlist-${width}-${theme}.png` });
        });
        await check(`research detail ${width} ${theme}`, async () => {
            await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=sources`, { waitUntil: 'domcontentloaded' });
            const panel = page.getByRole('region', { name: 'Sources & coverage' }); await panel.getByText('Quote observed').waitFor();
            await panel.getByText('Provider response retrieved').waitFor(); await panel.getByText('Synthetic QA fixture').waitFor();
            assert.equal(requests.filter(r => r.path.startsWith('/api/research/benchmark/')).length, 0);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
            await page.screenshot({ path: `${output}/sources-${width}-${theme}.png` });
            await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=technicals`, { waitUntil: 'domcontentloaded' });
            const chart = page.getByTestId('research-technicals'); await chart.getByRole('button', { name: /RSI/i }).first().waitFor();
            await chart.scrollIntoViewIfNeeded();
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
            await page.screenshot({ path: `${output}/technicals-${width}-${theme}.png` });
            await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=financials`, { waitUntil: 'domcontentloaded' });
            const financial = page.getByRole('region', { name: 'Financials & valuation' });
            await financial.getByText(/2025/).first().waitFor(); await financial.scrollIntoViewIfNeeded();
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
            if (width === 375) {
                const metric = financial.getByText('Annual revenue', { exact: true }).locator('..');
                const geometry = await metric.evaluate(row => {
                    const label = row.querySelector('dt').getBoundingClientRect();
                    const amount = row.querySelector('dd').getBoundingClientRect();
                    return { row: row.getBoundingClientRect().width, label: label.width, amount: amount.width,
                        labelBottom: label.bottom, amountTop: amount.top };
                });
                assert.ok(geometry.amount >= geometry.row * .7 && geometry.amountTop >= geometry.labelBottom - 1,
                    `Phone financial amount should stack beneath its label: ${JSON.stringify(geometry)}`);
            }
            await page.screenshot({ path: `${output}/financials-${width}-${theme}.png` });
            await financial.getByRole('link', { name: 'Valuation', exact: true }).click();
            await page.waitForURL(url => url.searchParams.get('tab') === 'valuation');
            await financial.getByText(/22/).first().waitFor();
            await page.screenshot({ path: `${output}/valuation-${width}-${theme}.png` });
        });
        await context.close();
    }
    const guest = await setup(1280, 'light');
    await check('lookup US, MY and direct ticker', async () => {
        await guest.page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
        const lookup = guest.page.getByRole('region', { name: 'Search stocks' });
        const input = lookup.getByLabel('Company or ticker');
        const submit = lookup.getByRole('button', { name: 'Search stocks', exact: true });
        assert.equal(await submit.innerText(), 'Search');
        await input.fill('Microsoft'); await submit.click();
        await lookup.getByRole('button', { name: /Fixture MSFT/ }).click();
        await guest.page.waitForURL(url => url.searchParams.get('ticker') === 'MSFT' && url.searchParams.get('market') === 'US');
        await guest.page.setViewportSize({ width: 435, height: 900 });
        await submit.locator('svg').waitFor();
        await lookup.getByLabel('Lookup market').selectOption('MY'); await input.fill('Tenaga');
        for (const width of [435, 375, 320]) {
            await guest.page.setViewportSize({ width, height: 900 });
            const [field, market, button] = await lookup.locator('input, select, button[type="submit"]').evaluateAll(
                nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
            assert.ok(field.left >= 0 && field.right < market.left && market.right < button.left && button.right <= width);
            assert.ok(Math.abs(field.top - button.top) <= 1 && Math.abs(market.top - button.top) <= 1);
            assert.ok(button.width >= 44 && button.height >= 44);
        }
        await submit.click();
        await lookup.getByRole('button', { name: /Fixture 5347/ }).click();
        await guest.page.waitForURL(url => url.searchParams.get('ticker') === '5347' && url.searchParams.get('market') === 'MY');
        await input.fill('Tenaga'); await input.press('Enter');
        await lookup.getByRole('button', { name: /Fixture 5347/ }).waitFor();
        await guest.page.setViewportSize({ width: 1280, height: 900 });
        await input.fill('NEWX'); await lookup.getByRole('button', { name: /Read ticker directly/ }).click();
        await guest.page.waitForURL(url => url.searchParams.get('ticker') === 'NEWX');
    });
    await check('guest saved and new ticker drafts survive switching and reload', async () => {
        await guest.page.goto(`${base}/v9?view=research&ticker=AAPL&market=US`, { waitUntil: 'domcontentloaded' });
        const note = guest.page.getByLabel('Research note'); await note.waitFor(); await note.fill('AAPL fixture unsaved draft');
        await chooseResearchSection(guest.page, 'Financials & valuation');
        await note.waitFor({ state: 'detached' });
        await guest.page.goBack();
        await note.waitFor(); assert.equal(await note.inputValue(), 'AAPL fixture unsaved draft');
        await guest.page.locator('aside').getByRole('button', { name: /MSFT.*US/ }).click();
        await guest.page.waitForURL(url => url.searchParams.get('ticker') === 'MSFT');
        await guest.page.locator('aside').getByRole('button', { name: /AAPL.*US/ }).click();
        await note.waitFor(); assert.equal(await note.inputValue(), 'AAPL fixture unsaved draft');
        const lookup = guest.page.getByRole('region', { name: 'Search stocks' });
        await lookup.getByLabel('Company or ticker').fill('NEWX'); await lookup.getByRole('button', { name: /Read ticker directly/ }).click();
        await guest.page.waitForURL(url => url.searchParams.get('ticker') === 'NEWX');
        await note.waitFor(); await note.fill('NEWX fixture unsaved draft');
        await guest.page.waitForFunction(() => Object.keys(localStorage).some(key => key.includes('.draft.') && localStorage.getItem(key)?.includes('NEWX fixture unsaved draft')));
        await guest.page.reload();
        const recovery = guest.page.getByRole('region', { name: 'Recover unsaved guest notes' });
        await recovery.getByRole('button', { name: 'Restore NEWX draft' }).click();
        await note.waitFor(); await guest.page.waitForFunction(() => document.querySelector('textarea[aria-label="Research note"]')?.value === 'NEWX fixture unsaved draft');
        await recovery.getByRole('button', { name: 'Restore AAPL draft' }).click();
        await guest.page.waitForURL(url => url.searchParams.get('ticker') === 'AAPL');
        await guest.page.waitForFunction(() => document.querySelector('textarea[aria-label="Research note"]')?.value === 'AAPL fixture unsaved draft');
        assert.ok(!guest.requests.some(isMutation));
    });
    await check('guest can keep a draft after another tab saves the ticker or note', async () => {
        const url = `${base}/v9?view=research&ticker=RACE&market=US`;
        const first = guest.page;
        const second = await guest.context.newPage();
        second.setDefaultTimeout(12000);
        try {
            await Promise.all([first.goto(url), second.goto(url)]);
            const firstEditor = first.getByRole('region', { name: 'Thesis and note' });
            const secondEditor = second.getByRole('region', { name: 'Thesis and note' });
            const draftText = 'First tab thesis draft';
            const competingText = 'Second tab saved thesis';
            const note = firstEditor.getByRole('textbox');
            const keep = firstEditor.getByRole('button', { name: 'Keep my draft' });
            const update = firstEditor.getByRole('button', { name: 'Update note' });
            await note.fill(draftText);
            await first.waitForFunction(text => Object.keys(localStorage).some(key => key.includes('.draft.') && localStorage.getItem(key)?.includes(text)), draftText);
            await secondEditor.getByRole('button', { name: 'Save to watchlist' }).click();
            await update.click();
            await firstEditor.getByText('No note saved.', { exact: true }).waitFor();
            assert.equal(await note.inputValue(), draftText);
            assert.equal(await secondEditor.getByRole('textbox').inputValue(), '');
            await keep.click();
            await keep.waitFor({ state: 'hidden' });
            assert.equal(await note.inputValue(), draftText);
            assert.equal(await secondEditor.getByRole('textbox').inputValue(), '');

            await secondEditor.getByRole('textbox').fill(competingText);
            await secondEditor.getByRole('button', { name: 'Update note' }).click();
            await secondEditor.getByText('Saved locally in this browser.', { exact: true }).waitFor();
            await update.click();
            await firstEditor.getByText(competingText, { exact: true }).waitFor();
            assert.equal(await note.inputValue(), draftText);
            assert.equal(await secondEditor.getByRole('textbox').inputValue(), competingText);
            await keep.click();
            await first.waitForFunction(({ text, expectedNote }) => Object.keys(localStorage).some(key => {
                if (!key.includes('.draft.')) return false;
                const backup = JSON.parse(localStorage.getItem(key));
                return backup.symbol === 'RACE' && backup.text === text && backup.expectedNote === expectedNote && !backup.expectedUnsaved;
            }), { text: draftText, expectedNote: competingText });
            assert.equal(await secondEditor.getByRole('textbox').inputValue(), competingText);
            await update.click();
            await firstEditor.getByText('Saved locally in this browser.', { exact: true }).waitFor();
            await second.waitForFunction(text => document.querySelector('textarea[aria-label="Research note"]')?.value === text, draftText);
            assert.ok(!guest.requests.some(isMutation));
        } finally { await second.close(); }
    });
    await check('chart loads VOO and KLCI only on demand', async () => {
        for (const [ticker, market, benchmark, label] of [['AAPL','US','VOO','S&P 500'],['5347','MY','KLCI','FBM KLCI']]) {
            await guest.page.goto(`${base}/v9?view=research&ticker=${ticker}&market=${market}&tab=technicals`, { waitUntil: 'domcontentloaded' });
            const panel = guest.page.getByTestId('research-technicals'); await panel.waitFor();
            const before = guest.requests.filter(r => r.path === `/api/research/chart/${benchmark}`).length;
            const compare = panel.getByRole('button', { name: new RegExp(`relative strength vs ${label}`, 'i') }).first(); await compare.waitFor();
            const indicator = panel.getByRole('button', { name: /RSI/i }).first(); await indicator.click();
            assert.equal(guest.requests.filter(r => r.path === `/api/research/chart/${benchmark}`).length, before);
            await Promise.all([guest.page.waitForResponse(r => new URL(r.url()).pathname === `/api/research/chart/${benchmark}`), compare.click()]);
            assert.ok(guest.requests.some(r => r.path === `/api/research/chart/${benchmark}` && r.query.includes(`market=${market}`)));
        }
    });
    await check('Financials and valuation navigation stays in V9', async () => {
        await guest.page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=financials`, { waitUntil: 'domcontentloaded' });
        const panel = guest.page.getByRole('region', { name: 'Financials & valuation' }); await panel.waitFor();
        await panel.getByText(/2025/).first().waitFor(); assert.match(await panel.innerText(), /250/); assert.match(await panel.innerText(), /40%/);
        await panel.getByRole('link', { name: 'Valuation', exact: true }).click();
        await guest.page.waitForURL(url => url.searchParams.get('tab') === 'valuation');
        assert.equal(new URL(guest.page.url()).pathname, '/v9');
    });
    await check('missing quote observation stays unavailable', async () => {
        await guest.page.goto(`${base}/v9?view=research&ticker=MSFT&market=US&tab=sources`, { waitUntil: 'domcontentloaded' });
        const panel = guest.page.getByRole('region', { name: 'Sources & coverage' });
        await panel.getByText('Quote observed').waitFor();
        assert.equal(await panel.getByText('Quote observed', { exact: true }).locator('..').locator('dd').innerText(), 'Unavailable');
        assert.match(await panel.innerText(), /Provider response retrieved/);
    });
    await guest.context.close();
    const owner = await setup(1280, 'dark', true);
    await check('owner due link targets the matching V9 review', async () => {
        await owner.page.goto(`${base}/v9?view=research&tab=watchlist&market=US`, { waitUntil: 'domcontentloaded' });
        const link = owner.page.getByRole('link', { name: /Start review for AAPL/ }); await link.waitFor();
        const href = new URL(await link.getAttribute('href'), base); assert.equal(href.pathname, '/v9');
        assert.equal(href.searchParams.get('ticker'), 'AAPL'); assert.equal(href.searchParams.get('market'), 'US'); assert.equal(href.searchParams.get('tab'), 'review');
        await owner.page.getByRole('button', { name: /Due this week/ }).click();
        await owner.page.waitForFunction(() => document.querySelectorAll('[data-testid="watchlist-row"]').length === 1);
        assert.equal(await owner.page.getByTestId('watchlist-row').count(), 1);
        assert.ok(await owner.page.getByTestId('watchlist-row').filter({ has: owner.page.getByRole('link', { name: /Start review for AAPL/ }) }).count());
        assert.ok(!owner.requests.some(isMutation));
    });
    await owner.context.close();
    const delayed = await setup(1280, 'dark', true);
    let releaseBenchmark;
    const benchmarkGate = new Promise(resolve => { releaseBenchmark = resolve; });
    let requestedBenchmark;
    const benchmarkRequested = new Promise(resolve => { requestedBenchmark = resolve; });
    await delayed.context.route('**/api/research/benchmark/**', async route => {
        requestedBenchmark();
        await benchmarkGate;
        await route.fulfill({ json: { success: true, data: researchSnapshotFixture.data.benchmark } });
    });
    try {
        await check('owner review editor stays available during delayed benchmark', async () => {
            await delayed.page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=review`, { waitUntil: 'domcontentloaded' });
            await Promise.race([benchmarkRequested, new Promise((_, reject) => setTimeout(() => reject(new Error('Benchmark request not observed')), 12000))]);
            await delayed.page.getByRole('navigation', { name: 'Review steps' }).waitFor();
            assert.ok(await delayed.page.locator('[data-review-step="thesis"] textarea:visible').first().isEnabled());
        });
    } finally { releaseBenchmark(); await delayed.context.close(); }
    }
    }
} finally { await browser.close(); await writeFile(`${output}/${process.argv.includes('--review-anchor-only') ? 'review-anchor-report.json' : process.argv.includes('--closing-decline-only') ? 'closing-decline-report.json' : process.argv.includes('--weekly-only') ? 'weekly-report.json' : 'report.json'}`, JSON.stringify(report,null,2)); }
if (report.failures.length || report.errors.length) process.exitCode = 1;
