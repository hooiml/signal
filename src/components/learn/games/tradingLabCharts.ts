import {
    calculateAtrV04, calculateEmaV04, calculateRsiV04, calculateSmaV04, calculateVwapV04, tradingLabCandlesV04,
} from '@/lib/learn/v0-4';
import { dollars, number, percent, select, signed, slider } from './foundationPractice';
import type { TradingPractice, TradingReading } from './TradingLab';

export function makeStrip(
    label: string,
    values: readonly number[],
    mark: (value: number, index: number) => boolean = () => false,
    fade: (index: number) => boolean = () => false,
): NonNullable<TradingReading['strip']> {
    return {
        label,
        values: values.map((value, index) => ({ label: number(value), value, marked: mark(value, index), faded: fade(index) })),
    };
}

const stripCandles = tradingLabCandlesV04.slice(0, 12);
const pattern = [72, 78, 74, 81, 77, 84, 80];
const turns = [57, 53, 58, 54, 59, 53];

export const chartPractices = {
    'price-structure': {
        intro: 'Pin a label to this practice strip, then reveal the completed swings.',
        controls: [select('Label', ['Range', 'Uptrend', 'Downtrend'])],
        read: ([choice]) => ({
            strip: makeStrip('Completed turns', pattern, (_, index) => index > 0 && index < pattern.length - 1),
            metrics: [['Peaks', '78 → 81 → 84'], ['Dips', '74 → 77']],
            note: choice === 1 ? 'Your label matches the rising peaks and dips.' : 'Compare the three marked peaks, then compare the two marked dips.',
        }),
        reveal: { action: 'Reveal swings', retry: 'Change label', preview: () => ({ strip: makeStrip('Observed closes', pattern) }) },
    },
    'support-resistance': {
        intro: 'Mark a two-dollar reaction zone. Test its lower edge against the next close.',
        controls: [slider('Lower edge', 51, 57, 53, dollars)],
        read: ([edge]) => {
            const close = 52;
            const covered = [53, 54, 53].filter((dip) => dip >= edge && dip <= edge + 2).length;
            return {
                strip: makeStrip('Reaction zone and next close', [...turns, close], (value) => value >= edge && value <= edge + 2),
                metrics: [['Turns covered', `${covered} / 3`], ['Next close', dollars(close)]],
                note: close < edge ? 'The next close crossed below your lower edge.' : 'The next close stayed at or above your lower edge.',
            };
        },
        reveal: {
            action: 'Reveal next close', retry: 'Repaint zone',
            preview: ([edge]) => ({
                strip: makeStrip(`Zone ${dollars(edge)}–${dollars(edge + 2)}`, turns, (value) => value >= edge && value <= edge + 2),
            }),
        },
    },
    'moving-averages': {
        intro: 'Slide the window over the closes and compare the two averages at the marked bar.',
        controls: [slider('Last bar', 2, stripCandles.length, 6), slider('Lookback', 2, 8, 4)],
        read: ([end, length]) => {
            const candles = stripCandles.slice(0, end);
            const sma = calculateSmaV04(candles, length).at(-1)?.value;
            const ema = calculateEmaV04(candles, length).at(-1)?.value;
            return {
                strip: makeStrip('Closes in and around the window', stripCandles.map((item) => item.close),
                    (_, index) => index === end - 1, (index) => index >= end || index < end - length),
                metrics: [['SMA', sma == null ? 'Gap' : dollars(sma)], ['EMA', ema == null ? 'Gap' : dollars(ema)]],
            };
        },
    },
    momentum: {
        intro: 'Move the reading along the price strip to compare how the close and RSI change.',
        controls: [slider('Reading at bar', 5, stripCandles.length, 8), slider('RSI lookback', 2, 6, 4)],
        read: ([bar, lookback]) => {
            const index = bar - 1;
            const series = calculateRsiV04(stripCandles.slice(0, bar), lookback);
            const previous = series[index - 1]?.value;
            const current = series[index]?.value;
            const close = stripCandles[index].close;
            const lastClose = stripCandles[index - 1].close;
            return {
                strip: makeStrip('Closes', stripCandles.map((item) => item.close), (_, offset) => offset === index),
                metrics: [['Close move', percent(100 * (close / lastClose - 1))], ['RSI', current == null ? 'Gap' : number(current)],
                    ['RSI move', current == null || previous == null ? 'Gap' : `${signed(current - previous)} pts`]],
            };
        },
    },
    volume: {
        intro: 'Compare the same practice opening bar with different baselines, then reveal the next close.',
        controls: [select('Baseline', ['Typical opening bar', 'Typical midday bar', 'Typical full day'])],
        read: ([index]) => {
            const usual = [360, 210, 2500][index];
            return {
                metrics: [['Relative volume', index === 0 ? `${number(750 / usual)}×` : 'Unmatched'], ['Next close', dollars(68)]],
                note: index === 0 ? 'The high-volume bar closed at $71. The follow-up close returned below the $70 range ceiling.'
                    : 'Use an opening bar of the same duration. Midday activity and full-day totals would distort the comparison.',
            };
        },
        reveal: {
            action: 'Reveal next close', retry: 'Change baseline',
            preview: ([index]) => ({
                strip: makeStrip('Baseline shares, then observed shares', [[360, 210, 2500][index], 750], (_, position) => position === 1),
            }),
        },
    },
    vwap: {
        intro: 'Move the anchor. Compare included typical prices with the weighted reference at the last bar.',
        controls: [slider('Anchor bar', 1, 6, 2)],
        read: ([bar]) => {
            const candles = stripCandles.slice(0, 6);
            const reading = calculateVwapV04(candles, bar - 1).at(-1)?.value;
            return {
                strip: makeStrip('Typical prices', candles.map(({ high, low, close }) => (high + low + close) / 3),
                    (_, index) => index === bar - 1, (index) => index < bar - 1),
                metrics: [['Included volume', number(candles.slice(bar - 1).reduce((sum, candle) => sum + candle.volume, 0))],
                    ['Final VWAP', reading == null ? 'Gap' : dollars(reading)]],
            };
        },
    },
    volatility: {
        intro: 'Measure a stop against the quiet or wide-range sample.',
        controls: [select('Sample', ['Quiet bars', 'Wide ranges']), slider('Stop distance', 1, 8, 3, dollars)],
        read: ([sample, stop]) => {
            const candles = stripCandles.slice(3, 7).map((candle) => ({
                ...candle, high: candle.high + (sample ? 2 : 0), low: candle.low - (sample ? 2 : 0),
            }));
            const { high, low } = candles[3];
            const previous = candles[2].close;
            const atr = calculateAtrV04(candles, 3).at(-1)?.value;
            return {
                strip: makeStrip('Last low, previous close and last high', [low, previous, high], (_, index) => index === 1),
                metrics: [['3-bar ATR', atr == null ? 'Gap' : dollars(atr)], ['Stop in ATR', atr == null ? 'Gap' : `${number(stop / atr)}×`]],
            };
        },
    },
} satisfies Readonly<Record<string, TradingPractice>>;
