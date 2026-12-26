'use client';

import Link from 'next/link';
import { useContext, useEffect, useRef, useState } from 'react';
import { validSecurityQuery, type SecuritySearchResult } from '@/lib/research/security-search';
import type { ResearchRecord } from '@/lib/types/research';
import { malaysiaListings, searchMalaysia } from './malaysia-discovery';
import { V9Navigation } from './v9-navigation';
import discover from './v9-discover.module.css';
import styles from './v9-workspace.module.css';
import malaysia from './v10-malaysia-discover.module.css';

type Search = 'idle' | 'loading' | 'invalid' | 'failed' | readonly SecuritySearchResult[];

export function V10MalaysiaDiscover({ records, watchlistUnavailable, early }: {
    readonly records: readonly ResearchRecord[] | null;
    readonly watchlistUnavailable: boolean;
    readonly early: boolean;
}) {
    const href = useContext(V9Navigation)!;
    const [query, setQuery] = useState('');
    const [search, setSearch] = useState<Search>('idle');
    const request = useRef<AbortController | null>(null);
    useEffect(() => () => request.current?.abort(), []);
    const listings = malaysiaListings(watchlistUnavailable ? [] : records ?? [], query, typeof search === 'string' ? [] : search);

    async function lookup() {
        request.current?.abort();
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
                    <p>Filter your MY watchlist and examples, or search Yahoo Finance for Bursa equities and ETFs.</p>
                </div>
                <Link className={styles.textLink} prefetch={false}
                    href={href('discover', { market: 'US', discover: early ? 'early' : 'trending' })}>
                    {early ? 'US early trends' : 'US trending stocks'} →
                </Link>
            </div>
            <form role="search" aria-label="Malaysian listings" onSubmit={event => { event.preventDefault(); void lookup(); }}>
                <input type="search" maxLength={80} aria-label="Malaysian company or ticker" placeholder="Maybank, 1155 or 1155.KL"
                    value={query} onChange={event => {
                        request.current?.abort();
                        setSearch('idle');
                        setQuery(event.target.value);
                    }} />
                <button className={styles.primaryBtn} type="submit" disabled={search === 'loading'}>Search Yahoo Finance</button>
            </form>
            {watchlistUnavailable ? <p>Watchlist unavailable. Examples and search still work.</p>
                : !records && <p>Loading your watchlist…</p>}
            <p role="status">
                {search === 'loading' ? 'Searching Malaysian listings…'
                    : search === 'invalid' ? 'Enter a company name or ticker.'
                    : search === 'failed' ? 'Search unavailable. Try again or use a saved listing or example.'
                    : typeof search !== 'string' ? `${search.length} Yahoo Finance ${search.length === 1 ? 'match' : 'matches'} · Up to 8 per search`
                    : listings.length ? 'Saved listings and examples' : 'No local matches. Try searching Yahoo Finance.'}
            </p>
            {listings.length > 0 && <ul aria-label="Open in Research">
                {listings.map(item => <li key={item.symbol}>
                    <Link href={href('research', { market: 'MY', ticker: item.symbol })} prefetch={false}>
                        <span><strong>{item.name}</strong>
                            <small>{item.source} · MY · {item.symbol}{item.symbol !== item.providerSymbol && ` · Yahoo ${item.providerSymbol}`}</small>
                        </span>
                        <span>Research →</span>
                    </Link>
                </li>)}
            </ul>}
            <p>Coverage is partial. Ranked scans and rank history cover US stocks only.</p>
            <details>
                <summary>Trading hours and currency</summary>
                <p>On a regular Bursa trading day, opening auction to session end runs 09:00–12:30 and 14:30–17:00 MYT.
                    Holidays and shorter sessions can change these hours.</p>
                <p>Check the quote date and currency in Research. Price ratios using MYR financials require a confirmed MYR quote.</p>
            </details>
        </section>
    </div>;
}
