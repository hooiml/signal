import { sql } from '@/lib/db';
import { encodeDiscoverySnapshot, parseDiscoverySnapshot, type DiscoveryHistorySnapshot, type DiscoveryScanMetadata } from './discovery-history';
import type { QualityDiscoveryResult } from '../types/research-discovery';

const ensureTable = async (signal: AbortSignal) => {
    const options = { fetchOptions: { signal, cache: 'no-store' } };
    await sql.query(`
        CREATE TABLE IF NOT EXISTS discovery_snapshots (
            snapshot_hour TIMESTAMPTZ PRIMARY KEY,
            generated_at TIMESTAMPTZ NOT NULL,
            candidates JSONB NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `, [], options);
    await sql.query('CREATE INDEX IF NOT EXISTS idx_discovery_snapshots_generated ON discovery_snapshots(generated_at DESC)', [], options);
};

// Only bootstrap a missing table. A normal cold scan needs one read and one
// conditional write, even in a fresh process. Retries share the original deadline.
const historyQuery = async (signal: AbortSignal, statement: string, params: string[] = []) => {
    const run = () => {
        signal.throwIfAborted();
        return sql.query(statement, params, { fetchOptions: { signal, cache: 'no-store' } });
    };
    try {
        return await run();
    } catch (error) {
        if (signal.aborted || !(error instanceof Error)) throw error;
        const code = 'code' in error ? error.code : undefined;
        if (code === '42P01') {
            await ensureTable(signal);
        } else {
            const transient = ('sourceError' in error && error.sourceError instanceof Error)
                || (typeof code === 'string' && /^(08...|40001|40P01|57P0[123])$/.test(code))
                || /^Server error \(HTTP status 50[0234]\)/.test(error.message);
            if (!transient) throw error;
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return run();
    }
};

const objectValue = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;

type HistoryRead = DiscoveryHistorySnapshot & { readonly timelineOnly: boolean };

export const listDiscoverySnapshots = async (signal: AbortSignal, scope: DiscoveryScanMetadata['scope']): Promise<readonly HistoryRead[]> => {
    // Preserve both partial hours for the existing signals. Older days only need the last same-scope scan.
    const rows = await historyQuery(signal, `
        SELECT generated_at, candidates, FALSE AS timeline_only FROM discovery_snapshots
        WHERE generated_at BETWEEN NOW() - INTERVAL '35 days' AND NOW()
        UNION ALL (
            SELECT DISTINCT ON ((generated_at AT TIME ZONE 'UTC')::date)
                generated_at, candidates, TRUE AS timeline_only FROM discovery_snapshots
            WHERE generated_at >= NOW() - INTERVAL '90 days' AND generated_at < NOW() - INTERVAL '35 days'
                AND candidates -> -1 -> 'scan' -> 'scope' = $1::jsonb
            ORDER BY (generated_at AT TIME ZONE 'UTC')::date DESC, generated_at DESC
        )
        ORDER BY generated_at DESC LIMIT 897
    `, [JSON.stringify(scope)]);
    return rows.flatMap((value): HistoryRead[] => {
        const row = objectValue(value);
        const generated = row?.generated_at;
        const generatedAt = generated instanceof Date ? generated : typeof generated === 'string' ? new Date(generated) : null;
        return generatedAt && Number.isFinite(generatedAt.getTime())
            ? [{ ...parseDiscoverySnapshot(generatedAt.toISOString(), row?.candidates), timelineOnly: row?.timeline_only === true }] : [];
    });
};

export const saveDiscoverySnapshot = async (
    generatedAt: string,
    candidates: readonly QualityDiscoveryResult[],
    earlyCandidates: readonly QualityDiscoveryResult[],
    scannedSymbols: readonly string[],
    scan: DiscoveryScanMetadata,
    recoveryCandidates: readonly QualityDiscoveryResult[],
    signal: AbortSignal,
) => {
    const snapshotHour = new Date(generatedAt);
    snapshotHour.setUTCMinutes(0, 0, 0);
    const stored = encodeDiscoverySnapshot(candidates, earlyCandidates, scannedSymbols, scan, recoveryCandidates, generatedAt);
    // Keep retention and the upsert atomic. Replaying a lost acknowledgement
    // cannot replace an equal or newer scan in the same UTC hour.
    await historyQuery(signal, `
        WITH expired AS (
            DELETE FROM discovery_snapshots WHERE generated_at < NOW() - INTERVAL '90 days'
        )
        INSERT INTO discovery_snapshots (snapshot_hour, generated_at, candidates)
        VALUES ($1, $2, $3::jsonb)
        ON CONFLICT (snapshot_hour) DO UPDATE SET generated_at = EXCLUDED.generated_at, candidates = EXCLUDED.candidates
        WHERE discovery_snapshots.generated_at < EXCLUDED.generated_at
    `, [snapshotHour.toISOString(), generatedAt, JSON.stringify(stored)]);
};
