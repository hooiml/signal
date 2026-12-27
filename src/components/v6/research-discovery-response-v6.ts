import { discoveryUtcDay, parseDiscoveryRankCoverage, recentDiscoveryRankHistory, validDiscoveryQuoteTime } from '@/lib/research/discovery-history';
import { parseDiscoverySession, recordedTradingChecks, validSessionDates } from '@/lib/research/discovery-sessions';
import { rankComponents } from '@/lib/research/discovery-score';
import { isSecShareProvenance } from '@/lib/research/snapshot-input';
import { discoveryQualityKeys, discoveryTechnicalRiskKeys, discoveryValuationGaps, isEarningsSource, type DiscoveryQualityCoverage } from '@/lib/types/research-discovery';
import type {
    DiscoveryCategory,
    DiscoveryCatalyst,
    DiscoveryComparisonRow,
    DiscoveryContender,
    DiscoveryDailyChanges,
    DiscoveryRankHistoryRow,
    DiscoveryRankHistoryScan,
    DiscoveryRankTimeline,
    DiscoveryTimelineDay,
    DiscoveryTimelineRow,
    DiscoveryResponse,
    EarlyTrendStage,
    InstitutionalOwnershipBuyer,
    InstitutionalOwnershipEvidence,
    QualityDiscoveryResult,
    ValuationGuardrail,
} from '@/lib/types/research-discovery';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNullableNumber = (value: unknown) => value === null || typeof value === 'number';
const discoveryCategories: readonly DiscoveryCategory[] = ['quality compounder', 'cyclical acceleration', 'turnaround', 'momentum only', 'fundamentally unsupported', 'unconfirmed'];
const earlyTrendStages: readonly EarlyTrendStage[] = ['emerging', 'confirmed', 'extended', 'not ready'];
const valuationGuardrails: readonly ValuationGuardrail[] = ['attractive', 'fair', 'expensive', 'extreme', 'unavailable'];
const isListedValue = <T extends string>(value: unknown, values: readonly T[]): value is T =>
    typeof value === 'string' && values.some((candidate) => candidate === value);

const isCatalyst = (value: unknown): value is DiscoveryCatalyst => {
    if (!isRecord(value)) return false;
    return typeof value.date === 'string' && value.type === 'earnings'
        && (value.timing === 'pre-market' || value.timing === 'after-hours' || value.timing === 'time-not-supplied')
        && (value.fiscalQuarterEnding === null || typeof value.fiscalQuarterEnding === 'string')
        && (value.epsForecast === null || typeof value.epsForecast === 'string')
        && isEarningsSource(value.source);
};

const isBuyer = (value: unknown): value is InstitutionalOwnershipBuyer => {
    if (!isRecord(value)) return false;
    return typeof value.name === 'string' && typeof value.reportDate === 'string'
        && typeof value.sharesHeld === 'number' && typeof value.sharesAdded === 'number'
        && isNullableNumber(value.positionChangePercent) && typeof value.newPosition === 'boolean'
        && isNullableNumber(value.marketValueThousands)
        && (value.sourceUrl === null || typeof value.sourceUrl === 'string');
};

const isOwnership = (value: unknown): value is InstitutionalOwnershipEvidence => {
    if (!isRecord(value)) return false;
    return (value.activity === 'increases-led' || value.activity === 'mixed' || value.activity === 'decreases-led')
        && isNullableNumber(value.institutionalOwnershipPercent)
        && isNullableNumber(value.increasedShares) && isNullableNumber(value.decreasedShares)
        && (value.reportPeriod === null || typeof value.reportPeriod === 'string')
        && Array.isArray(value.buyers) && value.buyers.every(isBuyer)
        && value.source === 'Nasdaq institutional holdings' && typeof value.sourceUrl === 'string';
};

