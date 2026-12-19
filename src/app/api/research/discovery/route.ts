import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { getTrendDiscovery } from '@/lib/research/discovery';
import { DISCOVERY_RANKING_VERSION } from '@/lib/research/discovery-history';
import { DISCOVERY_NDJSON_TYPE, type DiscoveryResponse, type DiscoveryStreamEvent } from '@/lib/types/research-discovery';

export const dynamic = 'force-dynamic';

type ScanListener = (event: DiscoveryStreamEvent) => void;
type DiscoveryRead = {
    readonly complete: Promise<DiscoveryResponse>;
    readonly listeners: Set<ScanListener>;
    ranked: DiscoveryResponse | null;
};

let activeRead: DiscoveryRead | undefined;
let activeScan: Promise<DiscoveryResponse> | undefined;

const discoveryError = (error: unknown) => error instanceof Error ? error.message : 'Trend discovery is temporarily unavailable.';

// Refresh provider evidence on rollout without invalidating comparable historical ranks.
const getCachedTrendDiscovery = unstable_cache(async () => {
    if (activeScan) return activeScan;

    // Next may return a stale completed result while a new scan runs in the background.
    const read = activeRead;
    activeScan = getTrendDiscovery((data) => {
        if (!read || activeRead !== read) return;
        read.ranked = data;
        for (const listener of read.listeners) listener({ phase: 'ranked', data });
    });
    try {
        return await activeScan;
    } finally {
        activeScan = undefined;
    }
}, ['quality-trend-discovery-ranked-history', DISCOVERY_RANKING_VERSION, 'coverage-v2'], { revalidate: 3600 });

const finishRead = (read: DiscoveryRead, event: DiscoveryStreamEvent) => {
    activeRead = undefined;
    for (const listener of read.listeners) listener(event);
    read.listeners.clear();
};

const readDiscovery = (): DiscoveryRead => {
    if (activeRead) return activeRead;
    const read: DiscoveryRead = {
        complete: Promise.resolve().then(() => getCachedTrendDiscovery()),
        listeners: new Set(),
        ranked: null,
    };
    activeRead = read;
    void read.complete.then(
        (data) => finishRead(read, { phase: 'complete', data }),
        (error: unknown) => finishRead(read, { phase: 'error', error: discoveryError(error) }),
    );
    return read;
};

const acceptsNdjson = (request: Request): boolean => request.headers.get('accept')?.split(',').some((entry) => {
    const [type, ...parameters] = entry.toLowerCase().split(';').map((part) => part.trim());
    const quality = parameters.find((part) => part.startsWith('q='));
    return type === DISCOVERY_NDJSON_TYPE && (quality === undefined || Number(quality.slice(2)) > 0);
}) ?? false;

const streamDiscovery = (signal: AbortSignal): Response => {
    let detach: (() => void) | undefined;
    const body = new ReadableStream<Uint8Array>({
        start(controller) {
            if (signal.aborted) {
                controller.close();
                return;
            }
            const read = readDiscovery();
            const encoder = new TextEncoder();
            const send: ScanListener = (event) => {
                try {
                    controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
                    if (event.phase !== 'ranked') {
                        detach?.();
                        controller.close();
                    }
                } catch (error) {
                    detach?.();
                    controller.error(error);
                }
            };
            const abort = () => {
                detach?.();
                controller.close();
            };
            detach = () => {
                read.listeners.delete(send);
                signal.removeEventListener('abort', abort);
                detach = undefined;
            };
            read.listeners.add(send);
            signal.addEventListener('abort', abort, { once: true });
            if (read.ranked) send({ phase: 'ranked', data: read.ranked });
        },
        cancel() {
            detach?.();
        },
    });
    return new Response(body, { headers: {
        'Content-Type': `${DISCOVERY_NDJSON_TYPE}; charset=utf-8`,
        'Cache-Control': 'no-store',
        Vary: 'Accept',
    } });
};

export const GET = async (request: Request): Promise<Response> => {
    if (acceptsNdjson(request)) return streamDiscovery(request.signal);
    const headers = { Vary: 'Accept' };
    try {
        return NextResponse.json({ success: true, data: await readDiscovery().complete }, { headers });
    } catch (error) {
        return NextResponse.json({
            success: false,
            error: discoveryError(error),
        }, { status: 502, headers });
    }
};
