import type { BursaCompany, BursaPair } from '@/lib/research/v1081-bursa-pair';

type Selection = {
    sector: string;
    pair: BursaPair;
    ticker: string;
    early: boolean;
};

// Only same-document navigations can resolve a visit. A copied URL has no selection.
const visits = new Map<string, Selection>();

function listing({ symbol, name, issuer, researchSymbol }: BursaCompany): BursaCompany {
    return { symbol, name, issuer, ...(researchSymbol && { researchSymbol }) };
}

export function rememberBursaPair(sector: string, pair: BursaPair, index: number, early: boolean) {
    const id = crypto.getRandomValues(new Uint32Array(3)).join('-');
    const ticker = pair[index].researchSymbol ?? pair[index].symbol;
    visits.set(id, { sector, pair: [listing(pair[0]), listing(pair[1])], ticker, early });
    if (visits.size > 12) visits.delete(visits.keys().next().value!);
    return id;
}

export function bursaVisit(params: Pick<URLSearchParams, 'get' | 'getAll'>) {
    const ids = params.getAll('bursaPair');
    if (ids.length !== 1 || params.get('market') !== 'MY') return;
    const selection = visits.get(ids[0]);
    if (!selection) return;
    const view = params.get('view');
    if (view === 'discover' && params.get('discover') === 'malaysia'
        || view === 'research' && params.get('ticker') === selection.ticker && params.get('tab') !== 'watchlist') {
        return { id: ids[0], ...selection };
    }
}
