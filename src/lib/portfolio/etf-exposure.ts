import { parsePortfolioCurrency, parsePortfolioMarket, parsePortfolioSymbol, portfolioCashIdentity, portfolioImportLimits, type PortfolioReconciledHolding } from './holdings';
import type { ResearchSnapshot } from '../types/research-snapshot';

const header = 'fund_market,fund_symbol,currency,as_of,source,reference,market,symbol,weight,unit';
export const etfSample = [
    header,
    'US,DEMOETF,USD,2025-03-31,issuer,Synthetic example,US,DEMOA,12.5,pct',
    'US,DEMOETF,USD,2025-03-31,issuer,Synthetic example,MY,1234,80,pct',
    'US,DEMOETF,USD,2025-03-31,issuer,Synthetic example,UNMAPPED,CASH,5,pct',
].join('\n');

type Fund = {
    currency: string;
    source: string;
    reference: string;
    weights: Map<string, number>;
    mapped: number;
    unmapped: number;
};

export type EtfImport = {
    asOf: string;
    today: string;
    funds: Map<string, Fund>;
};

const day = 86_400_000;
const listing = (market: string, symbol: string) => parsePortfolioMarket(market) + ':' + parsePortfolioSymbol(symbol);

export function parseEtfCsv(text: string, today: string): EtfImport {
    if (new TextEncoder().encode(text).length > portfolioImportLimits.maxFileBytes) throw new Error('Choose a CSV up to 1 MB.');
    const [first, ...lines] = text.trim().split(/\r?\n/);
    if (first !== header || !lines.length) throw new Error('Use the sample CSV header and at least one holding.');
    if (lines.length > 10000) throw new Error('Import up to 10,000 rows.');
    const funds = new Map<string, Fund>();
    const seen = new Set<string>();
    let asOf = '';
    for (const [index, line] of lines.entries()) {
        try {
            const cells = line.split(',').map(cell => cell.trim());
            if (cells.length !== 10 || line.includes('"')) throw new Error('Use 10 unquoted columns.');
            const [fundMarket, symbol, ccy, date, source, reference, market, ticker, weight, unit] = cells;
            const key = listing(fundMarket, symbol);
            const currency = parsePortfolioCurrency(ccy);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
                || new Date(date).toISOString().slice(0, 10) !== date || date > today) {
                throw new Error('Use a valid non-future YYYY-MM-DD date.');
            }
            if (asOf && asOf !== date) throw new Error('Use one holdings date across all funds.');
            asOf = date;
            if (!['issuer', 'n-port'].includes(source) || !reference || reference.length > 160 || /[\r\t]/.test(reference)) {
                throw new Error('Use issuer or n-port with a source reference up to 160 characters.');
            }
            if (unit !== 'pct' || !/^\d{1,3}(\.\d{1,6})?$/.test(weight) || Number(weight) <= 0) {
                throw new Error('Use positive percentage points with up to six decimals and unit pct.');
            }
            const fund = funds.get(key) ?? { currency, source, reference, weights: new Map<string, number>(), mapped: 0, unmapped: 0 };
            if (fund.currency !== currency || fund.source !== source || fund.reference !== reference) {
                throw new Error('Conflicting currency or source for ' + key + '.');
            }
            const unmapped = market === 'UNMAPPED';
            const target = unmapped ? 'UNMAPPED:' + parsePortfolioSymbol(ticker) : listing(market, ticker);
            if (key === target) throw new Error('A fund cannot hold itself.');
            const identity = key + '/' + target;
            if (seen.has(identity)) throw new Error('Duplicate holding ' + identity + '.');
            seen.add(identity);
            // Compare totals in millionths of a percentage point, without renormalizing.
            const points = Math.round(Number(weight) * 1e6);
            if (unmapped) fund.unmapped += points;
            else {
                fund.mapped += points;
                fund.weights.set(target, Number(weight));
            }
            if (fund.mapped + fund.unmapped > 100e6) throw new Error(key + ' exceeds 100%.');
            funds.set(key, fund);
            if (funds.size > 100) throw new Error('Import up to 100 funds.');
        } catch (error) {
            throw new Error('Row ' + (index + 2) + ' · ' + (error instanceof Error ? error.message : 'Invalid holding.'));
        }
    }
    for (const fund of funds.values()) {
        fund.mapped /= 1e6;
        fund.unmapped /= 1e6;
    }
    return { asOf, today, funds };
}

