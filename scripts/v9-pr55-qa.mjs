import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { researchReadFixture, researchSnapshotFixture } from './harness/research-read-fixture.mjs';

// This suite uses synthetic data and intercepts every API request. It must never
// point at an external server or a real owner's workspace.
const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3291';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const research = researchReadFixture();
const [template] = research.parseWatchlist(await (await research.route.GET()).json());
const market = marketRequestFixture();
const guestKey = 'signal.guest-research.v1';
const guestId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const guest = { version: 1, guestId, records: [
    { symbol: 'AAPL', market: 'US', companyName: 'Guest Apple', notes: 'PRIVATE_GUEST_APPLE_NOTE' },
    { symbol: 'AAPL', market: 'MY', companyName: 'Guest MY Apple', notes: 'PRIVATE_GUEST_MY_NOTE' },
    { symbol: 'MSFT', market: 'US', companyName: 'Guest Microsoft', notes: 'PRIVATE_GUEST_MSFT_NOTE' },
] };
const draftId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const draftKey = `${guestKey}.draft.${guestId}.${draftId}`;
const seed = {
    [guestKey]: JSON.stringify(guest),
    [draftKey]: JSON.stringify({ version: 1, guestId, id: draftId, symbol: 'AAPL', market: 'US', text: 'PRIVATE_UNIMPORTED_DRAFT', expectedNote: 'PRIVATE_GUEST_APPLE_NOTE', updatedAt: '2026-01-02T00:00:00.000Z' }),
    'signal-portfolio-holdings-v1': JSON.stringify({ version: 1, updatedAt: '2026-07-26T10:00:00.000Z', holdings: [
        { accountLabel: 'Main', symbol: 'MSFT', market: 'US', quantity: 10, averageCost: 420, currency: 'USD', importedAt: '2026-07-26T10:00:00.000Z', provenanceLabel: 'QA' },
        { accountLabel: 'MY', symbol: '1155', market: 'MY', quantity: 100, averageCost: 2, currency: 'MYR', importedAt: '2026-07-26T10:00:00.000Z', provenanceLabel: 'QA' },
    ], cashBalances: [] }),
    'signal-picker-presets-v1': JSON.stringify([{ id: 'fixture', name: 'Fixture', savedAt: '2026-07-26T10:00:00.000Z', config: { horizon: '1D', riskProfile: 'balanced', minimumScore: 70, pickCount: 3, maximumPerSector: 2, excludeSavedSymbols: false } }]),
    'signal-picker-runs-v1': JSON.stringify([{ id: 'fixture', createdAt: '2026-07-26T10:00:00.000Z', discoveryGeneratedAt: '2026-07-26T10:00:00.000Z', config: { horizon: '1D', riskProfile: 'balanced', minimumScore: 70, pickCount: 3, maximumPerSector: 2, excludeSavedSymbols: false }, strategy: null, benchmark: { entryPrice: null, outcome: null }, picks: [{ symbol: 'AAPL', name: 'Fixture', price: 100, discoveryScore: 75, risk: 'low', category: 'quality compounder', sector: 'Technology', policyAdjustment: 0, outcome: null }] }]),
    'signal.v9.recent-tickers.v1': JSON.stringify([{ symbol: 'AAPL', market: 'US', visitedAt: '2026-07-26T10:00:00.000Z' }]),
    'signal-dashboard-config': JSON.stringify({ market: 'MY', mode: 'contrarian', enableSocial: false }),
    'signal-unrelated-fixture': 'unchanged',
};

