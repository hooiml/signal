'use client';

import { useEffect, useState } from 'react';
import { legacyMarketAnchors, marketRouteConfig } from '@/lib/legacy-routes';
import { readSignalConfig } from '@/lib/signal-config';
import { MarketView } from '../shared/MarketView';
import type { Market } from '../shared/market-display';
import styles from '../shared/market.module.css';

export function MarketV8Connected({ initialMarket }: { initialMarket?: Market }) {
    const [defaults, setDefaults] = useState<ReturnType<typeof readSignalConfig> | null>(null);
    useEffect(() => {
        const url = new URL(window.location.href);
        if (legacyMarketAnchors.has(url.hash.slice(1))) {
            url.pathname = '/market/tools';
            window.location.replace(url);
            return;
        }
        const timer = window.setTimeout(() => {
            const saved = readSignalConfig();
            setDefaults({ ...saved, config: { ...saved.config, ...marketRouteConfig(url.searchParams) } });
        }, 0);
        return () => window.clearTimeout(timer);
    }, []);
    if (!defaults) return <div className={styles.app}><main className={styles.canvas}><p role="status">Loading Market preferences…</p></main></div>;
    return <MarketView initialConfig={{ ...defaults.config, market: initialMarket ?? defaults.config.market }} initialPreferenceError={defaults.error} />;
}
