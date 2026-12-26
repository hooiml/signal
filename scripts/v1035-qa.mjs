import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const base = new URL(origin);
assert.ok(base.origin === origin && base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname));
const output = '.tmp/v1035';
await mkdir(output, { recursive: true });

function internals(stale) {
    return { success: true, data: {
        market: 'US', available: true, updatedAt: new Date(Date.now() - (stale ? 16 * 60_000 : 0)).toISOString(),
        items: [{
            id: 'credit', name: 'Credit Stress', subtitle: 'HYG / LQD ratio', latestLabel: stale ? '97.8' : '98.4',
            baselineLabel: '50DMA: 99', tone: 'down', description: 'Below average.',
            points: [
                { date: '2026-09-10', value: 98, baseline: 99 },
                { date: '2026-09-11', value: stale ? 97.8 : 98.4, baseline: 99 },
            ],
        }],
    } };
}

const browser = await chromium.launch();
try {
    for (const width of [1280, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({
            colorScheme, viewport: { width, height: 900 }, hasTouch: width === 375, serviceWorkers: 'block',
        });
        page.setDefaultTimeout(10_000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const calls = [];
        let scores = 0;
        const fixture = v9PlatformReadFixture(origin, { onScore() { scores++; } });
        const initial = Promise.withResolvers();
        const refresh = Promise.withResolvers();
        await page.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname === '/api/signals/internals') {
                const count = calls.push(url.searchParams.get('market'));
                if (count === 1) await initial.promise;
                if (count === 2) {
                    await refresh.promise;
                    return route.fulfill({ json: { success: true, data: { market: 'US', available: false, items: [], updatedAt: null } } });
                }
                return route.fulfill({ json: internals(count === 1) });
            }
            if (!await fulfillPulseCalendarRead(route)) await fixture(route);
        });
        try {
            await page.goto(origin + '/v10?market=US&mode=standard&enableSocial=true', { waitUntil: 'domcontentloaded' });
            const strip = page.getByRole('region', { name: 'Cross-Market Check', exact: true });
            await page.getByTestId('connected-score').first().waitFor();
            await strip.getByText(/Fetching cross-market/).waitFor();
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            const scoreReads = scores;
            initial.resolve();
            await strip.getByText(/Stale · Feed checked .*1 of 3 series/).waitFor();
            await strip.getByRole('button', { name: 'Refresh checks' }).click();
            await strip.getByText(/Refreshing stale checks/).waitFor();
            await strip.getByText('97.8', { exact: true }).waitFor();
            refresh.resolve();
            await strip.getByText(/Refresh failed · Stale/).waitFor();
            assert.ok(await strip.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
            await strip.screenshot({ path: output + '/' + width + '-' + colorScheme + '-retry.png' });
            await strip.getByRole('button', { name: 'Retry checks' }).press('Enter');
            await strip.getByText('98.4', { exact: true }).waitFor();
            assert.doesNotMatch(await strip.innerText(), /Stale|failed|Retry/i);
            assert.equal(scores, scoreReads, 'Retry must not reload the score');
            await page.keyboard.press('g');
            await page.keyboard.press('l');
            await page.waitForURL(url => url.searchParams.get('view') === 'learn');
            await strip.waitFor({ state: 'detached' });
            await page.keyboard.press('g');
            await page.keyboard.press('m');
            await strip.getByText('98.4', { exact: true }).waitFor();
            assert.deepEqual(calls, ['US', 'US', 'US'], 'Returning to Market should reuse the last read');
            assert.deepEqual(errors, []);
            console.log(width, colorScheme, 'passed with', calls.length, 'internals requests');
        } finally {
            initial.resolve();
            refresh.resolve();
            await page.close();
        }
    }
} finally {
    await browser.close();
}
