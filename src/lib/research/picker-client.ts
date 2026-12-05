'use client';

import { parsePickerRuns, pickerRunDueAt, type PickerRun } from './picker';

export const PICKER_RUNS_STORAGE_KEY = 'signal-picker-runs-v1';
const pickerRunsClearedEvent = 'signal:picker-runs-cleared';

export function clearPickerRuns(): void {
    window.localStorage.removeItem(PICKER_RUNS_STORAGE_KEY);
    window.dispatchEvent(new Event(pickerRunsClearedEvent));
}

export function onPickerRunsCleared(clearRuns: () => void): () => void {
    const storageChanged = (event: StorageEvent) => {
        if (event.key === null || (event.key === PICKER_RUNS_STORAGE_KEY && event.newValue === null)) clearRuns();
    };
    window.addEventListener(pickerRunsClearedEvent, clearRuns);
    window.addEventListener('storage', storageChanged);
    return () => {
        window.removeEventListener(pickerRunsClearedEvent, clearRuns);
        window.removeEventListener('storage', storageChanged);
    };
}

export const loadPickerRuns = (): readonly PickerRun[] => {
    try {
        return parsePickerRuns(JSON.parse(localStorage.getItem(PICKER_RUNS_STORAGE_KEY) ?? '[]'));
    } catch {
        return [];
    }
};

export const savePickerRuns = (runs: readonly PickerRun[]): boolean => {
    try {
        localStorage.setItem(PICKER_RUNS_STORAGE_KEY, JSON.stringify(parsePickerRuns(runs)));
        return true;
    } catch {
        return false;
    }
};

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
