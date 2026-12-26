import { researchSnapshotFixture } from '../harness/research-read-fixture.mjs';

const issuers = {
    1155: 'Malayan Banking Berhad', 1295: 'PUBLIC BANK BHD',
    5347: 'Tenaga Nasional Berhad', 6742: 'YTL Power International Berhad',
    6947: 'CelcomDigi Berhad', 6012: 'Maxis Berhad',
};

export function bursaFixture(symbol, now) {
    const response = structuredClone(researchSnapshotFixture);
    const fetchedAt = new Date(now - 1_000).toISOString();
    Object.assign(response.data, { market: 'MY', symbol, fetchedAt });
    response.data.quote = {
        name: issuers[symbol], instrumentType: 'EQUITY', currency: 'MYR',
        price: symbol === '5347' ? 11.25 : 7.125, dailyChangePercent: null,
        observedAt: new Date(now - 60_000).toISOString(),
        classification: { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: null, industry: null, retrievedAt: fetchedAt },
    };
    return response;
}
