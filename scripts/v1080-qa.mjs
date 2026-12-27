import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { name, rules, scan } from './harness/v1080-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v1080';
const url = origin + '/v10?view=discover&discover=trending&screen=' + encodeURIComponent(JSON.stringify(rules));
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
        let fixture = scan(0);
        let scans = 0;
        const platform = v9PlatformReadFixture(origin);
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (request.url().includes(name) || request.postData()?.includes(name)) errors.push('Saved name sent');
            if (target.origin !== origin) return route.abort();
            if (target.pathname === '/api/research/discovery') {
                scans++;
                return route.fulfill({ json: fixture });
            }
            if (target.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC',
                events: [], macroEvents: [], warnings: [], discoveryEarnings: [],
            } } });
            return platform(route);
        });
        const bar = page.getByTestId('discover-filter-bar');
        const button = name => bar.getByRole('button', { name, exact: true });
        const changes = bar.locator('[data-screen-changes]');
        const driver = kind => changes.locator(`[data-match-driver="${kind}"]`);
        const cleared = changes.locator('[data-cleared-rule]');
        const waitForVisit = () => page.waitForFunction(([key, date]) =>
            JSON.parse(localStorage.getItem(key))?.current.date === date, [visitKey, fixture.data.generatedAt]);
        const capture = async step => {
            await changes.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.ok(await changes.evaluate(el => {
                const blocks = [...el.querySelectorAll('select, [data-cleared-rule], [data-match-driver]')];
                const bounds = el.getBoundingClientRect();
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && blocks.every((block, index) => {
                        const box = block.getBoundingClientRect();
                        return block.scrollWidth <= block.clientWidth + 1 && box.height > 0
                            && box.left >= bounds.left - 1 && box.right <= bounds.right + 1
                            && (!index || box.top >= blocks[index - 1].getBoundingClientRect().bottom);
                    });
            }), `History overflow or overlap at ${width} ${theme} ${step}`);
            await page.screenshot({ path: `${output}/${width}-${theme}-${step}.png` });
        };

        await page.goto(url, { waitUntil: 'networkidle' });
        await page.locator('[data-scan-row="MSFT"]').waitFor();
        const first = scans;
        assert.ok(first > 0);
        await button('Saved filters').press('Enter');
        await bar.getByLabel('Filter name').fill(name);
        await button('Save filters').click();
        await waitForVisit();
        await changes.filter({ hasText: 'No earlier visit' }).waitFor();
        assert.equal(scans, first);
        // Simulate a saved visit from before input coverage was recorded.
        await page.evaluate(key => {
            const history = JSON.parse(localStorage.getItem(key));
            delete history.current.screens[0].inputGaps;
            localStorage.setItem(key, JSON.stringify(history));
        }, visitKey);
        for (const day of [1, 2]) {
            fixture = scan(day);
            await page.reload({ waitUntil: 'networkidle' });
            await waitForVisit();
        }
        const before = scans;
        await button('Saved filters').press('Enter');
        const baseline = bar.getByLabel('Compare ' + name + ' with an earlier scan');
        await baseline.waitFor();
        assert.equal(await cleared.count(), 1);
        assert.match(await cleared.innerText(), /AAPL cleared Operating margin ≥ 20%\s+19% → 20%/);
        assert.match(await driver('inputs').innerText(), /Filter inputs changed\s+No verified single-rule miss for CAT/);
        assert.match(await driver('ranked').innerText(), /Newly ranked · LLY/);
        assert.match(await driver('coverage').innerText(), /New coverage · NVDA, COST/);
        assert.equal(await driver('unknown').count(), 0);
        await capture('drivers');
        await baseline.press('End');
        await driver('unknown').waitFor();
        assert.equal(await baseline.inputValue(), scan(0).data.generatedAt);
        assert.match(await driver('unknown').innerText(), /Reason unknown · AAPL, LLY, NVDA, CAT, COST/);
        assert.equal(await changes.locator('[data-match-driver]').count(), 1);
        assert.equal(await cleared.count(), 0);
        await capture('legacy');
        await baseline.press('Home');
        await cleared.waitFor();
        assert.ok(!page.url().includes(name));
        await button('Delete ' + name).click();
        await changes.waitFor({ state: 'detached' });
        assert.equal(await page.evaluate(key => localStorage.getItem(key), visitKey), null);
        assert.equal(scans, before, 'Changing the baseline and deleting a saved screen must reuse the scan');
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.80 saved match explanations passed. Inspect ' + output + ' for wrapping and focus.');
} finally {
    await browser.close();
}
