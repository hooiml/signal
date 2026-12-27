import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { chartFixture } from './harness/v1024-risk-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const out = '.tmp/v10107';
await mkdir(out, { recursive: true });

// One snapshot gives a recovered 3M drop, an unrecovered 1M drop and a rising 1W.
const snapshot = structuredClone(researchSnapshotFixture);
const closes = [180, 200, 150, 200, 250, ...Array.from({ length: 21 }, (_, i) => 210 + i)];
snapshot.data.chart.points = chartFixture('AAPL', closes.length).data.chart.points.map((point, i) => ({
    ...point, open: closes[i], high: closes[i], low: closes[i], close: closes[i],
}));
snapshot.data.quote.price = closes.at(-1);

async function run(browser, width, theme) {
    const touch = width === 375;
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme, hasTouch: touch,
        serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'en-US' });
    page.setDefaultTimeout(12000);
    const errors = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
    });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
    const platform = v9PlatformReadFixture(base);
    await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== base) return route.abort();
        if (/^\/api\/research\/(symbol|chart)\/AAPL$/.test(url.pathname)) reads.push([request.method(), url.pathname]);
        if (url.pathname === '/api/research/symbol/AAPL') return route.fulfill({ json: snapshot });
        return platform(route);
    });
    await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
    const chart = page.locator('#research-price-chart');
    const slider = chart.getByRole('slider');
    const tools = chart.getByRole('button', { name: /Chart tools.*decline and recovery/ });
    const detail = chart.getByTestId('v9-chart-drawdown');
    const activate = button => touch ? button.tap() : button.press('Enter');
    await slider.getByText('Before drop', { exact: true }).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
    assert.equal(await detail.count(), 0);
    await activate(tools);
    await detail.getByText('Before drop 2026-08-04 · USD 200.00').waitFor();
    assert.match(await detail.innerText(), /−25\.00%/);
    assert.match(await detail.innerText(), /Low after drop 2026-08-05 · USD 150\.00/);
    assert.match(await detail.innerText(), /Recovered 2026-08-06 · USD 200\.00/);
    assert.match(await detail.innerText(), /first close back at or above/);
    assert.doesNotMatch(await chart.innerText(), /\b(Peak|Trough)\b/);
    await page.evaluate(() => document.fonts.ready);
    const capture = async state => {
        assert.ok(await chart.evaluate(el => {
            const outer = el.getBoundingClientRect();
            const svg = el.querySelector('svg[role="slider"]');
            const plot = svg.getBoundingClientRect();
            const summary = el.querySelector('[data-testid="v9-chart-drawdown"]');
            const inside = (box, parent) => box.left >= parent.left - 1 && box.right <= parent.right + 1
                && box.top >= parent.top - 1 && box.bottom <= parent.bottom + 1;
            const fits = (items, parent) => items.map(node => node.getBoundingClientRect()).every((box, i, boxes) =>
                inside(box, parent) && boxes.slice(0, i).every(other => box.top >= other.bottom - 1 || box.bottom <= other.top + 1
                    || box.left >= other.right - 1 || box.right <= other.left + 1));
            const labels = [...svg.querySelectorAll('[data-drawdown-point] + text')];
            const bars = [...svg.querySelectorAll('[data-testid="v9-volume-histogram"] path[d]:not([d=""])')];
            const controls = [...el.querySelectorAll('button, a')].filter(node => node.checkVisibility());
            return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                && inside(plot, outer) && plot.bottom <= summary.getBoundingClientRect().top + 1
                && bars.length && labels.every(label => bars.every(bar => label.getBoundingClientRect().bottom < bar.getBoundingClientRect().top))
                && fits(labels, plot) && fits(controls, outer) && fits([...summary.children], summary.getBoundingClientRect());
        }), `Chart bounds and overlap at ${width}px in ${theme} · ${state}`);
        await chart.screenshot({ path: `${out}/${width}-${theme}-${state}.png` });
    };
    assert.deepEqual(await slider.locator('[data-drawdown-point] + text').allTextContents(), ['Before drop', 'Low after drop']);
    if (touch) assert.ok((await tools.boundingBox()).height >= 43);
    await capture('recovered');
    if (!touch) await slider.press('Home');
    for (const [kind, label, day] of [['Peak', 'Before drop', '04'], ['Trough', 'Low after drop', '05'], ['Recovery', 'Recovered', '06']]) {
        if (touch) {
            await slider.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            const box = await slider.locator(`[data-drawdown-point="${kind}"]`).boundingBox();
            await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        } else await slider.press('ArrowRight');
        await chart.locator(`div:has(> time[datetime="2026-08-${day}"])`).getByText(label, { exact: true }).waitFor();
        assert.match(await slider.getAttribute('aria-valuetext'), new RegExp(`2026-08-${day}.*${label}`));
        assert.equal(await chart.getByTestId('v9-chart-measurement').count(), 0);
    }
    await capture('selected');
    const range = chart.getByRole('group', { name: 'Chart range', exact: true });
    await activate(range.getByRole('button', { name: '1M', exact: true }));
    await detail.getByText('Unrecovered within this window').waitFor();
    assert.match(await detail.innerText(), /−16\.00%/);
    assert.equal(await slider.locator('[data-drawdown-point="Recovery"]').count(), 0);
    await activate(range.getByRole('button', { name: '1W', exact: true }));
    await detail.getByText('No closing decline in this window.').waitFor();
    assert.equal(await slider.locator('[data-drawdown-point]').count(), 0);
    assert.doesNotMatch(await detail.innerText(), /Before drop|Low after drop|Recovered|%/);
    await capture('rising');
    assert.deepEqual(reads, [['GET', '/api/research/symbol/AAPL']]);
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.107 guest chart marker, recovery, range and selection checks passed.');
} finally {
    await browser.close();
}
