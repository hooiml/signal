import { healthFixture } from '../qa/v1026-fixture.mjs';
import { parseSecCompanyFacts, quarterFacts, source, yearEndFacts } from './v1063-fixture.mjs';

export function cashFacts(state = 'matched') {
    const facts = state === 'annual' ? yearEndFacts() : quarterFacts();
    const gaap = facts.facts['us-gaap'];
    const revenues = gaap.Revenues.units.USD;
    const cash = gaap.NetCashProvidedByUsedInOperatingActivities.units.USD;
    const income = gaap.NetIncomeLoss.units.USD;
    if (state === 'annual') {
        const [currentYear, priorYear] = revenues.slice(4, 6);
        cash.push({ ...priorYear, val: 90 });
        income.push({ ...currentYear, val: 100 }, { ...priorYear, val: 80 });
    } else {
        const prior = { ...revenues[1], start: revenues[2].start, val: 36 };
        cash.push(prior);
        income.push({ ...prior, val: 45 });
        if (state !== 'quarter-only') income.push({ ...cash[0], val: state === 'loss' ? -13 : 70 });
    }
    return facts;
}

export function cashFixture(fetchedAt, state) {
    const response = healthFixture(fetchedAt, 'US');
    const { quarterly, ...fundamentals } = parseSecCompanyFacts(cashFacts(state), source);
    Object.assign(response.data, { quarterly, fundamentals });
    return response;
}
