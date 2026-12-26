import { retrievedAt } from '@/components/shared/research-connected-data';
import type { DiscoveryRankHistoryEntry } from '@/lib/types/research-discovery';
import { rankConsistency } from './discovery-rank-consistency';
import { useV10 } from './v9-navigation';
import styles from './discovery-comparison.module.css';

type Column = { symbol: string; entries: readonly DiscoveryRankHistoryEntry[] };

function reading(entry: DiscoveryRankHistoryEntry) {
    switch (entry.status) {
        case 'ranked': return `#${entry.rank}`;
        case 'unranked': return 'Checked but unranked';
        case 'outside-filters': return 'Outside active filters';
        case 'unknown': return 'Unknown coverage';
    }
}

function RankConsistency({ symbol, entries }: Column) {
    const { scans, appearances, longest, unranked, unknown, outside, entered } = rankConsistency(entries);
    const gaps = [
        unranked && `${unranked} checked but unranked`,
        unknown && `${unknown} with unknown coverage`,
        outside && `${outside} outside filters`,
    ].filter(Boolean).join(' · ');
    return <p data-rank-consistency={symbol}>
        <strong>{symbol} · Ranked in {appearances} of {scans} scans</strong> · Longest run {longest}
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
