import { sectorForSymbol } from '../research/discovery-sectors';
import { normalizeExposureSector } from '../research/market-exposure';
import type { ResearchMarket } from '../types/research';
import type { ResearchSnapshot } from '../types/research-snapshot';

export function portfolioSector(market: ResearchMarket, symbol: string, quote?: ResearchSnapshot['quote']) {
    const classification = quote?.classification;
    if (classification?.instrumentType === 'EQUITY' && classification.sector) {
        return normalizeExposureSector(classification.sector);
    }
    if (classification || market !== 'US' || (quote?.instrumentType && quote.instrumentType !== 'EQUITY')) return 'Unknown';
    // Discovery also uses industry groups. Combine only groups with an unambiguous sector.
    const group = sectorForSymbol(symbol);
    if (['Technology', 'Semiconductors', 'Semiconductor Equipment', 'Software', 'Data Storage'].includes(group)) return 'Technology';
    if (group === 'Communication') return 'Communication Services';
    return ['Financials', 'Healthcare', 'Energy', 'Industrials'].includes(group) ? group : 'Unknown';
}
