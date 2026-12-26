import { marketClockTime } from '../market-observation-date';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { businessQuality, splitGap } from './business-quality';
import { verifiedResearchInstrument } from './instrument-classification';
import { toYahooSymbol } from './listing-identity';
import { annualReportingDates, isAnnualShareSpan } from './metric-provenance';
import { calculateValuation } from './valuation';
import { financialHealth } from './v10-financial-health';

const positive = (n: number | null | undefined): n is number => n != null && Number.isFinite(n) && n > 0;
const identity = (s: ResearchSnapshot) => toYahooSymbol(s.symbol.trim().toUpperCase(), s.market);

function measure(label: string, value: number | null, unit: '%' | '×' | 'pp', higher: boolean, basis = '') {
    // Use the displayed precision for ties, including ratios derived from raw amounts.
    return { label, unit, higher, basis, value: value !== null && Number.isFinite(value) ? Number(value.toFixed(2)) : null };
}

function evidence(snapshot: ResearchSnapshot, now: number) {
    const { fundamentals: f, quote, valuation: v } = snapshot;
    const sector = quote.classification?.sector?.trim();
    const industry = quote.classification?.industry?.trim();
    if (verifiedResearchInstrument(quote, now) !== 'EQUITY') return 'current equity classification required';
    if (!sector || !industry) return 'sector or industry missing';
    if (/^financial/i.test(sector) || /\b(banks?|insurance|reits?)\b|real estate investment trust/i.test(industry))
        return 'financial companies and REITs need industry-specific measures';

    const [annual, prior] = businessQuality(snapshot, now).rows;
    if (!annual || annualReportingDates(f).at(-1) !== annual.row.reportingPeriod)
        return 'latest annual date, source or currency unverified';
    const { row, income, flow, balance } = annual;
    if (row.netIncomePeriodStart && !isAnnualShareSpan(row.netIncomePeriodStart, row.reportingPeriod))
        return 'irregular fiscal period';
    const revenue = row.annualRevenue === f.annualRevenue && positive(row.annualRevenue) ? row.annualRevenue : null;
    const earnings = income === f.annualNetIncome && positive(income) ? income : null;
    const cashFlow = flow === f.freeCashFlow ? flow : null;
    const conversion = earnings && cashFlow != null
        && (row.source !== 'SEC EDGAR' || row.netIncomePeriodStart === row.cashFlowInputs?.operatingStart)
        ? cashFlow / earnings * 100 : null;
    const leverage = balance.aligned && positive(balance.cash) && balance.debt != null && balance.debt >= 0
        ? balance.debt / balance.cash : null;

    const health = financialHealth(snapshot, now);
    const previous = prior?.row.annualRevenue;
    const growth = health && revenue && positive(previous)
        && (row.comparisonRevenue === undefined || row.comparisonRevenue === previous)
        && row.revenueGrowthPercent === f.revenueGrowthPercent
        && row.revenueGrowthPercent === Number(((revenue - previous) / previous * 100).toFixed(1))
        ? row.revenueGrowthPercent : null;
    function change(label: string) {
        const metric = health?.metrics.find(item => item.label === label);
        return metric?.issue === null ? metric.change : null;
    }

    const observed = marketClockTime(quote.observedAt);
    const day = observed <= Math.min(now, marketClockTime(snapshot.fetchedAt))
        && Math.floor(now / 86_400_000) - Math.floor(observed / 86_400_000) <= 4
        ? new Date(observed).toISOString().slice(0, 10) : '';
    const shares = snapshot.market === 'US'
        ? v.secShare && v.secShare.filedDate <= day && v.secShare.reportingDate === v.shareDate
        : v.shareBasis === 'Yahoo dated ordinary shares' ? v.shareDate && v.shareDate <= day
            : v.shareBasis === 'Yahoo quote outstanding shares' && quote.sharesOutstanding === v.shareCount;
    const basis = day && day >= row.reportingPeriod && quote.currency === row.currency && v.reportingPeriod === row.reportingPeriod
        && v.source === (snapshot.market === 'US' ? 'Yahoo Finance + SEC EDGAR' : 'Yahoo Finance')
        && v.shareSource === row.source && typeof v.shareBasis === 'string' && v.shareBasis.trim()
        && shares && positive(v.shareCount) && positive(quote.price)
        && (v.shareBasis === 'Yahoo quote outstanding shares' && snapshot.market === 'MY'
            || (v.shareDate && v.shareDate <= day && !splitGap(snapshot.chart, row.currency, v.shareDate, day)))
        ? 'Quote ' + day + ' · ' + v.shareBasis : '';
    const expected = calculateValuation({ price: quote.price, shares: v.shareCount ?? null, annualRevenue: revenue,
        annualNetIncome: earnings, freeCashFlow: cashFlow, netCash: null });
    function ratio(field: 'priceEarnings' | 'priceSales' | 'freeCashFlowYieldPercent') {
        return basis && positive(v.marketCap) && v.marketCap === expected.marketCap && v[field] === expected[field]
            && (field === 'freeCashFlowYieldPercent' || positive(v[field])) ? v[field] : null;
    }

    return {
        symbol: snapshot.symbol, sector, period: row.reportingPeriod, currency: row.currency, source: row.source,
        measures: [
            measure('Price / earnings', ratio('priceEarnings'), '×', false, basis),
            measure('Price / sales', ratio('priceSales'), '×', false, basis),
            measure('Free cash flow yield', ratio('freeCashFlowYieldPercent'), '%', true, basis),
            measure('Revenue growth', growth, '%', true, health?.start),
            measure('Gross margin', revenue && row.grossMarginPercent === f.grossMarginPercent ? row.grossMarginPercent : null, '%', true),
            measure('Operating margin', revenue && row.operatingMarginPercent === f.operatingMarginPercent ? row.operatingMarginPercent : null, '%', true),
            measure('Debt / cash', leverage, '×', false, balance.debtBasis),
            measure('Cash conversion', conversion, '%', true),
            measure('Operating margin change', change('Operating margin'), 'pp', true, health?.start),
            measure('Cash conversion change', change('Cash conversion'), 'pp', true, health?.start),
        ],
    };
}

