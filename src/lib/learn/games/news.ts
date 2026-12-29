import { marketReadingLabel } from '@/lib/market-display';
import { tierForMarketScore } from '@/lib/market-sensitivity';
import cases from './news-cases.json';
import challenges from './news-challenges.json';

export const newsCases = cases;
export const newsChallenges = challenges;
export type NewsCase = typeof cases[number];
export type NewsFormat = typeof challenges[number];

export function scoreBand(score: number) {
    return marketReadingLabel(tierForMarketScore(score, 'standard'));
}

export function simulateScore({ input, weight }: NewsCase, average: number) {
    return Math.round(input * weight + (1 - weight) * average);
}

export function sessionDate(item: NewsCase) {
    return new Date(item.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
