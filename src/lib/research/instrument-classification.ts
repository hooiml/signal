import type { ResearchSnapshot } from '../types/research-snapshot';

export type ResearchInstrument = 'EQUITY' | 'ETF' | 'unknown';

/** The exact-listing search classification and quote must agree. Allow small server/client clock skew. */
export function verifiedResearchInstrument(quote: ResearchSnapshot['quote'] | undefined, now: number): ResearchInstrument {
    const classification = quote?.classification;
    if (!classification || classification.source !== 'Yahoo Finance'
        || classification.instrumentType !== quote?.instrumentType?.toUpperCase()) return 'unknown';
    const age = now - Date.parse(classification.retrievedAt);
    if (!Number.isFinite(age) || age < -10 * 60_000 || age > 2 * 86_400_000) return 'unknown';
    return classification.instrumentType;
}

export const researchInstrumentLabel = {
    EQUITY: 'Equity',
    ETF: 'Exchange-traded fund (ETF)',
    unknown: 'Instrument type unknown',
} as const;

export const companyResearchScope = {
    ETF: 'Company earnings, corporate financial statements and company valuation ratios do not apply to an ETF.',
    unknown: 'The quote and current listing classification must agree before Signal can show company earnings, financial statements or valuation ratios.',
} as const;
