import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { chartFixture, today } from './harness/v1024-risk-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a loopback origin.');
const output = '.tmp/v1036';
await mkdir(output, { recursive: true });
const fetchedAt = today + 'T12:00:00.000Z';
const position = (accountLabel, symbol, quantity) => ({
    accountLabel, symbol, quantity, market: 'US', currency: 'USD', averageCost: 50, importedAt: fetchedAt, provenanceLabel: 'CSV',
});
const snapshot = { version: 1, updatedAt: fetchedAt, cashBalances: [],
    holdings: [position('Core', 'AAPL', 3), position('CORE', 'MSFT', 1), position('Other', 'AAPL', 1)] };
const dividends = { version: 1, revision: 1, updatedAt: fetchedAt, history: [], events: [{
    id: '00000000-0000-4000-8000-000000000001', revision: 1, accountLabel: 'core', currency: 'USD',
    symbol: 'MSFT', market: 'US', kind: 'dividend', status: 'declared', notes: '', createdAt: fetchedAt, updatedAt: fetchedAt,
    declarationDate: today, recordDate: '2026-09-16', exDate: '2026-09-15', paymentDate: '2026-09-21',
    amountPerShare: 2, source: 'user-entered', providerEvidence: null,
}] };
const checkWidth = async region => assert.ok(await region.evaluate(node =>
    node.scrollWidth <= node.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 320]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, serviceWorkers: 'block', reducedMotion: 'reduce' });
        page.setDefaultTimeout(15000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const partial = colorScheme === 'dark';
        const fixture = v9PlatformReadFixture(origin, { holdingsSymbols: ['AAPL', 'MSFT'], onScore(key, json) {
            if (!key.startsWith('MY:')) return;
            json.data.metadata.market_context = {
                market: 'MY', malaysia_rates: partial ? null : {
                    opr_pct: 2.75, opr_report_date: '2026-09-03', myor_pct: 2.74,
                    mgs_3y_pct: 3.25, mgs_10y_pct: 3.75, curve_spread_pct: 0.5, report_date: '2026-09-11',
                    short_term_bill_name: null, short_term_bill_3m_pct: null,
                    source_url: 'https://data.bnm.gov.my/dataset/benchmark_yields_daily.csv',
                },
                malaysia_series: {
                    opr: { value: 2.75, date: '2026-09-03', stale: null },
                    myor: partial ? null : { value: 2.74, date: '2026-09-10', published: '2026-09-11', stale: null },
                    mgs: { value: 0.5, threeYear: 3.25, tenYear: 3.75, date: '2026-09-11',
                        gap: { date: today, missing: '3Y' }, stale: partial ? 'refresh' : null },
                    bills: null,
                },
            };
        } });
        let reads = 0;
        await page.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname === '/api/signals/malaysia-inflation') {
                reads++;
                return route.fulfill({ json: { months: [
                    { date: '2026-08-01', division: 'overall', inflation_yoy: 1.9, inflation_mom: 0.1 },
                ] } });
            }
            if (url.pathname === '/api/research/quotes') {
                const items = route.request().postDataJSON().map(({ symbol, market }) => ({ success: true, data: {
                    symbol, market, providerSymbol: symbol, fetchedAt,
                    quote: { name: symbol, currency: 'USD', price: 100, dailyChangePercent: 0, observedAt: fetchedAt },
                } }));
                return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
            }
            if (url.pathname.startsWith('/api/research/chart/')) {
                return route.fulfill({ json: chartFixture(url.pathname.split('/').at(-1)) });
            }
            if (!await fulfillPulseCalendarRead(route)) await fixture(route);
        });
        await page.goto(origin + '/v10?view=market&market=MY&mode=standard&enableSocial=true', { waitUntil: 'domcontentloaded' });
        const panel = page.getByTestId('malaysia-context');
        const score = page.getByTestId('connected-score').first();
        await panel.locator('summary').waitFor();
        const before = await score.innerText();
        assert.equal(reads, 0);
        await panel.locator('summary').press('Enter');
        await panel.locator('table').waitFor();
        const rates = panel.getByTestId('bnm-readings');
        const text = await rates.innerText();
        assert.match(text, /2\.75%.*3 Sept? 2026.*3Y 3\.25%.*10Y 3\.75%.*11 Sept? 2026.*3Y missing on 14 Sept? 2026/s);
        assert.match(text, partial ? /Stale — refresh failed.*MYOR unavailable/s : /MYOR · 2\.74%.*10 Sept? 2026.*Published 11 Sept? 2026/s);
        assert.match(text, /Treasury bills up to 3M unavailable.*Source: Bank Negara Malaysia/s);
        assert.equal(await rates.getByRole('link', { name: 'Terms of Use for BNM Datasets' }).getAttribute('href'), 'https://data.bnm.gov.my/terms-of-use');
        assert.equal(await score.innerText(), before);
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
        await checkWidth(panel);
        await panel.screenshot({ path: output + '/rates-' + width + '-' + colorScheme + '.png' });
        await panel.locator('summary').click();
        assert.equal(reads, 1);

        await page.clock.setFixedTime(new Date(fetchedAt));
        await page.addInitScript(({ snapshot, dividends }) => {
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(snapshot));
            localStorage.setItem('signal-dividend-cashflow-v1', JSON.stringify(dividends));
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: '11111111-1111-4111-8111-111111111111',
                records: ['AAPL', 'MSFT'].map(symbol => ({ symbol, market: 'US', companyName: symbol, notes: '' })),
            }));
        }, { snapshot, dividends });
        await page.goto(origin + '/v10?view=portfolio', { waitUntil: 'domcontentloaded' });
        const exposure = page.getByRole('region', { name: 'Account exposure', exact: true });
        const selector = exposure.getByLabel('Account and currency');
        await exposure.getByLabel('Price drop').selectOption('20');
        assert.deepEqual(await selector.locator('option').allTextContents(), ['Core · USD', 'Other · USD']);
        assert.match(await exposure.innerText(), /Positions affected · 2 of 2 priced.*USD 80\.00 loss.*Projected gross dividends.*USD 2\.00/s);
        await exposure.getByRole('button', { name: 'Load risk history' }).click();
        await exposure.getByText(/24 aligned returns/).waitFor();
        assert.match(await exposure.innerText(), /AAPL 75\.0% · MSFT 25\.0%/);
        await checkWidth(exposure);
        await exposure.screenshot({ path: output + '/exposure-' + width + '-' + colorScheme + '.png' });
        await selector.selectOption('USD:Other');
        await exposure.getByText(/Requires at least two/).waitFor();
        assert.doesNotMatch(await exposure.innerText(), /aligned returns|USD 2\.00/);
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('signal-portfolio-holdings-v1'))), snapshot);
        assert.deepEqual(errors, []);
        await page.close();
    }
} finally {
    await browser.close();
}
console.log('V10.36 BNM and account identity browser fixtures passed.');
