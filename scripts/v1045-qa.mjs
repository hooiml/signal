import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { peerFixture } from './qa/v1045-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1045';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width <= 375, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        const fetched = new Date(Date.now() - 60_000).toISOString();
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) return route.abort();
            if (target.pathname.startsWith('/api/research/symbol/')) {
                const symbol = target.pathname.split('/').at(-1);
                reads.push(symbol);
                return route.fulfill({ json: peerFixture(symbol, fetched) });
            }
            return fixture(route);
        });
        await page.goto(base + '/v10?view=research&tab=peers&market=MY&ticker=1111', { waitUntil: 'domcontentloaded' });
        const peers = page.getByTestId('research-peers');
        const panel = peers.getByRole('region', { name: 'Financial percentiles' });
        const add = peers.getByLabel('Add a ticker');
        for (const symbol of ['2222', '3333', '4444']) {
            await add.fill(symbol);
            await peers.getByRole('button', { name: 'Add peer' }).click();
            await peers.getByRole('button', { name: 'Remove ' + symbol, exact: true }).waitFor();
        }
        await panel.getByText(/3 of 3 loaded peers/).waitFor();
        const earnings = panel.locator('summary').filter({ hasText: 'Price / earnings' });
        assert.match(await earnings.innerText(), /50\s*· n=3/);
        assert.match(await panel.innerText(), /Improved/);
        assert.match(await panel.innerText(), /Deteriorated/);
        await earnings.press('Enter');
        await panel.getByText(/3333 10.00×/).waitFor();
        const sector = panel.getByRole('checkbox', { name: /Same sector only/ });
        await sector.check();
        await panel.getByText(/2 of 3 loaded peers/).waitFor();
        await panel.getByText(/3333 · different sector/).waitFor();
        assert.match(await earnings.innerText(), /75\s*· n=2/);
        assert.ok(await panel.evaluate(el => document.documentElement.scrollWidth <= innerWidth + 1
            && [el, ...el.querySelectorAll('summary, details, p')].every(item => item.scrollWidth <= item.clientWidth + 1)));
        await panel.screenshot({ path: out + '/' + width + '-' + theme + '.png' });
        await peers.getByRole('button', { name: 'Remove 4444', exact: true }).click();
        await panel.getByText(/1 of 2 loaded peers/).waitFor();
        assert.match(await earnings.innerText(), /—\s*· n=1/);
        await sector.uncheck();
        await panel.getByText(/2 of 2 loaded peers/).waitFor();
        assert.deepEqual(reads.filter(symbol => symbol !== '1111').sort(), ['2222', '3333', '4444']);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.45 peer selection, percentiles, coverage and responsive layout passed.');
} finally {
    await browser.close();
}
