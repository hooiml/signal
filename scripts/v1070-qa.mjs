import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { growthFixture } from './qa/v1070-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.origin === base);
const output = '.tmp/v1070';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 1000 }, colorScheme: theme,
            hasTouch: width <= 375, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const platform = v9PlatformReadFixture(base);
        const fixture = growthFixture(new Date(Date.now() - 60_000).toISOString());
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/symbol/AAPL') {
                reads.push(request.method());
                return route.fulfill({ json: fixture });
            }
            return platform(route);
        });
        await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
        const quality = page.getByRole('region', { name: 'Business quality', exact: true });
        const panel = quality.getByRole('region', { name: 'Growth per share', exact: true });
        const latest = panel.getByRole('table', { name: /2024-06-30 to 2025-06-30/ });
        const prior = panel.getByRole('table', { name: /2023-06-30 to 2024-06-30/ });
        await latest.waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.match(await panel.innerText(), /100 → 125 \(\+25%\)/);
        const cells = (table, label) => table.locator('tbody tr').filter({ hasText: label })
            .locator('td').evaluateAll(nodes => nodes.map(node => [...node.childNodes]
                .filter(child => child.nodeType === Node.TEXT_NODE).map(child => child.textContent).join('').trim()));
        assert.deepEqual(await cells(latest, 'Net income'), ['+50%', '+20%', '-30 pp']);
        assert.deepEqual(await cells(latest, 'Free cash flow'), ['+100 USD', '+0.9 USD', '-0.1 USD']);
        assert.equal(await prior.count(), 0);
        const summary = panel.locator('summary');
        if (width <= 375) await summary.tap();
        else await summary.press('Enter');
        await prior.waitFor();
        assert.deepEqual(await cells(prior, 'Net income'), ['0%', '+25%', '+25 pp']);
        assert.ok(await panel.evaluate(el => {
            const box = el.getBoundingClientRect();
            return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                && [...el.querySelectorAll('tr')].every(row => {
                    const cells = [...row.querySelectorAll('td')].map(cell => cell.getBoundingClientRect());
                    return cells.every((cell, index) => cell.left >= box.left - 1 && cell.right <= box.right + 1
                        && (!index || (cell.left >= cells[index - 1].right - 1 && Math.abs(cell.top - cells[0].top) < 2)));
                });
        }), `Growth table overflow or alignment at ${width} ${theme}`);
        await panel.screenshot({ path: `${output}/history-${width}-${theme}.png` });
        await summary.press('Space');
        await quality.locator('summary').filter({ hasText: 'Calculation and sources' }).press('Enter');
        await quality.getByText(/percentage points \(pp\)/).waitFor();
        assert.deepEqual(reads, ['GET']);
        fixture.data.chart.provenance.splits.dates.push('2025-07-15');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await panel.getByText(/Split reported 2025-07-15/).waitFor();
        assert.equal(await latest.count(), 0);
        await panel.screenshot({ path: `${output}/split-${width}-${theme}.png` });
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.70 growth per share browser checks passed.');
} finally {
    await browser.close();
}