type Company = Exclude<ReturnType<typeof evidence>, string>;

export function peerPercentiles(subject: ResearchSnapshot, peers: readonly ResearchSnapshot[], sectorOnly: boolean, now: number) {
    const current = evidence(subject, now);
    if (typeof current === 'string') return current;
    const seen = new Set([identity(subject)]);
    const included: Company[] = [];
    const excluded: string[] = [];
    for (const peer of peers) {
        const key = identity(peer);
        const candidate = peer.market !== subject.market ? 'different market'
            : seen.has(key) ? 'duplicate listing' : evidence(peer, now);
        seen.add(key);
        if (typeof candidate === 'string') excluded.push(`${peer.symbol} · ${candidate}`);
        else if (sectorOnly && current.sector.toLowerCase() !== candidate.sector.toLowerCase())
            excluded.push(`${peer.symbol} · different sector (${candidate.sector})`);
        else if (candidate.period !== current.period) excluded.push(`${peer.symbol} · year ended ${candidate.period}`);
        else included.push(candidate);
    }
    const rows = current.measures.map((metric, index) => {
        const omitted: string[] = [];
        const sample: { symbol: string; value: number }[] = [];
        for (const peer of included) {
            const other = peer.measures[index];
            if (other.value === null) omitted.push(`${peer.symbol} · missing or unverified inputs`);
            else if (metric.value !== null && metric.basis !== other.basis) omitted.push(`${peer.symbol} · different basis (${other.basis})`);
            else if (metric.value !== null) sample.push({ symbol: peer.symbol, value: other.value });
        }
        const sorted = sample.map(item => item.value).sort((a, b) => a - b);
        const count = sorted.length;
        const middle = Math.floor(count / 2);
        const median = !count ? null : count % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2;
        const value = metric.value;
        const points = value === null ? 0 : sorted.reduce((sum, n) => {
            if (n === value) return sum + 0.5;
            const ahead = metric.higher ? value > n : value < n;
            return ahead ? sum + 1 : sum;
        }, 0);
        return { ...metric, sample, omitted, median, percentile: count >= 2 ? Math.round(100 * points / count) : null };
    });
    return { current, rows, excluded, included: included.length };
}
