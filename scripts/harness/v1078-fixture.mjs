import { fixture } from './v1053-fixture.mjs';

export const rules = { minScore: 80, minOperatingMargin: 19 };
export const name = 'LocalMargin78';
export const partial = 'Upcoming earnings coverage is partial. Some dates could not be checked.';

export function scan(generatedAt = fixture.data.generatedAt) {
    const result = structuredClone(fixture);
    const { data } = result;
    data.rankingVersion = 'fixture-v1078';
    data.generatedAt = generatedAt;
    data.warnings = [partial];
    for (const row of [...data.candidates, ...data.contenders, ...data.emergingCandidates, ...data.recoveryCandidates]) {
        if (!row.catalyst) continue;
        const days = row.symbol === 'LLY' ? 6 : 4;
        const date = new Date(Date.parse(generatedAt) + days * 86400000).toISOString().slice(0, 10);
        row.catalyst = row.nextEarnings = { ...row.catalyst, date };
    }
    return result;
}
