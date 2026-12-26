import { getCalibrationZone, MARKET_SCORE_MODEL_VERSION } from '../../src/lib/market-calibration';
import { marketClockTime, parseMarketReportDate, SCORED_SENTIMENT_WINDOW_MS } from '../../src/lib/market-observation-date';
import { normalizeV220Aaii, normalizeV220PutCall } from '../../src/lib/market-score-v220';
import { addUtcDays, utcDate } from '../../src/lib/research/calendar-reviews';
import { calculateSentimentScore } from '../../src/lib/sentiment-calculator';
import { calculateCompositeScoreV2 } from '../../src/lib/sentiment-calculator-v2';
import { combineAvailableSentiment } from '../../src/lib/social-sentiment';
import type { IndicatorData } from '../../src/lib/types/signal-v2';
import type { SourceHealthStatus } from '../../src/lib/types/source-health';
import { fixtureOutcome, validCorrectionChain, type Correction, type OutcomeFixture } from './forward-outcomes';

// Synthetic attempts only. Values are fixture inputs, never adapter or archive reads.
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
export type SourceCorrection = {
    date: string;
    provider: typeof providers[number];
    version: string;
    receivedAt: string;
    correction: Correction;
};
type Attempts = ReadonlyMap<string, ScoreFixture | readonly ScoreFixture[]>;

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

function attemptsAt(attempts: Attempts, date: string, cutoff: number) {
    const input = attempts.get(date);
    const rows = !input ? [] : 'committedAt' in input ? [input] : input;
    return rows.filter(row => !(marketClockTime(row.committedAt) > cutoff))
        .sort((a, b) => marketClockTime(a.committedAt) - marketClockTime(b.committedAt));
}

function replayWindow(rows: readonly ScoreFixture[], date: string, stop: number) {
    let accepted = false;
    const checks = rows.map((row, index) => {
        const committed = marketClockTime(row.committedAt);
        if (index && !(marketClockTime(rows[index - 1].committedAt) < committed))
            throw new Error('Ambiguous fixture retry order');
        const result = committed >= stop ? { reason: 'suspended' } as const
            : accepted ? { reason: 'already captured' } as const : replay(row, date);
        if (result.reason === null) accepted = true;
        return { committedAt: row.committedAt, result };
    });
    const attempt = checks.find(check => check.result.reason === null)?.result ?? checks.at(-1)?.result ?? null;
    return { date, checks, attempt };
}

function weekdays(from: string, through: string) {
    const dates = [];
    for (let date = from; date <= through; date = addUtcDays(date, 1)) {
        const weekday = new Date(date).getUTCDay();
        if (weekday !== 0 && weekday !== 6) dates.push(date);
    }
    return dates;
}

