import type { ChartRange } from './V9PriceChartPlot';

type ChartView = {
    range: ChartRange;
    volume: boolean;
    compare: boolean;
    remember: boolean;
    temporary: boolean;
};

const key = 'signal-v10-chart-view-v1';
const ranges: ChartRange[] = ['1W', '1M', '3M', '1Y', '5Y'];
export const defaultChartView: ChartView = {
    range: '3M', volume: true, compare: false, remember: false, temporary: false,
};
let tabView: ChartView | undefined;

export function readChartView(): ChartView {
    if (tabView) return tabView;
    try {
        const raw = window.localStorage.getItem(key);
        if (raw && raw.length <= 128) {
            const { range, volume, compare } = JSON.parse(raw);
            if (ranges.includes(range) && typeof volume === 'boolean' && typeof compare === 'boolean') {
                return { range, volume, compare, remember: true, temporary: false };
            }
        }
    } catch { /* Missing, blocked or malformed storage uses the normal chart. */ }
    return defaultChartView;
}

export function changeChartView(current: ChartView, changes: Partial<Omit<ChartView, 'temporary'>>): ChartView {
    const { range, volume, compare } = { ...current, ...changes };
    let remember = changes.remember ?? current.remember;
    let temporary = false;
    try {
        // Respect a reset in another tab before writing the next display change.
        if (remember && !changes.remember && !current.temporary && !window.localStorage.getItem(key)) remember = false;
        // Never persist listing identities, selected peers or a review baseline.
        if (remember) window.localStorage.setItem(key, JSON.stringify({ range, volume, compare }));
        else if (changes.remember === false || current.temporary) window.localStorage.removeItem(key);
    } catch {
        temporary = true;
    }
    tabView = { range, volume, compare, remember, temporary };
    return tabView;
}
