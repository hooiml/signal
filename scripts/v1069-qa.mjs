import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { bursaAnnualFixture } from './qa/v1069-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v1069';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const platform = v9PlatformReadFixture(origin);
        const errors = [], reads = [];
        const now = Date.now();
        let scenario = 'complete';
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
        page.on('requestfailed', req => {
            if (req.url().startsWith(origin + '/api/')) errors.push(req.url());
        });
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, colorScheme);
        await page.route('**/*', route => {
            const request = route.request(), url = new URL(request.url());
            if (url.origin !== origin) return route.abort();
            if (/^\/api\/research\/(discovery|quotes|search|watchlist)/.test(url.pathname)) errors.push(url.href);
            if (!url.pathname.startsWith('/api/research/symbol/')) return platform(route);
            const symbol = url.pathname.split('/').at(-1);
            reads.push(symbol);
            if (url.search !== '?market=MY&benchmark=defer' || request.method() !== 'GET') errors.push(url.href);
            const json = bursaAnnualFixture(symbol, now);
            if (symbol === '6742' && scenario === 'partial') json.data.fundamentals.cash = null;
            if (symbol === '6742' && scenario === 'mismatch') json.data.quote.classification.industry = 'Utilities - Diversified';
            if (symbol === '6742' && scenario === 'quote-gap') json.data.quote.observedAt = new Date(now - 60_000 - 86_400_000).toISOString();
            return route.fulfill({ json });
        });
        await page.goto(origin + '/v10?view=discover&market=MY&discover=malaysia', { waitUntil: 'networkidle' });
        const region = page.getByRole('region', { name: 'Malaysian listings' });
        const sector = region.getByRole('combobox', { name: 'Browse by sector' });
        const compare = region.getByRole('button', { name: 'Compare in MYR' });
        const refresh = region.getByRole('button', { name: 'Refresh comparison' });
        const report = region.getByRole('region', { name: 'Annual financials' });
        const table = report.getByRole('table');
        const capture = async (name, codes) => {
            assert.deepEqual(reads.splice(0).sort(), codes);
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            assert.ok(await region.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
            assert.ok(await report.evaluate(el => [el, ...el.querySelectorAll('table, th, td')]
                .every(node => node.scrollWidth <= node.clientWidth + 1)));
            await page.screenshot({ path: `${output}/${width}-${colorScheme}-${name}.png`, fullPage: true });
        };
        await sector.selectOption({ label: 'Utilities' });
        await compare.waitFor();
        assert.deepEqual(reads, []);
        await compare.press('Enter');
        await report.getByText(/3 of 3 measures comparable.*2024-12-31/).waitFor();
        await report.getByText(/Year ended 2025-12-31/).waitFor();
        for (const row of [/5347.*6742/, /Revenue growth.*12%.*-5%/, /Operating margin.*10%.*-2%/, /Debt \/ cash.*0\.00×.*3\.00×/]) {
            await table.getByRole('row').filter({ hasText: row }).waitFor();
        }
        await capture('utilities', ['5347', '6742']);
        scenario = 'partial';
        await refresh.click();
        await report.getByText(/2 of 3 measures comparable/).waitFor();
        await table.getByRole('row').filter({ hasText: /Debt \/ cash.*Unavailable/ }).waitFor();
        await capture('partial', ['5347', '6742']);
        scenario = 'mismatch';
        await refresh.click();
        await report.getByText(/Industries differ/).waitFor();
        await report.getByText(/5347 2025-12-31.*6742 2025-12-31/).waitFor();
        assert.equal(await table.count(), 0);
        await region.getByText('MYR 11.25', { exact: true }).waitFor();
        await capture('industry', ['5347', '6742']);
        scenario = 'quote-gap';
        await refresh.click();
        await region.getByRole('status').filter({ hasText: /Quote dates differ/ }).waitFor();
        await report.getByText(/3 of 3 measures comparable/).waitFor();
        assert.equal(await region.getByRole('list', { name: 'Open in Research' }).getByText(/^MYR /).count(), 0);
        await capture('quote-gap', ['5347', '6742']);
        await sector.selectOption({ label: 'Financial Services' });
        await compare.waitFor();
        assert.equal(await report.count(), 0);
        assert.deepEqual(reads, []);
        await compare.click();
        await report.getByText(/2 of 2 measures comparable/).waitFor();
        await table.getByRole('row').filter({ hasText: /Net income.*MYR 8 million.*MYR -1 million/ }).waitFor();
        assert.doesNotMatch(await table.innerText(), /debt|working capital|operating margin/i);
        await capture('banks', ['1155', '1295']);
        await region.getByRole('searchbox').fill('Maxis');
        await region.getByRole('link', { name: /Maxis/ }).waitFor();
        assert.equal(await report.count(), 0);
        assert.deepEqual(reads, []);
        assert.deepEqual(errors, []);
        await page.close();
        console.log(`PASS V10.69 ${width} ${colorScheme} · guest pairs, refresh, gaps and bank coverage`);
    }
} finally {
    await browser.close();
}
