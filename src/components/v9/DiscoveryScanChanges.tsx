import { retrievedAt } from '@/components/shared/research-connected-data';
import styles from '@/components/shared/research-discover.module.css';
import { discoveryRankChanges, filterDiscoveryRows, type DiscoveryFilterState } from '@/lib/research/discover-v9';
import { tradingRiskRules } from '@/lib/research/discovery-score';
import type { DiscoveryComparisonRow, DiscoveryResponse } from '@/lib/types/research-discovery';

type ChangesProps = {
    data: DiscoveryResponse;
    list: 'candidates' | 'earlyCandidates';
    rows: readonly DiscoveryComparisonRow[];
    filters: DiscoveryFilterState;
    savedSymbols: ReadonlySet<string>;
};

export function RankChanges({ label, changes }: { label: string; changes: NonNullable<ReturnType<typeof discoveryRankChanges>> }) {
    return <table aria-label={label}>
        <thead><tr><th scope="col">Stock</th><th scope="col">Change</th><th scope="col">Previous rank</th><th scope="col">Current rank</th></tr></thead>
        <tbody>{changes.map(({ symbol, change, previousRank, currentRank }) =>
            <tr key={symbol}><th scope="row">{symbol}</th><td>{change}</td>
                <td>{previousRank === null ? '—' : `#${previousRank}`}</td>
                <td>{currentRank === null ? '—' : `#${currentRank}`}</td>
            </tr>
        )}</tbody>
    </table>;
}

function DailyChanges({ data, list, rows, filters, savedSymbols }: ChangesProps) {
    const daily = data.dailyChanges;
    if (!daily) return <p>Daily changes need recent US quotes with matching chart dates.</p>;
    const { date, previousDate, comparison, warningHistory } = daily;
    const dates = <p>US quote sessions · <time dateTime={previousDate}>{previousDate}</time> to <time dateTime={date}>{date}</time></p>;
    if (!comparison) return <>{dates}<p>No comparable scan for {previousDate}. Daily ranks and warning history are unavailable.</p></>;
    if (filters.rules) return <>{dates}<p>Clear the extra screen rules to compare daily ranks and warnings.</p></>;
    const changes = discoveryRankChanges(comparison, list, rows, filters, savedSymbols)?.filter(({ symbol }) =>
        comparison.previousScannedSymbols.includes(symbol) && comparison.currentScannedSymbols.includes(symbol));
    const visible = filterDiscoveryRows(rows, filters, savedSymbols);
    const checks = new Map(warningHistory.map(row => [row.symbol, row.warnings]));
    const gaps = visible.filter(row => !checks.has(row.symbol)).map(row => row.symbol);
    const warnings = visible.flatMap(({ symbol }) => (checks.get(symbol) ?? []).map(warning => ({ symbol, ...warning })));
    return <>
        {dates}
        {comparison.partialCoverage && <p>Partial rank coverage. Exits are hidden. Trading checks can still be compared when SEC data is missing.</p>}
        {!changes ? <p>Previous ranks or filter inputs are incomplete.</p>
            : changes.length ? <RankChanges label="Daily rank changes" changes={changes} /> : <p>No confirmed daily rank changes match the filters.</p>}
        <p><strong>Trading warnings</strong> · Compared all five checks for {visible.length - gaps.length} of {visible.length} matching stocks.
            {warnings.length > 0 && ' Counts cover consecutive recorded sessions only.'}</p>
        {!comparison.partialCoverage && !warnings.length && !gaps.length && visible.length > 0 && <p>No warnings on either date for these stocks.</p>}
        {gaps.length > 0 && <p>Missing checks or listing history for {gaps.join(', ')}.</p>}
        {warnings.map(({ symbol, key, status, sessions }) => {
            const rule = tradingRiskRules.find(check => check.key === key);
            return <p key={`${symbol}-${key}`}><strong>{symbol} · {status === 'new' ? 'New' : status === 'persistent' ? 'Persistent' : 'Resolved'}</strong>
                {status !== 'new' && <> · {sessions} observed session{sessions === 1 ? '' : 's'}{status === 'resolved' && ' before resolution'}</>}
                <br />{rule?.label} · {rule?.rule}</p>;
        })}
    </>;
}

function ScanChanges({ data, list, rows, filters, savedSymbols, initiallyOpen }: ChangesProps & { initiallyOpen?: boolean }) {
    const comparison = data.scanComparison;
    const changes = discoveryRankChanges(comparison, list, rows, filters, savedSymbols);
    const listName = list === 'candidates' ? 'Trending (leaders and contenders)' : 'Early trends';
    return <details className={styles.scanChanges} data-testid="discovery-scan-changes" open={initiallyOpen}>
        <summary>Scan changes{changes !== null && <span> · {changes.length} confirmed{comparison?.partialCoverage && <> · <span data-coverage="partial">Partial coverage</span></>}</span>}</summary>
        <p>{listName} · Current scan <time dateTime={data.generatedAt}>{retrievedAt(data.generatedAt)}</time>
            {comparison && <> · Previous scan <time dateTime={comparison.previousGeneratedAt}>{retrievedAt(comparison.previousGeneratedAt)}</time></>}
        </p>
        {filters.rules ? <p>Rank history lacks the extra screen inputs. Open Saved filters for changes since your last visit. Preview and Compare candidates show earlier ranks without these extra rules.</p>
            : changes === null ? <p>{comparison ? 'The previous scan has incomplete rank or filter data for this list.' : 'No previous comparable scan is available for this list.'}</p> : <>
            {comparison?.partialCoverage && <p>Scan coverage was partial. Exits are hidden.</p>}
            {changes.length === 0 ? <p>No confirmed changes match the current filters.</p> :
                <RankChanges label={`${listName} scan changes`} changes={changes} />}
        </>}
    </details>;
}

export function DiscoveryScanChanges({ scanChangesOpen, ...props }: ChangesProps & { scanChangesOpen?: boolean }) {
    return <>
        <details className={styles.scanChanges} data-testid="discovery-daily-changes">
            <summary>Daily changes and warning history</summary>
            <DailyChanges {...props} />
        </details>
        <ScanChanges {...props} initiallyOpen={scanChangesOpen} />
    </>;
}
