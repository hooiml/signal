import { parseMarketReportDate } from '../../lib/market-observation-date';
import { classifyEarlyTrend } from '../../lib/research/discovery-opportunity';
import { recordedTradingChecks, validSessionDates } from '../../lib/research/discovery-sessions';
import { discoveryQualityKeys, type DiscoveryResponse, type QualityDiscoveryResult } from '../../lib/types/research-discovery';
import { instant } from './discover-research-origin';

import { ideaQuestions } from '../../lib/research/discovery-questions';
export { ideaQuestions };

type Ranked = QualityDiscoveryResult & { rank: number };
export type Idea = { id: keyof typeof ideaQuestions; symbol: string; rank: number; reason: string; concern: string };
const day = 86_400_000;
const easternDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

// Match the scan cache notice, including its treatment of unknown and future timestamps.
export function ideaTimeLeft(generatedAt: string, now: number) {
    const age = now - instant(generatedAt);
    return age >= 0 && age < 3_600_000 ? 3_600_000 - age : 0;
}

// A missing input and a measured value below the threshold explain different gaps.
function strongFinancials(row: Ranked, generatedAt: string): boolean | null {
    const coverage = row.qualityCoverage;
    if (!coverage || coverage.balanceComparisonGap || coverage.availableCount !== discoveryQualityKeys.length
        || row.qualityScore === null || !Number.isFinite(row.qualityScore)) return null;
    let passes = row.qualityScore >= 75 && row.qualityScore <= 100;
    const scanDay = Date.parse(generatedAt.slice(0, 10));
    for (const key of discoveryQualityKeys) {
        const check = coverage.checks.find(item => item.key === key);
        const period = parseMarketReportDate(check?.reportingPeriods.at(-1), generatedAt);
        if (!period || scanDay - Date.parse(period) > 550 * day || !Number.isFinite(check?.value)) return null;
        if ((key === 'freeCashFlow' || key === 'operatingMarginPercent') && (check?.value ?? 0) <= 0) passes = false;
    }
    return passes;
}

export function trendingIdeas(data: DiscoveryResponse, matched: readonly Ranked[], leaderCount: number, now: number): Idea[] {
    return trendingIdeaSummary(data, matched, leaderCount, now).ideas;
}

export function trendingIdeaSummary(data: DiscoveryResponse, matched: readonly Ranked[], leaderCount: number, now: number,
    unknownFilters: ReadonlySet<string> = new Set()) {
    const { generatedAt, dailyChanges, scanCoverage } = data;
    const generated = instant(generatedAt);
    const age = now - generated;
    const ageMinutes = Number.isFinite(age) && age >= 0 ? Math.floor(age / 60_000) : null;
    // Same two ranked groups as V10Rankings. Coverage can include many unranked stocks.
    const returned = new Set([...data.candidates.slice(0, leaderCount), ...data.contenders.slice(0, 10)].map(row => row.symbol));
    const ranked = matched.filter(row => returned.has(row.symbol));
    const included = new Set(ranked.map(row => row.symbol));
    const filterGaps = [...returned].filter(symbol => !included.has(symbol) && unknownFilters.has(symbol)).length;
    const counts = { returned: returned.size, filtered: returned.size - included.size - filterGaps,
        incomplete: 0, highRisk: 0, missed: 0, overlap: 0, alternatives: 0 };
    const remaining = ideaTimeLeft(generatedAt, now);
    const additional = new Map<string, Idea[]>();
    const summary = { ageMinutes, remaining, counts, filterGaps, ideas: [] as Idea[], additional };
    if (ageMinutes === null) return { ...summary, status: 'unknown' as const };
    if (!remaining) return { ...summary, status: 'expired' as const };
    if (!dailyChanges || !validSessionDates(dailyChanges, generatedAt)) return { ...summary, status: 'session' as const };
    counts.incomplete = filterGaps;
    const emerging: Idea[] = [], quality: Idea[] = [], improving: Idea[] = [];
    const incomplete = new Set<string>(), highRisk = new Set<string>();
    for (const row of ranked) {
        const { symbol, rank, priceObservedAt, rankChange1Week, scoreChange1Week } = row;
        const observed = instant(priceObservedAt);
        if (row.risk === 'high') {
            highRisk.add(symbol);
            continue;
        }
        if (!/^[A-Z0-9.-]{1,15}$/.test(symbol) || !(row.price > 0) || !recordedTradingChecks(row)
            || !(observed <= generated) || easternDate.format(observed) !== dailyChanges.date) {
            incomplete.add(symbol);
            continue;
        }

        if (row.earlyTrendStage === 'emerging' && classifyEarlyTrend(row) === 'emerging' && row.distanceFromMa50Percent >= 0) {
            emerging.push({ id: 'emerging', symbol, rank,
                reason: '+' + row.momentum3MonthPercent.toFixed(1) + '% in three months, above the 200-day average.',
                concern: 'Just ' + row.distanceFromMa50Percent.toFixed(1) + '% above the 50-day average.' });
        }
        if (!scanCoverage?.checkedSymbols.includes(symbol) || scanCoverage.partialSymbols?.includes(symbol)) {
            incomplete.add(symbol);
            continue;
        }
        const financials = strongFinancials(row, generatedAt);
        if (financials === null || row.momentum3MonthAvailable === false || row.momentum6MonthAvailable === false
            || (rank > leaderCount && (rankChange1Week === null || scoreChange1Week === null))) incomplete.add(symbol);
        if (financials) {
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

    const ideas = distinctIdeas(emerging, quality, improving);
    const questions = [emerging, quality, improving];
    // Keep the existing picks. Take at most one match per other question for each displayed stock.
    for (const pick of ideas) {
        const others = questions.map(list => list.find(item => item.symbol === pick.symbol && item.id !== pick.id))
            .filter((item): item is Idea => !!item);
        if (others.length) additional.set(pick.symbol, others);
    }
    const slots = questions.map(list => new Set(list.map(item => item.symbol)));
    const eligible = new Set(questions.flat().map(item => item.symbol));
    for (const symbol of included) {
        if (eligible.has(symbol)) {
            if (slots.filter(slot => slot.has(symbol)).length > 1) counts.overlap++;
        } else if (highRisk.has(symbol)) counts.highRisk++;
        else if (incomplete.has(symbol)) counts.incomplete++;
        else counts.missed++;
    }
    counts.alternatives = eligible.size - ideas.length;
    return { ...summary, ideas, status: 'ready' as const };
}

function distinctIdeas(emerging: Idea[], quality: Idea[], improving: Idea[]) {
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
