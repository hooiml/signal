'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { parseConnectedSignal } from '@/components/shared/MarketConnectedData';
import { readData, readPolicies } from '@/components/shared/read-data';
import { readWorkspaceData, scoreUrl } from '@/components/shared/workspace-read';
import type { SignalConfig } from '@/lib/signal-config';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { getLivePulseSnapshot, isCompletePulse, isOlderPulse } from '@/lib/v9-live-market-pulse';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { parseMarketReplayIndex, parseMarketReplaySnapshot } from '@/lib/types/market-replay';
import { latestArchivedPulse, replayIndicators } from '@/lib/v9-archived-pulse';

export type SignalSlot = {
    readonly signal: MarketSignal | null;
    readonly otherMarketHistory?: MarketSignal['metadata']['score_history'];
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

    const previousSnapshot = useEffectEvent(() => {
        const slot = state.readings[key];
        return getLivePulseSnapshot(slot?.signal ?? null) ?? saved ?? slot?.archive;
    });

    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        const update = (change: (previous: SignalSlot) => SignalSlot) => {
            if (!controller.signal.aborted) setState(previous => ({
                request, readings: { ...previous.readings, [key]: change(previous.readings[key] ?? emptySlot) },
            }));
        };
        update(previous => ({ ...previous, archive: saved ?? previous.archive, loading: true, error: '' }));
        const config = { market, mode, enableSocial };
        const url = scoreUrl(config);
        const started = performance.now();
        const parse = (payload: unknown) => {
            controller.signal.throwIfAborted();
            const signal = parseConnectedSignal(payload, market, mode);
            if (signal.metadata.source_included !== undefined && signal.metadata.source_included !== enableSocial) {
                throw new Error('The score response does not match the selected source setting.');
            }
            return signal;
        };
        void (async () => {
            let signal = parse(await readWorkspaceData(url, controller.signal, readPolicies.score));
            const prior = previousSnapshot();
            const retry = isOlderPulse(signal, config, prior);
            if (retry) {
                const budgetMs = readPolicies.score.budgetMs - (performance.now() - started);
                if (budgetMs <= 0) throw new Error('Request deadline exceeded. Retry when ready.');
                signal = parse(await readData(url + '&refresh=true', controller.signal,
                    { ...readPolicies.score, budgetMs, retry: false }));
            }
            if (prior && !isCompletePulse(signal, config, prior)) {
                throw new Error('The refresh did not return a newer or matching score and chart.');
            }
            const receivedAt = new Date().toISOString();
            update(() => ({ signal, loading: false, error: '', receivedAt }));
            performance.measure?.(retry ? 'signal:score:recovered' : 'signal:score:success', { start: started });
        })().catch(cause => {
            if (controller.signal.aborted) return;
            update(previous => ({
                ...previous, loading: false, error: cause instanceof Error ? cause.message : 'Data could not be loaded.',
            }));
            performance.measure?.('signal:score:failure', { start: started });
        });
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

    // Only reuse a matching setting the user already opened in this workspace.
    const other = state.readings[`${market === 'US' ? 'MY' : 'US'}:${mode}:${enableSocial}`];
    const through = getLivePulseSnapshot(other?.signal ?? null)?.snapshotDate;
    return {
        ...(current ?? emptySlot),
        otherMarketHistory: through && !other.error && !current?.error && other.signal?.metadata.source_included === enableSocial
            && current?.signal?.metadata.source_included === enableSocial
            ? other.signal.metadata.score_history?.filter(row => row.date <= through) : undefined,
        // A cached setting can render once before its new fetch effect starts.
        loading: enabled && (state.request !== request || (current?.loading ?? true)),
    };
}
