// Share only simultaneous public downloads. Each consumer caches its own validated observations.
const pending = new Map<string, Promise<string>>();

async function readCsv(url: string, limit: number, timeoutMs: number) {
    const response = await fetch(url, {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'text/csv' },
    });
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Empty dataset');
    try {
        if (response.status !== 200 || Number(response.headers.get('content-length')) > limit) {
            throw new Error('Dataset unavailable or too large');
        }
        const decoder = new TextDecoder('utf-8', { fatal: true });
        let bytes = 0;
        let csv = '';
        for (;;) {
            const { done, value } = await reader.read();
            if (done) return csv + decoder.decode();
            bytes += value.byteLength;
            if (bytes > limit) throw new Error('Oversized dataset');
            csv += decoder.decode(value, { stream: true });
        }
    } finally {
        void reader.cancel().catch(() => {});
    }
}

// Callers select a fixed file from their source lists, never a URL supplied by a client.
export function malaysiaCsv(url: string, limit: number) {
    const key = url + '|' + limit;
    const existing = pending.get(key);
    if (existing) return existing;
    const timeout = url.startsWith('https://data.bnm.gov.my/') ? 6_000 : 10_000;
    const read = readCsv(url, limit, timeout).finally(() => pending.delete(key));
    pending.set(key, read);
    return read;
}
