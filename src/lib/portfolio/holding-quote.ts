import { normalizeCurrencyCode } from '../research/price-format';
import type { ResearchSnapshot } from '../types/research-snapshot';

export type PortfolioQuote = Pick<ResearchSnapshot['quote'], 'price' | 'currency' | 'observedAt'>;
export type HoldingQuoteUnavailableReason = 'missing-quote' | 'missing-currency' | 'currency-mismatch';

export const portfolioCurrenciesMatch = (
    reported: string | null | undefined,
    declared: string | null | undefined,
): boolean => {
    const currency = reported && normalizeCurrencyCode(reported);
    return !!currency && !!declared && currency === normalizeCurrencyCode(declared);
};

export const assessHoldingQuote = (
    quote: PortfolioQuote | undefined,
    currency: string | null | undefined,
): { price: number; reason: null } | { price: null; reason: HoldingQuoteUnavailableReason } => {
    if (!quote || quote.price === null || !Number.isFinite(quote.price) || quote.price < 0) {
        return { price: null, reason: 'missing-quote' };
    }
    if (!quote.currency || !normalizeCurrencyCode(quote.currency)) return { price: null, reason: 'missing-currency' };
    if (!portfolioCurrenciesMatch(quote.currency, currency)) return { price: null, reason: 'currency-mismatch' };
    return { price: quote.price, reason: null };
};

export const holdingQuotePrice = (
    quote: PortfolioQuote | undefined,
    currency: string | null | undefined,
): number | null => assessHoldingQuote(quote, currency).price;
