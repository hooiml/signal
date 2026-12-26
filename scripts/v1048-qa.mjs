import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { isolatedSnapshot } from './harness/research-improvements-regression.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const { load } = isolatedSnapshot();
const { createResearchRecord } = load('src/lib/research/records.ts');
const { createPortfolioImportSnapshot } = load('src/lib/portfolio/holdings.ts');
const { parseWatchlist } = load('src/components/shared/research-connected-data.ts');
const listing = { symbol: 'AAPL', market: 'US' };
const factors = ['interest-rates', 'usd-myr-fx', 'oil-energy-prices', 'semiconductor-cycle', 'ai-data-center-capex', 'consumer-demand'];
const record = createResearchRecord({ ...listing, companyName: 'Fixture Apple' });
const data = [{ ...record, factorAssumptions: {
    version: 1, migrationState: 'current',
    assumptions: factors.map((factor, i) => ({ factor, direction: 'benefits-when-rises', materiality: i ? 'high' : 'low',
        evidenceNote: 'Fixture reason', evidenceDate: '2026-09-01', evidenceId: null })),
} }];
const watchlist = { success: true, data, archivedSymbols: [] };
assert.equal(parseWatchlist(watchlist)[0].factorAssumptions.assumptions.length, factors.length);
const snapshot = createPortfolioImportSnapshot({ holdings: [
    { ...listing, accountLabel: 'Fixture core', currency: 'USD', quantity: 4, averageCost: 90 },
], cashBalances: [] }, 'Fixture');
const output = '.tmp/v1048';
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], batches = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(({ snapshot, colorScheme }) => {
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(snapshot));
            localStorage.setItem('signal-v8-theme-v1', colorScheme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, { snapshot, colorScheme });
        const platform = v9PlatformReadFixture(origin, { ownerWatchlist: () => Response.json(watchlist) });
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true,
                data: { generatedAt: new Date().toISOString(), rangeDays: 30, timezone: 'UTC', events: [], macroEvents: [], warnings: [] } } });
            if (url.pathname !== '/api/research/quotes') return platform(route);
            batches.push(request.postDataJSON());
            const fetchedAt = new Date().toISOString();
            const item = batches.length === 2 ? { ...listing, success: false, error: 'Fixture source failure' }
                : { success: true, data: { ...listing, fetchedAt, providerSymbol: 'AAPL',
                    quote: { name: 'Apple', currency: 'USD', price: 200, observedAt: fetchedAt, dailyChangePercent: 1 } } };
            return route.fulfill({ json: { success: true, data: { fetchedAt, items: [item] } } });
        });
        const capture = async name => {
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            await page.screenshot({ path: `${output}/${width}-${colorScheme}-${name}.png` });
        };
        await page.goto(origin + '/v10?view=portfolio&market=US&tab=factors&holdingsFilter=unpriced', { waitUntil: 'domcontentloaded' });
        const source = page.getByRole('region', { name: 'Watchlist quote source' });
        const checked = source.getByText(/Watchlist quotes checked/);
        await checked.waitFor();
        const nav = page.getByRole('navigation', { name: 'Portfolio views', exact: true });
        const high = page.getByRole('button', { name: 'High materiality', exact: true });
        await high.press('Space');
        await page.locator('button[aria-pressed=true]').filter({ hasText: 'High materiality' }).waitFor();
        await nav.getByRole('link', { name: 'Holdings' }).click();
        await page.getByRole('heading', { name: /Unpriced holdings/ }).waitFor();
        await nav.getByRole('link', { name: /Factor/ }).click();
        await high.waitFor();
        assert.equal(await high.getAttribute('aria-pressed'), 'true');
        const matrix = page.getByRole('region', { name: /Scroll factor matrix/ });
        const stock = matrix.getByRole('button', { name: 'AAPL', exact: true });
        await stock.press('End');
        const cells = matrix.locator('td button');
        assert.equal(await cells.count(), factors.length - 1);
        assert.ok(await cells.last().evaluate(el => document.activeElement === el));
        if (width < 600) {
            await page.waitForFunction(() => document.activeElement.closest('[role=region]')?.scrollLeft > 0);
            assert.ok(await stock.evaluate(el => el.getBoundingClientRect().left >= el.closest('[role=region]').getBoundingClientRect().left - 1));
        }
        await capture('matrix');
        await cells.last().press('ArrowLeft');
        assert.ok(await cells.nth(-2).evaluate(el => document.activeElement === el));
        await cells.nth(-2).press('Home');
        assert.ok(await stock.evaluate(el => document.activeElement === el));
        await stock.press('Enter');
        await page.getByRole('region', { name: 'Security price and key metrics' }).waitFor();
        await page.getByRole('button', { name: 'Settings', exact: true }).click();
        await page.getByRole('switch', { name: 'Compact research overview' }).press('Space');
        await page.getByRole('button', { name: 'Close settings' }).click();
        const compact = page.locator('[data-compact=true]').filter({ has: page.getByRole('heading', { name: /Fixture Apple/ }) });
        await compact.waitFor();
        assert.equal(await compact.evaluate(el => getComputedStyle(el).rowGap), '8px');
        await page.evaluate(() => window.scrollTo(0, 0));
        await capture('compact');
        await page.goBack();
        await high.waitFor();
        assert.equal(await high.getAttribute('aria-pressed'), 'true');
        await checked.waitFor();
        assert.equal(batches.length, 1);
        const refresh = source.getByRole('button', { name: 'Refresh watchlist quotes' });
        await refresh.press('Enter');
        await source.locator('summary').press('Enter');
        await source.getByText('US AAPL · Quote source unavailable').waitFor();
        await capture('gap');
        await refresh.click();
        await checked.waitFor();
        await source.locator('summary').waitFor({ state: 'detached' });
        assert.deepEqual(batches, [[listing], [listing], [listing]]);
        assert.deepEqual(errors, []);
        await page.close();
        console.log(`PASS V10.48 ${width} ${colorScheme} · one initial quote read and two refreshes`);
    }
} finally {
    await browser.close();
}
