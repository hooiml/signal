import type { MarketBrief } from './market-brief';
import { marketReadingLabel } from './market-display';
import { parseMarketReportDate } from './market-observation-date';
import { computeScoreAnatomy } from './market-score-anatomy';
import type { SignalConfig } from './signal-config';
import type { MarketSignal } from './types/signal-v2';
import { getLivePulseSnapshot } from './v9-live-market-pulse';

const day = 86_400_000;
export const minimumPulseDays = 15;
export const minimumYearDays = 183;

/** A recorded pair can establish a score difference, but cannot explain its cause. */
export function pulseScoreChange(signal: MarketSignal, brief: MarketBrief, config?: SignalConfig) {
    const change = signal.metadata.score_delta;
    if (!change || change.delta == null || change.previous_score == null
        || !brief.comparisonDate || brief.comparisonDate !== change.previous_date
        || !parseMarketReportDate(change.snapshot_date) || !parseMarketReportDate(brief.comparisonDate)
        || brief.comparisonDate >= change.snapshot_date
        || change.previous_score + change.delta !== signal.composite_score) return null;
    const reconciled = ['strengthened', 'weakened', 'unchanged', 'offsetting', 'new-unchanged'].includes(brief.change.code);
    if (!reconciled && (!config || signal.metadata.change_reconciliation
        || pulseHistory(signal, config)?.previousScore !== change.previous_score)) return null;
    return { previous_date: brief.comparisonDate, delta: change.delta };
}

/** A difference between two recorded totals cannot establish its cause. */
export function pulseMovers(signal: MarketSignal, brief: MarketBrief) {
    const account = signal.metadata.change_reconciliation;
    if (!account || !brief.accountingVerified || brief.status === 'unavailable') return null;
    const change = pulseScoreChange(signal, brief);
    if (!change) return null;
    const rows = account.components
        .filter(row => Number.isFinite(row.delta) && Math.abs(row.delta) >= .005)
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.key.localeCompare(b.key))
        .slice(0, 3);
    return rows.length ? { ...change, rows, explanation: brief.change.text } : null;
}

/** Track the reported score, never a smoothed chart value or an inferred previous score. */
export function pulseWaterfall(signal: MarketSignal, brief: MarketBrief) {
    const { change_reconciliation: account, score_delta: change, score_history: history } = signal.metadata;
    const incomplete = (reason: string) => ({ complete: false as const, reason });
    if (!account) return incomplete(signal.metadata.change_reconciliation_note || 'The archived input scores and weights are unavailable.');
    if (!brief.accountingVerified || brief.status === 'unavailable' || !brief.comparisonDate
        || !change || change.previous_date !== brief.comparisonDate
        || ['unavailable', 'configuration', 'compatibility-unknown'].includes(brief.change.code)) {
        return incomplete(brief.change.text);
    }
    if (!parseMarketReportDate(change.snapshot_date) || !parseMarketReportDate(change.previous_date)
        || change.previous_date >= change.snapshot_date || !brief.referenceDate || change.snapshot_date > brief.referenceDate) {
        return incomplete('The two snapshot dates could not be verified.');
    }

    const pair = history?.filter(point => point.date === change.previous_date || point.date === change.snapshot_date) ?? [];
    if (pair.some(point => point.origin === 'reconstructed')) {
        return incomplete('The comparison includes a reconstructed score. Two observed snapshots are required.');
    }
    const previous = pair.find(point => point.date === change.previous_date);
    const current = pair.find(point => point.date === change.snapshot_date);
    if (pair.length !== 2 || previous?.score !== account.previous_score || current?.score !== account.current_score
        || current.tier !== signal.tier || account.model_version.current !== signal.metadata.scoring_model_version
        || (signal.metadata.market === 'MY' && account.news_eligibility_version?.current !== signal.metadata.my_news_eligibility_version)
        || pair.some(point => point.origin !== 'observed' || point.model_version !== account.model_version.current
            || (signal.metadata.market === 'MY' && signal.metadata.source_included
                && point.my_news_eligibility_version !== account.news_eligibility_version?.current))) {
        return incomplete('The two observed scores and their model settings could not be matched to the archive.');
    }

    // The brief checks the overall change. Also reject duplicate or offsetting invalid
    // rows and a residual that absorbs an unexplained difference in either endpoint.
    const fallback = account.neutral_fallback;
    const close = (a: number, b: number) => Math.abs(a - b) < .00001;
    const keys = new Set<string>();
    let before = 0, after = 0, beforeWeight = 0, afterWeight = 0;
    const mismatch = 'The archived contributions, neutral fallback and rounding do not reconcile with both scores.';
    for (const row of account.components) {
        const input = signal.components[row.key];
        if (keys.has(row.key) || row.current_score !== (input?.score ?? null) || row.current_weight !== (input?.weight ?? null)
            || (row.previous_score === null) !== (row.previous_weight === null)
            || (row.previous_score === null && row.current_score === null)
            || (row.previous_score !== null && (row.previous_score < 0 || row.previous_score > 100))
            || (row.previous_weight !== null && (row.previous_weight < 0 || row.previous_weight > 1))) return incomplete(mismatch);
        keys.add(row.key);
        const start = (row.previous_score ?? 0) * (row.previous_weight ?? 0);
        const end = (row.current_score ?? 0) * (row.current_weight ?? 0);
        if (!close(end - start, row.delta)) return incomplete(mismatch);
        before += start;
        after += end;
        beforeWeight += row.previous_weight ?? 0;
        afterWeight += row.current_weight ?? 0;
    }
    if (beforeWeight <= 0 || beforeWeight > 1.00001 || Object.keys(signal.components).some(key => !keys.has(key))
        || !close(beforeWeight + fallback.previous_missing_weight, 1) || !close(afterWeight + fallback.current_missing_weight, 1)
        || !close((1 - beforeWeight) * 50, fallback.previous_points) || !close((1 - afterWeight) * 50, fallback.current_points)
        || !close(fallback.current_points - fallback.previous_points, fallback.delta)
        || Math.abs(before + fallback.previous_points - previous.score) > .500001
        || Math.abs(after + fallback.current_points - current.score) > .500001) return incomplete(mismatch);

    let total = previous.score;
    const steps = [
        ...account.components.map(row => ({
            name: row.name + (row.status === 'became-available' ? ' (added)' : row.status === 'became-unavailable' ? ' (missing)' : ''),
            delta: row.delta,
        })),
        { name: 'Neutral fallback', delta: fallback.delta },
        { name: 'Rounding', delta: account.rounding_residual },
    ].map(row => {
        const start = total;
        total += row.delta;
        return { ...row, start, end: total };
    });
    if (!close(total, current.score)) return incomplete(mismatch);
    return { complete: true as const, previous, current, steps, delta: account.reported_delta,
        largest: pulseMovers(signal, brief)?.rows[0], explanation: brief.change.text };
}

