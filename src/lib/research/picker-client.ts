'use client';

import { parsePickerRuns, pickerRunDueAt, type PickerRun } from './picker';
import { parseResearchChartResponse } from './snapshot-input';
import type { ResearchChart } from '../types/research-snapshot';

export const PICKER_RUNS_STORAGE_KEY = 'signal-picker-runs-v1';
const pickerRunsClearedEvent = 'signal:picker-runs-cleared';
let sessionRuns: readonly PickerRun[] | undefined;

export async function clearPickerRuns(): Promise<void> {
    const clear = () => {
        window.localStorage.removeItem(PICKER_RUNS_STORAGE_KEY);
        sessionRuns = undefined;
        window.dispatchEvent(new Event(pickerRunsClearedEvent));
    };
    if (navigator.locks) await navigator.locks.request(PICKER_RUNS_STORAGE_KEY, clear);
    else clear();
}

export function onPickerRunsCleared(clearRuns: () => void): () => void {
    const storageChanged = (event: StorageEvent) => {
        if (event.key === null || (event.key === PICKER_RUNS_STORAGE_KEY && event.newValue === null)) {
            sessionRuns = undefined;
            clearRuns();
        }
    };
    window.addEventListener(pickerRunsClearedEvent, clearRuns);
    window.addEventListener('storage', storageChanged);
    return () => {
        window.removeEventListener(pickerRunsClearedEvent, clearRuns);
        window.removeEventListener('storage', storageChanged);
    };
}

export const loadPickerRuns = (): readonly PickerRun[] => {
    if (sessionRuns) return sessionRuns;
    try {
        return parsePickerRuns(JSON.parse(localStorage.getItem(PICKER_RUNS_STORAGE_KEY) ?? '[]'));
    } catch {
        return [];
    }
};

export async function updatePickerRuns(
    update: (current: readonly PickerRun[]) => readonly PickerRun[],
    isCurrent: () => boolean,
) {
    const apply = (canSave: boolean) => {
        if (!isCurrent()) return null;
        const current = loadPickerRuns();
        const runs = update(current);
        if (JSON.stringify(runs) === JSON.stringify(current)) return { runs: current, saved: sessionRuns === undefined };
        if (canSave && !sessionRuns) {
            try {
                localStorage.setItem(PICKER_RUNS_STORAGE_KEY, JSON.stringify(runs));
                return { runs, saved: true };
            } catch { /* Retain this update for the current document. */ }
        }
        sessionRuns = runs;
        return { runs, saved: false };
    };
    try {
        if (navigator.locks) return await navigator.locks.request(PICKER_RUNS_STORAGE_KEY, () => apply(true));
    } catch { /* A browser can block the lock as well as storage. */ }
    return apply(false);
}

export async function fetchPickerCharts(symbols: readonly string[], signal: AbortSignal) {
    const charts = new Map<string, ResearchChart>();
    const unique = [...new Set(['VOO', ...symbols])];
    for (let i = 0; i < unique.length && !signal.aborted; i += 6) {
        await Promise.allSettled(unique.slice(i, i + 6).map(async symbol => {
            const response = await fetch(`/api/research/chart/${encodeURIComponent(symbol)}?market=US`, {
                signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
            });
            if (response.ok) charts.set(symbol, parseResearchChartResponse(await response.json()));
        }));
    }
    return charts;
}

const unavailable = 'Unavailable';
const markdownText = (value: string): string =>
    value.replace(/\s+/g, ' ').trim().replace(/[\\`*_{}\[\]<>|&~]/g, '\\$&') || unavailable;

export function buildPickerBasketExport(run: PickerRun, exportedAt: string) {
    const { config, benchmark } = run;
    return {
        filename: `signal-paper-basket-${run.createdAt.replace(/[:.]/g, '-')}.md`,
        markdown: [
            '# Signal Picker paper basket',
            '',
            `> Browser-local snapshot exported ${exportedAt}. Prices are in USD.`,
            '',
            `- Started: ${run.createdAt}`,
            `- Source scan: ${run.discoveryGeneratedAt}`,
            ...(run.entrySessionDate ? [`- Entry close date: ${run.entrySessionDate}`,
                `- Exit close date: ${benchmark.outcome?.observedAt.slice(0, 10) ?? unavailable}`] : []),
            `- Measure at: ${pickerRunDueAt(run)}`,
            `- Horizon: ${config.horizon}`,
            `- Risk profile: ${config.riskProfile}`,
            `- Minimum score: ${config.minimumScore}`,
            `- Target picks: ${config.pickCount}`,
            `- Per sector: ${config.maximumPerSector === 10 ? 'No cap' : config.maximumPerSector}`,
            `- Skip saved securities: ${config.excludeSavedSymbols ? 'Yes' : 'No'}`,
            ...(run.strategy ? [`- Strategy: ${markdownText(run.strategy.name)}`] : []),
            '',
            '## Recorded benchmark',
            '',
            `- Symbol: ${benchmark.symbol}`,
            `- Entry price: ${benchmark.entryPrice ?? unavailable}`,
            `- Horizon price: ${benchmark.outcome?.price ?? unavailable}`,
            `- Horizon observation: ${benchmark.outcome?.observedAt ?? unavailable}`,
            '',
            '## Recorded picks',
            '',
            '| # | Symbol | Company | Sector | Entry price | Discovery score | Risk | Category | Policy adjustment (points) | Horizon price | Horizon observation |',
            '| ---: | --- | --- | --- | ---: | ---: | --- | --- | ---: | ---: | --- |',
            ...run.picks.map((pick, index) => `| ${[
                index + 1, markdownText(pick.symbol), markdownText(pick.name), markdownText(pick.sector),
                pick.price, pick.discoveryScore, pick.risk, pick.category, pick.policyAdjustment,
                pick.outcome?.price ?? unavailable, pick.outcome?.observedAt ?? unavailable,
            ].join(' | ')} |`),
            '',
        ].join('\n'),
    };
}

export function downloadPickerBasket(run: PickerRun): void {
    const { filename, markdown } = buildPickerBasketExport(run, new Date().toISOString());
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
