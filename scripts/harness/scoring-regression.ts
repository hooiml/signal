import { calculateCompositeScoreV2 } from '../../src/lib/sentiment-calculator-v2';
import { calculateDriverChanges, parseStoredComponentContributions, parseStoredComponentReadings, parseStoredDriverContributions, reconcileScoreChange } from '../../src/lib/signal-change';
import { IndicatorData } from '../../src/lib/types/signal-v2';
import { buildBuffettIndicator, normalizeKlciTrend, normalizeMyBreadth, normalizeNaaimExposure, normalizePutCallRatio, parseCboePutCallRatio, parseFredLatestObservation, parseNaaimExposure } from '../../src/lib/market-indicators';
import { getHomeSessionContext } from '../../src/lib/home-schedule';
import { buildBreadthContext, buildFinancialConditionsContext, buildYieldCurveContext, parseFredSeriesObservation, parseMalaysiaBenchmarkPage } from '../../src/lib/market-context';
import { getSourceIndicatorCount, shouldEnableSourceIndicator } from '../../src/lib/source-indicator';
import { calculateMarketCalibration, getCalibrationZone, selectHistoricalValidationCases, selectSimilarScoreOutcomes } from '../../src/lib/market-calibration';
import { describeOutcomeRateComparison, getOutcomePeriodDetails } from '../../src/components/shared/market-outcome-distribution';
import { marketEvidenceCoverage } from '../../src/lib/market-evidence-coverage';
import { reconstructUsMarketScores } from '../../src/lib/market-score-reconstruction';
import { recalculateUsScoreV220 } from '../../src/lib/market-score-history';
import { isAuraCacheFresh } from '../../src/lib/aura-cache';
import { getRedditOAuthConfiguration } from '../../src/lib/reddit';
import { isStockTwitsEnabled, isStockTwitsRateLimitStatus, parseTrendingMessages } from '../../src/lib/stocktwits';

function indicator(overrides: Partial<IndicatorData> & Pick<IndicatorData, 'name' | 'score' | 'value'>): IndicatorData {
    return {
        display_name: overrides.name.toUpperCase(),
        weight: 0,
        signal: 'neutral',
        enabled: true,
        last_updated: '2026-05-13T00:00:00.000Z',
        ...overrides,
    };
}

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertNear(actual: number, expected: number, epsilon: number, label: string) {
    if (Math.abs(actual - expected) > epsilon) {
        throw new Error(`${label}: expected ${expected}, got ${actual}`);
    }
}

function assertTrue(condition: boolean, label: string) {
    if (!condition) {
        throw new Error(label);
    }
}

function runCoreScoringTests() {
    const standardUs = calculateCompositeScoreV2([
        indicator({ name: 'vix', value: 18, score: 50 }),
        indicator({ name: 'social', value: 0.2, score: 60 }),
        indicator({ name: 'put_call', display_name: 'Put/call ratio', value: 0.74, score: 73 }),
    ], { market: 'US', mode: 'standard' });

    assertEqual(standardUs.composite_score, 56, 'US score shrinks toward neutral when configured sources are missing');
    assertNear(standardUs.metadata.weight_distribution.vix, 0.40, 0.001, 'US VIX keeps its configured weight');
    assertNear(standardUs.metadata.weight_distribution.social, 0.15, 0.001, 'US social keeps its configured weight');
    assertNear(standardUs.metadata.weight_distribution.put_call, 0.20, 0.001, 'US put/call keeps its configured weight');
    assertNear(standardUs.metadata.coverage_adjustment?.active_weight ?? 0, 0.75, 0.001, 'US active weight coverage');
    assertNear(standardUs.metadata.coverage_adjustment?.neutral_points ?? 0, 12.5, 0.001, 'US missing weight contributes neutral reserve');
    assertEqual(standardUs.confidence.level, 'moderate', 'three-source mixed agreement stays moderate');

    const vixOnly = calculateCompositeScoreV2([
        indicator({ name: 'vix', value: 22, score: 40 }),
    ], { market: 'US', mode: 'standard' });

    assertEqual(vixOnly.composite_score, 46, 'VIX-only score shrinks toward neutral');
    assertNear(vixOnly.metadata.weight_distribution.vix, 0.40, 0.001, 'VIX-only keeps configured weight');
    assertNear(vixOnly.metadata.coverage_adjustment?.missing_weight ?? 0, 0.60, 0.001, 'VIX-only missing coverage');
    assertEqual(vixOnly.confidence.level, 'low', 'single-source confidence');

    // Smooth VIX ramp (25 -> 40) avoids a discontinuous cliff at 30 and keeps positioning/surveys active.
    const highVol = calculateCompositeScoreV2([
        indicator({ name: 'vix', value: 35, score: 10 }),
        indicator({ name: 'social', value: -0.5, score: 20 }),
        indicator({ name: 'put_call', value: 1.1, score: 21 }),
        indicator({ name: 'aaii', value: 45, score: 80 }),
        indicator({ name: 'naaim', value: 65, score: 50 }),
    ], { market: 'US', mode: 'standard' });

    assertNear(highVol.metadata.weight_distribution.vix, 0.40 + 0.20 * (10 / 15), 0.002, 'high-volatility smooth VIX weight at VIX 35');
    assertTrue((highVol.metadata.weight_distribution.put_call ?? 0) > 0.15, 'daily put/call remains active during volatility stress');
    assertTrue((highVol.metadata.weight_distribution.aaii ?? 0) > 0.12, 'weekly AAII tapers gently instead of dropping to zero');
    assertEqual(highVol.components.naaim, undefined, 'NAAIM remains excluded from scored US components');

    const below30 = calculateCompositeScoreV2([
        indicator({ name: 'vix', value: 29.9, score: 27 }),
        indicator({ name: 'put_call', value: 0.9, score: 50 }),
        indicator({ name: 'aaii', value: 35, score: 50 }),
        indicator({ name: 'naaim', value: 65, score: 50 }),
    ], { market: 'US', mode: 'standard', enableSocial: false });
    const above30 = calculateCompositeScoreV2([
        indicator({ name: 'vix', value: 30.1, score: 27 }),
        indicator({ name: 'put_call', value: 0.9, score: 50 }),
        indicator({ name: 'aaii', value: 35, score: 50 }),
        indicator({ name: 'naaim', value: 65, score: 50 }),
    ], { market: 'US', mode: 'standard', enableSocial: false });
    assertTrue(Math.abs(below30.composite_score - above30.composite_score) <= 1, 'no discontinuous cliff across VIX 30');
    assertNear(above30.metadata.coverage_adjustment?.missing_weight ?? 1, 0, 0.001, 'explicit social opt-out redistributes weight with zero missing coverage');

    const malaysia = calculateCompositeScoreV2([
        indicator({ name: 'klci_trend', display_name: 'KLCI 52w Trend', value: 75, score: 75 }),
        indicator({ name: 'vix', display_name: 'USD/MYR Volatility', value: 22, score: 60 }),
        indicator({ name: 'my_breadth', display_name: 'Bursa Stock Breadth', value: 70, score: 70 }),
        indicator({ name: 'news', display_name: 'News Sentiment', value: 0.6, score: 80 }),
    ], { market: 'MY', mode: 'standard' });

    assertEqual(malaysia.composite_score, 70, 'MY score uses native trend, FX, breadth and news coverage');
    assertNear(malaysia.metadata.weight_distribution.klci_trend, 0.35, 0.001, 'MY KLCI trend weight');
    assertNear(malaysia.metadata.weight_distribution.vix, 0.30, 0.001, 'MY FX proxy weight');
    assertNear(malaysia.metadata.weight_distribution.my_breadth, 0.20, 0.001, 'MY breadth weight');
    assertNear(malaysia.metadata.weight_distribution.news, 0.15, 0.001, 'MY news sentiment weight');
    assertNear(malaysia.metadata.coverage_adjustment?.active_weight ?? 0, 1, 0.001, 'MY configured sources provide full coverage');

    const malaysiaOptOut = calculateCompositeScoreV2([
        indicator({ name: 'klci_trend', value: 75, score: 75 }),
        indicator({ name: 'vix', value: 22, score: 60 }),
        indicator({ name: 'my_breadth', value: 70, score: 70 }),
    ], { market: 'MY', mode: 'standard', enableSocial: false });
    assertNear(malaysiaOptOut.metadata.coverage_adjustment?.active_weight ?? 0, 1, 0.001, 'MY news opt-out redistributes cleanly across native inputs');
    assertNear(malaysiaOptOut.metadata.coverage_adjustment?.missing_weight ?? 1, 0, 0.001, 'MY news opt-out has zero neutral fallback');

    assertEqual(normalizeKlciTrend({ price: 1600, fiftyTwoWeekLow: 1500, fiftyTwoWeekHigh: 1700, changePercent: 0 })?.score, 50, 'KLCI mid-range flat day maps to 50');
    assertEqual(normalizeMyBreadth([
        { symbol: '1155.KL', changePercent: 1.2 },
        { symbol: '1295.KL', changePercent: 0.4 },
        { symbol: '1023.KL', changePercent: 0 },
        { symbol: '5347.KL', changePercent: -0.5 },
    ])?.score, 63, 'MY breadth counts advancing=1, flat=0.5, declining=0');
    assertEqual(getHomeSessionContext(new Date('2026-11-18T02:00:00Z')).primaryMarket, 'MY', '10:00 MYT weekday prioritizes Malaysia');
    assertEqual(getHomeSessionContext(new Date('2026-11-18T14:00:00Z')).primaryMarket, 'US', '22:00 MYT weekday prioritizes US');
    assertEqual(getHomeSessionContext(new Date('2026-11-21T02:00:00Z')).isWeekend, true, 'Saturday MYT enables weekend review');

    const unknownIndicator = calculateCompositeScoreV2([
        indicator({ name: 'vix', value: 18, score: 50 }),
        indicator({ name: 'unknown_positioning', value: 95, score: 95 }),
    ], { market: 'US', mode: 'standard' });

    assertEqual(unknownIndicator.composite_score, 50, 'unknown indicator does not alter score');
    assertEqual(unknownIndicator.components.unknown_positioning, undefined, 'unknown indicator excluded from scored components');
    assertEqual(unknownIndicator.confidence.source_count, 1, 'unknown indicator excluded from confidence source count');
}

