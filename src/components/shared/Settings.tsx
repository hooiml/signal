'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { useV10, V9Navigation } from '@/components/v9/v9-navigation';
import { V10MarketDensity } from '@/components/v9/V10MarketDensity';
import { V10WorkspaceLayout } from '@/components/v9/V10WorkspaceLayout';
import { DEFAULT_SIGNAL_CONFIG, readNewsDefault, readSignalConfig, writeSignalConfig, type SignalConfig } from '@/lib/signal-config';
import { exportGuestWorkspace, readGuestDraftRecovery } from '@/lib/research/guest-workspace';
import { ownerUnlockHref } from '@/lib/owner-access-client';
import { restartFirstVisit } from '@/lib/v8-first-visit';
import { V8ThemeControl } from './ThemeControl';
import styles from './settings.module.css';

const GuestNoteImport = dynamic(() => import('./GuestNoteImport').then(module => module.GuestNoteImport),
    { loading: () => <p role="status">Loading guest import…</p> });
const DeviceStorageInspector = dynamic(() => import('./DeviceStorageInspector').then(module => module.DeviceStorageInspector),
    { loading: () => <p role="status">Loading device storage…</p> });
const EncryptedBackup = dynamic(() => import('@/components/v6/EncryptedResearchBackupV6').then(module => module.EncryptedResearchBackupV6),
    { loading: () => <p role="status">Loading encrypted backup…</p> });

