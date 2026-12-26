import type { ResearchSnapshot } from '../types/research-snapshot';
import { alignedBalanceSheet } from './balance-sheet';
import { businessQuality } from './business-quality';
import { verifiedResearchInstrument } from './instrument-classification';
import { toYahooSymbol } from './listing-identity';

export type PeerBenchmarkMetricKey =
    | 'revenueGrowth'
    | 'grossMargin'
    | 'operatingMargin'
    | 'debtToCash'
    | 'priceEarnings'
    | 'priceSales'
    | 'freeCashFlowYield';

export type PeerBenchmarkMetric = {
    readonly key: PeerBenchmarkMetricKey;
    readonly label: string;
    readonly subjectValue: number | null;
    readonly peerMedian: number | null;
    readonly percentile: number | null;
    readonly peerCoverage: number;
    readonly higherIsBetter: boolean;
    readonly suffix: string;
};

export type PeerBenchmarkResult = {
    readonly symbol: string;
    readonly metrics: readonly PeerBenchmarkMetric[];
    readonly peerCount: number;
};

type Definition = {
    readonly key: PeerBenchmarkMetricKey;
    readonly label: string;
    readonly higherIsBetter: boolean;
    readonly suffix: string;
    readonly read: (snapshot: ResearchSnapshot) => number | null;
};

const definitions: readonly Definition[] = [
    { key: 'revenueGrowth', label: 'Revenue growth', higherIsBetter: true, suffix: '%', read: (snapshot) => snapshot.fundamentals.revenueGrowthPercent },
    { key: 'grossMargin', label: 'Gross margin', higherIsBetter: true, suffix: '%', read: (snapshot) => snapshot.fundamentals.grossMarginPercent },
    { key: 'operatingMargin', label: 'Operating margin', higherIsBetter: true, suffix: '%', read: (snapshot) => snapshot.fundamentals.operatingMarginPercent },
    {
        key: 'debtToCash',
        label: 'Debt / cash',
        higherIsBetter: false,
        suffix: 'x',
        read: (snapshot) => {
            const balance = alignedBalanceSheet(snapshot.fundamentals);
            return balance && balance.cash > 0 ? balance.debt / balance.cash : null;
        },
    },
    { key: 'priceEarnings', label: 'Price / earnings', higherIsBetter: false, suffix: 'x', read: (snapshot) => snapshot.valuation.priceEarnings },
    { key: 'priceSales', label: 'Price / sales', higherIsBetter: false, suffix: 'x', read: (snapshot) => snapshot.valuation.priceSales },
    { key: 'freeCashFlowYield', label: 'Free cash flow yield', higherIsBetter: true, suffix: '%', read: (snapshot) => snapshot.valuation.freeCashFlowYieldPercent },
];

const median = (values: readonly number[]): number | null => {
    if (values.length === 0) return null;
    const sorted = [...values].sort((left, right) => left - right);
    const middle = Math.floor(sorted.length / 2);
    const value = sorted.length % 2 === 0
        ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
        : sorted[middle];
    return value === undefined ? null : Number(value.toFixed(2));
};

function annualMargin(snapshot: ResearchSnapshot, now: number) {
    if (verifiedResearchInstrument(snapshot.quote, now) !== 'EQUITY') return null;
    const industry = snapshot.quote.classification?.industry?.trim();
    const row = businessQuality(snapshot, now).rows[0]?.row;
    if (!industry || !row || row.annualRevenue == null || row.annualRevenue <= 0 || !Number.isFinite(row.annualRevenue)
        || row.annualRevenue !== snapshot.fundamentals.annualRevenue
        || row.operatingMarginPercent == null || !Number.isFinite(row.operatingMarginPercent)
        || row.operatingMarginPercent !== snapshot.fundamentals.operatingMarginPercent) return null;
    return { industry, period: row.reportingPeriod, source: row.source, currency: row.currency, margin: row.operatingMarginPercent };
}

export function comparablePeerMargins(subject: ResearchSnapshot, peers: readonly ResearchSnapshot[], now: number) {
    const current = annualMargin(subject, now);
    if (!current) return null;
    const seen = new Set([toYahooSymbol(subject.symbol, subject.market)]);
    const included: { symbol: string; margin: number }[] = [];
    const excluded: string[] = [];
    for (const peer of peers) {
        const identity = toYahooSymbol(peer.symbol, peer.market);
        const candidate = annualMargin(peer, now);
        const reason = peer.market !== subject.market ? 'different market'
            : seen.has(identity) ? 'duplicate listing'
            : !candidate ? 'current equity, industry or annual data unavailable'
            : current.industry.toLowerCase() !== candidate.industry.toLowerCase() ? 'different industry'
            : current.period !== candidate.period ? `year ended ${candidate.period}`
            : current.source !== candidate.source || current.currency !== candidate.currency ? 'different source or currency' : null;
        if (reason || !candidate) excluded.push(`${peer.symbol} (${reason})`);
        else {
            seen.add(identity);
            included.push({ symbol: peer.symbol, margin: candidate.margin });
        }
    }
    const peerMedian = median(included.map(peer => peer.margin));
    return { current, included, excluded, peerMedian, difference: peerMedian === null ? null : current.margin - peerMedian };
}

const percentile = (
    subject: number | null,
    peers: readonly number[],
    higherIsBetter: boolean,
): number | null => {
    if (subject === null || peers.length === 0) return null;
    const favorable = peers.filter((value) => higherIsBetter ? subject >= value : subject <= value).length;
    return Math.round((favorable / peers.length) * 100);
};

export const buildPeerBenchmark = (
    subject: ResearchSnapshot,
    peers: readonly ResearchSnapshot[],
): PeerBenchmarkResult => ({
    symbol: subject.symbol,
    peerCount: peers.length,
    metrics: definitions.map((definition) => {
        const subjectValue = definition.read(subject);
        const peerValues = peers.flatMap((peer) => {
            const value = definition.read(peer);
            return value === null || !Number.isFinite(value) ? [] : [value];
        });
        return {
            key: definition.key,
            label: definition.label,
            subjectValue: subjectValue === null ? null : Number(subjectValue.toFixed(2)),
            peerMedian: median(peerValues),
            percentile: percentile(subjectValue, peerValues, definition.higherIsBetter),
            peerCoverage: peerValues.length,
            higherIsBetter: definition.higherIsBetter,
            suffix: definition.suffix,
        };
    }),
});
