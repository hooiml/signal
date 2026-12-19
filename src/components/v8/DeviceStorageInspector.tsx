'use client';

import { useEffect, useState } from 'react';
import { isDeviceStorageEvent, readDeviceStorage } from '@/lib/device-storage';
import { SIGNAL_CONFIG_CHANGE_EVENT } from '@/lib/signal-config';
import styles from './v8-settings.module.css';
import inspectorStyles from './device-storage-inspector.module.css';

type Category = ReturnType<typeof readDeviceStorage>[number];
const utcDateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

export function DeviceStorageInspector({ onBusyChange, onDefaultsCleared }: {
    onBusyChange: (busy: boolean) => void;
    onDefaultsCleared: () => void;
}) {
    const [categories, setCategories] = useState(readDeviceStorage);
    const [clearing, setClearing] = useState<Category['id'] | null>(null);
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        const refresh = () => setCategories(readDeviceStorage());
        const onStorage = (event: StorageEvent) => { if (isDeviceStorageEvent(event.key)) refresh(); };
        window.addEventListener('storage', onStorage);
        window.addEventListener(SIGNAL_CONFIG_CHANGE_EVENT, refresh);
        return () => {
            window.removeEventListener('storage', onStorage);
            window.removeEventListener(SIGNAL_CONFIG_CHANGE_EVENT, refresh);
        };
    }, []);

    async function clearCategory(category: Category) {
        if (clearing || !window.confirm(category.confirmation)) return;
        setClearing(category.id);
        onBusyChange(true);
        setError('');
        setStatus('');
        try {
            await category.clear();
            if (category.id === 'signal-defaults') onDefaultsCleared();
            setStatus(`${category.label} cleared from this browser.`);
        } catch (cause) {
            setError(category.id === 'guest-research' && cause instanceof Error ? cause.message
                : `Could not clear ${category.label.toLowerCase()} from this browser. Check browser storage and try again.`);
        } finally {
            setCategories(readDeviceStorage());
            setClearing(null);
            onBusyChange(false);
        }
    }

    return <section className={styles.section} aria-label="Device storage">
        <h3>Device storage</h3>
        <p>Saved in this browser profile.</p>
        <ul className={inspectorStyles.categories}>
            {categories.map(category => <li key={category.id} data-testid={`device-storage-${category.id}`}>
                <div>
                    <strong>{category.label}</strong>
                    <p>{category.summary?.counts ?? 'Saved data could not be read.'}</p>
                    {category.summary?.latest && <p>{category.summary.latest.label}{' '}
                        <time dateTime={category.summary.latest.timestamp}>{utcDateTime.format(new Date(category.summary.latest.timestamp))} UTC</time>
                    </p>}
                </div>
                {!category.summary?.empty && <button className={styles.danger} type="button" disabled={clearing !== null} onClick={() => void clearCategory(category)}>
                    {clearing === category.id ? 'Clearing…' : category.action}
                </button>}
            </li>)}
        </ul>
        {error && <p role="alert">{error}</p>}
        {status && <p role="status">{status}</p>}
    </section>;
}