function isQualityCoverage(value: unknown): value is DiscoveryQualityCoverage {
    if (!isRecord(value) || !Array.isArray(value.checks) || value.checks.length !== discoveryQualityKeys.length) return false;
    const checks = value.checks;
    return checks.every(check => isRecord(check) && isListedValue(check.key, discoveryQualityKeys)
        && Array.isArray(check.reportingPeriods) && check.reportingPeriods.every(period => typeof period === 'string' && period.length > 0)
        && (check.currency === undefined || (typeof check.currency === 'string' && /^[A-Z]{3}$/.test(check.currency)))
        && (check.value === null ? typeof check.missingReason === 'string' && check.missingReason.trim().length > 0
            : Number.isFinite(check.value) && check.missingReason === null))
        && new Set(checks.map(check => check.key)).size === discoveryQualityKeys.length
        && (value.balanceComparisonGap === undefined || isListedValue(value.balanceComparisonGap, ['date', 'currency', 'basis', 'missing']))
        && value.availableCount === checks.filter(check => check.value !== null).length;
}

const isCandidate = (value: unknown): value is QualityDiscoveryResult => {
    if (!isRecord(value)) return false;
    return typeof value.symbol === 'string' && typeof value.name === 'string'
        && typeof value.price === 'number' && typeof value.trendScore === 'number'
        && (value.priceObservedAt === undefined || (typeof value.priceObservedAt === 'string'
            && Number.isFinite(Date.parse(value.priceObservedAt))))
        && typeof value.riskScore === 'number' && (value.risk === 'low' || value.risk === 'moderate' || value.risk === 'high')
        && typeof value.momentum3MonthPercent === 'number' && typeof value.momentum6MonthPercent === 'number'
        && (value.momentum3MonthAvailable === undefined || typeof value.momentum3MonthAvailable === 'boolean')
        && (value.momentum6MonthAvailable === undefined || typeof value.momentum6MonthAvailable === 'boolean')
        && isNullableNumber(value.qualityScore) && typeof value.discoveryScore === 'number'
        && (value.qualityCoverage === undefined || isQualityCoverage(value.qualityCoverage))
        && isListedValue(value.category, discoveryCategories)
        && typeof value.sector === 'string' && typeof value.sectorRelativeStrengthPercent === 'number'
        && isNullableNumber(value.scoreChange1Day) && isNullableNumber(value.scoreChange1Week)
        && isNullableNumber(value.scoreChange1Month) && isNullableNumber(value.rankChange1Week)
        && (value.isNewToRankedList === undefined || typeof value.isNewToRankedList === 'boolean')
        && (value.riskMissingChecks === undefined || (Array.isArray(value.riskMissingChecks)
            && value.riskMissingChecks.every(key => isListedValue(key, discoveryTechnicalRiskKeys))
            && new Set(value.riskMissingChecks).size === value.riskMissingChecks.length))
        && typeof value.firstSeenAt === 'string' && isListedValue(value.earlyTrendStage, earlyTrendStages)
        && isRecord(value.valuation) && isListedValue(value.valuation.guardrail, valuationGuardrails)
        && (value.valuation.gap === undefined || isListedValue(value.valuation.gap, Object.keys(discoveryValuationGaps)))
        && (value.valuation.splitSource === undefined || value.valuation.splitSource === 'Nasdaq split calendar')
        && (value.valuation.secShare === undefined || (isSecShareProvenance(value.valuation.secShare)
            && value.valuation.secShare.basis !== 'diluted average'
            && (!value.valuation.secShare.inline || value.valuation.secShare.inline.symbol === value.symbol)))
        && isNullableNumber(value.valuation.priceEarnings) && isNullableNumber(value.valuation.priceSales)
        && isNullableNumber(value.valuation.freeCashFlowYieldPercent)
        && (value.catalyst === null || isCatalyst(value.catalyst))
        && (value.nextEarnings == null || isCatalyst(value.nextEarnings))
        && (value.ownership === null || isOwnership(value.ownership))
        && Array.isArray(value.reasons) && value.reasons.every((reason) => typeof reason === 'string')
        && Array.isArray(value.qualityReasons) && value.qualityReasons.every((reason) => typeof reason === 'string')
        && Array.isArray(value.flags) && value.flags.every((flag) => typeof flag === 'string');
};

const isContender = (value: unknown): value is DiscoveryContender => {
    if (!isCandidate(value) || !isRecord(value)) return false;
    return typeof Object.fromEntries(Object.entries(value)).contenderReason === 'string';
};

const isSymbolList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every(symbol => typeof symbol === 'string' && symbol.trim().length > 0)
    && new Set(value).size === value.length;

