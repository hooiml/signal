import { useState } from 'react';
import { financialPercentage } from '@/lib/research/financial-display';
import { annualReportingDates } from '@/lib/research/metric-provenance';
import { compareTradeOffs, tradeOffMetrics } from '@/lib/research/v1060-trade-offs';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-research-compare.module.css';

function Differences({ stocks }: { stocks: ResearchSnapshot[] }) {
    const [now] = useState(() => Date.now());
    const result = compareTradeOffs(stocks, now);
    if (!result.rows) return <>
        <p>Annual comparison unavailable. {result.issue}</p>
        <p>Year ends · {stocks.map(stock => stock.symbol + ' ' +
            (annualReportingDates(stock.fundamentals).at(-1) ?? 'unavailable')).join(' · ')}</p>
    </>;
    return <>
        <strong>{result.headline}</strong>
        <p>{result.basis}</p>
        {result.rows.map(({ label, gap, values }) => <div className={styles.difference} key={label}>
            <b>{label} · {gap ? gap.toLocaleString('en-US') + ' pp' : 'Equal'}</b>
            <span>{values.map(item => item.symbol + ' ' + financialPercentage(item.value)).join(' · ')}</span>
        </div>)}
        {result.missing.length > 0 && <p>Missing or unverified inputs · {result.missing.join(', ')}</p>}
    </>;
}

type Selection = {
    symbol: string;
    snapshot: ResearchSnapshot | null;
    loading: boolean;
    error: string;
};

export function V1060TradeOffs({ selections }: { selections: Selection[] }) {
    const stocks = selections.flatMap(item => item.snapshot && !item.loading && !item.error ? [item.snapshot] : []);
    return <section className={styles.tradeOffs} aria-label="Annual trade-offs">
        <h3>Annual trade-offs</h3>
        <div role="status">
            {selections.some(item => item.loading) ? <p>Checking annual figures…</p>
                : stocks.length === selections.length ? <Differences stocks={stocks} />
                    : <p>Reading unavailable for {selections.filter(item => item.error || !item.snapshot).map(item => item.symbol).join(', ')}.</p>}
        </div>
        <details>
            <summary>Metric definitions and dates</summary>
            <p>Up to two largest gaps across all selected stocks, measured from lowest to highest in percentage points (pp).
                Figures are rounded to two decimals before comparison. Equal year ends can cover different start dates when only the end date is available.</p>
            {tradeOffMetrics.map(([label, description]) => <p key={label}><b>{label}</b> · {description}</p>)}
        </details>
    </section>;
}
