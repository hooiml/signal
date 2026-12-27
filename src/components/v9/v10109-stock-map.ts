import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { usableQualityChecks } from './discovery-evidence-text';

export type RankedStock = QualityDiscoveryResult & { rank: number };

function score(value: number | null) {
    return value !== null && Number.isInteger(value) && value >= 0 && value <= 100 ? value : null;
}

function distance(row: RankedStock) {
    const value = row.distanceFromMa50Percent;
    return !row.riskMissingChecks?.includes('distanceFromMa50Percent') && Number.isFinite(value) && value > -100 ? value : null;
}

function financials({ qualityCoverage: coverage }: RankedStock) {
    if (!coverage) return 'Inputs unknown';
    if (!coverage.availableCount) return 'No inputs';
    const checks = usableQualityChecks(coverage);
    return coverage.balanceComparisonGap ? `${checks} · Cash/debt gap` : checks;
}

function scoreRange(values: number[]) {
    if (!values.length) return [0, 100];
    // Leave room around a tight group, including a single stock at either endpoint.
    return [Math.max(0, Math.floor((Math.min(...values) - 5) / 10) * 10),
        Math.min(100, Math.ceil((Math.max(...values) + 5) / 10) * 10)];
}

export function stockMap(rows: readonly RankedStock[], useDistance: boolean) {
    const quality = (row: RankedStock) => row.qualityCoverage?.availableCount === 0 ? null : score(row.qualityScore);
    const supported = rows.some(row => distance(row) !== null && quality(row) !== null);
    const percent = supported && useDistance;
    const readings = rows.map(row => ({
        row, x: percent ? distance(row) : score(row.trendScore), y: quality(row), coverage: financials(row),
    }));
    const points = readings.flatMap(item => item.x === null || item.y === null ? [] : [{ ...item, x: item.x, y: item.y }]);
    const missing = readings.filter(item => item.x === null || item.y === null);
    const xs = points.map(item => item.x);
    const extent = Math.max(1, ...xs.map(value => Math.ceil(Math.abs(value))));
    const horizontal = percent ? [-extent, extent] : scoreRange(xs);
    const vertical = scoreRange(points.map(item => item.y));
    return { supported, percent, points, missing, horizontal, vertical };
}

type MapData = ReturnType<typeof stockMap>;

// Reserve a separate touch target for every rank before moving labels onto their actual points.
// A ranked group has at most ten rows. Even two columns provide twelve slots.
export function rankLabels({ horizontal: [left, right], vertical: [bottom, top], points, percent }: MapData, width: number) {
    const columns = Math.max(1, Math.floor(width / 48));
    const slots = Array.from({ length: (columns + 1) * 6 }, (_, i) => ({
        left: (i % (columns + 1)) * width / columns, top: Math.floor(i / (columns + 1)) * 48,
    }));
    const labels = points.map(point => {
        const x = (percent ? (point.x / right + 1) / 2 : (point.x - left) / (right - left)) * width;
        const y = (top - point.y) / (top - bottom) * 240;
        const cost = (slot: typeof slots[number]) => (slot.left - x) ** 2 + (slot.top - y) ** 2;
        const nearest = slots.reduce((a, b) => cost(a) <= cost(b) ? a : b);
        slots.splice(slots.indexOf(nearest), 1);
        return { point, x, y, ...nearest };
    });
    for (const label of labels) {
        if (!labels.some(other => other !== label && Math.abs(other.left - label.x) < 48 && Math.abs(other.top - label.y) < 48)) {
            label.left = label.x;
            label.top = label.y;
        }
    }
    return labels;
}
