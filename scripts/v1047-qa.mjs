import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { personalFixture } from './harness/v1047-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(origin);
assert.ok(url.origin === origin && url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname));
const output = '.tmp/v1047';
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
    for (const width of [1280, 768, 375]) for (const colorScheme of ['light', 'dark']) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme,
            hasTouch: width === 375, reducedMotion: 'reduce', serviceWorkers: 'block' });
        try {
            const page = await context.newPage();
            page.setDefaultTimeout(12000);
            const { record, holdings, quotes, calendar, date } = personalFixture();
            const stored = JSON.stringify({ ...holdings.snapshot, previous: holdings.previous });
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
            page.on('requestfailed', request => {
                if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(new URL(request.url()).pathname);
            });
            await context.addInitScript(({ stored, colorScheme }) => {
                localStorage.setItem('signal-portfolio-holdings-v1', stored);
                localStorage.setItem('signal-v8-theme-v1', colorScheme);
            }, { stored, colorScheme });
            const fixture = v9PlatformReadFixture(origin, {
                ownerWatchlist: () => Response.json({ success: true, data: [record], archivedSymbols: [] }),
            });
            await context.route('**/*', async route => {
                const request = route.request();
                const target = new URL(request.url());
                if (target.origin !== origin) return route.abort();
                if (await fulfillPulseCalendarRead(route)) return;
                const path = target.pathname;
                if (path.startsWith('/api/') && request.method() !== 'GET') {
                    assert.equal(request.method(), 'POST');
                    assert.doesNotMatch(request.postData() ?? '', /PRIVATE_|quantity|averageCost|reviewFinancials|factorAssumptions/);
                    if (path === '/api/research/quotes') {
                        assert.deepEqual(request.postDataJSON(), [{ symbol: 'AAPL', market: 'US' }]);
                        return route.fulfill({ json: quotes });
                    }
                    assert.equal(path, '/api/research/calendar');
                    assert.equal(target.search, '?range=30&type=earnings&market=US');
                    assert.deepEqual(request.postDataJSON(), [{ symbol: 'AAPL', market: 'US', nextReviewAt: null,
                        lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: 30 }]);
                    return route.fulfill({ json: { success: true, data: calendar } });
                }
                if (path === '/api/research/filings/AAPL') return route.fulfill({ json: { success: true,
                    data: { symbol: 'AAPL', cik: '0000320193', issuer: 'Fixture', filings: [] } } });
                return fixture(route);
            });
            await page.goto(origin + '/v10?market=US&mode=standard&enableSocial=false', { waitUntil: 'domcontentloaded' });
            await page.locator('button[aria-label="Open daily market brief"]').waitFor({ state: 'attached' });
            const more = page.getByRole('button', { name: 'More workspace options' });
            if (await more.isVisible()) {
                await more.click();
                await page.getByRole('button', { name: 'Daily market brief', exact: true }).click();
            } else await page.getByRole('button', { name: 'Open daily market brief' }).click();
            const dialog = page.getByRole('dialog', { name: 'Daily market brief' });
            const section = dialog.getByRole('region', { name: 'Needs your attention' });
            await section.getByText('7 highlights', { exact: true }).waitFor();
            const links = section.getByRole('link');
            assert.equal(await links.count(), 3);
            await section.getByRole('button', { name: 'Show 4 more highlights' }).press('Enter');
            await section.locator('summary').filter({ hasText: 'Personal coverage' }).click();
            assert.match(await section.innerText(), /Imported units compared for 1 of 1/);
            assert.doesNotMatch(await section.innerText(), /PRIVATE_/);
            for (const [name, view, tab, hash = ''] of [
                [/Imported units up 50/, 'portfolio', 'holdings', '#research-holdings-title'],
                [/Net income 800 → 450/, 'research', 'financials', '#v10-financial-evidence'],
                [/Opened inside target range/, 'research', 'overview', '#v10-entry-guardrail'],
                [/USD\/MYR sensitivity/, 'research', 'overview', '#v10-my-research'],
                [/Review overdue/, 'research', 'review'], [/Estimated earnings/, 'discover', null],
            ]) {
                const link = new URL(await section.getByRole('link', { name }).getAttribute('href'), origin);
                assert.equal(link.pathname, '/v10');
                assert.equal(link.hash, hash);
                for (const [key, value] of Object.entries({ view, market: 'US', ticker: 'AAPL', tab }))
                    assert.equal(link.searchParams.get(key), value);
                if (view === 'discover') {
                    assert.equal(link.searchParams.get('discover'), 'calendar');
                    assert.equal(link.searchParams.get('calendarDate'), date(10));
                }
            }
            assert.ok(await section.evaluate(node => {
                const rect = node.getBoundingClientRect();
                const rows = [...node.querySelectorAll('a,summary')].map(row => row.getBoundingClientRect());
                return document.documentElement.scrollWidth <= innerWidth && node.scrollWidth <= node.clientWidth + 1
                    && node.parentElement.scrollWidth <= node.parentElement.clientWidth + 1
                    && rows.every((row, index) => row.left >= rect.left - 1 && row.right <= rect.right + 1
                        && (!index || rows[index - 1].bottom <= row.top + 1));
            }), 'Brief content must fit and links must not overlap');
            await dialog.screenshot({ path: `${output}/coverage-${width}-${colorScheme}.png` });
            await section.getByRole('button', { name: 'Show top 3 only' }).click();
            await dialog.screenshot({ path: `${output}/personal-${width}-${colorScheme}.png` });
            await dialog.getByRole('button', { name: 'Malaysia · Bursa' }).click();
            await section.getByText(/No saved MY/).waitFor();
            assert.doesNotMatch(await section.innerText(), /AAPL|Personal coverage/);
            await dialog.getByRole('button', { name: 'US Market' }).click();
            await section.getByText('7 highlights', { exact: true }).waitFor();
            assert.equal(await page.evaluate(() => localStorage.getItem('signal-portfolio-holdings-v1')), stored);
            await section.getByRole('link', { name: /Imported units up 50/ }).click();
            await page.waitForURL(next => next.searchParams.get('view') === 'portfolio' && next.hash === '#research-holdings-title');
            await dialog.waitFor({ state: 'hidden' });
            assert.deepEqual(errors, []);
        } finally {
            await context.close();
        }
    }
    console.log('V10.47 personal brief passed at desktop, tablet and phone widths in both themes.');
} finally {
    await browser.close();
}