async function setup(browser, width = 1280) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
    await context.addInitScript(values => { if (!localStorage.getItem('pr55-fixture-seeded')) { for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value); localStorage.setItem('pr55-fixture-seeded', '1'); } }, seed);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const owner = [{ ...structuredClone(template), symbol: 'AAPL', market: 'US', companyName: 'Owner Apple', notes: 'PRIVATE_OWNER_NOTE', revision: 7 }];
    const requests = [], outbound = [], errors = [];
    let unlocked = true, failNext = false;
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource:')) errors.push(msg.text()); });
    page.on('requestfailed', request => { if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(`${request.url()} ${request.failure()?.errorText}`); });
    page.on('request', request => outbound.push({ url: request.url(), method: request.method(), body: request.postData() }));
    await context.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url()), path = url.pathname;
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!path.startsWith('/api/')) return route.continue();
        const body = request.postDataJSON();
        requests.push({ path, method: request.method(), body });
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (path === '/api/owner/session') return ok({ configured: true, unlocked });
        if (path === '/api/signals/v2') return route.fulfill({ json: await (await market.route.GET(market.request(url.search.slice(1)))).json() });
        if (path === '/api/research/watchlist' && request.method() === 'GET') return unlocked ? ok(owner) : route.fulfill({ status: 401, json: { success: false, code: 'OWNER_LOCKED', error: 'Owner access lost' } });
        if (path.startsWith('/api/research/watchlist') && request.method() !== 'GET') {
            if (!unlocked) return route.fulfill({ status: 401, json: { success: false, code: 'OWNER_LOCKED', error: 'Owner access lost' } });
            if (failNext) { failNext = false; return route.fulfill({ status: 500, json: { success: false, error: 'Fixture failure' } }); }
            const symbol = body.symbol ?? decodeURIComponent(path.split('/').at(-1));
            const current = owner.find(record => record.symbol === symbol && record.market === body.market);
            if (request.method() === 'POST') {
                if (current) return route.fulfill({ status: 409, json: { success: false, error: 'Already exists' } });
                const created = { ...structuredClone(template), ...body, revision: 1 };
                owner.push(created); return ok(created);
            }
            if (!current || current.revision !== body.revision) return route.fulfill({ status: 409, json: { success: false, error: 'Fixture stale revision' } });
            Object.assign(current, { notes: body.notes, revision: current.revision + 1 }); return ok(current);
        }
        if (path === '/api/analytics/events') return ok({});
        return route.fulfill({ status: 503, json: { success: false, error: 'Optional fixture unavailable' } });
    });
    return { context, page, owner, requests, outbound, errors, setUnlocked: value => { unlocked = value; }, failNext: () => { failNext = true; } };
}

async function openSettings(page) {
    await page.goto(`${base}/v9?view=market`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
    await dialog.waitFor();
    return dialog;
}

async function snapshot(page) {
    return page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map(key => [key, localStorage.getItem(key)])));
}

