'use client';

import { useEffect, useMemo, useState } from 'react';
import { readData, readPolicies } from '@/components/shared/read-data';
import { normalizeResearchListingSymbol } from '@/lib/research/listing-identity';
import { assessResearchPeerSuggestions } from '@/lib/research/peer-suggestions';
import { parseSecuritySearchResponse, validSecurityQuery, type SecuritySearchResult } from '@/lib/research/security-search';
import { toYahooSymbol } from '@/lib/research/yahoo-research';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';

const maximumClassificationReads = 8;
const fallbackPeers = {
    MY: ['1155', '1295', '5347', 'KLCI'],
    US: ['MSFT', 'NVDA', 'AAPL', 'VOO'],
} as const;

export function useV9PeerSuggestions(
    records: readonly ResearchRecord[] | null,
    market: ResearchMarket,
    symbol: string,
    snapshot: ResearchSnapshot | null,
    enabled: boolean,
) {
    const saved = useMemo(() => {
        const listedSubject = toYahooSymbol(symbol, market);
        const preferences = new Map<string, string>();
        for (const record of records ?? []) {
            if (record.market !== market) continue;
            const candidate = normalizeResearchListingSymbol(record.symbol);
            const listedCandidate = toYahooSymbol(candidate, market);
            if (listedSubject !== listedCandidate && !preferences.has(listedCandidate)) preferences.set(listedCandidate, candidate);
        }
        return [...preferences.values()];
    }, [market, records, symbol]);
    const metadata = snapshot?.quote.classification;
    const classification = metadata?.source === 'Yahoo Finance' ? metadata : null;
    const requestKey = classification?.instrumentType === 'EQUITY' && (classification.industry || classification.sector)
        ? saved.filter(candidate => validSecurityQuery(toYahooSymbol(candidate, market))).slice(0, maximumClassificationReads).join('|')
        : '';
    const [resolved, setResolved] = useState<{ key: string; matches: ReadonlyMap<string, SecuritySearchResult> } | null>(null);
    const pending = Boolean(enabled && requestKey && resolved?.key !== requestKey);

    useEffect(() => {
        if (!pending) return;
        const controller = new AbortController();
        void Promise.allSettled(requestKey.split('|').map(async candidate => {
            const providerSymbol = toYahooSymbol(candidate, market);
            const results = parseSecuritySearchResponse(await readData(
                `/api/research/search?q=${encodeURIComponent(providerSymbol)}&market=${market}`,
                controller.signal, readPolicies.provider,
            ), market);
            const exact = results.find(result => result.symbol === providerSymbol);
            return exact ? [[candidate, exact] as const] : [];
        })).then(results => {
            if (controller.signal.aborted) return;
            setResolved({ key: requestKey, matches: new Map(results.flatMap(result => result.status === 'fulfilled' ? result.value : [])) });
        });
        return () => controller.abort();
    }, [market, pending, requestKey]);

    const classifications = resolved?.key === requestKey ? resolved.matches : new Map<string, SecuritySearchResult>();
    const assessment = assessResearchPeerSuggestions(saved, classification, classifications);
    const withFallbacks = new Map<string, string>();
    for (const peer of [...assessment.ranked, ...fallbackPeers[market]]) {
        const listing = toYahooSymbol(peer, market);
        if (listing !== toYahooSymbol(symbol, market) && !withFallbacks.has(listing)) withFallbacks.set(listing, peer);
    }
    return {
        suggested: [...withFallbacks.values()], saved: assessment.ranked, matches: assessment.matches, pending,
        coverage: saved.length && snapshot ? pending ? 'checking' as const : assessment.coverage : undefined,
    };
}
