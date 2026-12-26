import type { ResearchSnapshot } from '../types/research-snapshot';
import { businessQuality } from './business-quality';
import { verifiedResearchInstrument } from './instrument-classification';
import { annualReportingDates, isAnnualShareSpan } from './metric-provenance';
import { annualShareChange } from './v10-financial-health';
import { closingBalances, comparableSalesGrowthInputs } from './v1064-working-capital';
import { researchEvidenceCutoff } from './retrieval-time';

type Annual = ReturnType<typeof businessQuality>['rows'][number];
const fields = ['assets', 'currentAssets', 'currentLiabilities', 'totalLiabilities', 'retainedEarnings',
    'inventory', 'receivables', 'longTermDebt', 'investedCapital', 'commonMarketValue', 'equityMarketValue', 'ebit',
    'effectiveTaxPercent', 'interestExpense', 'operatingCashFlow', 'incomeBasisConfirmed', 'commonEquityIssued'] as const;
type Field = typeof fields[number];
type Input = Partial<Record<Field, number>> & { reference?: string };
const operatingSectors = new Set(['Basic Materials', 'Communication Services', 'Consumer Cyclical',
    'Consumer Defensive', 'Energy', 'Healthcare', 'Industrials', 'Technology', 'Utilities']);
const manufacturers = new Set(['Auto Manufacturers', 'Farm & Heavy Construction Machinery',
    'Specialty Industrial Machinery', 'Electrical Equipment & Parts', 'Metal Fabrication']);

function suppliedDebt(item: Annual) {
    return item.balance.debtBasis === 'long-term debt' && item.balance.debt != null && item.balance.debt >= 0
        ? item.balance.debt : null;
}

function missingFields(item: Annual) {
    return fields.filter(field => {
        if (field === 'longTermDebt') return suppliedDebt(item) == null;
        if (field === 'operatingCashFlow') return !item.row.cashFlowInputs;
        return true;
    });
}

function readInput(lines: string[], items: Annual[], headings: string[]) {
    const inputs: Input[] = [];
    for (const [index, item] of items.entries()) {
        const date = item.row.reportingPeriod;
        if (lines.shift() !== headings[index]) throw new Error('Keep the original listing, currency, year ends and order.');
        const source = lines.shift();
        if (!source?.startsWith('reference=')) throw new Error(`Keep the reference line for ${date}.`);
        const reference = source.slice(10).trim();
        const input: Input = {};
        for (const key of missingFields(item)) {
            const line = lines.shift();
            if (!line?.startsWith(key + '=')) throw new Error(`Expected ${key}= for ${date}. Keep all fields in order.`);
            const raw = line.slice(key.length + 1).trim();
            if (!raw) continue;
            const value = Number(raw);
            if (!/^-?(0|[1-9]\d*)(\.\d{1,6})?$/.test(raw) || Math.abs(value) > Number.MAX_SAFE_INTEGER
                || (value < 0 && !['ebit', 'retainedEarnings', 'operatingCashFlow', 'investedCapital'].includes(key))
                || (key === 'effectiveTaxPercent' && value > 100)
                || (['incomeBasisConfirmed', 'commonEquityIssued'].includes(key) && !/^[01]$/.test(raw))
                || (['assets', 'commonMarketValue', 'equityMarketValue'].includes(key) && !value)) {
                throw new Error(`Invalid ${key} for ${date}. Check the units and range.`);
            }
            input[key] = value;
        }
        if (Object.keys(input).length || reference) {
            if (reference.length < 3 || reference.length > 160 || /[\u202a-\u202e\u2066-\u2069]/.test(reference))
                throw new Error(`Add a source reference of 3–160 characters for ${date}.`);
            input.reference = reference;
        }
        const { currentAssets, currentLiabilities, totalLiabilities, assets, inventory, receivables } = input;
        const debt = suppliedDebt(item) ?? input.longTermDebt;
        if (input.commonMarketValue && input.equityMarketValue && input.commonMarketValue > input.equityMarketValue)
            throw new Error(`Common market value exceeds total equity market value for ${date}.`);
        if ((assets != null && (currentAssets ?? 0) > assets)
            || ((inventory ?? 0) + (receivables ?? 0) > (currentAssets ?? assets ?? Infinity))
            || (totalLiabilities != null && Math.max(currentLiabilities ?? 0, debt ?? 0) > totalLiabilities)) {
            throw new Error(`Inconsistent balance sheet totals for ${date}.`);
        }
        inputs.push(input);
    }
    if (lines.length) throw new Error('Remove extra lines or reset the template.');
    return inputs;
}

function ratio(n: number | null | undefined, d: number | null | undefined) {
    return n != null && d != null && d > 0 && Number.isFinite(n / d) ? n / d : null;
}

function growth(now: number | null | undefined, before: number | null | undefined) {
    return now != null && before != null ? ratio(now - before, before) : null;
}

function aligned(item: Annual, previous?: Annual) {
    const { row } = item;
    if (row.source === 'Yahoo Finance') return true;
    const start = row.netIncomePeriodStart;
    return !!start && isAnnualShareSpan(start, row.reportingPeriod)
        && (!previous || Date.parse(start) - Date.parse(previous.row.reportingPeriod) === 86_400_000);
}

