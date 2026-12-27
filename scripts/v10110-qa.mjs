import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { quarterFixture } from './harness/v1063-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the bare loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v10110';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 1000 }, colorScheme: theme,
            hasTouch: width === 375, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const platform = v9PlatformReadFixture(base);
        let state = 'decline';
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) {
                errors.push(target.origin);
                return route.abort();
            }
            if (target.pathname !== '/api/research/symbol/AAPL') return platform(route);
            reads.push(request.method());
            const json = quarterFixture(new Date().toISOString());
            const { prior, current } = json.data.quarterly;
            Object.assign(prior, { revenue: 100e6, operatingIncome: state === 'turnaround' ? -20e6 : 20e6 });
            Object.assign(current, { revenue: 120e6, operatingIncome: state === 'incomplete' ? null : 18e6 });
            return route.fulfill({ json });
        });
        const panel = page.getByRole('region', { name: 'Latest reported quarter', exact: true });
        const chart = panel.getByRole('figure', { name: 'Operating profit breakdown' });
        const summary = chart.locator('summary');
        const capture = async expected => {
            await chart.waitFor();
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.deepEqual(await chart.locator('li strong').allTextContents(), expected);
            assert.ok(await chart.evaluate((figure, turnaround) => {
                const box = figure.getBoundingClientRect();
                const rows = [...figure.querySelectorAll('li')];
                const fits = el => el.scrollWidth <= el.clientWidth + 1;
                const bounds = el => el.getBoundingClientRect();
                const close = (a, b) => Math.abs(a - b) < 1.5;
                if (document.documentElement.scrollWidth > innerWidth + 1 || !fits(figure) || !fits(figure.parentElement)
                    || ![...figure.querySelectorAll('summary, details[open] p')].every(fits)) return false;
                // Check each bar against the cumulative amounts on one common USD scale.
                const points = turnaround ? [[0, -20], [-20, -24], [-24, 18], [0, 18]]
                    : [[0, 20], [20, 24], [24, 18], [0, 18]];
                return rows.every((row, i) => {
                    const [label, track, amount] = [...row.children].map(bounds);
                    const bar = bounds(row.querySelector('[data-direction]'));
                    const x = value => track.left + track.width * (turnaround ? (value + 24) / 42 : value / 24);
                    return label.left >= box.left - 1 && amount.right <= box.right + 1 && label.right < track.left
                        && track.right < amount.left && close(label.top, amount.top) && track.width > 40
                        && (!i || bounds(rows[i - 1]).bottom <= bounds(row).top + 1)
                        && close(bar.left, x(Math.min(...points[i]))) && close(bar.right, x(Math.max(...points[i])));
                });
            }, state === 'turnaround'), `Waterfall geometry at ${width} ${theme} ${state}`);
            await chart.screenshot({ path: `${out}/${state}-${width}-${theme}.png` });
        };
        await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
        await summary.waitFor();
        assert.equal(await chart.locator('details[open]').count(), 0);
        await summary.focus();
        await page.keyboard.press('Enter');
        await chart.locator('details[open]').waitFor();
        assert.match(await chart.innerText(), /Sales \$100,000,000 · Operating income \$20,000,000/);
        assert.match(await chart.innerText(), /Sales \$120,000,000 · Operating income \$18,000,000/);
        assert.match(await chart.innerText(), /\+\$4,000,000\.00.*-\$6,000,000\.00/s);
        assert.deepEqual(await panel.getByRole('link', { name: /^10-Q filed/ }).evaluateAll(links => links.map(link => link.href)), [
            'https://www.sec.gov/Archives/edgar/data/1/000000000126000002/0000000001-26-000002-index.html',
            'https://www.sec.gov/Archives/edgar/data/1/000000000125000002/0000000001-25-000002-index.html',
        ]);
        await capture(['$20M', '+$4M', '-$6M', '$18M']);
        await summary.press('Space');
        assert.equal(await chart.locator('details[open]').count(), 0);
        assert.deepEqual(reads, ['GET']);
        state = 'turnaround';
        await page.reload({ waitUntil: 'domcontentloaded' });
        await capture(['-$20M', '-$4M', '+$42M', '$18M']);
        state = 'incomplete';
        await page.reload({ waitUntil: 'domcontentloaded' });
        await panel.getByRole('table').waitFor();
        assert.equal(await chart.count(), 0);
        assert.deepEqual(reads, ['GET', 'GET', 'GET']);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.110 guest operating profit breakdown browser checks passed.');
} finally {
    await browser.close();
}
