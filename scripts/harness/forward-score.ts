import { getCalibrationZone, MARKET_SCORE_MODEL_VERSION } from '../../src/lib/market-calibration';
import { marketClockTime, parseMarketReportDate, SCORED_SENTIMENT_WINDOW_MS } from '../../src/lib/market-observation-date';
import { normalizeV220Aaii, normalizeV220PutCall } from '../../src/lib/market-score-v220';
import { addUtcDays, utcDate } from '../../src/lib/research/calendar-reviews';
import { calculateSentimentScore } from '../../src/lib/sentiment-calculator';
import { calculateCompositeScoreV2 } from '../../src/lib/sentiment-calculator-v2';
import { combineAvailableSentiment } from '../../src/lib/social-sentiment';
import type { IndicatorData } from '../../src/lib/types/signal-v2';
import type { SourceHealthStatus } from '../../src/lib/types/source-health';
import { fixtureOutcome, type OutcomeFixture } from './forward-outcomes';

// One synthetic terminal attempt per slot. Values are fixture inputs, never adapter or archive reads.
type Receipt = {
    reference: string;
    receivedAt: string;
    value: number;
    status: SourceHealthStatus;
};
type Report = Receipt & { reportDate: string; publishedAt?: string };
type Social = Receipt & { itemTimes: string[] };
export type ScoreFixture = {
    origin: string;
    model: string;
    evaluatedAt: string;
    committedAt: string;
    score: number;
    vix: Receipt & { observedAt: string; primary: boolean };
    put_call: Report;
    aaii: Report;
    reddit: Social;
    stocktwits: Social;
};

const providers = ['vix', 'put_call', 'aaii', 'reddit', 'stocktwits'] as const;
function sourceIssue(row: ScoreFixture, key: typeof providers[number], evaluated: number) {
    const receipt = row[key];
    if (!receipt) return 'missing input';
    if (receipt.status !== 'healthy') return receipt.status;
    const received = marketClockTime(receipt.receivedAt);
    if (!receipt.reference.trim() || !(received <= evaluated)) return 'missing or late receipt';
    if (!Number.isFinite(receipt.value)) return 'invalid value';
    if (key === 'vix') {
        const observed = marketClockTime(row.vix.observedAt);
        if (!row.vix.primary || receipt.value <= 0) return 'invalid primary quote';
        if (!(observed <= received && marketClockTime(row.committedAt) - observed <= 86_400_000)) return 'invalid VIX clock';
    } else if (key === 'put_call' || key === 'aaii') {
        const { reportDate, publishedAt } = row[key];
        if (key === 'put_call' ? receipt.value <= 0 : receipt.value < 0 || receipt.value > 100) return 'invalid report value';
        if (!parseMarketReportDate(reportDate, receipt.receivedAt)
            || (publishedAt !== undefined && !(marketClockTime(publishedAt) <= received))) return 'invalid report clock';
        // The proposed capture limits differ from the dashboard's long-weekend display allowances.
        const day = utcDate(new Date(row.committedAt));
        if (reportDate < addUtcDays(day, key === 'put_call' ? -2 : -14)) return 'stale report';
    } else {
        const { itemTimes } = row[key];
        if (Math.abs(receipt.value) > 1 || !itemTimes.length) return 'missing contribution';
        if (!itemTimes.every(time => {
            const published = marketClockTime(time);
            return published <= received && evaluated - published <= SCORED_SENTIMENT_WINDOW_MS;
        })) return 'invalid item clock';
    }
    return null;
}

