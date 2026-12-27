import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { sensitivityFixture } from './qa/v1085-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(origin);
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.origin === origin);
const out = '.tmp/v1098';
await mkdir(out, { recursive: true });

async function layout(panel, label) {
    assert.ok(await panel.evaluate(el => {
        const table = el.querySelector('table');
        const [pe, years, reset] = [...el.querySelectorAll('input, button')].map(node => node.getBoundingClientRect());
        const cells = [...table.querySelectorAll('button')];
        const aligned = innerWidth > 820
            ? Math.abs(pe.top - years.top) < 2 && Math.abs(years.bottom - reset.bottom) < 2 && reset.left > years.right
            : years.top > pe.bottom && reset.top > years.bottom && Math.abs(reset.left - pe.left) < 2;
        return aligned && reset.height >= 44 && document.documentElement.scrollWidth <= innerWidth + 1
            && [el, table, ...el.querySelectorAll('p, strong, button, td, th, [role=status]')]
                .every(node => node.scrollWidth <= node.clientWidth + 1)
            && el.querySelector('[role=status]').getBoundingClientRect().top >= table.getBoundingClientRect().bottom
            && cells.every(node => {
                const box = node.getBoundingClientRect();
                const parent = node.parentElement.getBoundingClientRect();
                return box.height >= 44 && box.width >= 44 && box.left >= parent.left - 1 && box.right <= parent.right + 1;
            });
    }), 'Valuation alignment, overlap or overflow at ' + label);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const label = width + '-' + theme;
        const page = await browser.newPage({ viewport: { width, height: 1000 }, colorScheme: theme,
            hasTouch: width <= 375, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], requests = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const platform = v9PlatformReadFixture(origin);
        const fetched = new Date(Date.now() - 60_000).toISOString();
        const fixtures = { AAPL: sensitivityFixture(fetched), MSFT: sensitivityFixture(fetched, 'short'),
            '2222': sensitivityFixture(fetched, 'MY') };
        Object.assign(fixtures.MSFT.data, { symbol: 'MSFT', providerSymbol: 'MSFT' });
        fixtures.MSFT.data.quote.name = 'Fixture MSFT';
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== origin) return route.abort();
            if (target.pathname.startsWith('/api/')) requests.push(target.pathname);
            if (target.pathname.includes('/valuation-plan/')) errors.push('Guest plan request');
            if (target.pathname.startsWith('/api/research/symbol/')) {
                const json = fixtures[target.pathname.split('/').at(-1)];
                if (json && route.request().method() === 'GET') return route.fulfill({ json });
                errors.push(target.pathname);
                return route.abort();
            }
            return platform(route);
        });
        const valuation = origin + '/v10?view=research&tab=valuation';
        await page.goto(valuation + '&market=US&ticker=AAPL', { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'What does this price imply?' });
        const table = panel.getByRole('table', { name: 'Required annual net income growth' });
        const status = panel.getByRole('status');
        const reset = panel.getByRole('button', { name: /Reset to 15×, 5 years/ });
        const multiple = panel.getByLabel('Terminal P/E (×)');
        const years = panel.getByLabel('Horizon (years)');
        const plan = page.getByTestId('valuation-reasoning-v9').getByLabel('Current EPS', { exact: true });
        const selected = table.getByRole('button', { pressed: true });
        await table.waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.equal(await table.getByRole('button').count(), 9);
        assert.equal(await selected.innerText(), '-3.58%');
        const initial = await status.innerText();
        assert.match(initial, /-35\.53 percentage points/);
        const initialPlan = await plan.inputValue();
        const before = requests.length;
        await reset.press('Tab');
        const first = table.getByRole('button', { name: /at 10× terminal P\/E over 3 years/ });
        assert.ok(await first.evaluate(node => node === document.activeElement && node.matches(':focus-visible')));
        await first.press('Enter');
        assert.ok(await first.evaluate(node => node === document.activeElement));
        assert.equal(await selected.innerText(), '+7.72%');
        assert.equal(await multiple.inputValue(), '10');
        assert.equal(await years.inputValue(), '3');
        assert.match(await status.innerText(), /Selected · 10× terminal P\/E · 3 years.*rise to 100 USD by year 3, from 80 USD.*-18\.27 percentage points/s);
        assert.match(await panel.innerText(), /10\.00 USD.*100 shares fixed/);
        await layout(panel, label);
        await panel.screenshot({ path: out + '/' + label + '.png' });

        const ten = table.getByRole('button', { name: /at 20× terminal P\/E over 10 years/ });
        if (width <= 375) await ten.tap();
        else await ten.press('Space');
        assert.equal(await selected.innerText(), '-4.59%');
        assert.match(await status.innerText(), /fall to 50 USD by year 10/);
        assert.doesNotMatch(await status.innerText(), /percentage points/);
        await reset.click();
        assert.equal(await status.innerText(), initial);
        await multiple.fill('12.5');
        await years.fill('2');
        assert.equal(await selected.innerText(), '0%');
        await layout(panel, label + ' custom');
        await table.getByRole('button', { name: /at 12\.5× terminal P\/E over 3 years/ }).click();
        assert.match(await status.innerText(), /stay at 80 USD.*-25\.99 percentage points/s);
        for (const [field, value] of [[years, '1.5'], [multiple, '']]) {
            await field.fill(value);
            await status.getByText(/whole number/).waitFor();
            assert.equal(await panel.locator('table, [role=group]').count(), 0);
            assert.doesNotMatch(await status.innerText(), /Selected|percentage points/);
            await reset.press('Enter');
            assert.equal(await status.innerText(), initial);
        }
        await ten.click();
        assert.equal(await plan.inputValue(), initialPlan);
        assert.deepEqual(requests.slice(before), [], 'Scenario changes triggered API calls');

        const microsoft = width >= 1024 ? page.locator('aside').getByRole('button', { name: /MSFT.*US/ })
            : page.getByRole('group', { name: 'Quick tickers' }).getByRole('button', { name: 'US MSFT' });
        await microsoft.click();
        await page.waitForURL(target => target.searchParams.get('ticker') === 'MSFT');
        await page.getByRole('navigation', { name: 'Company research' }).waitFor();
        await page.getByRole('button', { name: 'More research sections' }).click();
        await page.getByRole('dialog', { name: 'Research sections' }).getByRole('link', { name: 'Valuation' }).click();
        await panel.getByText(/All scenarios hold MSFT/).waitFor();
        assert.equal(await selected.innerText(), '-3.58%');
        assert.match(await status.innerText(), /Selected · 15× terminal P\/E · 5 years.*No comparable 5-year history/s);
        assert.doesNotMatch(await status.innerText(), /percentage points/);
        await first.click();
        assert.match(await status.innerText(), /-18\.27 percentage points/);

        await page.goto(valuation + '&market=MY&ticker=2222', { waitUntil: 'domcontentloaded' });
        await table.waitFor();
        assert.equal(await selected.innerText(), '0%');
        assert.match(await status.innerText(), /80 MYR.*No comparable 5-year history/s);
        assert.deepEqual(errors, [], label);
        await page.close();
    }
    console.log('V10.98 guest cell selection, focus, reset, validation, listing changes and layout passed.');
} finally {
    await browser.close();
}
