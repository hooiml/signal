import { unstable_cache } from 'next/cache';
import { parseMarketReportDate } from '../market-observation-date';
import { isAnnualFactDuration } from './metric-provenance';
import type { AnnualCashFlowInputs, AnnualCurrencyMismatch, ResearchFundamentalPeriod, ResearchFundamentalProvenance } from '../types/research-snapshot';

type SecFundamentals = {
    readonly metricProvenance: ResearchFundamentalProvenance;
    readonly revenueGrowthPercent: number | null;
    readonly grossMarginPercent: number | null;
    readonly operatingMarginPercent: number | null;
    readonly freeCashFlow: number | null;
    readonly debt: number | null;
    readonly cash: number | null;
    readonly shares: number | null;
    readonly annualRevenue: number | null;
    readonly annualNetIncome: number | null;
    readonly reportingPeriod: string | null;
    readonly shareChangePercent: number | null;
    readonly source: 'SEC EDGAR';
    readonly history: readonly ResearchFundamentalPeriod[];
    readonly annualCurrencyMismatches?: readonly AnnualCurrencyMismatch[];
};

type FactValue = { readonly value: number; readonly start: string | null; readonly end: string; readonly filed: string; readonly form: string; readonly fiscalPeriod: string };

const objectValue = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;

const factValues = (facts: Record<string, unknown>, names: readonly string[], unit: string): FactValue[] => {
    const values: FactValue[] = [];
    for (const name of names) {
        const concept = objectValue(facts[name]);
        const units = objectValue(concept?.units);
        const entries = units?.[unit];
        if (!Array.isArray(entries)) continue;
        values.push(...entries.flatMap((entry): FactValue[] => {
            const item = objectValue(entry);
            const value = item?.val;
            const end = item?.end;
            const filed = item?.filed;
            const form = item?.form;
            const fiscalPeriod = item?.fp;
            const start = typeof item?.start === 'string' ? item.start : null;
            return typeof value === 'number' && Number.isFinite(value) && typeof end === 'string' && typeof filed === 'string' && typeof form === 'string' && typeof fiscalPeriod === 'string'
                ? [{ value, start, end, filed, form, fiscalPeriod }]
                : [];
        }));
    }
    return values;
};

const isAnnualFiling = (item: FactValue) => (item.form === '10-K' || item.form === '20-F') && item.fiscalPeriod === 'FY';
const isAnnualDuration = (item: FactValue) => isAnnualFactDuration(item.start, item.end);

const latestFact = (values: readonly FactValue[]): FactValue | null =>
    [...values].sort((left, right) => right.end.localeCompare(left.end) || right.filed.localeCompare(left.filed))[0] ?? null;

const annualPair = (values: readonly FactValue[], durationOnly = true): readonly [FactValue, FactValue] | null => {
    const annual = values.filter((item) => isAnnualFiling(item) && (!durationOnly || item.start === null || isAnnualDuration(item)));
    const byEnd = new Map<string, FactValue>();
    for (const item of annual) if (!byEnd.has(item.end) || (byEnd.get(item.end)?.filed ?? '') < item.filed) byEnd.set(item.end, item);
    const sorted = [...byEnd.values()].sort((left, right) => right.end.localeCompare(left.end));
    return sorted.length >= 2 ? [sorted[0], sorted[1]] : null;
};

const ratio = (numerator: number | null, denominator: number | null) =>
    numerator === null || denominator === null || denominator === 0 ? null : Number(((numerator / denominator) * 100).toFixed(1));

const change = (current: number | null, previous: number | null) =>
    current === null || previous === null || previous === 0
        ? null
        : Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));

const annualByEnd = (values: readonly FactValue[], durationOnly: boolean) => {
    const byEnd = new Map<string, FactValue>();
    for (const item of values.filter((value) => isAnnualFiling(value) && (!durationOnly || isAnnualDuration(value)))) {
        if (!byEnd.has(item.end) || (byEnd.get(item.end)?.filed ?? '') < item.filed) byEnd.set(item.end, item);
    }
    return byEnd;
};

