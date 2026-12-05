import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { researchReadFixture } from './research-read-fixture.mjs';

// Exercise the actual owner routes and store SQL against a disposable loopback PostgreSQL cluster.
const pgBin = process.env.SIGNAL_TEST_PG_BIN;
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('PG')));
await mkdir('.tmp', { recursive: true });
const root = await realpath('.tmp');
const clusterPrefix = 'research-backup-pg-';
const directory = await mkdtemp(join(root, clusterPrefix));
const data = join(directory, 'data');
const host = '127.0.0.1';
const username = 'signal_research_test';
const probe = createServer();
await new Promise((resolve, reject) => probe.once('error', reject).listen(0, host, resolve));
const { port } = probe.address();
await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
const args = ['-X', '-w', '-qAt', '-h', host, '-p', String(port), '-U', username, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];

function run(name, args, input) {
    const command = pgBin ? join(pgBin, process.platform === 'win32' ? `${name}.exe` : name) : name;
    const result = spawnSync(command, args, {
        input, encoding: 'utf8', env, timeout: 20000, windowsHide: true,
        ...(name === 'pg_ctl' && args.at(-1) === 'start' ? { stdio: 'ignore' } : {}),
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
    if (/^SELECT\b|\bRETURNING\s+\*$/i.test(statement)) {
        const json = run('psql', args, `WITH result AS (${statement}) SELECT COALESCE(json_agg(result), '[]'::json) FROM result;`);
        return JSON.parse(json);
    }
    run('psql', args, `${statement};`);
    return [];
}

async function responseBody(pending, status) {
    const response = await pending;
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    return body;
}

try {
    run('initdb', ['-D', data, '-U', username, '--auth=trust', '--no-locale', '-E', 'UTF8']);
    run('pg_ctl', ['-D', data, '-l', join(directory, 'postgres.log'), '-o', `-h ${host} -p ${port} -k ""`, '-w', 'start']);
    run('psql', [...args, '-f', 'schema.sql']);
    const { load } = researchReadFixture({ sqlOverride: query });
    const { ownerAccessCookieName, issueOwnerAccessToken } = load('src/lib/owner-access.ts');
    const cookie = `${ownerAccessCookieName}=${await issueOwnerAccessToken(process.env.OWNER_ACCESS_SECRET)}`;
    const watchlist = load('src/app/api/research/watchlist/route.ts');
    const listing = load('src/app/api/research/watchlist/[symbol]/route.ts');
    const backupRoute = load('src/app/api/research/backup/route.ts');
    const { createResearchRecord, appendResearchReview } = load('src/lib/research/records.ts');
    const { researchDocumentContentDigest } = load('src/lib/research/document-evidence.ts');
    const { decryptResearchBackup, encryptResearchBackup } = load('src/lib/research/backup.ts');

    const request = (path, method, body, authorized = true) => new Request(`http://localhost/api/research/${path}`, {
        method, headers: authorized ? { cookie } : {}, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const listingContext = symbol => ({ params: Promise.resolve({ symbol }) });
    const create = (symbol, market, status) => responseBody(watchlist.POST(request('watchlist', 'POST', {
        symbol, market, companyName: `Fixture ${symbol} ${market}`, saveOnly: true,
    })), status);
    const patch = (symbol, body, status, authorized) => responseBody(listing.PATCH(request(`watchlist/${symbol}`, 'PATCH', body, authorized), listingContext(symbol)), status);
    const remove = (symbol, status) => responseBody(listing.DELETE(request(`watchlist/${symbol}`, 'DELETE'), listingContext(symbol)), status);
    const restore = (records, conflictPolicy, status = 200) => responseBody(backupRoute.POST(request('backup', 'POST', { records, conflictPolicy })), status);
    const read = () => responseBody(watchlist.GET(request('watchlist', 'GET')), 200);

    const my = (await create('DUAL', 'MY', 201)).data;
    const us = (await create('DUAL', 'US', 201)).data;
    await create('DUAL', 'US', 409);
    await patch('DUAL', { revision: us.revision, notes: 'Denied', market: 'US' }, 401, false);
    await patch('DUAL', { revision: us.revision, notes: 'No market supplied' }, 409);
    await patch('DUAL', { revision: us.revision, notes: 'Unknown market', market: 'GB' }, 400);
    await remove('DUAL', 409);
    assert.deepEqual((await read()).data.sort((a, b) => a.market.localeCompare(b.market)), [my, us]);

    const citation = {
        id: '0000123456-26-000001:test', market: 'US', symbol: 'DUAL', sourceKind: '10-K',
        publicationDate: '2026-10-30', reportingPeriod: null, title: 'Fixture filing',
        sourceUrl: 'https://www.sec.gov/Archives/edgar/data/123456/000012345626000001/report.htm',
        providerLabel: 'SEC EDGAR', location: 'Page 3', excerpt: 'The fixture issuer reports results.',
        capturedAt: '2026-11-01T10:00:00.000Z', captureMethod: 'sec-official',
    };
    const documentEvidence = { version: 1, migrationState: 'current', citations: [{ ...citation, contentDigest: researchDocumentContentDigest(citation) }] };
    await patch('DUAL', { ...my, mode: 'evidence', documentEvidence }, 400);
    const cited = (await patch('DUAL', { ...us, mode: 'evidence', documentEvidence }, 200)).data;
    assert.deepEqual(cited.documentEvidence, documentEvidence);
    assert.equal(cited.revision, us.revision + 1);
    await patch('DUAL', { ...us, mode: 'evidence', documentEvidence }, 409);
    const reviewed = (await patch('DUAL', { market: 'MY', revision: my.revision, notes: 'MY staged review' }, 200)).data;
    assert.equal(reviewed.notes, 'MY staged review');
    assert.equal(reviewed.documentEvidence.citations.length, 0);
    assert.deepEqual((await read()).data.sort((a, b) => a.market.localeCompare(b.market)), [reviewed, cited]);

    const addNote = (market, notes, status, authorized = true) => responseBody(watchlist.POST(request('watchlist', 'POST', {
        symbol: 'NOTES', market, companyName: 'Guest fixture', saveOnly: true, notes,
    }, authorized)), status);
    await addNote('US', 'Denied', 401, false);
    await addNote('US', 'x'.repeat(5001), 400);
    const added = (await addNote('US', 'Saved guest note', 201)).data;
    const otherMarket = (await addNote('MY', 'Separate MY note', 201)).data;
    assert.equal(added.notes, 'Saved guest note');
    assert.deepEqual(added.reviewHistory, []);
    await addNote('US', 'Retry must skip', 409);
    const currentOwner = (await patch('NOTES', { market: 'US', revision: added.revision,
        notes: 'Owner note', bullCase: 'Owner thesis', positionPlan: { plannedEntryPrice: 18, currency: 'USD' } }, 200)).data;
    const note = { mode: 'notes', market: 'US', notes: 'Confirmed note',
        revision: currentOwner.revision, updatedAt: currentOwner.updatedAt };
    await patch('NOTES', note, 401, false);
    await patch('NOTES', { ...note, market: undefined }, 400);
    await patch('NOTES', { ...note, revision: added.revision }, 409);
    await patch('NOTES', { ...note, updatedAt: '2001-01-01' }, 409);
    const otherFields = () => run('psql', args, `SELECT to_jsonb(r) - ARRAY['notes','updated_at','revision']
        FROM research_records r WHERE symbol = 'NOTES' AND market_type = 'US';`);
    const priorFields = otherFields();
    const changed = (await patch('NOTES', { ...note, bullCase: '', reviewHistory: [], positionPlan: {} }, 200)).data;
    assert.equal(changed.notes, note.notes);
    assert.equal(changed.revision, currentOwner.revision + 1);
    assert.equal(otherFields(), priorFields);
    await patch('NOTES', note, 409);
    const notesListings = (await read()).data.filter(record => record.symbol === 'NOTES');
    assert.deepEqual(notesListings.find(record => record.market === 'US'), changed);
    assert.deepEqual(notesListings.find(record => record.market === 'MY'), otherMarket);

    const single = (await create('SINGLE', 'US', 201)).data;
    await patch('SINGLE', { revision: single.revision, notes: 'Wrong market', market: 'MY' }, 404);
    assert.equal((await patch('SINGLE', { revision: single.revision, notes: 'Legacy save' }, 200)).data.notes, 'Legacy save');
    await remove('SINGLE', 200);
    assert.deepEqual((await read()).archivedSymbols, ['SINGLE']);

    const original = (await create('IMPORT', 'US', 201)).data;
    const incomingUs = { ...original, notes: 'Imported US note' };
    const incomingMy = appendResearchReview({ ...createResearchRecord({ symbol: 'IMPORT', market: 'MY', companyName: 'Fixture Import MY' }), notes: 'Imported MY note' });
    const passphrase = 'fixture backup passphrase';
    const envelope = await encryptResearchBackup([incomingUs, incomingMy], passphrase);
    assert.ok(!envelope.includes(incomingUs.notes));
    const { records } = await decryptResearchBackup(envelope, passphrase);
    assert.deepEqual(records.map(record => [record.symbol, record.market]), [['IMPORT', 'US'], ['IMPORT', 'MY']]);
    await restore([incomingUs, incomingUs], 'replace-existing', 400);
    const imported = (await restore(records, 'add-only')).data;
    assert.deepEqual([imported.added, imported.replaced, imported.skipped], [1, 0, 1]);
    assert.deepEqual(imported.records.map(record => [record.market, record.revision, record.notes]), [['MY', 1, incomingMy.notes]]);
    assert.deepEqual(imported.records[0].reviewHistory, incomingMy.reviewHistory);
    const retry = (await restore(records, 'add-only')).data;
    assert.deepEqual([retry.added, retry.replaced, retry.skipped, retry.records.length], [0, 0, 2, 0]);

    const extra = createResearchRecord({ symbol: 'NEW', market: 'US', companyName: 'New fixture' });
    const replacement = (await restore([{ ...incomingMy, notes: 'Replaced MY note' }, extra], 'replace-existing')).data;
    assert.deepEqual([replacement.added, replacement.replaced, replacement.skipped], [1, 1, 0]);
    assert.deepEqual(replacement.records.map(record => [record.symbol, record.market, record.revision]), [['IMPORT', 'MY', 2], ['NEW', 'US', 1]]);
    const stored = (await read()).data;
    assert.deepEqual(stored.find(record => record.symbol === 'IMPORT' && record.market === 'US'), original);
    assert.equal(stored.find(record => record.symbol === 'IMPORT' && record.market === 'MY').notes, 'Replaced MY note');
    console.log('Research backup PostgreSQL passed: owner access, market-scoped writes, legacy single-listing mutations, dual-listing backup, restore counts, and revision isolation.');
} finally {
    if (await readFile(join(data, 'postmaster.pid'), 'utf8').catch(() => null)) run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
    const resolved = await realpath(directory);
    assert.equal(dirname(resolved), root);
    assert.ok(basename(resolved).startsWith(clusterPrefix));
    await rm(resolved, { recursive: true, force: true, maxRetries: 5 });
}
