'use client';

import { useMemo, useRef, useState } from 'react';
import { buildEtfExposure, compareEtfWeights, etfAccounts, etfSample, parseEtfCsv, type EtfImport } from '@/lib/portfolio/etf-exposure';
import { portfolioImportLimits, type PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-workspace.module.css';
import ui from './v10-etf.module.css';

const sampleUrl = 'data:text/csv;charset=utf-8,' + encodeURIComponent(etfSample);
const weight = (value?: number) => value === undefined ? '—' : value + '%';

function FundComparison({ file }: { readonly file: EtfImport }) {
    const input = useRef<HTMLInputElement>(null);
    const keys = Array.from(file.funds.keys());
    const [fund, setFund] = useState(keys[0]);
    const [peer, setPeer] = useState(keys[1] ?? '');
    const [earlier, setEarlier] = useState<EtfImport | null>(null);
    const [reading, setReading] = useState(false);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const comparison = useMemo(() => compareEtfWeights(file, fund, peer, earlier), [file, fund, peer, earlier]);
    const query = search.trim().toUpperCase();
    const rows = comparison.rows.filter(row => row.target.includes(query));
    if (query) rows.sort((a, b) => Number(b.target === query) - Number(a.target === query));

    async function readEarlier(csv: File) {
        setReading(true);
        setError('');
        try {
            if (csv.size > portfolioImportLimits.maxFileBytes) throw new Error('Choose a CSV up to 1 MB.');
            const next = parseEtfCsv(await csv.text(), file.today);
            if (next.asOf >= file.asOf) throw new Error('Choose an earlier holdings date.');
            setEarlier(next);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not read this CSV.');
        } finally {
            setReading(false);
        }
    }

    return <details className={ui.compare}>
        <summary>Compare fund weights and earlier holdings</summary>
        <div className={ui.actions}>
            <label>Fund <select value={fund} onChange={event => {
                if (event.target.value === peer) setPeer(fund);
                setFund(event.target.value);
                setSearch('');
            }}>{keys.map(key => <option key={key}>{key}</option>)}</select></label>
            {keys.length > 1 && <label>Compare with <select value={peer} onChange={event => setPeer(event.target.value)}>
                {keys.filter(key => key !== fund).map(key => <option key={key}>{key}</option>)}
            </select></label>}
            <input hidden type="file" ref={input} accept=".csv,text/csv" aria-label="Earlier holdings CSV" onChange={event => {
                const csv = event.target.files?.[0];
                event.target.value = '';
                if (csv) void readEarlier(csv);
            }} />
            <button className={styles.ghostBtn} type="button" disabled={reading} onClick={() => input.current?.click()}>
                {reading ? 'Reading…' : earlier ? 'Replace earlier CSV' : 'Add earlier CSV'}
            </button>
            {earlier && <button type="button" className={styles.ghostBtn} disabled={reading} onClick={() => {
                setEarlier(null);
                setError('');
            }}>Remove earlier CSV</button>}
        </div>
        {error && <p role="alert" className={ui.warning}>{error} {earlier && 'Keeping the previous comparison.'}</p>}
        <p>{file.asOf} · {fund} · {weight(comparison.fund.mapped)} mapped · {comparison.fund.reference}</p>
        {comparison.other && <>
            <p>{file.asOf} · {peer} · {weight(comparison.other.mapped)} mapped · {comparison.other.reference}</p>
            <strong>{comparison.overlap}% mapped overlap · {comparison.shared} shared {comparison.shared === 1 ? 'listing' : 'listings'}</strong>
            <p>Sum of the smaller weights for each shared listing. Unmapped or missing holdings could increase overlap.</p>
        </>}
        {earlier && <p>Earlier holdings · {earlier.asOf} · {comparison.prior
            ? fund + ' · ' + weight(comparison.prior.mapped) + ' mapped · ' + comparison.prior.reference
            : comparison.issue}</p>}
        <p>Historical weights only. A dash means no comparable weight. Changes use percentage points and exclude missing listings.</p>
        <div className={ui.actions}>
            <label>Filter weights <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Market or symbol" /></label>
        </div>
        {!rows.length && <p>No matching mapped listings.</p>}
        {rows.slice(0, 10).map(row => <div className={ui.row} key={row.target}>
            <strong>{row.target}</strong>
            <span>{fund}<b>{weight(row.current)}</b></span>
            {comparison.other && <span>{peer}<b>{weight(row.across)}</b></span>}
            {comparison.prior && <span>Earlier<b>{weight(row.before)}</b></span>}
            {comparison.prior && <p>{fund} change · {row.change === null ? '—' : (row.change > 0 ? '+' : '') + row.change + ' pp'}</p>}
        </div>)}
        {rows.length > 10 && <p>First 10 of {rows.length} listings. Filter by full listing to find others.</p>}
    </details>;
}

export function V10EtfExposure({ positions, quotes }: {
    readonly positions: readonly PortfolioReconciledHolding[];
    readonly quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<EtfImport | null>(null);
    const [revision, setRevision] = useState(0);
    const [error, setError] = useState('');
    const [reading, setReading] = useState(false);
    const [account, setAccount] = useState('');
    const [search, setSearch] = useState('');
    const accounts = useMemo(() => etfAccounts(positions), [positions]);
    const selected = accounts.has(account) ? account : Array.from(accounts.keys())[0];
    const group = accounts.get(selected)!;
    const report = useMemo(() => file && buildEtfExposure(file, group, quotes), [file, group, quotes]);
    const format = new Intl.NumberFormat('en', { style: 'currency', currency: group[0].holding.currency });
    const money = (value: number | null) => value === null ? '—' : format.format(value);
    const query = search.trim().toUpperCase();
    const filtered = report?.rows.filter(row => row.target.includes(query)) ?? [];
    if (query) filtered.sort((a, b) => Number(b.target === query) - Number(a.target === query));

    async function importFile(csv: File) {
        setReading(true);
        setError('');
        try {
            if (csv.size > portfolioImportLimits.maxFileBytes) throw new Error('Choose a CSV up to 1 MB.');
            const next = parseEtfCsv(await csv.text(), new Date().toISOString().slice(0, 10));
            setFile(next);
            setRevision(value => value + 1);
            setSearch('');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not read this CSV.');
        } finally {
            setReading(false);
        }
    }

    return <section className={ui.panel} aria-label="ETF look-through">
        <div className={styles.factorHead}>
            <div>
                <h2>ETF look-through</h2>
                <p>See which stocks you own directly and through funds. Import dated issuer or SEC N-PORT weights for this view only.</p>
            </div>
            <div className={ui.actions}>
                <input type="file" hidden ref={input} accept=".csv,text/csv" aria-label="ETF holdings CSV" onChange={event => {
                    const csv = event.target.files?.[0];
                    event.target.value = '';
                    if (csv) void importFile(csv);
                }} />
                <button className={styles.primaryBtn} type="button" disabled={reading} onClick={() => input.current?.click()}>
                    {reading ? 'Reading…' : file ? 'Replace CSV' : 'Import ETF CSV'}
                </button>
                <a className={styles.ghostBtn} href={sampleUrl} download="synthetic-etf-sample.csv">Sample CSV</a>
                {file && <button className={styles.ghostBtn} type="button" disabled={reading} onClick={() => {
                    setFile(null);
                    setError('');
                }}>Clear</button>}
            </div>
        </div>
        <details>
            <summary>How to prepare the file</summary>
            <p>Replace the synthetic sample rows with one row per fund and listing. Use US or MY ticker symbols, the fund’s trading currency,
                one holdings date and a source reference. Enter 5 for 5% with unit pct. Use UNMAPPED and a unique code for cash or unknown listings.</p>
            <p>Use issuer or n-port as the source. Keep all ten columns unquoted with no extra commas. Limit 1 MB, 100 funds and 10,000 rows.
                The file stays in memory until you clear it or leave this view.</p>
        </details>
        <details>
            <summary>Prepare SEC N-PORT holdings offline</summary>
            <p>Extract a <a href="https://www.sec.gov/data-research/sec-markets-data/form-n-port-data-sets">quarterly SEC ZIP</a> into a local folder.
                Save <a href="https://www.sec.gov/files/company_tickers_mf.json">company_tickers_mf.json</a> and{' '}
                <a href="https://www.sec.gov/files/company_tickers_exchange.json">company_tickers_exchange.json</a> in refs.
                Verify US dollar ETF classes and US ticker matches for the report date. Current directories can change.</p>
            <p>From the Signal repository, replace the example symbols, report date and folder, then run</p>
            <code>node scripts/v1042-nport.mjs refs 2025-03-31 FUND1,FUND2 holdings.csv quarter</code>
            <p>Import the resulting CSV above. Run again with an earlier report date and new filename to compare.
                Only eligible long equities with matching identifiers count. See docs/V10_42.md for optional local ISIN mappings and limits.</p>
        </details>
        {error && <p role="alert" className={ui.warning}>{error} {file && 'Still showing the previous import.'}</p>}
        {file && report && <>
            <div className={ui.actions}>
                <label>Account <select value={selected} onChange={event => { setAccount(event.target.value); setSearch(''); }}>
                    {Array.from(accounts.keys(), key => <option key={key}>{key}</option>)}
                </select></label>
                <strong role="status">{report.matched.size} of {file.funds.size} imported funds matched · Holdings dated {file.asOf}</strong>
            </div>
            {report.stale && <p className={ui.warning}>Stale weights · Over 90 days old at import. Indirect and combined amounts are unavailable.</p>}
            <FundComparison key={revision} file={file} />
            {report.issues.length > 0 && <p className={ui.warning}>{report.issues.join(' / ')}</p>}
            {Array.from(report.matched, ([key, leg]) => {
                const fund = file.funds.get(key)!;
                const missing = Number((100 - fund.mapped - fund.unmapped).toFixed(6));
                return <div className={ui.fund} key={key}>
                    <strong>{key} · {money(leg.value)} {leg.date && 'on ' + leg.date} {leg.issue}</strong>
                    <span>{fund.source === 'issuer' ? 'Issuer' : 'SEC N-PORT'} · {fund.reference}</span>
                    <span>{fund.mapped < 100 && 'Partial · '}{fund.mapped}% mapped · {fund.unmapped}% unmapped · {missing}% missing</span>
                </div>;
            })}
            <p>One layer only. Avoid adding rows together when one fund holds another. Missing funds are flagged only for quotes identified as ETFs. Estimates use saved listing prices and reported weights without rescaling or FX.
                Totals cover mapped holdings only and require prices from the same UTC day, on or after the holdings date and at most four days old at import.</p>
            {report.matched.size > 0 && <>
                <div className={ui.actions}>
                    <strong>Direct overlaps · {report.rows.filter(row => row.direct).length} of {report.rows.length} underlying listings</strong>
                    <label>Find listing <input type="search" placeholder="Market or symbol" value={search} onChange={event => setSearch(event.target.value)} /></label>
                </div>
                {filtered.length === 0 && <p>{report.rows.length ? 'No matching listings.' : 'No mapped holdings for this account.'}</p>}
                {filtered.slice(0, 20).map(row => <article key={row.target} className={ui.row} aria-label={row.target}>
                    <strong>{row.target}{row.direct && <small>Overlap</small>}</strong>
                    <span>Direct<b>{row.direct ? money(row.direct.value) : 'None'}</b></span>
                    <span>Via ETFs<b>{money(row.indirect)}</b></span>
                    <span>Combined<b>{money(row.total)}</b></span>
                    <p>{row.direct && 'Direct ' + [row.direct.date, row.direct.issue].filter(Boolean).join(' · ') + ' / '}
                        {row.via.map(leg => leg.key + ' × ' + leg.percent + '%').join(' + ')}
                        {row.mixedDates && ' · Different price dates'}</p>
                </article>)}
                {filtered.length > 20 && <p>Showing the first 20 of {filtered.length}. Search by full listing, such as US:DEMOA, to find others.</p>}
            </>}
        </>}
    </section>;
}
