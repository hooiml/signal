'use client';

import { useEffect, useRef, useState } from 'react';
import { readResearchChart } from '@/components/shared/read-research-chart';
import type { ResearchMarket } from '@/lib/types/research';
import type { ResearchChartPoint } from '@/lib/types/research-snapshot';

export type PeerCharts = Record<string, readonly ResearchChartPoint[] | 'loading' | 'error'>;

export function useV9PeerCharts(market: ResearchMarket, selectedPeers: readonly string[], enabled: boolean) {
    const [charts, setCharts] = useState<PeerCharts>({});
    const request = useRef<AbortController | null>(null);
    useEffect(() => () => request.current?.abort(), []);
    const missing = enabled ? selectedPeers.filter(peer => !charts[peer]).join('|') : '';

    useEffect(() => {
        if (!missing) return;
        if (!request.current || request.current.signal.aborted) request.current = new AbortController();
        const { signal } = request.current;
        const peers = missing.split('|');
        const timer = window.setTimeout(() => {
            setCharts(current => ({ ...current, ...Object.fromEntries(peers.map(peer => [peer, 'loading' as const])) }));
            for (const peer of peers) {
                readResearchChart(peer, market, signal).then(chart => {
                    if (!signal.aborted) setCharts(current => ({ ...current, [peer]: chart.points }));
                }).catch(() => {
                    if (!signal.aborted) setCharts(current => ({ ...current, [peer]: 'error' }));
                });
            }
        }, 0);
        return () => window.clearTimeout(timer);
    }, [market, missing]);

    function clearError(peer: string) {
        if (charts[peer] === 'error') setCharts(current => {
            const next = { ...current };
            delete next[peer];
            return next;
        });
    }

    return { charts, clearError };
}
