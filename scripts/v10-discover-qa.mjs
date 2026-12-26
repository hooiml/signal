import assert from 'node:assert/strict';

export async function checkV10Discover({ base, setupContext, assertNoOverflow, output }) {
    for (const width of process.argv.includes('--tools-only') ? [] : [320, 375, 768, 900, 1280]) for (const theme of ['light', 'dark']) {
        const { page, context, requests } = await setupContext({ width, height: width < 400 ? 812 : 900, theme, partialScan: width === 768 });
        const label = `V10 ${width} ${theme}`;
        try {
            page.setDefaultTimeout(7500);
            await page.goto(base + '/v10?view=discover&discover=trending', { waitUntil: 'networkidle' });
            const group = id => page.locator(`[data-scan-group="${id}"]`);
            const row = symbol => page.locator(`[data-scan-row="${symbol}"]`);
            await group('leaders').waitFor();
            assert.equal(await group('leaders').getAttribute('aria-pressed'), 'true');
            assert.equal(await page.locator('[data-scan-row]').count(), 4);
            await assertNoOverflow(page, label);
            if (width <= 375) {
                assert.equal(await row('AAPL').getByRole('button', { name: 'Preview AAPL' }).locator('small').isVisible(), false);
                const tabs = await page.getByRole('tablist', { name: 'Discover views' }).getByRole('tab').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().top));
                assert.equal(new Set(tabs).size, 1, 'All five views should fit on one line');
            }
            await page.screenshot({ path: `${output}/v10-${width}-${theme}.png` });
            const totals = page.getByRole('button', { name: /^Stocks ranked/ });
            assert.match(await totals.innerText(), /5\s*total/);
            if (width === 768) await page.getByText('1 price missing', { exact: true }).first().waitFor();
            assert.equal(await row('AAPL').locator('[data-scan-earnings] [data-scan-quality-gap]').count(), 0);
            assert.equal(await row('AAPL').locator('[data-scan-quality-gap]').innerText(), 'Inputs unknown');
            await page.getByRole('button', { name: /^Recent rank changes/ }).click();
            await page.getByTestId('discovery-scan-changes').locator('table').waitFor();
            await assertNoOverflow(page, label + ' rank history');
            await page.keyboard.press('Escape');
            const price = row('AAPL').locator('[data-scan-price]');
            await price.scrollIntoViewIfNeeded();
            const box = await price.boundingBox();
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            await page.getByRole('button', { name: 'Close preview' }).waitFor();
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview AAPL');
            await page.keyboard.press('Enter');
            await page.getByRole('button', { name: 'Close preview' }).click();
            const countScans = () => requests.filter(r => r.path === '/api/research/discovery').length;
            const before = countScans();
            await group('contenders').click();
            await row('COST').waitFor();
            const compare = page.getByRole('button', { name: 'Compare', exact: true });
            assert.equal(await compare.getAttribute('aria-disabled'), 'true', 'One contender cannot silently compare two leaders');
            await group('recovery').click();
            assert.equal(await compare.count(), 0, 'Unranked recovery does not start a ranked comparison');
            await group('leaders').click();
            await row('AAPL').getByRole('checkbox').check();
            await group('contenders').click();
            await row('COST').waitFor();
            assert.equal(await row('COST').getAttribute('value'), '5');
            assert.equal(await row('AAPL').count(), 0);
            await row('COST').getByRole('checkbox').check();
            await page.getByRole('button', { name: 'Remove AAPL' }).waitFor();
            await group('recovery').click();
            await page.getByText('Recovery is unranked.', { exact: true }).first().waitFor();
            await group('contenders').click();
            assert.equal(countScans(), before);
            await page.getByLabel('Filter by sector').selectOption('Consumer Defensive');
            // URL-backed filters render on the following router update.
            await totals.filter({ hasText: /5\s*total · 1 match/ }).waitFor();
            assert.match(await totals.innerText(), /5\s*total · 1 match/);
            await page.getByRole('button', { name: 'Preview COST', exact: true }).click();
            const drawer = page.getByRole('dialog');
            await drawer.getByRole('button', { name: 'Track', exact: true }).click();
            await drawer.getByRole('button', { name: 'Stop tracking', exact: true }).waitFor();
            await drawer.getByRole('button', { name: /Open full research/ }).click();
            await page.getByRole('link', { name: 'Return to filtered scan' }).click();
            await row('COST').waitFor();
            assert.equal(await page.getByLabel('Filter by sector').inputValue(), 'Consumer Defensive');
            await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview COST');
            await page.getByRole('tab', { name: 'Early trends' }).click();
            await row('LLY').waitFor();
            await group('confirmed').click();
            await row('NVDA').waitFor();
            assert.equal(await row('NVDA').getAttribute('value'), '2');
            assert.equal(await row('LLY').count(), 0);
            await assertNoOverflow(page, label);
            await page.reload({ waitUntil: 'networkidle' });
            assert.equal(await group('confirmed').getAttribute('aria-pressed'), 'true');
            await group('emerging').click();
            await row('LLY').waitFor();
            await page.getByRole('tab', { name: 'Trending' }).click();
            await row('COST').waitFor();
            assert.equal(new URL(page.url()).pathname, '/v10');
            console.log('Passed', label);
        } catch (error) {
            await page.screenshot({ path: output + '/v10-failure.png' });
            throw error;
        } finally { await context.close(); }
    }

    for (const [width, theme] of [[375, 'dark'], [1280, 'light']]) {
        const { page, context, requests } = await setupContext({ width, theme, height: width === 375 ? 812 : 900, owner: true });
        try {
            await page.route('**/api/research/alerts', route => {
                const [listing, ...other] = route.request().postDataJSON();
                if (listing?.symbol !== 'COST' || other.length) return route.fallback();
                return route.fulfill({ json: { success: true, data: {
                    generatedAt: new Date().toISOString(), monitoredCount: 1, warnings: [], triggerCoverage: [],
                    alerts: [{ id: 'tracked-cost-risk', symbol: 'COST', market: 'US', kind: 'market-condition',
                        severity: 'risk', title: 'Price below average', detail: 'Tracked market condition.', structuredTrigger: null }],
                } } });
            });
            await page.goto(base + '/v10?view=discover&discover=trending', { waitUntil: 'networkidle' });
            const tab = name => page.getByRole('tab', { name, exact: true });
            await page.locator('[data-scan-group="contenders"]').click();
            await page.getByRole('button', { name: 'Preview COST', exact: true }).click();
            const drawer = page.getByRole('dialog');
            await drawer.getByRole('button', { name: 'Track', exact: true }).click();
            await page.keyboard.press('Escape');
            await drawer.waitFor({ state: 'hidden' });

            await tab('Alerts').click();
            const alerts = page.getByTestId('v10-alerts');
            const queue = alerts.getByRole('region', { name: 'Review queue' });
            await alerts.getByRole('button', { name: 'Check tracked stocks' }).click();
            const tracked = queue.getByText('COST · US · Price below average', { exact: true });
            await tracked.waitFor();
            assert.match(await queue.locator('li').first().innerText(), /Price below average/);
            await alerts.getByRole('combobox', { name: 'Market', exact: true }).selectOption('MY');
            assert.equal(await tracked.count(), 0);
            await queue.getByText('1155 · MY · RSI (14) below 35', { exact: true }).waitFor();
            await alerts.getByRole('combobox', { name: 'Market', exact: true }).selectOption('all');
            await alerts.getByRole('combobox', { name: 'Listings', exact: true }).selectOption('tracked');
            await alerts.getByRole('button', { name: 'Watch 0', exact: true }).click();
            assert.equal(await tracked.count(), 0);
            await alerts.getByRole('button', { name: 'Risk 1', exact: true }).click();
            await tracked.waitFor();
            await assertNoOverflow(page, `V10 Alerts ${width} ${theme}`);
            await page.screenshot({ path: `${output}/v10-alerts-${width}-${theme}.png` });

            await tab('Calendar').click();
            const show = page.getByRole('combobox', { name: 'Show', exact: true });
            const savedExport = page.getByTestId('calendar-export');
            await show.selectOption('saved');
            await savedExport.getByText('Saved earnings and reviews', { exact: true }).waitFor();
            assert.match(await savedExport.innerText(), /\d+ events? · \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2} \(UTC\)/);
            if (width === 375) {
                const week = page.getByRole('region', { name: 'Calendar week' });
                const selected = week.locator('button[aria-pressed="true"]');
                const before = await selected.getAttribute('aria-label');
                await week.getByRole('button', { name: 'Next week' }).click();
                assert.notEqual(await selected.getAttribute('aria-label'), before);
                await week.getByRole('button', { name: 'Show full calendar' }).click();
            }
            await page.getByTestId('research-calendar-grid').waitFor();
            await assertNoOverflow(page, `V10 Calendar ${width} ${theme}`);
            await page.screenshot({ path: `${output}/v10-calendar-${width}-${theme}.png` });
            const calendarRequests = requests.length;
            await show.selectOption('tracked');
            await savedExport.waitFor({ state: 'detached' });
            await page.waitForFunction(() => document.querySelector('[data-testid="calendar-count"]')?.textContent?.includes('No matching events'));
            const reads = requests.slice(calendarRequests).filter(request => request.path === '/api/research/calendar');
            assert.ok(reads.some(request => JSON.parse(request.body).some(({ symbol, market, nextReviewAt }) =>
                symbol === 'COST' && market === 'US' && nextReviewAt === null)));

            await tab('Stock Picker').click();
            const shortlist = page.getByRole('region', { name: 'Picker shortlist' });
            const firstPick = shortlist.locator('ol > li > button').first();
            await firstPick.waitFor();
            await shortlist.getByRole('button', { name: 'Start paper basket', exact: true }).waitFor();
            const rules = page.getByRole('complementary', { name: 'Stock Picker rules', includeHidden: true });
            if (width === 375) {
                assert.equal(await rules.isVisible(), false);
                assert.ok(await firstPick.evaluate(element => element.getBoundingClientRect().top < window.innerHeight - 70));
                await page.getByRole('button', { name: 'Rules', exact: true }).click();
            }
            await rules.getByLabel('Minimum score').selectOption('80');
            assert.equal(await rules.getByLabel('Minimum score').inputValue(), '80');
            if (width === 375) await page.getByRole('button', { name: 'Hide rules', exact: true }).click();
            await assertNoOverflow(page, `V10 Stock Picker ${width} ${theme}`);
            await page.screenshot({ path: `${output}/v10-picker-${width}-${theme}.png` });

            await page.reload({ waitUntil: 'networkidle' });
            await tab('Alerts').click();
            await alerts.getByRole('region', { name: 'Tracked in Discover' }).getByRole('heading', { name: 'Tracked in Discover 0' }).waitFor();
        } catch (error) {
            await page.screenshot({ path: `${output}/v10-discover-tools-failure-${width}.png` });
            throw error;
        } finally {
            await context.close();
        }
    }
}
