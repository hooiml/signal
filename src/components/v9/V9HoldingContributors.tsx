import type { ReactNode } from 'react';
import { holdingContributors } from '@/lib/portfolio/holding-contributors';
import type { PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import styles from './v9-insights.module.css';

const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
const listing = ({ holding }: PortfolioReconciledHolding) => `${holding.symbol} · ${holding.market}`;

export function V9HoldingContributors({ rows, quoteEvidence }: {
    rows: readonly PortfolioReconciledHolding[];
    quoteEvidence: (row: PortfolioReconciledHolding) => ReactNode;
}) {
    const currencies = [...new Set(rows.map(row => row.holding.currency))].sort();
    return <section className={styles.panel} aria-label="Concentration and contributors">
        <h3>Concentration and contributors</h3>
        <p>Shares use priced holdings in each currency, excluding cash. Unrealized P/L compares quote value with imported cost.</p>
        {currencies.map(currency => {
            const { priced, gaps, topThreeShare, biggestContributor } = holdingContributors(rows, currency);
            const largest = priced[0];
            const money = new Intl.NumberFormat('en', { style: 'currency', currency });
            const amount = (cents: number) => money.format(cents / 100);
            const signed = (cents: number) => (cents > 0 ? '+' : '') + amount(cents);
            return <details className={styles.currency} key={currency}>
                <summary>
                    <strong>{currency}</strong> · {priced.length} of {priced.length + gaps.length} listings priced
                    <span className={styles.line}>
                        {largest?.share != null ? <b>Largest · {listing(largest.first)} · {percent.format(largest.share)} of priced value</b>
                            : <b>Concentration unavailable</b>}
                        {topThreeShare !== null && priced.length > 1 &&
                            <span>Top {Math.min(3, priced.length)} · {percent.format(topThreeShare)}</span>}
                        {biggestContributor && biggestContributor.gain !== 0 &&
                            <span>Largest P/L impact · {listing(biggestContributor.first)} {signed(biggestContributor.gain)}</span>}
                    </span>
                </summary>
                {priced.map(({ first, value, gain, share, accounts }) =>
                    <details key={listing(first)} className={styles.listing}>
                        <summary>
                            <strong>{listing(first)}</strong> · {amount(value)}
                            <span className={styles.line}>
                                <span>{share === null ? 'Share unavailable' : percent.format(share) + ' of priced value'}</span>
                                <b className={gain > 0 ? styles.up : gain < 0 ? styles.down : undefined}>P/L {signed(gain)}</b>
                            </span>
                            {share !== null && <span className={styles.track} aria-hidden="true"><span style={{ width: share * 100 + '%' }} /></span>}
                        </summary>
                        <p>Quote · {quoteEvidence(first)}</p>
                        {accounts.map(account => <div key={account.account} className={styles.line}>
                            <b>{account.account}</b>
                            <span>{amount(account.cost)} cost → {amount(account.value)} value</span>
                            <strong>{signed(account.gain)}</strong>
                        </div>)}
                    </details>)}
                {gaps.length > 0 && <div className={styles.gaps}>
                    <strong>Excluded from shares and P/L</strong>
                    {gaps.map(row => <p key={listing(row)}>{listing(row)} · {quoteEvidence(row)}</p>)}
                </div>}
            </details>;
        })}
    </section>;
}
