import type {
    DiscoveryPerformance,
    DiscoveryRisk,
    QualityDiscoveryResult,
} from '../types/research-discovery';
import type { ResearchChart } from '../types/research-snapshot';
import {
    applyDiscoveryUniversePolicy,
    defaultDiscoveryUniversePolicy,
    parseDiscoveryUniversePolicy,
    type DiscoveryPolicyExclusionCode,
    type DiscoveryUniversePolicy,
} from './discovery-policy';

export const pickerHorizons = ['1D', '1W', '1M'] as const;
export const pickerRiskProfiles = ['conservative', 'balanced'] as const;
export const pickerMinimumScores = [60, 70, 80] as const;
export const pickerPickCounts = [3, 5, 10] as const;
export const pickerMaximumPerSector = [1, 2, 3, 10] as const;
export const pickerRunLimit = 20;

export type PickerHorizon = typeof pickerHorizons[number];
export type PickerRiskProfile = typeof pickerRiskProfiles[number];

export type PickerConfig = {
    readonly horizon: PickerHorizon;
    readonly riskProfile: PickerRiskProfile;
    readonly minimumScore: typeof pickerMinimumScores[number];
    readonly pickCount: typeof pickerPickCounts[number];
    readonly maximumPerSector: typeof pickerMaximumPerSector[number];
    readonly excludeSavedSymbols: boolean;
};

export type PickerEvidenceState = 'collecting' | 'limited' | 'observational';

export type PickerCohortEvidence = {
    readonly state: PickerEvidenceState;
    readonly averageReturnPercent: number | null;
    readonly positiveRatePercent: number | null;
    readonly trackedCount: number;
};

export type PickerCandidate = QualityDiscoveryResult & {
    readonly outlook: 'Strong current setup' | 'Favorable current setup' | 'Watch setup';
    readonly policyScore: number;
    readonly policyAdjustment: number;
    readonly policyReasons: readonly string[];
};

export type PickerRunObservation = {
    readonly observedAt: string;
    readonly price: number;
};

export type PickerRunPick = {
    readonly symbol: string;
    readonly name: string;
    readonly price: number;
    readonly discoveryScore: number;
    readonly risk: DiscoveryRisk;
    readonly category: QualityDiscoveryResult['category'];
    readonly sector: string;
    readonly policyAdjustment: number;
    readonly outcome: PickerRunObservation | null;
};

export type PickerStrategySnapshot = {
    readonly id: string;
    readonly name: string;
    readonly policy: DiscoveryUniversePolicy;
};

export type PickerRun = {
    readonly id: string;
    readonly createdAt: string;
    readonly discoveryGeneratedAt: string;
    readonly entrySessionDate?: string;
    readonly config: PickerConfig;
    readonly strategy: PickerStrategySnapshot | null;
    readonly benchmark: {
        readonly symbol: 'VOO';
        readonly entryPrice: number | null;
        readonly outcome: PickerRunObservation | null;
    };
    readonly picks: readonly PickerRunPick[];
};

export type PickerRunSummary = {
    readonly state: 'collecting' | 'due' | 'partial' | 'resolved';
    readonly dueAt: string;
    readonly trackedCount: number;
    readonly averageReturnPercent: number | null;
    readonly positiveRatePercent: number | null;
    readonly benchmarkReturnPercent: number | null;
    readonly relativeReturnPercent: number | null;
};

export type PickerSelectionOptions = {
    readonly policy?: DiscoveryUniversePolicy;
    readonly savedSymbols?: readonly string[];
};

export const pickerSelectionExclusionCodes = [
    'discovery-policy-sector',
    'discovery-policy-liquidity',
    'discovery-policy-risk',
    'discovery-policy-valuation',
    'high-risk',
    'conservative-profile',
    'minimum-score',
    'saved-symbol',
    'sector-cap',
    'shortlist-cutoff',
] as const;

export const pickerEvidenceLimitationCodes = [
    'quality-unavailable',
    'valuation-unavailable',
] as const;