const periodValue = (values: ReadonlyMap<string, FactValue>, period: string) =>
    values.get(period)?.value ?? null;

const netIncomeConcepts = ['NetIncomeLoss', 'ProfitLoss'];
const operatingCashConcepts = ['NetCashProvidedByUsedInOperatingActivities'];
const capexConcepts = ['PaymentsToAcquirePropertyPlantAndEquipment'];
type AnnualFact = FactValue & { readonly start: string };

// Keep the latest annual filing for each currency and exact fiscal duration.
const annualMonetaryFacts = (facts: Record<string, unknown>, concepts: readonly string[]) => {
    const currencies = new Set(concepts.flatMap(name => Object.keys(objectValue(objectValue(facts[name])?.units) ?? {}))
        .filter(unit => /^[A-Z]{3}$/.test(unit)));
    const byDuration = new Map<string, Map<string, AnnualFact>>();
    for (const currency of currencies) {
        for (const fact of factValues(facts, concepts, currency)) {
            const start = parseMarketReportDate(fact.start);
            if (!isAnnualFiling(fact) || !start || !parseMarketReportDate(fact.end)
                || !parseMarketReportDate(fact.filed) || !isAnnualDuration(fact)) continue;
            const duration = `${fact.start}/${fact.end}`;
            const byCurrency = byDuration.get(duration) ?? new Map<string, AnnualFact>();
            const prior = byCurrency.get(currency);
            if (!prior || prior.filed < fact.filed) byCurrency.set(currency, { ...fact, start });
            byDuration.set(duration, byCurrency);
        }
    }
    return byDuration;
};

type DatedValue = { readonly value: number; readonly filed: string };
const keepLatest = <T extends DatedValue>(periods: Map<string, Map<string, T>>, end: string, currency: string, reading: T) => {
    const byCurrency = periods.get(end) ?? new Map<string, T>();
    const prior = byCurrency.get(currency);
    if (!prior || prior.filed < reading.filed) byCurrency.set(currency, reading);
    periods.set(end, byCurrency);
};

const cashFlowInputs = (operating: AnnualFact, capital: AnnualFact): AnnualCashFlowInputs => ({
    operatingStart: operating.start, capitalStart: capital.start,
    operatingCashFlow: operating.value, capitalExpenditure: capital.value,
});

const annualCashFlows = (facts: Record<string, unknown>) => {
    const cashByEnd = new Map<string, Map<string, DatedValue & { inputs: AnnualCashFlowInputs }>>();
    const splitUnitsByEnd = new Map<string, Set<string>>();
    const operatingByDuration = annualMonetaryFacts(facts, operatingCashConcepts);
    const capexByDuration = annualMonetaryFacts(facts, capexConcepts);
    for (const [duration, operatingCash] of operatingByDuration) {
        const capex = capexByDuration.get(duration);
        if (!capex) continue;
        for (const [currency, operating] of operatingCash) {
            const expenditure = capex.get(currency);
            if (!expenditure) continue;
            const value = operating.value - expenditure.value;
            if (Number.isFinite(value)) keepLatest(cashByEnd, operating.end, currency, {
                value, inputs: cashFlowInputs(operating, expenditure),
                filed: operating.filed > expenditure.filed ? operating.filed : expenditure.filed,
            });
        }
        const units = new Set([...operatingCash.keys(), ...capex.keys()]);
        if (units.size > 1) {
            const end = duration.split('/')[1];
            splitUnitsByEnd.set(end, new Set([...(splitUnitsByEnd.get(end) ?? []), ...units]));
        }
    }

    // Only describe a period conflict when both annual USD inputs were actually reported.
    const usdByEnd = (durations: typeof operatingByDuration) => {
        const byEnd = new Map<string, AnnualFact>();
        for (const currencies of durations.values()) {
            const fact = currencies.get('USD');
            if (!fact) continue;
            const prior = byEnd.get(fact.end);
            if (!prior || prior.filed < fact.filed) byEnd.set(fact.end, fact);
        }
        return byEnd;
    };
    const usdCapital = usdByEnd(capexByDuration);
    const mismatchedStarts = new Map<string, AnnualCashFlowInputs>();
    for (const [end, operating] of usdByEnd(operatingByDuration)) {
        const capital = usdCapital.get(end);
        if (!cashByEnd.get(end)?.has('USD') && capital && operating.start !== capital.start)
            mismatchedStarts.set(end, cashFlowInputs(operating, capital));
    }
    return { cashByEnd, splitUnitsByEnd, mismatchedStarts };
};

