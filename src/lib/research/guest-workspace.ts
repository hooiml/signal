import type { ResearchMarket, ResearchRecord } from '../types/research';
import { createResearchRecord } from './records';
import { parseResearchCreateInput, parseResearchRecord } from './input';

const storageKey = 'signal.guest-research.v1';
export const GUEST_WORKSPACE_CLEARED_EVENT = 'signal:guest-workspace-cleared';
export const GUEST_WORKSPACE_CLEAR_STORAGE_KEY = 'signal.guest-note-recovery.clear-revision';
export const GUEST_WATCHLIST_LISTS_STORAGE_KEY = 'signal.v10.watchlist-lists.guest';
const maxRecords = 100;
const maxNoteLength = 5_000;
const maxPayloadBytes = 1_048_576;
const missingLockMessage = 'This browser cannot safely save guest research because cross-tab locks are unavailable. Use a supported browser to change saved data.';

type GuestRecord = Pick<ResearchRecord, 'symbol' | 'market' | 'companyName' | 'notes'>;
type GuestWorkspace = { readonly version: 1; readonly guestId: string; readonly records: readonly GuestRecord[] };
export type GuestDraftBackup = { readonly id: string; readonly symbol: string; readonly market: ResearchMarket; readonly text: string; readonly expectedNote: string; readonly updatedAt: string; readonly expectedUnsaved?: true };
const draftPrefix = `${storageKey}.draft.`;
const draftIdentityKey = `${storageKey}.draft-identity`;
const validId = (value: string): boolean => /^[0-9a-f-]{36}$/i.test(value);

const draftKeys = (): string[] => {
    const store = storage();
    return Array.from({ length: store.length }, (_, index) => store.key(index)).filter((key): key is string => !!key && key.startsWith(draftPrefix));
};

const removeDrafts = (guestId?: string, symbol?: string, market?: ResearchMarket, savedText?: string, trimDraftText = false): void => {
    for (const key of draftKeys()) {
        if (guestId && !key.startsWith(`${draftPrefix}${guestId}.`)) continue;
        if (symbol) {
            let value;
            try { value = JSON.parse(storage().getItem(key) ?? 'null'); } catch { continue; }
            if (value?.symbol !== symbol.toUpperCase() || value?.market !== market) continue;
            const text = trimDraftText && typeof value.text === 'string' ? value.text.trim() : value.text;
            if (savedText !== undefined && text !== savedText) continue;
        }
        storage().removeItem(key);
    }
};

export class GuestWorkspaceConflictError extends Error {
    readonly currentRecord: ResearchRecord;

    constructor(currentRecord: ResearchRecord) {
        super('This device has a newer note. Reload the note before saving your changes.');
        this.name = 'GuestWorkspaceConflictError';
        this.currentRecord = currentRecord;
    }
}

const storage = (): Storage => {
    if (typeof window === 'undefined') throw new Error('Guest research storage is available only in a browser.');
    try {
        return window.localStorage;
    } catch {
        throw new Error('This browser blocks local storage. Enable storage for this site and try again.');
    }
};

export const withGuestWriteLock = async <T>(operation: () => T): Promise<T> => {
    let lockManager: LockManager | undefined;
    try {
        lockManager = typeof navigator === 'undefined' ? undefined : navigator.locks;
    } catch {
        lockManager = undefined;
    }
    if (!lockManager || typeof lockManager.request !== 'function') throw new Error(missingLockMessage);
    return lockManager.request(storageKey, { mode: 'exclusive' }, operation);
};

const recordKey = (symbol: string, market: ResearchMarket): string => `${market}:${symbol.toUpperCase()}`;

const toRecord = (value: unknown): ResearchRecord => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('A saved guest security is not an object.');
    const item = value as Record<string, unknown>;
    const allowed = new Set(['symbol', 'market', 'companyName', 'notes']);
    if (Object.keys(item).some((key) => !allowed.has(key))) throw new Error('A saved guest security contains unsupported data.');
    if (typeof item.notes !== 'string' || item.notes.length > maxNoteLength) throw new Error('A saved guest note is invalid or exceeds 5,000 characters.');
    return parseResearchRecord({
        ...createResearchRecord({
            symbol: item.symbol as string,
            market: item.market as ResearchMarket,
            companyName: item.companyName as string,
            saveOnly: true,
        }),
        notes: item.notes,
    });
};

