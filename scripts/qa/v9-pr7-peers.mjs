import assert from 'node:assert/strict';
import { researchSnapshotFixture } from '../harness/research-read-fixture.mjs';

const chart = { interval: '1d', points: Array.from({ length: 40 }, (_, index) => ({
    time: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    open: 100 + index, high: 103 + index, low: 98 + index, close: 101 + index, volume: 10000,
    ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null, rsi14: null,
    macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null, anchoredVwap: null,
    adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null,
})) };
const classifications = {
    AAPL: ['Technology', 'Devices'], MSFT: ['technology', 'devices'], NVDA: ['Technology', 'Chips'],
};

function snapshotFor(symbol, market) {
    const data = structuredClone(researchSnapshotFixture.data);
    const currency = market === 'MY' ? 'MYR' : 'USD';
    Object.assign(data, { symbol, market, chart });
    Object.assign(data.quote, { name: `Fixture ${symbol}`, price: market === 'MY' ? 40 : 200, currency, observedAt: data.fetchedAt });
    const classification = classifications[symbol];
    if (classification) data.quote.classification = {
        sector: classification[0], industry: classification[1], instrumentType: 'EQUITY', source: 'Yahoo Finance', retrievedAt: data.fetchedAt,
    };
    const annual = {
        annualRevenue: 10000, annualNetIncome: 300, freeCashFlow: 300, debt: market === 'MY' ? 50 : 100,
        cash: market === 'MY' ? 30 : 120, shares: null, shareChangePercent: null,
        revenueGrowthPercent: 10, grossMarginPercent: 40, operatingMarginPercent: market === 'MY' ? 0 : 22,
        reportingPeriod: market === 'MY' ? '2025-06-30' : '2025-09-27', source: 'Yahoo Finance',
    };
    const prior = symbol === 'MSFT' ? [['2022-09-30', 40], ['2023-09-30', null]]
        : market === 'MY' ? [['2024-06-30', -4.25], ['2023-06-30', -2]]
        : [['2023-09-30', 22], ['2024-09-28', 22]];
    const history = [{ ...annual, currency }, ...prior.map(([reportingPeriod, operatingMarginPercent]) =>
        ({ ...annual, currency, reportingPeriod, operatingMarginPercent }))];
    Object.assign(data.fundamentals, annual, { history });
    Object.assign(data.valuation, { priceEarnings: market === 'MY' ? null : 25, priceSales: 2, reportingPeriod: annual.reportingPeriod });
    return data;
}

