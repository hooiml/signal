// Test preload for the server-rendered saved Market Pulse fallback.
const originalFetch = globalThis.fetch;
const fields = Object.entries({
    market_type: 25, mode: 25, enable_social: 16, snapshot_date: 25, composite_score: 23,
    tier: 25, origin: 25, coverage_note: 25, has_evidence: 16, updated_at: 1184, components: 3802,
}).map(([name, dataTypeID]) => ({ name, dataTypeID }));

globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'api.market-brief.invalid') return originalFetch(input, init);
    const query = JSON.parse(init?.body ?? '{}').query ?? '';
    if (query.includes('WITH profiles AS') && process.env.SIGNAL_QA_SLOW_ARCHIVE === '1') {
        await new Promise(resolve => setTimeout(resolve, 1250));
    }
    const rows = query.includes('WITH profiles AS')
        ? [['US', 'standard', 'f', '2026-09-09', '30', 'sell', 'observed', 'Saved coverage note.', 't', '2026-09-09 20:00:00+00',
            JSON.stringify({ vix: { display_name: 'Archived VIX', raw_value: 23.4, unit: 'points', weight: 0.35,
                score: 30, timestamp_basis: 'observed', last_updated: '2026-09-08' } })]]
        : [];
    if (rows.length && process.env.SIGNAL_QA_SLOW_ARCHIVE === '1') {
        const social = [...rows[0]];
        social[2] = 't';
        rows.push(social);
    }
    return Response.json({ fields, rows });
};
