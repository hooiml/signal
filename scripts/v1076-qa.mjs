import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { scan, filters, reading } from './harness/v1076-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to a bare loopback HTTP production origin.');
const output = '.tmp/v1076';
await mkdir(output, { recursive: true });

async function run(browser, width, theme) {
    const phone = width === 375;
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme, hasTouch: phone,
        serviceWorkers: 'block', reducedMotion: 'reduce' });
    const label = width + '-' + theme;
    const platform = v9PlatformReadFixture(base);
    const errors = [], reads = [];
    const fetchedAt = scan.data.generatedAt;
    let scans = 0;
    try {
        page.setDefaultTimeout(12000);
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => {
            localStorage.setItem('signal-v8-theme-v1', value);
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: '11111111-1111-4111-8111-111111111111',
                records: [{ symbol: 'IBM', market: 'US', companyName: 'Fixture IBM', notes: '' }],
            }));
        }, theme);
        await page.clock.setFixedTime(new Date(fetchedAt));
        await page.route('**/*', route => {
            const request = route.request(), url = new URL(request.url());
            if (url.origin !== base) return route.abort();
            if (url.pathname === '/api/research/discovery') {
                scans++;
                return route.fulfill({ json: scan });
            }
            if (url.pathname === '/api/research/quotes') {
                const items = request.postDataJSON().map(({ symbol, market }) => ({ success: true, data: {
                    symbol, market, providerSymbol: symbol, fetchedAt, quote: reading(symbol).data.quote,
                } }));
                return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
            }
            if (url.pathname.startsWith('/api/research/symbol/')) {
                const symbol = url.pathname.split('/').at(-1);
                reads.push(symbol);
                return route.fulfill({ json: reading(symbol) });
            }
            if (url.pathname === '/api/research/search') {
                // Research classifies the guest's saved IBM when its peer suggestions open.
                // Discover must never issue a search or send a hidden listing for peer checks.
                const active = new URL(page.url()).searchParams;
                if (active.get('view') !== 'research' || active.get('tab') !== 'compare'
                    || url.searchParams.get('q') !== 'IBM'
                    || url.searchParams.get('market') !== 'US') errors.push(url.pathname + url.search + ' on ' + page.url());
                return route.fulfill({ json: { success: true, data: [] } });
            }
            if (url.pathname === '/api/research/watchlist') errors.push(url.pathname);
            return platform(route);
        });

        const min = theme === 'light' ? 86 : 85;
        const market = theme === 'light' ? 'US' : 'MY';
        const controls = { sector: 'Technology', lowRisk: '1', hideSaved: '1', screen: JSON.stringify(filters(min).rules) };
        const params = new URLSearchParams({ view: 'discover', discover: 'trending', market, ...controls });
        await page.goto(base + '/v10?' + params, { waitUntil: 'networkidle' });
        const card = page.locator('[data-idea="emerging"]');
        const question = card.locator('[data-idea-symbol="AAPL"]').first();
        const action = name => card.getByRole('button', { name: name + ' for AAPL', exact: true });
        const extend = action('Find a peer outside my filters');
        const activate = control => phone ? control.tap() : control.press('Enter');
        const ranks = () => page.locator('[data-scan-row]').evaluateAll(rows => rows.map(row => [row.dataset.scanRow, row.value]));
        const capture = async state => {
            await card.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.ok(await card.evaluate(el => {
                const box = el.getBoundingClientRect();
                const controls = [...el.querySelectorAll('button, a')].filter(node => node.getClientRects().length);
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && controls.every((control, index) => {
                        const rect = control.getBoundingClientRect();
                        return rect.height >= 44 && rect.left >= box.left - 1 && rect.right <= box.right + 1
                            && control.scrollWidth <= control.clientWidth + 1
                            && (!index || controls[index - 1].getBoundingClientRect().bottom <= rect.top + 1);
                    });
            }), label + ' ' + state + ' controls');
            await card.screenshot({ path: output + '/' + label + '-' + state + '.png' });
        };
        await question.waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        const start = page.url(), initial = await ranks();
        assert.deepEqual(initial, min === 86 ? [['AAPL', 1]] : [['AAPL', 1], ['MSFT', 2]]);
        assert.deepEqual(reads, []);
        if (min === 85) {
            assert.equal(await extend.count(), 0);
            await activate(action('Find an industry peer'));
            await extend.waitFor();
            assert.deepEqual(reads.splice(0), ['AAPL', 'MSFT']);
        } else {
            await card.getByText('No peer to check in these results.').waitFor();
        }
        await capture('offer');
        assert.deepEqual(reads, []);
        await activate(extend);
        const more = action('Check more outside my filters');
        await more.waitFor();
        assert.equal(await card.locator('a[href*="comparePeer"]').count(), 0);
        assert.deepEqual(reads.splice(0), ['AAPL', 'AMD', 'INTC', 'ORCL']);
        await activate(more);
        const compare = card.getByRole('link', { name: 'Compare AAPL with NVDA' });
        await compare.waitFor();
        assert.deepEqual(reads, ['AAPL', 'NVDA']);
        const text = await card.innerText();
        assert.match(text, /Same industry · Test equipment · 2024-07-01 to 2025-06-30 · SEC EDGAR/);
        assert.ok(text.includes('Score 73 · ' + min + ' minimum'));
        assert.match(text, /Risk · moderate · requires low/);
        assert.match(text, /Couldn’t verify · 3M ≥ 5%/);
        assert.doesNotMatch(text, /3M change 0%|IBM/);
        await capture('match');
        assert.equal(scans, 1);
        assert.equal(page.url(), start);
        assert.deepEqual(await ranks(), initial);
        await activate(compare);
        const summary = page.getByRole('region', { name: 'Annual trade-offs' });
        await summary.getByText(/Test equipment · 2024-07-01/).waitFor();
        const checkQuery = values => {
            const query = new URL(page.url()).searchParams;
            for (const [key, value] of Object.entries({ ...controls, scanRow: 'AAPL', ...values }))
                assert.equal(query.get(key), value, key);
        };
        checkQuery({ view: 'research', tab: 'compare', market: 'US', ticker: 'AAPL', compareFirst: 'US:AAPL',
            comparePeer: 'US:NVDA', fromScan: 'trending', scanMarket: market });
        await activate(page.getByRole('link', { name: 'Return to filtered scan' }));
        await page.waitForFunction(() => document.activeElement?.getAttribute('data-idea-symbol') === 'AAPL');
        checkQuery({ view: 'discover', discover: 'trending', market });
        assert.deepEqual(await ranks(), initial);
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.76 guest peer expansion, batch limits, filter evidence, comparison and return passed.');
} finally {
    await browser.close();
}
