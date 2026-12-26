// Local-only reader for extracted SEC N-PORT quarters. See docs/V10_42.md.
import { createReadStream } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const ticker = /^[A-Z][A-Z0-9.-]{0,19}$/;
const isin = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
const today = new Date().toISOString().slice(0, 10);
const header = 'fund_market,fund_symbol,currency,as_of,source,reference,market,symbol,weight,unit';

function date(value) {
    const named = /^(\d{1,2})-([A-Z]{3})-(\d{4})$/i.exec(value);
    if (named) {
        const month = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ').indexOf(named[2].toUpperCase()) + 1;
        value = [named[3], String(month).padStart(2, '0'), named[1].padStart(2, '0')].join('-');
    }
    if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value))
        || new Date(value).toISOString().slice(0, 10) !== value || value > today) throw new Error('Invalid or future report or filing date.');
    return value;
}

async function table(directory, name, columns, visit) {
    const files = (await readdir(directory)).filter(file => [name + '.TSV', name + '.TXT'].includes(file.toUpperCase()));
    if (files.length !== 1) throw new Error('Expected one ' + name + '.tsv in ' + directory);
    const input = createReadStream(join(directory, files[0]), { encoding: 'utf8' });
    const lines = createInterface({ input, crlfDelay: Infinity });
    let fields, indexes;
    let lineNumber = 0;
    try {
        for await (const line of lines) {
            lineNumber++;
            if (!line) continue;
            const cells = line.split('\t');
            if (!fields) {
                fields = cells.map(cell => cell.trim().toUpperCase());
                indexes = columns.map(key => fields.indexOf(key));
                if (indexes.includes(-1) || new Set(fields).size !== fields.length) throw new Error(name + ' requires unique columns including ' + columns.join(', '));
                continue;
            }
            if (cells.length !== fields.length) throw new Error(name + ' invalid field count at line ' + lineNumber);
            visit(...indexes.map(i => cells[i].trim()));
        }
        if (!fields) throw new Error('Empty table ' + name);
    } finally {
        input.destroy();
    }
}

async function directoryRows(folder, name, columns) {
    const { fields, data } = JSON.parse(await readFile(join(folder, name + '.json'), 'utf8'));
    const indexes = columns.map(column => fields.indexOf(column));
    if (indexes.includes(-1) || !Array.isArray(data)) throw new Error('Invalid SEC directory ' + name);
    return data.map(row => indexes.map(index => row[index]));
}

async function mappings(folder, symbols) {
    const funds = new Map();
    const classes = await directoryRows(folder, 'company_tickers_mf', ['seriesId', 'classId', 'symbol']);
    for (const symbol of symbols) {
        const matches = classes.filter(row => row[2] === symbol);
        const [series, share] = matches[0] ?? [];
        if (!ticker.test(symbol) || matches.length !== 1 || !/^S\d{9}$/.test(series) || !/^C\d{9}$/.test(share)
            || funds.has(series)) throw new Error('Select one unique SEC class per series. Check ' + symbol);
        funds.set(series, { symbol, series, share });
    }
    const listings = new Map();
    for (const [symbol, exchange] of await directoryRows(folder, 'company_tickers_exchange', ['ticker', 'exchange'])) {
        if (typeof symbol !== 'string' || !ticker.test(symbol)) continue;
        listings.set(symbol, !listings.has(symbol) && ['Nasdaq', 'NYSE', 'CBOE', 'TXSE'].includes(exchange));
    }
    const verified = new Map();
    const local = await readFile(join(folder, 'verified-isins.json'), 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return '[]';
    });
    for (const [id, symbol] of JSON.parse(local)) {
        if (!isin.test(id) || !listings.get(symbol) || verified.has(id)) throw new Error('Check duplicate or invalid verified ISINs and US listings.');
        verified.set(id, symbol);
    }
    return { funds, listings, verified };
}

async function selectFilings(directories, asOf, funds) {
    const latest = new Map();
    for (const directory of directories) {
        const selected = new Map();
        await table(directory, 'FUND_REPORTED_INFO', ['ACCESSION_NUMBER', 'SERIES_ID'], (accession, series) => {
            if (!funds.has(series)) return;
            if (selected.has(accession)) throw new Error('Duplicate fund accession.');
            selected.set(accession, funds.get(series));
        });
        await table(directory, 'SUBMISSION', ['ACCESSION_NUMBER', 'SUB_TYPE', 'REPORT_DATE', 'FILING_DATE'], (accession, type, report, filed) => {
            const fund = selected.get(accession);
            if (!fund || !/^N-?PORT-P(\/A)?$/i.test(type) || date(report) !== asOf) return;
            const filingDate = date(filed);
            if (!/^\d{10}-\d{2}-\d{6}$/.test(accession) || filingDate < asOf) throw new Error('Invalid filing metadata for ' + fund.symbol);
            const rank = filingDate + (type.toUpperCase().endsWith('/A') ? '1' : '0');
            const prior = latest.get(fund.series);
            if (prior?.rank === rank) prior.ambiguous = true;
            if (!prior || rank > prior.rank) latest.set(fund.series, { ...fund, directory, rank, filingDate, accession, weights: new Map(), total: 0n, skipped: 0 });
        });
    }
    for (const [series, fund] of funds) {
        if (!latest.has(series)) throw new Error('No public report for ' + fund.symbol + ' on ' + asOf + '. Check the filing quarter.');
        if (latest.get(series).ambiguous) throw new Error('Ambiguous same-day filings for ' + fund.symbol);
    }
    return Array.from(funds.keys(), series => latest.get(series));
}

