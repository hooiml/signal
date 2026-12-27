import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { sectorStrengthFixture } from './qa/v1079-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v1095';
const fixture = sectorStrengthFixture();
fixture.data.candidates.find(row => row.symbol === 'LLY').momentum3MonthPercent = -5;
fixture.data.candidates.find(row => row.symbol === 'CAT').momentum3MonthAvailable = false;

async function verify(browser, width, theme) {
    const touch = width < 600;
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: touch, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const label = width + '-' + theme;
    const platform = v9PlatformReadFixture(origin);
    const errors = [], requests = [];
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
    const activate = locator => touch ? locator.tap() : locator.press('Enter');
    const summary = page.locator('summary', { hasText: 'Sector heatmap' });
    const map = page.locator('details').filter({ has: summary });
    const button = name => map.getByRole('button', { name });
    const panel = map.getByRole('region', { name: 'Sector contributors' });
    const table = panel.getByRole('table');
    const previews = map.getByRole('group', { name: 'Preview stocks' });
    async function capture(state) {
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        await panel.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
        assert.ok(await panel.evaluate(node => {
            const summary = node.querySelector('summary');
            const style = getComputedStyle(summary);
            const clearance = summary.getBoundingClientRect().top - node.querySelector('[role=status]').getBoundingClientRect().bottom;
            return clearance > parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
        }), label + ' ' + state + ' focus ring touches sector figures');
        assert.ok(await map.evaluate(root => {
            const box = root.getBoundingClientRect();
            const targets = [...root.querySelectorAll('button, summary, th, td')].filter(node => node.checkVisibility());
            const rects = targets.map(node => node.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1 && root.scrollWidth <= root.clientWidth + 1
                && targets.every((node, i) => {
                    const r = rects[i];
                    return r.left >= box.left - 1 && r.right <= box.right + 1 && node.scrollWidth <= node.clientWidth + 1
                        && (!node.matches('button, summary') || r.height >= 44)
                        && rects.slice(i + 1).every(s => s.left >= r.right - 1 || s.right <= r.left + 1
                            || s.top >= r.bottom - 1 || s.bottom <= r.top + 1);
                });
        }), label + ' ' + state + ' heatmap size or overlap');
        await page.screenshot({ path: output + '/' + label + '-' + state + '.png' });
    }
    try {
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        await summary.waitFor();
        const before = requests.length;
        await activate(summary);
        await activate(button(/^Technology/));
        await panel.getByText('3M verified average +7.0%').waitFor();
        assert.match(await panel.innerText(), /4 of 5 verified · 1 excluded \(AMD\)\s*Added most · NVDA \+10\.00 pp\s*Subtracted most · IBM −2\.00 pp/);
        assert.equal(await table.isVisible(), false);
        assert.equal(await previews.getByRole('button').count(), 5);
        await capture('summary');
        await activate(panel.locator('summary'));
        await table.waitFor();
        assert.match(await table.innerText(), /NVDA\s+\+10\.00 pp\s+−4\.0%\s+AAPL\s+0\.00 pp\s+\+9\.3%/);
        await capture('expanded');
        await activate(button(/^6M$/));
        await panel.getByText('6M verified average +6.0%').waitFor();
        assert.match(await panel.innerText(), /3 of 5 verified · 2 excluded \(NVDA, AMD\)/);
        assert.doesNotMatch(await table.innerText(), /NVDA|AMD/);
        assert.match(await table.innerText(), /AAPL\s+\+4\.00 pp\s+\+3\.0%/);
        const preview = previews.getByRole('button', { name: /^AAPL/ });
        await preview.press('Enter');
        await page.getByTestId('discover-rank-context').getByText('Why it ranks #1').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        assert.ok(await preview.evaluate(node => document.activeElement === node));
        await activate(button(/^3M$/));
        await activate(button(/^Healthcare/));
        await panel.getByText('Only contributor · LLY −5.00 pp').waitFor();
        await activate(panel.locator('summary'));
        await table.getByText('No stocks left').waitFor();
        await capture('single');
        await activate(button(/^Industrials/));
        await panel.getByText('3M verified average unavailable').waitFor();
        assert.match(await panel.innerText(), /0 of 1 verified · 1 excluded \(CAT\)/);
        assert.equal(await panel.locator('summary').count(), 0);
        await activate(button('Show all sectors'));
        await panel.waitFor({ state: 'detached' });
        assert.equal(await previews.getByRole('button').count(), 7);
        assert.deepEqual(requests.slice(before), [], 'Sector changes, contributions and previews must reuse the scan');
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
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) await verify(browser, width, theme);
    console.log('V10.95 sector contributors passed. Inspect ' + output + ' for visual verification.');
} finally {
    await browser.close();
}
