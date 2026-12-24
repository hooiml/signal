'use client';

import Link from 'next/link';
import { useContext, useRef, useState, useSyncExternalStore } from 'react';
import {
    comparisonPairKey, parseComparisonPins, readComparisonPinDocument, subscribeComparisonPins,
    updateComparisonPin, type ComparisonPair,
} from '@/lib/research/comparison-pins';
import { researchListingKey } from '@/lib/research/listing-identity';
import { useV10, V9Navigation } from './v9-navigation';
import styles from './v9-research-compare.module.css';

export function V9ComparisonPins({ pair }: { readonly pair?: ComparisonPair }) {
    const v10 = useV10();
    const href = useContext(V9Navigation)!;
    const region = useRef<HTMLElement>(null);
    const raw = useSyncExternalStore(subscribeComparisonPins, readComparisonPinDocument, () => undefined);
    const [pending, setPending] = useState(false);
    const [feedback, setFeedback] = useState<{ text: string; announceOnly?: boolean }>();
    let pairs: readonly ComparisonPair[] = [];
    let error = '';
    try { if (raw !== undefined) pairs = parseComparisonPins(raw); }
    catch (cause) { error = cause instanceof Error ? cause.message : 'Pinned pairs could not be read.'; }
    const activeKey = pair && comparisonPairKey(pair);
    const pinned = pairs.some(saved => comparisonPairKey(saved) === activeKey);

    async function update(selected: ComparisonPair, action: 'pin' | 'remove', control: HTMLButtonElement) {
        if (pending) return;
        setPending(true);
        setFeedback(undefined);
        try {
            await updateComparisonPin(selected, action);
            if (action === 'remove' && (!v10 || !control.hasAttribute('aria-pressed'))
                && (document.activeElement === control || document.activeElement === document.body)) {
                region.current?.focus();
            }
            setFeedback(action === 'remove' ? { text: 'Pinned pair removed.' } : { text: 'Pair pinned.', announceOnly: true });
        } catch (cause) {
            setFeedback({ text: cause instanceof Error ? cause.message : 'Pinned pair changes could not be saved.' });
        } finally {
            setPending(false);
        }
    }

    const list = pairs.length > 0 && <>
            <div className={styles.pinHeading}><h3>Pinned pairs</h3><span>Saved on this device</span></div>
            <ul>{pairs.map(saved => {
                const [first, second] = saved;
                const label = `${first.symbol} (${first.market}) and ${second.symbol} (${second.market})`;
                return <li key={comparisonPairKey(saved)}>
                    <Link prefetch={false} href={href('research', {
                        ticker: first.symbol, market: first.market, tab: 'compare',
                        compareFirst: researchListingKey(first.market, first.symbol),
                        comparePeer: researchListingKey(second.market, second.symbol),
                    })}>{label}</Link>
                    <button type="button" aria-label={`Remove ${label}`} aria-disabled={pending}
                        onClick={event => void update(saved, 'remove', event.currentTarget)}>Remove</button>
                </li>;
            })}</ul>
    </>;
    return <section ref={region} className={styles.pins} aria-label="Pinned pairs" tabIndex={-1}>
        {pair && <button type="button" aria-disabled={(!v10 && pinned) || pending} disabled={raw === undefined || Boolean(error)}
            aria-pressed={v10 ? pinned : undefined}
            onClick={event => { if (v10 || !pinned) void update(pair, pinned ? 'remove' : 'pin', event.currentTarget); }}>
            {pinned ? v10 ? 'Unpin pair' : 'Pair pinned' : 'Pin pair'}
        </button>}
        <p className={!error && feedback?.announceOnly ? 'sr-only' : styles.pinStatus} role="status">{error || feedback?.text}</p>
        {v10 && list ? <details className={styles.pinnedPairs}><summary>Pinned pairs ({pairs.length})</summary>{list}</details> : list}
    </section>;
}