function qualityYear(snapshot: ResearchSnapshot, items: Annual[], inputs: Input[], i: number, manufacturing: boolean) {
    const current = items[i], previous = items[i + 1];
    const { row } = current, prior = previous.row;
    const a = inputs[i], b = inputs[i + 1], c = inputs[i + 2];
    const f = snapshot.fundamentals;
    const valid = aligned(current, previous);
    const priorValid = aligned(previous, items[i + 2]);
    const comparableSales = valid && priorValid && (i > 0 || row.annualRevenue === f.annualRevenue)
        && (row.comparisonRevenue === undefined || row.comparisonRevenue === prior.annualRevenue);
    const sales = valid && (i > 0 || row.annualRevenue === f.annualRevenue) && row.annualRevenue != null
        && row.annualRevenue > 0 ? row.annualRevenue : null;
    const oldSales = comparableSales && prior.annualRevenue != null && prior.annualRevenue > 0 ? prior.annualRevenue : null;
    const income = valid && a.incomeBasisConfirmed === 1 && (i > 0 || current.income === f.annualNetIncome) ? current.income : null;
    const oldIncome = priorValid && b.incomeBasisConfirmed === 1 ? previous.income : null;
    const flow = valid && (i > 0 || current.flow === f.freeCashFlow) && (row.source === 'Yahoo Finance'
        || (row.cashFlowInputs && row.cashFlowInputs.operatingStart === row.netIncomePeriodStart
            && row.cashFlowInputs.capitalExpenditure >= 0)) ? current.flow : null;
    const cfo = !valid ? null : row.cashFlowInputs
        ? flow != null ? row.cashFlowInputs.operatingCashFlow : null : a.operatingCashFlow;
    const roa = ratio(income, b.assets), oldRoa = ratio(oldIncome, c?.assets);
    const cashReturn = ratio(cfo, b.assets);
    const accruals = income != null && cfo != null ? ratio(income - cfo, b.assets) : null;
    const leverage = (item: Annual, end: Input, start?: Input) => ratio(suppliedDebt(item) ?? end.longTermDebt,
        end.assets && start?.assets ? (end.assets + start.assets) / 2 : null);
    const liquidity = (x: Input) => ratio(x.currentAssets, x.currentLiabilities);
    const higher = (n: number | null, base: number | null) => n == null || base == null ? null : n > base;
    const margin = sales && oldSales && (i > 0 || row.grossMarginPercent === f.grossMarginPercent)
        ? higher(row.grossMarginPercent, prior.grossMarginPercent) : null;
    const tests = [
        ['Positive ROA', higher(roa, 0), 'Confirmed income / opening assets > 0'],
        ['Positive cash flow', higher(cashReturn, 0), 'Operating cash flow / opening assets > 0'],
        ['Improving ROA', higher(roa, oldRoa), 'ROA exceeds prior ROA using each year’s opening assets'],
        ['Cash exceeds income', higher(cashReturn, roa), 'Operating cash flow / opening assets exceeds ROA'],
        ['Lower leverage', higher(leverage(previous, b, c), leverage(current, a, b)), 'Long-term debt / average assets fell'],
        ['Higher liquidity', higher(liquidity(a), liquidity(b)), 'Current assets / current liabilities rose'],
        ['No common equity issued', a.commonEquityIssued == null ? null : a.commonEquityIssued === 0, 'Common equity issued during the year = no'],
        ['Higher gross margin', margin, 'Reported gross profit / sales rose'],
        ['Higher turnover', higher(ratio(sales, b.assets), ratio(oldSales, c?.assets)), 'Sales / opening assets rose'],
    ] as const;
    const complete = tests.every(([, pass]) => pass != null);
    const z = manufacturing && sales && a.assets && a.currentAssets != null && a.currentLiabilities != null
        && a.retainedEarnings != null && a.ebit != null && a.equityMarketValue && a.totalLiabilities
        ? (1.2 * (a.currentAssets - a.currentLiabilities) + 1.4 * a.retainedEarnings + 3.3 * a.ebit + sales) / a.assets
            + 0.6 * a.equityMarketValue / a.totalLiabilities : null;
    const nopat = a.ebit != null && a.effectiveTaxPercent != null ? a.ebit * (1 - a.effectiveTaxPercent / 100) : null;
    const share = annualShareChange(snapshot, current, previous);
    const salesGrowth = comparableSalesGrowthInputs(row, prior, items[i + 2]?.row)
        && (i > 0 || row.annualRevenue === f.annualRevenue)
        && row.annualRevenue != null && row.annualRevenue > 0 ? growth(row.annualRevenue, prior.annualRevenue) : null;
    const inventoryGrowth = growth(a.inventory, b.inventory);
    const receivablesGrowth = growth(a.receivables, b.receivables);
    const spread = (change: number | null) => change != null && salesGrowth != null ? change - salesGrowth : null;
    const metric = (label: string, value: number | null, formula: string, gap: string, unit = '%') => ({
        label, formula, unit, value: value != null && Number.isFinite(value * 100) ? value * (unit === '%' || unit === ' pp' ? 100 : 1) : null, gap,
    });
    return {
        end: row.reportingPeriod, start: prior.reportingPeriod, opening: items[i + 2]?.row.reportingPeriod,
        tests, score: complete ? tests.filter(([, pass]) => pass).length : null,
        metrics: [
            metric('Altman Z', z, '1.2 × working capital/assets + 1.4 × retained earnings/assets + 3.3 × EBIT/assets + 0.6 × market equity/liabilities + sales/assets',
                manufacturing ? 'Needs sales, assets, current assets and liabilities, retained earnings, EBIT, market equity and positive total liabilities'
                    : 'Original model restricted to supported US manufacturing industries', ''),
            metric('ROIC', ratio(nopat, b.investedCapital), 'EBIT × (1 − tax rate) / opening invested capital', 'Needs EBIT, tax rate and positive opening capital'),
            metric('FCF yield', ratio(flow, a.commonMarketValue), 'Annual free cash flow / year-end common market value', 'Needs aligned FCF and year-end common market value'),
            metric('Interest coverage', ratio(a.ebit, a.interestExpense), 'EBIT / interest expense', 'Needs EBIT and positive interest expense', '×'),
            metric('Accruals', accruals, '(Confirmed income − operating cash flow) / opening assets', 'Needs confirmed income, aligned operating cash flow and opening assets'),
            metric('Dilution proxy', share.issue === null ? share.change / 100 : null, `Change in ${row.shareBasis ?? 'comparable'} shares / prior shares · does not establish issuance`, share.issue ?? 'Share change unavailable'),
            metric('Sales growth', salesGrowth, 'Change in revenue / prior revenue', 'Needs aligned positive sales in both years'),
            metric('Inventory growth', inventoryGrowth, 'Change in inventory / prior inventory', 'Needs inventory and positive prior inventory'),
            metric('Receivables growth', receivablesGrowth, 'Change in trade receivables / prior trade receivables', 'Needs receivables and positive prior receivables'),
            metric('Inventory vs sales', spread(inventoryGrowth), 'Inventory growth − sales growth', 'Needs both growth rates', ' pp'),
            metric('Receivables vs sales', spread(receivablesGrowth), 'Receivables growth − sales growth', 'Needs both growth rates', ' pp'),
        ],
    };
}

