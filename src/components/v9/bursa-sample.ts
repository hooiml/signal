import { readData, readPolicies } from '@/components/shared/read-data';
import { snapshotUrl } from '@/components/shared/workspace-read';
import { marketClockTime } from '@/lib/market-observation-date';
import { verifiedResearchInstrument } from '@/lib/research/instrument-classification';
import { parseResearchSnapshotResponse } from '@/lib/research/snapshot-input';

// Bursa Malaysia stock codes (24 Mar 2025) and sector constituents (30 May 2025).
// Keep the two dated references in V10_56.md and Discover with this sample.
export const bursaSectors = [
    { name: 'Financial Services', companies: [
        { symbol: '1155', name: 'Maybank', issuer: 'Malayan Banking' },
        { symbol: '1295', name: 'Public Bank', issuer: 'Public Bank' },
    ] },
    { name: 'Utilities', companies: [
        { symbol: '5347', name: 'Tenaga Nasional', issuer: 'Tenaga Nasional' },
        { symbol: '6742', name: 'YTL Power International', issuer: 'YTL Power International' },
    ] },
    { name: 'Telecommunications & Media', companies: [
        { symbol: '6947', name: 'CelcomDigi', issuer: 'CelcomDigi' },
        { symbol: '6012', name: 'Maxis', issuer: 'Maxis' },
    ] },
] as const;

type Company = typeof bursaSectors[number]['companies'][number];
export type BursaComparison = { gap: string } | { date: string; prices: ReadonlyMap<string, number> };

const myt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
});
const issuerKey = (name: string) => name.trim().toUpperCase().replace(/\s+(BERHAD|BHD)\.?$/, '');

type Reading = { gap: string } | { symbol: string; date: string; price: number };

async function readCompany(company: Company, signal: AbortSignal): Promise<Reading> {
    const payload = await readData(snapshotUrl(company.symbol, 'MY'), signal, { ...readPolicies.provider, retry: false });
    const { market, symbol, quote, fetchedAt } = parseResearchSnapshotResponse(payload);
    const now = Date.now();
    // The snapshot echoes the requested code. Also check the provider's company name.
    const providerName = issuerKey(quote.name ?? '');
    if (market !== 'MY' || symbol !== company.symbol
        || ![company.issuer, company.name].some(name => issuerKey(name) === providerName)
        || verifiedResearchInstrument(quote, now) !== 'EQUITY'
        || !(marketClockTime(quote.classification?.retrievedAt) <= marketClockTime(fetchedAt))) {
        return { gap: `${company.name} equity identity could not be confirmed.` };
    }
    if (quote.currency !== 'MYR' || quote.price == null || !Number.isFinite(quote.price) || quote.price <= 0) {
        return { gap: `${company.name} has no confirmed MYR price.` };
    }
    const observed = marketClockTime(quote.observedAt);
    const fetched = marketClockTime(fetchedAt);
    if (!(observed <= fetched && fetched <= now && now - observed <= 4 * 86_400_000)) {
        return { gap: `${company.name} has an old or invalid quote date.` };
    }
    return { symbol, date: myt.format(observed), price: quote.price };
}

export async function compareBursa(sectorName: string, signal: AbortSignal): Promise<BursaComparison> {
    const sector = bursaSectors.find(item => item.name === sectorName);
    if (!sector) throw new Error('Unknown Bursa sector.');
    const [first, second] = await Promise.all(sector.companies.map(company => readCompany(company, signal)));
    signal.throwIfAborted();
    if ('gap' in first) return first;
    if ('gap' in second) return second;
    if (first.date !== second.date) return { gap: `Quote dates differ (${first.date} and ${second.date} MYT).` };
    return { date: first.date, prices: new Map([[first.symbol, first.price], [second.symbol, second.price]]) };
}
