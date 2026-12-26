import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { regimeResponse } from './harness/v1038-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const base = new URL(origin);
assert.ok(base.origin === origin && base.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(base.hostname));
const output = '.tmp/v1038';
await mkdir(output, { recursive: true });
const marketFixture = marketRequestFixture({ providerOverrides: {} });
const signals = new Map();
for (const market of ['US', 'MY']) {
    const response = await marketFixture.route.GET(marketFixture.request(`market=${market}&mode=standard&enableSocial=true`));
    const key = `${market}:standard:true`;
    signals.set(key, regimeResponse(key, await response.json()));
}
const browser = await chromium.launch();
try {
    for (const width of [1280, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({
            colorScheme, viewport: { width, height: 900 }, hasTouch: width === 375,
            serviceWorkers: 'block', reducedMotion: 'reduce',
        });
        page.setDefaultTimeout(12000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const reads = [];
        const fixture = v9PlatformReadFixture(origin, { onScore(key) {
            reads.push(key);
            return signals.get(key);
        } });
        await page.route('**/*', async route => {
            if (new URL(route.request().url()).origin !== origin) return route.abort();
            if (!await fulfillPulseCalendarRead(route)) await fixture(route);
        });
        const evidence = page.getByRole('region', { name: 'Score history evidence' });
        const regimes = page.getByRole('region', { name: 'Score regime history' });
        const comparison = evidence.locator('details');
        const openHistory = async () => {
            await page.locator('summary').filter({ hasText: /^History table$/ }).press('Enter');
            await comparison.locator('summary').press('Enter');
            await comparison.getByText('US vs Malaysia · observed scores', { exact: true }).waitFor();
        };
        const checkFit = async market => {
            for (const region of [comparison, regimes]) {
                assert.ok(await region.evaluate(node => {
                    const rect = node.getBoundingClientRect();
                    return rect.left >= 0 && rect.right <= innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1
                        && document.documentElement.scrollWidth <= innerWidth + 1;
                }), `${market} ${width} ${colorScheme} overflow`);
            }
            await comparison.screenshot({ path: `${output}/${market}-${width}-${colorScheme}.png` });
        };
        try {
            await page.goto(origin + '/v10?market=US&mode=standard&enableSocial=true', { waitUntil: 'domcontentloaded' });
            await openHistory();
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.match(await regimes.innerText(), /76 missing calendar days/);
            assert.match(await regimes.getByRole('listitem').first().innerText(), /2 days/);
            const text = await comparison.innerText();
            assert.match(text, /Observed · 3 matching periods[\s\S]*7d measured 2 of 3 · 30d measured 1 of 3/);
            assert.match(text, /\+10\.00%[\s\S]*-5\.00%[\s\S]*Reconstructed · 1 matching period[\s\S]*0\.00%/);
            assert.match(text, /Open both markets/);
            await checkFit('US');
            await regimes.screenshot({ path: `${output}/periods-${width}-${colorScheme}.png` });
            await page.getByRole('group', { name: 'Chart range' }).getByRole('button', { name: '1M', exact: true }).click();
            await comparison.getByText('Observed · 1 matching period', { exact: true }).waitFor();
            assert.doesNotMatch(await comparison.innerText(), /\+10\.00%/);
            assert.deepEqual(reads, ['US:standard:true']);
            await page.getByRole('group', { name: 'Select market' }).getByRole('button', { name: /^(Malaysia|MY)$/ }).click();
            await page.waitForURL(url => url.searchParams.get('market') === 'MY');
            await openHistory();
            await comparison.getByText(/7 of 9 chart dates paired · same band on 5 of 7/).waitFor();
            assert.match(await comparison.innerText(), /FBM KLCI returns/);
            await checkFit('MY');
            await comparison.locator('summary').click();
            assert.equal(await comparison.evaluate(node => node.open), false);
            assert.deepEqual(reads, ['US:standard:true', 'MY:standard:true']);
            assert.deepEqual(errors, []);
            console.log('V10.38 synthetic history passed', width, colorScheme);
        } finally {
            await page.close();
        }
    }
} finally {
    await browser.close();
}
