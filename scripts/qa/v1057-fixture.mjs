import { qualityFixture } from './v1044-fixture.mjs';

export function earningsFixture(fetchedAt, market = 'US', before = false) {
    const response = qualityFixture(fetchedAt, market);
    const f = response.data.fundamentals;
    const [latest, prior, opening] = f.history;
    opening.annualRevenue = 750;
    prior.revenueGrowthPercent = 20;
    latest.revenueGrowthPercent = 11.1;
    if (before) f.history.shift();
    Object.assign(f, f.history[0]);
    return response;
}
