import assert from 'node:assert/strict';

const holdingsKey = 'signal-portfolio-holdings-v1';
const guestKey = 'signal.guest-research.v1';
const pinsKey = 'signal.research-compare-pins.v1';
const updatedAt = '2026-07-26T10:00:00.000Z';
const holdingBase = {
    accountLabel: 'Private QA account', symbol: 'DUAL', market: 'US', currency: 'USD',
    quantity: 10, averageCost: 100, importedAt: updatedAt, provenanceLabel: 'QA',
};
const holdings = JSON.stringify({
    version: 1, updatedAt, cashBalances: [],
    holdings: [
        holdingBase,
        { ...holdingBase, accountLabel: 'Other account' },
        { ...holdingBase, market: 'MY', currency: 'MYR', symbol: 'HELD' },
        { ...holdingBase, symbol: 'UNSAVED' },
    ],
});

export async function checkWatchlistCompare({ page, base, context, records, owner, requests, output, width }) {
    if (!owner) {
        await page.goto(`${base}/v9?view=research&tab=watchlist`);
        const empty = page.getByRole('region', { name: 'Watchlist', exact: true });
        await empty.getByText('Your watchlist is empty.').waitFor();
        assert.match(await empty.innerText(), /Save to watchlist/);
        assert.equal(await empty.locator('#watchlist-sort-note').count(), 0);
        assert.equal(requests.filter(({ path }) => path === '/api/research/quotes').length, 0);
    }
    const listingInputs = [
        { market: 'US', symbol: 'DUAL', companyName: 'Dual US' },
        { market: 'MY', symbol: 'DUAL', companyName: 'Dual MY' },
        { market: 'MY', symbol: 'DUAL.KL', companyName: 'Dual MY provider alias' },
        { market: 'MY', symbol: 'HELD', companyName: 'Held MY' },
        { market: 'US', symbol: 'OPEN', companyName: 'Open US' },
    ];
    const ownerRecords = listingInputs.map(listing => ({
        ...records[0], ...listing,
        monitoringRules: { ...records[0].monitoringRules, reviewAgeDays: null },
        decisionJournal: { ...records[0].decisionJournal, nextReviewAt: listing.symbol === 'DUAL' ? '2020-01-01' : null },
    }));
    const guest = JSON.stringify({
        version: 1, guestId: '309e7b4a-bf95-4e20-a5d3-28032526d295',
        records: listingInputs.map(listing => ({ ...listing, notes: 'Guest research fixture' })),
    });
    await context.addInitScript(({ holdingsKey, holdings, guestKey, guest }) => {
        if (localStorage.getItem(holdingsKey) === null) localStorage.setItem(holdingsKey, holdings);
        if (localStorage.getItem(guestKey) === null) localStorage.setItem(guestKey, guest);
    }, { holdingsKey, holdings, guestKey, guest });
    if (owner) await page.route('**/api/research/watchlist', route => route.fulfill({ json: { success: true, data: ownerRecords } }));
    await page.route('**/api/research/alerts', route => route.fulfill({ json: {
        success: true,
        data: {
            generatedAt: updatedAt, monitoredCount: listingInputs.length, warnings: [], triggerCoverage: [],
            alerts: listingInputs.filter(listing => listing.market === 'MY' && listing.symbol !== 'DUAL.KL').map(listing => ({
                ...listing, id: `${listing.market}:${listing.symbol}`, kind: 'market-condition',
                severity: 'watch', title: `${listing.symbol} fixture alert`, detail: 'Fixture alert condition', structuredTrigger: null,
            })),
        },
    } }));

    const rows = page.getByTestId('watchlist-row');
    const held = page.getByRole('button', { name: 'Held in portfolio', exact: true });
    const triggered = page.getByTestId('watchlist-triggered-filter');
    const marketPicker = page.getByRole('region', { name: 'Watchlist', exact: true }).getByRole('combobox', { name: /^Market/ });
    const compare = page.getByRole('link', { name: 'Compare selected stocks' });
    const myDual = page.getByRole('checkbox', { name: 'Select DUAL (MY) for Compare' });
    const usDual = page.getByRole('checkbox', { name: 'Select DUAL (US) for Compare' });
    const allListings = listingInputs.map(({ market, symbol }) => `${market}:${symbol}`).sort();
    const alertRequests = () => requests.filter(({ path }) => path === '/api/research/alerts');
    const checkRows = async (...listings) => {
        await page.getByText(new RegExp(`^Showing ${listings.length} of ${allListings.length} loaded stocks`)).waitFor();
        assert.deepEqual(await rows.evaluateAll(elements => elements.map(row => `${row.dataset.market}:${row.dataset.symbol}`).sort()), listings.sort());
    };

    await page.goto(`${base}/v9?view=research&tab=watchlist`);
    await checkRows(...allListings);
    await held.click();
    await checkRows('US:DUAL', 'MY:HELD');
    await marketPicker.selectOption('MY');
    await checkRows('MY:HELD');
    await held.press('Enter');
    await checkRows('MY:DUAL', 'MY:DUAL.KL', 'MY:HELD');
    assert.equal(await marketPicker.inputValue(), 'MY');
    await marketPicker.selectOption('All');

    if (owner) {
        const due = page.getByRole('button', { name: /^Due this week/ });
        await due.press('Enter');
        await checkRows('US:DUAL', 'MY:DUAL');
        await held.press('Enter');
        await checkRows('US:DUAL');
        await held.press('Enter');
        await checkRows('US:DUAL', 'MY:DUAL');
        assert.equal(await due.getAttribute('aria-pressed'), 'true');
        await page.getByRole('button', { name: 'All saved', exact: true }).press('Enter');
    }

    assert.equal(alertRequests().length, 0);
    await triggered.press('Enter');
    await page.getByTestId('watchlist-triggered-status').getByText(/Showing stocks with active alerts/).waitFor();
    await checkRows('MY:DUAL', 'MY:HELD');
    await held.press('Enter');
    await checkRows('MY:HELD');
    await held.press('Enter');
    await checkRows('MY:DUAL', 'MY:HELD');
    assert.equal(await triggered.getAttribute('aria-pressed'), 'true');
    assert.equal(alertRequests().length, 1);
    const checked = JSON.parse(alertRequests()[0].body);
    assert.deepEqual(checked.map(({ market, symbol }) => `${market}:${symbol}`).sort(), allListings);
    await triggered.press('Enter');
    await checkRows(...allListings);

    await myDual.press('Space');
    assert.equal(await compare.count(), 0);
    assert.ok(await page.getByRole('checkbox', { name: 'Select DUAL.KL (MY) for Compare' }).isDisabled());
    await usDual.press('Space');
    assert.ok(await page.getByRole('checkbox', { name: 'Select HELD (MY) for Compare' }).isDisabled());
    await page.getByRole('button', { name: 'Clear selection' }).press('Enter');
    assert.equal(await myDual.isChecked(), false);
    assert.equal(await usDual.isChecked(), false);
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Select two stocks to compare.');
    await myDual.press('Space');
    await usDual.press('Space');
    await compare.evaluate(link => link.scrollIntoView({ block: 'center' }));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Watchlist fits the viewport');
    await page.screenshot({ path: `${output}/watchlist-compare-${width}-${owner ? 'owner' : 'guest'}.png` });
    await compare.press('Enter');
    await page.waitForURL(url => url.searchParams.get('tab') === 'compare');
    const { searchParams } = new URL(page.url());
    assert.deepEqual(['market', 'ticker', 'compareFirst', 'comparePeer'].map(key => searchParams.get(key)), ['MY', 'DUAL', 'MY:DUAL', 'US:DUAL']);
    const table = page.getByRole('table', { name: 'Stock comparison', exact: true });
    const price = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Price', exact: true }) });
    await price.getByText(/^MYR /).waitFor();
    await price.getByText(/^USD /).waitFor();
    assert.deepEqual(await table.getByRole('columnheader').allTextContents(), ['Metric', 'DUAL (MY)', 'DUAL (US)']);
    assert.deepEqual(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [holdingsKey, guestKey, pinsKey]), [holdings, guest, null]);
    assert.deepEqual(requests.filter(({ method, path }) => method !== 'GET'
        && !['/api/research/quotes', '/api/research/alerts', '/api/analytics/events'].includes(path)), []);
    if (!owner) assert.equal(requests.filter(({ path }) => path === '/api/research/watchlist').length, 0);

    await page.goBack();
    await checkRows(...allListings);
    assert.equal(await compare.count(), 0);
    const updateHoldings = (value) => page.evaluate(({ key, value }) => {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
        window.dispatchEvent(new CustomEvent('signal:portfolio-holdings-change'));
    }, { key: holdingsKey, value });
    await updateHoldings(null);
    await held.press('Enter');
    await page.getByText('No accepted portfolio holdings on this device.').waitFor();
    await checkRows();
    await updateHoldings('{');
    await page.getByText('Accepted portfolio holdings could not be read.').waitFor();
    await updateHoldings(holdings);
    await checkRows('US:DUAL', 'MY:HELD');
}
