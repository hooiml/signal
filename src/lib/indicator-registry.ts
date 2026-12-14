import { getUsV220Weights, US_V220_BASE_WEIGHTS } from './market-score-v220';

export { getVixStressFactor, US_VIX_MAX_WEIGHT, US_VIX_STRESS_FULL, US_VIX_STRESS_START } from './market-score-v220';

type Market = 'US' | 'MY';

type IndicatorCategory = 'volatility' | 'sentiment' | 'survey' | 'institutional' | 'positioning' | 'trend';
type IndicatorFrequency = 'live' | 'daily' | 'weekly' | 'manual';

type IndicatorReleaseSchedule = {
    readonly expectation: string;
    readonly detail: string;
    readonly sourceUrl?: string;
};

interface IndicatorDefinition {
    key: string;
    displayName: string;
    category: IndicatorCategory;
    frequency: IndicatorFrequency;
    staleAfterDays: number;
    release: IndicatorReleaseSchedule;
    baseWeights: Partial<Record<Market, number>>;
}

const rollingRelease: IndicatorReleaseSchedule = {
    expectation: 'Next update: on refresh',
    detail: 'Signal checks a rolling 24-hour window when it refreshes. New articles or posts may arrive at any time.',
};

const myrVolatilityRelease: IndicatorReleaseSchedule = {
    expectation: 'Next expected: next daily FX bar',
    detail: 'Signal uses daily Yahoo Finance USD/MYR bars. The provider’s next bar time is unverified.',
    sourceUrl: 'https://finance.yahoo.com/quote/USDMYR%3DX/history/',
};

export const INDICATOR_REGISTRY: Record<string, IndicatorDefinition> = {
    vix: {
        key: 'vix',
        displayName: 'VIX Index',
        category: 'volatility',
        frequency: 'live',
        staleAfterDays: 1,
        release: {
            expectation: 'Next expected: Cboe trading session',
            detail: 'Cboe publishes the spot index during its Global and Regular Trading Hours. Holidays and shortened sessions can change those hours. Signal uses the latest returned Yahoo Finance quote.',
            sourceUrl: 'https://cdn.cboe.com/api/global/us_indices/governance/VIX_Methodology.pdf#page=4',
        },
        baseWeights: { US: US_V220_BASE_WEIGHTS.vix, MY: 0.30 },
    },
    social: {
        key: 'social',
        displayName: 'Social Sentiment',
        category: 'sentiment',
        frequency: 'daily',
        staleAfterDays: 1,
        release: rollingRelease,
        baseWeights: { US: US_V220_BASE_WEIGHTS.social },
    },
    put_call: {
        key: 'put_call',
        displayName: 'Put/call ratio',
        category: 'positioning',
        frequency: 'daily',
        staleAfterDays: 2,
        release: {
            expectation: 'Next expected: next Cboe daily report',
            detail: 'Cboe publishes total put/call in its daily options statistics for trading days. The exact publication time is unverified. Exchange holidays and shortened sessions affect the trading schedule.',
            sourceUrl: 'https://www.cboe.com/markets/us/options/market-statistics/daily',
        },
        baseWeights: { US: US_V220_BASE_WEIGHTS.put_call },
    },
    klci_trend: {
        key: 'klci_trend',
        displayName: 'KLCI 52w Trend',
        category: 'trend',
        frequency: 'daily',
        staleAfterDays: 2,
        release: {
            expectation: 'Next expected: during Bursa trading',
            detail: 'FTSE Russell calculates the KLCI when Bursa is open. Holidays and shortened sessions can change those hours. Signal uses the latest returned Yahoo Finance quote.',
            sourceUrl: 'https://www.lseg.com/content/dam/ftse-russell/en_us/documents/ground-rules/ftse-bursa-malaysia-index-series-ground-rules.pdf#page=26',
        },
        baseWeights: { MY: 0.35 },
    },
    my_breadth: {
        key: 'my_breadth',
        displayName: 'Bursa Stock Breadth',
        category: 'positioning',
        frequency: 'daily',
        staleAfterDays: 2,
        release: {
            expectation: 'Next expected: with Bursa quotes',
            detail: 'Signal recalculates breadth on refresh from the returned quotes for tracked Bursa stocks. Holidays and shortened sessions affect trading. The next quote time is unverified.',
            sourceUrl: 'https://www.bursamalaysia.com/sites/5bb54be15f36ca0af339077a/assets/5bb55aad5f36ca0c3028d8b0/Annexure_2_Trading_Manual.pdf#page=12',
        },
        baseWeights: { MY: 0.20 },
    },
    news: {
        key: 'news',
        displayName: 'News Sentiment',
        category: 'sentiment',
        frequency: 'daily',
        staleAfterDays: 1,
        release: rollingRelease,
        baseWeights: { MY: 0.15 },
    },
    aaii: {
        key: 'aaii',
        displayName: 'AAII Sentiment',
        category: 'survey',
        frequency: 'weekly',
        staleAfterDays: 14,
        release: {
            expectation: 'Next expected: Thursday morning ET',
            detail: 'AAII normally publishes on Thursday morning after the survey closes Wednesday night. The exact time and holiday adjustments are unverified.',
            sourceUrl: 'https://www.aaii.com/sentiment-survey',
        },
        baseWeights: { US: US_V220_BASE_WEIGHTS.aaii },
    },
    naaim: {
        key: 'naaim',
        displayName: 'Manager exposure (NAAIM)',
        category: 'positioning',
        frequency: 'weekly',
        staleAfterDays: 14,
        release: {
            expectation: 'Next release time unverified',
            detail: 'NAAIM measures exposure each Wednesday and updates weekly. NAAIM says its public page carries a three-month delay. The next public release time is unverified.',
            sourceUrl: 'https://naaim.org/programs/naaim-exposure-index/',
        },
        baseWeights: {},
    },
    bofa: {
        key: 'bofa',
        displayName: 'BofA SSI',
        category: 'institutional',
        frequency: 'manual',
        staleAfterDays: 45,
        release: {
            expectation: 'Next update: manual',
            detail: 'Signal uses manually entered BofA Sell Side Indicator readings. The next entry date is unknown.',
        },
        baseWeights: {},
    },
};