function runSourceIndicatorTests() {
    const populated = { reddit: 4, stockTwits: 6, news: 8 };
    const empty = { reddit: 0, stockTwits: 0, news: 0 };
    assertEqual(getSourceIndicatorCount('social', populated), 10, 'US social source count');
    assertEqual(getSourceIndicatorCount('news', populated), 12, 'MY news source count');
    assertEqual(shouldEnableSourceIndicator(true, 'social', populated), true, 'requested populated social source is enabled');
    assertEqual(shouldEnableSourceIndicator(false, 'social', populated), false, 'disabled social source stays excluded');
    assertEqual(shouldEnableSourceIndicator(true, 'social', empty), false, 'empty social source stays excluded');
}

function runProviderBoundaryTests() {
    assertEqual(getRedditOAuthConfiguration({}), null, 'Reddit stays unavailable without complete OAuth configuration');
    assertEqual(getRedditOAuthConfiguration({
        REDDIT_CLIENT_ID: 'client',
        REDDIT_CLIENT_SECRET: 'secret',
        REDDIT_USER_AGENT: 'web:signal-dashboard:0.1.0 (by /u/signal)',
    })?.clientId, 'client', 'Reddit accepts complete application OAuth configuration');
    assertEqual(isStockTwitsEnabled({}), false, 'StockTwits is disabled by default');
    const post = { id: 7, body: 'Market update', created_at: '2026-09-12T00:00:00Z', user: { username: 'fixture' } };
    assertEqual(parseTrendingMessages([{ ...post, body: '' }, post])[0]?.id, 7, 'Malformed posts do not discard usable StockTwits evidence');
    assertEqual(isStockTwitsEnabled({ STOCKTWITS_ENABLED: 'true' }), true, 'StockTwits requires explicit provider opt-in');
    assertEqual(isStockTwitsRateLimitStatus(429), true, 'StockTwits rate limits trigger provider cooldown');
    assertEqual(isStockTwitsRateLimitStatus(500), false, 'StockTwits transient server errors do not create a long cooldown');
    const now = new Date('2026-07-26T12:00:00.000Z');
    assertEqual(isAuraCacheFresh('2026-07-20T12:00:00.000Z', now), true, 'recent AI analysis remains eligible');
    assertEqual(isAuraCacheFresh('2026-07-18T11:59:59.000Z', now), false, 'AI analysis older than seven days is rejected');
    assertEqual(isAuraCacheFresh('invalid', now), false, 'invalid AI cache dates are rejected');
}

