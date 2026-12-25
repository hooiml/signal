import type { ResearchMarket } from '../types/research';

export const researchSavedListingLimit = 50;

const malaysiaYahooAliases: Readonly<Record<string, string>> = {
    MAYBANK: '1155.KL',
    KLCI: '^KLSE',
};

export const toYahooSymbol = (symbol: string, market: ResearchMarket) => {
    if (market !== 'MY') return symbol;
    return malaysiaYahooAliases[symbol.toUpperCase()] ?? (symbol.toUpperCase().endsWith('.KL') ? symbol.toUpperCase() : `${symbol}.KL`);
};

export const normalizeResearchListingSymbol = (symbol: string): string => symbol.trim().toUpperCase();

export const researchListingKey = (market: ResearchMarket, symbol: string): string =>
    `${market}:${normalizeResearchListingSymbol(symbol)}`;

export const checkedSavedListings = <T extends { market: ResearchMarket; symbol: string }>(records: readonly T[]): T[] =>
    [...new Map(records.map(record => [researchListingKey(record.market, record.symbol), record])).values()]
        .slice(0, researchSavedListingLimit);
