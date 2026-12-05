'use client';

import { useEffect, useRef, useState } from 'react';
import { ownerAccessIssue, ownerAccessMessage } from '@/lib/owner-access-client';
import { GUEST_WORKSPACE_CLEARED_EVENT, GUEST_WORKSPACE_CLEAR_STORAGE_KEY, readGuestWorkspace } from '@/lib/research/guest-workspace';
import { parseResearchRecord } from '@/lib/research/input';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { ResearchRecord } from '@/lib/types/research';
import { parseWatchlist } from './research-v8-connected-data';
import styles from './v8-settings.module.css';

type Row = {
    key: string;
    guest: Pick<ResearchRecord, 'market' | 'symbol' | 'companyName' | 'notes'>;
    owner?: ResearchRecord;
    stale?: boolean;
    message?: string;
};

export function GuestNoteImport({ onImported, onAccessLost, onBusyChange }: {
    onImported: (record: ResearchRecord) => void;
    onAccessLost: (message: string) => void;
    onBusyChange: (busy: boolean) => void;
}) {
    const [rows, setRows] = useState<Row[] | null>(null);
    const [confirming, setConfirming] = useState('');
    const [error, setError] = useState('');
    const identity = useRef<string | null>(null);
    const pending = useRef<AbortController | null>(null);

    useEffect(() => {
        const forget = () => {
            pending.current?.abort();
            pending.current = null;
            onBusyChange(false);
            setRows(null);
            setConfirming('');
            setError('');
        };
        const onStorage = (event: StorageEvent) => {
            if (event.key === null || event.key === GUEST_WORKSPACE_CLEAR_STORAGE_KEY) forget();
        };
        window.addEventListener('storage', onStorage);
        window.addEventListener(GUEST_WORKSPACE_CLEARED_EVENT, forget);
        return () => {
            window.removeEventListener('storage', onStorage);
            window.removeEventListener(GUEST_WORKSPACE_CLEARED_EVENT, forget);
            pending.current?.abort();
            onBusyChange(false);
        };
    }, [onBusyChange]);

    async function run(action: (signal: AbortSignal) => Promise<void>) {
        if (pending.current) return;
        const controller = new AbortController();
        pending.current = controller;
        onBusyChange(true);
        setConfirming('');
        setError('');
        const timeout = window.setTimeout(() => {
            controller.abort();
            setRows(null);
            setError('Import request timed out. Preview again to see which notes were saved.');
        }, 60_000);
        try { await action(controller.signal); }
        catch (cause) {
            if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not complete the import.');
        } finally {
            window.clearTimeout(timeout);
            if (pending.current === controller) {
                pending.current = null;
                onBusyChange(false);
            }
        }
    }

    async function readResponse(response: Response, signal: AbortSignal) {
        const body = await response.json().catch(() => null);
        signal.throwIfAborted();
        const denied = ownerAccessIssue(response.status, body?.code);
        if (denied) {
            setRows(null);
            onAccessLost(ownerAccessMessage(denied));
            pending.current?.abort();
            throw new Error(ownerAccessMessage(denied));
        }
        return body;
    }

    async function preview(signal: AbortSignal) {
        setRows(null);
        const response = await fetch('/api/research/watchlist', { cache: 'no-store', signal });
        const body = await readResponse(response, signal);
        if (!response.ok) throw new Error('Could not load owner notes. Preview again to retry.');
        const owners = new Map(parseWatchlist(body).map(record => [researchListingKey(record.market, record.symbol), record]));
        const workspace = readGuestWorkspace();
        identity.current = workspace.guestId;
        setRows(workspace.records.filter(record => record.notes.trim()).map(guest => {
            const key = researchListingKey(guest.market, guest.symbol);
            return { key, guest, owner: owners.get(key) };
        }));
    }

    function patchRow(key: string, change: Partial<Row>) {
        setRows(current => current?.map(row => row.key === key ? { ...row, ...change } : row) ?? null);
    }

    async function save(row: Row, signal: AbortSignal) {
        signal.throwIfAborted();
        const workspace = readGuestWorkspace();
        if (identity.current !== workspace.guestId || !workspace.records.some(record =>
            researchListingKey(record.market, record.symbol) === row.key && record.notes === row.guest.notes)) {
            setRows(null);
            throw new Error('Guest notes changed. Preview again before importing.');
        }
        const { market, symbol, companyName, notes } = row.guest;
        const url = '/api/research/watchlist' + (row.owner ? '/' + encodeURIComponent(symbol) : '');
        const payload = row.owner ? { mode: 'notes', market, notes, revision: row.owner.revision, updatedAt: row.owner.updatedAt }
            : { market, symbol, companyName, notes, saveOnly: true };
        try {
            const response = await fetch(url, {
                method: row.owner ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload), signal,
            });
            const body = await readResponse(response, signal);
            if (response.status === 409 || response.status === 404) {
                patchRow(row.key, { stale: true, message: 'Owner listing changed. Preview again to compare the current note.' });
                return;
            }
            if (!response.ok || !body?.success) throw new Error();
            const saved = parseResearchRecord(body.data);
            if (researchListingKey(saved.market, saved.symbol) !== row.key || saved.notes !== notes) throw new Error();
            patchRow(row.key, { owner: saved, message: row.owner ? 'Owner note updated.' : 'Listing added.' });
            onImported(saved);
        } catch {
            signal.throwIfAborted();
            patchRow(row.key, { stale: !!row.owner, message: row.owner
                ? 'Update unconfirmed. Preview again before retrying.' : 'Add unconfirmed. Retry adding missing listings.' });
        }
    }

    const missing = rows?.filter(row => !row.owner && !row.stale) ?? [];
    return <section className={styles.section} aria-label="Import guest notes">
        <h3>Import guest notes</h3>
        <p>Adding missing listings skips existing owner listings. Your guest copy and drafts stay on this device.</p>
        <div><button type="button" onClick={() => void run(preview)}>Preview guest notes</button></div>
        {rows && <>{rows.length ? <>
            <div><button type="button" disabled={!missing.length} onClick={() => void run(async signal => {
                for (const row of missing) await save(row, signal);
            })}>Add missing listings</button></div>
            {rows.map(row => <div key={row.key} role="group" aria-label={row.guest.market + ' ' + row.guest.symbol} className={styles.notePreview}>
                <strong>{row.guest.market} {row.guest.symbol}</strong>
                <p>Guest note</p><div>{row.guest.notes}</div>
                {row.owner ? <>
                    <p>Owner note · revision {row.owner.revision}</p><div>{row.owner.notes || 'No saved note'}</div>
                    {!row.stale && row.guest.notes !== row.owner.notes && (confirming === row.key ? <>
                        <p>Replace this owner note with the guest note shown above?</p>
                        <div className={styles.actions}>
                            <button type="button" onClick={() => void run(signal => save(row, signal))}>Confirm note update</button>
                            <button type="button" onClick={() => setConfirming('')}>Cancel</button>
                        </div>
                    </> : <button type="button" onClick={() => setConfirming(row.key)}>Update owner note</button>)}
                </> : <p>{row.stale ? 'Preview expired' : 'Missing owner listing'}</p>}
                {row.message && <p role="status">{row.message}</p>}
            </div>)}
        </> : <p>No saved guest notes to import.</p>}</>}
        {error && <p role="alert">{error}</p>}
    </section>;
}
