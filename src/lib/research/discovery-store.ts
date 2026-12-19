import { sql } from '@/lib/db';
import { encodeDiscoverySnapshot, parseDiscoverySnapshot, type DiscoveryHistorySnapshot, type DiscoveryScanMetadata } from './discovery-history';
import type { QualityDiscoveryResult } from '../types/research-discovery';

const ensureTable = async () => {
    await sql`
        CREATE TABLE IF NOT EXISTS discovery_snapshots (
            snapshot_hour TIMESTAMPTZ PRIMARY KEY,
            generated_at TIMESTAMPTZ NOT NULL,
            candidates JSONB NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_discovery_snapshots_generated ON discovery_snapshots(generated_at DESC)`;
};

const objectValue = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;

export const listDiscoverySnapshots = async (): Promise<readonly DiscoveryHistorySnapshot[]> => {
    await ensureTable();
    const rows = await sql`SELECT generated_at, candidates FROM discovery_snapshots WHERE generated_at >= NOW() - INTERVAL '35 days' ORDER BY generated_at DESC`;
    return rows.flatMap((value): DiscoveryHistorySnapshot[] => {
        const row = objectValue(value);
        const generated = row?.generated_at;
        const generatedAt = generated instanceof Date ? generated : typeof generated === 'string' ? new Date(generated) : null;
        return generatedAt && Number.isFinite(generatedAt.getTime())
            ? [parseDiscoverySnapshot(generatedAt.toISOString(), row?.candidates)] : [];
    });
};

export const saveDiscoverySnapshot = async (
    generatedAt: string,
    candidates: readonly QualityDiscoveryResult[],
    earlyCandidates: readonly QualityDiscoveryResult[],
    scannedSymbols: readonly string[],
    scan: DiscoveryScanMetadata,
    recoveryCandidates?: readonly QualityDiscoveryResult[],
) => {
    const snapshotHour = new Date(generatedAt);
    snapshotHour.setUTCMinutes(0, 0, 0);
    const stored = encodeDiscoverySnapshot(candidates, earlyCandidates, scannedSymbols, scan, recoveryCandidates);
    await ensureTable();
    await sql`
        INSERT INTO discovery_snapshots (snapshot_hour, generated_at, candidates)
        VALUES (${snapshotHour.toISOString()}, ${generatedAt}, ${JSON.stringify(stored)})
        ON CONFLICT (snapshot_hour) DO UPDATE SET generated_at = EXCLUDED.generated_at, candidates = EXCLUDED.candidates
        WHERE discovery_snapshots.generated_at < EXCLUDED.generated_at
    `;
    await sql`DELETE FROM discovery_snapshots WHERE generated_at < NOW() - INTERVAL '90 days'`;
};
