import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { name, rules, scan } from './harness/v1066-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v1066';
const url = origin + '/v10?view=discover&discover=trending&screen=' + encodeURIComponent(JSON.stringify(rules));

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: width < 600 });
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
        const fallback = v9PlatformReadFixture(origin);
        let fixture = scan(0);
        let scans = 0;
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
            return fallback(route);
        });
        const bar = page.getByTestId('discover-filter-bar');
        const button = name => bar.getByRole('button', { name, exact: true });
        const changes = bar.locator('[data-screen-changes]');
        const cleared = changes.locator('[data-cleared-rule]');
        const waitForVisit = () => page.waitForFunction(date => {
            const history = JSON.parse(localStorage.getItem('signal-discover-visits-v1-trending'));
            return history?.current.date === date;
        }, fixture.data.generatedAt);
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.locator('[data-scan-row="MSFT"]').waitFor();
        const initial = scans;
        await button('Saved filters').press('Enter');
        await bar.getByLabel('Filter name').fill(name);
        await button('Save filters').click();
        await waitForVisit();
        await changes.filter({ hasText: 'No earlier visit' }).waitFor();
        assert.equal(scans, initial);
        for (const day of [1, 2]) {
            fixture = scan(day);
            await page.reload({ waitUntil: 'networkidle' });
            await waitForVisit();
        }
        const before = scans;
        await button('Saved filters').press('Enter');
        const baseline = bar.getByLabel('Compare ' + name + ' with an earlier scan');
        await baseline.waitFor();
        assert.equal(await cleared.count(), 2);
        assert.match(await changes.innerText(), /Missing observations · NVDA/);
        assert.match(await changes.innerText(), /No verified single-rule miss for CAT/);
        assert.match(await cleared.first().innerText(), /AAPL cleared Operating margin ≥ 20%\s+19% → 20%/);
        assert.match(await cleared.last().innerText(), /LLY cleared Operating margin ≥ 20%\s+19.5% → 21%/);
        await baseline.press('End');
        await cleared.filter({ hasText: '18% → 21%' }).waitFor();
        assert.equal(await baseline.inputValue(), scan(0).data.generatedAt);
        assert.ok(!page.url().includes(name));
        await changes.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        assert.ok(await changes.evaluate(el => {
            const blocks = [...el.querySelectorAll('[data-cleared-rule]')];
            const bounds = el.getBoundingClientRect();
            return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                && blocks.every((block, index) => {
                    const box = block.getBoundingClientRect();
                    return block.scrollWidth <= block.clientWidth + 1 && box.left >= bounds.left - 1
                        && box.right <= bounds.right + 1 && box.height > 0
                        && (!index || box.top >= blocks[index - 1].getBoundingClientRect().bottom);
                });
        }));
        await page.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        await button('Remove Score ≥ 80').click();
        await button('Update ' + name + ' with applied filters').click();
        await changes.filter({ hasText: 'No earlier visit' }).waitFor();
        assert.equal(await cleared.count(), 0);
        await button('Delete ' + name).click();
        await changes.waitFor({ state: 'detached' });
        assert.equal(await page.evaluate(() => localStorage.getItem('signal-discover-visits-v1-trending')), null);
        assert.equal(scans, before);
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.66 saved screen transitions passed. Inspect ' + output + ' for wrapping and focus.');
} finally {
    await browser.close();
}
