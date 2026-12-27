import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';
import type { V9Href } from './v9-navigation';
import { checkIdeaPeers, ideaPeerPool, type OutsidePeer, type PeerCheck } from './v1067-idea-peer';
import ui from './v10-trending-ideas.module.css';
import styles from './v1076-outside-peer.module.css';

export function V1067IdeaPeer({ symbol, matched, outside, href, onNavigate }: {
    symbol: string;
    matched: readonly QualityDiscoveryResult[];
    outside: readonly OutsidePeer[];
    href: V9Href;
    onNavigate: () => void;
}) {
    const filtered = ideaPeerPool(symbol, matched);
    const wider = ideaPeerPool(symbol, matched, outside);
    const request = useRef<AbortController | null>(null);
    const [checking, setChecking] = useState(false);
    const [result, setResult] = useState<PeerCheck & { outside: boolean }>();
    useEffect(() => () => request.current?.abort(), []);

    if (!filtered.length && !wider.length) return <p>No peer to check in these results.</p>;
    const offer = wider.length > 0 && !result?.outside && (!filtered.length || result?.exhausted === true);
    const extended = offer || result?.outside === true;
    const match = result?.outside && result.peer ? outside.find(row => row.symbol === result.peer) : undefined;
    async function check(useOutside: boolean) {
        if (request.current || result?.peer) {
            request.current?.abort();
            request.current = null;
            setChecking(false);
            if (result?.peer) setResult(undefined);
            return;
        }
        const controller = new AbortController();
        request.current = controller;
        setChecking(true);
        try {
            const offset = result?.outside === useOutside ? result.next ?? 0 : 0;
            const outcome = await checkIdeaPeers(symbol, useOutside ? wider : filtered, offset, controller.signal);
            if (!controller.signal.aborted) setResult({ ...outcome, outside: useOutside });
        } catch {
            if (!controller.signal.aborted) setResult({ outside: useOutside, message: 'Could not check ' + symbol + '. Try again.' });
        } finally {
            if (!controller.signal.aborted) {
                request.current = null;
                setChecking(false);
            }
        }
    }
    const filteredLabel = result?.next ? 'Check more candidates' : result ? 'Retry peer check' : 'Find an industry peer';
    const outsideLabel = offer ? 'Find a peer outside my filters'
        : result?.next ? 'Check more outside my filters' : 'Retry outside my filters';
    const label = checking ? 'Cancel check' : result?.peer ? 'Hide match' : extended ? outsideLabel : filteredLabel;
    return <div className={ui.peer + ' ' + styles.actions}>
        <p role="status">{checking ? 'Checking industry and annual dates…'
            : result?.message ?? (offer && 'No peer to check in these results.')}</p>
        <button type="button" onClick={() => check(extended)} aria-label={label + ' for ' + symbol}>{label}</button>
        {extended && filtered.length > 0 && !checking && !result?.peer &&
            <button type="button" onClick={() => check(false)} aria-label={'Retry within my filters for ' + symbol}>Retry within my filters</button>}
        {match && <div className={styles.reason}>
            <strong>{match.symbol} outside your filters</strong>
            {match.misses.map(reason => <p key={reason}>{reason}</p>)}
            {match.unknown.length > 0 && <p>Couldn’t verify · {match.unknown.join(' · ')}</p>}
        </div>}
        {result?.peer && <Link prefetch={false} onNavigate={onNavigate}
            href={href('research', { tab: 'compare', market: 'US', ticker: symbol, scanRow: symbol,
                compareFirst: 'US:' + symbol, comparePeer: 'US:' + result.peer })}>
            Compare {symbol} with {result.peer} <span aria-hidden="true">→</span>
        </Link>}
    </div>;
}
