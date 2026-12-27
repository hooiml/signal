import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { scan, filters, reading } from './harness/v1076-fixture.mjs';
import { journeyReading } from './qa/v1090-journey-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base);
const out = '.tmp/v1090-journey';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 1280, 768]) for (const overlap of [true, false]) {
        const phone = width === 375;
        const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: phone,
            reducedMotion: 'reduce', serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [], requests = [];
        const fixture = v9PlatformReadFixture(base);
        const fetchedAt = scan.data.generatedAt;
        await page.clock.setFixedTime(new Date(fetchedAt));
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', msg => {
            if (msg.type() === 'warning' && msg.text() === 'Service Worker registration blocked by Playwright') return;
            if (['error', 'warning'].includes(msg.type())) errors.push(msg.text());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('requestfailed', req => { if (req.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(req.url()); });
        await page.addInitScript(() => {
            localStorage.setItem('signal-v9-daily-brief-day', '2026-11-26');
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: '11111111-1111-4111-8111-111111111111',
                records: [{ symbol: 'IBM', market: 'US', companyName: 'Fixture IBM', notes: '' }],
            }));
        });
        await page.route('**/*', route => {
            const request = route.request(), url = new URL(request.url());
            if (url.origin !== base) {
                errors.push(url.origin);
                return route.abort();
            }
            if (url.pathname.startsWith('/api/')) requests.push(url.pathname);
            if (url.pathname === '/api/research/discovery') return route.fulfill({ json: scan });
            if (url.pathname === '/api/research/quotes') {
                const items = request.postDataJSON().map(({ symbol, market }) => ({ success: true, data: {
                    symbol, market, providerSymbol: symbol, fetchedAt, quote: reading(symbol).data.quote,
                } }));
                return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
            }
            if (url.pathname.startsWith('/api/research/symbol/'))
                return route.fulfill({ json: journeyReading(url.pathname.split('/').at(-1), overlap) });
            if (url.pathname === '/api/research/search') return route.fulfill({ json: { success: true, data: [] } });
            return fixture(route);
        });

        const activate = control => phone ? control.tap() : control.press('Enter');
        const button = name => page.getByRole('button', { name });
        const check = async (element, state) => {
            await element.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.ok(await element.evaluate(el => document.documentElement.scrollWidth <= innerWidth + 1
                && el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().left >= -1
                && el.getBoundingClientRect().right <= innerWidth + 1), state + ' at ' + width);
            await element.screenshot({ path: out + '/' + width + '-' + state + '.png' });
        };
        const controls = { sector: 'Technology', lowRisk: '1', hideSaved: '1', screen: JSON.stringify(filters(86).rules) };
        const params = new URLSearchParams({ view: 'discover', discover: 'trending', market: 'US', ...controls });
        await page.goto(base + '/v10?' + params, { waitUntil: 'networkidle' });
        const ranks = () => page.locator('[data-scan-row]').evaluateAll(rows => rows.map(row => [row.dataset.scanRow, row.value]));
        const card = page.locator('[data-idea="emerging"]');
        const action = name => card.getByRole('button', { name: name + ' for AAPL', exact: true });
        await action('Find a peer outside my filters').waitFor();
        assert.deepEqual(await ranks(), [['AAPL', 1]]);
        await activate(action('Find a peer outside my filters'));
        await activate(action('Check more outside my filters'));
        await activate(card.getByRole('link', { name: 'Compare AAPL with NVDA' }));
        const annual = page.getByRole('region', { name: 'Annual trade-offs' });
        await annual.getByText(/Test equipment/).waitFor();
        const query = new URL(page.url()).searchParams;
        assert.equal(query.get('compareFirst'), 'US:AAPL');
        assert.equal(query.get('comparePeer'), 'US:NVDA');
        const period = page.getByRole('group', { name: 'Comparison period' });
        await activate(period.getByRole('button', { name: 'Quarterly' }));
        const comparison = page.getByRole('region', { name: 'Latest common quarter' });
        await comparison.getByText(overlap ? /2025-10-01 to 2025-12-31/ : /No common quarter/).waitFor();
        await check(comparison, overlap ? 'shared' : 'no-overlap');
        if (overlap) {
            assert.match(await comparison.innerText(), /2024-10-01 to 2024-12-31/);
            assert.deepEqual(await comparison.locator('tbody tr:first-child td').allTextContents(), ['+28%', '-10%']);
            await activate(page.locator('a[href*="ticker=AAPL"]').filter({ hasText: /^Open research$/ }));
            const shortcut = button(/View quarterly trend/);
            await shortcut.waitFor();
            await page.getByTestId('v9-research-evidence').getByText(/reversed the annual trend in sales growth/).waitFor();
            await page.waitForLoadState('networkidle');
            const before = requests.length;
            await activate(shortcut);
            const point = button(/Sales growth, Q2 FY2026/);
            await activate(point);
            const evidence = page.getByRole('dialog', { name: /AAPL/ });
            await check(evidence, 'evidence');
            assert.match(await evidence.innerText(), /USD 320[\s\S]*USD 250/);
            assert.match(await evidence.getByRole('link').first().getAttribute('href'), /^https:\/\/www.sec.gov\/Archives\/edgar\/data\/1\/.*0000000001-26-000002-index.html$/);
            await activate(evidence.getByRole('button', { name: 'Close' }));
            await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label')?.includes('Sales growth, Q2'));
            assert.equal(requests.length, before);
            await activate(button(/Check next quarter · Sales growth/));
            const editor = page.locator('#v1086-quarterly-questions');
            await check(editor, 'draft');
            assert.match(await editor.innerText(), /Q3 starting 2026-01-01/);
            assert.equal(await editor.getByLabel('Look for').inputValue(), '');
            const save = button('Save quarterly question');
            assert.ok(await save.isDisabled());
            await editor.getByLabel('Look for').selectOption('higher');
            await activate(save);
            await activate(button('Open Research inbox'));
            const inbox = page.locator('#v10-research-inbox[open]');
            await inbox.getByText(/Q3/).first().waitFor();
            await check(inbox, 'inbox');
        } else {
            assert.match(await comparison.innerText(), /AAPL 2025-12-31.*NVDA 2026-03-31/);
            await activate(period.getByRole('button', { name: 'Annual' }));
            await annual.waitFor();
        }
        await activate(page.getByRole('link', { name: 'Return to filtered scan' }));
        await page.waitForFunction(() => document.activeElement?.getAttribute('data-idea-symbol') === 'AAPL');
        for (const [key, value] of params) assert.equal(new URL(page.url()).searchParams.get(key), value, key);
        assert.deepEqual(await ranks(), [['AAPL', 1]]);
        assert.deepEqual(errors, []);
        console.log('Passed', width, overlap ? 'compare, evidence, save, inbox, return' : 'no overlap, annual, return');
        await page.close();
    }
} finally { await browser.close(); }
