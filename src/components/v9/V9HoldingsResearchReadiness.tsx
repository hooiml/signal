import { portfolioResearchReadiness } from '@/lib/portfolio/research-readiness';
import type { PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import type { V9QuoteBatchStatus } from './useV9QuoteBatch';
import styles from '../shared/research-holdings.module.css';
import { V9PortfolioLoading } from './V9PortfolioLoading';

export type HoldingsResearchReadinessContext = {
    readonly recordsStatus: 'loading' | 'ready' | 'error';
    readonly utcDay: string;
};

const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
const buckets = [
    ['neverReviewed', 'Never reviewed'],
    ['due', 'Reviewed and due/stale'],
    ['current', 'Reviewed and current'],
] as const;

export function V9HoldingsResearchReadiness({ rows, recordsStatus, quoteStatus, utcDay }: HoldingsResearchReadinessContext & {
    readonly rows: readonly PortfolioReconciledHolding[];
    readonly quoteStatus?: V9QuoteBatchStatus;
}) {
    const pendingMessage = rows.length === 0 ? null
        : recordsStatus === 'error' ? 'Saved research is unavailable.'
            : recordsStatus === 'loading' ? 'Loading saved research…'
                : quoteStatus === 'loading' && rows.some(row => row.researchRecord) ? 'Loading holding prices…' : null;
    const summaries = pendingMessage ? [] : portfolioResearchReadiness(rows, utcDay);

    return <section className={styles.readiness} aria-labelledby="holdings-research-readiness">
        <h3 id="holdings-research-readiness">Research readiness</h3>
        {pendingMessage ? recordsStatus === 'error' ? <p role="status">{pendingMessage}</p>
            : <V9PortfolioLoading message={pendingMessage} layout="metrics" />
            : summaries.length === 0 ? <p>No priced holdings</p>
                : <>
                    <p>Shares use the priced value of saved holdings in each currency. Cash is excluded.</p>
                    <div className={styles.summaries}>
                        {summaries.map(summary => <section className={styles.summary} key={summary.currency}
                            aria-labelledby={`holdings-readiness-${summary.currency}`}>
                            <h4 id={`holdings-readiness-${summary.currency}`}>{summary.currency}</h4>
                            {summary.pricedValue > 0 ? <>
                                <p><span>Total priced value</span><b>{new Intl.NumberFormat('en', {
                                    style: 'currency', currency: summary.currency,
                                }).format(summary.pricedValue)}</b></p>
                                <div className={styles.readinessBar} aria-hidden="true">
                                    {buckets.map(([key]) => (
                                        <span key={key} data-bucket={key} style={{ flexGrow: summary[key] }} />
                                    ))}
                                </div>
                                {buckets.map(([key, label]) => <p key={key} data-bucket={key}>
                                    <span>{label}</span><b>{percent.format(summary[key] / summary.pricedValue)}</b>
                                </p>)}
                            </> : <p>No priced holdings</p>}
                            <p><span>Unsaved listings</span><b>{summary.unsavedListings}</b></p>
                            <p><span>Saved but unpriced listings</span><b>{summary.unpricedListings}</b></p>
                        </section>)}
                    </div>
                </>}
    </section>;
}
