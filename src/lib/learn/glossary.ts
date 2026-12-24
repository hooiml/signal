import { metricLessons, type LearnMetric } from './metric-links';

export type GlossaryTerm = {
    readonly id: string;
    readonly label: string;
    readonly definition: string;
    readonly category: 'Market indicators' | 'Market Internals' | 'Valuation ratios' | 'Research' | 'Portfolio' | 'Discover';
    readonly view: 'market' | 'research' | 'portfolio' | 'discover';
    readonly params?: Record<string, string>;
};

const lessonDestinations: Record<LearnMetric, Pick<GlossaryTerm, 'category' | 'view' | 'params'>> = {
    rsi: { category: 'Market indicators', view: 'research', params: { tab: 'technicals' } },
    'put-call': { category: 'Market indicators', view: 'market', params: { market: 'US', tab: 'evidence' } },
    naaim: { category: 'Market indicators', view: 'market', params: { market: 'US', tab: 'evidence' } },
    pe: { category: 'Valuation ratios', view: 'research' },
    'fcf-yield': { category: 'Valuation ratios', view: 'research' },
};

const additionalTerms = [
    {
        id: 'market-score',
        label: 'Market score',
        definition: 'Signal combines market sentiment and momentum on a scale from 0 to 100. A score of 75 shows bullish pressure. Momentum mode highlights that strength. Contrarian mode flags the risk that too many investors already share the same view. Check the underlying indicators and their dates before drawing a conclusion.',
        category: 'Market indicators', view: 'market', params: { tab: 'evidence' },
    },
    {
        id: 'vix',
        label: 'VIX Index',
        definition: 'The VIX measures expected S&P 500 volatility over the next 30 days using index option prices. It describes the size of expected moves, regardless of direction.',
        category: 'Market indicators', view: 'market', params: { market: 'US', tab: 'evidence' },
    },
    {
        id: 'internal-credit',
        label: 'Credit Stress (HYG / LQD)',
        definition: 'High-yield corporate bonds relative to investment-grade bonds vs. their 50-day average. Context only (not scored): falling ratios reflect tighter credit appetite.',
        category: 'Market Internals', view: 'market', params: { market: 'US', tab: 'context' },
    },
    {
        id: 'internal-breadth',
        label: 'Equal-Weight Breadth (RSP / SPY)',
        definition: 'Equal-weight S&P 500 relative to cap-weighted S&P 500 vs. its 50-day average. Context only (not scored): shows whether participation extends beyond mega-caps.',
        category: 'Market Internals', view: 'market', params: { market: 'US', tab: 'context' },
    },
    {
        id: 'internal-safe-haven',
        label: 'Safe-Haven Demand (SPY vs. TLT)',
        definition: '20-day return difference between US equities (SPY) and long Treasuries (TLT). Context only (not scored): negative spreads mark defensive bond preference.',
        category: 'Market Internals', view: 'market', params: { market: 'US', tab: 'context' },
    },
    {
        id: 'internal-klci-trend',
        label: 'FBM KLCI Longer Trend',
        definition: 'FBM KLCI index close relative to its 125-day moving average. Context only (not scored): frames broader Malaysian equity trend beyond short-term swings.',
        category: 'Market Internals', view: 'market', params: { market: 'MY', tab: 'context' },
    },
    {
        id: 'internal-myr-fx',
        label: 'Ringgit Stability (USD/MYR)',
        definition: 'USD/MYR spot exchange rate compared with its 50-day average. Context only (not scored): highlights external currency pressure alongside local market conditions.',
        category: 'Market Internals', view: 'market', params: { market: 'MY', tab: 'context' },
    },
    {
        id: 'internal-global-credit',
        label: 'US Credit Check (HYG / LQD)',
        definition: 'High-yield versus investment-grade US credit ratio relative to its 50-day average. Context only (not scored): reflects global risk appetite affecting regional flows.',
        category: 'Market Internals', view: 'market', params: { market: 'MY', tab: 'context' },
    },
    {
        id: 'operating-margin',
        label: 'Operating margin',
        definition: 'Operating income divided by revenue for the stated fiscal period. Shows core profitability before interest and taxes; accounting choices vary by sector.',
        category: 'Research', view: 'research',
    },
    {
        id: 'revenue-growth',
        label: 'Revenue growth',
        definition: 'Year-over-year percentage change in reported top-line sales. Reflects historical scale changes and does not guarantee future growth rates.',
        category: 'Research', view: 'research',
    },
    {
        id: 'entry-guardrail',
        label: 'Target entry guardrail',
        definition: 'A price you choose to compare with the latest observed price and the triggers in your saved position plan.',
        category: 'Research', view: 'research',
    },
    {
        id: 'cost-basis',
        label: 'Cost basis',
        definition: 'The recorded cost of a holding, calculated here as quantity multiplied by average cost in the holding’s currency.',
        category: 'Portfolio', view: 'portfolio',
    },
    {
        id: 'factor-exposure',
        label: 'Factor exposure',
        definition: 'How individual holdings are exposed to shared drivers such as interest rates or currency movements. The matrix uses your declared exposures and shows each account and currency separately.',
        category: 'Portfolio', view: 'portfolio', params: { tab: 'factors' },
    },
] as const satisfies readonly GlossaryTerm[];

export type GlossaryTermId = LearnMetric | typeof additionalTerms[number]['id'];

export const glossaryTerms: readonly GlossaryTerm[] = [
    ...metricLessons.map(lesson => ({ ...lesson, ...lessonDestinations[lesson.id] })),
    ...additionalTerms,
];

export const v10GlossaryTerms: readonly GlossaryTerm[] = [
    ...glossaryTerms,
    {
        id: 'discovery-score', label: 'Discovery score', category: 'Discover', view: 'discover', params: { discover: 'trending', market: 'US' },
        definition: 'The score combines 65% trend and 35% business quality. Missing quality evidence earns no quality points. Rank also depends on the scores of other eligible stocks.',
    },
    {
        id: 'early-uptrend', label: 'Early uptrend', category: 'Discover', view: 'discover', params: { discover: 'early', market: 'US' },
        definition: 'An eligible stock above its 50- and 200-day averages with a positive six-month return, a three-month gain from 5% to 35%, and price no more than 6% above its 50-day average.',
    },
    {
        id: 'recovery', label: 'Recovery', category: 'Discover', view: 'discover', params: { discover: 'trending', market: 'US', tier: 'recovery' },
        definition: 'A stock that meets the shorter-term Trending checks, including positive three-month momentum and price above its 50-day average, while its six-month return or 200-day average check still falls short.',
    },
    {
        id: 'evidence-weight', label: 'Evidence weight', category: 'Market indicators', view: 'market', params: { tab: 'evidence' },
        definition: 'The share of the Market Pulse model covered by observed inputs. An enabled input with missing data keeps its weight at the neutral score. Disabling that input redistributes its weight across the remaining inputs.',
    },
    {
        id: 'review-coverage', label: 'Review coverage', category: 'Portfolio', view: 'portfolio',
        definition: 'The share of priced holdings value covered by a current review, calculated separately for each currency. Holdings without a usable quote are excluded from the priced total.',
    },
];

export function findGlossaryTerm(value: string | string[] | null | undefined, v10 = false): GlossaryTerm | undefined {
    return (v10 ? v10GlossaryTerms : glossaryTerms).find(term => term.id === value);
}
