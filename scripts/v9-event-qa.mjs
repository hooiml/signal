import assert from 'node:assert/strict';

export async function runEventQA({ setupContext, runCheck, assertNoOverflow, base, output, discoveryFixture }) {
    const now = new Date();
    const day = n => new Date(now.getTime() + n * 86400000).toISOString().slice(0, 10);
    const event = { id: 'jobs', market: 'US', indicator: 'jobs', date: day(2), previousDate: day(-29), timeLabel: '08:30 ET',
        category: 'employment', title: 'Employment Situation', detail: 'US job growth', source: 'U.S. Bureau of Labor Statistics',
        sourceUrl: 'https://www.bls.gov/schedule/', trackedSymbols: [] };
    const macroEvents = [event, { ...event, id: 'prices', indicator: 'cpi', category: 'inflation', title: 'CPI' },
        { ...event, id: 'pending', indicator: undefined, date: day(8), title: 'Later release', timeLabel: null },
        { ...event, id: 'my', market: 'MY', indicator: undefined, title: 'Malaysia labour force', source: 'OpenDOSM',
            sourceUrl: 'https://open.dosm.gov.my/', timeLabel: '12:00 MYT' }];
    const fixture = structuredClone(discoveryFixture);
    const scan = fixture.data;
    scan.generatedAt = now.toISOString();
    for (const row of [...scan.candidates, ...scan.emergingCandidates]) if (row.catalyst) row.catalyst.date = day(4);
    scan.recoveryCandidates = [{ ...scan.candidates[0], symbol: 'TXN', name: 'Texas Instruments', momentum6MonthPercent: -6 }];
    scan.scannedCount = 7;
    scan.universeSize = 8;
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const label = `events-${width}-${theme}`;
        await runCheck(label, async () => {
            const { context, page } = await setupContext({ width, theme, seedGuest: false,
                discoveryHandler: route => route.fulfill({ json: fixture }) });
            page.setDefaultTimeout(7000);
            try {
                await page.clock.setSystemTime(now);
                const reads = [];
                let malformed = width === 375;
                await page.route('**/api/research/calendar?*', route => {
                    const req = route.request();
                    const url = new URL(req.url());
                    reads.push({ symbols: url.searchParams.get('discoverySymbols'), body: req.postData(), range: url.searchParams.get('range') });
                    return route.fulfill({ json: malformed ? { success: false } : { success: true, data: {
                        generatedAt: now.toISOString(), rangeDays: Number(url.searchParams.get('range')), timezone: 'UTC',
                        events: [], discoveryEarnings: [], macroEvents, warnings: ['Partial date coverage'],
                    } } });
                });
                await page.route('**/api/signals/event-history?*', route => route.fulfill({ json: {
                    market: 'US', indicator: 'jobs', points: [{ time: day(-30), close: 100 }, { time: day(-29), close: 101 }],
                    observations: [{ period: '2026-09', change: 7 }, { period: '2026-10', change: 12 }],
                } }));
                await page.goto(base + '/v9?market=US&mode=standard&enableSocial=false', { waitUntil: 'domcontentloaded' });
                await page.getByTestId('v9-top-stage').waitFor();
                const panel = page.getByRole('region', { name: 'Next big events' });
                if (malformed) {
                    await panel.getByText(/Calendar unavailable/).waitFor();
                    malformed = false;
                    await panel.getByRole('button', { name: 'Retry' }).click();
                }
                const next = panel.locator('summary').filter({ hasText: 'US jobs report' });
                await next.waitFor();
                assert.match(await next.innerText(), /US jobs report \+ Consumer prices \(CPI\)[\s\S]*2[01]:30 MYT/);
                assert.ok(await next.evaluate(node => {
                    const box = node.getBoundingClientRect();
                    return node.closest('[aria-label="Market assessment"]') && box.top > 0 && box.bottom < innerHeight - 64;
                }), 'Next release visible above mobile navigation on entry');
                await page.screenshot({ path: `${output}/${label}-entry.png` });
                await next.press('Enter');
                const jobs = panel.locator('button').filter({ hasText: 'US jobs report' });
                await jobs.waitFor();
                await jobs.locator('..').getByRole('button', { name: /Consumer prices/ }).waitFor();
                await panel.getByText(/Time pending/).waitFor();
                assert.equal(await panel.getByText('Malaysia labour force').count(), 0);
                assert.deepEqual(reads.at(-1), { symbols: null, body: '[]', range: '90' });
                await jobs.press('Enter');
                await panel.getByText(/S&P 500 \+1.00%/).waitFor();
                await panel.getByText(/Latest .*12k jobs/).waitFor();
                await panel.getByRole('link', { name: /BLS/ }).waitFor();
                assert.equal(reads.length, width === 375 ? 2 : 1, 'one macro read plus explicit retry only');
                const notes = panel.getByText(/Calendar coverage notes/);
                await notes.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
                await notes.click();
                await panel.getByText('Partial date coverage').waitFor();
                await notes.click();
                await panel.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
                await assertNoOverflow(page, label);
                const geometry = await panel.evaluate(el => {
                    const outer = el.getBoundingClientRect();
                    const boxes = [...el.querySelectorAll('button, header a, h2')].map(n => n.getBoundingClientRect());
                    return boxes.every((a, i) => a.width > 0 && a.left >= outer.left && a.right <= outer.right &&
                        boxes.slice(i + 1).every(b => b.left >= a.right || b.right <= a.left || b.top >= a.bottom || b.bottom <= a.top));
                });
                assert.ok(geometry, label + ' controls must fit without overlapping');
                await panel.screenshot({ path: `${output}/${label}.png` });
                const calendarWithScan = page.waitForResponse(response => {
                    const url = new URL(response.url());
                    return url.pathname === '/api/research/calendar' && url.searchParams.get('discoverySymbols')?.includes('TXN');
                });
                await panel.getByRole('link', { name: /Full calendar/ }).click();
                await calendarWithScan;
                await page.locator('button[aria-pressed="true"]').filter({ hasText: '90 days' }).waitFor();
                await page.getByTestId('research-calendar-grid').waitFor();
                assert.ok(reads.some(r => r.range === '90' && r.symbols?.split(',').includes('TXN')));
                await page.getByRole('tab', { name: 'Trending', exact: true }).click();
                await page.getByText(/Partial scan · 1 missing/).waitFor();
                await page.locator('summary').filter({ hasText: /^Recovery · 1 stock$/ }).click();
                await page.getByRole('button', { name: /TXN.*Texas Instruments/ }).waitFor();
                await assertNoOverflow(page, label + '-recovery');
                await page.getByRole('button', { name: /TXN.*Texas Instruments/ }).locator('..').screenshot({ path: `${output}/${label}-recovery.png` });
                await page.getByRole('tab', { name: 'Early trends' }).click();
                await page.getByTestId('research-early-trends').locator('small').filter({ hasText: /Earnings .*Estimated/ }).first().waitFor();
                await assertNoOverflow(page, label + '-early');
                await page.getByRole('tab', { name: 'Trending', exact: true }).click();
                await page.getByTestId('discover-peek-AAPL').click();
                await page.getByRole('link', { name: /View in Calendar/ }).click();
                await page.waitForURL(url => url.searchParams.get('ticker') === 'AAPL' && url.searchParams.has('calendarDate'));
            } finally { await context.close(); }
        });
    }
}
