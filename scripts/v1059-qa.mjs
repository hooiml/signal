import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { peerFixture } from './qa/v1045-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const out = '.tmp/v1059';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width <= 375, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (new URL(request.url()).origin === origin && request.failure()?.errorText !== 'net::ERR_ABORTED')
                errors.push(request.url() + ' ' + request.failure()?.errorText);
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const platform = v9PlatformReadFixture(origin);
        const fetched = new Date(Date.now() - 60_000).toISOString();
        const fixture = peerFixture('1111', fetched);
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== origin) return route.abort();
            if (target.pathname.includes('/valuation-plan/')) errors.push('Guest plan request');
            if (target.pathname === '/api/research/symbol/1111') {
                reads.push(request.method());
                return route.fulfill({ json: fixture });
            }
            return platform(route);
        });

        const query = '?view=research&tab=valuation&market=MY&ticker=1111';
        await page.goto(origin + '/v10' + query, { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'What does this price imply?' });
        const plan = page.getByTestId('valuation-reasoning-v9').getByLabel('Current EPS', { exact: true });
        const multiple = panel.getByLabel('Terminal P/E (×)');
        const horizon = panel.getByLabel('Horizon (years)');
        const status = panel.getByRole('status');
        const initialEps = await plan.inputValue();
        await multiple.fill('10');
        await multiple.press('Tab');
        assert.ok(await horizon.evaluate(el => el === document.activeElement));
        await horizon.fill('2');
        await status.getByText('+11.8% per year').waitFor();
        assert.match(await panel.innerText(), /rise to 100 MYR/);
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        await panel.locator('summary').press('Enter');
        await panel.getByText(/Yahoo dated ordinary shares/).waitFor();
        assert.match(await panel.innerText(), /No discounting/);
        assert.ok(await panel.evaluate(el => {
            const [first, second] = [...el.querySelectorAll('input')].map(node => node.getBoundingClientRect());
            const labels = [...el.querySelectorAll('label span')].map(node => node.getBoundingClientRect());
            const aligned = innerWidth > 820 ? Math.abs(first.top - second.top) < 2 && second.left > first.right
                && Math.abs(labels[0].top - labels[1].top) < 2 : labels[1].top > first.bottom && Math.abs(first.left - second.left) < 2;
            return aligned && first.height >= 44 && Math.abs(first.height - second.height) < 2
                && document.documentElement.scrollWidth <= innerWidth + 1
                && [el, ...el.querySelectorAll('label, p, details, summary, [role=status]')]
                    .every(node => node.scrollWidth <= node.clientWidth + 1);
        }), 'Control alignment or overflow at ' + width + ' ' + theme);
        await panel.screenshot({ path: `${out}/${width}-${theme}.png` });

        await multiple.fill('25');
        await horizon.fill('1');
        await status.getByText('-50% per year').waitFor();
        await multiple.fill('12.5');
        await status.getByText('0% per year', { exact: true }).waitFor();
        await horizon.fill('1.5');
        await panel.getByText(/whole number/).waitFor();
        assert.doesNotMatch(await panel.innerText(), /per year|would need to/);
        await horizon.fill('2');
        await multiple.fill('');
        await panel.getByText(/Enter a P\/E/).waitFor();
        assert.equal(await plan.inputValue(), initialEps);
        assert.deepEqual(reads, ['GET']);

        if (width === 375) {
            fixture.data.chart.provenance.splits.coverage = null;
            await page.reload({ waitUntil: 'domcontentloaded' });
            await panel.getByText(/Scenario unavailable.*Split coverage/).waitFor();
            assert.equal(await panel.locator('input').count(), 0);
            await plan.waitFor();
        }
        if (width === 1280) {
            await page.goto(origin + '/v9' + query, { waitUntil: 'domcontentloaded' });
            await plan.waitFor();
            assert.equal(await panel.count(), 0);
        }
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.59 guest growth scenarios, evidence gaps, V9 isolation and responsive layout passed.');
} finally {
    await browser.close();
}
