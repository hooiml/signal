import { retrievedAt } from '@/components/shared/research-connected-data';
import type { DiscoveryRankHistoryEntry } from '@/lib/types/research-discovery';
import { discoveryScoreWeights } from '@/lib/research/discovery-score';
import { rankConsistency } from './discovery-rank-consistency';
import { useV10 } from './v9-navigation';
import styles from './discovery-comparison.module.css';

type Column = { symbol: string; entries: readonly DiscoveryRankHistoryEntry[] };
const signedPoints = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

function reading(entry: DiscoveryRankHistoryEntry) {
    switch (entry.status) {
        case 'ranked': return `#${entry.rank}`;
        case 'unranked': return 'Checked but unranked';
        case 'outside-filters': return 'Outside active filters';
        case 'unknown': return 'Unknown coverage';
    }
}

function RankMovement({ symbol, entries: [prior] }: Column) {
    if (prior?.status !== 'ranked' || !prior.move) return null;
    const { currentRank, evidence } = prior.move;
    const heading = <strong>{symbol} #{prior.rank} → #{currentRank}</strong>;
    if (!evidence) return <p data-rank-move={symbol}>{heading} · Rank change only. Comparable inputs unavailable.</p>;
    const { before, after, score, passed, passedBy, enteredAhead, leftAhead, list } = evidence;
    const impact = (change: number, weight: number) => signedPoints.format(change * weight);
    const stocks = (count: number) => `${count} stock${count === 1 ? '' : 's'}`;
    return <p data-rank-move={symbol}>
        {heading} · Score {score.before} → {score.after} ({score.delta === 0 ? 'unchanged' : score.delta > 0 ? `+${score.delta}` : score.delta})
        <br />Trend ({discoveryScoreWeights.trend * 100}%) {before.trendScore} → {after.trendScore}
        {' '}({impact(after.trendScore - before.trendScore, discoveryScoreWeights.trend)} pts)
        <br />Quality ({discoveryScoreWeights.quality * 100}%) {before.qualityScore} → {after.qualityScore}
        {' '}({impact(after.qualityScore - before.qualityScore, discoveryScoreWeights.quality)} pts)
        {list === 'earlyCandidates' && <><br />Stage ranks first · {before.earlyTrendStage} → {after.earlyTrendStage}</>}
        <br />{passed > 0 && `Passed ${stocks(passed)}. `}
        {passedBy > 0 && `${stocks(passedBy)} moved ahead. `}
        {enteredAhead > 0 && `${stocks(enteredAhead)} entered ahead. `}
        {leftAhead > 0 && `${stocks(leftAhead)} previously ahead left the list.`}
    </p>;
}

function RankConsistency({ symbol, entries }: Column) {
    const { scans, sessions, appearances, longest, unranked, unknown, outside, entered } = rankConsistency(entries);
    const gaps = [
        unranked && `${unranked} checked but unranked`,
        unknown && `${unknown} with unknown coverage`,
        outside && `${outside} outside filters`,
    ].filter(Boolean).join(' · ');
    return <p data-rank-consistency={symbol}>
        <strong>{symbol} · Ranked in {appearances} of {scans} scans</strong>
        {sessions && <> · {sessions} verified trading session{sessions === 1 ? '' : 's'}</>} · Longest run {longest}
        {entered && <><br />{appearances > 1 ? 'Re-entered' : 'New entrant'} since the previous scan</>}
        {gaps && <><br />{gaps}</>}
    </p>;
}

export function DiscoveryRankHistory({ columns }: { columns: readonly Column[] }) {
    const v10 = useV10();
    const dates = columns[0].entries;
    return <section aria-label="Rank history" className={styles.history}>
        <h3>Rank history</h3>
        {v10 && dates.length > 0 && <>
            <p>Counts include this scan and up to four earlier scans. Runs require consecutive confirmed ranks.</p>
            {columns.map(column => <RankConsistency key={column.symbol} {...column} />)}
            {columns.some(({ entries: [first] }) => first?.status === 'ranked' && first.move) && <>
                <h3>Why the rank moved</h3>
                <p>Since the previous scan · Full list before filters. Each scan rounds the combined score.</p>
                {columns.map(column => <RankMovement key={column.symbol} {...column} />)}
            </>}
        </>}
        {dates.length === 0 ? <p>No comparable earlier scans.</p> :
            <table className={styles.evidence} aria-label="Rank history">
                <thead><tr><th scope="col">Earlier scan</th>{columns.map(({ symbol }) =>
                    <th key={symbol} scope="col">{symbol}</th>)}</tr></thead>
                <tbody>{dates.map(({ generatedAt }, index) => <tr key={generatedAt}>
                    <th scope="row"><time dateTime={generatedAt}>{retrievedAt(generatedAt)}</time></th>
                    {columns.map(({ symbol, entries }) => <td key={symbol}>
                        <span data-rank-status={entries[index].status}>{reading(entries[index])}</span>
                    </td>)}
                </tr>)}</tbody>
            </table>}
    </section>;
}