export type PickerSelectionExclusionCode = typeof pickerSelectionExclusionCodes[number];
export type PickerEvidenceLimitationCode = typeof pickerEvidenceLimitationCodes[number];

export type PickerSelectionCounts = {
    readonly scanned: number;
    readonly policyEligible: number;
    readonly riskScoreEligible: number;
    readonly diversificationEligible: number;
    readonly shortlisted: number;
};

export type PickerSelectionDecision = {
    readonly symbol: string;
    readonly outcome: 'selected' | 'excluded';
    readonly exclusionReason: PickerSelectionExclusionCode | null;
    readonly evidenceLimitations: readonly PickerEvidenceLimitationCode[];
    readonly rules: readonly PickerRuleCheck[];
};

export type PickerRuleCheck = {
    readonly code: PickerSelectionExclusionCode;
    readonly label: string;
    readonly status: 'passed' | 'failed' | 'missing-input' | 'not-evaluated';
};

export type PickerSelectionTrace = {
    readonly selected: readonly PickerCandidate[];
    readonly decisions: readonly PickerSelectionDecision[];
    readonly counts: PickerSelectionCounts;
    readonly exclusionCounts: Readonly<Record<PickerSelectionExclusionCode, number>>;
};

export type PickerCandidateEvidenceStatus = 'confirmed' | 'partial' | 'unconfirmed';

export type PickerCandidateBrief = {
    readonly support: string;
    readonly riskOrUnknown: string;
    readonly evidenceStatus: PickerCandidateEvidenceStatus;
};

export type PickerRejectionSummary = {
    readonly code: PickerSelectionExclusionCode;
    readonly label: string;
    readonly count: number;
    readonly exampleSymbols: readonly string[];
};

const pickerExclusionLabels: Readonly<Record<PickerSelectionExclusionCode, string>> = {
    'discovery-policy-sector': 'Outside saved sectors',
    'discovery-policy-liquidity': 'Below saved liquidity floor',
    'discovery-policy-risk': 'Above saved risk limit',
    'discovery-policy-valuation': 'Excluded by saved valuation rule',
    'high-risk': 'High risk',
    'conservative-profile': 'Outside conservative risk or valuation profile',
    'minimum-score': 'Below minimum score',
    'saved-symbol': 'Already in the Research watchlist',
    'sector-cap': 'Sector cap reached',
    'shortlist-cutoff': 'Below shortlist cutoff',
};

export const buildPickerCandidateBrief = (candidate: PickerCandidate): PickerCandidateBrief => {
    const qualityAvailable = candidate.qualityScore !== null;
    const valuationAvailable = candidate.valuation.guardrail !== 'unavailable';
    const evidenceStatus: PickerCandidateEvidenceStatus = qualityAvailable && valuationAvailable
        ? 'confirmed'
        : qualityAvailable || valuationAvailable
            ? 'partial'
            : 'unconfirmed';
    const support = (qualityAvailable ? candidate.qualityReasons[0] : null)
        ?? candidate.reasons[0]
        ?? 'The current Discovery score uses the available trend and risk inputs.';
    const riskOrUnknown = candidate.flags[0]
        ?? (candidate.risk !== 'low' ? `Current risk is ${candidate.risk}.` : null)
        ?? (candidate.valuation.guardrail === 'extreme' || candidate.valuation.guardrail === 'expensive'
            ? `Valuation guardrail is ${candidate.valuation.guardrail}.`
            : null)
        ?? (!valuationAvailable ? 'Valuation evidence is unavailable.' : null)
        ?? (!qualityAvailable ? 'Business quality evidence is unconfirmed.' : null)
        ?? 'No principal risk is identified by this bounded scan; complete Research before acting.';
    return { support, riskOrUnknown, evidenceStatus };
};

