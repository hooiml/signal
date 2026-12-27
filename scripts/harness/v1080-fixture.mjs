import { rules, scan as marginScan } from './v1066-fixture.mjs';

export const name = 'LocalDrivers80';
export { rules };

export function scan(day) {
    const result = marginScan(day);
    const { data } = result;
    data.rankingVersion = 'fixture-v1080';
    if (day < 2) {
        // LLY was checked but absent from Trending. COST ranked with incomplete evidence.
        data.candidates = data.candidates.filter(row => row.symbol !== 'LLY');
        data.scanCoverage.checkedSymbols = data.scanCoverage.universe.filter(symbol => symbol !== 'COST');
        data.scanCoverage.partialSymbols = ['COST'];
    } else {
        data.contenders.find(row => row.symbol === 'COST').discoveryScore = 82;
    }
    return result;
}
