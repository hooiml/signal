'use client';

import { useState, useSyncExternalStore } from 'react';
import styles from '@/components/shared/settings.module.css';

const key = 'signal-v9-character-shortcuts';
const changed = 'v9-character-shortcuts-changed';
let sessionChoice: boolean | null = null;

function subscribe(notify: () => void) {
    const onStorage = (event: StorageEvent) => {
        if ((event.key === key || event.key === null) && event.storageArea === window.localStorage) {
            sessionChoice = null;
            notify();
        }
    };
    window.addEventListener(changed, notify);
    window.addEventListener('storage', onStorage);
    return () => {
        window.removeEventListener(changed, notify);
        window.removeEventListener('storage', onStorage);
    };
}

function readChoice() {
    if (sessionChoice !== null) return sessionChoice;
    // Only an absent preference enables shortcuts. Preserve unknown stored values.
    try { return window.localStorage.getItem(key) === null; }
    catch { return false; }
}

export function useCharacterShortcuts() {
    return useSyncExternalStore(subscribe, readChoice, () => false);
}

export function V9ShortcutPreference() {
    const enabled = useCharacterShortcuts();
    const [saveFailed, setSaveFailed] = useState(false);
    function change(next: boolean) {
        try {
            if (next) window.localStorage.removeItem(key);
            else window.localStorage.setItem(key, 'off');
            sessionChoice = null;
            setSaveFailed(false);
        } catch {
            sessionChoice = next;
            setSaveFailed(true);
        }
        window.dispatchEvent(new Event(changed));
    }
    return <section className={styles.section} aria-label="Keyboard shortcuts">
        <h3>Keyboard shortcuts</h3>
        <label className={styles.check}>
            <input type="checkbox" role="switch" checked={enabled} onChange={event => change(event.target.checked)} />
            Enable character shortcuts
        </label>
        <p>Use ? for help and g followed by a letter to open a module.</p>
        {saveFailed && <p role="alert">Preference applied in this tab. Browser storage is unavailable, so it may reset after reload.</p>}
    </section>;
}
