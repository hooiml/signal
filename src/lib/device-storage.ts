import { clearPortfolioHoldingsSnapshot, loadPortfolioHoldingsSnapshot, PORTFOLIO_HOLDINGS_STORAGE_KEY } from './portfolio/holdings-client';
import { clearRecentTickers, parseRecentTickers, RECENT_TICKERS_STORAGE_KEY } from './research/command-search';
import { clearGuestWorkspace, GUEST_WORKSPACE_CLEAR_STORAGE_KEY, isGuestResearchStorageEvent, readGuestWorkspaceStorageSummary } from './research/guest-workspace';
import { parsePickerRuns } from './research/picker';
import { clearPickerRuns, PICKER_RUNS_STORAGE_KEY } from './research/picker-client';
import { clearPickerPresets, loadPickerPresets, PICKER_PRESETS_STORAGE_KEY } from './research/picker-presets';
import { clearSignalConfig, isSignalConfig, SIGNAL_CONFIG_KEY, NEWS_DEFAULT_KEY } from './signal-config';

type Summary = { empty: boolean; counts: string; latest?: { label: string; timestamp: string } };

const count = (total: number, singular: string, plural = `${singular}s`) => `${total} ${total === 1 ? singular : plural}`;

function latest(label: string, dates: readonly string[]): Summary['latest'] {
    const timestamps = dates.map(date => Date.parse(date)).filter(Number.isFinite);
    if (timestamps.length) return { label, timestamp: new Date(Math.max(...timestamps)).toISOString() };
}

function parseStoredArray(raw: string | null): readonly unknown[] {
    if (raw === null) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) throw new Error('Expected a stored list.');
    return value;
}

const categories = [
    {
        id: 'guest-research', label: 'Guest research', action: 'Clear guest research', clear: clearGuestWorkspace,
        confirmation: 'Remove all guest securities, saved notes and draft backups from this browser? Export includes saved notes only. Save any drafts you want to keep first.',
        inspect(): Summary {
            const { listingCount, noteCount, draftCount, draftDates } = readGuestWorkspaceStorageSummary();
            return {
                empty: listingCount + noteCount + draftCount === 0,
                counts: [count(listingCount, 'saved listing'), count(noteCount, 'saved note'), count(draftCount, 'draft backup')].join(' · '),
                latest: latest('Latest draft backup', draftDates),
            };
        },
    },
    {
        id: 'holdings', label: 'Holdings snapshots', action: 'Clear holdings snapshots', clear: clearPortfolioHoldingsSnapshot,
        confirmation: 'Remove the local holdings snapshot, including holdings and cash balances, from this browser?',
        inspect(): Summary {
            const result = loadPortfolioHoldingsSnapshot();
            if (result.status === 'empty') return { empty: true, counts: count(0, 'saved snapshot') };
            if (result.status !== 'ready') throw new Error(result.message);
            const { holdings, cashBalances, updatedAt } = result.snapshot;
            return {
                empty: false,
                counts: [count(1, 'saved snapshot'), count(holdings.length, 'holding'), count(cashBalances.length, 'cash balance')].join(' · '),
                latest: { label: 'Updated', timestamp: updatedAt },
            };
        },
    },
    {
        id: 'picker-presets', label: 'Picker presets', action: 'Clear Picker presets', clear: clearPickerPresets,
        confirmation: 'Remove saved Picker presets from this browser?',
        inspect(): Summary {
            const result = loadPickerPresets();
            if (result.status !== 'ready') throw new Error(result.error);
            return {
                empty: result.presets.length === 0,
                counts: count(result.presets.length, 'preset'),
                latest: latest('Latest save', result.presets.map(preset => preset.savedAt)),
            };
        },
    },
    {
        id: 'picker-baskets', label: 'Picker paper baskets', action: 'Clear Picker paper baskets', clear: clearPickerRuns,
        confirmation: 'Remove saved Picker paper baskets and their recorded observations from this browser?',
        inspect(): Summary {
            const stored = parseStoredArray(window.localStorage.getItem(PICKER_RUNS_STORAGE_KEY));
            const runs = parsePickerRuns(stored);
            if (stored.length && !runs.length) throw new Error('No valid paper baskets.');
            return { empty: runs.length === 0, counts: count(runs.length, 'paper basket'), latest: latest('Latest start', runs.map(run => run.createdAt)) };
        },
    },
    {
        id: 'recent-tickers', label: 'Recent tickers', action: 'Clear recent tickers', clear: clearRecentTickers,
        confirmation: 'Remove the recent ticker list from this browser?',
        inspect(): Summary {
            const raw = window.localStorage.getItem(RECENT_TICKERS_STORAGE_KEY);
            const stored = parseStoredArray(raw);
            const tickers = parseRecentTickers(raw);
            if (stored.length && !tickers.length) throw new Error('No valid recent tickers.');
            return { empty: tickers.length === 0, counts: count(tickers.length, 'recent ticker'), latest: latest('Latest visit', tickers.map(ticker => ticker.visitedAt)) };
        },
    },
    {
        id: 'signal-defaults', label: 'Signal defaults', action: 'Clear signal defaults', clear: clearSignalConfig,
        confirmation: 'Remove the saved default market, mode and social setting from this browser?',
        inspect(): Summary {
            const raw = window.localStorage.getItem(SIGNAL_CONFIG_KEY);
            if (raw === null) return { empty: true, counts: count(0, 'saved configuration') };
            if (!isSignalConfig(JSON.parse(raw))) throw new Error('Invalid saved configuration.');
            return { empty: false, counts: count(1, 'saved configuration') };
        },
    },
] as const;

export function readDeviceStorage() {
    return categories.map(category => {
        try { return { ...category, summary: category.inspect() }; }
        catch { return { ...category, summary: null }; }
    });
}

export function isDeviceStorageEvent(key: string | null): boolean {
    return isGuestResearchStorageEvent(key) || key === GUEST_WORKSPACE_CLEAR_STORAGE_KEY
        || key === PORTFOLIO_HOLDINGS_STORAGE_KEY || key === PICKER_PRESETS_STORAGE_KEY
        || key === PICKER_RUNS_STORAGE_KEY || key === RECENT_TICKERS_STORAGE_KEY || key === SIGNAL_CONFIG_KEY || key === NEWS_DEFAULT_KEY;
}
