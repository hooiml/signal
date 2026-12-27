import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { defaultDiscoveryFilterState, type DiscoveryFilterState } from '@/lib/research/discover-v9';
import { almostMatched } from '@/lib/research/discovery-almost-matched';
import { describeRules, type ScreenRules } from '@/lib/research/discovery-screen';
import { assessResearchPeerSuggestions } from '@/lib/research/peer-suggestions';

type Candidate = Pick<QualityDiscoveryResult, 'symbol' | 'sector' | 'qualityCoverage'>;
const usTicker = (symbol: string) => /^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(symbol) && !symbol.endsWith('.KL');
const yearEnd = (row: Candidate) => row.qualityCoverage?.checks
    .find(check => check.key === 'operatingMarginPercent')?.reportingPeriods.at(-1);

export type OutsidePeer = Candidate & { misses: string[]; unknown: string[] };

export function outsideIdeaPeers(rows: readonly QualityDiscoveryResult[], filters: DiscoveryFilterState,
    saved: ReadonlySet<string>, generatedAt: string, retainedAt?: ReadonlyMap<string, string>): OutsidePeer[] {
    const { rules = {}, lowRiskOnly, hideSaved } = filters;
    // Evaluate one threshold at a time so a measured miss cannot mask a missing input.
    const checks = (Object.keys(rules) as (keyof ScreenRules)[]).filter(key => key !== 'minCustomScore')
        .map(key => key === 'trendWeight' ? { trendWeight: rules.trendWeight, minCustomScore: rules.minCustomScore }
            : { [key]: rules[key] });
    if (!checks.length && !lowRiskOnly) return [];
    return rows.flatMap(row => {
        if (hideSaved && saved.has(row.symbol.trim().toUpperCase())) return [];
        const misses: string[] = [], unknown: string[] = [];
        if (lowRiskOnly && row.risk !== 'low') {
            if (row.risk === 'high' || row.risk === 'moderate') misses.push(`Risk · ${row.risk} · requires low`);
            else unknown.push('Low risk');
        }
        for (const rule of checks) {
            const result = almostMatched([row], { ...defaultDiscoveryFilterState, rules: rule }, saved, generatedAt, retainedAt);
            if (result.matches.length) misses.push(result.matches[0].reason);
            if (result.unknown) unknown.push(describeRules(rule).join(' '));
        }
        return misses.length || unknown.length ? [{ ...row, misses, unknown }] : [];
    });
}

// Scan sectors narrow the search. Only Research can establish an industry match.
export function ideaPeerPool(symbol: string, matched: readonly Candidate[], outside?: readonly OutsidePeer[]) {
    const subject = matched.find(row => row.symbol === symbol);
    if (!subject?.sector.trim() || subject.sector === 'Other' || !usTicker(symbol)) return [];
    const seen = new Set(outside ? matched.map(row => row.symbol) : [symbol]);
    return (outside ?? matched).flatMap(row => {
        if (seen.has(row.symbol) || !usTicker(row.symbol) || row.sector !== subject.sector) return [];
        seen.add(row.symbol);
        return [{ symbol: row.symbol, end: yearEnd(row) }];
    });
}

export type PeerCheck = { message: string; peer?: string; next?: number; exhausted?: boolean };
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
        exhausted: next >= pool.length,
    };
}