// A single interval of completed weekday windows. Source corrections invalidate the
// capture for analysis, but the accepted score and its original receipts stay intact.
export function fixtureScores(fixture: OutcomeFixture, from: string, through: string, attempts: Attempts,
    corrections: readonly SourceCorrection[] = [], stop = Infinity) {
    const cutoff = marketClockTime(fixture.asOf);
    if (!parseMarketReportDate(from) || !parseMarketReportDate(through) || from > through
        || !(Date.parse(through + 'T23:00:00Z') <= cutoff)) throw new Error('Invalid fixture interval');
    const slots = weekdays(from, through).map(date => replayWindow(attemptsAt(attempts, date, cutoff), date, stop));
    const visible = corrections.filter(item => !(marketClockTime(item.receivedAt) > cutoff))
        .sort((a, b) => marketClockTime(a.receivedAt) - marketClockTime(b.receivedAt));
    const accepted = slots.flatMap(({ date, attempt }) => attempt?.reason === null ? [{ date, ...attempt }] : []);
    const invalidated = new Set<string>();
    const chains = new Map<string, SourceCorrection[]>();
    for (const item of visible) {
        const key = item.date + '/' + item.provider;
        const chain = chains.get(key);
        if (chain) chain.push(item);
        else chains.set(key, [item]);
    }
    for (const chain of chains.values()) {
        const item = chain[0];
        const attempt = accepted.find(slot => slot.date === item.date);
        if (!attempt || !(marketClockTime(item.receivedAt) > marketClockTime(attempt.row.committedAt)))
            throw new Error('Source correction requires an earlier accepted capture');
        const receipt = attempt.row[item.provider];
        if (!receipt || !validCorrectionChain([{ version: receipt.reference, receivedAt: receipt.receivedAt }, ...chain]))
            throw new Error('Invalid source correction chain');
        invalidated.add(item.date);
    }
    const eligible = accepted.filter(item => !invalidated.has(item.date));
    const missed = slots.filter(slot => !slot.attempt).length;
    const horizons = ([7, 30] as const).map(days => {
        const outcomes = eligible.map(({ row, zone }) => ({
            zone, score: row.score, ...fixtureOutcome(fixture, 'VOO', row.committedAt, days),
        }));
        const baseline = outcomes.flatMap(item => item.returnPct === null ? [] : [item.returnPct]);
        const zones = [0, 40, 65, 85].map(score => {
            const zone = getCalibrationZone(score);
            const captures = accepted.filter(item => item.zone === zone).length;
            const rows = outcomes.filter(item => item.zone === zone);
            const resolved = rows.flatMap(item => item.returnPct === null ? [] : [item.returnPct]);
            const unresolved = rows.filter(item => item.state === 'unresolved').length;
            const mature = resolved.length + unresolved;
            return { zone, accepted: captures, invalidated: captures - rows.length, eligible: rows.length,
                mature, unresolved, resolved: resolved.length,
                immature: rows.filter(item => item.state === 'immature').length,
                unknownCalendar: rows.filter(item => item.state === 'unknown-calendar').length,
                resolutionCoverage: mature ? resolved.length / mature : null,
                preliminary: resolved.length < 20 ? null : { group: statistics(resolved), baseline: statistics(baseline) } };
        });
        return { days, outcomes, zones };
    });
    return { origin: 'fixture', policy: 'E4-v220-1', policyStatus: 'proposed', asOf: fixture.asOf, from, through, slots, horizons,
        corrections: visible, invalidated: invalidated.size, eligible: eligible.length,
        scheduled: slots.length, accepted: accepted.length, missed, rejected: slots.length - accepted.length - missed,
        captureCoverage: slots.length ? accepted.length / slots.length : null,
        eligibleCoverage: slots.length ? eligible.length / slots.length : null };
}

type Segment = {
    from: string;
    declaredAt: string;
    suspension?: { at: string; reason: string };
    corrections?: readonly SourceCorrection[];
};

// A suspension cannot erase a window that already opened. Restarted intervals
// get independent baselines and reporting floors, even if there is no weekday gap.
export function fixtureCollection(fixture: OutcomeFixture, through: string, segments: readonly Segment[], attempts: Attempts) {
    const end = Date.parse(through + 'T23:00:00Z');
    const cutoff = marketClockTime(fixture.asOf);
    if (!segments.length || !parseMarketReportDate(through) || !(end <= cutoff))
        throw new Error('Invalid collection interval');
    const gaps = [];
    const reports: (ReturnType<typeof fixtureScores> & Pick<Segment, 'declaredAt' | 'suspension'>)[] = [];
    let previousStop = -Infinity;
    for (const segment of segments) {
        const { from, declaredAt } = segment;
        if (!parseMarketReportDate(from)) throw new Error('Invalid fixture segment date');
        if (from > through) continue;
        const suspension = segment.suspension && marketClockTime(segment.suspension.at) > end ? undefined : segment.suspension;
        const declared = marketClockTime(declaredAt);
        const open = Date.parse(from + 'T22:30:00Z');
        const stop = suspension ? marketClockTime(suspension.at) : Infinity;
        if (!weekdays(from, from).length
            || !(previousStop < declared && declared < open && open < stop)
            || (suspension && !suspension.reason.trim()))
            throw new Error('Invalid fixture segment or restart');
        const prior = reports.at(-1);
        if (prior) gaps.push(...weekdays(addUtcDays(prior.through, 1), addUtcDays(from, -1)));
        let last = through;
        if (suspension) {
            last = utcDate(new Date(stop));
            if (stop <= Date.parse(last + 'T22:30:00Z')) last = addUtcDays(last, -1);
        }
        const report = fixtureScores(fixture, from, last, attempts, segment.corrections, stop);
        reports.push({ ...report, declaredAt, suspension });
        previousStop = stop;
    }
    if (!reports.length) throw new Error('No completed fixture segment');
    gaps.push(...weekdays(addUtcDays(reports[reports.length - 1].through, 1), through));
    const suspended = gaps.map(date => ({ date, ignoredAttempts: attemptsAt(attempts, date, cutoff).length }));
    return { reports, suspended };
}
