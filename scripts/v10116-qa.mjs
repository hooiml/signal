import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { chartFixture, today } from './harness/v1024-risk-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v10116';
await mkdir(output, { recursive: true });
const fetchedAt = today + 'T12:00:00.000Z';
const position = (accountLabel, symbol, quantity) => ({
    accountLabel, symbol, quantity, market: 'US', currency: 'USD', averageCost: 50, importedAt: fetchedAt, provenanceLabel: 'Broker CSV',
});
const snapshot = { version: 1, updatedAt: fetchedAt, cashBalances: [], holdings: [
    position('Private Core', 'AAPL', 3), position('Private Core', 'MSFT', 1), position('Other', 'AAPL', 1),
] };
const summaries = ['03', '04', '05', '06', '07', '10', '11'].map(day => ({
    date: '2026-08-' + day, score: 52, tier: 'neutral', origin: 'observed', hasFullEvidence: true,
    coverageNote: null, updatedAt: '2026-08-' + day + 'T18:00:00Z',
}));
const archive = '/api/signals/replay?market=US&mode=standard&enableSocial=true';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, serviceWorkers: 'block',
            hasTouch: width === 375, reducedMotion: 'reduce' });
        page.setDefaultTimeout(12000);
        await page.clock.setFixedTime(new Date(fetchedAt));
        const calls = [], errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.url().startsWith(origin + '/api/') && !request.failure()?.errorText.includes('ERR_ABORTED')) {
                errors.push(request.url());
            }
        });
        await page.addInitScript(data => {
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(data));
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: '11111111-1111-4111-8111-111111111111',
                records: ['AAPL', 'MSFT'].map(symbol => ({ symbol, market: 'US', companyName: symbol, notes: '' })),
            }));
        }, snapshot);
        const fallback = v9PlatformReadFixture(origin, { holdingsSymbols: ['AAPL', 'MSFT'] });
        let incompatible = true;
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname === '/api/research/quotes') {
                const items = request.postDataJSON().map(({ symbol, market }) => ({ success: true, data: {
                    symbol, market, providerSymbol: symbol, fetchedAt,
                    quote: { name: symbol, currency: 'USD', price: 100, dailyChangePercent: 0, observedAt: fetchedAt },
                } }));
                return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
            }
            if (url.pathname === '/api/signals/replay' || url.pathname.startsWith('/api/research/chart/')) {
                calls.push([request.method(), url.pathname + url.search, request.postData()]);
                if (url.pathname === '/api/signals/replay') {
                    const date = url.searchParams.get('date');
                    const data = date ? {
                        summary: summaries.find(item => item.date === date),
                        metadata: { scoring_model_version: incompatible ? '2.1.0' : '2.2.0' },
                        components: [], scoreDrivers: [], indexTrend: [], signalQuality: {}, interpretationContext: {},
                        confidenceLevel: 'low', agreementPercent: 30, majoritySignal: 'neutral',
                    } : { market: 'US', mode: 'standard', enableSocial: true, summaries };
                    return route.fulfill({ json: { success: true, data } });
                }
                const symbol = url.pathname.split('/').at(-1);
                const payload = chartFixture(symbol, 5);
                payload.data.chart.provenance.exchangeTimezone = 'America/New_York';
                payload.data.chart.points.forEach((point, i) => {
                    point.close = 100 + i * (symbol === 'AAPL' ? 5 : symbol === 'MSFT' ? -10 : 1);
                });
                return route.fulfill({ json: payload });
            }
            return fallback(route);
        });
        try {
            await page.goto(origin + '/v10?view=portfolio&market=US&mode=standard&enableSocial=true', { waitUntil: 'domcontentloaded' });
            const panel = page.getByRole('region', { name: 'Portfolio replay', exact: true });
            const load = panel.getByRole('button', { name: 'Load Pulse periods' });
            await panel.locator('button').waitFor({ state: 'attached' });
            await panel.locator('summary').press('Enter');
            await load.waitFor();
            assert.deepEqual(calls, []);
            await load.press('Enter');
            const picker = panel.getByLabel('Recorded Pulse period');
            await picker.waitFor();
            assert.deepEqual(calls, [['GET', archive, null]]);
            assert.equal(await picker.locator('option').count(), 2);
            const replay = panel.getByRole('button', { name: 'Replay period' });
            await replay.press('Enter');
            await panel.getByText(/is incompatible/).waitFor();
            assert.ok(calls.length >= 2 && calls.length <= 3);
            assert.ok(calls.every(([, url]) => url.startsWith(archive)));
            incompatible = false;
            calls.length = 0;
            await picker.selectOption('1');
            assert.doesNotMatch(await panel.innerText(), /is incompatible/);
            await replay.click();
            await panel.getByText(/5 shared closing dates/).waitFor();
            const text = await panel.innerText();
            for (const value of ['75.0%', '25.0%', '+5.00%', 'VOO', '+4.00%', '+15.00 pp', '-10.00 pp']) assert.ok(text.includes(value), text);
            const expected = [...summaries.slice(0, 5).map(item => archive + '&date=' + item.date),
                ...['AAPL', 'MSFT', 'VOO'].map(symbol => '/api/research/chart/' + symbol + '?market=US')];
            assert.deepEqual(calls.sort(), expected.map(url => ['GET', url, null]).sort());
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.ok(await panel.evaluate(node => {
                const rect = node.getBoundingClientRect();
                const children = [...node.querySelectorAll('select, button, dl, dd')];
                return rect.left >= 0 && rect.right <= innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1
                    && document.documentElement.scrollWidth <= innerWidth + 1 && children.every(child => {
                        const bounds = child.getBoundingClientRect();
                        return bounds.left >= rect.left && bounds.right <= rect.right + 1
                            && (!child.matches('select,button') || bounds.height >= 44);
                    });
            }), 'Replay panel fit at ' + width);
            await panel.screenshot({ path: output + '/replay-' + width + '-' + colorScheme + '.png' });
            await panel.getByLabel('Account for replay').selectOption('USD:Other');
            await panel.getByText(/Requires at least two/).waitFor();
            assert.doesNotMatch(await panel.innerText(), /shared closing dates/);
            assert.deepEqual(errors, []);
            console.log('V10.116 synthetic replay passed', width, colorScheme);
        } finally {
            await page.close();
        }
    }
} finally {
    await browser.close();
}
