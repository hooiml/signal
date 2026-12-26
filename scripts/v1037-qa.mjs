import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(origin);
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.origin === origin);
const output = '.tmp/v1037';
await mkdir(output, { recursive: true });
const monthly = values => Array.from({ length: 12 }, (_, i) => ({
    date: '2024-' + String(i + 1).padStart(2, '0') + '-01',
    release: i === 11 ? '2025-01-20' : undefined,
    values: values.map(value => i === 5 ? null : value + Math.sin(i) * 0.3),
}));
const rows = {
    mei: monthly([111, 124, 146]), ipi: monthly([134]), lfs: monthly([3.3]), cpi: monthly([2.1]),
    fx: [{ date: '2025-01-09', values: [4.35] }, { date: '2025-01-10', values: [4.31] }],
    opr: [{ date: '2024-09-12', values: [3] }, { date: '2024-11-06', values: [2.75] }],
    mgs: [{ date: '2025-01-09', values: [3.1, 3.3, null, 3.5, 3.7, 4] },
        { date: '2025-01-10', values: [null, 3.2, null, 3.6, null, 4.2] }],
};
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 320]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, serviceWorkers: 'block', reducedMotion: 'reduce' });
        page.setDefaultTimeout(12000);
        const errors = [];
        const reads = [];
        page.on('pageerror', error => errors.push(error.message));
        const fixture = v9PlatformReadFixture(origin);
        await page.route('**/*', async route => {
            const target = new URL(route.request().url());
            if (target.origin !== origin) return route.abort();
            if (target.pathname === '/api/signals/malaysia-trends') {
                const source = target.searchParams.get('source');
                assert.ok(Object.hasOwn(rows, source));
                reads.push(source);
                if (source === 'opr' && reads.filter(s => s === 'opr').length === 1) {
                    return route.fulfill({ status: 503, json: { error: 'History unavailable.' } });
                }
                return route.fulfill({ json: { source, rows: rows[source] } });
            }
            if (!await fulfillPulseCalendarRead(route)) await fixture(route);
        });
        const visit = market => page.goto(origin + '/v10?view=market&market=' + market + '&mode=standard&enableSocial=true',
            { waitUntil: 'domcontentloaded' });
        await visit('MY');
        const panel = page.getByTestId('malaysia-trends');
        const summary = panel.locator(':scope > summary');
        const selector = panel.getByRole('combobox', { name: 'Indicator' });
        const score = page.getByTestId('connected-score').first();
        const capture = async name => {
            assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1
                && document.documentElement.scrollWidth <= innerWidth + 1
                && [...el.querySelectorAll('table,select,svg')].every(node => node.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1)));
            await panel.screenshot({ path: output + '/' + width + '-' + colorScheme + '-' + name + '.png' });
        };
        await summary.waitFor();
        const before = await score.innerText();
        assert.deepEqual(reads, []);
        await summary.press('Enter');
        await panel.getByRole('img', { name: /Leading index/ }).waitFor();
        assert.match(await panel.innerText(), /2025-01-20.*11 of 12 months/s);
        await panel.locator(':scope > div details > summary').press('Enter');
        await panel.locator('table').waitFor();
        assert.equal(await panel.locator('tbody tr').count(), 12);
        assert.match(await panel.locator('tbody tr').nth(6).innerText(), /2024-06\s+—/);
        await capture('leading');
        for (const label of ['Coincident index', 'Lagging index', 'Unemployment', 'Industrial production', 'USD/MYR']) {
            await selector.selectOption({ label });
            await panel.getByRole('img', { name: new RegExp(label) }).waitFor();
        }
        assert.match(await panel.innerText(), /4\.3100/);
        assert.deepEqual(reads, ['mei', 'lfs', 'ipi', 'fx']);
        await selector.selectOption({ label: 'OPR vs inflation' });
        await panel.getByRole('img', { name: /OPR vs inflation/ }).waitFor();
        await panel.getByRole('button', { name: 'Retry OPR' }).click();
        await panel.getByText(/percentage points in 2024-11/).waitFor();
        await panel.getByText('View observations').click();
        await panel.getByText(/2024-11-06/).last().waitFor();
        await capture('policy');
        await selector.selectOption({ label: 'MGS yield curve' });
        const date = panel.getByRole('combobox', { name: 'Trading date' });
        await date.waitFor();
        assert.equal(await date.inputValue(), '2025-01-09');
        assert.match(await panel.innerText(), /40 bp/);
        await capture('curve');
        await date.selectOption('2025-01-10');
        assert.match(await panel.innerText(), /10Y minus 3Y · unavailable/);
        assert.equal(await score.innerText(), before);
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
        await summary.click();
        await summary.click();
        await date.waitFor();
        await visit('US');
        await page.getByTestId('pulse-regime').waitFor();
        assert.equal(await panel.count(), 0);
        assert.equal(reads.filter(s => s === 'cpi').length, 1);
        assert.equal(reads.filter(s => s === 'opr').length, 2);
        assert.equal(reads.filter(s => s === 'mgs').length, 1);
        assert.deepEqual(errors, []);
        await page.close();
    }
} finally {
    await browser.close();
}
console.log('V10.37 Malaysia trend fixture checks passed in both themes on desktop and phone.');
