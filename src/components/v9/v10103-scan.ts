import type { DiscoveryResponse } from '@/lib/types/research-discovery';
import { validSessionDates } from '@/lib/research/discovery-sessions';
import type { DiscoveryScanStatus } from '../shared/ResearchDiscover';
import { instant } from './discover-research-origin';
import { ideaTimeLeft } from './trending-ideas';

export function scanTiming({ generatedAt, dailyChanges }: DiscoveryResponse, now: number) {
    const remaining = ideaTimeLeft(generatedAt, now);
    const age = !(instant(generatedAt) <= now) ? 'unknown' : remaining ? 'recent' : 'stale';
    const priceDate = age !== 'unknown' && dailyChanges && validSessionDates(dailyChanges, generatedAt)
        ? dailyChanges.date : undefined;
    return { age, remaining, priceDate };
}

export function scanFeedback(status: DiscoveryScanStatus, requested: boolean) {
    // The button already shows automatic checks. An extra line would shift the restored row.
    if (status === 'checking') return requested ? 'Checking for a newer scan…' : '';
    if (status === 'failed') return 'Refresh failed. Showing the last completed scan.';
    if (!requested) return '';
    if (status === 'unchanged') return 'No newer scan available.';
    if (status === 'newer') return 'Showing a newer scan.';
    return '';
}