export async function checkPeers({ page, base, records, output, width }) {
    const extras = ['AA', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'].map(symbol => ({ ...records[0], symbol, companyName: `Other fixture ${symbol}` }));
    const searches = [], symbolReads = [], chartReads = [];
    let mismatch = true;
    let classificationsUnavailable = false;
    await page.route('**/api/research/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const market = url.searchParams.get('market');
        const symbol = url.pathname.split('/').at(-1);
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (url.pathname === '/api/research/watchlist' && request.method() === 'GET') return ok([...records, ...extras]);
        if (url.pathname === '/api/research/search') {
            const candidate = url.searchParams.get('q');
            searches.push({ market, candidate, method: request.method(), body: request.postData() });
            if (candidate === 'P2') return route.fulfill({ status: 502, json: { success: false, error: 'Raw fixture provider error' } });
            if (classificationsUnavailable) return ok([]);
            const match = classifications[candidate];
            const hit = (listing, sector, industry) => ({ symbol: listing, name: `Fixture ${listing}`, market, exchange: 'NMS', instrumentType: 'EQUITY', sector, industry });
            return ok(match ? [hit(candidate, ...match)] : candidate === 'P3' ? [hit(candidate, null, null)] : [hit('OTHER', 'Technology', 'Devices')]);
        }
        if (url.pathname.startsWith('/api/research/symbol/')) {
            symbolReads.push({ symbol, market, benchmark: url.searchParams.get('benchmark') });
            const snapshot = snapshotFor(symbol, market);
            if (symbol === '1155' && mismatch) snapshot.market = 'US';
            return ok(snapshot);
        }
        if (url.pathname.startsWith('/api/research/chart/')) {
            chartReads.push({ symbol, market });
            return ok({ symbol, market, fetchedAt: records[0].updatedAt, chart });
        }
        return route.fallback();
    });

    await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=financials`, { waitUntil: 'domcontentloaded' });
    const nav = page.getByRole('navigation', { name: 'Company research' });
    await page.getByRole('region', { name: 'Financials & valuation' }).getByText('22%', { exact: true }).first().waitFor();
    assert.deepEqual(searches, []);
    assert.deepEqual(chartReads, []);
    assert.deepEqual(symbolReads, [{ symbol: 'AAPL', market: 'US', benchmark: 'defer' }]);

    await nav.getByRole('link', { name: 'Overview', exact: true }).click();
    const overlay = page.getByTestId('v9-peer-overlay-bar');
    await overlay.waitFor();
    await overlay.getByRole('button', { name: '+ MSFT' }).and(overlay.getByTitle('Same industry')).waitFor();
    assert.deepEqual((await overlay.getByRole('button').allTextContents()).slice(0, 3), ['+ MSFT', '+ NVDA', '+ AA']);
    assert.deepEqual(searches.map(item => item.candidate).sort(), ['AA', 'MSFT', 'NVDA', 'P2', 'P2', 'P3', 'P4', 'P5', 'P6']);
    assert.equal(await overlay.getByRole('button', { name: '+ MSFT' }).getAttribute('title'), 'Same industry');
    assert.equal(await overlay.getByRole('button', { name: '+ NVDA' }).getAttribute('title'), 'Same sector');
    assert.equal(await overlay.getByRole('button', { name: '+ AA' }).getAttribute('title'), null);
    assert.ok(searches.every(item => item.market === 'US' && item.method === 'GET' && item.body === null));
    assert.equal(symbolReads.length, 1);
    assert.deepEqual(chartReads, []);

    await nav.getByRole('link', { name: 'Peers', exact: true }).click();
    const peers = page.getByTestId('research-peers');
    await peers.getByRole('link', { name: 'Overlay MSFT on chart' }).waitFor();
    await peers.getByText('Industry or sector information is missing for some saved peers.').waitFor();
    assert.deepEqual(await peers.locator('[aria-label="Selected peers"] b').allTextContents(), ['MSFT', 'NVDA', 'AA']);
    assert.equal(await peers.getByText('Same industry', { exact: true }).count(), 1);
    assert.equal(await peers.getByText('Same sector', { exact: true }).count(), 1);
    await peers.getByRole('button', { name: '+ P2', exact: true }).waitFor();
    await peers.getByRole('button', { name: '+ P3', exact: true }).waitFor();
    assert.equal(await peers.getByText('Raw fixture provider error').count(), 0);
    await peers.getByRole('link', { name: 'Overlay MSFT on chart' }).click();
    await page.getByTestId('v9-peer-overlay-line-MSFT').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('overlay'), 'MSFT');
    assert.equal(await overlay.getByRole('button', { name: 'MSFT', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(chartReads, [{ symbol: 'MSFT', market: 'US' }]);
    await overlay.getByRole('button', { name: '+ NVDA' }).click();
    await page.getByTestId('v9-peer-overlay-line-NVDA').waitFor();
    await nav.getByRole('link', { name: 'Peers', exact: true }).click();
    await peers.getByRole('link', { name: 'Remove MSFT chart overlay' }).click();
    await peers.getByRole('link', { name: 'Overlay MSFT on chart' }).waitFor();
    await nav.getByRole('link', { name: 'Overview', exact: true }).click();
    await page.getByTestId('v9-peer-overlay-line-NVDA').waitFor();
    assert.equal(await page.getByTestId('v9-peer-overlay-line-MSFT').count(), 0);
    assert.deepEqual(chartReads, [{ symbol: 'MSFT', market: 'US' }, { symbol: 'NVDA', market: 'US' }]);
    assert.equal(searches.length, 9);

    await nav.getByRole('link', { name: 'Compare', exact: true }).click();
    const compare = page.getByRole('region', { name: 'Compare saved stocks' });
    const second = compare.getByLabel('Second stock');
    await second.waitFor();
    assert.equal(await compare.getByLabel('First stock').inputValue(), 'US:AAPL');
    const duplicate = await second.locator('option[value="US:AAPL"]').evaluate(option => ({ disabled: option.disabled, markup: option.outerHTML }));
    assert.equal(duplicate.disabled, true, duplicate.markup);
    assert.ok(!symbolReads.some(read => read.market === 'MY'));
    await second.selectOption('MY:1155');
    await compare.getByText('Reading unavailable for 1155 (MY).').waitFor();
    const table = compare.getByRole('table', { name: 'Saved stock comparison' });
    await table.getByRole('cell', { name: 'USD 200.00', exact: true }).waitFor();
    mismatch = false;
    await compare.getByRole('button', { name: 'Retry' }).click();
    await table.getByRole('cell', { name: 'MYR 40.00', exact: true }).waitFor();
    for (const literal of ['USD 20', 'MYR -20', '22%', '0%', '25.00×']) {
        await table.getByRole('cell', { name: literal, exact: true }).first().waitFor();
    }
    const pe = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Price / earnings', exact: true }) });
    assert.deepEqual(await pe.getByRole('cell').allTextContents(), ['25.00×', 'Unavailable']);
    assert.deepEqual(symbolReads.filter(read => read.symbol === '1155'), [
        { symbol: '1155', market: 'MY', benchmark: 'defer' }, { symbol: '1155', market: 'MY', benchmark: 'defer' },
    ]);
    assert.equal(searches.length, 9);
    assert.equal(chartReads.length, 2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (output) await page.screenshot({ path: `${output}/compare-${width}.png` });

    const trend = table.getByRole('rowgroup', { name: 'Annual operating margins' });
    const yearCells = year => trend.getByRole('row', { name: new RegExp('^Year ended in ' + year) }).getByRole('cell');
    const cellLines = async year => (await yearCells(year).allInnerTexts()).map(text => text.split('\n'));
    assert.deepEqual(await cellLines(2023), [['22%', '2023-09-30'], ['-2%', '2023-06-30']]);
    assert.deepEqual(await cellLines(2024), [['22%', '2024-09-28', '0 pp'], ['-4.25%', '2024-06-30', '-2.25 pp']]);
    assert.deepEqual(await cellLines(2025), [['22%', '2025-09-27', '0 pp'], ['0%', '2025-06-30', '+4.25 pp']]);
    const bounds = await yearCells(2025).evaluateAll(cells => cells.map(cell => {
        const { left, right } = cell.getBoundingClientRect();
        return { left, right, fits: cell.scrollWidth <= cell.clientWidth + 1 };
    }));
    assert.ok(bounds.every(cell => cell.fits && cell.left >= 0 && cell.right <= width + 1));
    assert.ok(bounds[0].right <= bounds[1].left + 1);
    if (output) {
        await trend.evaluate(element => element.scrollIntoView({ block: 'center' }));
        await trend.screenshot({ path: `${output}/margin-trends-${width}.png` });
    }

    await second.selectOption('US:MSFT');
    await table.getByRole('columnheader', { name: 'MSFT (US)' }).waitFor();
    await yearCells(2025).nth(1).getByText('22%', { exact: true }).waitFor();
    assert.deepEqual(await cellLines(2023), [['22%', '2023-09-30'], ['2023-09-30']]);
    assert.deepEqual(await cellLines(2024), [['22%', '2024-09-28', '0 pp'], ['']]);
    assert.deepEqual(await cellLines(2025), [['22%', '2025-09-27', '0 pp'], ['22%', '2025-09-27']]);
    assert.equal(await trend.getByText('2022-09-30').count(), 0);

    await page.goto(`${base}/v9?view=research&ticker=P8&market=US&tab=peers`, { waitUntil: 'domcontentloaded' });
    await peers.getByText('Industry and sector information is unavailable for P8.').waitFor();
    await peers.getByRole('link', { name: 'Overlay AAPL on chart' }).waitFor();
    assert.equal(await peers.getByText(/^Same (industry|sector)$/).count(), 0);
    assert.equal(searches.length, 9);

    classificationsUnavailable = true;
    await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=peers`, { waitUntil: 'domcontentloaded' });
    await peers.getByText('Industry and sector information is unavailable for saved peers.').waitFor();
    assert.deepEqual(await peers.locator('[aria-label="Selected peers"] b').allTextContents(), ['AA', 'MSFT', 'NVDA']);
    assert.equal(await peers.getByText(/^Same (industry|sector)$/).count(), 0);
    assert.equal(await peers.getByText('Raw fixture provider error').count(), 0);
}
