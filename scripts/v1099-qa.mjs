import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { bursaSearchFixture, customBursaFixture } from './qa/v1081-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP origin of the production build.');
await mkdir('.tmp/v1099', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const platform = v9PlatformReadFixture(origin);
        const errors = [], reads = [], searches = [];
        const now = Date.now();
        let stale = false;
        page.on('pageerror', error => errors.push(error.message));
        page.on('requestfailed', request => {
            const url = new URL(request.url());
            const reason = request.failure()?.errorText;
            if (url.origin === origin && url.pathname === '/v10' && url.searchParams.has('_rsc')
                && reason === 'net::ERR_ABORTED') return;
            errors.push(reason + ' ' + url.href);
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, colorScheme);
        await page.route('**/*', route => {
            const request = route.request(), url = new URL(request.url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname === '/api/research/search') {
                const query = url.searchParams.get('q');
                searches.push(query);
                return route.fulfill({ json: bursaSearchFixture(query) });
            }
            if (!url.pathname.startsWith('/api/research/symbol/')) return platform(route);
            const ticker = url.pathname.split('/').at(-1);
            reads.push(ticker);
            if (request.method() !== 'GET' || url.searchParams.get('market') !== 'MY') errors.push(url.href);
            const json = customBursaFixture(ticker.replace(/\.KL$/, ''), now);
            json.data.symbol = ticker;
            if (stale && ticker === '9002') json.data.quote.observedAt = new Date(now - 5 * 86_400_000).toISOString();
            return route.fulfill({ json });
        });
        const start = origin + '/v10?view=discover&market=MY&discover=malaysia&returnList=early';
        await page.goto(start, { waitUntil: 'networkidle' });
        const region = page.getByRole('region', { name: 'Malaysian listings' });
        const sector = region.getByRole('combobox', { name: 'Browse by sector' });
        const input = region.getByRole('searchbox');
        const links = region.getByRole('list', { name: 'Open in Research' }).getByRole('link');
        const status = region.getByRole('status');
        const refresh = region.getByRole('button', { name: 'Refresh comparison' });
        const report = region.getByRole('region', { name: 'Annual financials' });
        const back = page.getByRole('link', { name: 'Return to Bursa comparison' });
        const capture = async name => {
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.ok(await region.evaluate(node => {
                const box = node.getBoundingClientRect();
                const controls = [...node.querySelectorAll('a, button, select, input')].filter(el => el.checkVisibility());
                return document.documentElement.scrollWidth <= innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1
                    && controls.every(el => {
                        const rect = el.getBoundingClientRect();
                        return rect.left >= box.left - 1 && rect.right <= box.right + 1;
                    });
            }));
            await page.screenshot({ path: `.tmp/v1099/${width}-${colorScheme}-${name}.png`, fullPage: true });
        };
        const replace = async (listing, query, choice) => {
            await region.getByRole('button', { name: listing }).click();
            await input.fill(query);
            await input.press('Enter');
            await region.getByRole('button', { name: choice }).click();
            assert.deepEqual(searches.splice(0), [query]);
        };
        const visit = async (index, tickers, useBack) => {
            await links.nth(index).press('Enter');
            await back.waitFor();
            await page.getByRole('region', { name: 'Security price and key metrics' }).waitFor();
            const url = new URL(page.url());
            assert.equal(url.searchParams.get('ticker'), tickers[index]);
            assert.equal(url.searchParams.get('market'), 'MY');
            assert.deepEqual(reads.splice(0), [tickers[index]]);
            assert.doesNotMatch(page.url(), /Grid|South/i);
            if (useBack) await page.goBack();
            else await back.press('Enter');
            await status.filter({ hasText: /Pair restored.*Refresh comparison/ }).waitFor();
            await page.waitForLoadState('networkidle');
            assert.ok(await refresh.evaluate(node => node === document.activeElement));
            assert.equal(await sector.inputValue(), 'Utilities');
            assert.equal(await input.inputValue(), '');
            assert.equal(await report.count(), 0);
            assert.doesNotMatch(await region.innerText(), /MYR \d|Observed \d/);
            assert.deepEqual(await links.evaluateAll(items => items.map(a => new URL(a.href).searchParams.get('ticker'))), tickers);
            assert.deepEqual([...errors, ...reads, ...searches], []);
            await region.getByRole('link', { name: /US early trends/ }).waitFor();
        };
        await sector.selectOption({ label: 'Utilities' });
        await replace(/Replace Tenaga/, 'Grid', /Use North Grid/);
        await visit(1, ['9001.KL', '6742'], true);
        await replace(/Replace YTL/, 'South', /Use South Power/);
        await region.getByRole('button', { name: 'Compare in MYR' }).click();
        await region.getByText('MYR 11.25', { exact: true }).waitFor();
        assert.deepEqual(reads.splice(0).sort(), ['9001', '9002']);
        await visit(0, ['9001.KL', '9002.KL'], false);
        await capture('restored');
        stale = true;
        await refresh.click();
        await status.filter({ hasText: /old or invalid quote date/ }).waitFor();
        assert.deepEqual(reads.splice(0).sort(), ['9001', '9002']);
        assert.equal(await links.getByText(/^MYR /).count(), 0);
        stale = false;
        await refresh.press('Enter');
        await status.filter({ hasText: /Yahoo Finance.*MYT/ }).waitFor();
        assert.deepEqual(reads.splice(0).sort(), ['9001', '9002']);
        assert.equal(await links.getByText(/Observed \d\d:\d\d:\d\d MYT/).count(), 2);
        await capture('refreshed');
        await visit(1, ['9001.KL', '9002.KL'], true);
        await input.fill('Maxis');
        await links.filter({ hasText: 'Maxis' }).waitFor();
        assert.equal(await sector.inputValue(), '');
        assert.equal(new URL(page.url()).searchParams.has('bursaPair'), false);
        await links.filter({ hasText: 'Maxis' }).click();
        await page.getByRole('region', { name: 'Security price and key metrics' }).waitFor();
        assert.equal(await back.count(), 0);
        assert.deepEqual(reads, ['6012']);
        assert.deepEqual([...errors, ...searches], []);
        await page.close();
        console.log(`PASS V10.99 ${width} ${colorScheme} · exact pair, Back, return link, refresh and clean search`);
    }
} finally {
    await browser.close();
}
