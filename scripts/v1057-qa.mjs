import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { emptyEarningsCalendarFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { earningsFixture } from './qa/v1057-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.origin === base);
const output = '.tmp/v1057';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 400, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        let before = true;
        const date = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if ((request.url() + request.postData()).includes('private-v1057')) errors.push('Imported data left the panel');
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/symbol/AAPL')
                return route.fulfill({ json: earningsFixture(new Date().toISOString(), 'US', before) });
            if (target.pathname === '/api/research/calendar' && target.searchParams.get('ticker') === 'AAPL') {
                const json = emptyEarningsCalendarFixture(request, target);
                if (before) json.data.events.push({
                    id: 'fixture', symbol: 'AAPL', market: 'US', type: 'earnings', title: 'Earnings announcement',
                    detail: 'Before market open · EPS forecast $1.30', source: 'Nasdaq earnings calendar',
                    sourceDate: date, displayDate: date, timezone: 'UTC', freshness: 'scheduled', urgency: 'upcoming',
                    targetHref: '/research?ticker=AAPL&tab=events', earningsTiming: 'pre-market',
                });
                return route.fulfill({ json });
            }
            return fixture(route);
        });
        const panel = page.locator('#v10-earnings-history');
        const summary = panel.locator(':scope > summary');
        const prep = panel.getByRole('region', { name: 'Earnings preparation' });
        const noOverflow = async () => assert.ok(await panel.evaluate(el =>
            el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1));
        await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
        await summary.press('Enter');
        await prep.getByText('Estimated date · ' + date).waitFor();
        const baseline = await prep.innerText();
        assert.match(baseline, /Unconfirmed · EPS forecast \$1\.30/);
        assert.match(baseline, /Last reported fiscal year · 2024-06-30/);
        assert.match(baseline, /Operating margin\s*8%\s*Unchanged/);
        assert.match(baseline, /Revenue growth\s*20%\s*Change unavailable/);
        assert.match(baseline, /Cash conversion\s*100%/);
        assert.doesNotMatch(baseline, /\b(beat|miss|in line)\b/i);
        await noOverflow();
        await panel.screenshot({ path: `${output}/before-${width}-${theme}.png` });

        before = false;
        await page.reload({ waitUntil: 'domcontentloaded' });
        await summary.click();
        await prep.getByText('No estimated date in the next 30 days.').waitFor();
        const after = await prep.innerText();
        assert.match(after, /Last reported fiscal year · 2025-06-30/);
        assert.match(after, /Operating margin\s*-2%\s*-10\.00 pp from 8%/);
        assert.match(after, /Revenue growth\s*11\.1%\s*-8\.90 pp from 20%/);
        assert.match(after, /Cash conversion\s*50%\s*-50\.00 pp from 100%/);
        assert.doesNotMatch(after, /EPS forecast|Issuer release/);
        await prep.locator('summary').press('Space');
        await prep.getByText(/starting with 2023-06-30/).waitFor();
        await noOverflow();
        await panel.screenshot({ path: `${output}/after-${width}-${theme}.png` });

        const input = panel.getByRole('textbox', { name: 'Earnings JSON' });
        await panel.getByRole('button', { name: 'Load example' }).click();
        const local = JSON.parse((await input.inputValue()).replaceAll('US:EXAMPLE', 'US:AAPL'));
        local.receipts = [{ ...local.receipts[2], source: 'private-v1057' }];
        await input.fill(JSON.stringify(local));
        await panel.getByRole('button', { name: 'Review JSON' }).press('Enter');
        const quarter = panel.locator('article');
        await quarter.getByText(/Issuer release · 2026-03-06T21:30:00Z · private-v1057/).waitFor();
        assert.match(await quarter.innerText(), /no comparable pre-release estimate/);
        assert.doesNotMatch(await quarter.innerText(), /Surprise|\b(beat|miss|in line)\b/i);
        await noOverflow();
        await panel.getByRole('button', { name: 'Clear', exact: true }).click();
        assert.equal(await quarter.count(), 0);
        await prep.getByText('Last reported fiscal year · 2025-06-30').waitFor();
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.57 earnings UI passed in both themes at 1280, 375 and 320 px.');
} finally {
    await browser.close();
}
