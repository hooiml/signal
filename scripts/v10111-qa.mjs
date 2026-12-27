import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { calendar, items, now, records, snapshot, today } from './qa/v10111-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to a bare HTTP loopback origin.');
const output = '.tmp/v10111';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme, serviceWorkers: 'block',
            hasTouch: width < 600, timezoneId: 'Asia/Kuala_Lumpur', reducedMotion: 'reduce' });
        page.setDefaultTimeout(12000);
        await page.clock.setFixedTime(new Date(now));
        await page.addInitScript(({ snapshot, records, theme, today }) => {
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(snapshot));
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: '11111111-1111-4111-8111-111111111111', records,
            }));
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', today);
        }, { snapshot, records, theme, today });
        const errors = [], calls = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('requestfailed', request => {
            const url = new URL(request.url());
            const reason = request.failure()?.errorText;
            // Scrolling between windows can cancel a Next.js route prefetch, including the default filter.
            if (url.origin === base && url.pathname === '/v10' && url.searchParams.has('_rsc')
                && request.method() === 'GET' && reason === 'net::ERR_ABORTED') return;
            errors.push(request.url() + ' ' + reason);
        });
        const fixture = v9PlatformReadFixture(base);
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            if (url.origin !== base || /LocalBook111|averageCost|accountLabel/.test(request.url() + request.postData())) return route.abort();
            if (url.pathname === '/api/research/quotes') {
                calls.push('quotes');
                return route.fulfill({ json: { success: true, data: { fetchedAt: now, items } } });
            }
            if (url.pathname === '/api/research/calendar') {
                calls.push('calendar');
                assert.equal(url.search, '?range=30&type=earnings&market=US');
                assert.deepEqual(request.postDataJSON().map(item => item.market + ':' + item.symbol),
                    ['US:AAPL', 'US:GAP', 'US:MSFT', 'US:NVDA', 'US:WATCH', 'US:ZZZZ']);
                return route.fulfill({ json: calendar });
            }
            return fixture(route);
        });
        await page.goto(base + '/v10?view=portfolio', { waitUntil: 'domcontentloaded' });
        const window = page.getByRole('group', { name: 'Upcoming events and earnings' });
        const panel = page.getByRole('region', { name: 'Earnings concentration', exact: true });
        await window.getByRole('radio', { name: '30 days' }).check();
        const usd = panel.getByRole('region', { name: 'USD earnings concentration' });
        await usd.getByText(/66\.7% of priced USD holdings · Peak 2026-12-25 to 2026-12-27 UTC/).waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.match(await panel.innerText(), /MYR · Peak unavailable/);
        assert.match(await usd.innerText(), /Missing estimates \(1\).*Unpriced positions excluded \(1\)/);
        assert.deepEqual(await usd.locator('li').allTextContents(), [
            'Fixture AAPL (AAPL) · Technology · Estimated 2026-12-25 · 33.3%',
            'Fixture MSFT (MSFT) · Technology · Estimated 2026-12-27 · 33.3%',
        ]);
        const requests = [...calls];
        assert.ok(requests.includes('quotes') && requests.includes('calendar'));
        const grid = usd.getByRole('group', { name: 'Daily share of priced USD holdings' });
        assert.equal(await grid.getByRole('button').count(), 30);
        assert.equal(await grid.locator('[data-peak=true]').count(), 3);
        const fits = () => panel.evaluate(node => {
            const bounds = node.getBoundingClientRect();
            const cells = [...node.querySelectorAll('[data-peak]')];
            const rects = cells.map(cell => cell.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1
                && rects.every((rect, index) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
                    && rect.height >= 44 && rect.width >= 44 && cells[index].scrollWidth <= cells[index].clientWidth + 1
                    && rects.slice(0, index).every(other => other.bottom <= rect.top || other.right <= rect.left))
                && [...node.querySelectorAll('fieldset label')].every(label => {
                    const box = label.getBoundingClientRect();
                    const radio = label.querySelector('input').getBoundingClientRect();
                    return box.height >= 44 && Math.abs(box.top + box.height / 2 - radio.top - radio.height / 2) <= 2;
                });
        });
        assert.ok(await fits(), 'Peak and date controls fit ' + width);
        await panel.screenshot({ path: output + '/peak-' + width + '-' + theme + '.png' });
        const day = grid.getByRole('button', { name: /2026-12-31/ });
        if (width === 375) await day.tap();
        else await day.press('Enter');
        await usd.getByText(/Fixture NVDA/).waitFor();
        assert.equal(await day.getAttribute('aria-pressed'), 'true');
        assert.equal(await usd.locator('li').count(), 1);
        await grid.getByRole('button', { name: /2026-12-26/ }).press('Space');
        await usd.getByText('No priced estimate listed for this date.').waitFor();
        await usd.getByRole('button', { name: 'Show peak window' }).click();
        await usd.getByText('Peak window · 2 companies').waitFor();
        await panel.getByRole('radio', { name: '3 days' }).press('ArrowLeft');
        const ties = usd.getByRole('combobox', { name: /2 tied windows/ });
        await ties.selectOption({ label: '2026-12-27' });
        await usd.getByText(/33\.3% of priced USD holdings · Peak 2026-12-27 UTC/).waitFor();
        assert.equal(await grid.locator('[data-peak=true]').count(), 1);
        assert.ok(await fits(), 'Tied windows fit ' + width);
        await panel.screenshot({ path: output + '/ties-' + width + '-' + theme + '.png' });
        await panel.getByRole('radio', { name: '7 days' }).check();
        await usd.getByText(/83\.3% of priced USD holdings · Peak 2026-12-25 to 2026-12-31 UTC/).waitFor();
        assert.equal(await grid.locator('[data-peak=true]').count(), 7);
        await window.getByRole('radio', { name: '7 days' }).check();
        await panel.waitFor({ state: 'detached' });
        assert.deepEqual(calls, requests);
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('signal-portfolio-holdings-v1'))), snapshot);
        assert.deepEqual(errors, []);
        await page.close();
        console.log('PASS V10.111', width, theme);
    }
} finally {
    await browser.close();
}
