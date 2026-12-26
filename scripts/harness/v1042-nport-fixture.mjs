import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Synthetic SEC-shaped inputs only. Both the offline harness and browser exercise the actual CLI.
export async function nportFixture(check) {
    const work = resolve('work');
    const created = await mkdir(work, { recursive: true });
    const root = await mkdtemp(join(work, 'v1042-'));
    try {
        const save = (name, data) => writeFile(join(root, name), data);
        const fields = ['cik', 'seriesId', 'classId', 'symbol'];
        const data = [[1, 'S000000001', 'C000000001', 'DEMOETF'], [2, 'S000000002', 'C000000002', 'NEXT']];
        await save('company_tickers_mf.json', JSON.stringify({ fields, data }));
        await save('company_tickers_exchange.json', JSON.stringify({
            fields: ['cik', 'name', 'ticker', 'exchange'],
            data: ['DEMOA', 'DEMOB', 'NEXT', 'DUPE', 'DUPE'].map((symbol, i) => [i, 'Synthetic', symbol, 'NYSE']),
        }));
        await save('verified-isins.json', JSON.stringify([['ZZ0000000001', 'DEMOB']]));
        const tsv = (name, rows) => save(name + '.tsv', '\uFEFF' + rows.map(row => row.join('\t')).join('\r\n'));
        const acc = n => '0000000001-25-00000' + n;
        await tsv('SUBMISSION', [
            ['ACCESSION_NUMBER', 'SUB_TYPE', 'REPORT_DATE', 'FILING_DATE', 'REPORT_ENDING_PERIOD'],
            [acc(1), 'NPORT-P', '2025-03-31', '2025-05-27', '2025-12-31'],
            [acc(2), 'NPORT-P/A', '31-MAR-2025', '29-MAY-2025', '2025-12-31'],
            [acc(3), 'NPORT-P', '2025-03-31', '2025-05-28', '2025-12-31'],
            [acc(4), 'NPORT-P', '2024-12-31', '2025-02-26', '2025-12-31'],
            [acc(5), 'NT NPORT-P', '2025-03-31', '2025-05-30', '2025-12-31'],
        ]);
        await tsv('FUND_REPORTED_INFO', [['ACCESSION_NUMBER', 'SERIES_ID'], ...[1, 2, 3, 4, 5].map(n => [acc(n), data[n === 3 ? 1 : 0][1]])]);
        const lots = [
            ['ACCESSION_NUMBER', 'HOLDING_ID', 'PERCENTAGE', 'ASSET_CAT', 'PAYOFF_PROFILE', 'CURRENCY_CODE', 'INVESTMENT_COUNTRY', 'ISSUER_CUSIP'],
            [acc(1), 1, 88, 'EC', 'Long', 'USD', 'US', 'OMIT-ME'],
            [acc(2), 2, '10.000000000001', 'EC', 'Long', 'USD', 'US', 'OMIT-ME'],
            [acc(2), 3, '2.499999999999', 'EC', 'Long', 'USD', 'US', ''],
            [acc(2), 4, 20, 'EC', 'Long', 'USD', 'CA', ''],
            [acc(2), 5, 5, 'EC', 'Long', 'USD', 'US', ''],
            [acc(2), 6, 6, 'EC', 'Long', 'USD', 'US', ''],
            [acc(2), 7, 7, 'DE', 'Long', 'USD', 'US', ''],
            [acc(2), 8, 8, 'EC', 'Long', 'USD', 'US', ''],
            [acc(2), 9, 9, 'EC', 'Long', 'USD', 'US', ''],
            [acc(2), 10, -1, 'EC', 'Short', 'USD', 'US', ''],
            [acc(2), 11, 10, 'EC', 'Long', 'USD', 'US', ''],
            [acc(3), 12, 10, 'EC', 'Long', 'USD', 'US', ''],
            [acc(4), 13, 9.5, 'EC', 'Long', 'USD', 'US', ''],
        ];
        await tsv('FUND_REPORTED_HOLDING', lots);
        await tsv('IDENTIFIERS', [
            ['HOLDING_ID', 'IDENTIFIER_TICKER', 'IDENTIFIER_ISIN'],
            [1, 'DEMOA', ''], [2, 'DEMOA', ''], [2, 'DEMOA', ''], [3, 'demoa', ''], [4, '', 'ZZ0000000001'],
            [5, 'DUPE', ''], [6, 'DEMOA', ''], [6, 'DEMOB', ''], [7, 'DEMOA', ''], [8, 'UNKNOWN', ''],
            [9, 'DEMOA', 'ZZ0000000001'], [10, 'DEMOA', ''], [11, 'NEXT', ''], [12, 'DEMOA', ''], [13, 'DEMOA', ''],
        ]);
        const run = (name, date = '2025-03-31', symbols = 'DEMOETF,NEXT') => execFileSync(process.execPath,
            ['scripts/v1042-nport.mjs', root, date, symbols, join(root, name + '.csv'), root], { encoding: 'utf8', stdio: 'pipe' });
        const log = run('latest');
        run('earlier', '2024-12-31', 'DEMOETF');
        const latest = await readFile(join(root, 'latest.csv'), 'utf8');
        const earlier = await readFile(join(root, 'earlier.csv'), 'utf8');
        await check({ latest, earlier, log, run, tsv, lots });
    } finally {
        if (resolve(root, '..') !== work) throw new Error('Unexpected fixture path');
        await rm(root, { recursive: true });
        if (created) await rmdir(work).catch(error => { if (error.code !== 'ENOTEMPTY') throw error; });
    }
}
