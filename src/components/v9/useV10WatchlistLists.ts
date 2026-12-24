'use client';

import { useEffect, useState } from 'react';
import { GUEST_WATCHLIST_LISTS_STORAGE_KEY, GUEST_WORKSPACE_CLEARED_EVENT,
    GUEST_WORKSPACE_CLEAR_STORAGE_KEY, withGuestWriteLock } from '@/lib/research/guest-workspace';

const maxLists = 30;
const maxMembers = 100;
export const maxWatchlistName = 40;
const updateEvent = 'signal:v10-watchlist-lists';

type NamedList = { id: string; name: string; listings: string[] };
type WatchlistLists = { favorites: string[]; lists: NamedList[] };
const empty: WatchlistLists = { favorites: [], lists: [] };

const validKeys = (value: unknown): value is string[] => Array.isArray(value) && value.length <= maxMembers
    && value.every(key => typeof key === 'string' && /^(US|MY):\S{1,24}$/.test(key));

function read(key: string, guest: boolean): WatchlistLists {
    const raw = localStorage.getItem(key);
    if (raw === null) return empty;
    const data = JSON.parse(raw);
    if (guest && data?.guestRevision !== localStorage.getItem(GUEST_WORKSPACE_CLEAR_STORAGE_KEY)) return empty;
    if (data?.version !== 1 || !validKeys(data.favorites) || !Array.isArray(data.lists) || data.lists.length > maxLists
        || !data.lists.every((list: NamedList) => list && typeof list.id === 'string' && list.id.startsWith('list-')
            && typeof list.name === 'string' && list.name.trim() && list.name.length <= maxWatchlistName && validKeys(list.listings))) {
        throw new Error('Saved list preferences could not be read.');
    }
    return { favorites: data.favorites, lists: data.lists };
}

export function useV10WatchlistLists(enabled: boolean, owner: boolean) {
    const key = enabled ? owner ? 'signal.v10.watchlist-lists.owner' : GUEST_WATCHLIST_LISTS_STORAGE_KEY : null;
    const [state, setState] = useState<{ key: string; data: WatchlistLists; error: string } | null>(null);
    const current = state?.key === key ? state : null;

    useEffect(() => {
        if (!key) return;
        const refresh = () => {
            try {
                setState({ key, data: read(key, !owner), error: '' });
            } catch {
                setState({ key, data: empty, error: 'List preferences could not be read from this browser.' });
            }
        };
        const onStorage = (event: StorageEvent) => {
            if (event.key === key || event.key === null || (!owner && event.key === GUEST_WORKSPACE_CLEAR_STORAGE_KEY)) refresh();
        };
        refresh();
        window.addEventListener('storage', onStorage);
        window.addEventListener(updateEvent, refresh);
        if (!owner) window.addEventListener(GUEST_WORKSPACE_CLEARED_EVENT, refresh);
        return () => {
            window.removeEventListener('storage', onStorage);
            window.removeEventListener(updateEvent, refresh);
            window.removeEventListener(GUEST_WORKSPACE_CLEARED_EVENT, refresh);
        };
    }, [key, owner]);

    async function change(update: (previous: WatchlistLists) => WatchlistLists) {
        if (!key || !current) return false;
        try {
            const revision = owner ? undefined : localStorage.getItem(GUEST_WORKSPACE_CLEAR_STORAGE_KEY);
            const persist = () => {
                if (!owner && localStorage.getItem(GUEST_WORKSPACE_CLEAR_STORAGE_KEY) !== revision) {
                    throw new Error('Guest data changed. Reopen Manage lists and try again.');
                }
                const next = update(read(key, !owner));
                localStorage.setItem(key, JSON.stringify({ version: 1, guestRevision: revision, ...next }));
                window.dispatchEvent(new Event(updateEvent));
                return true;
            };
            if (!owner) return await withGuestWriteLock(persist);
            if (!navigator.locks) throw new Error('This browser cannot safely save list changes across tabs.');
            return await navigator.locks.request(key, persist);
        } catch (cause) {
            const error = cause instanceof Error ? cause.message : 'List changes could not be saved.';
            setState(previous => previous?.key === key ? { ...previous, error } : previous);
            return false;
        }
    }

    const toggle = (listings: string[], listing: string) => {
        if (listings.includes(listing)) return listings.filter(key => key !== listing);
        if (listings.length >= maxMembers) throw new Error('This list holds up to 100 listings. Remove one before adding another.');
        return [...listings, listing];
    };

    return {
        ...(current?.data ?? empty),
        ready: !!current,
        error: current?.error ?? '',
        toggleFavorite: (listing: string) => change(data => ({ ...data, favorites: toggle(data.favorites, listing) })),
        toggleMembership: (id: string, listing: string) => change(data => ({ ...data, lists: data.lists.map(list =>
            list.id === id ? { ...list, listings: toggle(list.listings, listing) } : list) })),
        saveList: (id: string, name: string) => change(data => {
            const trimmed = name.trim();
            if (!trimmed || trimmed.length > maxWatchlistName) throw new Error('Enter a list name of up to 40 characters.');
            if (data.lists.some(list => list.id !== id && list.name.toLowerCase() === trimmed.toLowerCase())) {
                throw new Error('A list with that name already exists.');
            }
            if (id) return { ...data, lists: data.lists.map(list => list.id === id ? { ...list, name: trimmed } : list) };
            if (data.lists.length >= maxLists) throw new Error('Delete a list before creating another.');
            return { ...data, lists: [...data.lists, { id: `list-${crypto.randomUUID()}`, name: trimmed, listings: [] }] };
        }),
        deleteList: (id: string) => change(data => ({ ...data, lists: data.lists.filter(list => list.id !== id) })),
    };
}
