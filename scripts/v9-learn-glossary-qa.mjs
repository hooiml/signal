import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';

// Controlled local fixture. The caller owns the server and its lifecycle.
const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const output = '.tmp/v9-learn-glossary';
await mkdir(output, { recursive: true });
const report = { checks: [], failures: [], errors: [] };
const fixture = marketRequestFixture();
const signals = {};
for (const market of ['US', 'MY']) signals[market] = await (await fixture.route.GET(fixture.request(`market=${market}&mode=standard&enableSocial=false`))).json();
const ids = { US: ['credit', 'breadth', 'safe_haven'], MY: ['klci_trend', 'myr_fx', 'global_credit'] };
const terms = { credit: 'internal-credit', breadth: 'internal-breadth', safe_haven: 'internal-safe-haven', klci_trend: 'internal-klci-trend', myr_fx: 'internal-myr-fx', global_credit: 'internal-global-credit' };
const points = Array.from({ length: 100 }, (_, i) => ({ time: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 10000, ma50: 100 + i, ma200: 90 + i, ema20: 100 + i, ema50: 99 + i, sma200: 90 + i, averageVolume20: 10000, rsi14: 55, macd: 1, macdSignal: .8, macdHistogram: .2, atr14: 2, atrPercent14: 1, anchoredVwap: 100 + i, adx14: 25, plusDi14: 27, minusDi14: 18, supertrend: 99 + i, supertrendDirection: 1 }));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
async function scenario(name, run) {
    try { await run(); report.checks.push(name); console.log(`PASS ${name}`); }
    catch (error) { report.failures.push({ name, error: error.stack }); console.error(`FAIL ${name}: ${error.message}`); }
}
async function setup(width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    context.on('page', page => {
        page.setDefaultTimeout(12000);
        page.on('pageerror', error => report.errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
        page.on('requestfailed', request => { if (!request.failure()?.errorText.includes('ERR_ABORTED')) report.errors.push(`${request.url()}: ${request.failure()?.errorText}`); });
    });
    const page = await context.newPage();
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const market = url.searchParams.get('market') === 'MY' ? 'MY' : 'US';
        if (url.pathname === '/api/signals/v2') return route.fulfill({ json: signals[market] });
        if (url.pathname === '/api/signals/internals') return route.fulfill({ json: {
            success: true,
            data: {
                market, available: true, updatedAt: '2026-09-12T00:00:00Z',
                items: ids[market].map(id => ({
                    id, name: id, subtitle: 'Fixture', latestLabel: '1', baselineLabel: '1',
                    tone: 'neutral', description: 'Fixture',
                    points: Array.from({ length: 12 }, (_, i) => ({
                        date: `2026-09-${String(i + 1).padStart(2, '0')}`, value: 1 + i / 100, baseline: 1,
                    })),
                })),
            },
        } });
        if (url.pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: false, unlocked: false } } });
        if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: [], archivedSymbols: [] } });
        if (url.pathname.startsWith('/api/research/symbol/')) {
            const data = structuredClone(researchSnapshotFixture.data);
            data.symbol = decodeURIComponent(url.pathname.split('/').at(-1)); data.market = market;
            data.fundamentals.operatingMarginPercent = 31.2; data.fundamentals.revenueGrowthPercent = 7.4;
            return route.fulfill({ json: { success: true, data } });
        }
        if (url.pathname.startsWith('/api/research/chart/')) return route.fulfill({ json: { success: true, data: { symbol: decodeURIComponent(url.pathname.split('/').at(-1)), market, fetchedAt: '2026-09-12T00:00:00Z', chart: { interval: '1d', points } } } });
        if (url.pathname === '/api/signals/intraday') return route.fulfill({ json: { success: true, data: { market, mode: 'standard', enableSocial: false, day: '2026-09-12', entries: [], hasEarlierCaptures: false } } });
        if (url.pathname === '/api/signals/replay') return route.fulfill({ json: { success: true, data: { market, mode: 'standard', enableSocial: false, summaries: [] } } });
        if (url.pathname === '/api/signals/fear-greed') return route.fulfill({ json: { success: true, data: { available: false, history: [] } } });
        if (req.method() !== 'GET' && url.pathname !== '/api/research/calendar' && url.pathname !== '/api/research/quotes') report.failures.push({ name: 'unexpected write', error: `${req.method()} ${url.pathname}` });
        return route.fulfill({ json: { success: false, error: 'Not in local fixture' } });
    });
    return { context, page };
}
async function checkPopover(page, id) {
    const trigger = page.locator(`button[data-glossary="${id}"]:visible`).first();
    await trigger.waitFor(); await trigger.click();
    const panel = page.locator(`[data-glossary-panel="${id}"]:popover-open`);
    const link = panel.getByRole('link', { name: /Learn more/ });
    const href = new URL(await link.getAttribute('href'), base);
    assert.equal(href.pathname, '/v9'); assert.equal(href.searchParams.get('view'), 'learn');
    assert.equal(href.searchParams.get('term'), id);
    const [destination] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
    await destination.waitForLoadState('domcontentloaded');
    assert.equal(new URL(destination.url()).searchParams.get('term'), id);
    await destination.getByRole('heading', { name: await panel.locator('[id$="-title"]').innerText(), exact: true }).waitFor();
    const view = id.startsWith('internal-') ? 'market' : 'research';
    const back = destination.getByRole('link', { name: view === 'market' ? 'Open in Market Pulse' : 'Open in Stock Research' });
    await back.click(); await destination.waitForURL(url => (url.searchParams.get('view') || 'market') === view);
    if (view === 'market') {
        assert.equal(new URL(destination.url()).searchParams.get('tab'), 'context');
        await destination.getByRole('region', { name: 'Cross-Market Internals' }).waitFor();
    } else {
        assert.equal(new URL(destination.url()).searchParams.get('ticker'), 'MSFT');
        await destination.locator(`button[data-glossary="${id}"]:visible`).first().waitFor();
    }
    report.checks.push(`${id}: exact term and ${view} return`);
    await destination.close(); await page.keyboard.press('Escape');
}
for (const theme of ['light', 'dark']) for (const width of [1280, 768, 375]) {
    await scenario(`embedded index ${width} ${theme}`, async () => {
        const { context, page } = await setup(width, theme);
        try {
            await page.goto(`${base}/v9?view=learn`, { waitUntil: 'domcontentloaded' });
            const track = page.getByLabel('Learn track'); await track.waitFor();
            const selectBounds = await track.boundingBox(); assert.ok(selectBounds && selectBounds.x >= 0 && selectBounds.x + selectBounds.width <= width);
            const colours = await page.locator('#learn-content').evaluate(node => {
                const probe = document.createElement('i'); node.append(probe);
                const resolved = token => { probe.style.color = `var(${token})`; return getComputedStyle(probe).color; };
                const result = ['surface', 'border', 'accent'].map(name => [resolved(`--v7-${name}`), resolved(name === 'surface' ? '--surface' : name === 'border' ? '--line' : '--brand')]);
                probe.remove(); return result;
            });
            for (const [actual, expected] of colours) assert.equal(actual, expected, 'embedded token agrees with V9');
            await track.selectOption('market');
            await page.getByRole('heading', { name: 'Read market positioning in context.' }).waitFor();
            assert.equal(await page.getByLabel('Learn track').inputValue(), 'market');
            await page.getByRole('navigation', { name: 'Learn sections' }).getByRole('link', { name: 'Glossary' }).click();
            await page.waitForURL(url => url.searchParams.get('tab') === 'glossary');
            assert.equal(new URL(page.url()).searchParams.get('tab'), 'glossary');
            const search = page.getByRole('searchbox', { name: 'Search glossary' }).or(page.getByRole('textbox', { name: 'Search glossary' }));
            await search.waitFor(); await search.focus(); await page.keyboard.type('operating margin');
            const searchBounds = await search.boundingBox(); assert.ok(searchBounds && searchBounds.x >= 0 && searchBounds.x + searchBounds.width <= width);
            await page.getByRole('link', { name: 'Operating margin', exact: true }).waitFor();
            await search.fill('no-such-term-xyz');
            assert.equal(await page.getByRole('link', { name: 'Operating margin', exact: true }).count(), 0);
            assert.equal(await page.getByRole('status').innerText(), 'No matching terms.');
            await search.fill(''); await page.screenshot({ path: `${output}/index-${width}-${theme}.png`, fullPage: true });
            await page.getByRole('link', { name: 'Operating margin', exact: true }).click();
            await page.waitForURL(url => url.searchParams.get('term') === 'operating-margin');
            assert.equal(new URL(page.url()).searchParams.get('term'), 'operating-margin');
            await page.screenshot({ path: `${output}/detail-${width}-${theme}.png`, fullPage: true });
            await page.getByRole('link', { name: 'All terms' }).click();
            await page.getByRole('navigation', { name: 'Learn sections' }).getByRole('link', { name: 'Courses' }).click();
            await page.getByRole('heading', { name: 'Read market positioning in context.' }).waitFor();
            assert.equal(await page.getByLabel('Learn track').inputValue(), 'market');
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            await page.screenshot({ path: `${output}/embedded-${width}-${theme}.png`, fullPage: true });
        } finally { await context.close(); }
    });
}
await scenario('V9 exact popover links for US and MY', async () => {
    const { context, page } = await setup(1280, 'light');
    try {
        for (const market of ['US', 'MY']) {
            await page.goto(`${base}/v9?view=market&tab=context&market=${market}&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
            for (const id of ids[market]) await checkPopover(page, terms[id]);
        }
        await page.goto(`${base}/v9?view=research&market=US&ticker=MSFT`, { waitUntil: 'domcontentloaded' });
        for (const id of ['operating-margin', 'revenue-growth']) await checkPopover(page, id);
    } finally { await context.close(); }
});
await scenario('V9 Research lesson popovers preserve selected ticker', async () => {
    const { context, page } = await setup(1280, 'light');
    try {
        for (const [id, tab] of [['rsi', 'technicals'], ['pe', 'valuation'], ['fcf-yield', 'valuation']]) {
            await page.goto(`${base}/v9?view=research&market=US&ticker=MSFT&tab=${tab}`, { waitUntil: 'domcontentloaded' });
            const trigger = page.locator(`button[data-glossary="${id}"]:visible`).first();
            await trigger.waitFor(); await trigger.click();
            const link = page.locator(`[data-glossary-panel="${id}"]:popover-open`).getByRole('link', { name: /Learn more/ });
            const href = new URL(await link.getAttribute('href'), base);
            assert.equal(href.searchParams.get('concept'), id); assert.equal(href.searchParams.get('ticker'), 'MSFT');
            const [lesson] = await Promise.all([context.waitForEvent('page'), link.click()]);
            await lesson.waitForLoadState('domcontentloaded');
            const back = lesson.getByRole('link', { name: 'Open in Stock Research' });
            const target = new URL(await back.getAttribute('href'), base);
            assert.equal(target.searchParams.get('ticker'), 'MSFT');
            if (id === 'rsi') assert.equal(target.searchParams.get('tab'), 'technicals');
            await back.click(); await lesson.waitForURL(url => url.searchParams.get('view') === 'research');
            assert.equal(new URL(lesson.url()).searchParams.get('ticker'), 'MSFT');
            report.checks.push(`${id}: actual popover and MSFT return`); await lesson.close();
        }
    } finally { await context.close(); }
});
await scenario('concept links and V9 return destinations', async () => {
    const { context, page } = await setup(1280, 'light');
    try {
        for (const [concept, view] of [['rsi', 'research'], ['pe', 'research'], ['fcf-yield', 'research'], ['put-call', 'market'], ['naaim', 'market']]) {
            await page.goto(`${base}/v9?view=learn&concept=${concept}&ticker=MSFT&market=US`, { waitUntil: 'domcontentloaded' });
            const link = page.getByRole('link', { name: /Open in (Market Pulse|Stock Research)/ });
            await link.waitFor(); const href = new URL(await link.getAttribute('href'), base);
            assert.equal(href.searchParams.get('view') || 'market', view);
            if (view === 'research') assert.equal(href.searchParams.get('ticker'), 'MSFT');
            await link.click(); await page.waitForURL(url => (url.searchParams.get('view') || 'market') === view);
            if (view === 'research') assert.equal(new URL(page.url()).searchParams.get('ticker'), 'MSFT');
        }
    } finally { await context.close(); }
});
await scenario('factor exposure returns to Portfolio', async () => {
    const { context, page } = await setup(1280, 'light');
    try {
        await page.goto(`${base}/v9?view=learn&tab=glossary`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('link', { name: 'Factor exposure', exact: true }).click();
        await page.getByRole('heading', { name: 'Factor exposure', exact: true }).waitFor();
        await page.getByRole('link', { name: 'Open in Portfolio' }).click();
        await page.waitForURL(url => url.searchParams.get('view') === 'portfolio' && url.searchParams.get('tab') === 'factors');
        await page.getByText(/Factor exposure/i).filter({ visible: true }).first().waitFor();
    } finally { await context.close(); }
});
await scenario('embedded and standalone command palettes', async () => {
    const { context, page } = await setup(1280, 'light');
    try {
        await page.goto(`${base}/v9?view=learn`, { waitUntil: 'domcontentloaded' });
        await page.getByLabel('Quick jump (Ctrl+K)').click();
        const v9Link = page.getByRole('link', { name: /US Market Pulse/i });
        const embeddedHref = new URL(await v9Link.getAttribute('href'), base);
        assert.equal(embeddedHref.pathname, '/v9'); assert.equal(embeddedHref.searchParams.get('view') || 'market', 'market');
        await v9Link.click(); await page.waitForURL(url => url.pathname === '/v9' && (url.searchParams.get('view') || 'market') === 'market');
        await page.goto(`${base}/v9?view=learn`, { waitUntil: 'domcontentloaded' });
        await page.getByLabel('Quick jump (Ctrl+K)').click();
        await page.getByRole('link', { name: /Stock Research · Watchlist/i }).click();
        await page.waitForURL(url => url.pathname === '/v9' && url.searchParams.get('view') === 'research');
        await page.goto(`${base}/v9?view=learn`, { waitUntil: 'domcontentloaded' });
        await page.getByLabel('Quick jump (Ctrl+K)').click();
        await page.getByRole('textbox', { name: 'Quick jump to market, research or ticker' }).fill('Glossary');
        await page.getByRole('link', { name: /Glossary.*Search Market/ }).click();
        await page.getByRole('heading', { name: 'Glossary', exact: true }).waitFor();
        assert.equal(new URL(page.url()).searchParams.get('tab'), 'glossary');
        await page.goto(`${base}/learn`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Open command palette' }).click();
        const palette = page.getByRole('dialog', { name: 'Signal command palette' });
        await palette.getByRole('option', { name: 'Go to Market' }).click();
        await page.waitForURL('**/main-v8**');
        await page.goto(`${base}/learn`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Open command palette' }).click();
        await palette.getByRole('option', { name: 'Go to Research' }).click();
        await page.waitForURL('**/research-v8**');
    } finally { await context.close(); }
});
for (const theme of ['light', 'dark']) await scenario(`standalone Learn ${theme}`, async () => {
    const { context, page } = await setup(1280, theme);
    try {
        await page.goto(`${base}/learn?concept=put-call`, { waitUntil: 'domcontentloaded' });
        await page.getByTestId('learn-shell').waitFor();
        assert.equal(await page.getByRole('navigation', { name: 'Learn sections' }).count(), 0);
        const colours = await page.getByTestId('learn-shell').evaluate(node => {
            const probe = document.createElement('i'); node.append(probe);
            const resolved = token => { probe.style.color = `var(${token})`; return getComputedStyle(probe).color; };
            const pairs = [['--v7-surface', '--surface'], ['--v7-border', '--line'], ['--v7-accent', '--brand']].map(([a, b]) => [resolved(a), resolved(b)]);
            probe.remove(); return pairs;
        });
        for (const [actual, expected] of colours) assert.equal(actual, expected, 'standalone V8 tokens agree');
        await page.screenshot({ path: `${output}/standalone-1280-${theme}.png`, fullPage: true });
    } finally { await context.close(); }
});
await browser.close();
await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
if (report.failures.length || report.errors.length) { console.error(JSON.stringify(report, null, 2)); process.exitCode = 1; }
