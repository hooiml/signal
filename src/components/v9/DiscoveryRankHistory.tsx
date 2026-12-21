import { retrievedAt } from '@/components/shared/research-connected-data';
import type { DiscoveryRankHistoryEntry } from '@/lib/types/research-discovery';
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

export function DiscoveryRankHistory({ columns }: { columns: readonly Column[] }) {
    const dates = columns[0].entries;
    return <section aria-label="Rank history" className={styles.history}>
        <h3>Rank history</h3>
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
