import type { ResearchMarket } from '../types/research';

export const researchSavedListingLimit = 50;

export const normalizeResearchListingSymbol = (symbol: string): string => symbol.trim().toUpperCase();

export const researchListingKey = (market: ResearchMarket, symbol: string): string =>
    `${market}:${normalizeResearchListingSymbol(symbol)}`;

export const checkedSavedListings = <T extends { market: ResearchMarket; symbol: string }>(records: readonly T[]): T[] =>
    [...new Map(records.map(record => [researchListingKey(record.market, record.symbol), record])).values()]
        .slice(0, researchSavedListingLimit);
