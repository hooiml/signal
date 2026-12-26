import { useState } from 'react';
import { retrievedAt } from '@/components/shared/research-connected-data';
import styles from '@/components/shared/research-discover.module.css';
import { discoveryRankChanges, explainDiscoveryRankMove, filterDiscoveryRows, type DiscoveryFilterState } from '@/lib/research/discover-v9';
import { tradingRiskRules } from '@/lib/research/discovery-score';
import { discoveryRankWindow, rankWindows } from '@/lib/research/discovery-timeline';
import type { DiscoveryComparisonRow, DiscoveryResponse, DiscoveryScanComparison } from '@/lib/types/research-discovery';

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

function RankMoveEvidence({ comparison, list, rows, changes }: Pick<ChangesProps, 'list' | 'rows'> & {
    comparison: DiscoveryScanComparison;
    changes: NonNullable<ReturnType<typeof discoveryRankChanges>>;
}) {
    const moves = changes.map(({ symbol, previousRank, currentRank }) => {
        const move = explainDiscoveryRankMove(comparison, list, rows, symbol);
        if (!move) return null;
        const { score, passed, passedBy, enteredAhead, leftAhead, incomplete } = move;
        return <p key={symbol}>
            <strong>{symbol} #{previousRank} → #{currentRank}</strong> · {score
                ? <>Score {score.before} → {score.after} ({score.delta === 0 ? 'unchanged' : score.delta > 0 ? `+${score.delta}` : score.delta}).</>
                : 'Score comparison unavailable.'}
            {passed > 0 && ` Passed ${passed} stock${passed === 1 ? '' : 's'}.`}
            {passedBy > 0 && ` ${passedBy} stock${passedBy === 1 ? '' : 's'} moved ahead.`}
            {enteredAhead > 0 && ` ${enteredAhead} stock${enteredAhead === 1 ? '' : 's'} entered ahead.`}
            {leftAhead > 0 && ` ${leftAhead} stock${leftAhead === 1 ? '' : 's'} previously ahead left the list.`}
            {incomplete && ' Some peer changes could not be verified.'}
        </p>;
    });
    if (!moves.some(Boolean)) return null;
    return <>
        <p><strong>Score and rank movement</strong><br />Peer counts use the full {list === 'candidates'
            ? 'Trending list, including leaders and contenders. Ties keep trend order.'
            : 'Early trends list. Stage comes before score.'} Filters do not change ranks.</p>
        {moves}
    </>;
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
            : changes.length ? <>
                <RankChanges label="Daily rank changes" changes={changes} />
                <RankMoveEvidence comparison={comparison} list={list} rows={rows} changes={changes} />
            </> : <p>No confirmed daily rank changes match the filters.</p>}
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
            {changes.length === 0 ? <p>No confirmed changes match the current filters.</p> : <>
                <RankChanges label={`${listName} scan changes`} changes={changes} />
                {comparison && <RankMoveEvidence comparison={comparison} list={list} rows={rows} changes={changes} />}
            </>}
        </>}
    </details>;
}

const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
const scanDate = (timestamp: string) => <time dateTime={timestamp}>{timestamp.slice(0, 10)}</time>;
const quoteTime = (timestamp: string) => <time dateTime={timestamp}>{timestamp.slice(0, 10)} {timestamp.slice(11, 19)}</time>;

function RankTimeline({ data, list, rows, filters, savedSymbols }: ChangesProps) {
    const [window, setWindow] = useState<typeof rankWindows[number]>(7);
    const [selection, setSelection] = useState('');
    if (filters.rules) return <p>Clear the extra screen rules to see dated ranks. Earlier scans lack those inputs.</p>;
    if (!data.rankTimeline || !data.scanCoverage) return <p>Dated rank history is unavailable for this scan.</p>;
    const matches = filterDiscoveryRows(rows, filters, savedSymbols);
    const symbol = matches.find(row => row.symbol === selection)?.symbol ?? matches[0]?.symbol;
    if (!symbol) return <p>No currently ranked stocks match these filters.</p>;
    const result = discoveryRankWindow(data, list, symbol, window, filters, savedSymbols);
    if (!result) return null;
    const { points, missing, pace, outcome, rotation, rotationSince } = result;
    return <>
        <div className={styles.controls}>
            <label>Stock<select value={symbol} onChange={event => setSelection(event.target.value)}>
                {matches.map(row => <option key={row.symbol} value={row.symbol}>{row.symbol}</option>)}
            </select></label>
            <label>History window<select value={window} onChange={event => setWindow(rankWindows.find(days => String(days) === event.target.value) ?? 7)}>
                {rankWindows.map(days => <option key={days} value={days}>{days} days</option>)}
            </select></label>
        </div>
        <p role="status">{symbol} · {points.length} of {window} UTC dates recorded, including the current scan.
            {missing > 0 && ` No comparable scan on ${missing} ${missing === 1 ? 'date' : 'dates'}.`}</p>
        <p>Latest scan per date. Ranks and sector counts use the full {list === 'candidates' ? 'Trending list of leaders and contenders' : 'Early trends list'}.</p>
        <p><strong>Price change</strong> · {outcome ? <>${outcome.from.toFixed(2)} → ${outcome.to.toFixed(2)} ({signed(outcome.percent)}%).
            {' '}Quotes from {quoteTime(outcome.since)} to {quoteTime(outcome.through)} UTC. Excludes dividends and may reflect stock splits.</>
            : 'Needs dated prices at both ends and a new quote after the first matching scan.'}</p>
        <p><strong>Rank pace</strong> · {pace ? <>{signed(pace.prior)} → {signed(pace.latest)} places per day over the latest three dates.
            {' '}Change in pace {signed(pace.latest - pace.prior)}. Positive pace means moving up.</> : 'Needs covered ranks on the latest three recorded dates.'}</p>
        <p><strong>Sector rotation</strong> · {rotation === null ? 'Needs two complete lists with sector data at the ends of the recorded period.'
            : <>Since {scanDate(rotationSince)}, {rotation.length
                ? `stock counts changed for ${rotation.map(item => `${item.sector} ${item.from} → ${item.to}`).join(', ')}.`
                : 'sector counts were unchanged.'}</>}</p>
        <table aria-label={`${symbol} dated ranks`}>
            <thead><tr><th scope="col">Scan (UTC)</th><th scope="col">Rank</th><th scope="col">Score</th></tr></thead>
            <tbody>{points.map(point => <tr key={point.generatedAt}>
                <th scope="row">{scanDate(point.generatedAt)}</th>
                <td>{point.status === 'ranked' ? `#${point.rank}` : point.status === 'unranked' ? 'Unranked'
                    : point.status === 'outside-filters' ? 'Outside filters' : 'Unavailable'}</td>
                <td>{point.score ?? '—'}</td>
            </tr>)}</tbody>
        </table>
        <p>Unranked means checked but absent from this list. Unavailable means the list or evidence is incomplete. A dash means no comparable score.</p>
    </>;
}

export function DiscoveryScanChanges({ scanChangesOpen, ...props }: ChangesProps & { scanChangesOpen?: boolean }) {
    return <>
        <details className={styles.scanChanges} data-testid="discovery-rank-timeline">
            <summary>Rank history · 7, 30 or 90 days</summary>
            <RankTimeline key={props.list} {...props} />
        </details>
        <details className={styles.scanChanges} data-testid="discovery-daily-changes">
            <summary>Daily changes and warning history</summary>
            <DailyChanges {...props} />
        </details>
        <ScanChanges {...props} initiallyOpen={scanChangesOpen} />
    </>;
}
