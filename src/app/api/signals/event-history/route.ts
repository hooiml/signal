import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { fetchYahooChartPayload, parseYahooResearchChart } from '@/lib/research/yahoo-research';
import { blsReadings, latestReadings, releaseSeries } from '@/lib/research/event-history';
import { researchMacroIndicators, type ResearchMacroIndicator } from '@/lib/types/research-calendar';

async function indexHistory(market: 'MY' | 'US') {
    const symbol = market === 'US' ? '^GSPC' : '^KLSE';
    const payload = await fetchYahooChartPayload(symbol, '1y');
    if (payload?.chart?.result?.[0]?.meta?.symbol !== symbol) throw new Error('Unexpected benchmark');
    const { chart } = parseYahooResearchChart(payload);
    return chart.points.map(({ time, close }) => ({ time, close }));
}

async function readings(indicator: ResearchMacroIndicator) {
    if (indicator === 'cpi' || indicator === 'jobs') {
        const response = await fetch('https://api.bls.gov/publicAPI/v2/timeseries/data/' + releaseSeries[indicator], {
            signal: AbortSignal.timeout(6000), next: { revalidate: 14_400 },
        });
        return response.ok ? blsReadings(await response.json(), indicator, new Date().toISOString()) : null;
    }
    const response = await fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + releaseSeries[indicator], {
        headers: { Accept: 'text/csv', 'User-Agent': 'SignalDashboard/1.0 (+https://github.com/hooiml/signal)' },
        signal: AbortSignal.timeout(12_000), next: { revalidate: 3600 },
    });
    return response.ok ? latestReadings(await response.text(), indicator, new Date().toISOString()) : null;
}

// Keep the two providers independent. Cache degraded results briefly to bound retries during outages.
const cachedIndex = unstable_cache((market: 'MY' | 'US') => indexHistory(market).catch(() => []),
    ['event-index-closes-v2'], { revalidate: 300 });
const cachedReadings = unstable_cache((indicator: ResearchMacroIndicator) => readings(indicator).catch(() => null),
    ['event-readings'], { revalidate: 300 });

export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    const market = params.get('market');
    const key = params.get('indicator');
    const indicator = researchMacroIndicators.find(item => item === key);
    if ((market !== 'US' && market !== 'MY') || (key !== null && (!indicator || market !== 'US'))) {
        return NextResponse.json({ error: 'Invalid event history request.' }, { status: 400 });
    }
    const [points, observations] = await Promise.all([
        cachedIndex(market),
        indicator ? cachedReadings(indicator) : null,
    ]);
    return NextResponse.json({
        market, indicator: indicator ?? null, points, observations,
        coverage: { index: points.length ? 'available' : 'unavailable',
            readings: !indicator ? 'not-applicable' : observations ? 'available' : 'unavailable' },
    });
}
