import {
    appendTradeEventV04, calculateExpectancyV04, calculateRiskV04, isTradeConstructionV04,
    runBacktestV04, strategyLabCandlesV04, type TradeConstructionV04, type TradeJournalV04,
} from '@/lib/learn/v0-4';
import { dollars, number, percent, select, signed, slider } from './foundationPractice';
import type { TradingPractice } from './TradingLab';
import { makeStrip } from './tradingLabCharts';

const offers = [{ price: 32.04, shares: 35 }, { price: 32.14, shares: 45 }, { price: 32.30, shares: 60 }];
const original: TradeConstructionV04 = {
    decision: 'trade', context: 'Sideways market', setup: 'Two tests of the upper zone',
    trigger: 'A close above $68', entry: 69, invalidation: 66, target: 76,
    horizon: 'Four bars', positionSize: 20, accountRisk: 60, confidence: 60, reasonNoTrade: '',
};
const journal: TradeJournalV04 = { id: 'practice', createdAt: '2024-01-02T21:00:00Z', original, events: [], debrief: null };
const statsSamples = [[3, -2, -1, 4, -1], [-2, 1, 1, 1, 2], [1, 2, 0, 2, 1]];
const managementStamps = ['hold', 'partial-exit', 'adjust-stop'] as const;
const meanResultLabel = (value: number) => `${signed(value)}R`;

