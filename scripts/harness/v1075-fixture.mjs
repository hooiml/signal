import { ideaFixture } from './v1050-ideas-fixture.mjs';

export function overlappingIdeas() {
    const fixture = structuredClone(ideaFixture);
    const microsoft = fixture.data.candidates[1];
    Object.assign(microsoft, { earlyTrendStage: 'emerging', distanceFromMa50Percent: 3 });
    microsoft.valuation.guardrail = 'expensive';
    return fixture;
}
