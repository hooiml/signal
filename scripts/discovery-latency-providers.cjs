// Local PR-38b measurement preload. Load with node --require before Next wraps fetch.

const mode = process.env.SIGNAL_DISCOVERY_SAMPLE;
const delays = {
    'yahoo-chart': 60,
    'sec-tickers': 100,
    'sec-companyfacts': 120,
    'nasdaq-holdings': process.env.SIGNAL_DISCOVERY_SLOW_FIXTURE === '1' ? 4500 : 500,
    'nasdaq-earnings': 180,
};

function providerFor({ origin, pathname, searchParams }) {
    if (origin === 'https://query1.finance.yahoo.com' && /^\/v8\/finance\/chart\/[^/]+$/.test(pathname)
        && searchParams.get('interval') === '1d' && searchParams.get('range') === '5y' && searchParams.get('events') === 'splits') return 'yahoo-chart';
    if (origin === 'https://www.sec.gov' && pathname === '/files/company_tickers.json') return 'sec-tickers';
    if (origin === 'https://data.sec.gov' && /^\/api\/xbrl\/companyfacts\/CIK\d{10}\.json$/.test(pathname)) return 'sec-companyfacts';
    if (origin === 'https://api.nasdaq.com') {
        if (/^\/api\/company\/[^/]+\/institutional-holdings$/.test(pathname) && searchParams.get('limit') === '5') return 'nasdaq-holdings';
        if (pathname === '/api/calendar/earnings') return 'nasdaq-earnings';
    }
    return null;
}

// Deliberately give 25 symbols rising, liquid charts to fill the fundamentals shortlist.
// The remaining symbols get valid flat charts, so they still incur real adapter work.
const rankedTickers = 'AAPL MSFT NVDA AMZN GOOGL META AVGO TSLA JPM V MA UNH XOM COST HD NFLX AMD CRM ORCL ADBE QCOM TXN AMAT LRCX MU'.split(' ');
const tickers = Object.fromEntries(rankedTickers.map((ticker, index) => [index, {
    ticker, title: `${ticker} fixture`, cik_str: 9000001 + index,
}]));

