import type { DiscoveryCategory, DiscoveryRisk } from '../types/research-discovery';

type RankableCandidate = {
    readonly discoveryScore: number;
    readonly category: DiscoveryCategory;
};

type ContenderContext = {
    readonly category: DiscoveryCategory;
    readonly risk: DiscoveryRisk;
};

export const rankDiscoveryTiers = <T extends RankableCandidate>(candidates: readonly T[]) => {
    const eligible = candidates
        .filter((candidate) => candidate.category !== 'fundamentally unsupported')
        .sort((left, right) => right.discoveryScore - left.discoveryScore);
    return {
        leaders: eligible.slice(0, 10),
        contenders: eligible.slice(10, 20),
    };
};

export function describeRankCutoff(list: 'trend' | 'combined', score: number, cutoff: number, size: number) {
    const tieOrder = list === 'trend' ? 'universe order' : 'trend order';
    const gap = cutoff - score;
    const comparison = gap === 0 ? `tied at ${cutoff}. Ties keep ${tieOrder}`
        : `was ${score}, ${gap} ${gap === 1 ? 'point' : 'points'} below the cutoff of ${cutoff}`;
    const limit = list === 'trend' ? `top ${size} by trend` : `top ${size} in Trending`;
    return `Passed the trend checks but finished outside the ${limit}. The ${list} score ${comparison}.`;
}

export const describeContender = (candidate: ContenderContext): string => {
    if (candidate.category === 'unconfirmed') return 'SEC quality not confirmed';
    if (candidate.risk === 'moderate') return 'Moderate risk deduction';
    return 'Lower combined score than current leaders';
};
