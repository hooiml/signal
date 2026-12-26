import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { discoveryFixture } from './harness/discover-rankings-fixture.mjs';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1049';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], requests = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(theme => localStorage.setItem('signal-v8-theme-v1', theme), colorScheme);
        const platform = v9PlatformReadFixture(base);
        const classifiedAt = new Date(Date.now() - 86_400_000).toISOString();
        let state = 'missing';
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== base) return route.abort();
            if (url.pathname === '/api/research/discovery') return route.fulfill({ json: discoveryFixture });
            if (url.pathname === '/api/research/calendar' && !url.searchParams.has('ticker')) {
                assert.equal(route.request().method(), 'POST');
                return route.fulfill({ json: { success: true, data: { generatedAt: new Date().toISOString(),
                    rangeDays: 30, timezone: 'UTC', events: [], macroEvents: [], warnings: [] } } });
            }
            if (url.pathname !== '/api/research/symbol/AAPL') return platform(route);
            requests.push(url.searchParams.get('classification'));
            const response = structuredClone(researchSnapshotFixture);
            const { data } = response;
            data.fetchedAt = new Date().toISOString();
            data.quote.instrumentType = 'EQUITY';
            data.quote.observedAt = data.fetchedAt;
            data.quote.classification = state === 'missing' ? null : {
                source: 'Yahoo Finance', sector: 'Technology', industry: 'Hardware',
                instrumentType: state === 'mismatch' ? 'ETF' : 'EQUITY',
                retrievedAt: state === 'expired' ? new Date(Date.now() - 3 * 86_400_000).toISOString() : classifiedAt,
            };
            data.valuation.priceEarnings = state === 'ready' ? 23.4 : 91.7;
            return route.fulfill({ json: response });
        });
        const capture = async name => {
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            await page.screenshot({ path: `${output}/${width}-${colorScheme}-${name}.png` });
        };
        const scan = page.locator('[data-research-scan]');
        const summary = page.getByTestId('v9-research-evidence');
        const notice = page.getByRole('alert').filter({ hasText: 'Listing check incomplete' });
        const blocked = async pattern => {
            await notice.waitFor();
            assert.match(await notice.innerText(), pattern);
            await summary.waitFor();
            assert.equal(await summary.getAttribute('data-status'), 'unsupported');
            assert.doesNotMatch(await summary.innerText(), /91\.7|23\.4|annual P\/E/);
        };
        await page.goto(base + '/v10?view=discover&market=MY&discover=trending&sector=Technology&lowRisk=1',
            { waitUntil: 'domcontentloaded' });
        if (width < 600) {
            await page.getByRole('button', { name: 'Preview AAPL' }).click();
            await page.getByRole('button', { name: /Open full research/ }).click();
        } else {
            await page.getByRole('button', { name: 'Open AAPL research' }).press('Enter');
        }
        await blocked(/No usable classification/);
        assert.doesNotMatch(await notice.innerText(), /Last verified/);
        assert.ok((await scan.innerText()).includes(discoveryFixture.data.candidates[0].reasons[0]));
        assert.equal(await scan.locator('time').getAttribute('datetime'), discoveryFixture.data.generatedAt);
        assert.deepEqual(requests, [null]);
        const researchUrl = page.url();
        await capture('missing');
        state = 'ready';
        await notice.getByRole('button', { name: 'Retry listing check' }).press('Enter');
        await summary.getByText(/23\.4× annual P\/E/).waitFor();
        assert.deepEqual(requests, [null, 'retry']);
        assert.equal(await notice.count(), 0);
        await scan.waitFor();
        await capture('recovered');
        state = 'mismatch';
        await page.locator('summary').filter({ hasText: /^Details$/ }).first().click();
        await page.getByRole('button', { name: 'Refresh snapshot' }).click();
        await blocked(/quote reports EQUITY.*listing reports ETF/);
        assert.ok((await notice.innerText()).includes('Last verified classification · ' + classifiedAt.slice(0, 10)));
        await capture('mismatch');
        await page.getByRole('link', { name: 'Return to filtered scan' }).click();
        await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview AAPL');
        const returned = new URL(page.url()).searchParams;
        for (const [key, value] of Object.entries({ market: 'MY', sector: 'Technology', lowRisk: '1', scanRow: 'AAPL' })) {
            assert.equal(returned.get(key), value);
        }
        state = 'expired';
        await page.goto(researchUrl + '&idea=quality&reason=forged', { waitUntil: 'domcontentloaded' });
        await blocked(/classification expired/);
        assert.equal(await scan.count(), 0);
        assert.deepEqual(requests, [null, 'retry', null, null]);
        await capture('expired');
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.49 fixture scan, listing recovery and filtered return checks passed.');
} finally {
    await browser.close();
}
