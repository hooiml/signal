// Synthetic rows with the SEC column names used by the importer.
export function insiderTables(ticker = 'AAPL') {
    const accession = i => '0000123456-26-00000' + i;
    const table = (name, header, rows) => ({
        name: name + '.tsv',
        text: ['ACCESSION_NUMBER\t' + header.split(' ').join('\t'),
            ...rows.map(([id, ...values]) => [accession(id), ...values].join('\t'))].join('\r\n'),
    });
    const tx = 'SECURITY_TITLE TRANS_DATE TRANS_CODE EQUITY_SWAP_INVOLVED TRANS_SHARES TRANS_PRICEPERSHARE TRANS_ACQUIRED_DISP_CD SHRS_OWND_FOLWNG_TRANS DIRECT_INDIRECT_OWNERSHIP';
    return [
        table('SUBMISSION', 'FILING_DATE DOCUMENT_TYPE ISSUERCIK ISSUERNAME ISSUERTRADINGSYMBOL', [
            [1, '09-MAY-2026', '4', '0000320193', 'Example Inc', ticker],
            [2, '08-MAY-2026', '5', '320193', 'Example Inc', ticker],
            [3, '10-MAY-2026', '4/A', '320193', 'Example Inc', ticker],
            [4, '03-APR-2026', '3', '320193', 'Example Inc', ticker],
            [5, '04-APR-2026', '4', '320193', 'Example Inc', ticker],
            [6, '07-MAY-2026', '4', '1234', 'Other', 'OTHER'],
        ]),
        table('REPORTINGOWNER', 'RPTOWNERCIK RPTOWNERNAME RPTOWNER_RELATIONSHIP RPTOWNER_TITLE', [
            [1, '001', 'Alex Cross', 'OFFICER', 'CFO'],
            [2, '2', 'M. Tan', 'DIRECTOR', ''],
            [3, '1', 'Alex Cross', 'OFFICER', 'CFO'],
            [4, '1', 'Alex Cross', 'OFFICER', 'CFO'],
            [5, '3', 'Example trust', 'TENPERCENTOWNER', ''],
            [5, '4', 'P. Lee', 'OTHER', ''],
        ]),
        table('NONDERIV_TRANS', 'NONDERIV_TRANS_SK ' + tx, [
            [1, 1, 'Common stock', '07-MAY-2026', 'P', 0, 25, 12.5, 'A', 125, 'D'],
            [2, 1, 'Common stock', '2026-02-28', 'S', 'N', 5, '', 'D', 0, 'I'],
            [3, 1, 'Common stock', '07-MAY-2026', 'P', 0, 26, 12.5, 'A', 126, 'D'],
            [5, 1, 'Class B', '01-APR-2026', 'P', 0, 10, 2, 'A', 10, 'I'],
            ...['A', 'G', 'M', 'F', 'S', 'J'].map((code, i) =>
                [1, i + 2, 'Common stock', '06-MAY-2026', code, code === 'S' ? 1 : 0, 3, 0, 'D', 100, 'D']),
            [6, 1, 'Other stock', '06-MAY-2026', 'S', 0, 900, 1, 'D', 0, 'D'],
        ]),
        table('DERIV_TRANS', 'DERIV_TRANS_SK ' + tx + ' TRANS_TOTAL_VALUE', [
            [2, 1, 'Stock option', '05-MAY-2026', 'P', 0, 2, 5, 'A', 6, 'D', 1000],
        ]),
    ];
}
