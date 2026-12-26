import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';
import type { V9Href } from './v9-navigation';
import { checkIdeaPeers, ideaPeerPool, type PeerCheck } from './v1067-idea-peer';
import ui from './v10-trending-ideas.module.css';

export function V1067IdeaPeer({ symbol, matched, href, onNavigate }: {
    symbol: string;
    matched: readonly QualityDiscoveryResult[];
    href: V9Href;
    onNavigate: () => void;
}) {
    const pool = ideaPeerPool(symbol, matched);
    const request = useRef<AbortController | null>(null);
    const [checking, setChecking] = useState(false);
    const [result, setResult] = useState<PeerCheck>();
    useEffect(() => () => request.current?.abort(), []);

    if (!pool.length) return <p>No peer to check in these results.</p>;
    const offset = result?.next ?? 0;
    async function check() {
        if (request.current || result?.peer) {
            request.current?.abort();
            request.current = null;
            setChecking(false);
            setResult(undefined);
            return;
        }
        const controller = new AbortController();
        request.current = controller;
        setChecking(true);
        try {
            const match = await checkIdeaPeers(symbol, pool, offset, controller.signal);
            if (!controller.signal.aborted) setResult(match);
        } catch {
            if (!controller.signal.aborted) setResult({ message: 'Could not check ' + symbol + '. Try again.' });
        } finally {
            if (!controller.signal.aborted) {
                request.current = null;
                setChecking(false);
            }
        }
    }
    const label = checking ? 'Cancel check' : result?.peer ? 'Hide match' : result?.next ? 'Check more candidates'
        : result ? 'Retry peer check' : 'Find an industry peer';
    return <div className={ui.peer}>
        <button type="button" onClick={check} aria-label={label + ' for ' + symbol}>{label}</button>
        <p role="status">{checking ? 'Checking industry and annual dates…' : result?.message}</p>
        {result?.peer && <Link prefetch={false} onNavigate={onNavigate}
            href={href('research', { tab: 'compare', market: 'US', ticker: symbol, scanRow: symbol,
                compareFirst: 'US:' + symbol, comparePeer: 'US:' + result.peer })}>
            Compare {symbol} with {result.peer} <span aria-hidden="true">→</span>
        </Link>}
    </div>;
}
