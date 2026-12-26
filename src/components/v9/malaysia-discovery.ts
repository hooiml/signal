import { readData } from '@/components/shared/read-data';
import { normalizeResearchListingSymbol, toYahooSymbol } from '@/lib/research/listing-identity';
import { parseSecuritySearchResponse, validSecurityQuery, type SecuritySearchResult } from '@/lib/research/security-search';
import type { ResearchRecord } from '@/lib/types/research';

// The same three MY stock shortcuts as Research. These are examples, not scan candidates.
const examples = [
    { symbol: '1155', name: 'Maybank' },
    { symbol: '1295', name: 'Public Bank' },
    { symbol: '5347', name: 'Tenaga Nasional' },
];

type MalaysiaListing = {
    symbol: string;
    name: string;
    providerSymbol: string;
    source: 'Saved' | 'Example' | 'Equity' | 'ETF';
};

const isListing = (symbol: string) => /^[A-Z0-9][A-Z0-9.-]*\.KL$/.test(symbol) && !symbol.endsWith('.KL.KL');

export async function searchMalaysia(query: string, signal: AbortSignal) {
    if (!validSecurityQuery(query)) throw new Error('Invalid search');
    const params = new URLSearchParams({ market: 'MY', q: query.trim() });
    const response = await readData(`/api/research/search?${params}`, signal, { attemptMs: 12_000, budgetMs: 12_000, retry: false });
    const results = parseSecuritySearchResponse(response, 'MY');
    if (results.some(item => !isListing(item.symbol))) throw new Error('Invalid Malaysia listing');
    return results;
}

export function malaysiaListings(records: readonly Pick<ResearchRecord, 'market' | 'symbol' | 'companyName'>[],
    query: string, results: readonly SecuritySearchResult[]): MalaysiaListing[] {
    const term = query.trim().toUpperCase();
    const matches = new Map(results.filter(item => item.market === 'MY' && isListing(item.symbol)).map(item => [item.symbol, item]));
    const listings: MalaysiaListing[] = [];
    const saved = new Set<string>();
    // Keep distinct saved tickers intact even when they share one Yahoo symbol.
    for (const record of records) {
        if (record.market !== 'MY') continue;
        const symbol = normalizeResearchListingSymbol(record.symbol);
        const providerSymbol = toYahooSymbol(symbol, 'MY');
        if (!isListing(providerSymbol)) continue;
        const name = record.companyName.trim() || symbol;
        saved.add(providerSymbol);
        const example = examples.find(item => toYahooSymbol(item.symbol, 'MY') === providerSymbol);
        if (matches.has(providerSymbol) || [name, symbol, providerSymbol, example?.name].some(value => value?.toUpperCase().includes(term))) {
            listings.push({ symbol, name, providerSymbol, source: 'Saved' });
        }
    }
    for (const { symbol, name, instrumentType } of matches.values()) {
        if (!saved.has(symbol)) listings.push({ symbol, name, providerSymbol: symbol, source: instrumentType === 'ETF' ? 'ETF' : 'Equity' });
    }
    for (const { symbol, name } of examples) {
        const providerSymbol = toYahooSymbol(symbol, 'MY');
        if (!saved.has(providerSymbol) && !matches.has(providerSymbol) && (name.toUpperCase().includes(term) || providerSymbol.includes(term))) {
            listings.push({ symbol, name, providerSymbol, source: 'Example' });
        }
    }
    return listings;
}
