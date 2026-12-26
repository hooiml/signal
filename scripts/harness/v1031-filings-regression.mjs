import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { parseSecSubmissions } = load('src/lib/research/sec-filings.ts');
const { readRecentSecFilings } = load('src/lib/research/sec-filing-selection.ts');
const { filingHighlights, earlierPeriodicReport } = load('src/lib/research/sec-filing-events.ts');
const { filingsSinceReview } = load('src/lib/research/filings-since-review.ts');

const identity = { symbol: 'TEST', cik: '0000000001', issuer: 'Fixture' };
const forms = ['8-K/A', '10-Q/A', '8-K', '10-Q', '10-K/A', '20-F/A', '6-K/A', 'S-8/A'];
const recent = {
    form: forms,
    accessionNumber: forms.map((_, i) => '0000000001-26-00000' + i),
    filingDate: forms.map((_, i) => '2026-05-0' + (9 - i)),
    reportDate: forms.map(() => '2026-03-31'),
    primaryDocument: forms.map((_, i) => 'report-' + i + '.htm'),
    items: ['4.02, 2.02,9.01,2.02', '4.02', '4.01,5.01,5.02', '', '', '', '2.02', ''],
    acceptanceDateTime: forms.map(() => '2026-05-09T22:31:00Z'),
};
const parse = overrides => parseSecSubmissions({ filings: { recent: { ...recent, ...overrides } } }, identity);
const data = parse({});
const [notice, amendment, changes, original] = data.filings;
assert.deepEqual(data.filings.map(row => row.form), forms.slice(0, -1));
assert.deepEqual(data.filings.map(row => row.sourceKind),
    ['8-K', '10-Q', '8-K', '10-Q', '10-K', 'annual-report', 'exchange-announcement']);
assert.deepEqual(filingHighlights(notice), ['Amendment', 'Non-reliance notice · Item 4.02', 'Earnings results · Item 2.02']);
assert.deepEqual(notice.items, ['4.02', '2.02', '9.01']);
assert.deepEqual(filingHighlights(changes), ['Auditor change · Item 4.01', 'Change of control · Item 5.01',
    'Directors, officers or compensation · Item 5.02']);
assert.equal(notice.sourceUrl, 'https://www.sec.gov/Archives/edgar/data/1/000000000126000000/report-0.htm');
assert.match(notice.title, /8-K\/A filed 2026-05-09/);
assert.doesNotMatch(JSON.stringify(data), /22:31|acceptanceDateTime|announcementTime/);
assert.deepEqual(filingHighlights(amendment), ['Amendment']);
assert.equal(earlierPeriodicReport(amendment, data.filings), original);
assert.equal(earlierPeriodicReport(notice, data.filings), null);
assert.equal(earlierPeriodicReport(amendment, [original, { ...original, accessionNumber: '0000000001-26-000099' }]), null);
assert.equal(earlierPeriodicReport(amendment, [original, {
    ...original, accessionNumber: '0000000001-26-000099', filingDate: amendment.filingDate,
}]), null);
for (const override of [{ reportingPeriod: null }, { reportingPeriod: '2025-12-31' }, { filingDate: original.filingDate },
    { filingDate: '2026-05-01' }, { form: '10-K/A' }]) {
    assert.equal(earlierPeriodicReport({ ...amendment, ...override }, [original]), null);
}
for (const items of [undefined, ['2.02'], ...['', '12.02', '4.020', '2.02,bad', 2.02].map(code => forms.map(() => code))]) {
    assert.equal(parse({ items }).filings[0].items, null);
}
assert.throws(() => parse({ primaryDocument: forms.map(() => '../bad.htm') }));
assert.throws(() => parse({ filingDate: forms.map(() => '2026-02-29') }));
const extended = Object.fromEntries(Object.entries(recent).map(([key, values]) => [key, [...values, ...values]]));
extended.accessionNumber = extended.form.map((_, index) => '0000000001-26-' + String(index).padStart(6, '0'));
assert.equal(parse(extended).filings.length, 10);

const originalFetch = globalThis.fetch;
try {
    const read = async filings => {
        globalThis.fetch = async path => {
            assert.equal(path, '/api/research/filings/TEST');
            return Response.json({ success: true, data: { ...identity, filings } });
        };
        return readRecentSecFilings(identity.symbol, new AbortController().signal);
    };
    const result = await read(data.filings);
    assert.equal(result.status, 'ready');
    assert.deepEqual(result.filings, data.filings);
    assert.match(filingsSinceReview('US', { access: 'owner', todayUtc: '2026-05-10' },
        [{ reviewedAt: '2026-05-08T15:00:00Z' }], result), /^0 new filings/);
    assert.match(filingsSinceReview('US', { access: 'owner', todayUtc: '2026-05-10' },
        [{ reviewedAt: '2026-05-07T15:00:00Z' }], result), /on the review date/);
    const invalid = await read([{ ...notice, sourceUrl: original.sourceUrl }, { ...notice, form: '8-K/A/A' },
        { ...notice, items: ['2.02', '4.020'] }, { ...changes, items: undefined }, { ...original, items: ['2.02'] }]);
    assert.equal(invalid.hasInvalidRows, true);
    assert.deepEqual(invalid.filings.map(row => row.items), [null, null, null]);
    assert.deepEqual(invalid.filings.map(filingHighlights), [['Amendment'], [], []]);
} finally {
    globalThis.fetch = originalFetch;
}
console.log('V10.31 SEC filing regression passed');
