import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { insiderTables } from './v1043-fixture.mjs';

const { load } = isolatedSnapshot();
const { readInsiderActivity } = load('src/lib/research/insider-activity.ts');
const { readRecentSecFilings } = load('src/lib/research/sec-filing-selection.ts');
const read = (tables, signal = new AbortController().signal) =>
    readInsiderActivity(tables.map(({ name, text }) => new File([text], name)), 'AAPL', signal);
const modified = (index, transform) => {
    const tables = insiderTables();
    tables[index].text = transform(tables[index].text);
    return tables;
};
const report = await read(insiderTables('aapl').reverse());
const originalFetch = globalThis.fetch;
try {
    const discover = (symbol, cik) => {
        globalThis.fetch = async () => Response.json({ success: true, data: { symbol, cik, filings: [] } });
        return readRecentSecFilings('AAPL', new AbortController().signal);
    };
    const discovery = await discover('AAPL', '0000320193');
    assert.equal(discovery.symbol, 'AAPL');
    assert.equal(discovery.cik, report.cik);
    assert.equal((await discover('OTHER', '0000320193')).status, 'degraded');
    assert.equal((await discover('AAPL', '0000000000')).status, 'degraded');
} finally {
    globalThis.fetch = originalFetch;
}
assert.deepEqual([report.cik, report.first, report.last, report.buys, report.sells, report.insiders, report.incomplete],
    ['320193', '2026-04-03', '2026-05-10', 2, 1, 2, false]);
assert.equal(report.rows.length, 12);
const row = label => report.rows.find(item => item.label === label);
const buy = row('Buy');
assert.equal(buy.filing.source, 'https://www.sec.gov/Archives/edgar/data/320193/000012345626000001/0000123456-26-000001-index.htm');
assert.deepEqual(buy.filing.owners, [{ cik: '1', name: 'Alex Cross', role: 'OFFICER', title: 'CFO' }]);
assert.deepEqual(buy.transaction, { date: '2026-05-07', security: 'Common stock', code: 'P', derivative: false,
    direction: 'A', shares: 25, price: 12.5, amount: 312.5, swap: false, after: 125, ownership: 'D' });
assert.equal(row('Sell').filing.owners[0].role, 'DIRECTOR');
assert.equal(row('Sell').transaction.after, 0);
assert.equal(row('Sell').transaction.amount, null);
assert.equal(row('Sell').transaction.ownership, 'I');
assert.equal(row('Derivative').transaction.amount, 1000);
assert.equal(row('Initial ownership').transaction, null);
assert.equal(row('Amendment').filing.form, '4/A');
for (const label of ['Gift', 'Grant / acquisition', 'Exercise / conversion', 'Tax / exercise payment', 'Equity swap', 'Other / unconfirmed']) {
    assert.ok(row(label), label);
}
assert.equal(report.rows.filter(item => item.filing.owners.length > 1).length, 1);
assert.equal(await read(insiderTables('ZZZZ')), null);
const streamed = await read(modified(1, text => '\uFEFF' + text.replace('M. Tan', 'Á. Tan')
    .replace('\r\n', '\r\n' + '0000123456-26-000006\t55\tUnrelated\tDIRECTOR\t\r\n'.repeat(4000))));
assert.equal(streamed.rows.find(r => r.label === 'Sell').filing.owners[0].name, 'Á. Tan');
assert.equal((await read(modified(2, text => text.replace('07-MAY-2026', '31-FEB-2026')))).buys, 1);
const late = await read(modified(2, text => text.replace('2026-02-28', '2026-05-09')));
assert.equal(late.sells, 0);
assert.equal(late.incomplete, true);
assert.equal(late.rows.find(row => row.transaction?.code === 'S' && !row.transaction.swap).transaction.date, null);
assert.equal((await read(modified(2, text => text.replace('2026-02-28', '2026-05-08')))).sells, 1);
await assert.rejects(read(modified(0, text => text.replace('09-MAY-2026', '09-MAY-9999'))), /submission/);
assert.equal((await read(modified(2, text => text.replace('\t25\t', '\tNaN\t')))).incomplete, true);
assert.equal((await read(modified(2, text => text.replace('\tA\t125', '\tD\t125')))).buys, 1);
assert.equal((await read(modified(2, text => text.replace('12.5', '-5')))).rows.find(r => r.label === 'Buy').transaction.amount, null);
assert.equal((await read(modified(1, text => text.replace('\t2\tM. Tan', '\t1\tM. Tan')))).insiders, 1);
await assert.rejects(read(insiderTables().slice(1)), /four SEC/);
await assert.rejects(read([...insiderTables(), insiderTables()[1]]), /four SEC/);
await assert.rejects(read(modified(0, text => text.replace('0000320193', '99'))), /Multiple issuer/);
await assert.rejects(read(modified(0, text => text.replace('0000123456', '../invalid'))), /submission/);
await assert.rejects(read(modified(1, text => text.replace('26-000001', '26-000009'))), /Missing reporting/);
await assert.rejects(read(modified(2, text => text.replace('TRANS_DATE', 'BAD'))), /columns/);
await assert.rejects(read(modified(2, text => text + '\n' + text.split('\r\n')[1])), /duplicate SEC transaction/);
await assert.rejects(read(insiderTables(), AbortSignal.abort()), { name: 'AbortError' });
console.log('V10.43 offline insider activity checks passed');
