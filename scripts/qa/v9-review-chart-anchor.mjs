import assert from 'node:assert/strict';

export async function checkReviewChartAnchor({ setup, base, records, points, snapshotFor, prepareStoredResearchRecord, isMutation }) {
    const withReviews = records.map(record => {
        const saved = prepareStoredResearchRecord(record, {}, 'review');
        const dates = record.symbol === 'MSFT' ? ['2025-12-24'] : ['2026-01-03', '2026-01-02'];
        return { ...saved, reviewHistory: dates.map(date => ({ ...saved.reviewHistory[0], id: date,
            reviewedAt: date + 'T16:00:00Z' })) };
    });
    const fixture = await setup(375, 'light', true, { records: withReviews, snapshot(symbol, market) {
        const snapshot = snapshotFor(symbol, market);
        snapshot.data.chart.points = ['2026-01-02', '2026-01-05', '2026-01-06'].map((time, i) => ({
            ...points[0], time, close: [80, 100, 120][i],
        }));
        return snapshot;
    } });
    const { page, requests } = fixture;
    try {
        await page.route('**/api/research/chart/**', route => {
            const symbol = new URL(route.request().url()).pathname.split('/').at(-1);
            const days = symbol === 'MSFT' ? ['2026-01-05', '2026-01-06'] : ['2025-12-30', '2025-12-31'];
            return route.fulfill({ json: { success: true, data: { symbol, market: 'US', fetchedAt: records[0].updatedAt,
                chart: { interval: '1d', points: days.map((time, i) => ({ ...points[0], time, close: 30 + 10 * i })) },
            } } });
        });
        await page.goto(base + '/v9?view=research&market=US&ticker=AAPL', { waitUntil: 'domcontentloaded' });
        const chart = page.locator('#research-price-chart');
        const select = chart.getByRole('combobox', { name: 'Chart baseline' });
        await select.waitFor();
        assert.equal(await select.inputValue(), '');
        assert.equal(await chart.locator('[aria-label="Saved review markers"] polygon').count(), 2);
        const start = requests.length;
        await select.selectOption('earliest');
        await chart.getByText(/Review 2026-01-02 · Baseline 2026-01-02 · USD 80.00. Through 2026-01-06: 50.00%/).waitFor();
        const slider = chart.getByRole('slider');
        await slider.press('Home');
        assert.match(await slider.getAttribute('aria-valuetext'), /2026-01-02, AAPL \+0.0%/);
        await slider.press('End');
        assert.match(await slider.getAttribute('aria-valuetext'), /2026-01-06, AAPL \+50.0%/);
        await select.selectOption('latest');
        await chart.getByText(/Review 2026-01-03 · Baseline 2026-01-05 · USD 100.00. Through 2026-01-06: 20.00%/).waitFor();
        await chart.getByRole('button', { name: '+ MSFT', exact: true }).click();
        await chart.getByTestId('v9-peer-overlay-line-MSFT').waitFor();
        await select.selectOption('earliest');
        await chart.getByText(/First trading close 2026-01-02 · USD 80.00. AAPL through 2026-01-06: 50.00%. Shared baseline 2026-01-05 · USD 100.00. Through 2026-01-06: 20.00%/).waitFor();
        await chart.getByRole('button', { name: 'Clear overlay' }).click();
        await chart.getByRole('button', { name: '+ NVDA', exact: true }).click();
        await chart.getByText(/Insufficient overlap with baseline: NVDA/).waitFor();
        assert.equal(await chart.getByTestId('v9-peer-overlay-line-NVDA').count(), 0);
        await page.getByRole('group', { name: 'Quick tickers' }).getByRole('button', { name: 'US MSFT' }).click();
        await page.waitForURL(url => url.searchParams.get('ticker') === 'MSFT');
        await select.waitFor();
        assert.equal(await select.inputValue(), '');
        await select.selectOption('earliest');
        await chart.getByText(/2025-12-24 · Comparison unavailable. Review predates this chart range/).waitFor();
        assert.equal(requests.slice(start).filter(isMutation).length, 0);
    } finally {
        await fixture.context.close();
    }
}
