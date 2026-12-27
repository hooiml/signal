import { getIndicatorBaseWeights, getIndicatorDisplayName, getIndicatorStaleAfterDays } from '@/lib/indicator-registry';
import type { LearnMetric } from '@/lib/learn/metric-links';
import { calculatePeV01 } from '@/lib/learn/v0-1';
import { calculateMarketCalibration, type CalibrationSnapshot } from '@/lib/market-calibration';
import { marketAlignment, marketReadingLabel } from '@/lib/market-display';
import { marketEvidenceCoverage } from '@/lib/market-evidence-coverage';
import { discoveryScoreBreakdown, scoreDiscoveryCandidate } from '@/lib/research/discovery-score';
import { pickerRunSummary, type PickerRun } from '@/lib/research/picker';
import { calculateValuation } from '@/lib/research/valuation';
import { calculateCompositeScoreV2 } from '@/lib/sentiment-calculator-v2';
import { reconcileScoreChange, type StoredComponentReading } from '@/lib/signal-change';
import type { IndicatorData } from '@/lib/types/signal-v2';
import { dollars, millions, multiple, number, percent, select, signed, slider, type Practice } from './foundationPractice';

type SignalPracticeTopic = 'mode' | 'coverage' | 'us-weights' | 'my-weights' | 'alignment' | 'drivers' | 'freshness' | 'history' | 'discovery' | 'basket';

const indicator = (name: string, score: number, value = score, day = '2026-06-18', basis: 'observed' | 'retrieved' = 'observed'): IndicatorData => ({
    name, display_name: getIndicatorDisplayName(name), value, score, last_updated: day,
    enabled: true, weight: 0, signal: 'neutral', metadata: { timestamp_basis: basis },
});

const archivedReadings = (indicators: readonly IndicatorData[]): readonly StoredComponentReading[] => indicators.map(item => ({
    key: item.name, name: item.display_name, score: item.score, weight: item.weight,
    raw_value: item.value, last_updated: item.last_updated, timestamp_basis: 'observed',
}));

const nullablePercent = (value: number | null) => value === null ? 'Unavailable' : percent(value);
const signedPercent = (value: number | null) => value === null ? 'Unavailable' : `${signed(value)}%`;
const mediumHistory: readonly CalibrationSnapshot[] = [
    ...[4, 6, 8, 10, 13, 15].map(day => ({
        date: `2026-05-${String(day).padStart(2, '0')}`, score: 72, tier: 'buy' as const,
    })),
    { date: '2026-05-12', score: 64, tier: 'neutral', origin: 'reconstructed', validationEligible: false },
    { date: '2026-05-19', score: 57, tier: 'neutral', origin: 'reconstructed', validationEligible: false },
];
const calibration = calculateMarketCalibration({
    mode: 'standard', benchmarkSymbol: 'VOO', benchmarkName: 'Fictional benchmark prices', generatedAt: '2026-05-25',
    snapshots: mediumHistory,
    prices: [99, 101, 100, 105, 109, 112, 107, 104, 106, 108, 110].map((close, index) => ({
        date: `2026-05-${String(4 + index * 2).padStart(2, '0')}`, close,
    })),
});

const trackedAt = '2026-08-14T20:00:00.000Z';
const basketRun = (arrived: number, benchmarkStatus: number): PickerRun => ({
    id: 'practice-run', createdAt: '2026-08-07T20:00:00.000Z', discoveryGeneratedAt: '2026-08-07T20:00:00.000Z',
    config: { horizon: '1W', riskProfile: 'balanced', minimumScore: 60, pickCount: 3, maximumPerSector: 2, excludeSavedSymbols: false },
    strategy: null,
    picks: [[50, 54.5], [80, 76], [20, 23]].map(([price, outcome], index) => ({
        symbol: `PRACTICE-${index + 1}`, name: `Fictional pick ${index + 1}`, price, discoveryScore: 70,
        risk: 'moderate', category: 'unconfirmed', sector: 'Fictional', policyAdjustment: 0,
        outcome: index < arrived ? { price: outcome, observedAt: trackedAt } : null,
    })),
    benchmark: {
        symbol: 'VOO', entryPrice: benchmarkStatus === 2 ? null : 500,
        outcome: benchmarkStatus === 1 ? { price: 507.5, observedAt: trackedAt } : null,
    },
});

const priceWindows = [[4, -3, 3, -1], [-3, 3, -1, -4], [3, -1, -4, -2], [-1, -4, -2, 7]] as const;

