import { scan as marginScan, rules } from './v1066-fixture.mjs';

export const name = 'LocalExits91';
export { rules };

// Two matching baselines (one partial), then a miss, a ranking exit and a gap.
export function scan(day) {
    const result = marginScan(day === 2 ? 0 : 2);
    const { data } = result;
    data.generatedAt = marginScan(day).data.generatedAt;
    if (day === 0) {
        data.scanCoverage.checkedSymbols = data.scanCoverage.universe.filter(symbol => symbol !== 'COST');
        data.scanCoverage.partialSymbols = ['COST'];
    }
    if (day === 2) data.candidates = data.candidates.filter(row => row.symbol !== 'LLY');
    return result;
}
