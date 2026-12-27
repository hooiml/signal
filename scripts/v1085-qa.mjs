import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { sensitivityFixture } from './qa/v1085-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(origin);
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.origin === origin);
const out = '.tmp/v1085';
await mkdir(out, { recursive: true });

async function checkLayout(panel, label) {
    assert.ok(await panel.evaluate(el => {
        const table = el.querySelector('table');
        const box = el.getBoundingClientRect();
        const rows = [...table.rows];
        const header = [...rows[0].cells].map(cell => cell.getBoundingClientRect());
        const history = el.querySelector('[role=group]');
        const [pe, years] = [...el.querySelectorAll('input')].map(node => node.getBoundingClientRect());
        const [first, second] = [...el.querySelectorAll('label span')].map(node => node.getBoundingClientRect());
        const aligned = innerWidth > 820
            ? Math.abs(pe.top - years.top) < 2 && years.left > pe.right && Math.abs(first.top - second.top) < 2
            : second.top > pe.bottom && Math.abs(pe.left - years.left) < 2;
        return aligned && pe.height >= 44 && Math.abs(pe.height - years.height) < 2
            && document.documentElement.scrollWidth <= innerWidth + 1
            && [el, table.parentElement, table, ...el.querySelectorAll('th, td, p, caption, label')]
                .every(node => node.scrollWidth <= node.clientWidth + 1)
            && (!history || history.getBoundingClientRect().top >= table.getBoundingClientRect().bottom)
            && rows.every((row, i) => {
                const cells = [...row.cells].map(cell => cell.getBoundingClientRect());
                return cells.length === 4 && (!i || cells[0].top >= rows[i - 1].getBoundingClientRect().bottom - 1)
                    && cells.every((cell, j) => cell.left >= box.left - 1 && cell.right <= box.right + 1
                        && Math.abs(cell.left - header[j].left) < 2 && Math.abs(cell.top - cells[0].top) < 2
                        && (!j || cell.left >= cells[j - 1].right - 1));
            });
    }), 'Growth table alignment or overflow at ' + label);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const label = width + '-' + theme;
        const page = await browser.newPage({ viewport: { width, height: 1000 }, colorScheme: theme,
            hasTouch: width <= 375, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], reads = [], requests = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const platform = v9PlatformReadFixture(origin);
        const fetched = new Date(Date.now() - 60_000).toISOString();
        let fixture = sensitivityFixture(fetched);
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== origin) return route.abort();
            if (target.pathname.startsWith('/api/')) requests.push(request.url());
            if (target.pathname.includes('/valuation-plan/')) errors.push('Guest plan request');
            if (target.pathname === '/api/research/symbol/' + fixture.data.symbol) {
                reads.push(request.method() + ' ' + fixture.data.symbol);
                return route.fulfill({ json: fixture });
            }
            return platform(route);
        });
        const valuation = origin + '/v10?view=research&tab=valuation';
        await page.goto(valuation + '&market=US&ticker=AAPL', { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'What does this price imply?' });
        const table = panel.getByRole('table', { name: 'Required annual net income growth' });
        const current = table.locator('td[aria-current=true]');
        const history = panel.getByRole('group', { name: 'Historical net income growth' });
        const multiple = panel.getByLabel('Terminal P/E (×)');
        const years = panel.getByLabel('Horizon (years)');
        const status = panel.getByRole('status');
        await table.waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.match(await panel.innerText(), /10\.00 USD.*100 shares fixed/);
        assert.match(await panel.innerText(), /no forecast or recommendation/);
        assert.deepEqual(await table.locator('tr').evaluateAll(rows => rows.map(row => [...row.cells].map(cell => cell.textContent))), [
            ['Terminal P/E', '3 years', '5 years', '10 years'],
            ['10×', '+7.72%', '+4.56%', '+2.26%'],
            ['15×', '-5.9%', '-3.58%', '-1.81%'],
            ['20×', '-14.5%', '-8.97%', '-4.59%'],
        ]);
        assert.equal(await current.innerText(), '-3.58%');
        const past = await history.innerText();
        assert.match(past, /3 years · \+25\.99% per year \(2022-06-30 to 2025-06-30\)/);
        assert.match(past, /5 years · \+31\.95% per year \(2020-06-30 to 2025-06-30\)/);
        await checkLayout(panel, label);
        await panel.screenshot({ path: out + '/' + label + '.png' });
        const before = requests.length;
        await multiple.fill('12.5');
        await multiple.press('Tab');
        assert.ok(await years.evaluate(node => node === document.activeElement));
        await years.fill('2');
        await status.getByText('0% per year', { exact: true }).waitFor();
        assert.equal(await current.innerText(), '0%');
        assert.deepEqual(await table.locator('tbody th').allTextContents(), ['10×', '12.5×', '15×', '20×']);
        assert.deepEqual(await table.locator('thead th').allTextContents(), ['Terminal P/E', '2 years', '3 years', '5 years']);
        assert.equal(await history.innerText(), past);
        await checkLayout(panel, label + ' custom');
        await panel.screenshot({ path: out + '/custom-' + label + '.png' });
        await multiple.fill('10');
        await status.getByText('+11.8% per year').waitFor();
        assert.equal(await current.innerText(), '+11.8%');
        assert.equal(await table.locator('tbody tr').count(), 3);
        await years.fill('1.5');
        await panel.getByText(/whole number/).waitFor();
        assert.equal(await table.count(), 0);
        assert.equal(await history.count(), 0);
        await years.fill('3');
        await multiple.fill('');
        await panel.getByText(/Enter a P\/E/).waitFor();
        assert.equal(await table.count(), 0);
        await multiple.fill('15');
        await table.waitFor();
        assert.equal(await current.innerText(), '-5.9%');
        assert.deepEqual(requests.slice(before), [], 'Editing triggered an API request');
        assert.deepEqual(reads, ['GET AAPL']);

        fixture = sensitivityFixture(fetched, 'short');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await history.getByText(/3 years ·/).waitFor();
        assert.doesNotMatch(await history.innerText(), /5 years/);
        assert.equal(await current.innerText(), '-3.58%');
        fixture = sensitivityFixture(fetched, 'split-gap');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await panel.getByText(/Scenario unavailable.*Split coverage/).waitFor();
        assert.equal(await panel.locator('input, table, [role=group]').count(), 0);
        fixture = sensitivityFixture(fetched, 'MY');
        await page.goto(valuation + '&market=MY&ticker=2222', { waitUntil: 'domcontentloaded' });
        await table.waitFor();
        assert.match(await panel.innerText(), /12\.00 MYR.*100 shares fixed/);
        assert.equal(await current.innerText(), '0%');
        assert.equal(await history.count(), 0);
        assert.deepEqual(reads, ['GET AAPL', 'GET AAPL', 'GET AAPL', 'GET 2222']);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.85 guest sensitivity, historical coverage, request counts and responsive checks passed.');
} finally {
    await browser.close();
}
