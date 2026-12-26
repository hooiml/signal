'use client';

import Link from 'next/link';
import { useContext, useEffect, useRef, useState } from 'react';
import { validSecurityQuery, type SecuritySearchResult } from '@/lib/research/security-search';
import type { ResearchRecord } from '@/lib/types/research';
import { bursaSectors, compareBursa, malaysiaListings, searchMalaysia, type BursaComparison } from './malaysia-discovery';
import { V9Navigation } from './v9-navigation';
import discover from './v9-discover.module.css';
import styles from './v9-workspace.module.css';
import malaysia from './v10-malaysia-discover.module.css';
import sample from './v1056-bursa.module.css';
import annual from './v1069-bursa.module.css';

type Search = 'idle' | 'loading' | 'invalid' | 'failed' | readonly SecuritySearchResult[];
const price = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

export function V10MalaysiaDiscover({ records, watchlistUnavailable, early }: {
    readonly records: readonly ResearchRecord[] | null;
    readonly watchlistUnavailable: boolean;
    readonly early: boolean;
}) {
    const href = useContext(V9Navigation)!;
    const [query, setQuery] = useState('');
    const [search, setSearch] = useState<Search>('idle');
    const [sector, setSector] = useState('');
    const [comparison, setComparison] = useState<BursaComparison | 'loading' | null>(null);
    const request = useRef<AbortController | null>(null);
    useEffect(() => () => request.current?.abort(), []);
    const listings = malaysiaListings(watchlistUnavailable ? [] : records ?? [], query, typeof search === 'string' ? [] : search, sector);
    const result = comparison && comparison !== 'loading' && 'prices' in comparison ? comparison : null;
    const financials = comparison && comparison !== 'loading' ? comparison.financials : null;

    function browse(nextSector: string, nextQuery: string) {
        request.current?.abort();
        setSearch('idle');
        setComparison(null);
        setSector(nextSector);
        setQuery(nextQuery);
    }

    async function compare() {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        setComparison('loading');
        try {
            const pair = await compareBursa(sector, controller.signal);
            if (!controller.signal.aborted) setComparison(pair);
        } catch {
            if (controller.signal.aborted) return;
            controller.abort();
            setComparison({ gap: 'Comparison unavailable. Try again or open Research.' });
        }
    }

    async function lookup() {
        browse('', query);
        if (!validSecurityQuery(query)) return setSearch('invalid');
        const controller = new AbortController();
        request.current = controller;
        setSearch('loading');
        try {
            const results = await searchMalaysia(query, controller.signal);
            if (!controller.signal.aborted) setSearch(results);
        } catch {
            if (!controller.signal.aborted) setSearch('failed');
        }
    }

    return <div className={discover.page}>
        <header className={discover.heading}>
            <h1>Explore Malaysia</h1>
        </header>
        <section className={`${styles.card} ${malaysia.panel}`} aria-labelledby="malaysia-listings">
            <div className={styles.sectionHead}>
                <div>
                    <h2 id="malaysia-listings">Malaysian listings</h2>
                    <p>Browse a sample of six Bursa companies, filter your MY watchlist or search Yahoo Finance for equities and ETFs.</p>
                </div>
                <Link className={styles.textLink} prefetch={false}
                    href={href('discover', { market: 'US', discover: early ? 'early' : 'trending' })}>
                    {early ? 'US early trends' : 'US trending stocks'} →
                </Link>
            </div>
            <form role="search" aria-label="Malaysian listings" onSubmit={event => { event.preventDefault(); void lookup(); }}>
                <input type="search" maxLength={80} aria-label="Malaysian company or ticker" placeholder="Maybank, 1155 or 1155.KL"
                    value={query} onChange={event => browse('', event.target.value)} />
                <button className={styles.primaryBtn} type="submit" disabled={search === 'loading'}>Search Yahoo Finance</button>
            </form>
            <div className={sample.controls}>
                <label htmlFor="bursa-sector">Browse by sector</label>
                <select id="bursa-sector" value={sector} onChange={event => browse(event.target.value, '')}>
                    <option value="">Watchlist and examples</option>
                    {bursaSectors.map(item => <option key={item.name}>{item.name}</option>)}
                </select>
                {sector && <button className={styles.ghostBtn} type="button" disabled={comparison === 'loading'} onClick={compare}>
                    {result ? 'Refresh comparison' : 'Compare in MYR'}
                </button>}
            </div>
            {!sector && (watchlistUnavailable ? <p>Watchlist unavailable. Examples and search still work.</p>
                : !records && <p>Loading your watchlist…</p>)}
            <p role="status">
                {comparison === 'loading' ? 'Checking both listings, prices and annual figures…'
                    : comparison && 'gap' in comparison ? comparison.gap
                    : result ? `Yahoo Finance · ${result.date} MYT · Prices per share may be delayed.`
                    : sector ? 'Compare same-day MYR prices and available annual figures, or open either company in Research.'
                    : search === 'loading' ? 'Searching Malaysian listings…'
                    : search === 'invalid' ? 'Enter a company name or ticker.'
                    : search === 'failed' ? 'Search unavailable. Try again or use a saved listing or example.'
                    : typeof search !== 'string' ? `${search.length} Yahoo Finance ${search.length === 1 ? 'match' : 'matches'} · Up to 8 per search`
                    : listings.length ? 'Saved listings and examples' : 'No local matches. Try searching Yahoo Finance.'}
            </p>
            {listings.length > 0 && <ul aria-label="Open in Research">
                {listings.map(item => <li key={item.symbol}>
                    <Link href={href('research', { market: 'MY', ticker: item.symbol })} prefetch={false}
                        className={result ? sample.quoted : undefined}>
                        <span><strong>{item.name}</strong>
                            <small>{item.source} · MY · {item.symbol}{item.symbol !== item.providerSymbol && ` · Yahoo ${item.providerSymbol}`}</small>
                        </span>
                        {result && <strong className={sample.price}>MYR {price.format(result.prices.get(item.symbol)!)}</strong>}
                        <span>Research →</span>
                    </Link>
                </li>)}
            </ul>}
            {financials && <section className={annual.report} aria-labelledby="bursa-annual">
                <h3 id="bursa-annual">Annual financials</h3>
                {'issue' in financials ? <>
                    <p>No comparable measures. {financials.issue}</p>
                    <p>{financials.dates}</p>
                </> : <>
                    <p>{financials.industry} · Yahoo Finance · MYR · Year ended {financials.end}</p>
                    <table aria-label="Annual financials by stock code">
                        <thead><tr><th scope="col">Measure</th>
                            {listings.map(item => <th key={item.symbol} scope="col">{item.symbol}</th>)}
                        </tr></thead>
                        <tbody>{financials.rows.map(row => <tr key={row.label}>
                            <th scope="row">{row.label}</th>
                            {row.values ? row.values.map((value, i) => <td key={listings[i].symbol}>{value}</td>)
                                : <td colSpan={2}>Unavailable</td>}
                        </tr>)}</tbody>
                    </table>
                    <p>{financials.rows.filter(row => row.values).length} of {financials.rows.length} measures comparable.
                        {financials.prior && ` Revenue growth compares with the year ended ${financials.prior}.`}
                        {financials.rows.some(row => !row.values) && ' Unavailable means figures are missing or inconsistent for at least one company.'}
                    </p>
                    <p>{financials.banks ? 'Industrial debt and working capital measures do not apply to banks.'
                        : 'Debt / cash divides total debt by cash, cash equivalents and short-term investments at year end.'}</p>
                </>}
            </section>}
            <p>Coverage is partial. Ranked scans and rank history cover US stocks only.</p>
            <details>
                <summary>Sample sources, trading hours and currency</summary>
                <p>Bursa Malaysia lists the <a href="https://www.bursamalaysia.com/sites/5d809dcf39fba22790cad230/assets/67dcca44e6414a63692f362a/SSF_Underlying_Instrument.pdf">stock codes (24 Mar 2025, PDF)</a> and
                    {' '}<a href="https://www.bursamalaysia.com/sites/5d809dcf39fba22790cad230/assets/68479cdacd34aa814439223d/BM_Sectorial_Index_Series_Factsheet_May25.pdf#page=2">sectors (30 May 2025, PDF)</a>.
                    The sample is fixed. A lower share price alone does not mean a company is cheaper.</p>
                <p>On a regular Bursa trading day, opening auction to session end runs 09:00–12:30 and 14:30–17:00 MYT.
                    Holidays and shorter sessions can change these hours.</p>
                <p>Check the quote date and currency in Research. Price ratios using MYR financials require a confirmed MYR quote.</p>
            </details>
        </section>
    </div>;
}
