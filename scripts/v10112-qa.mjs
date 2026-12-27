import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { isolatedSnapshot } from './harness/research-improvements-regression.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const { load } = isolatedSnapshot();
const { createResearchRecord } = load('src/lib/research/records.ts');
const fetchedAt = '2026-12-24T09:00:00Z';
const observedAt = '2026-12-23T08:00:00Z';
function saved(symbol, market, plannedEntryPrice, invalidationPrice) {
    const record = createResearchRecord({ symbol, market, companyName: 'Fixture ' + symbol, saveOnly: symbol === 'IBM' });
    return {
        ...record, lastReviewedAt: symbol === '1155' ? '2026-10-01' : '2026-12-20', updatedAt: fetchedAt,
        positionPlan: { ...record.positionPlan, currency: market === 'MY' ? 'MYR' : 'USD', plannedEntryPrice, invalidationPrice },
    };
}
const records = [saved('1155', 'MY', 10, null), saved('AAPL', 'US', 150, 100),
    saved('IBM', 'US', null, null), saved('MSFT', 'US', 400, null), saved('NVDA', 'US', 120, null)];
const quotes = {
    'MY:1155': { price: 10.12, currency: 'MYR' },
    'US:AAPL': { price: 99.5, currency: 'USD' },
    'US:IBM': { price: 210, currency: 'USD' },
    'US:MSFT': { price: 400, currency: 'EUR' },
    'US:NVDA': { price: 120, currency: 'USD', observedAt: null },
};
const output = '.tmp/v10112';
await mkdir(output, { recursive: true });

async function check(browser, width, theme, version = 'v10', owner = true) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme, locale: 'en-US',
        hasTouch: width === 375, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date(fetchedAt));
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', req => {
        if (req.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(req.url());
    });
    await page.addInitScript(({ owner, theme }) => {
        localStorage.setItem('signal-v8-theme-v1', theme);
        localStorage.setItem('signal-v9-daily-brief-day', '2026-12-24');
        if (!owner) localStorage.setItem('signal.guest-research.v1', JSON.stringify({
            version: 1, guestId: '11111111-1111-4111-8111-111111111111',
            records: [{ symbol: 'AAPL', market: 'US', companyName: 'Fixture Apple', notes: '' }],
        }));
    }, { owner, theme });
    const platform = v9PlatformReadFixture(origin, { ownerWatchlist: owner
        ? () => Response.json({ success: true, data: records, archivedSymbols: [] }) : undefined });
    await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== origin) {
            errors.push(url.origin);
            return route.abort();
        }
        if (url.pathname.startsWith('/api/')) requests.push(url.pathname);
        if (/plannedEntryPrice|invalidationPrice|positionPlan/.test(url.href + request.postData())) errors.push('Private payload');
        if (url.pathname === '/api/research/quotes' && request.method() === 'POST') {
            const items = request.postDataJSON().map(item => {
                const { market, symbol } = item, key = market + ':' + symbol;
                if (Object.keys(item).sort().join() !== 'market,symbol' || !quotes[key]) errors.push('Unexpected quote request');
                return { success: true, data: { symbol, market, fetchedAt, providerSymbol: market === 'MY' ? symbol + '.KL' : symbol,
                    quote: { name: symbol, observedAt, dailyChangePercent: 1, ...quotes[key] } } };
            });
            return route.fulfill({ json: { success: true, data: { items, fetchedAt } } });
        }
        if (request.method() !== 'GET' && url.pathname !== '/api/research/calendar') errors.push(request.method() + url.pathname);
        return platform(route);
    });
    await page.goto(origin + '/' + version + '?view=research&tab=watchlist', { waitUntil: 'networkidle' });
    await page.getByTestId('watchlist-row').first().waitFor();
    const summary = page.locator('summary').filter({ hasText: 'Plan distances' });
    if (owner && version === 'v10') {
        await summary.getByText('2 of 5 comparable').waitFor();
        const list = page.getByRole('list', { name: 'Distances to saved prices' });
        assert.equal(await list.isVisible(), false);
        const before = requests.length;
        if (width === 375) await summary.tap();
        else await summary.press('Enter');
        await list.waitFor();
        const rows = list.getByRole('listitem');
        assert.deepEqual(await list.getByRole('link').allTextContents(), ['AAPL · US', '1155 · MY', 'IBM · US', 'MSFT · US', 'NVDA · US']);
        assert.equal(await rows.nth(0).locator('[data-nearest=true]').innerText(), '-0.5%');
        assert.match(await rows.nth(1).innerText(), /Last reviewed 2026-10-01[\s\S]*Review overdue[\s\S]*10\.12 MYR[\s\S]*2026-12-23[\s\S]*\+1\.2%[\s\S]*No usable price/);
        assert.match(await rows.nth(2).innerText(), /No review recorded[\s\S]*No saved levels/);
        assert.match(await rows.nth(3).innerText(), /Currency missing or different/);
        assert.match(await rows.nth(4).innerText(), /Quote date unavailable/);
        assert.doesNotMatch(await list.innerText(), /crossed|triggered|NaN|Infinity/i);
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        assert.ok(await list.evaluate(el => [el, ...el.querySelectorAll('li, div')].every(node => node.scrollWidth <= node.clientWidth + 1)));
        assert.ok(await rows.nth(1).locator('time').evaluateAll(dates =>
            dates.length === 2 && dates.every(date => date.getClientRects().length === 1)));
        const [listing, quote, entry, invalidation] = await rows.first().locator('div').evaluateAll(nodes =>
            nodes.map(node => node.getBoundingClientRect().toJSON()));
        assert.ok(listing.right < quote.left && entry.right < invalidation.left);
        assert.ok(width === 375 ? entry.top > Math.max(listing.bottom, quote.bottom) : quote.right < entry.left);
        await list.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        const link = rows.nth(1).getByRole('link');
        const target = new URL(await link.getAttribute('href'), origin);
        assert.equal(target.pathname, '/v10');
        assert.deepEqual(['view', 'ticker', 'market'].map(key => target.searchParams.get(key)), ['research', '1155', 'MY']);
        assert.doesNotMatch(target.href, /10\.12|2026-10-01|positionPlan/);
        await summary.press('Space');
        await list.waitFor({ state: 'hidden' });
        assert.equal(requests.length, before, 'Opening and closing the panel must not fetch anything');
    } else {
        assert.equal(await summary.count(), 0);
        if (!owner) assert.ok(!requests.includes('/api/research/watchlist'));
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('Passed', version, owner ? 'owner' : 'guest', width, theme);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
    await check(browser, 375, 'light', 'v10', false);
    await check(browser, 1280, 'dark', 'v9');
} finally {
    await browser.close();
}