const supplementalAnnualCurrency = (facts: Record<string, unknown>, { cashByEnd, splitUnitsByEnd }: ReturnType<typeof annualCashFlows>, sourceUrl?: string): AnnualCurrencyMismatch[] => {
    const incomeByEnd = new Map<string, Map<string, DatedValue>>();
    for (const byCurrency of annualMonetaryFacts(facts, netIncomeConcepts).values()) {
        for (const [currency, fact] of byCurrency) keepLatest(incomeByEnd, fact.end, currency, fact);
    }
    const observations: AnnualCurrencyMismatch[] = [];
    const add = (reportingPeriod: string, field: AnnualCurrencyMismatch['field'], currency: string, value: number | null, inputs?: AnnualCashFlowInputs) => {
        observations.push({ reportingPeriod, field, currency, value, ...(sourceUrl && { sourceUrl }), ...(inputs && { cashFlowInputs: inputs }) });
    };
    for (const [field, periods] of [['annualNetIncome', incomeByEnd], ['freeCashFlow', cashByEnd]] as const) {
        for (const [end, byCurrency] of periods) {
            if (byCurrency.has('USD')) continue;
            for (const [currency, reading] of byCurrency) {
                const inputs = field === 'freeCashFlow' ? cashByEnd.get(end)?.get(currency)?.inputs : undefined;
                add(end, field, currency, reading.value, inputs);
            }
        }
    }
    for (const [end, currencies] of splitUnitsByEnd) {
        if (cashByEnd.has(end)) continue;
        for (const currency of currencies) add(end, 'freeCashFlow', currency, null);
    }
    return observations.sort((a, b) => b.reportingPeriod.localeCompare(a.reportingPeriod) || a.currency.localeCompare(b.currency)).slice(0, 10);
};

const totalDebt = (facts: Record<string, unknown>): { value: number | null; periods: readonly string[] } => {
    const current = latestFact(factValues(facts, ['LongTermDebtCurrent', 'LongTermDebtAndFinanceLeaseObligationsCurrent'], 'USD'));
    const noncurrent = latestFact(factValues(facts, ['LongTermDebtNoncurrent', 'LongTermDebtAndFinanceLeaseObligationsNoncurrent'], 'USD'));
    if (current && noncurrent) return { value: current.value + noncurrent.value, periods: [...new Set([current.end, noncurrent.end])].sort() };
    const total = latestFact(factValues(facts, ['LongTermDebtAndFinanceLeaseObligations', 'LongTermDebt'], 'USD'));
    return { value: total?.value ?? null, periods: total ? [total.end] : [] };
};

