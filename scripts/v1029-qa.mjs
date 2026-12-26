import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(origin);
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.origin === origin);
const output = '.tmp/v1029';
await mkdir(output, { recursive: true });
const rates = {
    opr_pct: 2.75, opr_report_date: '2025-07-09', report_date: '2025-08-15',
    myor_pct: 2.75, mgs_3y_pct: 3.15, mgs_10y_pct: 3.55, curve_spread_pct: 0.4,
    short_term_bill_3m_pct: null, short_term_bill_name: null,
    source_url: 'https://financialmarkets.bnm.gov.my/benchmark-yields',
};
const months = [
    { date: '2025-08-01', division: 'overall', inflation_yoy: 1.9, inflation_mom: -0.1 },
    { date: '2025-07-01', division: 'overall', inflation_yoy: 1.6, inflation_mom: 0 },
];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const [width, colorScheme] of [[1280, 'light'], [320, 'dark']]) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, serviceWorkers: 'block', reducedMotion: 'reduce' });
        page.setDefaultTimeout(12000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const mobile = width === 320;
        const fixture = v9PlatformReadFixture(origin, { onScore(key, json) {
            if (key.startsWith('MY:')) json.data.metadata.market_context = { market: 'MY', malaysia_rates: mobile ? null : rates };
        } });
        let reads = 0;
        await page.route('**/*', async route => {
            const target = new URL(route.request().url());
            if (target.origin !== origin) return route.abort();
            if (target.pathname === '/api/signals/malaysia-inflation') {
                reads++;
                return route.fulfill({ json: { months: mobile && reads === 1 ? [] : months } });
            }
            if (!await fulfillPulseCalendarRead(route)) await fixture(route);
        });
        const visit = market => page.goto(origin + '/v10?view=market&market=' + market + '&mode=standard&enableSocial=true',
            { waitUntil: 'domcontentloaded' });
        await visit('MY');
        const panel = page.getByTestId('malaysia-context');
        const summary = panel.locator('summary');
        await summary.waitFor();
        assert.equal(reads, 0);
        const score = page.getByTestId('connected-score').first();
        const before = await score.innerText();
        await summary.press('Enter');
        if (mobile) {
            await panel.getByText('Inflation history unavailable.', { exact: false }).waitFor();
            assert.match(await panel.innerText(), /Policy rate and bond yields unavailable/);
            await panel.getByRole('button', { name: 'Retry' }).click();
        } else {
            assert.match(await panel.innerText(), /2\.75%.*9 Jul 2025.*3Y 3\.15%.*10Y 3\.55%.*15 Aug 2025/s);
        }
        await panel.locator('table').waitFor();
        assert.equal(await panel.locator('tbody tr').count(), 12);
        assert.match(await panel.innerText(), /1\.9% year on year, up 0\.3 percentage points/);
        assert.match(await panel.locator('tbody tr').first().innerText(), /Aug 2025\s+1\.9%\s+-0\.1%/);
        assert.equal(await panel.getByText('CC BY 4.0').getAttribute('href'), 'https://creativecommons.org/licenses/by/4.0/');
        assert.equal(await score.innerText(), before);
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
        assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1));
        await panel.screenshot({ path: output + '/' + width + '-' + colorScheme + '.png' });
        await summary.click();
        await summary.click();
        await panel.locator('table').waitFor();
        await visit('US');
        await page.getByTestId('pulse-regime').waitFor();
        assert.equal(await panel.count(), 0);
        assert.equal(reads, mobile ? 2 : 1);
        assert.deepEqual(errors, []);
        await page.close();
    }
} finally {
    await browser.close();
}
console.log('V10.29 Malaysia inflation and BNM fixture checks passed.');
