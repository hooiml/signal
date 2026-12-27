import { unstable_cache } from 'next/cache';
import { parseMarketReportDate } from '../market-observation-date';
import { researchBalanceConcepts, secClassIssuers, secShareConcepts, type SecClassSymbol } from '../types/research-snapshot';
import type { ResearchBalanceFact, ResearchBalanceSheet, SecShareProvenance } from '../types/research-snapshot';
import { resolveSecBalanceSheet } from './balance-sheet';
import { annualWorkingCapital, closingConcepts } from './v1064-working-capital';
import { capexConcepts, isEntityWide, netIncomeConcepts, noncontrollingConcepts, operatingCashConcepts, revenueConcepts, shareholderIncome } from './sec-financial-facts';
import { isAnnualFactDuration, isAnnualShareSpan, isSecAnnualShareFilingForm, isSecShareCount, isSecShareFilingForm } from './metric-provenance';
import type { AnnualCashFlowInputs, AnnualCurrencyMismatch, FiveYearIncomeBase, ResearchFundamentalPeriod, ResearchFundamentalProvenance } from '../types/research-snapshot';

import { latestSecQuarter, secQuarterFacts } from './v1063-quarterly';
import { parseQuarterlyTrend } from './v1082-quarterly-trend';
import type { ResearchQuarterly, ResearchQuarterlyTrend } from '../types/research-snapshot';

type SecFundamentals = {
    readonly quarterly?: ResearchQuarterly;
    readonly quarterlyTrend?: ResearchQuarterlyTrend;
    readonly balanceSheet: ResearchBalanceSheet;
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
    readonly fiveYearIncomeBase?: FiveYearIncomeBase;
    readonly annualCurrencyMismatches?: readonly AnnualCurrencyMismatch[];
};

type FactValue = {
    readonly value: number;
    readonly concept: string;
    readonly start: string | null;
    readonly instant: boolean;
    readonly end: string;
    readonly filed: string;
    readonly form: string;
    readonly accession: string | null;
    readonly fiscalPeriod: string;
    readonly entityWide: boolean;
};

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
            const fiscalPeriod = typeof item?.fp === 'string' ? item.fp : '';
            const start = typeof item?.start === 'string' ? item.start : null;
            const accession = typeof item?.accn === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(item.accn) ? item.accn : null;
            // Company Facts is entity-wide. Ignore explicitly dimensional observations if supplied.
            const entityWide = isEntityWide(item);
            if (unit !== 'shares' && start && item?.accn != null && !accession) return [];
            return typeof value === 'number' && Number.isFinite(value) && typeof end === 'string' && typeof filed === 'string' && typeof form === 'string'
                ? [{ value, concept: name, start, instant: item?.start == null, end, filed, form, accession, fiscalPeriod, entityWide }]
                : [];
        }));
    }
    return values;
};

type ShareFact = {
    readonly value: number;
    readonly priority: number;
    readonly fiscalPeriod: string;
    readonly provenance: SecShareProvenance & typeof secShareConcepts[number];
};

const readShareFacts = (facts: Record<string, unknown>, sourceUrl?: string): ShareFact[] =>
    secShareConcepts.flatMap((definition, priority) => {
        const namespace = objectValue(facts[definition.namespace]) ?? {};
        return factValues(namespace, [definition.concept], 'shares').flatMap((fact): ShareFact[] => {
            const { value, start, end, filed, form, accession, fiscalPeriod } = fact;
            if (!accession || !fact.entityWide || !isSecShareCount(value)
                || !parseMarketReportDate(filed) || !parseMarketReportDate(end, filed) || !isSecShareFilingForm(form)) return [];
            if (definition.basis === 'outstanding' ? !fact.instant
                : !start || !parseMarketReportDate(start) || !isAnnualShareSpan(start, end)) return [];
            return [{
                value, priority, fiscalPeriod,
                provenance: {
                    ...definition, source: 'SEC EDGAR', unit: 'shares', reportingDate: end,
                    ...(start && { periodStart: start }),
                    filedDate: filed, form, accession, ...(sourceUrl && { sourceUrl }),
                },
            }];
        });
    });