export const parseSecCompanyFacts = (payload: unknown, sourceUrl?: string): SecFundamentals => {
    const root = objectValue(payload);
    const facts = objectValue(root?.facts);
    const usGaap = objectValue(facts?.['us-gaap']);
    if (!usGaap) throw new Error('SEC EDGAR returned an invalid company facts response.');
    const revenue = factValues(usGaap, ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet'], 'USD');
    const debt = totalDebt(usGaap);
    const shares = factValues(usGaap, ['EntityCommonStockSharesOutstanding', 'CommonStockSharesOutstanding'], 'shares');
    const sharePair = annualPair(shares, false);
    const latestShares = latestFact(shares);
    const latestCash = latestFact(factValues(usGaap, ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'], 'USD'));
    const revenueByPeriod = annualByEnd(revenue, true);
    const grossProfitByPeriod = annualByEnd(factValues(usGaap, ['GrossProfit'], 'USD'), true);
    const operatingIncomeByPeriod = annualByEnd(factValues(usGaap, ['OperatingIncomeLoss'], 'USD'), true);
    const netIncomeByPeriod = annualByEnd(factValues(usGaap, netIncomeConcepts, 'USD'), true);
    const cashFlows = annualCashFlows(usGaap);
    const debtCurrentByPeriod = annualByEnd(factValues(usGaap, ['LongTermDebtCurrent', 'LongTermDebtAndFinanceLeaseObligationsCurrent'], 'USD'), false);
    const debtNoncurrentByPeriod = annualByEnd(factValues(usGaap, ['LongTermDebtNoncurrent', 'LongTermDebtAndFinanceLeaseObligationsNoncurrent'], 'USD'), false);
    const debtTotalByPeriod = annualByEnd(factValues(usGaap, ['LongTermDebtAndFinanceLeaseObligations', 'LongTermDebt'], 'USD'), false);
    const cashByPeriod = annualByEnd(factValues(usGaap, ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'], 'USD'), false);
    const sharesByPeriod = annualByEnd(shares, false);
    const revenuePeriods = [...revenueByPeriod.keys()].sort((left, right) => right.localeCompare(left)).slice(0, 5);
    const history = revenuePeriods.map((reportingPeriod, index): ResearchFundamentalPeriod => {
        const annualRevenue = periodValue(revenueByPeriod, reportingPeriod);
        const previousPeriod = revenuePeriods[index + 1] ?? null;
        const usdCash = cashFlows.cashByEnd.get(reportingPeriod)?.get('USD');
        const inputs = usdCash?.inputs ?? cashFlows.mismatchedStarts.get(reportingPeriod);
        const debtCurrent = periodValue(debtCurrentByPeriod, reportingPeriod);
        const debtNoncurrent = periodValue(debtNoncurrentByPeriod, reportingPeriod);
        const debtFallback = periodValue(debtTotalByPeriod, reportingPeriod);
        const sharesValue = periodValue(sharesByPeriod, reportingPeriod);
        return {
            reportingPeriod,
            ...(sourceUrl && { sourceUrl }),
            currency: 'USD',
            source: 'SEC EDGAR',
            annualRevenue,
            revenueGrowthPercent: change(annualRevenue, previousPeriod ? periodValue(revenueByPeriod, previousPeriod) : null),
            grossMarginPercent: ratio(periodValue(grossProfitByPeriod, reportingPeriod), annualRevenue),
            operatingMarginPercent: ratio(periodValue(operatingIncomeByPeriod, reportingPeriod), annualRevenue),
            annualNetIncome: periodValue(netIncomeByPeriod, reportingPeriod),
            freeCashFlow: usdCash?.value ?? null,
            ...(inputs && { cashFlowInputs: inputs }),
            debt: debtCurrent !== null && debtNoncurrent !== null ? debtCurrent + debtNoncurrent : debtFallback,
            cash: periodValue(cashByPeriod, reportingPeriod),
            shares: sharesValue,
            shareChangePercent: change(sharesValue, previousPeriod ? periodValue(sharesByPeriod, previousPeriod) : null),
        };
    });
    // Income-statement and cash-flow figures all come from the latest annual revenue period.
    // A metric missing from that period stays unavailable rather than borrowing an older year.
    const current = history[0] ?? null;
    const annualCurrencyMismatches = supplementalAnnualCurrency(usGaap, cashFlows, sourceUrl);
    return {
        metricProvenance: {
            debt: { reportingPeriods: debt.periods, currency: 'USD' },
            cash: { reportingPeriods: latestCash ? [latestCash.end] : [], currency: 'USD' },
            shares: { reportingPeriods: latestShares ? [latestShares.end] : [], currency: null },
            shareChange: { reportingPeriods: sharePair ? [sharePair[1].end, sharePair[0].end] : [], currency: null },
        },
        revenueGrowthPercent: current?.revenueGrowthPercent ?? null,
        grossMarginPercent: current?.grossMarginPercent ?? null,
        operatingMarginPercent: current?.operatingMarginPercent ?? null,
        freeCashFlow: current?.freeCashFlow ?? null,
        debt: debt.value,
        cash: latestCash?.value ?? null,
        shares: latestShares?.value ?? null,
        annualRevenue: current?.annualRevenue ?? null,
        annualNetIncome: current?.annualNetIncome ?? null,
        reportingPeriod: current?.reportingPeriod ?? null,
        shareChangePercent: sharePair === null || sharePair[1].value === 0 ? null : Number((((sharePair[0].value - sharePair[1].value) / Math.abs(sharePair[1].value)) * 100).toFixed(1)),
        source: 'SEC EDGAR',
        history,
        ...(annualCurrencyMismatches.length && { annualCurrencyMismatches }),
    };
};

export const getConfiguredSecHeaders = (): Readonly<Record<string, string>> => {
    const userAgent = process.env.SEC_USER_AGENT?.trim() ?? '';
    if (userAgent.length < 8 || userAgent.length > 200 || (!userAgent.includes('@') && !/^https?:\/\//i.test(userAgent))) {
        throw new Error('SEC discovery is unavailable until SEC_USER_AGENT identifies the operator and contact.');
    }
    return { Accept: 'application/json', 'User-Agent': userAgent };
};

export const parseSecTickerMapping = (payload: unknown, symbol: string): { readonly cik: string; readonly title: string } => {
    const tickers = objectValue(payload);
    const match = Object.values(tickers ?? {}).map(objectValue).find((item) =>
        typeof item?.ticker === 'string' && item.ticker.toUpperCase() === symbol.toUpperCase());
    if (!match || typeof match.cik_str !== 'number' || !Number.isInteger(match.cik_str) || match.cik_str <= 0) {
        throw new Error(`SEC has no CIK mapping for ${symbol}.`);
    }
    return {
        cik: Math.trunc(match.cik_str).toString().padStart(10, '0'),
        title: typeof match.title === 'string' && match.title.trim() ? match.title.trim().slice(0, 200) : symbol.toUpperCase(),
    };
};

const companyFactsUrl = (cik: string) => `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`;

export const fetchSecCompanyFactsDocument = async (symbol: string): Promise<{
    readonly cik: string;
    readonly title: string;
    readonly payload: unknown;
}> => {
    const headers = getConfiguredSecHeaders();
    const tickersResponse = await fetch('https://www.sec.gov/files/company_tickers.json', { headers, next: { revalidate: 86400 }, redirect: 'error', signal: AbortSignal.timeout(8_000) });
    if (!tickersResponse.ok) throw new Error(`SEC ticker lookup failed (${tickersResponse.status}).`);
    const { cik, title } = parseSecTickerMapping(await tickersResponse.json(), symbol);
    const factsResponse = await fetch(companyFactsUrl(cik), { headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8_000) });
    if (!factsResponse.ok) throw new Error(`SEC company facts request failed (${factsResponse.status}).`);
    return { cik, title, payload: await factsResponse.json() };
};

const fetchAndNormalizeSecFundamentals = async (symbol: string): Promise<SecFundamentals> => {
    const document = await fetchSecCompanyFactsDocument(symbol);
    return parseSecCompanyFacts(document.payload, companyFactsUrl(document.cik));
};

export const fetchSecFundamentals = unstable_cache(
    fetchAndNormalizeSecFundamentals,
    ['sec-fundamentals-v5-cash-flow-periods'],
    { revalidate: 21600 },
);
