import { discoveryFixture } from '../harness/discover-rankings-fixture.mjs';
import { isolatedSnapshot } from '../harness/research-improvements-regression.mjs';

const { scoreDiscoveryQuality } = isolatedSnapshot().load('src/lib/research/discovery-quality.ts');
const figures = {
    reportingPeriod: '2026-06-30', revenueGrowthPercent: 12, grossMarginPercent: 0, operatingMarginPercent: 10,
    freeCashFlow: 150, debt: 80, cash: 100, shareChangePercent: 0,
    metricProvenance: {
        cash: { reportingPeriods: ['2026-09-30'], currency: 'USD' },
        debt: { reportingPeriods: ['2026-06-30'], currency: 'USD' },
        shareChange: { reportingPeriods: ['2025-06-30', '2026-06-30'] },
    },
};

export function financialChecksFixture() {
    const fixture = structuredClone(discoveryFixture);
    const { candidates, contenders, emergingCandidates } = fixture.data;
    const [apple, lily, nvidia] = candidates;
    apple.qualityCoverage = scoreDiscoveryQuality(figures, apple.trendScore, 'date').coverage;
    lily.qualityCoverage = scoreDiscoveryQuality({ ...figures, cash: null, operatingMarginPercent: null }, lily.trendScore).coverage;
    lily.ownership = null;
    nvidia.qualityCoverage = scoreDiscoveryQuality({ ...figures, metricProvenance: undefined }, nvidia.trendScore).coverage;
    nvidia.ownership = null;
    // CAT is a legacy row without a coverage record.
    contenders[0].qualityCoverage = scoreDiscoveryQuality(null, contenders[0].trendScore).coverage;
    emergingCandidates[0].qualityCoverage = lily.qualityCoverage;
    emergingCandidates[1].qualityCoverage = nvidia.qualityCoverage;
    return fixture;
}
