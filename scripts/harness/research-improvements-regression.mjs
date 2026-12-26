import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { researchSnapshotFixture } from './research-read-fixture.mjs';
export function isolatedSnapshot(root = process.cwd(), delays = false) {
 const cache = new Map(); let outstanding = null; let ordinaryShares = null; let splitDates = []; let historyError = null; const calls=[];
 const sample = structuredClone(researchSnapshotFixture.data);
 Object.assign(sample.fundamentals,{source:'SEC EDGAR',reportingPeriod:'2025-12-31',revenueGrowthPercent:21,annualRevenue:121,annualNetIncome:20,freeCashFlow:-5,shares:900});
 const quote={...sample.quote,chart:sample.chart,technicals:sample.technicals,history:{closes:[100,110],adjustedCloses:[100,110],volumes:[],observations:[]}};
 const wait=async (name,ms,value)=>{calls.push(name);if(delays)await new Promise(r=>setTimeout(r,ms));return value;};
 const stubs={
  'yahoo-research':{fetchYahooResearch:async (symbol,market)=>wait(symbol==='VOO'?'benchmark':'quote',symbol==='VOO'?200:40,{...quote,instrumentType:'EQUITY',currency:market==='MY'?'MYR':'USD',sharesOutstanding:outstanding,splitDates}),toYahooSymbol:(symbol,market)=>market==='MY'?`${symbol}.KL`:symbol},
  'sec-edgar':{fetchSecFundamentals:async()=>wait('fundamentals',60,sample.fundamentals)},
  'yahoo-fundamentals':{fetchYahooFundamentalHistory:async()=>wait('fundamentals',60,{history:[{...sample.fundamentals,currency:'MYR',source:'Yahoo Finance',shares:900,shareBasis:'diluted average'}],ordinaryShares,historyError})},
  'security-classification':{getSecurityClassification:async()=>wait('classification',30,null)},
 };
 function load(file,stubbed=false){const absolute=path.resolve(root,file),key=absolute+stubbed;if(cache.has(key))return cache.get(key).exports;const m={exports:{}};cache.set(key,m);const req=id=>{const full=id.startsWith('@/')?path.resolve(root,'src',id.slice(2)):path.resolve(path.dirname(absolute),id),name=path.basename(full);if(stubbed&&stubs[name])return stubs[name];if(id.startsWith('.')||id.startsWith('@/'))return load(path.relative(root,full)+'.ts',stubbed);return createRequire(absolute)(id);};new Function('require','module','exports',ts.transpileModule(readFileSync(absolute,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(req,m,m.exports);return m.exports;}
 return {load,calls,setOutstanding:value=>{outstanding=value;},setOrdinaryShares:value=>{ordinaryShares=value;},setSplitDates:value=>{splitDates=value;},setHistoryError:value=>{historyError=value;},snapshot:()=>load('src/lib/research/snapshot.ts',true)};
}

const chartDates = ['2026-08-25', '2026-08-26', '2026-08-27'];
const epochSeconds = timestamp => Date.parse(timestamp) / 1000;

export async function chartProvenanceFixture(symbol, throughClient = false) {
    const { load } = isolatedSnapshot();
    const { GET } = load('src/app/api/research/chart/[symbol]/route.ts');
    const { readResearchChart } = load('src/components/shared/read-research-chart.ts');
    const path = `/api/research/chart/${symbol}?market=US`;
    const context = { params: Promise.resolve({ symbol }) };
    const originalFetch = globalThis.fetch;
    const timestamp = chartDates.map(date => epochSeconds(`${date}T13:30:00Z`));
    const close = [100, 105, 110];
    const ends = epochSeconds(`${chartDates.at(-1)}T20:00:00Z`);
    const knownSplit = symbol === 'AAPL';
    const unknownSplits = symbol === 'MSFT';
    const meta = symbol === 'EMPTY' ? {} : {
        symbol, range: '5y', dataGranularity: '1d', currency: unknownSplits ? null : 'USD', exchangeTimezoneName: 'America/New_York',
        regularMarketPrice: close.at(-1),
        regularMarketTime: unknownSplits ? ends - 1 : ends,
        currentTradingPeriod: { regular: { start: timestamp.at(-1), end: ends } },
    };
    const split = { [timestamp[1]]: { date: timestamp[1], numerator: 3, denominator: 1, splitRatio: '3:1' } };
    const events = knownSplit ? { splits: split }
        : unknownSplits ? { splits: { ...split, incomplete: { date: 'unknown' } } }
        : symbol === 'NVDA' ? { splits: {} }
        : symbol === 'EMPTY' ? null : symbol === 'NOSPLITMAP' ? { dividends: {} } : undefined;
    globalThis.fetch = async input => {
        const url = new URL(input, 'http://localhost');
        if (url.origin === 'http://localhost') return GET(new Request(url), context);
        assert.equal(url.href, `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5y&events=splits`);
        return Response.json({ chart: { result: [{ meta, timestamp, indicators: { quote: [{ open: close, high: close, low: close, close }] },
            ...(events !== undefined && { events }) }] } });
    };
    try {
        return throughClient ? await readResearchChart(symbol, 'US', new AbortController().signal)
            : await GET(new Request(`http://localhost${path}`), context);
    } finally {
        globalThis.fetch = originalFetch;
    }
}

async function checkChartProvenance(load) {
    const { fetchYahooQuote } = load('src/lib/research/yahoo-research.ts');
    const { parseResearchQuoteBatchResponse } = load('src/lib/research/snapshot-input.ts');
    const originalFetch = globalThis.fetch;
    const start = epochSeconds('2026-08-27T13:30:00Z');
    const end = epochSeconds('2026-08-27T20:00:00Z');
    try {
        for (const regularMarketTime of [end - 1, end]) {
            globalThis.fetch = async input => {
                assert.equal(new URL(input).searchParams.get('range'), '5d');
                assert.equal(new URL(input).searchParams.get('events'), 'splits', 'Request opening-day split evidence on the quote read');
                return Response.json({ chart: { result: [{
                    meta: { symbol: 'AAPL', currency: 'USD', dataGranularity: '1d', regularMarketPrice: 110, regularMarketTime, currentTradingPeriod: { regular: { start, end } } },
                    timestamp: chartDates.map(date => epochSeconds(`${date}T13:30:00Z`)),
                    indicators: { quote: [{ open: [98, 100, 107], high: [102, 106, 111], low: [97, 99, 104], close: [100, 105, 110] }] },
                }] } });
            };
            const quote = await fetchYahooQuote('AAPL', 'US');
            assert.equal(quote.price, 110, 'the latest price remains visible during trading');
            const gap = { closeDate: chartDates[1], close: 105, openDate: chartDates[2], open: 107 };
            assert.deepEqual(quote.openingGap, gap, 'overnight uses the session open, independent of the live price');
            const fetchedAt = quote.observedAt;
            const read = (openingGap, retrieved = fetchedAt) => parseResearchQuoteBatchResponse({ success: true, data: { fetchedAt: retrieved,
                items: [{ success: true, data: { market: 'US', symbol: 'AAPL', providerSymbol: 'AAPL', fetchedAt: retrieved, quote: { ...quote, openingGap } } }],
            } })[0].data.quote;
            assert.deepEqual(read(gap).openingGap, gap);
            assert.deepEqual(read(gap, '2026-08-31T22:00:00Z').openingGap, gap);
            assert.equal(read(gap, '2026-09-01T00:00:00Z').openingGap, undefined, 'stale opening bars are excluded');
            assert.equal(read(gap, '2026-08-27T13:00:00Z').openingGap, undefined, 'quote cannot follow retrieval');
            for (const invalid of [undefined, null, { ...gap, open: 0 }, { ...gap, close: -1 }, { ...gap, closeDate: gap.openDate },
                { ...gap, openDate: '2026-08-28' }, { ...gap, closeDate: '2026-02-31' }]) {
                assert.equal(read(invalid).openingGap, undefined);
                assert.equal(read(invalid).price, 110, 'optional opening data cannot invalidate a usable quote');
            }
            assert.deepEqual(quote.recentCloses, regularMarketTime < end ? [100, 105] : [100, 105, 110],
                'the sidebar only treats a current-session bar as a close once confirmed');
        }
        const bars = {
            meta: { symbol: '1155.KL', currency: 'MYR', dataGranularity: '1d', regularMarketPrice: 110, regularMarketTime: end },
            timestamp: chartDates.map(date => epochSeconds(`${date}T01:00:00Z`)),
            indicators: { quote: [{ open: [98, 100, 103], high: [102, 106, 111], low: [97, 99, 102], close: [100, 105, 110] }] },
        };
        const readGap = async row => {
            globalThis.fetch = async () => Response.json({ chart: { result: [row] } });
            return (await fetchYahooQuote('MAYBANK', 'MY')).openingGap;
        };
        assert.equal((await readGap(bars)).open, 103, 'use the market-qualified provider identity');
        for (const change of [{ symbol: '1155' }, { currency: null }, { dataGranularity: '1h' }, { regularMarketTime: end - 86400 }]) {
            assert.equal(await readGap({ ...bars, meta: { ...bars.meta, ...change } }), undefined);
        }
        for (const change of [{ close: [100, null, 110] }, { open: [98, 100, null] }, { open: [98, 100] }]) {
            assert.equal(await readGap({ ...bars, indicators: { quote: [{ ...bars.indicators.quote[0], ...change }] } }), undefined,
                'never bridge a missing adjacent bar');
        }
        assert.equal(await readGap({ ...bars, events: { splits: { [start]: { date: start } } } }), undefined);
    } finally {
        globalThis.fetch = originalFetch;
    }
    const split = await chartProvenanceFixture('AAPL', true);
    const none = await chartProvenanceFixture('NVDA', true);
    const unknown = await chartProvenanceFixture('MSFT', true);
    const absent = await chartProvenanceFixture('EMPTY', true);
    const absentEvents = await chartProvenanceFixture('NOEVENTS', true);
    const absentSplitMap = await chartProvenanceFixture('NOSPLITMAP', true);
    const coverage = { startDate: chartDates[0], endDate: chartDates.at(-1) };
    assert.deepEqual(split.provenance.splits, { dates: [chartDates[1]], coverage });
    assert.deepEqual(none.provenance.splits, { dates: [], coverage });
    assert.deepEqual(unknown.provenance.splits, { dates: [chartDates[1]], coverage: null });
    for (const chart of [absentEvents, absentSplitMap]) {
        assert.deepEqual(chart.provenance.splits, { dates: [], coverage: null });
    }
    assert.deepEqual(absent.provenance, { source: 'Yahoo Finance', currency: null, exchangeTimezone: null, regularSession: null,
        splits: { dates: [], coverage: null } });
    assert.equal(split.provenance.currency, 'USD');
    assert.equal(split.provenance.exchangeTimezone, 'America/New_York');
    assert.equal(split.provenance.regularSession.confirmedAt, '2026-08-27T20:00:00.000Z');
    assert.equal(unknown.provenance.regularSession.confirmedAt, null);
    assert.equal(unknown.provenance.currency, null);
    for (const chart of [split, none, unknown, absent, absentEvents, absentSplitMap]) {
        assert.deepEqual(chart.points.map(({ time, close }) => [time, close]), chartDates.map((date, i) => [date, 100 + i * 5]));
    }
    const { parseResearchSnapshotResponse, parseResearchChartResponse } = load('src/lib/research/snapshot-input.ts');
    const damaged = structuredClone(split);
    Object.assign(damaged.provenance, { currency: 'bad currency', exchangeTimezone: 'Bad/Invalid' });
    damaged.provenance.regularSession.confirmedAt = '2026-08-28T20:00:00.000Z';
    damaged.provenance.splits.dates.push('2026-02-31');
    const chart = parseResearchChartResponse({ success: true, data: { chart: damaged } });
    assert.deepEqual(chart.provenance, { ...split.provenance, currency: null, exchangeTimezone: null,
        regularSession: { ...split.provenance.regularSession, confirmedAt: null }, splits: { dates: [chartDates[1]], coverage: null } });
    const snapshot = { ...researchSnapshotFixture, data: { ...researchSnapshotFixture.data, chart: damaged } };
    assert.deepEqual(parseResearchSnapshotResponse(snapshot).chart, chart);
    const legacy = { interval: split.interval, points: split.points };
    assert.deepEqual(parseResearchChartResponse({ success: true, data: { chart: legacy } }), legacy);
    const { decisionPeriodReturns } = load('src/lib/research/outcome-analytics.ts');
    const compare = (stock, benchmark, reviewedAt = '2026-08-28T04:00:00Z') => decisionPeriodReturns(
        '2026-08-26T04:00:00Z', reviewedAt, stock, benchmark, { convention: 'prior-session', market: 'US' });
    assert.equal(compare(split, none).end.date, chartDates.at(-1));
    assert.equal(compare(split, unknown).end.issue, 'Session completion unconfirmed for 2026-08-27.');
    assert.equal(compare(split, legacy.points).end.issue, 'Session completion unconfirmed for 2026-08-27.');
    assert.equal(compare(split, none, '2026-08-28T03:59:59Z').end.date, chartDates[1]);
}

if (process.argv[1]?.endsWith('research-improvements-regression.mjs')) {
 const f=isolatedSnapshot();const {parseYahooFundamentalTimeseries}=f.load('src/lib/research/yahoo-fundamentals.ts');
 await checkChartProvenance(f.load);
 const parse=(payload,currency)=>parseYahooFundamentalTimeseries(payload,currency).history;
 const payload=(dates)=>({timeseries:{result:Object.entries({annualTotalRevenue:[121,100],annualNetIncome:[20,10],annualFreeCashFlow:[-5,2],annualDilutedAverageShares:[900,800]}).map(([key,values])=>({meta:{type:[key]},[key]:dates.map((asOfDate,i)=>({asOfDate,periodType:'12M',currencyCode:'MYR',reportedValue:{raw:values[i]}}))}))}});
 const missing=parse(payload(['2025-12-31','2023-12-31']),'MYR');assert.equal(missing[0].revenueGrowthPercent,null);assert.equal(missing[0].comparisonRevenue,100);assert.equal(missing[0].comparisonPeriod,'2023-12-31');assert.equal(missing[0].shareChangePercent,null);assert.equal(missing[0].shareBasis,'diluted average');
 assert.equal(parse(payload(['2025-12-31','2024-12-31']),'MYR')[0].revenueGrowthPercent,21);
 assert.equal(parse(payload(['2025-12-31','2025-06-30']),'MYR')[0].revenueGrowthPercent,null);
 const a=f.load('src/lib/research/current-assessment.ts').assessCurrentResearch;
 const s=structuredClone(researchSnapshotFixture.data);Object.assign(s,{fetchedAt:new Date().toISOString()});s.quote.instrumentType='EQUITY';s.quote.classification={source:'Yahoo Finance',instrumentType:'EQUITY',sector:'Industrials',industry:'Machinery',retrievedAt:s.fetchedAt};Object.assign(s.fundamentals,missing[0],{history:missing});assert.equal(a(s,Date.now()).coverage,2);assert.ok(!a(s,Date.now()).supporting.join(' ').includes('year over year'));
 const my=await f.snapshot().getResearchSnapshot('5347','MY',undefined,false);assert.equal(my.fundamentals.shares,900);for(const key of ['marketCap','priceEarnings','priceSales','freeCashFlowYieldPercent'])assert.equal(my.valuation[key],null);assert.ok(my.warnings.some(w=>w.includes('not substituted')));
 f.setOutstanding(1200);const compatible=await f.snapshot().getResearchSnapshot('5347','MY',undefined,false);assert.equal(compatible.valuation.marketCap,compatible.quote.price*1200);assert.equal(compatible.valuation.shareBasis,'Yahoo quote outstanding shares');
 const dated=isolatedSnapshot();dated.setOrdinaryShares({count:5_829_142_171,date:'2026-06-30',source:'Yahoo Finance'});const datedSnapshot=await dated.snapshot().getResearchSnapshot('5347','MY',undefined,false);assert.equal(datedSnapshot.valuation.shareCount,5_829_142_171);assert.equal(datedSnapshot.valuation.shareDate,'2026-06-30');assert.equal(datedSnapshot.valuation.shareSource,'Yahoo Finance');assert.equal(datedSnapshot.valuation.shareBasis,'Yahoo dated ordinary shares');assert.equal(datedSnapshot.valuation.marketCap,datedSnapshot.quote.price*5_829_142_171);assert.ok(datedSnapshot.warnings.some(w=>w.includes('corporate actions')));
 const split=isolatedSnapshot();split.setOrdinaryShares({count:5_829_142_171,date:'2026-06-30',source:'Yahoo Finance'});split.setSplitDates(['2026-08-15']);const splitSnapshot=await split.snapshot().getResearchSnapshot('5347','MY',undefined,false);assert.equal(splitSnapshot.valuation.shareCount,null);assert.equal(splitSnapshot.valuation.marketCap,null);assert.ok(splitSnapshot.warnings.some(w=>w.includes('chart split')));
 const annualGap=isolatedSnapshot();annualGap.setOrdinaryShares({count:5_829_142_171,date:'2026-06-30',source:'Yahoo Finance'});annualGap.setHistoryError('Annual series malformed');const gapSnapshot=await annualGap.snapshot().getResearchSnapshot('5347','MY',undefined,false);assert.equal(gapSnapshot.valuation.shareCount,5_829_142_171);assert.ok(gapSnapshot.warnings.includes('Annual series malformed'));
 const benchmark=f.load('src/lib/research/benchmark.ts').buildResearchBenchmark;
 const rows=Array.from({length:80},(_,i)=>({date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),close:100+i,adjustedClose:200+i})).filter(r=>![0,6].includes(new Date(r.date).getUTCDay()));
 const h=observations=>({history:{closes:[],adjustedCloses:[],volumes:[],observations}});
 const listing=rows.slice(20);const result=benchmark(h(listing),h(rows));assert.equal(result.windowStart,listing[0].date);assert.equal(result.windowEnd,listing.at(-1).date);assert.equal(result.returnBasis,'adjusted close');assert.equal(result.candidateReturnPercent,result.baselineReturnPercent);
 assert.equal(benchmark(h(rows.slice(-10)),h(rows)).status,'unavailable');assert.equal(benchmark(h(rows.filter((_,i)=>i%3===0)),h(rows)).status,'unavailable');
 const partial=rows.map((r,i)=>({...r,adjustedClose:i%2?null:r.adjustedClose}));assert.equal(benchmark(h(partial),h(rows)).returnBasis,'close');
 const missingSession=benchmark(h(listing.filter((_,i)=>i!==3)),h(rows));assert.equal(missingSession.commonSessions,listing.length-1);assert.equal(missingSession.candidateReturnPercent,missingSession.baselineReturnPercent);
 const boundaryRows=Array.from({length:20},(_,i)=>({date:new Date(Date.UTC(2026,0,1+Math.round(i*30/19))).toISOString().slice(0,10),close:100+i,adjustedClose:100+i}));
 assert.notEqual(benchmark(h(boundaryRows),h(boundaryRows)).status,'unavailable','20 sessions over exactly 30 days allowed');
 assert.equal(benchmark(h(boundaryRows.slice(1)),h(boundaryRows)).status,'unavailable','19 sessions withheld');
 const shortWindow=boundaryRows.map((r,i)=>({...r,date:new Date(Date.UTC(2026,0,1+Math.round(i*29/19))).toISOString().slice(0,10)}));assert.equal(benchmark(h(shortWindow),h(shortWindow)).status,'unavailable','29 day window withheld');
 const parseChart=f.load('src/lib/research/yahoo-research.ts').parseYahooResearchChart;
 const chart=parseChart({chart:{result:[{meta:{currency:'MYR',sharesOutstanding:1200},timestamp:[1767225600,1767312000,1767398400],indicators:{quote:[{open:[1,2,3],high:[1,2,3],low:[1,2,3],close:[1,null,3],volume:[1,2,3]}],adjclose:[{adjclose:[1,2,null]}]}}]}});assert.deepEqual(chart.history.observations.map(r=>[r.date,r.close,r.adjustedClose]),[['2026-01-01',1,1],['2026-01-02',null,2],['2026-01-03',3,null]]);assert.equal(chart.sharesOutstanding,1200);
 const route=f.load('src/app/api/research/benchmark/[symbol]/route.ts',true);
 const context=symbol=>({params:Promise.resolve({symbol})});
 const count=f.calls.length;assert.equal((await route.GET(new Request('http://localhost/api/research/benchmark/AAPL?market=MY'),context('AAPL'))).status,400);assert.equal(f.calls.length,count,'invalid market never calls providers');
 assert.equal((await route.GET(new Request('http://localhost/api/research/benchmark/AAPL?market=US'),context('invalid?'))).status,400);
 const benchmarkResponse=await route.GET(new Request('http://localhost/api/research/benchmark/AAPL?market=US'),context('AAPL'));assert.equal(benchmarkResponse.status,200);assert.equal((await benchmarkResponse.json()).data.status,'unavailable');
 const timings=[];for(const include of [true,false]){const fixture=isolatedSnapshot(process.cwd(),true);const start=performance.now();await fixture.snapshot().getResearchSnapshot('AAPL','US',undefined,include);timings.push({include,ms:Math.round(performance.now()-start),calls:fixture.calls});}assert.ok(!timings[1].calls.includes('benchmark'));console.log('Research improvements regression passed',JSON.stringify(timings));
}