export const marketPractices = {
    rsi: {
        intro: 'Slide a four-change window across seven fictional trading days and predict the balance of gains and losses.',
        controls: [slider('Window starts on day', 1, 4, 1)],
        reveal: {
            action: 'Show RSI', retry: 'Move the window',
            preview: ([day]) => ({ note: `Changes in view: ${priceWindows[day - 1].map(signed).join(', ')}.` }),
        },
        read: ([day]) => {
            const values = priceWindows[day - 1];
            const gains = values.reduce((total, change) => total + Math.max(0, change), 0);
            const losses = values.reduce((total, change) => total + Math.max(0, -change), 0);
            return { metrics: [['Gains', number(gains)], ['Loss magnitude', number(losses)], ['Simple 4-change RSI', number(100 * gains / (gains + losses))]] };
        },
    },
    'put-call': {
        intro: 'Route one day’s option contracts into the two counters. Try removing all calls.',
        controls: [slider('Put contracts', 0, 1200, 450, number, 25), slider('Call contracts', 0, 1200, 750, number, 25)],
        read: ([puts, calls]) => ({
            metrics: [['Put/call', calls ? `${number(puts / calls)} puts per call` : 'Undefined']],
            note: calls ? 'A change in either counter can move the ratio.' : 'Both volume counts still stand when calls are zero.',
        }),
    },
    naaim: {
        intro: 'NAAIM is positioning context in Signal. Move Avery’s seat and watch Casey offset it to keep their mean at 55%.',
        controls: [slider('Avery’s exposure', -45, 155, 15, percent, 5), select('Seating chart', ['Seats visible', 'Average only'])],
        read: ([avery, hidden]) => {
            const casey = 110 - avery;
            return {
                metrics: hidden ? [['Reported average', '55%']] : [['Casey', percent(casey)], ['Average', '55%'], ['Spread', `${number(Math.abs(avery - casey))} pp`]],
                note: hidden ? 'The mean alone hides how far the seats are apart.' : 'Moving equally weighted exposures in opposite directions keeps their mean fixed.',
            };
        },
    },
    pe: {
        intro: 'Exchange two shop-window prices, then choose an aligned earnings period for both.',
        controls: [select('Shop prices', ['Olive $63 · Reed $90', 'Olive $90 · Reed $63']), select('EPS basis', ['Last reported year', 'Next forecast year', 'Mixed periods'])],
        read: ([swapped, basis]) => {
            if (basis === 2) return { note: 'Choose one period for both shops before comparing their multiples.' };
            const [oliveEps, reedEps] = basis ? [4.5, 5] : [3.5, 7.5];
            return { metrics: [
                ['Olive P/E', multiple(calculatePeV01(swapped ? 90 : 63, oliveEps))],
                ['Reed P/E', multiple(calculatePeV01(swapped ? 63 : 90, reedEps))],
            ], note: `Same basis: ${basis ? 'forecast' : 'reported'} EPS of ${dollars(oliveEps)} and ${dollars(reedEps)}.` };
        },
    },
    'fcf-yield': {
        intro: 'A school-supply company generates $83m in annual operating cash. Take out equipment spending.',
        controls: [slider('Annual capital spending', 0, 100, 35, millions, 5), slider('Market value', 0, 1200, 750, value => value === 0 ? 'Missing' : millions(value), 50)],
        read: ([capex, marketValue]) => {
            const fcf = 83 - capex;
            const { freeCashFlowYieldPercent } = calculateValuation({
                price: marketValue || null, shares: 1, freeCashFlow: fcf, annualRevenue: null, annualNetIncome: null, netCash: null,
            });
            return {
                metrics: [['Free cash flow', millions(fcf)], ['FCF yield', nullablePercent(freeCashFlowYieldPercent)]],
                note: marketValue ? 'The ratio does not tell you how much cash will be paid out.' : 'The cash figure stands, but there is no market value to divide by.',
            };
        },
    },
    mode: {
        intro: 'Give both editors the same fictional score. Move it one point at a time to find the boundaries.',
        controls: [slider('Market score', 0, 100, 63)],
        read: ([score]) => {
            const inputs = Object.entries(getIndicatorBaseWeights('MY'))
                .filter(([, weight]) => weight > 0).map(([key]) => indicator(key, score));
            const momentum = calculateCompositeScoreV2(inputs, { market: 'MY', mode: 'standard' });
            const contrarian = calculateCompositeScoreV2(inputs, { market: 'MY', mode: 'contrarian' });
            return { metrics: [['Momentum', marketReadingLabel(momentum.tier)], ['Contrarian', marketReadingLabel(contrarian.tier)]] };
        },
    },
    coverage: {
        intro: 'US VIX is present, and the other inputs are missing. Restore one input and set its score.',
        controls: [select('Restore a source', ['None', 'AAII survey', 'Put/call']), slider('Restored score', 0, 100, 50, number, 2)],
        read: ([source, score]) => {
            const vix = indicator('vix', 76, 17);
            const inputs = source ? [vix, indicator(source === 1 ? 'aaii' : 'put_call', score)] : [vix];
            const before = calculateCompositeScoreV2([vix], { market: 'US', mode: 'standard' });
            const current = calculateCompositeScoreV2(inputs, { market: 'US', mode: 'standard' });
            const { observedPct, fallbackPct } = marketEvidenceCoverage(current, '2026-06-18');
            return { metrics: [
                ['Observed weight', nullablePercent(observedPct)], ['Neutral fallback', nullablePercent(fallbackPct)],
                ['Score before → now', `${before.composite_score} → ${current.composite_score}`],
            ] };
        },
    },
    'us-weights': {
        intro: 'Move raw US VIX with its practice score held at 26. Compare a missing social feed with turning it off.',
        controls: [slider('Raw VIX', 20, 45, 29), select('Social input', ['Present · score 74', 'Feed missing', 'Turned off'])],
        read: ([rawVix, social]) => {
            const enableSocial = social !== 2;
            const weights = getIndicatorBaseWeights('US', { vixValue: rawVix, enableSocial });
            const inputs = [indicator('vix', 26, rawVix), indicator('put_call', 58), indicator('aaii', 62)];
            if (social === 0) inputs.push(indicator('social', 74));
            const current = calculateCompositeScoreV2(inputs, { market: 'US', mode: 'standard', enableSocial });
            return {
                metrics: [['VIX weight', percent(weights.vix * 100)], ['Put/call weight', percent(weights.put_call * 100)], ['Social weight', percent(weights.social * 100)], ['Composite', number(current.composite_score)]],
                note: social === 1
                    ? `Missing social adds ${number(current.metadata.coverage_adjustment?.neutral_points ?? 0)} neutral points.`
                    : social === 2 ? 'Turning off social redistributes its weight across the remaining inputs.' : 'Put/call stays weighted all the way through the ramp.',
            };
        },
    },
    'my-weights': {
        intro: 'Change one Malaysia input at a time. The other three stay at 50.',
        controls: [select('Ingredient to change', ['KLCI 52-week trend', 'Currency volatility', 'Bursa breadth', 'News sentiment']), slider('Ingredient score', 0, 100, 68)],
        read: ([selected, score]) => {
            const keys = ['klci_trend', 'vix', 'my_breadth', 'news'];
            const weights = getIndicatorBaseWeights('MY');
            const key = keys[selected];
            const inputs = keys.map((name, index) => indicator(name, index === selected ? score : 50));
            const reading = calculateCompositeScoreV2(inputs, { market: 'MY', mode: 'standard' });
            return {
                metrics: [['Selected weight', percent(weights[key] * 100)], ['Selected points', number(weights[key] * score)], ['Malaysia composite', number(reading.composite_score)]],
            };
        },
    },
    alignment: {
        intro: 'KLCI trend scores 78 and currency volatility scores 74. Adjust breadth or remove other inputs.',
        controls: [slider('Bursa breadth score', 0, 100, 27), select('Inputs included', ['Trend, volatility and breadth', 'Trend and breadth', 'Trend only'])],
        read: ([breadth, mask]) => {
            const keys = [indicator('klci_trend', 78)];
            if (mask < 2) keys.push(indicator('my_breadth', breadth));
            if (mask === 0) keys.push(indicator('vix', 74));
            const reading = calculateCompositeScoreV2(keys, { market: 'MY', mode: 'standard' });
            const alignment = marketAlignment(reading);
            const matching = alignment.matching === undefined ? 'Unavailable' : percent(reading.confidence.agreement_pct);
            return {
                metrics: [['Composite', number(reading.composite_score)], ['Included weight', nullablePercent(marketEvidenceCoverage(reading, '2026-06-18').observedPct)], ['Matching directions', matching]],
                note: alignment.summary.replace('Indicator alignment · ', ''),
            };
        },
    },
    drivers: {
        intro: 'Yesterday had KLCI trend at 66 and currency volatility at 54. Change today’s trend and restore missing breadth.',
        controls: [slider('Today’s KLCI trend score', 60, 75, 67), select('Bursa breadth today', ['Still missing', 'Returns at 63'])],
        read: ([trend, breadth]) => {
            const options = { market: 'MY', mode: 'standard' } as const;
            const previous = calculateCompositeScoreV2([indicator('klci_trend', 66), indicator('vix', 54)], options);
            const current = calculateCompositeScoreV2([indicator('klci_trend', trend), indicator('vix', 54), ...(breadth ? [indicator('my_breadth', 63)] : [])], options);
            const change = reconcileScoreChange({
                previous: archivedReadings(Object.values(previous.components)), current: archivedReadings(Object.values(current.components)),
                previousScore: previous.composite_score, currentScore: current.composite_score,
                currentModelVersion: 'practice', previousModelVersion: 'practice',
            });
            return {
                metrics: [['Observed inputs', signed(change.component_delta)], ['Neutral fallback', signed(change.neutral_fallback.delta)], ['Rounding', signed(change.rounding_residual)], ['Headline change', signed(change.reported_delta)]],
            };
        },
    },
    freshness: {
        intro: `Date a US put/call observation for the June 18 snapshot. Its age limit is ${getIndicatorStaleAfterDays('put_call', 'US')} days.`,
        controls: [slider('Slip says June', 12, 20, 14), select('Date represents', ['Observation', 'Retrieval only'])],
        read: ([day, retrieved]) => {
            const reading = indicator('put_call', 52, 1.1, `2026-06-${day}`, retrieved ? 'retrieved' : 'observed');
            const tape = calculateCompositeScoreV2([reading], { market: 'US', mode: 'standard' });
            const coverage = marketEvidenceCoverage(tape, '2026-06-18');
            const status = coverage.freshKeys.length ? 'Fresh' : coverage.staleKeys.length ? 'Stale' : 'Unknown';
            return {
                metrics: [['Freshness', status], ['Observation age', retrieved || day > 18 ? 'Unavailable' : `${18 - day} days`]],
                note: retrieved ? 'A retrieval date tells you when the feed was fetched.' : day > 18 ? 'The observation date falls after this snapshot.' : 'The limit counts calendar days at the snapshot.',
            };
        },
    },
    history: {
        intro: 'This fictional history wall includes six recorded scores and two timeline-only reconstructions.',
        controls: [select('Timeline view', ['All rows', 'Observed only']), select('Outcome horizon', ['About 7 days', 'About 30 days'])],
        read: ([observedOnly, period]) => {
            const horizon = calibration.horizons[period];
            const zone = horizon.cohorts.find(item => item.zone === 'positive');
            return {
                metrics: [
                    ['Timeline rows', number(observedOnly ? calibration.observed_snapshot_count : calibration.snapshot_count)],
                    ['Eligible outcomes', number(horizon.observations.length)],
                    ['Zone median', nullablePercent(zone?.evidence_level === 'insufficient' ? null : zone?.median_forward_return_pct ?? null)],
                ],
                note: `The outcome sample always excludes timeline-only rows. Zone stats need ${calibration.minimum_sample_size} outcomes.`,
            };
        },
    },
    discovery: {
        intro: 'Test two risk flags on a fictional US stock. Its business quality score stays at 62.',
        controls: [slider('Avg. daily dollar volume', 12, 28, 21, millions), slider('Largest daily move', 14, 23, 16, percent)],
        read: ([volume, move]) => {
            const candidate = scoreDiscoveryCandidate({
                symbol: 'PRACTICE', name: 'Fictional workshop', price: 41, momentum3MonthPercent: 24, momentum6MonthPercent: 35,
                distanceFromMa50Percent: 9, averageDollarVolume: volume * 1_000_000, volumeSpikeRatio: 1.3,
                maxDailyMovePercent: move, annualizedVolatilityPercent: 39, aboveMa50: true, aboveMa200: true,
            });
            const rankScore = discoveryScoreBreakdown(candidate.trendScore, 62).total;
            return {
                metrics: [['Stock risk', number(candidate.riskScore)], ['Stock trend', number(candidate.trendScore)], ['Discover rank score', number(rankScore)], ['Separate market score', '58']],
                note: candidate.flags.length ? candidate.flags.join(' · ') : 'Neither risk flag fires for these inputs.',
            };
        },
    },
    basket: {
        intro: 'The paper basket is due. Add finished observations and a VOO comparison for the same interval.',
        controls: [slider('Pick prices received', 0, 3, 2), select('VOO prices', ['Missing end price', 'Start and end present', 'Missing start price'])],
        read: ([arrived, benchmarkStatus]) => {
            const result = pickerRunSummary(basketRun(arrived, benchmarkStatus), new Map(), trackedAt);
            const status = { collecting: 'Collecting', due: 'Awaiting prices', partial: 'Partial', resolved: 'Complete' }[result.state];
            return {
                metrics: [
                    ['Coverage', `${result.trackedCount}/3 · ${status}`], ['Observed average', signedPercent(result.averageReturnPercent)],
                    ['Relative to VOO', result.relativeReturnPercent === null ? 'Unavailable' : `${signed(result.relativeReturnPercent)} pp`],
                ],
                note: arrived < 3 ? 'The average only includes picks with a recorded price.' : 'Each pick contributes equally to this practice basket.',
            };
        },
    },
} satisfies Record<LearnMetric | SignalPracticeTopic, Practice>;