/** Shared modal stays beside the page, so opening it never unmounts an editor. */
export function V8Settings({ hasUnsavedGuestNotes = false, onDefaultsSaved, ownerBackup, workspacePreferences }: {
    hasUnsavedGuestNotes?: boolean;
    workspacePreferences?: ReactNode;
    onDefaultsSaved?: () => void;
    ownerBackup?: {
        records: readonly ResearchRecord[];
        theme: ResearchThemeV6;
        onRestored: (restored: readonly ResearchRecord[]) => void;
        onImported: (record: ResearchRecord) => void;
        onAccessLost: () => void;
    };
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const dataHeading = useRef<HTMLHeadingElement>(null);
    const tourHeading = useRef<HTMLHeadingElement>(null);
    const v9 = useContext(V9Navigation);
    const v10 = useV10();
    const [news, setNews] = useState(true);
    const trigger = useRef<HTMLButtonElement>(null);
    const title = useId();
    const [open, setOpen] = useState(false);
    const [showBackup, setShowBackup] = useState(false);
    const [restoring, setRestoring] = useState(false);
    const [config, setConfig] = useState<SignalConfig>(DEFAULT_SIGNAL_CONFIG);
    const [preferenceError, setPreferenceError] = useState('');
    const [saved, setSaved] = useState('');
    const [guestError, setGuestError] = useState('');
    const [guestStatus, setGuestStatus] = useState('');
    const [busy, setBusy] = useState(false);
    const [importing, setImporting] = useState(false);
    const [accessError, setAccessError] = useState('');
    const [tourStatus, setTourStatus] = useState('');
    const [tourError, setTourError] = useState('');
    const [tourBusy, setTourBusy] = useState(false);
    const [unlockHref, setUnlockHref] = useState(ownerUnlockHref('/research-v8'));

    useEffect(() => {
        if (!open) return;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = overflow; };
    }, [open]);

    function show() {
        const defaults = readSignalConfig();
        if (v10) setNews(readNewsDefault(defaults.config.enableSocial));
        setConfig(defaults.config); setPreferenceError(defaults.error); setSaved('');
        setGuestError(''); setGuestStatus('');
        setAccessError('');
        setTourStatus(''); setTourError('');
        setUnlockHref(ownerUnlockHref(window.location.pathname + window.location.search + window.location.hash));
        dialog.current?.showModal();
        dialog.current?.scrollTo(0, 0);
        setOpen(true);
    }
    function close() {
        dialog.current?.close();
        setOpen(false);
        setShowBackup(false);
        trigger.current?.focus({ preventScroll: true });
    }

    function jumpTo(heading: HTMLHeadingElement | null) {
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView({ block: 'start' });
    }

    function saveDefaults() {
        try {
            writeSignalConfig(config, v10 ? news : undefined); setPreferenceError('');
            onDefaultsSaved?.();
            setSaved('Defaults saved. They apply the next time Market opens.');
        } catch (cause) { setPreferenceError(cause instanceof Error ? cause.message : 'Could not save defaults.'); setSaved(''); }
    }
    async function restartTour() {
        setTourBusy(true); setTourError(''); setTourStatus('');
        try { await restartFirstVisit(); setTourStatus('Tour restarted. Start with Market.'); }
        catch (cause) { setTourError(cause instanceof Error ? cause.message : 'Tour progress was not saved.'); }
        finally { setTourBusy(false); }
    }
    function exportGuest() {
        setGuestError(''); setGuestStatus('');
        try {
            let hasBackups = true;
            try { const recovery = readGuestDraftRecovery({ includeUnsaved: true }); hasBackups = recovery.drafts.length > 0 || recovery.unreadableCount > 0; }
            catch { /* Saved-only export validates independently. */ }
            if ((hasUnsavedGuestNotes || hasBackups) && !window.confirm('Unsaved drafts are not included in this export. Cancel to restore and save them first, or continue to export saved notes only.')) return;
            const url = URL.createObjectURL(new Blob([exportGuestWorkspace()], { type: 'application/json' }));
            const link = document.createElement('a'); link.href = url; link.download = 'signal-guest-research.json'; link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setGuestStatus('Saved guest research exported. Unsaved drafts are excluded.');
        } catch (cause) { setGuestError(cause instanceof Error ? cause.message : 'Device storage is unavailable.'); }
    }

    return <>
        <button ref={trigger} type="button" className={styles.trigger} aria-haspopup="dialog" aria-expanded={open} onClick={show}
            aria-label="Settings" title="Settings">
            {v9 ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h5m4 0h7M4 17h9m4 0h3" /><circle cx="11" cy="7" r="2.5" /><circle cx="15" cy="17" r="2.5" />
            </svg> : 'Settings'}
        </button>
        <dialog ref={dialog} className={styles.dialog} data-v9={!!v9} data-backup={showBackup && !!ownerBackup} aria-labelledby={title}
            onKeyDown={event => {
                if (event.key !== 'Tab') return;
                const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], select:not(:disabled), textarea:not(:disabled), input:not([type="radio"]):not(:disabled), input[type="radio"]:checked:not(:disabled)'));
                const first = controls[0];
                const last = controls.at(-1);
                if (event.shiftKey && document.activeElement === first && last) {
                    event.preventDefault(); last.focus();
                } else if (!event.shiftKey && document.activeElement === last && first) {
                    event.preventDefault(); first.focus();
                }
            }}
            onCancel={event => {
                event.preventDefault();
                if (!busy && !restoring && !importing) close();
            }}>
            <div className={styles.heading}><h2 id={title}>Settings</h2><ActionIconButton icon="close" label="Close settings" disabled={busy || restoring || importing} onClick={close} /></div>
            {v9 && <div className={styles.jumpLinks}>
                <button type="button" onClick={() => jumpTo(tourHeading.current)}>Quick tour</button>
                <button type="button" aria-label="Go to data and export" onClick={() => jumpTo(dataHeading.current)}>Data and export</button>
            </div>}
            <section className={styles.section} aria-label="Appearance">
                <h3>Appearance</h3><p>Auto follows your device.{v10 && ' Appearance changes apply immediately.'}</p>
                <V8ThemeControl />
                {v10 && open && <V10MarketDensity />}
            </section>
            {v10 && open && <V10WorkspaceLayout />}
            <section className={styles.section} aria-label="Market defaults">
                <h3>Market defaults</h3><p>{v9 ? 'These apply in this browser. Links can override them.' : 'Used when Market opens in this browser. A market in the link takes priority.'}</p>
                <div className={styles.fields}>
                    <div><label htmlFor={`${title}-market`}>Default market</label><select id={`${title}-market`} value={config.market} onChange={event => { setConfig({ ...config, market: event.target.value === 'MY' ? 'MY' : 'US' }); setSaved(''); }}><option value="US">United States</option><option value="MY">Malaysia</option></select></div>
                    <div><label htmlFor={`${title}-mode`}>Default mode</label><select id={`${title}-mode`} value={config.mode} onChange={event => { setConfig({ ...config, mode: event.target.value === 'contrarian' ? 'contrarian' : 'standard' }); setSaved(''); }}><option value="standard">Momentum</option><option value="contrarian">Contrarian</option></select></div>
                </div>
                <label className={styles.check}><input type="checkbox" checked={config.enableSocial} onChange={event => { setConfig({ ...config, enableSocial: event.target.checked }); setSaved(''); }} />{v10 ? 'Include social in the US score' : 'Include social in score'}</label>
                {v10 && <label className={styles.check}><input type="checkbox" checked={news}
                    onChange={event => { setNews(event.target.checked); setSaved(''); }} />Include news in the Malaysia score</label>}
                {preferenceError && <p role="alert">{preferenceError}</p>}
                <div><button className={styles.primary} type="button" onClick={saveDefaults}>{v10 ? 'Save market defaults' : 'Save defaults'}</button></div>
                {saved && <p role="status">{saved}</p>}
            </section>
            {open && workspacePreferences}
            <section className={styles.section} aria-label="First visit">
                <h3 ref={tourHeading} tabIndex={v9 ? -1 : undefined}>{v9 ? 'Quick tour' : 'First visit'}</h3>
                <p>{v9 ? 'Read the market score, open a stock and save it.' : 'Three steps: the Market score, reading a stock and saving it.'}</p>
                <div><button type="button" disabled={tourBusy} onClick={() => void restartTour()}>{tourBusy ? 'Restarting…' : 'Restart tour'}</button></div>
                {tourError && <p role="alert">{tourError}</p>}
                {tourStatus && <><p role="status">{tourStatus}</p><a href={v9?.('market', { tour: '1' }) ?? '/main-v8'} target="_blank" rel="noopener noreferrer">Open Market (new tab)</a></>}
            </section>
            <section className={styles.data} aria-labelledby={`${title}-data`}>
                <h2 ref={dataHeading} tabIndex={-1} id={`${title}-data`}>Data and export</h2>
                <section className={styles.section} aria-label="Guest data">
                    <h3>Guest data on this device</h3><p>Saved only in this browser. Anyone using this browser profile can read it.</p>
                    <p>Export includes saved notes only. Save drafts in Research first.</p>
                    {v10 && <p>Lists, favourites and portfolio imports stay in this browser.</p>}
                    <div><button type="button" disabled={busy} onClick={exportGuest}>Export guest research</button></div>
                    {guestError && <p role="alert">{guestError}</p>}{guestStatus && <p role="status">{guestStatus}</p>}
                </section>
                {open && <DeviceStorageInspector onBusyChange={setBusy} onDefaultsCleared={() => {
                    setConfig(DEFAULT_SIGNAL_CONFIG); setPreferenceError(''); setSaved(''); onDefaultsSaved?.();
                }} />}
                {open && ownerBackup && <fieldset className={styles.importControls} disabled={busy || restoring || importing}><GuestNoteImport onImported={ownerBackup.onImported} onBusyChange={setImporting} onAccessLost={message => {
                    setAccessError(message); setShowBackup(false); ownerBackup.onAccessLost();
                }} /></fieldset>}
                <section className={styles.section} aria-label="Owner workspace"><h3>Owner workspace</h3>
                    {accessError && <p role="alert">{accessError}</p>}
                    {ownerBackup ? <>
                        <button type="button" aria-expanded={showBackup} disabled={restoring} onClick={() => setShowBackup(value => !value)}>Backup and restore</button>
                        {open && showBackup && <EncryptedBackup {...ownerBackup} recordsLoadState="ready" showPrivateSync={false} onRestoring={setRestoring} />}
                    </> : <><p>Open your owner workspace to import saved guest notes.</p><a href={unlockHref} target="_blank" rel="noopener noreferrer">Open owner workspace (new tab) ↗</a></>}
                </section>
            </section>
        </dialog>
    </>;
}
