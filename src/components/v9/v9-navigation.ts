'use client';

import { createContext, useContext } from 'react';

import type { SignalConfig } from '@/lib/signal-config';

export type V9View = 'home' | 'market' | 'portfolio' | 'discover' | 'research' | 'learn';
export type V9Href = (view: V9View, params?: Record<string, string>) => string;

/** Shared controls use their original destinations outside the V9 workspace. */
export const V9Navigation = createContext<V9Href | null>(null);
export const V9FindStock = createContext<(() => void) | null>(null);

export const V10Context = createContext(false);

export function useV10() {
    return useContext(V10Context);
}

export function workspaceHref(view: V9View, config: SignalConfig, params: Record<string, string> = {}, path: '/v9' | '/v10' = '/v9'): string {
    const query = new URLSearchParams({
        ...(view === 'market' ? {} : { view }),
        market: config.market,
        mode: config.mode,
        enableSocial: String(config.enableSocial),
        ...params,
    });
    return `${path}?${query}`;
}
