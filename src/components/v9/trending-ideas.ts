import { parseMarketReportDate } from '../../lib/market-observation-date';
import { classifyEarlyTrend } from '../../lib/research/discovery-opportunity';
import { recordedTradingChecks, validSessionDates } from '../../lib/research/discovery-sessions';
import { discoveryQualityKeys, type DiscoveryResponse, type QualityDiscoveryResult } from '../../lib/types/research-discovery';
import { instant } from './discover-research-origin';

import { ideaQuestions } from '../../lib/research/discovery-questions';
export { ideaQuestions };

type Ranked = QualityDiscoveryResult & { rank: number };
type Idea = { id: keyof typeof ideaQuestions; symbol: string; rank: number; reason: string; concern: string };
const day = 86_400_000;
const easternDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

// Match the scan cache notice, including its treatment of unknown and future timestamps.
export function ideaTimeLeft(generatedAt: string, now: number) {
    const age = now - instant(generatedAt);
    return age >= 0 && age < 3_600_000 ? 3_600_000 - age : 0;
}

function strongFinancials(row: Ranked, generatedAt: string) {
    const coverage = row.qualityCoverage;
    if (!coverage || coverage.balanceComparisonGap || coverage.availableCount !== discoveryQualityKeys.length
        || row.qualityScore === null || !(row.qualityScore >= 75 && row.qualityScore <= 100)) return false;
    const scanDay = Date.parse(generatedAt.slice(0, 10));
    return discoveryQualityKeys.every(key => {
        const check = coverage.checks.find(item => item.key === key);
        const period = parseMarketReportDate(check?.reportingPeriods.at(-1), generatedAt);
        if (!period || scanDay - Date.parse(period) > 550 * day || !Number.isFinite(check?.value)) return false;
        return key !== 'freeCashFlow' && key !== 'operatingMarginPercent' || (check?.value ?? 0) > 0;
    });
}

export function trendingIdeas(data: DiscoveryResponse, matched: readonly Ranked[], leaderCount: number, now: number): Idea[] {
    const { generatedAt, dailyChanges, scanCoverage } = data;
    if (!ideaTimeLeft(generatedAt, now) || !dailyChanges || !validSessionDates(dailyChanges, generatedAt)) return [];
    const emerging: Idea[] = [], quality: Idea[] = [], improving: Idea[] = [];
    for (const row of matched) {
        const { symbol, rank, priceObservedAt, rankChange1Week, scoreChange1Week } = row;
        const observed = instant(priceObservedAt);
        if (!/^[A-Z0-9.-]{1,15}$/.test(symbol) || !(row.price > 0) || row.risk === 'high' || !recordedTradingChecks(row)
            || !(observed <= instant(generatedAt)) || easternDate.format(observed) !== dailyChanges.date) continue;

        if (row.earlyTrendStage === 'emerging' && classifyEarlyTrend(row) === 'emerging' && row.distanceFromMa50Percent >= 0) {
            emerging.push({ id: 'emerging', symbol, rank,
                reason: '+' + row.momentum3MonthPercent.toFixed(1) + '% in three months, above the 200-day average.',
                concern: 'Just ' + row.distanceFromMa50Percent.toFixed(1) + '% above the 50-day average.' });
        }
        if (!scanCoverage?.checkedSymbols.includes(symbol) || scanCoverage.partialSymbols?.includes(symbol)) continue;
        if (strongFinancials(row, generatedAt)) {
            quality.push({ id: 'quality', symbol, rank,
                reason: 'Quality ' + row.qualityScore + '/100 with positive free cash flow.',
                concern: row.valuation.guardrail === 'expensive' || row.valuation.guardrail === 'extreme'
                    ? 'Valuation looks ' + row.valuation.guardrail + '.' : 'Annual figures can miss recent changes.' });
        }
        if (rank > leaderCount && rankChange1Week !== null && Number.isSafeInteger(rankChange1Week)
            && rankChange1Week > 0 && rank + rankChange1Week <= 20
            && scoreChange1Week !== null && Number.isSafeInteger(scoreChange1Week) && scoreChange1Week > 0
            && scoreChange1Week <= row.discoveryScore) {
            improving.push({ id: 'improving', symbol, rank,
                reason: 'Up from #' + (rank + rankChange1Week) + ' about a week ago, score +' + scoreChange1Week + '.',
                concern: 'Price gains alone can lift the score.' });
        }
    }

    // Try alternatives before dropping a slot when the same stock qualifies twice.
    // Each list follows the original ranks, so the first complete match wins.
    let best: Idea[] = [];
    for (const trend of [...emerging, null]) {
        for (const financial of [...quality, null]) {
            if (trend && trend.symbol === financial?.symbol) continue;
            const contender = improving.find(item => item.symbol !== trend?.symbol && item.symbol !== financial?.symbol);
            const picks = [trend, financial, contender].filter((item): item is Idea => !!item);
            if (picks.length === 3) return picks;
            if (picks.length > best.length) best = picks;
        }
    }
    return best;
}
