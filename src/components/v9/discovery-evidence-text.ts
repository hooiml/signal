import { DISCOVERY_EARNINGS_UNAVAILABLE_WARNING, type DiscoveryCatalyst, type DiscoveryResponse, type InstitutionalOwnershipEvidence, type QualityDiscoveryResult } from '../../lib/types/research-discovery';
import { discoveryValuationEvidence } from '../../lib/research/discovery-opportunity';
import { discoveryTechnicalRiskEvidence } from '../../lib/research/discovery-score';

export const stockProfiles = {
    'quality compounder': ['Strong trend and financials', 'Quality scored at least 75 and trend at least 70 out of 100.'],
    'cyclical acceleration': ['Fast revenue growth', 'Revenue grew at least 15% and quality scored at least 50 out of 100.'],
    turnaround: ['Growth with weak margins', 'Revenue grew and free cash flow was positive, but operating margin was zero or negative.'],
    'momentum only': ['Price-led trend', 'The scan scored the financial data but found no other matching business profile.'],
    unconfirmed: ['Financial data insufficient', 'The scan could not score business quality from SEC filings. Only trend contributed points.'],
    'fundamentally unsupported': ['Weak financials', 'Even full points for missing inputs would leave quality below 25, with declining revenue or negative free cash flow.'],
} satisfies Record<QualityDiscoveryResult['category'], readonly [string, string]>;

export function tradingRiskSummary({ checks, coverageRecorded }: ReturnType<typeof discoveryTechnicalRiskEvidence>) {
    const warnings = checks.filter(check => check.status === 'flagged').length;
    const missing = checks.filter(check => check.status === 'missing').length;
    const counts = `${warnings} warning${warnings === 1 ? '' : 's'} · ${checks.length - missing}/${checks.length} completed · ${missing} missing`;
    return coverageRecorded ? counts : `${counts} (estimated)`;
}

export function rankMovement(row: QualityDiscoveryResult) {
    const rank = row.rankChange1Week;
    const score = row.scoreChange1Week;
    if (rank == null) return row.isNewToRankedList ? 'Checked but unranked in the previous scan.' : null;
    const direction = rank === 0 ? 'Rank unchanged' : `Moved ${rank > 0 ? 'up' : 'down'} ${Math.abs(rank)} place${Math.abs(rank) === 1 ? '' : 's'}`;
    const change = score == null ? 'Score change unavailable' : score === 0 ? 'Score unchanged' : `Score ${score > 0 ? '+' : ''}${score} points`;
    return `${direction} from about a week ago. ${change}.${rank ? ' Rank also depends on other stocks in the scan.' : ''}`;
}

export function valuationScreenText(valuation: QualityDiscoveryResult['valuation']) {
    const { summary, matchedRules } = discoveryValuationEvidence(valuation);
    return [summary, ...matchedRules].join(' · ');
}

export const signedPercent = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}%`;

// Older scans used zero for both a flat trend and an unavailable baseline.
export const hasDiscoveryTrend = (value: number, available: boolean | undefined) => available ?? value !== 0;
export const discoveryTrendText = (value: number, available: boolean | undefined) =>
    hasDiscoveryTrend(value, available) ? signedPercent(value) : 'Unavailable';

export const earningsTimingText = (timing: DiscoveryCatalyst['timing']) =>
    timing === 'pre-market' ? 'before open' : timing === 'after-hours' ? 'after close' : 'time not supplied';

export const discoveryEarningsUnavailable = (scan: DiscoveryResponse | null) =>
    scan?.warnings.includes(DISCOVERY_EARNINGS_UNAVAILABLE_WARNING) ?? false;

// Quarterly holder filings describe reported positions.
export function holderFilingsText(ownership: InstitutionalOwnershipEvidence | null, pending: boolean) {
    if (pending) return 'Holder filings loading…';
    if (!ownership) return 'Holder filings unavailable';
    const activity = ownership.activity === 'increases-led' ? 'increases led' : ownership.activity === 'decreases-led' ? 'decreases led' : 'mixed';
    const percent = ownership.institutionalOwnershipPercent;
    return `Holder filings: ${activity}${percent === null ? '' : ` · ${percent.toFixed(0)}% institutional`}`;
}
