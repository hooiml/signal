import assert from 'node:assert/strict';

function fixture(original, newer) {
    const value = structuredClone(original);
    const data = value.data;
    const universe = ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST', 'IBM', 'MSFT'];
    data.rankingVersion = 'fixture-v96';
    data.scanCoverage = { universe, checkedSymbols: newer ? universe.slice(0, -1) : universe };
    if (newer) data.generatedAt = '2026-11-26T03:00:00.000Z';
    const keys = ['revenueGrowthPercent', 'grossMarginPercent', 'operatingMarginPercent', 'freeCashFlow', 'debt', 'cash', 'shareChangePercent'];
    for (const row of [...data.candidates, ...data.contenders, ...data.emergingCandidates]) {
        row.riskMissingChecks = row.symbol === 'COST' ? ['volumeSpikeRatio'] : [];
        row.qualityCoverage = { availableCount: 7, checks: keys.map(key => ({ key, value: 10, missingReason: null, reportingPeriods: ['2025-12-31'] })) };
        row.valuation = { guardrail: 'fair', priceEarnings: 24, priceSales: 5, freeCashFlowYieldPercent: 4 };
        row.earlyTrendStage = 'confirmed';
        row.distanceFromMa50Percent = 8;
        row.catalyst = data.candidates[0].catalyst;
        if (row.symbol === 'LLY') row.discoveryScore = newer ? 92 : 79;
        if (row.symbol === 'AAPL' && newer) row.discoveryScore = 74;
        if (row.symbol === 'NVDA' && newer) row.catalyst = null;
        row.nextEarnings = row.catalyst;
        if (row.symbol === 'CAT') row.discoveryScore = 81;
    }
    if (newer) data.candidates = data.candidates.filter(row => row.symbol !== 'CAT');
    return value;
}

async function geometry(form) {
    const problems = await form.evaluate(root => {
        const box = root.getBoundingClientRect();
        const errors = [];
        for (const checkbox of root.querySelectorAll(':scope > div:not([hidden]) input[type=checkbox]')) {
            const target = checkbox.closest('label').getBoundingClientRect();
            if (target.height < 44 || target.left < box.left || target.right > box.right) errors.push(checkbox.name);
        }
        const fields = Array.from(root.querySelectorAll(':scope > label'), label => {
            const text = document.createRange();
            text.selectNodeContents(label.firstChild);
            const title = text.getBoundingClientRect();
            const input = label.querySelector('input, select').getBoundingClientRect();
            const bounds = label.getBoundingClientRect();
            if (title.bottom > input.top || input.left < box.left - 1 || input.right > box.right + 1 || input.width < 90 ||
                input.height < 40 || Math.abs(input.left - bounds.left) > 1) errors.push(label.innerText);
            return { input, bounds };
        });
        for (const a of fields) for (const b of fields) {
            if (a === b || Math.abs(a.bounds.top - b.bounds.top) > 1) continue;
            if (Math.abs(a.input.top - b.input.top) > 2 || Math.abs(a.input.height - b.input.height) > 2 ||
                (a.input.left < b.input.right && a.input.right > b.input.left)) errors.push('misaligned controls');
        }
        return errors;
    });
    assert.deepEqual(problems, []);
}