const today = new Date();
const fixtureEarningsDate = new Date(today.getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
const year = today.getUTCFullYear() - (today.getUTCMonth() < 2 ? 2 : 1);

function yahooChart(symbol) {
    const chartDate = new Date(today.toISOString().slice(0, 10) + 'T20:00:00Z');
    const timestamp = [];
    while (timestamp.length < 252) {
        chartDate.setUTCDate(chartDate.getUTCDate() - 1);
        if (chartDate.getUTCDay() % 6 !== 0) timestamp.push(chartDate.getTime() / 1000);
    }
    timestamp.reverse();
    const index = rankedTickers.indexOf(symbol);
    const growth = index < 0 ? 0 : 0.0045 - index * 0.00004;
    const close = timestamp.map((_, session) => Number((70 * (1 + growth) ** session).toFixed(2)));
    return { chart: { result: [{
        meta: { symbol, range: '5y', dataGranularity: '1d', longName: `${symbol} fixture`, currency: 'USD', instrumentType: 'EQUITY', regularMarketPrice: close.at(-1), regularMarketTime: timestamp.at(-1) },
        ...(index >= 0 && index % 2 === 0 && { events: { splits: {} } }),
        timestamp,
        indicators: {
            quote: [{ open: close, high: close.map(value => value + 0.5), low: close.map(value => value - 0.5), close, volume: timestamp.map(() => 4_000_000) }],
            adjclose: [{ adjclose: close }],
        },
    }] } };
}

function companyFacts(cik) {
    function filing(periodYear, val) {
        return { end: `${periodYear}-12-31`, filed: `${periodYear + 1}-02-15`, form: '10-K', fp: 'FY', accn: `${cik}-${String(periodYear + 1).slice(-2)}-000001`, val };
    }
    function annual(current, previous) {
        return { units: { USD: [current, previous].map((value, index) => ({ ...filing(year - index, value), start: `${year - index}-01-01` })) } };
    }
    return { facts: { 'us-gaap': {
        Revenues: annual(120_000_000_000, 100_000_000_000),
        GrossProfit: annual(72_000_000_000, 60_000_000_000),
        OperatingIncomeLoss: annual(36_000_000_000, 30_000_000_000),
        NetIncomeLoss: annual(24_000_000_000, 20_000_000_000),
        NetCashProvidedByUsedInOperatingActivities: annual(30_000_000_000, 25_000_000_000),
        PaymentsToAcquirePropertyPlantAndEquipment: annual(6_000_000_000, 5_000_000_000),
        CashAndCashEquivalentsAtCarryingValue: { units: { USD: [filing(year, 20_000_000_000)] } },
        LongTermDebt: { units: { USD: [filing(year, 10_000_000_000)] } },
        CommonStockSharesOutstanding: { units: { shares: [filing(year, 1_000_000_000), filing(year - 1, 1_000_000_000)] } },
    } } };
}

const holdings = { data: {
    ownershipSummary: { SharesOutstandingPCT: { value: '65%' } },
    activePositions: { rows: [{ positions: 'Increased Positions', shares: '10,000' }, { positions: 'Decreased Positions', shares: '5,000' }] },
} };

function fixtureResponse(provider, url) {
    switch (provider) {
        case 'yahoo-chart': return Response.json(yahooChart(decodeURIComponent(url.pathname.split('/').at(-1))));
        case 'sec-tickers': return Response.json(tickers);
        case 'sec-companyfacts': return Response.json(companyFacts(url.pathname.slice(-15, -5)));
        case 'nasdaq-holdings': return Response.json(holdings);
        case 'nasdaq-earnings': return Response.json({ data: {
            // Leave other candidates without an event so all three date batches run.
            rows: url.searchParams.get('date') === fixtureEarningsDate ? [{ symbol: 'AAPL', time: 'time-after-hours' }] : null,
        } });
    }
}

if (mode === 'fixture' || mode === 'provider') {
    const originalFetch = globalThis.fetch;
    const history = new Map();
    globalThis.fetch = async function measuredFetch(input, init) {
        let url;
        try {
            url = new URL(input instanceof Request ? input.url : input);
        } catch {
            return originalFetch(input, init);
        }
        // Local preview DB only. Exercise the normal Neon wire call and snapshot serializer.
        if (url.href === 'https://api.discovery.invalid/sql') {
            const { query, params } = await new Request(input, init).json();
            const statement = query.trim().replace(/\s+/g, ' ');
            const timeline = statement.startsWith('SELECT generated_at, candidates, FALSE AS timeline_only FROM discovery_snapshots ');
            if (timeline || statement.startsWith('SELECT generated_at, candidates FROM discovery_snapshots ')) {
                if ((params?.length ?? 0) !== (timeline ? 1 : 0)) throw new Error('Unexpected discovery history parameters.');
                const scope = timeline ? JSON.parse(params[0]) : null;
                if (timeline && (!scope || !Array.isArray(scope.universe) || !scope.market || !scope.rankingVersion)) {
                    throw new Error('Missing discovery history scope.');
                }
                const { isDeepStrictEqual } = await import('node:util');
                const now = Date.now();
                const days = new Set();
                const rows = [];
                for (const [time, snapshot] of [...history.values()].sort((a, b) => Date.parse(b[0]) - Date.parse(a[0]))) {
                    const age = now - Date.parse(time);
                    if (age < 0 || age > 90 * 86_400_000) continue;
                    const older = age > 35 * 86_400_000;
                    if (older) {
                        if (!timeline) continue;
                        const day = new Date(time).toISOString().slice(0, 10);
                        if (days.has(day) || !isDeepStrictEqual(JSON.parse(snapshot).at(-1)?.scan?.scope, scope)) continue;
                        days.add(day);
                    }
                    rows.push(timeline ? [time, snapshot, older ? 't' : 'f'] : [time, snapshot]);
                    if (rows.length === (timeline ? 897 : 841)) break;
                }
                const fields = [{ name: 'generated_at', dataTypeID: 25 }, { name: 'candidates', dataTypeID: 3802 }];
                if (timeline) fields.push({ name: 'timeline_only', dataTypeID: 16 });
                console.log('SIGNAL_DISCOVERY_HISTORY read', rows.length);
                return Response.json({ fields, rows });
            }
            if (statement.startsWith("WITH expired AS ( DELETE FROM discovery_snapshots WHERE generated_at < NOW() - INTERVAL '90 days' ) INSERT INTO discovery_snapshots ")) {
                const [hour, generatedAt, snapshot] = params;
                for (const [key, [time]] of history) {
                    if (Date.parse(time) < Date.now() - 90 * 86_400_000) history.delete(key);
                }
                if (!history.has(hour) || history.get(hour)[0] < generatedAt) history.set(hour, [generatedAt, snapshot]);
                console.log('SIGNAL_DISCOVERY_HISTORY save', generatedAt);
            } else if (!/^(CREATE TABLE IF NOT EXISTS discovery_snapshots |CREATE INDEX IF NOT EXISTS idx_discovery_snapshots_generated )/.test(statement)) {
                throw new Error('Query outside the preview discovery history fixture.');
            }
            return Response.json({ fields: [], rows: [] });
        }
        const provider = providerFor(url);
        if (!provider) {
            if (mode === 'fixture' && ['http:', 'https:'].includes(url.protocol)
                && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
                throw new Error('The discovery fixture has no response for this external HTTP request.');
            }
            return originalFetch(input, init);
        }

        const at = Date.now();
        const started = performance.now();
        const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
        let outcome;
        try {
            let response;
            if (mode === 'fixture') {
                const { setTimeout: wait } = await import('node:timers/promises');
                await wait(delays[provider], undefined, { signal });
                response = fixtureResponse(provider, url);
            } else {
                response = await originalFetch(input, init);
            }
            outcome = response.status;
            return response;
        } catch (error) {
            const name = signal?.aborted ? signal.reason?.name : error?.name;
            outcome = name === 'TimeoutError' ? 'timeout' : name === 'AbortError' ? 'aborted' : 'error';
            throw error;
        } finally {
            console.log('SIGNAL_DISCOVERY_FETCH ' + JSON.stringify({ mode, provider, outcome, ms: Math.round(performance.now() - started), at }));
        }
    };
}