const toGuestRecord = (record: ResearchRecord): GuestRecord => ({
    symbol: record.symbol,
    market: record.market,
    companyName: record.companyName,
    notes: record.notes,
});

const readWorkspace = (): { readonly guestId: string | null; readonly records: ResearchRecord[] } => {
    let raw: string | null;
    try {
        raw = storage().getItem(storageKey);
    } catch (error) {
        if (error instanceof Error && error.message.startsWith('This browser blocks')) throw error;
        throw new Error('Could not read guest research from this browser. Check its storage settings and try again.');
    }
    if (raw === null) return { guestId: null, records: [] };
    try {
        if (new TextEncoder().encode(raw).byteLength > maxPayloadBytes) throw new Error('Workspace exceeds the 1 MB storage limit.');
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Workspace must be an object.');
        const workspace = parsed as Record<string, unknown>;
        if (workspace.version !== 1 || typeof workspace.guestId !== 'string' || !/^[0-9a-f-]{36}$/i.test(workspace.guestId)) {
            throw new Error('Workspace version or guest identity is invalid.');
        }
        if (!Array.isArray(workspace.records) || workspace.records.length > maxRecords) throw new Error('Workspace must contain at most 100 securities.');
        const records = workspace.records.map(toRecord);
        const keys = new Set<string>();
        for (const record of records) {
            const key = recordKey(record.symbol, record.market);
            if (keys.has(key)) throw new Error('Workspace contains a duplicate security.');
            keys.add(key);
        }
        return { guestId: workspace.guestId, records };
    } catch (error) {
        const detail = error instanceof Error ? error.message : 'unknown data error';
        throw new Error(`Saved guest research is invalid (${detail}). The original browser data was left untouched.`);
    }
};

const newGuestId = (): string => {
    try { return crypto.randomUUID(); }
    catch { throw new Error('This browser cannot create a guest workspace ID. Update the browser and try again.'); }
};
const draftIdentity = (current: ReturnType<typeof readWorkspace>): string | null => {
    if (current.guestId) return current.guestId;
    const existing = storage().getItem(draftIdentityKey);
    return existing && validId(existing) ? existing : null;
};
const persist = (guestId: string | null, records: readonly ResearchRecord[]): void => {
    const id = guestId ?? draftIdentity({ guestId, records: [] }) ?? newGuestId();
    const raw = JSON.stringify({ version: 1, guestId: id, records: records.map(toGuestRecord) } satisfies GuestWorkspace);
    if (new TextEncoder().encode(raw).byteLength > maxPayloadBytes) throw new Error('Guest research exceeds the 1 MB browser-storage limit. Remove a security or shorten a note, then try again.');
    try {
        storage().setItem(storageKey, raw);
    } catch {
        throw new Error('Could not save guest research. Browser storage may be blocked or full; free space and try again.');
    }
};

export const readGuestRecords = (): ResearchRecord[] => readWorkspace().records;
export const readGuestWorkspace = readWorkspace;
export const readGuestDraftIdentity = (): string | null => draftIdentity(readWorkspace());
export const ensureGuestDraftIdentity = async (): Promise<string> => {
    const expected = readGuestDraftIdentity();
    const clearRevision = storage().getItem(GUEST_WORKSPACE_CLEAR_STORAGE_KEY);
    return withGuestWriteLock(() => {
        const current = readWorkspace();
        const existing = draftIdentity(current);
        if (storage().getItem(GUEST_WORKSPACE_CLEAR_STORAGE_KEY) !== clearRevision
            || (expected ? existing !== expected : current.guestId !== null)) {
            throw new Error('The guest workspace changed while draft recovery was waiting.');
        }
        if (existing) return existing;
        const identity = newGuestId();
        try { storage().setItem(draftIdentityKey, identity); }
        catch { throw new Error('Draft recovery is unavailable because browser storage is blocked or full. Keep this page open and save or copy your note.'); }
        return identity;
    });
};
export const isGuestResearchStorageEvent = (key: string | null): boolean =>
    key === null || key === storageKey || key === draftIdentityKey || key.startsWith(draftPrefix);

