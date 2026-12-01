import assert from 'node:assert/strict';

const filingFor = (symbol, cik, form) => ({
    accessionNumber: `${cik}-26-000001`, form,
    filingDate: '2026-10-30', reportingPeriod: '2026-09-30',
    title: `Fixture ${symbol} ${form}`,
    sourceUrl: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${cik}26000001/filing.htm`,
    providerLabel: 'SEC EDGAR',
});
const apple = filingFor('AAPL', '0000320193', '10-K');
const newIssuer = filingFor('NEWX', '0000001234', '20-F');
const isFilingHandoff = (url, symbol, filing) => url.pathname === '/v9'
    && url.searchParams.get('view') === 'research' && url.searchParams.get('ticker') === symbol
    && url.searchParams.get('market') === 'US' && url.searchParams.get('tab') === 'evidence'
    && url.searchParams.get('filing') === filing.accessionNumber;

export async function checkCitation({ page, base, records, owner }) {
    const appleRecord = records.find(record => record.market === 'US' && record.symbol === 'AAPL');
    assert.ok(appleRecord, 'The owner watchlist fixture includes AAPL');
    assert.ok(!records.some(record => record.market === 'US' && record.symbol === 'NEWX'), 'NEWX starts unsaved');
    const routes = [];
    const saves = [];
    const activeRecords = [...records];
    let didUnlock = false;
    let unlockPayload;

    async function register(pattern, handle) {
        await page.route(pattern, handle);
        routes.push([pattern, handle]);
    }

    const research = (symbol, tab) => `${base}/v9?view=research&ticker=${symbol}&market=US&tab=${tab}`;

    async function openFiling(symbol, filing, actionLabel) {
        await page.goto(research(symbol, 'filings'), { waitUntil: 'domcontentloaded' });
        const rows = page.getByTestId('research-filings');
        const edgar = rows.getByRole('link', { name: `${filing.title} ↗`, exact: true });
        await edgar.waitFor();
        assert.equal(await edgar.getAttribute('href'), filing.sourceUrl);
        assert.equal(await edgar.getAttribute('target'), '_blank');
        const action = rows.getByRole('link', { name: actionLabel, exact: true });
        await action.waitFor();
        return action;
    }

    async function expectEditor(filing, sourceKind) {
        const editor = page.getByTestId('primary-document-evidence');
        await editor.getByText(`SEC accession ${filing.accessionNumber} · Form ${filing.form}`, { exact: true }).waitFor();
        assert.equal(await editor.getByLabel('Source kind').inputValue(), sourceKind);
        assert.equal(await editor.getByLabel('Title', { exact: true }).inputValue(), filing.title);
        assert.equal(await editor.getByLabel('Publication date').inputValue(), filing.filingDate);
        assert.equal(await editor.getByLabel('Reporting period (optional)').inputValue(), filing.reportingPeriod);
        assert.equal(await editor.getByLabel('Canonical HTTPS source URL').inputValue(), filing.sourceUrl);
        assert.equal(await editor.getByLabel('Exact verbatim excerpt').inputValue(), '');
        assert.equal(await editor.getByLabel('Section, page, or location').inputValue(), '');
        assert.ok(await editor.getByRole('button', { name: 'Save citations', exact: true }).isDisabled());
        return editor;
    }

    try {
        await register(url => url.pathname.startsWith('/api/research/filings/'), async route => {
            const symbol = new URL(route.request().url()).pathname.split('/').at(-1);
            if (symbol !== 'AAPL' && symbol !== 'NEWX') return route.fallback();
            const filing = symbol === 'AAPL' ? apple : newIssuer;
            const cik = filing.accessionNumber.slice(0, 10);
            return route.fulfill({ json: { success: true, data: { symbol, cik, issuer: `Fixture ${symbol}`, filings: [filing] } } });
        });
        await register(url => /^\/api\/research\/watchlist(?:\/AAPL)?$/.test(url.pathname), async route => {
            const request = route.request();
            const { pathname } = new URL(request.url());
            if (request.method() === 'GET') {
                if (pathname === '/api/research/watchlist' && (owner || didUnlock)) {
                    return route.fulfill({ json: { success: true, data: activeRecords, archivedSymbols: [] } });
                }
                return route.fallback();
            }
            const body = request.postDataJSON();
            saves.push({ method: request.method(), path: pathname, body });
            if (!owner) return route.fulfill({ status: 401, json: { success: false, error: 'Unexpected guest research write' } });
            if (request.method() === 'POST' && pathname === '/api/research/watchlist') {
                const record = { ...appleRecord, symbol: 'NEWX', companyName: body.companyName, revision: 1, notes: '', whyInterested: '',
                    reviewHistory: [], acceptedEvidence: [], documentEvidence: { version: 1, migrationState: 'current', citations: [] } };
                activeRecords.push(record);
                return route.fulfill({ json: { success: true, data: record } });
            }
            if (request.method() === 'PATCH' && pathname === '/api/research/watchlist/AAPL') {
                const saved = { ...body, revision: appleRecord.revision + 1 };
                delete saved.mode;
                activeRecords.splice(activeRecords.indexOf(appleRecord), 1, saved);
                return route.fulfill({ json: { success: true, data: saved } });
            }
            return route.fallback();
        });

        if (!owner) {
            const secret = 'v9-pr7-citation-fixture-secret';
            await register(url => url.pathname === '/api/owner/session', async route => {
                const request = route.request();
                if (request.method() === 'POST') {
                    unlockPayload = request.postDataJSON();
                    didUnlock = unlockPayload?.secret === secret;
                    return route.fulfill({ json: { success: didUnlock } });
                }
                if (didUnlock) return route.fulfill({ json: { success: true, data: { configured: true, unlocked: true } } });
                return route.fallback();
            });

            const action = await openFiling('AAPL', apple, 'Unlock to cite');
            const href = new URL(await action.getAttribute('href'), base);
            assert.equal(href.pathname, '/unlock');
            assert.ok(isFilingHandoff(new URL(href.searchParams.get('next'), base), 'AAPL', apple));
            await action.click();
            await page.getByRole('heading', { name: 'Open owner workspace' }).waitFor();
            await page.getByLabel('Access secret').fill(secret);
            await page.getByRole('button', { name: 'Unlock', exact: true }).click();
            await page.waitForURL(url => isFilingHandoff(url, 'AAPL', apple));
            await expectEditor(apple, '10-K');
            assert.deepEqual(unlockPayload, { secret });
            assert.deepEqual(saves, []);
            return;
        }

        const action = await openFiling('AAPL', apple, 'Cite this filing');
        await action.click();
        await page.waitForURL(url => isFilingHandoff(url, 'AAPL', apple));
        const editor = await expectEditor(apple, '10-K');
        assert.deepEqual(saves, []);
        await editor.getByLabel('Section, page, or location').fill('Risk factors, page 42');
        await editor.getByLabel('Exact verbatim excerpt').fill('Demand may vary in the next fiscal year.');
        await editor.getByRole('button', { name: 'Add to draft', exact: true }).click();
        await editor.getByText('Demand may vary in the next fiscal year.', { exact: true }).waitFor();
        assert.deepEqual(saves, []);
        await editor.getByRole('button', { name: 'Save citations', exact: true }).click();
        await editor.getByText(/Document citations saved with optimistic revision protection/).waitFor();
        assert.equal(saves.length, 1);
        const [update] = saves;
        assert.equal(update.path, '/api/research/watchlist/AAPL');
        assert.equal(update.method, 'PATCH');
        assert.equal(update.body.mode, 'evidence');
        assert.equal(update.body.revision, appleRecord.revision);
        assert.equal(update.body.whyInterested, appleRecord.whyInterested);
        assert.deepEqual(update.body.decisionJournal, appleRecord.decisionJournal);
        const citation = update.body.documentEvidence.citations.at(-1);
        assert.ok(citation.id.startsWith(`${apple.accessionNumber}:`));
        assert.equal(citation.captureMethod, 'sec-official');
        assert.equal(citation.sourceUrl, apple.sourceUrl);
        assert.equal(citation.publicationDate, apple.filingDate);

        const unsavedAction = await openFiling('NEWX', newIssuer, 'Save stock to cite');
        await unsavedAction.click();
        await page.waitForURL(url => isFilingHandoff(url, 'NEWX', newIssuer));
        await page.getByText(`${newIssuer.title} · SEC accession ${newIssuer.accessionNumber}`, { exact: true }).waitFor();
        assert.equal(await page.getByTestId('primary-document-evidence').count(), 0);
        assert.equal(saves.length, 1);
        await page.getByRole('button', { name: 'Save stock', exact: true }).click();
        await expectEditor(newIssuer, 'annual-report');
        assert.equal(saves.length, 2);
        const [, create] = saves;
        assert.equal(create.path, '/api/research/watchlist');
        assert.equal(create.method, 'POST');
        assert.ok(create.body.companyName);
        assert.deepEqual(create.body, { symbol: 'NEWX', market: 'US', companyName: create.body.companyName, saveOnly: true });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await expectEditor(newIssuer, 'annual-report');

        await page.goto(`${research('NEWX', 'evidence')}&filing=${apple.accessionNumber}`, { waitUntil: 'domcontentloaded' });
        await page.getByText(`SEC filing ${apple.accessionNumber} is unavailable for NEWX.`, { exact: true }).waitFor();
        assert.equal(await page.getByTestId('primary-document-evidence').count(), 0);
        assert.equal(saves.length, 2);
    } finally {
        for (const [pattern, handle] of routes) await page.unroute(pattern, handle);
    }
}
