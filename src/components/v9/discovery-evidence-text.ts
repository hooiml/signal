import { discoveryQualityKeys, discoveryValuationGaps, type DiscoveryQualityCoverage, type DiscoveryQualityKey, type DiscoveryResponse, type InstitutionalOwnershipEvidence, type QualityDiscoveryResult } from '../../lib/types/research-discovery';
import { isResearchCalendarDate } from '../../lib/research/calendar-input';
import { earningsTimingLabel } from '../../lib/research/earnings-ticket';
import { isEarningsWarning } from '../../lib/research/discovery-earnings';
import { discoveryValuationEvidence } from '../../lib/research/discovery-opportunity';
import { discoveryTechnicalRiskEvidence } from '../../lib/research/discovery-score';
import { hasDiscoveryTrend, stageLabels } from '../../lib/research/discovery-screen';
export { hasDiscoveryTrend };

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
    const count = `${checks.length - missing} of ${checks.length}`;
    const estimate = coverageRecorded ? '' : ' (estimated)';
    if (missing === checks.length) return `${count} checks available${estimate}`;
    const result = warnings ? `${warnings} warning${warnings === 1 ? '' : 's'}` : missing ? 'No warnings found' : 'No warnings';
    return `${count} checked${estimate} · ${result}`;
}

export function rankMovement(row: QualityDiscoveryResult) {
    const rank = row.rankChange1Week;
    const score = row.scoreChange1Week;
    if (rank == null) return row.isNewToRankedList ? 'Checked but unranked in the previous scan.' : null;
    const direction = rank === 0 ? 'Rank unchanged' : `Moved ${rank > 0 ? 'up' : 'down'} ${Math.abs(rank)} place${Math.abs(rank) === 1 ? '' : 's'}`;
    const change = score == null ? 'Score change unavailable' : score === 0 ? 'Score unchanged' : `Score ${score > 0 ? '+' : ''}${score} points`;
    return `${direction} from about a week ago. ${change}.${rank ? ' Rank also depends on other stocks in the scan.' : ''}`;
}

export function valuationGapText(valuation: QualityDiscoveryResult['valuation']) {
    return valuation.gap ? discoveryValuationGaps[valuation.gap] : 'No usable ratios were supplied. The scan gave no reason.';
}

export function valuationScreenText(valuation: QualityDiscoveryResult['valuation']) {
    if (valuation.guardrail === 'unavailable') return `Valuation unavailable. ${valuationGapText(valuation)}`;
    const { summary, matchedRules } = discoveryValuationEvidence(valuation);
    return [summary, ...matchedRules].join(' · ');
}

export const unknownFinancialCoverage = 'Financial input coverage unknown';

export const qualityInputLabels: Record<DiscoveryQualityKey, string> = {
    revenueGrowthPercent: 'Revenue growth',
    grossMarginPercent: 'Gross margin',
    operatingMarginPercent: 'Operating margin',
    freeCashFlow: 'Free cash flow',
    debt: 'Debt',
    cash: 'Cash',
    shareChangePercent: 'Share count change',
};

export function balanceComparisonWarning(coverage: DiscoveryQualityCoverage, exactDates = false) {
    const cash = coverage.checks.find(check => check.key === 'cash');
    const debt = coverage.checks.find(check => check.key === 'debt');
    switch (coverage.balanceComparisonGap) {
        case 'date': {
            const a = cash?.reportingPeriods[0];
            const b = debt?.reportingPeriods[0];
            if (!a || !b || a === b || !isResearchCalendarDate(a) || !isResearchCalendarDate(b)
                || cash.reportingPeriods.length !== 1 || debt.reportingPeriods.length !== 1) {
                return 'Cash and debt reporting dates do not align';
            }
            const format = new Intl.DateTimeFormat('en-GB', {
                timeZone: 'UTC', month: 'short', year: 'numeric', ...((exactDates || a.slice(0, 7) === b.slice(0, 7)) && { day: 'numeric' }),
            });
            return `Cash ${format.format(new Date(a))} vs debt ${format.format(new Date(b))} · comparison excluded`;
        }
        case 'currency':
            return cash?.currency && debt?.currency && cash.currency !== debt.currency
                ? `Cash ${cash.currency} vs debt ${debt.currency} · comparison excluded`
                : 'Cash and debt use different currencies';
        case 'basis': return 'Cash and debt use incompatible filing or accounting bases';
        case 'missing': return 'Cash or debt was not reported';
    }
}