export const buildPickerRejectionSummary = (
    trace: PickerSelectionTrace,
    maximumExampleSymbols = 5,
): readonly PickerRejectionSummary[] => {
    let remainingExamples = Math.max(0, Math.floor(maximumExampleSymbols));
    return pickerSelectionExclusionCodes.flatMap((code) => {
        const count = trace.exclusionCounts[code];
        if (count === 0) return [];
        const exampleSymbols = trace.decisions
            .filter((decision) => decision.exclusionReason === code)
            .slice(0, remainingExamples)
            .map((decision) => decision.symbol);
        remainingExamples -= exampleSymbols.length;
        return [{ code, label: pickerExclusionLabels[code], count, exampleSymbols }];
    });
};

const oneOf = <T extends string | number>(value: unknown, values: readonly T[]): value is T =>
    values.some((candidate) => candidate === value);

export const parsePickerConfig = (value: unknown): PickerConfig | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const candidate = Object.fromEntries(Object.entries(value));
    const maximumPerSector = candidate.maximumPerSector === undefined ? 10 : candidate.maximumPerSector;
    const excludeSavedSymbols = candidate.excludeSavedSymbols === undefined ? false : candidate.excludeSavedSymbols;
    if (!oneOf(candidate.horizon, pickerHorizons)
        || !oneOf(candidate.riskProfile, pickerRiskProfiles)
        || !oneOf(candidate.minimumScore, pickerMinimumScores)
        || !oneOf(candidate.pickCount, pickerPickCounts)
        || !oneOf(maximumPerSector, pickerMaximumPerSector)
        || typeof excludeSavedSymbols !== 'boolean') return null;
    return {
        horizon: candidate.horizon,
        riskProfile: candidate.riskProfile,
        minimumScore: candidate.minimumScore,
        pickCount: candidate.pickCount,
        maximumPerSector,
        excludeSavedSymbols,
    };
};

const outlookFor = (candidate: QualityDiscoveryResult): PickerCandidate['outlook'] => {
    if (candidate.discoveryScore >= 80 && candidate.risk === 'low') return 'Strong current setup';
    if (candidate.discoveryScore >= 70) return 'Favorable current setup';
    return 'Watch setup';
};

const pickerCandidate = (
    row: ReturnType<typeof applyDiscoveryUniversePolicy>['rows'][number],
): PickerCandidate => ({
    ...row.candidate,
    outlook: outlookFor(row.candidate),
    policyScore: row.policyScore,
    policyAdjustment: row.adjustment,
    policyReasons: row.reasons,
});

const evidenceLimitationsFor = (
    candidate: QualityDiscoveryResult,
): readonly PickerEvidenceLimitationCode[] => {
    const limitations: PickerEvidenceLimitationCode[] = [];
    if (candidate.qualityScore === null) limitations.push('quality-unavailable');
    if (candidate.valuation.guardrail === 'unavailable') limitations.push('valuation-unavailable');
    return limitations;
};

const policyExclusionReason = (
    code: DiscoveryPolicyExclusionCode,
    candidate: QualityDiscoveryResult,
): PickerSelectionExclusionCode => {
    if (code === 'sector') return 'discovery-policy-sector';
    if (code === 'liquidity') return 'discovery-policy-liquidity';
    if (code === 'valuation') return 'discovery-policy-valuation';
    return candidate.risk === 'high' ? 'high-risk' : 'discovery-policy-risk';
};

const pickerEligibilityExclusion = (
    candidate: QualityDiscoveryResult,
    config: PickerConfig,
): PickerSelectionExclusionCode | null => {
    if (candidate.risk === 'high') return 'high-risk';
    if (config.riskProfile === 'conservative'
        && (candidate.risk !== 'low' || candidate.valuation.guardrail === 'extreme')) {
        return 'conservative-profile';
    }
    return candidate.discoveryScore < config.minimumScore ? 'minimum-score' : null;
};

const emptyExclusionCounts = (): Record<PickerSelectionExclusionCode, number> =>
    Object.fromEntries(pickerSelectionExclusionCodes.map((code) => [code, 0])) as Record<PickerSelectionExclusionCode, number>;

type PickerRule = Omit<PickerRuleCheck, 'status'> & {
    readonly missingInput?: (candidate: QualityDiscoveryResult) => boolean;
};

