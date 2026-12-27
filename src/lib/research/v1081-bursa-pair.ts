import { toYahooSymbol } from './listing-identity';
import type { SecuritySearchResult } from './security-search';

export type BursaCompany = {
    readonly symbol: string;
    readonly name: string;
    readonly issuer: string;
    readonly researchSymbol?: string;
};
export type BursaPair = readonly [BursaCompany, BursaCompany];

export function isBursaCode(symbol: string) {
    return symbol.length <= 12 && /^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/.test(symbol)
        && toYahooSymbol(symbol, 'MY') === symbol + '.KL';
}

export function matchesBursaIssuer(company: BursaCompany, name: string) {
    const key = (value: string) => value.trim().toUpperCase().replace(/\s+(BERHAD|BHD)\.?$/, '');
    return [company.name, company.issuer].some(alias => key(alias) === key(name));
}

// The selection must round-trip to the exact Yahoo listing, including for saved ticker aliases.
export function bursaChoices(results: readonly SecuritySearchResult[], pair: BursaPair, examples: readonly BursaCompany[]) {
    const choices: BursaCompany[] = [];
    for (const row of results) {
        if (row.market !== 'MY' || row.instrumentType !== 'EQUITY' || !row.symbol.endsWith('.KL')
            || !row.name.trim() || results.filter(item => item.symbol === row.symbol).length !== 1) continue;
        const symbol = row.symbol.slice(0, -3);
        if (!isBursaCode(symbol) || pair.some(item => item.symbol === symbol)
            || [symbol, row.symbol].includes(row.name.trim().toUpperCase())) continue;
        const known = examples.find(item => item.symbol === symbol);
        if (known && !matchesBursaIssuer(known, row.name)) continue;
        // Comparisons use Bursa codes. Saved Research notes use the exact search ticker.
        choices.push({ ...(known ?? { symbol, name: row.name, issuer: row.name }), researchSymbol: row.symbol });
    }
    return choices;
}