// Five individual inputs and one paired cash-to-debt check contribute to quality.
export function usableQualityChecks(coverage: DiscoveryQualityCoverage, format: 'compact' | 'long' = 'compact') {
    const balances = coverage.checks.filter(check => (check.key === 'cash' || check.key === 'debt') && check.value !== null).length;
    const usable = coverage.availableCount - balances + (balances === 2 && !coverage.balanceComparisonGap ? 1 : 0);
    return `${usable}${format === 'compact' ? '/' : ' of '}${discoveryQualityKeys.length - 1} checks usable`;
}

export function rankedFinancialGap(coverage: QualityDiscoveryResult['qualityCoverage']) {
    if (!coverage) return { label: 'Inputs unknown', reasons: ['This scan did not record which financial inputs were available.'] };
    if (coverage.availableCount === discoveryQualityKeys.length && !coverage.balanceComparisonGap) return null;

    const reasons = [`${financialInputsCount(coverage)}. Cash and debt form one check.`];
    const warning = balanceComparisonWarning(coverage, true);
    if (warning) reasons.push(warning);
    const missing = coverage.checks.filter(check => check.value === null);
    const commonReason = missing[0]?.missingReason;
    if (!coverage.availableCount && commonReason && missing.every(check => !check.reportingPeriods.length && check.missingReason === commonReason)) {
        reasons.push(commonReason);
    } else {
        for (const check of missing) {
            const dates = check.reportingPeriods.filter(isResearchCalendarDate);
            const periods = dates.length ? ` · SEC periods checked ${dates.join(' and ')}` : '';
            reasons.push(`${qualityInputLabels[check.key]} · ${check.missingReason}${periods}`);
        }
    }
    return { label: usableQualityChecks(coverage, 'long'), reasons };
}

export function financialInputsCount(coverage: QualityDiscoveryResult['qualityCoverage']) {
    if (!coverage) return unknownFinancialCoverage;
    return `Financial inputs ${coverage.availableCount}/${discoveryQualityKeys.length} reported`;
}

export function financialInputsText(coverage: QualityDiscoveryResult['qualityCoverage']) {
    const count = financialInputsCount(coverage);
    return coverage?.balanceComparisonGap ? `${count} · ${balanceComparisonWarning(coverage)}` : count;
}

export function rankedFinancialCoverage(rows: readonly QualityDiscoveryResult[]) {
    if (!rows.length) return null;
    const unknown = rows.filter(row => !row.qualityCoverage).length;
    if (unknown === rows.length) return 'Financial coverage unknown';
    const full = rows.filter(({ qualityCoverage: coverage }) =>
        coverage?.availableCount === discoveryQualityKeys.length && !coverage.balanceComparisonGap).length;
    return `Complete financial inputs · ${full}/${rows.length} ${rows.length === 1 ? 'stock' : 'stocks'}${unknown ? ` · ${unknown} unknown` : ''}`;
}

// Group only identical limitations, never measured values or trading warnings.
export function sharedScanGaps(rows: readonly QualityDiscoveryResult[], early: boolean, pending: boolean, earningsUnavailable: boolean, earningsPending = false) {
    const groups = new Map<string, string[]>();
    function add(message: string, symbol: string) {
        const symbols = groups.get(message) ?? [];
        symbols.push(symbol);
        groups.set(message, symbols);
    }
    for (const row of rows) {
        if (row.valuation.guardrail === 'unavailable') add(valuationScreenText(row.valuation), row.symbol);
        if (!row.qualityCoverage) add(unknownFinancialCoverage, row.symbol);
        if (!pending && !earningsPending && !row.nextEarnings && !row.catalyst) add(nextCatalystText(row, false, earningsUnavailable), row.symbol);
        if (!early && !pending && !row.ownership) add(holderFilingsText(null, false), row.symbol);
    }
    return new Map([...groups].filter(([, symbols]) => symbols.length > 1));
}

