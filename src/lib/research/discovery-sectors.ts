import type { DiscoverySymbol } from './discovery-universe';

const sectorBySymbol = {
    AAPL: 'Technology', MSFT: 'Technology', NVDA: 'Semiconductors', AMZN: 'Consumer', GOOGL: 'Communication',
    META: 'Communication', AVGO: 'Semiconductors', TSLA: 'Consumer', JPM: 'Financials', V: 'Financials',
    MA: 'Financials', UNH: 'Healthcare', XOM: 'Energy', COST: 'Consumer', HD: 'Consumer',
    NFLX: 'Communication', AMD: 'Semiconductors', CRM: 'Software', ORCL: 'Software', ADBE: 'Software',
    QCOM: 'Semiconductors', TXN: 'Semiconductors', AMAT: 'Semiconductor Equipment', LRCX: 'Semiconductor Equipment', MU: 'Semiconductors',
    SNDK: 'Data Storage', WDC: 'Data Storage', KLAC: 'Semiconductor Equipment', PANW: 'Software', CRWD: 'Software',
    NOW: 'Software', PLTR: 'Software', UBER: 'Industrials', INTC: 'Semiconductors', IBM: 'Technology',
    GE: 'Industrials', CAT: 'Industrials', GS: 'Financials', BAC: 'Financials', WMT: 'Consumer',
    MCD: 'Consumer', NKE: 'Consumer', SBUX: 'Consumer', PG: 'Consumer', KO: 'Consumer',
    PEP: 'Consumer', TGT: 'Consumer', LOW: 'Consumer', JNJ: 'Healthcare', ABBV: 'Healthcare',
    LLY: 'Healthcare', MRK: 'Healthcare', TMO: 'Healthcare', ISRG: 'Healthcare', WFC: 'Financials',
    MS: 'Financials', SCHW: 'Financials', C: 'Financials', CVX: 'Energy', COP: 'Energy',
    SLB: 'Energy', RTX: 'Industrials', HON: 'Industrials', DE: 'Industrials', UPS: 'Industrials',
    DOW: 'Materials', FCX: 'Materials', NEE: 'Utilities', DUK: 'Utilities', PLD: 'Real Estate',
    AMT: 'Real Estate', EQIX: 'Real Estate', DIS: 'Communication', TMUS: 'Communication',
} satisfies Readonly<Record<DiscoverySymbol, string>>;

const discoverySectors = new Map(Object.entries(sectorBySymbol));

export const sectorForSymbol = (symbol: string): string => discoverySectors.get(symbol) ?? 'Other';

export const sectorRelativeStrength = (
    symbol: string,
    momentum3MonthPercent: number,
    candidates: readonly { readonly symbol: string; readonly momentum3MonthPercent: number }[],
): number => {
    const sector = sectorForSymbol(symbol);
    const peers = candidates.filter((candidate) => sectorForSymbol(candidate.symbol) === sector);
    const average = peers.length === 0 ? 0 : peers.reduce((sum, candidate) => sum + candidate.momentum3MonthPercent, 0) / peers.length;
    return Number((momentum3MonthPercent - average).toFixed(1));
};