function runPutCallTests() {
    const retrievedAt = '2026-10-22T01:00:00.000Z';
    const ratioTable = '<table><tr><td>TOTAL PUT/CALL RATIO</td><td>0.74</td></tr></table>';
    const parsed = parseCboePutCallRatio(
        ratioTable,
        retrievedAt,
    );

    assertTrue(parsed !== null, 'Cboe put/call ratio parser returns data');
    assertEqual(parsed?.ratio, 0.74, 'Cboe put/call ratio parser value');
    assertEqual(parsed?.reportDate, null, 'Cboe without a source date never promotes retrieval to observation');
    assertEqual(parsed?.retrievedAt, retrievedAt, 'Cboe retrieval time remains explicit');

    // Minimal fixture of the dedicated date-control markup observed at the existing
    // Cboe endpoint on 22 October 2026. Ratios are synthetic test values.
    const dateControl = (value: string) => `<input type="text" placeholder="yyyy/mm/dd" value="${value}"/>`;
    const datedHtml = dateControl('21 October 2026') + ratioTable;
    const firstRead = parseCboePutCallRatio(datedHtml, '2026-10-21T22:00:00.000Z');
    const nextRead = parseCboePutCallRatio(datedHtml, retrievedAt);
    assertEqual(firstRead?.reportDate, '2026-10-21', 'Cboe date comes from the selected report');
    assertEqual(nextRead?.reportDate, firstRead?.reportDate, 'Refetching Cboe does not create another observation date');
    assertEqual(nextRead?.retrievedAt, retrievedAt, 'A refetch advances only the retrieval clock');
    assertEqual(nextRead?.ratio, parsed?.ratio, 'Correct observation provenance does not change the reading');
    for (const [value, expected] of [
        ['29 February 2024', '2024-02-29'], ['29 February 2025', null],
        ['31 April 2026', null], ['21 Unknown 2026', null], ['2026-10-21', '2026-10-21'],
        ['23 October 2026', null], ['2026-10-23', null],
    ] as const) {
        assertEqual(parseCboePutCallRatio(dateControl(value) + ratioTable, retrievedAt)?.reportDate, expected, `Cboe validates calendar date ${value}`);
    }
    assertEqual(parseCboePutCallRatio('<footer>Copyright 2026. Updated 21 October 2026.</footer>' + ratioTable, retrievedAt)?.reportDate, null, 'An unrelated page date is not the report date');
    assertEqual(parseCboePutCallRatio(dateControl('20 October 2026') + datedHtml, retrievedAt)?.reportDate, null, 'Conflicting report controls withhold the observation date');
    assertEqual(parseCboePutCallRatio(dateControl('invalid') + datedHtml, retrievedAt)?.reportDate, null, 'Malformed competing report controls are not silently ignored');
    assertEqual(parseCboePutCallRatio(dateControl('21 October 2026') + datedHtml, retrievedAt)?.reportDate, '2026-10-21', 'Matching duplicate controls retain the same source date');
    assertEqual(parseCboePutCallRatio(`<script>const example = '${dateControl('20 October 2026')}';</script>` + datedHtml, retrievedAt)?.reportDate, '2026-10-21', 'Script text cannot supply a conflicting report date');
    assertEqual(parseCboePutCallRatio(datedHtml, 'invalid')?.reportDate, null, 'A source date cannot be verified against an invalid retrieval clock');
    assertEqual(normalizePutCallRatio(0.55), 100, 'low put/call maps to greed/complacency');
    assertEqual(normalizePutCallRatio(1.25), 0, 'high put/call maps to fear/hedging');
    assertEqual(normalizePutCallRatio(0.90), 50, 'middle put/call maps to neutral');
}

function runNaaimTests() {
    const parsed = parseNaaimExposure(
        '<table><tr><td>05/06/2026</td><td>96.67</td><td>0</td></tr></table>',
        '2026-05-13T00:00:00.000Z'
    );

    assertTrue(parsed !== null, 'NAAIM parser returns data');
    assertEqual(parsed?.exposure, 96.67, 'NAAIM parser value');
    assertEqual(parsed?.reportDate, '2026-05-06', 'NAAIM parser report date');
    assertEqual(parsed?.retrievedAt, '2026-05-13T00:00:00.000Z', 'NAAIM keeps retrieval separately from the weekly observation');
    const headline = "<h2>This week's NAAIM Exposure Index number is: 96.67</h2>";
    const undated = parseNaaimExposure(headline, '2026-05-13T00:00:00.000Z');
    const refetched = parseNaaimExposure(headline, '2026-05-14T00:00:00.000Z');
    assertEqual(undated?.reportDate, null, 'An undated NAAIM headline has no observation date');
    assertEqual(refetched?.reportDate, null, 'Refetching an undated NAAIM headline cannot establish freshness');
    assertEqual(refetched?.retrievedAt, '2026-05-14T00:00:00.000Z', 'Undated NAAIM retains its actual retrieval time');
    assertEqual(refetched?.exposure, parsed?.exposure, 'Unknown observation dates do not substitute a new value');
    assertEqual(parseNaaimExposure('<table><tr><td>02/30/2026</td><td>96.67</td><td>0</td></tr></table>', '2026-05-13T00:00:00.000Z')?.reportDate, null, 'Invalid NAAIM dates remain unknown instead of overflowing to another month');
    const futureNaaim = parseNaaimExposure('<table><tr><td>05/14/2026</td><td>96.67</td><td>0</td></tr></table>', '2026-05-13T23:59:59.000Z');
    assertEqual(futureNaaim?.reportDate, null, 'A NAAIM source date after its retrieval day is not a verified observation');
    assertEqual(futureNaaim?.exposure, parsed?.exposure, 'Withholding a future date preserves the source reading');
    assertEqual(parseNaaimExposure('<p>Public data is delayed three months. Subscribe for current data.</p><iframe src="https://index.naaim.org/"></iframe>', '2026-05-13T00:00:00.000Z'), null, 'A provider page without a reading remains unavailable; no delay-based date is inferred');
    assertEqual(normalizeNaaimExposure(40), 0, 'low manager exposure maps to fear');
    assertEqual(normalizeNaaimExposure(90), 100, 'high manager exposure maps to greed/crowding');
    assertEqual(normalizeNaaimExposure(65), 50, 'middle manager exposure maps to neutral');

    const withNaaim = calculateCompositeScoreV2([
        indicator({ name: 'vix', value: 18, score: 50 }),
        indicator({ name: 'social', value: 0.2, score: 60 }),
        indicator({ name: 'put_call', value: 0.74, score: 73 }),
        indicator({ name: 'naaim', value: 96.67, score: 100 }),
    ], { market: 'US', mode: 'standard' });

    assertEqual(withNaaim.components.naaim, undefined, 'NAAIM is excluded from scored US components');
    assertEqual(withNaaim.metadata.weight_distribution.naaim, undefined, 'NAAIM carries no scored weight');

    const fullWithoutNaaim = calculateCompositeScoreV2([
        indicator({ name: 'vix', value: 18, score: 50, metadata: { timestamp_basis: 'observed' } }),
        indicator({ name: 'social', value: 0.2, score: 60, metadata: { timestamp_basis: 'observed' } }),
        indicator({ name: 'put_call', value: 0.74, score: 73, metadata: { timestamp_basis: 'observed' } }),
        indicator({ name: 'aaii', value: 35, score: 50, metadata: { timestamp_basis: 'observed' } }),
    ], { market: 'US', mode: 'standard' });

    assertNear(fullWithoutNaaim.metadata.coverage_adjustment?.missing_weight ?? 1, 0, 0.001, 'omitting NAAIM yields zero missing weight when scored US inputs are present');
    assertNear(fullWithoutNaaim.metadata.coverage_adjustment?.active_weight ?? 0, 1, 0.001, 'scored US inputs provide full coverage without NAAIM');
    const coverageWithoutNaaim = marketEvidenceCoverage(fullWithoutNaaim, '2026-05-13');
    assertEqual(coverageWithoutNaaim.unavailableKeys.length, 0, 'omitting NAAIM creates no unavailableKeys entry');
}

