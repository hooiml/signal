import { MARKET_SCORE_MODEL_VERSION } from '../market-calibration';
import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import { tierForMarketScore } from '../market-sensitivity';
import type { SignalConfig } from '../signal-config';
import { MY_NEWS_ELIGIBILITY_VERSION } from '../source-indicator';
import { parseMarketReplayIndex, parseMarketReplaySnapshot, type MarketReplaySummary } from '../types/market-replay';
import type { PortfolioReconciledHolding } from './holdings';
import { accountExposures } from './position-exposure';
import { expectedExchangeZone, readCloses, riskBasket } from './portfolio-risk';

const day = 86_400_000;
type Basket = NonNullable<ReturnType<typeof riskBasket>>;
type Period = MarketReplaySummary[];
export class ReplayUnavailable extends Error {}

export function replayAccounts(rows: readonly PortfolioReconciledHolding[], today: string, now = Date.now()) {
    return accountExposures(rows.map(row => {
        const observed = marketClockTime(row.quoteObservedAt);
        const age = Date.parse(today) / day - Math.floor(observed / day);
        return observed <= now && age >= 0 && age <= 4 ? row : { ...row, marketValue: null };
    }));
}

function archiveUrl({ market, mode, enableSocial }: SignalConfig) {
    return `/api/signals/replay?market=${market}&mode=${mode}&enableSocial=${enableSocial}`;
}

async function read(url: string, signal: AbortSignal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Read failed.');
    return response.json();
}

export async function loadReplayPeriods(config: SignalConfig, today: string, signal: AbortSignal) {
    const index = parseMarketReplayIndex(await read(archiveUrl(config), signal));
    if (index.market !== config.market || index.mode !== config.mode || index.enableSocial !== config.enableSocial
        || !parseMarketReportDate(today) || index.summaries.length > 180
        || new Set(index.summaries.map(row => row.date)).size !== index.summaries.length) {
        throw new ReplayUnavailable('Archive settings or dates could not be verified.');
    }
    const periods: Period[] = [];
    for (const row of [...index.summaries].sort((a, b) => a.date.localeCompare(b.date))) {
        if (!parseMarketReportDate(row.date) || row.date >= today || row.origin !== 'observed' || !row.hasFullEvidence
            || row.score < 0 || row.score > 100 || row.tier !== tierForMarketScore(row.score, config.mode)) continue;
        const last = periods.at(-1);
        if (last && last[0].tier === row.tier && Date.parse(row.date) - Date.parse(last.at(-1)!.date) === day) last.push(row);
        else periods.push([row]);
    }
    return periods.filter(rows => rows.length >= 2).reverse();
}

// The index lacks version metadata. Check every date in the selected run before requesting any listing.
async function verifyPeriod(config: SignalConfig, period: Period, signal: AbortSignal) {
    for (let i = 0; i < period.length; i += 4) {
        await Promise.all(period.slice(i, i + 4).map(async row => {
            const { summary, metadata } = parseMarketReplaySnapshot(await read(archiveUrl(config) + '&date=' + row.date, signal));
            if (summary.date !== row.date || summary.score !== row.score || summary.tier !== row.tier
                || summary.origin !== 'observed' || !summary.hasFullEvidence || summary.updatedAt !== row.updatedAt
                || metadata.scoring_model_version !== MARKET_SCORE_MODEL_VERSION
                || (config.market === 'MY' && config.enableSocial && metadata.my_news_eligibility_version !== MY_NEWS_ELIGIBILITY_VERSION)) {
                throw new ReplayUnavailable(`The recorded score or model on ${row.date} is incompatible. Choose another period.`);
            }
        }));
    }
}

export async function replayMarketPeriod(basket: Basket, config: SignalConfig, period: Period, today: string, signal: AbortSignal) {
    if (basket.market !== config.market || period.length < 2 || period.at(-1)!.date >= today) {
        throw new ReplayUnavailable('Choose an earlier period in the same market.');
    }
    await verifyPeriod(config, period, signal);
    signal.throwIfAborted();
    const benchmark = config.market === 'US' ? 'VOO' : 'KLCI';
    const symbols = new Set([...basket.members.map(member => member.symbol), benchmark]);
    const zone = expectedExchangeZone(basket.market);
    const prices = new Map(await Promise.all([...symbols].map(async symbol => {
        const member = { symbol, listing: basket.market + ':' + symbol };
        const history = await readCloses(member, basket, today, signal, period[0].date).catch(() => null);
        return [symbol, history?.timezone === zone ? history.closes : null] as const;
    })));
    signal.throwIfAborted();
    const invalid = basket.members.filter(({ symbol }) => !prices.get(symbol));
    if (invalid.length) throw new ReplayUnavailable('Missing or incompatible daily history for ' + invalid.map(row => row.symbol).join(', ') + '.');
    const dates = period.map(row => row.date).filter(date => basket.members.every(({ symbol }) => prices.get(symbol)?.has(date)));
    if (dates.length < 2) throw new ReplayUnavailable(`Only ${dates.length} shared closing dates. At least two are needed.`);
    const start = dates[0], end = dates.at(-1)!;
    if (Date.parse(start) - Date.parse(period[0].date) > 4 * day || Date.parse(period.at(-1)!.date) - Date.parse(end) > 4 * day) {
        throw new ReplayUnavailable(`Short or stale history. Shared closes cover only ${start} to ${end}.`);
    }
    function change(symbol: string) {
        const from = prices.get(symbol)?.get(start), to = prices.get(symbol)?.get(end);
        if (!from || !to) return null;
        const value = (to / from - 1) * 100;
        return Number.isFinite(value) && value > -100 ? value : null;
    }
    const holdings = basket.members.map(({ symbol, weight }) => {
        const move = change(symbol);
        if (move === null) throw new ReplayUnavailable('Invalid price change for ' + symbol + '.');
        return { symbol, weight, move, contribution: weight * move };
    }).sort((a, b) => b.contribution - a.contribution);
    const total = holdings.reduce((sum, row) => sum + row.contribution, 0);
    if (!Number.isFinite(total)) throw new ReplayUnavailable('Invalid basket return.');
    return { start, end, count: dates.length, holdings, total, benchmark, comparison: change(benchmark) };
}