export function compareEtfWeights(file: EtfImport, key: string, peer: string, earlier: EtfImport | null) {
    const fund = file.funds.get(key)!;
    const other = key !== peer ? file.funds.get(peer) : undefined;
    const previous = earlier?.funds.get(key);
    const shareClass = (row: Fund) => row.reference.match(/^S\d{9} C\d{9}(?= |$)/)?.[0];
    const identity = shareClass(fund);
    const issue = !earlier ? null
        : earlier.asOf >= file.asOf ? 'Choose an earlier holdings date.'
        : !previous ? 'Fund absent from the earlier file.'
        : previous.currency !== fund.currency ? 'Fund currency changed.'
        : previous.source !== fund.source || (fund.source === 'n-port' && (!identity || shareClass(previous) !== identity))
            ? 'Cannot verify the same SEC series and class.'
        : null;
    const prior = issue ? undefined : previous;
    const targets = new Set([...fund.weights.keys(), ...(other?.weights.keys() ?? []), ...(prior?.weights.keys() ?? [])]);
    let overlap = 0;
    let shared = 0;
    const rows = Array.from(targets, target => {
        const current = fund.weights.get(target);
        const before = prior?.weights.get(target);
        const across = other?.weights.get(target);
        const common = current !== undefined && across !== undefined ? Math.min(current, across) : null;
        if (common !== null) {
            shared++;
            overlap += Math.round(common * 1e6);
        }
        const change = before !== undefined && current !== undefined ? Number((current - before).toFixed(6)) : null;
        return { target, current, before, across, common, change };
    });
    rows.sort((a, b) => (b.common ?? 0) - (a.common ?? 0)
        || Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0)
        || (b.current ?? 0) - (a.current ?? 0) || a.target.localeCompare(b.target));
    return { fund, other, prior, issue, rows, shared, overlap: overlap / 1e6 };
}

type Leg = { key: string; percent: number; date: string | null; value: number | null; issue: string | null };
type Exposure = { target: string; via: Leg[] };

function priceLeg(key: string, position: PortfolioReconciledHolding, file: EtfImport): Leg {
    const { marketValue, quoteObservedAt, unpricedReason } = position;
    const date = quoteObservedAt ? new Date(quoteObservedAt).toISOString().slice(0, 10) : null;
    const issue = unpricedReason ? {
        'unmatched-listing': 'No saved match',
        'missing-quote': 'Price unavailable',
        'currency-mismatch': 'Currency mismatch',
        'missing-currency': 'Currency unavailable',
    }[unpricedReason]
        : marketValue === null || !Number.isFinite(marketValue) ? 'Missing price'
        : !date ? 'Undated price'
        : date < file.asOf || date > file.today ? 'Incompatible price date'
        : Date.parse(file.today) - Date.parse(date) > 4 * day ? 'Stale price'
        : null;
    return { key, percent: 100, date, issue, value: issue ? null : marketValue };
}

export function etfAccounts(positions: readonly PortfolioReconciledHolding[]) {
    const groups = new Map<string, PortfolioReconciledHolding[]>();
    const labels = new Map<string, string>();
    for (const row of positions) {
        const identity = portfolioCashIdentity(row.holding);
        const label = labels.get(identity) ?? row.holding.accountLabel + ' · ' + row.holding.currency;
        labels.set(identity, label);
        const group = groups.get(label) ?? [];
        group.push(row);
        groups.set(label, group);
    }
    return groups;
}

// One account and currency at a time. Only the first layer is expanded.
export function buildEtfExposure(file: EtfImport, positions: readonly PortfolioReconciledHolding[],
    quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>) {
    const stale = Date.parse(file.today) - Date.parse(file.asOf) > 90 * day;
    const exposures = new Map<string, Exposure>();
    const direct = new Map<string, Leg>();
    const matched = new Map<string, Leg>();
    const unheld = new Set(file.funds.keys());
    const issues: string[] = [];
    for (const position of positions) {
        const { market, symbol, currency } = position.holding;
        if (portfolioCashIdentity(position.holding) !== portfolioCashIdentity(positions[0].holding)) {
            throw new Error('Select one account and currency.');
        }
        const key = market + ':' + symbol;
        unheld.delete(key);
        const fund = file.funds.get(key);
        const quote = quotes?.get(key);
        const type = quote?.classification?.instrumentType ?? quote?.instrumentType;
        const leg = priceLeg(key, position, file);
        // A held ETF can itself be a constituent. Keep it as a direct listing
        // without expanding its indirect position through the second fund.
        direct.set(key, leg);
        if (!fund) {
            if (type === 'ETF') issues.push(key + ' · Missing fund holdings');
            continue;
        }
        if (fund.currency !== currency || (type && type !== 'ETF')) {
            issues.push(key + (fund.currency !== currency ? ' · Fund currency mismatch' : ' · Conflicting instrument type'));
            continue;
        }
        matched.set(key, leg);
        for (const [target, percent] of fund.weights) {
            const row = exposures.get(target) ?? { target, via: [] as Leg[] };
            row.via.push({ ...leg, percent, value: stale || leg.value === null ? null : leg.value * percent / 100 });
            exposures.set(target, row);
        }
    }
    for (const key of unheld) issues.push(key + ' · Not held here');
    const rows = Array.from(exposures.values(), row => {
        const held = direct.get(row.target);
        const legs = held ? [held, ...row.via] : row.via;
        const mixedDates = new Set(legs.map(leg => leg.date).filter(Boolean)).size > 1;
        const indirect = row.via.some(leg => leg.value === null) || new Set(row.via.map(leg => leg.date)).size > 1
            ? null : row.via.reduce((sum, leg) => sum + leg.value!, 0);
        const total = mixedDates || indirect === null || held?.value === null ? null : indirect + (held?.value ?? 0);
        return { ...row, direct: held, mixedDates, indirect, total };
    });
    rows.sort((a, b) => Number(!!b.direct) - Number(!!a.direct) || (b.total ?? -1) - (a.total ?? -1) || a.target.localeCompare(b.target));
    return { stale, matched, issues, rows };
}