const missingValuation = (candidate: QualityDiscoveryResult) => candidate.valuation.guardrail === 'unavailable';

const activePickerRules = (policy: DiscoveryUniversePolicy, config: PickerConfig, options: PickerSelectionOptions) => {
    // Follow selection order, including the Discovery gates applied before Picker ranking.
    const rules: PickerRule[] = [];
    if (policy.sectors.length > 0) rules.push({ code: 'discovery-policy-sector', label: 'Allowed sectors' });
    rules.push(
        { code: 'discovery-policy-liquidity', label: `Dollar volume of at least $${policy.minimumDollarVolume / 1_000_000}M` },
        { code: 'discovery-policy-risk', label: `Discovery risk limit (${policy.maximumRisk})` },
    );
    if (policy.excludeExtremeValuation) rules.push({ code: 'discovery-policy-valuation', label: 'Exclude extreme valuations', missingInput: missingValuation });
    if (config.riskProfile === 'conservative') rules.push({ code: 'conservative-profile', label: 'Conservative profile (low risk and no extreme valuation)', missingInput: missingValuation });
    rules.push({ code: 'minimum-score', label: `Discovery score of at least ${config.minimumScore}` });
    if (config.excludeSavedSymbols) rules.push({ code: 'saved-symbol', label: 'Skip saved securities', missingInput: () => options.savedSymbols === undefined });
    rules.push(
        { code: 'sector-cap', label: `Per-sector limit (${config.maximumPerSector})` },
        { code: 'shortlist-cutoff', label: `Shortlist size (${config.pickCount})` },
    );
    return rules;
};

const pickerRuleChecks = (
    rules: readonly PickerRule[],
    candidate: QualityDiscoveryResult,
    exclusionReason: PickerSelectionExclusionCode | null,
): readonly PickerRuleCheck[] => {
    // The high-risk exclusion is reported as a distinct reason for the Discovery risk gate.
    const failedRule = exclusionReason === 'high-risk' ? 'discovery-policy-risk' : exclusionReason;
    let stopped = false;
    return rules.map(({ code, label, missingInput }) => {
        if (stopped) return { code, label, status: 'not-evaluated' };
        if (code === failedRule) {
            stopped = true;
            return { code, label, status: 'failed' };
        }
        return { code, label, status: missingInput?.(candidate) ? 'missing-input' : 'passed' };
    });
};