function runCoverageAdjustmentTests() {
    const reducedCoverage = calculateCompositeScoreV2([
        indicator({ name: 'vix', value: 16.3, score: 78 }),
        indicator({ name: 'aaii', value: 36.3, score: 54 }),
        indicator({ name: 'put_call', value: 0.93, score: 46 }),
        indicator({ name: 'naaim', value: 95.6, score: 100 }),
    ], { market: 'US', mode: 'standard' });

    assertEqual(reducedCoverage.composite_score, 61, '85% source coverage shrinks active score toward neutral');
    assertNear(reducedCoverage.metadata.coverage_adjustment?.active_weight ?? 0, 0.85, 0.001, 'active coverage is preserved');
    assertNear(reducedCoverage.metadata.coverage_adjustment?.missing_weight ?? 0, 0.15, 0.001, 'missing coverage is explicit');
    assertNear(reducedCoverage.metadata.coverage_adjustment?.active_points ?? 0, 53.9, 0.001, 'active driver points use base weights');
    assertNear(reducedCoverage.metadata.coverage_adjustment?.neutral_points ?? 0, 7.5, 0.001, 'missing coverage adds neutral points');
}

function runBuffettTests() {
    const gdp = parseFredLatestObservation(
        'Q1 2026: <span class="series-meta-observation-value">31,856.257</span>'
    );
    const equities = parseFredLatestObservation(
        'Q4 2025: <span class="series-meta-observation-value">51,375,828</span>'
    );

    assertTrue(gdp !== null, 'FRED GDP parser returns data');
    assertTrue(equities !== null, 'FRED equities parser returns data');
    assertEqual(gdp?.reportDate, '2026-03-31', 'FRED GDP parser quarter-end date');
    assertEqual(equities?.reportDate, '2025-12-31', 'FRED equities parser quarter-end date');

    if (!gdp || !equities) {
        throw new Error('FRED parser unexpectedly returned null');
    }

    const buffett = buildBuffettIndicator(equities, gdp);
    assertEqual(buffett.ratioPct, 161.3, 'Buffett Indicator ratio');
    assertEqual(buffett.label, 'Elevated valuation backdrop', 'Buffett Indicator label');
}

function runMarketContextTests() {
    const yieldCurveObservation = parseFredSeriesObservation(
        '2026-07-14:&nbsp; <span class="series-meta-observation-value">0.74</span>'
    );
    const nfciObservation = parseFredSeriesObservation(
        '2026-07-03: <span class="series-meta-observation-value">-0.515</span>'
    );

    assertTrue(yieldCurveObservation !== null, 'FRED daily series parser returns yield-curve data');
    assertTrue(nfciObservation !== null, 'FRED daily series parser returns NFCI data');
    if (!yieldCurveObservation || !nfciObservation) throw new Error('FRED context parser unexpectedly returned null');

    assertEqual(buildYieldCurveContext(yieldCurveObservation).state, 'normal', 'positive curve spread is normal');
    assertEqual(buildFinancialConditionsContext(nfciObservation).stance, 'looser', 'negative NFCI is looser than average');

    const malaysia = parseMalaysiaBenchmarkPage(`
        OVERNIGHT POLICY RATE 2.75% as at 07 May 2026
        MGS 10 YEAR YIELD 3.64% as at 14 Jul 2026
        MYOR 2.75% as at 14 Jul 2026
        Trading Date: 14 Jul 2026
        Malaysian Government Securities (MGS) - Conventional
        MGS Benchmarks Trading Yields Total Volume (MYR mil) Daily change (bps)
        Tenor Maturity Coupon (%) Low (%) High (%) Close (%)
        10Y July 2035 3.48 3.64 3.66 3.64 453.80 2
        3Y March 2029 3.24 3.26 3.28 3.28 114.75 2
        Malaysian Government Investment Issues (MGII)
        Short-Term Bills Type of Bills Up to 3-mth abv. 3 to 6-mth abv. 6 to 12-mth
        BNM Monetary Notes 2.93 2.97 3.01
        For specific enquiries on:
    `);

    assertTrue(malaysia !== null, 'BNM benchmark parser returns Malaysia rates');
    if (!malaysia) throw new Error('BNM benchmark parser unexpectedly returned null');
    assertEqual(malaysia.mgs_3y_pct, 3.28, 'BNM MGS 3Y close');
    assertEqual(malaysia.mgs_10y_pct, 3.64, 'BNM MGS 10Y close');
    assertEqual(malaysia.curve_spread_pct, 0.36, 'BNM MGS curve spread');
    assertEqual(malaysia.opr_report_date, '2026-05-07', 'BNM OPR report date');
    assertEqual(malaysia.short_term_bill_3m_pct, 2.93, 'BNM short-term bill 3M rate');

    const breadth = buildBreadthContext(
        { history: { closes: [], adjustedCloses: [100, 110], volumes: [] } },
        { history: { closes: [], adjustedCloses: [100, 105], volumes: [] } },
        '2026-07-15'
    );
    assertTrue(breadth !== null, 'breadth builder returns equal-weight context');
    assertEqual(breadth?.relative_return_pct, 5, 'equal-weight relative return');
    assertEqual(breadth?.period_label, '1Y', 'breadth period label');
}