async function importScenario(browser, width) {
    const fixture = await setup(browser, width);
    const { page, context, owner, requests, outbound, errors } = fixture;
    try {
        const dialog = await openSettings(page);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No page overflow');
        assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'Settings fits viewport');
        const preview = dialog.getByRole('button', { name: 'Preview guest notes' });
        await preview.click();
        const us = dialog.getByRole('group', { name: 'US AAPL' });
        await us.getByText('PRIVATE_OWNER_NOTE').waitFor();
        await us.getByText('PRIVATE_GUEST_APPLE_NOTE').waitFor();
        await dialog.getByRole('group', { name: 'MY AAPL' }).waitFor();
        const before = await snapshot(page);
        const original = structuredClone(owner[0]);
        fixture.failNext();
        const add = dialog.getByRole('button', { name: 'Add missing listings' });
        await add.click();
        await page.getByText(/Add unconfirmed/i).first().waitFor();
        assert.ok(requests.some(r => r.method === 'POST' && r.path === '/api/research/watchlist'), 'Bulk import attempted');
        const added = page.waitForResponse(response => response.url().endsWith('/api/research/watchlist') && response.request().method() === 'POST' && response.ok());
        await add.click();
        await added;
        assert.deepEqual(owner[0], original, 'Add-only leaves existing owner record intact');
        assert.ok(owner.some(r => r.symbol === 'AAPL' && r.market === 'MY' && r.notes === 'PRIVATE_GUEST_MY_NOTE'));
        assert.ok(owner.some(r => r.symbol === 'MSFT' && r.market === 'US' && r.notes === 'PRIVATE_GUEST_MSFT_NOTE'));
        const posts = requests.filter(r => r.method === 'POST' && r.path === '/api/research/watchlist');
        assert.equal(posts.filter(r => r.body.symbol === 'MSFT').length, 1, 'Successful add is not retried');
        assert.equal(posts.filter(r => r.body.symbol === 'AAPL' && r.body.market === 'MY').length, 2, 'Failed add is retried');
        for (const post of posts) {
            assert.deepEqual(Object.keys(post.body).sort(), ['companyName', 'market', 'notes', 'saveOnly', 'symbol']);
            const source = guest.records.find(record => record.symbol === post.body.symbol && record.market === post.body.market);
            assert.ok(source && !(source.symbol === 'AAPL' && source.market === 'US'));
            assert.deepEqual(post.body, { ...source, saveOnly: true });
        }
        assert.equal((await snapshot(page))[guestKey], before[guestKey]);
        assert.equal((await snapshot(page))[draftKey], before[draftKey]);
        assert.equal(requests.filter(r => r.method === 'PATCH').length, 0, 'No owner update without confirmation');

        await us.getByRole('button', { name: 'Update owner note' }).click();
        assert.equal(requests.filter(r => r.method === 'PATCH').length, 0);
        await us.getByRole('button', { name: 'Cancel', exact: true }).click();
        assert.equal(requests.filter(r => r.method === 'PATCH').length, 0, 'Canceled update sends no PATCH');
        await us.getByRole('button', { name: 'Update owner note' }).click();
        owner[0].revision = 8; owner[0].notes = 'PRIVATE_CONCURRENT_NOTE';
        await us.getByRole('button', { name: 'Confirm note update' }).click();
        await page.getByText(/conflict|changed|newer|stale/i).first().waitFor();
        const stale = requests.filter(r => r.method === 'PATCH').at(-1);
        assert.deepEqual(stale.body, { mode: 'notes', market: 'US', revision: 7, updatedAt: original.updatedAt, notes: 'PRIVATE_GUEST_APPLE_NOTE' });
        assert.equal(owner[0].notes, 'PRIVATE_CONCURRENT_NOTE');
        await preview.click();
        await us.getByText('PRIVATE_CONCURRENT_NOTE').waitFor();
        await us.getByRole('button', { name: 'Update owner note' }).click();
        const saved = page.waitForResponse(response => response.url().endsWith('/api/research/watchlist/AAPL') && response.request().method() === 'PATCH' && response.ok());
        await us.getByRole('button', { name: 'Confirm note update' }).click();
        await saved;
        assert.equal(requests.filter(r => r.method === 'PATCH').at(-1).body.revision, 8);
        assert.deepEqual(owner[0], { ...original, revision: 9, notes: 'PRIVATE_GUEST_APPLE_NOTE' });
        assert.equal((await snapshot(page))[guestKey], before[guestKey]);
        assert.equal((await snapshot(page))[draftKey], before[draftKey]);
        const analytics = JSON.stringify({ requests: outbound.filter(r => /analytics|tracking|telemetry/i.test(r.url) || new URL(r.url).origin !== new URL(base).origin), storage: Object.fromEntries(Object.entries(await snapshot(page)).filter(([key]) => /analytics|tracking|telemetry/i.test(key))) });
        for (const secret of ['PRIVATE_GUEST_APPLE_NOTE', 'PRIVATE_GUEST_MY_NOTE', 'PRIVATE_GUEST_MSFT_NOTE', 'PRIVATE_OWNER_NOTE', 'PRIVATE_UNIMPORTED_DRAFT', 'PRIVATE_CONCURRENT_NOTE', 'MSFT', '1155', '420', 'quantity']) assert.ok(!analytics.includes(secret), `Private fixture ${secret} absent from analytics`);
        assert.ok(!requests.some(r => /discovery.*history/i.test(r.path) && r.method !== 'GET'));
        assert.deepEqual(errors, []);
        console.log(`PASS import and conflict, partial failure, retry, privacy ${width}px`);
    } finally { await context.close(); }
}