/** Compare recorded scores only. The history query is scoped to the requested configuration. */
export function pulseHistory(signal: MarketSignal, config: SignalConfig, days: 30 | 365 = 30) {
    const { metadata, composite_score: score } = signal;
    const date = getLivePulseSnapshot(signal)?.snapshotDate;
    const model = metadata.scoring_model_version;
    const news = metadata.my_news_eligibility_version;
    const checkNews = config.market === 'MY' && config.enableSocial;
    const persistence = metadata.snapshot_persistence;
    if (!date || !parseMarketReportDate(date) || typeof model !== 'string' || !model.trim()
        || (persistence?.status === 'persisted' && persistence.snapshot_date !== date)
        || (metadata.score_delta && metadata.score_delta.snapshot_date !== date)
        || metadata.market !== config.market || signal.mode !== config.mode || metadata.source_included !== config.enableSocial
        || (checkNews && (!Number.isSafeInteger(news) || !news || news < 1))) return null;

    const ago = (days: number) => new Date(Date.parse(date) - days * day).toISOString().slice(0, 10);
    const start = ago(days);
    const history = metadata.score_history ?? [];
    const scores = new Map<string, number | null>();
    for (const point of history) {
        if (point.date < start || point.date > date || !parseMarketReportDate(point.date)) continue;
        // An ambiguous day cannot supply either a baseline or an extra vote.
        const valid = !scores.has(point.date) && point.origin === 'observed' && point.model_version === model
            && (!checkNews || point.my_news_eligibility_version === news)
            && Number.isInteger(point.score) && point.score >= 0 && point.score <= 100
            && (point.date !== date || point.tier === signal.tier);
        scores.set(point.date, valid ? point.score : null);
    }
    if (scores.get(date) !== score) return null;
    scores.delete(date);
    const sample = [...scores].filter((entry): entry is [string, number] => entry[1] !== null).sort(([a], [b]) => a.localeCompare(b));
    const week = ago(7);
    const cutoff = ago(5);
    const baseline = sample.find(([when]) => when >= week && when <= cutoff);
    const atOrBelow = sample.filter(([, value]) => value <= score).length;
    return {
        date, start, end: ago(1), model, news: checkNews ? news : undefined,
        previousScore: metadata.score_delta?.previous_date ? scores.get(metadata.score_delta.previous_date) : null,
        first: sample[0]?.[0], last: sample.at(-1)?.[0], count: sample.length, atOrBelow,
        percentile: sample.length >= (days === 365 ? minimumYearDays : minimumPulseDays) ? Math.round(atOrBelow / sample.length * 100) : null,
        change: baseline ? { from: baseline[0], days: (Date.parse(date) - Date.parse(baseline[0])) / day, delta: score - baseline[1] } : null,
    };
}

/** A point contribution and a mode-specific category answer different questions. */
export function pulseConflict(signal: MarketSignal, brief: MarketBrief) {
    if (!brief.accountingVerified || brief.status === 'unavailable') return null;
    const { items } = computeScoreAnatomy(signal, new Set());
    const higher = items.find(item => item.impact >= .005);
    const lower = items.find(item => item.impact <= -.005);
    const contrarian = signal.mode === 'contrarian';
    const mode = contrarian ? 'Contrarian' : 'Momentum';
    const interpretation = contrarian
        ? 'Contrarian reads high scores as crowding risk and low scores as fear.'
        : 'Momentum reads high scores as strength and low scores as weakness.';
    const describe = (item: typeof items[number]) => {
        const qualifier = brief.reasons.find(reason => reason.key === item.key && ['stale', 'unknown-date'].includes(reason.code));
        return item.name + (qualifier ? qualifier.code === 'stale' ? ' (stale)' : ' (date unknown)' : '');
    };
    if (higher && lower) {
        return `${describe(higher)} added ${higher.impact.toFixed(2)} points above 50, while ${describe(lower)} subtracted ${Math.abs(lower.impact).toFixed(2)}. ${interpretation}`;
    }
    const different = items.find(item => item.key === brief.conflictKey);
    if (!different) return null;
    const label = marketReadingLabel(signal.components[different.key].signal).toLowerCase();
    const effect = Math.abs(different.impact) < .005 ? 'had no material effect' :
        `${different.impact > 0 ? 'added' : 'subtracted'} ${Math.abs(different.impact).toFixed(2)} points`;
    return `Under ${mode}, ${describe(different)} was ${label} and ${effect}. The overall reading was ${marketReadingLabel(signal.tier).toLowerCase()}.`;
}
