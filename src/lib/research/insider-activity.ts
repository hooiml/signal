import { isSecAccessionNumber } from './sec-filing-selection';

type Owner = { cik: string; name: string; role: string; title: string };
type Filing = { accession: string; filed: string; form: string; source: string; owners: Owner[] };
type Transaction = {
    date: string | null; security: string; code: string; derivative: boolean; swap: boolean;
    direction: string; shares: number | null; price: number | null; amount: number | null;
    after: number | null; ownership: string;
};
type Activity = { filing: Filing; transaction: Transaction | null; label: string };
export type InsiderReport = {
    issuer: string; cik: string; first: string; last: string; rows: Activity[];
    buys: number; sells: number; insiders: number; incomplete: boolean;
};

const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
function secDate(value: string) {
    const parts = /^(\d{1,2})-([A-Z]{3})-(\d{4})$/.exec(value.toUpperCase());
    const iso = parts ? [parts[3], String(months.indexOf(parts[2]) + 1).padStart(2, '0'), parts[1].padStart(2, '0')].join('-') : value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const date = new Date(iso + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

function quantity(value: string) {
    return /^(?:\d+\.?\d*|\.\d+)$/.test(value) && Number(value) <= Number.MAX_SAFE_INTEGER ? Number(value) : null;
}

function identifier(value: string) {
    return /^\d{1,10}$/.test(value) && Number(value) > 0 ? String(Number(value)) : '';
}

// Read quarterly tables incrementally. Only the requested issuer's records survive each pass.
async function readTable(file: File, columns: string[], signal: AbortSignal,
    visit: (field: (key: string) => string) => void) {
    const reader = file.stream().pipeThrough(new TextDecoderStream('utf-8', { fatal: true })).getReader();
    const index = new Map<string, number>();
    let tail = '';
    try {
        while (true) {
            signal.throwIfAborted();
            const { value, done } = await reader.read();
            const lines = (tail + (value ?? '')).split('\n');
            tail = done ? '' : lines.pop()!;
            if (tail.length > 65536) throw new Error('Unexpected SEC row length.');
            for (const line of lines) {
                if (!line.trim()) continue;
                const cells = line.replace(/\r$/, '').split('\t');
                if (!index.size) {
                    cells.forEach((cell, i) => index.set(cell.trim().toUpperCase(), i));
                    if (index.size !== cells.length || ['ACCESSION_NUMBER', ...columns].some(key => !index.has(key))) {
                        throw new Error('Unexpected columns in ' + file.name + '. Choose the original SEC tab-separated files.');
                    }
                } else {
                    visit(key => {
                        const position = index.get(key);
                        return position === undefined ? '' : cells[position]?.trim() ?? '';
                    });
                }
            }
            if (done) break;
        }
        if (!index.size) throw new Error('Empty SEC file. Check the extracted tables.');
    } finally {
        await reader.cancel();
    }
}

function classify(filing: Filing, tx: Transaction | null) {
    if (filing.form.endsWith('/A')) return 'Amendment';
    if (!tx) return filing.form === '3' ? 'Initial ownership' : 'Filing only';
    if (tx.derivative) return 'Derivative';
    if (tx.swap) return 'Equity swap';
    if (tx.code === 'A') return 'Grant / acquisition';
    if (tx.code === 'G') return 'Gift';
    if (['C', 'M', 'O', 'X'].includes(tx.code)) return 'Exercise / conversion';
    if (tx.code === 'F') return 'Tax / exercise payment';
    if (tx.date && tx.shares && filing.form !== '3') {
        if (tx.code === 'P' && tx.direction === 'A') return 'Buy';
        if (tx.code === 'S' && tx.direction === 'D') return 'Sell';
    }
    return 'Other / unconfirmed';
}

export async function readInsiderActivity(files: File[], symbol: string, signal: AbortSignal): Promise<InsiderReport | null> {
    const tables = ['SUBMISSION', 'REPORTINGOWNER', 'NONDERIV_TRANS', 'DERIV_TRANS'].map(name => {
        const matches = files.filter(file => file.name.toUpperCase().replace(/\.(TSV|TXT)$/, '') === name);
        if (matches.length !== 1) throw new Error('Choose one copy of each of the four SEC tables from the same quarter.');
        return matches[0];
    });
    if (tables.some(file => file.size > 128 * 1024 * 1024)) throw new Error('Choose tables up to 128 MB each.');
    const filings = new Map<string, Filing>();
    const rows: Activity[] = [];
    const today = new Date().toISOString().slice(0, 10);
    let issuer = '', cik = '', incomplete = false;
    await readTable(tables[0], ['FILING_DATE', 'DOCUMENT_TYPE', 'ISSUERCIK', 'ISSUERNAME', 'ISSUERTRADINGSYMBOL'], signal, field => {
        if (field('ISSUERTRADINGSYMBOL').toUpperCase() !== symbol.toUpperCase()) return;
        const accession = field('ACCESSION_NUMBER');
        const filed = secDate(field('FILING_DATE'));
        const form = field('DOCUMENT_TYPE');
        const issuerId = identifier(field('ISSUERCIK'));
        if (!issuerId || !filed || filed > today || !isSecAccessionNumber(accession) || !/^[345](\/A)?$/.test(form) || filings.has(accession)) {
            throw new Error('Invalid or duplicate SEC submission for this ticker.');
        }
        if (cik && cik !== issuerId) throw new Error('Multiple issuer CIKs match this ticker. Check the original filings.');
        cik = issuerId;
        issuer = field('ISSUERNAME') || symbol;
        const source = `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll('-', '')}/${accession}-index.htm`;
        filings.set(accession, { accession, filed, form, source, owners: [] });
    });
    if (!filings.size) return null;

    await readTable(tables[1], ['RPTOWNERCIK', 'RPTOWNERNAME', 'RPTOWNER_RELATIONSHIP', 'RPTOWNER_TITLE'], signal, field => {
        const filing = filings.get(field('ACCESSION_NUMBER'));
        if (!filing) return;
        const id = identifier(field('RPTOWNERCIK'));
        if (!id || filing.owners.some(owner => owner.cik === id)) throw new Error('Invalid or duplicate reporting owner.');
        filing.owners.push({ cik: id, name: field('RPTOWNERNAME') || 'Name unavailable',
            role: field('RPTOWNER_RELATIONSHIP') || 'Role unavailable', title: field('RPTOWNER_TITLE') });
    });
    if ([...filings.values()].some(filing => !filing.owners.length)) throw new Error('Missing reporting owners. Check that all files are from the same quarter.');

    const seen = new Set<string>();
    const withTransactions = new Set<string>();
    for (const derivative of [false, true]) {
        const key = derivative ? 'DERIV_TRANS_SK' : 'NONDERIV_TRANS_SK';
        await readTable(tables[derivative ? 3 : 2], [key, 'TRANS_DATE', 'SECURITY_TITLE', 'TRANS_CODE', 'TRANS_SHARES',
            'TRANS_PRICEPERSHARE', 'TRANS_ACQUIRED_DISP_CD', 'SHRS_OWND_FOLWNG_TRANS', 'DIRECT_INDIRECT_OWNERSHIP',
            'EQUITY_SWAP_INVOLVED'], signal, field => {
            const filing = filings.get(field('ACCESSION_NUMBER'));
            if (!filing) return;
            const id = filing.accession + key + field(key);
            if (!/^\d+$/.test(field(key)) || seen.has(id)) throw new Error('Invalid or duplicate SEC transaction key.');
            seen.add(id);
            withTransactions.add(filing.accession);
            const shares = quantity(field('TRANS_SHARES'));
            const price = quantity(field('TRANS_PRICEPERSHARE'));
            const direction = field('TRANS_ACQUIRED_DISP_CD');
            const reportedDate = secDate(field('TRANS_DATE'));
            const date = reportedDate && reportedDate <= filing.filed ? reportedDate : null;
            const amount = derivative ? quantity(field('TRANS_TOTAL_VALUE'))
                : shares !== null && price !== null ? shares * price : null;
            const tx = { date, security: field('SECURITY_TITLE'), code: field('TRANS_CODE'), derivative, direction, shares, price,
                amount, swap: !['', '0', 'N', 'FALSE'].includes(field('EQUITY_SWAP_INVOLVED').toUpperCase()),
                after: quantity(field('SHRS_OWND_FOLWNG_TRANS')), ownership: field('DIRECT_INDIRECT_OWNERSHIP') };
            if (!date || shares === null || !['A', 'D'].includes(direction)) incomplete = true;
            rows.push({ filing, transaction: tx, label: classify(filing, tx) });
        });
    }
    for (const filing of filings.values()) {
        if (!withTransactions.has(filing.accession)) {
            rows.push({ filing, transaction: null, label: classify(filing, null) });
            if (filing.form === '4') incomplete = true;
        }
    }
    rows.sort((a, b) => b.filing.filed.localeCompare(a.filing.filed)
        || (b.transaction?.date ?? '').localeCompare(a.transaction?.date ?? ''));
    const trades = rows.filter(row => row.label === 'Buy' || row.label === 'Sell');
    const individuals = trades.filter(row => row.filing.owners.length === 1);
    return { issuer, cik, rows, incomplete, first: rows[rows.length - 1].filing.filed, last: rows[0].filing.filed,
        buys: trades.filter(row => row.label === 'Buy').length, sells: trades.filter(row => row.label === 'Sell').length,
        insiders: new Set(individuals.map(row => row.filing.owners[0].cik)).size };
}
