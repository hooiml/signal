import { peerFixture } from './v1045-fixture.mjs';
import { growthFixture } from './v1071-fixture.mjs';

export function sensitivityFixture(fetched, scenario = 'full') {
    if (scenario === 'MY') return peerFixture('2222', fetched);
    const response = growthFixture(fetched, scenario === 'short' ? 4 : 6);
    if (scenario === 'split-gap') response.data.chart.provenance.splits.coverage = null;
    return response;
}