async function peerGuestClear(browser) {
    const { context, page, requests } = await setup(browser);
    try {
        const dialog = await openSettings(page);
        await dialog.getByRole('button', { name: 'Preview guest notes' }).click();
        const group = dialog.getByRole('group', { name: 'US AAPL' });
        await group.getByText('PRIVATE_OWNER_NOTE').waitFor();
        const peer = await context.newPage();
        const peerDialog = await openSettings(peer);
        peer.once('dialog', prompt => prompt.accept());
        await peerDialog.getByTestId('device-storage-guest-research').getByRole('button', { name: 'Clear guest research' }).click();
        await peerDialog.getByText(/cleared from this browser/i).waitFor();
        await group.waitFor({ state: 'detached' });
        for (const { method, path, body } of requests) {
            if (method === 'GET') continue;
            assert.equal(method, 'POST');
            assert.ok(['/api/research/quotes', '/api/research/calendar'].includes(path), 'Unexpected request during guest clear: ' + path);
            if (path === '/api/research/quotes') assert.deepEqual(body, body.map(({ symbol, market }) => ({ symbol, market })));
            else assert.deepEqual(body, []);
        }
        console.log('PASS peer-tab guest clear invalidates private preview');
    } finally { await context.close(); }
}

async function holdingsClear(browser, peerClear) {
    const { context, page } = await setup(browser);
    try {
        await page.goto(`${base}/v9?view=portfolio&tab=manage`, { waitUntil: 'domcontentloaded' });
        const region = page.getByRole('region', { name: 'Read-only holdings snapshot' });
        await region.waitFor();
        await region.getByLabel('Canonical CSV').setInputFiles({ name: 'fresh.csv', mimeType: 'text/csv', buffer: Buffer.from('account_label,row_type,symbol,market,quantity,average_cost,currency,cash_balance\nFresh,holding,NVDA,US,2,100,USD,') });
        await region.getByText(/keep 2 unrelated holdings and 0 unrelated cash balances/i).waitFor();
        const confirmation = region.getByLabel(/I reviewed the complete preview/);
        await confirmation.check();
        let clearPage = page;
        if (peerClear) { clearPage = await context.newPage(); await clearPage.goto(`${base}/v9?view=market`, { waitUntil: 'domcontentloaded' }); }
        await clearPage.getByRole('button', { name: 'Settings', exact: true }).click();
        const dialog = clearPage.getByRole('dialog', { name: 'Settings', exact: true });
        clearPage.once('dialog', prompt => prompt.accept());
        await dialog.getByTestId('device-storage-holdings').getByRole('button', { name: 'Clear holdings snapshots' }).click();
        await dialog.getByText(/cleared from this browser/i).waitFor();
        if (!peerClear) await dialog.getByRole('button', { name: 'Close settings' }).click();
        await region.getByText(/Saved holdings changed\. Review the updated preview and confirm again\./).waitFor();
        await region.getByText(/keep 0 unrelated holdings and 0 unrelated cash balances/i).waitFor();
        assert.equal(await confirmation.isChecked(), false, 'Storage change requires new confirmation');
        assert.equal(await region.getByLabel('Canonical CSV').evaluate(node => node.files?.[0]?.name), 'fresh.csv', 'CSV remains selected');
        assert.equal(await region.getByRole('button', { name: 'Save accepted snapshot' }).isDisabled(), true);
        await confirmation.check();
        await region.getByRole('button', { name: 'Save accepted snapshot' }).click();
        await region.getByText(/Saved 1 holding row and 0 cash balances locally/).waitFor();
        const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('signal-portfolio-holdings-v1')));
        assert.deepEqual(stored.holdings.map(row => row.symbol), ['NVDA']);
        assert.deepEqual(stored.cashBalances, []);
        console.log(`PASS mounted holdings preview after ${peerClear ? 'peer-tab' : 'same-tab'} clear`);
    } finally { await context.close(); }
}

async function defaultsReset(browser) {
    const { context, page } = await setup(browser);
    try {
        const dialog = await openSettings(page);
        const market = dialog.getByLabel('Default market', { exact: true });
        const mode = dialog.getByLabel('Default mode', { exact: true });
        assert.equal(await market.inputValue(), 'MY');
        assert.equal(await mode.inputValue(), 'contrarian');
        await page.getByRole('heading', { name: 'Malaysia · Bursa', exact: true }).waitFor();
        page.once('dialog', prompt => prompt.accept());
        await dialog.getByTestId('device-storage-signal-defaults').getByRole('button', { name: 'Clear signal defaults' }).click();
        await dialog.getByText(/cleared from this browser/i).waitFor();
        assert.equal(await market.inputValue(), 'US');
        assert.equal(await mode.inputValue(), 'standard');
        await dialog.getByRole('button', { name: 'Close settings' }).click();
        await page.getByRole('heading', { name: 'Malaysia · Bursa', exact: true }).waitFor();
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { name: 'United States', exact: true }).waitFor();
        assert.equal(await page.evaluate(() => localStorage.getItem('signal-dashboard-config')), null);
        console.log('PASS default reset applies on reload without changing current market');
    } finally { await context.close(); }
}

