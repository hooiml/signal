import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { historyFixture } from './harness/v1033-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(origin);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === origin);
const output = '.tmp/v1033';
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
    for (const width of [320, 1280]) for (const colorScheme of ['light', 'dark']) {
        const context = await browser.newContext({
            viewport: { width, height: 900 }, colorScheme, reducedMotion: 'reduce', serviceWorkers: 'block',
        });
        try {
            const page = await context.newPage();
            page.setDefaultTimeout(12000);
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            const reads = [];
            const fixture = v9PlatformReadFixture(origin, { onScore(key, json) {
                reads.push(key);
                return historyFixture(json);
            } });
            await context.route('**/*', async route => {
                if (new URL(route.request().url()).origin !== origin) return route.abort();
                if (!await fulfillPulseCalendarRead(route)) await fixture(route);
            });
            await page.goto(origin + '/v10?market=US&mode=standard&enableSocial=true', { waitUntil: 'domcontentloaded' });
            await page.locator('summary').filter({ hasText: /^History table$/ }).press('Enter');
            const evidence = page.getByRole('region', { name: 'Score history evidence' });
            await evidence.getByText(/3 recorded scores/).waitFor();
            assert.match(await evidence.innerText(), /5 snapshots · 1 timeline-only excluded · 4 eligible/);
            assert.match(await evidence.innerText(), /No out-of-sample validation or forecast/);
            assert.ok(await evidence.evaluate(node => {
                const rect = node.getBoundingClientRect();
                return rect.left >= 0 && rect.right <= innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1;
            }), 'Evidence must fit the chart panel and viewport');
            await evidence.screenshot({ path: `${output}/synthetic-${width}-${colorScheme}.png` });
            await page.getByRole('group', { name: 'Chart range' }).getByRole('button', { name: '1M', exact: true }).click();
            await evidence.getByText(/2 recorded scores/).waitFor();
            assert.deepEqual(await evidence.getByRole('progressbar').evaluateAll(bars => bars.map(bar => [bar.value, bar.max])),
                [[3, 4], [2, 4]], 'The full calibration sample stays independent of chart range');
            assert.deepEqual(reads, ['US:standard:true']);
            assert.deepEqual(errors, []);
        } finally {
            await context.close();
        }
    }
    console.log('V10.33 synthetic evidence checks passed');
} finally {
    await browser.close();
}
