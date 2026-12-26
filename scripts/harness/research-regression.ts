import './due-review-regression';
import './watchlist-review-regression';
import './v9-command-search-regression';
import './v9-discover-pr4-regression';
import './discover-scan-changes-regression';
import './discover-rank-history-regression';
import './discover-rank-movement-regression';
import './discover-ranked-visit-regression';
import './forward-validation-regression';
import { assessCurrentResearch } from '../../src/lib/research/current-assessment';
import { getResearchAction } from '../../src/lib/research/decision';
import { parsePersistedResearchMonitoringRules, parseResearchCreateInput, parseResearchExpectedRevision, parseResearchRecord, parseResearchUpdateInput, parseResearchUpdateMode } from '../../src/lib/research/input';
import { appendQuickReviewNote, appendResearchReview, applyResearchUpdate, calculateResearchDecision, createResearchRecord, describeReviewChanges, latestReviewChanges, prepareStoredResearchRecord } from '../../src/lib/research/records';
import { defaultResearchMonitoringRules } from '../../src/lib/types/research';
import { calculateTechnicals } from '../../src/lib/research/technicals';
import { buildTechnicalOutlook } from '../../src/lib/research/technical-outlook';
import { calculateTechnicalSeries } from '../../src/lib/research/technical-series';
import { anchoredVwap, relativeStrengthSeries, volumeProfile } from '../../src/lib/research/chart-analysis';
import { parseYahooResearchChart, toYahooSymbol } from '../../src/lib/research/yahoo-research';
import { calculateValuation } from '../../src/lib/research/valuation';
import { cashDebtDisplay } from '../../src/lib/research/financial-display';
import { discoveryScoreBreakdown, discoveryTechnicalRiskEvidence, scoreDiscoveryCandidate } from '../../src/lib/research/discovery-score';
import { evaluateResearchAlerts, parseBuyZone } from '../../src/lib/research/alerts';
import { buildResearchAlertRequest } from '../../src/lib/research/alert-request';
import { buildResearchCalendarRequest } from '../../src/lib/research/calendar-request';
import { evaluateResearchStructuredTriggers, parseResearchStructuredTriggerSet, planInvalidationRuleDraft } from '../../src/lib/research/structured-triggers';
import { evaluateMarketAlert, getMarketAlertRulesForBriefing, parseMarketAlertRules, type MarketAlertRule } from '../../src/lib/market-alerts';
import { scoreDiscoveryQuality } from '../../src/lib/research/discovery-quality';
import { getConfiguredSecHeaders, parseSecCompanyFacts, parseSecTickerMapping } from '../../src/lib/research/sec-edgar';
import { parseYahooDatedOrdinaryShares, parseYahooFundamentalTimeseries } from '../../src/lib/research/yahoo-fundamentals';
import { calculateCohortPerformance, calculateHistorySignals, DISCOVERY_RANKING_VERSION } from '../../src/lib/research/discovery-history';
import {
    addPickerRun,
    buildPickerCandidateBrief,
    buildPickerRejectionSummary,
    createPickerRun,
    explainPickerSelection,
    parsePickerConfig,
    parsePickerRuns,
    pickerCohortEvidence,
    pickerObservedMovePercent,
    pickerRunSummary,
    removePickerRun,
    resolvePickerRuns,
    selectPickerCandidates,
} from '../../src/lib/research/picker';
import { sectorRelativeStrength } from '../../src/lib/research/discovery-sectors';
import { classifyEarlyTrend, classifyValuation, discoveryValuationEvidence } from '../../src/lib/research/discovery-opportunity';
import { describeContender, rankDiscoveryTiers } from '../../src/lib/research/discovery-ranking';
import { filterDiscoveryCandidates } from '../../src/lib/research/discovery-filters';
import { parseNasdaqInstitutionalHoldings } from '../../src/lib/research/institutional-ownership';
import { buildComparisonMetrics } from '../../src/lib/research/comparison';
import { buildResearchBenchmark, notApplicableResearchBenchmark } from '../../src/lib/research/benchmark';
import type { ResearchSnapshot } from '../../src/lib/types/research-snapshot';
import { parseResearchChartResponse, parseResearchQuoteBatchResponse, parseResearchSnapshotResponse } from '../../src/lib/research/snapshot-input';
import {
    getResearchQuoteBatch,
    parseResearchQuoteBatchRequest,
    researchQuoteBatchLimits,
} from '../../src/lib/research/quote-batch';
import type { ResearchQuoteData } from '../../src/lib/types/research-quote';
import { createSignalCache, SIGNAL_CACHE_TTL_MS } from '../../src/lib/signal-cache';
import { buildHistoricalValuationReport, HISTORICAL_VALUATION_PRICE_CONVENTION, historicalValuationLimits } from '../../src/lib/research/historical-valuation';
import { parseHistoricalValuationResponse } from '../../src/lib/research/historical-valuation-input';
import { parseHistoricalValuationRequest } from '../../src/lib/research/historical-valuation-request';
import { buildEvidenceFindings, buildResearchEvidence } from '../../src/lib/research/assistant';
import { parseResearchAssistantResponse } from '../../src/lib/research/assistant-input';
import { buildResearchInboxItems } from '../../src/lib/research/inbox';
import { parseResearchInboxResponse } from '../../src/lib/research/inbox-input';
import { inboxItemChange, inboxItemSignature, parseInboxState, snapshotInboxItems } from '../../src/lib/research/inbox-state';
import { buildResearchHandoffHref, getMarketResearchEmphasis, parseMarketResearchHandoff, type MarketResearchHandoff } from '../../src/lib/market-research-handoff';
import { buildResearchNotificationDigest, deliverResearchNotification, executeResearchNotificationDelivery, filterResearchNotificationItems, researchNotificationDigestKey, signResearchNotification, validateNotificationEndpoint } from '../../src/lib/research/notification-delivery';
import { compareDiscoveryVisits, parseDiscoveryVisitSnapshot, parseSavedDiscoveryViews, removeSavedDiscoveryView, upsertSavedDiscoveryView, type DiscoveryVisitSnapshot } from '../../src/lib/research/discovery-workspace';
import { calculatePositionPlanRisk, calculateSectorConcentration, positionPlanCurrencyIssue, positionPlanValueCount } from '../../src/lib/research/position-plan';
import { buildResearchCalendar, filterResearchCalendarEvents, getResearchCalendar } from '../../src/lib/research/calendar';
import { parseResearchCalendarInputs, parseResearchCalendarQuery } from '../../src/lib/research/calendar-input';
import { parseResearchCalendarResponse } from '../../src/lib/research/calendar-response';
import { calendarDateChanges, mergeResearchCalendarDateState, parseResearchCalendarDateState, snapshotResearchCalendarDates } from '../../src/lib/research/calendar-state';
import {
    buildResearchMacroEvents,
    parseBlsCalendarIcs,
    parseDosmReleaseCalendar,
    parseFomcCalendarHtml,
} from '../../src/lib/research/macro-calendar';
import {
    buildResearchRelativeUrl,
    mergeResearchSearchParams,
    parseResearchUrlDecision,
    parseResearchUrlDensity,
    parseResearchUrlMarket,
    parseResearchUrlQuery,
    resolveVisibleResearchSymbol,
} from '../../src/lib/research/url-state';
import { nextHorizontalTabIndex } from '../../src/lib/research/tab-navigation';
import { researchWorkspaceGroupFor, researchWorkspaceGroups } from '../../src/lib/research/workspace-navigation';
import {
    buildResearchVisitSnapshot,
    buildSinceLastVisitBriefing,
    buildSinceLastVisitChanges,
    buildTodayContinuationHref,
    buildTodayOwnerSummaries,
    createTodayMarketContinuation,
    createTodayResearchContinuation,
    parseResearchVisitSnapshot,
    parseTodayContinuation,
} from '../../src/lib/research/since-last-visit';
import {
    parseSinceLastVisitAlerts,
    parseSinceLastVisitMarket,
    parseSinceLastVisitSourceIssues,
} from '../../src/lib/research/since-last-visit-input';
import {
    getResearchStrategyTemplate,
    researchStrategyTemplateIds,
    researchStrategyTemplates,
} from '../../src/lib/research/research-strategy-templates';
import { buildResearchOutcomeAnalytics, decisionPeriodReturns, savedDecisionTimelines } from '../../src/lib/research/outcome-analytics';
import { buildPortfolioMarketAnalytics, buildPortfolioScenarios, buildPortfolioSummary } from '../../src/lib/research/portfolio-analytics';
import {
    buildCanonicalPortfolioCsvTemplate,
    buildPortfolioActualSummary,
    createPortfolioImportSnapshot,
    escapeSpreadsheetCell,
    mergePortfolioHoldingsSnapshots,
    parsePortfolioCsv,
    parsePortfolioHoldingsSnapshot,
    portfolioActualWeightPercent,
    portfolioImportLimits,
    previewPortfolioImportEffect,
    reconcilePortfolioHoldings,
} from '../../src/lib/portfolio/holdings';
import {
    buildCanonicalPortfolioTransactionCsvTemplate,
    createPortfolioTransactionImportSnapshot,
    mergePortfolioTransactionSnapshots,
    parsePortfolioTransactionCsv,
    parsePortfolioTransactionSnapshot,
    portfolioTransactionImportLimits,
    previewPortfolioTransactionImportEffect,
} from '../../src/lib/portfolio/transactions';
import { buildPortfolioTransactionReconciliation } from '../../src/lib/portfolio/transaction-reconciliation';
import { buildCoveredPortfolioAttribution } from '../../src/lib/portfolio/performance-attribution';
import {
    buildDividendDiscoveryPath,
    calculateIllustrativeGrossDividend,
    dividendEventDate,
    emptyDividendCashFlowSnapshot,
    filterDividendCashFlowEvents,
    migrateDividendCashFlowSnapshot,
    parseDividendCashFlowSnapshot,
    parseNasdaqDividendDiscovery,
    parseNasdaqDividendDiscoveryResponse,
    removeDividendCashFlowEvent,
    upcomingDividendCashFlowDigestEvents,
    upsertDividendCashFlowEvent,
} from '../../src/lib/portfolio/dividend-cashflow';
import { fetchNasdaqDividendDiscovery } from '../../src/lib/research/nasdaq-dividends';
import type {
    CashFlowPlanningEvent,
    DividendPlanningEvent,
} from '../../src/lib/types/dividend-cashflow';
import {
    buildPortfolioSimulationExport,
    portfolioSimulationLimits,
    simulatePortfolioScenario,
    type PortfolioSimulationLegInput,
} from '../../src/lib/portfolio/simulation';
import { guardrailComparison, planFreshCash } from '../../src/lib/portfolio/fresh-cash';
import { buildPortfolioSimulationPreviews } from '../../src/lib/portfolio/simulation-preview';
import { isResearchNotificationQuietHour, parseResearchNotificationSettings } from '../../src/lib/types/research-notification-settings';
import { buildPeerBenchmark } from '../../src/lib/research/peer-benchmark';
import { summarizeSourceHealth, type SourceHealthEntry } from '../../src/lib/types/source-health';
import { compareMarketReplaySnapshots, parseMarketReplayIndex, parseMarketReplaySnapshot, type MarketReplaySnapshot } from '../../src/lib/types/market-replay';
import { buildResearchDecisionPacket, changedDecisionPacketSections } from '../../src/lib/research/decision-packet';
import { createResearchValuationPlan } from '../../src/lib/research/research-valuation-plan';
import {
    appendProductAnalyticsEvent,
    buildProductAnalyticsSummary,
    parseProductAnalyticsEvent,
    parseProductAnalyticsState,
} from '../../src/lib/product-analytics';
import type { ProductAnalyticsEvent } from '../../src/lib/types/product-analytics';
import { buildMarketWatchlistExposure, normalizeExposureSector } from '../../src/lib/research/market-exposure';
import type { MarketSignal } from '../../src/lib/types/signal-v2';
import { buildThesisChangeItems, stageThesisChangeEvidence } from '../../src/lib/research/thesis-change';
import type { AssistedResearch } from '../../src/lib/types/research-assistant';
import { simulateMarketScore, tierForMarketScore } from '../../src/lib/market-sensitivity';
import { buildEvidenceCoverage } from '../../src/lib/research/evidence-coverage';
import {
    assessInvestmentPolicy,
    defaultInvestmentPolicy,
    investmentPolicyAssessmentLabel,
    investmentPolicyReviewLabel,
    parseInvestmentPolicy,
} from '../../src/lib/research/investment-policy';
import { buildResearchReadiness } from '../../src/lib/research/readiness';
import { checkOwnerAccess, issueOwnerAccessToken, ownerAccessCookieName, ownerAccessMaxAgeSeconds, ownerSecretMatches, readOwnerAccessSecret, verifyOwnerAccessToken } from '../../src/lib/owner-access';
import { hasPersonalReview, personalReviewAgeDays, personalReviewDate, reviewAgeCountdownDays, savedReviewMarkers } from '../../src/lib/research/review-lifecycle';
import { buildResearchWorkspaceAttention, parsePinnedResearchWorkspaces, togglePinnedResearchWorkspace } from '../../src/lib/research/workspace-pins';
import {
    calculateCurrencyPerformance,
    defaultCurrencyPerformanceSettings,
    parseCurrencyPerformanceSettings,
} from '../../src/lib/research/currency-performance';
import { buildEvidenceDocumentDiff } from '../../src/lib/research/evidence-document-diff';
import {
    buildPersistedResearchEvidenceBundle,
    buildResearchDocumentCitationDiff,
    canonicalPrimarySourceUrl,
    migrateResearchDocumentEvidenceSet,
    parseResearchDocumentEvidenceSet,
    researchDocumentContentDigest,
    splitPersistedResearchEvidence,
    type ResearchDocumentDiffItem,
} from '../../src/lib/research/document-evidence';
import {
    buildPortfolioFactorExposure,
    migrateResearchFactorAssumptionSet,
    parseResearchFactorAssumptionSet,
    researchFactorEvidenceIds,
} from '../../src/lib/research/factor-exposure';
import {
    buildOfficialSecFilingUrl,
    fetchSecFilingDiscovery,
    parseSecSubmissions,
} from '../../src/lib/research/sec-filings';
import { filingsSinceReview } from '../../src/lib/research/filings-since-review';
import type { ResearchDocumentCitation } from '../../src/lib/types/research';
import { buildResearchRelationshipGraph, relationshipsForSymbol } from '../../src/lib/research/relationship-graph';
import {
    applySavedPortfolioScenario,
    parseSavedPortfolioScenarios,
    portfolioScenarioLibraryLimit,
    removeSavedPortfolioScenario,
    upsertSavedPortfolioScenario,
    type SavedPortfolioScenario,
} from '../../src/lib/research/scenario-library';
import {
    addPaperDecision,
    buildDecisionReviewAnalytics,
    decisionReviewDueAt,
    decisionReviewHistoryKey,
    evaluatePaperDecision,
    paperDecisionLimit,
    paperDecisionMarketMovePercent,
    parsePaperDecisions,
    removePaperDecision,
    resolveDuePaperDecisions,
    resolvePaperDecision,
    type PaperDecision,
} from '../../src/lib/research/paper-decisions';
import {
    enqueueResearchWorkflowTask,
    getResearchWorkflowSourceDestination,
    getResearchWorkflowTemplate,
    parseResearchWorkflowTasks,
    sortResearchWorkflowTasks,
    upsertResearchWorkflowTask,
    type ResearchWorkflowTask,
} from '../../src/lib/research/workflow-queue';
import {
    buildLocalResearchSearchIndex,
    localResearchSearchGroups,
    localResearchSearchLimits,
    searchLocalResearchIndex,
} from '../../src/lib/research/local-search';
import {
    applyDiscoveryUniversePolicy,
    defaultDiscoveryUniversePolicy,
    parseDiscoveryUniversePolicy,
    parseSavedDiscoveryUniverses,
    removeSavedDiscoveryUniverse,
    upsertSavedDiscoveryUniverse,
} from '../../src/lib/research/discovery-policy';
import type { QualityDiscoveryResult } from '../../src/lib/types/research-discovery';
import {
    buildResearchSyncPreview,
    decryptResearchBackup,
    encryptResearchBackup,
    parseResearchBackupPayload,
    parseResearchRestoreRequest,
    validateEncryptedResearchBackup,
} from '../../src/lib/research/backup';
import {
    authorizeResearchSyncBearer,
    parseResearchSyncWriteRequest,
} from '../../src/lib/research/sync-vault';
import {
    buildResearchNativeNotification,
    parseResearchNativeNotificationSettings,
    researchNativeNotificationDigest,
} from '../../src/lib/research/native-notifications';
import {
    parseResearchLayoutDensity,
    parseSavedResearchLayouts,
    removeSavedResearchLayout,
    researchLayoutWorkspaces,
    researchSavedLayoutLimit,
    upsertSavedResearchLayout,
    type SavedResearchLayout,
} from '../../src/lib/research/saved-layouts';
import {
    createFirstRunSetupState,
    firstRunOwnerCompletedSteps,
    hasExistingFirstRunOwnerState,
    parseFirstRunSetupState,
    reconcileFirstRunSetupState,
    setFirstRunMonitoringSkipped,
    setFirstRunSetupStatus,
    updateFirstRunMarkets,
} from '../../src/lib/research/first-run';

const assertEqual = <T>(actual: T, expected: T, label: string) => {
    if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`);
};

const assertThrows = (callback: () => void, label: string) => {
    try {
        callback();
    } catch (error) {
        if (error instanceof Error) return;
        throw error;
    }
    throw new Error(`${label}: expected an error`);
};

const assertRejects = async (callback: () => Promise<unknown>, label: string) => {
    try {
        await callback();
    } catch (error) {
        if (error instanceof Error) return;
        throw error;
    }
    throw new Error(`${label}: expected a rejection`);
};

const runFirstRunSetupTests = () => {
    const initial = createFirstRunSetupState('2026-07-30T09:00:00.000Z');
    assertEqual(initial.status, 'active', 'first-run setup begins active');
    assertEqual(initial.completedSteps.length, 0, 'first-run setup begins without invented completion');
    assertThrows(
        () => parseFirstRunSetupState({ ...initial, hiddenPayload: 'research content' }),
        'first-run setup rejects unexpected persisted fields',
    );
    assertThrows(
        () => parseFirstRunSetupState({ ...initial, markets: ['US', 'US'] }),
        'first-run setup rejects duplicate markets',
    );
    assertThrows(
        () => parseFirstRunSetupState({ ...initial, completedSteps: ['review', 'private-note'] }),
        'first-run setup accepts only bounded completion enums',
    );

    const markets = updateFirstRunMarkets(initial, ['MY', 'US'], '2026-07-30T09:01:00.000Z');
    assertEqual(markets.markets.join(','), 'US,MY', 'first-run markets use deterministic supported order');
    const created = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const reviewed = appendResearchReview({
        ...created,
        decisionJournal: { ...created.decisionJournal, nextReviewAt: '2026-08-30' },
        monitoringRules: {
            ...created.monitoringRules,
            structuredTriggers: {
                version: 1,
                migrationState: 'current',
                rules: [{
                    id: 'setup-rule',
                    purpose: 'opportunity-review',
                    metric: 'price',
                    operator: 'above',
                    threshold: 500,
                    enabled: true,
                }],
            },
        },
    }, '2026-07-30T09:02:00.000Z');
    const owner = { records: [reviewed], hasPortfolioSnapshot: false };
    assertEqual(firstRunOwnerCompletedSteps(markets, owner).join(','), 'markets,watchlist,review,schedule,monitoring', 'first-run derives completion from existing owners');

    const completed = reconcileFirstRunSetupState(markets, owner, '2026-07-30T09:03:00.000Z');
    assertEqual(completed.status, 'completed', 'first-run completes after all owner-backed steps');
    assertEqual(
        reconcileFirstRunSetupState(completed, owner, '2026-07-30T09:04:00.000Z').completedSteps.join(','),
        completed.completedSteps.join(','),
        'first-run reconciliation is idempotent',
    );

    const requiredOwner = {
        records: [{
            ...reviewed,
            monitoringRules: created.monitoringRules,
        }],
        hasPortfolioSnapshot: false,
    };
    const optionalSkipped = reconcileFirstRunSetupState(
        setFirstRunMonitoringSkipped(markets, true, '2026-07-30T09:05:00.000Z'),
        requiredOwner,
        '2026-07-30T09:06:00.000Z',
    );
    assertEqual(optionalSkipped.status, 'completed', 'first-run optional monitoring step can be explicitly skipped');
    assertEqual(
        reconcileFirstRunSetupState(
            setFirstRunSetupStatus(optionalSkipped, 'skipped', '2026-07-30T09:07:00.000Z'),
            requiredOwner,
            '2026-07-30T09:08:00.000Z',
        ).status,
        'skipped',
        'first-run skip remains explicit during reconciliation',
    );
    assertEqual(hasExistingFirstRunOwnerState({ records: [], hasPortfolioSnapshot: false }, 0), false, 'first-run detects a truly empty owner state');
    assertEqual(hasExistingFirstRunOwnerState({ records: [], hasPortfolioSnapshot: true }, 0), true, 'first-run preserves existing portfolio state');
    assertEqual(hasExistingFirstRunOwnerState({ records: [], hasPortfolioSnapshot: false }, 1), true, 'first-run preserves existing Queue state');
    assertEqual(created.reviewHistory.length, 0, 'first-run derivation does not mutate Research records');
};

const runResearchQuoteBatchTests = async () => {
    const parsed = parseResearchQuoteBatchRequest([
        { symbol: ' msft ', market: 'US' },
        { symbol: '1155.KL', market: 'MY' },
    ]);
    assertEqual(parsed[0]?.symbol, 'MSFT', 'quote batch normalizes symbols at the route boundary');
    assertEqual(parsed[1]?.market, 'MY', 'quote batch preserves explicit markets');
    assertThrows(() => parseResearchQuoteBatchRequest([]), 'quote batch rejects an empty request');
    assertThrows(
        () => parseResearchQuoteBatchRequest(Array.from({ length: 51 }, (_, index) => ({ symbol: `A${index}`, market: 'US' }))),
        'quote batch rejects oversized item collections',
    );
    assertThrows(
        () => parseResearchQuoteBatchRequest([{ symbol: 'MSFT', market: 'US', account: 'private' }]),
        'quote batch rejects unexpected private fields',
    );
    assertThrows(
        () => parseResearchQuoteBatchRequest([{ symbol: 'MSFT', market: 'US' }, { symbol: 'msft', market: 'US' }]),
        'quote batch rejects duplicate exact identities',
    );

    let active = 0;
    let maximumActive = 0;
    const requests = parseResearchQuoteBatchRequest([
        { symbol: 'A', market: 'US' },
        { symbol: 'B', market: 'US' },
        { symbol: 'C', market: 'US' },
        { symbol: 'D', market: 'US' },
        { symbol: 'E', market: 'US' },
        { symbol: 'F', market: 'US' },
        { symbol: 'FAIL', market: 'MY' },
    ]);
    const results = await getResearchQuoteBatch(requests, async (symbol, market): Promise<ResearchQuoteData> => {
        active += 1;
        maximumActive = Math.max(maximumActive, active);
        try {
            await new Promise((resolve) => setTimeout(resolve, 1));
            if (symbol === 'FAIL') throw new Error('fixture failure');
            return {
                symbol,
                market,
                providerSymbol: symbol,
                fetchedAt: '2026-07-29T00:00:00.000Z',
                quote: { name: symbol, currency: market === 'MY' ? 'MYR' : 'USD', price: 10, dailyChangePercent: 1 },
            };
        } finally {
            active -= 1;
        }
    });
    assertEqual(maximumActive, researchQuoteBatchLimits.concurrency, 'quote batch caps provider concurrency');
    assertEqual(results.length, requests.length, 'quote batch preserves one result per input');
    assertEqual(results[0]?.success, true, 'quote batch retains successful items');
    assertEqual(results[6]?.success, false, 'quote batch degrades one provider failure independently');

    const response = parseResearchQuoteBatchResponse({
        success: true,
        data: { fetchedAt: '2026-07-29T00:00:00.000Z', items: results },
    });
    assertEqual(response.length, 7, 'quote batch client boundary accepts bounded partial results');
    const withCloses = (recentCloses: unknown) => parseResearchQuoteBatchResponse({
        success: true,
        data: {
            fetchedAt: '2026-07-29T00:00:00.000Z',
            items: [{
                success: true,
                data: {
                    symbol: 'AAPL', market: 'US', providerSymbol: 'AAPL', fetchedAt: '2026-07-29T00:00:00.000Z',
                    quote: { name: 'Apple', currency: 'USD', price: 10, dailyChangePercent: 1, recentCloses },
                },
            }],
        },
    });
    for (const closes of [[8, 10], [8, 9, 11, 9, 10]]) {
        const [item] = withCloses(closes);
        assertEqual(item?.success && item.data.quote.recentCloses?.join(','), closes.join(','), 'sidebar history preserves close order');
    }
    for (const invalid of [null, [1], [1, 0], [1, -3], [1, Infinity], [2, '3'], [1, 2, 3, 4, 5, 6]]) {
        assertThrows(() => withCloses(invalid), 'quote batch rejects invalid sidebar history');
    }
    assertThrows(
        () => parseResearchQuoteBatchResponse({
            success: true,
            data: {
                fetchedAt: '2026-07-29T00:00:00.000Z',
                items: Array.from({ length: 51 }, () => results[0]),
            },
        }),
        'quote batch client boundary rejects oversized responses',
    );
};

const runResearchBackupTests = async () => {
    const record = {
        ...createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' }),
        notes: 'Encrypted thesis detail',
        revision: 7,
        updatedAt: '2026-07-25T08:00:00.000Z',
    };
    const bookmark = { ...createResearchRecord({ symbol: 'NVDA', market: 'US', companyName: 'NVIDIA', saveOnly: true }), lastReviewedAt: '2026-01-01' };
    const historyOnly = appendResearchReview({ ...bookmark, symbol: 'META' }, '2026-07-20T08:00:00.000Z');
    const encrypted = await encryptResearchBackup([record, bookmark, historyOnly], 'correct horse battery staple', '2026-07-25T08:30:00.000Z');
    assertEqual(encrypted.includes('Encrypted thesis detail'), false, 'encrypted backup does not expose plaintext research');
    const decrypted = await decryptResearchBackup(encrypted, 'correct horse battery staple');
    assertEqual(decrypted.records[0]?.notes, record.notes, 'encrypted backup round-trips validated research');
    assertEqual(decrypted.exportedAt, '2026-07-25T08:30:00.000Z', 'encrypted backup preserves export time');
    const restored = parseResearchRestoreRequest({ conflictPolicy: 'add-only', records: decrypted.records }).records;
    assertEqual(personalReviewDate(restored[1]!), null, 'backup and restore keep an old bookmark unreviewed');
    assertEqual(restored[1]?.lastReviewedAt, '2026-01-01', 'backup preserves the stored bookmark date without migrating it');
    assertEqual(restored[2]?.decisionJournal.decision, 'Not recorded', 'backup preserves a review without an authored decision');
    assertEqual(personalReviewAgeDays(personalReviewDate(restored[2]!), '2026-07-25'), 5, 'backup and restore retain authored history and its review age');
    await assertRejects(
        () => decryptResearchBackup(encrypted, 'incorrect passphrase'),
        'encrypted backup rejects the wrong passphrase',
    );
    assertThrows(
        () => parseResearchBackupPayload({ version: 1, exportedAt: '2026-07-25T08:30:00.000Z', records: [record, record] }),
        'backup parser rejects duplicate listings in the same market',
    );
    assertEqual(
        parseResearchRestoreRequest({ conflictPolicy: 'add-only', records: [record] }).records.length,
        1,
        'restore boundary accepts validated add-only records',
    );
    assertThrows(
        () => parseResearchRestoreRequest({ conflictPolicy: 'overwrite-everything', records: [record] }),
        'restore boundary rejects unknown conflict policies',
    );
    const syncPreview = buildResearchSyncPreview(
        [record, { ...record, market: 'MY', revision: 15 }, { ...record, symbol: 'NVDA', revision: 10 }, { ...record, symbol: 'CIMB', market: 'MY', revision: 1 }],
        [
            { ...record, revision: 8, updatedAt: '2026-07-25T09:00:00.000Z' },
            { ...record, market: 'MY', revision: 15 },
            { ...record, symbol: 'NVDA', revision: 9 },
            { ...record, symbol: 'CIMB', market: 'MY', revision: 1 },
            { ...record, symbol: 'NVDA', market: 'MY' },
        ],
    );
    assertEqual(syncPreview.newRecords, 1, 'sync preview identifies records new to the receiving device');
    assertEqual(syncPreview.incomingNewer, 1, 'sync preview identifies incoming newer records');
    assertEqual(syncPreview.localNewer, 1, 'sync preview identifies local newer records');
    assertEqual(syncPreview.sameRevision, 2, 'sync preview identifies matching revisions per market and symbol');
    assertEqual(validateEncryptedResearchBackup(encrypted), encrypted, 'sync vault accepts only a validated encrypted backup envelope');
    assertEqual(parseResearchSyncWriteRequest({ envelope: encrypted, expectedRevision: 0 }).expectedRevision, 0, 'sync write accepts an initial expected revision');
    assertThrows(() => parseResearchSyncWriteRequest({ envelope: '{}', expectedRevision: 0 }), 'sync write rejects an invalid encrypted envelope');
    assertThrows(() => parseResearchSyncWriteRequest({ envelope: encrypted, expectedRevision: -1 }), 'sync write rejects a negative expected revision');
    const syncSecret = '0123456789abcdef0123456789abcdef';
    assertEqual(authorizeResearchSyncBearer(`Bearer ${syncSecret}`, syncSecret), true, 'sync authorization accepts the configured bearer secret');
    assertThrows(() => authorizeResearchSyncBearer('Bearer wrong-secret', syncSecret), 'sync authorization rejects an incorrect bearer secret');
    assertThrows(() => authorizeResearchSyncBearer(`Bearer ${syncSecret}`, undefined), 'sync authorization fails closed when the server secret is absent');
};

const runSavedResearchLayoutTests = () => {
    const layout: SavedResearchLayout = {
        id: 'layout-us-ready',
        name: 'US ready list',
        savedAt: '2026-07-25T09:00:00.000Z',
        workspace: 'research',
        query: '',
        market: 'US',
        action: 'Ready',
        ticker: 'MSFT',
        tab: 'valuation',
        density: 'compact',
    };
    assertEqual(parseSavedResearchLayouts([layout])[0]?.ticker, 'MSFT', 'saved layout parser preserves a valid ticker');
    assertEqual(parseSavedResearchLayouts([{ ...layout, ticker: '../../bad' }]).length, 0, 'saved layout parser rejects invalid tickers');
    assertEqual(parseSavedResearchLayouts([{ ...layout, workspace: 'admin' }]).length, 0, 'saved layout parser rejects unknown workspaces');
    const renamed = { ...layout, id: 'layout-renamed', savedAt: '2026-07-25T09:10:00.000Z' };
    assertEqual(upsertSavedResearchLayout([layout], renamed).length, 1, 'saved layout upsert replaces case-insensitive names');
    const many = Array.from({ length: researchSavedLayoutLimit + 3 }, (_, index) => ({
        ...layout,
        id: `layout-${index}`,
        name: `View ${index}`,
    }));
    assertEqual(parseSavedResearchLayouts(many).length, researchSavedLayoutLimit, 'saved layout parser enforces the storage cap');
    assertEqual(removeSavedResearchLayout([layout], layout.id).length, 0, 'saved layout removal targets one ID');
    assertEqual(parseResearchLayoutDensity('compact'), 'compact', 'saved density accepts compact');
    assertEqual(parseResearchLayoutDensity('tiny'), 'comfortable', 'saved density falls back safely');
};

const runResearchUrlStateTests = () => {
    const initial = new URLSearchParams('workspace=discovery&ticker=MSFT&tab=chart&review=edit&market=US&source=briefing&future=value');
    const workspace = mergeResearchSearchParams(initial, { workspace: 'calendar' });
    assertEqual(workspace.get('workspace'), 'calendar', 'workspace navigation updates its owned parameter');
    assertEqual(workspace.get('ticker'), 'MSFT', 'workspace navigation preserves ticker');
    assertEqual(workspace.get('tab'), 'chart', 'workspace navigation preserves detail tab');
    assertEqual(workspace.get('review'), 'edit', 'workspace navigation preserves review mode');
    assertEqual(workspace.get('market'), 'US', 'workspace navigation preserves handoff context');
    assertEqual(workspace.get('future'), 'value', 'workspace navigation preserves unknown parameters');

    const ticker = mergeResearchSearchParams(workspace, { workspace: 'research', ticker: 'NVDA', tab: null, review: null });
    assertEqual(ticker.get('workspace'), 'research', 'opening a ticker restores the research workspace');
    assertEqual(ticker.get('ticker'), 'NVDA', 'opening a ticker updates the selected ticker');
    assertEqual(ticker.has('tab'), false, 'opening the overview removes stale detail tab state');
    assertEqual(ticker.has('review'), false, 'opening a ticker removes stale review state');
    assertEqual(ticker.get('source'), 'briefing', 'opening a ticker preserves unrelated source context');
    assertEqual(buildResearchRelativeUrl('/research', ticker, '#detail').startsWith('/research?'), true, 'research URL builder includes non-empty query state');
    assertEqual(buildResearchRelativeUrl('/research', new URLSearchParams(), ''), '/research', 'research URL builder omits an empty query marker');
    assertEqual(parseResearchUrlQuery('cloud infrastructure'), 'cloud infrastructure', 'research URL accepts a bounded search query');
    assertEqual(parseResearchUrlQuery('x'.repeat(81)), '', 'research URL rejects an overlong search query');
    assertEqual(parseResearchUrlQuery('unsafe\u0000query'), '', 'research URL rejects control characters in a search query');
    assertEqual(parseResearchUrlMarket('MY'), 'MY', 'research URL accepts a supported market filter');
    assertEqual(parseResearchUrlMarket('EU'), 'ALL', 'research URL falls back from an unknown market filter');
    assertEqual(parseResearchUrlDecision('Wait for price'), 'Wait for price', 'research URL accepts a supported decision filter');
    assertEqual(parseResearchUrlDecision('Buy now'), 'ALL', 'research URL falls back from an unknown decision filter');
    assertEqual(parseResearchUrlDensity('compact'), 'compact', 'research URL accepts a supported density');
    assertEqual(parseResearchUrlDensity('tiny'), null, 'research URL ignores an unknown density so saved preference can recover');

    const visibleTickers = [{ symbol: 'MSFT' }, { symbol: 'NVDA' }];
    assertEqual(resolveVisibleResearchSymbol(visibleTickers, 'NVDA'), 'NVDA', 'visible ticker selection preserves the requested symbol');
    assertEqual(resolveVisibleResearchSymbol(visibleTickers, 'AAPL'), 'MSFT', 'filtered ticker selection falls back to the first visible symbol');
    assertEqual(resolveVisibleResearchSymbol([], 'MSFT'), null, 'empty filtered ticker selection clears the selected symbol');
    assertEqual(resolveVisibleResearchSymbol([{ symbol: 'MSFT' }], 'NVDA', true), null, 'an explicitly linked unsaved ticker never falls back to a different saved company');
    assertEqual(resolveVisibleResearchSymbol([{ symbol: 'MSFT' }, { symbol: 'NVDA' }], 'NVDA', true), 'NVDA', 'an explicitly linked saved ticker is selected');

    assertEqual(nextHorizontalTabIndex(0, 'ArrowRight', 5), 1, 'right arrow advances the active tab');
    assertEqual(nextHorizontalTabIndex(0, 'ArrowLeft', 5), 4, 'left arrow wraps to the final tab');
    assertEqual(nextHorizontalTabIndex(3, 'Home', 5), 0, 'Home moves to the first tab');
    assertEqual(nextHorizontalTabIndex(1, 'End', 5), 4, 'End moves to the final tab');
    assertEqual(nextHorizontalTabIndex(1, 'Enter', 5), null, 'unrelated keys do not move tab focus');
};

const runResearchWorkspaceNavigationTests = () => {
    const workspaceIds = researchWorkspaceGroups.flatMap((group) => group.items.map((item) => item.id));
    assertEqual(researchWorkspaceGroups.length, 6, 'research navigation exposes no more than six primary sections');
    assertEqual(new Set(workspaceIds).size, workspaceIds.length, 'research navigation assigns every workspace at most once');
    assertEqual(
        [...workspaceIds].sort().join('|'),
        [...researchLayoutWorkspaces].sort().join('|'),
        'research navigation assigns every supported workspace exactly once',
    );
    assertEqual(researchWorkspaceGroupFor('picker').id, 'analyze', 'Picker lives under Analyze');
    assertEqual(researchWorkspaceGroupFor('today').id, 'today', 'Today is a first-class section');
    assertEqual(researchWorkspaceGroupFor('queue').id, 'today', 'Queue lives under Today');
    assertEqual(researchWorkspaceGroupFor('relationships').id, 'analyze', 'Map lives under Analyze');
    assertEqual(researchWorkspaceGroupFor('outcomes').id, 'review', 'Outcomes lives under Review');
    assertEqual(researchWorkspaceGroupFor('backup').id, 'more', 'Backup lives under More');
    assertEqual(researchWorkspaceGroups.find((group) => group.id === 'today')?.defaultWorkspace, 'today', 'Today opens directly');
    assertEqual(researchWorkspaceGroups.find((group) => group.id === 'analyze')?.items[1]?.label, 'Picker', 'Analyze keeps Picker discoverable');
};

const runMarketResearchHandoffTests = () => {
    const handoff: MarketResearchHandoff = {
        market: 'US', mode: 'standard', score: 68, tier: 'buy', freshness: 'mixed', coverage: 'strong',
        conflicts: ['Put/Call Ratio'], snapshotAt: new Date().toISOString(),
    };
    const href = buildResearchHandoffHref(handoff);
    const parsed = parseMarketResearchHandoff(new URL('https://signal.test' + href).searchParams);
    assertEqual(parsed?.market, 'US', 'market handoff preserves market');
    assertEqual(parsed?.score, 68, 'market handoff preserves score');
    assertEqual(parsed?.conflicts[0], 'Put/Call Ratio', 'market handoff preserves conflicts');
    assertEqual(getMarketResearchEmphasis(handoff).includes('independent'), true, 'market handoff keeps research decisions independent');
    assertEqual(getMarketResearchEmphasis({ ...handoff, snapshotAt: null, freshness: 'fresh' }).includes('provisional'), true, 'missing handoff timestamp is treated as provisional');
    assertEqual(getMarketResearchEmphasis({ ...handoff, snapshotAt: '2099-01-01T00:00:00.000Z', freshness: 'fresh' }).includes('provisional'), true, 'future handoff timestamp is treated as provisional');
    assertEqual(parseMarketResearchHandoff(new URLSearchParams('contextMarket=US&contextScore=150')), null, 'market handoff rejects invalid context');
};

const runMarketWatchlistExposureTests = () => {
    const signal = {
        metadata: {
            market: 'US',
            score_drivers: [
                { key: 'vix', name: 'Volatility Index', impact: 'negative', contribution: -6, score: 30, weight: 0.3, raw_value: 27, last_updated: '2026-07-25T00:00:00.000Z', detail: 'Elevated volatility' },
                { key: 'naaim', name: 'NAAIM positioning', impact: 'positive', contribution: 4, score: 65, weight: 0.2, raw_value: 70, last_updated: '2026-07-25T00:00:00.000Z', detail: 'Manager exposure' },
            ],
        },
        components: {
            vix: { enabled: true },
            naaim: { enabled: true },
        },
    } as unknown as MarketSignal;
    const items = [
        { symbol: 'TECH', market: 'US' as const, sector: 'Technology', industry: 'Software', positionState: 'not-owned' as const, lastReviewedAt: '2026-07-20' },
        { symbol: 'ETF', market: 'US' as const, sector: 'ETF', industry: 'Broad market', positionState: 'owned' as const, lastReviewedAt: '2026-07-10' },
        { symbol: 'UNKNOWN', market: 'US' as const, sector: 'Unknown', industry: 'Unknown', positionState: 'not-owned' as const, lastReviewedAt: 'bad-date' },
        { symbol: 'MYCO', market: 'MY' as const, sector: 'Financials', industry: 'Banks', positionState: 'owned' as const, lastReviewedAt: '2026-07-01' },
    ];
    const exposure = buildMarketWatchlistExposure(signal, items, new Date('2026-07-25T00:00:00.000Z'));
    assertEqual(exposure.length, 3, 'exposure map includes only same-market watchlist names');
    assertEqual(exposure[0]?.symbol, 'ETF', 'exposure map prioritizes owned names');
    assertEqual(exposure.find((item) => item.symbol === 'TECH')?.highestLevel, 'higher', 'cyclical sector receives the visible higher-connection rule');
    assertEqual(exposure.find((item) => item.symbol === 'UNKNOWN')?.highestLevel, 'unmapped', 'unknown sectors remain explicitly unmapped');
    assertEqual(exposure.find((item) => item.symbol === 'TECH')?.connections[0]?.driverImpact, 'negative', 'exposure map preserves the source driver direction');
    assertEqual(exposure.find((item) => item.symbol === 'TECH')?.reviewAgeDays, 5, 'exposure map derives review age from the saved review date');
    const unknownReview = buildMarketWatchlistExposure(signal, [
        { ...items[0]!, lastReviewedAt: null },
        { ...items[2]!, lastReviewedAt: '2026-07-26' },
    ], new Date('2026-07-25T23:59:59.000Z'));
    assertEqual(unknownReview.find((item) => item.symbol === 'TECH')?.reviewAgeDays, null, 'exposure map keeps a bookmark age unknown');
    assertEqual(unknownReview.find((item) => item.symbol === 'TECH')?.reviewStatus, 'not-reviewed', 'exposure map distinguishes an unreviewed bookmark');
    assertEqual(unknownReview.find((item) => item.symbol === 'UNKNOWN')?.reviewStatus, 'unavailable', 'exposure map does not treat a future authored date as a fresh review');
    assertEqual(normalizeExposureSector('Consumer Cyclical'), 'Consumer Discretionary', 'Yahoo cyclical consumer sector maps to the exposure rule name');
    assertEqual(normalizeExposureSector('Financial Services'), 'Financials', 'Yahoo financial sector maps to the exposure rule name');
    assertEqual(normalizeExposureSector('Technology'), 'Technology', 'matching sector names pass through');
    assertEqual(normalizeExposureSector(null), 'Unknown', 'missing sector stays unmapped');
    assertEqual(normalizeExposureSector('Technology', 'ETF'), 'ETF', 'funds use the ETF exposure rule');
};

const runThesisChangeTests = () => {
    const record = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const assisted: AssistedResearch = {
        symbol: 'MSFT',
        market: 'US',
        generatedAt: '2026-07-25T00:00:00.000Z',
        mode: 'evidence',
        findings: [{
            id: 'revenue-direction',
            title: 'Revenue is expanding',
            summary: 'Reported annual revenue growth is +15.0% for 2026-06-30.',
            target: 'bullCase',
            tone: 'positive',
            evidenceIds: ['revenue-growth'],
        }],
        evidence: [{
            id: 'revenue-growth',
            label: 'Annual revenue growth',
            value: '+15.0%',
            source: 'SEC EDGAR',
            sourceUrl: 'https://www.sec.gov/edgar/search/#/q=MSFT',
            reportingPeriod: '2026-06-30',
        }],
        warnings: [],
    };
    const fresh = buildThesisChangeItems(record, assisted);
    assertEqual(fresh[0]?.status, 'new', 'thesis-change inbox labels unseen sourced evidence as new');
    assertEqual(fresh[0]?.relationship, 'not-reflected', 'thesis-change inbox does not claim an empty field reflects a finding');
    const staged = stageThesisChangeEvidence(fresh[0]!, '2026-07-25T01:00:00.000Z');
    assertEqual(staged.sources[0]?.value, '+15.0%', 'staged thesis evidence freezes the source value');
    assertEqual(record.bullCase, '', 'staging thesis evidence does not mutate the saved thesis text');
    const accepted = { ...record, acceptedEvidence: [staged] };
    assertEqual(buildThesisChangeItems(accepted, assisted)[0]?.status, 'unchanged', 'identical accepted evidence is recognized as unchanged');
    const changed = {
        ...assisted,
        evidence: [{ ...assisted.evidence[0]!, value: '+9.0%', reportingPeriod: '2027-06-30' }],
    };
    assertEqual(buildThesisChangeItems(accepted, changed)[0]?.status, 'changed', 'updated source value or reporting period is surfaced as changed');
    assertEqual(buildThesisChangeItems(accepted, changed)[0]?.relationship, 'updated-evidence', 'changed accepted evidence is distinguished from text reflection');
};

const runMarketSensitivityTests = () => {
    const signal = {
        composite_score: 50,
        tier: 'neutral',
        mode: 'standard',
        components: {
            first: { enabled: true, score: 60 },
            second: { enabled: true, score: 40 },
        },
        metadata: {
            score_drivers: [
                { key: 'first', name: 'First', score: 60, weight: 0.4 },
                { key: 'second', name: 'Second', score: 40, weight: 0.4 },
            ],
            coverage_adjustment: { neutral_baseline: 50, neutral_points: 10 },
        },
    } as unknown as MarketSignal;
    const baseline = simulateMarketScore(signal, {});
    assertEqual(baseline.simulatedScore, 50, 'sensitivity baseline reproduces the coverage-aware composite');
    assertEqual(baseline.neutralPoints, 10, 'sensitivity preserves the missing-source neutral reserve');
    const raised = simulateMarketScore(signal, { first: 100 });
    assertEqual(raised.simulatedScore, 66, 'sensitivity applies a fixed-weight normalized-score override');
    assertEqual(raised.scoreDelta, 16, 'sensitivity reports the composite delta');
    assertEqual(raised.simulatedTier, 'buy', 'sensitivity applies the current mode tier thresholds');
    assertEqual(raised.drivers[0]?.contributionDelta, 16, 'sensitivity reports per-driver weighted-point delta');
    assertEqual(raised.conflicts.includes('Second'), true, 'sensitivity reports drivers that conflict with the simulated composite direction');
    assertEqual(raised.weightRegime, 'base', 'sensitivity identifies the fixed configured-weight regime');
    assertEqual(simulateMarketScore(signal, { first: 150 }).drivers[0]?.simulatedScore, 100, 'sensitivity clamps overrides to the normalized range');
    assertEqual(tierForMarketScore(66, 'contrarian'), 'sell', 'sensitivity inverts interpretation tier in contrarian mode');
};

const runResearchWorkflowQueueTests = () => {
    const pending: ResearchWorkflowTask = {
        id: '11111111-1111-4111-8111-111111111111',
        symbol: 'MSFT',
        templateId: 'earnings-update',
        source: 'manual',
        dedupeKey: null,
        dueAt: '2026-07-26',
        createdAt: '2026-07-20T00:00:00.000Z',
        completedAt: null,
    };
    const completed: ResearchWorkflowTask = {
        ...pending,
        id: '22222222-2222-4222-8222-222222222222',
        symbol: 'NVDA',
        dueAt: '2026-07-25',
        completedAt: '2026-07-24T00:00:00.000Z',
    };
    assertEqual(parseResearchWorkflowTasks([pending, { ...pending, id: 'bad' }]).length, 1, 'workflow queue drops malformed tasks');
    const migrated = parseResearchWorkflowTasks([{ ...pending, source: undefined }]);
    assertEqual(migrated[0]?.source, 'manual', 'workflow queue migrates tasks created before source provenance');
    assertEqual(parseResearchWorkflowTasks([{ ...pending, source: 'unknown' }]).length, 0, 'workflow queue drops tasks with invalid source provenance');
    assertEqual(sortResearchWorkflowTasks([completed, pending])[0]?.id, pending.id, 'workflow queue keeps pending reviews ahead of completed reviews');
    assertEqual(upsertResearchWorkflowTask([pending], { ...pending, dueAt: '2026-08-01' }).length, 1, 'workflow queue replaces a task by id');
    assertEqual(upsertResearchWorkflowTask([pending], { ...pending, dueAt: '2026-08-01' })[0]?.dueAt, '2026-08-01', 'workflow queue retains the updated due date');
    assertEqual(getResearchWorkflowTemplate('valuation-refresh').fields.join(','), 'notes', 'valuation refresh limits narrative fields to notes');
    assertEqual(getResearchWorkflowTemplate('earnings-update').fields.includes('thesisBreak'), true, 'earnings update retains thesis invalidation');
    assertEqual(getResearchWorkflowTemplate('new-idea').fields.length, 7, 'new idea exposes the complete narrative field set');
    assertEqual(getResearchWorkflowSourceDestination('manual'), null, 'manual Queue tasks have no source destination');
    assertEqual(getResearchWorkflowSourceDestination('thesis-change')?.kind, 'research', 'connected Queue tasks retain an internal source destination');
    const thesisChangeDestination = getResearchWorkflowSourceDestination('thesis-change');
    assertEqual(
        thesisChangeDestination?.kind === 'research'
            ? thesisChangeDestination.workspace
            : null,
        'changes',
        'thesis-change Queue tasks return to Changes',
    );
    const marketExposureDestination = getResearchWorkflowSourceDestination('market-exposure');
    assertEqual(
        marketExposureDestination?.kind === 'market'
            ? marketExposureDestination.pathname
            : null,
        '/market/tools#market-watchlist-exposure-title',
        'market-exposure Queue tasks return to the retained exposure tool',
    );
    for (const source of ['factor-exposure', 'portfolio-holdings', 'portfolio-reconciliation'] as const) {
        const destination = getResearchWorkflowSourceDestination(source);
        assertEqual(
            destination?.kind === 'research' ? destination.workspace : null,
            'portfolio',
            `${source} Queue tasks return to Portfolio`,
        );
    }

    const connected = enqueueResearchWorkflowTask([], {
        symbol: 'MSFT',
        templateId: 'thesis-challenge',
        source: 'alert',
        dueAt: '2026-07-28',
    }, '33333333-3333-4333-8333-333333333333', '2026-07-25T00:00:00.000Z');
    assertEqual(connected.created, true, 'workflow queue creates a connected review');
    assertEqual(connected.task.source, 'alert', 'workflow queue retains connected-review provenance');
    const duplicate = enqueueResearchWorkflowTask(connected.tasks, {
        symbol: 'MSFT',
        templateId: 'thesis-challenge',
        source: 'alert',
        dueAt: '2026-07-27',
    }, '44444444-4444-4444-8444-444444444444', '2026-07-26T00:00:00.000Z');
    assertEqual(duplicate.created, false, 'workflow queue deduplicates pending connected reviews');
    assertEqual(duplicate.tasks.length, 1, 'workflow queue keeps one pending task per symbol, template, and source');
    assertEqual(duplicate.task.dueAt, '2026-07-27', 'workflow queue keeps the earliest connected-review due date');
    const otherSource = enqueueResearchWorkflowTask(duplicate.tasks, {
        symbol: 'MSFT',
        templateId: 'thesis-challenge',
        source: 'calendar',
        dueAt: '2026-07-27',
    }, '55555555-5555-4555-8555-555555555555', '2026-07-26T00:00:00.000Z');
    assertEqual(otherSource.tasks.length, 2, 'workflow queue preserves distinct signal provenance');
    const portfolioHolding = enqueueResearchWorkflowTask([], {
        symbol: 'MSFT',
        templateId: 'thesis-challenge',
        source: 'portfolio-holdings',
        dueAt: '2026-07-27',
    }, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-07-26T00:00:00.000Z');
    const duplicatePortfolioHolding = enqueueResearchWorkflowTask(portfolioHolding.tasks, {
        symbol: 'MSFT',
        templateId: 'thesis-challenge',
        source: 'portfolio-holdings',
        dueAt: '2026-07-28',
    }, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-07-26T01:00:00.000Z');
    assertEqual(portfolioHolding.task.source, 'portfolio-holdings', 'workflow queue retains portfolio-holdings provenance');
    assertEqual(duplicatePortfolioHolding.created, false, 'workflow queue deduplicates repeated holding-review prompts');
    assertEqual(duplicatePortfolioHolding.tasks.length, 1, 'workflow queue keeps one pending holding review across account rows');
    const portfolioReconciliation = enqueueResearchWorkflowTask([], {
        symbol: '1155.KL',
        templateId: 'thesis-challenge',
        source: 'portfolio-reconciliation',
        dueAt: '2026-07-27',
    }, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2026-07-26T00:00:00.000Z');
    const duplicatePortfolioReconciliation = enqueueResearchWorkflowTask(portfolioReconciliation.tasks, {
        symbol: '1155.KL',
        templateId: 'thesis-challenge',
        source: 'portfolio-reconciliation',
        dueAt: '2026-07-28',
    }, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '2026-07-26T01:00:00.000Z');
    assertEqual(portfolioReconciliation.task.source, 'portfolio-reconciliation', 'workflow queue retains portfolio-reconciliation provenance');
    assertEqual(duplicatePortfolioReconciliation.created, false, 'workflow queue deduplicates repeated reconciliation-review prompts');
    assertEqual(duplicatePortfolioReconciliation.tasks.length, 1, 'workflow queue keeps one pending reconciliation review across account rows');
    const afterCompletion = enqueueResearchWorkflowTask([
        { ...connected.task, completedAt: '2026-07-26T00:00:00.000Z' },
    ], {
        symbol: 'MSFT',
        templateId: 'thesis-challenge',
        source: 'alert',
        dueAt: '2026-08-01',
    }, '66666666-6666-4666-8666-666666666666', '2026-07-27T00:00:00.000Z');
    assertEqual(afterCompletion.created, true, 'workflow queue allows a new task after the prior connected review is completed');
    const firstTrigger = enqueueResearchWorkflowTask([], {
        symbol: 'MSFT', templateId: 'thesis-challenge', source: 'structured-trigger',
        dedupeKey: 'structured-trigger:MSFT:price-rule', dueAt: '2026-07-28',
    }, '77777777-7777-4777-8777-777777777777', '2026-07-27T00:00:00.000Z');
    const repeatedTrigger = enqueueResearchWorkflowTask(firstTrigger.tasks, {
        symbol: 'MSFT', templateId: 'thesis-challenge', source: 'structured-trigger',
        dedupeKey: 'structured-trigger:MSFT:price-rule', dueAt: '2026-07-27',
    }, '88888888-8888-4888-8888-888888888888', '2026-07-27T01:00:00.000Z');
    assertEqual(repeatedTrigger.created, false, 'workflow queue deterministically deduplicates the same matched structured rule');
    const secondTrigger = enqueueResearchWorkflowTask(repeatedTrigger.tasks, {
        symbol: 'MSFT', templateId: 'thesis-challenge', source: 'structured-trigger',
        dedupeKey: 'structured-trigger:MSFT:rsi-rule', dueAt: '2026-07-27',
    }, '99999999-9999-4999-8999-999999999999', '2026-07-27T02:00:00.000Z');
    assertEqual(secondTrigger.tasks.length, 2, 'workflow queue preserves distinct matched rules even when their templates match');
};

const runLocalResearchSearchTests = () => {
    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const citationDraft = {
        id: '0000789019-26-000001',
        market: 'US' as const,
        symbol: 'MSFT',
        sourceKind: '10-Q' as const,
        publicationDate: '2026-07-20',
        reportingPeriod: '2026-06-30',
        title: 'Microsoft quarterly filing',
        sourceUrl: 'https://www.sec.gov/Archives/edgar/data/789019/000078901926000001/msft-20260630.htm?private-marker=do-not-index',
        providerLabel: 'SEC EDGAR',
        location: 'Risk factors, page 42',
        excerpt: 'PRIVATE-FILING-EXCERPT must remain outside the search index.',
        capturedAt: '2026-07-20T12:00:00.000Z',
        captureMethod: 'sec-official' as const,
    };
    const citation: ResearchDocumentCitation = {
        ...citationDraft,
        contentDigest: researchDocumentContentDigest(citationDraft),
    };
    const record = {
        ...base,
        whyInterested: 'Durable enterprise demand and pricing power support the research case.',
        notes: 'Review renewal evidence before the next decision.',
        acceptedEvidence: [{
            id: 'accepted-revenue',
            title: 'Annual revenue evidence',
            summary: 'Revenue growth remained positive.',
            target: 'bullCase' as const,
            tone: 'positive' as const,
            mode: 'evidence' as const,
            acceptedAt: '2026-07-20T12:00:00.000Z',
            sources: [{
                id: 'source-revenue',
                label: 'Annual revenue growth',
                value: 'PRIVATE-EVIDENCE-VALUE',
                source: 'SEC Company Facts',
                sourceUrl: 'https://data.sec.gov/private-search-marker',
                reportingPeriod: '2026-06-30',
            }],
        }],
        documentEvidence: { version: 1 as const, migrationState: 'current' as const, citations: [citation] },
    };
    const queueTask: ResearchWorkflowTask = {
        id: '11111111-1111-4111-8111-111111111111',
        symbol: 'MSFT',
        templateId: 'post-event',
        source: 'document-diff',
        dedupeKey: 'PRIVATE-QUEUE-DEDUPE-KEY',
        dueAt: '2026-07-30',
        createdAt: '2026-07-20T12:00:00.000Z',
        completedAt: null,
    };
    const beforeRecord = JSON.stringify(record);
    const beforeQueue = JSON.stringify(queueTask);
    const index = buildLocalResearchSearchIndex([record], [queueTask]);
    assertEqual(
        localResearchSearchGroups.every((group) => index.some((item) => item.group === group)),
        true,
        'local research search builds every accepted owner group',
    );
    assertEqual(searchLocalResearchIndex(index, 'msft').results[0]?.group, 'Ticker', 'exact ticker matches rank first');
    const thesis = searchLocalResearchIndex(index, 'pricing power').results[0];
    assertEqual(thesis?.group, 'Research', 'authored thesis text is searchable in the browser-local index');
    assertEqual(thesis?.destination.workspace, 'research', 'thesis results open the owning Research record');
    assertEqual(thesis?.snippet.includes('pricing power'), true, 'authored matches show a short local snippet');
    const evidence = searchLocalResearchIndex(index, 'SEC Company Facts').results[0];
    assertEqual(evidence?.group, 'Evidence', 'accepted-evidence source titles are searchable');
    assertEqual(evidence?.destination.workspace, 'research', 'accepted evidence opens the owning Research record');
    const filing = searchLocalResearchIndex(index, '0000789019-26-000001').results[0];
    assertEqual(filing?.group, 'Filings', 'filing identifiers are searchable');
    assertEqual(filing?.destination.workspace, 'filings', 'filing results open the owning Filings workspace');
    assertEqual(filing?.destination.symbol, 'MSFT', 'filing results preserve exact ticker context');
    const queue = searchLocalResearchIndex(index, 'Filing evidence').results[0];
    assertEqual(queue?.group, 'Queue', 'fixed Queue source metadata is searchable');
    assertEqual(queue?.destination.workspace, 'queue', 'Queue results open the Queue owner');
    assertEqual(
        queue?.destination.workspace === 'queue' ? queue.destination.taskId : null,
        queueTask.id,
        'Queue results retain the exact task destination',
    );
    assertEqual(searchLocalResearchIndex(index, 'P').results.length, 0, 'single-character local queries do not scan authored text');
    assertEqual(searchLocalResearchIndex(index, 'PRIVATE-EVIDENCE-VALUE').results.length, 0, 'evidence values stay outside the search index');
    assertEqual(searchLocalResearchIndex(index, 'PRIVATE-FILING-EXCERPT').results.length, 0, 'filing excerpts stay outside the search index');
    assertEqual(searchLocalResearchIndex(index, 'PRIVATE-QUEUE-DEDUPE-KEY').results.length, 0, 'Queue dedupe keys stay outside the search index');
    const serializedIndex = JSON.stringify(index);
    assertEqual(serializedIndex.includes('private-search-marker'), false, 'source URLs stay outside the local search index');
    assertEqual(serializedIndex.includes('private-marker'), false, 'filing URLs stay outside the local search index');
    assertEqual(JSON.stringify(record), beforeRecord, 'building the local index does not mutate research records');
    assertEqual(JSON.stringify(queueTask), beforeQueue, 'building the local index does not mutate Queue state');

    const manyRecords = Array.from({ length: 20 }, (_, indexValue) => ({
        ...createResearchRecord({
            symbol: `S${indexValue}`,
            market: 'US',
            companyName: `Search Fixture ${indexValue}`,
        }),
        whyInterested: `Shared bounded phrase ${indexValue}`,
    }));
    const largeIndex = buildLocalResearchSearchIndex(manyRecords, []);
    const largeSearch = searchLocalResearchIndex(largeIndex, 'shared bounded phrase');
    assertEqual(largeSearch.totalMatches, 20, 'large local result sets retain the deterministic total');
    assertEqual(largeSearch.results.length, localResearchSearchLimits.resultsPerGroup, 'large local result sets are capped per owner');
    assertEqual(largeSearch.truncated, true, 'large local result sets disclose truncation');
    assertEqual(
        JSON.stringify(searchLocalResearchIndex(largeIndex, 'shared bounded phrase')),
        JSON.stringify(largeSearch),
        'identical local inputs produce identical search order and snippets',
    );
    assertEqual(
        largeSearch.results.every((result) => result.snippet.length <= localResearchSearchLimits.snippetLength + 2),
        true,
        'local search snippets remain bounded',
    );
};

const runEvidenceCoverageTests = () => {
    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const empty = buildEvidenceCoverage(base, '2026-07-26');
    assertEqual(empty.missing, 7, 'evidence coverage treats empty thesis fields as missing');
    assertEqual(empty.coveragePercent, 0, 'evidence coverage does not award unsupported coverage');

    const finding = {
        id: 'bull-growth',
        title: 'Revenue growth evidence',
        summary: 'Annual revenue expanded.',
        target: 'bullCase' as const,
        tone: 'positive' as const,
        mode: 'evidence' as const,
        acceptedAt: '2026-07-20T00:00:00.000Z',
        sources: [{
            id: 'revenue-growth',
            label: 'Annual revenue growth',
            value: '+15.0%',
            source: 'SEC EDGAR',
            sourceUrl: 'https://www.sec.gov/edgar',
            reportingPeriod: '2026-06-30',
        }],
    };
    const supportedRecord = { ...base, bullCase: 'Revenue growth supports the current thesis.', acceptedEvidence: [finding] };
    const supported = buildEvidenceCoverage(supportedRecord, '2026-07-26');
    assertEqual(supported.items.find((item) => item.target === 'bullCase')?.status, 'supported', 'evidence coverage recognizes current sourced analysis');
    assertEqual(supported.items.find((item) => item.target === 'bullCase')?.ageDays, 26, 'evidence coverage measures freshness from the reporting period');

    const assumption = buildEvidenceCoverage({ ...base, bearCase: 'Competition could pressure margins.' }, '2026-07-26');
    assertEqual(assumption.items.find((item) => item.target === 'bearCase')?.status, 'assumption', 'evidence coverage distinguishes unsourced saved analysis');

    const stale = buildEvidenceCoverage({
        ...supportedRecord,
        acceptedEvidence: [{
            ...finding,
            acceptedAt: '2024-06-30T00:00:00.000Z',
            sources: [{ ...finding.sources[0], reportingPeriod: '2024-06-30' }],
        }],
    }, '2026-07-26');
    assertEqual(stale.items.find((item) => item.target === 'bullCase')?.status, 'stale', 'evidence coverage applies the field freshness rule');

    const conflicting = buildEvidenceCoverage({
        ...supportedRecord,
        acceptedEvidence: [finding, { ...finding, id: 'bull-risk', tone: 'risk' as const }],
    }, '2026-07-26');
    assertEqual(conflicting.items.find((item) => item.target === 'bullCase')?.status, 'conflicting', 'evidence coverage surfaces mixed positive and risk evidence');

    const evidenceWithoutText = buildEvidenceCoverage({ ...base, acceptedEvidence: [finding] }, '2026-07-26');
    assertEqual(evidenceWithoutText.items.find((item) => item.target === 'bullCase')?.status, 'missing', 'evidence coverage keeps an empty saved thesis field explicitly missing');
};

const runInvestmentPolicyTests = () => {
    assertEqual(parseInvestmentPolicy({ ...defaultInvestmentPolicy, maxReviewAgeDays: 0 }).maxReviewAgeDays, 90, 'investment policy rejects invalid review-age limits');
    assertEqual(parseInvestmentPolicy({ ...defaultInvestmentPolicy, maxSingleAllocationPercent: 15 }).maxSingleAllocationPercent, 15, 'investment policy accepts bounded allocation limits');

    const first = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const second = createResearchRecord({ symbol: 'NVDA', market: 'US', companyName: 'NVIDIA' });
    const policy = {
        ...defaultInvestmentPolicy,
        maxSingleAllocationPercent: 20,
        maxSectorAllocationPercent: 35,
        minEvidenceCoveragePercent: 0,
        maxReviewAgeDays: 730,
    };
    const assessments = assessInvestmentPolicy([
        {
            record: {
                ...first,
                positionPlan: { ...first.positionPlan, plannedAllocationPercent: 25 },
                valuationState: 'expensive',
                decisionJournal: { ...first.decisionJournal, decision: 'Ready' },
            },
            sector: 'Technology',
        },
        {
            record: { ...second, positionPlan: { ...second.positionPlan, plannedAllocationPercent: 20 } },
            sector: 'Technology',
        },
    ], policy, '2026-07-26');
    const firstKinds = assessments[0]?.violations.map((item) => item.kind) ?? [];
    assertEqual(firstKinds.includes('single-allocation'), true, 'investment policy flags a single-name allocation breach');
    assertEqual(firstKinds.includes('sector-allocation'), true, 'investment policy flags aggregate sector allocation');
    assertEqual(firstKinds.includes('ready-valuation'), true, 'investment policy applies the optional Ready valuation guardrail');
    assertEqual(assessments[1]?.violations.some((item) => item.kind === 'sector-allocation'), true, 'investment policy applies a sector breach to each planned position in that sector');
    const missingSectors = assessInvestmentPolicy([
        { record: { ...first, positionPlan: { ...first.positionPlan, plannedAllocationPercent: 25 } }, sector: null },
        { record: { ...second, positionPlan: { ...second.positionPlan, plannedAllocationPercent: 20 } }, sector: null },
    ], policy, '2026-07-26');
    assertEqual(missingSectors[0]?.sector, 'Unclassified', 'unknown sectors remain explicit');
    assertEqual(missingSectors.some((item) => item.violations.some((violation) => violation.kind === 'sector-allocation')), false, 'unknown sectors do not form a shared allocation bucket');
    assertEqual(missingSectors[0]?.violations.some((item) => item.kind === 'single-allocation'), true, 'single-name limits still apply without sector classification');
    const reviewedWithoutSector = assessInvestmentPolicy([{
        record: appendResearchReview({ ...second, positionPlan: { ...second.positionPlan, plannedAllocationPercent: 20 } }, '2026-07-20T08:00:00.000Z'),
        sector: null,
    }], policy, '2026-07-26')[0];
    assertEqual(reviewedWithoutSector?.reviewAgeDays, 6, 'known review age remains available when the sector is missing');
    assertEqual(reviewedWithoutSector?.compliant, false, 'missing sector for a positive allocation cannot pass the policy');

    const evidenceAndAge = assessInvestmentPolicy([{
        record: { ...first, bullCase: 'Unsourced thesis.', lastReviewedAt: '2025-01-01' },
        sector: 'Technology',
    }], defaultInvestmentPolicy, '2026-07-26')[0];
    assertEqual(evidenceAndAge?.violations.some((item) => item.kind === 'evidence-coverage'), true, 'investment policy flags evidence coverage below the configured minimum');
    assertEqual(evidenceAndAge?.violations.some((item) => item.kind === 'review-age'), true, 'investment policy flags an overdue saved review');

    const bookmark = { ...createResearchRecord({ symbol: 'NVDA', market: 'US', companyName: 'NVIDIA', saveOnly: true }), lastReviewedAt: '2026-01-01' };
    const assess = (record: typeof first) => assessInvestmentPolicy([{ record, sector: 'Technology' }], policy, '2026-07-26')[0]!;
    const unreviewed = assess(bookmark);
    assertEqual(unreviewed.reviewAgeDays, null, 'policy does not age a bookmark from its save date');
    assertEqual(unreviewed.reviewStatus, 'not-reviewed', 'policy distinguishes missing authorship');
    assertEqual(unreviewed.compliant, false, 'unknown review age cannot produce policy compliance');
    assertEqual(unreviewed.violations.length, 0, 'missing review age is not fabricated as an old-age violation');
    assertEqual(investmentPolicyAssessmentLabel(unreviewed), 'Not reviewed', 'policy does not show a positive zero-violation status for a bookmark');
    for (const lastReviewedAt of ['invalid', '2026-02-30', '2026-07-27']) {
        const unavailable = assess({ ...first, lastReviewedAt });
        assertEqual(unavailable.reviewAgeDays, null, 'invalid or future authored review age is unavailable');
        assertEqual(unavailable.compliant, false, 'invalid or future authored dates cannot pass the policy');
        assertEqual(investmentPolicyReviewLabel(unavailable), 'Review date unavailable', 'an invalid authored date is distinct from an unreviewed bookmark');
    }
    const historyOnly = assess(appendResearchReview(bookmark, '2026-07-20T08:00:00.000Z'));
    assertEqual(historyOnly.reviewAgeDays, 6, 'history establishes review age even with decision Not recorded');
    assertEqual(historyOnly.compliant, true, 'a valid authored review can satisfy the age guardrail');
    const bookmarkReadiness = buildResearchReadiness({ record: bookmark, sector: 'Technology', policyAssessment: unreviewed, today: '2026-07-26' });
    assertEqual(bookmarkReadiness.items.find((item) => item.id === 'policy')?.status, 'Not reviewed', 'readiness keeps incomplete policy age explicit');
    assertEqual(bookmarkReadiness.items.find((item) => item.id === 'policy')?.tone, 'attention', 'readiness never marks missing review age ready');
};

const runOwnerAccessTests = async () => {
    const secret = 'owner-test-secret-0123456789abcdefghij';
    const environment = { OWNER_ACCESS_SECRET: secret };
    const now = Date.parse('2026-10-21T00:00:00.000Z');
    const request = (cookie?: string) => new Request('http://localhost/api/research/watchlist', { headers: cookie ? { cookie } : {} });
    assertEqual(await checkOwnerAccess(request(), {}, now), 'unconfigured', 'owner access fails closed when no secret is configured');
    assertEqual(await checkOwnerAccess(request(), { OWNER_ACCESS_SECRET: 'short' }, now), 'unconfigured', 'owner access rejects a weak configured secret');
    assertEqual(await checkOwnerAccess(request(), environment, now), 'unauthorized', 'an unauthenticated request cannot read saved research');
    const token = await issueOwnerAccessToken(secret, now);
    assertEqual(await checkOwnerAccess(request(`theme=dark; ${ownerAccessCookieName}=${token}`), environment, now), null, 'a signed owner cookie grants access');
    assertEqual(await checkOwnerAccess(request(`${ownerAccessCookieName}=${token}`), { OWNER_ACCESS_SECRET: `${secret}-rotated` }, now), 'unauthorized', 'rotating the secret revokes existing cookies');
    const tampered = token.replace(/\.(\d+)\./, (_, issued: string) => `.${Number(issued) + 1}.`);
    assertEqual(await verifyOwnerAccessToken(tampered, secret, now), false, 'a tampered issue time is rejected');
    assertEqual(await verifyOwnerAccessToken(token, secret, now + (ownerAccessMaxAgeSeconds + 1) * 1000), false, 'an expired owner cookie is rejected');
    assertEqual(await verifyOwnerAccessToken(await issueOwnerAccessToken(secret, now + 60 * 60 * 1000), secret, now), false, 'a future-dated owner cookie is rejected');
    assertEqual(await ownerSecretMatches(secret, secret), true, 'the configured secret unlocks');
    assertEqual(await ownerSecretMatches(`${secret}x`, secret), false, 'a different secret does not unlock');
    assertEqual(await ownerSecretMatches(42, secret), false, 'a non-string secret does not unlock');
    assertEqual(readOwnerAccessSecret(environment), secret, 'a strong configured secret is accepted');
};

const runReviewLifecycleTests = () => {
    const bookmark = { ...createResearchRecord({ symbol: 'NVDA', market: 'US', companyName: 'NVIDIA', saveOnly: true }), lastReviewedAt: '2026-01-01' };
    assertEqual(hasPersonalReview(bookmark), false, 'a save-only bookmark is not a personal review');
    assertEqual(personalReviewDate(bookmark), null, 'a save-only bookmark makes no last-reviewed claim');
    assertEqual(personalReviewAgeDays(personalReviewDate(bookmark), '2026-07-26'), null, 'a save-only bookmark has no numeric personal-review age');
    assertEqual(personalReviewAgeDays('2026-07-26', '2026-07-26'), 0, 'an actual review starts its age on the saved UTC day');
    assertEqual(personalReviewAgeDays('2026-02-30', '2026-03-02'), null, 'impossible calendar dates do not normalize into authored ages');
    assertEqual(personalReviewAgeDays('2026-07-27', '2026-07-26'), null, 'future authored dates are not clamped to zero');
    assertEqual(reviewAgeCountdownDays(bookmark), null, 'a save-only bookmark starts no age-based countdown');
    const bookmarkReadiness = buildResearchReadiness({ record: bookmark, sector: 'Technology', policyAssessment: null, today: '2026-07-26' });
    assertEqual(bookmarkReadiness.items.find((item) => item.id === 'review')?.detail.includes('No personal review recorded'), true, 'readiness labels a bookmark as unreviewed');
    assertEqual(bookmarkReadiness.items.some((item) => item.detail.includes('2026-01-01')), false, 'readiness never shows the bookmark creation date as a review');
    const overdue = buildSinceLastVisitChanges([bookmark], null, '2026-07-26T00:00:00.000Z').overdueReviewSymbols;
    assertEqual(overdue.length, 0, 'a bookmark is not overdue from its creation date');
    const scheduled = { ...bookmark, decisionJournal: { ...bookmark.decisionJournal, nextReviewAt: '2026-07-01' } };
    assertEqual(buildSinceLastVisitChanges([scheduled], null, '2026-07-26T00:00:00.000Z').overdueReviewSymbols.join(','), 'NVDA', 'an explicit first-review schedule still becomes overdue');
    const reviewed = appendResearchReview(bookmark, '2026-03-01T00:00:00.000Z');
    assertEqual(hasPersonalReview(reviewed), true, 'saving an actual review establishes a personal review');
    assertEqual(reviewed.decisionJournal.decision, 'Not recorded', 'explicit review history does not require an authored decision');
    assertEqual(personalReviewAgeDays(personalReviewDate(reviewed), '2026-03-05'), 4, 'history-only authored review starts a numeric age');
    const firstReview = prepareStoredResearchRecord(scheduled, {}, 'review');
    assertEqual(firstReview.reviewHistory.length, 1, 'the first explicit review save appends authored history');
    assertEqual(personalReviewAgeDays(personalReviewDate(firstReview)), 0, 'the first explicit review save starts age today');
    for (const current of [scheduled, { ...reviewed, decisionJournal: { ...reviewed.decisionJournal, nextReviewAt: '2026-07-01' } }]) {
        const updated = prepareStoredResearchRecord(current, { monitoringRules: { ...current.monitoringRules, reviewAgeDays: 45 } }, 'settings');
        const captured = prepareStoredResearchRecord(updated, { documentEvidence: current.documentEvidence }, 'evidence');
        assertEqual(personalReviewDate(captured), personalReviewDate(current), 'settings and evidence saves never create or restart a personal review');
        assertEqual(captured.reviewHistory.length, current.reviewHistory.length, 'settings and evidence saves preserve authored history');
        assertEqual(captured.decisionJournal.nextReviewAt, '2026-07-01', 'settings and evidence saves preserve an explicit schedule');
    }
    const calendarRequest = parseResearchCalendarInputs(buildResearchCalendarRequest([scheduled]));
    assertEqual(calendarRequest[0]?.lastReviewedAt, null, 'Calendar and Today project no authored review date for a bookmark');
    assertEqual(calendarRequest[0]?.reviewAgeDays, null, 'Calendar and Today do not create a bookmark stale-age countdown');
    const scheduledEvents = buildResearchCalendar({ inputs: calendarRequest, catalysts: [], macroEvents: [], now: new Date('2026-07-26T00:00:00.000Z'), rangeDays: 30 }).events;
    assertEqual(scheduledEvents.length, 1, 'a bookmark with a schedule produces only its explicit first-review reminder');
    assertEqual(scheduledEvents[0]?.type, 'review', 'nullable personal-review dates preserve scheduled calendar reminders');
    assertEqual(scheduledEvents[0]?.sourceDate, '2026-07-01', 'the scheduled first-review date is unchanged');
    assertEqual(savedReviewMarkers(bookmark).length, 0, 'a save-only bookmark adds no chart review marker');
    assertEqual(savedReviewMarkers(reviewed).length, 1, 'the latest saved review is marked once, not again as the current review');
    const decided = { ...reviewed, lastReviewedAt: '2026-04-02', decisionJournal: { ...reviewed.decisionJournal, decision: 'Watch' as const } };
    assertEqual(savedReviewMarkers(decided).map(marker => marker.time).join(','), '2026-03-01T00:00:00.000Z,2026-04-02', 'a newer unsnapshotted decision adds its own marker');
    const legacy = { ...createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' }), lastReviewedAt: '2026-01-01' };
    assertEqual(buildSinceLastVisitChanges([legacy], null, '2026-07-26T00:00:00.000Z').overdueReviewSymbols.join(','), 'MSFT', 'legacy authored records keep their review-age countdown');
};

const runWorkspacePinTests = () => {
    assertEqual(parsePinnedResearchWorkspaces('queue').length, 0, 'non-array pin storage recovers to no pins');
    assertEqual(parsePinnedResearchWorkspaces(['queue', 'nope', 42, 'queue', 'alerts', 'today', 'usage']).join(','), 'queue,alerts,today', 'pins drop unknown and duplicate entries, keep order and cap at three');
    const pinned = togglePinnedResearchWorkspace(['queue', 'alerts'], 'today');
    assertEqual(pinned.join(','), 'queue,alerts,today', 'pinning appends in order');
    assertEqual(togglePinnedResearchWorkspace(pinned, 'usage').join(','), 'queue,alerts,today', 'a fourth pin is refused rather than evicting an older one');
    assertEqual(togglePinnedResearchWorkspace(pinned, 'alerts').join(','), 'queue,today', 'unpinning removes only that workspace');
    assertEqual(Object.keys(buildResearchWorkspaceAttention({ incompleteQueueTasks: null, overdueReviews: null })).length, 0, 'unloaded sources show no badge');
    assertEqual(Object.keys(buildResearchWorkspaceAttention({ incompleteQueueTasks: 0, overdueReviews: 0 })).length, 0, 'zero counts show no badge');
    const attention = buildResearchWorkspaceAttention({ incompleteQueueTasks: 1, overdueReviews: 3 });
    assertEqual(attention.queue?.label, '1 incomplete Queue task', 'Queue badge carries a text label');
    assertEqual(attention.calendar?.count, 3, 'overdue reviews badge the Calendar workspace');
};

const runResearchReadinessTests = () => {
    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const baseAssessment = {
        symbol: 'MSFT',
        sector: 'Technology',
        violations: [],
        evidenceCoveragePercent: 100,
        reviewAgeDays: 1,
        reviewStatus: 'reviewed',
        compliant: true,
    } as const;
    const empty = buildResearchReadiness({ record: base, sector: 'Technology', policyAssessment: null, today: '2026-07-26' });
    assertEqual(empty.items.length, 7, 'research readiness exposes each saved-state owner exactly once');
    assertEqual(empty.nextGap.label, 'Thesis and checklist', 'research readiness starts with incomplete authored research');
    assertEqual(empty.context, 'US · Technology · saved research only', 'research readiness keeps market and sector context descriptive');
    assertEqual(
        JSON.stringify(buildResearchReadiness({ record: base, sector: 'Technology', policyAssessment: null, today: '2026-07-26' })),
        JSON.stringify(empty),
        'research readiness is deterministic for identical saved inputs',
    );

    const targets = ['whyInterested', 'bullCase', 'bearCase', 'buyTrigger', 'sellTrigger', 'thesisBreak', 'notes'] as const;
    const evidenceReady = {
        ...base,
        whyInterested: 'Why interested',
        bullCase: 'Bull case',
        bearCase: 'Bear case',
        buyTrigger: 'Buy trigger',
        sellTrigger: 'Sell trigger',
        thesisBreak: 'Thesis invalidation',
        notes: 'Review notes',
        checklist: Object.fromEntries(Object.keys(base.checklist).map((key) => [key, true])) as typeof base.checklist,
        acceptedEvidence: targets.map((target) => ({
            id: `evidence-${target}`,
            title: `${target} evidence`,
            summary: 'Bounded fixture.',
            target,
            tone: 'neutral' as const,
            mode: 'evidence' as const,
            acceptedAt: '2026-07-25T00:00:00.000Z',
            sources: [{
                id: `source-${target}`,
                label: 'Saved evidence',
                value: 'Available',
                source: 'Fixture source',
                sourceUrl: 'https://example.com/evidence',
                reportingPeriod: '2026-07-25',
            }],
        })),
    };
    const valuationGap = buildResearchReadiness({ record: evidenceReady, sector: 'Technology', policyAssessment: baseAssessment, today: '2026-07-26' });
    assertEqual(valuationGap.nextGap.label, 'Saved valuation', 'unknown valuation follows complete research and evidence in the fixed precedence');

    const valued = { ...evidenceReady, valuationState: 'fair' as const };
    const policyGap = buildResearchReadiness({
        record: valued,
        sector: 'Technology',
        policyAssessment: { ...baseAssessment, compliant: false, violations: [{ kind: 'review-age' as const, message: 'Review stale.', actual: 100, limit: 90 }] },
        today: '2026-07-26',
    });
    assertEqual(policyGap.nextGap.label, 'Policy guardrails', 'saved-policy violations precede monitoring and scheduling gaps');

    const triggerGap = buildResearchReadiness({ record: valued, sector: 'Technology', policyAssessment: baseAssessment, today: '2026-07-26' });
    assertEqual(triggerGap.nextGap.label, 'Structured triggers', 'missing structured triggers remain explicit after policy passes');
    const monitored = {
        ...valued,
        monitoringRules: {
            ...valued.monitoringRules,
            structuredTriggers: {
                ...valued.monitoringRules.structuredTriggers,
                rules: [{ id: 'review-age', enabled: true, purpose: 'scheduled-evidence-review' as const, metric: 'research-age-days' as const, operator: 'above' as const, threshold: 30 }],
            },
        },
    };
    const reviewGap = buildResearchReadiness({ record: monitored, sector: 'Technology', policyAssessment: baseAssessment, today: '2026-07-26' });
    assertEqual(reviewGap.nextGap.label, 'Next review', 'missing next-review date follows configured monitoring');
    const overdue = { ...monitored, decisionJournal: { ...monitored.decisionJournal, nextReviewAt: '2026-07-25' } };
    const overdueGap = buildResearchReadiness({ record: overdue, sector: 'Technology', policyAssessment: baseAssessment, today: '2026-07-26' });
    assertEqual(overdueGap.items.find((item) => item.id === 'review')?.status, 'Overdue', 'readiness labels a past next-review date as overdue');
    assertEqual(overdueGap.nextGap.label, 'Next review', 'an overdue review remains the single next readiness action');
    const scheduled = { ...monitored, decisionJournal: { ...monitored.decisionJournal, nextReviewAt: '2026-08-01' } };
    const positionGap = buildResearchReadiness({ record: scheduled, sector: 'Technology', policyAssessment: baseAssessment, today: '2026-07-26' });
    assertEqual(positionGap.nextGap.label, 'Position plan', 'incomplete position planning is the final saved-state gap');
    const complete = { ...scheduled, positionPlan: { ...scheduled.positionPlan, plannedAllocationPercent: 5, plannedEntryPrice: 100, invalidationPrice: 90 } };
    const ready = buildResearchReadiness({ record: complete, sector: 'Technology', policyAssessment: baseAssessment, today: '2026-07-26' });
    assertEqual(ready.nextGap.label, 'Review current evidence', 'readiness falls back to review without inventing a score when no gap remains');
};

const runCurrencyPerformanceTests = () => {
    assertEqual(parseCurrencyPerformanceSettings({ ...defaultCurrencyPerformanceSettings, currentUsdMyr: 0 }).currentUsdMyr, 4.25, 'currency performance rejects invalid FX assumptions');
    assertEqual(parseCurrencyPerformanceSettings({
        ...defaultCurrencyPerformanceSettings,
        adjustments: [
            { symbol: 'MSFT', dividendsPercent: 2, feesPercent: 1 },
            { symbol: 'MSFT', dividendsPercent: 5, feesPercent: 0 },
            { symbol: 'bad symbol', dividendsPercent: 1, feesPercent: 1 },
        ],
    }).adjustments.length, 1, 'currency performance drops duplicate and malformed adjustments');

    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const record = {
        ...base,
        positionPlan: { ...base.positionPlan, averageCost: 100, currency: 'USD' },
        decisionJournal: { ...base.decisionJournal, benchmarkLabel: 'VOO', benchmarkReturnPercent: 8 },
    };
    const myr = calculateCurrencyPerformance(record, 110, {
        version: 1,
        baseCurrency: 'MYR',
        entryUsdMyr: 4,
        currentUsdMyr: 4.4,
        adjustments: [{ symbol: 'MSFT', dividendsPercent: 2, feesPercent: 1 }],
    });
    assertEqual(myr.priceReturnPercent, 10, 'currency performance separates security-price return');
    assertEqual(myr.fxReturnPercent, 10, 'currency performance calculates USD appreciation in an MYR base');
    assertEqual(myr.totalReturnPercent, 22, 'currency performance compounds price and FX before manual adjustments');
    assertEqual(myr.relativeToSavedBenchmarkPercent, 14, 'currency performance compares with saved benchmark context when available');

    const dualListingSettings = parseCurrencyPerformanceSettings({
        ...defaultCurrencyPerformanceSettings,
        adjustments: [
            { symbol: 'MSFT', dividendsPercent: 9, feesPercent: 5 },
            { symbol: 'MSFT', market: 'US', dividendsPercent: 2, feesPercent: 1 },
            { symbol: 'MSFT', market: 'MY', dividendsPercent: 3, feesPercent: 0 },
            { symbol: 'MSFT', market: 'MY', dividendsPercent: 2, feesPercent: 0 },
        ],
    });
    const myListing = { ...record, market: 'MY' as const, positionPlan: { ...record.positionPlan, currency: 'MYR' } };
    assertEqual(dualListingSettings.adjustments.length, 3, 'currency performance accepts one adjustment per listing and retains the legacy entry');
    assertEqual(calculateCurrencyPerformance(record, 110, dualListingSettings, false).dividendsPercent, 2, 'US returns use the adjustment for the US listing');
    assertEqual(calculateCurrencyPerformance(myListing, 110, dualListingSettings, false).dividendsPercent, 3, 'MY returns use the adjustment for the MY listing');
    const legacyOnly = { ...dualListingSettings, adjustments: dualListingSettings.adjustments.filter((item) => item.market === undefined) };
    assertEqual(calculateCurrencyPerformance(myListing, 110, legacyOnly, false).dividendsPercent, 0, 'ambiguous symbol-only adjustments do not affect cross-listed returns');

    const myBase = createResearchRecord({ symbol: 'MAYBANK', market: 'MY', companyName: 'Maybank' });
    const usd = calculateCurrencyPerformance({
        ...myBase,
        positionPlan: { ...myBase.positionPlan, plannedEntryPrice: 10, currency: 'MYR' },
    }, 11, {
        ...defaultCurrencyPerformanceSettings,
        baseCurrency: 'USD',
        entryUsdMyr: 4,
        currentUsdMyr: 4.4,
    });
    assertEqual(usd.priceReturnPercent, 10, 'currency performance retains local-currency price return');
    assertEqual(usd.fxReturnPercent, -9.09, 'currency performance converts MYR depreciation into a USD-base drag');
    assertEqual(usd.totalReturnPercent, 0, 'currency performance compounds offsetting price and FX changes');

    const unavailable = calculateCurrencyPerformance(base, null, defaultCurrencyPerformanceSettings);
    assertEqual(unavailable.available, false, 'currency performance keeps missing cost and price inputs unavailable');
};

const runPositionPlanCurrencyTests = () => {
    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const update = parseResearchUpdateInput({ positionPlan: { averageCost: 100, plannedEntryPrice: 95, currency: ' usd ' } });
    assertEqual(update.positionPlan?.currency, 'USD', 'position plan normalizes an explicit lowercase currency code');
    assertEqual(parseResearchUpdateInput({ positionPlan: { averageCost: 100, currency: 'GBp' } }).positionPlan?.currency, 'GBp', 'position plan keeps provider minor-unit currency codes');
    assertEqual(parseResearchUpdateInput({ positionPlan: { averageCost: 100, currency: null } }).positionPlan?.currency, null, 'position plan accepts an explicitly unknown currency');
    assertEqual('currency' in (parseResearchUpdateInput({ positionPlan: { averageCost: 100 } }).positionPlan ?? {}), false, 'legacy position plan input leaves currency absent rather than inferred');
    assertThrows(() => parseResearchUpdateInput({ positionPlan: { averageCost: 100, currency: 'US$' } }), 'position plan rejects a malformed currency code');
    assertThrows(() => parseResearchUpdateInput({ positionPlan: { averageCost: 100, currency: 840 } }), 'position plan rejects a numeric currency code');

    const saved = applyResearchUpdate(base, update);
    const roundTrip = parseResearchRecord(JSON.parse(JSON.stringify(saved)));
    assertEqual(roundTrip.positionPlan.currency, 'USD', 'position plan currency survives a stored-record round trip');
    const legacy = parseResearchRecord(JSON.parse(JSON.stringify({ ...base, positionPlan: { plannedAllocationPercent: 5, averageCost: 100, plannedEntryPrice: null, invalidationPrice: 90 } })));
    assertEqual(legacy.positionPlan.currency, undefined, 'legacy stored position plan keeps an unknown currency');
    assertEqual(positionPlanValueCount({ ...legacy.positionPlan, currency: 'USD' }), 3, 'position plan value count ignores the currency label');

    assertEqual(positionPlanCurrencyIssue(legacy.positionPlan, legacy.positionPlan) === null, true, 'unchanged legacy prices may be saved without a currency');
    assertEqual(positionPlanCurrencyIssue(legacy.positionPlan, { ...legacy.positionPlan, averageCost: 101 }) !== null, true, 'changed prices require an explicit currency');
    assertEqual(positionPlanCurrencyIssue(base.positionPlan, { ...base.positionPlan, plannedEntryPrice: 50, currency: 'MYR' }) === null, true, 'new prices with a currency are accepted');
    assertEqual(positionPlanCurrencyIssue(base.positionPlan, { ...base.positionPlan, currency: 'dollars' }) !== null, true, 'malformed editor currency is rejected');
    assertEqual(positionPlanCurrencyIssue(base.positionPlan, { ...base.positionPlan, plannedAllocationPercent: 5 }) === null, true, 'allocation alone does not require a currency');

    const mismatch = calculateCurrencyPerformance({ ...base, positionPlan: { ...base.positionPlan, averageCost: 100, currency: 'MYR' } }, 110, defaultCurrencyPerformanceSettings);
    assertEqual(mismatch.available, false, 'currency performance withholds a cost basis recorded in another currency');
    assertEqual(mismatch.costCurrencyMismatch, true, 'currency performance reports the plan currency mismatch');
    const matching = calculateCurrencyPerformance({ ...base, positionPlan: { ...base.positionPlan, averageCost: 100, currency: 'USD' } }, 110, defaultCurrencyPerformanceSettings);
    assertEqual(matching.priceReturnPercent, 10, 'currency performance uses a cost basis in the quote currency');
};

const runEvidenceDocumentDiffTests = () => {
    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const evidence = (id: string, label: string, value: string, target: 'bullCase' | 'bearCase', reportingPeriod: string) => ({
        id: `finding-${id}`,
        title: label,
        summary: `${label}: ${value}`,
        target,
        tone: target === 'bullCase' ? 'positive' as const : 'risk' as const,
        mode: 'evidence' as const,
        acceptedAt: `${reportingPeriod}T00:00:00.000Z`,
        sources: [{
            id,
            label,
            value,
            source: 'SEC EDGAR',
            sourceUrl: `https://www.sec.gov/edgar/${id}`,
            reportingPeriod,
        }],
    });
    const first = appendResearchReview({
        ...base,
        acceptedEvidence: [
            evidence('free-cash-flow', 'Annual free cash flow', '$50B', 'bullCase', '2025-06-30'),
            evidence('operating-margin', 'Operating margin', '40%', 'bullCase', '2025-06-30'),
        ],
    }, '2025-07-01T00:00:00.000Z');
    const second = appendResearchReview({
        ...first,
        acceptedEvidence: [
            evidence('free-cash-flow', 'Annual free cash flow', '$60B', 'bullCase', '2026-06-30'),
            evidence('total-debt', 'Total debt', '$80B', 'bearCase', '2026-06-30'),
        ],
    }, '2026-07-01T00:00:00.000Z');
    const diff = buildEvidenceDocumentDiff(second);
    assertEqual(diff.hasBaseline, true, 'evidence document diff uses the prior saved review as its baseline');
    assertEqual(diff.baselineAt, '2025-07-01T00:00:00.000Z', 'evidence document diff preserves the baseline timestamp');
    assertEqual(diff.items.find((item) => item.id.endsWith('free-cash-flow'))?.kind, 'changed', 'evidence document diff detects value and reporting-period changes');
    assertEqual(diff.items.find((item) => item.id.endsWith('free-cash-flow'))?.category, 'cash-flow', 'evidence document diff categorizes cash-flow evidence');
    assertEqual(diff.items.find((item) => item.id.endsWith('operating-margin'))?.kind, 'removed', 'evidence document diff detects removed evidence');
    assertEqual(diff.items.find((item) => item.id.endsWith('total-debt'))?.kind, 'added', 'evidence document diff detects added evidence');
    assertEqual(diff.items.find((item) => item.id.endsWith('total-debt'))?.category, 'debt', 'evidence document diff categorizes debt evidence');

    const noBaseline = buildEvidenceDocumentDiff(appendResearchReview({
        ...base,
        acceptedEvidence: [evidence('revenue-growth', 'Revenue growth', '12%', 'bullCase', '2026-06-30')],
    }, '2026-07-01T00:00:00.000Z'));
    assertEqual(noBaseline.hasBaseline, false, 'evidence document diff discloses a missing prior review baseline');
    assertEqual(noBaseline.items[0]?.kind, 'added', 'evidence document diff treats current evidence as added without a baseline');
};

const runDiscoveryUniversePolicyTests = () => {
    const candidate = (input: Partial<QualityDiscoveryResult> & Pick<QualityDiscoveryResult, 'symbol' | 'discoveryScore'>) => ({
        name: input.symbol,
        qualityScore: 50,
        trendScore: 50,
        sector: 'Technology',
        sectorRelativeStrengthPercent: 0,
        averageDollarVolume: 30_000_000,
        risk: 'moderate',
        valuation: { guardrail: 'fair' },
        catalyst: null,
        ...input,
    }) as QualityDiscoveryResult;
    const first = candidate({ symbol: 'FIRST', discoveryScore: 70, qualityScore: 40, trendScore: 70, valuation: { guardrail: 'expensive', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null } });
    const second = candidate({ symbol: 'SECOND', discoveryScore: 69, qualityScore: 90, sector: 'Financials', averageDollarVolume: 100_000_000, valuation: { guardrail: 'attractive', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null } });
    const baseline = applyDiscoveryUniversePolicy([first, second], defaultDiscoveryUniversePolicy);
    assertEqual(baseline.rows[0]?.candidate.symbol, 'FIRST', 'default universe policy preserves the default ranking');
    assertEqual(baseline.rows[0]?.policyScore, first.discoveryScore, 'default universe policy leaves discovery scores unchanged');
    const qualityPolicy = { ...defaultDiscoveryUniversePolicy, preferences: ['quality'] as const };
    const reranked = applyDiscoveryUniversePolicy([first, second], qualityPolicy);
    assertEqual(reranked.rows[0]?.candidate.symbol, 'SECOND', 'quality preference can transparently change policy rank');
    assertEqual(reranked.rows[0]?.defaultRank, 2, 'policy result retains the default rank');
    assertEqual(reranked.rows[0]?.reasons[0], 'Quality +4', 'policy result discloses the exact preference adjustment');
    const excluded = applyDiscoveryUniversePolicy([first, second], { ...defaultDiscoveryUniversePolicy, sectors: ['Technology'], minimumDollarVolume: 50_000_000 });
    assertEqual(excluded.rows.length, 0, 'universe policy applies sector and liquidity eligibility before ranking');
    assertEqual(excluded.excluded.length, 2, 'universe policy reports every excluded candidate');
    assertEqual(parseDiscoveryUniversePolicy({ ...defaultDiscoveryUniversePolicy, preferences: ['quality', 'quality'] }), null, 'universe policy rejects duplicate preferences');
    const saved = upsertSavedDiscoveryUniverse([], 'Quality leaders', qualityPolicy);
    assertEqual(parseSavedDiscoveryUniverses(saved)[0]?.name, 'Quality leaders', 'saved universe round-trips through the strict parser');
    assertEqual(removeSavedDiscoveryUniverse(saved, saved[0]!.id).length, 0, 'saved universe removal is explicit and bounded');
};

const runResearchNotificationTests = async () => {
    const inbox = {
        generatedAt: '2026-07-17T08:00:00.000Z', monitoredCount: 1, warnings: [],
        items: [{ id: 'MSFT-risk', symbol: 'MSFT', kind: 'risk' as const, urgency: 'action' as const, title: 'Below 200-day average', detail: 'Review trend weakness.', proximity: '2.0% below MA200', source: 'Yahoo Finance' as const, eventDate: null, structuredTriggerRuleId: null }],
    };
    const digest = buildResearchNotificationDigest(inbox, 'https://signal.example/research?workspace=alerts');
    assertEqual(digest.summary.action, 1, 'notification digest counts actionable items');
    assertEqual(digest.summary.tickerCount, 1, 'notification digest counts distinct tickers');
    assertEqual(digest.summary.omitted, 0, 'notification digest reports omitted items');
    const structuredDigest = buildResearchNotificationDigest({
        ...inbox,
        items: [{
            ...inbox.items[0]!,
            id: 'MSFT-structured-price-rule',
            title: 'Thesis invalidation review',
            detail: 'Price below 100 USD; observed 95 USD on 2026-07-17 from Yahoo Finance (0 days old).',
            source: 'Structured trigger' as const,
            structuredTriggerRuleId: 'price-rule',
        }],
    }, 'https://signal.example/research?workspace=alerts');
    assertEqual(JSON.stringify(structuredDigest).includes('private authored thesis'), false, 'structured trigger digest contains no authored thesis or notes');
    assertEqual(structuredDigest.items[0]?.source, 'Structured trigger', 'structured trigger digest retains fixed provenance without raw provider payloads');
    assertEqual(filterResearchNotificationItems(inbox.items, 'daily').length, 1, 'daily notification mode retains the digest');
    assertEqual(filterResearchNotificationItems(inbox.items, 'urgent-only').length, 1, 'urgent-only mode retains actionable items');
    assertEqual(filterResearchNotificationItems([{ ...inbox.items[0]!, urgency: 'upcoming' }], 'urgent-only').length, 0, 'urgent-only mode excludes non-action items');
    const settings = parseResearchNotificationSettings({
        enabled: true, mode: 'urgent-only', quietHoursEnabled: true,
        quietHoursStartUtc: 22, quietHoursEndUtc: 7,
    });
    assertEqual(isResearchNotificationQuietHour(settings, new Date('2026-07-20T23:00:00.000Z')), true, 'overnight quiet hours include the late UTC range');
    assertEqual(isResearchNotificationQuietHour(settings, new Date('2026-07-20T12:00:00.000Z')), false, 'overnight quiet hours exclude daytime UTC');
    assertThrows(() => parseResearchNotificationSettings({ ...settings, quietHoursStartUtc: 24 }), 'notification settings reject invalid UTC hours');
    const crowdedDigest = buildResearchNotificationDigest({
        ...inbox,
        items: [
            ...Array.from({ length: 50 }, (_, index) => ({ ...inbox.items[0]!, id: `upcoming-${index}`, symbol: `U${index}`, kind: 'catalyst' as const, urgency: 'upcoming' as const })),
            { ...inbox.items[0]!, id: 'late-batch-risk', symbol: 'RISK', kind: 'risk' as const, urgency: 'action' as const },
        ],
    }, 'https://signal.example/research?workspace=alerts');
    assertEqual(crowdedDigest.items[0]?.id, 'late-batch-risk', 'full-watchlist digest globally prioritizes action risk before truncation');
    assertEqual(crowdedDigest.summary.totalAvailable, 51, 'digest reports attention items across batches');
    assertEqual(crowdedDigest.summary.omitted, 31, 'digest reports items omitted by the delivery bound');
    assertEqual(researchNotificationDigestKey(digest).length, 64, 'notification digest uses a SHA-256 deduplication key');
    assertEqual(researchNotificationDigestKey({ ...digest, generatedAt: '2026-07-17T18:00:00.000Z' }), researchNotificationDigestKey(digest), 'unchanged conditions deduplicate within the same day');
    assertEqual(researchNotificationDigestKey({ ...digest, generatedAt: '2026-07-18T08:00:00.000Z' }) === researchNotificationDigestKey(digest), false, 'daily digest can remind again on a later day');
    assertEqual(signResearchNotification(JSON.stringify(digest), '0123456789abcdef').startsWith('sha256='), true, 'notification delivery signs its payload');
    assertEqual(validateNotificationEndpoint('https://hooks.example.test/signal').hostname, 'hooks.example.test', 'notification endpoint accepts HTTPS');
    assertThrows(() => validateNotificationEndpoint('http://hooks.example.test/signal'), 'notification endpoint rejects plaintext HTTP');
    assertThrows(() => validateNotificationEndpoint('https://user:pass@hooks.example.test/signal'), 'notification endpoint rejects URL credentials');
    let deliveryId = '';
    await deliverResearchNotification({
        endpoint: 'https://hooks.example.test/signal', secret: '0123456789abcdef', digest,
        fetcher: async (_url, init) => {
            deliveryId = new Headers(init?.headers).get('Idempotency-Key') ?? '';
            return new Response(null, { status: 204 });
        },
    });
    assertEqual(deliveryId, researchNotificationDigestKey(digest), 'notification receiver gets the stable delivery id');
    const calls: string[] = [];
    assertEqual(await executeResearchNotificationDelivery({
        digest, digestKey: deliveryId,
        reserve: async () => true,
        deliver: async () => { calls.push('deliver'); },
        markDelivered: async () => { calls.push('mark'); },
        release: async () => { calls.push('release'); },
    }), 'delivered', 'notification lifecycle marks a successful delivery');
    assertEqual(calls.join(','), 'deliver,mark', 'successful delivery does not release its reservation');
    assertEqual(await executeResearchNotificationDelivery({
        digest, digestKey: deliveryId,
        reserve: async () => false,
        deliver: async () => { throw new Error('must not deliver'); },
        markDelivered: async () => undefined,
        release: async () => undefined,
    }), 'duplicate', 'active or delivered reservation suppresses a duplicate');
    let released = false;
    try {
        await executeResearchNotificationDelivery({
            digest, digestKey: deliveryId,
            reserve: async () => true,
            deliver: async () => { throw new Error('webhook failed'); },
            markDelivered: async () => undefined,
            release: async () => { released = true; },
        });
    } catch {
        // Expected delivery failure.
    }
    assertEqual(released, true, 'failed delivery releases its reservation for retry');

    const alerts = [
        { id: 'MSFT-risk', symbol: 'MSFT', market: 'US' as const, kind: 'market-condition' as const, title: 'Below 200-day average', detail: 'Review trend weakness.', severity: 'risk' as const, structuredTrigger: null },
        { id: 'NVDA-opportunity', symbol: 'NVDA', market: 'US' as const, kind: 'market-condition' as const, title: 'Near buy zone', detail: 'Price is near the saved range.', severity: 'opportunity' as const, structuredTrigger: null },
    ];
    const nativeSettings = parseResearchNativeNotificationSettings({ enabled: true, mode: 'risk-only' });
    assertEqual(nativeSettings.enabled, true, 'native notification settings preserve explicit opt-in');
    assertEqual(parseResearchNativeNotificationSettings({ enabled: 'yes', mode: 'all' }).enabled, false, 'malformed native settings fail closed');
    const riskNotification = buildResearchNativeNotification(alerts, nativeSettings.mode);
    assertEqual(riskNotification?.itemCount, 1, 'risk-only native mode excludes non-risk alerts');
    assertEqual(riskNotification?.body.includes('MSFT'), true, 'native notification body names the affected ticker');
    assertEqual(buildResearchNativeNotification([], 'all'), null, 'native notifications stay quiet without active alerts');
    assertEqual(
        await researchNativeNotificationDigest(alerts),
        await researchNativeNotificationDigest([...alerts].reverse()),
        'native notification deduplication is stable across provider order',
    );
    assertEqual((await researchNativeNotificationDigest(alerts)).includes('MSFT'), false, 'native notification deduplication does not persist alert plaintext');
};

const runDiscoveryWorkspaceTests = () => {
    const previous: DiscoveryVisitSnapshot = { version: 1, capturedAt: '2026-07-16T08:00:00.000Z', rankingVersion: DISCOVERY_RANKING_VERSION, candidates: [
        { symbol: 'MSFT', rank: 5, score: 70, risk: 'low', valuation: 'fair', catalystDate: null },
        { symbol: 'NVDA', rank: 1, score: 90, risk: 'low', valuation: 'expensive', catalystDate: null },
    ] };
    const current: DiscoveryVisitSnapshot = { version: 1, capturedAt: '2026-07-17T08:00:00.000Z', rankingVersion: DISCOVERY_RANKING_VERSION, candidates: [
        { symbol: 'MSFT', rank: 1, score: 82, risk: 'moderate', valuation: 'expensive', catalystDate: '2026-07-28' },
        { symbol: 'AMD', rank: 2, score: 80, risk: 'low', valuation: 'fair', catalystDate: null },
    ] };
    const changes = compareDiscoveryVisits(previous, current);
    assertEqual(changes.some((change) => change.symbol === 'AMD' && change.kind === 'new'), true, 'Discovery visit detects new ranked entrants');
    assertEqual(changes.some((change) => change.symbol === 'MSFT' && change.kind === 'rank'), true, 'Discovery visit detects material rank moves');
    assertEqual(changes.some((change) => change.symbol === 'MSFT' && change.kind === 'risk'), true, 'Discovery visit detects changed risk');
    assertEqual(changes.some((change) => change.symbol === 'MSFT' && change.kind === 'catalyst'), true, 'Discovery visit detects changed catalysts');
    assertEqual(parseDiscoveryVisitSnapshot(previous)?.rankingVersion, DISCOVERY_RANKING_VERSION, 'Discovery visit preserves the ranking version');
    assertEqual(compareDiscoveryVisits({ ...previous, rankingVersion: '1' }, current).length, 0, 'Discovery visit excludes snapshots with a different ranking version');
    assertEqual(compareDiscoveryVisits({ ...previous, rankingVersion: '2' }, current).length, 0, 'Discovery visit excludes both pre-integration ranking variants');
    const legacyVisit = parseDiscoveryVisitSnapshot({ ...previous, rankingVersion: undefined });
    assertEqual(legacyVisit?.candidates.length, previous.candidates.length, 'legacy Discovery visits remain readable');
    assertEqual(compareDiscoveryVisits(legacyVisit, current).length, 0, 'Discovery visit excludes snapshots with an unknown ranking version');
    const filters = { sector: 'Technology', risk: 'low' as const, stage: 'confirmed' as const, valuation: 'fair' as const };
    const saved = upsertSavedDiscoveryView([], 'Quality tech', filters);
    assertEqual(parseSavedDiscoveryViews(saved)[0]?.filters.sector, 'Technology', 'Discovery saved view preserves filters');
    assertEqual(upsertSavedDiscoveryView(saved, 'Quality tech', { ...filters, risk: 'moderate' })[0]?.filters.risk, 'moderate', 'Discovery saved view updates a matching name');
    assertEqual(removeSavedDiscoveryView(saved, saved[0]!.id).length, 0, 'Discovery saved view can be removed');
};

const runInputTests = () => {
    const created = parseResearchCreateInput({ symbol: ' msft ', market: 'US', companyName: ' Microsoft ' });
    assertEqual(created.symbol, 'MSFT', 'create input normalizes symbol');
    assertEqual(created.companyName, 'Microsoft', 'create input trims company name');
    assertThrows(() => parseResearchCreateInput({ symbol: '../bad', market: 'US', companyName: 'Bad' }), 'create rejects unsafe symbol');
    assertThrows(() => parseResearchCreateInput({ symbol: 'MSFT', market: 'EU', companyName: 'Microsoft' }), 'create rejects unknown market');

    const updated = parseResearchUpdateInput({ thesisStrength: 'high', inBuyZone: true, checklist: { valuationReasonable: true } });
    assertEqual(updated.thesisStrength, 'high', 'update accepts thesis strength');
    assertEqual(updated.checklist?.valuationReasonable, true, 'update accepts checklist patch');
    assertEqual(updated.monitoringRules?.rsiBelow, undefined, 'update leaves monitoring rules unchanged when omitted');
    const monitoringUpdate = parseResearchUpdateInput({ monitoringRules: { ...defaultResearchMonitoringRules, rsiBelow: 35, earningsWithinDays: 10 } });
    assertEqual(monitoringUpdate.monitoringRules?.rsiBelow, 35, 'update accepts typed monitoring thresholds');
    assertThrows(() => parseResearchUpdateInput({ monitoringRules: { ...defaultResearchMonitoringRules, rsiBelow: 80 } }), 'update rejects an invalid lower RSI threshold');
    assertEqual(parseResearchUpdateMode({ mode: 'settings' }), 'settings', 'settings updates do not masquerade as reviews');
    assertEqual(parseResearchUpdateMode({ mode: 'evidence' }), 'evidence', 'document-evidence updates use an explicit narrow mode');
    assertEqual(parseResearchUpdateMode({}), 'review', 'legacy updates retain review behavior');
    assertThrows(() => parseResearchUpdateMode({ mode: 'silent' }), 'update rejects unknown persistence modes');
    assertEqual(parseResearchExpectedRevision({ revision: 3 }), 3, 'updates require an optimistic row revision');
    assertThrows(() => parseResearchExpectedRevision({}), 'updates reject a missing row revision');
    assertThrows(() => parseResearchUpdateInput({ thesisStrength: 'excellent' }), 'update rejects unknown thesis strength');
    assertEqual(Object.hasOwn(parseResearchUpdateInput({ reviewHistory: [{ id: 'forged' }] }), 'reviewHistory'), false, 'update ignores client-supplied review history');

    const merged = applyResearchUpdate(createResearchRecord(created), parseResearchUpdateInput({}));
    const record = parseResearchRecord({ ...merged, lastReviewedAt: '2026-07-11' });
    assertEqual(record.companyName, 'Microsoft', 'record parser preserves required identity');
    assertEqual(record.notes, '', 'record parser preserves defaults for omitted optional fields');
    assertEqual(record.acceptedEvidence.length, 0, 'record parser defaults persisted evidence for legacy records');
    assertEqual(record.reviewHistory.length, 0, 'record parser defaults review history for legacy records');
    assertEqual(record.monitoringRules.reviewAgeDays, 30, 'record parser defaults legacy monitoring rules');
    assertEqual(record.decisionJournal.decision, 'Watch', 'record parser defaults the decision journal for legacy records');
    assertEqual(record.positionPlan.plannedAllocationPercent, null, 'record parser defaults the position plan for legacy records');
    assertEqual(calculateResearchDecision(record), 'Watch', 'server decision calculation owns the saved decision');
    assertEqual(parseResearchUpdateInput({ monitoringRules: { rsiAbove: null } }).monitoringRules?.rsiAbove, null, 'explicitly disabled monitoring rules stay disabled');

    const acceptedEvidence = [{
        id: 'MSFT-bullCase-growth', title: 'Revenue growth', summary: 'Revenue grew 14%.',
        target: 'bullCase', tone: 'positive', mode: 'evidence', acceptedAt: '2026-07-14T10:00:00.000Z',
        sources: [{ id: 'revenue-growth', label: 'Revenue growth', value: '14%', source: 'SEC EDGAR', sourceUrl: 'https://www.sec.gov/edgar', reportingPeriod: '2025-06-30' }],
    }] as const;
    const evidenceUpdate = parseResearchUpdateInput({ acceptedEvidence });
    assertEqual(evidenceUpdate.acceptedEvidence?.[0]?.sources[0]?.source, 'SEC EDGAR', 'update parser preserves accepted source provenance');
    assertThrows(() => parseResearchUpdateInput({ acceptedEvidence: [{ ...acceptedEvidence[0], sources: [{ ...acceptedEvidence[0].sources[0], sourceUrl: 'javascript:alert(1)' }] }] }), 'update rejects unsafe evidence links');

    const decisionJournal = {
        decision: 'Ready', confidence: 'high', observedPrice: 425.5,
        benchmarkLabel: 'Vanguard S&P 500 ETF', benchmarkReturnPercent: 12.4,
        nextReviewAt: '2026-08-15', priorReviewId: null, priorOutcome: 'unresolved', outcomeNote: '',
    } as const;
    const journalUpdate = parseResearchUpdateInput({ decisionJournal });
    assertEqual(journalUpdate.decisionJournal?.observedPrice, 425.5, 'decision journal preserves observed price');
    assertEqual(journalUpdate.decisionJournal?.nextReviewAt, '2026-08-15', 'decision journal preserves next review date');
    assertThrows(() => parseResearchUpdateInput({ decisionJournal: { ...decisionJournal, nextReviewAt: '15/08/2026' } }), 'decision journal rejects malformed review dates');
    const canonicalFirstReview = prepareStoredResearchRecord(record, journalUpdate, 'review');
    assertEqual(canonicalFirstReview.decisionJournal.decision, 'Watch', 'server replaces a client-authored calculated decision');
    assertEqual(canonicalFirstReview.decisionJournal.priorReviewId, null, 'first review has no fabricated prior review link');
    const canonicalSecondReview = prepareStoredResearchRecord(canonicalFirstReview, parseResearchUpdateInput({ decisionJournal: { ...decisionJournal, priorReviewId: 'forged', priorOutcome: 'correct' } }), 'review');
    assertEqual(canonicalSecondReview.decisionJournal.priorReviewId, canonicalFirstReview.reviewHistory[0]?.id ?? null, 'server links outcome to the actual preceding review');
    const settingsOnly = prepareStoredResearchRecord(canonicalSecondReview, parseResearchUpdateInput({ monitoringRules: { ...defaultResearchMonitoringRules, rsiBelow: 35 }, decisionJournal: { ...decisionJournal, decision: 'Ready' } }), 'settings');
    assertEqual(settingsOnly.decisionJournal.decision, canonicalSecondReview.decisionJournal.decision, 'settings updates cannot rewrite journal evidence');
    assertEqual(settingsOnly.reviewHistory.length, canonicalSecondReview.reviewHistory.length, 'settings updates do not append review history');
    assertThrows(() => parseResearchUpdateInput({ decisionJournal: { ...decisionJournal, nextReviewAt: '2026-02-31' } }), 'decision journal rejects impossible calendar dates');
    assertEqual(parseResearchUpdateInput({ decisionJournal: {} }).decisionJournal?.decision, 'Watch', 'empty migrated decision journal receives safe defaults');
    const positionPlan = { plannedAllocationPercent: 10, averageCost: 100, plannedEntryPrice: null, invalidationPrice: 90 };
    const planUpdate = parseResearchUpdateInput({ positionPlan });
    assertEqual(planUpdate.positionPlan?.plannedAllocationPercent, 10, 'position plan preserves allocation');
    assertThrows(() => parseResearchUpdateInput({ positionPlan: { ...positionPlan, plannedAllocationPercent: 120 } }), 'position plan rejects allocation above 100%');
    assertEqual(parseResearchUpdateInput({ positionPlan: {} }).positionPlan?.averageCost, null, 'empty migrated position plan receives safe defaults');
    assertEqual(calculatePositionPlanRisk(positionPlan, null)?.portfolioRiskPercent, 1, 'position plan calculates portfolio-at-risk from allocation and invalidation');
    const fallbackPlan = { ...positionPlan, averageCost: null, currency: 'MYR' };
    const usd = { price: 100, currency: 'USD' };
    assertEqual(calculatePositionPlanRisk(fallbackPlan, usd), null, 'MYR invalidation cannot use USD quote');
    assertEqual(calculatePositionPlanRisk(fallbackPlan, { price: 100, currency: 'MYR' })?.portfolioRiskPercent, 1, 'matching MYR quote can supply a reference');
    for (const currency of [null, '', '??']) {
        assertEqual(calculatePositionPlanRisk(fallbackPlan, { price: 100, currency }), null, 'quote needs a valid unit');
        assertEqual(calculatePositionPlanRisk({ ...fallbackPlan, currency }, usd), null, 'plan needs a valid unit for quote fallback');
    }
    assertEqual(calculatePositionPlanRisk({ ...fallbackPlan, currency: 'GBp' }, { ...usd, currency: 'GBP' }), null, 'pence and pounds are distinct');
    assertEqual(calculatePositionPlanRisk({ ...fallbackPlan, plannedEntryPrice: 120 }, usd)?.referencePrice, 120, 'explicit entry survives a foreign quote');
    assertEqual(calculatePositionPlanRisk({ ...fallbackPlan, plannedEntryPrice: 120, averageCost: 115 }, usd)?.referencePrice, 115, 'cost takes precedence over entry and quote');
    const invalidationScenario = (currency: string | null) => {
        const summary = buildPortfolioSummary([{ record: { ...record, positionPlan: fallbackPlan }, sector: '', currency: 'MYR', quote: { ...usd, currency } }]);
        assertEqual(summary.riskCoveredAllocationPercent, currency === 'MYR' ? 10 : 0, 'only a matching quote covers the planned allocation');
        return buildPortfolioScenarios(summary, { metrics: [], correlations: [] }, -10)
            .find(scenario => scenario.label === 'Saved invalidation levels');
    };
    for (const currency of ['USD', null]) {
        const scenario = invalidationScenario(currency);
        assertEqual(scenario?.coveredAllocationPercent, 0, 'exposure currency cannot authorize quote fallback');
        assertEqual(scenario?.portfolioImpactPercent, null, 'uncovered invalidation is unavailable, never zero risk');
    }
    assertEqual(invalidationScenario('MYR')?.portfolioImpactPercent, -1, 'matching quote retains the saved invalidation loss');
    assertEqual(calculatePositionPlanRisk({ ...positionPlan, invalidationPrice: 110 }, null), null, 'position plan rejects invalidation above its reference price');

    const firstReview = appendResearchReview(applyResearchUpdate(applyResearchUpdate(record, evidenceUpdate), journalUpdate), '2026-07-14T10:30:00.000Z');
    assertEqual(firstReview.reviewHistory.length, 1, 'saved review appends a history snapshot');
    assertEqual(firstReview.reviewHistory[0]?.acceptedEvidence[0]?.sources[0]?.source, 'SEC EDGAR', 'review snapshot freezes source provenance');
    assertEqual(firstReview.reviewHistory[0]?.decisionJournal.decision, 'Ready', 'review snapshot freezes the calculated decision');
    assertEqual(firstReview.reviewHistory[0]?.decisionJournal.benchmarkReturnPercent, 12.4, 'review snapshot freezes benchmark context');
    const secondReview = appendResearchReview({ ...firstReview, bullCase: 'Revenue grew and margins expanded.' }, '2026-07-15T11:00:00.000Z');
    assertEqual(describeReviewChanges(secondReview.reviewHistory[0], secondReview.reviewHistory[1]).includes('Bull case'), true, 'review history describes changed thesis fields');
    assertEqual(latestReviewChanges(secondReview).includes('Bull case'), true, 'latest review changes compare the two newest saved reviews');
    const quickNote = appendQuickReviewNote('Existing note', 'Checked margins', '2026-07-15');
    assertEqual(quickNote.startsWith('Existing note'), true, 'quick review preserves existing notes');
    assertEqual(quickNote.includes('Checked margins'), true, 'quick review appends the new note');
    assertEqual(parseResearchRecord(secondReview).reviewHistory[0]?.acceptedEvidence[0]?.sources[0]?.sourceUrl, 'https://www.sec.gov/edgar', 'record boundary preserves historical source links');
    const boundedHistory = Array.from({ length: 30 }, (_, index) => index).reduce(
        (current, index) => appendResearchReview(current, `2026-07-${String(index + 1).padStart(2, '0')}T12:00:00.000Z`),
        record,
    );
    assertEqual(boundedHistory.reviewHistory.length, 25, 'review history stays bounded');
    const ownedWithPlan = { ...record, positionState: 'owned' as const, positionPlan };
    const sectorConcentration = calculateSectorConcentration([ownedWithPlan, { ...ownedWithPlan, symbol: 'AMD', positionPlan: { ...positionPlan, plannedAllocationPercent: 5 } }], new Map([['MSFT', 'Technology'], ['AMD', 'Technology']]));
    assertEqual(sectorConcentration[0]?.allocationPercent, 15, 'position plan aggregates owned-sector concentration');
};

const runPrimaryDocumentEvidenceTests = async () => {
    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const draft = {
        id: 'msft-10q-2026q2-risk',
        market: 'US' as const,
        symbol: 'MSFT',
        sourceKind: '10-Q' as const,
        publicationDate: '2026-07-20',
        reportingPeriod: '2026-06-30',
        title: 'Microsoft 2026 Q2 Form 10-Q',
        sourceUrl: 'https://www.sec.gov/Archives/edgar/data/789019/000078901926000001/msft-20260630.htm#risk',
        providerLabel: 'SEC EDGAR',
        location: 'Risk factors, page 42',
        excerpt: '<script>alert("text only")</script> Customer demand may vary.',
        capturedAt: '2026-07-21T08:00:00.000Z',
        captureMethod: 'sec-official' as const,
    };
    const citation: ResearchDocumentCitation = { ...draft, contentDigest: researchDocumentContentDigest(draft) };
    assertEqual(citation.contentDigest, researchDocumentContentDigest({ ...draft }), 'document content fingerprint is stable');
    assertEqual(canonicalPrimarySourceUrl(`${draft.sourceUrl}#ignored`).includes('#'), false, 'canonical document URL strips fragments');
    assertThrows(() => canonicalPrimarySourceUrl('http://www.sec.gov/example'), 'manual capture rejects non-HTTPS sources');
    assertThrows(() => canonicalPrimarySourceUrl('https://user:secret@example.com/report'), 'manual capture rejects embedded credentials');
    assertEqual(parseResearchDocumentEvidenceSet({ version: 1, citations: [citation] }, { market: 'US', symbol: 'MSFT' }).citations[0]?.excerpt, draft.excerpt, 'citation boundary preserves verbatim markup as inert text');
    assertThrows(() => parseResearchDocumentEvidenceSet({ version: 1, citations: [{ ...citation, symbol: 'AAPL' }] }, { market: 'US', symbol: 'MSFT' }), 'citation boundary enforces market and symbol ownership');
    const spoofedSec = { ...citation, sourceUrl: 'https://example.com/report', contentDigest: researchDocumentContentDigest({ ...draft, sourceUrl: 'https://example.com/report' }) };
    assertThrows(() => parseResearchDocumentEvidenceSet({ version: 1, citations: [spoofedSec] }), 'official SEC provenance cannot point at an arbitrary HTTPS host');
    assertThrows(() => parseResearchDocumentEvidenceSet({ version: 1, citations: [{ ...citation, excerpt: 'changed without digest update' }] }), 'citation boundary rejects stale content fingerprints');
    assertThrows(() => parseResearchDocumentEvidenceSet({ version: 1, citations: Array.from({ length: 26 }, (_, index) => ({ ...citation, id: `citation-${index}` })) }), 'citation list is bounded to 25 entries');
    assertThrows(() => parseResearchDocumentEvidenceSet({ version: 1, citations: [{ ...citation, excerpt: 'x'.repeat(2001), contentDigest: 'fnv1a32:00000000' }] }), 'citation excerpt length is bounded');
    assertEqual(migrateResearchDocumentEvidenceSet(undefined).migrationState, 'migrated-empty', 'legacy records migrate to an empty citation set');
    assertEqual(migrateResearchDocumentEvidenceSet({ version: 1, citations: [{ broken: true }] }).migrationState, 'invalid-recovered', 'malformed persisted citations recover visibly');
    const bundle = buildPersistedResearchEvidenceBundle(
        [],
        { version: 1, migrationState: 'current', citations: [citation] },
        { version: 1, migrationState: 'current', assumptions: [] },
    );
    assertEqual(splitPersistedResearchEvidence(bundle).documentEvidence !== undefined, true, 'versioned evidence bundle shares the existing JSON column');
    assertEqual(splitPersistedResearchEvidence([]).documentEvidence, undefined, 'legacy evidence arrays remain readable');

    const evidenceUpdate = parseResearchUpdateInput({ documentEvidence: { version: 1, citations: [citation] } });
    const evidenceOnly = prepareStoredResearchRecord(base, {
        ...evidenceUpdate,
        bullCase: 'must not be applied',
        checklist: { understandBusiness: true },
        decisionJournal: { ...base.decisionJournal, confidence: 'high' },
    }, 'evidence');
    assertEqual(evidenceOnly.documentEvidence.citations.length, 1, 'evidence-only save applies document citations');
    assertEqual(evidenceOnly.bullCase, base.bullCase, 'evidence-only save cannot mutate thesis');
    assertEqual(evidenceOnly.checklist.understandBusiness, false, 'evidence-only save cannot mutate checklist');
    assertEqual(evidenceOnly.decisionJournal.confidence, base.decisionJournal.confidence, 'evidence-only save cannot mutate decision journal');
    assertEqual(evidenceOnly.reviewHistory.length, 0, 'evidence-only save does not fabricate a review snapshot');
    const reviewed = appendResearchReview(evidenceOnly, '2026-07-22T08:00:00.000Z');
    const editedDraft = { ...draft, excerpt: 'Customer demand changed in this captured selection.' };
    const edited = { ...editedDraft, contentDigest: researchDocumentContentDigest(editedDraft) };
    const changedRecord = { ...reviewed, documentEvidence: { version: 1 as const, migrationState: 'current' as const, citations: [edited] } };
    const changed = buildResearchDocumentCitationDiff(changedRecord.documentEvidence.citations, changedRecord.reviewHistory);
    assertEqual(changed.items[0]?.kind, 'changed', 'citation diff detects changed captured evidence by stable id and digest');
    const addedDraft = { ...draft, id: 'msft-8k-new', sourceKind: '8-K' as const, title: 'New 8-K' };
    const added = { ...addedDraft, contentDigest: researchDocumentContentDigest(addedDraft) };
    const allKinds = buildResearchDocumentCitationDiff([edited, added], reviewed.reviewHistory).items;
    assertEqual(allKinds.some((item: ResearchDocumentDiffItem) => item.kind === 'added'), true, 'citation diff detects additions');
    assertEqual(buildResearchDocumentCitationDiff([], reviewed.reviewHistory).items[0]?.kind, 'removed', 'citation diff detects removals');
    const reviewedAgain = appendResearchReview(reviewed, '2026-07-23T08:00:00.000Z');
    assertEqual(buildResearchDocumentCitationDiff([citation], reviewedAgain.reviewHistory).items[0]?.kind, 'unchanged', 'citation diff detects unchanged captures');
    assertEqual(reviewed.reviewHistory[0]?.documentEvidence.citations[0]?.excerpt, draft.excerpt, 'immutable review snapshot freezes document excerpts');

    assertEqual(parseSecTickerMapping({ 0: { ticker: 'MSFT', cik_str: 789019, title: 'Microsoft Corp' } }, 'msft').cik, '0000789019', 'SEC ticker mapping normalizes CIK');
    assertThrows(() => parseSecTickerMapping({}, 'MSFT'), 'SEC ticker mapping rejects missing symbols');
    const officialUrl = buildOfficialSecFilingUrl('0000789019', '0000789019-26-000001', 'msft-20260630.htm');
    assertEqual(officialUrl, 'https://www.sec.gov/Archives/edgar/data/789019/000078901926000001/msft-20260630.htm', 'SEC filing URL is constructed on the fixed official origin');
    assertThrows(() => buildOfficialSecFilingUrl('0000789019', '0000789019-26-000001', '../private'), 'SEC filing URL rejects path traversal');
    const submissions = {
        filings: { recent: {
            accessionNumber: ['0000789019-26-000001', '0000789019-26-000002'],
            form: ['10-Q', 'S-8'],
            filingDate: ['2026-07-20', '2026-07-21'],
            reportDate: ['2026-06-30', ''],
            primaryDocument: ['msft-20260630.htm', 's8.htm'],
        } },
    };
    assertEqual(parseSecSubmissions(submissions, { symbol: 'MSFT', cik: '0000789019', issuer: 'Microsoft Corp' }).filings.length, 1, 'SEC submissions keep only selected forms');
    assertThrows(() => parseSecSubmissions({ filings: { recent: { accessionNumber: [] } } }, { symbol: 'MSFT', cik: '0000789019', issuer: 'Microsoft' }), 'SEC submissions reject malformed arrays');

    const previousAgent = process.env.SEC_USER_AGENT;
    delete process.env.SEC_USER_AGENT;
    assertThrows(() => getConfiguredSecHeaders(), 'SEC requests fail closed without operator contact configuration');
    process.env.SEC_USER_AGENT = 'Signal Research operator@example.com';
    const requestedUrls: string[] = [];
    const fetcher = (async (input: string | URL | Request) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.endsWith('/files/company_tickers.json')) return new Response(JSON.stringify({ 0: { ticker: 'MSFT', cik_str: 789019, title: 'Microsoft Corp' } }), { status: 200 });
        if (url.endsWith('/submissions/CIK0000789019.json')) return new Response(JSON.stringify(submissions), { status: 200 });
        return new Response('', { status: 500 });
    }) as typeof fetch;
    const discovery = await fetchSecFilingDiscovery('MSFT', fetcher);
    assertEqual(discovery.filings.length, 1, 'SEC discovery validates and returns bounded metadata');
    const filingWindow = { ...discovery, status: 'ready' as const, hasInvalidRows: false };
    const context = { access: 'owner' as const, todayUtc: '2026-07-25' };
    const history = [{ reviewedAt: '2026-07-19T10:00:00Z' }, { reviewedAt: '2026-07-21T02:00:00Z' }];
    const filingCount = (window: typeof filingWindow, reviews = history) =>
        filingsSinceReview('US', context, reviews, window);
    assertEqual(filingCount(filingWindow).includes('1 filed on the review date'), true,
        'Latest completed snapshot uses the Eastern filing day across UTC midnight');
    const earlier = { ...discovery.filings[0], accessionNumber: '0000789019-26-000003', form: '6-K' as const, filingDate: '2026-07-18' };
    const covered = { ...filingWindow, filings: [earlier] };
    assertEqual(filingCount(covered).startsWith('0 new filings'), true, 'A foreign report establishes coverage without entering the count');
    assertEqual(filingCount({ ...covered, hasInvalidRows: true }).includes('Partial coverage'), true,
        'Rejected rows prevent a verified zero even with an older filing');
    assertEqual(filingCount({ ...covered, filings: [] }).includes('Partial coverage'), true, 'An empty result has no historical boundary');
    assertEqual(filingCount(filingWindow, []).includes('No completed saved review'), true, 'Bookmark dates cannot stand in for review snapshots');
    assertEqual(filingCount(covered, [{ reviewedAt: '2027-01-01T00:00:00Z' }]).includes('unavailable'), true,
        'A future review cannot establish zero new filings');
    assertEqual(filingsSinceReview('US', { ...context, access: 'checking' }, [], covered), 'Checking saved review history…',
        'A pending owner lookup does not claim the listing has no completed review');
    assertEqual(requestedUrls.every((url) => url.startsWith('https://www.sec.gov/') || url.startsWith('https://data.sec.gov/')), true, 'SEC discovery fetches only fixed official origins');
    assertEqual(requestedUrls.length, 2, 'SEC discovery performs no arbitrary source fetch');
    const failingFetcher = (async () => new Response('', { status: 503 })) as typeof fetch;
    let degraded = false;
    try {
        await fetchSecFilingDiscovery('MSFT', failingFetcher);
    } catch {
        degraded = true;
    }
    assertEqual(degraded, true, 'SEC upstream errors degrade instead of returning fabricated metadata');
    if (previousAgent === undefined) delete process.env.SEC_USER_AGENT;
    else process.env.SEC_USER_AGENT = previousAgent;

    const queued = enqueueResearchWorkflowTask([], {
        symbol: 'MSFT',
        templateId: 'post-event',
        source: 'document-diff',
        dedupeKey: `document:MSFT:${citation.id}:${citation.contentDigest}`,
        dueAt: '2026-07-22',
    }, '11111111-1111-4111-8111-111111111111', '2026-07-22T08:00:00.000Z');
    const duplicate = enqueueResearchWorkflowTask(queued.tasks, {
        symbol: 'MSFT',
        templateId: 'post-event',
        source: 'document-diff',
        dedupeKey: `document:MSFT:${citation.id}:${citation.contentDigest}`,
        dueAt: '2026-07-23',
    }, '22222222-2222-4222-8222-222222222222', '2026-07-22T09:00:00.000Z');
    assertEqual(duplicate.created, false, 'document evidence Queue tasks deduplicate by stable citation digest');
};

const runOutcomeAnalyticsTests = () => {
    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const completedChecklist = Object.fromEntries(
        Object.keys(base.checklist).map((key) => [key, true]),
    ) as unknown as typeof base.checklist;
    const first = appendResearchReview({
        ...base,
        checklist: completedChecklist,
        decisionJournal: {
            ...base.decisionJournal,
            decision: 'Ready',
            confidence: 'high',
            observedPrice: 100,
            observedCurrency: 'USD',
            nextReviewAt: '2026-02-10',
        },
    }, '2026-01-01T12:00:00.000Z');
    const original = first.reviewHistory[0]!;
    const priorId = original.id;
    const second = appendResearchReview({
        ...first,
        decisionJournal: {
            ...first.decisionJournal,
            decision: 'Watch',
            confidence: 'medium',
            observedPrice: 110,
            observedCurrency: 'usd',
            priorReviewId: priorId,
            priorOutcome: 'correct',
            outcomeNote: 'The thesis held through the review period.',
        },
    }, '2026-02-05T12:00:00.000Z');
    const analytics = buildResearchOutcomeAnalytics([second]);
    assertEqual(analytics.recordedDecisions, 2, 'a linked assessment can also author a new decision');
    assertEqual(analytics.reviewedDecisions, 1, 'outcome analytics counts decisions linked to later reviews');
    assertEqual(analytics.pendingDecisions, 1, 'the new decision authored in the review is pending');
    assertEqual(analytics.assessmentRecords, 1, 'the dual-role review is also an assessment record');
    assertEqual(analytics.assessedDecisions, 1, 'outcome analytics counts decisions with resolved judgments');
    assertEqual(analytics.correct, 1, 'outcome analytics preserves explicit correct outcomes');
    assertEqual(analytics.assessments[0]?.decision, 'Ready', 'outcome analytics groups by the assessed decision');
    assertEqual(analytics.assessments[0]?.confidence, 'high', 'outcome analytics groups by assessed confidence');
    assertEqual(analytics.assessments[0]?.priceChangePercent, 10, 'outcome analytics compares linked prices in the same normalized currency');
    assertEqual(analytics.assessments[0]?.checklistCompletionPercent, 100, 'outcome analytics measures assessed checklist completeness');
    assertEqual(analytics.onTimeAssessments, 1, 'outcome analytics compares assessment time with the recorded schedule');
    assertEqual(analytics.byDecision[0]?.label, 'Ready', 'outcome analytics emits populated decision groups');

    const unresolved = buildResearchOutcomeAnalytics([{
        ...second,
        reviewHistory: second.reviewHistory.map((review, index) => index === 0
            ? { ...review, decisionJournal: { ...review.decisionJournal, priorOutcome: 'unresolved' as const } }
            : review),
    }]);
    assertEqual(unresolved.assessedDecisions, 0, 'outcome analytics excludes unresolved judgments from resolved totals');
    assertEqual(unresolved.unresolvedDecisions, 1, 'outcome analytics reports reviewed decisions without resolved judgments');
    assertEqual(unresolved.reviewedDecisions, 1, 'an unresolved linked judgment still counts the original as reviewed');
    assertEqual(unresolved.assessmentRecords, 1, 'an unresolved judgment remains an assessment record');

    const review = second.reviewHistory[0]!;
    for (const observedCurrency of [undefined, 'MYR']) {
        const incompatible = { ...review, decisionJournal: { ...review.decisionJournal, observedCurrency } };
        const result = buildResearchOutcomeAnalytics([{ ...second, reviewHistory: [incompatible, original] }]);
        assertEqual(result.assessments[0]?.priceChangePercent, null, 'unknown or mismatched currencies withhold the saved-price change');
        assertEqual(result.assessedDecisions, 1, 'missing price comparability does not erase the recorded judgment');
    }
    const early = { ...review, id: 'assessment-a', decisionJournal: { ...review.decisionJournal, decision: 'Not recorded' as const } };
    const late = { ...early, id: 'assessment-z', reviewedAt: '2026-02-15T12:00:00.000Z',
        decisionJournal: { ...early.decisionJournal, priorOutcome: 'mixed' as const } };
    const laterUnresolved = { ...early, id: 'assessment-unresolved', reviewedAt: '2026-03-05T12:00:00.000Z',
        decisionJournal: { ...early.decisionJournal, priorOutcome: 'unresolved' as const } };
    const reassessed = { ...first, reviewHistory: [early, laterUnresolved, original, late] };
    const summary = buildResearchOutcomeAnalytics([reassessed, reassessed]);
    assertEqual(summary.recordedDecisions, 1, 'one original with three reassessments stays one recorded decision');
    assertEqual(summary.reviewedDecisions, 1, 'reassessments do not inflate reviewed decisions');
    assertEqual(summary.pendingDecisions, 0, 'Not recorded snapshots do not become pending decisions');
    assertEqual(summary.assessmentRecords, 3, 'the three assessments count once each for the exact listing');
    assertEqual(summary.unresolvedDecisions, 0, 'a later unresolved reassessment does not erase an earlier resolved judgment');
    assertEqual(summary.assessments.length, 2, 'recent resolved assessment history retains both resolved records');
    assertEqual(savedDecisionTimelines([reassessed]).length, 3, 'timeline retains all three reassessments including the unresolved record');
    assertEqual(summary.correct, 0, 'the first resolved judgment is not in the decision-level total');
    assertEqual(summary.mixed, 1, 'the latest resolved judgment represents the original');
    assertEqual(summary.byDecision[0]?.assessed, 1, 'breakdowns count one assessed decision per original');
    assertEqual(summary.scheduledAssessments, 1, 'only one schedule contributes per original');
    assertEqual(summary.onTimeAssessments, 0, 'schedule uses the latest resolved review even when an earlier review was on time');

    const checklistGroup = summary.byChecklist.find(group => group.label === 'Complete')!;
    assertEqual(checklistGroup.total, 1, 'three reassessments represent a single original checklist');
    assertEqual(checklistGroup.correctPercent, null, 'suppress small-sample percentages');
    const legacyEvidence = parseResearchRecord({ ...second, reviewHistory: [
        { ...original, checklist: { understandBusiness: true }, documentEvidence: undefined },
        { ...review, checklist: undefined, documentEvidence: { broken: true } },
    ] });
    const unknown = buildResearchOutcomeAnalytics([parseResearchRecord(legacyEvidence)]);
    assertEqual(unknown.byChecklist.find(group => group.label === 'Unknown')?.total, 2, 'absent and incomplete legacy checklists remain unknown after a second parse');
    assertEqual(unknown.bySecCitation.find(group => group.label === 'Unknown')?.total, 2, 'absent and malformed citation evidence stay unknown after a second parse');
    const cite = { id: 'source', market: 'US' as const, symbol: 'MSFT', sourceKind: '10-K' as const, publicationDate: '2025-01-01',
        reportingPeriod: '2024-12-31', title: 'Frozen filing', sourceUrl: 'https://www.sec.gov/Archives/edgar/data/1/test.htm',
        providerLabel: 'SEC EDGAR', location: 'Item 1', excerpt: 'Original', capturedAt: '2025-02-01T10:00:00Z', captureMethod: 'sec-official' as const };
    const documents = { ...original.documentEvidence, citations: [{ ...cite, contentDigest: researchDocumentContentDigest(cite) }] };
    const resolvedRecords = Array.from({ length: 5 }, (_, index) => {
        const id = 'original-' + index;
        return { ...first, checklist: base.checklist, documentEvidence: base.documentEvidence,
            reviewHistory: [{ ...original, id, documentEvidence: documents },
                { ...late, id: 'review-' + index, checklist: base.checklist, decisionJournal: {
                    ...late.decisionJournal, priorReviewId: id, priorOutcome: index === 0 ? 'mixed' as const : 'correct' as const } }] };
    });
    const sampled = buildResearchOutcomeAnalytics(resolvedRecords);
    assertEqual(sampled.byChecklist[0]?.correctPercent, 80, 'use frozen original checklists across five usable decisions');
    assertEqual(sampled.bySecCitation[0]?.correctPercent, 80, 'removing a citation after save leaves its original classification unchanged');
    assertEqual(buildResearchOutcomeAnalytics(resolvedRecords.slice(1)).bySecCitation[0]?.correctPercent, null, 'four usable judgments withhold percentages');
    assertEqual(unresolved.byChecklist[0]?.pending, 1, 'count pending originals separately');
    assertEqual(unresolved.byChecklist[0]?.unresolved, 1, 'linked unresolved outcomes remain visible');
    const tied = { ...late, reviewedAt: '2026-02-05T20:00:00+08:00' };
    const tiedHistory = [tied, original, early];
    for (const history of [tiedHistory, [...tiedHistory].reverse()]) {
        const tie = buildResearchOutcomeAnalytics([{ ...first, reviewHistory: history }]);
        assertEqual(tie.mixed, 1, 'equal assessment timestamps use descending assessment ID regardless of input order');
        assertEqual(tie.assessments[0]?.assessmentReviewId, tied.id, 'resolved assessment history uses the same chronological tie break');
    }

    const myOriginal = { ...original, checklist: base.checklist };
    const acrossMarkets = buildResearchOutcomeAnalytics([reassessed, { ...first, market: 'MY', reviewHistory: [myOriginal, early] }]);
    assertEqual(acrossMarkets.recordedDecisions, 2, 'the same symbol and original ID across markets are two decisions');
    assertEqual(acrossMarkets.reviewedDecisions, 2, 'each listing can review its own original with the same review ID');
    assertEqual(acrossMarkets.byMarket.find(group => group.label === 'US')?.mixed, 1, 'US retains its own latest resolved judgment');
    assertEqual(acrossMarkets.byMarket.find(group => group.label === 'MY')?.correct, 1, 'MY retains its own latest resolved judgment');
    assertEqual(acrossMarkets.averageChecklistCompletionPercent, 50, 'checklist averaging weights each resolved original once');

    const choices = savedDecisionTimelines([
        { ...second, whyInterested: 'Edited after review' },
        { ...second, market: 'MY', reviewHistory: [review] },
    ]);
    assertEqual(choices.length, 4, 'each listing keeps its linked review and its pending decision');
    const selected = choices.find(item => item.market === 'US' && item.review !== null)!;
    assertEqual(selected.original, original, 'original comes from the linked immutable snapshot');
    assertEqual(selected.review, review, 'later reasoning stays in its own review');
    assertEqual(choices.find(item => item.market === 'MY' && item.review !== null)?.status, 'missing-original', 'missing original cannot be borrowed from the other listing');

    const older = { ...early, id: 'assessment-before-original', reviewedAt: '2025-12-31T12:00:00.000Z' };
    const legacy = { ...early, id: 'legacy-review', reviewedAt: '2026-01-18T12:00:00.000Z',
        decisionJournal: { ...base.decisionJournal, decision: 'Not recorded' as const } };
    const wrongTarget = { ...early, id: 'assessment-of-legacy', decisionJournal: { ...early.decisionJournal, priorReviewId: legacy.id } };
    const broken = { ...first, reviewHistory: [wrongTarget, legacy, older, original] };
    const brokenChoices = savedDecisionTimelines([broken]);
    assertEqual(brokenChoices.filter(item => item.status === 'invalid-link').length, 2, 'links to a future or unrecorded original remain visible as invalid');
    assertEqual(brokenChoices.find(item => item.status === 'pending')?.original?.id, original.id, 'an invalid link does not mark a recorded original reviewed');
    const brokenSummary = buildResearchOutcomeAnalytics([broken, { ...first, market: 'MY', reviewHistory: [early] }]);
    assertEqual(brokenSummary.recordedDecisions, 1, 'an unrecorded or missing original does not become an authored decision');
    assertEqual(brokenSummary.reviewedDecisions, 0, 'broken assessment links do not count as reviewed');
    assertEqual(brokenSummary.pendingDecisions, 1, 'the original with no eligible review stays pending');
    assertEqual(brokenSummary.assessmentRecords, 3, 'invalid and missing links still count as assessment records');
    assertEqual(brokenSummary.unlinkedAssessmentRecords, 3, 'all broken assessment links are tracked separately');

    const imported = parseResearchRecord({ ...first, decisionJournal: {}, reviewHistory: [
        { ...original, id: 'no-journal', decisionJournal: undefined },
        { ...early, id: 'outcome-without-id', decisionJournal: { priorOutcome: 'incorrect' } },
        { ...late, id: 'note-without-id', decisionJournal: { outcomeNote: 'Judgment recorded without its original.' } },
        { ...laterUnresolved, id: 'blank-note', decisionJournal: { outcomeNote: '   ' } },
        { ...original, id: 'action-only', decisionJournal: { decision: 'Watch' } },
    ] });
    assertEqual(imported.decisionJournal.decision, 'Watch', 'the top-level draft keeps its decision default');
    assertEqual(imported.decisionJournal.confidence, 'medium', 'the top-level draft keeps its confidence default');
    assertEqual(imported.reviewHistory[0]?.decisionJournal.decision, 'Not recorded', 'an absent historical journal does not create a decision');
    assertEqual(imported.reviewHistory[1]?.decisionJournal.decision, 'Not recorded', 'an absent action in a partial historical journal does not create a decision');
    assertEqual(imported.reviewHistory[4]?.decisionJournal.decision, 'Watch', 'a historically authored action survives a partial import');
    assertEqual(imported.reviewHistory[4]?.decisionJournal.confidence, 'unrecorded', 'an omitted historical confidence stays unknown');
    const importedSummary = buildResearchOutcomeAnalytics([imported]);
    assertEqual(importedSummary.recordedDecisions, 1, 'only the explicitly recorded historical action is authored');
    assertEqual(importedSummary.pendingDecisions, 1, 'the authored import without a linked assessment stays pending');
    assertEqual(importedSummary.assessmentRecords, 2, 'an explicit prior judgment or nonblank outcome note remains an assessment without an ID');
    assertEqual(importedSummary.unlinkedAssessmentRecords, 2, 'assessments without an original ID count as unlinked');
    assertEqual(JSON.stringify(parseResearchRecord(JSON.parse(JSON.stringify(imported))).reviewHistory), JSON.stringify(imported.reviewHistory),
        'normalizing retained history preserves explicit outcomes and unknown historical decision fields on round-trip');
    const linkedImport = { ...imported, reviewHistory: [...imported.reviewHistory,
        { ...early, decisionJournal: { ...early.decisionJournal, priorReviewId: 'action-only' } }] };
    const importedConfidence = buildResearchOutcomeAnalytics([linkedImport]).byConfidence;
    assertEqual(importedConfidence.find(group => group.label === 'unrecorded')?.assessed, 1,
        'a resolved decision with omitted confidence contributes to the unrecorded confidence group');

    const start = '2026-01-02T00:15:00+08:00'; // Jan 1 UTC
    const end = '2026-02-05T12:00:00Z';
    const stock = [{ time: '2026-02-05', close: 90 }, { time: '2026-01-01', close: 100 }, { time: '2026-02-06', close: 150 }];
    const index = [{ time: '2026-01-01', close: 200 }, { time: '2026-02-05', close: 200 }];
    const returns = decisionPeriodReturns(start, end, stock, index);
    assertEqual(returns.stock.change, -10, 'price return uses exact UTC dates and excludes subsequent closes');
    assertEqual(returns.benchmark.change, 0, 'flat benchmark is a measured zero');
    assertEqual(decisionPeriodReturns(start, end, stock.slice(1), index).stock.missing[0], '2026-02-05', 'a later close cannot fill a missing review-date close');
    assertEqual(decisionPeriodReturns(start, end, stock, index.slice(1)).benchmark.change, null, 'both benchmarks and stocks need both dates');
    assertEqual(decisionPeriodReturns(start, end, stock, [index[0]!, { ...index[1]!, close: 0 }]).benchmark.change, null, 'invalid close withholds the comparison');
    assertEqual(decisionPeriodReturns(start, start, stock, index).stock.change, null, 'one daily close cannot measure two intraday decisions');

    const bar = (time: string, close: number) => ({ time, close });
    // NYSE observed Independence Day on Friday July 3, 2026. July 4–5 were the weekend.
    const prices = [bar('2026-07-01', 100), bar('2026-07-02', 105), bar('2026-07-06', 210), bar('2026-07-07', 110)];
    const comparison = [bar('2026-07-01', 50), bar('2026-07-02', 51), bar('2026-07-07', 91)];
    const available = (from: string, to: string, shares = prices, benchmark = comparison, market: 'US' | 'MY' = 'US') =>
        decisionPeriodReturns(from, to, shares, benchmark, { market, convention: 'prior-session' });
    const thursday = '2026-07-02T18:00:00Z';
    const monday = '2026-07-06T18:00:00Z';
    const holiday = available(thursday, '2026-07-03T18:00:00Z');
    assertEqual(holiday.end.date, '2026-07-02', 'exchange holiday uses an evidenced prior common close');
    assertEqual(available(thursday, '2026-07-05T18:00:00Z').end.shift, 3, 'Sunday shift counts calendar days');
    assertEqual(available(thursday, monday).end.shift, 4, 'Monday intraday still admits Thursday at the maximum gap');
    assertEqual(available(thursday, monday).stock.change, 5, 'both dates use the same common stock closes');
    assertEqual(available(thursday, monday).benchmark.change, 2, 'benchmark return uses the identical dates');
    assertEqual(available(thursday, '2026-07-07T18:00:00Z').stock.change, null, 'stock-only Monday cannot fill the gap');
    assertEqual(available(thursday, '2026-07-03T03:59:59Z').end.date, '2026-07-01', 'US before local midnight excludes Thursday');
    assertEqual(available(thursday, '2026-07-03T04:00:00Z').end.date, '2026-07-02', 'US midnight uses daylight saving time');
    assertEqual(available('2026-07-02T15:59:59Z', '2026-07-02T16:00:00Z', prices, comparison, 'MY').stock.change, 5, 'MY midnight splits two intraday entries across local dates');
    assertEqual(available(thursday, monday, prices, comparison.slice(0, 2)).stock.change, null, 'a final benchmark candle lacks completion evidence');
    assertEqual(available('2026-07-02T18:00:00', monday).stock.change, null, 'a timestamp without an offset cannot establish the local cutoff');
    assertEqual(available(thursday, monday, prices, [...comparison, bar('2026-07-02', 53)]).stock.change, null, 'ambiguous common close withholds both returns');
    assertEqual(available(thursday, monday, prices, comparison.map(p => p.time === '2026-07-02' ? bar(p.time, 0) : p)).stock.change, null, 'invalid common close cannot silently fall back');
    assertEqual(available('2026-07-04T18:00:00Z', monday).benchmark.change, null, 'timestamps resolving to the same session have no return');
    assertEqual(decisionPeriodReturns(thursday, monday, prices, comparison).stock.change, null, 'exact mode withholds both returns for an incomplete pair');
    assertEqual(decisionPeriodReturns(thursday, '2026-07-05T18:00:00Z', prices, comparison).stock.change, null, 'weekend comparison stays unavailable by default');
};

const runSinceLastVisitTests = () => {
    const baselineRecord = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const baseline = buildResearchVisitSnapshot([baselineRecord], '2026-07-01T00:00:00.000Z', [{
        market: 'US', tier: 'neutral', score: 50, snapshotAt: '2026-07-01T00:00:00.000Z',
    }]);
    const changedRecord = {
        ...baselineRecord,
        revision: baselineRecord.revision + 1,
        updatedAt: '2026-07-20T00:00:00.000Z',
        decisionJournal: { ...baselineRecord.decisionJournal, nextReviewAt: '2026-07-15' },
        acceptedEvidence: [{
            id: 'finding-1',
            title: 'Revenue evidence',
            summary: 'Revenue advanced.',
            target: 'bullCase' as const,
            tone: 'positive' as const,
            mode: 'evidence' as const,
            acceptedAt: '2026-07-20T00:00:00.000Z',
            sources: [{ id: 'revenue', label: 'Revenue', value: '10%', source: 'SEC EDGAR', sourceUrl: 'https://www.sec.gov/', reportingPeriod: '2026-Q2' }],
        }],
    };
    const changes = buildSinceLastVisitChanges([
        changedRecord,
        createResearchRecord({ symbol: 'NVDA', market: 'US', companyName: 'NVIDIA' }),
    ], baseline, '2026-07-26T00:00:00.000Z');
    assertEqual(changes.newSymbols.join(','), 'NVDA', 'since-last-visit briefing identifies newly tracked records');
    assertEqual(changes.revisedSymbols.join(','), 'MSFT', 'since-last-visit briefing identifies revised records');
    assertEqual(changes.evidenceChangedSymbols.join(','), 'MSFT', 'since-last-visit briefing detects accepted-evidence changes');
    assertEqual(changes.overdueReviewSymbols.join(','), 'MSFT', 'since-last-visit briefing identifies overdue scheduled reviews');
    assertEqual(parseResearchVisitSnapshot(JSON.parse(JSON.stringify(baseline)))?.records[0]?.symbol, 'MSFT', 'since-last-visit snapshot survives local persistence');
    assertEqual(parseResearchVisitSnapshot(JSON.parse(JSON.stringify(baseline)))?.markets[0]?.tier, 'neutral', 'since-last-visit snapshot preserves the prior market posture');
    assertEqual(parseResearchVisitSnapshot({ ...baseline, version: 2 }), null, 'since-last-visit snapshot rejects unknown versions');
    const briefing = buildSinceLastVisitBriefing({
        changes,
        previous: baseline,
        currentMarkets: [{ market: 'US', tier: 'buy', score: 68, snapshotAt: '2026-07-26T00:00:00.000Z' }],
        events: [
            { symbol: 'MSFT', type: 'stale', date: '2026-07-15' },
            { symbol: 'NVDA', type: 'earnings', date: '2026-07-28' },
        ],
        alerts: [{ symbol: 'MSFT', severity: 'risk' }],
        policyViolations: [{ symbol: 'NVDA', count: 2 }],
        sourceIssues: [{ name: 'SEC EDGAR', affectedFeatures: ['Research fundamentals'] }],
        queueTasks: [
            { id: '10000000-0000-4000-8000-000000000099', symbol: 'MSFT', dueAt: '2026-07-25', isDue: true },
            { id: '10000000-0000-4000-8000-000000000098', symbol: 'NVDA', dueAt: '2026-08-15', isDue: false },
        ],
        attentionCount: 4,
        unreadCount: 2,
    });
    assertEqual(briefing.marketChanges[0]?.direction, 'improved', 'since-last-visit briefing identifies a stronger market posture');
    assertEqual(briefing.topActions.length, 3, 'since-last-visit briefing limits the action list to three priorities');
    assertEqual(briefing.topActions[0]?.kind, 'source', 'Today prioritizes degraded sources affecting active workflow evidence');
    assertEqual(briefing.topActions[1]?.kind, 'risk-alert', 'Today prioritizes active risk conditions next');
    assertEqual(briefing.sourceIssues[0]?.name, 'SEC EDGAR', 'since-last-visit briefing keeps degraded source impact visible');
    assertEqual(briefing.queueTasks.length, 2, 'Today summarizes every incomplete Queue task without changing priority eligibility');
    assertEqual(
        JSON.stringify(buildSinceLastVisitBriefing({
            changes,
            previous: baseline,
            currentMarkets: [{ market: 'US', tier: 'buy', score: 68, snapshotAt: '2026-07-26T00:00:00.000Z' }],
            events: briefing.upcomingEvents,
            alerts: briefing.alerts,
            policyViolations: briefing.policyViolations,
            sourceIssues: briefing.sourceIssues,
            queueTasks: briefing.queueTasks,
            attentionCount: briefing.attentionCount,
            unreadCount: briefing.unreadCount,
        }).topActions),
        JSON.stringify(briefing.topActions),
        'Today produces the same priorities for the same validated inputs',
    );
    const summaries = buildTodayOwnerSummaries({
        briefing,
        changes,
        availability: {
            overdueReviews: 'ready',
            calendar: 'partial',
            alerts: 'ready',
            queue: 'ready',
            sources: 'ready',
        },
        today: '2026-07-26',
    });
    assertEqual(summaries.map((summary) => summary.workspace).join(','), 'calendar,calendar,alerts,queue,health', 'Today summaries link to their exact owning workspaces');
    assertEqual(summaries.find((summary) => summary.id === 'upcoming')?.count, 1, 'Today near-term summary excludes past Calendar items');
    assertEqual(summaries.find((summary) => summary.id === 'queue')?.count, 2, 'Today Queue summary includes incomplete future work without ranking it as due');

    const continuationAt = '2026-07-26T08:00:00.000Z';
    const researchContinuation = createTodayResearchContinuation({
        workspace: 'research',
        symbol: 'MSFT',
        tab: 'valuation',
        review: true,
        updatedAt: continuationAt,
    });
    assertEqual(researchContinuation?.destination.kind, 'research', 'Today continuation accepts a bounded Research destination');
    assertEqual(
        researchContinuation ? buildTodayContinuationHref(researchContinuation) : '',
        '/research?workspace=research&returnTo=today&ticker=MSFT&tab=valuation&review=edit',
        'Today continuation restores exact Research state and return context',
    );
    const marketContinuation = createTodayMarketContinuation(continuationAt);
    assertEqual(marketContinuation ? buildTodayContinuationHref(marketContinuation) : '', '/?returnTo=today', 'Today continuation restores Market with return context');
    assertEqual(createTodayResearchContinuation({
        workspace: 'usage',
        symbol: null,
        tab: 'overview',
        review: false,
        updatedAt: continuationAt,
    }), null, 'Today continuation rejects non-workflow workspaces');
    assertEqual(parseTodayContinuation({
        version: 1,
        updatedAt: continuationAt,
        destination: {
            kind: 'research',
            workspace: 'queue',
            symbol: null,
            tab: 'overview',
            review: false,
            privateNote: 'must not persist',
        },
    }, new Date(continuationAt)), null, 'Today continuation rejects unexpected private fields');
    assertEqual(parseTodayContinuation({
        version: 1,
        updatedAt: '2026-01-01T00:00:00.000Z',
        destination: { kind: 'market' },
    }, new Date(continuationAt)), null, 'Today continuation expires stale local destinations');

    const market = parseSinceLastVisitMarket({
        success: true,
        data: {
            composite_score: 68,
            tier: 'buy',
            metadata: { market: 'US' },
        },
    }, 'US', '2026-07-26T08:00:00.000Z');
    assertEqual(market.tier, 'buy', 'since-last-visit market parser preserves a validated tier');
    assertEqual(market.snapshotAt, '2026-07-26T08:00:00.000Z', 'since-last-visit market parser uses the bounded fetch timestamp');
    assertThrows(() => parseSinceLastVisitMarket({
        success: true,
        data: { composite_score: 68, tier: 'buy', metadata: { market: 'MY' } },
    }, 'US', '2026-07-26T08:00:00.000Z'), 'since-last-visit market parser rejects a mismatched market');

    const alertSummaries = parseSinceLastVisitAlerts({
        success: true,
        data: {
            generatedAt: '2026-07-26T08:00:00.000Z',
            monitoredCount: 2,
            alerts: [
                { symbol: 'MSFT', severity: 'risk', title: 'Risk', detail: 'Below invalidation.' },
                { symbol: 'NVDA', severity: 'watch', title: 'Watch', detail: 'Near target.' },
            ],
            warnings: [],
        },
    });
    assertEqual(alertSummaries.map((item) => `${item.symbol}:${item.severity}`).join(','), 'MSFT:risk,NVDA:watch', 'since-last-visit alert parser emits bounded alert summaries');
    assertThrows(() => parseSinceLastVisitAlerts({ success: true, data: { alerts: [{ symbol: '../bad', severity: 'risk' }] } }), 'since-last-visit alert parser rejects unsafe symbols');

    const sourceIssues = parseSinceLastVisitSourceIssues({
        success: true,
        data: {
            generatedAt: '2026-07-26T08:00:00.000Z',
            entries: [
                { id: 'sec', name: 'SEC EDGAR', category: 'research', status: 'degraded', checkedAt: null, lastSuccessfulAt: null, latencyMs: null, cadence: 'daily', coverage: 'US', affectedFeatures: ['Research fundamentals'], detail: 'Unavailable.' },
                { id: 'yahoo', name: 'Yahoo', category: 'market', status: 'healthy', checkedAt: null, lastSuccessfulAt: null, latencyMs: null, cadence: 'live', coverage: 'US', affectedFeatures: ['Quotes'], detail: 'Healthy.' },
            ],
        },
    });
    assertEqual(sourceIssues.length, 1, 'since-last-visit source parser includes degraded sources only');
    assertEqual(sourceIssues[0]?.affectedFeatures[0], 'Research fundamentals', 'since-last-visit source parser preserves affected features');
};

const portfolioChartPoint = (time: string, close: number) => ({
    time, open: close, high: close, low: close, close, volume: 1_000_000,
    ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null,
    rsi14: null, macd: null, macdSignal: null, macdHistogram: null, atr14: null,
    atrPercent14: null, anchoredVwap: null, adx14: null, plusDi14: null, minusDi14: null,
    supertrend: null, supertrendDirection: null,
});

const runPortfolioAnalyticsTests = () => {
    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const positionPlan = { plannedAllocationPercent: 20, averageCost: 100, plannedEntryPrice: null, invalidationPrice: 90 };
    const msft = { ...base, positionState: 'owned' as const, positionPlan };
    const maybank = { ...createResearchRecord({ symbol: '1155', market: 'MY', companyName: 'Maybank' }), positionPlan: { ...positionPlan, plannedAllocationPercent: 10, invalidationPrice: null } };
    const summary = buildPortfolioSummary([
        { record: msft, sector: 'Technology', currency: 'USD', quote: { price: 110, currency: 'USD' } },
        { record: maybank, sector: 'Technology', currency: 'MYR', quote: { price: 120, currency: 'MYR' } },
    ]);
    assertEqual(summary.totalAllocationPercent, 30, 'portfolio summary totals planned allocation');
    assertEqual(summary.unallocatedPercent, 70, 'portfolio summary reports unallocated capacity');
    assertEqual(summary.definedRiskPercent, 2, 'portfolio summary excludes incomplete invalidation risk');
    assertEqual(summary.riskCoveredAllocationPercent, 20, 'portfolio summary discloses risk coverage');
    assertEqual(summary.bySector[0]?.allocationPercent, 30, 'portfolio summary aggregates sector exposure');
    assertEqual(summary.largestHolding?.symbol, 'MSFT', 'portfolio summary surfaces single-name concentration');

    const dates = Array.from({ length: 31 }, (_, index) => `2026-01-${String(index + 1).padStart(2, '0')}`);
    const benchmark = dates.map((date, index) => portfolioChartPoint(date, 100 + index));
    const charts = new Map([
        ['MSFT', dates.map((date, index) => portfolioChartPoint(date, 100 + index * 2))],
        ['1155', dates.map((date, index) => portfolioChartPoint(date, 80 + index * 1.5))],
    ]);
    const analytics = buildPortfolioMarketAnalytics(summary.holdings, charts, new Map([['US', benchmark], ['MY', benchmark]]));
    assertEqual(analytics.metrics.map(({ symbol, market }) => `${market}:${symbol}`).join(','), 'US:MSFT,MY:1155', 'portfolio risk rows retain the exact market for research navigation');
    assertEqual(analytics.metrics[0]?.observations, 30, 'portfolio beta uses overlapping return observations');
    assertEqual(analytics.metrics.every((metric) => metric.beta !== null), true, 'portfolio beta is available with sufficient history');
    assertEqual(typeof analytics.correlations[0]?.correlations['1155'], 'number', 'portfolio correlation is calculated with sufficient overlap');
    const scenarios = buildPortfolioScenarios(summary, analytics, -12);
    assertEqual(scenarios.find((scenario) => scenario.label === 'User-defined shock')?.portfolioImpactPercent, -3.6, 'portfolio custom shock weights planned allocation');
    assertEqual(scenarios.find((scenario) => scenario.label === 'Saved invalidation levels')?.coveredAllocationPercent, 20, 'portfolio invalidation scenario reports covered allocation');
};

const runPortfolioHoldingsImportTests = () => {
    const canonical = [
        'account_label,row_type,symbol,market,quantity,average_cost,currency,cash_balance',
        'Main,holding,MSFT,US,10,420.5,USD,',
        'Main,cash,,,,,USD,2500',
        'Trading,holding,1155.KL,MY,100,9.25,MYR,',
    ].join('\n');
    const parsed = parsePortfolioCsv(canonical);
    assertEqual(parsed.holdings.length, 2, 'portfolio CSV parses canonical holding rows');
    assertEqual(parsed.cashBalances[0]?.balance, 2500, 'portfolio CSV parses explicit cash rows');
    assertEqual(parsed.holdings[1]?.symbol, '1155.KL', 'portfolio CSV preserves provider-qualified symbols');

    const aliases = parsePortfolioCsv([
        'account,ticker,market,shares,avg_cost,ccy',
        'Broker,msft,US,2,100,USD',
    ].join('\n'));
    assertEqual(aliases.holdings[0]?.symbol, 'MSFT', 'portfolio CSV accepts only documented unambiguous aliases');
    assertThrows(() => parsePortfolioCsv('account,account_name,symbol,market,quantity,average_cost,currency\nA,A,MSFT,US,1,1,USD'), 'portfolio CSV rejects ambiguous duplicate aliases');
    assertThrows(() => parsePortfolioCsv('account_label,symbol,quantity,average_cost,currency\nA,MSFT,1,1,USD'), 'portfolio CSV requires explicit market');
    assertThrows(() => parsePortfolioCsv('account_label,symbol,market,quantity,average_cost,currency,notes\nA,MSFT,US,1,1,USD,x'), 'portfolio CSV rejects unsupported columns');

    const partial = parsePortfolioCsv([
        'account_label,row_type,symbol,market,quantity,average_cost,currency,cash_balance',
        'Main,holding,MSFT,US,10,420.5,USD,',
        'Main,holding,NVDA,US,not-a-number,100,USD,',
        'Main,holding,../bad,US,1,1,USD,',
        'Main,cash,,,,,EUR,50',
    ].join('\n'));
    assertEqual(partial.holdings.length, 1, 'portfolio CSV retains valid rows in a partial import');
    assertEqual(partial.rejectedRows.length, 3, 'portfolio CSV reports every invalid row');
    assertEqual(partial.rejectedRows[0]?.rowNumber, 3, 'portfolio CSV errors retain exact source row numbers');

    const duplicate = parsePortfolioCsv([
        'account_label,symbol,market,quantity,average_cost,currency',
        'Main,MSFT,US,1,100,USD',
        ' main ,msft,US,2,110,USD',
    ].join('\n'));
    assertEqual(duplicate.holdings.length, 0, 'portfolio CSV excludes every row in a duplicate identity group');
    assertEqual(duplicate.duplicates[0]?.rowNumbers.join(','), '2,3', 'portfolio CSV reports duplicate source rows');
    assertEqual(duplicate.rejectedRows.length, 2, 'portfolio CSV exposes duplicate rows as rejected rows');

    const tooManyRows = [
        'account_label,symbol,market,quantity,average_cost,currency',
        ...Array.from({ length: portfolioImportLimits.maxRows + 1 }, (_, index) => `A${index},S${index},US,1,1,USD`),
    ].join('\n');
    assertThrows(() => parsePortfolioCsv(tooManyRows), 'portfolio CSV enforces the row limit');
    assertThrows(() => parsePortfolioCsv('x'.repeat(portfolioImportLimits.maxFileBytes + 1)), 'portfolio CSV enforces the byte limit');
    assertEqual(escapeSpreadsheetCell('=HYPERLINK("bad")'), '\'=HYPERLINK("bad")', 'portfolio CSV export neutralizes formula cells');
    assertEqual(buildCanonicalPortfolioCsvTemplate().startsWith('account_label,row_type'), true, 'portfolio CSV template exposes the canonical contract');

    const first = createPortfolioImportSnapshot(parsed, 'Manual import', '2026-07-26T10:00:00.000Z');
    const conflictIncoming = createPortfolioImportSnapshot({
        holdings: [
            { accountLabel: 'Main', symbol: 'MSFT', market: 'US', quantity: 12, averageCost: 410, currency: 'USD' },
            { accountLabel: 'Main', symbol: 'NVDA', market: 'US', quantity: 5, averageCost: 150, currency: 'USD' },
        ],
        cashBalances: [{ accountLabel: 'Main', currency: 'USD', balance: 3000 }],
    }, 'Second import', '2026-07-26T11:00:00.000Z');
    const addEffect = previewPortfolioImportEffect(first, conflictIncoming, 'add-only');
    assertEqual(addEffect.skippedHoldings, 1, 'portfolio add-only preview identifies matching holdings');
    assertEqual(addEffect.addedHoldings, 1, 'portfolio add-only preview identifies new holdings');
    assertEqual(addEffect.unchangedExistingHoldings, 1, 'portfolio import preview preserves unrelated holdings');
    const additive = mergePortfolioHoldingsSnapshots(first, conflictIncoming, 'add-only');
    assertEqual(additive.holdings.find((holding) => holding.symbol === 'MSFT')?.quantity, 10, 'portfolio add-only merge does not replace a match');
    assertEqual(additive.holdings.some((holding) => holding.symbol === '1155.KL'), true, 'portfolio add-only merge preserves unrelated holdings');
    assertThrows(() => mergePortfolioHoldingsSnapshots(first, conflictIncoming, 'replace-matching'), 'portfolio replacement requires acknowledgement');
    const replaced = mergePortfolioHoldingsSnapshots(first, conflictIncoming, 'replace-matching', true);
    assertEqual(replaced.holdings.find((holding) => holding.symbol === 'MSFT')?.quantity, 12, 'portfolio acknowledged replacement updates an exact match');
    assertEqual(replaced.holdings.some((holding) => holding.symbol === '1155.KL'), true, 'portfolio replacement never deletes unrelated holdings');
    assertEqual(replaced.cashBalances[0]?.balance, 3000, 'portfolio replacement updates only matching cash identity');

    assertThrows(() => parsePortfolioHoldingsSnapshot({ ...first, version: 2 }), 'portfolio persistence rejects unsupported versions');
    assertThrows(() => parsePortfolioHoldingsSnapshot({ ...first, holdings: [...first.holdings, first.holdings[0]] }), 'portfolio persistence rejects duplicate stored holdings');
    assertEqual(parsePortfolioHoldingsSnapshot(JSON.parse(JSON.stringify(first))).version, 1, 'portfolio persistence validates a round-tripped snapshot');

    const msft = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const wrongMarket = createResearchRecord({ symbol: '1155.KL', market: 'US', companyName: 'Wrong market record' });
    const reconciled = reconcilePortfolioHoldings(first, [msft, wrongMarket], new Map([
        ['US:MSFT', { price: 450, currency: 'USD' }],
        ['MY:1155.KL', { price: 10, currency: 'MYR' }],
    ]));
    const usdHolding = first.holdings.find(holding => holding.symbol === 'MSFT')!;
    const mixedAccounts = {
        ...first,
        holdings: [usdHolding, { ...usdHolding, accountLabel: 'Other', currency: 'MYR' as const }],
    };
    for (const currency of [null, '', '  ', 'EUR', ' usd ', 'MYR']) {
        const rows = reconcilePortfolioHoldings(mixedAccounts, [msft], new Map([
            ['US:MSFT', { price: 0, currency }],
        ]));
        assertEqual(rows[0].marketValue, currency === ' usd ' ? 0 : null, 'USD holding requires its own matching quote currency');
        assertEqual(rows[1].marketValue, currency === 'MYR' ? 0 : null, 'second account uses its declared holding currency');
        const groups = buildPortfolioFactorExposure(rows);
        assertEqual(groups.find(group => group.currency === 'USD')?.missingPriceCount, currency === ' usd ' ? 0 : 1, 'factor coverage checks currency even for records without declared assumptions');
    }
    assertEqual(reconciled.find((row) => row.holding.symbol === 'MSFT')?.marketValue, 4500, 'portfolio reconciliation uses exact matched research price');
    assertEqual(reconciled.find((row) => row.holding.symbol === '1155.KL')?.researchRecord, null, 'portfolio reconciliation never guesses across markets');
    assertEqual(reconciled.find((row) => row.holding.symbol === '1155.KL')?.marketValue, null, 'unmatched portfolio values remain unavailable');
    const actual = buildPortfolioActualSummary(first, reconciled);
    const usd = actual.find((summary) => summary.currency === 'USD');
    const myr = actual.find((summary) => summary.currency === 'MYR');
    assertEqual(usd?.costBasis, 4205, 'portfolio actual summary calculates cost basis independently of planned allocation');
    assertEqual(usd?.cashBalance, 2500, 'portfolio actual summary includes explicit cash separately');
    assertEqual(myr?.missingMarketValues, 1, 'portfolio actual summary reports missing market values');
    assertEqual(
        portfolioActualWeightPercent(reconciled.find((row) => row.holding.symbol === '1155.KL')!, myr!),
        null,
        'portfolio actual weights remain unavailable when market value is missing',
    );
    assertEqual(buildPortfolioSummary([]).totalAllocationPercent, 0, 'imported holdings do not mutate planned allocation analytics');
};

const runPortfolioTransactionImportTests = () => {
    const canonical = [
        'transaction_id,account_label,type,date,market,symbol,quantity,amount,currency',
        'tx-buy,Main,buy,2026-07-01,US,MSFT,10,4205,USD',
        'tx-sell,Main,sell,2026-07-02,US,MSFT,2,900,USD',
        'tx-dividend,Main,dividend,2026-07-03,US,MSFT,,15.5,USD',
        'tx-fee,Main,fee,2026-07-03,US,MSFT,,4.5,USD',
        'tx-tax,Main,tax,2026-07-03,,,,3.25,USD',
        'tx-deposit,Main,deposit,2026-07-04,,,,2500,USD',
        'tx-withdrawal,Main,withdrawal,2026-07-05,,,,100,USD',
    ].join('\n');
    const parsed = parsePortfolioTransactionCsv(canonical, '2026-07-30');
    assertEqual(parsed.transactions.length, 7, 'transaction CSV accepts every canonical transaction type');
    assertEqual(parsed.transactions[0]?.symbol, 'MSFT', 'trade transaction preserves the exact symbol');
    assertEqual(parsed.transactions[2]?.quantity, null, 'non-trade transaction does not manufacture quantity');
    assertEqual(parsed.transactions[4]?.market, null, 'account-level tax remains unassigned to a market');
    assertEqual(parsed.rejectedRows.length, 0, 'canonical transaction CSV has no rejected rows');

    const partial = parsePortfolioTransactionCsv([
        'transaction_id,account_label,type,date,market,symbol,quantity,amount,currency',
        'valid,Main,deposit,2026-07-01,,,,100,USD',
        'missing-quantity,Main,buy,2026-07-01,US,MSFT,,100,USD',
        'unexpected-security,Main,withdrawal,2026-07-01,US,MSFT,,100,USD',
        'formula,=HYPERLINK(\"bad\"),fee,2026-07-01,,,,10,USD',
        '-formula-id,Main,fee,2026-07-01,,,,10,USD',
        'tab-formula,\tMain,fee,2026-07-01,,,,10,USD',
        'future,Main,deposit,2026-08-01,,,,10,USD',
        'negative,Main,fee,2026-07-01,,,,-5,USD',
    ].join('\n'), '2026-07-30');
    assertEqual(partial.transactions.length, 1, 'transaction CSV retains valid rows during partial import');
    assertEqual(partial.rejectedRows.length, 7, 'transaction CSV reports every invalid or unsafe row');
    assertEqual(partial.rejectedRows[0]?.rowNumber, 3, 'transaction errors preserve exact CSV row numbers');

    assertThrows(
        () => parsePortfolioTransactionCsv('account_label,type,date,amount,currency\nMain,deposit,2026-07-01,10,USD', '2026-07-30'),
        'transaction CSV requires a stable transaction identifier',
    );
    assertThrows(
        () => parsePortfolioTransactionCsv('transaction_id,account_label,type,date,market,symbol,quantity,amount,currency,notes\nx,Main,deposit,2026-07-01,,,,10,USD,note', '2026-07-30'),
        'transaction CSV rejects unsupported columns',
    );

    const duplicate = parsePortfolioTransactionCsv([
        'transaction_id,account_label,type,date,market,symbol,quantity,amount,currency',
        'same-id,Main,deposit,2026-07-01,,,,100,USD',
        ' SAME-ID , main ,deposit,2026-07-02,,,,200,USD',
    ].join('\n'), '2026-07-30');
    assertEqual(duplicate.transactions.length, 0, 'transaction CSV excludes every duplicate identity row');
    assertEqual(duplicate.duplicates[0]?.rowNumbers.join(','), '2,3', 'transaction CSV reports duplicate source rows');

    const tooManyRows = [
        'transaction_id,account_label,type,date,market,symbol,quantity,amount,currency',
        ...Array.from(
            { length: portfolioTransactionImportLimits.maxRows + 1 },
            (_, index) => `tx-${index},Main,deposit,2026-07-01,,,,1,USD`,
        ),
    ].join('\n');
    assertThrows(() => parsePortfolioTransactionCsv(tooManyRows, '2026-07-30'), 'transaction CSV enforces the row limit');
    assertThrows(
        () => parsePortfolioTransactionCsv('x'.repeat(portfolioTransactionImportLimits.maxFileBytes + 1), '2026-07-30'),
        'transaction CSV enforces the byte limit',
    );
    assertEqual(
        buildCanonicalPortfolioTransactionCsvTemplate().startsWith('transaction_id,account_label,type,date'),
        true,
        'transaction CSV template exposes the canonical contract',
    );

    const first = createPortfolioTransactionImportSnapshot(parsed, 'Broker export', '2026-07-30T03:00:00.000Z');
    const incoming = createPortfolioTransactionImportSnapshot(
        parsePortfolioTransactionCsv([
            'transaction_id,account_label,type,date,market,symbol,quantity,amount,currency',
            'tx-buy,Main,buy,2026-07-01,US,MSFT,12,5000,USD',
            'tx-new,Main,deposit,2026-07-06,,,,500,USD',
        ].join('\n'), '2026-07-30'),
        'Corrected export',
        '2026-07-30T04:00:00.000Z',
    );
    const addEffect = previewPortfolioTransactionImportEffect(first, incoming, 'add-only');
    assertEqual(addEffect.added, 1, 'transaction add-only preview identifies new transactions');
    assertEqual(addEffect.skipped, 1, 'transaction add-only preview identifies matching IDs');
    assertEqual(addEffect.unchangedExisting, 6, 'transaction preview preserves unrelated existing rows');
    const additive = mergePortfolioTransactionSnapshots(first, incoming, 'add-only');
    assertEqual(additive.transactions.find((item) => item.id === 'tx-buy')?.quantity, 10, 'add-only never replaces a matching transaction');
    assertThrows(
        () => mergePortfolioTransactionSnapshots(first, incoming, 'replace-matching'),
        'transaction replacement requires separate acknowledgement',
    );
    const replaced = mergePortfolioTransactionSnapshots(first, incoming, 'replace-matching', true);
    assertEqual(replaced.transactions.find((item) => item.id === 'tx-buy')?.quantity, 12, 'acknowledged replacement updates only the exact transaction ID');
    assertEqual(replaced.transactions.some((item) => item.id === 'tx-dividend'), true, 'transaction replacement preserves unrelated history');
    assertThrows(
        () => parsePortfolioTransactionSnapshot({ ...first, version: 2 }),
        'transaction persistence rejects unsupported versions',
    );
    assertThrows(
        () => parsePortfolioTransactionSnapshot({ ...first, transactions: [...first.transactions, first.transactions[0]] }),
        'transaction persistence rejects duplicate stored identities',
    );
    assertEqual(
        parsePortfolioTransactionSnapshot(JSON.parse(JSON.stringify(first))).transactions.length,
        7,
        'transaction persistence validates a round-tripped snapshot',
    );
};

const runPortfolioTransactionReconciliationTests = () => {
    const holdings = createPortfolioImportSnapshot({
        holdings: [
            { accountLabel: 'Main', symbol: 'MSFT', market: 'US', quantity: 10, averageCost: 400, currency: 'USD' },
            { accountLabel: 'Main', symbol: '1155.KL', market: 'MY', quantity: 100, averageCost: 9, currency: 'MYR' },
        ],
        cashBalances: [
            { accountLabel: 'Main', currency: 'USD', balance: 1000 },
            { accountLabel: 'Main', currency: 'MYR', balance: 500 },
        ],
    }, 'Holdings snapshot', '2026-07-30T02:00:00.000Z');
    const transactions = createPortfolioTransactionImportSnapshot(
        parsePortfolioTransactionCsv([
            'transaction_id,account_label,type,date,market,symbol,quantity,amount,currency',
            'buy-msft,Main,buy,2026-07-01,US,MSFT,12,4800,USD',
            'sell-msft,Main,sell,2026-07-02,US,MSFT,2,900,USD',
            'div-msft,Main,dividend,2026-07-03,US,MSFT,,15,USD',
            'fee-msft,Main,fee,2026-07-03,US,MSFT,,5,USD',
            'deposit-main,Main,deposit,2026-07-01,,,,5000,USD',
            'withdraw-main,Main,withdrawal,2026-07-04,,,,100,USD',
            'deposit-b,Account B,deposit,2026-07-01,,,,200,MYR',
            'buy-closed,Account C,buy,2026-07-01,US,AAPL,1,100,USD',
            'sell-closed,Account C,sell,2026-07-02,US,AAPL,1,100,USD',
        ].join('\n'), '2026-07-30'),
        'Broker history',
        '2026-07-30T03:00:00.000Z',
    );
    const holdingsBefore = JSON.stringify(holdings);
    const transactionsBefore = JSON.stringify(transactions);
    const reconciliation = buildPortfolioTransactionReconciliation(holdings, transactions);
    const msft = reconciliation.positions.find((row) => row.symbol === 'MSFT');
    assertEqual(msft?.status, 'match', 'transaction reconciliation matches exact derived and snapshot quantities');
    assertEqual(msft?.derivedQuantity, 10, 'transaction reconciliation nets buys and sells');
    const maybank = reconciliation.positions.find((row) => row.symbol === '1155.KL');
    assertEqual(maybank?.status, 'missing-opening-balance', 'holding without transaction history requires an opening quantity');
    assertEqual(maybank?.differenceQuantity, 100, 'missing position history preserves the exact unexplained quantity');
    const closed = reconciliation.positions.find((row) => row.symbol === 'AAPL');
    assertEqual(closed?.status, 'closed', 'fully offset transaction-only history is labelled closed');
    const mainUsd = reconciliation.cashBalances.find((row) => row.accountLabel === 'Main' && row.currency === 'USD');
    assertEqual(mainUsd?.derivedBalance, 1010, 'transaction reconciliation applies explicit cash directions without inferring signs');
    assertEqual(mainUsd?.differenceBalance, -10, 'cash reconciliation reports the exact snapshot minus derived difference');
    const mainMyr = reconciliation.cashBalances.find((row) => row.accountLabel === 'Main' && row.currency === 'MYR');
    assertEqual(mainMyr?.status, 'missing-opening-balance', 'cash snapshot without matching transaction history requires an opening balance');
    const accountBMyr = reconciliation.cashBalances.find((row) => row.accountLabel === 'Account B' && row.currency === 'MYR');
    assertEqual(accountBMyr?.status, 'transactions-only', 'transaction-only cash remains separate from the holdings snapshot');
    assertEqual(accountBMyr?.derivedBalance, 200, 'cash reconciliation never combines accounts');
    assertEqual(reconciliation.dateRange?.first, '2026-07-01', 'reconciliation exposes the first imported transaction date');
    assertEqual(reconciliation.dateRange?.last, '2026-07-04', 'reconciliation exposes the last imported transaction date');
    assertEqual(reconciliation.summary.matchedPositions, 1, 'reconciliation summary counts exact position matches');
    assertEqual(reconciliation.summary.incompletePositions, 1, 'reconciliation summary counts positions requiring earlier history');
    assertEqual(JSON.stringify(holdings), holdingsBefore, 'transaction reconciliation never mutates holdings');
    assertEqual(JSON.stringify(transactions), transactionsBefore, 'transaction reconciliation never mutates transactions');
    const unsafeAmount = createPortfolioTransactionImportSnapshot(
        parsePortfolioTransactionCsv([
            'transaction_id,account_label,type,date,market,symbol,quantity,amount,currency',
            'unsafe,Main,deposit,2026-07-01,,,,100000000000000,USD',
        ].join('\n'), '2026-07-30'),
        'Unsafe precision fixture',
        '2026-07-30T04:00:00.000Z',
    );
    assertThrows(
        () => buildPortfolioTransactionReconciliation(holdings, unsafeAmount),
        'transaction reconciliation fails closed when cash exceeds safe decimal precision',
    );
};

const runCoveredPortfolioAttributionTests = () => {
    const holdings = createPortfolioImportSnapshot({
        holdings: [
            { accountLabel: 'Main', symbol: 'MSFT', market: 'US', quantity: 10, averageCost: 400, currency: 'USD' },
            { accountLabel: 'Main', symbol: 'NVDA', market: 'US', quantity: 5, averageCost: 100, currency: 'USD' },
            { accountLabel: 'Main', symbol: '1155.KL', market: 'MY', quantity: 100, averageCost: 9, currency: 'MYR' },
        ],
        cashBalances: [],
    }, 'Holdings snapshot', '2026-07-30T02:00:00.000Z');
    const transactions = createPortfolioTransactionImportSnapshot(
        parsePortfolioTransactionCsv([
            'transaction_id,account_label,type,date,market,symbol,quantity,amount,currency',
            'buy-msft,Main,buy,2026-07-01,US,MSFT,12,4800,USD',
            'sell-msft,Main,sell,2026-07-02,US,MSFT,2,900,USD',
            'buy-nvda,Main,buy,2026-07-01,US,NVDA,5,500,USD',
            'div-msft,Main,dividend,2026-07-03,US,MSFT,,15,USD',
            'fee-msft,Main,fee,2026-07-03,US,MSFT,,5,USD',
            'tax-msft,Main,tax,2026-07-03,US,MSFT,,3,USD',
        ].join('\n'), '2026-07-30'),
        'Broker history',
        '2026-07-30T03:00:00.000Z',
    );
    const beforeHoldings = JSON.stringify(holdings);
    const beforeTransactions = JSON.stringify(transactions);
    const reconciliation = buildPortfolioTransactionReconciliation(holdings, transactions);
    const attribution = buildCoveredPortfolioAttribution(
        holdings,
        transactions,
        reconciliation,
        new Map([
            ['US:MSFT', { price: 450, currency: 'USD' }],
            ['US:NVDA', { price: null, currency: 'USD' }],
            ['MY:1155.KL', { price: 10, currency: 'MYR' }],
        ]),
    );
    for (const currency of [null, 'MYR']) {
        const result = buildCoveredPortfolioAttribution(holdings, transactions, reconciliation,
            new Map([['US:MSFT', { price: 450, currency }]]));
        const excluded = result.holdings.find(row => row.symbol === 'MSFT')!;
        assertEqual(excluded.unavailableReason, currency ? 'price-currency-mismatch' : 'price-unavailable', 'attribution reports unconfirmed quote currency');
        assertEqual(excluded.unrealizedPriceContribution, null, 'unconfirmed currency excludes unrealized contribution');
    }
    const msft = attribution.holdings.find((row) => row.symbol === 'MSFT');
    assertEqual(msft?.status, 'covered', 'attribution covers only exact reconciled holdings with a current price');
    assertEqual(msft?.costBasis, 4000, 'attribution uses the accepted snapshot average cost');
    assertEqual(msft?.marketValue, 4500, 'attribution uses the exact current price');
    assertEqual(msft?.unrealizedPriceContribution, 500, 'attribution calculates covered unrealized price contribution');
    assertEqual(
        attribution.holdings.find((row) => row.symbol === 'NVDA')?.unavailableReason,
        'price-unavailable',
        'attribution preserves missing current prices as unavailable',
    );
    assertEqual(
        attribution.holdings.find((row) => row.symbol === '1155.KL')?.unavailableReason,
        'incomplete-transaction-history',
        'attribution excludes holdings without reconciled transaction history',
    );
    const usd = attribution.currencies.find((row) => row.currency === 'USD');
    assertEqual(usd?.holdingsCovered, 1, 'attribution reports its exact holdings coverage denominator');
    assertEqual(usd?.holdingsTotal, 2, 'attribution keeps uncovered holdings in the denominator');
    assertEqual(usd?.unrealizedPriceContribution, 500, 'currency summary includes only covered unrealized contribution');
    assertEqual(usd?.dividends, 15, 'attribution reports explicit dividends separately');
    assertEqual(usd?.fees, 5, 'attribution reports explicit fees separately');
    assertEqual(usd?.taxes, 3, 'attribution reports explicit taxes separately');
    assertEqual(usd?.realizedPriceContribution, null, 'realized contribution remains unavailable without proven lots');
    assertEqual(usd?.saleTransactions, 1, 'realized coverage discloses the number of excluded sale rows');
    assertEqual(usd?.fxContribution, null, 'FX contribution remains unavailable without an explicit FX contract');
    assertEqual(JSON.stringify(holdings), beforeHoldings, 'attribution never mutates holdings');
    assertEqual(JSON.stringify(transactions), beforeTransactions, 'attribution never mutates transactions');
};

const runDividendCashFlowTests = async () => {
    const holdings = createPortfolioImportSnapshot({
        holdings: [
            { accountLabel: 'Account A', symbol: 'MSFT', market: 'US', quantity: 10, averageCost: 400, currency: 'USD' },
            { accountLabel: 'Account B', symbol: 'MSFT', market: 'US', quantity: 2, averageCost: 420, currency: 'USD' },
            { accountLabel: 'Account A', symbol: '1155.KL', market: 'MY', quantity: 100, averageCost: 9, currency: 'MYR' },
        ],
        cashBalances: [
            { accountLabel: 'Account A', currency: 'USD', balance: 500 },
            { accountLabel: 'Account A', currency: 'MYR', balance: 700 },
        ],
    }, 'Dividend QA', '2026-07-26T08:00:00.000Z');
    const holdingsBefore = JSON.stringify(holdings);
    const dividend: DividendPlanningEvent = {
        id: '10000000-0000-4000-8000-000000000001',
        revision: 1,
        accountLabel: 'Account A',
        currency: 'USD',
        notes: 'Confirm against the issuer notice.',
        createdAt: '2026-07-26T09:00:00.000Z',
        updatedAt: '2026-07-26T09:00:00.000Z',
        kind: 'dividend',
        symbol: 'MSFT',
        market: 'US',
        status: 'confirmed',
        declarationDate: '2026-07-10',
        recordDate: '2026-08-20',
        exDate: '2026-08-20',
        paymentDate: '2026-09-10',
        amountPerShare: 0.91,
        source: 'user-entered',
        providerEvidence: null,
    };
    const cashFlow: CashFlowPlanningEvent = {
        id: '10000000-0000-4000-8000-000000000002',
        revision: 1,
        accountLabel: 'Account A',
        currency: 'MYR',
        notes: 'Planned contribution only.',
        createdAt: '2026-07-26T09:01:00.000Z',
        updatedAt: '2026-07-26T09:01:00.000Z',
        kind: 'cash-flow',
        category: 'contribution',
        status: 'planned',
        plannedDate: '2026-08-01',
        direction: 'inflow',
        amount: 1000,
        source: 'user-entered',
    };
    const empty = migrateDividendCashFlowSnapshot(null);
    assertEqual(empty.revision, 0, 'dividend persistence migrates missing local state to an empty version-1 snapshot');
    const withDividend = upsertDividendCashFlowEvent(empty, dividend, 0, '2026-07-26T09:00:00.000Z');
    const withBoth = upsertDividendCashFlowEvent(withDividend, cashFlow, 1, '2026-07-26T09:01:00.000Z');
    assertEqual(withBoth.revision, 2, 'dividend persistence advances one optimistic snapshot revision per mutation');
    assertEqual(withBoth.history.length, 2, 'dividend persistence appends immutable revision evidence');
    assertEqual(parseDividendCashFlowSnapshot(JSON.parse(JSON.stringify(withBoth))).events.length, 2, 'dividend persistence validates a JSON storage round trip');
    assertThrows(() => upsertDividendCashFlowEvent(withBoth, { ...dividend, notes: 'stale edit' }, 1), 'dividend persistence rejects stale revision updates');
    assertThrows(() => parseDividendCashFlowSnapshot({ ...withBoth, version: 2 }), 'dividend persistence rejects an unknown contract version');
    assertThrows(() => parseDividendCashFlowSnapshot({ ...withBoth, events: [{ ...dividend, notes: 'x'.repeat(501) }] }), 'dividend validation bounds authored notes');
    assertThrows(() => parseDividendCashFlowSnapshot({ ...withBoth, events: [{ ...cashFlow, amount: Number.NaN }] }), 'cash-flow validation rejects non-finite amounts');
    assertThrows(() => parseDividendCashFlowSnapshot({ ...withBoth, events: [{ ...cashFlow, plannedDate: '2026-02-31' }] }), 'cash-flow validation rejects impossible dates');
    assertEqual(filterDividendCashFlowEvents(withBoth.events, 'Account A', 'USD').length, 1, 'calendar filtering keeps one exact account and currency');
    assertEqual(filterDividendCashFlowEvents(withBoth.events, 'Account A', 'MYR').length, 1, 'calendar filtering never aggregates currencies');
    assertEqual(filterDividendCashFlowEvents(withBoth.events, 'Account B', 'USD').length, 0, 'calendar filtering never aggregates accounts');

    const illustration = calculateIllustrativeGrossDividend(dividend, holdings);
    assertEqual(illustration?.grossAmount, 9.1, 'illustrative gross multiplies declared amount by current exact quantity');
    assertEqual(illustration?.arithmetic, '10 shares × USD 0.91 = USD 9.1', 'illustrative gross exposes exact arithmetic');
    assertEqual(illustration?.snapshotDate, '2026-07-26', 'illustrative gross exposes the actual snapshot date');
    assertEqual(calculateIllustrativeGrossDividend({ ...dividend, accountLabel: 'Missing' }, holdings), null, 'illustrative gross stays unavailable without exact current quantity');
    assertEqual(calculateIllustrativeGrossDividend({ ...dividend, amountPerShare: null }, holdings), null, 'illustrative gross stays unavailable without declared amount');
    assertEqual(dividendEventDate({ ...dividend, declarationDate: null, recordDate: null, exDate: null, paymentDate: null }).basis, 'date unavailable', 'dividend dates remain unavailable instead of being inferred');
    assertEqual(JSON.stringify(holdings), holdingsBefore, 'dividend and cash-flow calculations never mutate actual holdings or cash');

    const updated = upsertDividendCashFlowEvent(withBoth, { ...dividend, notes: 'Edited after review.' }, 2, '2026-07-26T10:00:00.000Z');
    assertEqual(updated.events.find((event) => event.id === dividend.id)?.revision, 2, 'event edits advance the event revision');
    assertEqual(updated.history.at(-1)?.previous?.notes, dividend.notes, 'event edits freeze the prior value in history');
    const removed = removeDividendCashFlowEvent(updated, dividend.id, 3, '2026-07-26T11:00:00.000Z');
    assertEqual(removed.events.some((event) => event.id === dividend.id), false, 'event removal removes only the selected planning record');
    assertEqual(removed.history.at(-1)?.change, 'removed', 'event removal retains a revision-history tombstone');

    const providerPayload = {
        data: {
            dividends: {
                rows: [
                    {
                        exOrEffDate: '08/20/2026',
                        type: 'Cash',
                        amount: '$0.91',
                        declarationDate: '06/10/2026',
                        recordDate: '08/20/2026',
                        paymentDate: '09/10/2026',
                        currency: 'USD',
                    },
                    {
                        exOrEffDate: '02/19/2003',
                        type: 'Cash',
                        amount: '$0.08',
                        declarationDate: 'N/A',
                        recordDate: '02/19/2003',
                        paymentDate: 'N/A',
                        currency: 'USD',
                    },
                ],
            },
        },
    };
    const discovery = parseNasdaqDividendDiscovery(providerPayload, 'msft', '2026-07-26T12:00:00.000Z');
    assertEqual(discovery.events.length, 1, 'provider parser keeps only declared events with supplied usable dates');
    assertEqual(discovery.events[0]?.amountPerShare, 0.91, 'provider parser normalizes a declared amount per share');
    assertEqual(discovery.events[0]?.paymentDate, '2026-09-10', 'provider parser preserves a supplied payment date');
    assertEqual(discovery.events[0]?.status, 'declared', 'provider discovery never upgrades declared metadata to user-confirmed');
    const response = parseNasdaqDividendDiscoveryResponse({ success: true, data: discovery });
    assertEqual(response.sourceUrl, 'https://www.nasdaq.com/market-activity/stocks/msft/dividend-history', 'provider response retains official provenance');
    assertThrows(() => parseNasdaqDividendDiscoveryResponse({ success: true, data: { ...discovery, sourceUrl: 'https://evil.example' } }), 'provider response rejects forged provenance');
    assertEqual(buildDividendDiscoveryPath('MSFT'), '/api/research/dividends/MSFT', 'provider request path contains only the validated ticker');
    assertEqual(buildDividendDiscoveryPath('MSFT').includes('Account'), false, 'provider request path excludes account and quantity data');

    const originalFetch = globalThis.fetch;
    try {
        globalThis.fetch = async () => new Response('{}', { status: 503 });
        await assertRejects(() => fetchNasdaqDividendDiscovery('MSFT'), 'provider fetch reports an upstream error state');
        globalThis.fetch = async () => new Response(JSON.stringify({ data: { dividends: { rows: [] } } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        });
        await assertRejects(() => fetchNasdaqDividendDiscovery('MSFT'), 'provider fetch reports a per-symbol unavailable state');
    } finally {
        globalThis.fetch = originalFetch;
    }

    const digestEvents = upcomingDividendCashFlowDigestEvents(withBoth, new Date('2026-07-26T00:00:00.000Z'), 30);
    assertEqual(digestEvents.length, 1, 'local briefing includes only upcoming dated local events in range');
    assertEqual(digestEvents[0]?.type, 'cash-flow', 'local briefing retains the local planning event type without account data');
    assertEqual(JSON.stringify(digestEvents).includes('Account A'), false, 'local digest projection excludes account labels and authored notes');

    const queued = enqueueResearchWorkflowTask([], {
        symbol: 'MSFT',
        templateId: 'post-event',
        source: 'dividend-cashflow',
        dedupeKey: `dividend:${dividend.id}`,
        dueAt: dividend.paymentDate,
    }, '20000000-0000-4000-8000-000000000001', '2026-07-26T12:00:00.000Z');
    const duplicate = enqueueResearchWorkflowTask(queued.tasks, {
        symbol: 'MSFT',
        templateId: 'post-event',
        source: 'dividend-cashflow',
        dedupeKey: `dividend:${dividend.id}`,
        dueAt: dividend.paymentDate,
    }, '20000000-0000-4000-8000-000000000002', '2026-07-26T12:01:00.000Z');
    assertEqual(duplicate.created, false, 'dividend Queue integration deduplicates one pending event review');
    assertEqual(duplicate.tasks.length, 1, 'dividend Queue integration never creates duplicate pending entries');
    assertEqual(emptyDividendCashFlowSnapshot().events.length, 0, 'empty planning state contains no fabricated forecasts');
};

const runPortfolioSimulationTests = () => {
    const imported = createPortfolioImportSnapshot({
        holdings: [
            { accountLabel: 'Main', symbol: 'MSFT', market: 'US', quantity: 10, averageCost: 100, currency: 'USD' },
            { accountLabel: 'Main', symbol: 'NVDA', market: 'US', quantity: 4, averageCost: 200, currency: 'USD' },
            { accountLabel: 'MY Account', symbol: '1155.KL', market: 'MY', quantity: 100, averageCost: 8, currency: 'MYR' },
        ],
        cashBalances: [
            { accountLabel: 'Main', currency: 'USD', balance: 1_000 },
            { accountLabel: 'MY Account', currency: 'MYR', balance: 500 },
        ],
    }, 'Simulation fixture', '2026-07-26T10:00:00.000Z');
    const msft = {
        ...createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' }),
        lastReviewedAt: '2026-07-20',
        positionPlan: { plannedAllocationPercent: null, averageCost: null, plannedEntryPrice: null, invalidationPrice: 90, currency: 'USD' },
    };
    const nvda = {
        ...createResearchRecord({ symbol: 'NVDA', market: 'US', companyName: 'Nvidia' }),
        lastReviewedAt: '2026-07-20',
        positionPlan: { plannedAllocationPercent: null, averageCost: null, plannedEntryPrice: null, invalidationPrice: null },
    };
    const research = [
        { record: msft, sector: 'Technology', quote: { price: 120, currency: 'USD' } },
        { record: nvda, sector: 'Technology', quote: { price: null, currency: 'USD' } },
    ];
    const cashRows = [
        { listing: 'US:MSFT', amount: '600', price: '120' },
        { listing: 'US:NVDA', amount: '300', price: '75' },
    ];
    const fresh = (deposit: string, rows = cashRows) => planFreshCash(imported, research, defaultInvestmentPolicy, 'Main', 'USD', deposit, rows);
    const accepted = JSON.stringify(imported);
    const deployed = fresh('1000');
    assertEqual(deployed.remainder, 100, 'cash planner keeps unallocated new cash separate from earlier balances');
    assertEqual(deployed.result?.before.buckets.find(b => b.accountLabel === 'Main')?.cashBalance, 1000, 'planner baseline uses the original cash');
    assertEqual(deployed.result?.after.buckets.find(b => b.accountLabel === 'Main')?.cashBalance, 1100, 'deposit added and purchases deducted exactly once');
    assertEqual(deployed.result?.after.buckets.find(b => b.currency === 'MYR')?.cashBalance, 500, 'unrelated account and currency stay separate');
    assertEqual(deployed.result?.after.positions.find(p => p.symbol === 'NVDA')?.quantity, 8, 'explicit assumed price works despite missing quote');
    assertEqual(fresh('899.99').result, null, 'existing cash cannot fund excess allocation');
    assertEqual(fresh('1000', [cashRows[0]!, { ...cashRows[1]!, price: '' }]).result, null, 'absent assumed price blocks the basket');
    assertEqual(fresh('1000', [cashRows[0]!, { ...cashRows[1]!, listing: 'MY:1155.KL' }]).result, null, 'planner rejects cross-currency funding');
    assertEqual(fresh('1500', [cashRows[0]!, cashRows[0]!]).result, null, 'planner requires distinct listings');
    assertEqual(fresh('0.30', [{ ...cashRows[0]!, amount: '0.10', price: '3' }, { ...cashRows[1]!, amount: '0.20', price: '3' }]).remainder, 0, 'fractional purchases use exact currency cents');
    assertEqual(fresh('1000', [{ ...cashRows[0]!, amount: '0.001' }, cashRows[1]!]).result, null, 'sub-cent allocations are rejected');
    assertEqual(JSON.stringify(imported), accepted, 'planner leaves the accepted holdings and cash untouched');
    assertEqual(guardrailComparison(research[0], 'USD', 50), 'No saved target entry.', 'missing entry is disclosed');
    const guarded = { ...research[0]!, record: { ...msft, positionPlan: { ...msft.positionPlan, plannedEntryPrice: 100 } } };
    assertEqual(guardrailComparison(guarded, 'USD', 50).includes('50.0% below'), true, 'guardrail uses the saved entry denominator');
    assertEqual(guardrailComparison(guarded, 'MYR', 50).includes('currency differs'), true, 'incompatible guardrail is not compared');
    const buy: PortfolioSimulationLegInput = {
        id: 'buy-msft', accountLabel: 'Main', symbol: 'msft', market: 'US', currency: 'USD',
        side: 'buy', quantity: 5, assumedPrice: 110,
    };
    const partialSell: PortfolioSimulationLegInput = {
        id: 'sell-nvda', accountLabel: 'Main', symbol: 'NVDA', market: 'US', currency: 'USD',
        side: 'sell', quantity: 2, assumedPrice: 210,
    };
    const result = simulatePortfolioScenario(imported, [partialSell, buy], research, defaultInvestmentPolicy, '2026-07-26');
    for (const currency of [null, 'MYR']) {
        const inputs = [{ ...research[0], quote: { price: 120, currency } }];
        const scenario = simulatePortfolioScenario(imported, [buy], inputs, defaultInvestmentPolicy, '2026-07-26');
        assertEqual(scenario.before.positions.find(row => row.symbol === 'MSFT')?.valuationPrice, null, 'what-if baseline requires matching quote currency');
        assertEqual(scenario.after.positions.find(row => row.symbol === 'MSFT')?.valuationPrice, 110, 'explicit what-if assumptions still value the simulated leg');
        const plan = { ...msft, positionPlan: { ...msft.positionPlan, currency } };
        const mismatchedPlan = simulatePortfolioScenario(imported, [buy], [{ ...research[0], record: plan }], defaultInvestmentPolicy, '2026-07-26');
        assertEqual(mismatchedPlan.after.buckets.find(row => row.accountLabel === 'Main')?.riskCoveredPositions, 0, 'a plan without matching currency cannot supply a downside price');
    }
    assertEqual(result.status, 'ready', 'portfolio simulation accepts a valid multi-leg basket');
    assertEqual(result.legs[0]?.id, 'sell-nvda', 'portfolio simulation preserves visible leg ordering');
    assertEqual(result.after.positions.find((row) => row.symbol === 'MSFT')?.quantity, 15, 'portfolio simulation applies a buy quantity');
    assertEqual(result.after.positions.find((row) => row.symbol === 'MSFT')?.averageCost, 103.33, 'portfolio simulation calculates weighted average cost');
    assertEqual(result.after.positions.find((row) => row.symbol === 'NVDA')?.quantity, 2, 'portfolio simulation applies a partial sell');
    assertEqual(result.after.buckets.find((row) => row.accountLabel === 'Main')?.cashBalance, 870, 'portfolio simulation nets same-currency cash deterministically');
    assertEqual(result.before.buckets.find((row) => row.currency === 'MYR')?.cashBalance, 500, 'portfolio simulation isolates currency and account buckets');
    assertEqual(result.after.buckets.find((row) => row.currency === 'MYR')?.cashBalance, 500, 'portfolio simulation leaves unrelated currency cash unchanged');
    assertEqual(result.after.buckets.find((row) => row.accountLabel === 'Main')?.missingMarketValues, 0, 'assumed sell price supplies the touched position value');
    assertEqual(result.before.buckets.find((row) => row.accountLabel === 'Main')?.missingMarketValues, 1, 'portfolio simulation keeps unavailable current values unavailable before the scenario');
    assertEqual(result.before.buckets.find((row) => row.accountLabel === 'Main')?.largestPosition, null, 'portfolio simulation does not claim concentration with incomplete values');
    assertEqual(result.after.buckets.find((row) => row.accountLabel === 'Main')?.largestPosition?.symbol, 'MSFT', 'portfolio simulation calculates single-name concentration');
    assertEqual(result.after.buckets.find((row) => row.accountLabel === 'Main')?.sectors[0]?.label, 'Technology', 'portfolio simulation aggregates exact research sectors');
    assertEqual(result.after.buckets.find((row) => row.accountLabel === 'Main')?.definedDownsideValue, 300, 'portfolio simulation includes valid lower invalidation downside only');
    assertEqual(result.after.buckets.find((row) => row.accountLabel === 'Main')?.riskExcludedPositions, 1, 'portfolio simulation discloses missing downside evidence');
    assertEqual(
        result.after.buckets.find((row) => row.accountLabel === 'Main')?.policyBreaches.some((breach) => breach.kind === 'single-allocation'),
        true,
        'portfolio simulation reuses deterministic policy evaluation for valid actual weights',
    );

    const taggedResearch = research.map((input, index) => ({
        ...input,
        record: {
            ...input.record,
            factorAssumptions: parseResearchFactorAssumptionSet({ version: 1, assumptions: [{
                factor: 'interest-rates',
                direction: index === 0 ? 'benefits-when-rises' : 'harmed-when-rises',
                materiality: 'high', evidenceDate: '2026-07-20',
            }] }),
        },
    }));
    const policy = { ...defaultInvestmentPolicy, maxSingleAllocationPercent: 25 };
    const taggedResult = simulatePortfolioScenario(imported, [partialSell, buy], taggedResearch, policy, '2026-07-26');
    const previews = buildPortfolioSimulationPreviews(taggedResult, taggedResearch, policy);
    const main = previews.find(row => row.currency === 'USD');
    assertEqual(main?.singles[0]?.status, 'Comparison unavailable', 'an above-limit simulated position does not imply a crossing when the baseline lacks prices');
    assertEqual(main?.singles[0]?.limit, 25, 'the preview uses the same custom policy as the simulation');
    assertEqual(main?.sectors[0]?.before, null, 'an incomplete account cannot supply a sector baseline');
    assertEqual(main?.before.factors[0]?.knownValueDenominator, 1200, 'factor exposure excludes cash and unpriced positions');
    assertEqual(main?.after.factors[0]?.knownValueDenominator, 2070, 'factor exposure uses the simulated prices and quantities');
    assertEqual(main?.after.factors[0]?.harmedKnownValue, 420, 'factor directions retain separate priced subtotals');
    assertEqual(previews.find(row => row.currency === 'MYR')?.after.factors.length, 0, 'USD declarations do not leak into a separate unpriced MYR account');

    const reordered = simulatePortfolioScenario(imported, [buy, partialSell], research, defaultInvestmentPolicy, '2026-07-26');
    assertEqual(JSON.stringify(reordered.after), JSON.stringify(result.after), 'portfolio simulation result is independent of distinct leg ordering');

    const fullSell = simulatePortfolioScenario(imported, [{
        ...partialSell, id: 'full-sell', quantity: 4,
    }], research, defaultInvestmentPolicy, '2026-07-26');
    assertEqual(fullSell.after.positions.some((row) => row.symbol === 'NVDA'), false, 'portfolio simulation removes a fully sold position');

    const invalid = simulatePortfolioScenario(imported, [
        { ...partialSell, id: 'oversell', quantity: 5 },
        { ...buy, id: 'duplicate-a' },
        { ...buy, id: 'duplicate-b', side: 'sell' },
        { ...buy, id: 'bad-price', symbol: 'AMD', assumedPrice: Number.NaN },
        { ...buy, id: 'wrong-account', accountLabel: 'main', symbol: 'GOOG' },
    ], research, defaultInvestmentPolicy, '2026-07-26');
    assertEqual(invalid.status, 'invalid', 'portfolio simulation rejects an invalid basket');
    assertEqual(invalid.legs.find((leg) => leg.id === 'oversell')?.errors.some((error) => error.includes('exceeds')), true, 'portfolio simulation rejects overselling');
    assertEqual(invalid.legs.find((leg) => leg.id === 'duplicate-a')?.errors.some((error) => error.includes('Duplicate')), true, 'portfolio simulation rejects duplicate or conflicting legs');
    assertEqual(invalid.legs.find((leg) => leg.id === 'bad-price')?.errors.some((error) => error.includes('price')), true, 'portfolio simulation rejects a missing or non-finite assumed price');
    assertEqual(invalid.legs.find((leg) => leg.id === 'wrong-account')?.errors.some((error) => error.includes('account')), true, 'portfolio simulation requires exact account scope');
    assertEqual(JSON.stringify(invalid.after), JSON.stringify(invalid.before), 'portfolio simulation never applies a partially invalid basket');

    const unmatched = simulatePortfolioScenario(imported, [{
        ...buy, id: 'unmatched', symbol: 'GOOG', quantity: 1, assumedPrice: 100,
    }], research, defaultInvestmentPolicy, '2026-07-26');
    assertEqual(unmatched.legs[0]?.researchMatched, false, 'portfolio simulation surfaces unmatched symbols without guessing');
    assertEqual(unmatched.after.buckets.find((row) => row.accountLabel === 'Main')?.unmatchedPositions, 1, 'portfolio simulation discloses unmatched coverage');

    const deficit = simulatePortfolioScenario(imported, [{
        ...buy, id: 'deficit', symbol: 'GOOG', quantity: 20, assumedPrice: 100,
    }], research, defaultInvestmentPolicy, '2026-07-26');
    assertEqual(deficit.after.buckets.find((row) => row.accountLabel === 'Main')?.cashBalance, -1_000, 'portfolio simulation preserves an explicit cash deficit');
    assertEqual(deficit.warnings.some((warning) => warning.includes('cash deficit')), true, 'portfolio simulation warns instead of silently funding or blocking');

    const duplicateSnapshot = JSON.stringify(imported);
    const first = simulatePortfolioScenario(imported, [buy], research, defaultInvestmentPolicy, '2026-07-26');
    const second = simulatePortfolioScenario(imported, [buy], research, defaultInvestmentPolicy, '2026-07-26');
    assertEqual(JSON.stringify(imported), duplicateSnapshot, 'portfolio simulation does not mutate the accepted holdings snapshot');
    assertEqual(JSON.stringify(first), JSON.stringify(second), 'portfolio simulation is idempotent for the same explicit inputs');

    const tooMany = Array.from({ length: portfolioSimulationLimits.maxLegs + 1 }, (_, index) => ({
        ...buy, id: `leg-${index}`, symbol: `S${index}`,
    }));
    assertEqual(simulatePortfolioScenario(imported, tooMany, research, defaultInvestmentPolicy).status, 'invalid', 'portfolio simulation enforces its leg bound');

    const csv = buildPortfolioSimulationExport(first, 'csv');
    const markdown = buildPortfolioSimulationExport(first, 'markdown', '=Authored scenario');
    assertEqual(csv.includes('No orders were sent'), true, 'portfolio simulation export states that no orders were sent');
    assertEqual(markdown.includes("'=Authored scenario"), true, 'portfolio simulation export neutralizes spreadsheet formulas');
    assertEqual(markdown.includes('No orders were sent'), true, 'portfolio simulation Markdown export states that no orders were sent');
};

const runScenarioLibraryTests = () => {
    const base = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const summary = buildPortfolioSummary([
        {
            record: { ...base, positionPlan: { plannedAllocationPercent: 20, averageCost: 100, plannedEntryPrice: null, invalidationPrice: 90 } },
            sector: 'Technology',
            currency: 'USD',
            quote: { price: 110, currency: 'USD' },
        },
        {
            record: { ...base, symbol: 'MAYBANK', market: 'MY', positionPlan: { plannedAllocationPercent: 10, averageCost: 9, plannedEntryPrice: null, invalidationPrice: 8 } },
            sector: 'Financials',
            currency: 'MYR',
            quote: { price: 10, currency: 'MYR' },
        },
    ]);
    const scenario: SavedPortfolioScenario = {
        id: 'sector:tech decline',
        name: 'Tech decline',
        kind: 'sector',
        shockPercent: -25,
        target: 'Technology',
        savedAt: '2026-07-26T00:00:00.000Z',
    };
    const result = applySavedPortfolioScenario(summary, scenario);
    assertEqual(result.portfolioImpactPercent, -5, 'saved scenario weights its shock by affected allocation');
    assertEqual(result.coveredAllocationPercent, 20, 'saved scenario reports targeted allocation coverage');
    assertEqual(applySavedPortfolioScenario(summary, { ...scenario, target: 'Energy' }).portfolioImpactPercent, null, 'saved scenario preserves an unavailable unmatched target');
    assertEqual(parseSavedPortfolioScenarios([{ ...scenario, shockPercent: -150 }])[0]?.shockPercent, -100, 'saved scenario parser clamps unsafe shock input');
    assertEqual(parseSavedPortfolioScenarios([{ ...scenario, target: null }]).length, 0, 'saved scenario parser rejects missing targeted scope');
    const updated = upsertSavedPortfolioScenario([scenario], { ...scenario, shockPercent: -30, savedAt: '2026-07-26T01:00:00.000Z' });
    assertEqual(updated.length, 1, 'saved scenario upsert replaces an existing identity');
    assertEqual(updated[0]?.shockPercent, -30, 'saved scenario upsert preserves the latest definition');
    assertEqual(removeSavedPortfolioScenario(updated, scenario.id).length, 0, 'saved scenario removal deletes only the selected identity');
    const many = Array.from({ length: portfolioScenarioLibraryLimit + 2 }, (_, index) => ({
        ...scenario,
        id: `market:${index}`,
        name: `Scenario ${index}`,
        kind: 'market' as const,
        target: null,
        savedAt: `2026-07-26T${String(index).padStart(2, '0')}:00:00.000Z`,
    }));
    assertEqual(parseSavedPortfolioScenarios(many).length, portfolioScenarioLibraryLimit, 'saved scenario parser enforces the library limit');
};

const runPaperDecisionTests = () => {
    const decision: PaperDecision = {
        id: 'MSFT:2026-07-26T00:00:00.000Z',
        symbol: 'MSFT',
        market: 'US',
        action: 'act',
        decisionPrice: 100,
        note: 'Evidence met the saved policy.',
        recordedAt: '2026-07-26T00:00:00.000Z',
        horizon: '3M',
        researchDecision: 'Ready',
        confidence: 'high',
        benchmark: {
            symbol: 'VOO',
            entryPrice: 500,
            outcomePrice: null,
            observedAt: null,
        },
        outcomePrice: null,
        resolvedAt: null,
        maxDrawdownPercent: null,
        maxFavorableMovePercent: null,
    };
    const added = addPaperDecision([], decision);
    assertEqual(added.length, 1, 'paper decision tracker adds a validated decision');
    assertEqual(decisionReviewDueAt(added[0]!), '2026-10-24T00:00:00.000Z', 'decision review horizon produces a stable due date');
    const migrated = parsePaperDecisions([{
        id: 'MAYBANK:legacy',
        symbol: 'MAYBANK',
        market: 'MY',
        action: 'pass',
        decisionPrice: 10,
        note: '',
        recordedAt: '2026-07-26T00:00:00.000Z',
        outcomePrice: null,
        resolvedAt: null,
    }])[0];
    assertEqual(migrated?.horizon, '3M', 'legacy paper decisions migrate to the default review horizon');
    assertEqual(migrated?.benchmark.symbol, 'KLCI', 'legacy Malaysia decisions migrate to the local benchmark');
    const candidateHistory = [
        portfolioChartPoint('2026-07-27', 100),
        { ...portfolioChartPoint('2026-09-01', 90), low: 80, high: 110 },
        { ...portfolioChartPoint('2026-10-23', 120), low: 115, high: 120 },
        portfolioChartPoint('2026-10-26', 115),
    ];
    const benchmarkHistory = [
        portfolioChartPoint('2026-07-27', 500),
        portfolioChartPoint('2026-10-26', 525),
    ];
    const evaluated = evaluatePaperDecision(added[0]!, candidateHistory, benchmarkHistory);
    assertEqual(evaluated.outcomePrice, 115, 'decision review resolves from the first available session after the horizon');
    assertEqual(evaluated.benchmark.outcomePrice, 525, 'decision review freezes the matching benchmark observation');
    assertEqual(evaluated.maxDrawdownPercent, -20, 'decision review measures maximum path drawdown from the recorded price');
    assertEqual(evaluated.maxFavorableMovePercent, 20, 'decision review measures maximum favorable path move from the recorded price');
    const evaluatedWithBenchmarkBackfill = evaluatePaperDecision(
        { ...added[0]!, benchmark: { ...added[0]!.benchmark, entryPrice: null } },
        candidateHistory,
        benchmarkHistory,
    );
    assertEqual(evaluatedWithBenchmarkBackfill.benchmark.entryPrice, 500, 'decision review backfills a missing benchmark entry from the first session after recording');
    assertEqual(
        evaluatePaperDecision(evaluated, [...candidateHistory, portfolioChartPoint('2026-10-27', 140)], benchmarkHistory).outcomePrice,
        115,
        'decision review never rewrites a frozen outcome',
    );
    const reviewAnalytics = buildDecisionReviewAnalytics(Array.from({ length: 5 }, (_, index) => ({
        ...evaluated,
        id: `MSFT:review-${index}`,
        action: index === 4 ? 'pass' as const : 'act' as const,
    })));
    assertEqual(reviewAnalytics.resolvedCount, 5, 'decision review analytics counts frozen outcomes');
    assertEqual(reviewAnalytics.benchmarkedCount, 5, 'decision review analytics counts comparable benchmark outcomes');
    assertEqual(reviewAnalytics.averageRelativeReturnPercent, 10, 'decision review analytics reports benchmark-relative return');
    assertEqual(reviewAnalytics.byHorizon[0]?.evidenceLevel, 'preliminary', 'decision review cohorts require five observations before showing statistics');
    assertEqual(reviewAnalytics.byAction.find((group) => group.label === 'pass')?.averageDecisionEffectPercent, null, 'small decision cohorts withhold false precision');
    assertEqual(
        buildDecisionReviewAnalytics(Array.from({ length: 20 }, (_, index) => ({ ...evaluated, id: `MSFT:established-${index}` }))).byHorizon[0]?.evidenceLevel,
        'established',
        'decision review cohorts require twenty observations for established evidence',
    );
    const batchResolved = resolveDuePaperDecisions(
        [added[0]!, { ...added[0]!, id: 'NVDA:pending', symbol: 'NVDA' }],
        new Map([
            [decisionReviewHistoryKey('MSFT', 'US'), candidateHistory],
            [decisionReviewHistoryKey('VOO', 'US'), benchmarkHistory],
            [decisionReviewHistoryKey('MSFT', 'MY'), [portfolioChartPoint('2026-10-26', 1)]],
        ]),
    );
    assertEqual(batchResolved[0]?.outcomePrice, 115, 'decision review batch resolves histories that are available');
    assertEqual(batchResolved[1]?.outcomePrice, null, 'decision review batch preserves pending decisions with unavailable history');
    const resolved = resolvePaperDecision(added, decision.id, 112, '2026-08-26T00:00:00.000Z');
    assertEqual(paperDecisionMarketMovePercent(resolved[0]!), 12, 'paper decision tracker calculates the later observed market move');
    assertEqual(resolvePaperDecision(added, decision.id, 0, '2026-08-26T00:00:00.000Z')[0]?.outcomePrice, null, 'paper decision tracker rejects a non-positive outcome through boundary parsing');
    assertEqual(parsePaperDecisions([{ ...decision, decisionPrice: Number.NaN }]).length, 0, 'paper decision tracker rejects malformed prices');
    assertEqual(parsePaperDecisions([{ ...decision, symbol: ' msft ', note: 'x'.repeat(300) }])[0]?.symbol, 'MSFT', 'paper decision tracker normalizes symbols');
    assertEqual(parsePaperDecisions([{ ...decision, symbol: ' msft ', note: 'x'.repeat(300) }])[0]?.note.length, 240, 'paper decision tracker bounds notes');
    assertEqual(removePaperDecision(resolved, decision.id).length, 0, 'paper decision tracker removes only the selected entry');
    const many = Array.from({ length: paperDecisionLimit + 2 }, (_, index) => ({
        ...decision,
        id: `MSFT:${index}`,
        recordedAt: `2026-07-26T${String(index % 24).padStart(2, '0')}:${String(index).padStart(3, '0')}:00.000Z`,
    }));
    assertEqual(parsePaperDecisions(many).length, paperDecisionLimit, 'paper decision tracker enforces its storage bound');
};

const runRelationshipGraphTests = () => {
    const graph = buildResearchRelationshipGraph([
        { symbol: 'MSFT', market: 'US', sector: 'Technology', providers: ['SEC EDGAR', 'Yahoo Finance', 'SEC EDGAR'] },
        { symbol: 'NVDA', market: 'US', sector: 'Technology', providers: ['SEC EDGAR'] },
        { symbol: 'MAYBANK', market: 'MY', sector: 'Financials', providers: ['Bursa Malaysia'] },
        { symbol: 'CIMB', market: 'MY', sector: 'Financials', providers: ['Bursa Malaysia', 'Company IR'] },
    ]);
    assertEqual(graph.nodes.length, 4, 'relationship graph preserves distinct ticker nodes');
    assertEqual(graph.edges.length, 2, 'relationship graph emits only explicit sector or provider links');
    const us = graph.edges.find((edge) => edge.id === 'MSFT:NVDA');
    assertEqual(us?.sharedSector, 'Technology', 'relationship graph reports the shared sector');
    assertEqual(us?.sharedProviders[0], 'SEC EDGAR', 'relationship graph reports a deduplicated shared provider');
    assertEqual(us?.strength, 2, 'relationship graph strength counts explicit relationship reasons');
    const malaysiaLink = relationshipsForSymbol(graph, 'MAYBANK')[0];
    assertEqual(malaysiaLink?.left === 'MAYBANK' ? malaysiaLink.right : malaysiaLink?.left, 'CIMB', 'relationship graph retrieves focused ticker links');
    assertEqual(buildResearchRelationshipGraph([
        { symbol: 'A', market: 'US', sector: 'Unknown', providers: [] },
        { symbol: 'B', market: 'US', sector: 'Unknown', providers: [] },
    ]).edges.length, 0, 'relationship graph does not infer a link from market membership alone');
};

const runSourceHealthTests = () => {
    const base = {
        category: 'research' as const,
        checkedAt: null,
        lastSuccessfulAt: null,
        latencyMs: null,
        cadence: 'On request',
        coverage: 'Test coverage',
        affectedFeatures: ['Research'],
        detail: 'Test evidence',
    };
    const entries: SourceHealthEntry[] = [
        { ...base, id: 'healthy', name: 'Healthy', status: 'healthy' },
        { ...base, id: 'degraded', name: 'Degraded', status: 'degraded' },
        { ...base, id: 'unconfigured', name: 'Unconfigured', status: 'unconfigured' },
        { ...base, id: 'unchecked', name: 'Unchecked', status: 'unchecked' },
    ];
    const summary = summarizeSourceHealth(entries);
    assertEqual(summary.healthy, 1, 'source health summary counts healthy sources');
    assertEqual(summary.degraded, 1, 'source health summary counts degraded sources');
    assertEqual(summary.unconfigured, 1, 'source health summary counts unconfigured sources');
    assertEqual(summary.unchecked, 1, 'source health summary keeps unchecked separate from healthy');
};

const runMarketReplayTests = () => {
    const snapshot = (date: string, score: number, tier: MarketReplaySnapshot['summary']['tier'], agreementPercent: number, componentScore: number): MarketReplaySnapshot => ({
        summary: {
            date,
            score,
            tier,
            origin: 'observed',
            coverageNote: null,
            hasFullEvidence: true,
            updatedAt: `${date}T12:00:00.000Z`,
        },
        confidenceLevel: 'medium',
        agreementPercent,
        majoritySignal: 'buy',
        components: [{
            key: 'trend',
            displayName: 'Trend',
            rawValue: componentScore,
            score: componentScore,
            weight: 0.4,
            signal: 'positive',
            lastUpdated: date,
        }],
        scoreDrivers: [],
        indexTrend: [],
        signalQuality: { freshness: 'current' },
        interpretationContext: { limitation: 'Point-in-time market evidence only.' },
        metadata: { scoring_model_version: 'v2' },
    });
    const current = snapshot('2026-07-25', 72, 'buy', 75, 80);
    const previous = snapshot('2026-07-18', 65, 'neutral', 60, 70);
    const comparison = compareMarketReplaySnapshots(current, previous);
    assertEqual(comparison.scoreDelta, 7, 'market replay compares stored composite scores');
    assertEqual(comparison.agreementDelta, 15, 'market replay compares stored evidence agreement');
    assertEqual(comparison.tierChanged, true, 'market replay reports stored tier changes');
    assertEqual(comparison.changedComponents, 1, 'market replay counts changed persisted components');
    assertEqual(parseMarketReplayIndex({ success: true, data: {
        market: 'US', mode: 'standard', enableSocial: true, summaries: [current.summary],
    } }).summaries.length, 1, 'market replay index boundary accepts the complete contract');
    assertEqual(parseMarketReplaySnapshot({ success: true, data: current }).components.length, 1, 'market replay detail boundary accepts the complete contract');
    assertThrows(() => parseMarketReplaySnapshot({ success: true, data: {
        ...current, components: [{ ...current.components[0], score: '80' }],
    } }), 'market replay detail boundary rejects malformed component values');

    const baseRecord = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    const packetRecord = {
        ...baseRecord,
        revision: 3,
        notes: 'Prefer durable free cash flow.',
        decisionJournal: {
            ...baseRecord.decisionJournal,
            decision: 'Ready' as const,
            confidence: 'high' as const,
            nextReviewAt: '2026-08-25',
            observedPrice: 215,
            observedCurrency: 'USD',
        },
        acceptedEvidence: [{
            id: 'revenue',
            title: 'Revenue evidence',
            summary: 'Revenue grew.',
            target: 'bullCase' as const,
            tone: 'positive' as const,
            mode: 'evidence' as const,
            acceptedAt: '2026-07-25T00:00:00.000Z',
            sources: [{
                id: 'revenue-growth',
                label: 'Revenue growth',
                value: '14%',
                source: 'SEC EDGAR',
                sourceUrl: 'https://www.sec.gov/edgar',
                reportingPeriod: '2025-06-30',
            }],
        }],
    };
    const packet = buildResearchDecisionPacket({
        record: packetRecord,
        generatedAt: '2026-07-25T05:00:00.000Z',
        marketContext: current,
    });
    assertEqual(packet.filename, 'msft-decision-packet-2026-07-25.md', 'decision packet uses a deterministic sanitized filename');
    assertEqual(packet.recordRevision, 3, 'decision packet freezes the saved research revision');
    assertEqual(packet.markdown.includes('- Observed price: 215 USD'), true, 'decision packet includes the saved observation currency');
    assertEqual(packet.marketSnapshotDate, '2026-07-25', 'decision packet records the persisted market snapshot date');
    assertEqual(packet.markdown.includes('- Decision: Ready'), true, 'decision packet includes the saved decision');
    assertEqual(packet.markdown.includes('- Confidence: high'), true, 'decision packet includes saved confidence');
    assertEqual(packet.markdown.includes('- Next review: 2026-08-25'), true, 'decision packet includes the next review date');
    assertEqual(packet.markdown.includes('[SEC EDGAR](https://www.sec.gov/edgar)'), true, 'decision packet preserves accepted evidence provenance');
    assertEqual(packet.markdown.includes('This packet freezes saved research state'), true, 'decision packet states its point-in-time limitation');

    const planUpdated = '2026-07-24T21:00:00.000Z';
    const valuationPlan = {
        ...createResearchValuationPlan('MSFT', new Date(planUpdated)), currentEps: 5, assumptionsStatus: 'authored' as const,
        epsProvenance: { source: '2025 audited report', basis: 'annual' as const, period: 'FY 2025', currency: 'USD', capturedAt: '2026-07-23T21:00:00.000Z' },
    };
    const packetSnapshot = {
        market: 'US' as const, symbol: 'MSFT', fetchedAt: '2026-07-25T04:00:00.000Z', sources: ['Yahoo Finance'],
        quote: { price: 200, currency: 'USD', observedAt: '2026-07-24T20:00:00.000Z', name: null, dailyChangePercent: null },
    };
    const input = {
        record: { ...packetRecord, positionPlan: { ...baseRecord.positionPlan, plannedEntryPrice: 160, averageCost: 180, invalidationPrice: 120, currency: 'USD' } },
        valuationPlan, snapshot: packetSnapshot, generatedAt: '2026-07-25T05:00:00.000Z', marketContext: current,
    };
    const enriched = buildResearchDecisionPacket(input);
    assertEqual(enriched.markdown.includes('| 10% | 115.00 | 125.00 | 135.00 |'), true, 'packet uses the base case sensitivity formula in all three P/E columns');
    assertEqual(enriched.markdown.includes('- EPS source: 2025 audited report\n- EPS reporting basis: annual\n- EPS reporting period: FY 2025\n- EPS currency: USD\n- EPS captured: 2026-07-23T21:00:00.000Z'), true, 'packet freezes all five EPS provenance fields');
    assertEqual(enriched.markdown.includes(`- Valuation plan updated: ${planUpdated}`), true, 'plan date is distinct from EPS capture');
    assertEqual(enriched.markdown.includes('- Quote observed: 2026-07-24T20:00:00.000Z'), true, 'quote observation is distinct from retrieval');
    assertEqual(enriched.markdown.includes('- Planned entry vs. quote (% of quote): -20.00%'), true, 'plan distance uses the quote denominator');
    assertEqual(enriched.markdown.includes('- Quote vs. saved entry target (% of entry): +25.00%'), true, 'guardrail gap uses the target denominator');
    assertEqual(enriched.markdown.includes('- Saved entry target to invalidation (% of entry): +25.00%'), true, 'guardrail freezes the saved target buffer');
    const crossMarket = buildResearchDecisionPacket({ ...input, snapshot: { ...packetSnapshot, market: 'MY' } });
    assertEqual(crossMarket.markdown.includes('Quote distances unavailable.'), true, 'same-symbol quote from another market is withheld');
    const mismatchedUnit = buildResearchDecisionPacket({ ...input, snapshot: { ...packetSnapshot, quote: { ...packetSnapshot.quote, currency: 'MYR' } } });
    assertEqual(mismatchedUnit.markdown.includes('Quote distances unavailable.'), true, 'quote with a different currency is withheld');
    assertEqual(mismatchedUnit.markdown.includes('Saved entry target to invalidation (% of entry): +25.00%'), true, 'saved levels in a common plan currency still give their own distances');
    const missingEps = buildResearchDecisionPacket({ ...input, valuationPlan: { ...valuationPlan, currentEps: null } });
    assertEqual(missingEps.markdown.includes('Valuation sensitivity unavailable.'), true, 'missing EPS never produces a sensitivity table');
    const noSavedPlan = buildResearchDecisionPacket({ ...input, valuationPlan: createResearchValuationPlan('MSFT') });
    assertEqual(noSavedPlan.markdown.includes('No saved valuation assumptions for this listing.'), true, 'example defaults are not reported as a saved plan');
    const failedRead = buildResearchDecisionPacket({ ...input, valuationPlan: 'read-failed' });
    assertEqual(failedRead.markdown.includes('Saved valuation assumptions could not be loaded'), true, 'a failed read is distinct from an absent plan');
    const legacyEps = buildResearchDecisionPacket({ ...input, valuationPlan: { ...valuationPlan, epsProvenance: createResearchValuationPlan('MSFT').epsProvenance } });
    assertEqual(legacyEps.markdown.includes('Present value per share (currency not recorded).'), true, 'legacy EPS never borrows the quote currency');
    const nextInput = { ...input, generatedAt: '2026-07-25T06:00:00.000Z' };
    assertEqual(changedDecisionPacketSections(enriched, buildResearchDecisionPacket(nextInput)).length, 0, 'generation timestamps alone do not produce a diff');
    const updated = buildResearchDecisionPacket({ ...nextInput, valuationPlan: { ...valuationPlan, currentEps: 6 } });
    assertEqual(changedDecisionPacketSections(enriched, updated).map(change => change.title).join(), 'Base valuation sensitivity', 'comparison reports the changed frozen section');
    assertEqual(enriched.markdown.includes('- Starting EPS: 5 USD per share'), true, 'another export cannot change the previous frozen packet');
};

const runProductAnalyticsTests = () => {
    const event = (
        id: string,
        name: ProductAnalyticsEvent['name'],
        occurredAt: string,
        overrides: Partial<ProductAnalyticsEvent> = {},
    ): ProductAnalyticsEvent => ({
        id,
        sessionId: '10000000-0000-4000-8000-000000000001',
        workflowId: null,
        name,
        surface: 'research',
        workspace: 'research',
        source: null,
        attributes: {},
        occurredAt,
        ...overrides,
    });
    const now = new Date('2026-07-25T12:00:00.000Z');
    const opened = event('10000000-0000-4000-8000-000000000002', 'review_opened', '2026-07-24T09:00:00.000Z', {
        workspace: 'alerts',
        source: 'alerts',
        workflowId: '10000000-0000-4000-8000-000000000010',
    });
    const saved = event('10000000-0000-4000-8000-000000000003', 'review_saved', '2026-07-24T09:05:00.000Z', {
        source: 'alerts',
        workflowId: '10000000-0000-4000-8000-000000000010',
        attributes: { decision: 'Ready', result: 'success' },
    });
    const exported = event('10000000-0000-4000-8000-000000000004', 'packet_exported', '2026-07-25T10:00:00.000Z', {
        workspace: 'packets',
        attributes: { format: 'markdown' },
    });
    const viewed = event('10000000-0000-4000-8000-000000000005', 'workspace_viewed', '2026-07-25T08:00:00.000Z', {
        workspace: 'portfolio',
    });
    const queued = event('10000000-0000-4000-8000-000000000007', 'workflow_queued', '2026-07-25T08:01:00.000Z', {
        workspace: 'portfolio',
        source: 'portfolio_holdings',
    });
    const sourceOpened = event('10000000-0000-4000-8000-000000000008', 'workflow_source_opened', '2026-07-25T08:02:00.000Z', {
        workspace: 'queue',
        source: 'portfolio_holdings',
    });
    const workflowOpened = event('10000000-0000-4000-8000-000000000009', 'workflow_opened', '2026-07-25T08:03:00.000Z', {
        workspace: 'queue',
        source: 'portfolio_holdings',
    });
    const workflowCompleted = event('10000000-0000-4000-8000-000000000011', 'workflow_completed', '2026-07-25T08:04:00.000Z', {
        workspace: 'queue',
        source: 'portfolio_holdings',
    });
    const old = event('10000000-0000-4000-8000-000000000006', 'workspace_viewed', '2025-01-01T00:00:00.000Z');
    const state = parseProductAnalyticsState({
        version: 1,
        enabled: true,
        events: [opened, saved, exported, viewed, queued, sourceOpened, workflowOpened, workflowCompleted, old, { ...viewed, id: 'invalid', attributes: { symbol: 'MSFT' } }],
    }, now);
    assertEqual(state.events.length, 8, 'product analytics drops expired and malformed local events');
    assertThrows(
        () => parseProductAnalyticsEvent({ ...opened, symbol: 'MSFT' }),
        'product analytics rejects unexpected content-bearing event keys',
    );
    assertThrows(
        () => parseProductAnalyticsEvent({ ...opened, workflowId: 'not-a-uuid' }),
        'product analytics rejects malformed workflow correlation identifiers',
    );
    const appended = appendProductAnalyticsEvent(state, viewed, now);
    assertEqual(appended.events.length, 8, 'product analytics deduplicates event ids');
    const summary = buildProductAnalyticsSummary(state.events, 7, now);
    assertEqual(summary.activeDays, 2, 'product analytics counts active UTC days');
    assertEqual(summary.sessions, 1, 'product analytics counts browser sessions without a user identifier');
    assertEqual(summary.meaningfulActions, 7, 'product analytics excludes workspace views from meaningful actions');
    assertEqual(summary.reviewOpened, 1, 'product analytics counts guided review opens');
    assertEqual(summary.reviewSaved, 1, 'product analytics counts successful saved reviews');
    assertEqual(summary.reviewCompletionPercent, 100, 'product analytics derives bounded open-to-save completion');
    assertEqual(summary.guidedReviewSaved, 1, 'product analytics attributes a saved review to its workflow source');
    assertEqual(summary.packetExports, 1, 'product analytics counts decision packet exports');
    assertEqual(summary.portfolioQueue[0]?.source, 'portfolio_holdings', 'product analytics groups the fixed holdings Queue source');
    assertEqual(summary.portfolioQueue[0]?.queued, 1, 'product analytics counts privacy-safe Portfolio Queue creation');
    assertEqual(summary.portfolioQueue[0]?.sourceOpened, 1, 'product analytics counts privacy-safe source reopening');
    assertEqual(summary.portfolioQueue[0]?.reviewStarted, 1, 'product analytics counts privacy-safe Portfolio review starts');
    assertEqual(summary.portfolioQueue[0]?.completed, 1, 'product analytics counts privacy-safe Portfolio Queue completion');
    assertEqual(summary.portfolioQueue[1]?.queued, 0, 'product analytics retains an explicit zero baseline for reconciliation');
    assertEqual(summary.pathways[0]?.source, 'alerts', 'product analytics reports the guided source without ticker content');
    assertEqual(summary.pathways[0]?.completed, 1, 'product analytics correlates a workflow completion without recording content');
    assertEqual(summary.pathways[0]?.activeDays, 1, 'product analytics reports active days per pathway');
    assertEqual(summary.workspaces[0]?.workspace, 'portfolio', 'product analytics reports workspace adoption');
    assertEqual(summary.daily.length, 7, 'product analytics fills every day in the selected window');

    const todayWorkflowOne = '30000000-0000-4000-8000-000000000001';
    const todayWorkflowTwo = '30000000-0000-4000-8000-000000000002';
    const todayOpenedOne = event('20000000-0000-4000-8000-000000000001', 'workflow_opened', '2026-07-24T10:00:00.000Z', {
        workspace: 'today',
        source: 'today',
        workflowId: todayWorkflowOne,
    });
    const todayReachedOne = event('20000000-0000-4000-8000-000000000002', 'workflow_source_opened', '2026-07-24T10:01:00.000Z', {
        workspace: 'calendar',
        source: 'today',
        workflowId: todayWorkflowOne,
    });
    const todayReachedOneAgain = event('20000000-0000-4000-8000-000000000003', 'workflow_source_opened', '2026-07-24T10:02:00.000Z', {
        workspace: 'research',
        source: 'today',
        workflowId: todayWorkflowOne,
    });
    const todaySavedOne = event('20000000-0000-4000-8000-000000000004', 'review_saved', '2026-07-24T10:03:00.000Z', {
        source: 'today',
        workflowId: todayWorkflowOne,
        attributes: { decision: 'Watch', result: 'success' },
    });
    const todayOpenedTwo = event('20000000-0000-4000-8000-000000000005', 'workflow_opened', '2026-07-25T10:00:00.000Z', {
        workspace: 'today',
        source: 'today',
        workflowId: todayWorkflowTwo,
    });
    const unmatchedTodayReach = event('20000000-0000-4000-8000-000000000006', 'workflow_source_opened', '2026-07-25T10:01:00.000Z', {
        workspace: 'alerts',
        source: 'today',
        workflowId: '30000000-0000-4000-8000-000000000003',
    });
    const todaySummary = buildProductAnalyticsSummary([
        todayOpenedOne,
        todayReachedOne,
        todayReachedOneAgain,
        todaySavedOne,
        todayOpenedTwo,
        unmatchedTodayReach,
    ], 7, now);
    const todayPathway = todaySummary.pathways[0];
    assertEqual(todayPathway?.source, 'today', 'product analytics exposes the Today pathway');
    assertEqual(todayPathway?.opened, 2, 'product analytics counts Today action opens');
    assertEqual(todayPathway?.reached, 1, 'product analytics counts each correlated Today destination once');
    assertEqual(todayPathway?.reachPercent, 50, 'product analytics derives the Today open-to-destination rate');
    assertEqual(todayPathway?.completed, 1, 'product analytics keeps Today completion correlated to an opened action');
    assertEqual(todayPathway?.completionPercent, 50, 'product analytics derives Today open-to-completion');
};

const runDecisionTests = () => {
    const record = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' });
    assertEqual(getResearchAction(record), 'Watch', 'new record starts on watch');

    const ready = {
        ...record,
        thesisStrength: 'high' as const,
        inBuyZone: true,
        valuationState: 'fair' as const,
        checklist: {
            understandBusiness: true,
            revenueGrowingOrStable: true,
            marginsHealthyOrImproving: true,
            debtManageable: true,
            freeCashFlowPositiveOrImproving: true,
            valuationReasonable: true,
            catalystOrCompoundingReason: true,
            downsideAcceptable: true,
            betterThanCashOrIndex: false,
        },
    };
    assertEqual(getResearchAction(ready), 'Ready', 'eight checks in buy zone becomes ready');
    assertEqual(getResearchAction({ ...ready, thesisStrength: 'low' }), 'Avoid', 'low thesis takes precedence');
};

const runTechnicalTests = () => {
    const closes = Array.from({ length: 220 }, (_, index) => index + 1);
    const snapshot = calculateTechnicals(closes, closes.map((value) => value * 100));
    assertEqual(snapshot.ma50, 195.5, '50-day moving average');
    assertEqual(snapshot.ma200, 120.5, '200-day moving average');
    assertEqual(snapshot.rsi14, 100, 'RSI for uninterrupted gains');
    assertEqual(snapshot.low52Week, 1, '52-week low');
    assertEqual(snapshot.high52Week, 220, '52-week high');
    assertEqual(snapshot.averageVolume20, 21050, '20-day average volume');
    const chart = parseYahooResearchChart({ chart: { result: [{
        meta: { symbol: 'MSFT', currency: 'USD', regularMarketPrice: 101, chartPreviousClose: 80 },
        events: { splits: { '1704240000': { date: 1704240000, numerator: 2, denominator: 1 } } },
        timestamp: [1704067200, 1704153600, 1704240000],
        indicators: {
            quote: [{
                open: [98, null, 100], high: [100, null, 102], low: [97, null, 99],
                close: [99, 100, 101], volume: [10, 20, 30],
            }],
            adjclose: [{ adjclose: [98, 99, 100] }],
        },
    }] } });
    assertEqual(chart.dailyChangePercent, 1, 'daily change uses the prior session, not the range baseline');
    assertEqual(Object.hasOwn(chart.history, 'adjustedCloses'), true, 'Yahoo chart preserves adjusted closes for return comparisons');
    assertEqual(chart.history.adjustedCloses.join(','), '98,99,100', 'Yahoo chart preserves adjusted-close values');
    assertEqual(chart.splitDates?.[0], '2024-01-03', 'Yahoo chart exposes dated split events for valuation share-basis checks');
    assertEqual(chart.chart.points.length, 2, 'Yahoo chart drops incomplete candles without shifting adjacent fields');
    assertEqual(chart.chart.points[1]?.time, '2024-01-03', 'Yahoo chart preserves timestamp alignment');
    assertEqual(chart.chart.points[1]?.volume, 30, 'Yahoo chart preserves volume alignment');
    const series = calculateTechnicalSeries(closes.map((close) => ({ high: close + 2, low: close - 2, close, volume: close * 100 })));
    assertEqual(series.at(-1)?.rsi14, 100, 'technical series exposes aligned RSI history');
    assertEqual(series.at(-1)?.averageVolume20, 21050, 'technical series exposes aligned average volume');
    assertEqual(series[18]?.ema20, null, 'EMA20 remains null during warmup');
    assertEqual(series[49]?.ema20 !== null && series[49]?.ema50 !== null, true, 'EMA series becomes available after its warmup');
    assertEqual(series[199]?.sma200 !== null && series[199]?.ma200 === series[199]?.sma200, true, 'SMA200 exposes a compatible MA200 alias');
    assertEqual(series[12]?.atr14, null, 'ATR14 remains null during warmup');
    assertEqual(series.at(-1)?.atrPercent14 !== null, true, 'technical series exposes ATR percentage');
    assertEqual(series.at(-1)?.atr14, 4, 'technical series exposes ATR14');
    assertEqual(series.at(-1)?.plusDi14 !== null && series.at(-1)?.minusDi14 !== null, true, 'technical series exposes directional indicators');
    assertEqual(series.at(-1)?.adx14, 100, 'rising series converges to ADX 100');
    assertEqual(series[25]?.adx14, null, 'ADX14 remains null until its second warmup window');
    assertEqual(series.at(-1)?.supertrendDirection, 1, 'rising series stays in a positive supertrend');
    assertEqual(series[8]?.supertrend, null, 'Supertrend remains null during its configured warmup');
    assertEqual(series.at(-1)?.anchoredVwap !== null, true, 'technical series exposes range-start anchored VWAP');
    const flatPoints = Array.from({ length: 30 }, () => ({ high: 10, low: 10, close: 10, volume: 100 }));
    const flatSeries = calculateTechnicalSeries(flatPoints, { supertrendPeriod: 5, supertrendMultiplier: 2 });
    assertEqual(flatSeries.at(-1)?.adx14, 0, 'flat series has zero ADX');
    assertEqual(flatSeries.at(-1)?.plusDi14, 0, 'flat series has zero positive directional movement');
    assertEqual(flatSeries.at(-1)?.minusDi14, 0, 'flat series has zero negative directional movement');
    assertEqual(flatSeries.at(-1)?.anchoredVwap, 10, 'flat series anchored VWAP equals its constant price');
    assertEqual(flatSeries[3]?.supertrend, null, 'configured Supertrend period controls warmup');
    assertEqual(flatSeries[4]?.supertrend, 10, 'configured Supertrend multiplier is applied to flat data');
    const reversalPoints = [
        ...Array.from({ length: 30 }, (_, index) => index + 10),
        ...Array.from({ length: 30 }, (_, index) => 39 - index * 1.5),
    ].map((close) => ({ high: close + 1, low: close - 1, close, volume: 100 }));
    const reversalSeries = calculateTechnicalSeries(reversalPoints, { supertrendPeriod: 5, supertrendMultiplier: 2 });
    assertEqual(reversalSeries.at(-1)?.supertrendDirection, -1, 'Supertrend reverses after a sustained downside break');
    const configuredTrend = calculateTechnicalSeries(closes.slice(0, 10).map((close) => ({ high: close + 2, low: close - 2, close, volume: 100 })), { supertrendPeriod: 5, supertrendMultiplier: 2 });
    assertEqual(configuredTrend[4]?.supertrend, -3, 'configured Supertrend multiplier changes the band');
    assertEqual(series.at(-1)?.macdSignal !== null, true, 'technical series exposes MACD signal history');
    assertEqual(series.at(-1)?.macdHistogram !== null, true, 'technical series exposes MACD histogram history');
    const chartPoints = series.map((technical, index) => ({
        time: `2025-${String(Math.floor(index / 28) + 1).padStart(2, '0')}-${String((index % 28) + 1).padStart(2, '0')}`,
        open: closes[index] - 1, high: closes[index] + 2, low: closes[index] - 2, close: closes[index],
        volume: closes[index] * 100,
        ...technical,
    }));
    const rangeVwap = anchoredVwap(chartPoints.slice(-3), 'range-start');
    assertEqual(rangeVwap.length, 3, 'visible-range anchored VWAP includes its anchor bar');
    assertEqual(rangeVwap[0]?.value, 218, 'visible-range anchored VWAP starts from typical price');
    const profile = volumeProfile(chartPoints.slice(-20), 5);
    assertEqual(profile.reduce((sum, bin) => sum + bin.volume, 0), chartPoints.slice(-20).reduce((sum, point) => sum + (point.volume ?? 0), 0), 'volume profile conserves visible volume');
    assertEqual(profile.filter((bin) => bin.isPointOfControl).length, 1, 'volume profile selects one deterministic POC');
    const noVolume = chartPoints.slice(-3).map((point, index) => ({ ...point, volume: index === 0 ? null : 0 }));
    assertEqual(anchoredVwap(noVolume, 'range-start').length, 0, 'anchored VWAP stays unavailable without valid volume');
    assertEqual(volumeProfile(noVolume).length, 0, 'volume profile stays unavailable without valid volume');
    const relative = relativeStrengthSeries(chartPoints.slice(-3), chartPoints.slice(-3).map((point) => ({ ...point, close: point.close / 2 })));
    assertEqual(relative[0]?.value, 100, 'relative strength rebases at the visible range start');
    assertEqual(relative.at(-1)?.value, 100, 'constant candidate-to-benchmark ratio stays at 100');
    assertEqual(relativeStrengthSeries(chartPoints.slice(-3), [chartPoints.at(-3)!, chartPoints.at(-1)!]).length, 2, 'relative strength intersects unequal trading dates');
    assertEqual(relativeStrengthSeries(chartPoints.slice(-3), [{ ...chartPoints.at(-3)!, close: 0 }]).length, 0, 'relative strength rejects a zero benchmark baseline');
    assertEqual(toYahooSymbol('1155', 'MY'), '1155.KL', 'Malaysia ticker uses Yahoo KL suffix');
    assertEqual(toYahooSymbol('KLCI', 'MY'), '^KLSE', 'KLCI comparative index uses Yahoo KLSE symbol');
};

const runBenchmarkTests = () => {
    const observations = (last: number) => Array.from({ length: 40 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), close: 100 + (last - 100) * i / 39, adjustedClose: 100 + (last - 100) * i / 39 }));
    const candidate = { history: { closes: [100, 130], adjustedCloses: [100, 130], volumes: [], observations: observations(130) } };
    const baseline = { history: { closes: [100, 120], adjustedCloses: [100, 120], volumes: [], observations: observations(120) } };
    const benchmark = buildResearchBenchmark(candidate, baseline);
    assertEqual(benchmark.candidateReturnPercent, 30, 'benchmark calculates candidate return from adjusted closes');
    assertEqual(benchmark.baselineReturnPercent, 20, 'benchmark calculates passive baseline return from adjusted closes');
    assertEqual(benchmark.relativeReturnPercent, 10, 'benchmark calculates relative return');
    assertEqual(benchmark.returnBasis, 'adjusted close', 'benchmark labels adjusted-close comparisons');
    assertEqual(benchmark.status, 'outperformed', 'benchmark identifies outperformance');
    assertEqual(buildResearchBenchmark(candidate, null).status, 'unavailable', 'benchmark degrades when passive data is unavailable');
    assertEqual(notApplicableResearchBenchmark.status, 'not-applicable', 'Malaysia keeps the US benchmark out of scope');
};

const runValuationTests = () => {
    const valuation = calculateValuation({
        price: 20, shares: 100, annualRevenue: 1000, annualNetIncome: 200,
        freeCashFlow: 100, netCash: 200,
    });
    assertEqual(valuation.marketCap, 2000, 'market cap uses price and shares');
    assertEqual(valuation.priceEarnings, 10, 'P/E uses market cap and annual net income');
    assertEqual(valuation.priceSales, 2, 'price to sales uses annual revenue');
    assertEqual(valuation.freeCashFlowYieldPercent, 5, 'FCF yield uses market cap');
    assertEqual(valuation.netCash, 200, 'valuation retains the verified net cash amount');

    const unavailable = calculateValuation({
        price: null, shares: null, annualRevenue: null, annualNetIncome: null,
        freeCashFlow: null, netCash: null,
    });
    assertEqual(unavailable.marketCap, null, 'missing valuation inputs remain unavailable');
    assertEqual(calculateValuation({
        price: 20, shares: 100, annualRevenue: 1000, annualNetIncome: -20,
        freeCashFlow: 100, netCash: 200,
    }).priceEarnings, null, 'loss-making companies do not display a misleading negative P/E');
};

const runDiscoveryTests = () => {
    const combined = discoveryScoreBreakdown(91, 87);
    assertEqual(combined.trendPoints.toFixed(2), '59.15', 'weighted trend points');
    assertEqual(combined.qualityPoints?.toFixed(2), '30.45', 'weighted quality points');
    assertEqual(combined.total, 90, 'round the combined points once');
    assertEqual(discoveryScoreBreakdown(0, 1).total, 0, 'combined contribution below half rounds down');
    assertEqual(discoveryScoreBreakdown(1, 0).total, 1, 'combined contribution above half rounds up');
    assertEqual(discoveryScoreBreakdown(1, 1).total, 1, 'fractional contributions are added before rounding');
    assertEqual(discoveryScoreBreakdown(0, 90).total, 31, 'binary value just below half preserves the recorded rounding outcome');
    for (const quality of [null, 0]) {
        const score = discoveryScoreBreakdown(80, quality);
        assertEqual(score.trendPoints, 52, 'trend keeps its weight');
        assertEqual(score.qualityPoints, quality, 'preserve unavailable versus measured zero');
        assertEqual(score.total, 52, 'trend alone supplies the total');
    }

    const strong = scoreDiscoveryCandidate({
        symbol: 'MU', name: 'Micron', price: 150, momentum3MonthPercent: 32,
        momentum6MonthPercent: 58, distanceFromMa50Percent: 9, averageDollarVolume: 500_000_000,
        volumeSpikeRatio: 1.4, maxDailyMovePercent: 8, annualizedVolatilityPercent: 42,
        aboveMa50: true, aboveMa200: true,
    });
    assertEqual(strong.risk, 'low', 'liquid sustained trend has low manipulation-pattern risk');
    assertEqual(strong.trendScore >= 75, true, 'sustained momentum earns a strong trend score');

    const riskBoundary = {
        symbol: 'BOUNDARY', name: 'Boundary', price: 100, momentum3MonthPercent: 10,
        momentum6MonthPercent: 20, distanceFromMa50Percent: 25, averageDollarVolume: 20_000_000,
        volumeSpikeRatio: 4, maxDailyMovePercent: 18, annualizedVolatilityPercent: 70,
        aboveMa50: true, aboveMa200: true,
    };
    assertEqual(scoreDiscoveryCandidate(riskBoundary).flags.length, 0, 'threshold equality produces no technical flags');
    assertEqual(discoveryTechnicalRiskEvidence({ ...riskBoundary, riskMissingChecks: [] }).summary, 'No flags', 'complete clear checks report no technical flags');
    assertEqual(discoveryTechnicalRiskEvidence({ ...riskBoundary, riskMissingChecks: ['maxDailyMovePercent'] }).checks.find(check => check.key === 'maxDailyMovePercent')?.status, 'missing', 'missing technical evidence is not reported as clear');
    assertEqual(discoveryTechnicalRiskEvidence({ ...riskBoundary, averageDollarVolume: 0, riskMissingChecks: [] }).checks.find(check => check.key === 'averageDollarVolume')?.status, 'flagged', 'measured zero liquidity remains a flag');
    assertEqual(discoveryTechnicalRiskEvidence({ ...riskBoundary, averageDollarVolume: 0 }).checks.find(check => check.key === 'averageDollarVolume')?.status, 'missing', 'legacy zero liquidity without coverage is disclosed as missing');
    assertEqual(discoveryTechnicalRiskEvidence({ ...riskBoundary, maxDailyMovePercent: 19, riskMissingChecks: [] }).summary, '1 flag', 'one breached technical threshold reports one flag');
    assertEqual(discoveryTechnicalRiskEvidence({ ...riskBoundary, maxDailyMovePercent: 19, annualizedVolatilityPercent: 71, riskMissingChecks: [] }).summary, '2 flags', 'multiple breached technical thresholds report their count');
    assertEqual(discoveryTechnicalRiskEvidence({ ...riskBoundary, riskMissingChecks: ['averageDollarVolume', 'maxDailyMovePercent', 'volumeSpikeRatio', 'distanceFromMa50Percent', 'annualizedVolatilityPercent'] }).summary, 'Evidence unavailable', 'all missing technical checks report unavailable evidence');
    for (const [input, flag] of [
        [{ averageDollarVolume: 19_999_999 }, 'Low dollar liquidity'],
        [{ maxDailyMovePercent: 18.01 }, 'Extreme one-day move'],
        [{ volumeSpikeRatio: 4.01 }, 'Abnormal volume spike'],
        [{ distanceFromMa50Percent: 25.01 }, 'Far above 50-day average'],
        [{ annualizedVolatilityPercent: 70.01 }, 'Very high volatility'],
    ] as const) {
        assertEqual(scoreDiscoveryCandidate({ ...riskBoundary, ...input }).flags.join(','), flag, `${flag} triggers only beyond its threshold`);
    }

    const spike = scoreDiscoveryCandidate({
        symbol: 'SPIKE', name: 'Spike', price: 8, momentum3MonthPercent: 120,
        momentum6MonthPercent: 130, distanceFromMa50Percent: 55, averageDollarVolume: 5_000_000,
        volumeSpikeRatio: 8, maxDailyMovePercent: 45, annualizedVolatilityPercent: 140,
        aboveMa50: true, aboveMa200: true,
    });
    assertEqual(spike.risk, 'high', 'thin parabolic move is high risk');
    assertEqual(spike.flags.length >= 4, true, 'high-risk candidate explains its flags');
};

const runAlertTests = () => {
    const zone = parseBuyZone('$95 - $105');
    assertEqual(zone?.[0], 95, 'buy zone lower bound');
    assertEqual(zone?.[1], 105, 'buy zone upper bound');
    assertEqual(parseBuyZone('review later'), null, 'invalid buy zone remains unset');

    const alerts = evaluateResearchAlerts({ symbol: 'MU', market: 'US' }, '$95 - $105', {
        price: 100, dailyChangePercent: -8.5, ma50: 110, ma200: 90, rsi14: 28,
    });
    assertEqual(alerts.some((alert) => alert.title === 'Inside buy zone'), true, 'price inside configured zone alerts');
    assertEqual(alerts.some((alert) => alert.title === 'Large daily move'), true, 'large daily move alerts');
    assertEqual(alerts.some((alert) => alert.title === 'Oversold review'), true, 'low RSI alerts without claiming a buy');
    assertEqual(alerts.some((alert) => alert.title === 'Below 50-day average'), true, 'medium trend weakness alerts');

    const monitoringRules = { ...defaultResearchMonitoringRules, reviewAgeDays: 14 };
    const request = buildResearchAlertRequest([{
        symbol: 'MSFT', market: 'US', targetBuyZone: '$390 - $405', lastReviewedAt: '2026-07-01',
    }, {
        symbol: 'MAYBANK', market: 'MY', targetBuyZone: 'RM9.20 - RM9.60', lastReviewedAt: '2026-07-02',
    }], [{
        symbol: 'MSFT', market: 'US', lastReviewedAt: '2026-07-20', acceptedEvidence: [], monitoringRules,
        decisionJournal: createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' }).decisionJournal, reviewHistory: [],
    }]);
    assertEqual(request[0]?.lastReviewedAt, '2026-07-20', 'alert request uses the saved record review date');
    assertEqual(request[0]?.acceptedEvidence.length, 0, 'alert request includes accepted evidence');
    assertEqual(request[0]?.monitoringRules.reviewAgeDays, 14, 'alert request includes saved monitoring rules');
    assertEqual(request[1]?.lastReviewedAt, null, 'alert request does not invent authorship from a watchlist date without saved research');
    assertEqual(request[1]?.monitoringRules.reviewAgeDays, defaultResearchMonitoringRules.reviewAgeDays, 'alert request includes default monitoring rules without a saved record');
    const bookmarkRequest = buildResearchAlertRequest([{ symbol: 'NVDA', market: 'US', targetBuyZone: '', lastReviewedAt: '2026-07-01' }],
        [{ ...createResearchRecord({ symbol: 'NVDA', market: 'US', companyName: 'NVIDIA', saveOnly: true }), monitoringRules }]);
    assertEqual(bookmarkRequest[0]?.monitoringRules.reviewAgeDays, null, 'a save-only bookmark does not start an age-based stale-review countdown');
    assertEqual(bookmarkRequest[0]?.lastReviewedAt, null, 'alert and Inbox requests retain the nullable authored-review date');
};

const runStructuredTriggerTests = () => {
    const plan = { plannedAllocationPercent: null, averageCost: null, plannedEntryPrice: null, invalidationPrice: 0.0001, currency: 'GBp' };
    assertEqual(planInvalidationRuleDraft(plan, 'GBp')?.threshold, plan.invalidationPrice, 'matching minor units preserve the minimum price threshold');
    assertEqual(planInvalidationRuleDraft(plan, 'GBP'), null, 'minor and major price units cannot share a threshold');
    for (const price of [null, 0, -1, 0.00001, 1_000_000_001, NaN, Infinity]) {
        assertEqual(planInvalidationRuleDraft({ ...plan, invalidationPrice: price }, 'GBp'), null, 'invalid rule price ' + price);
    }
    for (const currency of [undefined, null, '', '?']) {
        assertEqual(planInvalidationRuleDraft({ ...plan, currency }, currency), null, 'two unknown currencies cannot match');
    }

    const rules = [
        { id: 'price', enabled: true, purpose: 'opportunity-review' as const, metric: 'price' as const, operator: 'above' as const, threshold: 100 },
        { id: 'rsi', enabled: true, purpose: 'thesis-invalidation' as const, metric: 'rsi14' as const, operator: 'above' as const, threshold: 55 },
        { id: 'ma50', enabled: true, purpose: 'opportunity-review' as const, metric: 'price-vs-ma50-percent' as const, operator: 'above' as const, threshold: 10 },
        { id: 'ma200', enabled: true, purpose: 'thesis-invalidation' as const, metric: 'price-vs-ma200-percent' as const, operator: 'above' as const, threshold: 40 },
        { id: 'earnings', enabled: true, purpose: 'scheduled-evidence-review' as const, metric: 'earnings-within-days' as const, operator: 'within' as const, threshold: 5 },
        { id: 'research-age', enabled: true, purpose: 'scheduled-evidence-review' as const, metric: 'research-age-days' as const, operator: 'above' as const, threshold: 30 },
        { id: 'evidence-age', enabled: true, purpose: 'scheduled-evidence-review' as const, metric: 'evidence-age-days' as const, operator: 'above' as const, threshold: 30 },
        { id: 'pe', enabled: true, purpose: 'thesis-invalidation' as const, metric: 'price-earnings' as const, operator: 'above' as const, threshold: 20 },
        { id: 'fcf', enabled: true, purpose: 'opportunity-review' as const, metric: 'free-cash-flow-yield-percent' as const, operator: 'above' as const, threshold: 5 },
        { id: 'growth', enabled: true, purpose: 'opportunity-review' as const, metric: 'revenue-growth-percent' as const, operator: 'above' as const, threshold: 10 },
    ];
    const structuredTriggers = parseResearchStructuredTriggerSet({ version: 1, migrationState: 'current', rules });
    assertEqual(structuredTriggers.rules.length, 10, 'structured trigger parser accepts the bounded maximum');
    assertThrows(() => parseResearchStructuredTriggerSet({ version: 1, rules: [...rules, { ...rules[0], id: 'eleventh', threshold: 101 }] }), 'structured trigger parser rejects more than ten rules');
    assertThrows(() => parseResearchStructuredTriggerSet({ version: 1, rules: [{ ...rules[0], id: 'duplicate-a' }, { ...rules[0], id: 'duplicate-b' }] }), 'structured trigger parser rejects duplicate semantic conditions');
    assertThrows(() => parseResearchStructuredTriggerSet({ version: 1, rules: [{ ...rules[0], operator: 'within' }] }), 'structured trigger parser rejects incompatible metric operators');
    assertThrows(() => parseResearchStructuredTriggerSet({ version: 1, rules: [{ ...rules[4], threshold: 1.5 }] }), 'structured trigger parser rejects fractional day thresholds');
    assertThrows(() => parseResearchStructuredTriggerSet({ version: 1, rules: [{ ...rules[0], threshold: Number.NaN }] }), 'structured trigger parser rejects non-finite thresholds');

    const migrated = parsePersistedResearchMonitoringRules({
        buyZone: true, belowMa200: true, rsiBelow: 30, rsiAbove: null, earningsWithinDays: 21, reviewAgeDays: 30,
    });
    assertEqual(migrated.structuredTriggers.migrationState, 'migrated-empty', 'legacy monitoring JSON migrates to an empty versioned rule set');
    assertEqual(migrated.structuredTriggers.rules.length, 0, 'legacy migration does not infer structured rules');
    const recovered = parsePersistedResearchMonitoringRules({ structuredTriggers: { version: 9, rules: 'bad' } });
    assertEqual(recovered.structuredTriggers.migrationState, 'invalid-recovered', 'malformed persisted rules fail closed without corrupting the research record');
    assertEqual(parseResearchRecord({ ...createResearchRecord({ symbol: 'EMPTY', market: 'US', companyName: 'Empty' }), monitoringRules: undefined }).monitoringRules.structuredTriggers.rules.length, 0, 'records without monitoring JSON default to an empty valid rule set');

    const acceptedEvidence = [{
        id: 'evidence-1',
        title: 'Revenue evidence',
        summary: 'Bounded fixture.',
        target: 'bullCase' as const,
        tone: 'positive' as const,
        mode: 'evidence' as const,
        acceptedAt: '2026-07-01T00:00:00.000Z',
        sources: [{
            id: 'source-1', label: 'Revenue', value: '12%', source: 'SEC EDGAR',
            sourceUrl: 'https://www.sec.gov/edgar', reportingPeriod: '2026-06-15',
        }],
    }];
    const record = {
        ...createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' }),
        lastReviewedAt: '2026-06-01',
        acceptedEvidence,
        monitoringRules: { ...defaultResearchMonitoringRules, structuredTriggers },
    };
    const snapshot: ResearchSnapshot = {
        symbol: 'MSFT', market: 'US', fetchedAt: '2026-07-20T12:00:00.000Z',
        benchmark: {
            baselineSymbol: 'VOO', baselineName: 'Vanguard S&P 500 ETF', period: '1Y',
            candidateReturnPercent: null, baselineReturnPercent: null, relativeReturnPercent: null,
            returnBasis: null, status: 'unavailable',
        },
        quote: { name: 'Microsoft', currency: 'USD', price: 120, dailyChangePercent: 1, observedAt: '2026-07-20T10:45:00.000Z' },
        fundamentals: {
            revenueGrowthPercent: 12, grossMarginPercent: null, operatingMarginPercent: null,
            freeCashFlow: 10, debt: 5, cash: 8, shares: 1, annualRevenue: 100,
            annualNetIncome: 10, reportingPeriod: '2025-06-30', shareChangePercent: null,
            source: 'SEC EDGAR', history: [],
        },
        valuation: {
            marketCap: 120, priceEarnings: 25, priceSales: 1.2, freeCashFlowYieldPercent: 6,
            netCash: 3, reportingPeriod: '2025-06-30', source: 'Yahoo Finance + SEC EDGAR',
        },
        technicals: {
            ma50: 100, ma200: 80, rsi14: 60, macd: null, low52Week: null,
            high52Week: null, averageVolume20: null, support: null, resistance: null,
        },
        chart: { interval: '1d', points: [{ ...portfolioChartPoint('2026-07-20', 120), ma50: 100, ma200: 80, rsi14: 60 }] },
        sources: ['Yahoo Finance', 'SEC EDGAR'],
        warnings: [],
    };
    const context = {
        record,
        snapshot,
        snapshotStatus: 'available' as const,
        catalyst: {
            date: '2026-07-25', type: 'earnings' as const, timing: 'after-hours' as const,
            fiscalQuarterEnding: null, epsForecast: null, source: 'Nasdaq earnings calendar' as const,
        },
        earningsStatus: 'available' as const,
        now: new Date('2026-07-21T12:00:00.000Z'),
    };
    const evaluations = evaluateResearchStructuredTriggers(context);
    assertEqual(evaluations.every((evaluation) => evaluation.status === 'matched'), true, 'all supported structured metrics evaluate deterministic matches');
    assertEqual(evaluations.find((evaluation) => evaluation.rule.id === 'pe')?.detail.includes('annual period 2025-06-30'), true, 'valuation matches retain reporting-period provenance');
    assertEqual(evaluations.find((evaluation) => evaluation.rule.id === 'price')?.severity, 'opportunity', 'purpose fixes alert severity without changing match semantics');
    assertEqual(evaluations.find((evaluation) => evaluation.rule.id === 'price')?.observed?.observedAt, snapshot.quote.observedAt, 'price rules preserve the quote observation rather than its retrieval time');
    assertEqual(evaluations.find((evaluation) => evaluation.rule.id === 'rsi')?.observed?.observedAt, '2026-07-20', 'technical rules use the latest chart observation');
    assertEqual(evaluations.find((evaluation) => evaluation.rule.id === 'ma50')?.detail.includes('MA50 from daily chart 2026-07-20'), true, 'moving-average comparisons disclose the dated technical input separately');
    assertEqual(evaluations.find((evaluation) => evaluation.rule.id === 'pe')?.observed?.observedAt, snapshot.quote.observedAt, 'valuation rules retain their price observation time');
    assertEqual(evaluations.find((evaluation) => evaluation.rule.id === 'pe')?.detail.includes('quote observation 2026-07-20'), true, 'valuation explanations include the price date as well as the annual period');

    const bookmark = {
        ...record,
        decisionJournal: { ...record.decisionJournal, decision: 'Not recorded' as const },
        reviewHistory: [],
    };
    const bookmarkAge = evaluateResearchStructuredTriggers({ ...context, record: bookmark }).find((entry) => entry.rule.id === 'research-age');
    assertEqual(bookmarkAge?.status, 'unavailable', 'an enabled research-age rule is unavailable before the first authored review');
    assertEqual(bookmarkAge?.observed, null, 'bookmark save dates never become structured research-age observations');
    assertEqual(bookmarkAge?.detail.includes('no personal review is recorded'), true, 'the unavailable rule explains missing authorship');
    const bookmarkInput = buildResearchAlertRequest([bookmark], [bookmark])[0]!;
    const projectedAge = evaluateResearchStructuredTriggers({ ...context, record: bookmarkInput }).find((entry) => entry.rule.id === 'research-age');
    assertEqual(projectedAge?.status, 'unavailable', 'the alert request projection preserves missing review authorship end to end');
    const historyOnly = appendResearchReview(bookmark, '2026-06-01T08:00:00.000Z');
    const historyAge = evaluateResearchStructuredTriggers({ ...context, record: historyOnly }).find((entry) => entry.rule.id === 'research-age');
    assertEqual(historyAge?.status, 'matched', 'authored history with decision Not recorded still triggers a truly old review');
    assertEqual(historyAge?.observed?.value, 50, 'research-age rules count UTC days from the authored review');
    const freshReview = appendResearchReview(bookmark, '2026-07-20T08:00:00.000Z');
    const freshAge = evaluateResearchStructuredTriggers({ ...context, record: freshReview }).find((entry) => entry.rule.id === 'research-age');
    assertEqual(freshAge?.status, 'not-matched', 'the first recent authored review starts the age clock');
    assertEqual(freshAge?.observed?.value, 1, 'the first review replaces bookmark age with its actual review age');
    for (const lastReviewedAt of ['2026-02-30', '2026-07-22']) {
        const invalidAge = evaluateResearchStructuredTriggers({ ...context, record: { ...record, lastReviewedAt } }).find((entry) => entry.rule.id === 'research-age');
        assertEqual(invalidAge?.status, 'unavailable', 'invalid or future authored dates are unavailable to structured age rules');
        assertEqual(invalidAge?.observed, null, 'invalid or future review dates cannot publish a numeric age');
    }

    const evaluateSnapshot = (next: ResearchSnapshot) => evaluateResearchStructuredTriggers({ ...context, snapshot: next });
    const assertUnavailableRules = (next: ResearchSnapshot, ids: readonly string[], label: string) => {
        const result = evaluateSnapshot(next);
        for (const id of ids) {
            const evaluation = result.find((entry) => entry.rule.id === id);
            assertEqual(evaluation?.status, 'unavailable', `${label}: ${id} is unavailable, not a false match or non-match`);
            assertEqual(evaluation?.observed, null, `${label}: ${id} does not publish an unsupported observation`);
        }
        return result;
    };
    const priceDependentRules = ['price', 'ma50', 'ma200', 'pe', 'fcf'];
    const freshRetrievalOldQuote = { ...snapshot, fetchedAt: context.now.toISOString(), quote: { ...snapshot.quote, observedAt: '2026-07-01T10:45:00.000Z' } };
    const oldQuoteResults = assertUnavailableRules(freshRetrievalOldQuote, priceDependentRules, 'fresh retrieval cannot renew an old quote');
    assertEqual(oldQuoteResults.find((entry) => entry.rule.id === 'price')?.detail.includes('quote observation is older than 4 days'), true, 'stale quote failure identifies the observation date rather than fetch age');
    assertEqual(oldQuoteResults.find((entry) => entry.rule.id === 'rsi')?.status, 'matched', 'fresh dated technical evidence is evaluated independently of an old quote');
    assertEqual(oldQuoteResults.find((entry) => entry.rule.id === 'growth')?.status, 'matched', 'annual revenue growth does not require a current quote');
    for (const observedAt of [undefined, null, 'invalid-date', '2026-07-22T00:00:00.000Z']) {
        assertUnavailableRules({ ...snapshot, quote: { ...snapshot.quote, observedAt } }, priceDependentRules, `unverifiable quote date ${observedAt}`);
    }
    assertUnavailableRules({ ...snapshot, quote: { ...snapshot.quote, price: null } }, priceDependentRules, 'a dated quote without a price is still unavailable');
    const fourDayQuote = evaluateSnapshot({ ...snapshot, quote: { ...snapshot.quote, observedAt: '2026-07-17T10:45:00.000Z' } });
    assertEqual(fourDayQuote.find((entry) => entry.rule.id === 'price')?.status, 'matched', 'the existing four-calendar-day observation boundary remains inclusive');
    const clockSkewQuote = evaluateSnapshot({ ...snapshot, quote: { ...snapshot.quote, observedAt: '2026-07-21T12:01:30.000Z' } });
    assertEqual(clockSkewQuote.find((entry) => entry.rule.id === 'price')?.status, 'matched', 'small server-ahead clock skew is not treated as a future quote');
    const refetched = evaluateSnapshot({ ...snapshot, fetchedAt: context.now.toISOString() });
    assertEqual(refetched.find((entry) => entry.rule.id === 'price')?.observed?.observedAt, snapshot.quote.observedAt, 'refetching unchanged data cannot move its observation timestamp');
    assertEqual(JSON.stringify(refetched.map((entry) => entry.detail)), JSON.stringify(evaluations.map((entry) => entry.detail)), 'a no-change refetch keeps alert explanations stable for notification deduplication');
    const impossibleQuoteDate = evaluateResearchStructuredTriggers({
        ...context,
        now: new Date('2026-03-02T12:00:00.000Z'),
        snapshot: { ...snapshot, fetchedAt: '2026-03-02T12:00:00.000Z', quote: { ...snapshot.quote, observedAt: '2026-02-30T10:45:00.000Z' } },
    });
    assertEqual(impossibleQuoteDate.find((entry) => entry.rule.id === 'price')?.status, 'unavailable', 'an impossible ISO calendar date cannot normalize into a current quote');
    const offsetQuote = evaluateSnapshot({ ...snapshot, quote: { ...snapshot.quote, observedAt: '2026-07-20T18:45:00+08:00' } });
    assertEqual(offsetQuote.find((entry) => entry.rule.id === 'price')?.status, 'matched', 'valid source timestamps with timezone offsets retain their date semantics');

    const oldCloseTimes = ['2026-06-29T20:00:00.000Z', '2026-06-30T20:00:00.000Z', '2026-07-01T20:00:00.000Z'].map((date) => Date.parse(date) / 1_000);
    const yahooQuote = (meta: Record<string, unknown> = {}, timestamps: readonly unknown[] = oldCloseTimes) => parseYahooResearchChart({ chart: { result: [{
        meta: { symbol: 'MSFT', currency: 'USD', regularMarketTime: Date.parse('2026-07-20T10:45:00.000Z') / 1_000, ...meta },
        timestamp: timestamps,
        indicators: { quote: [{ open: [119, null, 120], high: [119, null, 120], low: [119, null, 120], close: [119, null, 120], volume: [10, null, 20] }] },
    }] } });
    const fallbackQuote = yahooQuote();
    assertEqual(fallbackQuote.price, 120, 'the last-close fallback price is preserved');
    assertEqual(fallbackQuote.currency, 'USD', 'the fallback quote retains its provider currency');
    assertEqual(fallbackQuote.observedAt, '2026-07-01T20:00:00.000Z', 'last-close fallback keeps the matching raw timestamp despite a newer metadata clock and missing close');
    assertUnavailableRules({ ...snapshot, quote: { ...snapshot.quote, price: fallbackQuote.price, observedAt: fallbackQuote.observedAt } }, priceDependentRules, 'adapter-to-trigger stale fallback close cannot borrow a fresh metadata clock');
    const undatedFallback = yahooQuote({}, oldCloseTimes.slice(0, 2));
    assertEqual(undatedFallback.price, 120, 'a fallback value remains readable when its date is missing');
    assertEqual(undatedFallback.observedAt, null, 'a missing fallback timestamp remains unknown');
    assertUnavailableRules({ ...snapshot, quote: { ...snapshot.quote, price: undatedFallback.price, observedAt: undatedFallback.observedAt } }, priceDependentRules, 'adapter-to-trigger undated fallback stays unavailable');
    const regularQuote = yahooQuote({ regularMarketPrice: 121 });
    assertEqual(regularQuote.price, 121, 'the regular quote retains precedence over an older close');
    assertEqual(regularQuote.observedAt, '2026-07-20T10:45:00.000Z', 'a regular quote retains its own metadata observation');
    const undatedRegularQuote = yahooQuote({ regularMarketPrice: 121, regularMarketTime: null });
    assertEqual(undatedRegularQuote.observedAt, null, 'a regular quote without metadata time cannot borrow a close timestamp');

    const technicalRules = ['rsi', 'ma50', 'ma200'];
    const oldChart = assertUnavailableRules({ ...snapshot, chart: { ...snapshot.chart, points: [{ ...snapshot.chart.points[0], time: '2026-07-01' }] } }, technicalRules, 'fresh retrieval cannot renew old technical observations');
    assertEqual(oldChart.find((entry) => entry.rule.id === 'price')?.status, 'matched', 'missing fresh technical coverage does not suppress the independently dated quote');
    for (const time of ['invalid-date', '2026-02-30', '2026-07-22']) {
        assertUnavailableRules({ ...snapshot, chart: { ...snapshot.chart, points: [{ ...snapshot.chart.points[0], time }] } }, technicalRules, `unverifiable chart date ${time}`);
    }
    assertUnavailableRules({ ...snapshot, chart: { ...snapshot.chart, points: [] } }, technicalRules, 'summary technicals without chart provenance');
    assertUnavailableRules({ ...snapshot, chart: { ...snapshot.chart, points: [{ ...snapshot.chart.points[0], ma50: null, ma200: null, rsi14: null }] } }, technicalRules, 'summary fallbacks cannot borrow the date of a chart row without matching values');
    assertUnavailableRules({ ...snapshot, technicals: { ...snapshot.technicals, rsi14: 65 } }, ['rsi'], 'a summary technical different from the dated row');
    assertUnavailableRules({ ...snapshot, chart: { ...snapshot.chart, points: [snapshot.chart.points[0], { ...snapshot.chart.points[0], time: '2026-07-19' }] } }, technicalRules, 'unordered chart rows cannot establish the latest technical observation');
    assertUnavailableRules({ ...snapshot, chart: { ...snapshot.chart, points: [snapshot.chart.points[0], snapshot.chart.points[0]] } }, technicalRules, 'duplicate chart dates are ambiguous');
    const mixedDates = evaluateSnapshot({ ...snapshot, chart: { ...snapshot.chart, points: [{ ...snapshot.chart.points[0], time: '2026-07-17' }] } });
    assertEqual(mixedDates.find((entry) => entry.rule.id === 'ma50')?.status, 'matched', 'quote and technical observations need not share a date when both are fresh');
    assertEqual(mixedDates.find((entry) => entry.rule.id === 'ma50')?.detail.includes('daily chart 2026-07-17'), true, 'different quote and technical dates stay explicit');

    for (const reportingPeriod of [null, '2024-01-01', '2027-01-01']) {
        assertUnavailableRules({ ...snapshot, valuation: { ...snapshot.valuation, reportingPeriod } }, ['pe', 'fcf'], `valuation reporting period ${reportingPeriod} cannot be renewed by a fresh quote`);
        assertUnavailableRules({ ...snapshot, fundamentals: { ...snapshot.fundamentals, reportingPeriod } }, ['growth'], `annual growth reporting period ${reportingPeriod}`);
    }
    assertUnavailableRules({ ...snapshot, fetchedAt: '2026-07-22T00:00:00.000Z' }, [...priceDependentRules, 'rsi', 'growth'], 'future retrieval remains independently unverifiable');
    const unchangedSnapshot = JSON.stringify(snapshot);
    evaluateSnapshot(snapshot);
    assertEqual(JSON.stringify(snapshot), unchangedSnapshot, 'trigger evaluation does not rewrite source timestamps or observations');

    const equalityRules = parseResearchStructuredTriggerSet({ version: 1, rules: [
        { ...rules[0], id: 'price-equal', threshold: 120 },
        { ...rules[4], id: 'earnings-equal', threshold: 4 },
        { ...rules[5], id: 'age-equal', threshold: 50 },
    ] });
    const equality = evaluateResearchStructuredTriggers({
        ...context,
        record: { ...record, monitoringRules: { ...record.monitoringRules, structuredTriggers: equalityRules } },
    });
    assertEqual(equality.find((item) => item.rule.id === 'price-equal')?.status, 'not-matched', 'strict above comparison does not match equality');
    assertEqual(equality.find((item) => item.rule.id === 'earnings-equal')?.status, 'matched', 'within-days comparison includes the configured boundary');
    assertEqual(equality.find((item) => item.rule.id === 'age-equal')?.status, 'not-matched', 'age beyond comparison does not match equality');

    const disabled = evaluateResearchStructuredTriggers({
        ...context,
        record: { ...record, monitoringRules: { ...record.monitoringRules, structuredTriggers: { version: 1, migrationState: 'current', rules: [{ ...rules[0], enabled: false }] } } },
    });
    assertEqual(disabled[0]?.status, 'disabled', 'disabled rules never evaluate as matches');
    const missingSnapshot = evaluateResearchStructuredTriggers({
        ...context,
        snapshot: null,
        snapshotStatus: 'unavailable',
        record: { ...record, monitoringRules: { ...record.monitoringRules, structuredTriggers: { version: 1, migrationState: 'current', rules: [rules[0]] } } },
    });
    assertEqual(missingSnapshot[0]?.status, 'unavailable', 'missing current snapshot produces unavailable coverage');
    const staleSnapshot = evaluateResearchStructuredTriggers({
        ...context,
        snapshot: { ...snapshot, fetchedAt: '2026-07-01T00:00:00.000Z' },
        record: { ...record, monitoringRules: { ...record.monitoringRules, structuredTriggers: { version: 1, migrationState: 'current', rules: [rules[1]] } } },
    });
    assertEqual(staleSnapshot[0]?.status, 'unavailable', 'stale current metrics produce unavailable coverage rather than false non-matches');
    const noEvidence = evaluateResearchStructuredTriggers({
        ...context,
        record: { ...record, acceptedEvidence: [], monitoringRules: { ...record.monitoringRules, structuredTriggers: { version: 1, migrationState: 'current', rules: [rules[6]] } } },
    });
    assertEqual(noEvidence[0]?.status, 'unavailable', 'missing dated evidence produces unavailable coverage');
    const degradedFundamental = evaluateResearchStructuredTriggers({
        ...context,
        snapshot: { ...snapshot, fundamentals: { ...snapshot.fundamentals, revenueGrowthPercent: null, source: null }, warnings: ['SEC unavailable'] },
        snapshotStatus: 'degraded',
        record: { ...record, monitoringRules: { ...record.monitoringRules, structuredTriggers: { version: 1, migrationState: 'current', rules: [rules[9]] } } },
    });
    assertEqual(degradedFundamental[0]?.status, 'unavailable', 'provider-degraded fundamental inputs stay unavailable');
    assertEqual(parseResearchStructuredTriggerSet({ version: 1, rules: rules.slice(0, 9) }).rules.some((rule) => rule.id === 'growth'), false, 'rule removal is explicit and preserved by the parser');

    const frozen = appendResearchReview(record, '2026-07-21T12:00:00.000Z');
    const changed = {
        ...record,
        monitoringRules: { ...record.monitoringRules, structuredTriggers: { version: 1 as const, migrationState: 'current' as const, rules: [] } },
    };
    assertEqual(frozen.reviewHistory[0]?.monitoringRules.structuredTriggers.rules.length, 10, 'immutable review history freezes structured monitoring rules');
    assertEqual(changed.monitoringRules.structuredTriggers.rules.length, 0, 'later rule removal does not mutate the frozen review');
    const settingsOnly = prepareStoredResearchRecord(record, parseResearchUpdateInput({
        monitoringRules: changed.monitoringRules,
        whyInterested: 'must not save',
        checklist: { understandBusiness: true },
    }), 'settings');
    assertEqual(settingsOnly.whyInterested, record.whyInterested, 'settings-only trigger save cannot write authored thesis text');
    assertEqual(settingsOnly.checklist.understandBusiness, record.checklist.understandBusiness, 'settings-only trigger save cannot toggle checklist state');
    assertEqual(settingsOnly.decisionJournal.decision, record.decisionJournal.decision, 'settings-only trigger save cannot change the saved decision');
};

const runInboxTests = () => {
    const inputs = [
        { symbol: 'MSFT', market: 'US' as const, targetBuyZone: '$390 - $405', lastReviewedAt: '2026-05-10', acceptedEvidence: [], monitoringRules: defaultResearchMonitoringRules },
        { symbol: '1155', market: 'MY' as const, targetBuyZone: 'RM 110 - RM 115', lastReviewedAt: '2026-07-10', acceptedEvidence: [], monitoringRules: { ...defaultResearchMonitoringRules, rsiBelow: 40 } },
    ];
    const evaluations = [
        { input: inputs[0], state: { price: 380, dailyChangePercent: -2, ma50: 400, ma200: 400, rsi14: 42 }, failed: false, alerts: [], structuredTriggers: [], catalyst: null },
        { input: inputs[1], state: { price: 116, dailyChangePercent: 1, ma50: 120, ma200: 100, rsi14: 35 }, failed: false, alerts: [], structuredTriggers: [], catalyst: null },
    ];
    const catalysts = new Map([['MSFT', {
        date: '2026-07-22', type: 'earnings' as const, timing: 'after-hours' as const,
        fiscalQuarterEnding: 'Jun/2026', epsForecast: '3.12', source: 'Nasdaq earnings calendar' as const,
    }]]);
    const items = buildResearchInboxItems({ inputs, evaluations, catalysts, now: new Date('2026-07-15T12:00:00.000Z') });
    assertEqual(items.some((item) => item.kind === 'risk' && item.urgency === 'action'), true, 'inbox preserves actionable risk conditions');
    assertEqual(items.some((item) => item.kind === 'catalyst' && item.eventDate === '2026-07-22'), true, 'inbox includes dated earnings catalysts');
    assertEqual(items.some((item) => item.kind === 'stale' && item.symbol === 'MSFT'), true, 'inbox flags reviews older than thirty days');
    assertEqual(items.some((item) => item.title === 'Below 50-day average'), false, 'inbox excludes low-priority watch noise');
    assertEqual(items.some((item) => item.symbol === '1155' && item.title === 'RSI below 40'), true, 'inbox evaluates a custom RSI threshold');
    assertEqual(items.find((item) => item.title === 'Below 200-day average')?.proximity, '5.0% below MA200', 'inbox quantifies distance to technical trigger');
    assertEqual(items.find((item) => item.kind === 'stale')?.proximity, '66 days since review', 'inbox derives review age from the saved review date');
    const noReviewItems = buildResearchInboxItems({
        inputs: [{ ...inputs[0]!, lastReviewedAt: null }], evaluations: [], catalysts: new Map(), now: new Date('2026-07-15T12:00:00.000Z'),
    });
    assertEqual(noReviewItems.length, 0, 'a nullable personal-review date cannot create an Inbox stale-age item even with an enabled age rule');
    const nextDayItems = buildResearchInboxItems({ inputs, evaluations, catalysts, now: new Date('2026-07-16T12:00:00.000Z') });
    assertEqual(nextDayItems.find((item) => item.kind === 'stale')?.proximity, '67 days since review', 'inbox review age advances automatically with the generated date');
    assertEqual(items.find((item) => item.kind === 'catalyst')?.proximity, '7 days away', 'inbox quantifies time to catalyst');
    assertEqual(items.findIndex((item) => item.kind === 'stale') < items.findIndex((item) => item.kind === 'catalyst'), true, 'inbox keeps action-needed reviews ahead of upcoming catalysts');
    const response = { success: true, data: { generatedAt: '2026-07-15T12:00:00.000Z', monitoredCount: 2, items, warnings: [] } };
    assertEqual(parseResearchInboxResponse(response).items.length, items.length, 'inbox boundary accepts typed items');
    assertThrows(() => parseResearchInboxResponse({ ...response, data: { ...response.data, items: [{ ...items[0], urgency: 'urgent' }] } }), 'inbox boundary rejects unknown urgency');
    assertThrows(() => parseResearchInboxResponse({ ...response, data: { ...response.data, items: [{ ...items[0], proximity: 4 }] } }), 'inbox boundary rejects invalid proximity');

    const snapshot = snapshotInboxItems(items);
    assertEqual(inboxItemChange(items[0], snapshot, true), null, 'unchanged inbox item stays quiet');
    assertEqual(inboxItemChange({ ...items[0], proximity: '4.0% below MA200' }, snapshot, true), '5.0% below MA200 → 4.0% below MA200', 'inbox explains changed trigger distance');
    assertEqual(inboxItemChange(items[0], {}, false), null, 'first browser check establishes a quiet baseline');
    assertEqual(inboxItemChange(items[0], {}, true), 'New since last check', 'later unseen item is called out as new');
    const parsedState = parseInboxState({ seen: { [items[0].id]: inboxItemSignature(items[0]), bad: 2 }, snoozed: { [items[0].id]: '2026-07-16T00:00:00.000Z' }, snapshot, checkedAt: '2026-07-15T12:00:00.000Z' });
    assertEqual(Object.keys(parsedState.seen).length, 1, 'inbox local state drops malformed seen entries');
};

const runCalendarTests = async () => {
    const inputs = parseResearchCalendarInputs([
        {
            symbol: 'MSFT', market: 'US', nextReviewAt: '2026-07-20', lastReviewedAt: '2026-05-10',
            reviewAgeDays: 30, earningsWithinDays: 21,
        },
        {
            symbol: '1155', market: 'MY', nextReviewAt: '2026-08-14', lastReviewedAt: '2026-07-10',
            reviewAgeDays: 30, earningsWithinDays: null,
        },
        {
            symbol: 'NVDA', market: 'US', nextReviewAt: '2026-08-15', lastReviewedAt: '2026-07-15',
            reviewAgeDays: null, earningsWithinDays: 21,
        },
    ]);
    const catalysts = [
        { symbol: 'MSFT', date: '2026-07-22', type: 'earnings' as const, timing: 'after-hours' as const, fiscalQuarterEnding: 'Jun/2026', epsForecast: '3.12', source: 'Nasdaq earnings calendar' as const },
        { symbol: 'MSFT', date: '2026-07-22', type: 'earnings' as const, timing: 'after-hours' as const, fiscalQuarterEnding: 'Jun/2026', epsForecast: '3.12', source: 'Nasdaq earnings calendar' as const },
        { symbol: 'NVDA', date: '2026-08-15', type: 'earnings' as const, timing: 'pre-market' as const, fiscalQuarterEnding: null, epsForecast: null, source: 'Nasdaq earnings calendar' as const },
    ];
    const calendar = buildResearchCalendar({
        inputs, catalysts, now: new Date('2026-07-15T12:00:00.000Z'), rangeDays: 30,
        macroEvents: [],
        warnings: ['Upcoming earnings coverage is temporarily unavailable.'],
    });
    assertEqual(calendar.rangeDays, 30, 'calendar preserves the requested range');
    assertEqual(calendar.timezone, 'UTC', 'calendar exposes the source timezone');
    assertEqual(calendar.events.some((event) => event.type === 'review' && event.sourceDate === '2026-07-20'), true, 'calendar includes scheduled reviews');
    assertEqual(calendar.events.some((event) => event.type === 'earnings' && event.sourceDate === '2026-07-22'), true, 'calendar includes dated earnings');
    assertEqual(calendar.events.filter((event) => event.type === 'earnings' && event.symbol === 'MSFT').length, 1, 'calendar deduplicates repeated provider catalysts');
    assertEqual(calendar.events.some((event) => event.type === 'stale' && event.symbol === 'MSFT' && event.displayDate === '2026-07-15'), true, 'calendar surfaces overdue stale reviews on today');
    assertEqual(calendar.events.find((event) => event.type === 'stale' && event.symbol === 'MSFT')?.sourceDate, '2026-06-09', 'calendar preserves the actual stale deadline');
    assertEqual(calendar.events.some((event) => event.symbol === '1155' && event.sourceDate === '2026-08-14'), true, 'calendar includes the inclusive day-thirty boundary');
    assertEqual(calendar.events.some((event) => event.symbol === 'NVDA' && event.sourceDate === '2026-08-15'), false, 'calendar excludes events beyond the inclusive boundary');
    assertEqual(calendar.events.find((event) => event.type === 'review' && event.symbol === 'MSFT')?.targetHref, '/research?ticker=MSFT&market=US&tab=overview&review=edit', 'scheduled review opens the review workflow');
    assertEqual(calendar.events.find((event) => event.type === 'earnings' && event.symbol === 'MSFT')?.targetHref, '/research?ticker=MSFT&market=US&tab=events', 'earnings opens the Events tab');
    assertEqual(calendar.events.find((event) => event.type === 'stale' && event.symbol === 'MSFT')?.targetHref, '/research?ticker=MSFT&market=US&tab=overview&review=edit', 'stale review opens the review workflow');
    assertEqual(calendar.events.every((event, index) => index === 0 || calendar.events[index - 1]!.displayDate <= event.displayDate), true, 'calendar events are ordered chronologically');
    assertEqual(calendar.warnings.length, 1, 'calendar preserves provider degradation warnings');
    const ninetyDay = buildResearchCalendar({
        inputs: [
            { ...inputs[0]!, symbol: 'DAY90', nextReviewAt: '2026-10-13', reviewAgeDays: null },
            { ...inputs[0]!, symbol: 'DAY91', nextReviewAt: '2026-10-14', reviewAgeDays: null },
        ],
        catalysts: [], macroEvents: [], now: new Date('2026-07-15T12:00:00.000Z'), rangeDays: 90,
    });
    assertEqual(ninetyDay.events.some((event) => event.symbol === 'DAY90'), true, 'calendar includes the inclusive day-ninety boundary');
    assertEqual(ninetyDay.events.some((event) => event.symbol === 'DAY91'), false, 'calendar excludes events beyond the ninety-day boundary');

    const marketFiltered = filterResearchCalendarEvents(calendar.events, { market: 'US', ticker: 'ALL', type: 'ALL' });
    assertEqual(marketFiltered.every((event) => event.market === 'US'), true, 'calendar market filter excludes other markets');
    const tickerFiltered = filterResearchCalendarEvents(calendar.events, { market: 'ALL', ticker: 'MSFT', type: 'earnings' });
    assertEqual(tickerFiltered.length, 1, 'calendar combines ticker and type filters');
    assertEqual(tickerFiltered[0]?.type, 'earnings', 'calendar type filter preserves only the requested event type');

    assertEqual(parseResearchCalendarQuery(new URLSearchParams()).rangeDays, 30, 'calendar query defaults to thirty days');
    assertEqual(parseResearchCalendarQuery(new URLSearchParams('range=90&market=US&ticker=MSFT&type=earnings')).rangeDays, 90, 'calendar query accepts the ninety-day range');
    assertThrows(() => parseResearchCalendarQuery(new URLSearchParams('range=31')), 'calendar query rejects unknown ranges');
    assertThrows(() => parseResearchCalendarQuery(new URLSearchParams('market=EU')), 'calendar query rejects unknown markets');
    assertThrows(() => parseResearchCalendarQuery(new URLSearchParams('ticker=../bad')), 'calendar query rejects unsafe tickers');
    assertThrows(() => parseResearchCalendarQuery(new URLSearchParams('type=dividend')), 'calendar query rejects unknown event types');
    assertEqual(parseResearchCalendarInputs([]).length, 0, 'calendar accepts an empty watchlist so macro dates remain useful');
    assertThrows(() => parseResearchCalendarInputs([inputs[0], inputs[0]]), 'calendar input rejects duplicate listings');
    assertThrows(() => parseResearchCalendarInputs([{ symbol: 'MSFT', market: 'US', nextReviewAt: '20/07/2026', lastReviewedAt: '2026-05-10', reviewAgeDays: 30, earningsWithinDays: 21 }]), 'calendar input rejects malformed review dates');

    const response = parseResearchCalendarResponse({ success: true, data: calendar });
    assertEqual(response.events.length, calendar.events.length, 'calendar client boundary accepts typed events');
    assertThrows(() => parseResearchCalendarResponse({ success: true, data: { ...calendar, timezone: 'local' } }), 'calendar client boundary rejects an unknown timezone');
    assertThrows(() => parseResearchCalendarResponse({ success: true, data: { ...calendar, events: [{ ...calendar.events[0], targetHref: 'https://evil.example' }] } }), 'calendar client boundary rejects an external destination');
    assertThrows(() => parseResearchCalendarResponse({ success: true, data: { ...calendar, events: [{ ...calendar.events[0], targetHref: '/research?ticker=MSFT&market=MY&tab=overview&review=edit' }] } }), 'calendar client boundary rejects destinations for a different market');

    const priorDates = parseResearchCalendarDateState({ 'MSFT:earnings': '2026-07-21', 'MSFT:review': '2026-07-19', bad: '21/07/2026' });
    assertEqual(Object.keys(priorDates).length, 1, 'calendar date state migrates US earnings and drops ambiguous old review dates or malformed entries');
    const changes = calendarDateChanges(priorDates, calendar.events);
    assertEqual(changes[calendar.events.find((event) => event.type === 'earnings')?.id ?? ''], '2026-07-21', 'calendar reports the prior date when a scheduled event changes');
    const nextDates = snapshotResearchCalendarDates(calendar.events);
    assertEqual(nextDates['US:MSFT:earnings'], '2026-07-22', 'calendar snapshots the current date by market, symbol and event type');
    assertEqual(mergeResearchCalendarDateState(priorDates, {}, true)['US:MSFT:earnings'], '2026-07-21', 'degraded calendar refresh preserves missing provider dates');
    assertEqual(mergeResearchCalendarDateState(priorDates, {}, false)['US:MSFT:earnings'], undefined, 'complete calendar refresh removes events that are no longer scheduled');

    const parallelReviews = buildResearchCalendar({
        inputs: parseResearchCalendarInputs([inputs[0], { ...inputs[0]!, symbol: ' msft ', market: 'MY' }]),
        catalysts: [], macroEvents: [], now: new Date('2026-07-15T00:00:00Z'), rangeDays: 30,
    }).events.filter((event) => event.type === 'review');
    const reviewDates = parseResearchCalendarDateState({ 'US:MSFT:review': '2026-07-18', 'MY:MSFT:review': '2026-07-19' });
    const reviewChanges = calendarDateChanges(reviewDates, parallelReviews);
    assertEqual(Object.keys(reviewChanges).length, 2, 'both listings retain a date change for the same review date');
    assertEqual(reviewChanges[parallelReviews.find((event) => event.market === 'US')!.id], '2026-07-18', 'US reads its own prior date');
    assertEqual(reviewChanges[parallelReviews.find((event) => event.market === 'MY')!.id], '2026-07-19', 'MY reads its own prior date');

    const degraded = await getResearchCalendar(
        inputs,
        parseResearchCalendarQuery(new URLSearchParams('range=30')),
        new Date('2026-07-15T12:00:00.000Z'),
        async () => { throw new Error('Nasdaq unavailable'); },
        async () => ({ events: [], warnings: [] }),
    );
    assertEqual(degraded.events.some((event) => event.type === 'review'), true, 'calendar service preserves scheduled reviews when earnings fail');
    assertEqual(degraded.events.some((event) => event.type === 'stale'), true, 'calendar service preserves stale reviews when earnings fail');
    assertEqual(degraded.events.some((event) => event.type === 'earnings'), false, 'calendar service excludes unavailable earnings without inventing dates');
    assertEqual(degraded.warnings[0], 'Upcoming earnings coverage is temporarily unavailable.', 'calendar service explains degraded earnings coverage');

    const fomcEvents = parseFomcCalendarHtml(`
        <h4><a>2026 FOMC Meetings</a></h4>
        <div class="fomc-meeting__month"><strong>July</strong></div>
        <div class="fomc-meeting__date">28-29</div>
        <div class="fomc-meeting__month"><strong>September</strong></div>
        <div class="fomc-meeting__date">15-16*</div>
    `);
    assertEqual(fomcEvents[0]?.date, '2026-07-29', 'FOMC parser uses the scheduled decision day');
    assertEqual(fomcEvents[1]?.detail.includes('economic projections'), true, 'FOMC parser discloses projection meetings');

    const blsEvents = parseBlsCalendarIcs([
        'BEGIN:VCALENDAR',
        'BEGIN:VEVENT',
        'DTSTART;TZID=America/New_York:20260812T083000',
        'SUMMARY:Consumer Price Index for July 2026',
        'URL:https://www.bls.gov/news.release/cpi.nr0.htm',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'DTSTART:20260904T123000Z',
        'SUMMARY:The Employment Situation for August 2026',
        'URL:https://www.bls.gov/news.release/empsit.nr0.htm',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'DTSTART:20260813T123000Z',
        'SUMMARY:Producer Price Index',
        'END:VEVENT',
        'END:VCALENDAR',
    ].join('\r\n'));
    assertEqual(blsEvents.length, 2, 'BLS parser keeps CPI and employment releases only');
    assertEqual(blsEvents[0]?.timeLabel, '08:30 ET', 'BLS parser preserves the official Eastern release time');

    const dosmEvents = parseDosmReleaseCalendar([
        { title_en: 'Consumer Price Index, July 2026', frequency: 'MONTHLY', release_date: '2026-08-21 12:00:00', publication_id: 'cpi_2026-07', publication_type: 'cpi' },
        { title_en: 'Gross Domestic Product, Second Quarter 2026', frequency: 'QUARTERLY', release_date: '2026-08-14 12:00:00', publication_id: 'gdp_2026-q2', publication_type: 'gdp' },
        { title_en: 'Labour Force Survey, June 2026', frequency: 'MONTHLY', release_date: '2026-08-10 12:00:00', publication_id: 'lfs_2026-06', publication_type: 'lfs' },
        { title_en: 'External Trade Statistics', frequency: 'MONTHLY', release_date: '2026-08-19 12:00:00', publication_id: 'trade_2026-07', publication_type: 'trade' },
    ]);
    assertEqual(dosmEvents.length, 3, 'OpenDOSM parser keeps inflation, growth, and employment releases');
    assertEqual(dosmEvents.every((event) => event.market === 'MY'), true, 'OpenDOSM events carry Malaysia market scope');

    const macroEvents = buildResearchMacroEvents({
        inputs,
        events: [...fomcEvents, ...blsEvents, ...dosmEvents],
        now: new Date('2026-07-15T12:00:00.000Z'),
        rangeDays: 90,
    });
    assertEqual(macroEvents.some((event) => event.date === '2026-07-29'), true, 'macro calendar includes dates inside the range');
    assertEqual(macroEvents.some((event) => event.date === '2026-11-01'), false, 'macro calendar excludes dates beyond the range');
    assertEqual(macroEvents.find((event) => event.market === 'US')?.trackedSymbols.join(','), 'MSFT,NVDA', 'macro relevance names same-market tracked symbols');
    assertEqual(macroEvents.find((event) => event.market === 'MY')?.trackedSymbols.join(','), '1155', 'macro relevance does not cross market scope');
    const typedMacroResponse = parseResearchCalendarResponse({ success: true, data: { ...calendar, macroEvents } });
    assertEqual(typedMacroResponse.macroEvents.length, macroEvents.length, 'calendar client boundary accepts typed macro events');
    assertThrows(() => parseResearchCalendarResponse({
        success: true,
        data: { ...calendar, macroEvents: [{ ...macroEvents[0], sourceUrl: 'https://evil.example/calendar' }] },
    }), 'calendar client boundary rejects an untrusted macro source URL');

    const macroDegraded = await getResearchCalendar(
        inputs,
        parseResearchCalendarQuery(new URLSearchParams('range=30')),
        new Date('2026-07-15T12:00:00.000Z'),
        async () => ({ catalysts: new Map(), coverage: 'complete' }),
        async () => { throw new Error('Macro providers unavailable'); },
    );
    assertEqual(macroDegraded.events.some((event) => event.type === 'review'), true, 'calendar service preserves journal dates when macro providers fail');
    assertEqual(macroDegraded.macroEvents.length, 0, 'calendar service does not invent macro dates on provider failure');
    assertEqual(macroDegraded.warnings[0], 'Macro-event coverage is temporarily unavailable.', 'calendar service explains degraded macro coverage');
};

const runResearchStrategyTemplateTests = () => {
    assertEqual(new Set(researchStrategyTemplateIds).size, researchStrategyTemplateIds.length, 'strategy template ids are unique');
    assertEqual(researchStrategyTemplates.length, 6, 'strategy templates include the core lens and five strategy-specific lenses');
    for (const template of researchStrategyTemplates) {
        assertEqual(Object.keys(template.fieldPrompts).length, 7, `${template.id} guides every narrative field`);
        assertEqual(template.evidenceFocus.length >= 3, true, `${template.id} names at least three evidence priorities`);
        assertEqual(Object.values(template.fieldPrompts).every((prompt) => prompt.trim().endsWith('?')), true, `${template.id} guidance remains question-led`);
    }
    assertEqual(getResearchStrategyTemplate('quality-compounder').name, 'Quality compounder', 'strategy template lookup returns the requested lens');
    assertEqual(getResearchStrategyTemplate('unsupported').id, 'core', 'unknown strategy template ids fall back without changing research');
};

const runMarketAlertTests = () => {
    const scoreRule: MarketAlertRule = {
        id: 'score-rule', market: 'US', mode: 'standard', enableSocial: true, condition: 'score-above', threshold: 70, baselineTier: null, createdAt: '2026-07-13T00:00:00.000Z',
    };
    const signal = {
        composite_score: 72,
        tier: 'buy',
        mode: 'standard',
        confidence: { agreement_pct: 64 },
        metadata: { market: 'US', signal_quality: { freshness: 'fresh' }, score_delta: { delta: 4 } },
    };
    const parsed = parseMarketAlertRules([
        scoreRule,
        { id: 2 },
        { ...scoreRule, id: 'invalid-daily', condition: 'daily-move', threshold: 0 },
        { ...scoreRule, id: 'missing-tier-baseline', condition: 'tier-change', threshold: null, baselineTier: null },
    ]);
    assertEqual(parsed.length, 1, 'market alert parser drops invalid stored rules');
    assertEqual(evaluateMarketAlert(scoreRule, signal as Parameters<typeof evaluateMarketAlert>[1]).triggered, true, 'score threshold alert triggers at the boundary');
    assertEqual(evaluateMarketAlert({ ...scoreRule, condition: 'daily-move', threshold: 5 }, signal as Parameters<typeof evaluateMarketAlert>[1]).triggered, false, 'daily move alert remains monitoring below threshold');
    const scopedRules = getMarketAlertRulesForBriefing([
        scoreRule,
        { ...scoreRule, id: 'contrarian', mode: 'contrarian' },
        { ...scoreRule, id: 'social-off', enableSocial: false },
        { ...scoreRule, id: 'malaysia', market: 'MY' },
    ], signal as Parameters<typeof evaluateMarketAlert>[1], true);
    assertEqual(scopedRules.map((rule) => rule.id).join(','), 'score-rule', 'market alerts remain scoped to the briefing configuration that created them');
};

const runDiscoveryQualityTests = () => {
    const compounder = scoreDiscoveryQuality({
        revenueGrowthPercent: 18, grossMarginPercent: 55, operatingMarginPercent: 24,
        freeCashFlow: 4_000_000_000, debt: 2_000_000_000, cash: 5_000_000_000, shareChangePercent: -1,
    }, 82);
    assertEqual(compounder.score, 100, 'all six funded quality rules retain their points');
    assertEqual(compounder.coverage.availableCount, 7, 'cash and debt count as separate observations');
    assertEqual(compounder.category, 'quality compounder', 'strong trend and quality classify as compounder');

    const unsupported = scoreDiscoveryQuality({
        revenueGrowthPercent: -12, grossMarginPercent: 8, operatingMarginPercent: -15,
        freeCashFlow: -500_000_000, debt: 3_000_000_000, cash: 100_000_000, shareChangePercent: 18,
    }, 90);
    assertEqual(unsupported.category, 'fundamentally unsupported', 'weak fundamentals reject momentum-only narrative');
    assertEqual(unsupported.score, 5, 'weak fundamentals receive only the observed gross-margin points');
    assertEqual(scoreDiscoveryQuality({
        revenueGrowthPercent: 250, grossMarginPercent: 45, operatingMarginPercent: 20,
        freeCashFlow: 2_000_000_000, debt: 2_000_000_000, cash: 3_000_000_000, shareChangePercent: 0,
    }, 85).category, 'cyclical acceleration', 'extraordinary comparisons do not masquerade as compounders');

    const empty = parseSecCompanyFacts({ facts: { 'us-gaap': {} } });
    const absent = scoreDiscoveryQuality(empty, 80);
    assertEqual(absent.score, null, 'an empty successful SEC response has no quality score');
    assertEqual(absent.category, 'unconfirmed', 'empty fundamentals remain unconfirmed');
    assertEqual(absent.coverage.availableCount, 0, 'no observed inputs');
    assertEqual(absent.coverage.checks.length, 7, 'all missing inputs disclosed');
    assertEqual(absent.coverage.checks.every(check => check.value === null && check.missingReason && !check.reportingPeriods.length), true, 'missing checks have reasons and no invented periods');
    const unavailable = scoreDiscoveryQuality(null, 80);
    assertEqual(unavailable.coverage.checks.every(check => check.missingReason === 'SEC fundamentals unavailable.'), true, 'provider failure is distinct from missing reported metrics');
    const cashOnly = scoreDiscoveryQuality({ ...empty, cash: 0 }, 80);
    assertEqual(cashOnly.coverage.availableCount, 1, 'reported zero cash is observed');
    assertEqual(cashOnly.score, null, 'cash alone cannot measure the balance rule');
    const zero = scoreDiscoveryQuality({ ...empty, operatingMarginPercent: 0 }, 80);
    assertEqual(zero.score, 0, 'an evaluated zero-point rule is measured zero');
    assertEqual(zero.coverage.checks.find(check => check.key === 'operatingMarginPercent')?.value, 0, 'zero margin retained');
    const growing = { ...empty, revenueGrowthPercent: 15, freeCashFlow: 1 };
    const partial = scoreDiscoveryQuality(growing, 80);
    assertEqual(partial.score, 45, 'two observed inputs retain fixed points without rescaling');
    assertEqual(partial.category, 'momentum only', 'an unknown operating margin cannot establish turnaround');
    for (const margin of [-3, 0]) {
        const turnaround = scoreDiscoveryQuality({ ...growing, operatingMarginPercent: margin }, 80);
        assertEqual(turnaround.category, 'turnaround', 'turnaround requires an observed nonpositive margin');
        assertEqual(turnaround.coverage.availableCount, 3, 'signed and zero margins counted');
    }
    assertEqual(scoreDiscoveryQuality({ ...empty, freeCashFlow: -1 }, 80).category, 'momentum only', 'a negative cash flow alone cannot establish an overall score below 25');
};

const runSecCompanyFactsTests = () => {
    const annual = (start: string, end: string, val: number, filed: string) => ({ start, end, val, filed, form: '10-K', fp: 'FY' });
    const usd = (...entries: unknown[]) => ({ units: { USD: entries } });
    const company = (facts: Record<string, unknown>) => ({ facts: { 'us-gaap': facts } });
    const tower = (val: number) => ({ ...annual('2025-01-01', '2025-12-31', val, '2026-02-24'), accn: '0001053507-26-000035' });
    const towerFacts = company({
        RevenueFromContractWithCustomerExcludingAssessedTax: usd(tower(935_900_000)),
        Revenues: usd(tower(10_644_600_000), { ...tower(10_127_200_000), start: '2024-01-01', end: '2024-12-31' }),
        OperatingIncomeLoss: usd(tower(4_845_800_000)),
        ProfitLoss: usd(tower(2_628_500_000)),
        NetIncomeLossAvailableToCommonStockholdersBasic: usd(tower(2_529_500_000)),
        NetIncomeLossAvailableToCommonStockholdersDiluted: usd(tower(2_529_500_000)),
    });
    const towerResult = parseSecCompanyFacts(towerFacts);
    assertEqual(towerResult.annualRevenue, 10_644_600_000, 'total revenue includes leasing revenue outside customer contracts');
    assertEqual(towerResult.annualNetIncome, 2_529_500_000, 'reported common earnings outrank consolidated profit');
    assertEqual(towerResult.operatingMarginPercent, 45.5, 'operating margin uses total revenue');
    assertEqual(towerResult.revenueGrowthPercent, 5.1, 'growth uses consolidated comparatives');

    const cyber = (val: number) => ({ ...annual('2025-02-01', '2026-01-31', val, '2026-03-05'), accn: '0001535527-26-000010' });
    const cyberFacts = company({
        RevenueFromContractWithCustomerIncludingAssessedTax: usd(cyber(4_812_005_000)),
        Revenues: usd({ ...cyber(99), dimensions: { segment: 'services' } }, { ...cyber(99), start: '2025-11-01' },
            { ...cyber(99), start: '2024-02-01' }, { ...cyber(99), filed: '2026-01-30' }, { ...cyber(99), fp: 'Q4' }),
        NetIncomeLoss: usd(cyber(-162_502_000)),
        ProfitLoss: usd(cyber(-161_165_000)),
        NetCashProvidedByUsedInOperatingActivities: usd(cyber(1_612_349_000)),
        PaymentsToAcquirePropertyPlantAndEquipment: usd(cyber(302_108_000)),
    });
    const cyberResult = parseSecCompanyFacts(cyberFacts);
    assertEqual(cyberResult.reportingPeriod, '2026-01-31', 'tax-inclusive revenue anchors the non-calendar fiscal year');
    assertEqual(cyberResult.history[0].annualNetIncome, -162_502_000, 'history retains the parent loss');
    assertEqual(cyberResult.freeCashFlow, 1_310_241_000, 'aligned operating cash less PP&E');
    const multiples = calculateValuation({ ...cyberResult, price: 100, shares: 100_000_000, netCash: null });
    assertEqual(multiples.priceSales, 2.08, 'tax-inclusive sales support P/S with valid market cap inputs');
    assertEqual(multiples.priceEarnings, null, 'a loss cannot support positive P/E');
    for (const [facts, cik, concept] of [
        [towerFacts, '0001053507', 'Revenues'],
        [cyberFacts, '0001535527', 'RevenueFromContractWithCustomerIncludingAssessedTax'],
    ] as const) {
        const current = parseSecCompanyFacts(facts);
        const observation = buildHistoricalValuationReport({
            symbol: 'EXAMPLE', market: 'US', cik, companyName: null, companyFacts: facts, chartPayload: null,
        }).observations[0];
        assertEqual(observation.facts[0].concept, concept, 'historical evidence names the selected revenue tag');
        assertEqual(observation.annualRevenue, current.annualRevenue, 'consistent filing revenue across adapters');
        assertEqual(observation.annualNetIncome, current.annualNetIncome, 'consistent filing earnings across adapters');
        assertEqual(observation.freeCashFlow, current.freeCashFlow, 'consistent cash flow across adapters');
    }

    const bank = parseSecCompanyFacts(company({
        RevenuesNetOfInterestExpense: usd(tower(100)),
        NetIncomeLoss: usd(tower(15)),
        NetIncomeLossAvailableToCommonStockholdersBasic: usd(tower(12)),
        NetIncomeLossAvailableToCommonStockholdersDiluted: usd(tower(11)),
        NetCashProvidedByUsedInOperatingActivities: usd(tower(10)),
        PaymentsToAcquireProductiveAssets: usd(tower(6)),
    }));
    assertEqual(bank.annualRevenue, 100, 'net revenues after interest expense are supported');
    assertEqual(bank.annualNetIncome, 12, 'use reported common earnings before hypothetical conversion adjustments');
    assertEqual(parseSecCompanyFacts(company({ Revenues: usd(tower(90)), ProfitLoss: usd(tower(20)) })).annualNetIncome,
        null, 'missing outside income does not establish that consolidated earnings are attributable');
    assertEqual(parseSecCompanyFacts(company({ Revenues: usd(tower(90)),
        NetIncomeLossAvailableToCommonStockholdersDiluted: usd(tower(20)) })).annualNetIncome,
    null, 'a diluted numerator alone cannot establish reported common earnings');
    assertEqual(bank.freeCashFlow, 4, 'productive asset purchases support capex when PP&E is absent');
    const amended = { ...tower(200), filed: '2026-03-01', form: '10-K/A', accn: '0001053507-26-000036' };
    const revised = parseSecCompanyFacts(company({
        Revenues: usd(amended, tower(100)),
        NetIncomeLoss: usd({ ...amended, val: 30, start: '2025-02-01' }, tower(15)),
        OperatingIncomeLoss: usd(tower(10)),
        GrossProfit: usd({ ...amended, val: 70, segment: 'business' }),
        NetCashProvidedByUsedInOperatingActivities: usd(amended),
        PaymentsToAcquirePropertyPlantAndEquipment: usd(tower(6)),
    }));
    assertEqual(revised.annualRevenue, 200, 'a later amendment supersedes the original filing');
    assertEqual(revised.annualNetIncome, null, 'neither a different fiscal start nor an older accession can fill a gap');
    assertEqual(revised.operatingMarginPercent, null, 'margins do not mix filings');
    assertEqual(revised.grossMarginPercent, null, 'segment gross profit cannot supply a consolidated margin');
    assertEqual(revised.freeCashFlow, null, 'do not mix cash inputs from different accessions');
    assertEqual(parseSecCompanyFacts(company({ Revenues: usd(tower(90), tower(100)) })).annualRevenue, null,
        'conflicting same-context values fail closed');
    assertEqual(parseSecCompanyFacts(company({ Revenues: usd(tower(90)), ProfitLoss: usd(tower(20)),
        NetIncomeLossAttributableToNoncontrollingInterest: usd(tower(1)) })).annualNetIncome, null,
        'profit including known outside interests cannot stand in for common earnings');
    // Mastercard FY2025 Note 4 explicitly reports $14,968m as the EPS numerator.
    const epsFact = (val: number) => ({ ...tower(val), accn: '0001141391-26-000013', filed: '2026-02-11' });
    const epsContext = {
        Revenues: usd(epsFact(32_791_000_000)), ProfitLoss: usd(epsFact(14_968_000_000)),
        NetIncomeLossAttributableToNoncontrollingInterest: usd(epsFact(21_000_000)),
        EarningsPerShareBasic: { units: { 'USD/shares': [epsFact(16.54)] } },
        EarningsPerShareDiluted: { units: { 'USD/shares': [epsFact(16.52)] } },
        WeightedAverageNumberOfSharesOutstandingBasic: { units: { shares: [epsFact(905_000_000)] } },
        WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: [epsFact(906_000_000)] } },
    };
    assertEqual(parseSecCompanyFacts(company(epsContext)).annualNetIncome, 14_968_000_000,
        'both reported EPS figures confirm the original profit amount');
    assertEqual(parseSecCompanyFacts(company({ ...epsContext, NetIncomeLossAttributableToNoncontrollingInterest: undefined })).annualNetIncome,
        14_968_000_000, 'both EPS figures remain mandatory when outside income is absent');
    for (const invalid of [
        { EarningsPerShareBasic: { units: { 'USD/shares': [epsFact(16.53)] } } },
        { EarningsPerShareDiluted: { units: { 'USD/shares': [{ ...epsFact(16.52), start: '2025-02-01' }] } } },
        { EarningsPerShareDiluted: { units: { 'USD/shares': [{ ...epsFact(16.52), accn: '0001141391-26-000014' }] } } },
        { WeightedAverageNumberOfSharesOutstandingBasic: { units: { shares: [{ ...epsFact(905_000_000), segment: 'A' }] } } },
        { NetIncomeLossAttributableToNoncontrollingInterest: usd(epsFact(100_000)) },
    ]) assertEqual(parseSecCompanyFacts(company({ ...epsContext, ...invalid })).annualNetIncome, null,
        'inconsistent, mismatched or ambiguous earnings evidence cannot verify consolidated profit');
    const sourceUrl = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json';
    const parsed = parseSecCompanyFacts({ facts: { 'us-gaap': {
        RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [annual('2021-02-01', '2022-01-30', 26_914, '2022-03-18')] } },
        Revenues: { units: { USD: [
            annual('2024-01-29', '2025-01-26', 130_497, '2025-02-26'),
            annual('2025-01-27', '2026-01-25', 215_938, '2026-02-25'),
        ] } },
        OperatingIncomeLoss: { units: { USD: [annual('2025-01-27', '2026-01-25', 130_387, '2026-02-25')] } },
    } } }, sourceUrl);
    assertEqual(parsed.annualRevenue, 215_938, 'latest revenue survives an SEC concept-name transition');
    assertEqual(parsed.history.every(period => period.sourceUrl === sourceUrl), true, 'each annual row retains its SEC company facts source');
    assertEqual(parsed.revenueGrowthPercent, 65.5, 'growth compares the two latest periods across revenue concepts');
    const qualityChecks = scoreDiscoveryQuality(parsed, 80).coverage.checks;
    assertEqual(qualityChecks.find(check => check.key === 'revenueGrowthPercent')?.reportingPeriods.join(','), '2025-01-26,2026-01-25', 'growth exposes both actual fiscal ends');
    assertEqual(qualityChecks.find(check => check.key === 'operatingMarginPercent')?.reportingPeriods.join(','), '2026-01-25', 'margin exposes the latest annual revenue period');
    assertEqual(qualityChecks.find(check => check.key === 'cash')?.reportingPeriods.length, 0, 'cash does not borrow an income-statement date');
    assertEqual(parsed.operatingMarginPercent, 60.4, 'margin uses the matching latest revenue concept');
    assertEqual(parsed.history.map((period) => period.reportingPeriod).join(','), '2026-01-25,2025-01-26,2022-01-30', 'SEC history keeps distinct annual periods across concept changes');
    assertEqual(parsed.history[0]?.revenueGrowthPercent, 65.5, 'SEC history calculates period-over-period revenue growth');

    const mismatched = parseSecCompanyFacts({ facts: { 'us-gaap': {
        Revenues: { units: { USD: [
            annual('2023-01-01', '2023-12-31', 1_000, '2024-02-20'),
            annual('2024-01-01', '2024-12-31', 1_200, '2025-02-20'),
        ] } },
        GrossProfit: { units: { USD: [annual('2023-01-01', '2023-12-31', 600, '2024-02-20')] } },
        NetCashProvidedByUsedInOperatingActivities: { units: { USD: [
            annual('2023-01-01', '2023-12-31', 300, '2024-02-20'),
            annual('2024-01-01', '2024-12-31', 400, '2025-02-20'),
        ] } },
        PaymentsToAcquirePropertyPlantAndEquipment: { units: { USD: [annual('2023-01-01', '2023-12-31', 100, '2024-02-20')] } },
        NetIncomeLoss: { units: { USD: [
            annual('2024-01-01', '2024-12-31', 150, '2025-02-20'),
            annual('2024-01-01', '2024-12-31', 140, '2025-06-01'),
        ] } },
    } } });
    assertEqual(mismatched.reportingPeriod, '2024-12-31', 'SEC summary period is the latest annual revenue period');
    assertEqual(mismatched.freeCashFlow, null, 'SEC FCF stays unavailable when latest-period capex is missing instead of borrowing an older year');
    assertEqual(mismatched.history[0]?.cashFlowInputs, undefined, 'A missing input supplies no evidence of a fiscal-period mismatch');
    assertEqual(mismatched.grossMarginPercent, null, 'SEC gross margin stays unavailable when latest-period gross profit is missing');
    assertEqual(mismatched.history[1]?.freeCashFlow, 200, 'SEC history still computes FCF for the year whose inputs match');
    assertEqual(mismatched.annualNetIncome, 140, 'SEC summary uses the latest amended filing for the matching period');
    assertEqual(mismatched.annualCurrencyMismatches, undefined, 'SEC omits supplemental metadata when capex is simply missing');

    const year = (ending: number, value: number) => annual(`${ending}-01-01`, `${ending}-12-31`, value, `${ending + 1}-02-20`);
    const reportedCurrencies = parseSecCompanyFacts({ facts: { 'us-gaap': {
        Revenues: { units: { USD: [year(2025, 1_200), year(2024, 1_000), year(2023, 900)] } },
        NetIncomeLoss: { units: {
            USD: [year(2025, 0)],
            EUR: [year(2026, -50), year(2025, 95), year(2024, 0),
                annual('2027-01-01', '2027-11-31', 99, '2028-02-20'),
                { ...year(2027, 200), form: '10-Q' }],
            'EUR/shares': [year(2027, 300)],
        } },
        ProfitLoss: { units: { EUR: [annual('2026-01-01', '2026-12-31', -80, '2027-06-20')] } },
        NetCashProvidedByUsedInOperatingActivities: { units: {
            USD: [year(2025, 300), year(2024, 100)], EUR: [year(2026, 10), year(2025, 30), year(2023, 40), year(2022, 70)],
        } },
        PaymentsToAcquirePropertyPlantAndEquipment: { units: {
            USD: [year(2025, 300)],
            EUR: [year(2026, 30), year(2025, 10), year(2024, 50), annual('2023-02-01', '2023-12-31', 50, '2024-02-20'), year(2022, 70)],
        } },
    } } }, sourceUrl);
    assertEqual(reportedCurrencies.reportingPeriod, '2025-12-31', 'non-USD annual values do not change the SEC valuation period');
    assertEqual(reportedCurrencies.annualNetIncome, 0, 'a reported USD zero takes precedence over a foreign-currency income value');
    assertEqual(reportedCurrencies.freeCashFlow, 0, 'a reported USD cash-flow zero takes precedence over a foreign-currency cash-flow value');
    assertEqual(reportedCurrencies.history[1]?.freeCashFlow, null, 'cash flow components in different currencies do not affect normalized history');
    assertEqual(reportedCurrencies.history[1]?.cashFlowInputs, undefined, 'Cash flow components in different currencies do not form a USD input pair');
    assertEqual(JSON.stringify(reportedCurrencies.annualCurrencyMismatches), JSON.stringify([
        { reportingPeriod: '2026-12-31', field: 'annualNetIncome', currency: 'EUR', value: -80, sourceUrl },
        { reportingPeriod: '2026-12-31', field: 'freeCashFlow', currency: 'EUR', value: -20, sourceUrl,
            cashFlowInputs: { operatingStart: '2026-01-01', capitalStart: '2026-01-01', operatingCashFlow: 10, capitalExpenditure: 30 } },
        { reportingPeriod: '2024-12-31', field: 'annualNetIncome', currency: 'EUR', value: 0, sourceUrl },
        { reportingPeriod: '2024-12-31', field: 'freeCashFlow', currency: 'EUR', value: null, sourceUrl },
        { reportingPeriod: '2024-12-31', field: 'freeCashFlow', currency: 'USD', value: null, sourceUrl },
        { reportingPeriod: '2022-12-31', field: 'freeCashFlow', currency: 'EUR', value: 0, sourceUrl,
            cashFlowInputs: { operatingStart: '2022-01-01', capitalStart: '2022-01-01', operatingCashFlow: 70, capitalExpenditure: 70 } },
    ]), 'SEC keeps foreign-only fiscal ends and signed or zero amounts, records split cash-flow units without a value, and rejects different dates and nonannual facts');

    const boundedCurrencyHistory = parseSecCompanyFacts({ facts: { 'us-gaap': {
        NetIncomeLoss: { units: { CAD: Array.from({ length: 11 }, (_, index) => year(2016 + index, index)) } },
    } } });
    assertEqual(boundedCurrencyHistory.annualCurrencyMismatches?.length, 10, 'SEC bounds supplemental observations independently of normalized history');
    assertEqual(boundedCurrencyHistory.annualCurrencyMismatches?.at(-1)?.reportingPeriod, '2017-12-31', 'SEC keeps the ten newest supplemental observations');
    assertEqual(boundedCurrencyHistory.annualCurrencyMismatches?.[0]?.sourceUrl, undefined, 'SEC omits a source URL when not supplied');

    const { history: yahoo, annualCurrencyMismatches } = parseYahooFundamentalTimeseries({
        timeseries: {
            result: [
                {
                    meta: { symbol: ['1155.KL'], type: ['annualTotalRevenue'] },
                    annualTotalRevenue: [
                        { asOfDate: '2023-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 25_999_633_000 } },
                        { asOfDate: '2024-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 28_041_657_000 } },
                    ],
                },
                {
                    meta: { symbol: ['1155.KL'], type: ['annualNetIncome'] },
                    annualNetIncome: [
                        { asOfDate: '2023-12-31', periodType: '12M', currencyCode: 'USD', reportedValue: { raw: 500 } },
                        { asOfDate: '2023-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 9_349_780_000 } },
                        { asOfDate: '2024-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 10_088_673_000 } },
                    ],
                },
                {
                    meta: { symbol: ['1155.KL'], type: ['annualFreeCashFlow'] },
                    annualFreeCashFlow: [
                        { asOfDate: '2025-12-31', periodType: '12M', currencyCode: 'EUR', reportedValue: { raw: -999 } },
                        { asOfDate: '2024-12-31', periodType: '12M', currencyCode: 'USD', reportedValue: { raw: 0 } },
                    ],
                },
                {
                    meta: { symbol: ['1155.KL'], type: ['annualDilutedAverageShares'] },
                    annualDilutedAverageShares: [
                        { asOfDate: '2023-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 12_056_164_000 } },
                        { asOfDate: '2024-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 12_066_347_327 } },
                    ],
                },
            ],
            error: null,
        },
    }, 'MYR');
    assertEqual(yahoo.length, 2, 'Yahoo fundamentals combine metric series into annual periods');
    assertEqual(yahoo[0]?.reportingPeriod, '2024-12-31', 'Yahoo fundamentals sort the latest annual period first');
    assertEqual(yahoo[0]?.revenueGrowthPercent, 7.9, 'Yahoo fundamentals calculate annual revenue growth');
    assertEqual(yahoo[0]?.shareChangePercent, 0.1, 'Yahoo fundamentals calculate annual share-count change');
    assertEqual(yahoo[0]?.grossMarginPercent, null, 'Yahoo fundamentals preserve unavailable Malaysia metrics');
    assertEqual(JSON.stringify(annualCurrencyMismatches), JSON.stringify([
        { reportingPeriod: '2025-12-31', field: 'freeCashFlow', currency: 'EUR', value: -999 },
        { reportingPeriod: '2024-12-31', field: 'freeCashFlow', currency: 'USD', value: 0 },
    ]), 'currency gaps keep signed and zero amounts and their fiscal dates even without a compatible record');
    assertEqual(yahoo[0]?.freeCashFlow, null, 'incompatible cash flow is never reported as zero');
    const datedSharesPayload = {
        timeseries: { result: [
            { meta: { symbol: ['5347.KL'], type: ['annualOrdinarySharesNumber'] }, annualOrdinarySharesNumber: [
                { asOfDate: '2025-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 5_800_000_000 } },
            ] },
            { meta: { symbol: ['5347.KL'], type: ['quarterlyOrdinarySharesNumber'] }, quarterlyOrdinarySharesNumber: [
                { asOfDate: '2026-06-30', periodType: '3M', currencyCode: 'MYR', reportedValue: { raw: 5_829_142_171 } },
                { asOfDate: '2027-06-30', periodType: '3M', currencyCode: 'MYR', reportedValue: { raw: 6_000_000_000 } },
            ] },
            { meta: { symbol: ['5347.KL'], type: ['annualDilutedAverageShares'] }, annualDilutedAverageShares: [
                { asOfDate: '2026-09-30', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 9_000_000_000 } },
            ] },
            { meta: { symbol: ['5347.KL'], type: ['quarterlyOrdinarySharesNumber'] }, quarterlyOrdinarySharesNumber: [
                { asOfDate: '2026-09-30', periodType: 'USD', reportedValue: { raw: 7_000_000_000 } },
            ] },
        ] },
    };
    assertEqual(parseYahooDatedOrdinaryShares(datedSharesPayload, '5347.KL', 'MYR', new Date('2026-10-22T00:00:00Z'))?.count, 5_829_142_171, 'dated MY ordinary shares use the raw MYR-coded provider count and ignore diluted averages, future dates, and mismatched currencies');
    assertEqual(parseYahooDatedOrdinaryShares(datedSharesPayload, '1155.KL', 'MYR', new Date('2026-10-22T00:00:00Z')), null, 'ordinary share series for a different symbol are rejected');
    const conflictingSameDate = [
        { meta: { symbol: ['5347.KL'], type: ['annualOrdinarySharesNumber'] }, annualOrdinarySharesNumber: [
            { asOfDate: '2025-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 5_800_000_000 } },
            { asOfDate: '2026-06-30', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 5_829_142_171 } },
        ] },
        { meta: { symbol: ['5347.KL'], type: ['quarterlyOrdinarySharesNumber'] }, quarterlyOrdinarySharesNumber: [
            { asOfDate: '2026-06-30', periodType: '3M', currencyCode: 'MYR', reportedValue: { raw: 5_800_000_000 } },
        ] },
    ];
    for (const result of [conflictingSameDate, [...conflictingSameDate].reverse()]) {
        assertEqual(parseYahooDatedOrdinaryShares({ timeseries: { result } }, '5347.KL', 'MYR', new Date('2026-10-22T00:00:00Z')), null, 'conflicting same-date ordinary counts are withheld regardless of series order instead of falling back to older counts');
    }
    const duplicateSameCount = { timeseries: { result: [
        { meta: { symbol: ['5347.KL'], type: ['annualOrdinarySharesNumber'] }, annualOrdinarySharesNumber: [
            { asOfDate: '2025-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 5_800_000_000 } },
            { asOfDate: '2026-06-30', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw: 5_829_142_171 } },
        ] },
        { meta: { symbol: ['5347.KL'], type: ['quarterlyOrdinarySharesNumber'] }, quarterlyOrdinarySharesNumber: [
            { asOfDate: '2026-06-30', periodType: '3M', currencyCode: 'MYR', reportedValue: { raw: 5_829_142_171 } },
        ] },
    ] } };
    assertEqual(parseYahooDatedOrdinaryShares(duplicateSameCount, '5347.KL', 'MYR', new Date('2026-10-22T00:00:00Z'))?.count, 5_829_142_171, 'equal same-date ordinary counts remain usable');
    assertEqual(parseYahooDatedOrdinaryShares({ timeseries: { result: [{ meta: { symbol: ['5347.KL'], type: ['quarterlyOrdinarySharesNumber'] }, quarterlyOrdinarySharesNumber: [
        { asOfDate: '2026-06-30', periodType: '3M', currencyCode: 'shares', reportedValue: { raw: 0.5 } },
    ] }] } }, '5347.KL', 'MYR', new Date('2026-10-22T00:00:00Z')), null, 'fractional share totals are rejected');
    assertThrows(() => parseYahooFundamentalTimeseries({ timeseries: { result: [{ bad: true }] } }, 'MYR'), 'Yahoo fundamentals reject malformed provider entries');
};

const runDiscoveryHistoryTests = () => {
    const scanScope = { market: 'US', universe: ['MU', 'NVDA'], rankingVersion: DISCOVERY_RANKING_VERSION } as const;
    const snapshots = [
        { generatedAt: '2026-07-11T10:00:00.000Z', scanScope, candidates: [{ symbol: 'MU', rank: 4, discoveryScore: 72, price: 100 }] },
        { generatedAt: '2026-07-05T10:00:00.000Z', scanScope, candidates: [{ symbol: 'MU', rank: 8, discoveryScore: 64, price: 80 }] },
    ];
    const signals = calculateHistorySignals('MU', 82, 2, '2026-07-12T10:00:00.000Z', scanScope, snapshots);
    assertEqual(signals.scoreChange1Day, 10, 'one-day score delta uses the nearest prior snapshot');
    assertEqual(signals.scoreChange1Week, 18, 'one-week score delta uses the nearest prior snapshot');
    assertEqual(signals.rankChange1Week, 6, 'positive rank change means the candidate moved up');
    assertEqual(signals.firstSeenAt, '2026-07-05T10:00:00.000Z', 'first seen date comes from retained history');

    const performance = calculateCohortPerformance('1W', snapshots[1], new Map([['MU', 100], ['NVDA', 200]]));
    assertEqual(performance.averageReturnPercent, 25, 'cohort return compares saved entry price with current price');
    assertEqual(performance.trackedCount, 1, 'cohort performance reports its tracked coverage');
    assertEqual(performance.winnerCount, 1, 'cohort performance counts positive returns');
    const leadersOnly = calculateCohortPerformance('1W', {
        generatedAt: '2026-07-05T10:00:00.000Z',
        candidates: [
            { symbol: 'MU', rank: 10, discoveryScore: 64, price: 80 },
            { symbol: 'NVDA', rank: 11, discoveryScore: 63, price: 100 },
        ],
    }, new Map([['MU', 100], ['NVDA', 200]]));
    assertEqual(leadersOnly.trackedCount, 1, 'forward cohort performance remains limited to saved top-ten leaders');
    assertEqual(leadersOnly.averageReturnPercent, 25, 'contender returns do not alter leader cohort performance');
    assertEqual(sectorRelativeStrength('MU', 30, [
        { symbol: 'MU', momentum3MonthPercent: 30 },
        { symbol: 'NVDA', momentum3MonthPercent: 10 },
        { symbol: 'MSFT', momentum3MonthPercent: 80 },
    ]), 10, 'sector strength compares a ticker only with sector peers');
};

const runDiscoveryOpportunityTests = () => {
    assertEqual(classifyEarlyTrend({
        aboveMa50: true, aboveMa200: true, momentum3MonthPercent: 14,
        momentum6MonthPercent: 22, distanceFromMa50Percent: 3, risk: 'low',
    }), 'emerging', 'controlled breakout near MA50 is an emerging trend');
    assertEqual(classifyEarlyTrend({
        aboveMa50: true, aboveMa200: true, momentum3MonthPercent: 42,
        momentum6MonthPercent: 70, distanceFromMa50Percent: 18, risk: 'moderate',
    }), 'extended', 'large move far above MA50 is already extended');
    assertEqual(classifyValuation({ priceEarnings: 17, priceSales: 3, freeCashFlowYieldPercent: 5.2 }), 'attractive', 'cash-generative low multiple is attractive');
    assertEqual(classifyValuation({ priceEarnings: 17, priceSales: 20, freeCashFlowYieldPercent: -1 }), 'attractive', 'matching P/E preserves the existing OR rule despite conflicting metrics');
    assertEqual(classifyValuation({ priceEarnings: null, priceSales: 2, freeCashFlowYieldPercent: null }), 'expensive', 'P/S alone retains the existing guardrail classification');
    const mixed = discoveryValuationEvidence({ priceEarnings: 17, priceSales: 20, freeCashFlowYieldPercent: -2 });
    assertEqual(mixed.summary, 'Valuation screen match · Mixed evidence', 'conflicting available valuation metrics are disclosed');
    assertEqual(mixed.metrics.map(metric => metric.status).join(','), 'matched,conflicting,conflicting', 'matched and conflicting metrics retain individual statuses');
    assertEqual(mixed.matchedRules.join(','), '0 < P/E ≤ 18×', 'valuation evidence identifies the matching rule');
    const salesOnly = discoveryValuationEvidence({ priceEarnings: null, priceSales: 2, freeCashFlowYieldPercent: null });
    assertEqual(salesOnly.summary, 'Valuation screen match · Partial evidence', 'P/S-only evidence is identified as partial');
    assertEqual(salesOnly.matchedRules.join(','), 'P/S ≤ 15×', 'P/S-only match names its actual threshold');
    assertEqual(discoveryValuationEvidence({ priceEarnings: 18, priceSales: 15, freeCashFlowYieldPercent: 5 }).matchedRules.includes('0 < P/E ≤ 18×'), true, 'P/E equality matches its threshold');
    assertEqual(discoveryValuationEvidence({ priceEarnings: 51, priceSales: 16, freeCashFlowYieldPercent: 2 }).summary, 'No valuation screen match', 'available values outside every threshold report no match');
    assertEqual(discoveryValuationEvidence({ priceEarnings: 51, priceSales: 16, freeCashFlowYieldPercent: 2 }).metrics.map(metric => metric.status).join(','), 'not-matched,not-matched,not-matched', 'each available value outside all screens is identified as not matched');
    assertEqual(discoveryValuationEvidence({ priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null }).summary, 'Valuation evidence unavailable', 'absent valuation evidence is not described as a screen failure');
    assertEqual(classifyValuation({ priceEarnings: 62, priceSales: 22, freeCashFlowYieldPercent: 0.8 }), 'extreme', 'high multiples and low cash yield trigger an extreme guardrail');
    assertEqual(classifyValuation({ priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null }), 'unavailable', 'missing valuation stays unavailable');
};

const runDiscoveryRankingTests = () => {
    const ranked = rankDiscoveryTiers(Array.from({ length: 23 }, (_, index) => ({
        symbol: `T${index + 1}`,
        discoveryScore: 100 - index,
        category: index === 4 ? 'fundamentally unsupported' as const : 'quality compounder' as const,
    })));
    assertEqual(ranked.leaders.length, 10, 'ranking preserves ten high-conviction leaders');
    assertEqual(ranked.contenders.length, 10, 'ranking exposes the next ten eligible candidates');
    assertEqual([...ranked.leaders, ...ranked.contenders].some((candidate) => candidate.symbol === 'T5'), false, 'unsupported candidates do not enter either tier');
    assertEqual(ranked.contenders[0]?.symbol, 'T12', 'contenders continue immediately after eligible leaders');
    assertEqual(describeContender({ category: 'unconfirmed', risk: 'low' }), 'SEC quality not confirmed', 'unconfirmed contender explains missing quality evidence');
    assertEqual(describeContender({ category: 'quality compounder', risk: 'moderate' }), 'Moderate risk deduction', 'moderate-risk contender explains its deduction');
    assertEqual(describeContender({ category: 'quality compounder', risk: 'low' }), 'Lower combined score than current leaders', 'contender reason matches the actual ranking input');
};

const runDiscoveryFilterTests = () => {
    const candidates = [
        { symbol: 'MU', sector: 'Semiconductors', risk: 'low' as const, earlyTrendStage: 'emerging' as const, valuation: { guardrail: 'fair' as const } },
        { symbol: 'AAPL', sector: 'Technology', risk: 'moderate' as const, earlyTrendStage: 'confirmed' as const, valuation: { guardrail: 'expensive' as const } },
        { symbol: 'NVDA', sector: 'Semiconductors', risk: 'moderate' as const, earlyTrendStage: 'extended' as const, valuation: { guardrail: 'extreme' as const } },
    ];
    assertEqual(filterDiscoveryCandidates(candidates, { sector: 'Semiconductors', risk: 'all', stage: 'all', valuation: 'all' }).map((candidate) => candidate.symbol).join(','), 'MU,NVDA', 'sector filter keeps matching discovery candidates');
    assertEqual(filterDiscoveryCandidates(candidates, { sector: 'all', risk: 'moderate', stage: 'confirmed', valuation: 'expensive' }).map((candidate) => candidate.symbol).join(','), 'AAPL', 'discovery filters combine with AND semantics');
    assertEqual(filterDiscoveryCandidates(candidates, { sector: 'all', risk: 'all', stage: 'all', valuation: 'all' }).length, 3, 'all filters preserve the full candidate list');
};

const runPickerTests = () => {
    const candidate = (input: Partial<QualityDiscoveryResult> & Pick<QualityDiscoveryResult, 'symbol' | 'discoveryScore'>): QualityDiscoveryResult => ({
        symbol: input.symbol,
        name: input.name ?? input.symbol,
        price: input.price ?? 100,
        momentum3MonthPercent: 20,
        momentum6MonthPercent: 30,
        distanceFromMa50Percent: 5,
        averageDollarVolume: 100_000_000,
        volumeSpikeRatio: 1.2,
        maxDailyMovePercent: 5,
        annualizedVolatilityPercent: 30,
        aboveMa50: true,
        aboveMa200: true,
        trendScore: input.trendScore ?? input.discoveryScore,
        riskScore: input.riskScore ?? 5,
        risk: input.risk ?? 'low',
        reasons: input.reasons ?? ['Current trend'],
        flags: input.flags ?? [],
        qualityScore: input.qualityScore ?? 80,
        discoveryScore: input.discoveryScore,
        category: input.category ?? 'quality compounder',
        qualityReasons: input.qualityReasons ?? ['Business quality'],
        sector: input.sector ?? 'Technology',
        sectorRelativeStrengthPercent: input.sectorRelativeStrengthPercent ?? 5,
        scoreChange1Day: input.scoreChange1Day ?? null,
        scoreChange1Week: input.scoreChange1Week ?? null,
        scoreChange1Month: input.scoreChange1Month ?? null,
        rankChange1Week: input.rankChange1Week ?? null,
        firstSeenAt: input.firstSeenAt ?? '2026-07-01T00:00:00.000Z',
        earlyTrendStage: input.earlyTrendStage ?? 'confirmed',
        valuation: input.valuation ?? { guardrail: 'fair', priceEarnings: 20, priceSales: 4, freeCashFlowYieldPercent: 4 },
        catalyst: input.catalyst ?? null,
        ownership: input.ownership ?? null,
    });
    const high = candidate({ symbol: 'HIGH', discoveryScore: 84, sector: 'Technology' });
    const moderate = candidate({ symbol: 'MOD', discoveryScore: 78, risk: 'moderate', riskScore: 20, sector: 'Technology' });
    const low = candidate({ symbol: 'LOW', discoveryScore: 65 });
    const data = { candidates: [moderate, high], contenders: [low] };
    const balanced = {
        horizon: '1M',
        riskProfile: 'balanced',
        minimumScore: 70,
        pickCount: 3,
        maximumPerSector: 3,
        excludeSavedSymbols: false,
    } as const;
    assertEqual(selectPickerCandidates(data, balanced).map((item) => item.symbol).join(','), 'HIGH,MOD', 'picker sorts eligible current candidates by Discovery score');
    const baselineTrace = explainPickerSelection(data, balanced);
    assertEqual(
        JSON.stringify(baselineTrace.selected),
        JSON.stringify(selectPickerCandidates(data, balanced)),
        'picker explanation preserves the existing selected candidates and order',
    );
    assertEqual(
        JSON.stringify(baselineTrace.counts),
        JSON.stringify({ scanned: 3, policyEligible: 3, riskScoreEligible: 2, diversificationEligible: 2, shortlisted: 2 }),
        'picker explanation reports conserved funnel counts',
    );
    assertEqual(
        baselineTrace.decisions.length,
        3,
        'picker explanation represents every unique input symbol exactly once',
    );
    assertEqual(
        Object.values(baselineTrace.exclusionCounts).reduce((sum, count) => sum + count, 0),
        baselineTrace.decisions.filter((decision) => decision.outcome === 'excluded').length,
        'picker explanation exclusion counts match excluded decisions',
    );
    assertEqual(
        JSON.stringify(explainPickerSelection(data, balanced)),
        JSON.stringify(baselineTrace),
        'picker explanation is deterministic for identical inputs',
    );
    assertEqual(selectPickerCandidates(data, { ...balanced, riskProfile: 'conservative' }).map((item) => item.symbol).join(','), 'HIGH', 'conservative picker excludes moderate risk');
    assertEqual(selectPickerCandidates(data, { ...balanced, minimumScore: 80 }).map((item) => item.symbol).join(','), 'HIGH', 'picker enforces the configured minimum score');
    assertEqual(selectPickerCandidates(data, { ...balanced, maximumPerSector: 1 }).map((item) => item.symbol).join(','), 'HIGH', 'picker enforces the configured sector cap');
    assertEqual(selectPickerCandidates(data, { ...balanced, excludeSavedSymbols: true }, { savedSymbols: ['HIGH'] }).map((item) => item.symbol).join(','), 'MOD', 'picker can exclude existing research symbols');
    assertEqual(selectPickerCandidates(data, balanced)[0]?.outlook, 'Strong current setup', 'picker outlook remains descriptive of the current score');
    const policyRanked = selectPickerCandidates({
        candidates: [
            candidate({ symbol: 'TREND', discoveryScore: 82, qualityScore: 40, sector: 'Technology' }),
            candidate({ symbol: 'QUALITY', discoveryScore: 78, qualityScore: 100, sector: 'Healthcare' }),
        ],
        contenders: [],
    }, balanced, {
        policy: {
            sectors: [],
            minimumDollarVolume: 20_000_000,
            maximumRisk: 'moderate',
            excludeExtremeValuation: false,
            preferences: ['quality'],
        },
    });
    assertEqual(policyRanked.map((item) => item.symbol).join(','), 'QUALITY,TREND', 'picker reuses the transparent Discovery policy rank');
    assertEqual(policyRanked[0]?.policyAdjustment, 5, 'picker exposes the policy adjustment used for selection');
    assertEqual(
        JSON.stringify(buildPickerCandidateBrief(policyRanked[0])),
        JSON.stringify({
            support: 'Business quality',
            riskOrUnknown: 'No principal risk is identified by this bounded scan; complete Research before acting.',
            evidenceStatus: 'confirmed',
        }),
        'picker brief chooses one bounded support, one risk or unknown, and confirmed coverage',
    );
    const partialBrief = buildPickerCandidateBrief({
        ...policyRanked[0],
        qualityScore: null,
        qualityReasons: [],
        reasons: ['Above 50- and 200-day averages'],
        risk: 'moderate',
    });
    assertEqual(
        JSON.stringify(partialBrief),
        JSON.stringify({
            support: 'Above 50- and 200-day averages',
            riskOrUnknown: 'Current risk is moderate.',
            evidenceStatus: 'partial',
        }),
        'picker brief keeps partial evidence and the principal bounded risk explicit',
    );
    const unconfirmedBrief = buildPickerCandidateBrief({
        ...policyRanked[0],
        qualityScore: null,
        qualityReasons: [],
        reasons: [],
        valuation: { guardrail: 'unavailable', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null },
    });
    assertEqual(unconfirmedBrief.evidenceStatus, 'unconfirmed', 'picker brief identifies unconfirmed quality and valuation coverage');
    assertEqual(unconfirmedBrief.riskOrUnknown, 'Valuation evidence is unavailable.', 'picker brief emits one explicit unavailable-evidence statement');

    const traceCandidates = [
        candidate({ symbol: 'SELECT_A', discoveryScore: 99, sector: 'Technology' }),
        candidate({ symbol: 'SELECT_B', discoveryScore: 98, sector: 'Healthcare' }),
        candidate({ symbol: 'SELECT_C', discoveryScore: 97, sector: 'Financials' }),
        candidate({ symbol: 'CUTOFF', discoveryScore: 96, sector: 'Industrials' }),
        candidate({ symbol: 'SECTOR_CAP', discoveryScore: 95, sector: 'Technology' }),
        candidate({ symbol: 'SAVED', discoveryScore: 94, sector: 'Energy' }),
        candidate({ symbol: 'CONSERVATIVE', discoveryScore: 93, risk: 'moderate', sector: 'Real Estate' }),
        candidate({ symbol: 'MINIMUM', discoveryScore: 60, sector: 'Utilities' }),
        candidate({ symbol: 'HIGH_RISK', discoveryScore: 92, risk: 'high', sector: 'Materials' }),
        {
            ...candidate({
                symbol: 'LIMITED',
                discoveryScore: 91,
                sector: 'Communication Services',
                valuation: { guardrail: 'unavailable', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null },
            }),
            qualityScore: null,
        },
        candidate({ symbol: 'SELECT_A', discoveryScore: 10, sector: 'Utilities' }),
    ];
    const detailedTrace = explainPickerSelection({ candidates: traceCandidates, contenders: [] }, {
        ...balanced,
        riskProfile: 'conservative',
        maximumPerSector: 1,
        excludeSavedSymbols: true,
    }, { savedSymbols: ['SAVED'] });
    assertEqual(detailedTrace.selected.map((item) => item.symbol).join(','), 'SELECT_A,SELECT_B,SELECT_C', 'picker trace keeps the current sorted selection under combined rules');
    assertEqual(detailedTrace.counts.scanned, 10, 'picker trace retains first-seen behavior for duplicate symbols');
    assertEqual(detailedTrace.counts.policyEligible, 9, 'picker trace counts policy-eligible unique symbols');
    assertEqual(detailedTrace.counts.riskScoreEligible, 7, 'picker trace counts candidates after risk and score checks');
    assertEqual(detailedTrace.counts.diversificationEligible, 5, 'picker trace counts candidates after saved-symbol and sector rules');
    assertEqual(detailedTrace.exclusionCounts['shortlist-cutoff'], 2, 'picker trace explains candidates beyond the configured shortlist size');
    assertEqual(detailedTrace.exclusionCounts['sector-cap'], 1, 'picker trace explains sector diversification exclusions');
    assertEqual(detailedTrace.exclusionCounts['saved-symbol'], 1, 'picker trace explains saved-symbol exclusions');
    assertEqual(detailedTrace.exclusionCounts['conservative-profile'], 1, 'picker trace explains conservative-profile exclusions');
    assertEqual(detailedTrace.exclusionCounts['minimum-score'], 1, 'picker trace explains minimum-score exclusions');
    assertEqual(detailedTrace.exclusionCounts['high-risk'], 1, 'picker trace explains high-risk exclusions');
    const ruleMatrix = {
        SELECT_A: 'passed,passed,passed,passed,passed,passed,passed',
        CUTOFF: 'passed,passed,passed,passed,passed,passed,failed',
        SECTOR_CAP: 'passed,passed,passed,passed,passed,failed,not-evaluated',
        SAVED: 'passed,passed,passed,passed,failed,not-evaluated,not-evaluated',
        CONSERVATIVE: 'passed,passed,failed,not-evaluated,not-evaluated,not-evaluated,not-evaluated',
        MINIMUM: 'passed,passed,passed,failed,not-evaluated,not-evaluated,not-evaluated',
        HIGH_RISK: 'passed,failed,not-evaluated,not-evaluated,not-evaluated,not-evaluated,not-evaluated',
        LIMITED: 'passed,passed,missing-input,passed,passed,passed,failed',
    };
    for (const [symbol, expected] of Object.entries(ruleMatrix)) {
        const decision = detailedTrace.decisions.find(item => item.symbol === symbol);
        assertEqual(decision?.rules.map(rule => rule.status).join(','), expected, `picker evaluates ${symbol} in selection order`);
    }
    const missingValuation = { ...high, valuation: { ...high.valuation, guardrail: 'unavailable' as const } };
    const withMissingInputs = explainPickerSelection({ candidates: [missingValuation], contenders: [] }, {
        ...balanced, riskProfile: 'conservative', excludeSavedSymbols: true,
    });
    assertEqual(withMissingInputs.selected[0]?.symbol, 'HIGH', 'missing optional inputs preserve selection');
    assertEqual(
        withMissingInputs.decisions[0]?.rules.filter(rule => rule.status === 'missing-input').map(rule => rule.code).join(','),
        'conservative-profile,saved-symbol',
        'picker reports unavailable valuation and absent saved list after reaching the active rules',
    );
    const withEmptyWatchlist = explainPickerSelection(data, { ...balanced, excludeSavedSymbols: true }, { savedSymbols: [] });
    assertEqual(withEmptyWatchlist.decisions.find(item => item.symbol === 'HIGH')?.rules.find(rule => rule.code === 'saved-symbol')?.status, 'passed', 'the supplied empty watchlist is a known input');
    assertEqual(baselineTrace.decisions[0]?.rules.some(rule => rule.code === 'saved-symbol' || rule.code === 'conservative-profile'), false, 'disabled gates do not appear as evaluated checks');
    assertEqual(
        detailedTrace.decisions.find((decision) => decision.symbol === 'LIMITED')?.evidenceLimitations.join(','),
        'quality-unavailable,valuation-unavailable',
        'picker trace keeps unavailable quality and valuation explicit',
    );
    const rejectionSummary = buildPickerRejectionSummary(detailedTrace);
    assertEqual(
        rejectionSummary.map((reason) => `${reason.code}:${reason.count}`).join(','),
        'high-risk:1,conservative-profile:1,minimum-score:1,saved-symbol:1,sector-cap:1,shortlist-cutoff:2',
        'picker rejection summary maps the stable trace codes to fixed counted reasons',
    );
    assertEqual(
        rejectionSummary.flatMap((reason) => reason.exampleSymbols).join(','),
        'HIGH_RISK,CONSERVATIVE,MINIMUM,SAVED,SECTOR_CAP',
        'picker rejection examples preserve decision order within reason and cap disclosure at five symbols',
    );
    assertEqual(
        detailedTrace.selected.map((item) => item.symbol).join(','),
        'SELECT_A,SELECT_B,SELECT_C',
        'building rejection disclosure does not mutate selection order',
    );

    const policyReasonCases = [
        {
            expected: 'discovery-policy-sector',
            candidate: candidate({ symbol: 'POLICY_SECTOR', discoveryScore: 90, sector: 'Utilities' }),
            policy: { ...defaultDiscoveryUniversePolicy, sectors: ['Technology'] },
        },
        {
            expected: 'discovery-policy-liquidity',
            candidate: {
                ...candidate({ symbol: 'POLICY_LIQUIDITY', discoveryScore: 90 }),
                averageDollarVolume: 10_000_000,
            },
            policy: defaultDiscoveryUniversePolicy,
        },
        {
            expected: 'discovery-policy-risk',
            candidate: candidate({ symbol: 'POLICY_RISK', discoveryScore: 90, risk: 'moderate' }),
            policy: { ...defaultDiscoveryUniversePolicy, maximumRisk: 'low' as const },
        },
        {
            expected: 'discovery-policy-valuation',
            candidate: candidate({ symbol: 'POLICY_VALUATION', discoveryScore: 90, valuation: { guardrail: 'extreme', priceEarnings: 90, priceSales: 30, freeCashFlowYieldPercent: 0.5 } }),
            policy: { ...defaultDiscoveryUniversePolicy, excludeExtremeValuation: true },
        },
    ] as const;
    for (const testCase of policyReasonCases) {
        const trace = explainPickerSelection({ candidates: [testCase.candidate], contenders: [] }, balanced, { policy: testCase.policy });
        assertEqual(trace.decisions[0]?.exclusionReason, testCase.expected, `picker trace exposes fixed ${testCase.expected} reason`);
        assertEqual(trace.decisions[0]?.rules.find(rule => rule.status === 'failed')?.code, testCase.expected, `picker identifies ${testCase.expected} as the failed gate`);
        assertEqual(trace.decisions[0]?.rules.at(-1)?.status, 'not-evaluated', 'policy rejection skips the shortlist cutoff');
    }
    assertEqual(pickerCohortEvidence([{ period: '1M', averageReturnPercent: 2.4, trackedCount: 4, winnerCount: 3 }], '1M').positiveRatePercent, 75, 'picker derives observational positive coverage');
    assertEqual(pickerCohortEvidence([], '1W').state, 'collecting', 'picker withholds unavailable history');
    assertEqual(pickerObservedMovePercent(100, 112), 12, 'paper basket compares current observation with entry price');
    assertEqual(parsePickerConfig(balanced)?.minimumScore, 70, 'picker config accepts bounded options');
    assertEqual(parsePickerConfig({ horizon: '1M', riskProfile: 'balanced', minimumScore: 70, pickCount: 3 })?.maximumPerSector, 10, 'picker config preserves legacy basket behavior');
    assertEqual(parsePickerConfig({ ...balanced, minimumScore: 75 }), null, 'picker config rejects unsupported thresholds');

    const run = createPickerRun(
        '2026-07-26T10:00:00.000Z',
        '2026-07-26T09:00:00.000Z',
        balanced,
        selectPickerCandidates(data, balanced),
        { benchmarkEntryPrice: 500, strategy: null },
    );
    assertEqual(run.picks.length, 2, 'picker run freezes selected candidates');
    assertEqual(parsePickerRuns([run])[0]?.picks[0]?.discoveryScore, 84, 'picker run parsing preserves entry scores');
    assertEqual(addPickerRun([], run).length, 1, 'picker run can be added to local history');
    assertEqual(removePickerRun([run], run.id).length, 0, 'picker run can be removed from local history');
    const ongoing = pickerRunSummary(run, new Map([['HIGH', 88.2], ['MOD', 81.9], ['VOO', 505]]), '2026-07-27T09:00:00.000Z');
    assertEqual(ongoing.state, 'collecting', 'picker basket stays observational before its measurement horizon');
    const resolved = resolvePickerRuns(
        [run],
        new Map([['HIGH', 110], ['MOD', 111], ['VOO', 525]]),
        '2026-08-26T10:00:00.000Z',
    )[0];
    assertEqual(resolved?.picks.every((pick) => pick.outcome !== null), true, 'picker freezes candidate observations once the horizon is due');
    const summary = resolved ? pickerRunSummary(resolved, new Map(), '2026-08-26T10:00:00.000Z') : null;
    assertEqual(summary?.state, 'resolved', 'picker reports a fully resolved basket');
    assertEqual(summary?.averageReturnPercent, 10.5, 'picker summarizes the resolved equal-weight basket');
    assertEqual(summary?.benchmarkReturnPercent, 5, 'picker resolves the VOO observation from the same quote refresh');
    assertEqual(summary?.relativeReturnPercent, 5.5, 'picker keeps basket and benchmark outcomes separate');
};

const runInstitutionalOwnershipTests = () => {
    const payload = { data: {
        ownershipSummary: { SharesOutstandingPCT: { value: '72.4%' } },
        activePositions: { rows: [
            { positions: 'Increased Positions', shares: '18,000,000' },
            { positions: 'Decreased Positions', shares: '6,000,000' },
        ] },
        holdingsTransactions: { table: { rows: [
            { ownerName: 'Berkshire Hathaway Inc', date: '3/31/2026', sharesHeld: '25,000,000', sharesChange: '5,000,000', sharesChangePCT: '25%', marketValue: '$4,500,000', url: '/market-activity/institutional-portfolio/berkshire-hathaway-inc-1' },
            { ownerName: 'New Fund LP', date: '3/31/2026', sharesHeld: '2,000,000', sharesChange: '2,000,000', sharesChangePCT: 'New', marketValue: '$360,000', url: '/market-activity/institutional-portfolio/new-fund-lp-2' },
        ] } },
    } };
    const parsed = parseNasdaqInstitutionalHoldings(payload, 'AAPL');
    assertEqual(parsed.activity, 'increases-led', 'ownership activity compares disclosed increases with decreases');
    assertEqual(parsed.institutionalOwnershipPercent, 72.4, 'ownership parser normalizes percentage values');
    assertEqual(parsed.reportPeriod, '2026-03-31', 'ownership evidence exposes the latest reporting period');
    assertEqual(parsed.buyers[0]?.sharesAdded, 5_000_000, 'ownership evidence preserves disclosed share additions');
    assertEqual(parsed.buyers[1]?.positionChangePercent, null, 'new positions do not invent a percentage change');
    assertEqual(parseNasdaqInstitutionalHoldings({
        data: { ...payload.data, ownershipSummary: { SharesOutstandingPCT: { value: '109.3%' } } },
    }, 'AAPL').institutionalOwnershipPercent, null, 'ownership percentages above 100 remain unavailable');
    assertEqual(parseNasdaqInstitutionalHoldings({ data: {
        ...payload.data,
        activePositions: { rows: [
            { positions: 'Increased Positions', shares: '4,000,000' },
            { positions: 'Decreased Positions', shares: '4,800,000' },
        ] },
    } }, 'AAPL').activity, 'mixed', 'ownership balance stays mixed when neither side leads by more than 25 percent');
    const decreasesLed = parseNasdaqInstitutionalHoldings({ data: {
        ...payload.data,
        activePositions: { rows: [
            { positions: 'Increased Positions', shares: '1,000,000' },
            { positions: 'Decreased Positions', shares: '5,000,000' },
        ] },
        holdingsTransactions: { table: { rows: [] } },
    } }, 'AAPL');
    assertEqual(decreasesLed.activity, 'decreases-led', 'ownership balance preserves valid decrease-led aggregate evidence');
    assertEqual(decreasesLed.buyers.length, 0, 'ownership evidence permits snapshots with no increased-position holders');
    const aggregateOnly = parseNasdaqInstitutionalHoldings({ data: {
        ownershipSummary: { SharesOutstandingPCT: { value: '63.2%' } },
        activePositions: payload.data.activePositions,
    } }, 'AAPL');
    assertEqual(aggregateOnly.institutionalOwnershipPercent, 63.2, 'ownership evidence accepts an omitted transaction table when aggregate data is valid');
    assertEqual(aggregateOnly.buyers.length, 0, 'aggregate-only ownership evidence does not invent buyer rows');
    assertThrows(() => parseNasdaqInstitutionalHoldings({ data: null }, 'AAPL'), 'ownership boundary rejects malformed provider data');
};

const runComparisonTests = () => {
    const snapshot: ResearchSnapshot = {
        symbol: 'MSFT', market: 'US', fetchedAt: '2026-07-12T00:00:00.000Z',
        benchmark: {
            baselineSymbol: 'VOO', baselineName: 'Vanguard S&P 500 ETF', period: '1Y',
            candidateReturnPercent: 30, baselineReturnPercent: 20, relativeReturnPercent: 10,
            returnBasis: 'adjusted close', status: 'outperformed',
        },
        quote: { instrumentType: 'EQUITY', classification: { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: 'Technology', industry: 'Consumer Electronics', retrievedAt: '2026-07-12T00:00:00Z' }, name: 'Microsoft', currency: 'USD', price: 420.5, dailyChangePercent: 1.2 },
        fundamentals: {
            revenueGrowthPercent: 14.2, grossMarginPercent: 68.5, operatingMarginPercent: 44.1,
            freeCashFlow: 70_000_000_000, debt: 40_000_000_000, cash: 80_000_000_000,
            shares: 7_400_000_000, annualRevenue: 250_000_000_000, annualNetIncome: 90_000_000_000,
            reportingPeriod: '2025-06-30', shareChangePercent: -0.8, source: 'SEC EDGAR',
            history: [{
                reportingPeriod: '2025-06-30', currency: 'USD', source: 'SEC EDGAR',
                annualRevenue: 250_000_000_000, revenueGrowthPercent: 14.2,
                grossMarginPercent: 68.5, operatingMarginPercent: 44.1,
                annualNetIncome: 90_000_000_000, freeCashFlow: 70_000_000_000,
                debt: 40_000_000_000, cash: 80_000_000_000, shares: 7_400_000_000,
                shareChangePercent: -0.8,
            }],
        },
        valuation: {
            marketCap: 3_100_000_000_000, priceEarnings: 34.4, priceSales: 12.4,
            freeCashFlowYieldPercent: 2.3, netCash: 40_000_000_000, reportingPeriod: '2025-06-30', source: 'SEC EDGAR',
        },
        technicals: {
            ma50: 400, ma200: 360, rsi14: 58.2, macd: 3.5, low52Week: 330,
            high52Week: 450, averageVolume20: 20_000_000, support: 395, resistance: 450,
        },
        chart: { interval: '1d', points: [{
            time: '2026-07-11', open: 415, high: 423, low: 414, close: 420.5,
            volume: 28_000_000, ma50: 400, ma200: 360, averageVolume20: 20_000_000,
            ema20: 405, ema50: 398, sma200: 360, rsi14: 58.2, macd: 3.5, macdSignal: 2.8, macdHistogram: 0.7,
            atr14: 8.4, atrPercent14: 2.1, anchoredVwap: 410, adx14: 22, plusDi14: 24, minusDi14: 18,
            supertrend: 405, supertrendDirection: 1,
        }] },
        sources: ['Yahoo Finance', 'SEC EDGAR'], warnings: [],
    };
    // Reading-first assessment must remain conservative under missing/stale provider evidence.
    const assessmentNow = Date.parse('2026-07-12T12:00:00Z');
    const beforeAssessment = JSON.stringify(snapshot);
    const assessment = assessCurrentResearch(snapshot, assessmentNow);
    assertEqual(assessment.coverage, 3, 'assessment counts sourced annual inputs');
    assertEqual(assessment.supporting.length, 3, 'assessment describes reported positives');
    assertEqual(assessment.concerns.length, 0, 'positive inputs do not fabricate risks');
    const currentAnnual = snapshot.fundamentals.history[0];
    const annualTrendSnapshot: ResearchSnapshot = { ...snapshot, fundamentals: { ...snapshot.fundamentals, history: [
        { ...currentAnnual, annualNetIncome: 90_000_000_000, freeCashFlow: 70_000_000_000 },
        { ...currentAnnual, reportingPeriod: '2024-06-30', annualNetIncome: 75_000_000_000, freeCashFlow: 77_130_000_000 },
    ] } };
    const annualTrend = assessCurrentResearch(annualTrendSnapshot, assessmentNow);
    assertEqual(annualTrend.headline, assessment.headline, 'annual trend evidence does not change assessment headline methodology');
    assertEqual(annualTrend.concerns.length, 0, 'positive current signs remain separate from year-over-year declines');
    assertEqual(annualTrend.supporting.some(claim => claim.includes('net profit') && claim.includes('Annual net income increased 20% year over year.')), true, 'annual profit assessment reports comparable year-over-year growth');
    assertEqual(annualTrend.supporting.some(claim => claim.includes('free cash flow was positive') && claim.includes('Annual free cash flow decreased 9.24% year over year.')), true, 'positive current free cash flow does not imply growth when comparable annual cash flow declined');
    const incomparableAnnual = { ...annualTrendSnapshot, fundamentals: { ...annualTrendSnapshot.fundamentals, history: annualTrendSnapshot.fundamentals.history.map((period, index) => index === 0 ? { ...period, comparableAnnual: false } : period) } };
    assertEqual(assessCurrentResearch(incomparableAnnual, assessmentNow).supporting.some(claim => claim.includes('Annual free cash flow decreased')), false, 'non-comparable annual endpoints do not produce a cash flow trend');
    assertEqual(cashDebtDisplay(-1_250_000_000, 'MYR').label, 'Net debt', 'negative cash less debt is labeled net debt');
    assertEqual(cashDebtDisplay(-1_250_000_000, 'MYR').amount, 'MYR 1.25 billion', 'net debt displays its positive magnitude');
    assertEqual(cashDebtDisplay(1_250_000_000, 'MYR').amount, 'MYR 1.25 billion', 'positive cash less debt remains net cash');
    assertEqual(cashDebtDisplay(null, 'MYR').label, 'Net cash / (debt)', 'unavailable cash less debt does not imply net cash');
    assertEqual(assessCurrentResearch(null, assessmentNow).headline, 'Not enough financial data', 'no data is not neutral or Watch');
    const assessWith = (patch: Partial<ResearchSnapshot['fundamentals']>) => assessCurrentResearch({ ...snapshot, fundamentals: { ...snapshot.fundamentals, ...patch } }, assessmentNow);
    assertEqual(assessWith({ source: null }).coverage, 0, 'unsourced facts cannot form an assessment');
    assertEqual(assessWith({ reportingPeriod: null }).coverage, 0, 'undated facts cannot form an assessment');
    assertEqual(assessWith({ reportingPeriod: '2027-01-01' }).coverage, 0, 'future financial facts are excluded');
    assertEqual(assessWith({ revenueGrowthPercent: NaN, annualNetIncome: null, freeCashFlow: null }).coverage, 0, 'non-finite and missing inputs are not zeros');
    assertEqual(assessWith({ freeCashFlow: null }).headline, 'Partial financial picture', 'partial evidence cannot produce a complete positive headline');
    assertEqual(assessWith({ revenueGrowthPercent: -5, annualNetIncome: -100, freeCashFlow: -10 }).concerns.length, 3, 'negative figures remain visible');
    assertEqual(assessWith({ revenueGrowthPercent: 0 }).headline, 'Stable revenue and positive earnings reported', 'zero growth is not growth');
    assertEqual(assessWith({ annualNetIncome: 0, freeCashFlow: 0 }).concerns.length, 2, 'zero cash and income are not positive');
    assertEqual(assessWith({ reportingPeriod: '2023-01-01' }).headline, 'Older data · assessment limited', 'old annual figures limit assessment');
    assertEqual(assessCurrentResearch({ ...snapshot, fetchedAt: '2026-07-01' }, assessmentNow).headline, 'Older data · assessment limited', 'old retrieval limits assessment');
    assertEqual(assessCurrentResearch({ ...snapshot, fetchedAt: '2027-01-01' }, assessmentNow).headline, 'Older data · assessment limited', 'future retrieval date is not fresh');
    const skewedClassification = { ...snapshot.quote.classification!, retrievedAt: new Date(assessmentNow + 90_000).toISOString() };
    assertEqual(assessCurrentResearch({ ...snapshot, fetchedAt: new Date(assessmentNow + 90_000).toISOString(), quote: { ...snapshot.quote, classification: skewedClassification } }, assessmentNow).applicable, true, 'small server-ahead clock skew keeps a fresh classification applicable');
    assertEqual(assessCurrentResearch({ ...snapshot, quote: { ...snapshot.quote, price: 1 } }, assessmentNow).headline, assessment.headline, 'price alone cannot change business assessment');
    assertEqual(assessCurrentResearch({ ...snapshot, warnings: ['Provider unavailable'] }, assessmentNow).gaps.some(gap => gap.includes('Provider coverage')), true, 'provider gaps are disclosed');
    assertEqual(JSON.stringify(snapshot), beforeAssessment, 'assessment never mutates provider inputs');
    const metrics = buildComparisonMetrics(snapshot);
    assertEqual(metrics.price, '$420.50', 'comparison formats US price');
    assertEqual(metrics.revenueGrowth, '14.2%', 'comparison formats revenue growth');
    assertEqual(metrics.priceEarnings, '34.4x', 'comparison formats earnings multiple');
    assertEqual(metrics.rsi, '58.2', 'comparison formats RSI');
    assertEqual(buildComparisonMetrics({ ...snapshot, valuation: { ...snapshot.valuation, priceEarnings: null } }).priceEarnings, 'Unavailable', 'comparison preserves missing data');
    const peerBenchmark = buildPeerBenchmark(snapshot, [
        {
            ...snapshot,
            symbol: 'AMD',
            fundamentals: { ...snapshot.fundamentals, revenueGrowthPercent: 10, operatingMarginPercent: 20, debt: 60, cash: 30 },
            valuation: { ...snapshot.valuation, priceEarnings: 40, freeCashFlowYieldPercent: 1.5 },
        },
        {
            ...snapshot,
            symbol: 'ORCL',
            fundamentals: { ...snapshot.fundamentals, revenueGrowthPercent: 8, operatingMarginPercent: null, debt: null, cash: null },
            valuation: { ...snapshot.valuation, priceEarnings: 25, freeCashFlowYieldPercent: null },
        },
    ]);
    const growthBenchmark = peerBenchmark.metrics.find((metric) => metric.key === 'revenueGrowth');
    const earningsBenchmark = peerBenchmark.metrics.find((metric) => metric.key === 'priceEarnings');
    const marginBenchmark = peerBenchmark.metrics.find((metric) => metric.key === 'operatingMargin');
    assertEqual(growthBenchmark?.peerMedian, 9, 'peer benchmark calculates the median from available peers');
    assertEqual(growthBenchmark?.percentile, 100, 'peer benchmark ranks higher-is-better growth in the favorable direction');
    assertEqual(earningsBenchmark?.percentile, 50, 'peer benchmark reverses percentile direction for lower valuation');
    assertEqual(marginBenchmark?.peerCoverage, 1, 'peer benchmark reports per-metric coverage');
    assertEqual(buildTechnicalOutlook(snapshot).overall.label, 'Constructive', 'technical outlook requires aligned positive evidence');
    const response = { success: true, data: snapshot };
    assertEqual(parseResearchSnapshotResponse(response).symbol, 'MSFT', 'snapshot boundary accepts complete comparison data');
    assertEqual(parseResearchSnapshotResponse(response).fundamentals.history[0]?.source, 'SEC EDGAR', 'snapshot boundary preserves fundamental-history provenance');
    const sourcedShareBasis = { ...snapshot, valuation: { ...snapshot.valuation, shareCount: snapshot.fundamentals.shares, shareDate: '2025-06-30', shareSource: 'SEC EDGAR' as const } };
    assertEqual(parseResearchSnapshotResponse({ success: true, data: sourcedShareBasis }).valuation.shareDate, '2025-06-30', 'snapshot boundary accepts separately dated valuation shares');
    for (const invalidShareBasis of [
        { ...sourcedShareBasis, valuation: { ...sourcedShareBasis.valuation, shareCount: Number.NaN } },
        { ...sourcedShareBasis, valuation: { ...sourcedShareBasis.valuation, shareCount: -1 } },
        { ...sourcedShareBasis, valuation: { ...sourcedShareBasis.valuation, shareCount: 2.5 } },
        { ...sourcedShareBasis, valuation: { ...sourcedShareBasis.valuation, shareDate: '2025-02-30' } },
        { ...sourcedShareBasis, valuation: { ...sourcedShareBasis.valuation, shareSource: 'Yahoo chart' } },
    ]) assertThrows(() => parseResearchSnapshotResponse({ success: true, data: invalidShareBasis }), 'snapshot boundary rejects invalid valuation share provenance');
    assertEqual(parseResearchChartResponse({ success: true, data: { chart: snapshot.chart } }).points.length, 1, 'chart boundary accepts aligned history');
    assertThrows(() => parseResearchChartResponse({ success: true, data: { chart: { interval: '1d', points: [{ time: 'bad-date' }] } } }), 'chart boundary rejects malformed history');
    assertThrows(() => parseResearchSnapshotResponse({
        ...response,
        data: { ...snapshot, technicals: { ...snapshot.technicals, rsi14: 'hot' } },
    }), 'snapshot boundary rejects malformed comparison metrics');
    assertThrows(() => parseResearchSnapshotResponse({
        ...response,
        data: { ...snapshot, chart: { interval: '1d', points: [{ ...snapshot.chart.points[0], close: null }] } },
    }), 'snapshot boundary rejects malformed chart candles');
    assertThrows(() => parseResearchSnapshotResponse({
        ...response,
        data: { ...snapshot, fundamentals: { ...snapshot.fundamentals, history: [{ ...snapshot.fundamentals.history[0], reportingPeriod: 'bad-date' }] } },
    }), 'snapshot boundary rejects malformed fundamental history');
    assertThrows(() => parseResearchChartResponse({
        success: true,
        data: { chart: { interval: '1d', points: [{ ...snapshot.chart.points[0], supertrendDirection: 0 }] } },
    }), 'chart boundary rejects an invalid Supertrend direction');
    assertThrows(() => parseResearchChartResponse({
        success: true,
        data: { chart: { interval: '1d', points: [{ ...snapshot.chart.points[0], ema20: 'fast' }] } },
    }), 'chart boundary rejects malformed indicator values');
};

const runResearchAssistantTests = () => {
    const snapshot: ResearchSnapshot = {
        symbol: 'MSFT', market: 'US', fetchedAt: '2026-07-14T00:00:00.000Z',
        benchmark: {
            baselineSymbol: 'VOO', baselineName: 'Vanguard S&P 500 ETF', period: '1Y',
            candidateReturnPercent: 30, baselineReturnPercent: 20, relativeReturnPercent: 10,
            returnBasis: 'adjusted close', status: 'outperformed',
        },
        quote: { name: 'Microsoft', currency: 'USD', price: 420, dailyChangePercent: 1.2 },
        fundamentals: {
            revenueGrowthPercent: 14, grossMarginPercent: 68, operatingMarginPercent: 44,
            freeCashFlow: 70_000_000_000, debt: 40_000_000_000, cash: 80_000_000_000,
            shares: 7_400_000_000, annualRevenue: 250_000_000_000, annualNetIncome: 90_000_000_000,
            reportingPeriod: '2025-06-30', shareChangePercent: 2.2, source: 'SEC EDGAR',
            history: [{
                reportingPeriod: '2025-06-30', currency: 'USD', source: 'SEC EDGAR',
                annualRevenue: 250_000_000_000, revenueGrowthPercent: 14,
                grossMarginPercent: 68, operatingMarginPercent: 44,
                annualNetIncome: 90_000_000_000, freeCashFlow: 70_000_000_000,
                debt: 40_000_000_000, cash: 80_000_000_000, shares: 7_400_000_000,
                shareChangePercent: 2.2,
            }],
        },
        valuation: {
            marketCap: 3_100_000_000_000, priceEarnings: 34.4, priceSales: 12.4,
            freeCashFlowYieldPercent: 2.3, netCash: 40_000_000_000,
            reportingPeriod: '2025-06-30', source: 'Yahoo Finance + SEC EDGAR',
        },
        technicals: {
            ma50: 400, ma200: 360, rsi14: 58, macd: 3.5, low52Week: 330,
            high52Week: 450, averageVolume20: 20_000_000, support: 395, resistance: 450,
        },
        chart: { interval: '1d', points: [] },
        sources: ['Yahoo Finance', 'SEC EDGAR'], warnings: [],
    };
    const evidence = buildResearchEvidence(snapshot);
    const findings = buildEvidenceFindings(snapshot, evidence);
    assertEqual(evidence.some((item) => item.id === 'revenue-growth' && item.source === 'SEC EDGAR'), true, 'assistant preserves filing provenance');
    assertEqual(findings.some((item) => item.target === 'bullCase' && item.evidenceIds.includes('revenue-growth')), true, 'assistant maps positive growth to a supported draft');
    assertEqual(findings.some((item) => item.target === 'bearCase' && item.evidenceIds.includes('share-change')), true, 'assistant flags material share-count growth for review');
    const response = { success: true, data: {
        symbol: snapshot.symbol, market: snapshot.market, generatedAt: snapshot.fetchedAt,
        mode: 'evidence', findings, evidence, warnings: [],
    } };
    assertEqual(parseResearchAssistantResponse(response).findings.length, findings.length, 'assistant boundary accepts sourced findings');
    assertThrows(() => parseResearchAssistantResponse({
        ...response,
        data: { ...response.data, findings: [{ ...findings[0], evidenceIds: ['invented-source'] }] },
    }), 'assistant boundary rejects unsupported finding provenance');
};

const runPortfolioFactorExposureTests = () => {
    const acceptedEvidence = [{
        id: 'accepted-msft',
        title: 'Accepted fact',
        summary: 'Accepted summary',
        target: 'bullCase' as const,
        tone: 'positive' as const,
        mode: 'evidence' as const,
        acceptedAt: '2026-07-01T00:00:00.000Z',
        sources: [{
            id: 'source-msft',
            label: 'Revenue',
            value: '100',
            source: 'SEC EDGAR',
            sourceUrl: 'https://www.sec.gov/',
            reportingPeriod: '2026-Q2',
        }],
    }];
    const base = {
        ...createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Microsoft' }),
        acceptedEvidence,
    };
    const valid = parseResearchFactorAssumptionSet({
        version: 1,
        assumptions: [{
            factor: 'interest-rates',
            direction: 'harmed-when-rises',
            materiality: 'high',
            evidenceNote: 'Higher discount rates may pressure the declared valuation thesis.',
            evidenceDate: '2026-07-01',
            evidenceId: 'accepted-msft',
        }],
    }, researchFactorEvidenceIds(base));
    assertEqual(valid.assumptions.length, 1, 'factor contract accepts one explicit fixed-enum assumption');
    assertThrows(() => parseResearchFactorAssumptionSet({
        version: 1,
        assumptions: [valid.assumptions[0], { ...valid.assumptions[0], direction: 'mixed' }],
    }), 'factor contract rejects duplicate factors');
    assertThrows(() => parseResearchFactorAssumptionSet({
        version: 1,
        assumptions: [{ ...valid.assumptions[0], factor: 'custom-factor' }],
    }), 'factor contract rejects custom factor names');
    assertThrows(() => parseResearchFactorAssumptionSet({
        version: 1,
        assumptions: [{ ...valid.assumptions[0], direction: 'neutral' }],
    }), 'factor contract rejects unsupported direction');
    assertThrows(() => parseResearchFactorAssumptionSet({
        version: 1,
        assumptions: [{ ...valid.assumptions[0], evidenceDate: '2026-02-30' }],
    }), 'factor contract rejects invalid evidence dates');
    assertThrows(() => parseResearchFactorAssumptionSet({
        version: 1,
        assumptions: [{ ...valid.assumptions[0], evidenceNote: 'x'.repeat(501) }],
    }), 'factor contract bounds evidence notes');
    assertThrows(() => parseResearchFactorAssumptionSet({
        version: 1,
        assumptions: [{ ...valid.assumptions[0], evidenceId: 'other-record-evidence' }],
    }, researchFactorEvidenceIds(base)), 'factor contract enforces same-record evidence ownership');
    assertThrows(() => parseResearchFactorAssumptionSet({
        version: 1,
        assumptions: Array.from({ length: 11 }, (_, index) => ({
            ...valid.assumptions[0],
            factor: `factor-${index}`,
        })),
    }), 'factor contract enforces the bounded total before custom factor parsing');
    assertEqual(migrateResearchFactorAssumptionSet(undefined).migrationState, 'migrated-empty', 'legacy records migrate to empty factor assumptions');
    assertEqual(migrateResearchFactorAssumptionSet({ version: 1, assumptions: [{ bad: true }] }).migrationState, 'invalid-recovered', 'malformed factors recover visibly');

    const reviewedInput = {
        ...base,
        whyInterested: 'Keep this thesis unchanged.',
        checklist: { ...base.checklist, understandBusiness: true },
        monitoringRules: { ...base.monitoringRules, reviewAgeDays: 45 },
        factorAssumptions: valid,
        revision: 7,
    };
    const factorsOnly = prepareStoredResearchRecord(reviewedInput, {
        factorAssumptions: {
            version: 1,
            migrationState: 'current',
            assumptions: [{ ...valid.assumptions[0], materiality: 'moderate' }],
        },
        whyInterested: 'Attempted unrelated mutation.',
        acceptedEvidence: [],
        monitoringRules: defaultResearchMonitoringRules,
    }, 'factors');
    assertEqual(factorsOnly.factorAssumptions.assumptions[0]?.materiality, 'moderate', 'factor mode applies the validated factor set');
    assertEqual(factorsOnly.whyInterested, reviewedInput.whyInterested, 'factor mode isolates thesis text');
    assertEqual(JSON.stringify(factorsOnly.acceptedEvidence), JSON.stringify(reviewedInput.acceptedEvidence), 'factor mode isolates accepted evidence');
    assertEqual(JSON.stringify(factorsOnly.monitoringRules), JSON.stringify(reviewedInput.monitoringRules), 'factor mode isolates monitoring rules');
    assertEqual(factorsOnly.reviewHistory.length, 0, 'factor mode does not append immutable history');
    const frozen = appendResearchReview(factorsOnly, '2026-07-02T00:00:00.000Z');
    const changedCurrent = {
        ...frozen,
        factorAssumptions: {
            version: 1 as const,
            migrationState: 'current' as const,
            assumptions: [{ ...valid.assumptions[0], direction: 'mixed' as const }],
        },
    };
    assertEqual(frozen.reviewHistory[0]?.factorAssumptions.assumptions[0]?.direction, 'harmed-when-rises', 'full review freezes factor assumptions');
    assertEqual(changedCurrent.reviewHistory[0]?.factorAssumptions.assumptions[0]?.direction, 'harmed-when-rises', 'later current edits do not mutate frozen assumptions');

    const persisted = buildPersistedResearchEvidenceBundle(
        acceptedEvidence,
        base.documentEvidence,
        valid,
    );
    assertEqual(persisted.version, 3, 'factor assumptions extend the existing evidence JSON bundle');
    assertEqual(splitPersistedResearchEvidence(persisted).factorAssumptions, persisted.factorAssumptions, 'persisted bundle splits factor assumptions');
    assertEqual(splitPersistedResearchEvidence({
        version: 2,
        acceptedEvidence,
        documentEvidence: base.documentEvidence,
    }).factorAssumptions, undefined, 'version-2 evidence bundle migrates without invented assumptions');

    const malformedRecord = parseResearchRecord({
        ...reviewedInput,
        factorAssumptions: { version: 1, assumptions: [{ factor: 'invented' }] },
        lastReviewedAt: '2026-07-01',
        updatedAt: '2026-07-01T00:00:00.000Z',
    });
    assertEqual(malformedRecord.factorAssumptions.migrationState, 'invalid-recovered', 'record parsing surfaces recoverable malformed factor state');
    const legacyRecord = parseResearchRecord({
        ...reviewedInput,
        factorAssumptions: undefined,
        lastReviewedAt: '2026-07-01',
        updatedAt: '2026-07-01T00:00:00.000Z',
    });
    assertEqual(legacyRecord.factorAssumptions.migrationState, 'migrated-empty', 'record parsing migrates a legacy missing factor set');

    const orcl = {
        ...createResearchRecord({ symbol: 'ORCL', market: 'US', companyName: 'Oracle' }),
        factorAssumptions: { version: 1 as const, migrationState: 'current' as const, assumptions: [] },
    };
    const maybank = {
        ...createResearchRecord({ symbol: '1155.KL', market: 'MY', companyName: 'Maybank' }),
        factorAssumptions: {
            version: 1 as const,
            migrationState: 'current' as const,
            assumptions: [{
                factor: 'interest-rates' as const,
                direction: 'benefits-when-rises' as const,
                materiality: 'moderate' as const,
                evidenceNote: '',
                evidenceDate: '2026-07-01',
                evidenceId: null,
            }],
        },
    };
    const holdingsSnapshot = parsePortfolioHoldingsSnapshot({
        version: 1,
        updatedAt: '2026-07-02T00:00:00.000Z',
        holdings: [
            { accountLabel: 'Account A', symbol: 'MSFT', market: 'US', quantity: 1, averageCost: 90, currency: 'USD', importedAt: '2026-07-02T00:00:00.000Z', provenanceLabel: 'QA' },
            { accountLabel: 'Account A', symbol: 'ORCL', market: 'US', quantity: 1, averageCost: 40, currency: 'USD', importedAt: '2026-07-02T00:00:00.000Z', provenanceLabel: 'QA' },
            { accountLabel: 'Account A', symbol: 'AMD', market: 'US', quantity: 1, averageCost: 70, currency: 'USD', importedAt: '2026-07-02T00:00:00.000Z', provenanceLabel: 'QA' },
            { accountLabel: 'Account B', symbol: 'MSFT', market: 'US', quantity: 2, averageCost: 90, currency: 'USD', importedAt: '2026-07-02T00:00:00.000Z', provenanceLabel: 'QA' },
            { accountLabel: 'Account A', symbol: '1155.KL', market: 'MY', quantity: 3, averageCost: 8, currency: 'MYR', importedAt: '2026-07-02T00:00:00.000Z', provenanceLabel: 'QA' },
        ],
        cashBalances: [],
    });
    const sourceBefore = JSON.stringify(holdingsSnapshot);
    const reconciled = reconcilePortfolioHoldings(
        holdingsSnapshot,
        [{ ...reviewedInput, factorAssumptions: valid }, orcl, maybank],
        new Map([
            ['US:MSFT', { price: 100, currency: 'USD' }],
            ['US:ORCL', { price: 50, currency: 'USD' }],
            ['US:AMD', { price: 80, currency: 'USD' }],
            ['MY:1155.KL', { price: 10, currency: 'MYR' }],
        ]),
    );
    const exposure = buildPortfolioFactorExposure(reconciled);
    assertEqual(exposure.length, 3, 'factor exposure keeps account and currency groups separate');
    const accountUsd = exposure.find((group) => group.accountLabel === 'Account A' && group.currency === 'USD')!;
    const accountBUsd = exposure.find((group) => group.accountLabel === 'Account B' && group.currency === 'USD')!;
    const accountMyr = exposure.find((group) => group.accountLabel === 'Account A' && group.currency === 'MYR')!;
    const usdRates = accountUsd.aggregates.find((aggregate) => aggregate.factor === 'interest-rates')!;
    assertEqual(accountUsd.knownValue, 150, 'known-value denominator excludes missing unmatched price values');
    assertEqual(usdRates.harmedKnownValue, 100, 'factor numerator includes only explicitly harmed known value');
    assertEqual(usdRates.harmedSharePercent, 66.67, 'factor share uses the complete known account-currency denominator');
    assertEqual(usdRates.knownValueCoveragePercent, 66.67, 'factor value coverage stays separate from direction share');
    assertEqual(usdRates.holdingsWithAssumption, 1, 'factor count coverage counts declared holdings');
    assertEqual(usdRates.totalHoldings, 3, 'factor count denominator retains unmatched and undeclared holdings');
    assertEqual(accountUsd.missingPriceCount, 1, 'factor summary retains missing price count');
    assertEqual(accountUsd.unmatchedCount, 1, 'factor summary retains unmatched holdings');
    assertEqual(accountUsd.noAssumptionCount, 1, 'factor summary retains matched holdings with no assumptions');
    assertEqual(accountBUsd.knownValue, 200, 'a second account is never combined with the first');
    assertEqual(accountMyr.knownValue, 30, 'a different currency is never FX-converted or combined');
    assertEqual(accountMyr.aggregates[0]?.benefitsSharePercent, 100, 'explicit benefits direction aggregates independently');
    assertEqual(JSON.stringify(holdingsSnapshot), sourceBefore, 'factor aggregation does not mutate the holdings snapshot');
};

const runHistoricalValuationTests = () => {
    assertEqual(parseHistoricalValuationRequest(' msft ', 'US').symbol, 'MSFT', 'historical valuation request normalizes a bounded symbol');
    assertThrows(() => parseHistoricalValuationRequest('MSFT/private', 'US'), 'historical valuation request rejects an unsafe symbol');
    assertThrows(() => parseHistoricalValuationRequest('MSFT', 'GB'), 'historical valuation request rejects an unsupported market');
    const fact = (
        val: number,
        start: string,
        end: string,
        filed: string,
        form: '10-K' | '10-K/A',
        accn: string,
    ) => ({ val, start, end, filed, form, accn, fp: 'FY', fy: Number(end.slice(0, 4)), frame: `CY${end.slice(0, 4)}` });
    const original = {
        start: '2023-01-01', end: '2023-12-31', filed: '2024-02-15',
        form: '10-K' as const, accn: '0000789019-24-000001',
    };
    const amendment = {
        start: '2023-01-01', end: '2023-12-31', filed: '2024-03-01',
        form: '10-K/A' as const, accn: '0000789019-24-000002',
    };
    const lossYear = {
        start: '2024-01-01', end: '2024-12-31', filed: '2025-02-14',
        form: '10-K' as const, accn: '0000789019-25-000001',
    };
    const comparative = fact(800, '2022-01-01', '2022-12-31', original.filed, original.form, original.accn);
    const companyFacts = {
        facts: {
            'us-gaap': {
                RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [
                    comparative,
                    fact(1_000, original.start, original.end, original.filed, original.form, original.accn),
                    fact(1_000, original.start, original.end, original.filed, original.form, original.accn),
                    fact(1_100, amendment.start, amendment.end, amendment.filed, amendment.form, amendment.accn),
                    fact(1_200, lossYear.start, lossYear.end, lossYear.filed, lossYear.form, lossYear.accn),
                ] } },
                NetIncomeLoss: { units: { USD: [
                    fact(100, original.start, original.end, original.filed, original.form, original.accn),
                    fact(90, amendment.start, amendment.end, amendment.filed, amendment.form, amendment.accn),
                    fact(-20, lossYear.start, lossYear.end, lossYear.filed, lossYear.form, lossYear.accn),
                ] } },
                NetCashProvidedByUsedInOperatingActivities: { units: { USD: [
                    fact(150, original.start, original.end, original.filed, original.form, original.accn),
                    fact(155, amendment.start, amendment.end, amendment.filed, amendment.form, amendment.accn),
                    fact(50, lossYear.start, lossYear.end, lossYear.filed, lossYear.form, lossYear.accn),
                ] } },
                PaymentsToAcquirePropertyPlantAndEquipment: { units: { USD: [
                    fact(50, original.start, original.end, original.filed, original.form, original.accn),
                    fact(50, amendment.start, amendment.end, amendment.filed, amendment.form, amendment.accn),
                ] } },
                WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: [
                    fact(50, original.start, original.end, original.filed, original.form, original.accn),
                    fact(50, amendment.start, amendment.end, amendment.filed, amendment.form, amendment.accn),
                    fact(48, lossYear.start, lossYear.end, lossYear.filed, lossYear.form, lossYear.accn),
                ] } },
            },
        },
    };
    const unix = (date: string) => Date.parse(`${date}T21:00:00.000Z`) / 1_000;
    const chart = {
        chart: {
            result: [{
                meta: { currency: 'USD' },
                timestamp: [
                    unix('2024-02-15'), unix('2024-02-16'),
                    unix('2024-03-01'), unix('2024-03-04'),
                    unix('2025-02-14'), unix('2025-02-18'),
                ],
                indicators: { quote: [{ close: [19, 20, 21, 22, 29, 30] }] },
                events: { splits: { split1: { date: unix('2024-06-01'), numerator: 2, denominator: 1, splitRatio: '2:1' } } },
            }],
        },
    };
    const report = buildHistoricalValuationReport({
        symbol: 'MSFT',
        market: 'US',
        cik: '0000789019',
        companyName: 'Microsoft Corp',
        companyFacts,
        chartPayload: chart,
        generatedAt: '2026-07-26T00:00:00.000Z',
    });
    assertEqual(report.observations.length, 3, 'historical valuation emits one current-period observation per annual accession');
    const originalObservation = report.observations.find((item) => item.accession === original.accn)!;
    const amendedObservation = report.observations.find((item) => item.accession === amendment.accn)!;
    const lossObservation = report.observations.find((item) => item.accession === lossYear.accn)!;
    assertEqual(originalObservation.priceDate, '2024-02-16', 'price selection is strictly after the filed date');
    assertEqual(originalObservation.price, 20, 'price selection uses the first next available close');
    assertEqual(originalObservation.splitAdjustmentFactor, 2, 'future stock splits are applied to filing-period diluted shares');
    assertEqual(originalObservation.splitAdjustedShares, 100, 'reported shares are aligned to the provider split-adjusted price basis');
    assertEqual(originalObservation.marketCapitalization, 2_000, 'historical market capitalization uses aligned price and share bases');
    assertEqual(originalObservation.priceEarnings.value, 20, 'historical P/E formula is deterministic');
    assertEqual(originalObservation.priceSales.value, 2, 'historical price-to-sales formula is deterministic');
    assertEqual(originalObservation.freeCashFlowYield.value, 5, 'historical FCF yield formula is deterministic');
    assertEqual(originalObservation.facts.length, 5, 'formula inputs retain exact accession provenance');
    assertEqual(originalObservation.facts.every((item) => item.accession === original.accn), true, 'facts never cross filing accessions');
    assertEqual(originalObservation.fiscalPeriodEnd, '2023-12-31', 'comparative prior-year rows in the filing do not replace the current fiscal year frame');
    assertEqual(amendedObservation.restatementStatus, 'amended-values-changed', 'changed amendment inputs are visibly classified');
    assertEqual(lossObservation.priceDate, '2025-02-18', 'next close selection handles a non-trading holiday window');
    assertEqual(lossObservation.priceEarnings.value, null, 'negative earnings never produce a P/E multiple');
    assertEqual(lossObservation.priceEarnings.unavailableReason?.includes('not positive'), true, 'negative denominator has a specific unavailable reason');
    assertEqual(lossObservation.freeCashFlowYield.value, null, 'missing capex omits FCF yield');
    assertEqual(lossObservation.freeCashFlowYield.unavailableReason?.includes('capital-expenditure'), true, 'missing capex has a specific unavailable reason');
    assertEqual(report.priceConvention, HISTORICAL_VALUATION_PRICE_CONVENTION, 'report freezes the explicit look-ahead-safe price convention');
    assertEqual(report.capabilities.periodCorrectFundamentals.status, 'partial', 'metric gaps surface partial provider coverage');
    assertEqual(report.capabilities.analystEstimateRevisions.status, 'unavailable', 'analyst revisions remain explicitly unavailable');
    assertEqual(report.capabilities.analystEstimateRevisions.detail.includes('not substitutes'), true, 'analyst revision unavailability rejects proxy substitution');
    assertEqual(report.sources[0]?.url, 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000789019.json', 'SEC source evidence links the exact CIK');
    assertEqual(parseHistoricalValuationResponse({ success: true, data: report }).observations.length, 3, 'client boundary accepts a valid bounded report');
    assertThrows(() => parseHistoricalValuationResponse({ success: true, data: { ...report, observations: Array(9).fill(originalObservation) } }), 'client boundary rejects oversized observation collections');

    const currencyMismatch = buildHistoricalValuationReport({
        symbol: 'MSFT', market: 'US', cik: '0000789019', companyName: 'Microsoft Corp',
        companyFacts, chartPayload: { chart: { result: [{ ...chart.chart.result[0], meta: { currency: 'EUR' } }] } },
    });
    assertEqual(currencyMismatch.observations[0]?.priceEarnings.value, null, 'currency mismatch omits valuation');
    assertEqual(currencyMismatch.observations[0]?.gaps[0]?.includes('does not match'), true, 'currency mismatch is explained');

    const unavailablePrices = buildHistoricalValuationReport({
        symbol: 'MSFT', market: 'US', cik: '0000789019', companyName: 'Microsoft Corp',
        companyFacts, chartPayload: null, priceError: 'Historical prices unavailable: fixture failure.',
    });
    assertEqual(unavailablePrices.capabilities.historicalPrices.status, 'unavailable', 'provider failure retains an unavailable price capability');
    assertEqual(unavailablePrices.observations.every((item) => item.priceEarnings.value === null), true, 'price failure never falls back to current prices');
    assertEqual(unavailablePrices.warnings[0], 'Historical prices unavailable: fixture failure.', 'provider failure evidence remains visible');

    const unsupportedSymbol = buildHistoricalValuationReport({
        symbol: 'ZZZZ', market: 'US', cik: null, companyName: null,
        companyFacts: null, chartPayload: chart, secError: 'SEC has no CIK mapping for ZZZZ.',
    });
    assertEqual(unsupportedSymbol.capabilities.historicalPrices.status, 'available', 'unsupported SEC symbol can retain independent price capability');
    assertEqual(unsupportedSymbol.capabilities.periodCorrectFundamentals.status, 'unavailable', 'unsupported SEC symbol has no filing valuation');
    assertEqual(unsupportedSymbol.warnings[0], 'SEC has no CIK mapping for ZZZZ.', 'unsupported symbol reason remains visible');

    const malaysia = buildHistoricalValuationReport({
        symbol: '1155', market: 'MY', cik: null, companyName: null, companyFacts: null, chartPayload: null,
    });
    assertEqual(malaysia.observations.length, 0, 'unsupported markets never manufacture observations');
    assertEqual(malaysia.capabilities.periodCorrectFundamentals.status, 'unavailable', 'unsupported market capability is explicit');

    const conflictingFacts = structuredClone(companyFacts);
    conflictingFacts.facts['us-gaap'].RevenueFromContractWithCustomerExcludingAssessedTax.units.USD.push(
        fact(999, original.start, original.end, original.filed, original.form, original.accn),
    );
    const conflictReport = buildHistoricalValuationReport({
        symbol: 'MSFT', market: 'US', cik: '0000789019', companyName: 'Microsoft Corp',
        companyFacts: conflictingFacts, chartPayload: chart,
    });
    assertEqual(conflictReport.observations.length, 0, 'conflicting duplicate facts fail closed');
    assertEqual(conflictReport.warnings.some((warning) => warning.includes('conflicting duplicate')), true, 'conflicting duplicate fact reason remains visible');
    assertEqual(historicalValuationLimits.maxObservations, 8, 'historical valuation observation count is bounded');
    assertEqual(historicalValuationLimits.maxPriceRows, 4_000, 'historical price payload row count is bounded');
};

const runSignalCacheTests = async () => {
    type Fixture = { ok: boolean; sequence: number };
    let now = 1_000;
    let loadCount = 0;
    const cache = createSignalCache<Fixture>((value) => value.ok);
    const input = { market: 'US' as const, mode: 'standard' as const, enableSocial: true };
    const load = async () => ({ ok: true, sequence: ++loadCount });

    const first = await cache.get(input, load, { now: () => now });
    const second = await cache.get(input, load, { now: () => now });
    assertEqual(first.status, 'miss', 'signal cache records the first request as a miss');
    assertEqual(second.status, 'hit', 'signal cache reuses a fresh exact-key result');
    assertEqual(second.value.sequence, first.value.sequence, 'signal cache returns the cached value');
    assertEqual(loadCount, 1, 'signal cache loads an exact key only once within the TTL');

    await cache.get({ ...input, mode: 'contrarian' }, load, { now: () => now });
    assertEqual(loadCount, 2, 'signal cache isolates market configuration keys');

    const bypass = await cache.get(input, load, { forceRefresh: true, now: () => now });
    assertEqual(bypass.status, 'bypass', 'explicit refresh bypasses a fresh cache entry');
    assertEqual(loadCount, 3, 'explicit refresh invokes the loader');

    now += SIGNAL_CACHE_TTL_MS + 1;
    await cache.get(input, load, { now: () => now });
    assertEqual(loadCount, 4, 'expired signal entries are reloaded');

    cache.clear();
    let releasePending: ((value: Fixture) => void) | undefined;
    const pendingLoad = () => {
        loadCount += 1;
        return new Promise<Fixture>((resolve) => {
            releasePending = resolve;
        });
    };
    const pendingFirst = cache.get(input, pendingLoad, { now: () => now });
    const pendingSecond = cache.get(input, pendingLoad, { now: () => now });
    assertEqual(loadCount, 5, 'concurrent requests share one in-flight signal load');
    releasePending?.({ ok: true, sequence: loadCount });
    const [resolvedFirst, resolvedSecond] = await Promise.all([pendingFirst, pendingSecond]);
    assertEqual(resolvedFirst.status, 'miss', 'the in-flight owner records a miss');
    assertEqual(resolvedSecond.status, 'shared', 'the concurrent waiter records a shared load');

    cache.clear();
    let rejectedLoads = 0;
    const rejectOnce = async () => {
        rejectedLoads += 1;
        if (rejectedLoads === 1) throw new Error('fixture failure');
        return { ok: true, sequence: rejectedLoads };
    };
    try {
        await cache.get(input, rejectOnce, { now: () => now });
    } catch {
        // Expected: failed loads must not occupy the cache or in-flight map.
    }
    await cache.get(input, rejectOnce, { now: () => now });
    assertEqual(rejectedLoads, 2, 'failed signal loads can be retried');

    cache.clear();
    let uncacheableLoads = 0;
    const uncacheable = async () => ({ ok: false, sequence: ++uncacheableLoads });
    await cache.get(input, uncacheable, { now: () => now });
    await cache.get(input, uncacheable, { now: () => now });
    assertEqual(uncacheableLoads, 2, 'engine-level errors are not cached');
};

const main = async () => {
    runInputTests();
    runFirstRunSetupTests();
    await runResearchQuoteBatchTests();
    await runSignalCacheTests();
    await runPrimaryDocumentEvidenceTests();
    runOutcomeAnalyticsTests();
    runSinceLastVisitTests();
    runPortfolioAnalyticsTests();
    runPortfolioHoldingsImportTests();
    runPortfolioTransactionImportTests();
    runPortfolioTransactionReconciliationTests();
    runCoveredPortfolioAttributionTests();
    await runDividendCashFlowTests();
    runPortfolioSimulationTests();
    runPortfolioFactorExposureTests();
    runSourceHealthTests();
    runMarketReplayTests();
    runProductAnalyticsTests();
    runResearchUrlStateTests();
    runResearchWorkspaceNavigationTests();
    runMarketResearchHandoffTests();
    runMarketWatchlistExposureTests();
    runThesisChangeTests();
    runMarketSensitivityTests();
    runResearchWorkflowQueueTests();
    runLocalResearchSearchTests();
    runEvidenceCoverageTests();
    runInvestmentPolicyTests();
    runResearchReadinessTests();
    runReviewLifecycleTests();
    runWorkspacePinTests();
    await runOwnerAccessTests();
    runCurrencyPerformanceTests();
    runPositionPlanCurrencyTests();
    runEvidenceDocumentDiffTests();
    runScenarioLibraryTests();
    runPaperDecisionTests();
    runRelationshipGraphTests();
    runDiscoveryUniversePolicyTests();
    await runResearchBackupTests();
    runSavedResearchLayoutTests();
    await runResearchNotificationTests();
    runDiscoveryWorkspaceTests();
    runDecisionTests();
    runTechnicalTests();
    runBenchmarkTests();
    runValuationTests();
    runDiscoveryTests();
    runAlertTests();
    runStructuredTriggerTests();
    runInboxTests();
    await runCalendarTests();
    runResearchStrategyTemplateTests();
    runMarketAlertTests();
    runDiscoveryQualityTests();
    runSecCompanyFactsTests();
    runHistoricalValuationTests();
    runDiscoveryHistoryTests();
    runDiscoveryOpportunityTests();
    runDiscoveryRankingTests();
    runDiscoveryFilterTests();
    runPickerTests();
    runInstitutionalOwnershipTests();
    runComparisonTests();
    runResearchAssistantTests();
    console.log('Research regression tests passed.');
};

void main();
