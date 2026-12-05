// Instrument only a disposable git archive at work/pr38b (see docs/discover-scan-latency.md).
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const file = resolve('work/pr38b/src/lib/research/discovery.ts');
assert.equal(realpathSync(file), file, 'The disposable source must be a regular checkout copy');
let source = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
function replaceOnce(anchor, replacement) {
    assert.equal(source.split(anchor).length, 2, `Unexpected source at ${anchor}`);
    source = source.replace(anchor, replacement);
}

// Exercise the real history/comparison logic with an empty history. Never read or write shared SQL.
replaceOnce("import { listDiscoverySnapshots, saveDiscoverySnapshot } from './discovery-store';",
    "const listDiscoverySnapshots = async (): Promise<readonly []> => [];\nconst saveDiscoverySnapshot = async (..._args: unknown[]) => {};");
replaceOnce('const results: (ScanObservation', `const start = globalThis.performance.now();
    const marks: Record<string, number> = {};
    const mark = (name: string) => { marks[name] = Math.round((globalThis.performance.now() - start) * 10) / 10; };
    const results: (ScanObservation`);
for (const [anchor, phase] of [
    ['const observations = results.filter', 'priceEnd'],
    ['const generatedAt = new Date()', 'trendingRanked'],
    ['const ownershipBatch = await', 'ownershipStart'],
    ['for (const result of ownershipBatch)', 'ownershipEnd'],
    ['catalysts = new Map(await', 'earningsStart'],
    ['const candidates: QualityDiscoveryResult[]', 'earningsEnd'],
]) {
    replaceOnce(anchor, `mark('${phase}');\n        ${anchor}`);
}
replaceOnce('return {\n        generatedAt,', 'const response: DiscoveryResponse = {\n        generatedAt,');
replaceOnce('].filter((warning): warning is string => warning !== null),\n    };', `].filter((warning): warning is string => warning !== null),
    };
    mark('complete');
    console.log('SIGNAL_DISCOVERY_SCAN', JSON.stringify({ generatedAt, universe: discoveryUniverse.length,
        scanned: scanned.length, fundamentals: enrichmentPool.length, trending: ranked.leaders.length,
        ownership: ownershipCandidates.length, ownershipMissing: ownershipUnavailableCount,
        earningsSymbols: catalystSymbols.length, earningsMatches: catalysts.size, marks }));
    return response;`);
writeFileSync(file, source);