function parseScanCoverage(value: unknown, universeSize: number, scannedCount: number,
    trending: readonly QualityDiscoveryResult[], other: readonly QualityDiscoveryResult[]): DiscoveryResponse['scanCoverage'] {
    if (!isRecord(value) || !isSymbolList(value.universe) || !isSymbolList(value.checkedSymbols)
        || value.universe.length !== universeSize || !Number.isInteger(scannedCount)
        || scannedCount > universeSize) return undefined;
    const universe = new Set(value.universe);
    const displayed = new Set(trending.map(row => row.symbol));
    const observed = new Set([...value.checkedSymbols, ...displayed, ...other.map(row => row.symbol)]);
    if (!value.universe.every(symbol => symbol === symbol.trim().toUpperCase())
        || observed.size > scannedCount || ![...observed].every(symbol => universe.has(symbol))) return undefined;
    const missing = value.missingSymbols;
    const partial = value.partialSymbols;
    const checked = new Set(value.checkedSymbols);
    const validMissing = isSymbolList(missing) && missing.length === universeSize - scannedCount
        && missing.every(symbol => universe.has(symbol) && !observed.has(symbol));
    const validPartial = isSymbolList(partial) && partial.every(symbol => universe.has(symbol) && !checked.has(symbol)
        && !(validMissing && missing.includes(symbol)));
    const reasons = value.unrankedReasons;
    const unrankedReasons = isRecord(reasons) ? Object.fromEntries(Object.entries(reasons).filter(
        (entry): entry is [string, string] => {
            const [symbol, reason] = entry;
            return !displayed.has(symbol) && (checked.has(symbol) || (validPartial && partial.includes(symbol)))
                && typeof reason === 'string' && reason.length <= 800 && !!reason.trim();
        })) : undefined;
    return {
        universe: value.universe, checkedSymbols: value.checkedSymbols,
        ...(validMissing && { missingSymbols: missing }),
        ...(validPartial && { partialSymbols: partial }),
        ...(unrankedReasons && { unrankedReasons }),
    };
}

function comparisonRows(value: unknown): readonly DiscoveryComparisonRow[] | null {
    if (!Array.isArray(value) || !value.every((row, index): row is DiscoveryComparisonRow =>
        isRecord(row) && typeof row.symbol === 'string' && row.symbol.trim().length > 0
        && row.rank === index + 1 && typeof row.sector === 'string' && row.sector.trim().length > 0
        && (row.risk === 'low' || row.risk === 'moderate' || row.risk === 'high'))) return null;
    if (new Set(value.map(row => row.symbol)).size !== value.length) return null;
    return value.map(({ components, ...row }) => {
        const parsed = rankComponents(components, row.discoveryScore);
        return parsed ? { ...row, components: parsed } : row;
    });
}

function rankHistoryRows(value: unknown): readonly DiscoveryRankHistoryRow[] | null {
    if (!Array.isArray(value) || !value.every((row, index) => isRecord(row) && row.rank === index + 1)) return null;
    return parseDiscoveryRankCoverage(value)?.map((row, index) => ({ ...row, rank: index + 1 })) ?? null;
}

function parseRankHistory(value: unknown, generatedAt: string): readonly DiscoveryRankHistoryScan[] {
    if (!Array.isArray(value)) return [];
    const scans = value.flatMap((scan): DiscoveryRankHistoryScan[] => {
        if (!isRecord(scan) || typeof scan.generatedAt !== 'string') return [];
        const checkedCandidates = parseDiscoveryRankCoverage(scan.checkedCandidates) ?? [];
        const session = parseDiscoverySession(scan.session, scan.generatedAt, checkedCandidates.map(row => row.symbol));
        return [{
            generatedAt: scan.generatedAt,
            ...(session && { session: { date: session.date, previousDate: session.previousDate, alignedSymbols: session.alignedSymbols } }),
            candidates: rankHistoryRows(scan.candidates),
            earlyCandidates: rankHistoryRows(scan.earlyCandidates),
            checkedCandidates,
        }];
    });
    return recentDiscoveryRankHistory(generatedAt, scans);
}

