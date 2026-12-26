import { loadMalaysiaTrend } from '@/lib/malaysia-trend-data';
import { trendSources, type TrendSource } from '@/lib/malaysia-trends';

export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    const source = params.get('source');
    if (request.body || params.size !== 1 || !source || !Object.hasOwn(trendSources, source)) {
        return Response.json({ error: 'Select one Malaysia trend source.' }, { status: 400 });
    }
    const data = await loadMalaysiaTrend(source as TrendSource);
    return data ? Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
        : Response.json({ error: 'History unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '15' } });
}
