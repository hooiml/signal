import { retrievedAt } from '@/components/v8/research-v8-connected-data';
import styles from '@/components/v8/research-discover-v8.module.css';
import { discoveryRankChanges, type DiscoveryFilterState } from '@/lib/research/discover-v9';
import type { DiscoveryComparisonRow, DiscoveryResponse } from '@/lib/types/research-discovery';

export function DiscoveryScanChanges({ data, list, rows, filters, savedSymbols }: {
    data: DiscoveryResponse;
    list: 'candidates' | 'earlyCandidates';
    rows: readonly DiscoveryComparisonRow[];
    filters: DiscoveryFilterState;
    savedSymbols: ReadonlySet<string>;
}) {
    const comparison = data.scanComparison;
    const changes = discoveryRankChanges(comparison, list, rows, filters, savedSymbols);
    const listName = list === 'candidates' ? 'Trending (leaders and contenders)' : 'Early trends';
    return <details className={styles.scanChanges} data-testid="discovery-scan-changes">
        <summary>Scan changes{changes !== null && <span> · {changes.length} confirmed{comparison?.partialCoverage && <> · <span data-coverage="partial">Partial coverage</span></>}</span>}</summary>
        <p>{listName} · Current scan <time dateTime={data.generatedAt}>{retrievedAt(data.generatedAt)}</time>
            {comparison && <> · Previous scan <time dateTime={comparison.previousGeneratedAt}>{retrievedAt(comparison.previousGeneratedAt)}</time></>}
        </p>
        {filters.rules ? <p>Rank history lacks the extra screen inputs. Open Saved filters for changes since your last visit. Quick Peek and Compare show earlier ranks without these extra rules.</p>
            : changes === null ? <p>{comparison ? 'The previous scan has incomplete rank or filter data for this list.' : 'No previous comparable scan is available for this list.'}</p> : <>
            {comparison?.partialCoverage && <p>Scan coverage was partial. Exits are hidden.</p>}
            {changes.length === 0 ? <p>No confirmed changes match the current filters.</p> :
                <table aria-label={`${listName} scan changes`}>
                    <thead><tr><th scope="col">Stock</th><th scope="col">Change</th><th scope="col">Previous rank</th><th scope="col">Current rank</th></tr></thead>
                    <tbody>{changes.map(({ symbol, change, previousRank, currentRank }) =>
                        <tr key={symbol}><th scope="row">{symbol}</th><td>{change}</td>
                            <td>{previousRank === null ? '—' : `#${previousRank}`}</td>
                            <td>{currentRank === null ? '—' : `#${currentRank}`}</td>
                        </tr>
                    )}</tbody>
                </table>}
        </>}
    </details>;
}
