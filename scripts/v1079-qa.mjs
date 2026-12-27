import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { sectorStrengthFixture } from './qa/v1079-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1079';
const fixture = sectorStrengthFixture();

async function verify(browser, width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme,
        reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: width < 600 });
    const page = await context.newPage();
    const platform = v9PlatformReadFixture(origin);
    const errors = [], requests = [];
    const label = width + '-' + theme;
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        if (url.origin === origin && url.pathname === '/v10' && url.searchParams.has('_rsc')
            && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(request.url() + ' ' + request.failure()?.errorText);
    });
    await context.route('**/*', route => {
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
    const summary = page.locator('summary', { hasText: 'Sector heatmap' });
    const map = page.locator('details').filter({ has: summary });
    const tech = map.getByRole('button', { name: /^Technology/ });
    const stocks = map.getByRole('group', { name: 'Preview stocks' });
    async function capture(period) {
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        await map.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
        assert.ok(await map.evaluate(root => {
            const box = root.getBoundingClientRect();
            const buttons = [...root.querySelectorAll('button')];
            const rects = buttons.map(button => button.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1 && root.scrollWidth <= root.clientWidth + 1
                && buttons.every((button, i) => {
                    const r = rects[i];
                    return r.left >= box.left && r.right <= box.right && r.height >= 44
                        && button.scrollWidth <= button.clientWidth + 1
                        && [...button.querySelectorAll('small, span, b')].every(child => {
                            const c = child.getBoundingClientRect();
                            return c.left >= r.left - 1 && c.right <= r.right + 1 && c.top >= r.top - 1 && c.bottom <= r.bottom + 1;
                        })
                        && rects.slice(i + 1).every(s => s.left >= r.right || s.right <= r.left || s.top >= r.bottom || s.bottom <= r.top);
                });
        }), label + ' ' + period + ' heatmap bounds or overlap');
        await map.screenshot({ path: output + '/' + label + '-' + period + '.png' });
    }
    try {
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        await summary.waitFor();
        const before = requests.length;
        if (width < 600) await summary.tap();
        else await summary.press('Enter');
        await tech.getByText('Avg. without NVDA −4.0%').waitFor();
        assert.match(await map.innerText(), /returned group/);
        assert.match(await tech.innerText(), /\+7\.0%\s*4\/5\s*1\/4 verified stocks up\s*Median −2\.0%/);
        assert.match(await tech.innerText(), /Top 5 · 3\/4 → 3\/4\s*Entered AAPL\s*Left MSFT/);
        assert.equal(await map.getByText(/^Median /).count(), 1);
        await capture('3M');
        await tech.press('Space');
        await map.getByRole('button', { name: 'Show all sectors' }).waitFor();
        assert.equal(await stocks.getByRole('button').count(), 5);
        const six = map.getByRole('button', { name: '6M', exact: true });
        if (width < 600) await six.tap();
        else await six.press('Enter');
        await tech.getByText('Avg. without AAPL +3.0%').waitFor();
        assert.match(await tech.innerText(), /\+6\.0%\s*3\/5\s*2\/3 verified stocks up\s*Median \+8\.0%/);
        assert.match(await stocks.innerText(), /NVDA\s*#3\s*Unavailable/);
        await capture('6M');
        const filter = page.getByLabel('Filter by sector', { exact: true });
        await filter.selectOption('Healthcare');
        await map.getByText(/Leaders · 1\/1 measured/).waitFor();
        assert.doesNotMatch(await map.innerText(), /Median|verified stocks up|Avg\. without/);
        assert.match(await stocks.innerText(), /LLY\s*#2/);
        await filter.selectOption('all');
        await tech.getByText('Avg. without NVDA −4.0%').waitFor();
        await page.locator('[data-scan-group="contenders"]').click();
        await map.getByText(/Contenders · 1\/1 measured/).waitFor();
        assert.match(await stocks.innerText(), /COST\s*#8/);
        assert.doesNotMatch(await map.innerText(), /Median|verified stocks up|Avg\. without/);
        assert.deepEqual(requests.slice(before), [], 'Period, sector and group changes must reuse the scan');
        assert.deepEqual(errors, []);
    } catch (error) {
        await page.screenshot({ path: output + '/' + label + '-failure.png' });
        throw error;
    } finally {
        await context.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) await verify(browser, width, theme);
    console.log('V10.79 heatmap checks passed. Inspect ' + output + ' for visual verification.');
} finally {
    await browser.close();
}
