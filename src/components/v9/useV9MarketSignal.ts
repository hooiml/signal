'use client';

import { useEffect, useState } from 'react';
import { parseConnectedSignal } from '@/components/v8/MarketV8ConnectedData';
import { readData, readPolicies } from '@/components/v8/read-data';
import type { SignalConfig } from '@/lib/signal-config';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { getLivePulseSnapshot, isCompletePulse } from '@/lib/v9-live-market-pulse';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';

export type SignalSlot = {
    readonly signal: MarketSignal | null;
    readonly loading: boolean;
    readonly error: string;
    readonly receivedAt?: string;
};

const emptySlot: SignalSlot = { signal: null, loading: false, error: '' };

export function useV9MarketSignal(
    { market, mode, enableSocial }: SignalConfig,
    enabled: boolean,
    revision: number,
    saved?: SavedMarketPulse,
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
        update(previous => ({ ...previous, loading: true, error: '' }));
        const url = `/api/signals/v2?market=${market}&mode=${mode}&enableSocial=${enableSocial}`;
        readData(url, controller.signal, readPolicies.score)
            .then(payload => parseConnectedSignal(payload, market, mode))
            .then(signal => {
                if (signal.metadata.source_included !== undefined && signal.metadata.source_included !== enableSocial) {
                    throw new Error('The score response does not match the selected source setting.');
                }
                const receivedAt = new Date().toISOString();
                update(previous => {
                    const prior = getLivePulseSnapshot(previous.signal) ?? saved;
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
    // A cached setting can render once before its new fetch effect starts.
    return { ...(current ?? emptySlot), loading: enabled && (state.request !== request || (current?.loading ?? true)) };
}
