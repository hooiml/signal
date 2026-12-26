import { discoveryFixture } from './discover-rankings-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

export const { load } = isolatedSnapshot();
export const history = load('src/lib/research/discovery-history.ts');
const { discoveryScoreBreakdown } = load('src/lib/research/discovery-score.ts');

export function rankFixture(edit = () => {}) {
    const fixture = structuredClone(discoveryFixture);
    const { data } = fixture;
    const [apple, lilly, nvidia, cat] = data.candidates;
    const universe = ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST', 'IBM', 'MSFT'];
    const scope = { market: 'US', universe, rankingVersion: history.DISCOVERY_RANKING_VERSION };
    const scan = { scope, coveredSymbols: universe };
    data.rankingVersion = scope.rankingVersion;
    data.scanCoverage = { universe, checkedSymbols: universe, missingSymbols: [], partialSymbols: [] };
    const scored = (row, trendScore, qualityScore) => ({ ...row, trendScore, qualityScore,
        discoveryScore: discoveryScoreBreakdown(trendScore, qualityScore).total });
    const prior = [scored(lilly, 95, 95), scored(nvidia, 94, 90), scored(apple, 96, 82), cat, ...data.contenders];
    const early = [{ ...prior[1], earlyTrendStage: 'emerging' }, { ...prior[0], earlyTrendStage: 'confirmed' }];
    const stored = structuredClone(history.encodeDiscoverySnapshot(prior, early, universe, scan, [apple]));
    delete stored[1].components;
    edit(stored, data);
    const previous = history.parseDiscoverySnapshot(new Date(Date.parse(data.generatedAt) - 3600000).toISOString(),
        JSON.parse(JSON.stringify(stored)));
    data.rankHistory = history.selectDiscoveryRankHistory(data.generatedAt, scan, [previous]);
    data.scanComparison = history.selectDiscoveryScanComparison(data.generatedAt, scan, [previous], universe);
    return fixture;
}