export const explainPickerSelection = (
    data: {
        readonly candidates: readonly QualityDiscoveryResult[];
        readonly contenders: readonly QualityDiscoveryResult[];
    },
    config: PickerConfig,
    options: PickerSelectionOptions = {},
): PickerSelectionTrace => {
    const bySymbol = new Map<string, QualityDiscoveryResult>();
    for (const candidate of [...data.candidates, ...data.contenders]) {
        if (!bySymbol.has(candidate.symbol)) bySymbol.set(candidate.symbol, candidate);
    }

    const policy = options.policy ?? defaultDiscoveryUniversePolicy;
    const policyResult = applyDiscoveryUniversePolicy([...bySymbol.values()], policy);
    const rules = activePickerRules(policy, config, options);
    const ranked = [...policyResult.rows].sort((left, right) => right.policyScore - left.policyScore
        || left.candidate.riskScore - right.candidate.riskScore
        || left.candidate.symbol.localeCompare(right.candidate.symbol));
    const savedSymbols = new Set(options.savedSymbols ?? []);
    const decisionsBySymbol = new Map<string, PickerSelectionDecision>();
    const exclusionCounts = emptyExclusionCounts();
    const recordExclusion = (
        candidate: QualityDiscoveryResult,
        exclusionReason: PickerSelectionExclusionCode,
    ) => {
        decisionsBySymbol.set(candidate.symbol, {
            symbol: candidate.symbol,
            outcome: 'excluded',
            exclusionReason,
            evidenceLimitations: evidenceLimitationsFor(candidate),
            rules: pickerRuleChecks(rules, candidate, exclusionReason),
        });
        exclusionCounts[exclusionReason] += 1;
    };

    for (const exclusion of policyResult.excluded) {
        const candidate = bySymbol.get(exclusion.symbol);
        if (candidate) recordExclusion(candidate, policyExclusionReason(exclusion.code, candidate));
    }

    const riskScoreEligible = ranked.filter((row) => {
        const exclusionReason = pickerEligibilityExclusion(row.candidate, config);
        if (exclusionReason) recordExclusion(row.candidate, exclusionReason);
        return exclusionReason === null;
    });

    const sectorCounts = new Map<string, number>();
    const diversificationEligible = riskScoreEligible.filter((row) => {
        if (config.excludeSavedSymbols && savedSymbols.has(row.candidate.symbol)) {
            recordExclusion(row.candidate, 'saved-symbol');
            return false;
        }
        const sectorCount = sectorCounts.get(row.candidate.sector) ?? 0;
        if (sectorCount >= config.maximumPerSector) {
            recordExclusion(row.candidate, 'sector-cap');
            return false;
        }
        sectorCounts.set(row.candidate.sector, sectorCount + 1);
        return true;
    });

    const shortlistedRows = diversificationEligible.slice(0, config.pickCount);
    for (const row of shortlistedRows) {
        decisionsBySymbol.set(row.candidate.symbol, {
            symbol: row.candidate.symbol,
            outcome: 'selected',
            exclusionReason: null,
            evidenceLimitations: evidenceLimitationsFor(row.candidate),
            rules: pickerRuleChecks(rules, row.candidate, null),
        });
    }
    for (const row of diversificationEligible.slice(config.pickCount)) {
        recordExclusion(row.candidate, 'shortlist-cutoff');
    }

    return {
        selected: shortlistedRows.map(pickerCandidate),
        decisions: [...bySymbol.keys()].flatMap((symbol) => {
            const decision = decisionsBySymbol.get(symbol);
            return decision ? [decision] : [];
        }),
        counts: {
            scanned: bySymbol.size,
            policyEligible: policyResult.rows.length,
            riskScoreEligible: riskScoreEligible.length,
            diversificationEligible: diversificationEligible.length,
            shortlisted: shortlistedRows.length,
        },
        exclusionCounts,
    };
};

export const selectPickerCandidates = (
    data: {
        readonly candidates: readonly QualityDiscoveryResult[];
        readonly contenders: readonly QualityDiscoveryResult[];
    },
    config: PickerConfig,
    options: PickerSelectionOptions = {},
): readonly PickerCandidate[] => explainPickerSelection(data, config, options).selected;

export const pickerCohortEvidence = (
    performance: readonly DiscoveryPerformance[],
    horizon: PickerHorizon,
): PickerCohortEvidence => {
    const period = performance.find((candidate) => candidate.period === horizon);
    const trackedCount = period?.trackedCount ?? 0;
    return {
        state: trackedCount === 0 ? 'collecting' : trackedCount < 5 ? 'limited' : 'observational',
        averageReturnPercent: period?.averageReturnPercent ?? null,
        positiveRatePercent: period && trackedCount > 0
            ? Math.round((period.winnerCount / trackedCount) * 100)
            : null,
        trackedCount,
    };
};

export const createPickerRun = (
    createdAt: string,
    discoveryGeneratedAt: string,
    config: PickerConfig,
    picks: readonly PickerCandidate[],
    options: {
        readonly strategy?: PickerStrategySnapshot | null;
        readonly benchmarkEntryPrice?: number | null;
        readonly entrySessionDate?: string;
    } = {},
): PickerRun => ({
    id: `picker:${createdAt}`,
    createdAt,
    discoveryGeneratedAt,
    ...(options.entrySessionDate && { entrySessionDate: options.entrySessionDate }),
    config,
    strategy: options.strategy ?? null,
    benchmark: {
        symbol: 'VOO',
        entryPrice: finitePositive(options.benchmarkEntryPrice) ? options.benchmarkEntryPrice : null,
        outcome: null,
    },
    picks: picks.map((pick) => ({
        symbol: pick.symbol,
        name: pick.name,
        price: pick.price,
        discoveryScore: pick.discoveryScore,
        risk: pick.risk,
        category: pick.category,
        sector: pick.sector,
        policyAdjustment: pick.policyAdjustment,
        outcome: null,
    })),
});