export async function runScreenQA({ setupContext, runCheck, assertNoOverflow, base, output, discoveryFixture }) {
    await runCheck('Discover mobile results, filters and rotation', async () => {
        const phone = { width: 390, height: 844 };
        const landscape = { width: 844, height: 390 };
        const { page, context } = await setupContext({ ...phone, theme: 'light', hasTouch: true });
        const button = name => page.getByRole('button', { name, exact: true });
        const rotate = async () => {
            await page.setViewportSize(landscape);
            await page.getByRole('button', { name: /^More filters/ }).waitFor();
            await page.setViewportSize(phone);
            await page.getByRole('button', { name: /^Filters/ }).waitFor();
        };
        try {
            for (const tab of ['early', 'trending']) {
                await page.goto(`${base}/v9?view=discover&discover=${tab}`, { waitUntil: 'networkidle' });
                const ticker = page.locator('li[data-group] b, li[data-stage] b').first();
                await ticker.waitFor();
                const stock = await ticker.boundingBox();
                const nav = await page.getByRole('navigation', { name: 'Mobile navigation' }).boundingBox();
                assert.ok(stock.y >= 0 && stock.y + stock.height <= nav.y, tab + ' first ticker above navigation');
                assert.equal(await button('Details').getAttribute('aria-expanded'), 'false');
                await button('Details').press('Enter');
                await page.getByText('How scores work', { exact: true }).waitFor();
                await button('Details').press('Enter');
                await assertNoOverflow(page, tab);
            }
            await button('Saved filters').click();
            const name = page.getByRole('textbox', { name: 'Filter name' });
            await name.fill('Weekly review');
            await rotate();
            assert.equal(await name.inputValue(), 'Weekly review');
            await button('Saved filters').click();
            await button('Compare candidates').click();
            const dialog = page.getByRole('dialog', { name: 'Compare candidates' });
            await dialog.waitFor();
            await dialog.getByLabel('First candidate').selectOption('NVDA');
            for (const size of [landscape, phone]) {
                await page.setViewportSize(size);
                await page.locator(size === landscape ? '[data-scan-layout=standard]' : '[data-scan-layout=compact]').waitFor();
                assert.ok(await dialog.evaluate(el => el.matches(':modal')));
                assert.equal(await dialog.getByLabel('First candidate').inputValue(), 'NVDA');
            }
            await dialog.getByRole('button', { name: 'Return to scan' }).click();
            await button('Filters').click();
            const score = page.locator('[name=minScore]');
            await score.fill('75');
            await page.getByRole('checkbox', { name: 'Hide saved stocks' }).check();
            await page.setViewportSize(landscape);
            await button('More filters').waitFor();
            assert.equal(await score.inputValue(), '75');
            await button('Apply filters').click();
            assert.equal(await button('Hide saved stocks').getAttribute('aria-pressed'), 'true');
            await button('More filters (1)').click();
            await page.setViewportSize(phone);
            await page.getByRole('checkbox', { name: 'Hide saved stocks', checked: true }).waitFor();
            await button('Apply filters').click();
            await button('Filters (2)').waitFor();
            await button('Remove Hide saved stocks').click();
            await button('Filters (1)').waitFor();
            await button('Remove Score ≥ 75').click();
            await button('Filters').waitFor();
            await page.getByLabel('Filter by sector').selectOption('Healthcare');
            await button('Filters').waitFor();
            await button('Remove Healthcare').click();
            assert.equal(await page.getByLabel('Filter by sector').inputValue(), 'all');
        } finally { await context.close(); }
    });
    await runCheck('V9.6 missing watchlist and blocked visit history', async () => {
        const { context, page } = await setupContext({ width: 375, theme: 'dark', owner: true,
            discoveryHandler: route => route.fulfill({ json: fixture(discoveryFixture, false) }) });
        try {
            await page.route('**/api/research/watchlist*', route => route.fulfill({ json: { success: false, error: 'Unavailable' } }));
            await page.addInitScript(() => {
                localStorage.setItem('signal-discover-filters-v1', JSON.stringify([
                    { name: 'All', sector: 'all', hideSaved: false, lowRiskOnly: false },
                    { name: 'Unsaved', sector: 'all', hideSaved: true, lowRiskOnly: false },
                ]));
                const write = Storage.prototype.setItem;
                Storage.prototype.setItem = function (key, value) {
                    if (key.startsWith('signal-discover-visits-')) throw new DOMException('Quota', 'QuotaExceededError');
                    return write.call(this, key, value);
                };
            });
            await page.goto(base + '/v9?view=discover&discover=trending', { waitUntil: 'networkidle' });
            await page.getByRole('button', { name: 'Saved filters' }).click();
            await page.getByText('Visit history is unavailable on this device.').waitFor();
            await page.getByText('Watchlist unavailable. Cannot compare this screen with “Hide saved stocks” on.').waitFor();
            await page.getByRole('button', { name: 'Apply Unsaved' }).click();
            await page.getByText(/Saved stocks may still appear/).waitFor();
            await assertNoOverflow(page, 'unavailable watchlist');
        } finally { await context.close(); }
    });
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        let newer = false;
        const { context, page, requests } = await setupContext({ width, height: width === 375 ? 1050 : 900, theme, hasTouch: width === 375,
            discoveryHandler: route => route.fulfill({ json: fixture(discoveryFixture, newer) }) });
        const warnings = [];
        page.on('console', msg => {
            if (msg.type() === 'warning' && !msg.text().includes('Service Worker registration blocked')) warnings.push(msg.text());
        });
        await runCheck(`V9.6 saved screens and keyboard ${width}px ${theme}`, async () => {
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const tab = name => page.getByRole('tab', { name, exact: true });
            const button = name => page.getByRole('button', { name, exact: true });
            const focused = target => target.evaluate(el => el === document.activeElement);
            await tab('Trending').focus();
            for (const [key, label] of [['ArrowLeft', 'Alerts'], ['ArrowRight', 'Trending'], ['End', 'Alerts'], ['Home', 'Trending'], ['ArrowRight', 'Early trends']]) {
                await page.keyboard.press(key);
                assert.ok(await focused(tab(label)), key);
                assert.equal(await tab('Trending').getAttribute('aria-selected'), 'true');
                assert.equal(await page.locator('[role=tablist][aria-label="Discover views"] [tabindex="0"]').count(), 1);
            }
            await page.keyboard.press('Enter');
            await page.getByTestId('research-early-trends').waitFor();
            assert.ok(await focused(tab('Early trends')), 'selected tab retains focus');
            await page.keyboard.press('Home');
            await page.keyboard.press('Space');
            await page.getByTestId('research-trending').waitFor();
            await page.keyboard.press('Tab');
            assert.equal(await page.locator('[role=tablist][aria-label="Discover views"] :focus').count(), 0);
            const more = page.getByRole('button', { name: width === 375 ? /^Filters/ : /^More filters/ });
            if (width === 375) await more.tap();
            else await more.click();
            const form = page.getByRole('form', { name: 'Screen criteria' });
            const field = name => form.locator('[name="' + name + '"]');
            await field('minScore').fill('80');
            await field('minQuality').fill('70');
            await field('stage').selectOption('confirmed');
            assert.equal(await form.getByLabel('Trading checks & financial data').count(), 1);
            assert.deepEqual(await field('coverage').locator('option').allTextContents(), ['Any', 'Complete', 'Incomplete']);
            await field('coverage').selectOption('full');
            await field('valuation').selectOption('fair');
            await field('earningsDays').fill('7');
            await field('min3m').fill('20');
            await field('max3m').fill('19');
            await button('Apply filters').click();
            await form.getByRole('alert').waitFor();
            await field('min3m').fill('-5.5');
            assert.equal(await form.getByRole('alert').count(), 0);
            await field('min6m').fill('0');
            await field('max6m').fill('30');
            await geometry(form);
            await assertNoOverflow(page, 'screen controls');
            await page.getByTestId('discover-filter-bar').evaluate(el => el.scrollIntoView({ block: 'center' }));
            await page.getByTestId('discover-filter-bar').screenshot({ path: `${output}/screen-controls-${width}-${theme}.png` });
            await button('Apply filters').click();
            assert.ok(await focused(more));
            await page.getByText(/Trading checks & financial data complete/).first().waitFor();
            const list = page.getByTestId('research-trending');
            await list.getByTestId('discover-peek-LLY').waitFor({ state: 'hidden' });
            assert.equal(await list.locator('li[data-group]').count(), 3);
            const peek = list.getByTestId('discover-peek-AAPL');
            await peek.focus();
            await page.keyboard.press('Enter');
            const drawer = page.getByTestId('discover-quick-peek-drawer');
            await drawer.waitFor();
            const close = drawer.getByRole('button', { name: 'Close preview' });
            await close.waitFor();
            assert.ok(await focused(close), 'Preview starts on Close');
            assert.match(await drawer.getByRole('region', { name: 'Candidate summary' }).innerText(), /Trending · Revenue growth \+10.0%/);
            assert.match(await drawer.getByRole('region', { name: 'Earnings' }).innerText(), /30 Nov 2026.*Unconfirmed estimate/is);
            await page.keyboard.press('Escape');
            await drawer.waitFor({ state: 'detached' });
            assert.ok(await focused(peek), 'Escape returns to filtered Preview control');
            await button('Saved filters').click();
            await page.getByLabel('Filter name').fill('Quality screen');
            await button('Save filters').click();
            const changes = page.locator('[data-screen-changes]');
            await changes.filter({ hasText: 'No earlier visit' }).waitFor();
            await tab('Early trends').click();
            await page.getByTestId('research-early-trends').waitFor();
            await button('Saved filters').click();
            await button('Apply Quality screen').click();
            await page.waitForURL(url => url.searchParams.has('earlyScreen') && url.searchParams.has('screen'));
            await page.getByTestId('discover-peek-LLY').waitFor({ state: 'hidden' });
            await page.getByTestId('discover-peek-NVDA').waitFor();
            await tab('Trending').click();
            await list.waitFor();
            newer = true;
            await button('Check for a newer scan').click();
            await page.getByTestId('discover-peek-LLY').waitFor();
            await button('Saved filters').click();
            await changes.filter({ hasText: 'New matches · LLY' }).waitFor();
            const diff = await changes.innerText();
            assert.match(diff, /Stopped matching · AAPL/);
            assert.match(diff, /Missing observations · NVDA/);
            assert.match(diff, /Ranked on one visit only · CAT/);
            assert.match(diff, /Partial scan coverage/);
            await assertNoOverflow(page, 'screen changes');
            await page.getByTestId('discover-filter-bar').evaluate(el => el.scrollIntoView({ block: 'center' }));
            await page.getByTestId('discover-filter-bar').screenshot({ path: `${output}/screen-changes-${width}-${theme}.png` });
            await page.reload({ waitUntil: 'networkidle' });
            await button('Saved filters').click();
            await changes.filter({ hasText: 'New matches · LLY' }).waitFor();
            assert.equal(await changes.innerText(), diff);
            const applied = new URL(page.url()).searchParams.get('screen');
            await page.getByRole('button', { name: /^Read LLY,/ }).click();
            const back = page.getByRole('link', { name: 'Return to filtered scan' });
            await back.waitFor();
            assert.equal(new URL(page.url()).searchParams.get('screen'), applied);
            await back.click();
            await page.getByTestId('discover-peek-LLY').waitFor();
            assert.equal(new URL(page.url()).searchParams.get('screen'), applied);
            await button('Saved filters').click();
            await more.click();
            assert.equal(await field('min3m').inputValue(), '-5.5');
            await field('minScore').fill('95');
            await button('Apply filters').click();
            await button('Update Quality screen with applied filters').click();
            await changes.filter({ hasText: 'No earlier visit' }).waitFor();
            await button('Delete Quality screen').click();
            assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('signal-discover-visits-')).length), 0);
            assert.deepEqual(requests.filter(r => r.method !== 'GET' && r.path !== '/api/research/quotes'), []);
            assert.ok(requests.every(r => !r.body.includes('Quality screen')));
            assert.deepEqual(warnings, []);
        });
        await context.close();
    }
}
