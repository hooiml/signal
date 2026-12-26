import { useSyncExternalStore } from 'react';
import type { DiscoveryScan } from '../shared/ResearchDiscover';
import type { QualityDiscoveryResult as Stock } from '@/lib/types/research-discovery';
import type { DiscoveryFilterState } from '@/lib/research/discover-v9';
import { almostMatched } from '@/lib/research/discovery-almost-matched';
import { screenKey } from '@/lib/research/discovery-screen-visits';
import { readPresets, savedFiltersKey } from './DiscoveryScanFilters';
import ui from './v10-almost-matched.module.css';

function subscribe(notify: () => void) {
    function changed(event: StorageEvent) {
        if (event.key === savedFiltersKey || event.key === null) notify();
    }
    window.addEventListener('storage', changed);
    window.addEventListener(savedFiltersKey, notify);
    return () => {
        window.removeEventListener('storage', changed);
        window.removeEventListener(savedFiltersKey, notify);
    };
}

export function V10AlmostMatched({ filters, group, rows, savedSymbols, scan, generatedAt, onPreview }: {
    filters: DiscoveryFilterState; group: string; rows: readonly Stock[]; savedSymbols: ReadonlySet<string>;
    scan: DiscoveryScan; generatedAt: string; onPreview: (row: Stock) => void;
}) {
    const saved = useSyncExternalStore(subscribe, () => {
        const presets = readPresets();
        return typeof presets !== 'string' && presets.some(item => screenKey(item) === screenKey({ name: item.name, ...filters }));
    }, () => false);
    if (!saved || (filters.hideSaved && scan.watchlistStatus !== 'ready')
        || (filters.rules?.earningsDays !== undefined && scan.earningsPending)) return null;
    const { matches, unknown } = almostMatched(rows, filters, savedSymbols, generatedAt, scan.retainedAt);
    if (!matches.length && !unknown) return null;
    return <details className={ui.almost} data-testid="almost-matched">
        <summary>Almost matched · {matches.length} in {group}{unknown > 0 && ` · ${unknown} unknown`}</summary>
        {unknown > 0 && <p>Stocks missing evidence for a rule are excluded.</p>}
        {matches.map(({ row, reason }) => <button type="button" key={row.symbol} aria-haspopup="dialog"
            onClick={event => {
                event.currentTarget.focus({ preventScroll: true });
                onPreview(row);
            }}>
            <b>{row.symbol}</b>
            <span>{reason}</span>
            <span>Preview</span>
        </button>)}
    </details>;
}
