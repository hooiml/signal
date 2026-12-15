import assert from 'node:assert/strict';
import { researchReadFixture, researchSnapshotFixture } from '../harness/research-read-fixture.mjs';
import { annualCashFlowFacts, annualHistoryFixture } from './v9-pr21-annual-fixture.mjs';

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

// Exercise the real SEC adapter, including the DEI namespace and independently
// dated balance-sheet observations, through the rendered Research surfaces.
function balanceFacts(matched) {
    const instant = (end, val) => ({ end, val, filed: '2026-02-20', form: '10-K', accn: '0000000000-26-000001' });
    const annual = val => ({ start: '2025-01-01', end: '2025-12-31', val, filed: '2026-02-20', form: '10-K', fp: 'FY', accn: '0000000000-26-000001' });
    const usd = (...entries) => ({ units: { USD: entries } });
    return { facts: {
        'us-gaap': {
            Revenues: usd(annual(1000)), NetIncomeLoss: usd(annual(500)),
            CashAndCashEquivalentsAtCarryingValue: usd(instant('2025-12-31', 100)),
            LongTermDebtCurrent: usd(instant(matched ? '2025-12-31' : '2025-09-30', 30)),
            LongTermDebtNoncurrent: usd(instant(matched ? '2025-12-31' : '2025-09-30', 50)),
        },
        dei: { EntityCommonStockSharesOutstanding: { units: { shares: [instant('2026-02-01', 10)] } } },
    } };
}

function snapshotFor(symbol, market) {
    const data = structuredClone(researchSnapshotFixture.data);
    const currency = market === 'MY' ? 'MYR' : 'USD';
    Object.assign(data, { symbol, market, chart });
    Object.assign(data.quote, { name: `Fixture ${symbol}`, price: market === 'MY' ? 40 : 200, currency, observedAt: data.fetchedAt });
    const classification = classifications[symbol];
    if (classification || /^P[2-8]$/.test(symbol) || (market === 'MY' && symbol === '1155')) data.quote.instrumentType = 'EQUITY';
    if (data.quote.instrumentType === 'EQUITY') data.quote.classification = {
        sector: classification?.[0] ?? null, industry: classification?.[1] ?? null, instrumentType: 'EQUITY', source: 'Yahoo Finance', retrievedAt: new Date().toISOString(),
    };
    const { annual, history, annualCurrencyMismatches } = annualHistoryFixture(symbol, market);
    Object.assign(data.fundamentals, annual, { history, ...(annualCurrencyMismatches ? { annualCurrencyMismatches } : {}) });
    if (annual.source === 'Yahoo Finance') {
        const balance = { reportingPeriods: [annual.reportingPeriod], currency };
        data.fundamentals.metricProvenance = { cash: balance, debt: balance,
            shares: { reportingPeriods: [], currency: null }, shareChange: { reportingPeriods: [], currency: null } };
    }
    Object.assign(data.valuation, { priceEarnings: market === 'MY' ? null : 25, priceSales: 2, reportingPeriod: annual.reportingPeriod });
    return data;
}

