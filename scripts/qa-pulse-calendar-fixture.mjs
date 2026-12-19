import assert from 'node:assert/strict';

// Scope this exception to the anonymous Market Pulse read in local browser fixtures.
export async function fulfillPulseCalendarRead(route, macroEvents = []) {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname !== '/api/research/calendar' || url.search !== '?range=90') return false;
    assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
    assert.equal(request.method(), 'POST');
    assert.deepEqual(request.postDataJSON(), []);
    await route.fulfill({ json: { success: true, data: {
        generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC', events: [], macroEvents, warnings: [],
    } } });
    return true;
}
