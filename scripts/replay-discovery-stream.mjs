// Local browser demo. Serve the real built app and replay a captured fixture on its normal scan request.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import next from 'next';

const file = '.tmp/pr38b-evidence/fixture-stream.ndjson';
const frames = (await readFile(file, 'utf8')).trim().split(/\r?\n/).map(line => JSON.parse(line));
assert.deepEqual(frames.map(frame => frame.phase), ['ranked', 'complete']);
const [ranked, complete] = frames;
assert.equal(ranked.data.generatedAt, complete.data.generatedAt);
assert.ok(complete.data.candidates.some(row => row.name.endsWith(' fixture')), 'Use the provider fixture capture');

const hostname = '127.0.0.1';
const port = 3159;
const app = next({ dev: false, hostname, port });
await app.prepare();
const handler = app.getRequestHandler();
const server = createServer((request, response) => {
    if (request.method !== 'GET' || request.url?.split('?')[0] !== '/api/research/discovery') {
        return handler(request, response);
    }
    response.setHeader('Cache-Control', 'no-store');
    if (!request.headers.accept?.includes('application/x-ndjson')) {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ success: true, data: complete.data }));
        return;
    }
    response.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    response.write(JSON.stringify(ranked) + '\n');
    const timer = setTimeout(() => response.end(JSON.stringify(complete) + '\n'), 5000);
    response.once('close', () => clearTimeout(timer));
});
server.listen(port, hostname, () => console.log(`Fixture replay at http://${hostname}:${port}/v9?view=discover&discover=trending`));
