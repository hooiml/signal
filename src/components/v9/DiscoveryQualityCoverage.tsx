import { discoveryQualityKeys, type DiscoveryQualityCoverage, type DiscoveryQualityKey } from '@/lib/types/research-discovery';
import { balanceComparisonWarning, financialInputsCount, unknownFinancialCoverage, usableQualityChecks } from './discovery-evidence-text';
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

export function QualityCoverage({ coverage, compact }: { coverage?: DiscoveryQualityCoverage; compact?: boolean }) {
    if (!coverage) return <small>{unknownFinancialCoverage}</small>;
    const count = `${coverage.availableCount}/${discoveryQualityKeys.length} SEC inputs`;
    const coverageTone = coverage.availableCount <= 4 ? 'limited'
        : coverage.availableCount === discoveryQualityKeys.length && !coverage.balanceComparisonGap ? 'complete' : 'partial';
    if (compact) return <small className={styles.quality} data-coverage={coverageTone}>{financialInputsCount(coverage)}</small>;
    const undated = coverage.checks.filter(check => check.value !== null && !check.reportingPeriods.length);
    return <details className={styles.qualityDetail} data-coverage={coverageTone}>
        <summary>{count} reported · {usableQualityChecks(coverage)}</summary>
        <small>Zero counts as reported. Cash and debt form one check. Missing or incompatible inputs earn no points.
            {coverage.balanceComparisonGap && ` ${balanceComparisonWarning(coverage)}.`}
            {undated.length > 0 && ` SEC period unknown for ${undated.length === coverage.availableCount
                ? 'all reported inputs' : undated.map(check => labels[check.key]).join(', ')}.`}
        </small>
        <dl>{coverage.checks.map(({ key, value, missingReason, reportingPeriods, currency }) => <div key={key}>
            <dt>{labels[key]}</dt>
            <dd>{value === null ? missingReason : key.endsWith('Percent') ? `${value}%`
                : `${currency ?? 'Currency not supplied'} ${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}
                {reportingPeriods.length > 0 && <small>SEC period end · {reportingPeriods.join(' and ')}</small>}
            </dd>
        </div>)}</dl>
    </details>;
}
