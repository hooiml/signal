import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { bursaFixture } from './qa/v1056-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1056';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], reads = [];
        const platform = v9PlatformReadFixture(origin);
        const now = Date.now();
        let differentDates = true;
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, colorScheme);
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (['/api/research/discovery', '/api/research/quotes', '/api/research/search'].includes(url.pathname)) {
                errors.push('Unexpected request ' + url.pathname);
            }
            if (!url.pathname.startsWith('/api/research/symbol/')) return platform(route);
            const symbol = url.pathname.split('/').at(-1);
            reads.push(symbol);
            if (url.searchParams.get('market') !== 'MY' || route.request().method() !== 'GET') errors.push(url.href);
            const json = bursaFixture(symbol, now);
            if (differentDates && symbol === '6742') json.data.quote.observedAt = new Date(now - 60_000 - 86_400_000).toISOString();
            return route.fulfill({ json });
        });
        const region = page.getByRole('region', { name: 'Malaysian listings' });
        const sector = region.getByRole('combobox', { name: 'Browse by sector' });
        const capture = async name => {
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            assert.ok(await region.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
            await page.screenshot({ path: `${output}/${width}-${colorScheme}-${name}.png`, fullPage: true });
        };
        await page.goto(origin + '/v10?view=discover&market=MY&discover=malaysia', { waitUntil: 'networkidle' });
        await sector.waitFor();
        await region.getByRole('searchbox').fill('Maxis');
        await region.getByRole('link', { name: /Maxis.*6012/ }).waitFor();
        await sector.selectOption({ label: 'Telecommunications & Media' });
        await region.getByRole('link', { name: /CelcomDigi/ }).waitFor();
        assert.equal(await region.getByRole('searchbox').inputValue(), '');
        await capture('browse');
        await sector.press('Home');
        await sector.press('ArrowDown');
        await region.getByRole('link', { name: /Public Bank/ }).waitFor();
        await sector.selectOption({ label: 'Utilities' });
        const compare = region.getByRole('button', { name: 'Compare in MYR' });
        await compare.waitFor();
        assert.deepEqual(reads, []);
        await compare.press('Enter');
        await region.getByRole('status').filter({ hasText: /Quote dates differ/ }).waitFor();
        assert.equal(await region.getByText(/^MYR /).count(), 0);
        assert.deepEqual(reads.splice(0).sort(), ['5347', '6742']);
        await capture('gap');
        differentDates = false;
        await compare.click();
        await region.getByText('MYR 11.25', { exact: true }).waitFor();
        await region.getByText('MYR 7.125', { exact: true }).waitFor();
        await region.getByRole('status').filter({ hasText: /Yahoo Finance.*MYT/ }).waitFor();
        assert.deepEqual(reads.splice(0).sort(), ['5347', '6742']);
        await capture('prices');
        await sector.selectOption({ label: 'Financial Services' });
        await region.getByRole('link', { name: /Public Bank/ }).waitFor();
        assert.equal(await region.getByText(/^MYR /).count(), 0);
        assert.deepEqual(reads, []);
        await region.getByRole('link', { name: /Maybank/ }).press('Enter');
        await page.waitForURL(url => url.searchParams.get('view') === 'research'
            && url.searchParams.get('market') === 'MY' && url.searchParams.get('ticker') === '1155');
        await page.getByRole('region', { name: 'Security price and key metrics' }).waitFor();
        assert.ok(reads.includes('1155'));
        assert.deepEqual(errors, []);
        await page.close();
        console.log(`PASS V10.56 ${width} ${colorScheme} · sector browsing, date gap, MYR prices and Research`);
    }
} finally {
    await browser.close();
}
