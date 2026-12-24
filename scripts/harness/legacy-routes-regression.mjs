import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

const modulePath = path.resolve('src/lib/legacy-routes.ts');
const compiled = { exports: {} };
const output = ts.transpileModule(readFileSync(modulePath, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: modulePath,
}).outputText;
new Function('require', 'module', 'exports', output)(
    (id) => { throw new Error(`legacy route helper must not load ${id} in its route-contract harness`); },
    compiled,
    compiled.exports,
);

const {
    legacyMarketPaths,
    legacyResearchPaths,
    legacyRouteDestination,
    marketRouteConfig,
    firstRouteValue,
} = compiled.exports;

const marketAliases = ['/main-v2', '/main-v4', '/main-v5', '/main-v6', '/main-v7', '/backup/main'];
const researchAliases = ['/research-v2', '/research-v4', '/research-v5', '/research-v6', '/research-v7', '/backup/research'];
const destination = (pathname, search = '') => legacyRouteDestination(pathname, new URLSearchParams(search));

assert.deepEqual(legacyMarketPaths, marketAliases, 'market retirement list contains only shipped aliases (never V3)');
assert.deepEqual(legacyResearchPaths, researchAliases, 'research retirement list contains only shipped aliases (never V3)');

assert.equal(destination('/'), '/v10', 'root route opens the V10.1 workspace');
assert.equal(destination('/', 'market=MY&market=US&unknown=safe'), '/v10', 'root route does not reinterpret duplicate or unknown query keys');

for (const pathname of marketAliases) {
    assert.equal(destination(pathname), '/main-v8', `${pathname} retires to the V8 Market pathname`);
    assert.equal(destination(pathname, 'market=MY&market=US&unknown=safe'), '/main-v8', `${pathname} does not reinterpret duplicate or unknown query keys`);
}

for (const pathname of researchAliases) {
    assert.equal(destination(pathname), '/research-v8', `${pathname} ordinary reading retires to V8 Research`);
    for (const taskKey of ['workspace', 'tab', 'review', 'query', 'decision', 'density', 'setup', 'queueTask', 'returnTo', 'context', 'contextPanel']) {
        assert.equal(destination(pathname, `${taskKey}=`), '/research', `${pathname} preserves advanced Research task key ${taskKey}`);
    }
    assert.equal(destination(pathname, 'ticker=AAPL&market=US&unknown=safe'), '/research-v8', `${pathname} keeps ordinary ticker links in V8`);
}

assert.equal(destination('/research'), '/research-v8', 'canonical Research ordinary reading goes to V8');
assert.equal(destination('/research', 'workspace=today'), null, 'canonical advanced Research does not redirect to itself');
assert.equal(destination('/research', 'context=focus'), null, 'canonical context work does not redirect to itself');
assert.equal(destination('/market/tools', 'market=MY'), null, 'current Market tools route stays current');
assert.equal(destination('/main-v3'), null, 'unshipped V3 is not claimed as a legacy alias');
assert.equal(destination('/unknown'), null, 'unknown routes are not intercepted');

// Exercise the actual proxy as well as its pure pathname selector. A skipped
// matcher or a rebuilt query can otherwise break old bookmarks independently.
const next = createRequire(import.meta.url)('next/server');
const proxyModule = { exports: {} };
const proxySource = ts.transpileModule(readFileSync('src/proxy.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('require', 'module', 'exports', proxySource)(id => {
    if (id === 'next/server') return next;
    if (id === './lib/legacy-routes') return compiled.exports;
    throw new Error(`unexpected proxy import ${id}`);
}, proxyModule, proxyModule.exports);
const { proxy, config } = proxyModule.exports;
assert.deepEqual(new Set(config.matcher), new Set(['/', '/research', ...marketAliases, ...researchAliases]));
const origin = 'https://signal.invalid';
for (const [entry, target] of [
    ['/?market=MY&market=US&ticker=AAPL&unknown=safe', '/v10'],
    ...marketAliases.map(alias => [alias + '?demo=1&market=MY&market=US', '/main-v8']),
    ...researchAliases.map(alias => [alias + '?demo=1', '/research-v8']),
    ...researchAliases.map(alias => [alias + '?workspace=calendar&workspace=queue&query=A%2BB&unknown=', '/research']),
    ['/research?ticker=1155.KL&market=MY&discover=calendar&calendarDate=2026-12-01', '/research-v8'],
]) {
    const response = proxy(new next.NextRequest(origin + entry));
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('location'), origin + target + entry.slice(entry.indexOf('?')));
}
for (const entry of ['/research?tab=fundamentals', '/research?review=edit', '/research?workspace=portfolio',
    '/research?contextPanel=', '/research?queueTask=invalid', '/main-v8?demo=1', '/research-v8?tab=chart',
    '/market/tools', '/demo', '/start', '/learn', '/v9', '/v10']) {
    const response = proxy(new next.NextRequest(origin + entry));
    assert.equal(response.headers.get('x-middleware-next'), '1', entry + ' remains with its existing owner');
}

assert.deepEqual(marketRouteConfig(new URLSearchParams('market=MY&market=US&mode=contrarian&enableSocial=false')), {
    market: 'MY', mode: 'contrarian', enableSocial: false,
}, 'Market V8 configuration uses the first repeated query value');
assert.deepEqual(marketRouteConfig(new URLSearchParams('market=EU&mode=broken&enableSocial=1')), {}, 'invalid Market values remain absent');
assert.equal(firstRouteValue(['MY', 'US']), 'MY', 'first route value preserves the first duplicate');
assert.equal(firstRouteValue(undefined), undefined, 'missing route value remains absent');

console.log(`legacy routes regression passed (${marketAliases.length + researchAliases.length + 2} aliases, query and no-loop contracts)`);
