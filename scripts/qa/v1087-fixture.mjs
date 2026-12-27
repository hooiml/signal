import { questionFixture } from './v1061-fixture.mjs';

export const reviewMarker = 'SyntheticPrivateV1087';

export function reviewFixture(fetchedAt, stage, market = 'US') {
    const response = questionFixture(fetchedAt, stage === 'amended' ? 'next' : stage, market);
    if (stage === 'amended') {
        const { fundamentals } = response.data;
        // A later reading would reverse the original revenue verdict if compared again.
        fundamentals.annualRevenue = fundamentals.history[0].annualRevenue = 900;
    }
    return response;
}
