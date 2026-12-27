import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { chartFixture, today } from './harness/v1024-risk-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const output = '.tmp/v10114';
await mkdir(output, { recursive: true });
const fetchedAt = today + 'T12:00:00.000Z';
const position = (accountLabel, symbol, quantity) => ({
    accountLabel, symbol, quantity, market: 'US', currency: 'USD', averageCost: 50, importedAt: fetchedAt, provenanceLabel: 'CSV',
});
const snapshot = { version: 1, updatedAt: fetchedAt, cashBalances: [],
    holdings: [position('Core', 'AAPL', 3), position('Core', 'MSFT', 1), position('Other', 'MSFT', 1)] };

async function check(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: width < 600 });
    page.setDefaultTimeout(15000);
    const errors = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        const cancelled = url.pathname === '/api/research/chart/WAIT'
            || url.pathname === '/v10' && url.searchParams.has('_rsc');
        if (url.origin === origin && cancelled && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(request.failure()?.errorText + ' ' + url.href);
    });
    await page.clock.setFixedTime(new Date(fetchedAt));
    await page.addInitScript(({ snapshot, theme, today }) => {
        localStorage.setItem('signal-v8-theme-v1', theme);
        localStorage.setItem('signal-v9-daily-brief-day', today);
        localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(snapshot));
        localStorage.setItem('signal.guest-research.v1', JSON.stringify({
            version: 1, guestId: '11111111-1111-4111-8111-111111111111',
            records: ['AAPL', 'MSFT'].map(symbol => ({ symbol, market: 'US', companyName: symbol, notes: '' })),
        }));
    }, { snapshot, theme, today });
    const platform = v9PlatformReadFixture(origin, { holdingsSymbols: ['AAPL', 'MSFT'] });
    let paused;
    await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== origin) {
            errors.push(url.href);
            return route.abort();
        }
        if (url.pathname === '/api/research/quotes') {
            const items = request.postDataJSON().map(({ symbol, market }) => ({ success: true, data: {
                symbol, market, providerSymbol: symbol, fetchedAt,
                quote: { name: symbol, currency: 'USD', price: 100, dailyChangePercent: 0, observedAt: fetchedAt },
            } }));
            return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
        }
        if (url.pathname.startsWith('/api/research/chart/')) {
            if (request.method() !== 'GET' || request.postData() !== null || url.search !== '?market=US') errors.push(url.href);
            const symbol = url.pathname.split('/').at(-1);
            reads.push(symbol);
            const json = chartFixture(symbol);
            json.data.chart.provenance.exchangeTimezone = 'America/New_York';
            if (symbol === 'BAD') json.data.chart.provenance.currency = 'MYR';
            if (symbol === 'AMAT') json.data.chart.points.splice(8, 1);
            if (symbol === 'WAIT') {
                paused = () => route.fulfill({ json });
                return;
            }
            return route.fulfill({ json });
        }
        if (!await fulfillPulseCalendarRead(route)) await platform(route);
    });
    await page.goto(origin + '/v10?view=portfolio', { waitUntil: 'domcontentloaded' });
    const panel = page.getByRole('region', { name: 'Historical portfolio risk' });
    await panel.getByRole('button', { name: 'Load risk history' }).press('Enter');
    await panel.getByText(/24 aligned returns/).waitFor();
    assert.deepEqual(reads.splice(0).sort(), ['AAPL', 'MSFT']);
    await panel.getByText('Check candidate fit', { exact: true }).press('Enter');
    const fit = panel.locator('details').filter({ hasText: 'Check candidate fit' });
    const symbol = fit.getByLabel('Candidate symbol');
    const weight = fit.getByLabel('Weight (%)');
    const compare = fit.getByRole('button', { name: 'Compare baskets' });
    assert.equal(await weight.inputValue(), '10');
    await symbol.fill('aapl');
    await symbol.press('Enter');
    await fit.getByText(/already in this account/).waitFor();
    assert.deepEqual(reads, []);
    await symbol.fill('BAD');
    await compare.click();
    await fit.getByText(/Cannot confirm USD/).waitFor();
    await symbol.fill('WAIT');
    const pending = page.waitForRequest(origin + '/api/research/chart/WAIT?market=US');
    await compare.click();
    await pending;
    await fit.getByRole('button', { name: 'Cancel comparison' }).press('Enter');
    await paused();
    await compare.waitFor();
    assert.doesNotMatch(await fit.innerText(), /shared returns ·|timed out|Checking candidate/);
    await symbol.fill('amat');
    await compare.press('Enter');
    await fit.getByText(/22 shared returns · 2 intervals skipped/).waitFor();
    assert.deepEqual(reads, ['BAD', 'WAIT', 'AMAT']);
    const text = await fit.innerText();
    for (const value of ['16.2% → 17.9%', '-1.1% → -1.2%', 'AAPL · 1.00', 'AAPL 67.5% · MSFT 22.5% · AMAT 10.0%']) {
        assert.ok(text.includes(value), text);
    }
    assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
    assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1));
    assert.ok(await fit.evaluate(node => {
        const controls = [...node.querySelectorAll('input, button')].map(el => el.getBoundingClientRect());
        return [...node.querySelectorAll('form, label, div, p')].every(el => el.scrollWidth <= el.clientWidth + 1)
            && controls.every((a, i) => a.height >= 42 && controls.slice(i + 1).every(b =>
                a.bottom + 6 <= b.top || (a.right + 6 <= b.left && Math.abs(a.bottom - b.bottom) <= 2)));
    }), `Overlapping or clipped candidate controls at ${width}px`);
    await panel.screenshot({ path: `${output}/fit-${width}-${theme}.png` });
    await weight.fill('20');
    assert.doesNotMatch(await fit.innerText(), /Hypothetical weights/);
    await compare.click();
    await fit.getByText(/AMAT 20.0%/).waitFor();
    assert.deepEqual(reads, ['BAD', 'WAIT', 'AMAT', 'AMAT']);
    await page.getByLabel('Account and currency').selectOption('USD:Other');
    await panel.getByText(/Requires at least two/).waitFor();
    assert.doesNotMatch(await panel.innerText(), /AMAT|Check candidate fit/);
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
console.log('V10.114 candidate fit browser checks passed.');
