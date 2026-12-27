import type { DiscoveryRankHistoryEntry } from '@/lib/types/research-discovery';

// Both callers show a published rank for this scan. The history projection
// supplies distinct, same-scope earlier scans in newest-first order.
export function rankConsistency(entries: readonly DiscoveryRankHistoryEntry[]) {
    const earlier = entries.slice(0, 4);
    const dates = new Set<string>();
    let appearances = 1;
    let run = 1;
    let longest = 1;
    let unranked = 0;
    let unknown = 0;
    let outside = 0;
    for (const { status, sessionDates } of earlier) {
        if (sessionDates) {
            dates.add(sessionDates.current);
            dates.add(sessionDates.earlier);
        }
        if (status === 'ranked') {
            appearances++;
            run++;
            longest = Math.max(longest, run);
        } else {
            // A gap breaks the evidence for a run, without proving an absence.
            run = 0;
            if (status === 'unranked') unranked++;
            if (status === 'unknown') unknown++;
            if (status === 'outside-filters') outside++;
        }
    }
    return {
        scans: earlier.length + 1, appearances, longest, unranked, unknown, outside,
        // A partial set could understate how many sessions the displayed scans span.
        ...(dates.size > 0 && earlier.every(entry => entry.sessionDates) ? { sessions: dates.size } : {}),
        entered: earlier[0]?.status === 'unranked',
    };
}