export const processPractices = {
    execution: {
        intro: 'Send a practice buy through an offer book. The last traded price was $32.',
        controls: [slider('Shares requested', 20, 180, 80, number, 5), select('Order type', ['Market buy', 'Buy limit at $32.10'])],
        read: ([shares, limit]) => {
            let unfilled = shares;
            let cost = 0;
            const fills = offers.map((offer) => {
                const fill = limit && offer.price > 32.10 ? 0 : Math.min(unfilled, offer.shares);
                unfilled -= fill;
                cost += fill * offer.price;
                return fill;
            });
            const filled = shares - unfilled;
            return {
                strip: makeStrip('Filled shares at $32.04, $32.14 and $32.30', fills),
                metrics: [['Filled', String(filled)], ['Unfilled', String(unfilled)], ['Average fill', filled ? dollars(cost / filled) : 'No fill']],
            };
        },
        reveal: {
            action: 'Simulate fill', retry: 'Edit order',
            preview: () => ({ strip: makeStrip('Shares offered at $32.04, $32.14 and $32.30', offers.map((offer) => offer.shares)) }),
        },
    },
    'trade-construction': {
        intro: 'Fit notes into a replay plan. Context, setup and confidence are already recorded.',
        controls: [select('Decision', ['Trade', 'No Trade']), select('Time horizon', ['Choose a horizon', 'Through four bars']),
            select('Decision note', ['Leave blank', 'Close above $68', 'Pass because the spread is too wide'])],
        read: ([decision, horizon, note]) => {
            const plan: TradeConstructionV04 = {
                ...original,
                decision: decision ? 'no-trade' : 'trade',
                horizon: horizon ? original.horizon : '',
                trigger: note === 1 ? original.trigger : '',
                reasonNoTrade: note === 2 ? 'The spread is too wide' : '',
            };
            return {
                metrics: [['Plan', isTradeConstructionV04(plan) ? 'Ready to replay' : 'Incomplete'],
                    ['Horizon', plan.horizon || 'Missing'], ['Decision note', (plan.decision === 'trade' ? plan.trigger : plan.reasonNoTrade) || 'Missing']],
            };
        },
        reveal: { action: 'Check plan', retry: 'Edit plan' },
    },
    'risk-reward': {
        intro: 'Set the size of one risk token, then convert a practice gain or loss to R.',
        controls: [slider('Original risk', 25, 100, 75, dollars, 5), slider('Replay result', -200, 250, 115, dollars, 5)],
        read: ([risk, outcome]) => ({
            metrics: [['One token', `${dollars(risk)} = 1R`], ['Replay result', meanResultLabel(outcome / risk)]],
        }),
    },
    'position-sizing': {
        intro: 'Fit whole shares into a practice risk box of $65. The entry is $36.',
        controls: [select('Direction', ['Long', 'Short']), slider('Stop price', 31, 41, 34, dollars),
            slider('Slippage per share', 0, 1, 0.1, dollars, 0.1)],
        read: ([short, stop, slippage]) => {
            const { output, error } = calculateRiskV04({
                direction: short ? 'short' : 'long', accountValue: 6500, riskPercent: 1, entry: 36, stop, slippage,
            });
            return output ? {
                metrics: [['Risk per share', dollars(output.riskPerShare)], ['Whole shares', number(output.positionSize)],
                    ['Unused risk', dollars(output.allowedRisk - output.estimatedLoss)]],
            } : { note: error ?? 'No valid size.' };
        },
    },
    expectancy: {
        intro: 'Balance the gains and losses from ten practice plays. A winner earns 2.5R and a loser loses 1.5R.',
        controls: [slider('Winning plays', 0, 10, 3)],
        read: ([wins]) => {
            const result = calculateExpectancyV04({ winRatePercent: wins * 10, averageWinnerR: 2.5, averageLoserR: 1.5 });
            return {
                metrics: [['Winning tokens', meanResultLabel(wins * 2.5)], ['Losing tokens', meanResultLabel(-(10 - wins) * 1.5)],
                    ['Average per play', result ? meanResultLabel(result.expectancyR) : 'Gap']],
            };
        },
    },
    'trade-management': {
        intro: 'The original 20-share plan keeps its $66 stop and takes half off at $73. Choose an event for the close at $74.',
        controls: [select('Journal stamp', ['Hold', 'Close 10 shares', 'Raise stop to $70'])],
        read: ([stamp]) => {
            const next = appendTradeEventV04(journal, {
                id: 'bar-3', createdAt: '2024-01-04T21:00:00Z',
                type: managementStamps[stamp], reason: 'Practice bar 3', value: [null, 10, 70][stamp],
            });
            const openShares = next.original.positionSize - (stamp === 1 ? 10 : 0);
            return {
                metrics: [['Original stop', dollars(next.original.invalidation)], ['Shares still open', number(openShares)],
                    ['Journal events', number(next.events.length)]],
                note: stamp === 1 ? 'The event followed the planned trim. The next close was $72.' : 'The event missed the planned trim. The next close was $72.',
            };
        },
        reveal: { action: 'Stamp and reveal', retry: 'Try another event', preview: () => ({ metrics: [['Original stop', '$66'], ['Bar 3 close', '$74']] }) },
    },
    backtesting: {
        intro: 'A practice crossover appears on a $82.80 close. Add costs, lock the decision and expose the eligible fill.',
        controls: [slider('Fees and slippage', 0, 60, 20, (value) => `${value} bp`, 5)],
        read: ([cost]) => {
            const entry = 83.40;
            const exit = 85.10;
            return {
                strip: makeStrip('Decision close, entry open, exit open', [82.80, entry, exit], (_, index) => index === 1),
                metrics: [['Next open', dollars(entry)], ['Exit open', dollars(exit)],
                    ['Net return', percent((exit / entry - 1) * 100 - cost / 100)]],
            };
        },
        reveal: {
            action: 'Reveal eligible fill', retry: 'Change costs',
            preview: () => ({ strip: makeStrip('Three observed closes', [80.25, 81.20, 82.80], (_, index) => index === 2) }),
        },
    },
    'trading-statistics': {
        intro: 'Compare the running totals of three practice records. Reveal the largest drop from a prior peak.',
        controls: [select('Practice record', ['Uneven', 'Recovery', 'No losing plays'])],
        read: ([sample]) => {
            const trades = statsSamples[sample];
            let equity = 0;
            let peak = 0;
            let drawdown = 0;
            const totals = [0, ...trades.map((trade) => {
                equity += trade;
                peak = Math.max(peak, equity);
                drawdown = Math.max(drawdown, peak - equity);
                return equity;
            })];
            const grossWin = trades.reduce((sum, trade) => sum + Math.max(0, trade), 0);
            const grossLoss = trades.reduce((sum, trade) => sum - Math.min(0, trade), 0);
            return {
                strip: makeStrip('Running total in R', totals),
                metrics: [['Final total', meanResultLabel(equity)], ['Max drawdown', `${number(drawdown)}R`],
                    ['Profit factor', grossLoss > 0 ? number(grossWin / grossLoss) : 'Unavailable']],
            };
        },
    },
    robustness: {
        intro: 'Compare a lookback and its neighbors on two segments of the practice series.',
        controls: [slider('Slow lookback', 8, 18, 14), select('Sample', ['First 110 bars', 'Last 110 bars'])],
        read: ([lookback, sample]) => {
            const candles = strategyLabCandlesV04.slice(sample * 110, (sample + 1) * 110);
            const runs = [lookback - 1, lookback, lookback + 1].map((slowLookback) => ({
                slowLookback,
                result: runBacktestV04(candles, { fastLookback: 5, slowLookback, holdingBars: 3, costBps: 12, slippageBps: 8 }),
            }));
            return {
                metrics: runs.map(({ slowLookback, result }) => [
                    `${slowLookback} bars`,
                    result?.sampleCount ? `${meanResultLabel(result.averageR)} avg · ${result.sampleCount} trades` : 'No trades',
                ]),
                note: 'These small samples illustrate sensitivity. Each setting keeps the same costs and exit rule.',
            };
        },
    },
} satisfies Readonly<Record<string, TradingPractice>>;
