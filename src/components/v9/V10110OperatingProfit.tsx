import type { ResearchQuarterly } from '@/lib/types/research-snapshot';
import { operatingProfitBreakdown } from '@/lib/research/v10110-operating-profit';
import styles from './v9-workspace.module.css';
import local from './v10110-operating-profit.module.css';

const usd = { style: 'currency', currency: 'USD' } as const;
const compact = new Intl.NumberFormat('en-US', { ...usd, notation: 'compact', maximumSignificantDigits: 3 });
const exact = new Intl.NumberFormat('en-US', { ...usd, maximumSignificantDigits: 21 });
const contribution = new Intl.NumberFormat('en-US', { ...usd, signDisplay: 'exceptZero' });

export function V10110OperatingProfit({ quarterly }: { readonly quarterly: ResearchQuarterly }) {
    const { current, prior } = quarterly;
    const result = operatingProfitBreakdown(quarterly);
    if (!prior || !result) return null;
    const { start, sales, afterSales, margin, end, change } = result;
    const low = Math.min(0, start, afterSales, end);
    const high = Math.max(0, start, afterSales, end);
    const position = (value: number) => high === low ? 50 : (value - low) / (high - low) * 100;
    const steps = [
        { label: 'Year ago', value: start, from: 0, to: start, total: true },
        { label: 'Sales', value: sales, from: start, to: afterSales, total: false },
        { label: 'Margin', value: margin, from: afterSales, to: end, total: false },
        { label: 'Current', value: end, from: 0, to: end, total: true },
    ];
    return <figure className={local.figure} aria-label="Operating profit breakdown">
        <figcaption><strong>Operating profit breakdown</strong> · {change === 0 ? 'No change'
            : `${change > 0 ? 'Up' : 'Down'} ${compact.format(Math.abs(change))}`}</figcaption>
        <ol>
            {steps.map(({ label, value, from, to, total }) => {
                const left = position(Math.min(from, to));
                const width = position(Math.max(from, to)) - left;
                return <li key={label}>
                    <span>{label}</span>
                    <span className={local.track} aria-hidden="true">
                        <span className={local.zero} style={{ left: `${position(0)}%` }} />
                        <span className={local.connector} style={{ left: `${position(to)}%` }} />
                        <span className={local.bar} data-direction={total || !value ? 'neutral' : value > 0 ? 'up' : 'down'}
                            style={{ left: `${left}%`, width: `${width}%` }} />
                    </span>
                    <strong>{!total && value > 0 && '+'}{compact.format(value || 0)}</strong>
                </li>;
            })}
        </ol>
        <details className={styles.attentionDetails}>
            <summary>Calculation and SEC figures</summary>
            <p>Year ago · {prior.start} to {prior.end}<br />
                Sales {exact.format(prior.revenue)} · Operating income {exact.format(start)}</p>
            <p>Current · {current.start} to {current.end}<br />
                Sales {exact.format(current.revenue)} · Operating income {exact.format(end)}</p>
            <p>Operating margin is operating income divided by sales.</p>
            <p>1. Sales change × year-ago margin = <strong>{contribution.format(sales)}</strong></p>
            <p>2. Margin change × current sales = <strong>{contribution.format(margin)}</strong></p>
            <p>The two effects add up to the change in operating income before rounding. They do not explain why costs or sales changed.</p>
            <p>Source · SEC filings linked below. Effects are rounded to cents.</p>
        </details>
    </figure>;
}