// Preserve the SEC's 12 decimal places until after summing all lots for a listing.
function points(raw) {
    if (!/^-?(?:\d{1,24}(?:\.\d{0,12})?|\.\d{1,12})$/.test(raw)) throw new Error('Invalid PERCENTAGE.');
    const [whole, fraction = ''] = raw.split('.');
    return BigInt(whole + fraction.padEnd(12, '0'));
}

async function extract(directory, filings, { listings, verified }) {
    const byAccession = new Map(filings.map(fund => [fund.accession, fund]));
    const holdings = new Map();
    await table(directory, 'FUND_REPORTED_HOLDING',
        ['ACCESSION_NUMBER', 'HOLDING_ID', 'PERCENTAGE', 'ASSET_CAT', 'PAYOFF_PROFILE', 'CURRENCY_CODE', 'INVESTMENT_COUNTRY'],
        (accession, id, raw, asset, payoff, currency, country) => {
            const fund = byAccession.get(accession);
            if (!fund) return;
            if (!/^\d+$/.test(id) || holdings.has(id)) throw new Error('Missing or ambiguous holding ID.');
            const weight = raw ? points(raw) : 0n;
            if (weight <= 0n) fund.skipped++;
            else fund.total += weight;
            const eligible = weight > 0n && asset === 'EC' && payoff.toUpperCase() === 'LONG' && currency === 'USD';
            holdings.set(id, { fund, weight, eligible, country, symbols: new Set(), ids: new Set() });
        });
    await table(directory, 'IDENTIFIERS', ['HOLDING_ID', 'IDENTIFIER_TICKER', 'IDENTIFIER_ISIN'], (id, symbol, code) => {
        const row = holdings.get(id);
        if (!row?.eligible) return;
        if (symbol) row.symbols.add(symbol.toUpperCase());
        if (code) row.ids.add(code.toUpperCase());
    });
    for (const { fund, weight, eligible, country, symbols, ids } of holdings.values()) {
        if (weight <= 0n) continue;
        const [reported] = symbols;
        const [code] = ids;
        const mapped = verified.get(code);
        // A ticker alone cannot disambiguate a foreign listing or contradictory identifiers.
        let key = 'UNMAPPED,OTHER';
        if (eligible && symbols.size <= 1 && ids.size <= 1 && (!mapped || !reported || mapped === reported)) {
            const domestic = country === 'US' && (!code || (isin.test(code) && code.startsWith('US')));
            const symbol = mapped ?? (domestic && listings.get(reported) ? reported : null);
            if (symbol && symbol !== fund.symbol) key = 'US,' + symbol;
        }
        fund.weights.set(key, (fund.weights.get(key) ?? 0n) + weight);
    }
}

async function main([folder, report, requested, output, ...directories]) {
    if (!directories.length || !output.endsWith('.csv')) throw new Error('Usage: node scripts/v1042-nport.mjs refs YYYY-MM-DD FUND1,FUND2 output.csv quarter [quarter ...]');
    const asOf = date(report);
    const symbols = requested.toUpperCase().split(',');
    if (symbols.length > 100) throw new Error('Select up to 100 funds.');
    const refs = await mappings(folder, symbols);
    const filings = await selectFilings(directories, asOf, refs.funds);
    for (const directory of new Set(filings.map(fund => fund.directory))) {
        await extract(directory, filings.filter(fund => fund.directory === directory), refs);
    }
    const lines = [header];
    for (const fund of filings) {
        if (fund.total > 100_000_000_000_000n) throw new Error(fund.symbol + ' exceeds 100% positive weights. Cannot represent this portfolio.');
        const reference = [fund.series, fund.share, fund.accession, 'filed', fund.filingDate].join(' ');
        let mapped = 0;
        for (const [key, weight] of fund.weights) {
            const micro = Number(weight / 1_000_000n);
            if (!micro) continue;
            if (key.startsWith('US,')) mapped += micro;
            lines.push(['US', fund.symbol, 'USD', asOf, 'n-port', reference, key, (micro / 1e6).toFixed(6), 'pct'].join(','));
        }
        if (!mapped) throw new Error('No eligible mapped holdings for ' + fund.symbol + '. Check identifiers and local references.');
        console.log(fund.symbol, reference, mapped / 1e6 + '% mapped,', fund.skipped, 'nonpositive or blank weights excluded.');
    }
    const csv = lines.join('\n') + '\n';
    if (lines.length > 10001 || Buffer.byteLength(csv) > 1_000_000) throw new Error('Output exceeds ETF CSV limits. Select fewer funds.');
    await writeFile(output, csv, { flag: 'wx' });
}

main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
