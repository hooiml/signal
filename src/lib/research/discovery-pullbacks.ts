import { parseMarketReportDate } from '../market-observation-date';
import { discoveryQualityKeys, type DiscoveryResponse, type QualityDiscoveryResult } from '../types/research-discovery';
import { discoveryUtcDay, validDiscoveryQuoteTime } from './discovery-history';
import { isAnnualShareSpan } from './metric-provenance';

const eastern = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

function financials(row: QualityDiscoveryResult, date: string) {
    const coverage = row.qualityCoverage;
    if (!coverage || coverage.availableCount !== discoveryQualityKeys.length || coverage.balanceComparisonGap
        || row.qualityScore === null || !Number.isInteger(row.qualityScore) || row.qualityScore < 0 || row.qualityScore > 100) return null;
    const checks = new Map(coverage.checks.map(check => [check.key, check]));
    const revenue = checks.get('revenueGrowthPercent');
    const cash = checks.get('cash');
    const debt = checks.get('debt');
    if (!revenue || !cash?.currency || cash.currency !== debt?.currency || checks.get('freeCashFlow')?.currency !== 'USD') return null;
    const [prior, annual] = revenue.reportingPeriods;
    const balance = cash.reportingPeriods[0];
    if (!parseMarketReportDate(prior) || !parseMarketReportDate(annual, date) || !isAnnualShareSpan(prior, annual)
        || !parseMarketReportDate(balance, date)) return null;
    for (const key of discoveryQualityKeys) {
        const check = checks.get(key);
        const periods = key === 'shareChangePercent' || key === 'revenueGrowthPercent' ? [prior, annual]
            : key === 'cash' || key === 'debt' ? [balance] : [annual];
        if (!check || !Number.isFinite(check.value) || check.reportingPeriods.length !== periods.length
            || periods.some((period, index) => period !== check.reportingPeriods[index])) return null;
    }
    const margin = checks.get('operatingMarginPercent')?.value;
    const cashFlow = checks.get('freeCashFlow')?.value;
    const shareChange = checks.get('shareChangePercent')?.value;
    if (revenue.value === null || margin == null || cashFlow == null || shareChange == null) return null;
    return { quality: row.qualityScore, prior, annual, balance, growth: revenue.value, margin, cashFlow, shareChange };
}

export function alignedPullbackQuote(row: QualityDiscoveryResult, data: DiscoveryResponse) {
    const observed = row.priceObservedAt;
    const session = data.dailyChanges;
    return session?.alignedSymbols?.includes(row.symbol) && validDiscoveryQuoteTime(observed, data.generatedAt)
        && eastern.format(Date.parse(observed)) === session.date && Number.isFinite(row.price) && row.price > 0
        ? observed : null;
}

export function pullbackSplitCoverageStart(row: QualityDiscoveryResult, date: string) {
    const share = row.valuation.secShare;
    return !row.valuation.gap && share && parseMarketReportDate(share.filedDate, date)
        ? parseMarketReportDate(share.reportingDate, share.filedDate) : null;
}

// The response parser already requires a matching US universe and ranking version.
// Scan days are UTC. Count actual quote dates in New York, including each session only once.
function sampledHigh(row: QualityDiscoveryResult, data: DiscoveryResponse, date: string) {
    const observed = alignedPullbackQuote(row, data);
    const start = pullbackSplitCoverageStart(row, date);
    if (!observed || !start) return null;
    const samples = new Map<string, number>();
    for (const day of data.rankTimeline?.days ?? []) {
        if (Date.parse(day.generatedAt) >= Date.parse(observed)
            || !day.checkedCandidates.some(item => item.symbol === row.symbol)) continue;
        const point = day.candidates?.find(item => item.symbol === row.symbol)
            ?? day.earlyCandidates?.find(item => item.symbol === row.symbol);
        if (!point?.price || !Number.isFinite(point.price) || point.price <= 0
            || !validDiscoveryQuoteTime(point.priceObservedAt, day.generatedAt)) continue;
        const session = eastern.format(Date.parse(point.priceObservedAt));
        // A successful SEC share check establishes split coverage only since its reporting date.
        if (session < start || session >= date || discoveryUtcDay(date) - discoveryUtcDay(session) > 30) continue;
        samples.set(session, Math.max(samples.get(session) ?? 0, point.price));
    }
    if (samples.size < 2) return null;
    const [peakDate, peak] = [...samples].reduce((best, point) => point[1] > best[1] ? point : best);
    return { peak, peakDate, samples: samples.size, change: (row.price / peak - 1) * 100 };
}

export function qualityPullbacks(rows: readonly QualityDiscoveryResult[], data: DiscoveryResponse) {
    const date = data.dailyChanges?.date;
    let financialGaps = 0;
    let priceGaps = 0;
    const matches = rows.flatMap(row => {
        if (!date) {
            priceGaps++;
            return [];
        }
        const facts = financials(row, date);
        if (!facts || !data.scanCoverage?.checkedSymbols.includes(row.symbol)) {
            financialGaps++;
            return [];
        }
        const high = sampledHigh(row, data, date);
        if (!high || row.momentum3MonthAvailable !== true || !Number.isFinite(row.momentum3MonthPercent)) {
            priceGaps++;
            return [];
        }
        if (facts.quality < 75 || row.momentum3MonthPercent <= 0 || row.price / high.peak > 0.95) return [];
        return [{ row, ...facts, ...high }];
    });
    return { matches, financialGaps, priceGaps };
}
