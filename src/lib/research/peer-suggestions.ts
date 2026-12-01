import { normalizeResearchListingSymbol } from './listing-identity';
import { toYahooSymbol } from './yahoo-research';
import type { ResearchMarket } from '../types/research';
import type { ResearchSnapshot } from '../types/research-snapshot';

type Classification = Pick<NonNullable<ResearchSnapshot['quote']['classification']>, 'sector' | 'industry' | 'instrumentType'>;
export type PeerSuggestionMatch = 'Same industry' | 'Same sector';
export type PeerClassificationCoverage = 'checking' | 'ready' | 'partial' | 'subject-unavailable' | 'peers-unavailable';

const tickerPattern = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;
const label = (value: string | null | undefined) => typeof value === 'string' ? value.trim().toLowerCase() : '';

export function assessResearchPeerSuggestions(
    savedSymbols: readonly string[],
    subject: Classification | null | undefined,
    classified: ReadonlyMap<string, Classification>,
): { ranked: readonly string[]; matches: ReadonlyMap<string, PeerSuggestionMatch>; coverage: PeerClassificationCoverage } {
    const industry = subject?.instrumentType === 'EQUITY' ? label(subject.industry) : '';
    const sector = subject?.instrumentType === 'EQUITY' ? label(subject.sector) : '';
    const matches = new Map<string, PeerSuggestionMatch>();
    if (!industry && !sector) return { ranked: savedSymbols, matches, coverage: 'subject-unavailable' };

    let comparable = 0;
    let complete = 0;
    for (const symbol of savedSymbols) {
        const candidate = classified.get(symbol);
        if (candidate?.instrumentType !== 'EQUITY') continue;
        const candidateIndustry = label(candidate.industry);
        const candidateSector = label(candidate.sector);
        if ((industry && candidateIndustry) || (sector && candidateSector)) comparable++;
        if ((!industry || candidateIndustry) && (!sector || candidateSector)) complete++;
        if (industry && candidateIndustry === industry) matches.set(symbol, 'Same industry');
        else if (sector && candidateSector === sector) matches.set(symbol, 'Same sector');
    }
    const rank = (symbol: string) => {
        const match = matches.get(symbol);
        return match === 'Same industry' ? 0 : match === 'Same sector' ? 1 : 2;
    };
    return {
        ranked: [...savedSymbols].sort((left, right) => rank(left) - rank(right)),
        matches,
        coverage: comparable === 0 ? 'peers-unavailable' : complete === savedSymbols.length ? 'ready' : 'partial',
    };
}

export function researchOverlaySymbols(raw: string | null, market: ResearchMarket, subject: string): readonly string[] {
    const seen = new Set([toYahooSymbol(normalizeResearchListingSymbol(subject), market)]);
    const peers: string[] = [];
    for (const value of (raw ?? '').split(',')) {
        const peer = normalizeResearchListingSymbol(value);
        const identity = toYahooSymbol(peer, market);
        if (!tickerPattern.test(peer) || seen.has(identity)) continue;
        seen.add(identity);
        peers.push(peer);
        if (peers.length === 2) break;
    }
    return peers;
}
