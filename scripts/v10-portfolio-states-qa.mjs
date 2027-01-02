import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchReadFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);

const out = '.tmp/v10-portfolio-states';
await mkdir(out, { recursive: true });
const { load } = researchReadFixture();
const { createPortfolioImportSnapshot } = load('src/lib/portfolio/holdings.ts');
const now = '2026-09-14T14:00:00.000Z';
const snapshot = createPortfolioImportSnapshot({ holdings: [
    { accountLabel: 'Private Core', symbol: 'AAPL', quantity: 2, averageCost: 40, currency: 'USD', market: 'US' },
], cashBalances: [] }, 'Fixture', now);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    const page = await browser.newPage({ viewport: { width: 375, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.setDefaultTimeout(15_000);
    await page.clock.setFixedTime(new Date(now));
    await page.addInitScript(snapshot => {
        localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(snapshot));
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
    }, snapshot);

    const errors = [];
    const quoteRequests = [];
    const fixture = v9PlatformReadFixture(base, { holdingsSymbols: ['AAPL'] });
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
        const request = route.request();
        const target = new URL(request.url());
        if (target.origin !== base || target.pathname !== '/api/research/quotes') return fixture(route);

        quoteRequests.push(request.postDataJSON());
        assert.equal(request.method(), 'POST');
        if (quoteRequests.length === 1) return route.fulfill({ status: 503, json: { success: false } });
        const data = { symbol: 'AAPL', market: 'US', providerSymbol: 'AAPL', fetchedAt: now,
            quote: { name: 'Fixture Apple', currency: 'USD', price: 50, dailyChangePercent: 0, observedAt: now } };
        return route.fulfill({ json: { success: true, data: { fetchedAt: now, items: [{ success: true, data }] } } });
    });

    await page.goto(base + '/v10?view=portfolio', { waitUntil: 'domcontentloaded' });
    const usd = page.getByTestId('holdings-currency-USD');
    const match = usd.getByRole('button', { name: 'Match AAPL for pricing', exact: true });
    await usd.getByText('0 of 1 priced', { exact: true }).waitFor();
    await usd.getByText('AAPL needs a Watchlist match for quotes.', { exact: true }).waitFor();
    assert.deepEqual(quoteRequests, []);
    assert.equal(await usd.getByRole('button', { name: 'Retry quotes', exact: true }).count(), 0);

    await page.screenshot({ path: `${out}/unmatched.png` });
    await match.click();
    const dialog = page.getByRole('dialog', { name: 'Match listing for quotes' });
    await dialog.getByText('AAPL (US)', { exact: true }).waitFor();
    assert.deepEqual(quoteRequests, []);
    await dialog.getByRole('button', { name: 'Add to Watchlist', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await usd.getByText('Quote request failed.', { exact: true }).waitFor();
    await match.waitFor({ state: 'hidden' });
    assert.equal(quoteRequests.length, 1);

    await usd.getByRole('button', { name: 'Retry quotes', exact: true }).click();
    await usd.getByText('1 of 1 priced', { exact: true }).waitFor();
    assert.ok(await usd.getByRole('heading', { name: 'USD', exact: true }).evaluate(el => el === document.activeElement));
    await usd.getByText('USD 100.00', { exact: true }).waitFor();
    await usd.getByText('+20.00 (+25.00%)', { exact: true }).waitFor();
    await usd.getByText('Quote request failed.', { exact: true }).waitFor({ state: 'hidden' });
    assert.deepEqual(quoteRequests, [[{ market: 'US', symbol: 'AAPL' }], [{ market: 'US', symbol: 'AAPL' }]]);

    const review = page.getByRole('region', { name: 'Review freshness' });
    await review.getByText('Guest Watchlist bookmarks have no review schedule or review history.', { exact: true }).waitFor();
    assert.doesNotMatch(await review.innerText(), /\d+%/);
    assert.equal(await page.getByText('Never reviewed', { exact: true }).count(), 0);

    for (const width of [375, 600, 601, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await usd.getByText('unrealized', { exact: true }).waitFor({ state: 'visible' });
        await page.screenshot({ path: `${out}/${width}-priced.png` });
        const bounds = await usd.evaluate(card => ({
            card: card.getBoundingClientRect().width,
            available: card.parentElement.getBoundingClientRect().width,
            headerHeight: card.querySelector('header').getBoundingClientRect().height,
            headingHeight: card.querySelector('h2').getBoundingClientRect().height,
            gain: card.querySelector('b[data-tone]').getBoundingClientRect(),
            qualifier: card.querySelector('b[data-tone] + span').getBoundingClientRect(),
        }));
        assert.ok(Math.abs(bounds.card - bounds.available) <= 1, `Single currency fills the available width at ${width}px`);
        assert.ok(bounds.headerHeight <= bounds.headingHeight + 3, 'Currency and pricing status share a row');
        assert.ok(bounds.gain.right <= bounds.qualifier.left && Math.abs(bounds.gain.top - bounds.qualifier.top) < 3,
            `Gain and qualifier fit on one line at ${width}px`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),
            `Portfolio fits at ${width}px`);
        console.log(`PASS V10 Portfolio quote, gain and layout at ${width}px`);
    }
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('signal-portfolio-holdings-v1'))), snapshot);
    assert.deepEqual(errors, []);
} finally {
    await browser.close();
}
