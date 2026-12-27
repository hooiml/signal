import type { ResearchMarket } from '../types/research';
import { secShareLabel, type ResearchSnapshot } from '../types/research-snapshot';
import { buildResearchBenchmark, notApplicableResearchBenchmark } from './benchmark';
import { fetchSecFundamentals } from './sec-edgar';
import { fetchYahooResearch } from './yahoo-research';
import { fetchYahooFundamentalHistory } from './yahoo-fundamentals';
import type { DatedOrdinaryShares } from './yahoo-fundamentals';
import { getSecurityClassification } from './security-classification';
import { calculateValuation, selectSecValuationShares } from './valuation';
import { alignedBalanceSheet } from './balance-sheet';
import { listingCheckWarnings } from './v10-research-reading';

const emptyFundamentals: ResearchSnapshot['fundamentals'] = {
    revenueGrowthPercent: null, grossMarginPercent: null, operatingMarginPercent: null,
    freeCashFlow: null, debt: null, cash: null, shares: null,
    annualRevenue: null, annualNetIncome: null, reportingPeriod: null, shareChangePercent: null,
    source: null, history: [],
};

const fundamentalsFromHistory = (
    history: ResearchSnapshot['fundamentals']['history'],
): ResearchSnapshot['fundamentals'] => {
    const latest = history[0];
    if (!latest) return emptyFundamentals;
    return {
        metricProvenance: {
            debt: { reportingPeriods: latest.debt === null ? [] : [latest.reportingPeriod], currency: latest.currency },
            cash: { reportingPeriods: latest.cash === null ? [] : [latest.reportingPeriod], currency: latest.currency },
            shares: { reportingPeriods: latest.shares === null ? [] : [latest.reportingPeriod], currency: null },
            shareChange: { reportingPeriods: latest.comparisonPeriod ? [latest.comparisonPeriod, latest.reportingPeriod] : [], currency: null },
        },
        revenueGrowthPercent: latest.revenueGrowthPercent,
        grossMarginPercent: latest.grossMarginPercent,
        operatingMarginPercent: latest.operatingMarginPercent,
        freeCashFlow: latest.freeCashFlow,
        debt: latest.debt,
        cash: latest.cash,
        shares: latest.shares,
        annualRevenue: latest.annualRevenue,
        annualNetIncome: latest.annualNetIncome,
        reportingPeriod: latest.reportingPeriod,
        shareChangePercent: latest.shareChangePercent,
        source: latest.source,
        history,
    };
};

const message = (error: unknown) => error instanceof Error ? error.message : 'Unknown provider error.';

export type ResearchSnapshotStage = 'quote' | 'fundamentals' | 'benchmark' | 'classification' | 'assembly';

