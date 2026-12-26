import { NextResponse } from 'next/server';
import { malaysiaDay, readRate, type FxRate } from '@/lib/portfolio/account-valuation';

const endpoint = 'https://api.data.gov.my/data-catalogue/?id=exchangerates_daily_1700&filter=middle@rate_type&sort=-date&include=date,rate_type,usd&limit=1';
const maxBytes = 4096;

async function loadRate(): Promise<FxRate | null> {
    const response = await fetch(endpoint, {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000), headers: { Accept: 'application/json' },
    });
    const reader = response.body?.getReader();
    if (!reader) return null;
    try {
        if (response.status !== 200 || Number(response.headers.get('content-length')) > maxBytes) return null;
        const bytes = new Uint8Array(maxBytes);
        let size = 0;
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (size + value.byteLength > maxBytes) return null;
            bytes.set(value, size);
            size += value.byteLength;
        }
        const rows: unknown = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
        if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.rate_type !== 'middle') return null;
        const rate = readRate({ date: rows[0].date, myrPerUsd: rows[0].usd }, malaysiaDay());
        return rate && Date.parse(rate.date + 'T17:00:00+08:00') <= Date.now() ? rate : null;
    } finally {
        void reader.cancel().catch(() => {});
    }
}

// One fixed public series per process. Coalesce readers and throttle failures too.
let cached: FxRate | null = null;
let nextRead = 0;
let pending: Promise<FxRate | null> | undefined;

function latestRate() {
    if (Date.now() < nextRead) return cached;
    pending ??= loadRate().catch(() => null).then(rate => {
        cached = rate;
        nextRead = Date.now() + (rate ? 30 : 5) * 60_000;
        pending = undefined;
        return rate;
    });
    return pending;
}

export async function GET(request: Request) {
    if (new URL(request.url).search || request.body) {
        return NextResponse.json({ success: false, error: 'This rate accepts no parameters.' }, { status: 400 });
    }
    const rate = await latestRate();
    if (!rate) return NextResponse.json({ success: false, error: 'BNM rate unavailable.' },
        { status: 503, headers: { 'Retry-After': '300', 'Cache-Control': 'no-store' } });
    return NextResponse.json({ success: true, data: rate }, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
