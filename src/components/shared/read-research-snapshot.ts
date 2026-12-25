import { parseResearchSnapshotResponse } from '@/lib/research/snapshot-input';
import type { ResearchMarket } from '@/lib/types/research';
import { readPolicies } from './read-data';
import { readWorkspaceData, snapshotUrl } from './workspace-read';

export async function readResearchSnapshot(symbol: string, market: ResearchMarket, signal: AbortSignal) {
    const payload = await readWorkspaceData(snapshotUrl(symbol, market), signal, readPolicies.provider);
    const snapshot = parseResearchSnapshotResponse(payload);
    if (snapshot.symbol !== symbol || snapshot.market !== market) throw new Error('Security data did not match the request.');
    return snapshot;
}
