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
