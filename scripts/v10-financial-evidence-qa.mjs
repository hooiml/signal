import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { annualHistoryFixture } from './qa/v9-pr21-annual-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v10-financial-evidence';
await mkdir(out, { recursive: true });

function equity(symbol, market) {
    const response = structuredClone(researchSnapshotFixture);
    const { data } = response;
    const { annual, history } = annualHistoryFixture(symbol, market);
    if (market === 'US') {
        annual.source = 'SEC EDGAR';
        for (const row of history) {
            row.source = annual.source;
            const start = (Number(row.reportingPeriod.slice(0, 4)) - 1) + '-10-01';
            if (row.annualNetIncome != null) row.netIncomePeriodStart = start;
            row.cashFlowInputs = { operatingStart: start, capitalStart: start,
                operatingCashFlow: row.freeCashFlow + 250, capitalExpenditure: 250 };
        }
    }
    Object.assign(data, { symbol, market, providerSymbol: market === 'MY' ? '1155.KL' : symbol,
        fetchedAt: new Date().toISOString() });
    Object.assign(data.quote, { name: 'Fixture ' + symbol, currency: annual.currency, instrumentType: 'EQUITY',
        classification: { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: 'Technology',
            industry: 'Hardware', retrievedAt: data.fetchedAt } });
    Object.assign(data.fundamentals, annual, { history });
    return response;
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: 'block',
            colorScheme: theme, hasTouch: width === 375 });
        page.setDefaultTimeout(8000);
        const fixture = v9PlatformReadFixture(base);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url());
        });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const searches = [];
        let refreshedAt;
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/discovery' && new URL(page.url()).searchParams.get('discover') === 'malaysia') {
                errors.push('Unexpected US scan on ' + page.url());
            }
            if (target.pathname === '/api/research/search') {
                searches.push([target.searchParams.get('market'), target.searchParams.get('q')]);
                return route.fulfill({ json: { success: true, data: [{ market: 'MY', symbol: '1234.KL',
                    name: 'Synthetic listing', exchange: 'KLS', instrumentType: 'EQUITY', sector: null, industry: null }] } });
            }
            if (target.pathname.startsWith('/api/research/symbol/')) {
                const ticker = target.pathname.split('/').at(-1);
                const market = target.searchParams.get('market');
                if (ticker !== (market === 'MY' ? '1155' : 'AAPL')) errors.push(target.href);
                const response = equity(ticker, market);
                if (refreshedAt && market === 'US') {
                    response.data.fetchedAt = refreshedAt;
                    response.data.quote.classification.retrievedAt = refreshedAt;
                    response.data.quote.name = 'Refreshed AAPL';
                }
                return route.fulfill({ json: response });
            }
            if (new URL(page.url()).searchParams.get('market') === 'MY'
                && (target.pathname.startsWith('/api/research/filings/')
                    || (target.pathname === '/api/research/calendar' && request.method() === 'POST'))) {
                errors.push(target.href);
                return route.abort();
            }
            return fixture(route);
        });
        try {
            for (const [market, ticker] of [['US', 'AAPL'], ['MY', '1155']]) {
                await page.goto(base + '/v10?view=research&tab=financials&market=' + market + '&ticker=' + ticker,
                    { waitUntil: 'domcontentloaded' });
                const evidence = page.locator('#v10-financial-evidence');
                await evidence.waitFor();
                const profit = page.locator('section[aria-labelledby="v9-profit-title"]');
                await profit.getByText(/Both columns use the same/).waitFor();
                const my = market === 'MY';
                assert.match(await profit.innerText(), my ? /MYR scale across 3/ : /USD scale across 2/);
                const tracks = profit.locator('table[aria-labelledby="v9-profit-title"] td > span[aria-hidden="true"]');
                assert.equal(await tracks.count(), my ? 6 : 4);
                const sales = page.getByRole('table', { name: 'Revenue and margins' });
                await sales.waitFor();
                assert.ok(await sales.locator('tbody tr').count() >= 2);
                if (my) assert.match(await sales.innerText(), /4\.25/);
                await sales.locator('..').screenshot({ path: out + '/' + [width, theme, market, 'revenue'].join('-') + '.png' });
                if (!my) assert.ok(await tracks.first().locator('span').evaluate(bar => parseFloat(bar.style.left) < 50));
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
                await profit.screenshot({ path: out + '/' + [width, theme, market].join('-') + '.png' });
                if (my) {
                    assert.match(await evidence.innerText(), /1155\.KL[\s\S]*2025-06-30/);
                    await evidence.getByRole('link', { name: /Open Filings for the Bursa link/ }).press('Enter');
                    await page.locator('a[href^="https://www.bursamalaysia.com/"]').first().waitFor();
                    const query = new URL(page.url()).searchParams;
                    assert.equal(query.get('market'), 'MY');
                    assert.equal(query.get('ticker'), ticker);
                } else {
                    await evidence.getByRole('link', { name: 'Issuer filings' }).waitFor();
                    if (width === 1280) {
                        // Stay on Financials past the ten-minute clock skew allowance.
                        refreshedAt = new Date(Date.now() + 15 * 60_000).toISOString();
                        await page.clock.setFixedTime(new Date(refreshedAt));
                        await page.locator('summary').filter({ hasText: /^Details$/ }).click();
                        await page.getByRole('button', { name: 'Refresh snapshot' }).click();
                        await page.getByRole('heading', { name: 'Refreshed AAPL' }).waitFor();
                        assert.equal(await tracks.count(), 4);
                        assert.ok(await sales.locator('tbody tr').count() >= 2);
                    }
                }
            }
            const explore = page.getByRole('link', { name: /Explore Malaysia/ });
            const verifyLink = async link => {
                await link.scrollIntoViewIfNeeded();
                const rect = await link.boundingBox();
                assert.ok(rect && rect.width > 60 && rect.height >= 16, 'Discover link clipped: ' + await link.innerText());
                await link.click();
            };
            for (const list of ['trending', 'early']) {
                await page.goto(base + '/v10?view=discover&market=US&discover=' + list, { waitUntil: 'networkidle' });
                await verifyLink(explore);
                await page.waitForURL(url => url.searchParams.get('discover') === 'malaysia' && url.searchParams.get('market') === 'MY');
                const back = page.getByRole('link', { name: list === 'early' ? /US early trends/i : /US trending stocks/i });
                await verifyLink(back);
                await page.waitForURL(url => url.searchParams.get('discover') === list && url.searchParams.get('market') === 'US');
            }
            await verifyLink(explore);
            await page.waitForURL(url => url.searchParams.get('discover') === 'malaysia');
            const listings = page.getByRole('region', { name: 'Malaysian listings' });
            const query = listings.getByRole('searchbox');
            await query.fill('Maybank');
            await listings.getByRole('link', { name: /1155/ }).waitFor();
            await listings.getByRole('link', { name: /5347/ }).waitFor({ state: 'detached' });
            assert.deepEqual(searches, []);
            await query.fill('Synthetic');
            await query.press('Enter');
            const result = listings.getByRole('link', { name: /Synthetic listing/ });
            await result.waitFor();
            const href = new URL(await result.getAttribute('href'), base);
            assert.equal(href.searchParams.get('ticker'), '1234.KL');
            assert.equal(href.searchParams.get('market'), 'MY');
            assert.deepEqual(searches, [['MY', 'Synthetic']]);
            await query.fill('1155');
            await listings.locator('summary').click();
            await listings.screenshot({ path: out + '/' + [width, theme, 'malaysia'].join('-') + '.png' });
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            await listings.getByRole('link', { name: /1155/ }).click();
            await page.waitForURL(url => url.searchParams.get('view') === 'research'
                && url.searchParams.get('market') === 'MY' && url.searchParams.get('ticker') === '1155');
            await page.locator('#research-price-chart').waitFor();
            assert.deepEqual(errors, []);
            console.log('PASS', width, theme, 'US and MY financial evidence, bars, sources and filing handoff');
        } catch (error) {
            console.error(page.url(), errors, (await page.locator('body').innerText()).slice(-1150));
            await page.screenshot({ path: out + '/failure.png', fullPage: true });
            throw error;
        } finally { await page.close(); }
    }
} finally { await browser.close(); }
