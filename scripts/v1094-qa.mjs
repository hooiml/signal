import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { isolatedSnapshot } from './harness/research-improvements-regression.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { rules, scan } from './harness/v1080-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v1094';
const url = origin + '/v10?view=discover&discover=trending&screen=' + encodeURIComponent(JSON.stringify(rules));
const name = 'LocalConsistency94';
const preset = { name, sector: 'all', lowRiskOnly: false, hideSaved: false, rules };
const visitKey = 'signal-discover-visits-v1-trending';
const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { screenVisit, nextVisits, readVisits } = load('src/lib/research/discovery-screen-visits.ts');
const fixture = scan(2);
// Seed four prior scans, including a legacy miss without input coverage. The page records the fifth.
const history = [0, 1, 2, 2].map((day, index) => {
    const data = parseDiscoveryResponseV6(scan(day));
    if (day === 2) data.generatedAt = new Date(Date.parse(data.generatedAt) - (4 - index) * 3600000).toISOString();
    const visit = screenVisit(data, [...data.candidates, ...data.contenders], [preset]);
    if (!index) {
        delete visit.screens[0].inputGaps;
        delete visit.screens[0].misses;
    }
    return visit;
}).reduce(nextVisits, null);
assert.deepEqual(readVisits(JSON.stringify(history)), history);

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
        await page.addInitScript(({ theme, visitKey, preset, history }) => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
            localStorage.setItem('signal-discover-filters-v1', JSON.stringify([preset]));
            localStorage.setItem(visitKey, JSON.stringify(history));
        }, { theme, visitKey, preset, history });
        const platform = v9PlatformReadFixture(origin);
        let requests = 0;
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (request.url().includes(name) || request.postData()?.includes(name)) errors.push('Saved name sent');
            if (target.origin !== origin) return route.abort();
            if (target.pathname.startsWith('/api/')) requests++;
            if (target.pathname === '/api/research/discovery') return route.fulfill({ json: fixture });
            if (target.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC',
                events: [], macroEvents: [], warnings: [], discoveryEarnings: [],
            } } });
            return platform(route);
        });
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.waitForFunction(([key, date]) => JSON.parse(localStorage.getItem(key))?.current.date === date,
            [visitKey, fixture.data.generatedAt]);
        const bar = page.getByTestId('discover-filter-bar');
        const button = name => bar.getByRole('button', { name, exact: true });
        const panel = bar.locator('[data-match-consistency]');
        const stock = panel.getByLabel('Match consistency for ' + name);
        const counts = panel.getByRole('status');
        const toggle = panel.getByRole('button');
        const capture = async step => {
            await panel.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.ok(await panel.evaluate(el => {
                const bounds = el.getBoundingClientRect();
                const parts = [...el.querySelectorAll('select, [role=status], button, span:not([hidden])[id] > span')];
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && parts.every((part, i) => {
                        const box = part.getBoundingClientRect();
                        return box.height > 0 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1
                            && part.scrollWidth <= part.clientWidth + 1
                            && (!i || box.top >= parts[i - 1].getBoundingClientRect().bottom - 1);
                    });
            }), `History overflow or overlap at ${width} ${theme} ${step}`);
            await page.screenshot({ path: `${output}/${width}-${theme}-${step}.png` });
        };

        const before = requests;
        await button('Saved filters').press('Enter');
        await stock.waitFor();
        assert.equal(await stock.inputValue(), 'AAPL');
        const expected = '3 matches from 4 verified scans · 1 unknown';
        assert.equal(await counts.innerText(), expected);
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        assert.doesNotMatch(await panel.innerText(), /UTC/);
        await capture('summary');
        await bar.getByLabel('Compare ' + name + ' with an earlier scan').press('End');
        assert.equal(await counts.innerText(), expected);
        await toggle.press('Enter');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        assert.equal((await panel.innerText()).match(/UTC/g)?.length, 5);
        assert.match(await panel.innerText(), /Did not match[\s\S]+Unknown \(incomplete evidence\)/);
        await capture('details');
        await stock.selectOption('LLY');
        assert.equal(await counts.innerText(), '3 matches from 3 verified scans · 2 unknown');
        assert.match(await panel.innerText(), /Unknown \(unranked\)/);
        await stock.selectOption('MSFT');
        assert.equal(await counts.innerText(), '5 matches from 5 verified scans · 0 unknown');
        await toggle.press('Space');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        assert.ok(await toggle.evaluate(el => document.activeElement === el));
        assert.equal(requests, before, 'Inspecting scan history should reuse the loaded data');
        await button('Remove Score ≥ 80').click();
        await button('Update ' + name + ' with applied filters').click();
        await bar.locator('[data-screen-changes]').filter({ hasText: 'No earlier visit' }).waitFor();
        assert.equal(await panel.count(), 0);
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.94 saved screen history passed. Inspect ' + output + ' for wrapping and focus.');
} finally {
    await browser.close();
}
