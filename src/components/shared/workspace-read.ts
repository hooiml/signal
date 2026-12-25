import { marketRouteConfig } from '@/lib/legacy-routes';
import { readNewsDefault, readSignalConfig, type SignalConfig } from '@/lib/signal-config';
import { resolveV9View } from '@/lib/v9-view';
import { DISCOVERY_NDJSON_TYPE } from '@/lib/types/research-discovery';
import { readData, readPolicies } from './read-data';

export const scoreUrl = ({ market, mode, enableSocial }: SignalConfig) =>
    `/api/signals/v2?market=${market}&mode=${mode}&enableSocial=${enableSocial}`;
export const snapshotUrl = (symbol: string, market: SignalConfig['market']) =>
    `/api/research/symbol/${encodeURIComponent(symbol)}?market=${market}&benchmark=defer`;
export const discoveryUrl = '/api/research/discovery';

function streamScan(signal: AbortSignal) {
    return fetch(discoveryUrl, { signal, headers: { Accept: DISCOVERY_NDJSON_TYPE } });
}

type InitialRead = {
    href: string;
    url: string;
    controller: AbortController;
    release: () => void;
    discard: () => void;
} & ({ kind: 'scan'; result: Promise<Response> } | { kind: 'json'; result: Promise<unknown> });

// A single handoff from document startup or navigation to the matching reader. No response cache.
let initial: InitialRead | undefined;

function startWorkspaceRead(url: string, kind: 'scan' | 'score' | 'provider') {
    const controller = new AbortController();
    const discard = () => {
        if (initial?.controller !== controller) return;
        release();
        controller.abort();
    };
    const timer = window.setTimeout(discard, 30_000);
    window.addEventListener('pagehide', discard, { once: true });
    window.addEventListener('popstate', discard, { once: true });
    const release = () => {
        window.clearTimeout(timer);
        window.removeEventListener('pagehide', discard);
        window.removeEventListener('popstate', discard);
        initial = undefined;
    };
    const entry = { href: location.href, url, controller, release, discard };
    initial = kind === 'scan'
        ? { ...entry, kind, result: streamScan(controller.signal) }
        : { ...entry, kind: 'json', result: readData(url, controller.signal, readPolicies[kind]) };
    // Early failures still belong to the normal error and retry UI after hydration.
    void initial.result.catch(() => {});
}

function takeInitial(url: string, signal: AbortSignal) {
    const entry = initial;
    if (!entry) return;
    if (entry.href !== location.href) {
        entry.discard();
        return;
    }
    // A comparison can mount before the primary ticker on the same page.
    if (entry.url !== url || signal.aborted) return;
    entry.release();
    signal.addEventListener('abort', () => entry.controller.abort(signal.reason), { once: true });
    return entry;
}

export function readWorkspaceData(url: string, signal: AbortSignal, policy: typeof readPolicies.score | typeof readPolicies.provider) {
    const entry = takeInitial(url, signal);
    return entry?.kind === 'json' ? entry.result : readData(url, signal, policy);
}

export function readRankingStream(signal: AbortSignal) {
    const entry = takeInitial(discoveryUrl, signal);
    return entry?.kind === 'scan' ? entry.result : streamScan(signal);
}

// Start only the selected public read while the workspace code is still loading.
export function beginWorkspaceRead() {
    if (initial && initial.href !== location.href) initial.discard();
    if (initial || location.pathname !== '/v10' || !navigator.onLine || ('prerendering' in document && document.prerendering)) return;
    const params = new URLSearchParams(location.search);
    const ticker = params.get('ticker')?.trim().toUpperCase();
    const view = resolveV9View(params.get('view'), ticker);
    if (view === 'discover') {
        const tab = params.get('discover') ?? 'trending';
        if (tab === 'trending' || tab === 'early' || tab === 'picker'
            || (tab === 'calendar' && !params.has('calendarDate'))) {
            startWorkspaceRead(discoveryUrl, 'scan');
        }
        return;
    }
    if (view !== 'market' && (view !== 'research' || params.get('tab') === 'watchlist')) return;
    const route = marketRouteConfig(params);
    const { config } = readSignalConfig();
    const { market, mode } = { ...config, ...route };
    if (view === 'market') {
        const enableSocial = route.enableSocial ?? (market === 'MY' ? readNewsDefault(config.enableSocial) : config.enableSocial);
        startWorkspaceRead(scoreUrl({ market, mode, enableSocial }), 'score');
    } else {
        const symbol = ticker || (market === 'MY' ? '1155' : 'AAPL');
        if (symbol !== '.' && symbol !== '..' && /^[A-Z0-9.-]{1,15}$/.test(symbol)) {
            startWorkspaceRead(snapshotUrl(symbol, market), 'provider');
        }
    }
}
