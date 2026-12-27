import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { financialChecksFixture } from './qa/v10104-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v10104';
const fixture = financialChecksFixture();

async function verify(browser, width, theme) {
    const touch = width === 375;
    const label = width + '-' + theme;
    const page = await browser.newPage({ viewport: { width, height: touch ? 812 : 900 }, colorScheme: theme,
        hasTouch: touch, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [], requests = [];
    const platform = v9PlatformReadFixture(origin);
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        if (url.pathname === '/v10' && url.searchParams.has('_rsc') && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(request.url() + ' ' + request.failure()?.errorText);
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) requests.push(url.pathname);
        if (url.pathname === '/api/research/discovery') return route.fulfill({ json: fixture });
        if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
            generatedAt: fixture.data.generatedAt, rangeDays: 90, timezone: 'UTC', events: [], macroEvents: [],
            warnings: [], discoveryEarnings: [],
        } } });
        return platform(route);
    });
    await page.clock.install({ time: new Date(fixture.data.generatedAt) });
    await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
    const row = symbol => page.locator('[data-scan-row="' + symbol + '"]');
    const details = symbol => row(symbol).locator('details');
    const center = locator => locator.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const drawer = page.getByTestId('discover-quick-peek-drawer');

    async function capture(symbol, state) {
        await center(row(symbol));
        assert.ok(await row(symbol).evaluate(root => {
            const box = root.getBoundingClientRect();
            const panel = root.querySelector('details');
            const summary = panel.querySelector('summary');
            const bounds = panel.getBoundingClientRect();
            const items = [summary, ...(panel.open ? panel.querySelectorAll('p') : [])];
            const other = [...root.querySelectorAll('button, label, [data-scan-price], details ~ span')];
            return document.documentElement.scrollWidth <= innerWidth + 1 && root.scrollWidth <= root.clientWidth + 1
                && bounds.left >= box.left && bounds.right <= box.right && bounds.bottom <= box.bottom
                && summary.getBoundingClientRect().height >= 44 && items.every((node, index) => {
                    const rect = node.getBoundingClientRect();
                    return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1 && node.scrollWidth <= node.clientWidth + 1
                        && (!index || rect.top >= items[index - 1].getBoundingClientRect().bottom - 1);
                }) && other.every(node => {
                    const rect = node.getBoundingClientRect();
                    return rect.right <= bounds.left + 1 || rect.left >= bounds.right - 1
                        || rect.top >= bounds.bottom - 1 || rect.bottom <= bounds.top + 1;
                });
        }), label + ' ' + state + ' disclosure overflow, overlap or small target');
        await page.screenshot({ path: output + '/' + label + '-' + state + '.png' });
    }

    async function toggle(symbol, open) {
        const summary = details(symbol).locator('summary');
        await center(summary);
        const before = requests.length;
        const url = page.url();
        if (touch) await summary.tap();
        else await summary.press(open ? 'Enter' : 'Space');
        assert.equal(await details(symbol).evaluate(node => node.open), open);
        assert.equal(await drawer.isVisible(), false);
        if (!touch) assert.ok(await summary.evaluate(node => document.activeElement === node));
        assert.equal(page.url(), url);
        assert.deepEqual(requests.slice(before), []);
    }

    try {
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        await details('AAPL').waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        const before = requests.length;
        assert.equal(await row('AAPL').locator('[data-scan-quality-gap]').innerText(), '5 of 6 checks usable');
        assert.equal(await details('AAPL').evaluate(node => node.open), false);
        assert.equal(await details('NVDA').count(), 0, 'missing ownership alone does not create a financial gap');
        await capture('AAPL', 'closed');
        await toggle('AAPL', true);
        assert.match(await details('AAPL').innerText(), /7\/7 reported.*Cash 30 Sept? 2026 vs debt 30 Jun 2026/s);
        await capture('AAPL', 'dates');
        await details('AAPL').locator('p').last().click();
        assert.equal(await drawer.isVisible(), false);
        await toggle('AAPL', false);
        await toggle('LLY', true);
        assert.match(await details('LLY').innerText(), /4 of 6 checks usable.*Operating margin.*2026-06-30.*Cash · No usable cash balance.*Holder filings unavailable/s);
        await capture('LLY', 'missing');
        await toggle('CAT', true);
        assert.match(await details('CAT').innerText(), /Inputs unknown.*did not record/s);
        assert.deepEqual(requests.slice(before), [], 'financial disclosures must reuse the scan');
        await center(row('LLY'));
        await row('LLY').locator('[data-scan-price]').click();
        await page.getByTestId('discover-rank-context').getByText('Why it ranks #2').waitFor();
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview LLY');
        assert.ok(await details('LLY').evaluate(node => node.open));
        await page.locator('[data-scan-group="contenders"]').click();
        await row('COST').waitFor();
        assert.equal(await row('COST').getAttribute('value'), '5');
        await toggle('COST', true);
        assert.match(await details('COST').innerText(), /0 of 6 checks usable.*SEC fundamentals unavailable/s);
        await page.getByRole('tab', { name: 'Early trends' }).click();
        await page.getByTestId('research-early-trends').waitFor();
        await toggle('LLY', true);
        assert.match(await details('LLY').innerText(), /4 of 6 checks usable.*Operating margin/s);
        assert.deepEqual(errors, []);
    } catch (error) {
        await page.screenshot({ path: output + '/' + label + '-failure.png' });
        throw error;
    } finally {
        await page.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await verify(browser, width, theme);
    console.log('V10.104 ranked financial checks passed. Inspect ' + output + ' for visual verification.');
} finally {
    await browser.close();
}
