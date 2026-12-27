import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { trendFixture } from './harness/v1082-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1089';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const touch = width <= 375;
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: touch, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [], requests = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        await page.addInitScript(value => {
            if (location.protocol === 'http:' || location.protocol === 'https:') localStorage.setItem('signal-v8-theme-v1', value);
        }, theme);
        const platform = v9PlatformReadFixture(base);
        let state;
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) {
                errors.push(target.origin);
                return route.abort();
            }
            if (target.pathname.startsWith('/api/')) requests.push(target.pathname);
            if (target.pathname === '/api/research/symbol/AAPL') {
                const response = trendFixture(new Date().toISOString(), state);
                if (state === 'full') response.data.technicals.support = 95;
                return route.fulfill({ json: response });
            }
            return platform(route);
        });
        const shortcut = page.getByTestId('v9-research-evidence').getByRole('button', { name: 'View quarterly trend' });
        const panel = page.getByRole('region', { name: 'Quarterly trend', exact: true });
        const dialog = page.getByRole('dialog', { name: /AAPL · Q\d FY2026/ });
        const close = dialog.getByRole('button', { name: 'Close', exact: true });
        const links = dialog.getByRole('link');
        const focused = locator => locator.evaluate(el => el === document.activeElement);
        const activate = locator => touch ? locator.tap() : locator.press('Enter');
        for (state of ['full', 'gaps', 'legacy']) {
            await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
            await panel.waitFor();
            if (state === 'legacy') {
                assert.equal(await shortcut.count(), 0);
                assert.equal(await page.getByRole('navigation', { name: 'Jump to research section' }).getByRole('link', { name: 'Price levels' }).count(), 0);
                assert.equal(await panel.getByRole('button').count(), 0);
                const latest = page.getByRole('button', { name: 'View quarterly results' });
                const target = await latest.getAttribute('aria-controls');
                assert.ok(['v10-latest-quarter', 'v10-quarter-vs-year'].includes(target));
                await activate(latest);
                assert.ok(await focused(page.locator('#' + target)));
                break;
            }
            await page.waitForLoadState('networkidle');
            const before = requests.slice();
            const location = page.url();
            assert.equal(await page.locator('html').getAttribute('data-v8-theme') ?? 'light', theme);
            await activate(shortcut);
            assert.ok(await focused(panel));
            assert.ok(await panel.getByRole('heading').evaluate(el => {
                const box = el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(box.left + 5, box.top + box.height / 2));
            }), 'Trend heading should clear sticky navigation');
            if (!touch) {
                await page.keyboard.press('Tab');
                assert.ok(await focused(panel.getByRole('button').first()));
            }
            const cases = state === 'full' ? [
                ['Sales growth, Q3 FY2026, 0%', /330 − 330.*0%.*Both periods/s, 1],
                ['Operating margin change, Q2 FY2026, +5 pp', /48 ÷ 320 − 25 ÷ 250.*2025-10-01.*2024-10-01/s, 2],
            ] : [
                ['Operating margin change, Q1 FY2026, Unavailable', /Current operating income is unavailable.*USD 30/s, 1],
                ['Sales growth, Q4 FY2026, Unavailable', /snapshot lacks comparable evidence/, 0],
            ];
            for (const [name, expected, count] of cases) {
                const point = panel.getByRole('button', { name, exact: true });
                await activate(point);
                await dialog.waitFor();
                assert.ok(await focused(close));
                assert.match(await dialog.innerText(), expected);
                assert.equal(await links.count(), count);
                assert.ok(await links.evaluateAll(anchors => anchors.every(a => a.target === '_blank'
                    && a.href.startsWith('https://www.sec.gov/Archives/edgar/data/1/'))));
                assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1
                    && document.documentElement.scrollWidth <= innerWidth + 1));
                await page.screenshot({ path: `${out}/${state}-${count}-${width}-${theme}.png` });
                if (touch) await close.tap();
                else await page.keyboard.press('Escape');
                await page.locator('dialog[aria-labelledby="quarter-evidence-title"]').waitFor({ state: 'detached' });
                assert.ok(await focused(point), 'Return focus to the same quarter and metric');
            }
            assert.equal(page.url(), location);
            assert.deepEqual(requests, before, 'Opening quarterly evidence must not fetch data');
            if (state === 'full' && theme === 'light' && [375, 1280].includes(width)) {
                const personal = page.locator('#v10-personal-research');
                const note = personal.getByRole('textbox', { name: 'Research note' });
                const addNote = page.getByRole('link', { name: 'Add note', exact: true });
                await addNote.waitFor();
                assert.equal(await personal.evaluate(el => el.open), false, 'Empty personal tools start closed');
                await activate(addNote);
                assert.ok(await focused(note), 'Add note opens and focuses the editor');
                await note.fill('Draft kept while jumping');
                const jumps = page.getByRole('navigation', { name: 'Jump to research section' });
                for (const [name, id] of [
                    ['Price levels', 'key-price-ladder'],
                    ['Quarterly results', 'v10-latest-quarter'],
                    ['Annual figures', 'v10-annual-financials'],
                ]) {
                    const link = jumps.getByRole('link', { name, exact: true });
                    await activate(link);
                    assert.equal(new URL(page.url()).hash, '#' + id);
                    assert.ok(await focused(page.locator('#' + id)));
                    const back = page.locator(id === 'key-price-ladder' ? 'section[aria-labelledby="key-price-ladder"]' : '#' + id)
                        .getByRole('link', { name: 'Back to summary', exact: true });
                    await activate(back);
                    assert.ok(await focused(page.locator('#v10-research-summary')));
                    assert.equal(new URL(page.url()).search, new URL(location).search);
                }
                await activate(addNote);
                assert.equal(await note.inputValue(), 'Draft kept while jumping');
                await note.fill('');
                assert.ok(await focused(note), 'Clearing a draft leaves the editor open and focused');
                await personal.locator(':scope > summary').click();
                await activate(addNote);
                assert.ok(await focused(note), 'Add note reopens a manually closed editor');

                await page.goto('about:blank');
                await page.goto(location + '#v10-my-research', { waitUntil: 'domcontentloaded' });
                await note.waitFor();
                assert.ok(await focused(page.locator('#v10-my-research')), 'A direct note link reveals and focuses its section');
            }
        }
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.89 guest shortcut, quarterly evidence, focus return and request checks passed.');
} finally {
    await browser.close();
}
