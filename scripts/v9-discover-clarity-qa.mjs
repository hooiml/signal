import assert from 'node:assert/strict';

export const scanWidths = [375, 768, 1024, 1200, 1280, 1440];

export async function runReadabilityQA({ setupContext, runCheck, assertNoOverflow, assertDiscoverLayout, base, output, discoveryFixture }) {
    const fixture = structuredClone(discoveryFixture);
    const { data } = fixture;
    data.universeSize = data.scannedCount = 74;
    data.scanComparison = null;
    data.recoveryCandidates = [{ ...data.candidates[0], symbol: 'REC', momentum6MonthPercent: -1 }];
    data.warnings = ['Upcoming earnings coverage is temporarily unavailable.'];
    const unavailable = { guardrail: 'unavailable', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null };
    const keys = ['revenueGrowthPercent', 'grossMarginPercent', 'operatingMarginPercent', 'freeCashFlow', 'debt', 'cash', 'shareChangePercent'];
    for (const row of data.candidates) {
        Object.assign(row, {
            name: `${row.name} International Holdings Corporation with a deliberately long company name`,
            ownership: null, catalyst: null, nextEarnings: null,
            valuation: row.symbol === 'CAT' ? unavailable : { ...unavailable, gap: 'split-coverage-unavailable' },
            qualityCoverage: { availableCount: 6, checks: keys.map((key, i) => ({
                key, value: i === 6 ? null : i, reportingPeriods: [], missingReason: i === 6 ? 'Prior share count unavailable' : null,
            })) },
        });
    }
    const balance = data.candidates[1].qualityCoverage;
    balance.balanceComparisonGap = 'date';
    balance.checks.find(check => check.key === 'cash').reportingPeriods = ['2026-10-31'];
    balance.checks.find(check => check.key === 'debt').reportingPeriods = ['2023-07-31'];
    Object.assign(data.candidates[2], { distanceFromMa50Percent: 27.6, flags: ['Far above 50-day average'], riskMissingChecks: [] });
    data.emergingCandidates = [
        { ...data.candidates[1], distanceFromMa50Percent: 6, earlyTrendStage: 'emerging' },
        { ...data.contenders[0], distanceFromMa50Percent: 12, earlyTrendStage: 'confirmed' },
    ];
    for (const width of scanWidths) for (const theme of ['light', 'dark']) {
        await runCheck(`Discover readability ${width}px ${theme}`, async () => {
            const { page, context } = await setupContext({ width, theme, discoveryHandler: route => route.fulfill({ json: fixture }) });
            try {
                await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
                const summary = page.locator('[data-scan-summary]');
                const note = page.getByRole('note', { name: 'Visible list coverage' });
                const list = page.getByTestId('research-trending');
                await list.waitFor();
                if (width === 375) {
                    assert.match(await summary.innerText(), /Complete financial inputs · 0\/5 stocks · 1 unknown/);
                    await page.getByRole('button', { name: 'Details', exact: true }).click();
                    await note.locator('summary').click();
                }
                assert.match(await summary.innerText(), /74\/74\s+Prices scanned.*5\s+stocks ranked.*4 leaders · 1 contender.*Recovery · 1 separate/s);
                assert.match(await summary.innerText(), /Complete financial inputs · 0\/5 stocks · 1 unknown.*Holder filings · 1\/5 stocks/s);
                assert.match(await list.innerText(), /Cash Oct 2026 vs debt Jul 2023 · comparison excluded/);
                assert.doesNotMatch(await summary.innerText(), /\d+ up|\d+ down/);
                assert.match(await note.innerText(), /4 stocks shown.*AAPL, LLY, NVDA · Valuation unavailable.*Split history.*Earnings coverage incomplete.*Holder filings unavailable/s);
                assert.doesNotMatch(await list.innerText(), /Split history|Holder filings unavailable|Earnings coverage incomplete/);
                assert.match(await list.innerText(), /No usable ratios were supplied/);
                const apple = list.getByRole('button', { name: /^Read AAPL,/ });
                assert.equal(await apple.locator('[data-scan-price]').innerText(), '$229.40');
                assert.match(await apple.evaluate(el => document.getElementById(el.getAttribute('aria-describedby')).textContent),
                    /\$229\.40.*Financial inputs 6\/7.*Split history.*Holder filings unavailable.*Earnings coverage incomplete/s);
                await assertDiscoverLayout(page, 'research-trending', 'Trending prices');
                await assertNoOverflow(page, 'Trending coverage');
                await note.evaluate(el => el.scrollIntoView({ block: 'start' }));
                await page.screenshot({ path: `${output}/readability-trending-${width}-${theme}.png` });
                await list.getByRole('button', { name: /NVDA · 1 warning · 5 checks run/ }).waitFor();
                await list.getByTestId('discover-peek-AAPL').press('Enter');
                const drawer = page.getByTestId('discover-quick-peek-drawer');
                await drawer.waitFor();
                assert.match(await drawer.innerText(), /Split history.*Earnings coverage incomplete.*Holder filings unavailable/s);
                assert.equal(await drawer.locator('time').first().getAttribute('datetime'), data.generatedAt);
                await drawer.getByText('6/7 SEC inputs reported · 5/6 checks usable').click();
                await drawer.getByText('Prior share count unavailable').waitFor();
                await page.keyboard.press('Escape');
                await page.getByRole('button', { name: /^Show 1 contender/ }).click();
                await note.getByText('Coverage for 5 stocks shown').waitFor();
                assert.match(await list.innerText(), /Valuation screen match/);
                const sector = page.getByTestId('discover-filter-bar').getByLabel('Filter by sector');
                await sector.selectOption('Healthcare');
                await note.waitFor({ state: 'detached' });
                assert.match(await list.innerText(), /Split history.*Earnings coverage incomplete.*Holder filings unavailable/s);
                await page.getByRole('tab', { name: 'Early trends', exact: true }).click();
                const early = page.getByTestId('research-early-trends');
                await early.waitFor();
                if (width === 375) {
                    await page.getByRole('button', { name: 'Details', exact: true }).click();
                    await page.getByText('How scores work', { exact: true }).click();
                }
                assert.match(await summary.innerText(), /2\s+stocks ranked.*1 Early uptrend · 1 Uptrend/s);
                assert.match(await summary.innerText(), /Complete financial inputs · 0\/2 stocks · 1 unknown.*Holder filings · 1\/2 stocks/s);
                assert.match(await early.innerText(), /Cash Oct 2026 vs debt Jul 2023 · comparison excluded/);
                const stages = early.locator('li[data-stage]');
                assert.match(await stages.first().innerText(), /New to this list.*\+6\.0% vs 50-day avg.*Trending #2/s);
                assert.match(await stages.last().innerText(), /\+12\.0% vs 50-day avg.*Trending #5/s);
                assert.doesNotMatch(await stages.last().innerText(), /New to this list/);
                await page.getByRole('button', { name: 'Stage definition' }).click();
                const help = page.locator('[data-glossary-panel="discover-stage"]:visible');
                await help.waitFor();
                assert.match(await help.innerText(), /5–35%.*6%.*8–35%.*12%.*positive six-month return/s);
                await page.keyboard.press('Escape');
                await help.waitFor({ state: 'hidden' });
                await assertDiscoverLayout(page, 'research-early-trends', 'Early prices');
                await assertNoOverflow(page, 'Early stages');
                await early.evaluate(el => el.scrollIntoView({ block: 'center' }));
                await page.screenshot({ path: `${output}/readability-early-${width}-${theme}.png` });
            } finally { await context.close(); }
        });
    }
}

const storageKey = 'signal-discover-filters-v1';
function assertNoMutations(requests) {
    const quoteReads = requests.filter(r => r.method === 'POST' && r.path === '/api/research/quotes');
    assert.ok(quoteReads.every(r => !/My screen|Retry screen|Available|Stale/.test(r.body)), 'preset names do not enter quote requests');
    assert.deepEqual(requests.filter(r => !['GET', 'HEAD'].includes(r.method) && !(r.method === 'POST' && r.path === '/api/research/quotes')), [], 'no API mutations');
    assert.deepEqual(requests.warnings, [], 'no browser console warnings');
}

// Uses the parent suite's isolated browser, fixture routes, and error collection.
export async function runClarityQA({ setupContext, runCheck, assertNoOverflow, base, output }) {
    async function trackedContext(options) {
        const ctx = await setupContext(options);
        ctx.requests.warnings = [];
        ctx.page.on('console', message => {
            if (message.type() === 'warning' && message.text() !== 'Service Worker registration blocked by Playwright') ctx.requests.warnings.push(message.text());
        });
        return ctx;
    }
    for (const [width, theme] of [[1280, 'light'], [1280, 'dark'], [768, 'light'], [768, 'dark'], [375, 'light'], [375, 'dark']]) {
        const { context, page, requests } = await trackedContext({ width, theme, screenCases: true });
        await runCheck(`V9.3 clarity ${width}px ${theme}`, async () => {
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            for (const [tab, id] of [['Trending', 'research-trending'], ['Early trends', 'research-early-trends']]) {
                await page.getByRole('tab', { name: tab, exact: true }).click();
                const list = page.getByTestId(id);
                await list.waitFor();
                assert.match(await list.innerText(), /1 warning\s*1 check missing/i);
                if (width === 1280) {
                    const columns = await list.evaluate(root => {
                        const header = [...root.querySelector('[data-scan-header]').children];
                        const row = root.querySelector('li[data-group], li[data-stage]');
                        const cells = [...row.querySelector('[data-scan-row]').children];
                        return cells.map((cell, index) => {
                            const h = header[index].getBoundingClientRect(), c = cell.getBoundingClientRect();
                            return { index, headerLeft: h.left, headerRight: h.right, cellLeft: c.left, cellRight: c.right };
                        });
                    });
                    assert.ok(columns.every(c => Math.abs(c.headerLeft - c.cellLeft) <= 2 && Math.abs(c.headerRight - c.cellRight) <= 2), `header columns align with row cells: ${JSON.stringify(columns)}`);
                }
                if (width === 375) {
                    await list.locator('li[data-group], li[data-stage]').first().evaluate(el => el.scrollIntoView({ block: 'center' }));
                    await page.screenshot({ path: `${output}/clarity-row-${tab.replaceAll(' ', '-')}-${width}-${theme}.png` });
                    await page.getByRole('button', { name: 'Details', exact: true }).click();
                    await page.getByText('How scores work', { exact: true }).click();
                }
                const help = page.getByRole('button', { name: 'Trading risk checks definition' }).filter({ visible: true }).first();
                const refresh = page.getByRole('button', { name: 'Check for a newer scan' });
                assert.equal(await refresh.innerText(), '');
                assert.equal(await refresh.getAttribute('title'), 'Check for a newer scan');
                await refresh.locator('svg[aria-hidden="true"]').waitFor();
                await help.click();
                const panel = page.locator('[data-glossary-panel="discover-risk"]:visible').first();
                await panel.waitFor();
                assert.match(await panel.innerText(), /volume|volatility/i);
                assert.equal(await panel.getByRole('listitem').count(), 5);
                assert.equal(await panel.getByRole('button').count(), 0);
                assert.match(await panel.innerText(), /below \$20M.*above 18%.*above 4×.*above 25%.*above 70%/is);
                if (width === 1280) await page.screenshot({ path: `${output}/clarity-help-${tab.replaceAll(' ', '-')}-${width}-${theme}.png` });
                await page.keyboard.press('Escape');
                assert.equal(await panel.isVisible(), false, 'Escape closes the explanation');
                await help.focus();
                await page.keyboard.press('Enter');
                await panel.waitFor();
                await page.keyboard.press('Escape');
                assert.equal(await help.evaluate(el => el === document.activeElement), true, 'focus returns to help control');
                if (width === 1280) {
                    await page.mouse.move(0, 0);
                    await help.hover();
                    await panel.waitFor();
                    await page.mouse.move(0, 0);
                    await panel.waitFor({ state: 'hidden' });
                    if (tab === 'Trending') {
                        const profile = list.getByRole('button', { name: 'Stock profile definition' });
                        const profileTip = list.locator('[data-glossary-panel="discover-profile"]');
                        await profile.hover();
                        await profileTip.waitFor();
                        assert.equal(await profileTip.getByRole('button').count(), 0);
                        await page.mouse.move(0, 0);
                        await profileTip.waitFor({ state: 'hidden' });
                        await list.locator('[data-glossary="discover-profile-AAPL"]').hover();
                        const stockTip = list.locator('[data-glossary-panel="discover-profile-AAPL"]');
                        await stockTip.waitFor();
                        assert.match(await stockTip.innerText(), /AAPL.*Quality scored at least 75/is);
                        assert.equal(await stockTip.getByRole('button').count(), 0);
                        await page.mouse.move(0, 0);
                        await stockTip.waitFor({ state: 'hidden' });
                    }
                }
                const warning = list.getByRole('button', { name: /LLY · 1 warning · 1 check missing/ });
                const tip = list.locator('[data-glossary-panel="discover-risk-LLY"]');
                const lines = await warning.evaluate(button => [...button.firstElementChild.children].map(label => {
                    const box = label.getBoundingClientRect();
                    return { text: label.innerText, top: box.top, bottom: box.bottom, left: box.left, right: box.right,
                        singleLine: box.height <= parseFloat(getComputedStyle(label).lineHeight) + 1 };
                }));
                assert.deepEqual(lines.map(line => line.text), ['1 warning', '1 check missing']);
                assert.ok(lines.every(line => line.singleLine), 'Each label fits on one line');
                const [result, detail] = lines;
                assert.ok(width === 375 ? result.right < detail.left && result.bottom > detail.top : result.bottom <= detail.top,
                    'Warning and missing check are side by side on phones and stacked in narrow table cells');
                await warning.hover();
                await tip.waitFor();
                assert.match(await tip.innerText(), /4 of 5 checks completed/);
                assert.match(await tip.innerText(), /peak volume.*5×, above 4×.*Missing data.*one-day move/is);
                assert.equal(await tip.getByRole('button').count(), 0);
                assert.equal(await warning.locator('xpath=ancestor::button').count(), 0);
                await assertNoOverflow(page, 'warning-' + tab);
                await page.screenshot({ path: `${output}/warning-${id}-${width}-${theme}.png` });
                await page.mouse.move(0, 0);
                await tip.waitFor({ state: 'hidden' });
                await page.keyboard.press('Tab');
                await warning.focus();
                await tip.waitFor();
                await page.keyboard.press('Escape');
                await tip.waitFor({ state: 'hidden' });
                if (tab === 'Trending') {
                    await list.getByRole('button', { name: /CAT · 2 warnings · 5 checks run/ }).hover();
                    const multiple = list.locator('[data-glossary-panel="discover-risk-CAT"]');
                    await multiple.waitFor();
                    assert.equal(await multiple.getByRole('listitem').count(), 2);
                    assert.match(await multiple.innerText(), /5×, above 4×.*27%, above 25%/is);
                    // The open panel can cover the next row at tablet widths.
                    await page.mouse.move(0, 0);
                    await multiple.waitFor({ state: 'hidden' });
                    await list.getByRole('button', { name: /NVDA · No data · 0 checks run/ }).hover();
                    const unavailable = list.locator('[data-glossary-panel="discover-risk-NVDA"]');
                    await unavailable.waitFor();
                    assert.doesNotMatch(await unavailable.innerText(), /5×|above 4×/);
                    await page.mouse.move(0, 0);
                    await unavailable.waitFor({ state: 'hidden' });
                }
                await page.getByRole('button', { name: 'Score definition' }).filter({ visible: true }).first().click();
                await assertNoOverflow(page, `clarity-help-${tab}-${width}-${theme}`);
                await page.keyboard.press('Escape');
                const symbol = tab === 'Trending' ? 'AAPL' : 'LLY';
                const preview = list.getByRole('button', { name: `Preview ${symbol}`, exact: true });
                assert.equal(await preview.innerText(), 'Preview');
                await preview.click();
                const drawer = page.getByTestId('discover-quick-peek-drawer');
                await drawer.waitFor();
                assert.ok(await drawer.getByRole('button', { name: 'Close preview' }).isVisible());
                assert.match(await drawer.innerText(), /Why it ranked/i);
                const summary = await drawer.getByRole('region', { name: 'Candidate summary' }).innerText();
                assert.match(summary, /Why it stands out.*Warnings/is);
                assert.ok(!summary.includes(symbol), 'ticker stays in the heading');
                assert.match(summary, symbol === 'AAPL' ? /P\/S was 20×/ : /peak volume.*5×/i);
                assert.match(await drawer.innerText(), symbol === 'AAPL' ? /AAPL|Apple/i : /LLY|Eli Lilly/i);
                const ranking = drawer.getByRole('region', { name: 'Why it ranked' });
                assert.doesNotMatch(await ranking.innerText(), /Minimum price/);
                assert.match(await ranking.innerText(), /Trading risk \d+\/100/);
                await ranking.getByText('Ranking rules', { exact: true }).press('Enter');
                const why = await ranking.innerText();
                if (symbol === 'AAPL') {
                    assert.match(await drawer.getByRole('region', { name: 'Score and quality breakdown' }).innerText(), /Trend 91/);
                    assert.match(why, /Minimum price \$5/);
                    assert.match(why, /top 25 eligible trend scores/i);
                    assert.match(why, /Moved up 4 places from about a week ago/i);
                } else {
                    assert.match(summary, /Early uptrend/i);
                    assert.match(why, /three-month gain of 5% to 35% and a positive six-month return/is);
                    assert.match(await drawer.innerText(), /vs 50D avg\s*\+2\.9%/i);
                    assert.match(why, /Checked but unranked in the previous scan/i);
                }
                await assertNoOverflow(page, `clarity-peek-${tab}-${width}-${theme}`);
                await page.screenshot({ path: `${output}/clarity-peek-${tab.replaceAll(' ', '-')}-${width}-${theme}.png` });
                await page.keyboard.press('Escape');
                await page.getByRole('button', { name: 'Compare candidates' }).click();
                const dialog = page.getByRole('dialog');
                assert.match(await dialog.innerText(), /Trading risk checks/i);
                await assertNoOverflow(page, `clarity-compare-${tab}-${width}-${theme}`);
                await dialog.getByRole('button', { name: 'Return to scan' }).click();
                await page.screenshot({ path: `${output}/clarity-list-${tab.replaceAll(' ', '-')}-${width}-${theme}.png` });
                await page.getByRole('button', { name: 'Saved filters', exact: true }).click();
                const name = page.getByRole('textbox', { name: 'Filter name', exact: true });
                await name.fill('Weekly review');
                assert.ok(await page.getByText('Filter name', { exact: true }).isVisible());
                const geometry = await page.getByTestId('discover-filter-bar').evaluate(root => {
                    const bounds = root.getBoundingClientRect();
                    return [...root.querySelectorAll('button, input, select')].filter(el => el.getClientRects().length).map(el => {
                        const rect = el.getBoundingClientRect();
                        return { name: el.getAttribute('aria-label') || el.textContent.trim(), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, parentLeft: bounds.left, parentRight: bounds.right };
                    });
                });
                assert.ok(geometry.every(box => box.left >= box.parentLeft - 1 && box.right <= box.parentRight + 1), `filter controls fit their container: ${JSON.stringify(geometry)}`);
                const alignment = await page.getByTestId('discover-filter-bar').locator('form').evaluate(form => {
                    const label = form.querySelector('label').getBoundingClientRect();
                    const input = form.querySelector('input').getBoundingClientRect();
                    const button = form.querySelector('button').getBoundingClientRect();
                    return { label: label.toJSON(), input: input.toJSON(), button: button.toJSON() };
                });
                assert.ok(Math.abs(alignment.label.left - alignment.input.left) <= 1 && alignment.label.bottom <= alignment.input.top,
                    'The visible label sits above the field and shares its left edge');
                if (alignment.input.right <= alignment.button.left + 1) {
                    assert.ok(Math.abs(alignment.input.top - alignment.button.top) <= 3 && Math.abs(alignment.input.height - alignment.button.height) <= 3, `preset input and button align: ${JSON.stringify(alignment)}`);
                } else assert.ok(alignment.button.top >= alignment.input.bottom - 1, `stacked preset controls do not overlap: ${JSON.stringify(alignment)}`);
                await assertNoOverflow(page, `clarity-presets-${tab}-${width}-${theme}`);
                await page.screenshot({ path: `${output}/clarity-${tab.replaceAll(' ', '-')}-${width}-${theme}.png` });
            }
            assertNoMutations(requests);
        });
        await context.close();
    }

    const normal = await trackedContext({ width: 1280, theme: 'light' });
    await runCheck('V9.3 saved filters: save, reset, apply, reload and delete', async () => {
        const { page, requests } = normal;
        await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
        const hide = page.getByRole('button', { name: 'Hide saved stocks', exact: true });
        await hide.click();
        await page.getByRole('button', { name: 'Saved filters', exact: true }).click();
        await page.getByRole('textbox', { name: 'Filter name' }).fill('My screen');
        await page.getByRole('button', { name: 'Save filters', exact: true }).click();
        await page.getByRole('button', { name: 'Apply My screen' }).waitFor();
        await page.getByRole('textbox', { name: 'Filter name' }).fill('My screen');
        await page.getByRole('button', { name: 'Save filters', exact: true }).click();
        assert.equal(await page.getByRole('button', { name: 'Apply My screen' }).count(), 1, 'duplicate name is rejected');
        assert.match(await page.getByRole('status').allTextContents().then(parts => parts.join(' ')), /already in use/i);
        await page.getByRole('button', { name: 'Reset', exact: true }).click();
        assert.equal(await hide.getAttribute('aria-pressed'), 'false');
        await page.getByRole('button', { name: 'Apply My screen' }).click();
        assert.equal(await hide.getAttribute('aria-pressed'), 'true');
        await page.getByRole('tab', { name: 'Early trends', exact: true }).click();
        await page.getByRole('button', { name: 'Saved filters', exact: true }).click();
        await page.getByRole('button', { name: 'Apply My screen' }).click();
        assert.equal(await page.getByRole('button', { name: 'Hide saved stocks', exact: true }).getAttribute('aria-pressed'), 'true');
        await page.getByRole('tab', { name: 'Trending', exact: true }).click();
        await page.reload({ waitUntil: 'networkidle' });
        await page.getByRole('button', { name: 'Saved filters', exact: true }).click();
        await page.getByRole('button', { name: 'Apply My screen' }).click();
        assert.equal(await hide.getAttribute('aria-pressed'), 'true');
        await page.getByRole('button', { name: 'Delete My screen' }).click();
        assert.equal(await page.getByRole('button', { name: 'Apply My screen' }).count(), 0);
        assertNoMutations(requests);
    });
    await normal.context.close();

    for (const mode of ['corrupt', 'blocked', 'blocked-read']) {
        const ctx = await trackedContext({ width: 1280, theme: 'light' });
        await ctx.context.addInitScript(({ key, scenario }) => {
            if (scenario === 'corrupt') localStorage.setItem(key, '{invalid');
            else if (scenario === 'blocked') {
                const original = Storage.prototype.setItem;
                Storage.prototype.setItem = function (name, value) {
                    if (name === key) throw new DOMException('Blocked', 'QuotaExceededError');
                    return original.call(this, name, value);
                };
            } else {
                const original = Storage.prototype.getItem;
                Storage.prototype.getItem = function (name) {
                    if (name === key) throw new DOMException('Blocked', 'SecurityError');
                    return original.call(this, name);
                };
            }
        }, { key: storageKey, scenario: mode });
        await runCheck(`V9.3 saved filters: ${mode} storage`, async () => {
            const { page, requests } = ctx;
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            await page.getByRole('button', { name: 'Saved filters', exact: true }).click();
            if (mode === 'blocked-read') {
                assert.match(await page.getByText(/Device storage is unavailable/).innerText(), /storage is unavailable/i);
                assertNoMutations(requests);
                return;
            }
            if (mode === 'corrupt') await page.getByRole('button', { name: 'Reset saved filters' }).click();
            await page.getByRole('textbox', { name: 'Filter name' }).fill('Retry screen');
            await page.getByRole('button', { name: 'Save filters', exact: true }).click();
            if (mode === 'corrupt') await page.getByRole('button', { name: 'Apply Retry screen' }).waitFor();
            else if (mode === 'blocked') assert.equal(await page.getByRole('button', { name: 'Apply Retry screen' }).count(), 0, 'failed write must not appear saved');
            assertNoMutations(requests);
        });
        await ctx.context.close();
    }

    const sectors = await trackedContext({ width: 375, theme: 'light', hasTouch: true, screenCases: true });
    await sectors.context.addInitScript(key => localStorage.setItem(key, JSON.stringify([
        { name: 'Available', sector: 'Technology', hideSaved: false, lowRiskOnly: false },
        { name: 'Stale', sector: 'Unavailable sector', hideSaved: false, lowRiskOnly: false },
    ])), storageKey);
    await runCheck('V9.3 saved filters: available and stale sectors on mobile', async () => {
        const { page, requests } = sectors;
        await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
        await page.getByRole('button', { name: 'Details', exact: true }).tap();
        await page.getByText('How scores work', { exact: true }).tap();
        await page.getByRole('button', { name: 'Trading risk checks definition' }).filter({ visible: true }).first().tap();
        await page.locator('[data-glossary-panel="discover-risk"]:visible').first().waitFor();
        await page.keyboard.press('Escape');
        const warning = page.getByRole('button', { name: /LLY · 1 warning · 1 check missing/ });
        await warning.tap();
        const tip = page.locator('[data-glossary-panel="discover-risk-LLY"]');
        await tip.waitFor();
        await warning.tap();
        await tip.waitFor({ state: 'hidden' });
        assert.equal(new URL(page.url()).searchParams.get('discover'), 'trending');
        await page.getByRole('button', { name: 'Saved filters', exact: true }).tap();
        assert.equal(await page.getByRole('button', { name: 'Apply Stale' }).isDisabled(), true);
        assert.match(await page.getByText(/Sector unavailable in this scan/).innerText(), /unavailable/i);
        await page.getByRole('button', { name: 'Apply Available' }).tap();
        assert.equal(await page.getByLabel('Filter by sector').inputValue(), 'Technology');
        await assertNoOverflow(page, 'clarity-presets-mobile-sector');
        await page.getByRole('button', { name: 'Apply Available' }).scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${output}/clarity-saved-sets-375-light.png` });
        assertNoMutations(requests);
    });
    await sectors.context.close();
}
