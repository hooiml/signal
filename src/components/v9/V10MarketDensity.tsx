'use client';

import { useSyncExternalStore } from 'react';
import styles from '@/components/shared/settings.module.css';

const key = 'signal-v10-market-density-v1';
const standard = { compact: false, temporary: false };
const compact = { compact: true, temporary: false };
let tabChoice: typeof standard | null = null;

function subscribe(notify: () => void) {
    function onStorage(event: StorageEvent) {
        if (event.key !== key && event.key !== null) return;
        if (event.storageArea !== window.localStorage) return;
        tabChoice = null;
        notify();
    }
    window.addEventListener(key, notify);
    window.addEventListener('storage', onStorage);
    return () => {
        window.removeEventListener(key, notify);
        window.removeEventListener('storage', onStorage);
    };
}

function readDensity() {
    if (tabChoice) return tabChoice;
    try { return window.localStorage.getItem(key) === 'compact' ? compact : standard; }
    catch { return standard; }
}

const defaultDensity = () => standard;
const skip = () => () => {};

export function useMarketDensity(enabled: boolean) {
    return useSyncExternalStore(enabled ? subscribe : skip, enabled ? readDensity : defaultDensity, defaultDensity);
}

export function V10MarketDensity() {
    const { compact, temporary } = useMarketDensity(true);
    function change(next: boolean) {
        try {
            if (next) window.localStorage.setItem(key, 'compact');
            else window.localStorage.removeItem(key);
            tabChoice = null;
        } catch {
            tabChoice = { compact: next, temporary: true };
        }
        window.dispatchEvent(new Event(key));
    }
    return <>
        <label className={styles.check}>
            <input type="checkbox" role="switch" checked={compact} onChange={event => change(event.target.checked)} />
            Compact Market cards
        </label>
        {temporary && <p role="status">Card spacing changed in this tab. Your browser couldn’t save it for next time.</p>}
    </>;
}