function runDriverChangeTests() {
    const current = [
        { key: 'vix', name: 'Volatility Index', contribution: 24 },
        { key: 'social', name: 'Social Sentiment', contribution: 12 },
        { key: 'put_call', name: 'Put/Call Ratio', contribution: 3 },
    ];
    const previous = [
        { key: 'vix', name: 'Volatility Index', contribution: 31 },
        { key: 'social', name: 'Social Sentiment', contribution: 7 },
        { key: 'aaii', name: 'AAII Sentiment', contribution: 2 },
    ];

    const changes = calculateDriverChanges(current, previous);

    assertEqual(changes[0]?.key, 'vix', 'largest driver change sorts first');
    assertEqual(changes[0]?.delta, -7, 'driver change subtracts prior contribution');
    assertEqual(changes[1]?.key, 'social', 'second-largest driver change');
    assertEqual(changes[1]?.delta, 5, 'positive driver change is preserved');
    assertEqual(changes[2]?.key, 'put_call', 'new driver remains attributable');
    assertEqual(changes[2]?.previous_contribution, 0, 'new driver has zero prior contribution');
    assertEqual(changes[3]?.key, 'aaii', 'removed driver remains attributable');
    assertEqual(changes[3]?.current_contribution, 0, 'removed driver has zero current contribution');

    const fractionalChanges = calculateDriverChanges(
        [{ key: 'vix', name: 'Volatility Index', contribution: 10.4 }],
        [{ key: 'vix', name: 'Volatility Index', contribution: 10.1 }],
    );
    assertNear(fractionalChanges[0]?.delta ?? 0, 0.3, 0.001, 'fractional contribution shifts are preserved');
    assertEqual(calculateDriverChanges(current, current).length, 0, 'unchanged contributions produce no attribution');

    const reading = (key: string, score: number, weight: number, raw: number, observed: string) => ({ key, name: key.toUpperCase(), score, weight, raw_value: raw, last_updated: observed, timestamp_basis: 'observed' as const });
    const before = [reading('vix', 40, 0.5, 22, '2026-10-20T20:00:00.000Z'), reading('aaii', 60, 0.2, 35, '2026-10-16T00:00:00.000Z'), reading('naaim', 55, 0.1, 70, '2026-10-15T00:00:00.000Z')];
    const after = [reading('vix', 47, 0.6, 18.4, '2026-10-21T20:00:00.000Z'), reading('aaii', 60, 0.2, 35, '2026-10-16T00:00:00.000Z'), reading('put_call', 30, 0.1, 1.1, '2026-10-21T21:00:00.000Z')];
    const rawBefore = 40 * 0.5 + 60 * 0.2 + 55 * 0.1 + (1 - 0.8) * 50;
    const rawAfter = 47 * 0.6 + 60 * 0.2 + 30 * 0.1 + (1 - 0.9) * 50;
    const accounting = reconcileScoreChange({ current: after, previous: before, currentScore: Math.round(rawAfter), previousScore: Math.round(rawBefore), currentModelVersion: '2.0.0', previousModelVersion: null });
    const total = accounting.component_delta + accounting.neutral_fallback.delta + accounting.rounding_residual;
    assertNear(total, accounting.reported_delta, 1e-6, 'component, neutral-fallback and residual rows reconcile to the reported delta');
    assertNear(accounting.neutral_fallback.delta, -5, 1e-6, 'neutral fallback shrinks when missing weight falls from 20% to 10%');
    assertNear(accounting.rounding_residual, Math.round(rawAfter) - Math.round(rawBefore) - (rawAfter - rawBefore), 1e-6, 'rounding residual is explicit');
    const vixRow = accounting.components.find((row) => row.key === 'vix');
    assertNear((vixRow?.score_effect ?? 0) + (vixRow?.weight_effect ?? 0), vixRow?.delta ?? NaN, 1e-6, 'score and weight effects decompose a component delta');
    assertEqual(vixRow?.new_observation, true, 'a later observation timestamp is identified as a new observation');
    assertEqual(accounting.components.find((row) => row.key === 'aaii')?.status, 'unchanged', 'an identical reading is unchanged');
    assertEqual(accounting.components.find((row) => row.key === 'aaii')?.new_observation, false, 'the same observation timestamp is not a new observation');
    assertEqual(accounting.components.find((row) => row.key === 'put_call')?.status, 'became-available', 'a new input is reported as available');
    assertEqual(accounting.components.find((row) => row.key === 'naaim')?.status, 'became-unavailable', 'a dropped input is reported as unavailable');
    assertEqual(accounting.weights_changed, true, 'applied weight changes are flagged');
    assertEqual(accounting.model_version.changed, null, 'a missing earlier model version is not presumed unchanged');
    assertEqual(parseStoredComponentReadings({ vix: { display_name: 'VIX', score: 40 } }), null, 'archived components without weights cannot be reconciled');

    const stored = parseStoredDriverContributions([
        { key: 'vix', name: 'Volatility Index', contribution: 10.25 },
        { key: 'invalid', name: 'Invalid driver', contribution: '10' },
    ]);
    assertEqual(stored?.length, 1, 'stored driver parser excludes malformed entries');
    assertEqual(stored?.[0]?.contribution, 10.25, 'stored driver parser preserves fractional values');
    assertEqual(parseStoredDriverContributions({ key: 'vix' }), null, 'legacy non-array driver payload is marked unavailable');

    const storedComponents = parseStoredComponentContributions({
        vix: { display_name: 'Volatility Index', score: 40.5, weight: 0.35 },
        invalid: { display_name: 'Invalid', score: '40', weight: 0.2 },
    });
    assertEqual(storedComponents?.length, 1, 'stored component parser excludes malformed entries');
    assertNear(storedComponents?.[0]?.contribution ?? 0, 14.175, 0.001, 'stored components reconstruct exact prior contribution');
}