const finitePositive = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0;

const finiteNumber = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value);

const parseObservation = (value: unknown): PickerRunObservation | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const candidate = Object.fromEntries(Object.entries(value));
    if (typeof candidate.observedAt !== 'string'
        || Number.isNaN(Date.parse(candidate.observedAt))
        || !finitePositive(candidate.price)) return null;
    return {
        observedAt: new Date(candidate.observedAt).toISOString(),
        price: candidate.price,
    };
};

const parseStrategy = (value: unknown): PickerStrategySnapshot | null => {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'object' || Array.isArray(value)) return null;
    const candidate = Object.fromEntries(Object.entries(value));
    const policy = parseDiscoveryUniversePolicy(candidate.policy);
    if (typeof candidate.id !== 'string'
        || !/^[a-z0-9-]{1,48}$/.test(candidate.id)
        || typeof candidate.name !== 'string'
        || !candidate.name.trim()
        || candidate.name.length > 40
        || !policy) return null;
    return { id: candidate.id, name: candidate.name.trim(), policy };
};

const parsePickerRun = (value: unknown): PickerRun | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const candidate = Object.fromEntries(Object.entries(value));
    const config = parsePickerConfig(candidate.config);
    if (typeof candidate.id !== 'string'
        || typeof candidate.createdAt !== 'string'
        || Number.isNaN(Date.parse(candidate.createdAt))
        || typeof candidate.discoveryGeneratedAt !== 'string'
        || Number.isNaN(Date.parse(candidate.discoveryGeneratedAt))
        || !config
        || !Array.isArray(candidate.picks)) return null;
    const picks = candidate.picks.flatMap((entry): PickerRunPick[] => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
        const pick = Object.fromEntries(Object.entries(entry));
        const symbol = typeof pick.symbol === 'string' ? pick.symbol.trim().toUpperCase().slice(0, 12) : '';
        const outcome = pick.outcome === null || pick.outcome === undefined ? null : parseObservation(pick.outcome);
        if (!symbol
            || typeof pick.name !== 'string'
            || !finitePositive(pick.price)
            || !finiteNumber(pick.discoveryScore)
            || pick.discoveryScore < 0
            || pick.discoveryScore > 100
            || !oneOf(pick.risk, ['low', 'moderate', 'high'] as const)
            || !oneOf(pick.category, [
                'quality compounder', 'cyclical acceleration', 'turnaround',
                'momentum only', 'fundamentally unsupported', 'unconfirmed',
            ] as const)
            || (pick.outcome !== null && pick.outcome !== undefined && !outcome)) return [];
        return [{
            symbol,
            name: pick.name.trim().slice(0, 120),
            price: pick.price,
            discoveryScore: pick.discoveryScore,
            risk: pick.risk,
            category: pick.category,
            sector: typeof pick.sector === 'string' && pick.sector.trim() ? pick.sector.trim().slice(0, 80) : 'Unknown',
            policyAdjustment: finiteNumber(pick.policyAdjustment) ? pick.policyAdjustment : 0,
            outcome,
        }];
    });
    if (picks.length === 0 || picks.length > 10) return null;
    const benchmarkRecord = candidate.benchmark && typeof candidate.benchmark === 'object' && !Array.isArray(candidate.benchmark)
        ? Object.fromEntries(Object.entries(candidate.benchmark))
        : null;
    const benchmarkOutcome = benchmarkRecord?.outcome === null || benchmarkRecord?.outcome === undefined
        ? null
        : parseObservation(benchmarkRecord.outcome);
    if (benchmarkRecord?.outcome !== null && benchmarkRecord?.outcome !== undefined && !benchmarkOutcome) return null;
    const parsedStrategy = parseStrategy(candidate.strategy);
    if (candidate.strategy !== null && candidate.strategy !== undefined && !parsedStrategy) return null;
    return {
        id: candidate.id.slice(0, 100),
        createdAt: new Date(candidate.createdAt).toISOString(),
        discoveryGeneratedAt: new Date(candidate.discoveryGeneratedAt).toISOString(),
        ...(typeof candidate.entrySessionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(candidate.entrySessionDate)
            && !Number.isNaN(Date.parse(candidate.entrySessionDate))
            && new Date(candidate.entrySessionDate).toISOString().slice(0, 10) === candidate.entrySessionDate
            && { entrySessionDate: candidate.entrySessionDate }),
        config,
        strategy: parsedStrategy,
        benchmark: {
            symbol: 'VOO',
            entryPrice: finitePositive(benchmarkRecord?.entryPrice) ? benchmarkRecord.entryPrice : null,
            outcome: benchmarkOutcome,
        },
        picks,
    };
};

