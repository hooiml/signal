// The proxy can start work even when the browser aborts before a response arrives.
// Count at entry, after cache priming, and keep these times on the proxy clock.
export function trackScoreReads(row, readScore, now = () => performance.now()) {
    const reads = row.scoreReads = [];
    let firstReadyAt;
    return async url => {
        const started = now();
        const refresh = url.searchParams.get('refresh') === 'true';
        const index = reads.length;
        const read = { refresh, durationMs: null };
        reads.push(read);
        if (index === 1 && row.profile === 'recovery' && refresh && firstReadyAt !== undefined) {
            row.recoveryGapMs = started - firstReadyAt;
        } else if (index !== 0 || refresh) {
            row.failures.push('unexpected-score-read');
        }
        let result;
        try {
            result = await readScore(url);
        } finally {
            const finished = now();
            read.durationMs = finished - started;
            if (index === 0 && !refresh && result?.status === 200) firstReadyAt = finished;
        }
        row.expectedScore = Math.round(result.body.data?.composite_score);
        return result;
    };
}
