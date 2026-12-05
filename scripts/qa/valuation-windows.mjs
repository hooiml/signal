import assert from 'node:assert/strict';

export async function checkValuationWindows(browser, baseUrl, report, snapshot, viewport) {
    assert.ok(['127.0.0.1', 'localhost'].includes(new URL(baseUrl).hostname));
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    const page = await context.newPage();
    const requests = [];
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const original = report.observations[0];
    const filing = (filedAt, priceDate, value, amended = false) => ({
        ...original, id: filedAt, filedAt, priceDate, facts: [], form: amended ? '10-K/A' : '10-K',
        fiscalPeriodStart: `${Number(filedAt.slice(0, 4)) - 1}-01-01`,
        isAmendment: amended, restatementStatus: amended ? 'amended-values-changed' : 'original',
        fiscalPeriodEnd: `${Number(filedAt.slice(0, 4)) - 1}-12-31`,
        priceEarnings: { ...original.priceEarnings, value },
        freeCashFlowYield: { ...original.freeCashFlowYield, value: null, unavailableReason: 'Missing capex' },
    });
    const filings = [
        filing('2023-07-25', '2023-07-26', 80),
        filing('2023-07-26', '2023-07-27', 10, true),
        filing('2024-02-15', '2024-02-16', null),
        filing('2025-02-18', '2025-02-19', 22),
        filing('2020-02-18', '2020-02-19', 100),
    ];
    let returnedFilings = filings;
    const generatedAt = report.generatedAt;
    snapshot.quote = { ...snapshot.quote, instrumentType: 'EQUITY', classification: {
        instrumentType: 'EQUITY', source: 'Yahoo Finance', retrievedAt: generatedAt, sector: null, industry: null,
    } };
    snapshot.valuation.priceEarnings = 57;
    await page.clock.setFixedTime(new Date(generatedAt));
    await page.route('**/api/**', route => {
        const { pathname, search } = new URL(route.request().url());
        requests.push({ pathname, method: route.request().method(), search });
        const read = data => route.fulfill({ json: { success: true, data } });
        if (pathname === '/api/owner/session') return read({ configured: false, unlocked: false });
        if (pathname === '/api/research/watchlist') return read([]);
        if (pathname === '/api/research/symbol/MSFT') return read(snapshot);
        if (pathname === '/api/research/valuation-history/MSFT') return read({ ...report, observations: returnedFilings });
        return read({});
    });

    const panel = page.getByTestId('v8-historical-valuation');
    const open = async () => {
        await page.goto(`${baseUrl}/v9?view=research&ticker=MSFT&market=US&tab=valuation`, { waitUntil: 'domcontentloaded' });
        await panel.locator('summary').first().click();
        await panel.getByRole('group', { name: 'Filing date window' }).waitFor();
    };
    const stats = async () => {
        const values = [];
        for (const name of ['Filing low', 'Filing median', 'Filing high']) {
            values.push(await panel.getByText(name, { exact: true }).locator('..').locator('strong').innerText());
        }
        return values;
    };
    const historyRequests = () => requests.filter(req => req.pathname === '/api/research/valuation-history/MSFT');
    try {
        await open();
        assert.deepEqual(await stats(), ['10×', '51×', '100×']);
        assert.equal(await panel.getByRole('button', { name: 'All retained' }).getAttribute('aria-pressed'), 'true');
        await panel.getByRole('button', { name: '3 years' }).click();
        await panel.getByText(/26 Jul 2023 through 26 Jul 2026/).waitFor();
        await panel.getByText(/2 of 3 P\/E filing observations calculable.*First usable filing: 26 Jul 2023. Last usable filing: 18 Feb 2025/).waitFor();
        assert.deepEqual(await stats(), ['10×', '16×', '22×']);
        const rows = panel.getByRole('table').locator('tbody tr');
        assert.equal(await rows.count(), 3);
        assert.match(await rows.last().innerText(), /31 Dec 2022.*26 Jul 2023.*10-K\/A.*27 Jul 2023/s);
        assert.match(await rows.nth(1).innerText(), /Unavailable/);
        await panel.getByRole('button', { name: '5 years' }).click();
        assert.equal(await rows.count(), 4);
        assert.deepEqual(await stats(), ['10×', '22×', '80×']);
        await panel.getByRole('group', { name: 'Historical valuation metric' }).getByRole('button', { name: /FCF yield/ }).click();
        await panel.getByText(/0 of 4 FCF yield filing observations calculable/).waitFor();
        assert.deepEqual(await stats(), ['Unavailable', 'Unavailable', 'Unavailable']);
        assert.equal(historyRequests().length, 1);

        returnedFilings = [filings[0]];
        await open();
        assert.deepEqual(await stats(), ['80×', '80×', '80×']);
        await panel.getByRole('button', { name: '3 years' }).click();
        await panel.getByText('No retained filings fall within this window.', { exact: false }).waitFor();
        assert.equal(await rows.count(), 0);
        await panel.getByText('57×', { exact: true }).waitFor();
        assert.deepEqual(await stats(), ['Unavailable', 'Unavailable', 'Unavailable']);
        assert.equal(historyRequests().length, 2);
        returnedFilings = [];
        await open();
        await panel.getByText(/0 of 0 P\/E filing observations calculable/).waitFor();
        assert.deepEqual(await stats(), ['Unavailable', 'Unavailable', 'Unavailable']);
        assert.equal(historyRequests().length, 3, 'one report read per opened page');
        assert.ok(historyRequests().every(req => req.method === 'GET' && req.search === '?market=US'));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'viewport fits the panel');
        assert.deepEqual(errors, []);
        return { width: viewport.width, route: 'V9 Research → Valuation', fixtures: ['cutoff', 'outside', 'amendment', 'missing metric', 'sparse', 'empty window', 'empty report'], historyRequests: 3 };
    } finally {
        await context.close();
    }
}
