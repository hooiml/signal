'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import Link from 'next/link';
import { EvidenceDocumentDiffV6 } from '@/components/v6/EvidenceDocumentDiffV6';
import { readRecentSecFilings, type SecFilingDiscoveryResult } from '@/lib/research/sec-filing-selection';
import type { ResearchRecord } from '@/lib/types/research';
import styles from './v9-workspace.module.css';

export function V9FilingEvidence({ record, symbol, accession, filingsHref, evidenceHref, onSaveStock, ...editor }: {
    readonly record: ResearchRecord | null;
    readonly symbol: string;
    readonly accession: string | null;
    readonly filingsHref: string;
    readonly evidenceHref: string;
    readonly onSaveStock: (issuer: string) => void;
} & Pick<ComponentProps<typeof EvidenceDocumentDiffV6>, 'theme' | 'saving' | 'saveError' | 'onSave' | 'onOpen'>) {
    const [discovery, setDiscovery] = useState<SecFilingDiscoveryResult | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!accession) return;
        const controller = new AbortController();
        void readRecentSecFilings(symbol, controller.signal).then(result => {
            if (!controller.signal.aborted) setDiscovery(result);
        });
        return () => controller.abort();
    }, [accession, attempt, symbol]);

    const filing = discovery?.status === 'ready' ? discovery.filings.find(item => item.accessionNumber === accession) : undefined;
    if (accession && !discovery) return <p role="status">Loading the selected SEC filing…</p>;
    if (accession && !filing) return <>
        <p role="alert">{discovery?.status === 'degraded' ? discovery.message : `SEC filing ${accession} is unavailable for ${symbol}.`}</p>
        {discovery?.status === 'degraded' && discovery.retryable && <button type="button" className={styles.ghostBtn} onClick={() => {
            setDiscovery(null);
            setAttempt(current => current + 1);
        }}>Retry</button>}{' '}
        <Link className={styles.ghostBtn} href={filingsHref}>Open filings</Link>{' '}
        <Link className={styles.ghostBtn} href={evidenceHref}>Capture a manual citation</Link>
    </>;

    if (record) return <EvidenceDocumentDiffV6 {...editor} records={[record]} initialSymbol={symbol} initialFiling={filing} />;
    if (!filing || discovery?.status !== 'ready') return null;

    return <>
        <p>Save {symbol} (US) to cite this filing.</p>
        <p>{filing.title} · SEC accession {filing.accessionNumber}</p>
        <button type="button" className={styles.primaryBtn} disabled={editor.saving}
            onClick={() => onSaveStock(discovery.issuer || symbol)}>{editor.saving ? 'Saving…' : 'Save stock'}</button>
        {editor.saveError && <p role="alert">{editor.saveError}</p>}
    </>;
}