export function financialQuality(snapshot: ResearchSnapshot, now: number, text = '') {
    const { sector, industry } = snapshot.quote.classification ?? {};
    if (verifiedResearchInstrument(snapshot.quote, now) !== 'EQUITY' || !sector || !industry?.trim())
        return { issue: 'Financial quality needs a current equity classification, sector and industry.' } as const;
    if (!operatingSectors.has(sector) || /\b(bank(s|ing)?|insurance|financial|reit[s]?|mortgage|credit services|capital markets)\b/i.test(industry))
        return { issue: 'Financial quality excludes financial businesses, real estate and unsupported sectors.' } as const;
    const { rows } = businessQuality(snapshot, now);
    const dates = annualReportingDates(snapshot.fundamentals).reverse();
    const items: Annual[] = [];
    for (const item of rows) {
        const newer = items.at(-1)?.row;
        if (item.row.reportingPeriod !== dates[items.length] || newer?.comparableAnnual === false
            || (newer?.comparisonPeriod !== undefined && newer.comparisonPeriod !== item.row.reportingPeriod)) break;
        items.push(item);
    }
    if (items.length < 2) return { issue: 'Financial quality needs consecutive annual records in one currency from the same source.' } as const;
    const headings = items.map(({ row }) => `[${snapshot.market} ${snapshot.symbol} | ${row.currency} units | ${row.reportingPeriod}]`);
    const template = items.map((item, i) => [headings[i], 'reference=', ...missingFields(item).map(field => field + '=')].join('\n')).join('\n\n');
    let inputs: Input[] = items.map(() => ({}));
    let error = '';
    if (text.trim()) {
        try {
            if (text.length > 12000) throw new Error('Use up to 12,000 characters.');
            inputs = readInput(text.split(/\r?\n/).filter(line => line.trim()), items, headings);
        } catch (e) {
            error = e instanceof Error ? e.message : 'Invalid local figures.';
        }
    }
    const manufacturing = snapshot.market === 'US' && manufacturers.has(industry)
        && sector === (industry === 'Auto Manufacturers' ? 'Consumer Cyclical' : 'Industrials');
    const cutoff = researchEvidenceCutoff(snapshot.fetchedAt, now);
    const balances = items.map(({ row }, i) => closingBalances(row, inputs[i], cutoff ?? ''));
    const resolved = inputs.map((input, i) => ({ ...input,
        receivables: balances[i].receivables.value, inventory: balances[i].inventory.value }));
    return { issue: null, template, error, balances, references: inputs.flatMap((input, i) =>
        input.reference ? [`${items[i].row.reportingPeriod} · ${input.reference}`] : []),
        years: items.slice(0, -1).map((_, i) => qualityYear(snapshot, items, resolved, i, manufacturing)) } as const;
}
