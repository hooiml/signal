import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { pullbackFixture } from './harness/v1054-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1054';
await mkdir(output, { recursive: true });

async function verify(browser, width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width < 600, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    const requests = [];
    const fixture = pullbackFixture();
    const platform = v9PlatformReadFixture(origin);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
    }, theme);
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) requests.push(url.pathname);
        if (url.pathname === '/api/research/discovery') return route.fulfill({ json: fixture });
        if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
            generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC', events: [], macroEvents: [],
            warnings: [], discoveryEarnings: [],
        } } });
        return platform(route);
    });
    try {
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        const screen = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Quality pullbacks' }) });
        const summary = screen.locator('summary');
        const ranks = () => page.locator('[data-scan-row]').evaluateAll(rows => rows.map(row => [row.dataset.scanRow, row.value]));
        await summary.waitFor();
        assert.equal(await screen.getAttribute('open'), null);
        const before = requests.length;
        const initial = await ranks();
        assert.equal(initial.length, 4);
        if (width < 600) await summary.tap();
        else await summary.press('Enter');
        const preview = screen.getByRole('button', { name: 'Preview pullback for AAPL' });
        await preview.waitFor();
        assert.equal(await screen.getByRole('button').count(), 1);
        assert.match(await screen.innerText(), /2\/4 measured · 1 match/);
        assert.match(await screen.innerText(), /−5\.0% from \$100\.00 on 2026-11-18 to \$95\.00 on 2026-11-25/);
        assert.match(await screen.innerText(), /Revenue fell · 20-day peak volume vs. average 5×/);
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.ok(await screen.evaluate(el => document.documentElement.scrollWidth <= innerWidth + 1
            && el.scrollWidth <= el.clientWidth + 1 && el.querySelector('button').getBoundingClientRect().height >= 44));
        await screen.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await screen.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        await preview.press('Enter');
        await page.getByTestId('discover-rank-context').getByText('Why it ranks #1').waitFor();
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview pullback for AAPL');
        assert.deepEqual(await ranks(), initial);
        await page.getByLabel('Filter by sector').selectOption('Healthcare');
        await screen.getByText(/1\/1 measured · 0 matches/).waitFor();
        await page.getByLabel('Filter by sector').selectOption('all');
        await preview.waitFor();
        await page.locator('[data-scan-group="contenders"]').click();
        await screen.getByText(/0\/1 measured · Insufficient evidence/).waitFor();
        await summary.press('Space');
        await screen.locator('p').first().waitFor({ state: 'hidden' });
        assert.deepEqual(requests.slice(before), []);
        assert.deepEqual(errors, []);
        console.log('Passed V10.54', width, theme);
    } finally { await context.close(); }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375]) for (const theme of ['light', 'dark']) await verify(browser, width, theme);
} finally { await browser.close(); }
