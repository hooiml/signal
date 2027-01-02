import assert from 'node:assert/strict';
import { discoveryFixture, makeDiscoveryRow } from './harness/discover-rankings-fixture.mjs';

async function checkHeatmap({ base, setupContext, assertNoOverflow, output }, width, theme) {
    const fixture = structuredClone(discoveryFixture);
    const scan = fixture.data;
    scan.scannedCount = scan.universeSize = 8;
    scan.scanComparison = null;
    scan.dailyChanges = { date: '2026-11-25', previousDate: '2026-11-24', comparison: null, warningHistory: [] };
    const observed = '2026-11-25T21:00:00.000Z';
    const [apple, lily, nvidia, cat] = scan.candidates;
    Object.assign(apple, { priceObservedAt: observed, momentum3MonthPercent: 10, momentum6MonthPercent: 0, momentum6MonthAvailable: true });
    Object.assign(lily, { priceObservedAt: '2026-11-24T21:00:00.000Z' });
    Object.assign(nvidia, { priceObservedAt: '2026-11-26T00:30:00.000Z', momentum3MonthPercent: 30, momentum6MonthPercent: 0 });
    Object.assign(cat, { priceObservedAt: observed, momentum3MonthAvailable: false, momentum6MonthPercent: 8 });
    scan.candidates.push(makeDiscoveryRow({ symbol: 'AMD', name: 'AMD', priceObservedAt: '2026-11-26T03:00:00.000Z' }), makeDiscoveryRow({ symbol: 'MSFT' }));
    scan.contenders[0].priceObservedAt = observed;
    scan.emergingCandidates[1].priceObservedAt = observed;
    scan.recoveryCandidates = [makeDiscoveryRow({ symbol: 'IBM', name: 'IBM', priceObservedAt: observed, momentum6MonthPercent: -8 })];
    const { page, context, requests } = await setupContext({ width, theme, hasTouch: width <= 375,
        discoveryHandler: route => route.fulfill({ json: fixture }) });
    const label = `heatmap-${width}-${theme}`;
    const warnings = [];
    page.on('console', message => {
        // setupContext deliberately blocks service workers to isolate fixture requests.
        if (message.type() === 'warning' && message.text() !== 'Service Worker registration blocked by Playwright') warnings.push(message.text());
    });
    try {
        await page.goto(base + '/v10?view=discover&discover=trending&market=MY', { waitUntil: 'networkidle' });
        const group = id => page.locator(`[data-scan-group="${id}"]`);
        const map = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Sector heatmap' }) });
        const stocks = map.getByRole('group', { name: 'Preview stocks' });
        const technology = map.getByRole('button', { name: /^Technology/ });
        const before = requests.length;
        await map.locator('summary').click();
        await map.getByText('US · 2026-11-25 · Leaders · 2/6 measured').waitFor();
        assert.match(await technology.innerText(), /\+20\.0%\s*2\/4/);
        assert.equal(await stocks.getByText('Unavailable').count(), 4);
        const singleLine = await stocks.getByText('Unavailable').evaluateAll(labels =>
            labels.every(node => node.getBoundingClientRect().height <= parseFloat(getComputedStyle(node).lineHeight) + 1));
        assert.ok(singleLine, label + ' availability labels should fit on one line');
        await assertNoOverflow(page, label);
        const layout = await map.evaluate(root => {
            const box = root.getBoundingClientRect();
            const buttons = Array.from(root.querySelectorAll('button'));
            const rects = buttons.map(button => button.getBoundingClientRect());
            return buttons.every((button, i) => {
                const r = rects[i];
                return r.left >= box.left && r.right <= box.right && r.height >= 44
                    && button.scrollWidth <= button.clientWidth + 1
                    && [...button.children].every(child => child.getBoundingClientRect().right <= r.right + 1)
                    && rects.slice(i + 1).every(s => s.top >= r.bottom || s.bottom <= r.top || s.left >= r.right || s.right <= r.left);
            });
        });
        assert.ok(layout, label + ' button bounds and overlap');
        await map.evaluate(root => root.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await map.screenshot({ path: `${output}/${label}.png` });
        await technology.click();
        assert.equal(await stocks.getByRole('button').count(), 4);
        assert.equal(await page.locator('[data-scan-row]').count(), 6);
        await map.getByRole('button', { name: '6M' }).click();
        assert.match(await technology.innerText(), /\b0\.0%\s*1\/4/);
        const nvda = stocks.getByRole('button', { name: /NVDA.*#3.*Unavailable/ });
        await nvda.focus();
        await page.keyboard.press('Enter');
        await page.getByTestId('discover-rank-context').getByText('Why it ranks #3').waitFor();
        await page.keyboard.press('Escape');
        assert.ok(await nvda.evaluate(node => node === document.activeElement));
        await map.getByRole('button', { name: 'Show all sectors' }).click();
        await page.getByLabel('Filter by sector').selectOption('Technology');
        await map.getByText(/Leaders · 2\/4 measured/).waitFor();
        assert.equal(await stocks.getByRole('button').count(), 4);
        await page.getByLabel('Filter by sector').selectOption('all');
        await map.getByText(/Leaders · 2\/6 measured/).waitFor();
        await group('contenders').click();
        await stocks.getByRole('button', { name: /COST.*#7/ }).waitFor();
        await group('recovery').click();
        await map.getByText(/Recovery · 1\/1 measured/).waitFor();
        await map.getByRole('button', { name: '6M' }).click();
        assert.doesNotMatch(await stocks.innerText(), /#/);
        const recovery = stocks.getByRole('button', { name: /IBM.*−8.0%/ });
        if (width <= 375) await recovery.tap();
        else await recovery.click();
        await page.getByRole('dialog').getByText(/Recovery · Unranked/).waitFor();
        assert.equal(await page.getByTestId('discover-rank-context').count(), 0);
        await page.keyboard.press('Escape');
        assert.deepEqual(requests.slice(before), [], 'Exploring the map should make no API calls');
        await group('leaders').click();
        await stocks.getByRole('button', { name: /MSFT.*#6/ }).click();
        await page.getByRole('dialog').getByRole('button', { name: /Open full research/ }).click();
        await page.getByRole('link', { name: 'Return to filtered scan' }).click();
        await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview MSFT');
        const returned = await page.locator('[data-scan-preview="MSFT"]').boundingBox();
        assert.ok(returned.y >= 105 && returned.y + returned.height <= 900 - (width <= 900 ? 70 : 0),
            `Returned row is outside the usable viewport at ${returned.y}`);
        await page.getByRole('tab', { name: 'Early trends' }).click();
        await group('confirmed').click();
        await map.locator('summary').click();
        await stocks.getByRole('button', { name: /NVDA.*#2/ }).waitFor();
        assert.deepEqual(warnings, []);
        console.log('Passed', label);
    } catch (error) {
        await page.screenshot({ path: `${output}/${label}-failure.png` });
        throw error;
    } finally { await context.close(); }
}

export async function checkV10Discover({ base, setupContext, assertNoOverflow, output }) {
    if (process.argv.includes('--screens-only')) {
        for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
            const fixture = structuredClone(discoveryFixture);
            const universe = ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST', 'IBM', 'MSFT'];
            fixture.data.rankingVersion = 'fixture-v10';
            fixture.data.scanCoverage = { universe, checkedSymbols: universe };
            const { page, context, requests } = await setupContext({ width, theme, hasTouch: width === 375,
                discoveryHandler: route => route.fulfill({ json: fixture }) });
            page.setDefaultTimeout(8000);
            const name = `screen-chips-${width}-${theme}`;
            try {
                await page.goto(base + '/v10?view=discover&discover=trending', { waitUntil: 'networkidle' });
                const bar = page.getByTestId('discover-filter-bar');
                const opener = bar.getByRole('button', { name: /^(More filters|Filters)/ });
                const form = page.getByRole('form', { name: 'Screen criteria' });
                const scans = () => requests.filter(request => request.path === '/api/research/discovery').length;
                await opener.waitFor();
                const before = scans();
                await opener.click();
                for (const [field, value] of [['minScore', '75'], ['min3m', '-5'], ['max3m', '0']]) {
                    await form.locator(`[name="${field}"]`).fill(value);
                }
                await form.getByRole('button', { name: 'Apply filters' }).click();
                const remove = label => bar.getByRole('button', { name: 'Remove ' + label, exact: true });
                await remove('Score ≥ 75').waitFor();
                await assertNoOverflow(page, name);
                await bar.screenshot({ path: `${output}/${name}.png` });
                if (width === 375) {
                    await remove('3M ≤ 0%').press('Enter');
                    await remove('3M ≥ -5%').press('Enter');
                } else {
                    await remove('3M ≥ -5% and ≤ 0%').press('Enter');
                }
                assert.ok(await opener.evaluate(button => button === document.activeElement));
                await remove('Score ≥ 75').press('Space');
                await bar.getByRole('button', { name: 'Reset all filters' }).waitFor({ state: 'hidden' });
                await page.getByRole('button', { name: 'Saved filters', exact: true }).click();
                const starters = page.getByRole('region', { name: 'Starter screens' });
                assert.equal(await starters.getByRole('button').count(), 3);
                await starters.getByRole('button', { name: /Quality momentum/ }).press('Enter');
                await page.waitForURL(url => url.searchParams.has('screen'));
                await page.getByLabel('Filter name').fill('Quality test');
                await page.getByRole('button', { name: 'Save filters', exact: true }).click();
                const history = page.locator('[data-screen-changes]');
                await history.filter({ hasText: 'No earlier visit' }).waitFor();
                assert.match(await history.innerText(), /\d+ match/);
                await assertNoOverflow(page, name + ' saved screen');
                await starters.screenshot({ path: output + '/' + name + '-presets.png' });
                assert.equal(scans(), before);
                console.log('Passed', name);
            } catch (error) {
                await page.screenshot({ path: `${output}/${name}-failure.png` });
                throw error;
            } finally { await context.close(); }
        }
        return;
    }
    if (!process.argv.includes('--tools-only')) {
        for (const width of [375, 768, 1280, 320, 900]) for (const theme of ['light', 'dark']) {
            await checkHeatmap({ base, setupContext, assertNoOverflow, output }, width, theme);
        }
        if (process.argv.includes('--heatmap-only')) return;
    }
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
            const summary = page.locator('summary', { hasText: 'Sector heatmap' });
            await summary.click();
            await page.getByText(/Heatmap unavailable.*no verified US quote session/).waitFor();
            await summary.click();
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
            // A scroll after keyboard focus returns from the history dialog must win over
            // the workspace's next-frame adjustment for the fixed navigation.
            if (width === 375) {
                const shift = await price.evaluate(async el => {
                    const trigger = document.activeElement;
                    trigger.blur();
                    trigger.focus({ preventScroll: true });
                    el.scrollIntoView({ block: 'center', behavior: 'instant' });
                    const initial = el.getBoundingClientRect().top;
                    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                    return Math.abs(el.getBoundingClientRect().top - initial);
                });
                assert.ok(shift <= 1, 'Intentional scroll to the stock price is preserved');
            }
            await price.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            const box = await price.boundingBox();
            assert.ok(await price.evaluate(el => {
                const rect = el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
            }), label + ' price hit target');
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
            const track = drawer.getByRole('button', { name: 'Track for this visit', exact: true });
            const save = drawer.getByRole('button', { name: 'Save to watchlist', exact: true });
            if (width >= 375) {
                const trackBox = await track.boundingBox();
                const saveBox = await save.boundingBox();
                assert.equal(trackBox.y, saveBox.y, label + ' preview secondary actions share a row');
                assert.ok(trackBox.x + trackBox.width <= saveBox.x);
            }
            await track.click();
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
            let trackedChecks = 0;
            await page.route('**/api/research/alerts', route => {
                const [listing, ...other] = route.request().postDataJSON();
                if (listing?.symbol !== 'COST' || other.length) return route.fallback();
                trackedChecks++;
                if (trackedChecks === 1) return route.fulfill({ json: { success: false } });
                return route.fulfill({ json: { success: true, data: {
                    generatedAt: new Date().toISOString(), monitoredCount: trackedChecks === 2 ? 0 : 1, warnings: [], triggerCoverage: [],
                    alerts: trackedChecks <= 3 ? [] : [{ id: 'tracked-cost-risk', symbol: 'COST', market: 'US', kind: 'market-condition',
                        severity: 'risk', title: 'Price below average', detail: 'Tracked market condition.', structuredTrigger: null }],
                } } });
            });
            await page.goto(base + '/v10?view=discover&discover=trending', { waitUntil: 'networkidle' });
            const tab = name => page.getByRole('tab', { name, exact: true });
            await page.locator('[data-scan-group="contenders"]').click();
            await page.getByRole('button', { name: 'Preview COST', exact: true }).click();
            const drawer = page.getByRole('dialog');
            await drawer.getByRole('button', { name: 'Track for this visit', exact: true }).click();
            await page.keyboard.press('Escape');
            await drawer.waitFor({ state: 'hidden' });

            await tab('Alerts').click();
            const alerts = page.getByTestId('v10-alerts');
            const queue = alerts.getByRole('region', { name: 'Review queue' });
            const listings = alerts.getByRole('combobox', { name: 'Listings', exact: true });
            const check = queue.getByRole('button', { name: 'Check tracked stocks', exact: true });
            const noAlerts = queue.getByText('No alerts reported in this selection.', { exact: true });
            await check.waitFor();
            assert.equal(trackedChecks, 0);
            await page.screenshot({ path: `${output}/v10-alerts-awaiting-${width}-${theme}.png` });
            if (width === 375) {
                const nav = await page.getByRole('navigation', { name: 'Mobile navigation' }).boundingBox();
                const checkBox = await check.boundingBox();
                const chips = alerts.getByRole('group', { name: 'Filter alerts by severity or rules' });
                const tops = await chips.getByRole('button').evaluateAll(items => items.map(el => el.getBoundingClientRect().top));
                assert.equal(tops.length, 5);
                assert.ok(tops[0] === tops[2] && tops[2] < tops[3] && tops[3] === tops[4], 'Rules shares the second row');
                assert.ok(checkBox.y >= 0 && checkBox.y + checkBox.height <= nav.y, 'The alert check fits above mobile navigation');
            }
            await listings.selectOption('tracked');
            await queue.getByText('1 tracked stock is awaiting a check.', { exact: true }).waitFor();
            assert.equal(await noAlerts.count(), 0);
            await check.click();
            await queue.getByRole('alert').filter({ hasText: 'Tracked alerts are unavailable.' }).waitFor();
            assert.equal(await noAlerts.count(), 0);
            await queue.getByRole('button', { name: 'Retry tracked check', exact: true }).click();
            await queue.getByText(/Some tracked stocks could not be checked/).waitFor();
            assert.equal(await noAlerts.count(), 0);
            await check.click();
            await noAlerts.waitFor();
            await listings.selectOption('all');
            await check.click();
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