// Backups are separate from saved records. Each editor owns a unique backup ID,
// so two tabs can preserve different drafts without overwriting one another.
export const readGuestDraftRecovery = ({ includeUnsaved = false } = {}): { drafts: GuestDraftBackup[]; unreadableCount: number } => {
    const current = readWorkspace();
    const identity = includeUnsaved ? draftIdentity(current) : current.guestId;
    if (!identity) return { drafts: [], unreadableCount: 0 };
    const result: GuestDraftBackup[] = [];
    let unreadableCount = 0;
    for (const key of draftKeys().filter(key => key.startsWith(`${draftPrefix}${identity}.`))) {
        try {
            const raw = storage().getItem(key);
            if (raw === null) continue; // Another tab may have consumed this version.
            if (raw.length > 30_000) throw new Error();
            const item = JSON.parse(raw);
            if (item.version !== 1 || item.guestId !== identity || typeof item.id !== 'string' || !validId(item.id)
                || key !== `${draftPrefix}${identity}.${item.id}` || typeof item.text !== 'string' || item.text.length > maxNoteLength
                || typeof item.expectedNote !== 'string' || item.expectedNote.length > maxNoteLength
                || (item.expectedUnsaved !== undefined && (item.expectedUnsaved !== true || item.expectedNote !== ''))
                || typeof item.updatedAt !== 'string' || !Number.isFinite(Date.parse(item.updatedAt))) throw new Error();
            if (item.expectedUnsaved && !includeUnsaved) continue;
            const record = current.records.find(record => record.symbol === item.symbol && record.market === item.market);
            const security = record ?? (item.expectedUnsaved && parseResearchCreateInput({ symbol: item.symbol, market: item.market, companyName: item.symbol, saveOnly: true }));
            if (security && item.text !== item.expectedNote && (includeUnsaved ? item.text.trim() : item.text) !== record?.notes) {
                result.push({ id: item.id, symbol: security.symbol, market: security.market, text: item.text, expectedNote: item.expectedNote, updatedAt: item.updatedAt, ...(item.expectedUnsaved ? { expectedUnsaved: true } : {}) });
            }
        } catch {
            unreadableCount += 1;
        }
    }
    return { drafts: result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), unreadableCount };
};
export const readGuestDraftBackups = (): GuestDraftBackup[] => readGuestDraftRecovery().drafts;

export const readGuestWorkspaceStorageSummary = () => {
    const { records } = readWorkspace();
    const { drafts } = readGuestDraftRecovery({ includeUnsaved: true });
    return {
        listingCount: records.length,
        noteCount: records.filter(record => record.notes.trim()).length,
        draftCount: draftKeys().length,
        draftDates: drafts.map(draft => draft.updatedAt),
    };
};

const persistDraft = (current: ReturnType<typeof readWorkspace>, guestId: string, backup: GuestDraftBackup, replacingId?: string, includeUnsaved = false): void => {
        if ((includeUnsaved ? draftIdentity(current) : current.guestId) !== guestId
            || (!backup.expectedUnsaved && !current.records.some(item => item.symbol === backup.symbol && item.market === backup.market))
            || (backup.expectedUnsaved && (!includeUnsaved || backup.expectedNote !== ''))) throw new Error('The guest workspace changed. This draft was not backed up.');
        if (backup.expectedUnsaved) {
            const security = parseResearchCreateInput({ symbol: backup.symbol, market: backup.market, companyName: backup.symbol, saveOnly: true });
            if (security.symbol !== backup.symbol) throw new Error('This draft has an invalid security.');
        }
        if (!validId(backup.id) || typeof backup.text !== 'string' || backup.text.length > maxNoteLength || typeof backup.expectedNote !== 'string' || backup.expectedNote.length > maxNoteLength || !Number.isFinite(Date.parse(backup.updatedAt))) throw new Error('This draft is invalid or exceeds 5,000 characters.');
        const key = `${draftPrefix}${guestId}.${backup.id}`;
        if (includeUnsaved && current.records.some(item => item.symbol === backup.symbol && item.market === backup.market && item.notes === backup.text.trim())) {
            storage().removeItem(key);
            return;
        }
        const raw = JSON.stringify({ ...backup, version: 1, guestId });
        const otherKeys = draftKeys().filter(value => value !== key && value !== `${draftPrefix}${guestId}.${replacingId}`);
        const bytes = otherKeys.reduce((sum, value) => sum + new TextEncoder().encode(storage().getItem(value) ?? '').byteLength, 0);
        if (otherKeys.length >= 200 || bytes + new TextEncoder().encode(raw).byteLength > maxPayloadBytes) throw new Error('Draft backup storage is full. Save your note or discard older recoverable drafts.');
        try { storage().setItem(key, raw); }
        catch { throw new Error('Draft recovery is unavailable because browser storage is blocked or full. Keep this page open and save or copy your note.'); }
};
export const writeGuestDraftBackup = (guestId: string, backup: GuestDraftBackup, includeUnsaved = false): Promise<void> =>
    withGuestWriteLock(() => persistDraft(readWorkspace(), guestId, backup, undefined, includeUnsaved));

