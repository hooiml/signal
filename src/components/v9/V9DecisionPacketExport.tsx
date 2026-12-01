'use client';

import { useEffect, useRef, useState } from 'react';
import { trackProductAnalyticsEvent } from '@/lib/product-analytics-client';
import { buildGuestDecisionPacket, buildResearchDecisionPacket, type DecisionPacket } from '@/lib/research/decision-packet';
import { downloadDecisionPacket, fetchLatestMarketContext, openDecisionPacketPrintView } from '@/lib/research/decision-packet-client';
import type { SignalConfig } from '@/lib/signal-config';
import type { MarketReplaySnapshot } from '@/lib/types/market-replay';
import type { ResearchRecord } from '@/lib/types/research';
import styles from './v9-workspace.module.css';

export function V9DecisionPacketExport({ record, guest, hasGuestDraft, mode, enableSocial }: {
    readonly record: ResearchRecord;
    readonly guest: boolean;
    readonly hasGuestDraft: boolean;
    readonly mode: SignalConfig['mode'];
    readonly enableSocial: boolean;
}) {
    const [generating, setGenerating] = useState(false);
    const [frozen, setFrozen] = useState<{ packet: DecisionPacket; source: ResearchRecord } | null>(null);
    const packet = frozen?.packet;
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
        let marketContext: MarketReplaySnapshot | null = null;
        try {
            marketContext = await fetchLatestMarketContext({ market: record.market, mode, enableSocial }, controller.signal);
        } catch {
            // The packet records a missing market snapshot and still preserves the saved thesis.
        }
        if (controller.signal.aborted) return;
        const input = {
            record,
            generatedAt: new Date().toISOString(),
            marketContext,
            marketContextOptions: { mode, enableSocial },
        };
        setFrozen({ packet: guest ? buildGuestDecisionPacket(input) : buildResearchDecisionPacket(input), source: record });
        request.current = null;
        setGenerating(false);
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
                    <button type="button" className={styles.primaryBtn} onClick={() => exportPacket('markdown')}>Download Markdown</button>
                    <button type="button" className={styles.ghostBtn} onClick={() => exportPacket('print')}>Open print / PDF view</button>
                </div>
            </div>
            <pre data-testid="decision-packet-preview" className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] p-3 text-xs leading-5 [overflow-wrap:anywhere]">{packet.markdown}</pre>
        </section>}
    </div>;
}
