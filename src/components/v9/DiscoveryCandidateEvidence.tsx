import { discoveryValuationEvidence } from '@/lib/research/discovery-opportunity';
import { discoveryScoreBreakdown, discoveryScoreWeights, discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import type { DiscoveryRankedList, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { secShareLabel } from '@/lib/types/research-snapshot';
import { discoveryTrendText, rankMovement, tradingRiskSummary, valuationGapText } from './discovery-evidence-text';
import styles from '@/components/shared/research-discover.module.css';

const points = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

export function ScoreContributions({ row }: { row: QualityDiscoveryResult }) {
    const { trendPoints, qualityPoints, unroundedTotal, total } = discoveryScoreBreakdown(row.trendScore, row.qualityScore);
    const sum = points.format(unroundedTotal);
    // Binary arithmetic can put the scored sum just below a displayed half point.
    const displayedSum = sum === points.format(total + 0.5) ? `just under ${sum}` : sum;
    return <>
        <small>Trend {row.trendScore} × {discoveryScoreWeights.trend * 100}% = {points.format(trendPoints)} pts</small>
        <small>{qualityPoints === null ? `Quality unavailable · adds 0 points. Trend still counts for ${discoveryScoreWeights.trend * 100}%.` :
            `Quality ${row.qualityScore} × ${discoveryScoreWeights.quality * 100}% = ${points.format(qualityPoints)} pts`}</small>
        <small>Total {displayedSum} → {total} rounded</small>
    </>;
}

export function RankingEvidence({ row, list }: { row: QualityDiscoveryResult; list: DiscoveryRankedList }) {
    const early = list === 'earlyCandidates';
    const { checks } = discoveryTechnicalRiskEvidence(row);
    const liquidity = checks.find(check => check.key === 'averageDollarVolume')?.value;
    const distance = checks.find(check => check.key === 'distanceFromMa50Percent')?.value;
    const movement = rankMovement(row);
    const emerging = row.earlyTrendStage === 'emerging';
    return <div>
        {early ? <>
            <strong>{emerging ? 'Early uptrend' : 'Uptrend'}</strong>
            <small>{row.symbol} · 3 months {discoveryTrendText(row.momentum3MonthPercent, row.momentum3MonthAvailable)},
                {' '}6 months {discoveryTrendText(row.momentum6MonthPercent, row.momentum6MonthAvailable)}.
                {' '}This stage requires a three-month gain of {emerging ? '5' : '8'}% to 35% and a positive six-month return.</small>
            <small>{distance ? `Price was ${distance} above the 50-day average.` : 'Distance from the 50-day average is missing.'}
                {' '}The stage requires a price {emerging ? 'up to 6%' : 'more than 6% and up to 12%'} above that average
                {' '}and above the 200-day average ({row.aboveMa200 ? 'met' : 'unmet'}).</small>
            <small>Early uptrends rank first, then each stage sorts by score.</small>
        </> : <>
            <strong>{row.symbol} · Trend {row.trendScore}/100</strong>
            <small>Price ${row.price.toFixed(2)} (minimum $5). {liquidity ? `Average daily trading value ${liquidity}` : 'Trading value data incomplete'} (minimum $20 million).
                {' '}The top 25 eligible trend scores advance to ranking by combined score.</small>
        </>}
        <small>Trading risk score {row.riskScore}/100. A score of 40 or more excludes a stock.</small>
        <small>{row.qualityScore === null ? 'No quality score was available. The stock ranked on trend points alone.'
            : `Quality ${row.qualityScore}/100. The scan excludes the weak financials profile.`}</small>
        {movement && <small>{movement}</small>}
    </div>;
}

const riskStatus = { flagged: 'Warning', clear: 'No warning', missing: 'Missing data' } as const;
const riskReasons = {
    averageDollarVolume: 'Thin trading can make it harder to buy or sell.',
    maxDailyMovePercent: 'A sharp rise or fall shows how much the price can move in a day.',
    volumeSpikeRatio: 'An unusual burst of trading may be short-lived.',
    distanceFromMa50Percent: 'The price has pulled far ahead of its recent average.',
    annualizedVolatilityPercent: 'Large daily swings make short-term prices less predictable.',
};
const valuationStatus = {
    matched: 'Matches', 'other-rule': 'Matches another threshold', conflicting: 'Conflicts with',
    'not-matched': 'Outside', missing: 'Unavailable',
} as const;

export function TechnicalRiskEvidence({ row }: { row: QualityDiscoveryResult }) {
    const evidence = discoveryTechnicalRiskEvidence(row);
    const { checks, coverageRecorded } = evidence;
    return <div>
        <strong>{tradingRiskSummary(evidence)}</strong>
        <small>Trading risk score {row.riskScore}/100. Zero warnings does not mean a stock is safe.</small>
        {!coverageRecorded && <small>This scan did not record input coverage. Counts use the values supplied.</small>}
        <ul className={styles.riskRules}>{checks.map(check => <li key={check.key}><small>
            <b>{check.label}</b> · {check.value && `${check.value} · `}{riskStatus[check.status]}.
            {' '}Warning threshold · {check.rule}.{check.status === 'missing' && check.countedAsFlag && ' This missing input still added risk points.'}
            {check.status === 'flagged' && ` ${riskReasons[check.key]}`}
        </small></li>)}</ul>
    </div>;
}

export function ValuationEvidence({ valuation }: { valuation: QualityDiscoveryResult['valuation'] }) {
    const { summary, metrics } = discoveryValuationEvidence(valuation);
    const share = valuation.secShare;
    return <div>
        <strong>{summary}</strong>
        {share?.inline && <small>{secShareLabel(share)} reported {share.reportingDate} · {share.namespace}:{share.concept}</small>}
        {valuation.splitSource && <small>Split check · {valuation.splitSource}</small>}
        {(valuation.gap || valuation.guardrail === 'unavailable') && <small>{valuationGapText(valuation)}</small>}
        {valuation.guardrail === 'unavailable' && <small>Check the latest filing, share count and split history against the quote date before comparing ratios.</small>}
        {metrics.map(metric => <small key={metric.key}>
            <b>{metric.label}</b> · {metric.value && `${metric.value} · `}{valuationStatus[metric.status]}
            {metric.status !== 'missing' && ` ${metric.rule}`}
        </small>)}
    </div>;
}

export const valuationScreenScope = 'Fixed thresholds without sector or growth adjustments.';
