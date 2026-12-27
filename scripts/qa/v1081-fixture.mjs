import { bursaAnnualFixture } from './v1069-fixture.mjs';

// Synthetic issuers. Use different values on each side to catch swapped columns.
const companies = {
    '9001': ['North Grid Berhad', '5347'],
    '9002': ['South Power Berhad', '6742'],
    '9011': ['Harbour Bank Berhad', '1295'],
};

export function bursaSearchFixture(query) {
    const row = (symbol, name, instrumentType = 'EQUITY') => ({
        market: 'MY', symbol: symbol + '.KL', name, exchange: 'KLS', instrumentType, sector: null, industry: null,
    });
    const data = [row('9099', 'Fixture Fund', 'ETF'), row('5347', 'Tenaga Nasional Berhad')];
    for (const [code, [name]] of Object.entries(companies)) {
        if (name.toLowerCase().includes(query.toLowerCase()) || query === code + '.KL') data.push(row(code, name));
    }
    return { success: true, data };
}

export function customBursaFixture(symbol, now) {
    const company = companies[symbol];
    if (!company) return bursaAnnualFixture(symbol, now);
    const response = bursaAnnualFixture(company[1], now);
    response.data.symbol = symbol;
    response.data.quote.name = company[0].replace('Berhad', 'Bhd.');
    return response;
}
