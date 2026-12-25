import { parseDiscoveryResponseV6 } from '@/components/v6/research-discovery-response-v6';
import { DISCOVERY_NDJSON_TYPE, type DiscoveryResponse, type QualityDiscoveryResult } from '@/lib/types/research-discovery';

const unavailable = 'The trend scan is unavailable.';

function readScan(payload: unknown) {
    const scan = parseDiscoveryResponseV6(payload);
    if (!Number.isFinite(Date.parse(scan.generatedAt))) throw new Error('The scan date is unavailable.');
    return scan;
}

function sameRanks(ranked: readonly QualityDiscoveryResult[], completed: readonly QualityDiscoveryResult[]) {
    return ranked.length === completed.length && ranked.every((row, index) => {
        const final = completed[index];
        return row.symbol === final.symbol && row.price === final.price && row.discoveryScore === final.discoveryScore
            && row.trendScore === final.trendScore && row.qualityScore === final.qualityScore && row.riskScore === final.riskScore;
    });
}

export async function readDiscoveryScan(response: Response, signal: AbortSignal, onRanked: (scan: DiscoveryResponse) => void): Promise<DiscoveryResponse> {
    if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        const message = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
            ? payload.error : unavailable;
        throw new Error(message || unavailable);
    }
    if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== DISCOVERY_NDJSON_TYPE) {
        return readScan(await response.json());
    }
    if (!response.body) throw new Error('The trend scan ended before completion.');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const cancel = () => { void reader.cancel().catch(() => {}); };
    const release = () => {
        signal.removeEventListener('abort', cancel);
        reader.releaseLock();
    };
    signal.addEventListener('abort', cancel, { once: true });
    let buffer = '';
    let ranked: DiscoveryResponse | undefined;
    try {
        while (!signal.aborted) {
            const { value, done } = await reader.read();
            if (done || signal.aborted) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) {
                if (!line.trim()) continue;
                const frame: unknown = JSON.parse(line);
                if (!frame || typeof frame !== 'object' || !('phase' in frame)) throw new Error('Invalid trend discovery update.');
                if (frame.phase === 'error') {
                    throw new Error('error' in frame && typeof frame.error === 'string' && frame.error ? frame.error : unavailable);
                }
                if ((frame.phase !== 'ranked' && frame.phase !== 'complete') || !('data' in frame)) {
                    throw new Error('Invalid trend discovery update.');
                }
                const scan = readScan({ success: true, data: frame.data });
                if (frame.phase === 'ranked') {
                    if (ranked) throw new Error('The trend scan sent more than one ranking.');
                    ranked = scan;
                    onRanked(scan);
                    continue;
                }
                if (ranked && (ranked.generatedAt !== scan.generatedAt || ranked.rankingVersion !== scan.rankingVersion
                    || !sameRanks(ranked.candidates, scan.candidates) || !sameRanks(ranked.contenders, scan.contenders)
                    || !sameRanks(ranked.emergingCandidates, scan.emergingCandidates)
                    || !sameRanks(ranked.recoveryCandidates ?? [], scan.recoveryCandidates ?? []))) {
                    throw new Error('The completed result did not match the ranked scan.');
                }
                // A buffered final frame can arrive before the browser observes EOF.
                // Finish the transport without holding the validated result behind it.
                const deadline = setTimeout(cancel, 1000);
                void reader.read().then(({ done }) => { if (!done) cancel(); }, cancel).finally(() => {
                    clearTimeout(deadline);
                    release();
                });
                return scan;
            }
        }
        throw new Error('The trend scan ended before completion.');
    } catch (error) {
        cancel();
        release();
        throw error;
    }
}
