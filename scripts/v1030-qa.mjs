import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { discoveryFixture } from './harness/discover-rankings-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = new URL(process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000');
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname));
const output = '.tmp/v1030';
const fixture = structuredClone(discoveryFixture);
const { data } = fixture;
const universe = ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST', 'IBM', 'MSFT'];
data.rankingVersion = 'fixture-v1030';
data.scanCoverage = { universe, checkedSymbols: universe };
const growth = { AAPL: 4, LLY: 10, NVDA: null, CAT: 12, COST: 1 };
for (const row of [...data.candidates, ...data.contenders, ...data.emergingCandidates]) {
    const values = { revenueGrowthPercent: growth[row.symbol], grossMarginPercent: 40, operatingMarginPercent: 15,
        freeCashFlow: 100, debt: 80, cash: 90, shareChangePercent: 0 };
    row.qualityCoverage = {
        availableCount: Object.values(values).filter(value => value !== null).length,
        checks: Object.entries(values).map(([key, value]) => ({
            key, value, reportingPeriods: value === null ? [] : ['2025-12-31'],
            missingReason: value === null ? 'Growth unavailable' : null,
        })),
    };
}

async function run(browser, width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width < 600, reducedMotion: 'reduce', serviceWorkers: 'block' });
    try {
        const fallback = v9PlatformReadFixture(base.origin);
        let scans = 0;
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== base.origin) return route.abort();
            if (url.pathname === '/api/research/discovery') {
                scans++;
                return route.fulfill({ json: fixture });
            }
            if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC', events: [], macroEvents: [],
                warnings: [], discoveryEarnings: [],
            } } });
            return fallback(route);
        });
        await context.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(base.origin + '/v10?view=discover&discover=trending', { waitUntil: 'networkidle' });
        const bar = page.getByTestId('discover-filter-bar');
        const button = name => bar.getByRole('button', { name, exact: true });
        const save = async name => {
            await bar.getByLabel('Filter name').fill(name);
            await button('Save filters').click();
            await bar.getByText('Saved ' + name + '.', { exact: true }).waitFor();
        };
        const checkLayout = async (locator, step) => {
            assert.ok(await locator.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            await locator.screenshot({ path: output + '/' + width + '-' + theme + '-' + step + '.png' });
        };
        const pick = page.getByRole('checkbox', { name: 'Compare LLY', exact: true });
        await pick.check();
        const before = scans;
        await button('Saved filters').click();
        await save('All');
        await button('Saved filters').click();
        await bar.getByRole('button', { name: /^(More filters|Filters)/ }).click();
        const form = bar.getByRole('form', { name: 'Screen criteria' });
        await form.getByText('Fundamentals and custom weights').click();
        await form.locator('[name=minRevenueGrowth]').fill('5.5');
        await form.locator('[name=minCustomScore]').fill('86');
        await button('Apply filters').click();
        await form.getByRole('alert').waitFor();
        await form.locator('[name=trendWeight]').fill('25');
        await form.getByText('Quality weight 75%').waitFor();
        await checkLayout(form, 'criteria');
        await button('Apply filters').click();
        await bar.getByText(/Custom scores across ranked groups.*LLY 88/).waitFor();
        await bar.getByText(/1 ranked stock lacks required evidence/).waitFor();
        const rows = page.locator('[data-scan-row]');
        assert.deepEqual(await rows.evaluateAll(items => items.map(item => [item.dataset.scanRow, item.value])), [['LLY', 2]]);
        assert.ok(await pick.isChecked());
        await button('Saved filters').click();
        await save('Weighted');
        await bar.getByLabel('Compare Weighted on this scan').selectOption('All');
        await bar.getByText(/All only · AAPL, CAT, COST/).waitFor();
        assert.match(await bar.innerText(), /Both · LLY/);
        await checkLayout(bar, 'comparison');
        await button('Remove 25% trend / 75% quality ≥ 86').press('Enter');
        await button('Reset all filters').click();
        await page.waitForURL(url => !url.searchParams.has('screen'));
        await button('Apply Weighted').click();
        await bar.getByText(/Custom scores across ranked groups.*LLY 88/).waitFor();
        assert.ok(await pick.isChecked());
        assert.equal(scans, before);
        assert.deepEqual(errors, []);
    } finally {
        await context.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
    for (const width of [1280, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.30 Discover screens passed. Inspect ' + output + ' for layout.');
} finally {
    await browser.close();
}