function selectShareFact(facts: readonly ShareFact[]): ShareFact | null {
    const byEvidence = (left: ShareFact, right: ShareFact): number =>
        right.provenance.reportingDate.localeCompare(left.provenance.reportingDate)
        || left.priority - right.priority
        || right.provenance.filedDate.localeCompare(left.provenance.filedDate);
    const [latest, ...remaining] = [...facts].sort((left, right) => byEvidence(left, right)
        || right.provenance.accession.localeCompare(left.provenance.accession)
        || left.provenance.form.localeCompare(right.provenance.form));
    // A conflicting observation at the best date, concept and filing day cannot establish the count.
    if (!latest || remaining.some(fact => byEvidence(latest, fact) === 0
        && (fact.value !== latest.value || fact.provenance.periodStart !== latest.provenance.periodStart))) return null;
    return latest;
}

const annualShareFact = (facts: readonly ShareFact[], reportingPeriod: string) =>
    selectShareFact(facts.filter(({ fiscalPeriod, provenance }) => fiscalPeriod === 'FY'
        && isSecAnnualShareFilingForm(provenance.form) && provenance.reportingDate === reportingPeriod
        && (provenance.basis === 'diluted average' || provenance.concept === 'CommonStockSharesOutstanding')));

const comparableAnnualShares = (current: ShareFact | null, previous: ShareFact | null): previous is ShareFact => {
    return !!current && !!previous && current.provenance.basis === previous.provenance.basis
        && isAnnualShareSpan(previous.provenance.reportingDate, current.provenance.reportingDate);
};

const ratio = (numerator: number | null, denominator: number | null) =>
    numerator === null || denominator === null || denominator === 0 ? null : Number(((numerator / denominator) * 100).toFixed(1));

const change = (current: number | null, previous: number | null) =>
    current === null || previous === null || previous === 0
        ? null
        : Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));

type AnnualFact = FactValue & { readonly start: string };
type RevenuePeriods = ReadonlyMap<string, AnnualFact | null>;

// Legacy inputs without accession metadata can only match other unkeyed inputs.
const sameFiling = (a: AnnualFact, b: AnnualFact) => a.accession === b.accession && a.form === b.form
    && (!a.accession || a.filed === b.filed);

const durationKey = (fact: AnnualFact) => `${fact.start}/${fact.end}`;

// Select the latest filing first, then the most inclusive supported concept.
// Preserve an ambiguous fiscal end as a gap instead of silently backdating it.
function annualFacts(facts: Record<string, unknown>, concepts: readonly string[], currency: string, revenue?: RevenuePeriods) {
    const groups = new Map<string, AnnualFact[]>();
    for (const fact of factValues(facts, concepts, currency)) {
        const start = parseMarketReportDate(fact.start);
        if (!fact.entityWide || fact.fiscalPeriod !== 'FY' || !/^(10-K|20-F|40-F)(\/A)?$/.test(fact.form)
            || !start || !parseMarketReportDate(fact.filed) || !parseMarketReportDate(fact.end, fact.filed)
            || !isAnnualFactDuration(start, fact.end) || Date.parse(fact.end) - Date.parse(start) > 430 * 86_400_000) continue;
        const reading = { ...fact, start };
        const anchor = currency === 'USD' ? revenue?.get(fact.end) : null;
        if (anchor && !sameFiling(reading, anchor)) continue;
        const key = revenue ? durationKey(reading) : fact.end;
        const group = groups.get(key) ?? [];
        group.push(reading);
        groups.set(key, group);
    }
    const selected = new Map<string, AnnualFact | null>();
    for (const [key, group] of groups) {
        const [best, ...others] = group.sort((a, b) => b.filed.localeCompare(a.filed)
            || concepts.indexOf(a.concept) - concepts.indexOf(b.concept));
        const conflict = others.some(other => other.filed === best.filed && other.concept === best.concept
            && (other.value !== best.value || other.start !== best.start || !sameFiling(best, other)));
        selected.set(key, conflict ? null : best);
    }
    return selected;
}

