'use client';

import { useMemo, useRef, useState } from 'react';
import { buildEtfExposure, etfAccounts, etfSample, parseEtfCsv, type EtfImport } from '@/lib/portfolio/etf-exposure';
import { portfolioImportLimits, type PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-workspace.module.css';
import ui from './v10-etf.module.css';

const sampleUrl = 'data:text/csv;charset=utf-8,' + encodeURIComponent(etfSample);

export function V10EtfExposure({ positions, quotes }: {
    readonly positions: readonly PortfolioReconciledHolding[];
    readonly quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<EtfImport | null>(null);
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
        {error && <p role="alert" className={ui.warning}>{error} {file && 'Still showing the previous import.'}</p>}
        {file && report && <>
            <div className={ui.actions}>
                <label>Account <select value={selected} onChange={event => { setAccount(event.target.value); setSearch(''); }}>
                    {Array.from(accounts.keys(), key => <option key={key}>{key}</option>)}
                </select></label>
                <strong role="status">{report.matched.size} of {file.funds.size} imported funds matched · Holdings dated {file.asOf}</strong>
            </div>
            {report.stale && <p className={ui.warning}>Stale weights · Over 90 days old at import. Indirect and combined amounts are unavailable.</p>}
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