export function getIndicatorStaleAfterDays(key: string, market: Market) {
    // Allow for long US weekends. Malaysia reuses the VIX slot for its volatility proxy.
    if (market === 'US' && (key === 'vix' || key === 'put_call')) return 4;
    return INDICATOR_REGISTRY[key]?.staleAfterDays;
}

export function getIndicatorReleaseSchedule(key: string, market: Market, unit?: string): IndicatorReleaseSchedule | null {
    if (key === 'vix' && market === 'MY' && unit !== 'VIX points') {
        return unit === 'scaled model points' ? myrVolatilityRelease : null;
    }
    return INDICATOR_REGISTRY[key]?.release ?? null;
}

export function getIndicatorDisplayName(key: string) {
    return INDICATOR_REGISTRY[key]?.displayName ?? key.toUpperCase();
}

export function getIndicatorBaseWeights(
    market: Market,
    options: { highVolatilityOverride?: boolean; vixValue?: number; enableSocial?: boolean } = {},
) {
    const weights: Record<string, number> = Object.fromEntries(
        Object.values(INDICATOR_REGISTRY)
            .map(definition => [definition.key, definition.baseWeights[market] ?? 0])
    );

    if (market === 'US') {
        const effectiveVix = typeof options.vixValue === 'number' && Number.isFinite(options.vixValue)
            ? options.vixValue
            : options.highVolatilityOverride ? 35 : null;
        return { ...weights, ...getUsV220Weights(effectiveVix, options.enableSocial !== false) };
    }

    // Explicit user opt-out removes news from the configured denominator and
    // redistributes its weight proportionally rather than treating it as missing evidence.
    if (options.enableSocial === false) {
        weights.news = 0;
        const remainingTotal = Object.values(weights).reduce((sum, w) => sum + w, 0);
        if (remainingTotal > 0) {
            for (const key of Object.keys(weights)) {
                weights[key] = weights[key] / remainingTotal;
            }
        }
    }

    return weights;
}

export function isScoredIndicator(key: string, weights: Record<string, number>) {
    return (weights[key] ?? 0) > 0;
}
