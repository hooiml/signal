import assert from 'node:assert/strict';

const pinKey = 'signal.research-compare-pins.v1';
const guestKey = 'signal.guest-research.v1';
const guest = JSON.stringify({
    version: 1,
    guestId: '309e7b4a-bf95-4e20-a5d3-28032526d295',
    records: [{ market: 'US', symbol: 'MSFT', companyName: 'Fixture MSFT', notes: 'Guest research fixture' }],
});
const savedPair = [{ market: 'US', symbol: 'AAPL' }, { market: 'MY', symbol: 'AAPL' }];

function compareUrl(base, ticker, market, first, second) {
    const query = new URLSearchParams({ view: 'research', tab: 'compare', ticker, market });
    if (first) query.set('compareFirst', first);
    if (second) query.set('comparePeer', second);
    return `${base}/v9?${query}`;
}

export async function checkPins({ page, base, context, requests, output, width, owner }) {
    await context.addInitScript(({ guest, guestKey }) => {
        if (!localStorage.getItem(guestKey)) localStorage.setItem(guestKey, guest);
    }, { guest, guestKey });
    const unpaired = compareUrl(base, 'MSFT', 'US');
    const paired = compareUrl(base, 'AAPL', 'US', 'US:AAPL', 'MY:AAPL');
    const reversed = compareUrl(base, 'AAPL', 'MY', 'MY:AAPL', 'US:AAPL');
    const heading = page.getByRole('heading', { name: 'Compare stocks' });
    const region = page.getByRole('region', { name: 'Pinned pairs' });
    const pin = region.getByRole('button', { name: /^Pin pair$/ });
    const label = 'AAPL (US) and AAPL (MY)';
    const open = region.getByRole('link', { name: label });
    const table = page.getByRole('table', { name: 'Stock comparison' });
    const price = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Price', exact: true }) });
    const pins = () => page.evaluate(key => localStorage.getItem(key), pinKey);
    const verifyPair = async (first, second) => {
        await price.getByText(/^MYR /).waitFor();
        await price.getByText(/^USD /).waitFor();
        assert.deepEqual(await table.getByRole('columnheader').allTextContents(), ['Metric', first, second]);
    };

    await page.goto(unpaired, { waitUntil: 'domcontentloaded' });
    await heading.waitFor();
    assert.equal(await pin.count(), 0);
    assert.equal(await pins(), null);
    await page.goto(paired, { waitUntil: 'domcontentloaded' });
    await verifyPair('AAPL (US)', 'AAPL (MY)');

    await page.evaluate(key => {
        const write = Storage.prototype.setItem;
        window.restoreFixtureStorage = () => { Storage.prototype.setItem = write; };
        Storage.prototype.setItem = function (name, value) {
            if (name === key) throw new DOMException('Fixture quota exceeded', 'QuotaExceededError');
            return write.call(this, name, value);
        };
    }, pinKey);
    await pin.press('Enter');
    await region.getByRole('status').getByText(/could not be saved/).waitFor();
    assert.equal(await region.getByText('Saved on this device').count(), 0);
    assert.equal(await pins(), null);

    await page.evaluate(() => window.restoreFixtureStorage());
    await pin.press('Enter');
    await region.getByText('Saved on this device', { exact: true }).waitFor();
    await open.waitFor();
    assert.deepEqual(JSON.parse(await pins()), [savedPair]);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), guestKey), guest);
    await region.screenshot({ path: `${output}/pins-${owner ? 'owner' : 'guest'}-${width}.png`, animations: 'disabled' });

    await page.goto(reversed, { waitUntil: 'domcontentloaded' });
    await verifyPair('AAPL (MY)', 'AAPL (US)');
    assert.equal(await region.getByRole('button', { name: 'Pair pinned' }).getAttribute('aria-disabled'), 'true');
    assert.deepEqual(JSON.parse(await pins()), [savedPair]);

    await page.goto(unpaired, { waitUntil: 'domcontentloaded' });
    await open.waitFor();
    assert.equal(await table.count(), 0);
    await open.press('Enter');
    await page.waitForURL(url => url.searchParams.get('compareFirst') === 'US:AAPL'
        && url.searchParams.get('comparePeer') === 'MY:AAPL');
    await verifyPair('AAPL (US)', 'AAPL (MY)');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await verifyPair('AAPL (US)', 'AAPL (MY)');
    await region.getByText('Saved on this device', { exact: true }).waitFor();

    const remove = region.getByRole('button', { name: `Remove ${label}` });
    await remove.press('Enter');
    await region.getByRole('status').getByText('Pinned pair removed.', { exact: true }).waitFor();
    assert.equal(await open.count(), 0);
    assert.equal(await pins(), null);
    assert.ok(await region.evaluate(element => document.activeElement === element));
    await verifyPair('AAPL (US)', 'AAPL (MY)');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), guestKey), guest);

    const malformed = JSON.stringify([savedPair, [{ market: 'OTHER', symbol: 'AAPL' }, savedPair[1]]]);
    await page.evaluate(({ pinKey, malformed }) => localStorage.setItem(pinKey, malformed), { pinKey, malformed });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await region.getByRole('status').getByText(/could not be read/).waitFor();
    assert.ok(await pin.isDisabled());
    assert.equal(await pins(), malformed);

    await page.addInitScript(key => {
        const read = Storage.prototype.getItem;
        Storage.prototype.getItem = function (name) {
            if (name === key) throw new DOMException('Fixture blocked storage', 'SecurityError');
            return read.call(this, name);
        };
    }, pinKey);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await region.getByRole('status').getByText(/browser storage could not be read/).waitFor();
    assert.ok(await pin.isDisabled());
    await verifyPair('AAPL (US)', 'AAPL (MY)');
    const expectedQuotes = owner ? ['MY:1155', 'US:AAPL', 'US:MSFT', 'US:NVDA'] : ['US:MSFT'];
    for (const { method, path, body } of requests) {
        if (method === 'GET' || !path.startsWith('/api/research/')) continue;
        assert.equal(method, 'POST');
        assert.equal(path, '/api/research/quotes', 'Pinning must not write research data');
        const quotes = JSON.parse(body);
        assert.deepEqual(quotes.map(({ market, symbol }) => market + ':' + symbol).sort(), expectedQuotes);
        assert.deepEqual(quotes, quotes.map(({ market, symbol }) => ({ market, symbol })));
    }
}
