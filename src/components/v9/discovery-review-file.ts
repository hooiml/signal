import { discoveryPriceChange, instant, type DiscoveryOrigin, type DiscoveryReview } from './discover-research-origin';

export const reviewAssessments = ['Still supported', 'Needs review', 'No longer supported'];
export const reviewFileBytes = 256 * 1024;
export const reviewLimit = 20;
export const rationaleLimit = 4000;

type Decision = { recordedAt: string; scan: DiscoveryOrigin; review: DiscoveryReview };
export type ReviewFile = {
    format: 'signal-discovery-review';
    version: 1;
    market: 'US';
    currency: 'USD';
    origin: DiscoveryOrigin;
    decisions: Decision[];
};

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
        && Object.keys(value).every(key => keys.includes(key));
}

function validLines(value: unknown) {
    return Array.isArray(value) && value.length <= 32 && value.every(line =>
        typeof line === 'string' && line.trim() && line.length <= 512 && !/[\r\n]/.test(line));
}

function validScan(scan: unknown, symbol: string): scan is DiscoveryOrigin {
    if (!fields(scan, ['symbol', 'generatedAt', 'group', 'rankingVersion', 'reasons', 'price', 'observedAt', 'summary', 'warnings', 'gaps'])
        || scan.symbol !== symbol || typeof scan.generatedAt !== 'string' || !Number.isFinite(instant(scan.generatedAt))
        || typeof scan.price !== 'number' || !Number.isFinite(scan.price) || scan.price <= 0
        || (scan.observedAt !== undefined && !(typeof scan.observedAt === 'string' && instant(scan.observedAt) <= instant(scan.generatedAt)))
        || (scan.rankingVersion !== undefined && !(typeof scan.rankingVersion === 'string' && /^[\w.:-]{1,100}$/.test(scan.rankingVersion)))
        || !validLines(scan.reasons) || !validLines(scan.gaps) || !Array.isArray(scan.warnings) || !validLines(scan.warnings)
        || typeof scan.group !== 'string' || typeof scan.summary !== 'string') return false;

    const group = scan.group;
    const list = group === 'Recovery' ? 'Recovery' : ['Leaders', 'Contenders'].includes(group) ? 'Trending'
        : ['Early uptrend', 'Uptrend', 'Extended', 'Not ready'].includes(group) ? 'Early trends' : null;
    const count = scan.warnings.length;
    const [name, rank, score, warnings, ...extra] = scan.summary.split(' · ');
    return name === list && !extra.length && warnings === `${count} warning${count === 1 ? '' : 's'}`
        && (group === 'Recovery' ? rank === 'Unranked' : /^(?:#[1-9]\d{0,3}|Rank unavailable)$/.test(rank))
        && /^Score (?:100|[1-9]?\d)$/.test(score);
}

// Parse only the local format. Never merge file fields into live Discover or Research rows.
export function parseReviewFile(text: string, symbol: string, now = Date.now()): ReviewFile | null {
    if (!/^[A-Z0-9.-]{1,15}$/.test(symbol) || new TextEncoder().encode(text).length > reviewFileBytes) return null;
    let file: unknown;
    try { file = JSON.parse(text); } catch { return null; }
    if (!fields(file, ['format', 'version', 'market', 'currency', 'origin', 'decisions'])
        || file.format !== 'signal-discovery-review' || file.version !== 1 || file.market !== 'US' || file.currency !== 'USD'
        || !validScan(file.origin, symbol) || !Array.isArray(file.decisions)
        || !file.decisions.length || file.decisions.length > reviewLimit) return null;

    let lastScan = instant(file.origin.generatedAt);
    let lastDecision = -Infinity;
    for (const decision of file.decisions) {
        if (!fields(decision, ['recordedAt', 'scan', 'review']) || !validScan(decision.scan, symbol)
            || typeof decision.recordedAt !== 'string' || !fields(decision.review, ['assessment', 'rationale'])) return null;
        const { assessment, rationale } = decision.review;
        const time = instant(decision.recordedAt);
        const scan = instant(decision.scan.generatedAt);
        if (!(time > lastDecision && time <= now && scan >= lastScan && scan <= time)
            || typeof assessment !== 'string' || (assessment !== '' && !reviewAssessments.includes(assessment))
            || typeof rationale !== 'string' || rationale.length > rationaleLimit || (!assessment && !rationale.trim())) return null;
        lastDecision = time;
        lastScan = scan;
    }
    return file as ReviewFile;
}

export function reviewFilePreview(origin: DiscoveryOrigin, scan: DiscoveryOrigin, review: DiscoveryReview,
    previous?: ReviewFile, now = Date.now()) {
    const file: ReviewFile = {
        format: 'signal-discovery-review', version: 1, market: 'US', currency: 'USD',
        origin: previous?.origin ?? origin,
        decisions: [...(previous?.decisions ?? []), { recordedAt: new Date(now).toISOString(), scan, review }],
    };
    const text = JSON.stringify(file, null, 2) + '\n';
    return parseReviewFile(text, origin.symbol, now) ? text : null;
}

export function decisionOutcome(decision: Decision, next: DiscoveryOrigin) {
    // A cached scan can be newer than the original scan but still predate the user's decision.
    if (!(instant(next.observedAt) > instant(decision.recordedAt))) return null;
    return discoveryPriceChange(decision.scan, next);
}

export function reviewHistoryOutcome(decisions: Decision[], index: number, current?: DiscoveryOrigin) {
    const decision = decisions[index];
    for (const { scan } of decisions.slice(index + 1)) {
        const outcome = decisionOutcome(decision, scan);
        if (outcome) return { source: 'saved' as const, outcome };
    }

    const outcome = current && decisionOutcome(decision, current);
    return outcome ? { source: 'current' as const, outcome } : null;
}
