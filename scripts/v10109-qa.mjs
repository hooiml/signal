import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { sectorStrengthFixture } from './qa/v1079-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v10109';
const fixture = sectorStrengthFixture();
const [apple, , nvidia, , ibm, microsoft, amd] = fixture.data.candidates;
const keys = ['revenueGrowthPercent', 'grossMarginPercent', 'operatingMarginPercent', 'freeCashFlow', 'debt', 'cash', 'shareChangePercent'];
apple.qualityCoverage = {
    availableCount: 6,
    checks: keys.map((key, i) => ({ key, reportingPeriods: ['2025-12-31'], value: i === 6 ? null : 10,
        missingReason: i === 6 ? 'Prior shares unavailable' : null })),
};
Object.assign(nvidia, { trendScore: apple.trendScore, qualityScore: apple.qualityScore, distanceFromMa50Percent: -3 });
ibm.qualityScore = null;
Object.assign(microsoft, { distanceFromMa50Percent: 0, riskMissingChecks: ['distanceFromMa50Percent'] });
Object.assign(amd, { trendScore: 70, qualityScore: 65, distanceFromMa50Percent: 0, riskMissingChecks: [] });
Object.assign(fixture.data.contenders[0], { sector: 'Technology', riskMissingChecks: ['distanceFromMa50Percent'] });

async function verify(browser, width, theme) {
    const label = width + '-' + theme;
    const touch = width < 600;
    const page = await browser.newPage({ viewport: { width, height: 1160 }, colorScheme: theme,
        hasTouch: touch, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [], requests = [];
    const platform = v9PlatformReadFixture(origin);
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
    async function activate(node) {
        if (!touch) return node.press('Enter');
        await node.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await node.tap();
    }
    const summary = page.locator('summary', { hasText: 'Stock map' });
    const map = summary.locator('..');
    const table = map.getByRole('table', { name: 'Stock map values' });
    const plot = map.getByRole('group', { name: /vs Quality$/ });
    const pick = symbol => table.getByRole('checkbox', { name: 'Add ' + symbol + ' to comparison' });
    const group = id => page.locator('[data-scan-group="' + id + '"]');
    async function preview(button, rank) {
        await activate(button);
        await page.getByTestId('discover-rank-context').getByText('Why it ranks #' + rank, { exact: true }).waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        assert.ok(await button.evaluate(node => node === document.activeElement), label + ' Preview focus');
    }
    async function capture(state) {
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        await map.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
        assert.ok(await map.evaluate(root => {
            const box = root.getBoundingClientRect();
            const targets = [...root.querySelectorAll('button, summary, label')];
            const rects = targets.map(node => node.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1 && root.scrollWidth <= root.clientWidth + 1
                && [...root.querySelectorAll('[role="group"] div > span')].every(tick =>
                    tick.getBoundingClientRect().height <= parseFloat(getComputedStyle(tick).lineHeight) + 1)
                && targets.every((node, i) => {
                    const r = rects[i];
                    return r.left >= box.left - 1 && r.right <= box.right + 1 && node.scrollWidth <= node.clientWidth + 1
                        && r.height >= 44 && rects.slice(i + 1).every(s => s.left >= r.right - 1 || s.right <= r.left + 1
                            || s.top >= r.bottom - 1 || s.bottom <= r.top + 1);
                }) && [...root.querySelectorAll('tbody tr:has(button)')].every(row => {
                    const name = row.querySelector('button').getBoundingClientRect();
                    const check = row.querySelector('input').getBoundingClientRect();
                    return Math.abs(name.top + name.height / 2 - check.top - check.height / 2) <= 2;
                });
        }), label + ' ' + state + ' map overflow, target alignment or overlap');
        await map.screenshot({ path: output + '/' + label + '-' + state + '.png' });
    }
    try {
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US&sector=Technology', { waitUntil: 'networkidle' });
        await summary.waitFor();
        const before = requests.length;
        await activate(summary);
        await map.getByText(/4 of 5 filtered Leaders/).waitFor();
        const nvda = plot.getByRole('button', { name: /#3 NVDA/ });
        await nvda.waitFor();
        assert.equal(await plot.getByRole('button').count(), 4);
        assert.equal(await table.getByRole('button').count(), 5);
        assert.match(await table.innerText(), /5\/6 checks usable/);
        assert.match(await table.innerText(), /Missing values.*\s+#5 IBM\s+86\s+Missing/);
        assert.doesNotMatch(await table.innerText(), /LLY|CAT|COST/);
        await capture('trend');
        await preview(nvda, 3);
        await preview(plot.getByRole('button', { name: /#1 AAPL/ }), 1);
        await activate(map.getByRole('button', { name: 'vs 50D' }));
        await map.getByText(/3 of 5 filtered Leaders/).waitFor();
        await plot.getByRole('button', { name: /NVDA.*−3\.0%/ }).waitFor();
        assert.match(await table.innerText(), /#7 AMD\s+0\.0%/);
        assert.match(await table.innerText(), /#6 MSFT\s+Missing/);
        await capture('distance');
        await activate(map.getByRole('button', { name: 'Table only' }));
        await plot.waitFor({ state: 'hidden' });
        await capture('table');
        await preview(table.getByRole('button', { name: /#5 IBM/ }), 5);
        for (const symbol of ['AAPL', 'NVDA']) {
            if (touch) await activate(pick(symbol).locator('..'));
            else await pick(symbol).press('Space');
            assert.ok(await page.getByRole('checkbox', { name: 'Compare ' + symbol, exact: true }).isChecked());
        }
        assert.ok(await pick('AMD').isDisabled());
        await activate(page.getByRole('button', { name: 'Compare shortlist', exact: true }));
        const shortlist = page.getByRole('table', { name: 'Shortlist at a glance' });
        await shortlist.waitFor();
        assert.match(await shortlist.innerText(), /Scan rank\s+#1\s+#3/);
        await page.keyboard.press('Escape');
        await shortlist.waitFor({ state: 'hidden' });
        await activate(group('contenders'));
        await table.getByRole('button', { name: /#8 COST/ }).waitFor();
        assert.equal(await map.getByRole('button', { name: 'vs 50D' }).count(), 0);
        await activate(group('leaders'));
        await pick('NVDA').waitFor();
        assert.ok(await pick('NVDA').isChecked());
        await activate(group('recovery'));
        await summary.waitFor({ state: 'detached' });
        assert.deepEqual(requests.slice(before), [], label + ' map or comparison made API requests');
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
    console.log('V10.109 stock map checks passed. Inspect ' + output + ' for visual verification.');
} finally {
    await browser.close();
}
