import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { comparisonFixture, fetchedAt } from './harness/v1088-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to a bare loopback HTTP production origin.');
const out = '.tmp/v10108';
await mkdir(out, { recursive: true });
const params = new URLSearchParams({ view: 'research', tab: 'compare', market: 'US', ticker: 'AAPL',
    compareFirst: 'US:AAPL', comparePeer: 'US:NVDA' });

function fixture(symbol, state) {
    if (symbol !== 'NVDA') return comparisonFixture(symbol);
    const response = comparisonFixture(symbol, state);
    if (state === 'full') {
        const slots = response.data.quarterlyTrend.quarters;
        Object.assign(slots[1].comparison.current, { revenue: 300, operatingIncome: 0 });
        Object.assign(slots[2].comparison.current, { revenue: 363, operatingIncome: 0 });
    }
    return response;
}

async function check(browser, width, theme) {
    const phone = width === 375;
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: phone, serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date(fetchedAt));
    await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
    const errors = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        if (url.origin === base && url.pathname === '/v10' && url.searchParams.has('_rsc')
            && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(request.url());
    });
    const platform = v9PlatformReadFixture(base);
    let state;
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        if (url.pathname.startsWith('/api/')) reads.push(url.href);
        if (url.pathname.startsWith('/api/research/symbol/')) {
            return route.fulfill({ json: fixture(url.pathname.split('/').at(-1), state) });
        }
        return platform(route);
    });
    const period = page.getByRole('group', { name: 'Comparison period' });
    const activate = control => phone ? control.tap() : control.press('Enter');
    const annual = page.getByRole('region', { name: 'Annual trade-offs' });
    const panel = page.getByRole('region', { name: /^(Latest|Earlier) common quarter$/ });
    const picker = panel.getByRole('combobox', { name: 'Quarter ending' });
    const dates = () => picker.locator('option').evaluateAll(options => options.map(option => option.value));
    const capture = async name => {
        assert.ok(await panel.evaluate(el => document.documentElement.scrollWidth <= innerWidth + 1
            && [el, ...el.querySelectorAll('label, select, table, th, td, p, summary')].every(node =>
                node.scrollWidth <= node.clientWidth + 1)));
        if (await picker.count()) {
            const parent = await panel.locator('label').boundingBox();
            const label = await panel.locator('label span').boundingBox();
            const select = await picker.boundingBox();
            assert.ok(select.height >= 44 && select.x + select.width <= parent.x + parent.width + 1);
            assert.ok(select.y >= label.y + label.height + 5 || (select.x >= label.x + label.width + 11
                && Math.abs(select.y + select.height / 2 - label.y - label.height / 2) <= 2));
        }
        await panel.locator('..').screenshot({ path: `${out}/${width}-${theme}-${name}.png` });
    };
    for (state of ['full', 'gaps', 'legacy', 'apart']) {
        await page.goto(base + '/v10?' + params, { waitUntil: 'networkidle' });
        await annual.getByText(/Test equipment · 2025-07-01 to 2026-06-30/).waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme') ?? 'light', theme);
        const before = await annual.innerText(), url = page.url(), count = reads.length;
        await activate(period.getByRole('button', { name: 'Quarterly' }));
        await panel.waitFor();
        assert.equal(await panel.getByRole('heading').innerText(), 'Latest common quarter');
        if (state === 'full') {
            assert.deepEqual(await dates(), ['2026-06-30', '2026-03-31', '2025-12-31', '2025-09-30']);
            assert.equal(await picker.inputValue(), '2026-06-30');
            assert.equal(await panel.getByText(/Narrowed from 10 to 0 pp · Tied/).count(), 2);
            if (phone) await picker.selectOption('2026-03-31');
            else await picker.press('ArrowDown');
            await panel.getByText('Earlier common quarter').waitFor();
            if (!phone) assert.ok(await picker.evaluate(el => el === document.activeElement));
            const text = await panel.innerText();
            assert.match(text, /2026-01-01 to 2026-03-31 vs 2025-01-01 to 2025-03-31/);
            assert.match(text, /Gaps since 2025-12-31/);
            assert.match(text, /Sales growth · Widened from 8 to 10 pp · NVDA overtook AAPL/);
            assert.match(text, /Operating margin change · Narrowed from 15 to 10 pp/);
            assert.doesNotMatch(text, /Nonconsecutive/);
            assert.deepEqual(await panel.locator('td').allTextContents(), ['0%', '+10%', '-10 pp', '-20 pp']);
            await capture('march');
            await activate(panel.locator('summary'));
            const filing = panel.getByRole('link').first();
            assert.match(await filing.getAttribute('href'), /0000000001-26-000005-index.html$/);
            await picker.selectOption('2025-09-30');
            await panel.getByText(/No earlier common quarter/).waitFor();
            assert.match(await filing.getAttribute('href'), /0000000001-25-000007-index.html$/);
            assert.doesNotMatch(await panel.innerText(), /Gaps since/);
        } else if (state === 'gaps') {
            assert.deepEqual(await dates(), ['2026-03-31', '2025-09-30']);
            const text = await panel.innerText();
            assert.match(text, /Gaps since 2025-09-30/);
            assert.match(text, /Nonconsecutive quarters/);
            assert.match(text, /Sales growth · Widened from 0 to 10 pp/);
            assert.match(text, /Operating margin change · Unavailable for 2025-09-30 and 2026-03-31/);
        } else {
            assert.equal(await picker.count(), 0);
            assert.equal(await panel.getByRole('table').count(), state === 'apart' ? 0 : 1);
            assert.match(await panel.innerText(), state === 'apart' ? /No common quarter/ : /No earlier common quarter/);
        }
        await capture(state);
        await activate(period.getByRole('button', { name: 'Annual' }));
        assert.equal(await annual.innerText(), before);
        assert.equal(page.url(), url);
        assert.deepEqual(reads.slice(count), []);
    }
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
    console.log('V10.108 guest common quarters, gaps, filing links and annual fallback passed.');
} finally {
    await browser.close();
}