async function peerRecentClear(browser) {
    const { context, page } = await setup(browser);
    try {
        await page.goto(`${base}/v9?view=market`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Quick jump (Ctrl+K)' }).click();
        const palette = page.getByRole('dialog', { name: 'Quick jump to market, research or ticker' });
        const recent = palette.getByText('Recent US research');
        await recent.waitFor();
        const peer = await context.newPage();
        const dialog = await openSettings(peer);
        peer.once('dialog', prompt => prompt.accept());
        await dialog.getByTestId('device-storage-recent-tickers').getByRole('button', { name: 'Clear recent tickers' }).click();
        await dialog.getByText(/cleared from this browser/i).waitFor();
        await recent.waitFor({ state: 'detached' });
        assert.equal(await palette.isVisible(), true, 'Palette remains open during peer clear');
        console.log('PASS peer-tab recent clear updates open command palette');
    } finally { await context.close(); }
}

async function pendingPickerClear(browser) {
    const { context, page } = await setup(browser);
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    let pending;
    const requested = new Promise(resolve => { pending = resolve; });
    let finish;
    const settled = new Promise(resolve => { finish = resolve; });
    const discovery = { success: true, data: { generatedAt: '2026-12-06T00:00:00.000Z', universeSize: 0, scannedCount: 0, candidates: [], contenders: [], emergingCandidates: [], performance: [], historySnapshotCount: 0, warnings: [] } };
    await page.route('**/api/research/discovery*', route => route.fulfill({ json: discovery }));
    await page.route('**/api/research/quotes', async route => {
        pending();
        await gate;
        const items = route.request().postDataJSON().map(({ symbol, market }) => ({ success: true, data: {
            symbol, market, providerSymbol: symbol, fetchedAt: '2026-12-06T00:00:00.000Z',
            quote: { ...researchSnapshotFixture.data.quote, currency: 'USD', price: 200 },
        } }));
        await route.fulfill({ json: { success: true, data: { fetchedAt: '2026-12-06T00:00:00.000Z', items } } }).catch(() => {});
        finish();
    });
    try {
        await page.goto(`${base}/v9?view=discover&discover=picker`, { waitUntil: 'domcontentloaded' });
        await Promise.race([requested, new Promise((_, reject) => setTimeout(() => reject(new Error('Picker quote request did not start')), 10000))]);
        await page.getByRole('button', { name: 'Settings', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
        page.once('dialog', prompt => prompt.accept());
        await dialog.getByTestId('device-storage-picker-baskets').getByRole('button', { name: 'Clear Picker paper baskets' }).click();
        await dialog.getByText(/cleared from this browser/i).waitFor();
        release();
        await Promise.race([settled, new Promise((_, reject) => setTimeout(() => reject(new Error('Delayed Picker quote did not settle')), 10000))]);
        await page.getByRole('button', { name: 'Close settings' }).click();
        await page.getByRole('region', { name: 'Paper baskets' }).getByText('No paper basket yet.').waitFor();
        assert.equal(await page.evaluate(() => localStorage.getItem('signal-picker-runs-v1')), null);
        console.log('PASS pending Picker quote cannot restore cleared baskets');
    } finally { release(); await context.close(); }
}

async function accessLoss(browser) {
    const { context, page, requests, setUnlocked } = await setup(browser);
    try {
        const dialog = await openSettings(page);
        await dialog.getByRole('button', { name: 'Preview guest notes' }).click();
        await dialog.getByRole('group', { name: 'MY AAPL' }).waitFor();
        const before = await snapshot(page);
        setUnlocked(false);
        await dialog.getByRole('button', { name: 'Add missing listings' }).click();
        await dialog.getByRole('link', { name: /Open owner workspace/ }).waitFor();
        assert.equal(await dialog.getByRole('button', { name: 'Preview guest notes' }).count(), 0, 'Owner controls removed on access loss');
        assert.equal(await dialog.getByText('PRIVATE_OWNER_NOTE').count(), 0, 'Private preview removed on access loss');
        assert.deepEqual(requests.filter(r => r.method !== 'GET' && r.path.startsWith('/api/research/watchlist'))
            .map(({ method, path }) => [method, path]), [['POST', '/api/research/watchlist']], 'Denied import stops queue');
        assert.equal((await snapshot(page))[guestKey], before[guestKey]);
        assert.equal((await snapshot(page))[draftKey], before[draftKey]);
        console.log('PASS owner access loss stops queue and preserves guest data');
    } finally { await context.close(); }
}

const categories = [
    ['guest-research', 'Clear guest research', [guestKey, draftKey], '3 saved listings · 3 saved notes · 1 draft backup', '2026-01-02T00:00:00.000Z'],
    ['holdings', 'Clear holdings snapshots', ['signal-portfolio-holdings-v1'], '1 saved snapshot · 2 holdings · 0 cash balances', '2026-07-26T10:00:00.000Z'],
    ['picker-presets', 'Clear Picker presets', ['signal-picker-presets-v1'], '1 preset', '2026-07-26T10:00:00.000Z'],
    ['picker-baskets', 'Clear Picker paper baskets', ['signal-picker-runs-v1'], '1 paper basket', '2026-07-26T10:00:00.000Z'],
    ['recent-tickers', 'Clear recent tickers', ['signal.v9.recent-tickers.v1'], '1 recent ticker', '2026-07-26T10:00:00.000Z'],
    ['signal-defaults', 'Clear signal defaults', ['signal-dashboard-config'], '1 saved configuration'],
];
async function clearScenario(browser, [id, label, keys, count, timestamp]) {
    const { context, page, requests, outbound } = await setup(browser);
    try {
        const dialog = await openSettings(page);
        const row = dialog.getByTestId(`device-storage-${id}`);
        await row.getByText(count, { exact: true }).waitFor();
        if (timestamp) assert.equal(await row.locator('time').getAttribute('datetime'), timestamp);
        const button = row.getByRole('button', { name: label, exact: true });
        const before = await snapshot(page);
        const writesBefore = outbound.filter(r => !['GET', 'HEAD', 'OPTIONS'].includes(r.method)).length;
        page.once('dialog', prompt => prompt.dismiss());
        await button.click();
        assert.deepEqual(await snapshot(page), before, 'Cancel leaves all storage unchanged');
        page.once('dialog', prompt => prompt.accept());
        await button.click();
        await dialog.getByText(/cleared from this browser/i).waitFor();
        assert.equal(await button.count(), 0, `${id} hides its clear action once empty`);
        const after = await snapshot(page);
        for (const key of keys) assert.equal(after[key], undefined, `${id} removed ${key}`);
        for (const [key, value] of Object.entries(seed)) if (!keys.includes(key)) assert.equal(after[key], value, `${id} preserves ${key}`);
        assert.ok(!requests.some(r => /discover/i.test(r.path) && r.method !== 'GET'), 'No Discover history mutation');
        assert.equal(outbound.filter(r => !['GET', 'HEAD', 'OPTIONS'].includes(r.method)).length, writesBefore, 'Clear sends no outbound writes');
        console.log(`PASS isolated ${id} clear and cancel`);
    } finally { await context.close(); }
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) await importScenario(browser, width);
    await accessLoss(browser);
    await peerGuestClear(browser);
    await holdingsClear(browser, false);
    await holdingsClear(browser, true);
    await defaultsReset(browser);
    await peerRecentClear(browser);
    await pendingPickerClear(browser);
    for (const category of categories) await clearScenario(browser, category);
    await mkdir('.tmp/pr55', { recursive: true });
    await writeFile('.tmp/pr55/report.json', JSON.stringify({ result: 'passed', base, fixtureOnly: true, scenarios: ['import, conflict, retry, canceled update and privacy at 1280/768/375', 'owner access loss', 'peer guest clear', 'same-tab and peer-tab holdings clear', 'default reset and reload', 'open palette peer clear', 'pending Picker quote after clear', 'six isolated clears and cancels'] }, null, 2));
} finally { await browser.close(); }