function parseRankTimeline(value: unknown, generatedAt: string, rankingVersion: unknown,
    coverage: DiscoveryResponse['scanCoverage']): DiscoveryRankTimeline | undefined {
    if (!coverage || !isRecord(value) || value.market !== 'US' || !Array.isArray(value.days) || value.days.length > 89
        || typeof rankingVersion !== 'string' || !rankingVersion.trim() || value.rankingVersion !== rankingVersion
        || !isSymbolList(value.universe) || value.universe.length !== coverage.universe.length
        || !value.universe.every((symbol, index) => symbol === coverage.universe[index])) return undefined;
    const today = discoveryUtcDay(generatedAt);
    if (!Number.isFinite(today)) return undefined;
    const universe = new Set(coverage.universe);
    const rows = (input: unknown, limit: number, scanTime: string): readonly DiscoveryTimelineRow[] | null => {
        if (!Array.isArray(input) || input.length > limit) return null;
        const ranks = rankHistoryRows(input);
        if (!ranks?.every(row => universe.has(row.symbol))) return null;
        return ranks.map((row, index) => {
            const { discoveryScore, price, priceObservedAt } = input[index];
            return {
                ...row,
                ...(Number.isInteger(discoveryScore) && discoveryScore >= 0 && discoveryScore <= 100 && { discoveryScore }),
                ...(Number.isFinite(price) && price > 0 && { price }),
                ...(validDiscoveryQuoteTime(priceObservedAt, scanTime) && { priceObservedAt }),
            };
        });
    };
    const days: DiscoveryTimelineDay[] = [];
    let lastDay = today;
    for (const day of value.days) {
        if (!isRecord(day) || typeof day.generatedAt !== 'string' || !Number.isFinite(Date.parse(day.generatedAt))
            || new Date(day.generatedAt).toISOString() !== day.generatedAt) return undefined;
        const date = discoveryUtcDay(day.generatedAt);
        if (date >= lastDay || date <= today - 90) return undefined;
        lastDay = date;
        const checked = parseDiscoveryRankCoverage(day.checkedCandidates);
        days.push({
            generatedAt: day.generatedAt,
            candidates: rows(day.candidates, 20, day.generatedAt),
            earlyCandidates: rows(day.earlyCandidates, 8, day.generatedAt),
            checkedCandidates: checked?.every(row => universe.has(row.symbol)) ? checked : [],
        });
    }
    return { market: 'US', universe: coverage.universe, rankingVersion, days };
}

function parseScanComparison(value: unknown, generatedAt: string, universeSize: number, scannedCount: number): DiscoveryResponse['scanComparison'] {
    if (!isRecord(value) || typeof value.previousGeneratedAt !== 'string'
        || !(Date.parse(value.previousGeneratedAt) < Date.parse(generatedAt))
        || !isSymbolList(value.previousScannedSymbols) || !isSymbolList(value.currentScannedSymbols)
        || typeof value.partialCoverage !== 'boolean') return null;
    const previousSymbols = new Set(value.previousScannedSymbols);
    return {
        previousGeneratedAt: value.previousGeneratedAt,
        ...(typeof value.componentVersion === 'string' && value.componentVersion.trim() && { componentVersion: value.componentVersion }),
        candidates: comparisonRows(value.candidates),
        earlyCandidates: comparisonRows(value.earlyCandidates),
        previousScannedSymbols: value.previousScannedSymbols,
        currentScannedSymbols: value.currentScannedSymbols,
        partialCoverage: value.partialCoverage || scannedCount !== universeSize
            || value.currentScannedSymbols.length !== universeSize || value.previousScannedSymbols.length !== universeSize
            || !value.currentScannedSymbols.every(symbol => previousSymbols.has(symbol)),
    };
}