export const parsePickerRuns = (value: unknown): readonly PickerRun[] => {
    if (!Array.isArray(value)) return [];
    const byId = new Map<string, PickerRun>();
    for (const entry of value) {
        const parsed = parsePickerRun(entry);
        if (parsed) byId.set(parsed.id, parsed);
    }
    return [...byId.values()]
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
        .slice(0, pickerRunLimit);
};

export const addPickerRun = (
    current: readonly PickerRun[],
    run: PickerRun,
): readonly PickerRun[] => parsePickerRuns([run, ...current]);

export const removePickerRun = (
    current: readonly PickerRun[],
    id: string,
): readonly PickerRun[] => current.filter((run) => run.id !== id);

export const pickerObservedMovePercent = (entryPrice: number, currentPrice: number | null): number | null =>
    currentPrice === null || !finitePositive(entryPrice) || !finitePositive(currentPrice)
        ? null
        : Number((((currentPrice - entryPrice) / entryPrice) * 100).toFixed(2));

const horizonDays: Readonly<Record<PickerHorizon, number>> = { '1D': 1, '1W': 7, '1M': 30 };

export const pickerRunDueAt = (run: PickerRun): string =>
    new Date(Date.parse(run.createdAt) + horizonDays[run.config.horizon] * 86_400_000).toISOString();

const usSessionDate = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function pickerSessionPrices(charts: ReadonlyMap<string, ResearchChart>, symbols: readonly string[], cutoff: string) {
    const at = Date.parse(cutoff);
    if (!Number.isFinite(at)) return null;
    const localDay = usSessionDate.format(at);
    const earliest = new Date(Date.parse(localDay) - 4 * 86_400_000).toISOString().slice(0, 10);
    // Use the benchmark session as the anchor even when one of the picks has a data gap.
    const date = charts.get('VOO')?.points.reduce((latest, { time }) =>
        time >= earliest && time < localDay && time > latest ? time : latest, '');
    return date ? pickerPricesAtSession(charts, symbols, date) : null;
}

function pickerPricesAtSession(charts: ReadonlyMap<string, ResearchChart>, symbols: readonly string[], date: string) {
    const prices = new Map<string, number>();
    for (const symbol of new Set(['VOO', ...symbols])) {
        const chart = charts.get(symbol);
        const matching = chart?.points.filter(point => point.time === date);
        if (chart?.provenance?.currency !== 'USD' || matching?.length !== 1 || !finitePositive(matching[0].close)) return null;
        prices.set(symbol, matching[0].close);
    }
    return { date, prices };
}