function runMarketCalibrationTests() {
    const calibration = calculateMarketCalibration({
        mode: 'standard', benchmarkSymbol: 'VOO', benchmarkName: 'Vanguard S&P 500 ETF',
        snapshots: [
            { date: '2026-01-01', score: 70, tier: 'buy', origin: 'observed', modelVersion: null },
            { date: '2026-01-02', score: 30, tier: 'sell', origin: 'reconstructed', modelVersion: '2.0.0', coverageNote: 'Neutral fallbacks used.' },
        ],
        prices: [
            { date: '2026-01-02', close: 100 },
            { date: '2026-01-09', close: 110 },
            { date: '2026-02-02', close: 120 },
        ],
    });
    const week = calibration.horizons.find((horizon) => horizon.days === 7)!;
    assertEqual(week.cohorts.find((cohort) => cohort.zone === 'positive')?.sample_count, 1, 'calibration groups positive-zone snapshots');
    assertEqual(week.cohorts.find((cohort) => cohort.zone === 'positive')?.average_forward_return_pct, 10, 'calibration calculates one-week forward return');
    assertEqual(week.cohorts.find((cohort) => cohort.zone === 'positive')?.median_forward_return_pct, 10, 'calibration calculates median forward return');
    assertEqual(week.cohorts.find((cohort) => cohort.zone === 'positive')?.positive_return_rate_pct, 100, 'calibration calculates positive-return frequency');
    assertEqual(week.cohorts.find((cohort) => cohort.zone === 'negative')?.reconstructed_count, 1, 'calibration exposes reconstructed provenance');
    assertEqual(week.cohorts.find((cohort) => cohort.zone === 'positive')?.alignment_rate_pct, 100, 'calibration measures directional alignment');
    assertEqual(week.cohorts.find((cohort) => cohort.zone === 'negative')?.alignment_rate_pct, 0, 'calibration identifies a directionally wrong prior read');
    assertEqual(week.baseline.sample_count, 2, 'calibration baseline includes every eligible score snapshot');
    assertEqual(week.baseline.observed_count, 1, 'calibration baseline preserves observed provenance');
    assertEqual(week.baseline.reconstructed_count, 1, 'calibration baseline preserves reconstructed provenance');
    assertEqual(week.baseline.median_forward_return_pct, 10, 'calibration baseline calculates its median from underlying outcomes');
    assertEqual(week.baseline.positive_return_rate_pct, 100, 'calibration baseline calculates all-score positive frequency');
    assertEqual(week.observations.length, 2, 'calibration exposes every eligible score-to-return observation for plotting');
    assertEqual(week.observations[0]?.forward_return_pct, 10, 'calibration plot observations retain the raw forward return');
    assertEqual(week.observations[1]?.origin, 'reconstructed', 'calibration plot observations retain reconstruction provenance');
    assertEqual(week.observations[0]?.tier, 'buy', 'calibration observations retain the point-in-time tier for alignment cases');
    assertEqual(calibration.timeline.length, 2, 'calibration exposes synchronized score and benchmark timeline points');
    assertEqual(calibration.timeline[0]?.benchmark_rebased, 100, 'calibration timeline rebases the benchmark to the first eligible score date');
    assertEqual(calibration.timeline[1]?.model_version, '2.0.0', 'calibration timeline retains recorded model versions');
    assertEqual(calibration.timeline[1]?.coverage_note, 'Neutral fallbacks used.', 'calibration timeline retains reconstruction coverage');
    assertEqual(calibration.data_start_date, '2026-01-01', 'calibration exposes its first eligible score date');
    assertEqual(calibration.data_through_date, '2026-01-02', 'calibration exposes its latest eligible score date');

    const timelineOnlyHistory = calculateMarketCalibration({
        mode: 'standard', benchmarkSymbol: 'VOO', benchmarkName: 'Vanguard S&P 500 ETF',
        snapshots: [
            { date: '2020-01-03', score: 58, tier: 'neutral', origin: 'reconstructed', validationEligible: false },
            { date: '2026-01-02', score: 70, tier: 'buy', origin: 'observed' },
        ],
        prices: [
            { date: '2020-01-03', close: 50 },
            { date: '2026-01-02', close: 100 },
            { date: '2026-01-09', close: 110 },
            { date: '2026-02-02', close: 120 },
        ],
    });
    assertEqual(timelineOnlyHistory.timeline.length, 2, 'limited long-range history remains visible on the synchronized timeline');
    assertEqual(timelineOnlyHistory.timeline_only_snapshot_count, 1, 'calibration reports limited rows that are timeline-only');
    assertEqual(timelineOnlyHistory.horizons[0].baseline.sample_count, 1, 'timeline-only history is excluded from forward validation statistics');

    const unequalZones = calculateMarketCalibration({
        mode: 'standard', benchmarkSymbol: 'VOO', benchmarkName: 'Vanguard S&P 500 ETF',
        snapshots: [
            { date: '2026-01-01', score: 70, tier: 'buy' },
            { date: '2026-01-20', score: 70, tier: 'buy' },
            { date: '2026-02-10', score: 70, tier: 'buy' },
            { date: '2026-03-01', score: 30, tier: 'sell' },
        ],
        prices: [
            { date: '2026-01-01', close: 100 }, { date: '2026-01-08', close: 110 },
            { date: '2026-01-20', close: 100 }, { date: '2026-01-27', close: 120 },
            { date: '2026-02-10', close: 100 }, { date: '2026-02-17', close: 130 },
            { date: '2026-03-01', close: 100 }, { date: '2026-03-08', close: 50 },
        ],
    });
    assertEqual(unequalZones.horizons[0].baseline.median_forward_return_pct, 15, 'all-score baseline median uses raw outcomes rather than averaging zone medians');
    assertEqual(unequalZones.horizons[0].baseline.positive_return_rate_pct, 75, 'all-score baseline frequency reflects every eligible outcome');
    assertEqual(calibration.minimum_sample_size, 5, 'calibration exposes its minimum display sample');
    assertEqual(calibration.directional_sample_size, 20, 'calibration requires a larger sample for an established directional read');
    assertEqual(calibration.observed_snapshot_count, 1, 'calibration counts observed snapshots');
    assertEqual(calibration.reconstructed_snapshot_count, 1, 'calibration counts reconstructed snapshots');

    const reconstructionOnly = calculateMarketCalibration({
        mode: 'standard', benchmarkSymbol: 'VOO', benchmarkName: 'Vanguard S&P 500 ETF',
        snapshots: Array.from({ length: 20 }, (_, index) => ({ date: `2026-01-${String(index + 1).padStart(2, '0')}`, score: 60, tier: 'neutral' as const, origin: 'reconstructed' as const })),
        prices: Array.from({ length: 60 }, (_, index) => ({ date: `2026-${index < 31 ? '01' : '02'}-${String((index % 31) + 1).padStart(2, '0')}`, close: 100 + index })),
    });
    assertEqual(reconstructionOnly.horizons[0].cohorts.find((cohort) => cohort.zone === 'mixed')?.evidence_level, 'preliminary', 'reconstruction-only history cannot claim an established edge');

    assertEqual(getCalibrationZone(39), 'negative', 'calibration zone includes the negative upper boundary');
    assertEqual(getCalibrationZone(40), 'mixed', 'calibration zone includes the mixed lower boundary');
    assertEqual(getCalibrationZone(65), 'positive', 'calibration zone includes the positive lower boundary');
    assertEqual(getCalibrationZone(85), 'strong-positive', 'calibration zone includes the strong-positive lower boundary');
    assertEqual(getCalibrationZone(Number.NaN), null, 'non-finite scores do not select a calibration zone');

    const insufficientOutcomes = selectSimilarScoreOutcomes(70, calibration);
    assertEqual(insufficientOutcomes[0]?.state, 'insufficient', 'valid cohorts below the display minimum remain insufficient');
    assertEqual(selectSimilarScoreOutcomes(70, null)[0]?.state, 'unavailable', 'missing calibration produces an unavailable outcome');

    const preliminaryOutcomes = selectSimilarScoreOutcomes(60, reconstructionOnly);
    assertEqual(preliminaryOutcomes[0]?.state, 'preliminary', 'typed preliminary evidence is reused without reclassification');
    assertTrue(preliminaryOutcomes[0]?.baseline !== null, 'usable all-score baseline is attached to the selected outcome');

    const observedDates = Array.from({ length: 20 }, (_, index) => new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10));
    const benchmarkPrices = Array.from({ length: 70 }, (_, index) => ({
        date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
        close: 100 + index,
    }));
    const establishedCalibration = calculateMarketCalibration({
        mode: 'standard', benchmarkSymbol: 'VOO', benchmarkName: 'Vanguard S&P 500 ETF',
        snapshots: observedDates.map((date) => ({ date, score: 70, tier: 'buy' as const, origin: 'observed' as const })),
        prices: benchmarkPrices,
    });
    assertEqual(selectSimilarScoreOutcomes(70, establishedCalibration)[0]?.state, 'established', 'typed established evidence is reused without reclassification');

    const missingMonth = structuredClone(establishedCalibration);
    missingMonth.horizons = missingMonth.horizons.filter((horizon) => horizon.days !== 30);
    assertEqual(selectSimilarScoreOutcomes(70, missingMonth)[0]?.state, 'established', 'an available horizon remains usable when the other is missing');
    assertEqual(selectSimilarScoreOutcomes(70, missingMonth)[1]?.state, 'unavailable', 'a missing horizon is unavailable without hiding the available horizon');

    const malformedCalibration = structuredClone(establishedCalibration);
    const malformedWeek = malformedCalibration.horizons.find((horizon) => horizon.days === 7)?.cohorts.find((cohort) => cohort.zone === 'positive');
    if (malformedWeek) malformedWeek.median_forward_return_pct = Number.NaN;
    assertEqual(selectSimilarScoreOutcomes(70, malformedCalibration)[0]?.state, 'unavailable', 'non-finite calibration statistics produce an unavailable outcome');

    const malformedBaseline = structuredClone(establishedCalibration);
    malformedBaseline.horizons[0].baseline.positive_return_rate_pct = Number.NaN;
    const outcomeWithoutBaseline = selectSimilarScoreOutcomes(70, malformedBaseline)[0];
    assertEqual(outcomeWithoutBaseline?.state, 'established', 'malformed baseline does not hide a valid current-zone outcome');
    assertEqual(outcomeWithoutBaseline?.baseline, null, 'malformed baseline is withheld from the selected outcome');

    const malformedObservations = structuredClone(establishedCalibration);
    malformedObservations.horizons[0].observations[0].score = Number.NaN;
    const outcomeWithoutPlot = selectSimilarScoreOutcomes(70, malformedObservations)[0];
    assertEqual(outcomeWithoutPlot?.state, 'established', 'malformed plot data does not hide a valid current-zone outcome');
    assertEqual(outcomeWithoutPlot?.observations.length, 0, 'malformed plot observations are withheld as one inconsistent distribution');
    assertEqual(getOutcomePeriodDetails(outcomeWithoutPlot), null, 'invalid detail records do not show individual periods');
    assertEqual(getOutcomePeriodDetails(insufficientOutcomes[0]), null, 'periods retain the minimum sample gate');

    const dateAt = (day: number) => new Date(Date.UTC(2026, 0, day)).toISOString().slice(0, 10);
    const monthlyReturns = [6, -4, 0, 10, 2, -2];
    const distributionCalibration = calculateMarketCalibration({
        mode: 'standard', benchmarkSymbol: 'VOO', benchmarkName: 'Vanguard S&P 500 ETF',
        snapshots: [
            ...Array.from({ length: 6 }, (_, index) => ({
                date: dateAt(index + 1), score: index % 2 === 0 ? 65 : 84, tier: 'buy' as const,
                origin: index === 0 ? 'reconstructed' as const : 'observed' as const,
            })),
            { date: dateAt(7), score: 64, tier: 'neutral' },
            { date: dateAt(8), score: 85, tier: 'strong-buy' },
            { date: dateAt(9), score: 70, tier: 'buy', validationEligible: false },
            { date: dateAt(14), score: 70, tier: 'buy' },
        ],
        prices: Array.from({ length: 40 }, (_, index) => ({ date: dateAt(index + 1), close: 100 + (monthlyReturns[index - 30] ?? 0) })),
    });
    const [weekOutcome, monthOutcome] = selectSimilarScoreOutcomes(70, distributionCalibration);
    const weekDetails = getOutcomePeriodDetails(weekOutcome);
    const monthDetails = getOutcomePeriodDetails(monthOutcome);
    const weekPeriods = weekDetails?.periods;
    const comparison = (similar: number, all: number) => describeOutcomeRateComparison({
        ...weekOutcome,
        cohort: { ...weekOutcome.cohort!, positive_return_rate_pct: similar },
        baseline: { ...weekOutcome.baseline!, positive_return_rate_pct: all },
    }, 'VOO');
    assertEqual(comparison(68.8, 69.2), 'VOO rose equally often after similar scores and across all scores in this sample (both round to 69%).', 'up rates that display equally are described as equal');
    assertTrue(comparison(72, 69)?.includes('rose more often after similar scores (72%) than across all scores (69%)') ?? false, 'higher similar-score frequency is descriptive');
    assertTrue(comparison(63, 69)?.includes('rose less often after similar scores (63%) than across all scores (69%)') ?? false, 'lower similar-score frequency is descriptive');
    assertEqual(describeOutcomeRateComparison(outcomeWithoutBaseline, 'VOO'), null, 'an invalid baseline withholds the comparison');
    assertEqual(describeOutcomeRateComparison(insufficientOutcomes[0], 'VOO'), null, 'small cohorts withhold the comparison');
    assertEqual(monthDetails?.middleRange?.[0], -1.5, 'the middle range interpolates the 25th percentile of unsorted returns');
    assertEqual(monthDetails?.middleRange?.[1], 5, 'the middle range interpolates the 75th percentile of unsorted returns');
    assertEqual(weekDetails?.middleRange?.[0], 0, 'the middle range includes flat returns');
    const inconsistentReturns = getOutcomePeriodDetails({
        ...monthOutcome,
        observations: monthOutcome.observations.map(row => row.date === dateAt(2) ? { ...row, forward_return_pct: -40 } : row),
    });
    assertEqual(inconsistentReturns?.periods.length, 6, 'a return mismatch retains the count-reconciled individual records');
    assertEqual(inconsistentReturns?.middleRange, null, 'matching counts and origins cannot establish a range when return statistics disagree');
    const repeatedDate = weekPeriods![0].date;
    const otherDate = weekPeriods![1].date;
    assertEqual(getOutcomePeriodDetails({ ...weekOutcome, observations: weekOutcome.observations.map(row =>
        row.date === otherDate ? { ...row, date: repeatedDate } : row) }), null, 'duplicate dates cannot stand in for distinct similar days');
    assertEqual(weekOutcome.observations.length, 9, 'seven-day detail still includes all eligible score zones');
    assertEqual(weekPeriods?.length, 7, 'seven-day plot uses only observations inside the selected score boundaries');
    assertEqual(monthDetails?.periods.length, 6, 'thirty-day plot excludes the observation without a mature thirty-day outcome');
    assertEqual(weekPeriods?.at(-1)?.origin, 'reconstructed', 'the oldest period retains its provenance');
    assertEqual(weekPeriods?.[0].date, dateAt(14), 'periods are listed newest first');
    assertEqual(weekOutcome.cohort?.positive_return_rate_pct, 0, 'flat returns belong to the flat or down share');

    distributionCalibration.horizons[0].observations[0].score = 64;
    const [inconsistentWeek, intactMonth] = selectSimilarScoreOutcomes(70, distributionCalibration);
    assertEqual(inconsistentWeek.cohort?.sample_count, 7, 'a detail mismatch preserves the valid seven-day summary');
    assertEqual(getOutcomePeriodDetails(inconsistentWeek), null, 'a zone count mismatch withholds only the inconsistent distribution');
    assertEqual(getOutcomePeriodDetails(intactMonth)?.periods.length, 6, 'an inconsistent week leaves the thirty-day plot usable');

    const validationCases = calculateMarketCalibration({
        mode: 'standard', benchmarkSymbol: 'VOO', benchmarkName: 'Vanguard S&P 500 ETF',
        snapshots: [
            { date: '2026-01-01', score: 72, tier: 'buy' },
            { date: '2026-03-01', score: 28, tier: 'sell' },
            { date: '2026-05-01', score: 55, tier: 'neutral' },
            { date: '2026-07-01', score: 75, tier: 'buy' },
        ],
        prices: [
            { date: '2026-01-01', close: 100 }, { date: '2026-01-31', close: 90 },
            { date: '2026-03-01', close: 100 }, { date: '2026-03-31', close: 108 },
            { date: '2026-05-01', close: 100 }, { date: '2026-05-31', close: 106 },
            { date: '2026-07-01', close: 100 }, { date: '2026-07-31', close: 104 },
        ],
    });
    const cases = selectHistoricalValidationCases(validationCases);
    assertEqual(cases.mismatches.length, 2, 'validation cases expose every directional miss before applying the display limit');
    assertEqual(cases.mismatches[0]?.date, '2026-01-01', 'directional misses are ranked mechanically by absolute return');
    assertEqual(cases.aligned[0]?.date, '2026-07-01', 'validation cases retain strongest aligned examples');
    assertEqual(cases.neutral[0]?.date, '2026-05-01', 'neutral moves at or above five percent are disclosed');
}

