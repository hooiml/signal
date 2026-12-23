import { discoveryValuationEvidence, earlyTrendLimits } from '@/lib/research/discovery-opportunity';
import { discoveryScoreBreakdown, discoveryScoreWeights, discoveryTechnicalRiskEvidence, highRiskThreshold, liquidityThreshold } from '@/lib/research/discovery-score';
import { discoveryQualityKeys, type DiscoveryRankedList, type QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { secShareLabel } from '@/lib/types/research-snapshot';
import { balanceComparisonWarning, discoveryTrendText, hasDiscoveryTrend, rankMovement, stockProfiles, tradingRiskSummary, valuationGapText } from './discovery-evidence-text';
import styles from '@/components/shared/research-discover.module.css';
import discover from './v9-discover.module.css';

const points = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const compactDollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumSignificantDigits: 3 });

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

export function PreviewRankingEvidence({ row, list }: { row: QualityDiscoveryResult; list: DiscoveryRankedList }) {
    const early = list === 'earlyCandidates';
    const { checks } = discoveryTechnicalRiskEvidence(row);
    const liquidity = checks.find(check => check.key === 'averageDollarVolume')?.value;
    const distance = checks.find(check => check.key === 'distanceFromMa50Percent')?.value;
    const stage = row.earlyTrendStage;
    const limits = early && (stage === 'emerging' || stage === 'confirmed') ? earlyTrendLimits[stage] : null;
    const stageGap = limits && distance != null ? limits.maximumDistance - row.distanceFromMa50Percent : null;
    const minimumVolume = compactDollars.format(liquidityThreshold);
    const movement = rankMovement(row);
    return <>
        <small>{liquidity ? <><strong title={liquidity}>{compactDollars.format(row.averageDollarVolume)}</strong> traded daily on average</>
            : 'Average daily trading value unavailable'} · {minimumVolume} minimum</small>
        <small><strong>Trading risk {row.riskScore}/100</strong> · Excluded at {highRiskThreshold} or above</small>
        {limits && stageGap !== null && stageGap >= 0 && <small>{stageGap === 0
            ? `At the ${limits.maximumDistance}% stage limit` : `${stageGap.toFixed(1)} pts below the ${limits.maximumDistance}% stage limit`}</small>}
        {early && !row.aboveMa200 && <small>Price above the 200-day average required · Not met.</small>}
        {row.qualityScore === null && <small>No quality score was available. The stock ranked on trend points alone.</small>}
        {movement && <small>{movement}</small>}
        <details className={discover.qualityDetail}>
            <summary>Ranking rules</summary>
            <small>Minimum price $5 and average daily trading value of at least {minimumVolume}.</small>
            {limits ? <>
                <small>This stage requires a three-month gain of {limits.minimumGain}% to {earlyTrendLimits.maximumGain}% and a positive six-month return.</small>
                <small>Price {stage === 'emerging' ? 'up to 6%' : 'more than 6% and up to 12%'} above the 50-day average, and above the 200-day average.</small>
                <small>Early uptrends rank first, then each stage sorts by score.</small>
            </> : <>
                <small>Positive three- and six-month returns. Price above the 50-day and 200-day averages.</small>
                <small>The top 25 eligible trend scores advance to ranking by combined score.</small>
            </>}
            <small>The scan excludes the weak financials profile.</small>
            <small><b>{stockProfiles[row.category][0]}</b> · {stockProfiles[row.category][1]}</small>
        </details>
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
            <small>Price ${row.price.toFixed(2)} (minimum $5). {liquidity ? <>Average daily trading value <span title={liquidity}>{liquidity}</span></> : 'Trading value data incomplete'} (minimum $20 million).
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

const previewRiskLabels = {
    averageDollarVolume: 'Average daily trading value',
    maxDailyMovePercent: 'Largest daily move',
    volumeSpikeRatio: 'Peak volume',
    distanceFromMa50Percent: 'Distance above the 50-day average',
    annualizedVolatilityPercent: 'Annualized volatility',
};
const evidenceList = new Intl.ListFormat('en');

export function previewExceptions(row: QualityDiscoveryResult, earningsPending: boolean, earningsUnavailable: boolean) {
    const { checks, coverageRecorded } = discoveryTechnicalRiskEvidence(row);
    const { metrics } = discoveryValuationEvidence(row.valuation);
    const warnings = checks.flatMap(({ key, value, rule, status }) => status === 'flagged'
        ? [`${previewRiskLabels[key]} was ${value}${key === 'volumeSpikeRatio' ? ' average' : ''}. Values ${rule.toLowerCase()} trigger a warning.`] : []);
    const missingChecks = checks.filter(check => check.status === 'missing');
    const gaps = missingChecks.length === checks.length ? ['All five trading checks unavailable.']
        : missingChecks.map(({ key }) => `${previewRiskLabels[key]} unavailable.`);
    if (!coverageRecorded) gaps.push('Trading check counts are estimates.');
    if (!hasDiscoveryTrend(row.momentum3MonthPercent, row.momentum3MonthAvailable)) gaps.push('Three-month price history unavailable.');
    if (!hasDiscoveryTrend(row.momentum6MonthPercent, row.momentum6MonthAvailable)) gaps.push('Six-month price history unavailable.');

    const missingRatios = metrics.flatMap(({ label, status }) => status === 'missing' ? [label] : []);
    if (missingRatios.length) gaps.push(`${evidenceList.format(missingRatios)} unavailable.`);
    for (const { label, value, rule, status } of metrics) {
        if (status === 'conflicting' || status === 'not-matched') warnings.push(`${label} was ${value}, outside the screen threshold (${rule}).`);
    }
    if (row.valuation.gap || row.valuation.guardrail === 'unavailable') gaps.push(valuationGapText(row.valuation));

    const coverage = row.qualityCoverage;
    if (!coverage) gaps.push('Financial input coverage unknown.');
    else if (coverage.availableCount < discoveryQualityKeys.length) {
        const missing = discoveryQualityKeys.length - coverage.availableCount;
        gaps.push(`${missing} of ${discoveryQualityKeys.length} financial inputs missing.`);
    }
    if (coverage?.balanceComparisonGap && coverage.balanceComparisonGap !== 'missing') {
        gaps.push(`${balanceComparisonWarning(coverage)}.`);
    }
    if (!earningsPending && !row.nextEarnings && earningsUnavailable) gaps.push('Earnings coverage incomplete.');
    return { warnings, gaps };
}

export function TechnicalRiskEvidence({ row, preview }: { row: QualityDiscoveryResult; preview?: boolean }) {
    const evidence = discoveryTechnicalRiskEvidence(row);
    const { checks, coverageRecorded } = evidence;
    return <div>
        <strong>{tradingRiskSummary(evidence)}</strong>
        {!preview && <small>Trading risk score {row.riskScore}/100. Zero warnings does not mean a stock is safe.</small>}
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
