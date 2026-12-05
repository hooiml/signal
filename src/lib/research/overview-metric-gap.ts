import type { ResearchSnapshot } from '../types/research-snapshot';
import { isResearchCalendarDate } from './calendar-input';
import { formatResearchTimestamp } from './metric-provenance';
import { valuationShareCount } from './reading-display';

type OverviewMetric = 'priceEarnings' | 'freeCashFlowYieldPercent' | 'grossMarginPercent' | 'operatingMarginPercent' | 'revenueGrowthPercent';

type MetricGap = {
    readonly status: 'unavailable' | 'not-applicable';
    readonly reason: string;
    readonly context: string;
    readonly reportingPeriod: string | null;
};

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const fiscalDate = (date: string | null | undefined) => date && isResearchCalendarDate(date) ? date : null;
const funds = new Set(['ETF', 'MUTUALFUND']);
const otherInstruments = new Set(['INDEX', 'CURRENCY', 'CRYPTOCURRENCY', 'FUTURE', 'OPTION']);

export function overviewMetricGap(snapshot: ResearchSnapshot, metric: OverviewMetric): MetricGap | null {
    const { quote, valuation, fundamentals: f } = snapshot;
    const ratio = metric === 'priceEarnings' || metric === 'freeCashFlowYieldPercent';
    if (finite(ratio ? valuation[metric] : f[metric])) return null;

    const financialPeriod = fiscalDate(f.reportingPeriod);
    const fiscalPeriod = ratio ? fiscalDate(valuation.reportingPeriod) ?? financialPeriod : financialPeriod;
    const period = f.history.find(row => row.reportingPeriod === fiscalPeriod && (!f.source || row.source === f.source));
    const observation = formatResearchTimestamp(quote.observedAt);
    const quoteContext = observation === 'Unavailable' ? '' : `Quote observed ${observation}`;
    const unavailable = (reason: string, date = fiscalPeriod, extra = ''): MetricGap => ({
        status: 'unavailable', reason, reportingPeriod: date,
        context: [date ? `Fiscal year ended ${date}` : '', extra, ratio ? quoteContext : ''].filter(Boolean).join(' · '),
    });

    const type = (quote.instrumentType || quote.classification?.instrumentType)?.toUpperCase();
    if (type && (funds.has(type) || otherInstruments.has(type))) {
        return { status: 'not-applicable', reason: `Company financials do not apply to this ${funds.has(type) ? 'fund' : 'instrument'}.`, context: quoteContext, reportingPeriod: null };
    }

    if (ratio) {
        const pe = metric === 'priceEarnings';
        const field = pe ? 'annualNetIncome' : 'freeCashFlow';
        const amount = fiscalPeriod === financialPeriod ? f[field] : period?.[field];
        if (pe && finite(amount) && amount <= 0) return unavailable(`Annual net income was ${amount === 0 ? 'zero' : 'negative'}.`);

        const cashInputs = period?.cashFlowInputs;
        if (!pe && !finite(amount) && cashInputs && cashInputs.operatingStart !== cashInputs.capitalStart) {
            return unavailable(`Fiscal periods differ. Operating cash flow starts ${cashInputs.operatingStart}. Capital spending starts ${cashInputs.capitalStart}.`);
        }

        const mismatches = f.annualCurrencyMismatches?.filter(row => row.field === field && fiscalDate(row.reportingPeriod)) ?? [];
        const mismatchDate = fiscalPeriod ?? mismatches.map(row => row.reportingPeriod).sort().at(-1) ?? null;
        const currencyRows = mismatches.filter(row => row.reportingPeriod === mismatchDate);
        const currencies = [...new Set(currencyRows.map(row => row.currency))].sort();
        const financialCurrency = period?.currency || (f.source === 'SEC EDGAR' ? 'USD' : f.source === 'Yahoo Finance' && snapshot.market === 'MY' ? 'MYR' : null);
        if (!finite(amount) && currencies.length > 0) {
            const currencyList = currencies.join(' and ');
            if (!pe && currencies.length > 1 && currencyRows.every(row => row.value === null)) {
                return unavailable(`Operating cash flow and capital spending use different currencies (${currencyList}).`, mismatchDate);
            }
            const input = pe ? 'Annual net income' : 'Annual free cash flow';
            return unavailable(`${input} came in ${currencyList}. ${financialCurrency ? `This calculation requires ${financialCurrency} financials.` : 'The reported currency cannot be used here.'}`, mismatchDate);
        }
        if (financialCurrency && quote.currency && quote.currency !== financialCurrency) {
            return unavailable(`The ${quote.currency} quote and ${financialCurrency} financials use different currencies.`);
        }
        if (!finite(amount) && f.source && fiscalPeriod && (fiscalPeriod === financialPeriod || period)) {
            return unavailable(`The response did not supply ${pe ? 'annual net income' : 'annual free cash flow'} for this period.`);
        }
        if (financialCurrency && !quote.currency && finite(quote.price)) {
            return unavailable(`The quote currency is unavailable. This calculation requires a ${financialCurrency} quote.`);
        }
        if (valuation.marketCap === null) {
            if (!finite(quote.price) || quote.price <= 0) return unavailable('The response did not supply a positive price for market capitalization.');
            const shares = valuationShareCount(snapshot);
            if (!finite(shares) || shares <= 0) return unavailable('Compatible outstanding shares were unavailable for market capitalization.');
        }
    } else if (metric === 'grossMarginPercent' || metric === 'operatingMarginPercent') {
        if (f.annualRevenue === 0) return unavailable('Annual revenue was zero.');
        if (f.annualRevenue === null && f.source && fiscalPeriod) return unavailable('The response did not supply annual revenue for this period.');
    } else if (period) {
        const suppliedComparison = fiscalDate(period.comparisonPeriod);
        const previous = suppliedComparison ? f.history.find(row => row.reportingPeriod === suppliedComparison)
            : period.source === 'SEC EDGAR' ? f.history.filter(row => row.source === period.source && fiscalDate(row.reportingPeriod) && row.reportingPeriod < period.reportingPeriod)
                .sort((a, b) => b.reportingPeriod.localeCompare(a.reportingPeriod))[0] : undefined;
        const comparison = suppliedComparison ?? previous?.reportingPeriod;
        const priorContext = comparison ? `Comparison year ended ${comparison}` : '';
        if (comparison && period.comparableAnnual === false) return unavailable('The reporting dates do not form a comparable annual pair.', fiscalPeriod, priorContext);
        if (previous && previous.currency !== period.currency) return unavailable('The annual revenue periods use different currencies.', fiscalPeriod, priorContext);
        if (period.comparisonRevenue === 0 || previous?.annualRevenue === 0) {
            return unavailable('Revenue in the comparison year was zero.', fiscalPeriod, priorContext);
        }
        if (period.annualRevenue === null || period.comparisonRevenue === null || previous?.annualRevenue === null) {
            return unavailable('The response did not supply annual revenue for both periods.', fiscalPeriod, priorContext);
        }
        if (!comparison && !f.history.some(row => fiscalDate(row.reportingPeriod) && row.reportingPeriod < period.reportingPeriod)) {
            return unavailable('The response did not supply an earlier annual revenue period.');
        }
    }

    return unavailable('The reason is unavailable in this response.');
}
