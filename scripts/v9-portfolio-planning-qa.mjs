import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const modules = new Map();
function loadTs(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const mod = { exports: {} }; modules.set(absolute, mod);
    const req = id => loadTs(`${id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id)}.ts`);
    new Function('require', 'module', 'exports', ts.transpileModule(readFileSync(absolute, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(req, mod, mod.exports);
    return mod.exports;
}
const { createResearchRecord, appendResearchReview } = loadTs('src/lib/research/records.ts');
const initialRecord = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
const record = appendResearchReview({
    ...initialRecord,
    positionPlan: { ...initialRecord.positionPlan, currency: 'USD', averageCost: 100, plannedAllocationPercent: 60 },
}, '2025-01-01T00:00:00.000Z');
const today = new Date().toISOString().slice(0, 10);
const paymentDate = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
const dividendUrl = 'https://www.nasdaq.com/market-activity/stocks/msft/dividend-history';
const marketFixture = marketRequestFixture();
const signals = Object.fromEntries(await Promise.all(['US', 'MY'].map(async market => {
    const response = await marketFixture.route.GET(marketFixture.request(`market=${market}&mode=standard&enableSocial=false`));
    return [market, await response.json()];
})));
await mkdir('.tmp/v9-portfolio-qa', { recursive: true });
const holdingBase = {
    accountLabel: 'Private QA account', market: 'US', currency: 'USD',
    importedAt: '2026-07-26T10:00:00.000Z', provenanceLabel: 'QA',
};
const holdings = {
    version: 1,
    updatedAt: '2026-07-26T10:00:00.000Z',
    holdings: [
        { ...holdingBase, symbol: 'MSFT', quantity: 10, averageCost: 100 },
        { ...holdingBase, symbol: 'UNMATCHED', quantity: 2, averageCost: 50 },
    ],
    cashBalances: [{
        accountLabel: holdingBase.accountLabel, currency: 'USD', balance: 500,
        importedAt: holdingBase.importedAt, provenanceLabel: 'QA',
    }],
};
const factorSet = assumptions => ({ version: 1, migrationState: 'current', assumptions: assumptions.map(([factor, direction]) => ({
    factor, direction, materiality: 'high', evidenceNote: 'Synthetic QA assumption', evidenceDate: '2026-08-20', evidenceId: null,
})) });
const factorRecord = (symbol, market, assumptions) => ({
    ...createResearchRecord({ symbol, market, companyName: `${market} ${symbol}` }), factorAssumptions: factorSet(assumptions),
});
const factorRecords = [
    factorRecord('MSFT', 'US', [['consumer-demand', 'benefits-when-rises'], ['interest-rates', 'harmed-when-rises']]),
    factorRecord('MSFT', 'MY', [['consumer-demand', 'benefits-when-rises'], ['interest-rates', 'mixed']]),
    factorRecord('DOWN', 'US', [['consumer-demand', 'harmed-when-rises'], ['interest-rates', 'benefits-when-rises']]),
    factorRecord('DOWN', 'MY', [['consumer-demand', 'harmed-when-rises']]),
    factorRecord('MIXED', 'US', [['consumer-demand', 'mixed']]),
    factorRecord('MISSING', 'US', [['consumer-demand', 'benefits-when-rises']]),
    factorRecord('WRONG', 'US', [['consumer-demand', 'benefits-when-rises']]),
    factorRecord('UNTAGGED', 'US', []),
];
const factorHoldings = { ...holdings, holdings: [
    { ...holdingBase, symbol: 'MSFT', quantity: 10, averageCost: 100 },
    { ...holdingBase, accountLabel: 'Second account', symbol: 'MSFT', quantity: 5, averageCost: 100 },
    { ...holdingBase, market: 'MY', currency: 'MYR', symbol: 'MSFT', quantity: 20, averageCost: 2 },
    { ...holdingBase, market: 'MY', currency: 'MYR', symbol: 'DOWN', quantity: 12, averageCost: 25 },
    ...['DOWN', 'MIXED', 'MISSING', 'WRONG', 'UNTAGGED', 'UNMATCHED'].map(symbol => ({ ...holdingBase, symbol, quantity: 2, averageCost: 50 })),
] };
const fixtureQuote = (symbol, market, currency, price) => ({ success: true, data: {
    symbol, market, providerSymbol: symbol, fetchedAt: '2026-11-01T00:00:00Z',
    quote: {
        name: symbol, currency, price, dailyChangePercent: 0,
        classification: {
            source: 'Yahoo Finance', instrumentType: 'EQUITY',
            sector: symbol === 'MSFT' ? 'Technology' : 'Utilities',
            industry: null, retrievedAt: '2026-11-01T00:00:00Z',
        },
    },
} });
const factorQuotes = {
    'MY:MSFT': fixtureQuote('MSFT', 'MY', 'MYR', 5),
    'MY:DOWN': fixtureQuote('DOWN', 'MY', 'MYR', 25),
    'US:MSFT': fixtureQuote('MSFT', 'US', 'USD', 200),
    'US:DOWN': fixtureQuote('DOWN', 'US', 'USD', 1500),
    'US:MIXED': fixtureQuote('MIXED', 'US', 'USD', 500),
    'US:UNTAGGED': fixtureQuote('UNTAGGED', 'US', 'USD', 1500),
    'US:MISSING': fixtureQuote('MISSING', 'US', 'USD', null),
    'US:WRONG': fixtureQuote('WRONG', 'US', 'MYR', 120),
};
const previewHoldings = {
    ...holdings,
    holdings: [
        { ...holdingBase, symbol: 'MSFT', quantity: 5, averageCost: 100 },
        ...factorHoldings.holdings.filter(row => row.market === 'MY' || ['DOWN', 'MIXED'].includes(row.symbol)),
    ],
    cashBalances: [{ ...holdings.cashBalances[0], balance: 5000 }],
};
const { defaultInvestmentPolicy } = loadTs('src/lib/research/investment-policy.ts');
const previewPolicy = { ...defaultInvestmentPolicy, maxSingleAllocationPercent: 25, maxSectorAllocationPercent: 35 };
const dividendEvent = {
    providerEventId: `MSFT:${today}:${today}:${paymentDate}:0.91`,
    symbol: 'MSFT', market: 'US', status: 'declared', declarationDate: today,
    recordDate: today, exDate: today, paymentDate, amountPerShare: 0.91,
    currency: 'USD', provider: 'Nasdaq dividends', sourceUrl: dividendUrl,
    fetchedAt: new Date().toISOString(),
};
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const failures = [];
async function check(name, fn) {
    try {
        await fn();
        console.log(`PASS ${name}`);
    } catch (error) {
        failures.push(`${name}: ${error.stack || error}`);
        console.error(`FAIL ${name}: ${error.message}`);
    }
}
async function setup(owner, width, quoteCurrency = 'USD', blockPlanningWrites = false, fixture = {}) {
    const context = await browser.newContext({ viewport: { width, height: width < 500 ? 812 : 900 }, serviceWorkers: 'block' });
    await context.addInitScript(({ h, guest, policy }) => {
        if (!localStorage.getItem('signal-portfolio-holdings-v1')) localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(h));
        if (guest && !localStorage.getItem('signal.guest-research.v1')) localStorage.setItem('signal.guest-research.v1', JSON.stringify({ version: 1, guestId: '11111111-1111-4111-8111-111111111111', records: [{ symbol: 'MSFT', market: 'US', companyName: 'Microsoft', notes: 'private-qa-note' }] }));
        if (policy && !localStorage.getItem('signal-investment-policy-v1')) localStorage.setItem('signal-investment-policy-v1', JSON.stringify(policy));
        window.__qaProtectedWrites = [];
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (['signal-portfolio-holdings-v1', 'signal.guest-research.v1', 'signal-investment-policy-v1'].includes(key)) window.__qaProtectedWrites.push(key);
            return setItem.call(this, key, value);
        };
    }, { h: fixture.holdings ?? holdings, guest: !owner, policy: fixture.policy });
    if (blockPlanningWrites) await context.addInitScript(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function setItem(key, value) {
            if (['signal-currency-performance-v1', 'signal-investment-policy-v1'].includes(key)) {
                throw new Error('Storage unavailable for QA');
            }
            return original.call(this, key, value);
        };
    });
    const requests = [], errors = [];
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        requests.push({ method: req.method(), path: url.pathname, query: url.search, body: req.postData() || '' });
        if (url.pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: owner, unlocked: owner } } });
        if (url.pathname === '/api/signals/v2') return route.fulfill({ json: signals[url.searchParams.get('market') === 'MY' ? 'MY' : 'US'] });
        if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: owner ? (fixture.records ?? [record]) : [], archivedSymbols: [] } });
        if (url.pathname.startsWith('/api/research/chart/')) return route.fulfill({ json: { success: true, data: { symbol: url.pathname.split('/').at(-1), market: 'US', fetchedAt: new Date().toISOString(), chart: { interval: '1d', points: researchSnapshotFixture.data.chart.points } } } });
        if (url.pathname === '/api/research/quotes') {
            const items = req.postDataJSON().map(({ symbol, market }) => fixture.quotes?.[`${market}:${symbol}`] ?? ({
                success: true,
                data: {
                    symbol, market, providerSymbol: symbol, fetchedAt: '2026-11-01T00:00:00Z',
                    quote: { name: symbol, currency: quoteCurrency, price: 120, dailyChangePercent: 0 },
                },
            }));
            return route.fulfill({ json: { success: true, data: { fetchedAt: '2026-11-01T00:00:00Z', items } } });
        }
        if (url.pathname === '/api/research/dividends/MSFT') return route.fulfill({
            json: { success: true, data: {
                symbol: 'MSFT', market: 'US', fetchedAt: dividendEvent.fetchedAt,
                provider: 'Nasdaq dividends', sourceUrl: dividendUrl, events: [dividendEvent],
            } },
        });
        errors.push(`unexpected API ${req.method()} ${url.pathname}`);
        return route.fulfill({ status: 404, json: { success: false, error: 'Unexpected QA route' } });
    });
    const page = await context.newPage(); page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if ((message.type() === 'error' || message.type() === 'warning') && !message.text().includes('Service Worker registration blocked by Playwright')) errors.push(message.text()); });
    page.on('requestfailed', request => { if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(`request failed ${request.url()}`); });
    return { context, page, requests, errors };
}
async function verifyFreshCash(width) {
    const guarded = { ...record, positionPlan: { ...record.positionPlan, plannedEntryPrice: 100 } };
    const fixture = { holdings: previewHoldings, records: [guarded, ...factorRecords.filter(r => r.market !== 'US' || r.symbol !== 'MSFT')], quotes: factorQuotes };
    const { page, context, requests, errors } = await setup(true, width, 'USD', false, fixture);
    try {
        await page.goto(`${base}/v9?view=portfolio&tab=what-if`, { waitUntil: 'domcontentloaded' });
        const planner = page.locator('details').filter({ has: page.getByText('Plan new cash', { exact: true }) });
        await planner.locator('summary').click();
        await planner.getByLabel('Funding account').selectOption(holdingBase.accountLabel);
        await planner.getByLabel('Hypothetical new cash').fill('1000');
        const row = index => planner.getByRole('group', { name: `Allocation ${index}`, exact: true });
        await row(1).getByLabel('Listing').selectOption('US:MSFT');
        await row(1).getByLabel('Allocate (USD)').fill('600');
        await row(1).getByLabel('Assumed price (USD)').fill('120');
        await row(1).getByText(/20.0% above/).waitFor();
        // Watchlist listing without an imported position, a quote price or a guardrail.
        await row(2).getByLabel('Listing').selectOption('US:MISSING');
        await row(2).getByLabel('Allocate (USD)').fill('300');
        await planner.getByRole('status').getByText(/assumed price is required/i).waitFor();
        await row(2).getByLabel('Assumed price (USD)').fill('60');
        await row(2).getByText(/Quote unavailable.*No saved target entry/).waitFor();
        await planner.getByText('Unallocated new cash: $100.00').waitFor();
        await planner.getByText('Account cash: $5,000.00 → $5,100.00').waitFor();
        await planner.getByRole('heading', { name: 'Policy concentration' }).waitFor();
        await planner.getByRole('heading', { name: 'Consumer demand' }).waitFor();
        const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth);
        assert.ok(overflow <= 1, `Open deployment planner overflows viewport by ${overflow}px`);
        await planner.getByRole('button', { name: 'Add third listing' }).click();
        await row(3).getByLabel('Listing').selectOption('US:MSFT');
        await row(3).getByLabel('Allocate (USD)').fill('50');
        await row(3).getByLabel('Assumed price (USD)').fill('100');
        await planner.getByText(/Duplicate or conflicting legs/).waitFor();
        await row(3).getByLabel('Listing').selectOption('US:DOWN');
        await row(3).getByLabel('Assumed price (USD)').fill('25');
        await planner.getByText('Unallocated new cash: $50.00').waitFor();
        await row(3).getByLabel('Allocate (USD)').fill('101');
        await planner.getByText('Allocations exceed the hypothetical new cash.').waitFor();
        assert.equal(await planner.getByText(/Account cash:/).count(), 0);
        await row(3).getByLabel('Listing').selectOption('MY:MSFT');
        await planner.getByText(/MYR is incompatible with USD/).waitFor();
        await planner.getByRole('button', { name: 'Clear deployment' }).click();
        assert.equal(await planner.getByLabel('Hypothetical new cash').inputValue(), '');
        assert.equal(await row(1).getByLabel('Listing').inputValue(), '');
        assert.equal(await row(3).count(), 0);
        assert.equal(await page.evaluate(() => localStorage.getItem('signal-portfolio-holdings-v1')), JSON.stringify(previewHoldings));
        assert.deepEqual(await page.evaluate(() => window.__qaProtectedWrites), []);
        assert.ok(!requests.some(r => r.body.includes(holdingBase.accountLabel) || r.path === '/api/research/watchlist' && r.method !== 'GET'));
        assert.deepEqual(errors, []);
    } finally { await context.close(); }
}
try {
    for (const width of [1280, 768, 375]) await check(`fresh-cash planner ${width}px`, () => verifyFreshCash(width));
    if (!process.argv.includes('--fresh-cash-only')) await verifyExistingPlanning();
} finally { await browser.close(); }
if (failures.length) { failures.forEach(f => console.error(f)); process.exitCode = 1; }

