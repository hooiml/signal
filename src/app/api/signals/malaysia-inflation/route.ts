import { NextResponse } from 'next/server';
import { inflationSource, malaysiaInflation } from '@/lib/malaysia-inflation';

const catalogue = 'https://api.data.gov.my/data-catalogue/?id=cpi_headline_inflation&filter=overall@division&sort=-date&limit=12';

type History = ReturnType<typeof malaysiaInflation>;
let cached: { months: History; expires: number } | undefined;
let pending: Promise<History> | undefined;

async function readHistory() {
    const response = await fetch(catalogue, { signal: AbortSignal.timeout(6000), cache: 'no-store', redirect: 'error' });
    if (!response.ok) return [];
    const months = malaysiaInflation(await response.json());
    if (months.length) cached = { months, expires: Date.now() + 3_600_000 };
    return months;
}

export async function GET(request: Request) {
    if (new URL(request.url).search) return NextResponse.json({ error: 'No parameters expected.' }, { status: 400 });
    try {
        const months = cached && cached.expires > Date.now() ? cached.months
            : await (pending ??= readHistory().finally(() => { pending = undefined; }));
        if (months.length) return NextResponse.json({ source: inflationSource, months });
    } catch {
        // Rate limits, timeouts and invalid responses must not hide the separate BNM reading.
    }
    return NextResponse.json({ source: inflationSource, months: [] }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
}
