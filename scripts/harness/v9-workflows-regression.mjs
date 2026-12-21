import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { researchReadFixture } from './research-read-fixture.mjs';

for (const root of ['src/components/v9', 'src/components/shared']) {
    for (const file of readdirSync(root, { recursive: true })) {
        if (!/\.(?:tsx?|css)$/.test(file)) continue;
        const source = readFileSync(path.join(root, file), 'utf8');
        assert.doesNotMatch(source, /['"`](?:@\/components\/|(?:\.\.\/)+(?:components\/)?)v8\//,
            `${root}/${file} must use shared implementations instead of importing classic V8`);
    }
}

const { load } = researchReadFixture();
const { readDeviceStorage } = load('src/lib/device-storage.ts');
const { downloadPortfolioTemplate, PORTFOLIO_HOLDINGS_STORAGE_KEY } = load('src/lib/portfolio/holdings-client.ts');
const { buildCanonicalPortfolioCsvTemplate, parsePortfolioCsv, createPortfolioImportSnapshot } = load('src/lib/portfolio/holdings.ts');
const { findGlossaryTerm } = load('src/lib/learn/glossary.ts');
const { paletteComparePairs } = load('src/lib/research/palette-actions.ts');
const { comparisonListingKey } = load('src/lib/research/comparison-pins.ts');
const values = new Map();
globalThis.window = { localStorage: {
    get length() { return values.size; },
    key: index => [...values.keys()][index],
    getItem: key => values.get(key) ?? null,
} };

try {
    const summaries = () => Object.fromEntries(readDeviceStorage().map(({ id, summary }) => [id, summary?.empty]));
    const empty = { 'guest-research': true, holdings: true, 'picker-presets': true, 'picker-baskets': true, 'recent-tickers': true, 'signal-defaults': true };
    assert.deepEqual(summaries(), empty);
    values.set('signal.v9.recent-tickers.v1', '[]');
    values.set('signal.guest-research.v1.draft.example', 'unreadable');
    values.set('signal-dashboard-config', 'broken');
    assert.deepEqual(summaries(), { ...empty, 'guest-research': false, 'signal-defaults': undefined });
    values.clear();
    values.set('signal-dashboard-config', JSON.stringify({ market: 'MY', mode: 'standard', enableSocial: true }));
    values.set('signal.v9.recent-tickers.v1', JSON.stringify([{ symbol: '1155', market: 'MY', visitedAt: '2026-09-01T12:00:00.000Z' }]));
    const snapshot = createPortfolioImportSnapshot({ holdings: [], cashBalances: [] }, 'Fixture', '2026-09-01T12:00:00.000Z');
    values.set(PORTFOLIO_HOLDINGS_STORAGE_KEY, JSON.stringify(snapshot));
    assert.deepEqual(summaries(), { ...empty, holdings: false, 'recent-tickers': false, 'signal-defaults': false });
    const before = [...values];
    let downloaded;
    globalThis.document = { createElement(tag) {
        assert.equal(tag, 'a');
        return { click() {
            assert.equal(this.download, 'signal-portfolio-template.csv');
            downloaded = fetch(this.href).then(response => response.text());
        } };
    } };
    downloadPortfolioTemplate();
    const csv = await downloaded;
    assert.equal(csv, buildCanonicalPortfolioCsvTemplate());
    const preview = parsePortfolioCsv(csv);
    assert.deepEqual(preview.rejectedRows, []);
    assert.equal(preview.holdings.length, 1);
    assert.equal(preview.cashBalances.length, 1);
    assert.deepEqual([...values], before);
} finally {
    delete globalThis.document;
    delete globalThis.window;
}

assert.equal(findGlossaryTerm('market-score').view, 'market');
assert.equal(findGlossaryTerm('market-score').params.tab, 'evidence');
assert.equal(paletteComparePairs('Compare AAPL MSFT', [])[0].comparePeer, 'US:MSFT');
assert.equal(paletteComparePairs('compare AAPL 1155', [])[0].comparePeer, 'MY:1155');
const identity = (market, symbol) => comparisonListingKey({ market, symbol });
assert.equal(identity('MY', '1155'), identity('MY', '1155.KL'));
assert.notEqual(identity('MY', 'DUAL'), identity('US', 'DUAL'));
console.log('PASS device storage summaries, local template download and preview, score link and comparison identities.');
