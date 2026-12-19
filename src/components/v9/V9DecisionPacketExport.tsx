'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useEffect, useRef, useState } from 'react';
import { trackProductAnalyticsEvent } from '@/lib/product-analytics-client';
import { buildGuestDecisionPacket, buildResearchDecisionPacket, changedDecisionPacketSections, type DecisionPacket } from '@/lib/research/decision-packet';
import { copyDecisionPacket, downloadDecisionPacket, fetchDecisionPacketValuation, fetchLatestMarketContext, openDecisionPacketPrintView } from '@/lib/research/decision-packet-client';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { SignalConfig } from '@/lib/signal-config';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-workspace.module.css';

const packetTextClass = 'mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] p-3 text-xs leading-5 [overflow-wrap:anywhere]';

export function V9DecisionPacketExport({ record, snapshot, history, guest, hasGuestDraft, mode, enableSocial }: {
    readonly record: ResearchRecord;
    readonly snapshot: ResearchSnapshot | null;
    readonly history: Map<string, DecisionPacket>;
    readonly guest: boolean;
    readonly hasGuestDraft: boolean;
    readonly mode: SignalConfig['mode'];
    readonly enableSocial: boolean;
}) {
    const [generating, setGenerating] = useState(false);
    const [frozen, setFrozen] = useState<{ packet: DecisionPacket; previous: DecisionPacket | null; source: ResearchRecord } | null>(null);
    const [copyFeedback, setCopyFeedback] = useState<{ packet: DecisionPacket; message: string } | null>(null);
    const packet = frozen?.packet;
    const previous = frozen?.previous;
    const changes = packet && previous ? changedDecisionPacketSections(previous, packet) : [];
    const changed = frozen && (guest
        ? frozen.source.notes !== record.notes || frozen.source.companyName !== record.companyName
        : frozen.source.revision !== record.revision);
    const request = useRef<AbortController | null>(null);

    useEffect(() => () => request.current?.abort(), []);

    async function generate() {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setGenerating(true);
        const [marketContext, valuationPlan] = await Promise.all([
            fetchLatestMarketContext({ market: record.market, mode, enableSocial }, controller.signal).catch(() => null),
            guest ? undefined : fetchDecisionPacketValuation(record, controller.signal).catch(() => 'read-failed' as const),
        ]);
        if (controller.signal.aborted) return;
        const input = {
            record,
            generatedAt: new Date().toISOString(),
            marketContext,
            marketContextOptions: { mode, enableSocial },
        };
        const packet = guest ? buildGuestDecisionPacket(input) : buildResearchDecisionPacket({ ...input, snapshot, valuationPlan });
        const key = researchListingKey(record.market, record.symbol);
        const previous = history.get(key) ?? null;
        history.set(key, packet);
        setFrozen({ packet, previous, source: record });
        request.current = null;
        setGenerating(false);
    }

    async function copy() {
        if (!packet) return;
        try {
            await copyDecisionPacket(packet);
            setCopyFeedback({ packet, message: 'Markdown copied.' });
        } catch {
            setCopyFeedback({ packet, message: 'Clipboard unavailable. Use Download Markdown to save this packet.' });
        }
    }

    function exportPacket(format: 'markdown' | 'print') {
        if (!packet) return;
        if (format === 'markdown') downloadDecisionPacket(packet);
        else openDecisionPacketPrintView(packet);
        trackProductAnalyticsEvent({ name: 'packet_exported', surface: 'research', workspace: 'packets', attributes: { format } });
    }

    return <div className={styles.researchStack}>
        <div><button type="button" className={styles.ghostBtn} aria-controls={packet ? 'v9-decision-packet' : undefined}
            disabled={generating} onClick={() => void generate()}>{generating ? 'Preparing decision packet…' : 'Export decision packet'}</button></div>
        {guest && hasGuestDraft && <p>The packet uses your saved note. Save the draft to include your edits.</p>}
        {frozen && packet && <section className={styles.card} id="v9-decision-packet" aria-labelledby="v9-decision-packet-title">
            <div className={styles.sectionHead}>
                <div>
                    <h2 id="v9-decision-packet-title">{packet.title}</h2>
                    <p role="status">Frozen <time dateTime={packet.generatedAt}>{packet.generatedAt}</time>
                        {guest ? ' · Browser-local guest record' : ` · revision ${frozen.source.revision}`}
                        {' · '}{packet.marketSnapshotDate ? `Market Pulse ${packet.marketSnapshotDate}` : 'Market Pulse unavailable'}</p>
                    {changed && <p role="alert">Saved research changed after this packet was frozen. Export again to include your changes.</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                    <ActionIconButton icon="copy" label="Copy Markdown" className={styles.ghostBtn} onClick={() => void copy()} />
                    <button type="button" className={styles.primaryBtn} onClick={() => exportPacket('markdown')}>Download Markdown</button>
                    <button type="button" className={styles.ghostBtn} onClick={() => exportPacket('print')}>Open print / PDF view</button>
                </div>
            </div>
            {copyFeedback?.packet === packet && <p role="status">{copyFeedback.message}</p>}
            {previous && <section className="mt-3" aria-labelledby="v9-decision-packet-comparison">
                <h3 id="v9-decision-packet-comparison">Changes since previous packet</h3>
                <p>Previous packet frozen <time dateTime={previous.generatedAt}>{previous.generatedAt}</time></p>
                {changes.length === 0 ? <p>No packet content changed.</p> : <ul className="mt-1">
                    {changes.map(change => <li key={change.title}>
                        <details className="py-1">
                            <summary className="cursor-pointer py-2 text-xs font-semibold text-[var(--link)] hover:underline">{change.title}</summary>
                            <p>Previous packet</p>
                            {change.previous === null ? <p>Section unavailable.</p> : <pre className={packetTextClass}>{change.previous}</pre>}
                            <p className="mt-2">Current packet</p>
                            {change.current === null ? <p>Section unavailable.</p> : <pre className={packetTextClass}>{change.current}</pre>}
                        </details>
                    </li>)}
                </ul>}
            </section>}
            <pre data-testid="decision-packet-preview" className={packetTextClass}>{packet.markdown}</pre>
        </section>}
    </div>;
}