function replay(row: ScoreFixture, date: string) {
    const evaluated = marketClockTime(row.evaluatedAt);
    const committed = marketClockTime(row.committedAt);
    if (row.origin !== 'fixture' || row.model !== MARKET_SCORE_MODEL_VERSION || row.model !== '2.2.0')
        return { reason: 'ineligible origin or model' } as const;
    if (!(Date.parse(date + 'T22:30:00Z') <= evaluated && evaluated <= committed && committed <= Date.parse(date + 'T23:00:00Z')))
        return { reason: 'outside window' } as const;
    const issues = providers.flatMap(provider => {
        const reason = sourceIssue(row, provider, evaluated);
        return reason ? [{ provider, reason }] : [];
    });
    if (issues.length) return { reason: 'source evidence', issues } as const;
    const social = combineAvailableSentiment([row.reddit, row.stocktwits].map(({ value }) =>
        ({ score: value, weight: 0.5, available: true })));
    const { vixScore, socialScore } = calculateSentimentScore({ vix: row.vix.value, social }).components;
    const input = (name: string, value: number, score: number, updated: string): IndicatorData => ({
        name, value, score, last_updated: updated, display_name: name, enabled: true, weight: 0, signal: 'neutral',
    });
    const result = calculateCompositeScoreV2([
        input('vix', row.vix.value, vixScore, row.vix.observedAt),
        input('social', social, socialScore, row.evaluatedAt),
        input('put_call', row.put_call.value, normalizeV220PutCall(row.put_call.value), row.put_call.reportDate),
        input('aaii', row.aaii.value, normalizeV220Aaii(row.aaii.value), row.aaii.reportDate),
    ], { market: 'US', mode: 'standard', enableSocial: true });
    if (result.composite_score !== row.score)
        return { reason: 'score discrepancy', recorded: row.score, replayed: result.composite_score } as const;
    return { reason: null, row, zone: getCalibrationZone(row.score), tier: result.tier,
        agreementPct: result.confidence.agreement_pct, weights: result.metadata.weight_distribution } as const;
}

function statistics(returns: number[]) {
    const sorted = [...returns].sort((a, b) => a - b);
    const count = sorted.length;
    const medianPct = (sorted[Math.floor((count - 1) / 2)] + sorted[Math.floor(count / 2)]) / 2;
    return { count, medianPct, positivePct: 100 * sorted.filter(value => value > 0).length / count };
}

// A single declared interval of completed weekday windows. No claim of registration or collection.
export function fixtureScores(fixture: OutcomeFixture, from: string, through: string, attempts: ReadonlyMap<string, ScoreFixture>) {
    if (!parseMarketReportDate(from) || !parseMarketReportDate(through) || from > through
        || !(Date.parse(through + 'T23:00:00Z') <= marketClockTime(fixture.asOf))) throw new Error('Invalid fixture interval');
    const slots = [];
    for (let date = from; date <= through; date = addUtcDays(date, 1)) {
        const weekday = new Date(date).getUTCDay();
        if (weekday === 0 || weekday === 6) continue;
        const row = attempts.get(date);
        slots.push({ date, attempt: row ? replay(row, date) : null });
    }
    const accepted = slots.flatMap(({ attempt }) => attempt?.reason === null ? [attempt] : []);
    const missed = slots.filter(slot => !slot.attempt).length;
    const horizons = ([7, 30] as const).map(days => {
        const outcomes = accepted.map(({ row, zone }) => ({
            zone, score: row.score, ...fixtureOutcome(fixture, 'VOO', row.committedAt, days),
        }));
        const baseline = outcomes.flatMap(item => item.returnPct === null ? [] : [item.returnPct]);
        const zones = [0, 40, 65, 85].map(score => {
            const zone = getCalibrationZone(score);
            const rows = outcomes.filter(item => item.zone === zone);
            const resolved = rows.flatMap(item => item.returnPct === null ? [] : [item.returnPct]);
            const unresolved = rows.filter(item => item.state === 'unresolved').length;
            const mature = resolved.length + unresolved;
            return { zone, accepted: rows.length, mature, unresolved, resolved: resolved.length,
                immature: rows.filter(item => item.state === 'immature').length,
                unknownCalendar: rows.filter(item => item.state === 'unknown-calendar').length,
                resolutionCoverage: mature ? resolved.length / mature : null,
                preliminary: resolved.length < 20 ? null : { group: statistics(resolved), baseline: statistics(baseline) } };
        });
        return { days, outcomes, zones };
    });
    return { origin: 'fixture', policy: 'E4-v220-1', asOf: fixture.asOf, from, through, slots, horizons,
        scheduled: slots.length, accepted: accepted.length, missed, rejected: slots.length - accepted.length - missed,
        captureCoverage: slots.length ? accepted.length / slots.length : null };
}