function parseDailyChanges(value: unknown, generatedAt: string, universeSize: number, scannedCount: number,
    ranked: readonly QualityDiscoveryResult[], coverage: DiscoveryResponse['scanCoverage']): DiscoveryDailyChanges | undefined {
    if (!isRecord(value) || !validSessionDates(value, generatedAt)) return undefined;
    const { date, previousDate, alignedSymbols } = value;
    const verifiedAlignment = coverage && isSymbolList(alignedSymbols) && alignedSymbols.length > 0
        && alignedSymbols.length <= scannedCount && alignedSymbols.every(symbol => coverage.universe.includes(symbol)
            && !coverage.missingSymbols?.includes(symbol));
    const comparison = parseScanComparison(value.comparison, generatedAt, universeSize, scannedCount) ?? null;
    const session = { date, previousDate, comparison, ...(verifiedAlignment && { alignedSymbols }) };
    const rows = value.warningHistory;
    if (!comparison || !Array.isArray(rows)) return { ...session, warningHistory: [] };
    const warningHistory = rows.filter((row): row is DiscoveryDailyChanges['warningHistory'][number] =>
        isRecord(row) && typeof row.symbol === 'string' && Array.isArray(row.warnings)
        && row.warnings.every(warning => isRecord(warning) && isListedValue(warning.key, discoveryTechnicalRiskKeys)
            && isListedValue(warning.status, ['new', 'persistent', 'resolved'])
            && typeof warning.sessions === 'number' && Number.isInteger(warning.sessions)
            && warning.sessions >= (warning.status === 'persistent' ? 2 : 1)
            && (warning.status !== 'new' || warning.sessions === 1))
        && new Set(row.warnings.map(warning => warning.key)).size === row.warnings.length)
        .filter(({ symbol, warnings }) => {
            const candidate = ranked.find(row => row.symbol === symbol);
            const flags = candidate && recordedTradingChecks(candidate);
            return flags && discoveryTechnicalRiskKeys.every(key =>
                flags[key] === warnings.some(warning => warning.key === key && warning.status !== 'resolved'));
        });
    const unique = new Set(warningHistory.map(row => row.symbol)).size === warningHistory.length;
    return { ...session, warningHistory: unique ? warningHistory : [] };
}

export const parseDiscoveryResponseV6 = (payload: unknown): DiscoveryResponse => {
    if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data)) throw new Error('Invalid trend discovery response.');
    const data = payload.data;
    if (typeof data.generatedAt !== 'string' || typeof data.universeSize !== 'number' || typeof data.scannedCount !== 'number'
        || !Array.isArray(data.candidates) || !data.candidates.every(isCandidate)
        || !Array.isArray(data.contenders) || !data.contenders.every(isContender)
        || !Array.isArray(data.emergingCandidates) || !data.emergingCandidates.every(isCandidate)
        || (data.recoveryCandidates !== undefined && (!Array.isArray(data.recoveryCandidates)
            || data.recoveryCandidates.length > 8 || !data.recoveryCandidates.every(isCandidate)))
        || !Array.isArray(data.performance) || !data.performance.every((item) => isRecord(item)
            && (item.period === '1D' || item.period === '1W' || item.period === '1M')
            && isNullableNumber(item.averageReturnPercent) && typeof item.trackedCount === 'number' && typeof item.winnerCount === 'number')
        || typeof data.historySnapshotCount !== 'number'
        || !Array.isArray(data.warnings) || !data.warnings.every((warning) => typeof warning === 'string')) {
        throw new Error('Invalid trend discovery data.');
    }
    const ranked = [...data.candidates, ...data.contenders, ...data.emergingCandidates, ...(data.recoveryCandidates ?? [])];
    const scanCoverage = parseScanCoverage(data.scanCoverage, data.universeSize, data.scannedCount,
        [...data.candidates, ...data.contenders], [...data.emergingCandidates, ...(data.recoveryCandidates ?? [])]);
    return {
        generatedAt: data.generatedAt,
        ...(typeof data.rankingVersion === 'string' && data.rankingVersion.trim() ? { rankingVersion: data.rankingVersion } : {}),
        scanComparison: parseScanComparison(data.scanComparison, data.generatedAt, data.universeSize, data.scannedCount),
        dailyChanges: parseDailyChanges(data.dailyChanges, data.generatedAt, data.universeSize, data.scannedCount, ranked, scanCoverage),
        rankHistory: parseRankHistory(data.rankHistory, data.generatedAt),
        rankTimeline: parseRankTimeline(data.rankTimeline, data.generatedAt, data.rankingVersion, scanCoverage),
        universeSize: data.universeSize,
        scannedCount: data.scannedCount,
        scanCoverage,
        ...(data.recoveryCandidates && { recoveryCandidates: data.recoveryCandidates }),
        candidates: data.candidates,
        contenders: data.contenders,
        emergingCandidates: data.emergingCandidates,
        performance: data.performance,
        historySnapshotCount: data.historySnapshotCount,
        warnings: data.warnings,
    };
};
