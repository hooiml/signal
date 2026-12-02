import { discoveryQualityKeys, type DiscoveryQualityCoverage, type DiscoveryQualityKey } from '@/lib/types/research-discovery';

const labels: Record<DiscoveryQualityKey, string> = {
    revenueGrowthPercent: 'Revenue growth',
    grossMarginPercent: 'Gross margin',
    operatingMarginPercent: 'Operating margin',
    freeCashFlow: 'Free cash flow',
    debt: 'Debt',
    cash: 'Cash',
    shareChangePercent: 'Share count change',
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0 });

export function QualityCoverage({ coverage, compact }: { coverage?: DiscoveryQualityCoverage; compact?: boolean }) {
    if (!coverage) return compact ? null : <small>Check coverage unavailable for this scan.</small>;
    const count = `${coverage.availableCount}/${discoveryQualityKeys.length} checks`;
    if (compact) return <small>{count}</small>;
    return <details>
        <summary>{count} available</summary>
        <dl>{coverage.checks.map(({ key, value, missingReason, reportingPeriods }) => <div key={key}>
            <dt>{labels[key]}</dt>
            <dd>{value === null ? missingReason : key.endsWith('Percent') ? `${value}%` : usd.format(value)}
                {reportingPeriods.length > 0 && <small>SEC period end · {reportingPeriods.join(' and ')}</small>}
            </dd>
        </div>)}</dl>
    </details>;
}