async function verifyExistingPlanning() {
    for (const width of [1280, 768, 375]) {
        const test = await setup(true, width, 'USD', false, { holdings: factorHoldings, records: factorRecords, quotes: factorQuotes });
        await check(`factor scenario ${width}px`, async () => {
            const { page, requests, errors } = test;
            await page.goto(`${base}/v9?view=portfolio&tab=what-if`, { waitUntil: 'domcontentloaded' });
            const stress = page.getByRole('region', { name: 'Factor stress test' });
            await stress.waitFor();
            const factor = stress.getByLabel('Declared factor');
            const direction = stress.getByLabel('Shock direction');
            const decline = stress.getByLabel('Assumed price decline (%)');
            await factor.locator('option[value="consumer-demand"]').waitFor({ state: 'attached' });
            await factor.selectOption('consumer-demand');
            assert.equal(await decline.inputValue(), '10');
            const usd = stress.getByRole('region', { name: 'USD factor scenario' });
            const myr = stress.getByRole('region', { name: 'MYR factor scenario' });
            const field = (region, label) => region.locator('dt').filter({ hasText: new RegExp(`^${label}$`) }).locator('+ dd');
            await field(usd, 'Priced holdings').filter({ hasText: /^\$10,000\.00$/ }).waitFor();
            await usd.getByText('Holdings breakdown', { exact: true }).click();
            await myr.getByText('Holdings breakdown', { exact: true }).click();
            await usd.getByText('US · MSFT', { exact: true }).waitFor();
            await myr.getByText('MY · MSFT', { exact: true }).waitFor();
            assert.equal(await usd.getByText('US · MSFT', { exact: true }).count(), 1, 'duplicate listing was not aggregated');
            assert.equal(await field(usd, 'Priced holdings').innerText(), '$10,000.00');
            assert.equal(await field(usd, 'Included value').innerText(), '$3,000.00\n30% of priced holdings');
            assert.equal(await field(usd, 'Illustrated loss').innerText(), '$300.00\n3% of priced holdings');
            assert.match(await field(myr, 'Included value').innerText(), /100\.00\s+25% of priced holdings/);
            assert.match(await field(myr, 'Illustrated loss').innerText(), /10\.00\s+2\.5% of priced holdings/);
            assert.match(await field(usd, 'Missing prices').innerText(), /US · MISSING[\s\S]*US · UNMATCHED · Unpriced[\s\S]*US · WRONG/);
            assert.match(await field(usd, 'Unassessed holdings').innerText(), /US · UNMATCHED · Unpriced\s+US · UNTAGGED · \$3,000\.00/);
            const exclusions = await field(usd, 'Excluded by direction').innerText();
            assert.match(exclusions, /US · DOWN · \$3,000\.00\s+Harmed when factor rises/);
            assert.match(await field(usd, 'Mixed · unmodeled').innerText(), /US · MIXED · \$1,000\.00\s+Mixed/);
            const included = usd.locator('dt').filter({ hasText: /^Included listings$/ }).locator('+ dd');
            assert.doesNotMatch(await included.innerText(), /DOWN|MIXED|MISSING|WRONG/);
            assert.match(await included.innerText(), /Benefits when factor rises · high materiality · evidence 2026-08-20/);
            await page.screenshot({ path: `.tmp/v9-portfolio-qa/factor-${width}.png`, fullPage: true });
            await direction.focus();
            await direction.press('ArrowDown');
            assert.equal(await direction.inputValue(), 'rises');
            assert.equal(await field(usd, 'Priced holdings').innerText(), '$10,000.00');
            assert.match(await field(myr, 'Priced holdings').innerText(), /400\.00/);
            assert.match(await included.innerText(), /US · DOWN · \$3,000\.00\s+Harmed when factor rises/);
            assert.doesNotMatch(await included.innerText(), /MSFT|MIXED/);
            assert.match(await field(usd, 'Excluded by direction').innerText(), /US · MSFT/);
            assert.match(await field(usd, 'Mixed · unmodeled').innerText(), /US · MIXED/);
            assert.equal(await field(usd, 'Illustrated loss').innerText(), '$300.00\n3% of priced holdings');
            assert.match(await field(myr, 'Included listings').innerText(), /MY · DOWN/);
            assert.match(await field(myr, 'Illustrated loss').innerText(), /30\.00\s+7\.5% of priced holdings/);
            await direction.selectOption('falls');
            await decline.fill('25');
            assert.match(await field(usd, 'Illustrated loss').innerText(), /750\.00\s+7\.5% of priced holdings/);
            assert.match(await field(myr, 'Illustrated loss').innerText(), /25\.00/);
            await factor.selectOption('interest-rates');
            await usd.getByText('US · DOWN', { exact: true }).waitFor();
            assert.match(await field(usd, 'Illustrated loss').innerText(), /750\.00/);
            assert.match(await field(myr, 'Illustrated loss').innerText(), /0\.00\s+0% of priced holdings/);
            assert.equal(await field(myr, 'Included listings').innerText(), 'None');
            assert.match(await field(myr, 'Mixed · unmodeled').innerText(), /MY · MSFT/);
            assert.doesNotMatch(await included.innerText(), /MSFT|MIXED/);
            await decline.fill('0');
            assert.match(await field(usd, 'Illustrated loss').innerText(), /0\.00/);
            await decline.fill('100');
            assert.match(await field(usd, 'Illustrated loss').innerText(), /3,000\.00\s+30% of priced holdings/);
            await decline.fill('101');
            await stress.getByText('Enter a decline from 0% to 100%.').waitFor();
            assert.equal(await decline.getAttribute('aria-invalid'), 'true');
            assert.equal(await field(usd, 'Illustrated loss').innerText(), 'Unavailable');
            await decline.fill('10');
            await factor.selectOption('consumer-demand');
            assert.match(await included.innerText(), /US · MSFT · \$3,000\.00/);
            assert.match(await field(usd, 'Illustrated loss').innerText(), /300\.00/);
            assert.match(await field(myr, 'Included listings').innerText(), /MY · MSFT/);
            assert.match(await field(myr, 'Illustrated loss').innerText(), /10\.00/);
            await direction.selectOption('rises');
            assert.deepEqual(await page.evaluate(() => window.__qaProtectedWrites), [], 'simulation wrote holdings, guest research, or policy');
            await page.reload({ waitUntil: 'domcontentloaded' });
            await direction.waitFor();
            assert.equal(await direction.inputValue(), 'falls');
            assert.equal(await page.evaluate(() => localStorage.getItem('signal-portfolio-holdings-v1')), JSON.stringify(factorHoldings));
            assert.ok(!requests.some(r => r.path === '/api/research/watchlist' && r.method !== 'GET'), 'research mutation occurred');
            assert.deepEqual(errors, []);
            const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth);
            assert.ok(overflow <= 1, `factor scenario overflows ${overflow}px`);
        });
        await test.context.close();

        const preview = await setup(true, width, 'USD', false, {
            holdings: previewHoldings, records: factorRecords, quotes: factorQuotes, policy: previewPolicy,
        });
        await check(`What-if concentration and factor comparison ${width}px`, async () => {
            const { page, requests, errors } = preview;
            await page.goto(`${base}/v9?view=portfolio&tab=what-if`, { waitUntil: 'domcontentloaded' });
            const sandbox = page.getByTestId('portfolio-what-if');
            await sandbox.getByTestId('portfolio-what-if-empty').waitFor();
            const addLeg = async (index, symbol, side, quantity, price) => {
                await sandbox.getByRole('button', { name: 'Add test trade' }).click();
                const field = name => sandbox.getByLabel(`Test trade ${index} ${name}`);
                await field('account').selectOption(holdingBase.accountLabel);
                await field('symbol').fill(symbol);
                await field('market').selectOption('US');
                await field('currency').selectOption('USD');
                await field('side').selectOption(side);
                await field('quantity').fill(quantity);
                await field('assumed price').fill(price);
            };
            await addLeg(1, 'MSFT', 'buy', '14', '200');
            await addLeg(2, 'DOWN', 'sell', '2', '1500');
            const summary = sandbox.getByTestId('portfolio-what-if-summary');
            const usd = summary.getByRole('region', { name: 'Private QA account · USD preview' });
            const myr = summary.getByRole('region', { name: 'Private QA account · MYR preview' });
            await usd.getByText('Crosses limit · Single-name · US · MSFT · 10% → 38% (25% limit)').waitFor();
            await usd.getByText('Clears limit · Single-name · US · DOWN · 30% → 0% (25% limit)').waitFor();
            await usd.getByText('Crosses limit · Sector · Technology · 10% → 38% (35% limit)').waitFor();
            await usd.getByText('Clears limit · Sector · Utilities · 40% → 10% (35% limit)').waitFor();
            await usd.getByText(/Shares use priced holdings: \$5,000\.00 → \$4,800\.00/).waitFor();
            const exposure = region => region.getByRole('heading', { name: 'Consumer demand' }).locator('..');
            const reading = (region, direction) => exposure(region).locator('dt').filter({ hasText: direction }).locator('+ dd');
            assert.equal(await reading(usd, 'Benefits when factor rises').innerText(), '$1,000.00 (20%) → $3,800.00 (79.17%)');
            assert.equal(await reading(usd, 'Harmed when factor rises').innerText(), '$3,000.00 (60%) → $0.00 (0%)');
            assert.equal(await reading(usd, 'Mixed').innerText(), '$1,000.00 (20%) → $1,000.00 (20.83%)');
            assert.match(await reading(myr, 'Benefits when factor rises').innerText(), /100\.00 \(25%\) → .*100\.00 \(25%\)/);
            assert.match(await reading(myr, 'Harmed when factor rises').innerText(), /300\.00 \(75%\) → .*300\.00 \(75%\)/);
            assert.doesNotMatch(await myr.innerText(), /Clears limit|Crosses limit|US · MSFT/);
            assert.equal(await page.evaluate(() => localStorage.getItem('signal-investment-policy-v1')), JSON.stringify(previewPolicy));
            assert.equal(await page.evaluate(() => localStorage.getItem('signal-portfolio-holdings-v1')), JSON.stringify(previewHoldings));
            assert.deepEqual(await page.evaluate(() => window.__qaProtectedWrites), []);
            assert.ok(!requests.some(r => (r.path === '/api/research/watchlist' && r.method !== 'GET') || r.body.includes('Private QA account')));
            const layout = await sandbox.evaluate(element => {
                const scroller = element.querySelector('.research-scrollbar');
                return {
                    page: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
                    viewport: innerWidth,
                    sandboxRight: element.getBoundingClientRect().right,
                    scrollerRight: scroller.getBoundingClientRect().right,
                    scrollerWidth: scroller.clientWidth,
                    tableWidth: scroller.scrollWidth,
                };
            });
            assert.ok(layout.page <= layout.viewport + 1, `What-if preview wider than viewport: ${JSON.stringify(layout)}`);
            assert.ok(layout.scrollerRight <= layout.sandboxRight && layout.tableWidth > layout.scrollerWidth,
                `What-if summary table should scroll within the sandbox: ${JSON.stringify(layout)}`);
            console.log(`What-if layout ${width}px: ${layout.page}px document; ${layout.tableWidth}px table inside ${layout.scrollerWidth}px scroll area`);
            await usd.screenshot({ path: `.tmp/v9-portfolio-qa/preview-${width}.png` });
            await page.reload({ waitUntil: 'domcontentloaded' });
            await sandbox.getByTestId('portfolio-what-if-empty').waitFor();
            assert.equal(await summary.count(), 0);
            assert.deepEqual(errors, []);
        });
        await preview.context.close();
    }
    for (const owner of [true, false]) for (const width of [1280, 768, 375]) {
        const role = owner ? 'owner' : 'guest';
        const { context, page, requests, errors } = await setup(owner, width);
        await check(`${role} ${width}px sandbox and planning`, async () => {
            await page.goto(`${base}/v9?view=portfolio&tab=what-if`, { waitUntil: 'domcontentloaded' });
            assert.equal(await page.getByRole('navigation', { name: 'Portfolio views' }).getByRole('link', { name: 'What-if' }).getAttribute('aria-current'), 'page');
            const sandbox = page.getByTestId('portfolio-what-if');
            await sandbox.getByTestId('portfolio-what-if-empty').waitFor();
            const warnings = sandbox.getByTestId('portfolio-what-if-warnings');
            await warnings.getByText('1 holding has no value estimate. Excluded from concentration totals.').waitFor();
            assert.doesNotMatch(await warnings.innerText(), /simulated position/);
            const stress = page.getByTestId('v9-portfolio-stress');
            await stress.getByText('1 of 2 holdings priced').waitFor();
            await page.getByRole('region', { name: 'Factor stress test' }).getByText('No factors declared for these holdings.').waitFor();
            const stressBefore = await stress.innerText();
            assert.match(stressBefore, /−10%/);
            assert.match(stressBefore, /−20%/);
            assert.match(stressBefore, /1,200\.00/);
            assert.match(stressBefore, /120\.00/);
            assert.match(stressBefore, /240\.00/);
            assert.equal(await sandbox.count(), 1);
            await sandbox.getByRole('button', { name: 'Add test trade' }).press('Enter');
            await sandbox.getByText('Trade incomplete', { exact: true }).waitFor();
            const field = name => sandbox.getByLabel(`Test trade 1 ${name}`);
            const account = field('account');
            assert.ok(await account.evaluate(el => {
                const nav = document.querySelector('nav[aria-label="Mobile navigation"]')?.getBoundingClientRect();
                const rect = el.getBoundingClientRect();
                return document.activeElement === el && rect.top >= 0 && rect.bottom <= (nav?.height ? nav.top : innerHeight);
            }), 'New trade focuses a visible Account control');
            assert.equal(await sandbox.locator('[aria-invalid="true"]').count(), 0);
            assert.equal(await sandbox.getByTestId('portfolio-what-if-summary').count(), 0);
            await page.keyboard.press('Tab');
            assert.ok(await field('symbol').evaluate(el => el === document.activeElement));
            await sandbox.locator('[aria-invalid="true"]').first().waitFor();
            assert.equal(await account.getAttribute('aria-invalid'), 'true');
            assert.equal(await sandbox.locator('[aria-invalid="true"]').count(), 1);
            await account.selectOption('Private QA account');
            await field('symbol').fill('MSFT');
            await field('market').selectOption('US');
            await field('currency').selectOption('USD');
            await field('side').selectOption('buy');
            await field('quantity').fill('5');
            const price = field('assumed price');
            await price.fill('0');
            const priceError = sandbox.getByText('Enter a price above zero.', { exact: true });
            await priceError.waitFor();
            await sandbox.getByRole('status').filter({ hasText: 'Check trade details' }).waitFor();
            assert.equal(await sandbox.getByText('Trade incomplete', { exact: true }).count(), 0);
            await sandbox.getByText('Resolve the errors to see the result.').waitFor();
            assert.ok(await price.evaluate(el => el === document.activeElement), 'Price error appears while the input is focused');
            assert.equal(await price.getAttribute('aria-invalid'), 'true');
            assert.equal(await price.getAttribute('aria-describedby'), await priceError.getAttribute('id'));
            assert.equal(await sandbox.getByTestId('portfolio-what-if-summary').count(), 0);
            await price.fill('110');
            await sandbox.getByText(/Buy effect: quantity 10 → 15/).waitFor();
            await sandbox.getByText(/1 unmatched · 1 missing value/).waitFor();
            const preview = sandbox.getByRole('region', { name: 'Private QA account · USD preview' });
            await preview.getByText(/Some weights are unavailable/).waitFor();
            await preview.getByText('No declared factors for these positions.').waitFor();
            assert.doesNotMatch(await preview.innerText(), /Clears limit|Crosses limit/);
            assert.equal(await stress.innerText(), stressBefore, 'hypothetical basket changed accepted-holdings stress');
            assert.equal(await page.evaluate(() => localStorage.getItem('signal-portfolio-holdings-v1')), JSON.stringify(holdings));
            await page.reload({ waitUntil: 'domcontentloaded' });
            await sandbox.getByTestId('portfolio-what-if-empty').waitFor();
            await stress.getByText('1 of 2 holdings priced').waitFor();
            assert.equal(await stress.innerText(), stressBefore, 'stress illustration changed on reload');
            await sandbox.getByRole('button', { name: 'Add test trade' }).click();
            await sandbox.getByRole('button', { name: 'Reset' }).click();
            await sandbox.getByTestId('portfolio-what-if-empty').waitFor();
            assert.ok(await sandbox.getByRole('button', { name: 'Add test trade' }).evaluate(el => el === document.activeElement));
            await sandbox.getByText('Name this scenario for export').click();
            for (const name of ['Trial A', 'Trial B']) {
                await sandbox.getByLabel('Scenario label (optional, export only)').fill(name);
                await sandbox.getByRole('button', { name: 'Reset' }).press('Enter');
                await page.waitForFunction(() => document.activeElement?.textContent === 'Add test trade');
            }
            await page.goto(`${base}/v9?view=portfolio&tab=manage`, { waitUntil: 'domcontentloaded' });
            await page.getByRole('navigation', { name: 'Portfolio planning views' }).waitFor();
            if (owner) await page.getByRole('region', { name: /portfolio exposure and risk cockpit/i }).waitFor();
            else await page.getByRole('region', { name: /import holdings/i }).waitFor();
            assert.equal(await page.getByTestId('portfolio-what-if').count(), 0);
            const nav = page.getByRole('navigation', { name: 'Portfolio planning views' });
            for (const [label, testId] of [['Dividends & cash', 'dividend-cashflow-calendar'], ['FX impact', 'currency-performance'], ['Policy checks', 'investment-policy-guardrails']]) {
                await nav.getByRole('link', { name: label }).click();
                const region = page.getByTestId(testId); await region.waitFor();
                assert.equal(await nav.getByRole('link', { name: label }).getAttribute('aria-current'), 'page');
                if (testId === 'dividend-cashflow-calendar') {
                    await region.getByLabel('Dividend cash-flow account').selectOption('Private QA account');
                    await region.getByText(/1 declared event in view/i).waitFor();
                    await region.getByRole('button', { name: 'Confirm / edit' }).click();
                    await region.getByRole('button', { name: 'Save local event' }).click();
                    await region.getByText(/Illustrative gross:/).waitFor();
                    await region.getByText(/10 shares × USD 0.91 = USD 9.1/).waitFor();
                    await region.getByRole('button', { name: 'Add cash flow' }).click();
                    await region.getByLabel('Movement').selectOption('contribution');
                    await region.getByLabel('Amount').fill('1000');
                    await region.getByRole('button', { name: 'Save local event' }).click();
                    await region.getByText(/Planning event saved at local revision 2/).waitFor();
                    await region.locator('[data-dividend-cashflow-event]').filter({ hasText: 'Contribution' }).waitFor();
                }
                if (testId === 'currency-performance') {
                    await region.getByLabel('Entry USD/MYR').fill('4');
                    await region.getByLabel('Current USD/MYR').fill('5');
                    await region.getByRole('button', { name: 'Save assumptions' }).click();
                    await region.getByText('Currency assumptions saved in this browser.').waitFor();
                    if (owner) {
                        await region.getByText('Price return', { exact: true }).waitFor();
                        await region.getByText('+20.00%').waitFor();
                        await region.getByText('+25.00%').waitFor();
                        await region.getByText('+50.00%').waitFor();
                    } else await region.getByText(/currency is unknown/).waitFor();
                }
                if (testId === 'investment-policy-guardrails') {
                    await region.getByLabel('Maximum review age').fill('42');
                    await region.getByRole('button', { name: 'Save policy' }).click();
                    await region.getByText('Policy saved in this browser.').waitFor();
                    await region.getByText(/review prompts only/).waitFor();
                    if (owner) {
                        await region.getByText(/single-name limit/).waitFor();
                        await region.getByText(/above the sector limit/).waitFor();
                        await region.getByText(/saved review is older/).waitFor();
                        if (width === 375) {
                            const textBounds = await region.getByText(/single-name limit/).boundingBox();
                            const actionBounds = await region.getByRole('button', { name: 'Open research' }).boundingBox();
                            assert.ok(textBounds && actionBounds && textBounds.width >= 200, 'policy assessment text is too narrow');
                            assert.ok(actionBounds.y >= textBounds.y + textBounds.height, 'policy actions overlap the assessment text');
                        }
                    } else await region.getByText(/dated personal review/).waitFor();
                }
                const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth);
                assert.ok(overflow <= 1, `${label} overflows ${overflow}px`);
                await page.screenshot({ path: `.tmp/v9-portfolio-qa/${role}-${width}-${testId}.png`, fullPage: true });
            }
            await page.getByRole('navigation', { name: 'Portfolio views' }).getByRole('link', { name: 'What-if' }).click();
            await sandbox.getByTestId('portfolio-what-if-empty').waitFor();
            const network = JSON.stringify(requests);
            assert.ok(!network.includes('UNMATCHED') && !network.includes('Private QA account') && !network.includes('private-qa-note'), 'private or unmatched data sent over network');
            assert.ok(!requests.some(r => r.path === '/api/research/watchlist' && r.method !== 'GET'), 'research mutation occurred');
            assert.deepEqual(errors, []);
            await page.screenshot({ path: `.tmp/v9-portfolio-qa/${role}-${width}.png`, fullPage: true });
        });
        await context.close();
    }
    const mismatch = await setup(true, 1280, 'MYR', false, { records: [factorRecords[0]] });
    await check('mismatched quote currency remains unpriced', async () => {
        const quoteResponse = mismatch.page.waitForResponse(response => response.url().includes('/api/research/quotes') && response.status() === 200);
        await mismatch.page.goto(`${base}/v9?view=portfolio&tab=what-if`, { waitUntil: 'domcontentloaded' });
        await quoteResponse;
        await mismatch.page.getByTestId('v9-portfolio-stress').getByText('0 of 2 holdings priced').waitFor();
        const usd = mismatch.page.getByRole('region', { name: 'USD factor scenario' });
        await usd.getByText('Share unavailable').waitFor();
        assert.equal(await usd.locator('dt').filter({ hasText: /^Illustrated loss$/ }).locator('+ dd').innerText(), 'Unavailable');
        assert.ok(!JSON.stringify(mismatch.requests).includes('UNMATCHED'));
        assert.deepEqual(mismatch.errors, []);
    });
    await mismatch.context.close();
    const zero = await setup(true, 375, 'USD', false, { records: [factorRecords[0]], quotes: {
        'US:MSFT': fixtureQuote('MSFT', 'US', 'USD', 0),
    } });
    await check('priced holdings worth zero have an amount and no percentage', async () => {
        await zero.page.goto(`${base}/v9?view=portfolio&tab=what-if`, { waitUntil: 'domcontentloaded' });
        const region = zero.page.getByRole('region', { name: 'USD factor scenario' });
        await region.getByText('1 of 2 positions priced · cash excluded').waitFor();
        await zero.page.getByLabel('Declared factor').selectOption('consumer-demand');
        for (const label of ['Included value', 'Illustrated loss']) {
            const amount = region.locator('dt').filter({ hasText: label }).locator('+ dd');
            assert.equal(await amount.innerText(), '$0.00\nShare unavailable');
        }
        assert.deepEqual(zero.errors, []);
    });
    await zero.context.close();
    const unavailable = await setup(true, 1280, 'USD', true);
    await check('planning write failures are visible', async () => {
        await unavailable.page.goto(`${base}/v9?view=portfolio&tab=manage&planning=fx`, { waitUntil: 'domcontentloaded' });
        const fx = unavailable.page.getByTestId('currency-performance');
        await fx.getByRole('button', { name: 'Save assumptions' }).click();
        await fx.getByText('Unable to save currency assumptions in this browser.').waitFor();
        await unavailable.page.getByRole('link', { name: 'Policy checks' }).click();
        const policy = unavailable.page.getByTestId('investment-policy-guardrails');
        await policy.getByRole('button', { name: 'Save policy' }).click();
        await policy.getByText('Unable to save policy limits in this browser.').waitFor();
        assert.deepEqual(unavailable.errors, []);
    });
    await unavailable.context.close();
}
