import { normalizeResearchListingSymbol, researchListingKey } from './listing-identity';
import { toYahooSymbol } from './yahoo-research';
import type { ResearchRecord } from '../types/research';

const storageKey = 'signal.research-compare-pins.v1';
const changedEvent = 'signal:research-compare-pins-changed';
const comparisonPinLimit = 12;

type Listing = Pick<ResearchRecord, 'symbol' | 'market'>;
export type ComparisonPair = readonly [Listing, Listing];

export const comparisonListingKey = ({ market, symbol }: Listing): string =>
    researchListingKey(market, toYahooSymbol(normalizeResearchListingSymbol(symbol), market));

export const comparisonPairKey = (pair: ComparisonPair): string =>
    pair.map(comparisonListingKey).sort().join('|');

function parseListing(value: unknown): Listing {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Invalid comparison listing.');
    const { market, symbol } = value as Record<string, unknown>;
    const normalized = typeof symbol === 'string' ? normalizeResearchListingSymbol(symbol) : '';
    if ((market !== 'US' && market !== 'MY') || !/^[A-Z0-9.-]{1,20}$/.test(normalized)) throw new Error('Invalid comparison listing.');
    return { market, symbol: normalized };
}

function parsePair(value: unknown): ComparisonPair {
    if (!Array.isArray(value) || value.length !== 2) throw new Error('Invalid comparison pair.');
    const first = parseListing(value[0]);
    const second = parseListing(value[1]);
    if (comparisonListingKey(first) === comparisonListingKey(second)) throw new Error('A comparison needs two different listings.');
    return [first, second];
}

export function readComparisonPinDocument(): string | null | false {
    try { return window.localStorage.getItem(storageKey); }
    catch { return false; }
}

export function parseComparisonPins(raw: string | null | false): readonly ComparisonPair[] {
    if (raw === false) throw new Error('Pinned pairs are unavailable because browser storage could not be read.');
    if (raw === null) return [];
    try {
        const value: unknown = JSON.parse(raw);
        if (!Array.isArray(value) || value.length > comparisonPinLimit) throw new Error();
        const pairs = value.map(parsePair);
        if (new Set(pairs.map(comparisonPairKey)).size !== pairs.length) throw new Error();
        return pairs;
    } catch {
        throw new Error('Pinned pairs could not be read. The saved data is still on this device.');
    }
}

export function subscribeComparisonPins(listener: () => void): () => void {
    const changed = (event: StorageEvent) => { if (event.key === storageKey || event.key === null) listener(); };
    window.addEventListener('storage', changed);
    window.addEventListener(changedEvent, listener);
    return () => {
        window.removeEventListener('storage', changed);
        window.removeEventListener(changedEvent, listener);
    };
}

export async function updateComparisonPin(pair: ComparisonPair, action: 'pin' | 'remove'): Promise<void> {
    const validated = parsePair(pair);
    const key = comparisonPairKey(validated);
    const shouldExist = action === 'pin';
    const locks = navigator.locks;
    if (!locks?.request) throw new Error('Pinned pairs cannot be changed because this browser cannot coordinate storage across tabs.');
    await locks.request(storageKey, () => {
        const current = parseComparisonPins(readComparisonPinDocument());
        const exists = current.some(saved => comparisonPairKey(saved) === key);
        if (exists === shouldExist) return;
        if (shouldExist && current.length >= comparisonPinLimit) {
            throw new Error(`Remove a pinned pair before pinning another. You can save up to ${comparisonPinLimit} pairs.`);
        }
        const next = shouldExist ? [validated, ...current] : current.filter(saved => comparisonPairKey(saved) !== key);
        try {
            if (next.length) window.localStorage.setItem(storageKey, JSON.stringify(next));
            else window.localStorage.removeItem(storageKey);
        } catch {
            throw new Error('Pinned pair changes could not be saved. Check browser storage and try again.');
        }
        window.dispatchEvent(new Event(changedEvent));
    });
}
