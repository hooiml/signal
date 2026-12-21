import { parseResearchSnapshotResponse } from '@/lib/research/snapshot-input';
import type { ResearchMarket } from '@/lib/types/research';
import { readData, readPolicies } from './read-data';

export async function readResearchSnapshot(symbol: string, market: ResearchMarket, signal: AbortSignal) {
    const payload = await readData(`/api/research/symbol/${encodeURIComponent(symbol)}?market=${market}&benchmark=defer`, signal, readPolicies.provider);
    const snapshot = parseResearchSnapshotResponse(payload);
    if (snapshot.symbol !== symbol || snapshot.market !== market) throw new Error('Security data did not match the request.');
    return snapshot;
}
