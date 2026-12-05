'use client';

import { parseMarketReplayIndex, parseMarketReplaySnapshot, type MarketReplaySnapshot } from '../types/market-replay';
import type { SignalConfig } from '../signal-config';
import type { DecisionPacket, DecisionPacketValuation } from './decision-packet';
import { normalizeResearchListingSymbol } from './listing-identity';
import { parseResearchValuationPlan } from './research-valuation-plan';
import type { ResearchRecord } from '../types/research';

async function readReplay(query: URLSearchParams, signal?: AbortSignal): Promise<unknown> {
    const response = await fetch(`/api/signals/replay?${query}`, { signal });
    const payload: unknown = await response.json();
    if (!response.ok) {
        const error = payload && typeof payload === 'object' && 'error' in payload ? payload.error : null;
        throw new Error(typeof error === 'string' ? error : 'Market snapshot unavailable.');
    }
    return payload;
}

export async function fetchLatestMarketContext({ market, mode, enableSocial }: SignalConfig, signal?: AbortSignal): Promise<MarketReplaySnapshot | null> {
    const query = new URLSearchParams({ market, mode, enableSocial: String(enableSocial) });
    const index = parseMarketReplayIndex(await readReplay(query, signal));
    if (index.market !== market || index.mode !== mode || index.enableSocial !== enableSocial) throw new Error('Market snapshot index did not match the selected settings.');
    const latest = index.summaries.find(summary => summary.hasFullEvidence && summary.origin === 'observed');
    if (!latest) return null;
    query.set('date', latest.date);
    const snapshot = parseMarketReplaySnapshot(await readReplay(query, signal));
    if (snapshot.summary.date !== latest.date || snapshot.summary.origin !== 'observed' || !snapshot.summary.hasFullEvidence) {
        throw new Error('Market snapshot did not match the latest observed reading.');
    }
    return snapshot;
}

export async function fetchDecisionPacketValuation(
    { market, symbol }: Pick<ResearchRecord, 'market' | 'symbol'>,
    signal: AbortSignal,
): Promise<DecisionPacketValuation> {
    const ticker = normalizeResearchListingSymbol(symbol);
    const response = await fetch(`/api/research/valuation-plan/${encodeURIComponent(ticker)}?market=${market}`, {
        signal, cache: 'no-store',
    });
    const result: unknown = await response.json();
    if (typeof result !== 'object' || result === null) return 'read-failed';
    if (response.status === 409 && 'code' in result && result.code === 'VALUATION_ASSIGNMENT_REQUIRED') return 'assignment-required';
    if (!response.ok || !('success' in result) || result.success !== true || !('data' in result)) return 'read-failed';
    const plan = parseResearchValuationPlan(result.data);
    return plan.ticker === ticker ? plan : 'read-failed';
}

const escapeHtml = (value: string): string => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const printHtml = (packet: DecisionPacket): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(packet.title)}</title>
<style>
body{font:14px/1.55 system-ui,sans-serif;color:#172033;max-width:900px;margin:32px auto;padding:0 24px}
button{padding:10px 14px;border:1px solid #172033;border-radius:6px;background:#fff;font-weight:700}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.55 ui-monospace,monospace}
@media print{button{display:none}body{margin:0;max-width:none;padding:0}}
</style></head><body><button type="button" onclick="window.print()">Print / Save as PDF</button><pre>${escapeHtml(packet.markdown)}</pre></body></html>`;

export function copyDecisionPacket(packet: DecisionPacket): Promise<void> {
    return navigator.clipboard.writeText(packet.markdown);
}

export function downloadDecisionPacket(packet: DecisionPacket): void {
    const url = URL.createObjectURL(new Blob([packet.markdown], { type: 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = packet.filename;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function openDecisionPacketPrintView(packet: DecisionPacket): void {
    const url = URL.createObjectURL(new Blob([printHtml(packet)], { type: 'text/html;charset=utf-8' }));
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
