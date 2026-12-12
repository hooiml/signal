import { discoveryQualityKeys, type DiscoveryQualityCoverage, type DiscoveryQualityKey } from '@/lib/types/research-discovery';
import type { ResearchBalanceGap } from '@/lib/types/research-snapshot';
import styles from './v9-discover.module.css';

const labels: Record<DiscoveryQualityKey, string> = {
    revenueGrowthPercent: 'Revenue growth',
    grossMarginPercent: 'Gross margin',
    operatingMarginPercent: 'Operating margin',
    freeCashFlow: 'Free cash flow',
    debt: 'Debt',
    cash: 'Cash',
    shareChangePercent: 'Share count change',
};

const balanceGapReasons: Record<ResearchBalanceGap, string> = {
    date: 'Cash and debt use different reporting dates.',
    currency: 'Cash and debt use different currencies.',
    basis: 'Cash and debt use incompatible filing or accounting bases.',
    missing: 'A required balance was not reported.',
};

export function QualityCoverage({ coverage, compact }: { coverage?: DiscoveryQualityCoverage; compact?: boolean }) {
    if (!coverage) return compact ? null : <small>Check coverage unavailable for this scan.</small>;
    const count = `${coverage.availableCount}/${discoveryQualityKeys.length} checks`;
    const coverageTone = coverage.availableCount <= 4 ? 'limited'
        : coverage.availableCount === discoveryQualityKeys.length ? 'complete' : 'partial';
    if (compact) return <small className={styles.quality} data-coverage={coverageTone} title="Available SEC financial checks">{count}</small>;
    return <details className={styles.qualityDetail} data-coverage={coverageTone}>
        <summary>{count} available</summary>
        <dl>{coverage.checks.map(({ key, value, missingReason, reportingPeriods, currency }) => <div key={key}>
            <dt>{labels[key]}</dt>
            <dd>{value === null ? missingReason : key.endsWith('Percent') ? `${value}%`
                : `${currency ?? 'Currency not supplied'} ${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}
                {reportingPeriods.length > 0 && <small>SEC period end · {reportingPeriods.join(' and ')}</small>}
            </dd>
        </div>)}</dl>
        {coverage.balanceComparisonGap && <small>Cash-to-debt check unavailable. {balanceGapReasons[coverage.balanceComparisonGap]}</small>}
    </details>;
}
