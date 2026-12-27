'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { researchAlertLimit } from '@/lib/research/alert-request';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { ResearchMarket } from '@/lib/types/research';

type TrackedListing = { readonly symbol: string; readonly market: ResearchMarket };
type Tracking = { listings: readonly TrackedListing[]; toggle: (listing: TrackedListing) => void };
export const TrackingContext = createContext<Tracking | null>(null);

export function V10Tracking({ children, active }: { children: ReactNode; active: boolean }) {
    const [listings, setListings] = useState<TrackedListing[]>([]);

    function toggle(listing: TrackedListing) {
        const key = researchListingKey(listing.market, listing.symbol);
        setListings(previous => {
            if (previous.some(item => researchListingKey(item.market, item.symbol) === key)) {
                return previous.filter(item => researchListingKey(item.market, item.symbol) !== key);
            }
            return previous.length < researchAlertLimit ? [...previous, listing] : previous;
        });
    }

    return <TrackingContext.Provider value={active ? { listings, toggle } : null}>{children}</TrackingContext.Provider>;
}

export function TrackButton({ symbol, market = 'US', className }: { symbol: string; market?: ResearchMarket; className: string }) {
    const tracking = useContext(TrackingContext);
    if (!tracking) return null;
    const tracked = tracking.listings.some(item => researchListingKey(item.market, item.symbol) === researchListingKey(market, symbol));
    const full = !tracked && tracking.listings.length >= researchAlertLimit;
    return <button type="button" className={className} aria-pressed={tracked} disabled={full} onClick={() => tracking.toggle({ symbol, market })}>
        {tracked ? 'Stop tracking' : full ? 'Tracking limit reached' : 'Track for this visit'}
    </button>;
}
