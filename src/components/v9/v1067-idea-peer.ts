import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { assessResearchPeerSuggestions } from '@/lib/research/peer-suggestions';

type Candidate = Pick<QualityDiscoveryResult, 'symbol' | 'sector' | 'qualityCoverage'>;
const usTicker = (symbol: string) => /^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(symbol) && !symbol.endsWith('.KL');
const yearEnd = (row: Candidate) => row.qualityCoverage?.checks
    .find(check => check.key === 'operatingMarginPercent')?.reportingPeriods.at(-1);

// Scan sectors narrow the search. Only Research can establish an industry match.
export function ideaPeerPool(symbol: string, matched: readonly Candidate[]) {
    const subject = matched.find(row => row.symbol === symbol);
    if (!subject?.sector.trim() || subject.sector === 'Other' || !usTicker(symbol)) return [];
    const seen = new Set([symbol]);
    return matched.flatMap(row => {
        if (seen.has(row.symbol) || !usTicker(row.symbol) || row.sector !== subject.sector) return [];
        seen.add(row.symbol);
        return [{ symbol: row.symbol, end: yearEnd(row) }];
    });
}

export type PeerCheck = { message: string; peer?: string; next?: number };
export const batchSize = 3;

export async function checkIdeaPeers(symbol: string, pool: ReturnType<typeof ideaPeerPool>, offset: number, signal: AbortSignal): Promise<PeerCheck> {
    const [{ readResearchSnapshot }, { compareTradeOffs }, { peerPercentiles }] = await Promise.all([
        import('../shared/read-research-snapshot'), import('@/lib/research/v1060-trade-offs'), import('@/lib/research/v1045-peer-percentiles'),
    ]);
    signal.throwIfAborted();
    const subject = await readResearchSnapshot(symbol, 'US', signal);
    const classification = subject.quote.classification;
    const evidence = peerPercentiles(subject, [], true, Date.now());
    if (typeof evidence === 'string') return { message: symbol + ' · ' + evidence + '.' };
    let incomplete = false;
    // Scan dates guide the order only. Current company filings establish compatibility.
    const priority = (row: typeof pool[number]) => row.end === evidence.current.period ? 0
        : !row.end ? 1 : 2;
    const ordered = [...pool].sort((a, b) => priority(a) - priority(b));
    for (const { symbol: candidate } of ordered.slice(offset, offset + batchSize)) {
        signal.throwIfAborted();
        const peer = await readResearchSnapshot(candidate, 'US', signal).catch(() => null);
        signal.throwIfAborted();
        if (!peer) { incomplete = true; continue; }
        const metadata = peer.quote.classification;
        if (!metadata) continue;
        const suggestions = assessResearchPeerSuggestions([candidate], classification, new Map([[candidate, metadata]]));
        if (suggestions.matches.get(candidate) !== 'Same industry') continue;
        const result = compareTradeOffs([subject, peer], Date.now());
        if (result.rows?.length) return { peer: candidate, message: 'Same industry · ' + result.basis };
    }
    const next = offset + batchSize;
    return {
        message: incomplete ? 'Some readings were unavailable. No match confirmed.'
            : 'No match confirmed for industry, company type and annual dates.',
        next: next < pool.length ? next : undefined,
    };
}
