import { peerFixture } from './v1045-fixture.mjs';

export function tradeOffFixture(symbol, fetchedAt) {
    const fixture = peerFixture(symbol, fetchedAt);
    const f = fixture.data.fundamentals;
    const latest = f.history[0];
    if (symbol === '2222') latest.freeCashFlow = 60;
    if (symbol === '4444') Object.assign(latest, { operatingMarginPercent: 15, freeCashFlow: 20 });
    if (symbol === '5555') latest.reportingPeriod = '2025-05-31';
    Object.assign(f, latest);
    return fixture;
}
