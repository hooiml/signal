import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Only run inside v9-workspace-qa's fresh contexts with intercepted API calls.
export async function runWorkflows({ setup, scenario, base, output }) {
    const skipBrief = () => localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format());
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        await scenario(`V10 first-use Watchlist and Portfolio ${width} ${theme}`, async () => {
            const { context, page } = await setup(width, theme);
            try {
                await page.addInitScript(skipBrief);
                const watchlistUrl = `${base}/v10?view=research&tab=watchlist`;
                async function checkActions(panel, primary, secondary) {
                    const [box, first, second] = await Promise.all([panel, primary, secondary].map(item => item.boundingBox()));
                    assert.ok(box && first && second);
                    assert.ok(first.x >= box.x && second.x + second.width <= box.x + box.width + 1);
                    assert.ok(first.x + first.width <= second.x || first.y + first.height <= second.y, 'No overlapping actions');
                    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
                }
                await page.goto(watchlistUrl);
                const watchlist = page.getByRole('region', { name: 'Watchlist', exact: true });
                await watchlist.getByRole('heading', { name: 'Your watchlist is empty.' }).waitFor();
                assert.equal(await watchlist.getByRole('searchbox', { name: 'Filter saved listings' }).count(), 0);
                assert.equal(await watchlist.getByRole('combobox').count(), 0);
                assert.equal(await watchlist.getByRole('heading', { name: 'Compare watchlist stocks' }).count(), 0);
                await watchlist.getByRole('button', { name: 'Manage lists' }).waitFor();
                await checkActions(watchlist, watchlist.getByRole('button', { name: 'Find stocks' }),
                    watchlist.getByRole('button', { name: 'Open Discover' }));
                await page.screenshot({ path: `${output}/v10-empty-watchlist-${width}-${theme}.png` });
                const sidebar = page.getByRole('complementary', { name: 'Workspace sidebar' });
                const apple = sidebar.getByRole('button', { name: /AAPL/ });
                if (width > 900) {
                    const quick = sidebar.getByRole('button', { name: 'Quick Stocks', exact: true });
                    await apple.waitFor();
                    await quick.press('Space');
                    await apple.waitFor({ state: 'hidden' });
                    assert.equal(await quick.getAttribute('aria-expanded'), 'false');
                    assert.ok(await quick.evaluate(node => node === document.activeElement));
                    await checkActions(sidebar, quick, sidebar.getByRole('button', { name: 'Search stocks', exact: true }));
                } else {
                    assert.equal(await sidebar.isVisible(), false);
                }
                await watchlist.getByRole('button', { name: 'Find stocks' }).press('Enter');
                await page.getByRole('dialog', { name: 'Search stocks or pages' }).waitFor();
                await page.keyboard.press('Escape');
                await watchlist.getByRole('button', { name: 'Open Discover' }).click();
                await page.waitForURL(url => url.searchParams.get('view') === 'discover');
                if (width > 900) await sidebar.getByRole('button', { name: 'Quick Stocks', expanded: false }).waitFor();
                await page.evaluate(() => localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                    version: 1, guestId: '309e7b4a-bf95-4e20-a5d3-28032526d295',
                    records: ['AAPL', 'MSFT'].map(symbol => ({ symbol, market: 'US', companyName: symbol, notes: '' })),
                })));
                await page.goto(watchlistUrl);
                await watchlist.getByRole('searchbox', { name: 'Filter saved listings' }).waitFor();
                await watchlist.getByRole('heading', { name: 'Compare watchlist stocks' }).waitFor();
                assert.equal(await watchlist.getByTestId('watchlist-row').count(), 2);
                if (width > 900) {
                    const saved = sidebar.getByRole('button', { name: 'Saved stocks', exact: true });
                    assert.equal(await saved.getAttribute('aria-expanded'), 'true');
                    await apple.waitFor();
                    await saved.click();
                    await apple.waitFor({ state: 'hidden' });
                    await checkActions(sidebar, saved, sidebar.getByRole('link', { name: 'View all saved stocks' }));
                    assert.equal(await watchlist.getByTestId('watchlist-row').count(), 2);
                    await saved.press('Enter');
                    await apple.waitFor();
                    assert.equal(await saved.getAttribute('aria-expanded'), 'true');
                }

                await page.goto(`${base}/v10?view=portfolio`);
                const holdings = page.getByRole('region', { name: 'No holdings yet' });
                await holdings.getByText(/replace the example rows with your holdings/).waitFor();
                await checkActions(holdings, holdings.getByRole('link', { name: 'Import holdings', exact: true }),
                    holdings.getByRole('button', { name: 'Download CSV template' }));
                await page.screenshot({ path: `${output}/v10-empty-holdings-${width}-${theme}.png` });
                const download = page.waitForEvent('download');
                await holdings.getByRole('button', { name: 'Download CSV template' }).click();
                const file = await download;
                assert.equal(file.suggestedFilename(), 'signal-portfolio-template.csv');
                const csv = await readFile(await file.path());
                await holdings.getByRole('link', { name: 'Import holdings', exact: true }).click();
                const importer = page.getByRole('region', { name: 'Import holdings', exact: true });
                await importer.getByText('Holdings and cash fields', { exact: true }).click();
                await importer.getByText(/For an optional cash row/).waitFor();
                await importer.getByLabel('Holdings CSV').setInputFiles({ name: 'holdings.csv', mimeType: 'text/csv', buffer: csv });
                const preview = importer.getByTestId('portfolio-import-preview');
                await preview.getByRole('row', { name: /Holding Main account MSFT/ }).waitFor();
                await preview.getByRole('row', { name: /Cash Main account USD/ }).waitFor();
                assert.equal(await page.evaluate(() => localStorage.getItem('signal-portfolio-holdings-v1')), null);
            } finally { await context.close(); }
        });
    }

    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        await scenario(`first saves and comparison ${width} ${theme}`, async () => {
            const { context, page } = await setup(width, theme);
            try {
                const reads = [];
                await page.addInitScript(skipBrief);
                page.on('request', request => reads.push(new URL(request.url()).pathname));
                if (width === 768) await page.addInitScript(() => {
                    const now = new Date().toISOString();
                    localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify({
                        version: 1, updatedAt: now, cashBalances: [],
                        holdings: [{ market: 'US', symbol: 'AAPL', quantity: 1, averageCost: 5, currency: 'USD',
                            accountLabel: 'Fixture', provenanceLabel: 'Fixture', importedAt: now }],
                    }));
                });
                await page.goto(`${base}/v9?view=discover&discover=alerts`);
                const find = page.getByRole('tabpanel').getByRole('button', { name: 'Search stocks', exact: true });
                await find.waitFor();
                if (width === 768) await page.getByText(/Portfolio-only listings are outside this check/).waitFor();
                assert.equal(await page.getByRole('group', { name: 'Saved listing scope' }).count(), 0);
                assert.equal(reads.includes('/api/research/alerts'), false);
                assert.match(await page.getByRole('link', { name: 'Browse Trending' }).getAttribute('href'), /discover=trending/);
                await page.screenshot({ path: `${output}/empty-alerts-${width}-${theme}.png` });
                const search = page.getByRole('dialog', { name: /Search stocks or pages/ });
                if (width > 860) {
                    const quick = page.getByRole('button', { name: 'Search stocks', exact: true }).filter({ hasText: /^Search$/ });
                    await quick.click();
                    await search.waitFor();
                    await page.keyboard.press('Escape');
                    await search.waitFor({ state: 'hidden' });
                    assert.equal(new URL(page.url()).searchParams.get('discover'), 'alerts');
                }
                await find.click();
                const input = search.getByRole('textbox');
                await input.fill('Test a trade');
                const trade = search.getByRole('link', { name: /Portfolio · What-if/ });
                await trade.waitFor();
                assert.equal(new URL(await trade.getAttribute('href'), base).searchParams.get('tab'), 'what-if');
                await input.fill('1155');
                await search.getByRole('link', { name: /Open 1155 in Research \(MY\)/ }).waitFor();
                await input.fill('');
                await search.getByRole('button', { name: 'Compare AAPL MSFT' }).click();
                assert.equal(await input.evaluate(node => node === document.activeElement), true);
                await search.getByRole('link', { name: /Compare US:AAPL with US:MSFT/ }).waitFor();
                assert.equal(reads.includes('/api/research/search'), false);
                await input.press('Enter');
                const compare = page.getByRole('region', { name: 'Compare stocks' });
                const trigger = compare.getByRole('button', { name: 'Search for another stock' });
                await trigger.press('Enter');
                const lookup = compare.getByRole('group', { name: 'Search for a second stock' });
                const ticker = lookup.getByRole('searchbox');
                const searchButton = lookup.getByRole('button', { name: 'Search stocks', exact: true });
                await searchButton.waitFor();
                assert.equal(await searchButton.locator('svg').isVisible(), width <= 600);
                await page.waitForFunction(() => document.activeElement?.closest('[aria-label="Search for a second stock"]'));
                await ticker.fill('AAPL');
                await lookup.getByRole('button', { name: /Read ticker directly/ }).click();
                await lookup.getByText(/already the first stock/).waitFor();
                assert.equal(new URL(page.url()).searchParams.get('comparePeer'), 'US:MSFT');
                await lookup.getByLabel('Lookup market').selectOption('MY');
                await lookup.getByRole('button', { name: /Read ticker directly/ }).click();
                await page.waitForURL(url => url.searchParams.get('comparePeer') === 'MY:AAPL');
                assert.equal(await compare.getByLabel('First stock').inputValue(), 'US:AAPL');
                assert.equal(await trigger.evaluate(node => node === document.activeElement), true);
                await trigger.click();
                await ticker.fill('1155');
                await lookup.getByRole('button', { name: /Read ticker directly/ }).click();
                await page.waitForURL(url => url.searchParams.get('comparePeer') === 'MY:1155');
                await compare.getByText(/Reading unavailable for 1155/).waitFor(); // Deliberately mismatched fixture.
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
                await page.screenshot({ path: `${output}/peer-search-${width}-${theme}.png` });
                if (width <= 860) {
                    const mobile = page.getByRole('navigation', { name: 'Mobile navigation' });
                    assert.equal(await mobile.getByRole('button').count(), 4);
                    assert.equal(await mobile.locator('[aria-current]').count(), 0);
                    await page.locator('header span[aria-current="page"]').filter({ hasText: /^Compare$/ }).waitFor();
                    const research = page.locator('nav[aria-label$="research"]');
                    const sections = research.getByRole('button', { name: 'More research sections' });
                    const compact = await sections.isVisible();
                    if (compact) await sections.click();
                    const tab = research.getByRole('link', { name: 'Compare', exact: true });
                    assert.equal(await tab.getAttribute('aria-current'), 'page');
                    assert.ok(await tab.evaluate(node => {
                        const bounds = node.parentElement.getBoundingClientRect(), link = node.getBoundingClientRect();
                        return link.left >= bounds.left - 1 && link.right <= bounds.right + 1;
                    }));
                    if (compact) await page.keyboard.press('Escape');
                    await page.getByRole('button', { name: 'More workspace options' }).click();
                    await page.locator('header [popover]').getByRole('link', { name: 'Watchlist', exact: true }).click();
                    await page.getByRole('heading', { name: 'Watchlist', exact: true }).waitFor();
                    const watchlistSearch = page.getByRole('region', { name: 'Watchlist', exact: true })
                        .getByRole('button', { name: 'Search stocks', exact: true });
                    await watchlistSearch.press('Enter');
                    await search.waitFor();
                    await page.keyboard.press('Escape');
                    await search.waitFor({ state: 'hidden' });
                    assert.equal(await page.getByRole('combobox', { name: 'Sort watchlist' }).count(), 0);
                    await page.goBack();
                    await trigger.waitFor();
                }
            } finally { await context.close(); }
        });
    }

    await scenario('local portfolio preview and empty storage controls', async () => {
        const { context, page } = await setup(375, 'light');
        try {
            await page.addInitScript(skipBrief);
            await page.goto(`${base}/v9?view=portfolio`);
            const download = page.waitForEvent('download');
            await page.getByRole('button', { name: 'Download CSV template' }).click();
            const file = await download;
            assert.equal(file.suggestedFilename(), 'signal-portfolio-template.csv');
            const csv = await readFile(await file.path(), 'utf8');
            await page.getByRole('link', { name: 'Import holdings', exact: true }).click();
            await page.waitForFunction(() => document.activeElement?.id === 'portfolio-import-title');
            await page.getByLabel('Holdings CSV').setInputFiles({ name: 'test.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
            await page.getByTestId('portfolio-import-preview').waitFor();
            assert.equal(await page.evaluate(() => localStorage.getItem('signal-portfolio-holdings-v1')), null);
            await page.getByRole('button', { name: 'Settings', exact: true }).click();
            const dialog = page.getByRole('dialog', { name: 'Settings' });
            assert.deepEqual(await dialog.locator('section > h3').evaluateAll(nodes => nodes.slice(0, 2).map(n => n.textContent)), ['Appearance', 'Market defaults']);
            await dialog.getByRole('button', { name: 'Quick tour' }).click();
            assert.ok(await dialog.getByRole('heading', { name: 'Quick tour' }).evaluate(el => el === document.activeElement));
            await dialog.getByRole('button', { name: 'Go to data and export' }).click();
            const data = dialog.getByRole('region', { name: 'Data and export' });
            const close = await dialog.getByRole('button', { name: 'Close settings' }).boundingBox();
            const heading = await data.getByRole('heading', { name: 'Data and export' }).boundingBox();
            assert.ok(close && heading && close.y >= 0 && close.y + close.height < heading.y, 'Close and the data heading stay visible together');
            await data.getByRole('button', { name: 'Export guest research' }).waitFor();
            await data.getByTestId('device-storage-holdings').getByText('0 saved snapshots').waitFor();
            assert.equal(await data.getByTestId('device-storage-holdings').getByRole('button').count(), 0);
            await page.screenshot({ path: `${output}/data-export-375.png` });
            await page.keyboard.press('Escape');
            await page.getByTestId('portfolio-import-preview').waitFor();
        } finally { await context.close(); }
    });
}
