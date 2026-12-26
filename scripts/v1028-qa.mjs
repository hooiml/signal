import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { discoveryFixture } from './harness/discover-rankings-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
const url = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.protocol !== 'http:' || url.origin !== base) throw Error('Use a loopback origin');

const marker = 'v1028PrivateFixture';
const browser = await chromium.launch();
try {
    for (const [width, colorScheme] of [[1280, 'light'], [768, 'dark'], [375, 'light'], [320, 'dark']]) {
        const context = await browser.newContext({ viewport: { width, height: 850 }, colorScheme, serviceWorkers: 'block' });
        const platform = v9PlatformReadFixture(base);
        const errors = [];
        let later = false;
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => {
            if ([request.url(), request.postData(), JSON.stringify(request.headers())].some(value => value?.includes(marker))) {
                errors.push('Private text in request');
            }
        });
        await context.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) return route.abort();
            if (target.pathname !== '/api/research/discovery') return platform(route);
            const response = structuredClone(discoveryFixture);
            const row = response.data.candidates.find(stock => stock.symbol === 'AAPL');
            response.data.generatedAt = later ? '2026-11-27T21:00:00Z' : '2026-11-25T21:00:00Z';
            response.data.rankingVersion = later ? '5' : '4';
            row.priceObservedAt = later ? '2026-11-27T20:00:00Z' : '2026-11-25T20:00:00Z';
            row.price = later ? 110 : 100;
            row.reasons = [later ? 'New evidence' : 'Original evidence fixture'];
            return route.fulfill({ json: response });
        });
        const drawer = page.getByTestId('discover-quick-peek-drawer');
        const rationale = drawer.getByLabel('My rationale');
        const assessment = drawer.getByLabel('My thesis assessment');
        const history = drawer.getByRole('region', { name: 'Review history' });
        async function show(symbol) {
            await page.getByRole('button', { name: 'Preview ' + symbol, exact: true }).click();
            await drawer.getByText('Review this scan or reopen a file', { exact: true }).click();
        }
        async function open(text) {
            const chooser = page.waitForEvent('filechooser');
            await drawer.getByRole('button', { name: 'Open review JSON' }).click();
            await (await chooser).setFiles({ name: 'review.json', mimeType: 'application/json', buffer: Buffer.from(text) });
        }
        async function download() {
            await drawer.getByRole('button', { name: 'Preview JSON download' }).click();
            const preview = await drawer.getByLabel('Download preview').textContent();
            const download = page.waitForEvent('download');
            await drawer.getByRole('button', { name: 'Confirm download' }).click();
            const copy = await download;
            assert.match(copy.suggestedFilename(), /^signal-discovery-US-AAPL-2026-11-25\.json$/);
            assert.equal(await readFile(await copy.path(), 'utf8'), preview);
            await copy.delete();
            return preview;
        }

        await page.clock.setFixedTime(new Date('2026-11-25T21:01:00Z'));
        await page.goto(base + '/v10?view=discover&discover=trending&market=US');
        await show('AAPL');
        await rationale.fill(marker);
        await assessment.selectOption('Needs review');
        const first = await download();
        later = true;
        await page.clock.setFixedTime(new Date('2026-11-27T21:01:00Z'));
        await page.reload();
        await show('LLY');
        assert.equal(await rationale.inputValue(), '');
        await rationale.fill('Draft kept');
        await open(first);
        await drawer.getByText(/Choose a valid Signal review JSON file for US · LLY/).waitFor();
        assert.equal(await rationale.inputValue(), 'Draft kept');
        await page.keyboard.press('Escape');
        await show('AAPL');
        assert.equal(await rationale.inputValue(), '');
        await open(first);
        await history.getByText(marker, { exact: true }).waitFor();
        await history.getByText(/Quoted price change \+10\.00%/).waitFor();
        await history.getByText(/Ranking versions differ/).waitFor();
        await history.getByText(/^Original evidence ·/).click();
        await history.getByText(/Original evidence fixture/).first().waitFor();
        assert.equal(await rationale.inputValue(), '');
        await assessment.selectOption('Still supported');
        assert.ok(await drawer.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            el.querySelector('[aria-label="Review history"]').scrollWidth <= el.querySelector('[aria-label="Review history"]').clientWidth + 1));
        const second = JSON.parse(await download());
        assert.deepEqual(second.origin, JSON.parse(first).origin);
        assert.deepEqual(second.decisions[0], JSON.parse(first).decisions[0]);
        assert.equal(second.decisions[1].review.assessment, 'Still supported');
        assert.ok(!await page.evaluate(value => JSON.stringify([localStorage, sessionStorage, location.href, document.cookie]).includes(value), marker));
        assert.deepEqual(errors, []);
        await context.close();
        console.log(`V10.28 review file QA passed · ${width} ${colorScheme}`);
    }
} finally {
    await browser.close();
}