function runMarketReconstructionTests() {
    const rows = [
        { date: '2026-01-01', vix: 15, social: 0.8 },
        { date: '2026-01-02', vix: 16, social: 0.6 },
        { date: 'invalid', vix: 0, social: 0.5 },
    ];
    const momentum = reconstructUsMarketScores({ rows, mode: 'standard', enableSocial: true });
    const contrarian = reconstructUsMarketScores({ rows, mode: 'contrarian', enableSocial: true });
    const withoutSocial = reconstructUsMarketScores({ rows, mode: 'standard', enableSocial: false });

    assertEqual(momentum.length, 2, 'reconstruction excludes invalid stored inputs');
    assertEqual(momentum[0]?.origin, 'reconstructed', 'reconstruction marks score provenance');
    assertEqual(momentum[0]?.score, contrarian[0]?.score, 'interpretation mode does not rewrite the underlying score');
    assertTrue(momentum[0]?.tier === 'buy' || momentum[0]?.tier === 'strong-buy', 'high reconstructed momentum score maps to a positive tier');
    assertTrue(contrarian[0]?.tier === 'sell' || contrarian[0]?.tier === 'strong-sell', 'the same reconstructed score maps to contrarian crowding risk');
    assertTrue(momentum[0]?.score !== withoutSocial[0]?.score, 'source toggle changes reconstructed score coverage');
}

