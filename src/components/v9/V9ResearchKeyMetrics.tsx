import { MetricGlossary } from '@/components/v8/MetricGlossary';
import { overviewMetricGap } from '@/lib/research/overview-metric-gap';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-workspace.module.css';

export function V9ResearchKeyMetrics({ snapshot }: { readonly snapshot: ResearchSnapshot }) {
    const { fundamentals, valuation } = snapshot;
    const tiles = [
        { id: 'priceEarnings', label: 'P/E Ratio', glossary: { metric: 'pe' }, value: valuation.priceEarnings, precision: 1, unit: '×', context: valuation.reportingPeriod ?? 'Reported' },
        { id: 'freeCashFlowYieldPercent', label: 'FCF Yield', glossary: { metric: 'fcf-yield' }, value: valuation.freeCashFlowYieldPercent, precision: 2, unit: '%', context: 'Annual cash flow' },
        { id: 'operatingMarginPercent', label: 'Operating Margin', glossary: { term: 'operating-margin' }, value: fundamentals.operatingMarginPercent, precision: 1, unit: '%', context: fundamentals.reportingPeriod ?? 'Latest fiscal' },
        { id: 'revenueGrowthPercent', label: 'Revenue Growth', glossary: { term: 'revenue-growth' }, value: fundamentals.revenueGrowthPercent, precision: 1, unit: '%', context: 'Year over year' },
    ] as const;

    return <div className={styles.metricGrid}>
        {tiles.map(({ id, label, glossary, value, precision, unit, context }) => {
            const gap = overviewMetricGap(snapshot, id);
            const display = typeof value === 'number' ? `${id === 'revenueGrowthPercent' && value >= 0 ? '+' : ''}${value.toFixed(precision)}${unit}` : '';
            return <div className={styles.metricTile} key={id} data-metric={id}>
                <small><MetricGlossary {...glossary}>{label}</MetricGlossary></small>
                {gap ? <>
                    <strong>{gap.status === 'not-applicable' ? 'Not applicable' : 'Unavailable'}</strong>
                    <span>{gap.reason}</span>
                    {gap.context && <span>{gap.context}</span>}
                </> : <>
                    <strong>{display}</strong>
                    <span>{context}</span>
                </>}
            </div>;
        })}
    </div>;
}
