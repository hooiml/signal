import { useSyncExternalStore } from 'react';
import type { DiscoveryScan } from '../shared/ResearchDiscover';
import type { QualityDiscoveryResult as Stock } from '@/lib/types/research-discovery';
import type { DiscoveryFilterState } from '@/lib/research/discover-v9';
import { almostMatched, limitingFilters } from '@/lib/research/discovery-almost-matched';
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
    if (!filters.rules || (filters.hideSaved && scan.watchlistStatus !== 'ready')
        || (filters.rules.earningsDays !== undefined && scan.earningsPending)) return null;
    const { matches, unknown } = almostMatched(rows, filters, savedSymbols, generatedAt, scan.retainedAt);
    const limits = limitingFilters(filters.rules, matches);
    const [first, second] = limits;
    const showAlmost = saved && (matches.length > 0 || unknown > 0);
    const headline = !rows.length ? group : !matches.length ? 'No verified additions'
        : first.matches.length === second?.matches.length ? `Tied at ${first.matches.length} more`
        : `${first.matches.length} more without ${first.label}`;
    return <div data-testid="limiting-filters">
        <details className={ui.almost} data-testid={showAlmost ? 'almost-matched' : undefined}>
            <summary>
                Limiting filters · {headline}
                {showAlmost ? <span>Almost matched · {matches.length} in {group}{unknown > 0 && ` · ${unknown} unknown`}</span>
                    : unknown > 0 && ` · ${unknown} unknown`}
            </summary>
            {!rows.length ? <p>No stocks loaded in {group}.</p> : <>
                <p>Extra stocks in {group} if you remove just one rule. All other filters stay on. Only loaded stocks count.</p>
                {unknown > 0 && <p>{unknown} unknown · Missing or stale readings can’t confirm a match.</p>}
                {limits.map(limit => <div key={limit.key} data-limiting-rule={limit.key}>
                    <p><b>{limit.label}</b> · {limit.matches.length} more</p>
                    {limit.matches.map(({ row, reason }) => <button type="button" key={row.symbol} aria-haspopup="dialog"
                        onClick={event => {
                            event.currentTarget.focus({ preventScroll: true });
                            onPreview(row);
                        }}>
                        <b>{row.symbol}</b>
                        <span>{reason}</span>
                        <span>Preview</span>
                    </button>)}
                </div>)}
            </>}
        </details>
    </div>;
}
