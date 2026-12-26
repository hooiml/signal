import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { ideaFixture } from './qa/v1051-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1051';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(value => {
            localStorage.setItem('signal-v8-theme-v1', value);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, theme);
        const platform = v9PlatformReadFixture(origin);
        let missing = false;
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname !== '/api/research/symbol/AAPL') return platform(route);
            assert.equal(request.method(), 'GET');
            const json = ideaFixture(new Date().toISOString());
            if (missing) json.data.fundamentals.history.splice(1, 1);
            return route.fulfill({ json });
        });
        const base = origin + '/v10?view=research&market=US&ticker=AAPL&scanRow=AAPL&fromScan=trending&scanMarket=US&idea=';
        const question = page.locator('section[aria-labelledby="v10-idea-question"]');
        const summary = page.getByTestId('v9-research-evidence');
        const visit = async (idea, title, result) => {
            await page.goto(base + idea, { waitUntil: 'domcontentloaded' });
            await question.getByRole('heading', { name: title, exact: true }).waitFor();
            await summary.getByRole('heading', { name: 'Research summary' }).waitFor();
            assert.match(await question.innerText(), result);
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.ok(await question.evaluate(el => el.scrollWidth <= el.clientWidth + 1
                && document.documentElement.scrollWidth <= innerWidth + 1));
            await question.scrollIntoViewIfNeeded();
            await page.screenshot({ path: `${output}/${width}-${theme}-${missing ? 'missing' : idea}.png` });
        };
        const quality = 'Did cash flow keep up with earnings?';
        await visit('quality', quality, /earnings fell \(1 → 0.5\)/);
        assert.match(await question.innerText(), /2024-06-30 → 2025-06-30/);
        await question.getByRole('link', { name: 'Profit and free cash flow' }).press('Enter');
        await page.waitForFunction(() => document.activeElement?.id === 'v9-profit-title');
        const table = page.locator('table[aria-labelledby="v9-profit-title"]');
        for (const end of ['2024-06-30', '2025-06-30']) {
            const row = table.getByRole('row').filter({ hasText: end });
            await row.getByRole('link', { name: /SEC EDGAR/ }).waitFor();
            assert.match(await row.innerText(), /Operating cash flow/);
        }
        await page.goBack();
        await question.getByRole('link', { name: 'Sources & coverage' }).click();
        await page.locator('[data-research-panel="sources"]').getByText('SEC EDGAR, Yahoo Finance').waitFor();
        await visit('improving', 'Did business results improve too?', /Revenue rose.*Net income fell/);
        await question.getByRole('link', { name: 'Reported financial history' }).click();
        await page.waitForFunction(() => document.activeElement?.id === 'v10-reported-revenue'
            && document.activeElement.closest('details')?.open);
        await page.getByRole('region', { name: 'Reported financial history' }).getByRole('table').waitFor();
        for (const year of ['25', '24']) {
            const target = 'https://www.sec.gov/Archives/edgar/data/320193/0000320193' + year + '000001/0000320193-' + year + '-000001-index.html';
            await page.getByRole('region', { name: 'Reported financial history' }).locator('a[href="' + target + '"]').waitFor();
        }
        await visit('emerging', 'Is the price trend broadening?', /broadened.*0 of 2.*1 of 2/);
        await question.getByRole('link', { name: 'Chart & technicals' }).press('Enter');
        await page.locator('[data-research-panel="technicals"]').getByRole('heading', { name: 'Chart & technicals' }).waitFor();
        assert.match(await page.getByRole('region', { name: 'Trend evidence' }).innerText(), /50-day SMA 100.*200-day SMA 108/);
        missing = true;
        await visit('quality', quality, /preceding annual period is missing/);
        for (const url of [base.replace('scanRow=AAPL', 'scanRow=MSFT'), base.replace('/v10?', '/v9?')]) {
            await page.goto(url + 'quality', { waitUntil: 'domcontentloaded' });
            await summary.waitFor();
            assert.equal(await question.count(), 0);
        }
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.51 guest Research idea browser checks passed.');
} finally {
    await browser.close();
}