export const getResearchSnapshot = async (
    symbol: string,
    market: ResearchMarket,
    onTiming?: (stage: ResearchSnapshotStage, durationMs: number) => void,
    includeBenchmark = true,
    retryClassification = false,
): Promise<ResearchSnapshot> => {
    const measured = async <T>(stage: ResearchSnapshotStage, operation: () => Promise<T>): Promise<T> => {
        const started = performance.now();
        try { return await operation(); }
        finally { onTiming?.(stage, performance.now() - started); }
    };
    const yahooPromise = measured('quote', () => fetchYahooResearch(symbol, market, undefined, market === 'US' ? '5y' : '1y'));
    const fundamentalsPromise = measured('fundamentals', async () => {
        if (market === 'US') {
            const { quarterly, quarterlyTrend, ...fundamentals } = await fetchSecFundamentals(symbol);
            return { fundamentals, quarterly, quarterlyTrend, ordinaryShares: null as DatedOrdinaryShares | null, historyError: null as string | null };
        }
        return fetchYahooFundamentalHistory(symbol, market).then(({ history, annualCurrencyMismatches, fiveYearIncomeBase, ordinaryShares, historyError }) => ({
            quarterly: undefined,
            quarterlyTrend: undefined,
            fundamentals: {
                ...fundamentalsFromHistory(history),
                ...(annualCurrencyMismatches?.length ? { annualCurrencyMismatches } : {}),
                ...(fiveYearIncomeBase && { fiveYearIncomeBase }),
            },
            ordinaryShares,
            historyError,
        }));
    });
    const benchmarkPromise = includeBenchmark && market === 'US' && symbol !== 'VOO' ? measured('benchmark', () => fetchYahooResearch('VOO', 'US')) : Promise.resolve(null);
    const classificationPromise = measured('classification', () => getSecurityClassification(symbol, market, retryClassification));
    const [yahoo, fundamentalResult, benchmark, classification] = await Promise.allSettled([yahooPromise, fundamentalsPromise, benchmarkPromise, classificationPromise]);
    if (yahoo.status === 'rejected' && fundamentalResult.status === 'rejected') throw new Error(`Free data sources unavailable: ${message(yahoo.reason)} ${message(fundamentalResult.reason)}`);

    const assemblyStarted = performance.now();
    const warnings: string[] = [];
    if (classification.status === 'rejected') {
        const reason = message(classification.reason);
        warnings.push(reason === listingCheckWarnings.throttled || reason === listingCheckWarnings.saturated
            ? reason : listingCheckWarnings.provider);
    }
    if (yahoo.status === 'rejected') warnings.push(message(yahoo.reason));
    if (fundamentalResult.status === 'rejected') warnings.push(message(fundamentalResult.reason));
    if (market === 'US' && symbol !== 'VOO' && benchmark.status === 'rejected') warnings.push('Passive benchmark data is temporarily unavailable.');
    const yahooData = yahoo.status === 'fulfilled' ? yahoo.value : null;
    const fundamentals: ResearchSnapshot['fundamentals'] = fundamentalResult.status === 'fulfilled' ? fundamentalResult.value.fundamentals : emptyFundamentals;
    const rawOrdinaryShares = fundamentalResult.status === 'fulfilled' ? fundamentalResult.value.ordinaryShares : null;
    const ordinaryShares = rawOrdinaryShares && yahoo.status === 'fulfilled' && yahoo.value.instrumentType === 'EQUITY'
        && !(yahoo.value.splitDates ?? []).some(splitDate => splitDate > rawOrdinaryShares.date)
        ? rawOrdinaryShares : null;
    if (fundamentalResult.status === 'fulfilled' && fundamentalResult.value.historyError) warnings.push(fundamentalResult.value.historyError);
    if (fundamentalResult.status === 'fulfilled' && fundamentals.history.length === 0) {
        warnings.push(fundamentals.annualCurrencyMismatches?.length
            ? 'Annual observations use currencies incompatible with the normalized financial history.'
            : 'Annual fundamental history is unavailable from the connected free source.');
    }
    if (rawOrdinaryShares && yahoo.status === 'fulfilled' && yahoo.value.instrumentType !== 'EQUITY') warnings.push('Yahoo Finance did not identify an equity instrument; dated ordinary shares are withheld from valuation.');
    if (rawOrdinaryShares && yahoo.status === 'fulfilled' && yahoo.value.instrumentType === 'EQUITY'
        && (yahoo.value.splitDates ?? []).some(splitDate => splitDate > rawOrdinaryShares.date)) {
        warnings.push('A Yahoo chart split is dated after the reported ordinary-share count; that count is withheld from valuation.');
    }
    if (market === 'MY' && yahooData && yahooData.currency !== 'MYR') warnings.push('Yahoo quote currency is unavailable or not MYR; valuation ratios using MYR fundamentals are withheld.');
    if (market === 'MY' && !ordinaryShares && !yahooData?.sharesOutstanding) warnings.push('Compatible outstanding shares are unavailable. Market capitalization, P/E, P/S and free-cash-flow yield are withheld; annual diluted average shares are not substituted.');
    if (ordinaryShares) warnings.push('Valuation uses the latest reported ordinary-share count; corporate actions since its reporting date are unverified.');
    const secShares = market === 'US' ? selectSecValuationShares(fundamentals, yahooData) : null;
    const splitSource = yahooData?.chart.provenance?.splits.source;
    if (secShares?.gap === 'split') warnings.push(`${splitSource ? 'Nasdaq reported a split' : 'A chart split occurred'} between the SEC share reporting date and the quote. Share-based valuation measures are unavailable.`);
    if (secShares?.gap === 'quote-before-share') warnings.push('The latest quote predates the SEC filing that reports the share count. Share-based valuation measures are unavailable.');
    if (secShares?.gap === 'quote-date-unavailable') warnings.push('The quote observation date is unavailable. Share-based valuation measures require a dated quote.');
    if (secShares?.gap === 'split-coverage-unavailable') warnings.push(`${splitSource ? 'Nasdaq' : 'Yahoo'} split coverage does not span the SEC share reporting date through the current quote. Share-based valuation measures are unavailable.`);
    if (secShares?.gap === 'unverified' && fundamentals.source === 'SEC EDGAR') warnings.push('SEC EDGAR did not supply an unambiguous share count with filing provenance.');
    if (secShares?.provenance?.basis === 'as-converted') warnings.push('Valuation estimates use Visa’s rounded Class A equivalents, including convertible preferred stock.');
    const annualCurrencyAligned = market === 'US' ? yahooData?.currency === 'USD' : yahooData?.currency === 'MYR';
    if (market === 'US' && yahooData && !annualCurrencyAligned) warnings.push('Valuation ratios for USD annual SEC amounts require a USD quote.');
    const benchmarkData = symbol === 'VOO'
        ? yahooData
        : benchmark.status === 'fulfilled' ? benchmark.value : null;
    const valuationShares = market === 'MY' ? ordinaryShares?.count ?? yahooData?.sharesOutstanding ?? null : secShares?.count ?? null;
    const valuationShareDate = market === 'MY' ? ordinaryShares?.date ?? null : secShares?.provenance?.reportingDate ?? null;
    const valuationShareSource = market === 'MY'
        ? ordinaryShares || yahooData?.sharesOutstanding ? 'Yahoo Finance' : null
        : secShares?.provenance?.source ?? null;
    const valuation = calculateValuation({
        price: market === 'MY' && yahooData?.currency !== 'MYR' ? null : yahooData?.price ?? null,
        shares: valuationShares,
        annualRevenue: annualCurrencyAligned ? fundamentals.annualRevenue : null,
        annualNetIncome: annualCurrencyAligned ? fundamentals.annualNetIncome : null,
        freeCashFlow: annualCurrencyAligned ? fundamentals.freeCashFlow : null,
        netCash: alignedBalanceSheet(fundamentals)?.netCash ?? null,
    });
    const snapshot: ResearchSnapshot = {
        symbol,
        market,
        fetchedAt: new Date().toISOString(),
        benchmark: market === 'US' ? buildResearchBenchmark(yahooData, benchmarkData) : notApplicableResearchBenchmark,
        quote: {
            classification: classification.status === 'fulfilled' ? classification.value : null,
            instrumentType: yahooData?.instrumentType ?? null,
            sharesOutstanding: yahooData?.sharesOutstanding ?? null,
            observedAt: yahooData?.observedAt ?? null,
            name: yahooData?.name ?? null,
            currency: yahooData?.currency ?? null,
            price: yahooData?.price ?? null,
            dailyChangePercent: yahooData?.dailyChangePercent ?? null,
        },
        fundamentals,
        ...(fundamentalResult.status === 'fulfilled' && fundamentalResult.value.quarterly
            && { quarterly: fundamentalResult.value.quarterly }),
        ...(fundamentalResult.status === 'fulfilled' && fundamentalResult.value.quarterlyTrend
            && { quarterlyTrend: fundamentalResult.value.quarterlyTrend }),
        valuation: {
            ...valuation,
            ...(secShares?.provenance && { secShare: secShares.provenance }),
            shareCount: valuationShares,
            shareDate: valuationShareDate,
            shareSource: valuationShareSource,
            shareBasis: market === 'MY'
                ? ordinaryShares ? 'Yahoo dated ordinary shares' : yahooData?.sharesOutstanding ? 'Yahoo quote outstanding shares' : null
                : secShares?.provenance ? secShareLabel(secShares.provenance) : null,
            reportingPeriod: fundamentals.reportingPeriod,
            source: yahooData && fundamentals.source
                ? fundamentals.source === 'SEC EDGAR' ? 'Yahoo Finance + SEC EDGAR' : 'Yahoo Finance'
                : null,
        },
        technicals: yahooData?.technicals ?? {
            ma50: null, ma200: null, rsi14: null, macd: null, low52Week: null, high52Week: null,
            averageVolume20: null, support: null, resistance: null,
        },
        chart: yahooData?.chart ?? { interval: '1d', points: [] },
        sources: [...new Set([
            yahooData ? 'Yahoo Finance' : null,
            splitSource ?? null,
            fundamentals.source,
        ].filter((source): source is string => source !== null))],
        warnings,
    };
    onTiming?.('assembly', performance.now() - assemblyStarted);
    return snapshot;
};
