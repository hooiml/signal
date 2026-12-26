import { healthFixture } from './v1026-fixture.mjs';

export function peerFixture(symbol, fetchedAt) {
    const response = healthFixture(fetchedAt, 'US');
    response.data.symbol = symbol;
    response.data.quote.name = 'Fixture ' + symbol;
    Object.assign(response.data.quote.classification, { sector: 'Technology', industry: 'Test equipment' });
    return response;
}
