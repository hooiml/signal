import assert from 'node:assert/strict';
import { sectorStrengthFixture } from '../qa/v1079-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { stockMap, rankLabels } = load('src/components/v9/v10109-stock-map.ts');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { defaultDiscoveryFilterState, filterDiscoveryRows } = load('src/lib/research/discover-v9.ts');
const scan = parseDiscoveryResponseV6(sectorStrengthFixture());
const rows = scan.candidates.map((row, i) => ({ ...row, rank: i + 1 }));
const before = structuredClone(rows);
const filtered = filterDiscoveryRows(rows, { ...defaultDiscoveryFilterState, sector: 'Technology', hideSaved: true }, new Set(['IBM']));
assert.deepEqual(stockMap(filtered, false).points.map(({ row }) => row.rank), [1, 3, 6, 7]);
const contender = { ...scan.contenders[0], rank: rows.length + 1 };
assert.equal(stockMap([contender], false).points[0].row.rank, 8);

const apple = rows[0];
const map = overrides => stockMap([{ ...apple, ...overrides }], false);
for (const value of [null, undefined, -1, 101, NaN, Infinity, 2.5, '75']) {
    for (const key of ['trendScore', 'qualityScore']) {
        const data = map({ [key]: value });
        assert.equal(data.points.length, 0);
        assert.equal(data.missing[0].row.rank, 1);
        assert.deepEqual(rankLabels(data, 144), []);
    }
}
assert.equal(map({ qualityScore: 0 }).points[0].y, 0);
assert.equal(map({ trendScore: 0 }).points[0].x, 0);
assert.equal(map({}).points[0].coverage, 'Inputs unknown');
assert.equal(map({ qualityCoverage: { availableCount: 0 } }).missing[0].coverage, 'No inputs');
const { discoveryQualityKeys } = load('src/lib/types/research-discovery.ts');
const coverage = (missing, balanceComparisonGap) => map({ qualityCoverage: {
    availableCount: missing ? 6 : 7, balanceComparisonGap,
    checks: discoveryQualityKeys.map(key => ({ key, value: key === missing ? null : 1 })),
} }).points[0].coverage;
assert.equal(coverage('shareChangePercent'), '5/6 checks usable');
assert.equal(coverage('debt'), '5/6 checks usable');
assert.equal(coverage(null, 'date'), '5/6 checks usable · Cash/debt gap');
assert.equal(coverage(), '6/6 checks usable');

const zero = { ...apple, distanceFromMa50Percent: 0, riskMissingChecks: [] };
const negative = { ...rows[1], distanceFromMa50Percent: -7.5 };
const missing = { ...rows[2], distanceFromMa50Percent: 0, riskMissingChecks: ['distanceFromMa50Percent'] };
const scores = stockMap([negative, zero, missing], true);
assert.deepEqual(scores.points.map(item => item.x), [-7.5, 0]);
assert.deepEqual(scores.horizontal, [-8, 8]);
assert.deepEqual(scores.missing.map(item => item.row.rank), [3]);
for (const row of [missing, { ...zero, qualityScore: null }, ...[undefined, null, NaN, Infinity, -100].map(distanceFromMa50Percent =>
    ({ ...zero, distanceFromMa50Percent }))]) {
    const unavailable = stockMap([row], true);
    assert.equal(unavailable.supported, false);
    assert.equal(unavailable.percent, false);
    assert.equal(stockMap([negative, row], true).missing.length, 1);
}
assert.deepEqual(stockMap([], true).points, []);
assert.deepEqual(stockMap([zero], true).horizontal, [-1, 1]);

// Ten coincident or tightly clustered stocks still need ten separate, in-bounds targets.
for (const width of [96, 154, 241.5, 515, 950]) {
    for (const value of [0, 81, 100]) {
        const group = Array.from({ length: 10 }, (_, i) => ({
            ...apple, rank: i + 11, symbol: 'S' + i, trendScore: value, qualityScore: value,
        }));
        const data = stockMap(group, false);
        const labels = rankLabels(data, width);
        assert.deepEqual(labels.map(label => label.point.row.rank), group.map(row => row.rank));
        assert.equal(new Set(labels.map(({ x, y }) => x + ',' + y)).size, 1);
        for (const [i, { left, top, x, y }] of labels.entries()) {
            assert.ok(left >= 0 && left <= width && top >= 0 && top <= 240);
            assert.ok(x >= 0 && x <= width && y >= 0 && y <= 240);
            assert.ok(labels.slice(i + 1).every(other => Math.abs(other.left - left) >= 44 || Math.abs(other.top - top) >= 44));
        }
    }
}
assert.deepEqual(rows, before);
console.log('V10.109 stock map passed for filtered ranks, coverage, missing axes, signed distances and overlapping ranks.');
