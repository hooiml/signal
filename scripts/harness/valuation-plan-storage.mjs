import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, rmdir, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { researchReadFixture } from './research-read-fixture.mjs';

// All records and credentials in this test belong to a disposable loopback cluster.
const pgBin = process.env.SIGNAL_TEST_PG_BIN;
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('PG')));
const workExisted = await stat('work').then(() => true, () => false);
await mkdir('work', { recursive: true });
const root = await realpath('work');
const prefix = 'valuation-plan-pg-';
const directory = await mkdtemp(join(root, prefix));
const data = join(directory, 'data');
const host = '127.0.0.1';
const username = 'signal_valuation_test';
const probe = createServer();
await new Promise((resolve, reject) => probe.once('error', reject).listen(0, host, resolve));
const { port } = probe.address();
await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
const args = ['-X', '-w', '-qAt', '-h', host, '-p', String(port), '-U', username, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];

function run(name, options, input) {
    const command = pgBin ? join(pgBin, process.platform === 'win32' ? `${name}.exe` : name) : name;
    const result = spawnSync(command, options, {
        input, encoding: 'utf8', env, timeout: 20000, windowsHide: true,
        ...(name === 'pg_ctl' && options.at(-1) === 'start' ? { stdio: 'ignore' } : {}),
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, `${name} failed\n${result.stderr}\n${result.stdout}`);
    return result.stdout?.trim() ?? '';
}

function literal(value) {
    if (typeof value === 'string') return `'${value.replaceAll("'", "''")}'`;
    if (value === null || ['boolean', 'number'].includes(typeof value)) return String(value);
    assert.fail('Unsupported fixture SQL parameter');
}

async function query(strings, ...values) {
    const statement = strings.reduce((sql, part, index) => index ? sql + literal(values[index - 1]) + part : part, '').trim();
    if (/^WITH\b/i.test(statement)) {
        // Keep modifying CTEs at statement level, as PostgreSQL requires.
        const finalSelect = statement.search(/\n\s*SELECT (?:target\.market|market,)/i);
        assert.ok(finalSelect > 0, `Unexpected fixture CTE: ${statement}`);
        const sql = `${statement.slice(0, finalSelect)}, result AS (${statement.slice(finalSelect)}) SELECT COALESCE(json_agg(result), '[]'::json) FROM result;`;
        return JSON.parse(run('psql', args, sql));
    }
    if (/^SELECT\b|\bRETURNING\b/i.test(statement)) {
        return JSON.parse(run('psql', args, `WITH result AS (${statement}) SELECT COALESCE(json_agg(result), '[]'::json) FROM result;`));
    }
    run('psql', args, `${statement};`);
    return [];
}

const execute = sql => run('psql', args, sql);
try {
    const schema = await readFile('schema.sql', 'utf8');
    const provisioning = schema.match(/-- BEGIN VALUATION PLAN PROVISIONING[\s\S]*?-- END VALUATION PLAN PROVISIONING/);
    assert.ok(provisioning, 'Missing valuation plan provisioning block');
    const migrateUp = () => execute(provisioning[0]);
    run('initdb', ['-D', data, '-U', username, '--auth=trust', '--no-locale', '-E', 'UTF8']);
    run('pg_ctl', ['-D', data, '-l', join(directory, 'postgres.log'), '-o', `-h ${host} -p ${port} -k ""`, '-w', 'start']);
    execute(schema.replace(provisioning[0], ''));
    execute(`CREATE TABLE research_valuation_plans (
        user_id varchar(255) NOT NULL, ticker varchar(20) NOT NULL, payload jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, ticker));`);
    const { load } = researchReadFixture({ sqlOverride: query });
    const { createResearchValuationPlan } = load('src/lib/research/research-valuation-plan.ts');
    const plan = (ticker, eps) => ({ ...createResearchValuationPlan(ticker), currentEps: eps });
    const legacyPlan = (ticker, eps) => {
        const payload = { ...plan(ticker, eps), years: 7, annualDiscountRatePct: 8 };
        payload.scenarios = payload.scenarios.map((scenario, index) => ({
            ...scenario, epsCagrPct: index * 3 + 2, terminalPe: index * 5 + 12,
        }));
        delete payload.epsProvenance;
        delete payload.assumptionsStatus;
        return payload;
    };
    const assumptions = plan => [
        plan.currentEps, plan.years, plan.annualDiscountRatePct,
        ...plan.scenarios.map(({ epsCagrPct, terminalPe }) => [epsCagrPct, terminalPe]),
    ];
    const unknownProvenance = { source: null, basis: null, period: null, currency: null, capturedAt: null };
    const provenance = {
        source: "Issuer's annual filing", basis: 'annual', period: 'FY 2025', currency: 'USD', capturedAt: '2026-01-20T03:45:00.000Z',
    };
    const seedPlan = (owner, ticker, eps) => execute(`INSERT INTO research_valuation_plans (user_id,ticker,payload) VALUES (${literal(owner)},${literal(ticker)},${literal(JSON.stringify(legacyPlan(ticker, eps)))}::jsonb)`);
    const record = (owner, ticker, market) => execute(`INSERT INTO research_records (user_id,symbol,market_type,company_name) VALUES (${literal(owner)},${literal(ticker)},${literal(market)},'Fixture')`);
    record('default', 'SINGLE', 'US');
    record('default', 'DUAL', 'US');
    record('default', 'DUAL', 'MY');
    record('other', 'SINGLE', 'MY');
    for (const [owner, ticker, eps] of [['default', 'SINGLE', 1], ['default', 'DUAL', 2], ['default', 'ORPHAN', 3], ['default', 'RACE', 8], ['other', 'SINGLE', 4]]) seedPlan(owner, ticker, eps);
    migrateUp();
    migrateUp();
    const rows = await query`SELECT user_id,market_type,ticker,payload FROM research_listing_valuation_plans ORDER BY user_id,ticker`;
    assert.deepEqual(rows.map(row => [row.user_id, row.market_type, row.ticker, row.payload.currentEps]), [
        ['default', 'UNASSIGNED', 'DUAL', 2], ['default', 'UNASSIGNED', 'ORPHAN', 3], ['default', 'UNASSIGNED', 'RACE', 8],
        ['default', 'US', 'SINGLE', 1], ['other', 'MY', 'SINGLE', 4],
    ]);
    assert.throws(() => execute("UPDATE research_valuation_plans SET payload = '{}'::jsonb WHERE user_id = 'default' AND ticker = 'DUAL'"), /psql failed/);
    assert.equal((await query`SELECT payload FROM research_valuation_plans WHERE user_id = 'default' AND ticker = ${'SINGLE'} LIMIT 1`)[0].payload.currentEps, 1);
    assert.throws(() => execute(`INSERT INTO research_valuation_plans (user_id, ticker, payload)
        VALUES ('default', 'SINGLE', '{}'::jsonb)
        ON CONFLICT (user_id, ticker) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`), /psql failed/);
    assert.throws(() => execute("INSERT INTO research_listing_valuation_plans (user_id,market_type,ticker,payload) VALUES ('default','US','SINGLE','{}'::jsonb)"), /psql failed/);

    const { ownerAccessCookieName, issueOwnerAccessToken } = load('src/lib/owner-access.ts');
    const cookie = `${ownerAccessCookieName}=${await issueOwnerAccessToken(process.env.OWNER_ACCESS_SECRET)}`;
    const route = load('src/app/api/research/valuation-plan/[ticker]/route.ts');
    async function request(ticker, market, method = 'GET', body, authorized = true, status = 200) {
        const url = `http://localhost/api/research/valuation-plan/${ticker}${market === undefined ? '' : `?market=${market}`}`;
        const response = await route[method](new Request(url, { method, headers: authorized ? { cookie } : {}, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), { params: Promise.resolve({ ticker }) });
        const result = await response.json();
        assert.equal(response.status, status, JSON.stringify(result));
        return result;
    }
    const blank = (await request('BLANK', 'US')).data;
    assert.equal(blank.assumptionsStatus, 'example');
    assert.deepEqual(blank.epsProvenance, unknownProvenance);
    const singleLegacy = (await request('SINGLE', undefined)).data;
    assert.deepEqual(assumptions(singleLegacy), assumptions(legacyPlan('SINGLE', 1)));
    assert.equal(singleLegacy.assumptionsStatus, 'authored');
    assert.deepEqual(singleLegacy.epsProvenance, unknownProvenance);
    await request('SINGLE', undefined, 'POST', legacyPlan('SINGLE', 9));
    assert.deepEqual(assumptions((await request('SINGLE', 'US')).data), assumptions(legacyPlan('SINGLE', 9)));
    await request('SINGLE', 'US', 'POST', { ...plan('SINGLE', 9), epsProvenance: { source: 'Earnings release' } });
    await request('SINGLE', undefined, 'POST', legacyPlan('SINGLE', 10), true, 409);
    const cleared = (await request('SINGLE', 'US', 'POST', { ...plan('SINGLE', 9), epsProvenance: unknownProvenance })).data;
    assert.deepEqual(cleared.epsProvenance, unknownProvenance);
    await request('SINGLE', undefined, 'POST', legacyPlan('SINGLE', 10));
    await request('SINGLE', 'GB', 'GET', undefined, true, 400);
    await request('DUAL', 'US', 'GET', undefined, false, 401);
    let pending = await request('DUAL', 'US', 'GET', undefined, true, 409);
    assert.equal(pending.code, 'VALUATION_ASSIGNMENT_REQUIRED');
    const pendingLegacy = pending.data;
    assert.deepEqual(assumptions(pendingLegacy), assumptions(legacyPlan('DUAL', 2)));
    assert.equal(pendingLegacy.assumptionsStatus, 'authored');
    assert.deepEqual(pendingLegacy.epsProvenance, unknownProvenance);
    execute("DELETE FROM research_records WHERE user_id = 'default' AND symbol = 'DUAL' AND market_type = 'MY'");
    assert.equal((await request('DUAL', 'US', 'GET', undefined, true, 409)).data.currentEps, 2);
    record('default', 'DUAL', 'MY');
    await request('DUAL', 'US', 'POST', plan('DUAL', 5), true, 409);
    await request('DUAL', 'US', 'POST', { assignLegacy: true }, false, 401);
    await request('DUAL', undefined, 'POST', { assignLegacy: true }, true, 400);
    assert.deepEqual((await request('DUAL', 'US', 'POST', { assignLegacy: true })).data, pendingLegacy);
    assert.deepEqual((await request('DUAL', 'US')).data, pendingLegacy);
    const [assigned] = await query`SELECT payload FROM research_listing_valuation_plans WHERE user_id = 'default' AND ticker = 'DUAL' AND market_type = 'US'`;
    assert.deepEqual(assigned.payload, rows.find(row => row.user_id === 'default' && row.ticker === 'DUAL').payload);
    await request('DUAL', 'MY', 'POST', { assignLegacy: true }, true, 409);
    const myProvenance = { ...provenance, basis: 'forward', period: 'Next 12 months', currency: 'MYR' };
    await request('DUAL', 'MY', 'POST', { ...plan('DUAL', 6), epsProvenance: myProvenance });
    const savedUs = (await request('DUAL', 'US', 'POST', { ...pendingLegacy, epsProvenance: provenance })).data;
    assert.deepEqual(assumptions(savedUs), assumptions(pendingLegacy));
    assert.equal(savedUs.assumptionsStatus, 'authored');
    assert.deepEqual(savedUs.epsProvenance, provenance);
    assert.notEqual(savedUs.updatedAt, savedUs.epsProvenance.capturedAt);
    assert.deepEqual((await request('DUAL', 'US')).data, savedUs);
    const savedMy = (await request('DUAL', 'MY')).data;
    assert.equal(savedMy.currentEps, 6);
    assert.equal(savedMy.assumptionsStatus, 'authored');
    assert.deepEqual(savedMy.epsProvenance, myProvenance);
    for (const invalid of [{ currency: 'US' }, { basis: 'quarterly' }, { capturedAt: '2026-02-31T00:00:00.000Z' }]) {
        await request('DUAL', 'US', 'POST', { ...savedUs, epsProvenance: { ...provenance, ...invalid } }, true, 400);
    }
    for (const oldPayload of [legacyPlan('DUAL', 7), { ...legacyPlan('DUAL', 7), epsProvenance: null }]) {
        const conflict = await request('DUAL', 'US', 'POST', oldPayload, true, 409);
        assert.match(conflict.error, /reload the listing/i);
    }
    assert.deepEqual((await request('DUAL', 'US')).data, savedUs);
    await request('DUAL', undefined, 'GET', undefined, true, 409);
    await request('DUAL', undefined, 'POST', plan('DUAL', 10), true, 409);
    record('default', 'ORPHAN', 'MY');
    pending = await request('ORPHAN', 'MY', 'GET', undefined, true, 409);
    assert.equal(pending.data.currentEps, 3);
    assert.equal((await request('ORPHAN', 'MY', 'POST', { assignLegacy: true })).data.currentEps, 3);
    await request('DUAL', 'MY', 'POST', { ...savedMy, currentEps: null });
    const { enrichResearchInboxWithAttention } = load('src/lib/research/research-attention.ts');
    const inbox = await enrichResearchInboxWithAttention(
        { generatedAt: '2026-12-01T00:00:00Z', monitoredCount: 2, items: [], warnings: [] },
        [{ symbol: 'DUAL', market: 'US' }, { symbol: 'DUAL', market: 'MY' }],
    );
    assert.deepEqual(inbox.items.filter(item => item.kind === 'valuation').map(item => [item.symbol, item.market]), [['DUAL', 'MY']]);
    const parallelAssign = market => new Promise((resolve, reject) => {
        const command = pgBin ? join(pgBin, process.platform === 'win32' ? 'psql.exe' : 'psql') : 'psql';
        const child = spawn(command, args, { env, windowsHide: true });
        let stdout = '', stderr = '';
        child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
        child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
        child.once('error', reject);
        child.once('close', code => code === 0 ? resolve(stdout.trim()) : reject(new Error(stderr)));
        child.stdin.end(`UPDATE research_listing_valuation_plans SET market_type = '${market}' WHERE user_id = 'default' AND ticker = 'RACE' AND market_type = 'UNASSIGNED' RETURNING market_type;`);
    });
    const winners = await Promise.all([parallelAssign('US'), parallelAssign('MY')]);
    assert.equal(winners.filter(Boolean).length, 1);
    const beforeRollback = await query`SELECT user_id,market_type,ticker,payload FROM research_listing_valuation_plans ORDER BY user_id,ticker,market_type`;
    run('psql', [...args, '-f', 'scripts/sql/valuation-plans-down.sql']);
    const archived = await query`SELECT user_id,market_type,ticker,payload FROM research_listing_valuation_plans_rollback ORDER BY user_id,ticker,market_type`;
    assert.deepEqual(archived, beforeRollback);
    assert.deepEqual(archived.find(row => row.ticker === 'DUAL' && row.market_type === 'US').payload.epsProvenance, provenance);
    const originals = await query`SELECT user_id,ticker,payload FROM research_valuation_plans ORDER BY user_id,ticker`;
    assert.deepEqual(originals.map(row => [row.user_id, row.ticker, row.payload.currentEps]), [
        ['default', 'DUAL', 2], ['default', 'ORPHAN', 3], ['default', 'RACE', 8], ['default', 'SINGLE', 1], ['other', 'SINGLE', 4],
    ]);
    assert.throws(migrateUp, /psql failed/);
    assert.deepEqual(await query`SELECT user_id,market_type,ticker,payload FROM research_listing_valuation_plans_rollback ORDER BY user_id,ticker,market_type`, beforeRollback);
    console.log('Valuation plan PostgreSQL passed: migration, owner access, legacy assignment, EPS provenance, save conflicts, listing isolation and rollback.');
} finally {
    if (await readFile(join(data, 'postmaster.pid'), 'utf8').catch(() => null)) run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
    const resolved = await realpath(directory);
    assert.equal(dirname(resolved), root);
    assert.ok(basename(resolved).startsWith(prefix));
    await rm(resolved, { recursive: true, force: true, maxRetries: 5 });
    if (!workExisted) await rmdir(root).catch(error => { if (error.code !== 'ENOTEMPTY') throw error; });
}
