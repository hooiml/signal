import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { discoveryFixture } from './harness/discover-rankings-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1052';
const fixture = structuredClone(discoveryFixture);
const { data } = fixture;
const universe = ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST', 'IBM', 'MSFT'];
data.rankingVersion = 'fixture-v1052';
data.scanCoverage = { universe, checkedSymbols: universe };
const coverage = [...data.candidates, ...data.contenders].map(({ symbol, risk, sector }) => ({ symbol, risk, sector }));
const ranks = symbols => symbols.map((symbol, i) => ({ ...coverage.find(row => row.symbol === symbol), rank: i + 1 }));
data.rankHistory = Array.from({ length: 5 }, (_, i) => ({
    generatedAt: new Date(Date.parse(data.generatedAt) - (i + 1) * 3600000).toISOString(),
    candidates: ranks(i === 0 ? ['AAPL'] : i === 4 ? ['LLY'] : ['AAPL', 'NVDA', 'CAT']),
    earlyCandidates: ranks(['NVDA']),
    checkedCandidates: coverage.filter(row => !(i === 0 && row.symbol === 'NVDA') && !(i === 1 && row.symbol === 'LLY')),
}));
const prior = data.rankHistory[0];
data.scanComparison = {
    previousGeneratedAt: prior.generatedAt, candidates: prior.candidates, earlyCandidates: prior.earlyCandidates,
    previousScannedSymbols: prior.checkedCandidates.map(row => row.symbol), currentScannedSymbols: universe, partialCoverage: true,
};

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, hasTouch: width < 600,
            serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [];
        let scans = 0;
        page.on('pageerror', error => errors.push(error.message));
        await page.clock.setFixedTime(new Date(Date.parse(data.generatedAt) + 60000));
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', '2026-11-26');
        }, colorScheme);
        const platform = v9PlatformReadFixture(origin);
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname !== '/api/research/discovery') return platform(route);
            scans++;
            return route.fulfill({ json: fixture });
        });
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        const preview = page.getByRole('button', { name: 'Preview AAPL', exact: true });
        const compare = page.getByRole('button', { name: 'Compare', exact: true });
        await preview.waitFor();
        const before = scans;
        const dialog = page.getByRole('dialog');
        const history = dialog.getByRole('region', { name: 'Rank history' });
        const summary = symbol => history.locator(`[data-rank-consistency="${symbol}"]`);
        const capture = async step => {
            await history.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            for (const element of [dialog, history]) assert.ok(await element.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
            await history.screenshot({ path: `${output}/${width}-${colorScheme}-${step}.png` });
        };
        await preview.press('Enter');
        assert.match(await summary('AAPL').innerText(), /Ranked in 5 of 5 scans · Longest run 5/);
        assert.equal(await history.locator('tbody tr').count(), 5);
        await capture('preview');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview AAPL');
        await compare.press('Space');
        assert.match(await summary('AAPL').innerText(), /Ranked in 5 of 5 scans/);
        assert.match(await summary('LLY').innerText(), /Ranked in 1 of 5 scans · Longest run 1\s+New entrant since the previous scan\s+3 checked but unranked · 1 with unknown coverage/);
        await capture('compare');
        const second = dialog.getByLabel('Second candidate');
        await second.selectOption('NVDA');
        const unknown = await summary('NVDA').innerText();
        assert.match(unknown, /Ranked in 4 of 5 scans · Longest run 3\s+1 with unknown coverage/);
        assert.doesNotMatch(unknown, /New entrant|Re-entered|unranked/);
        await second.selectOption('CAT');
        assert.match(await summary('CAT').innerText(), /Re-entered since the previous scan/);
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(scans, before, 'Opening and changing the history must reuse the displayed scan');
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.52 Discover rank consistency browser checks passed.');
} finally {
    await browser.close();
}
