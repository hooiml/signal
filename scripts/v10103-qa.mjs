import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { ideaFixture } from './harness/v1050-ideas-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v10103';
await mkdir(output, { recursive: true });

async function run(browser, width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width === 375,
        colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    const label = width + '-' + theme;
    const platform = v9PlatformReadFixture(origin);
    const errors = [];
    const start = Date.parse(ideaFixture.data.generatedAt);
    const nextScan = minutes => {
        const fixture = structuredClone(ideaFixture);
        fixture.data.generatedAt = new Date(start + minutes * 60_000).toISOString();
        return fixture;
    };
    let scans = 0;
    let response = ideaFixture;
    let release;
    const hold = new Promise(resolve => { release = resolve; });
    try {
        page.setDefaultTimeout(12_000);
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url());
        });
        page.on('response', item => { if (item.status() >= 400) errors.push(item.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        await page.clock.install({ time: new Date(start + 10 * 60_000) });
        await context.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname !== '/api/research/discovery') return platform(route);
            if (++scans === 2) await hold;
            return route.fulfill({ json: response });
        });
        const region = page.getByRole('region', { name: 'US stock scan' });
        const meta = region.locator('[data-discover-scan-status]');
        const refresh = meta.getByRole('button', { name: 'Refresh scan', exact: true });
        const ideas = page.getByRole('region', { name: 'Ideas to investigate' });
        const summary = page.locator('[data-idea-summary]');
        const pick = page.getByRole('checkbox', { name: 'Compare NVDA', exact: true });
        const capture = async state => {
            await meta.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.equal(await page.getByRole('button', { name: /^(Refresh scan|Retry scan|Check for a newer scan)$/ }).count(), 1);
            assert.ok(await meta.evaluate(el => {
                const box = el.getBoundingClientRect();
                const [text, button] = [...el.children].map(child => child.getBoundingClientRect());
                const times = [...el.querySelectorAll('time')].map(time => time.getBoundingClientRect());
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && text.left >= box.left && text.right + 4 <= button.left && button.right <= box.right
                    && button.height >= 44 && Math.abs(text.top + text.height / 2 - button.top - button.height / 2) < 2
                    && times.every(time => time.left >= text.left - 1 && time.right <= text.right + 1)
                    && (times.length < 2 || times[0].bottom <= times[1].top + 1);
            }), label + ' ' + state + ' scan layout');
            await page.screenshot({ path: output + '/' + label + '-' + state + '.png' });
        };
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US&sector=Technology&lowRisk=1&contenders=1',
            { waitUntil: 'networkidle' });
        await ideas.waitFor();
        await pick.check();
        const url = page.url();
        const retained = async () => {
            assert.equal(page.url(), url);
            assert.equal(await page.getByLabel('Filter by sector', { exact: true }).inputValue(), 'Technology');
            assert.equal(await page.locator('[data-scan-group="contenders"]').getAttribute('aria-pressed'), 'true');
            assert.equal(await page.locator('[data-scan-row="NVDA"]').getAttribute('value'), '4');
            assert.equal(await pick.isChecked(), true);
        };
        await page.clock.fastForward(51 * 60_000);
        await meta.locator('[data-scan-age="stale"]').waitFor();
        await ideas.waitFor({ state: 'hidden' });
        assert.equal(scans, 1, 'Expiration must not poll');
        assert.match(await meta.innerText(), /4 stocks ranked in the last scan\. Refresh for current ideas\./);
        assert.doesNotMatch(await meta.innerText(), /No newer scan/);
        assert.equal(await summary.count(), 0);
        assert.deepEqual(await meta.locator('time').evaluateAll(times => times.map(time => time.dateTime)),
            [ideaFixture.data.generatedAt, '2026-11-25']);
        await capture('expired');
        if (width === 375) await refresh.tap();
        else await refresh.press('Enter');
        await meta.getByText('Checking for a newer scan…').waitFor();
        assert.ok(await meta.getByRole('button').isDisabled());
        release();
        await meta.getByText('No newer scan available.').waitFor();
        await retained();
        await capture('unchanged');

        response = { success: false, error: 'Fixture scan unavailable' };
        await refresh.click();
        await meta.getByText(/Refresh failed\. Showing the last completed scan/).waitFor();
        assert.doesNotMatch(await meta.innerText(), /No newer scan/);
        await retained();
        await capture('failed');

        response = nextScan(57);
        response.data.scannedCount--;
        response.data.scanCoverage.checkedSymbols = response.data.scanCoverage.universe.filter(symbol => symbol !== 'AMD');
        response.data.scanCoverage.missingSymbols = ['AMD'];
        delete response.data.dailyChanges;
        await meta.getByRole('button', { name: 'Retry scan' }).click();
        await meta.getByText('1 price missing').waitFor();
        assert.match(await meta.innerText(), /Price date · Unavailable/);
        assert.equal(await meta.locator('time').count(), 1);
        assert.equal(await summary.count(), 0);
        await retained();
        await capture('partial');

        response = nextScan(58);
        await refresh.click();
        await ideas.waitFor();
        await meta.getByText('Showing a newer scan.').waitFor();
        assert.equal(await meta.locator('time').first().getAttribute('datetime'), response.data.generatedAt);
        await retained();
        await capture('newer');

        response = nextScan(59);
        for (const row of [...response.data.candidates, ...response.data.contenders]) {
            row.risk = 'moderate';
            row.riskScore = 30;
        }
        await refresh.click();
        await summary.getByRole('button', { name: 'Clear scan filters' }).waitFor();
        assert.match(await summary.innerText(), /0 of 4 ranked stocks passed the active filters/);
        assert.doesNotMatch(await meta.innerText(), /No newer scan|last scan|failed|missing/);
        assert.equal(page.url(), url);
        await capture('no-matches');
        assert.equal(scans, 6, 'One initial scan and five manual requests');
        assert.deepEqual(errors, []);
        console.log('V10.103 passed', label);
    } catch (error) {
        await page.screenshot({ path: output + '/' + label + '-failure.png' });
        throw error;
    } finally {
        release();
        await context.close();
    }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) {
        for (const theme of ['light', 'dark']) await run(browser, width, theme);
    }
} finally { await browser.close(); }