const sameBackup = (latest: GuestDraftBackup, expected: GuestDraftBackup): boolean =>
    latest.id === expected.id && latest.symbol === expected.symbol && latest.market === expected.market
    && latest.text === expected.text && latest.expectedNote === expected.expectedNote && latest.updatedAt === expected.updatedAt
    && latest.expectedUnsaved === expected.expectedUnsaved;

export const restoreGuestDraftBackup = (guestId: string, expected: GuestDraftBackup, newId: string, includeUnsaved = false): Promise<GuestDraftBackup> =>
    withGuestWriteLock(() => {
        const current = readWorkspace();
        if ((includeUnsaved ? draftIdentity(current) : current.guestId) !== guestId || !validId(expected.id) || !validId(newId) || newId === expected.id) throw new Error('The guest workspace changed. Reload draft recovery.');
        const key = `${draftPrefix}${guestId}.${expected.id}`;
        const raw = storage().getItem(key);
        if (!raw || !sameBackup(JSON.parse(raw), expected)) throw new Error('This draft backup changed or was discarded in another tab. Reload draft recovery before restoring it.');
        const restored = { ...expected, id: newId, updatedAt: new Date().toISOString() };
        persistDraft(current, guestId, restored, expected.id, includeUnsaved);
        storage().removeItem(key);
        return restored;
    });

export const discardGuestDraftBackup = (guestId: string, id: string, expected?: GuestDraftBackup, includeUnsaved = false): Promise<void> =>
    withGuestWriteLock(() => {
        const current = readWorkspace();
        if ((includeUnsaved ? draftIdentity(current) : current.guestId) !== guestId || !validId(id)) throw new Error('The guest workspace changed. Reload before discarding a draft.');
        const key = `${draftPrefix}${guestId}.${id}`;
        const raw = storage().getItem(key);
        if (expected && raw) {
            const latest = JSON.parse(raw);
            if (!sameBackup(latest, expected)) throw new Error('Another tab updated this draft backup. Reload draft recovery before discarding its newer version.');
        }
        storage().removeItem(key);
    });

/** A guest can explicitly save an unsaved ticker and its note together under one lock. */
export const saveGuestDraftNote = (
    guestId: string, symbol: string, market: ResearchMarket, companyName: string, text: string, expectedNote: string | null,
): Promise<{ record: ResearchRecord; cleanupFailed: boolean }> => withGuestWriteLock(() => {
    const current = readWorkspace();
    if (draftIdentity(current) !== guestId) throw new Error('The guest workspace changed. Reload before saving the note.');
    if (typeof text !== 'string' || text.length > maxNoteLength) throw new Error('Your note must be 5,000 characters or fewer.');
    const key = recordKey(symbol, market);
    const existing = current.records.find(record => recordKey(record.symbol, record.market) === key);
    if (existing && (expectedNote === null || existing.notes !== expectedNote)) throw new GuestWorkspaceConflictError(existing);
    if (!existing && expectedNote !== null) throw new Error('This security is no longer saved on this device.');
    if (!existing && current.records.length >= maxRecords) throw new Error('This guest workspace holds up to 100 securities. Remove one before adding another.');
    const record = existing ?? createResearchRecord({ symbol, market, companyName, saveOnly: true });
    const saved = parseResearchRecord({ ...record, notes: text });
    if (existing) removeDrafts(guestId, symbol, market, existing.notes, true);
    persist(guestId, existing ? current.records.map(item => item === existing ? saved : item) : [...current.records, saved]);
    try { removeDrafts(guestId, symbol, market, saved.notes, true); }
    catch { return { record: saved, cleanupFailed: true }; }
    return { record: saved, cleanupFailed: false };
});

export const removeSavedGuestDraftBackups = (guestId: string): Promise<void> => withGuestWriteLock(() => {
    const current = readWorkspace();
    if (draftIdentity(current) !== guestId) throw new Error('The guest workspace changed. Reload draft recovery.');
    for (const record of current.records) removeDrafts(guestId, record.symbol, record.market, record.notes, true);
});

