import { parseMarketReportDate } from './market-observation-date';
import type { MarketReplayIndex } from './types/market-replay';

export const MARKET_DIVERGENCE_THRESHOLD = 20;
export const US_MOMENTUM_ARCHIVE = '/api/signals/replay?market=US&mode=standard&enableSocial=false';

type CnnReading = { readonly date: string; readonly score: number };
const validScore = (score: number) => Number.isFinite(score) && score >= 0 && score <= 100;

/** The archive and CNN adapter both supply UTC calendar dates. */
export function compareMarketDivergence(index: MarketReplayIndex, cnnHistory: readonly CnnReading[]) {
    if (index.market !== 'US' || index.mode !== 'standard' || index.enableSocial) return [];

    const cnnScores = new Map<string, number>();
    for (const reading of cnnHistory) {
        if (parseMarketReportDate(reading.date) && validScore(reading.score)) cnnScores.set(reading.date, reading.score);
    }

    return index.summaries.flatMap(({ date, score, origin, hasFullEvidence }) => {
        const cnn = cnnScores.get(date);
        if (origin !== 'observed' || !hasFullEvidence || !validScore(score) || cnn === undefined) return [];
        // Stored Signal scores are integers. The CNN adapter returns scores to one decimal place.
        const gap = (Math.round(score * 10) - Math.round(cnn * 10)) / 10;
        return [{ date, signal: score, cnn, gap, notable: Math.abs(gap) >= MARKET_DIVERGENCE_THRESHOLD }];
    }).sort((a, b) => b.date.localeCompare(a.date));
}
