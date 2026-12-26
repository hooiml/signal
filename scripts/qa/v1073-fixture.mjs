import { ideaFixture } from './v1051-fixture.mjs';

export function annualTestFixture(fetchedAt, stage) {
    const response = ideaFixture(fetchedAt);
    const { fundamentals } = response.data;
    if (stage === 'saved') fundamentals.history.shift();
    for (const row of fundamentals.history) row.annualRevenuePeriodStart = row.netIncomePeriodStart;
    if (stage === 'missing') fundamentals.history[0].annualNetIncome = 0;
    Object.assign(fundamentals, fundamentals.history[0]);
    return response;
}