export function resolvePickerSessionRun(run: PickerRun, charts: ReadonlyMap<string, ResearchChart>, now: string): PickerRun {
    const dueAt = pickerRunDueAt(run);
    if (!run.entrySessionDate || run.benchmark.outcome || !(Date.parse(now) >= Date.parse(dueAt))) return run;
    const symbols = run.picks.map(pick => pick.symbol);
    let close = pickerSessionPrices(charts, symbols, dueAt);
    if (close?.date === run.entrySessionDate) {
        const today = usSessionDate.format(Date.parse(now));
        const entryDate = run.entrySessionDate;
        // If no new session elapsed, wait for the first subsequent completed trading date.
        const nextDate = charts.get('VOO')?.points.reduce((earliest, { time }) =>
            time > entryDate && time < today && (!earliest || time < earliest) ? time : earliest, '');
        close = nextDate ? pickerPricesAtSession(charts, symbols, nextDate) : null;
    }
    if (!close || close.date <= run.entrySessionDate) return run;
    // A split can restate the entry candle in the provider history. Compare only unchanged prices.
    const sameEntry = (symbol: string, price: number | null) =>
        charts.get(symbol)?.points.some(point => point.time === run.entrySessionDate && point.close === price);
    if (!sameEntry('VOO', run.benchmark.entryPrice) || run.picks.some(pick => !sameEntry(pick.symbol, pick.price))) return run;
    const observedAt = new Date(close.date).toISOString();
    const observations = new Map([...close.prices].map(([symbol, price]) => [symbol, { observedAt, price }]));
    return {
        ...run,
        picks: run.picks.map(pick => ({ ...pick, outcome: observations.get(pick.symbol) ?? null })),
        benchmark: { ...run.benchmark, outcome: observations.get('VOO') ?? null },
    };
}

export const resolvePickerRuns = (
    current: readonly PickerRun[],
    observedPrices: ReadonlyMap<string, number>,
    observedAt: string,
): readonly PickerRun[] => {
    const observationTime = Date.parse(observedAt);
    if (!Number.isFinite(observationTime)) return current;
    return current.map((run) => {
        if (run.entrySessionDate || observationTime < Date.parse(pickerRunDueAt(run))) return run;
        const picks = run.picks.map((pick) => {
            if (pick.outcome) return pick;
            const price = observedPrices.get(pick.symbol);
            return finitePositive(price) ? { ...pick, outcome: { observedAt: new Date(observedAt).toISOString(), price } } : pick;
        });
        const benchmarkPrice = observedPrices.get(run.benchmark.symbol);
        const benchmark = run.benchmark.outcome || !finitePositive(run.benchmark.entryPrice) || !finitePositive(benchmarkPrice)
            ? run.benchmark
            : { ...run.benchmark, outcome: { observedAt: new Date(observedAt).toISOString(), price: benchmarkPrice } };
        return { ...run, picks, benchmark };
    });
};

const average = (values: readonly number[]): number | null =>
    values.length === 0 ? null : Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2));

export const pickerRunSummary = (
    run: PickerRun,
    livePrices: ReadonlyMap<string, number>,
    now: string,
): PickerRunSummary => {
    const dueAt = pickerRunDueAt(run);
    const due = Date.parse(now) >= Date.parse(dueAt);
    const returns = run.picks.flatMap((pick) => {
        const observedPrice = due ? pick.outcome?.price ?? null : run.entrySessionDate ? null : livePrices.get(pick.symbol) ?? null;
        const move = pickerObservedMovePercent(pick.price, observedPrice);
        return move === null ? [] : [move];
    });
    const benchmarkObserved = due ? run.benchmark.outcome?.price ?? null : run.entrySessionDate ? null : livePrices.get(run.benchmark.symbol) ?? null;
    const benchmarkReturnPercent = run.benchmark.entryPrice === null
        ? null
        : pickerObservedMovePercent(run.benchmark.entryPrice, benchmarkObserved);
    const averageReturnPercent = average(returns);
    const state = !due
        ? 'collecting'
        : returns.length === 0
            ? 'due'
            : returns.length < run.picks.length
                ? 'partial'
                : 'resolved';
    return {
        state,
        dueAt,
        trackedCount: returns.length,
        averageReturnPercent,
        positiveRatePercent: returns.length === 0
            ? null
            : Math.round((returns.filter((value) => value > 0).length / returns.length) * 100),
        benchmarkReturnPercent,
        relativeReturnPercent: averageReturnPercent === null || benchmarkReturnPercent === null
            ? null
            : Number((averageReturnPercent - benchmarkReturnPercent).toFixed(2)),
    };
};
