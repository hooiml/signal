'use client';

import { useState } from 'react';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import { researchListingKey, researchSavedListingLimit } from '@/lib/research/listing-identity';
import type { ResearchRecord } from '@/lib/types/research';
import styles from './research-discover-v8.module.css';

const scopes = [
    { id: 'all', label: 'All saved' },
    { id: 'held', label: 'Held in portfolio' },
    { id: 'watchlist', label: 'Watchlist only' },
] as const;
type Scope = typeof scopes[number]['id'];

export function useSavedListingScope(records: readonly ResearchRecord[], holdings?: PortfolioHoldingsLoadResult | null) {
    const [scope, setScope] = useState<Scope>('all');
    const available = holdings?.status === 'ready' || holdings?.status === 'empty';
    const held = new Set(holdings?.snapshot?.holdings.map(({ market, symbol }) => researchListingKey(market, symbol)));
    const scopedRecords = scope === 'all' ? records : available
        ? records.filter(({ market, symbol }) => held.has(researchListingKey(market, symbol)) === (scope === 'held'))
        : [];

    return {
        scope, setScope, available, scopedRecords, scopeLabel: scopes.find(option => option.id === scope)!.label,
        listingKeys: new Set(scopedRecords.map(({ market, symbol }) => researchListingKey(market, symbol))),
    };
}

export function SavedListingScope({ scope, setScope, available, holdings, calendar = false }: {
    scope: Scope;
    setScope: (scope: Scope) => void;
    available: boolean;
    holdings: PortfolioHoldingsLoadResult | null;
    calendar?: boolean;
}) {
    return <>
        <div className={styles.filterBar} role="group" aria-label="Saved listing scope">
            {scopes.map(({ id, label }) => <button
                key={id}
                type="button"
                className={styles.filterChip}
                aria-pressed={scope === id}
                disabled={id !== 'all' && !available}
                onClick={() => setScope(id)}
            >{label}</button>)}
        </div>
        <p className={styles.meta}>
            The check covers up to the first {researchSavedListingLimit} distinct saved listings. Portfolio-only listings and saved listings beyond that limit are outside this check.
            {calendar && ' Scope filters saved earnings and reviews. Macro releases, Discovery earnings and local dividends have their own filters.'}
        </p>
        {!available && <p className={styles.meta} role="status">{holdings
            ? 'Portfolio holdings could not be read on this device.'
            : 'Loading portfolio holdings…'}</p>}
    </>;
}
