import { marketClockTime } from '../../src/lib/market-observation-date';
import { addUtcDays } from '../../src/lib/research/calendar-reviews';
import { DISCOVERY_RANKING_VERSION, parseDiscoverySnapshot } from '../../src/lib/research/discovery-history';

// Synthetic evidence only. A closed date must be explicit. Absent calendar entries are unknown.
export type Correction = { supersedes: string; reason: string };

// The caller scopes receipts to one session and symbol, or one capture and provider.
export function validCorrectionChain(receipts: readonly {
    version: string; receivedAt: string; correction?: Correction;
}[]) {
    const seen = new Set<string>();
    return receipts.every(({ version, receivedAt, correction }, index) => {
        const previous = receipts[index - 1];
        if (!version.trim() || seen.has(version) || !Number.isFinite(marketClockTime(receivedAt))) return false;
        seen.add(version);
        if (!previous) return correction === undefined;
        return correction?.supersedes === previous.version && !!correction.reason.trim()
            && marketClockTime(receivedAt) > marketClockTime(previous.receivedAt);
    });
}

export type FixtureBar = {
    symbol: string;
    date: string;
    close: number;
    currency: string;
    basis: string;
    vintage: string;
    receivedAt: string;
    comparable: boolean;
    correction?: Correction;
};
export type OutcomeFixture = {
    asOf: string;
    calendarVersion: string;
    arcaCore: ReadonlyMap<string, string | null>;
    bars: readonly FixtureBar[];
};

const eastern = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

function firstSession(fixture: OutcomeFixture, start: string, after = -Infinity) {
    for (let date = start; fixture.arcaCore.has(date); date = addUtcDays(date, 1)) {
        const closeAt = fixture.arcaCore.get(date);
        if (closeAt === null) continue;
        const close = marketClockTime(closeAt);
        if (!closeAt || !Number.isFinite(close) || eastern.format(close) !== date) return null;
        if (close > after) return { date, closeAt, close };
    }
    return null;
}

export function fixtureOutcome(fixture: OutcomeFixture, symbol: string, committedAt: string, days: 7 | 30) {
    const committed = marketClockTime(committedAt);
    const cutoff = marketClockTime(fixture.asOf);
    if (!(committed <= cutoff)) throw new Error('Invalid fixture cutoff or commitment');
    const entry = firstSession(fixture, eastern.format(committed), committed);
    const target = entry && addUtcDays(entry.date, days);
    const exit = target ? firstSession(fixture, target) : null;
    const context = { symbol, committedAt, asOf: fixture.asOf, days, entry, target, exit, calendarVersion: fixture.calendarVersion };
    const unavailable = (state: 'unknown-calendar' | 'immature' | 'unresolved', reason: string) =>
        ({ ...context, state, reason, returnPct: null });
    if (!fixture.calendarVersion.trim() || !entry || !exit) return unavailable('unknown-calendar', 'session evidence');
    if (exit.close > cutoff) return unavailable('immature', 'exit pending');

    // Select dates before consulting prices. Never use a later candle to fill a hole.
    // A timestamp we cannot parse must fail the receipt check, never hide a duplicate.
    const barsAt = (date: string) => fixture.bars.filter(bar => bar.symbol === symbol && bar.date === date
        && !(marketClockTime(bar.receivedAt) > cutoff))
        .sort((a, b) => marketClockTime(a.receivedAt) - marketClockTime(b.receivedAt));
    const starts = barsAt(entry.date);
    const ends = barsAt(exit.date);
    if (!starts.length || !ends.length) return unavailable('unresolved', !starts.length ? 'missing entry' : 'missing exit');
    const histories = { starts, ends };
    for (const bars of [starts, ends]) {
        if (bars.some(bar => bar.correction)) {
            if (!validCorrectionChain(bars.map(bar => ({ ...bar, version: bar.vintage }))))
                return { ...unavailable('unresolved', 'invalid price correction'), histories };
        } else if (bars.length > 1) return unavailable('unresolved', 'ambiguous price');
    }
    const start = starts[starts.length - 1];
    const end = ends[ends.length - 1];
    if (!(marketClockTime(starts[0].receivedAt) >= entry.close && marketClockTime(ends[0].receivedAt) >= exit.close))
        return unavailable('unresolved', 'invalid receipt');
    if (!start.vintage.trim() || start.vintage !== end.vintage)
        return { ...unavailable('unresolved', 'mixed or unknown vintage'), histories };
    if ([start, end].some(bar => bar.currency !== 'USD' || bar.basis !== 'regular-split-only' || !bar.comparable))
        return unavailable('unresolved', 'incomparable series');
    const returnPct = 100 * (end.close / start.close - 1);
    if (![start.close, end.close].every(price => Number.isFinite(price) && price > 0) || !Number.isFinite(returnPct))
        return unavailable('unresolved', 'invalid price');
    return { ...context, state: 'resolved' as const, reason: null, start, end, histories, returnPct };
}

// Diagnostic only. The proposed Market policy does not register Discover rankings.
export function fixtureRankings(fixture: OutcomeFixture, scan: {
    origin: string; generatedAt: string; committedAt: string; stored: unknown;
}, days: 7 | 30) {
    const snapshot = parseDiscoverySnapshot(scan.generatedAt, scan.stored);
    const scope = snapshot.scanScope;
    if (scan.origin !== 'fixture' || !(marketClockTime(scan.generatedAt) <= marketClockTime(scan.committedAt))
        || scope?.market !== 'US' || scope.rankingVersion !== DISCOVERY_RANKING_VERSION)
        throw new Error('Unmatched ranking fixture');
    const baseline = fixtureOutcome(fixture, 'VOO', scan.committedAt, days);
    const lists = (['candidates', 'earlyCandidates'] as const).map(list => {
        const candidates = snapshot[list];
        if (!candidates) return { list, rows: null, matched: null };
        const rows = candidates.map(({ symbol, rank, discoveryScore }) => {
            const covered = scope.universe.includes(symbol) && snapshot.scannedSymbols?.has(symbol)
                && snapshot.coveredSymbols?.has(symbol) && snapshot.session?.alignedSymbols.includes(symbol);
            const outcome = covered ? fixtureOutcome(fixture, symbol, scan.committedAt, days) : null;
            const relativePct = outcome?.returnPct != null && baseline.returnPct !== null
                ? outcome.returnPct - baseline.returnPct : null;
            return { symbol, rank, discoveryScore, outcome, relativePct,
                reason: !covered ? 'incomplete scan evidence' : outcome?.reason ?? baseline.reason };
        });
        return { list, rows, matched: rows.filter(row => row.relativePct !== null).length };
    });
    return { origin: 'fixture', scope, generatedAt: scan.generatedAt, baseline, lists };
}