function runUsScoreHistoryTests() {
    const date = '2026-05-13';
    for (const [vix, putCall, aaii, expected] of [
        [17, 0.7, 44, 78],
        [34, 1.15, 25, 16],
        [44, null, null, 22],
        [2, 0.55, 50, 98],
        [null, 0.55, 0, 47],
    ] as const) {
        const originals = Object.freeze({
            vix: Object.freeze({ raw_value: vix, last_updated: date, score: 80, weight: 0.20 }),
            put_call: Object.freeze({ raw_value: putCall, last_updated: '2026-05-12' }),
            aaii: Object.freeze({ raw_value: aaii, last_updated: '2026-05-06' }),
            naaim: Object.freeze({ raw_value: 100, last_updated: date, score: 100, weight: 0.15 }),
        });
        assertEqual(recalculateUsScoreV220(date, originals)?.score, expected, 'read-time calculation uses pinned v2.2.0 weights and raw normalizers');
    }

    const partial = recalculateUsScoreV220(date, {
        vix: { raw_value: 20, last_updated: '2026-05-13T20:00:00Z' },
        put_call: { raw_value: 0.70, last_updated: '2026-05-14' },
        aaii: { raw_value: 40, last_updated: '2026-05-06', retrieved_at: '2026-05-14T04:00:00Z' },
    });
    assertEqual(partial?.score, 58, 'missing or future readings use their configured neutral contribution');
    assertEqual(partial?.missing_inputs.join(','), 'put_call,aaii', 'partial history names missing inputs');
    assertEqual(recalculateUsScoreV220(date, {
        vix: { raw_value: '20', last_updated: date },
        put_call: { raw_value: null, score: 85 },
        aaii: { raw_value: -1, last_updated: date },
        naaim: { raw_value: 100 },
    }), undefined, 'no valid v2.2.0 inputs leaves no recalculated point');
}

function main() {
    runCoreScoringTests();
    runSourceIndicatorTests();
    runProviderBoundaryTests();
    runPutCallTests();
    runNaaimTests();
    runCoverageAdjustmentTests();
    runBuffettTests();
    runMarketContextTests();
    runDriverChangeTests();
    runMarketCalibrationTests();
    runMarketReconstructionTests();
    runUsScoreHistoryTests();
    assertTrue(true, 'scoring regression tests reached completion');
    console.log('Scoring regression tests passed.');
}

main();
