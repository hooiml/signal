import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { name, rules, scan } from './harness/v1091-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const url = origin + '/v10?view=discover&discover=trending&screen=' + encodeURIComponent(JSON.stringify(rules));
const output = '.tmp/v1091';
const visitKey = 'signal-discover-visits-v1-trending';

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 600,
        colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    try {
        page.setDefaultTimeout(12000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, theme);
        const platform = v9PlatformReadFixture(origin);
        let fixture = scan(0);
        let requests = 0;
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (request.url().includes(name) || request.postData()?.includes(name)) errors.push('Saved filter name sent');
            if (target.origin !== origin) return route.abort();
            if (target.pathname.startsWith('/api/')) requests++;
            if (target.pathname === '/api/research/discovery') return route.fulfill({ json: fixture });
            if (target.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC',
                events: [], macroEvents: [], warnings: [], discoveryEarnings: [],
            } } });
            return platform(route);
        });
        const bar = page.getByTestId('discover-filter-bar');
        const button = label => bar.getByRole('button', { name: label, exact: true });
        const changes = bar.locator('[data-screen-changes]');
        const exit = symbol => changes.locator(`[data-screen-exit="${symbol}"]`);
        const waitForVisit = () => page.waitForFunction(([key, date]) =>
            JSON.parse(localStorage.getItem(key))?.current.date === date, [visitKey, fixture.data.generatedAt]);
        const capture = async step => {
            await exit('AAPL').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.ok(await changes.evaluate(el => {
                const bounds = el.getBoundingClientRect();
                const rows = [...el.querySelectorAll('[data-screen-exit]')];
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && rows.length === 4 && rows.every((row, i) => {
                        const box = row.getBoundingClientRect();
                        const button = row.querySelector('button').getBoundingClientRect();
                        const ticker = row.querySelector('b').getBoundingClientRect();
                        return box.left >= bounds.left - 1 && box.right <= bounds.right + 1
                            && button.left >= box.left - 1 && button.right <= box.right + 1 && button.height >= 36
                            && (button.top >= ticker.bottom - 1 || button.left >= ticker.right)
                            && (!i || box.top >= rows[i - 1].getBoundingClientRect().bottom - 1);
                    });
            }), `Exit layout at ${width} ${theme} ${step}`);
            await page.screenshot({ path: `${output}/${width}-${theme}-${step}.png` });
        };

        await page.goto(url, { waitUntil: 'networkidle' });
        await page.locator('[data-scan-row="MSFT"]').waitFor();
        await button('Saved filters').press('Enter');
        await bar.getByLabel('Filter name').fill(name);
        await button('Save filters').click();
        await waitForVisit();
        for (const day of [1, 2]) {
            fixture = scan(day);
            await page.reload({ waitUntil: 'networkidle' });
            await waitForVisit();
        }
        await button('Saved filters').press('Enter');
        const baseline = bar.getByLabel('Compare ' + name + ' with an earlier scan');
        await baseline.waitFor();
        const before = requests;
        const history = () => page.evaluate(key => localStorage.getItem(key), visitKey);
        const stored = await history();
        const why = button(`Why it left for AAPL in ${name}`);
        assert.equal(await why.getAttribute('aria-expanded'), 'false');
        assert.doesNotMatch(await exit('AAPL').innerText(), /19%/);
        await why.press('Enter');
        assert.equal(await why.getAttribute('aria-expanded'), 'true');
        assert.ok(await why.evaluate(el => el === document.activeElement && document.getElementById(el.getAttribute('aria-controls'))?.checkVisibility()));
        assert.match(await exit('AAPL').innerText(), /19% now · Operating margin ≥ 20%/);
        assert.doesNotMatch(await exit('AAPL').innerText(), /→/);
        const ranked = button(`Why it left for LLY in ${name}`);
        if (width < 600) await ranked.tap();
        else await ranked.click();
        assert.match(await exit('LLY').innerText(), /Checked but no longer ranked/);
        await button(`What’s missing for NVDA in ${name}`).press('Space');
        assert.match(await exit('NVDA').innerText(), /lacks a required reading/);
        await capture('exits');
        await baseline.press('End');
        await button(`What’s missing for AAPL in ${name}`).press('Enter');
        assert.equal(await baseline.inputValue(), scan(0).data.generatedAt);
        assert.match(await exit('AAPL').innerText(), /partial scan cannot confirm an exit/);
        assert.doesNotMatch(await changes.innerText(), /Why it left|Stopped matching|Left the ranked list/);
        await capture('partial');
        await baseline.press('Home');
        assert.equal(await why.getAttribute('aria-expanded'), 'false');
        assert.equal(await history(), stored);
        assert.ok(!page.url().includes(name));
        assert.equal(requests, before, 'Exit details and baseline selection must reuse local readings');
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.91 screen exit disclosures passed. Inspect ' + output + ' for wrapping and focus.');
} finally {
    await browser.close();
}
