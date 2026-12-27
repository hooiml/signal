import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { discoveryFixture } from './harness/discover-rankings-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v10105';
const fixture = structuredClone(discoveryFixture);
const { data } = fixture;
const universe = ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST', 'IBM', 'MSFT'];
const current = { date: '2026-11-25', previousDate: '2026-11-24', alignedSymbols: ['AAPL', 'LLY'] };
const prior = { date: '2026-11-24', previousDate: '2026-11-23', alignedSymbols: ['AAPL'] };
data.rankingVersion = 'fixture-v10105';
data.scanCoverage = { universe, checkedSymbols: universe };
data.dailyChanges = { ...current, comparison: null, warningHistory: [] };
data.scanComparison = null;
data.rankHistory = [
    ['2026-11-26T01:00:00Z', current], ['2026-11-25T22:00:00Z', current],
    ['2026-11-25T02:00:00Z', prior], ['2026-11-24T22:00:00Z', prior],
    ['2026-11-23T22:00:00Z'],
].map(([generatedAt, session]) => ({
    generatedAt, session, candidates: [{ symbol: 'AAPL', rank: 1 }, { symbol: 'LLY', rank: 2 }],
    earlyCandidates: [], checkedCandidates: [{ symbol: 'AAPL' }, { symbol: 'LLY' }],
}));

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme, hasTouch: width < 600,
        serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'en-US' });
    try {
        page.setDefaultTimeout(12000);
        const errors = [];
        let requests = 0;
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        await page.clock.setFixedTime(new Date(Date.parse(data.generatedAt) + 60000));
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', '2026-11-26');
        }, theme);
        const platform = v9PlatformReadFixture(origin);
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname.startsWith('/api/')) requests++;
            if (url.pathname === '/api/research/discovery') return route.fulfill({ json: fixture });
            if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: data.generatedAt, rangeDays: 90, timezone: 'UTC', events: [], macroEvents: [],
                warnings: [], discoveryEarnings: [],
            } } });
            return platform(route);
        });
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        const preview = page.getByRole('button', { name: 'Preview AAPL', exact: true });
        await preview.waitFor();
        const before = requests;
        const dialog = page.getByRole('dialog');
        const history = dialog.getByRole('region', { name: 'Rank history' });
        const capture = async step => {
            await history.waitFor();
            await history.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.match(await history.locator('[data-rank-consistency="AAPL"]').innerText(),
                /Ranked in 5 of 5 scans · 2 verified trading sessions · Longest run 5/);
            assert.equal(await history.locator('tbody tr').count(), 5);
            assert.ok(await history.evaluate(el => {
                const bounds = el.getBoundingClientRect();
                const rows = [...el.querySelectorAll('[data-rank-consistency], table')];
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && rows.every((row, i) => {
                        const box = row.getBoundingClientRect();
                        return box.height > 0 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1
                            && row.scrollWidth <= row.clientWidth + 1
                            && (!i || box.top >= rows[i - 1].getBoundingClientRect().bottom - 1);
                    });
            }), `Rank history overlap or overflow at ${width} ${theme} ${step}`);
            await history.screenshot({ path: `${output}/${width}-${theme}-${step}.png` });
        };
        await preview.press('Enter');
        await capture('preview');
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        for (const symbol of ['AAPL', 'LLY']) await page.getByRole('checkbox', { name: 'Compare ' + symbol, exact: true }).check();
        await page.getByRole('group', { name: 'Comparison shortlist' }).getByRole('button', { name: 'Compare shortlist' }).click();
        await dialog.getByText('Full comparison evidence', { exact: true }).press('Enter');
        await capture('shortlist');
        const partial = await history.locator('[data-rank-consistency="LLY"]').innerText();
        assert.match(partial, /Ranked in 5 of 5 scans · Longest run 5/);
        assert.doesNotMatch(partial, /session/i);
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(requests, before, 'Rank history must reuse the loaded scan');
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.105 Preview and Compare shortlist verified trading sessions passed.');
} finally {
    await browser.close();
}
