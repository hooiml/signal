import { fixture, rules } from './v1053-fixture.mjs';

export const name = 'LocalMargin66';
export { rules };

export function scan(day) {
    const result = structuredClone(fixture);
    const { data } = result;
    data.rankingVersion = 'fixture-v1066';
    data.generatedAt = new Date(Date.parse(data.generatedAt) + day * 86400000).toISOString();
    for (const row of [...data.candidates, ...data.emergingCandidates]) {
        const check = row.qualityCoverage.checks.find(c => c.key === 'operatingMarginPercent');
        if (row.symbol === 'LLY') check.value = [18, 19.5, 21][day];
        if (day === 2 && ['AAPL', 'NVDA', 'CAT'].includes(row.symbol)) {
            if (check.value === null) row.qualityCoverage.availableCount++;
            Object.assign(check, { value: 20, missingReason: null, reportingPeriods: ['2026-03-31'] });
            if (row.symbol === 'CAT') row.discoveryScore = 80;
        }
    }
    return result;
}
