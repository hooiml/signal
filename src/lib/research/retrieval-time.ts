import { marketClockTime } from '../market-observation-date';

export const researchClockSkewMs = 10 * 60_000;

// Allow server clock skew only for retrieval. Evidence must already exist on both clocks.
export function researchEvidenceCutoff(fetchedAt: string, now: number): string | null {
    const fetched = marketClockTime(fetchedAt);
    if (!Number.isFinite(fetched) || !Number.isFinite(now) || fetched > now + researchClockSkewMs) return null;
    return new Date(Math.min(fetched, now)).toISOString();
}