export async function checkPeers({ page, base, records, output, width }) {
    const fixture = researchReadFixture();
    const { parseSecCompanyFacts } = fixture.load('src/lib/research/sec-edgar.ts');
    const { calculateValuation, selectSecValuationShares } = fixture.load('src/lib/research/valuation.ts');
    const { alignedBalanceSheet } = fixture.load('src/lib/research/balance-sheet.ts');
    const cashPeriods = currency => parseSecCompanyFacts(annualCashFlowFacts(currency), 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json');
    const extras = ['AA', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'].map(symbol => ({ ...records[0], symbol, companyName: `Other fixture ${symbol}` }));
    const searches = [], symbolReads = [], chartReads = [];
    let mismatch = true;
    let classificationsUnavailable = false;
    let releaseFirstPeer;
    const firstPeerGate = new Promise(resolve => { releaseFirstPeer = resolve; });
    let holdFirstPeer = true;
    await page.route('**/api/research/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const market = url.searchParams.get('market');
        const symbol = url.pathname.split('/').at(-1);
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (url.pathname.startsWith('/api/research/valuation-plan/')) return ok(null);
        if (url.pathname.startsWith('/api/research/valuation-history/')) return ok({ symbol, market, observations: [], capabilities: {}, warnings: [] });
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
            if (symbol === '1155' && holdFirstPeer) {
                holdFirstPeer = false;
                await firstPeerGate;
            }
            const snapshot = snapshotFor(symbol, market);
            if (symbol === 'P5' || symbol === 'P4') snapshot.fundamentals = cashPeriods(symbol === 'P5' ? 'USD' : 'EUR');
            if (symbol === 'P2' || symbol === 'P3') {
                const fundamentals = parseSecCompanyFacts(balanceFacts(symbol === 'P2'), 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json');
                const selected = selectSecValuationShares(fundamentals, {
                    observedAt: snapshot.quote.observedAt, splitDates: [],
                    splitCoverage: { startDate: '2025-09-15', endDate: snapshot.quote.observedAt.slice(0, 10) },
                });
                snapshot.fundamentals = fundamentals;
                Object.assign(snapshot.valuation, calculateValuation({ price: 200, shares: selected.count,
                    annualRevenue: fundamentals.annualRevenue, annualNetIncome: fundamentals.annualNetIncome,
                    freeCashFlow: fundamentals.freeCashFlow, netCash: alignedBalanceSheet(fundamentals)?.netCash ?? null }), {
                    shareCount: selected.count, shareDate: selected.provenance?.reportingDate ?? null,
                    shareSource: selected.provenance?.source ?? null,
                    shareBasis: selected.provenance ? 'SEC outstanding shares' : null,
                    secShare: selected.provenance ?? undefined, reportingPeriod: fundamentals.reportingPeriod,
                });
            }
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
    const financials = page.getByRole('table', { name: 'Profit and free cash flow' });
    await financials.waitFor();
    for (const heading of ['Fiscal year end', 'Net income', 'Free cash flow']) {
        await financials.getByRole('columnheader', { name: heading, exact: true }).waitFor();
    }
    const financialRows = financials.locator('tbody tr');
    assert.equal(await financialRows.count(), 3);
    for (const [index, date, income, cashFlow, source] of [
        [0, '2025-09-27', '-300', '0', 'Yahoo Finance'], [1, '2024-09-28', '0', '-200', 'Yahoo Finance'],
        [2, '2023-09-30', 'Unavailable', '50B', 'Yahoo Finance'],
    ]) {
        assert.match(await financialRows.nth(index).getByRole('rowheader').innerText(), new RegExp(`${date}.*USD.*${source}`, 's'));
        assert.deepEqual(await financialRows.nth(index).getByRole('cell').allInnerTexts(), [income, cashFlow]);
    }
    assert.equal(await financials.getByText('2021-09-30').count(), 0);
    assert.equal(await financials.getByText('50B', { exact: true }).getAttribute('title'), '50,000,000,000');
    assert.equal(await financials.getByRole('link', { name: /Yahoo Finance/ }).first().getAttribute('href'), 'https://finance.yahoo.com/quote/AAPL/financials/');
    const assertFinancialFit = async table => {
        const cells = await table.locator('tbody th, tbody td').evaluateAll(elements => elements.map(element => {
            const { left, right } = element.getBoundingClientRect();
            return { left, right, fits: element.scrollWidth <= element.clientWidth + 1 };
        }));
        assert.ok(cells.every(cell => cell.fits && cell.left >= 0 && cell.right <= width + 1), JSON.stringify(cells));
    };
    await assertFinancialFit(financials);
    const captureFinancials = async (element, name) => {
        if (!output) return;
        await element.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await element.screenshot({ path: `${output}/financials-${name}-${width}.png` });
    };
    await captureFinancials(financials, 'history');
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
    const compare = page.getByRole('region', { name: 'Compare stocks' });
    const second = compare.getByLabel('Second stock');
    await second.waitFor();
    assert.equal(await compare.getByLabel('First stock').inputValue(), 'US:AAPL');
    const duplicate = await second.locator('option[value="US:AAPL"]').evaluate(option => ({ disabled: option.disabled, markup: option.outerHTML }));
    assert.equal(duplicate.disabled, true, duplicate.markup);
    assert.ok(!symbolReads.some(read => read.market === 'MY'));
    await second.selectOption('MY:1155');
    const loadingTrend = compare.getByRole('rowgroup', { name: 'Annual operating margins' });
    await compare.getByRole('status').filter({ hasText: 'Loading 1155 (MY)…' }).waitFor();
    await loadingTrend.getByRole('cell').nth(1).locator('[aria-hidden="true"]').waitFor();
    releaseFirstPeer();
    await compare.getByText('Reading unavailable for 1155 (MY).').waitFor();
    await loadingTrend.getByText('Unavailable', { exact: true }).first().waitFor();
    const table = compare.getByRole('table', { name: 'Stock comparison' });
    await table.getByRole('cell', { name: 'USD 200.00', exact: true }).waitFor();
    mismatch = false;
    await compare.getByRole('button', { name: 'Retry' }).click();
    await table.getByRole('cell', { name: 'MYR 40.00', exact: true }).waitFor();
    for (const literal of ['USD 20 · 2025-09-27', 'MYR -20 · 2025-06-30', '22%', '0%', '25.00×']) {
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
    assert.deepEqual(await cellLines(2023), [['22%', '2023-09-30'], ['Margin unavailable', '2023-09-30']]);
    assert.deepEqual(await cellLines(2024), [['22%', '2024-09-28', '0 pp'], ['No annual record']]);
    assert.deepEqual(await cellLines(2025), [['22%', '2025-09-27', '0 pp'], ['22%', '2025-09-27']]);
    assert.equal(await trend.getByText('2022-09-30').count(), 0);
    if (output) await trend.screenshot({ path: `${output}/margin-gaps-${width}.png` });

    await second.selectOption('US:P8');
    await table.getByRole('columnheader', { name: 'P8 (US)' }).waitFor();
    await yearCells(2025).nth(1).getByText('Margin unavailable', { exact: true }).waitFor();
    assert.deepEqual((await cellLines(2025))[1], ['Margin unavailable', '2025-09-27']);
    if (output) await trend.screenshot({ path: `${output}/margin-currency-gap-${width}.png` });

    await page.goto(`${base}/v9?view=research&ticker=P8&market=US&tab=financials`, { waitUntil: 'domcontentloaded' });
    const conflictTable = page.getByRole('table', { name: 'Profit and free cash flow' });
    const mismatchOnlyRow = conflictTable.locator('tbody tr').filter({ hasText: '2025-09-27' });
    await mismatchOnlyRow.getByText('Incompatible currency').waitFor();
    const mismatchCells = await mismatchOnlyRow.getByRole('cell').allInnerTexts();
    assert.match(mismatchCells[0], /GBP -999/);
    assert.match(mismatchCells[0], /Incompatible currency/);
    assert.equal(mismatchCells[1], 'Unavailable');
    assert.equal(await mismatchOnlyRow.getByRole('link', { name: /Yahoo Finance/ }).getAttribute('href'), 'https://finance.yahoo.com/quote/P8/financials/');
    const incompatibleRow = conflictTable.locator('tbody tr').filter({ hasText: '2024-09-28' });
    const incompatibleCells = await incompatibleRow.getByRole('cell').allInnerTexts();
    assert.equal(incompatibleCells[0], '0');
    assert.match(incompatibleCells[1], /USD 0/);
    assert.match(incompatibleCells[1], /Incompatible currency/);
    await incompatibleRow.getByText('EUR', { exact: true }).waitFor();
    assert.equal(await incompatibleRow.getByRole('link', { name: /Yahoo Finance/ }).getAttribute('href'), 'https://finance.yahoo.com/quote/P8/financials/');
    const secRow = conflictTable.getByRole('row').filter({ hasText: '2023-09-30' });
    assert.equal(await secRow.getByRole('link', { name: /SEC EDGAR/ }).getAttribute('href'), 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json');
    await assertFinancialFit(conflictTable);
    await captureFinancials(conflictTable, 'gaps');

    await page.goto(`${base}/v9?view=research&ticker=P6&market=US&tab=financials`, { waitUntil: 'domcontentloaded' });
    const secOnlyTable = page.getByRole('table', { name: 'Profit and free cash flow' });
    const secOnlyRows = secOnlyTable.locator('tbody tr');
    await secOnlyRows.first().getByText('Incompatible currency').first().waitFor();
    assert.equal(await secOnlyRows.count(), 1);
    const secOnlyCells = await secOnlyRows.first().getByRole('cell').allInnerTexts();
    assert.match(secOnlyCells[0], /EUR -125/);
    assert.match(secOnlyCells[0], /Incompatible currency/);
    assert.match(secOnlyCells[1], /GBP/);
    assert.match(secOnlyCells[1], /USD/);
    assert.match(secOnlyCells[1], /Incompatible currency/);
    assert.doesNotMatch(secOnlyCells[1], /\d/);
    assert.equal(await secOnlyRows.first().getByRole('link', { name: /SEC EDGAR/ }).getAttribute('href'), 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json');

    await page.goto(`${base}/v9?view=research&ticker=P5&market=US&tab=financials`, { waitUntil: 'domcontentloaded' });
    const cashTable = page.getByRole('table', { name: 'Profit and free cash flow' });
    for (const [year, lines] of [
        [2025, ['Unavailable', 'USD fiscal periods differ. Operating cash flow starts 2025-01-01. Capital spending starts 2025-02-01.']],
        [2024, ['-25', 'Operating cash flow 0', 'Less capital spending 25']],
        [2023, ['0', 'Operating cash flow 50', 'Less capital spending 50']],
    ]) {
        const row = cashTable.getByRole('row').filter({ hasText: `${year}-12-31` });
        await row.getByRole('link', { name: 'SEC EDGAR source' }).waitFor();
        assert.deepEqual((await row.getByRole('cell').last().innerText()).split(/\n+/), lines);
    }
    await assertFinancialFit(cashTable);
    await captureFinancials(cashTable, 'sec-periods');

    await page.goto(`${base}/v9?view=research&ticker=P4&market=US&tab=financials`, { waitUntil: 'domcontentloaded' });
    const foreignCash = cashTable.getByRole('row').filter({ hasText: '2024-12-31' }).getByRole('cell').last();
    await foreignCash.getByText('Incompatible currency').waitFor();
    assert.deepEqual((await foreignCash.innerText()).split(/\n+/), [
        'EUR -25', 'Operating cash flow 0', 'Less capital spending 25', 'Incompatible currency',
    ]);
    await assertFinancialFit(cashTable);

    await page.goto(`${base}/v9?view=research&ticker=P7&market=US&tab=financials`, { waitUntil: 'domcontentloaded' });
    const emptyFinancials = page.getByRole('region', { name: 'Profit and free cash flow' });
    await emptyFinancials.getByText('Annual history unavailable.', { exact: true }).waitFor();
    await captureFinancials(emptyFinancials, 'empty');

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
    // Mismatched SEC dates must remain visible while every derived net-cash
    // surface withholds the value. A matching peer proves the positive path.
    await page.goto(`${base}/v9?view=research&ticker=P3&market=US&tab=financials`, { waitUntil: 'domcontentloaded' });
    const balanceGap = page.getByTestId('balance-sheet-gap');
    await balanceGap.waitFor();
    const gapText = await balanceGap.innerText();
    assert.match(gapText, /Reporting dates differ/);
    assert.match(gapText, /100/);
    assert.match(gapText, /2025-12-31/);
    assert.match(gapText, /80|30[\s\S]*50/);
    assert.match(gapText, /2025-09-30/);
    await captureFinancials(balanceGap, 'balance-gap');

    await page.goto(`${base}/v9?view=research&ticker=P3&market=US&tab=overview`, { waitUntil: 'domcontentloaded' });
    const annualCard = page.getByTestId('v9-annual-financials');
    await annualCard.getByRole('button', { name: 'Cushion & Shares' }).click();
    await annualCard.getByText(/Reporting dates differ/).waitFor();
    assert.equal(await annualCard.getByText('Net cash: USD 20', { exact: true }).count(), 0);
    await captureFinancials(annualCard, 'balance-overview');

    await page.goto(`${base}/v9?view=research&ticker=P3&market=US&tab=compare`, { waitUntil: 'domcontentloaded' });
    await second.selectOption('US:P2');
    await table.getByRole('columnheader', { name: 'P2 (US)' }).waitFor();
    const netCash = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Net cash / (debt)', exact: true }) });
    await netCash.getByText('USD 20 · 2025-12-31', { exact: true }).waitFor();
    const netCells = await netCash.getByRole('cell').allInnerTexts();
    assert.match(netCells[0], /Unavailable/);
    assert.match(netCells[0], /Reporting dates differ/);
    assert.match(netCells[1], /USD 20/);
    const compareShares = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Shares used for valuation', exact: true }) });
    assert.match((await compareShares.getByRole('cell').allInnerTexts())[1], /10[\s\S]*outstanding[\s\S]*2026-02-01/i);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await captureFinancials(table, 'balance-compare');

    await page.goto(`${base}/v9?view=research&ticker=P2&market=US&tab=valuation`, { waitUntil: 'domcontentloaded' });
    const valuation = page.getByRole('region', { name: 'Financials & valuation' });
    const shareRow = valuation.locator('dl > div').filter({ hasText: 'Shares used for valuation' });
    await shareRow.waitFor();
    const shareText = await shareRow.innerText();
    assert.match(shareText, /10/);
    assert.match(shareText, /1 Feb 2026/);
    assert.match(shareText, /outstanding/i);
    assert.match(shareText, /SEC EDGAR/);
    await valuation.getByText('SEC fact dei:EntityCommonStockSharesOutstanding · 10-K filed 2026-02-20 · 0000000000-26-000001', { exact: true }).waitFor();
    await valuation.getByText('4×', { exact: true }).first().waitFor();
    await captureFinancials(shareRow, 'valuation-shares');

}
