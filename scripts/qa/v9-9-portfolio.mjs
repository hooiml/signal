import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const output = '.tmp/v9-9';
const now = '2026-09-16T12:00:00.000Z';
const date = '2026-09-18';
const key = 'signal-portfolio-holdings-v1';

export async function checkPortfolioIntelligence({ page, base, records, record, width, theme, noOverflow }) {
    await mkdir(output, { recursive: true });
    const list = structuredClone(records);
    for (const item of list) item.decisionJournal = { ...item.decisionJournal, nextReviewAt: '2026-09-15' };
    const rule = { id: 'fixture-rsi', enabled: true, purpose: 'opportunity-review', metric: 'rsi14', operator: 'below', threshold: 35 };
    const trigger = { symbol: 'MSFT', market: 'US', rule, status: 'matched', severity: 'opportunity',
        title: 'MSFT rule matched', detail: 'Fixture trigger', observed: null };
    list[1].monitoringRules = { ...list[1].monitoringRules,
        structuredTriggers: { ...list[1].monitoringRules.structuredTriggers, rules: [rule] } };
    for (const symbol of ['AMD', 'IBM', 'ABT', 'GE']) {
        const extra = record(symbol, 'US');
        extra.reviewHistory = list[0].reviewHistory.slice(0, 2).map(item => ({ ...item, symbol }));
        list.push(extra);
    }
    const requests = [];
    let scanDate = now;
    await page.route('**/api/**', async route => {
        const req = route.request(), path = new URL(req.url()).pathname;
        const ok = data => route.fulfill({ json: { success: true, data } });
        requests.push([path, req.method(), req.postData()]);
        if (path === '/api/research/watchlist' && req.method() === 'GET') return ok(list);
        if (path === '/api/research/calendar') return ok({
            generatedAt: now, rangeDays: 30, timezone: 'UTC', macroEvents: [], warnings: [],
            events: [{ id: 'aapl', symbol: 'AAPL', market: 'US', type: 'earnings', title: 'Earnings announcement',
                detail: 'Fixture', source: 'Nasdaq earnings calendar', sourceDate: date, displayDate: date,
                timezone: 'UTC', freshness: 'scheduled', urgency: 'upcoming', targetHref: '/research?ticker=AAPL&tab=events' }],
        });
        if (path === '/api/research/alerts') return ok({
            generatedAt: scanDate, monitoredCount: list.length, triggerCoverage: [trigger], warnings: ['Partial fixture'],
            alerts: ['AAPL', 'AMD'].map(symbol => ({ id: symbol, symbol, market: 'US', kind: 'market-condition',
                title: symbol + ' condition', severity: 'watch', detail: 'Fixture', structuredTrigger: null }))
                .concat({ id: rule.id, symbol: 'MSFT', market: 'US', kind: 'structured-trigger', title: trigger.title,
                    severity: trigger.severity, detail: trigger.detail, structuredTrigger: trigger }),
        });
        return route.fallback();
    });
    await page.evaluate(({ now, date }) => {
        const common = { version: 1, updatedAt: now };
        const dividend = { kind: 'dividend', revision: 1, symbol: 'AAPL', market: 'US', currency: 'USD', status: 'confirmed',
            notes: '', createdAt: now, updatedAt: now, declarationDate: null, recordDate: null, exDate: null, paymentDate: date,
            amountPerShare: 2, source: 'user-entered', providerEvidence: null };
        localStorage.setItem('signal-dividend-cashflow-v1', JSON.stringify({ ...common, revision: 2, history: [],
            events: ['Core US', 'Not held'].map((accountLabel, i) => ({
                ...dividend, id: '11111111-1111-4111-8111-11111111111' + i, accountLabel,
            })) }));
        localStorage.setItem('signal-portfolio-transactions-v1', JSON.stringify({ ...common, transactions: [{
            id: 'deposit', accountLabel: 'Core US', currency: 'USD', type: 'deposit', amount: 100,
            occurredOn: '2026-09-11', importedAt: now, provenanceLabel: 'Fixture', quantity: null, market: null, symbol: null,
        }] }));
    }, { now, date });
    await page.goto(base + '/v9?view=portfolio&tab=manage');
    const importer = page.getByTestId('portfolio-import');
    await importer.getByLabel('Canonical CSV').setInputFiles({ name: 'local.csv', mimeType: 'text/csv',
        buffer: Buffer.from('account_label,row_type,symbol,market,quantity,average_cost,currency,cash_balance\nCore US,holding,AAPL,US,22,195,USD,\nCore US,holding,PRIVATE,US,10,1,USD,') });
    await importer.getByText(/skip 1 matches/).waitFor();
    await importer.getByLabel('Replace exact matches').check();
    await importer.getByLabel(/I reviewed the complete preview/).check();
    await importer.getByLabel(/I acknowledge that 1 exact matching local row/).check();
    await importer.getByRole('button', { name: 'Save accepted snapshot' }).click();
    await page.waitForFunction(key => !!JSON.parse(localStorage.getItem(key))?.previous, key);
    const stored = await page.evaluate(key => localStorage.getItem(key), key);
    assert.equal(JSON.parse(stored).previous.holdings.length, 5);
    await page.goto(base + '/v9?view=portfolio');
    const health = page.getByRole('region', { name: 'Portfolio health' });
    const account = health.locator('details').filter({ hasText: 'Core US' }).first();
    await account.getByText(/Exposure change .*457/).waitFor();
    await account.locator('summary').press('Enter');
    assert.match(await account.innerText(), /Covered holdings at current prices .*8,870\.00 → .*9,327\.00/);
    assert.match(await account.innerText(), /20 → 22 units/);
    assert.match(await account.innerText(), /No saved match/);
    assert.match(await account.innerText(), /deposits less withdrawals.*100\.00/);
    assert.match(await health.innerText(), /Bursa · MYR/);
    await noOverflow(page, health);
    const events = page.getByRole('region', { name: 'Upcoming events' });
    await events.getByText(/Earnings estimate/).first().waitFor({ state: 'attached' });
    const more = events.locator('summary').filter({ hasText: 'More dates' });
    await more.press('Enter');
    assert.equal(await events.getByRole('link', { name: /Earnings estimate/ }).count(), 1);
    for (const [label, target] of [[/US:AAPL.*Review overdue.*2026-09-15/, 'ticker=AAPL&tab=review'], [/Dividend payment.*Core US/, 'planning=dividends'],
        [/Earnings estimate.*2026-09-18/, 'calendarDate=2026-09-18']]) {
        assert.ok((await events.getByRole('link', { name: label }).getAttribute('href')).includes(target));
    }
    assert.doesNotMatch(await events.innerText(), /Not held/);
    assert.equal(requests.filter(([path]) => path.endsWith('/alerts')).length, 0);
    await events.getByRole('button', { name: 'Check saved conditions' }).press('Enter');
    await events.getByText(/AAPL condition/).first().waitFor();
    assert.match(await events.innerText(), /Partial results/);
    assert.match(await events.innerText(), /2 held matches/);
    assert.match(await events.getByRole('link', { name: /MSFT rule matched/ }).getAttribute('href'), /ticker=MSFT&tab=monitoring/);
    assert.doesNotMatch(await events.innerText(), /AMD condition/);
    assert.equal(requests.filter(([path]) => path.endsWith('/alerts')).length, 1);
    await noOverflow(page, events);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), stored);
    const capture = (section, name) => section.screenshot({ path: output + '/' + name + '-' + width + '-' + theme + '.png',
        style: 'header, nav { visibility: hidden !important; }' });
    await capture(health, 'health');
    await capture(events, 'events');
    scanDate = '2026-09-15T23:59:59Z';
    await events.getByRole('button', { name: 'Check saved conditions' }).press('Enter');
    await events.getByText(/Check out of date/).waitFor();
    assert.doesNotMatch(await events.innerText(), /AAPL condition|MSFT rule matched/);
    await page.evaluate(key => {
        const snapshot = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify({ ...snapshot, previous: { version: 99 } }));
    }, key);
    await page.reload();
    await health.getByText(/previous import is invalid/).waitFor();
    assert.match(await health.innerText(), /Core US/);
    await page.evaluate(({ key, stored }) => localStorage.setItem(key, stored), { key, stored });
    await page.goto(base + '/v9?view=research&tab=watchlist&health=outcomes');
    await page.getByRole('button', { name: 'View timeline and outcomes' }).press('Enter');
    const outcomes = page.getByRole('region', { name: 'Recorded price changes' });
    await outcomes.getByText(/higher at review for 5 of 5 listings/).waitFor();
    await noOverflow(page, outcomes);
    await capture(outcomes, 'patterns');
    assert.doesNotMatch(JSON.stringify(requests), /PRIVATE|Core US|Not held|Second account|provenanceLabel|averageCost|cashBalances/);
    assert.ok(!requests.some(([path, method]) => method !== 'GET' &&
        !['/api/research/quotes', '/api/research/calendar', '/api/research/alerts'].includes(path)));
}
