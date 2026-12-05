import type { DiscoveryFilterState } from '@/lib/research/discover-v9';

export type ScanList = 'trending' | 'early';
export type ScanParams = Pick<URLSearchParams, 'get'>;

const filterKeys = {
    trending: ['sector', 'lowRisk', 'hideSaved'],
    early: ['earlySector', 'earlyLowRisk', 'earlyHideSaved'],
} as const;

export function readScanFilters(params: ScanParams | undefined, list: ScanList): DiscoveryFilterState {
    const [sectorKey, riskKey, savedKey] = filterKeys[list];
    const sector = params?.get(sectorKey)?.trim();
    return {
        sector: sector && sector.length <= 80 ? sector : 'all',
        lowRiskOnly: params?.get(riskKey) === '1',
        hideSaved: params?.get(savedKey) === '1',
    };
}

export function writeScanFilters(params: URLSearchParams, list: ScanList, filters: DiscoveryFilterState) {
    const [sector, risk, saved] = filterKeys[list];
    params.delete(sector);
    params.delete(risk);
    params.delete(saved);
    if (filters.sector !== 'all') params.set(sector, filters.sector);
    if (filters.lowRiskOnly) params.set(risk, '1');
    if (filters.hideSaved) params.set(saved, '1');
}

// Carry only the two ranked lists' bounded controls across Discover tabs and Research.
export function scanControls(params: ScanParams): Record<string, string> {
    const controls = new URLSearchParams();
    writeScanFilters(controls, 'trending', readScanFilters(params, 'trending'));
    writeScanFilters(controls, 'early', readScanFilters(params, 'early'));
    if (params.get('contenders') === '1') controls.set('contenders', '1');
    return Object.fromEntries(controls);
}

export function scanReturn(params: ScanParams, market: string, ticker: string) {
    const list = params.get('fromScan');
    const scanMarket = params.get('scanMarket');
    const row = params.get('scanRow');
    if ((list !== 'trending' && list !== 'early') || (scanMarket !== 'US' && scanMarket !== 'MY')
        || !/^[A-Z0-9.-]{1,15}$/.test(ticker)) return null;
    // A ranked row is always US. A shell tab switch may open Research in either market.
    const subject = `${market}:${ticker}`;
    if (row !== null ? market !== 'US' || row !== ticker : params.get('scanFor') !== subject) return null;
    const controls = scanControls(params);
    const selected: Record<string, string> = row ? { scanRow: row } : {};
    return {
        discover: { ...controls, discover: list, market: scanMarket, ...selected },
        research: { ...controls, fromScan: list, scanMarket, ...(row ? selected : { scanFor: subject }) },
    };
}
