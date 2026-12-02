import { discoveryValuationEvidence } from '@/lib/research/discovery-opportunity';
import { discoveryScoreBreakdown, discoveryScoreWeights, discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';

const points = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

export function ScoreContributions({ row }: { row: QualityDiscoveryResult }) {
    const { trendPoints, qualityPoints, unroundedTotal, total } = discoveryScoreBreakdown(row.trendScore, row.qualityScore);
    const sum = points.format(unroundedTotal);
    // Binary arithmetic can put the scored sum just below a displayed half point.
    const displayedSum = sum === points.format(total + 0.5) ? `just under ${sum}` : sum;
    return <>
        <small>Trend {row.trendScore} × {discoveryScoreWeights.trend * 100}% = {points.format(trendPoints)} pts</small>
        <small>{qualityPoints === null ? 'Quality unavailable' :
            `Quality ${row.qualityScore} × ${discoveryScoreWeights.quality * 100}% = ${points.format(qualityPoints)} pts`}</small>
        <small>Total {displayedSum} → {total} rounded</small>
    </>;
}

const riskStatus = { flagged: 'Flagged', clear: 'Clear', missing: 'Evidence unavailable' } as const;
const valuationStatus = {
    matched: 'Matches', 'other-rule': 'Matches another threshold', conflicting: 'Conflicts with',
    'not-matched': 'Outside', missing: 'Unavailable',
} as const;

export function TechnicalRiskEvidence({ row }: { row: QualityDiscoveryResult }) {
    const { summary, checks, coverageRecorded } = discoveryTechnicalRiskEvidence(row);
    return <div>
        <strong>{summary}</strong>
        <small>Technical risk score {row.riskScore}/100</small>
        {!coverageRecorded && <small>This scan did not record input coverage.</small>}
        {checks.map(check => <small key={check.key}>
            <b>{check.label}</b> · {check.value && `${check.value} · `}{riskStatus[check.status]}.
            {' '}Flag threshold · {check.rule}.{check.status === 'missing' && check.countedAsFlag && ' Counted in the scan score.'}
        </small>)}
    </div>;
}

export function ValuationEvidence({ valuation }: { valuation: QualityDiscoveryResult['valuation'] }) {
    const { summary, metrics } = discoveryValuationEvidence(valuation);
    return <div>
        <strong>{summary}</strong>
        {metrics.map(metric => <small key={metric.key}>
            <b>{metric.label}</b> · {metric.value && `${metric.value} · `}{valuationStatus[metric.status]}
            {metric.status !== 'missing' && ` ${metric.rule}`}
        </small>)}
    </div>;
}

export const valuationScreenScope = 'Fixed thresholds without sector or growth adjustments.';
