import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { researchSnapshotFixture } from './research-read-fixture.mjs';

const { load } = isolatedSnapshot();
const { recoverClassShares } = load('src/lib/research/sec-class-shares.ts');
const { parseSecCompanyFacts } = load('src/lib/research/sec-edgar.ts');
const { selectSecValuationShares } = load('src/lib/research/valuation.ts');
const { secClassIssuers, secShareLabel } = load('src/lib/types/research-snapshot.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
process.env.SEC_USER_AGENT = 'Signal fixture fixture@example.invalid';

const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const period = day(-30), filed = day(-5), compact = period.replaceAll('-', '');
const accession = '0001628280-26-000001';
const quote = { observedAt: day(0) + 'T00:00:00Z', splitDates: [], splitCoverage: { startDate: day(-31), endDate: day(0) } };
const empty = parseSecCompanyFacts({ facts: { 'us-gaap': {} } });
const stale = { ...empty, shares: 123, metricProvenance: { ...empty.metricProvenance,
    shares: { secShare: { reportingDate: day(-300) } } } };
const common = ['us-gaap:CommonClassAMember', 'us-gaap:CommonClassBMember'];
const visa = ['us-gaap:CommonClassAMember', 'v:CommonClassB1Member', 'v:CommonClassB2Member', 'v:CommonClassB3Member',
    'us-gaap:CommonClassCMember', 'us-gaap:SeriesAPreferredStockMember', 'us-gaap:SeriesBPreferredStockMember',
    'us-gaap:SeriesCPreferredStockMember', null];

function filing(symbol, members) {
    const cik = secClassIssuers[symbol];
    const asConverted = symbol === 'V';
    const document = `${symbol.toLowerCase()}-${compact}.htm`;
    const recent = { form: ['10-Q'], filingDate: [filed], reportDate: [period], primaryDocument: [document],
        accessionNumber: [accession], isInlineXBRL: [1] };
    const xml = `<html xmlns:ix="http://www.xbrl.org/2013/inlineXBRL" xmlns:xbrli="http://www.xbrl.org/2003/instance"
        xmlns:xbrldi="http://xbrl.org/2006/xbrldi" xmlns:ixt="http://www.xbrl.org/inlineXBRL/transformation/2020-02-12"
        xmlns:dei="http://xbrl.sec.gov/dei/2026" xmlns:us-gaap="http://fasb.org/us-gaap/2026" xmlns:v="http://wwww.visa.com/${compact}">
        <ix:nonNumeric name="dei:EntityCentralIndexKey">${cik}</ix:nonNumeric>
        <ix:nonNumeric name="dei:TradingSymbol">${symbol}</ix:nonNumeric>
        <ix:nonNumeric name="dei:DocumentType">10-Q</ix:nonNumeric>
        <ix:nonNumeric name="dei:AmendmentFlag">FALSE</ix:nonNumeric>
        <ix:nonNumeric name="dei:DocumentPeriodEndDate">${new Date(period).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })}</ix:nonNumeric>
        <xbrli:unit id="s"><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unit>
        ${members.map((member, i) => `<xbrli:context id="c${i}"><xbrli:entity>
            <xbrli:identifier scheme="http://www.sec.gov/CIK">${cik}</xbrli:identifier>
            ${member ? `<xbrli:segment><xbrldi:explicitMember dimension="us-gaap:StatementClassOfStockAxis">${member}</xbrldi:explicitMember></xbrli:segment>` : ''}
            </xbrli:entity><xbrli:period><xbrli:instant>${asConverted ? period : day(-10)}</xbrli:instant></xbrli:period></xbrli:context>
            <ix:nonFraction contextRef="c${i}" unitRef="s" format="ixt:num-dot-decimal" scale="${asConverted ? 6 : 0}"
                decimals="${asConverted ? '-6' : 'INF'}" name="${asConverted ? 'v:SharesOutstandingAsConvertedBasis' : 'dei:EntityCommonStockSharesOutstanding'}">${member ? '101' : '809'}</ix:nonFraction>`).join('')}
        </html>`;
    return { xml, submissions: { cik, tickers: [symbol], filings: { recent } } };
}

function run(symbol, { members = symbol === 'V' ? visa : common, edit = xml => xml, metadata = {}, base = stale, status = 200 } = {}) {
    const { xml, submissions } = filing(symbol, members);
    Object.assign(submissions.filings.recent, metadata);
    const calls = [];
    const result = recoverClassShares(symbol, base, async (url, options) => {
        calls.push({ url, options });
        return url.includes('/submissions/') ? Response.json(submissions) : new Response(edit(xml), { status });
    });
    return { calls, result };
}

for (const symbol of ['MA', 'UPS', 'V']) {
    const { calls, result } = run(symbol, { base: symbol === 'UPS' ? empty : stale });
    const duplicate = run(symbol);
    const facts = await result;
    assert.deepEqual(await duplicate.result, facts);
    assert.equal(duplicate.calls.length, 0);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].options.signal, calls[1].options.signal);
    assert.ok(calls.every(({ options }) => options.redirect === 'error' && options.headers['User-Agent'] === process.env.SEC_USER_AGENT));
    assert.equal(facts.history, empty.history);
    assert.equal(facts.shares, symbol === 'V' ? 809_000_000 : 202);
    const share = facts.metricProvenance.shares.secShare;
    assert.equal(share.sourceUrl, calls[1].url);
    assert.equal(share.basis, symbol === 'V' ? 'as-converted' : 'outstanding');
    assert.equal(selectSecValuationShares(facts, quote).count, facts.shares);
    assert.equal(selectSecValuationShares(facts, { ...quote, splitDates: [filed] }).gap, 'split');
    assert.equal(selectSecValuationShares(facts, { ...quote, splitCoverage: null }).gap, 'split-coverage-unavailable');
    assert.equal(selectSecValuationShares(facts, { ...quote, observedAt: day(-6) + 'T00:00:00Z' }).gap, 'quote-before-share');
    const payload = structuredClone(researchSnapshotFixture);
    Object.assign(payload.data, { symbol, fundamentals: facts });
    Object.assign(payload.data.valuation, { shareCount: facts.shares, shareSource: share.source,
        shareDate: share.reportingDate, shareBasis: secShareLabel(share), secShare: structuredClone(share) });
    assert.equal(parseResearchSnapshotResponse(payload).valuation.shareCount, facts.shares);
    for (const mutate of [
        data => { data.symbol = 'OTHER'; },
        data => { data.valuation.shareBasis = 'SEC outstanding shares'; },
        data => { data.valuation.secShare.sourceUrl += '?other'; },
        data => { data.valuation.secShare.inline[symbol === 'V' ? 'millions' : 'classA']++; },
        data => { delete data.valuation.secShare.inline; },
    ]) {
        const invalid = structuredClone(payload);
        mutate(invalid.data);
        assert.throws(() => parseResearchSnapshotResponse(invalid));
    }
}
const fresh = { ...stale, metricProvenance: { shares: { secShare: { reportingDate: period, filedDate: filed } } } };
const skipped = run('MA', { base: fresh });
assert.equal(await skipped.result, fresh);
assert.equal(skipped.calls.length, 0);
const unsupported = run('OTHER');
assert.equal(await unsupported.result, stale);
assert.equal(unsupported.calls.length, 0);
for (const options of [
    { members: common.slice(0, 1) }, { members: [...common, 'us-gaap:CommonClassCMember'] },
    { members: [...common, null] }, { members: [...common, common[0]] },
    { status: 403 }, { edit: xml => xml.slice(0, -10) }, { edit: xml => xml + ' '.repeat(5_000_000) },
    ...[['xbrli:shares', 'xbrli:pure'], ['StatementClassOfStockAxis', 'OtherAxis'], [day(-10), day(-11)],
        ['scale="0"', 'scale="6"'], ['scale="0"', 'sign="-" scale="0"'], ['>101<', '>10,1<'],
        ['>101<', '>9007199254740991<'], ['id="c1"', 'id="c0"'], ['contextRef="c1"', 'contextRef="missing"'],
        ['0001141391', '0001090727'], ['>10-Q<', '>10-K<'], ['>MA<', '>UPS<'], ['>FALSE<', '>TRUE<'],
    ].map(([from, to]) => ({ edit: xml => xml.replace(from, to) })),
]) {
    const facts = await run('MA', options).result;
    assert.equal(facts.shares, null);
    assert.equal(facts.metricProvenance.shares.secShare, undefined);
    assert.equal(facts.balanceSheet, empty.balanceSheet);
}
for (const metadata of [{ form: ['10-Q/A'] }, { reportDate: [day(-200)] }, { filingDate: [day(1)] },
    { accessionNumber: ['bad'] }, { primaryDocument: ['../other.htm'] }, { isInlineXBRL: [0] }]) {
    const { result, calls } = run('UPS', { metadata });
    assert.equal((await result).shares, null);
    assert.equal(calls.length, 1);
}
for (const members of [visa.slice(0, -1), [...visa, null], visa.slice(1), common]) {
    assert.equal((await run('V', { members }).result).shares, null);
}
assert.equal((await run('V', { edit: xml => xml.replace('>809<', '>900<') }).result).shares, null);
console.log('SEC class shares passed for issuer identity, complete classes, converted totals, bounds, provenance and split guards.');