// Keep the latest annual filing for each currency and exact fiscal duration.
const annualMonetaryFacts = (facts: Record<string, unknown>, concepts: readonly string[], revenue: RevenuePeriods) => {
    const currencies = new Set(concepts.flatMap(name => Object.keys(objectValue(objectValue(facts[name])?.units) ?? {}))
        .filter(unit => /^[A-Z]{3}$/.test(unit)));
    const byDuration = new Map<string, Map<string, AnnualFact>>();
    for (const currency of currencies) {
        for (const [duration, fact] of annualFacts(facts, concepts, currency, revenue)) {
            if (!fact) continue;
            const byCurrency = byDuration.get(duration) ?? new Map<string, AnnualFact>();
            byCurrency.set(currency, fact);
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

const annualCashFlows = (facts: Record<string, unknown>, revenue: RevenuePeriods) => {
    const cashByEnd = new Map<string, Map<string, DatedValue & { inputs: AnnualCashFlowInputs }>>();
    const splitUnitsByEnd = new Map<string, Set<string>>();
    const operatingByDuration = annualMonetaryFacts(facts, operatingCashConcepts, revenue);
    const capexByDuration = annualMonetaryFacts(facts, capexConcepts, revenue);
    for (const [duration, operatingCash] of operatingByDuration) {
        const capex = capexByDuration.get(duration);
        if (!capex) continue;
        for (const [currency, operating] of operatingCash) {
            const expenditure = capex.get(currency);
            if (!expenditure || !sameFiling(operating, expenditure)) continue;
            if (currency === 'USD' && revenue.has(operating.end) && revenue.get(operating.end)?.start !== operating.start) continue;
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

const supplementalAnnualCurrency = (income: ReturnType<typeof annualMonetaryFacts>, { cashByEnd, splitUnitsByEnd }: ReturnType<typeof annualCashFlows>, sourceUrl?: string): AnnualCurrencyMismatch[] => {
    const incomeByEnd = new Map<string, Map<string, DatedValue>>();
    for (const byCurrency of income.values()) {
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

type BalanceCandidate = { readonly reading: ResearchBalanceFact; readonly priority: number; readonly annual: boolean };

const compareBalanceFacts = (
    { reading: first, priority: firstPriority }: BalanceCandidate,
    { reading: second, priority: secondPriority }: BalanceCandidate,
) => second.reportingPeriod.localeCompare(first.reportingPeriod)
    || second.filed.localeCompare(first.filed)
    || Number(second.currency === 'USD') - Number(first.currency === 'USD')
    || firstPriority - secondPriority
    || first.currency.localeCompare(second.currency)
    || first.form.localeCompare(second.form)
    || (second.accession ?? '').localeCompare(first.accession ?? '');

function balanceFacts(facts: Record<string, unknown>, concepts: readonly string[]): BalanceCandidate[] {
    const candidates = concepts.flatMap((concept, priority) => {
        const currencies = Object.keys(objectValue(objectValue(facts[concept])?.units) ?? {})
            .filter(unit => /^[A-Z]{3}$/.test(unit));
        return currencies.flatMap(currency => factValues(facts, [concept], currency).flatMap((fact): BalanceCandidate[] => {
            if (!fact.instant || !fact.entityWide || !parseMarketReportDate(fact.filed)
                || !parseMarketReportDate(fact.end, fact.filed) || !fact.form.trim()) return [];
            return [{
                reading: {
                    value: fact.value, reportingPeriod: fact.end, currency, concept: fact.concept,
                    filed: fact.filed, form: fact.form, accession: fact.accession,
                },
                priority,
                annual: fact.fiscalPeriod === 'FY' && /^(10-K|20-F|40-F)(\/A)?$/.test(fact.form),
            }];
        }));
    });
    return candidates.sort(compareBalanceFacts);
}

function secBalanceSheets(facts: Record<string, unknown>) {
    const cash = balanceFacts(facts, researchBalanceConcepts.cash);
    const currentDebt = balanceFacts(facts, researchBalanceConcepts.currentDebt);
    const noncurrentDebt = balanceFacts(facts, researchBalanceConcepts.noncurrentDebt);
    const reportedDebt = balanceFacts(facts, researchBalanceConcepts.reportedDebt);
    return (period?: string) => {
        const best = (candidates: readonly BalanceCandidate[]): ResearchBalanceFact | null => {
            const candidate = period
                ? candidates.find(fact => fact.annual && fact.reading.reportingPeriod === period)
                : candidates[0];
            if (!candidate || candidates.some(other => other.reading.value !== candidate.reading.value
                && compareBalanceFacts(candidate, other) === 0)) return null;
            return candidate.reading;
        };
        return resolveSecBalanceSheet({
            cash: best(cash), currentDebt: best(currentDebt), noncurrentDebt: best(noncurrentDebt), reportedDebt: best(reportedDebt),
        });
    };
}

export const parseSecCompanyFacts = (payload: unknown, sourceUrl?: string): SecFundamentals => {
    const root = objectValue(payload);
    const facts = objectValue(root?.facts);
    const gaap = objectValue(facts?.['us-gaap']);
    const dei = objectValue(facts?.dei);
    if (!facts || (!gaap && !objectValue(dei?.EntityCommonStockSharesOutstanding)))
        throw new Error('SEC EDGAR returned an invalid company facts response.');
    const usGaap = gaap ?? {};
    const revenueByPeriod = annualFacts(usGaap, revenueConcepts, 'USD');
    const quarterFacts = secQuarterFacts(usGaap, root?.cik, sourceUrl, revenueByPeriod);
    const quarterly = latestSecQuarter(quarterFacts);
    const quarterlyTrend = parseQuarterlyTrend(quarterFacts, quarterly);
    const balanceAt = secBalanceSheets(usGaap);
    const closing = balanceFacts(usGaap, closingConcepts);
    const { evidence: balanceSheet, debt, metricProvenance: balanceProvenance } = balanceAt();
    const shares = readShareFacts(facts, sourceUrl);
    const latestShares = selectShareFact(shares.filter(({ provenance }) => provenance.basis === 'outstanding'));
    const grossProfit = annualFacts(usGaap, ['GrossProfit'], 'USD', revenueByPeriod);
    const operatingIncome = annualFacts(usGaap, ['OperatingIncomeLoss'], 'USD', revenueByPeriod);
    const income = annualMonetaryFacts(usGaap, netIncomeConcepts, revenueByPeriod);
    const outsideIncome = annualFacts(usGaap, noncontrollingConcepts, 'USD', revenueByPeriod);
    const cashFlows = annualCashFlows(usGaap, revenueByPeriod);
    const periods = [...revenueByPeriod.keys()].sort((left, right) => right.localeCompare(left)).slice(0, 6);
    const revenuePeriods = periods.slice(0, 5);
    const incomes = periods.map(period => {
        const revenue = revenueByPeriod.get(period);
        if (!revenue) return null;
        const duration = durationKey(revenue);
        return shareholderIncome(income.get(duration)?.get('USD') ?? null, outsideIncome.get(duration) ?? null, usGaap);
    });
    const sharesByPeriod = new Map(revenuePeriods.map(period => [period, annualShareFact(shares, period)]));
    const history = revenuePeriods.map((reportingPeriod, index): ResearchFundamentalPeriod => {
        const revenue = revenueByPeriod.get(reportingPeriod);
        const workingCapital = annualWorkingCapital(closing, revenue, sourceUrl, root?.cik);
        const annualRevenue = revenue?.value ?? null;
        const duration = revenue ? durationKey(revenue) : '';
        const netIncome = incomes[index];
        const previousPeriod = revenuePeriods[index + 1] ?? null;
        const usdCash = cashFlows.cashByEnd.get(reportingPeriod)?.get('USD');
        const inputs = usdCash?.inputs ?? cashFlows.mismatchedStarts.get(reportingPeriod);
        const annualBalance = balanceAt(reportingPeriod);
        const annualShares = sharesByPeriod.get(reportingPeriod) ?? null;
        const previousShares = previousPeriod ? sharesByPeriod.get(previousPeriod) ?? null : null;
        return {
            reportingPeriod,
            ...(sourceUrl && { sourceUrl }),
            currency: 'USD',
            source: 'SEC EDGAR',
            annualRevenue,
            ...(revenue && { annualRevenuePeriodStart: revenue.start, annualRevenueConcept: revenue.concept }),
            ...(revenue?.accession && { annualRevenueAccession: revenue.accession }),
            ...(workingCapital && { workingCapital }),
            revenueGrowthPercent: change(annualRevenue, previousPeriod && isAnnualShareSpan(previousPeriod, reportingPeriod)
                ? revenueByPeriod.get(previousPeriod)?.value ?? null : null),
            grossMarginPercent: ratio(grossProfit.get(duration)?.value ?? null, annualRevenue),
            operatingMarginPercent: ratio(operatingIncome.get(duration)?.value ?? null, annualRevenue),
            annualNetIncome: netIncome?.value ?? null,
            ...(netIncome && { netIncomePeriodStart: netIncome.start, netIncomeConcept: netIncome.concept }),
            freeCashFlow: usdCash?.value ?? null,
            ...(inputs && { cashFlowInputs: inputs }),
            balanceSheet: annualBalance.evidence,
            debt: annualBalance.debt?.currency === 'USD' ? annualBalance.debt.value : null,
            cash: annualBalance.evidence.cash?.currency === 'USD' ? annualBalance.evidence.cash.value : null,
            shares: annualShares?.value ?? null,
            ...(annualShares && { shareBasis: annualShares.provenance.basis, secShare: annualShares.provenance }),
            shareChangePercent: comparableAnnualShares(annualShares, previousShares)
                ? change(annualShares?.value ?? null, previousShares.value) : null,
        };
    });
    // Income-statement and cash-flow figures all come from the latest annual revenue period.
    // A metric missing from that period stays unavailable rather than borrowing an older year.
    const current = history[0] ?? null;
    const base = incomes[5];
    const fiveYearIncomeBase: FiveYearIncomeBase | undefined = base && base.value > 0
        && incomes.every((fact, i) => fact?.concept === base.concept && isAnnualShareSpan(fact.start, fact.end)
            && (i === 5 || Date.parse(fact.start) - Date.parse(periods[i + 1]) === 86_400_000))
        ? { reportingPeriod: base.end, netIncomePeriodStart: base.start, netIncomeConcept: base.concept,
            annualNetIncome: base.value, source: 'SEC EDGAR', currency: 'USD' } : undefined;
    const annualCurrencyMismatches = supplementalAnnualCurrency(income, cashFlows, sourceUrl);
    const cash = balanceSheet.cash;
    return {
        balanceSheet,
        metricProvenance: {
            ...balanceProvenance,
            shares: {
                reportingPeriods: latestShares ? [latestShares.provenance.reportingDate] : [],
                currency: null,
                ...(latestShares && { secShare: latestShares.provenance }),
            },
            shareChange: {
                reportingPeriods: current && current.shareChangePercent !== null ? [history[1].reportingPeriod, current.reportingPeriod] : [],
                currency: null,
            },
        },
        revenueGrowthPercent: current?.revenueGrowthPercent ?? null,
        grossMarginPercent: current?.grossMarginPercent ?? null,
        operatingMarginPercent: current?.operatingMarginPercent ?? null,
        freeCashFlow: current?.freeCashFlow ?? null,
        debt: debt?.value ?? null,
        cash: cash?.value ?? null,
        shares: latestShares?.value ?? null,
        annualRevenue: current?.annualRevenue ?? null,
        annualNetIncome: current?.annualNetIncome ?? null,
        reportingPeriod: current?.reportingPeriod ?? null,
        shareChangePercent: current?.shareChangePercent ?? null,
        source: 'SEC EDGAR',
        history,
        ...(fiveYearIncomeBase && { fiveYearIncomeBase }),
        ...(quarterly && { quarterly }),
        ...(quarterlyTrend && { quarterlyTrend }),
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

const classSymbol = (symbol: string): symbol is SecClassSymbol => Object.hasOwn(secClassIssuers, symbol);

// Sharing the directory lets workers get to Company Facts sooner. Bound the
// combined starts in this process and retain the stricter class-recovery pace.
const recentStarts: number[] = [];
let nextStart = Promise.resolve();
let nextRecovery = Promise.resolve();
let recoveryAfter = 0;

async function waitUntil(time: number) {
    while (performance.now() < time) {
        await new Promise(resolve => setTimeout(resolve, Math.ceil(time - performance.now())));
    }
}

// Queue only admission, never the response. A class request still on cooldown
// joins the ordinary queue once eligible, so it cannot hold up other issuers.
function reserveStart(signal: AbortSignal) {
    const turn = nextStart.then(async () => {
        if (recentStarts.length === 10) await waitUntil(recentStarts[0] + 1000);
        signal.throwIfAborted();
        if (recentStarts.length === 10) recentStarts.shift();
        recentStarts.push(performance.now());
    });
    nextStart = turn.catch(() => {});
    return turn;
}

async function secFetch(url: string, options: RequestInit, recovery = false): Promise<Response> {
    const signal = options.signal ?? AbortSignal.timeout(8_000);
    if (recovery) {
        const turn = nextRecovery.then(async () => {
            await waitUntil(recoveryAfter);
            await reserveStart(signal);
            recoveryAfter = performance.now() + 510;
        });
        nextRecovery = turn.catch(() => {});
        await turn;
    } else await reserveStart(signal);
    return fetch(url, { ...options, signal });
}
const pacedSecFetch = (url: string, options: RequestInit) => secFetch(url, options, true);

type ScanDirectory = { payload?: unknown };

async function lookupIssuer(symbol: string, headers: Readonly<Record<string, string>>, request: typeof pacedSecFetch, directory?: ScanDirectory) {
    // Share only a successful lookup. A slow or failed worker must not block
    // its peers, and a missing entry still gets its own normal lookup.
    if (directory?.payload) {
        try { return parseSecTickerMapping(directory.payload, symbol); }
        catch { /* Retry a missing or malformed entry against the public directory. */ }
    }
    const response = await request('https://www.sec.gov/files/company_tickers.json', { headers, next: { revalidate: 86400 }, redirect: 'error' });
    if (!response.ok) throw new Error(`SEC ticker lookup failed (${response.status}).`);
    const payload: unknown = await response.json();
    const issuer = parseSecTickerMapping(payload, symbol);
    if (directory) directory.payload = payload;
    return issuer;
}

const readCompanyFacts = async (symbol: string, directory?: ScanDirectory): Promise<{
    readonly cik: string;
    readonly title: string;
    readonly payload: unknown;
}> => {
    const headers = getConfiguredSecHeaders();
    const request = classSymbol(symbol) ? pacedSecFetch : secFetch;
    const { cik, title } = await lookupIssuer(symbol, headers, request, directory);
    const factsResponse = await request(companyFactsUrl(cik), { headers, cache: 'no-store', redirect: 'error' });
    if (!factsResponse.ok) throw new Error(`SEC company facts request failed (${factsResponse.status}).`);
    return { cik, title, payload: await factsResponse.json() };
};

export const fetchSecCompanyFactsDocument = (symbol: string) => readCompanyFacts(symbol);

const fetchAndNormalizeSecFundamentals = async (symbol: string, directory?: ScanDirectory): Promise<SecFundamentals> => {
    const document = await readCompanyFacts(symbol, directory);
    const facts = parseSecCompanyFacts(document.payload, companyFactsUrl(document.cik));
    if (!classSymbol(symbol)) return facts;
    if (document.cik !== secClassIssuers[symbol] || objectValue(document.payload)?.cik !== Number(document.cik))
        throw new Error('SEC issuer identity does not match the reviewed share classes.');
    const { recoverClassShares } = await import('./sec-class-shares');
    return recoverClassShares(symbol, facts, pacedSecFetch);
};

// The directory only reuses the same public source during a scan. Both
// callers share the existing six-hour cache of normalized facts by symbol.
const cachedFundamentals = (directory?: ScanDirectory) => unstable_cache(
    (symbol: string) => fetchAndNormalizeSecFundamentals(symbol, directory),
    ['sec-fundamentals-v8-annual-and-class-shares'],
    { revalidate: 21600 },
);

export const fetchSecFundamentals = cachedFundamentals();
export const createScanSecReader = () => cachedFundamentals({});