const withGuestWorkspaceLock = async <T>(operation: (current: ReturnType<typeof readWorkspace>) => T, allowCreation = false): Promise<T> => {
    const expectedIdentity = readWorkspace().guestId;
    return withGuestWriteLock(() => {
        const current = readWorkspace();
        // Concurrent first bookmarks may join the same newly created workspace.
        // Existing-workspace operations must never cross a clear/replacement boundary.
        if (current.guestId !== expectedIdentity && !(allowCreation && expectedIdentity === null)) {
            throw new Error('This guest workspace changed while the action was waiting. Reload device storage before trying again.');
        }
        return operation(current);
    });
};

export const saveGuestSecurity = (symbol: string, market: ResearchMarket, companyName: string): Promise<ResearchRecord> =>
    withGuestWorkspaceLock(current => {
        const identity = parseResearchRecord({
            ...createResearchRecord({ symbol, market, companyName, saveOnly: true }),
        });
        const existing = current.records.find((record) => recordKey(record.symbol, record.market) === recordKey(identity.symbol, identity.market));
        const saved = existing
            ? parseResearchRecord({ ...existing, companyName: identity.companyName })
            : identity;
        if (!existing && current.records.length >= maxRecords) throw new Error('This guest workspace holds up to 100 securities. Remove one before adding another.');
        persist(current.guestId, existing
            ? current.records.map((record) => recordKey(record.symbol, record.market) === recordKey(identity.symbol, identity.market) ? saved : record)
            : [...current.records, saved]);
        return saved;
    }, true);

export const updateGuestNote = (symbol: string, market: ResearchMarket, note: string, expectedNote: string): Promise<ResearchRecord> =>
    withGuestWorkspaceLock(current => {
        if (typeof note !== 'string' || note.length > maxNoteLength) throw new Error('Your note must be 5,000 characters or fewer.');
        const index = current.records.findIndex((record) => recordKey(record.symbol, record.market) === recordKey(symbol, market));
        if (index < 0) throw new Error('This security is no longer saved on this device.');
        const existing = current.records[index];
        if (existing.notes !== expectedNote) throw new GuestWorkspaceConflictError(existing);
        const updated = parseResearchRecord({ ...existing, notes: note });
        const records = [...current.records];
        records[index] = updated;
        persist(current.guestId, records);
        // Consume equivalent backups only after the explicit saved-note write succeeds.
        // Different drafts in other tabs retain their own baselines and versions.
        removeDrafts(current.guestId ?? undefined, symbol, market, updated.notes);
        return updated;
    });

export const removeGuestSecurity = (symbol: string, market: ResearchMarket): Promise<void> =>
    withGuestWorkspaceLock(current => {
        const key = recordKey(symbol, market);
        const records = current.records.filter((record) => recordKey(record.symbol, record.market) !== key);
        if (records.length === current.records.length) return;
        persist(current.guestId, records);
        removeDrafts(current.guestId ?? undefined, symbol, market);
    });

export const exportGuestWorkspace = (): string => {
    const current = readWorkspace();
    return JSON.stringify({ version: 1, guestId: current.guestId, records: current.records.map(toGuestRecord) }, null, 2);
};

export const clearGuestWorkspace = (): Promise<void> => withGuestWriteLock(() => {
    const removed: [string, string][] = [];
    try {
        const store = storage();
        // Capture every byte before removing anything. Remove the identity last;
        // pending writes still validate it inside this same exclusive lock.
        const entries = [...draftKeys(), GUEST_WATCHLIST_LISTS_STORAGE_KEY, draftIdentityKey, storageKey]
            .map(key => [key, store.getItem(key)] as const);
        for (const [key, value] of entries) {
            if (value === null) continue;
            store.removeItem(key);
            removed.push([key, value]);
        }
        // A first draft may be waiting even when there was no identity or saved data to remove.
        const clearRevision = Number(store.getItem(GUEST_WORKSPACE_CLEAR_STORAGE_KEY)) || 0;
        store.setItem(GUEST_WORKSPACE_CLEAR_STORAGE_KEY, String((clearRevision + 1) % Number.MAX_SAFE_INTEGER));
    } catch {
        let restored = true;
        for (const [key, value] of removed) {
            try { storage().setItem(key, value); } catch { restored = false; }
        }
        if (!restored) throw new Error('Guest clear failed and browser storage prevented full recovery. Keep open notes available and copy or export remaining data before retrying.');
        throw new Error('Could not clear guest research from this browser. Check its storage settings and try again.');
    }
    window.dispatchEvent(new Event(GUEST_WORKSPACE_CLEARED_EVENT));
});
