'use client';

import { useEffect, useState } from 'react';
import { parseConnectedSignal } from '@/components/shared/MarketConnectedData';
import { readData, readPolicies } from '@/components/shared/read-data';
import { readWorkspaceData, scoreUrl } from '@/components/shared/workspace-read';
import type { SignalConfig } from '@/lib/signal-config';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { getLivePulseSnapshot, isCompletePulse } from '@/lib/v9-live-market-pulse';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { parseMarketReplayIndex, parseMarketReplaySnapshot } from '@/lib/types/market-replay';
import { latestArchivedPulse, replayIndicators } from '@/lib/v9-archived-pulse';

export type SignalSlot = {
    readonly signal: MarketSignal | null;
    readonly loading: boolean;
    readonly error: string;
    readonly receivedAt?: string;
    readonly archive?: SavedMarketPulse;
};

const emptySlot: SignalSlot = { signal: null, loading: false, error: '' };

export function useV9MarketSignal(
    { market, mode, enableSocial }: SignalConfig,
    enabled: boolean,
    revision: number,
    saved?: SavedMarketPulse,
    recoverArchive = false,
): SignalSlot {
    const key = `${market}:${mode}:${enableSocial}`;
    const request = `${key}:${revision}`;
    const [state, setState] = useState<{ request: string; readings: Record<string, SignalSlot> }>({ request: '', readings: {} });

    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        const update = (change: (previous: SignalSlot) => SignalSlot) => {
            if (!controller.signal.aborted) setState(previous => ({
                request, readings: { ...previous.readings, [key]: change(previous.readings[key] ?? emptySlot) },
            }));
        };
        update(previous => ({ ...previous, archive: saved ?? previous.archive, loading: true, error: '' }));
        const url = scoreUrl({ market, mode, enableSocial });
        readWorkspaceData(url, controller.signal, readPolicies.score)
            .then(payload => parseConnectedSignal(payload, market, mode))
            .then(signal => {
                if (signal.metadata.source_included !== undefined && signal.metadata.source_included !== enableSocial) {
                    throw new Error('The score response does not match the selected source setting.');
                }
                const receivedAt = new Date().toISOString();
                update(previous => {
                    const prior = getLivePulseSnapshot(previous.signal) ?? saved ?? previous.archive;
                    if (prior && !isCompletePulse(signal, { market, mode, enableSocial }, prior)) {
                        return { ...previous, loading: false, error: 'The refresh did not return a newer or matching score and chart.' };
                    }
                    return { signal, loading: false, error: '', receivedAt };
                });
            })
            .catch(cause => update(previous => ({
                ...previous, loading: false, error: cause instanceof Error ? cause.message : 'Data could not be loaded.',
            })));
        return () => controller.abort();
    }, [market, mode, enableSocial, key, enabled, request, saved]);

    const current = state.readings[key];
    const recover = enabled && recoverArchive && state.request === request && !saved && !current?.signal
        && !!current?.error && !current.loading;
    useEffect(() => {
        if (!recover) return;
        const controller = new AbortController();
        const url = `/api/signals/replay?market=${market}&mode=${mode}&enableSocial=${enableSocial}`;
        const publish = (archive: SavedMarketPulse) => {
            if (controller.signal.aborted) return;
            setState(previous => {
                const slot = previous.readings[key];
                if (previous.request !== request || !slot?.error || slot.signal || slot.loading) return previous;
                const prior = slot.archive;
                if (prior && prior.snapshotDate > archive.snapshotDate) return previous;
                if (prior?.snapshotDate === archive.snapshotDate) {
                    const delta = Date.parse(archive.savedAt) - Date.parse(prior.savedAt);
                    if (delta < 0 || (delta === 0 && (prior.indicators?.length || !archive.indicators?.length))) return previous;
                }
                return { ...previous, readings: { ...previous.readings, [key]: { ...slot, archive } } };
            });
        };
        void (async () => {
            const index = parseMarketReplayIndex(await readData(url, controller.signal, readPolicies.archive));
            const archive = latestArchivedPulse(index, { market, mode, enableSocial }, Date.now());
            if (!archive || controller.signal.aborted) return;
            publish(archive);
            const detail = parseMarketReplaySnapshot(await readData(`${url}&date=${archive.snapshotDate}`, controller.signal, readPolicies.archive));
            const indicators = replayIndicators(archive, detail);
            if (indicators.length) publish({ ...archive, indicators });
        })().catch(() => { /* Retain the verified score, if any, and the original failure with Retry. */ });
        return () => controller.abort();
    }, [enableSocial, key, market, mode, recover, request]);

    // A cached setting can render once before its new fetch effect starts.
    return { ...(current ?? emptySlot), loading: enabled && (state.request !== request || (current?.loading ?? true)) };
}
