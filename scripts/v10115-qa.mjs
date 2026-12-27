import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const output = '.tmp/v10115';
await mkdir(output, { recursive: true });
const fetchedAt = new Date().toISOString();
const holding = (symbol, quantity, accountLabel = 'Core', market = 'US') => ({
    symbol, quantity, accountLabel, market, currency: market === 'US' ? 'USD' : 'MYR',
    averageCost: 50, importedAt: fetchedAt, provenanceLabel: 'CSV',
});
const snapshot = { version: 1, updatedAt: fetchedAt, cashBalances: [], holdings: [
    holding('AAPL', 30), holding('MSFT', 10), holding('XOM', 10), holding('ZERO', 1), holding('GAP', 1),
    holding('1155', 50, 'Core', 'MY'), holding('GAP', 2, 'Missing'), holding('ZERO', 1, 'Empty'),
] };

async function check(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width < 600, reducedMotion: 'reduce', serviceWorkers: 'block' });
    page.setDefaultTimeout(12000);
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        if (url.origin === origin && url.pathname === '/v10' && url.searchParams.has('_rsc')
            && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(request.url());
    });
    await page.addInitScript(({ snapshot, theme }) => {
        localStorage.setItem('signal-v8-theme-v1', theme);
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
        localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(snapshot));
        localStorage.setItem('signal.guest-research.v1', JSON.stringify({
            version: 1, guestId: '11111111-1111-4111-8111-111111111111',
            records: snapshot.holdings.filter(row => row.accountLabel === 'Core' && row.symbol !== 'GAP')
                .map(({ symbol, market }) => ({ symbol, market, companyName: symbol, notes: '' })),
        }));
    }, { snapshot, theme });
    const platform = v9PlatformReadFixture(origin);
    await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) requests.push(url.pathname);
        if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
            generatedAt: fetchedAt, rangeDays: Number(url.searchParams.get('range')), timezone: 'UTC',
            events: [], macroEvents: [], warnings: [],
        } } });
        if (url.pathname !== '/api/research/quotes') return platform(route);
        const items = request.postDataJSON().map(({ market, symbol }) => ({ success: true, data: {
            symbol, market, providerSymbol: market === 'MY' ? symbol + '.KL' : symbol, fetchedAt, quote: {
                name: symbol, price: symbol === 'ZERO' ? 0 : 100, dailyChangePercent: 0, observedAt: fetchedAt,
                currency: market === 'US' ? 'USD' : 'MYR', classification: {
                    instrumentType: 'EQUITY', source: 'Yahoo Finance', industry: null, retrievedAt: fetchedAt,
                    sector: ['AAPL', 'MSFT'].includes(symbol) ? 'Technology' : 'Energy',
                },
            },
        } }));
        return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
    });
    await page.goto(origin + '/v10?view=portfolio', { waitUntil: 'networkidle' });
    const panel = page.getByRole('region', { name: 'Account exposure', exact: true });
    const card = panel.getByRole('heading', { name: 'Price stress test' }).locator('..');
    const account = panel.getByLabel('Account and currency');
    const target = card.getByLabel('Apply to');
    const start = card.getByLabel('Start with');
    const input = card.getByRole('textbox', { name: 'Loss (USD)' });
    const result = card.getByRole('status');
    await card.getByLabel('Price drop').selectOption('20');
    assert.match(await result.innerText(), /USD 1,000\.00 loss/);
    const originalUrl = page.url();
    requests.length = 0;
    await start.press('ArrowDown');
    await start.press('Tab');
    assert.ok(await input.evaluate(node => node === document.activeElement && getComputedStyle(node).outlineStyle !== 'none'));
    await input.pressSequentially('500');
    assert.match(await result.innerText(), /Required drop · 10%.*USD 5,000\.00 → USD 4,500\.00.*Missing prices · 1 excluded/s);
    assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
    const capture = async name => {
        assert.ok(await panel.evaluate(el => document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1));
        assert.ok(await card.evaluate(el => [el, ...el.querySelectorAll('div, label, input, select')].every(node =>
            node.scrollWidth <= node.clientWidth + 1)));
        const mode = await start.boundingBox(), field = await input.boundingBox();
        assert.ok(mode.height >= 44 && field.height >= 44);
        assert.ok(field.y >= mode.y + mode.height + 6 ||
            (field.x >= mode.x + mode.width + 6 && Math.abs(mode.y - field.y) <= 2));
        await card.screenshot({ path: `${output}/${width}-${theme}-${name}.png` });
    };
    await capture('loss');
    await target.selectOption('sector:Technology');
    assert.match(await result.innerText(), /2 of 4 priced.*Required drop · 12\.5%/s);
    await target.selectOption('US:XOM');
    await input.fill('1000.01');
    assert.match(await result.innerText(), /100% drop would lose only USD 1,000\.00/);
    assert.equal(await input.getAttribute('aria-invalid'), 'true');
    await capture('unreachable');
    await input.fill('1000.00');
    assert.match(await result.innerText(), /Required drop · 100%.*USD 4,000\.00/s);
    await input.fill('0');
    assert.match(await result.innerText(), /Required drop · 0%/);
    await input.fill('0.01');
    assert.match(await result.innerText(), /Required drop · <0\.01%.*USD 4,999\.99/s);
    await input.fill('999.99');
    assert.match(await result.innerText(), /Required drop · >99\.99%/);
    await input.fill('1.001');
    assert.match(await result.innerText(), /two decimal places/);
    assert.doesNotMatch(await result.innerText(), /Required drop|before → after/);
    await input.fill('');
    assert.match(await result.innerText(), /Enter a loss up to USD 1,000\.00/);
    await target.selectOption('US:ZERO');
    assert.match(await result.innerText(), /selected value is zero/);
    await start.selectOption('percent');
    assert.equal(await card.getByLabel('Price drop').inputValue(), '20');
    await start.selectOption('loss');
    await input.fill('25');
    await account.selectOption('MYR:Core');
    assert.equal(await start.inputValue(), 'percent');
    await start.selectOption('loss');
    const myr = card.getByRole('textbox', { name: 'Loss (MYR)' });
    assert.equal(await myr.inputValue(), '');
    if (width < 600) await myr.tap();
    await myr.fill('500');
    assert.match(await result.innerText(), /Required drop · 10%.*MYR 500\.00 loss on MYR 5,000\.00/s);
    for (const key of ['USD:Missing', 'USD:Empty']) {
        await account.selectOption(key);
        await panel.getByText(/No positive priced value/).waitFor();
        assert.equal(await card.count(), 0);
    }
    assert.equal(page.url(), originalUrl);
    assert.deepEqual(requests, []);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('signal-portfolio-holdings-v1'))), snapshot);
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
} finally {
    await browser.close();
}
console.log('V10.115 reverse stress browser fixtures passed.');
