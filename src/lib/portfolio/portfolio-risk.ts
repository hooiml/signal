import { parseMarketReportDate } from '../market-observation-date';
import { addUtcDays } from '../research/calendar-reviews';
import { toYahooSymbol } from '../research/listing-identity';
import { parseResearchChartResponse } from '../research/snapshot-input';
import type { accountExposures } from './position-exposure';

type Account = ReturnType<typeof accountExposures>[number];
const limit = 6;
const minimum = 20;

export function riskBasket(account: Account) {
    const positions = account.priced.filter(row => row.cents > 0)
        .sort((a, b) => b.cents - a.cents || a.listing.localeCompare(b.listing)).slice(0, limit);
    const cents = positions.reduce((sum, position) => sum + position.cents, 0);
    const market = account.currency === 'USD' ? 'US' : 'MY';
    if (positions.length < 2 || !Number.isSafeInteger(cents) || !Number.isSafeInteger(account.cents)
        || cents > account.cents) return null;
    const members = positions.map(({ listing, cents: value }) => ({
        listing, symbol: listing.slice(3), weight: value / cents,
    }));
    if (members.some(({ listing, symbol }) => !listing.startsWith(market + ':') || !/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(symbol))
        || new Set(members.map(row => toYahooSymbol(row.symbol, market))).size !== members.length) return null;
    return { members, market, currency: account.currency, coverage: cents / account.cents };
}

type Basket = NonNullable<ReturnType<typeof riskBasket>>;
export class RiskUnavailable extends Error {}

async function readCloses(member: Basket['members'][number], basket: Basket, today: string, signal: AbortSignal) {
    const { symbol, listing } = member;
    const response = await fetch(`/api/research/chart/${encodeURIComponent(symbol)}?market=${basket.market}`, { signal });
    if (!response.ok) throw new RiskUnavailable(`History unavailable for ${listing}.`);
    const payload = await response.json();
    if (payload?.data?.symbol !== symbol || payload.data.market !== basket.market
        || payload.data.chart?.dailyHistoryMetadataVerified !== true
        || payload.data.chart?.points?.length > 2000) throw new RiskUnavailable(`Incompatible history for ${listing}.`);
    const { points, provenance } = parseResearchChartResponse(payload);
    if (provenance?.currency !== basket.currency) {
        throw new RiskUnavailable(`Cannot confirm ${basket.currency} prices for ${listing}.`);
    }
    const start = addUtcDays(today, -365);
    const closes = new Map<string, number>();
    let previous = '';
    for (const { time, close } of points) {
        if (!parseMarketReportDate(time) || time <= previous || time > today || close <= 0) {
            throw new RiskUnavailable(`Invalid dates or closes for ${listing}.`);
        }
        previous = time;
        if (time >= start && time < today) closes.set(time, close);
    }
    return closes;
}

function deviations(values: number[]) {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const deltas = values.map(value => value - mean);
    return { deltas, norm: Math.hypot(...deltas) };
}

export async function loadPortfolioRisk(account: Account, today: string, signal: AbortSignal) {
    const basket = riskBasket(account);
    if (!basket || !parseMarketReportDate(today)) throw new RiskUnavailable('Check the selected positions and date.');
    const { members } = basket;
    const series = await Promise.all(members.map(member => readCloses(member, basket, today, signal)));
    const dates = [...new Set(series.flatMap(prices => [...prices.keys()]))].sort();
    // Use adjacent dates in the union. Intersecting only the end dates can pair a one-day move with a multi-day move.
    const intervals = dates.slice(1).flatMap((end, index) => {
        const start = dates[index];
        if (Date.parse(end) - Date.parse(start) > 4 * 86_400_000) return [];
        const returns: number[] = [];
        for (const prices of series) {
            const from = prices.get(start), to = prices.get(end);
            if (!from || !to) return [];
            const change = to / from - 1;
            if (!Number.isFinite(change) || change <= -1) throw new RiskUnavailable('Invalid price change.');
            returns.push(change);
        }
        return [{ start, end, returns }];
    });
    const count = intervals.length;
    const gaps = Math.max(0, dates.length - 1 - count);
    if (count < minimum) throw new RiskUnavailable(`Only ${count} aligned returns · ${gaps} intervals skipped. Need at least ${minimum}.`);

    const assets = members.map((member, i) => ({ ...member, ...deviations(intervals.map(row => row.returns[i])) }));
    if (assets.some(asset => !Number.isFinite(asset.norm))) throw new RiskUnavailable('Invalid price range.');
    const pairs = assets.flatMap((left, index) => assets.slice(index + 1).map(right => {
        const correlation = left.norm <= 1e-12 || right.norm <= 1e-12 ? null
            : left.deltas.reduce((sum, delta, i) => sum + delta / left.norm * (right.deltas[i] / right.norm), 0);
        return { left: left.symbol, right: right.symbol, correlation };
    }));
    const returns = intervals.map(row => members.reduce((sum, member, i) => sum + member.weight * row.returns[i], 0));
    let value = 1, peak = 1, drawdown = 0;
    for (const change of returns) {
        value *= 1 + change;
        peak = Math.max(peak, value);
        drawdown = Math.min(drawdown, value / peak - 1);
    }
    const volatility = deviations(returns).norm * Math.sqrt(252 / (count - 1));
    if (!Number.isFinite(volatility * 100) || !Number.isFinite(value) || value <= 0) throw new RiskUnavailable('Invalid price range.');
    const effective = 1 / members.reduce((sum, member) => sum + member.weight ** 2, 0);
    return { pairs, volatility, drawdown, effective, count, gaps, start: intervals[0].start, end: intervals[count - 1].end };
}
