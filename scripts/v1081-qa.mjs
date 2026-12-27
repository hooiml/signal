import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { bursaSearchFixture, customBursaFixture } from './qa/v1081-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP origin of the production build.');
const output = '.tmp/v1081';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const platform = v9PlatformReadFixture(origin);
        const errors = [], reads = [], searches = [];
        const now = Date.now();
        let scenario = 'full', release, releaseSearch;
        const delayed = new Promise(resolve => { release = resolve; });
        const delayedSearch = new Promise(resolve => { releaseSearch = resolve; });
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.url().startsWith(origin + '/api/') && !request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url());
        });
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, colorScheme);
        await page.route('**/*', async route => {
            const request = route.request(), url = new URL(request.url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname.startsWith('/api/research/') && request.method() !== 'GET') errors.push(request.method() + ' ' + url.href);
            if (url.pathname === '/api/research/search') {
                const query = url.searchParams.get('q');
                searches.push(url.search);
                if (query === 'Late') await delayedSearch;
                const json = query === 'Retry' ? { success: false } : bursaSearchFixture(query === 'Late' ? 'South' : query);
                return route.fulfill({ json });
            }
            if (!url.pathname.startsWith('/api/research/symbol/')) {
                if (url.pathname.startsWith('/api/research/')) errors.push(url.href);
                return platform(route);
            }
            if (url.search !== '?market=MY&benchmark=defer') errors.push(url.href);
            const symbol = url.pathname.split('/').at(-1);
            reads.push(symbol);
            const json = customBursaFixture(symbol, now);
            if (scenario === 'unsupported') json.data.quote.classification.industry = 'Utilities - Water';
            if (symbol === '9002' && scenario === 'quote-gap') json.data.quote.currency = 'USD';
            if (symbol === '9002' && scenario === 'identity') json.data.quote.name = 'Other issuer';
            if (scenario === 'pending') await delayed;
            return route.fulfill({ json });
        });
        await page.goto(origin + '/v10?view=discover&market=MY&discover=malaysia', { waitUntil: 'networkidle' });
        const region = page.getByRole('region', { name: 'Malaysian listings' });
        const sector = region.getByRole('combobox', { name: 'Browse by sector' });
        const button = name => region.getByRole('button', { name, exact: typeof name === 'string' });
        const input = region.getByRole('searchbox');
        const status = region.getByRole('status');
        const report = region.getByRole('region', { name: 'Annual financials' });
        const table = report.getByRole('table');
        const links = region.getByRole('list', { name: 'Open in Research' });
        const capture = async name => {
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            assert.ok(await region.evaluate(el => [el, ...el.querySelectorAll('ul,li,button,a,table,th,td')]
                .every(node => node.scrollWidth <= node.clientWidth + 1)), 'Nested overflow');
            assert.ok(await links.getByRole('listitem').evaluateAll(items => items.length === 2 && items.every(item => {
                const link = item.querySelector('a').getBoundingClientRect();
                const replace = item.querySelector('button').getBoundingClientRect();
                return replace.height >= 40 && (link.bottom <= replace.top + 1 ||
                    (link.right <= replace.left && Math.abs(link.top + link.height / 2 - replace.top - replace.height / 2) < 2));
            })), 'Research links and replacement buttons should stack or align without overlap');
            await page.screenshot({ path: `${output}/${width}-${colorScheme}-${name}.png`, fullPage: true });
        };
        const search = async query => {
            await input.fill(query);
            await input.press('Enter');
            await status.filter({ hasText: /No other Malaysian|Search unavailable|Choose a different equity/ }).waitFor();
            assert.deepEqual(searches.splice(0), ['?market=MY&q=' + query]);
            assert.deepEqual(errors, []);
            assert.deepEqual(reads, []);
        };
        const compare = async (mode, expected, codes = ['9001', '9002']) => {
            scenario = mode;
            await button(/^(Compare in MYR|Refresh comparison)$/).press('Enter');
            await region.getByText(expected).waitFor();
            assert.deepEqual(reads.splice(0).sort(), codes);
        };
        await sector.selectOption({ label: 'Utilities' });
        await button(/Replace Tenaga/).press('Enter');
        assert.ok(await input.evaluate(node => node === document.activeElement));
        await search('Fund');
        await status.filter({ hasText: /No other Malaysian/ }).waitFor();
        assert.equal(await button(/^Use /).count(), 0);
        await search('Retry');
        await status.filter({ hasText: /Search unavailable/ }).waitFor();
        await input.fill('Late');
        const searching = page.waitForRequest(req => req.url().endsWith('/search?market=MY&q=Late'));
        await input.press('Enter');
        await searching;
        await status.filter({ hasText: /Searching Malaysian/ }).waitFor();
        await input.fill('North');
        assert.deepEqual(searches.splice(0), ['?market=MY&q=Late']);
        await search('North');
        releaseSearch();
        await page.waitForLoadState('networkidle');
        assert.equal(await button(/^Use /).count(), 1);
        await capture('choices');
        await button(/Use North Grid/).press('Enter');
        const sampleHref = await links.getByRole('link', { name: /YTL/ }).getAttribute('href');
        assert.equal(new URL(sampleHref, origin).searchParams.get('ticker'), '6742');
        await button(/Replace YTL/).click();
        await search('9002.KL');
        await button(/Use South Power/).click();
        assert.deepEqual(reads, []);
        for (const code of ['9001', '9002']) {
            const href = await links.getByRole('link', { name: new RegExp(code) }).getAttribute('href');
            const params = new URL(href, origin).searchParams;
            assert.deepEqual(['view', 'market', 'ticker'].map(key => params.get(key)), ['research', 'MY', code + '.KL']);
        }
        await compare('full', /3 of 3 measures comparable/);
        await table.getByRole('row').filter({ hasText: /9001.*9002/ }).waitFor();
        await table.getByRole('row').filter({ hasText: /Revenue growth.*12%.*-5%/ }).waitFor();
        await links.getByText('MYR 11.25').waitFor();
        await capture('custom');
        await compare('unsupported', /industry is unsupported/);
        assert.equal(await table.count(), 0);
        assert.equal(await links.getByText(/^MYR /).count(), 2);
        await capture('industry-gap');
        await compare('quote-gap', /no confirmed MYR price/);
        assert.equal(await links.getByText(/^MYR /).count(), 0);
        await report.getByText(/3 of 3 measures comparable/).waitFor();
        await capture('price-gap');
        await compare('identity', /identity could not be confirmed/);
        assert.equal(await report.count(), 0);
        assert.equal(await links.getByText(/^MYR /).count(), 0);
        scenario = 'pending';
        const started = ['9001', '9002'].map(code => page.waitForRequest(req => req.url().includes('/symbol/' + code)));
        await button('Compare in MYR').click();
        await Promise.all(started);
        await button(/Replace North/).click();
        await button('Cancel').click();
        await button('Restore examples').click();
        release();
        await links.getByRole('link', { name: /Tenaga/ }).waitFor();
        await links.getByRole('link', { name: /YTL/ }).waitFor();
        await page.waitForLoadState('networkidle');
        assert.equal(await report.count(), 0);
        assert.deepEqual(reads.splice(0).sort(), ['9001', '9002']);
        await sector.selectOption({ label: 'Financial Services' });
        await button(/Replace Public Bank/).click();
        await search('Harbour');
        await button(/Use Harbour Bank/).click();
        await compare('full', /2 of 2 measures comparable/, ['1155', '9011']);
        assert.match(await table.innerText(), /Net income/);
        assert.doesNotMatch(await table.innerText(), /debt|working capital|operating margin/i);
        await capture('bank');
        await input.fill('Maxis');
        await links.getByRole('link', { name: /Maxis/ }).waitFor();
        assert.equal(await report.count(), 0);
        assert.deepEqual([...errors, ...reads, ...searches], []);
        await page.close();
        console.log(`PASS V10.81 ${width} ${colorScheme} · guest replacements, custom pairs, gaps, cancellation and reset`);
    }
} finally {
    await browser.close();
}