export const signedPercent = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}%`;

export function candidateSummary(row: QualityDiscoveryResult) {
    const short = hasDiscoveryTrend(row.momentum3MonthPercent, row.momentum3MonthAvailable);
    const long = hasDiscoveryTrend(row.momentum6MonthPercent, row.momentum6MonthAvailable);
    const trend = short ? `${signedPercent(row.momentum3MonthPercent)} over three months`
        : long ? `${signedPercent(row.momentum6MonthPercent)} over six months` : `trend score ${row.trendScore}/100`;
    const quality = row.qualityScore === null ? 'business quality unavailable' : `business quality ${row.qualityScore}/100`;
    const stage = short && long && !row.riskMissingChecks?.includes('distanceFromMa50Percent') && row.earlyTrendStage !== 'not ready'
        ? ` · ${stageLabels[row.earlyTrendStage]}` : '';
    const inputs = row.qualityCoverage;
    const growth = inputs?.checks.find(check => check.key === 'revenueGrowthPercent')?.value;
    const financial = growth != null && row.qualityScore !== null ? `revenue growth ${signedPercent(growth)}` : quality;
    const standout = `${row.symbol} · ${trend}${stage} · ${financial}.`;
    const { checks, coverageRecorded } = discoveryTechnicalRiskEvidence(row);
    const warning = checks.find(check => check.status === 'flagged');
    const missing = checks.find(check => check.status === 'missing');
    const valuation = discoveryValuationEvidence(row.valuation);
    const conflict = valuation.metrics.find(metric => metric.status === 'conflicting');
    function investigate() {
        if (warning) return `${warning.label} was ${warning.value}. Check whether this warning persists across sessions.`;
        if (row.qualityScore === null) return 'Check revenue, margins and cash flow in the latest filing. The scan could not score business quality.';
        if (missing) return `Verify the missing trading check — ${missing.label.toLowerCase()}.`;
        if (!short || !long) return `Verify the missing ${!short ? 'three' : 'six'}-month price history before comparing trends.`;
        if (inputs && inputs.availableCount < inputs.checks.length) return `Only ${inputs.availableCount} of ${inputs.checks.length} financial inputs were available. Review the gaps below.`;
        if (inputs?.balanceComparisonGap) return `${balanceComparisonWarning(inputs)}. Check the underlying filings.`;
        if (conflict) return `${conflict.label} was ${conflict.value}, outside the valuation thresholds. Compare it with sector peers.`;
        if (valuation.coverage !== 'complete') return 'Check the missing valuation ratios against the latest filing and share count.';
        const estimate = row.nextEarnings ?? row.catalyst;
        if (estimate) return `Confirm the tentative ${estimate.date} earnings date with the company.`;
        if (!coverageRecorded || !inputs) return 'Check the underlying data. This scan did not record all coverage details.';
        return `Compare the reported P/E of ${valuation.metrics[0].value} with peers and recent earnings growth.`;
    }
    return { standout, investigate: investigate() };
}
export const discoveryTrendText = (value: number, available: boolean | undefined) =>
    hasDiscoveryTrend(value, available) ? signedPercent(value) : 'Unavailable';

export const earningsTimingText = earningsTimingLabel;
export const earningsDateStatus = 'Estimated (unconfirmed)';

export const discoveryEarningsUnavailable = (scan: DiscoveryResponse | null) =>
    scan?.warnings.some(isEarningsWarning) ?? false;

const earningsDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

export function earningsDisplay(event: NonNullable<QualityDiscoveryResult['nextEarnings']>) {
    const date = isResearchCalendarDate(event.date) ? earningsDate.format(new Date(event.date)) : 'Date unavailable';
    const timing = earningsTimingText(event.timing);
    return {
        when: `${date} · ${timing.charAt(0).toUpperCase()}${timing.slice(1)}`,
        source: `Unconfirmed estimate · ${event.source.replace(/ earnings calendar$/i, '')}`,
    };
}

export function nextCatalystText(row: QualityDiscoveryResult, pending: boolean, unavailable: boolean, retainedAt?: ReadonlyMap<string, string>) {
    const estimate = row.nextEarnings ?? row.catalyst;
    if (estimate) {
        const { when, source } = earningsDisplay(estimate);
        return `Earnings · ${when}\n${source}${retainedAt?.has(row.symbol) ? ' · May be stale' : ''}`;
    }
    if (pending) return 'Earnings loading…';
    return unavailable ? 'Earnings coverage incomplete' : 'No earnings date supplied within 90 days';
}

// Quarterly holder filings describe reported positions.
export function holderFilingsText(ownership: InstitutionalOwnershipEvidence | null, pending: boolean) {
    if (pending) return 'Holder filings loading…';
    if (!ownership) return 'Holder filings unavailable';
    const activity = ownership.activity === 'increases-led' ? 'increases led' : ownership.activity === 'decreases-led' ? 'decreases led' : 'mixed';
    const percent = ownership.institutionalOwnershipPercent;
    return `Holder filings: ${activity}${percent === null ? '' : ` · ${percent.toFixed(0)}% institutional`}`;
}
