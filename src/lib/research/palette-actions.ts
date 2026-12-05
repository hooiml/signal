import type { ResearchMarket, ResearchRecord } from '../types/research';
import { comparisonListingKey } from './comparison-pins';
import { researchListingKey } from './listing-identity';

type Listing = Pick<ResearchRecord, 'market' | 'symbol'>;

function listingChoices(token: string, known: readonly Listing[]): Listing[] {
    const match = /^(?:(US|MY):)?([A-Z0-9.-]{1,20})$/.exec(token);
    if (!match) return [];
    const [, market, symbol] = match;
    if (market === 'US' || market === 'MY') return [{ market, symbol }];
    const matches = known.filter(listing => listing.symbol.toUpperCase() === symbol);
    if (matches.length) return [...new Map(matches.map(listing => [comparisonListingKey(listing), listing])).values()];
    return [{ market: /^\d{4}$|\.KL$/.test(symbol) ? 'MY' : 'US', symbol }];
}

/** Only complete commands become actions. Each candidate preserves both listing identities. */
export function paletteComparePairs(query: string, known: readonly Listing[]) {
    const tokens = query.trim().toUpperCase().split(/\s+/);
    if (tokens.length !== 3 || tokens[0] !== 'COMPARE') return [];
    const peers = listingChoices(tokens[2], known);
    return listingChoices(tokens[1], known).flatMap(first =>
        peers.filter(peer => comparisonListingKey(first) !== comparisonListingKey(peer)).map(peer => ({
            ticker: first.symbol,
            market: first.market,
            compareFirst: researchListingKey(first.market, first.symbol),
            comparePeer: researchListingKey(peer.market, peer.symbol),
        })),
    );
}
