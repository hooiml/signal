import { fulfillEarningsCalendarRead } from './qa-earnings-calendar-fixture.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir,writeFile } from 'node:fs/promises';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { isolatedSnapshot } from './harness/research-improvements-regression.mjs';
import { openIndicator } from './v8-archive-fixture.mjs';
const base=process.env.SIGNAL_QA_URL||'http://127.0.0.1:3101';const baseline=process.argv.includes('--baseline');const root=baseline?new URL('../baseline/',new URL(`file://${process.cwd()}/`)).pathname:process.cwd();
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const out=`.tmp/research-improvements/${baseline?'before':'after'}`;await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
const report={revision:baseline?'19b8421':'working tree',mode:'Two cold local Chromium samples per route; synthetic providers and API interception; no throttle; API JSON bytes only; no database/provider verification',measurements:[],scenarios:[]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function setup(width=1280){
 const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await context.newPage();const errors=[],api=[],provider=[];let benchmarkFails=false,slowEssential=false;
 page.setDefaultTimeout(10000);
 await context.addInitScript(()=>localStorage.setItem('signal-v8-first-visit-v1',JSON.stringify({version:1,stage:'skipped',revision:0})));
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/status of (502|503)/.test(m.text()))errors.push(m.text());});
 await context.route('**/api/**',async route=>{if(await fulfillEarningsCalendarRead(route))return;const url=new URL(route.request().url());const entry={path:url.pathname+url.search,bytes:0};api.push(entry);assert.equal(route.request().method(),'GET','QA never writes');let json,status=200;
 if(url.pathname==='/api/signals/v2'){await sleep(100);const f=marketRequestFixture();json=await (await f.route.GET(f.request(url.search.slice(1)))).json();}
 else if(url.pathname==='/api/owner/session')json={success:true,data:{configured:false,unlocked:false}};
 else if(url.pathname==='/api/signals/replay'){
  await sleep(150);const summaries=Array.from({length:12},(_,i)=>({date:`2026-09-${String(i+1).padStart(2,'0')}`,score:50+i,tier:'neutral',origin:'observed',coverageNote:null,hasFullEvidence:true,updatedAt:'2026-09-30T00:00:00Z'}));
  const summary=summaries.find(row=>row.date===url.searchParams.get('date'));
  json={success:true,data:summary?{summary,confidenceLevel:'medium',agreementPercent:60,majoritySignal:'neutral',components:[{key:'vix',displayName:'VIX Index', unit: 'VIX points',rawValue:20+summaries.indexOf(summary),score:55,weight:.2,signal:'neutral',lastUpdated:summary.date}],scoreDrivers:[],indexTrend:[],signalQuality:{},interpretationContext:{},metadata:{}}:{market:url.searchParams.get('market'),mode:url.searchParams.get('mode'),enableSocial:url.searchParams.get('enableSocial')==='true',summaries}};
 } else if(url.pathname==='/api/research/watchlist')json={success:true,data:[],archivedSymbols:[]};
 else if(url.pathname.startsWith('/api/research/symbol/')){
  if(slowEssential)await sleep(250);
  const f=isolatedSnapshot(root,true),symbol=url.pathname.split('/').at(-1),market=url.searchParams.get('market');const data=await f.snapshot().getResearchSnapshot(symbol,market,undefined,url.searchParams.get('benchmark')!=='defer');provider.push(...f.calls);
  data.fetchedAt=new Date().toISOString();data.quote.instrumentType='EQUITY';data.quote.classification={source:'Yahoo Finance',instrumentType:'EQUITY',sector:'Industrials',industry:'Machinery',retrievedAt:data.fetchedAt};data.fundamentals.reportingPeriod='2025-12-31';data.fundamentals.freeCashFlow=-5;data.fundamentals.history=[{...data.fundamentals,currency:market==='MY'?'MYR':'USD',reportingPeriod:'2025-12-31',comparisonPeriod:'2024-12-31',comparisonRevenue:100,comparableAnnual:true}];data.warnings=[];json={success:true,data};
 } else if(url.pathname.startsWith('/api/research/benchmark/')){await sleep(120);if(benchmarkFails){status=502;json={success:false,error:'Fixture benchmark failure'};}else json={success:true,data:{baselineSymbol:'VOO',baselineName:'Vanguard S&P 500 ETF',period:'1Y',windowStart:'2026-01-02',windowEnd:'2026-09-30',commonSessions:180,candidateReturnPercent:5,baselineReturnPercent:3,relativeReturnPercent:2,returnBasis:'adjusted close',status:'outperformed'}};}
 else {status=503;json={success:false,error:'Fixture unavailable'};}
 entry.bytes=Buffer.byteLength(JSON.stringify(json));try{await route.fulfill({status,json});}catch(e){if(!/Target.*closed|interrupted|disposed/i.test(String(e)))throw e;}
 });return{context,page,api,provider,errors,setSlowEssential:v=>{slowEssential=v;},setBenchmarkFails:v=>{benchmarkFails=v;}};
}
try{
 for(const route of ['market','research'])for(let run=1;run<=2;run++){
  const fx=await setup();const started=performance.now();await fx.page.goto(`${base}/${route==='market'?'main-v8':'research-v8?ticker=AAPL&market=US'}`,{waitUntil:'domcontentloaded'});
  await fx.page.getByRole('region',{name:route==='market'?(baseline?'Current market assessment':'Market assessment'):'Current research assessment',exact:true}).waitFor();if(route==='research')await fx.page.getByRole('heading',{name:'Reported financial pressures',exact:true}).waitFor();
  const timeToAssessmentMs=Math.round(performance.now()-started);await sleep(1400);
  report.measurements.push({route,run,timeToAssessmentMs,apiRequests:fx.api.length,apiJsonBytes:fx.api.reduce((n,r)=>n+r.bytes,0),paths:fx.api.map(r=>r.path),providerCalls:fx.provider});await fx.context.close();
 }
 if(!baseline)for(const width of [1280,768,375]){
  const fx=await setup(width),{page}=fx;
  const assessment=page.getByRole('region',{name:'Current research assessment',exact:true});
  const disclosure=assessment.locator('details').filter({hasText:'Annual free cash flow:'});
  const claim=disclosure.locator('summary');
  await page.goto(`${base}/research-v8?ticker=AAPL&market=US`);
  await claim.click();
  await disclosure.getByText(/Annual free cash flow: USD -5 .*2025/).waitFor();
  assert.equal(fx.api.filter(r=>r.path.includes('/benchmark/')).length,0);
  assert.match(await disclosure.innerText(),/No verified source-document link/);
  assert.match(await assessment.innerText(),/Current amount: Negative/);
  await claim.click();
  assert.equal(await disclosure.evaluate(el=>el.open),false);
  await claim.click();
  const geometry=await disclosure.evaluate(el=>{const summary=el.querySelector('summary').getBoundingClientRect(),box=el.getBoundingClientRect(),body=el.querySelector('p').getBoundingClientRect();return{summary:{left:summary.left,right:summary.right,bottom:summary.bottom,height:summary.height},box:{left:box.left,right:box.right},body:{top:body.top,left:body.left,right:body.right}};});assert.ok(geometry.summary.left>=geometry.box.left-1&&geometry.summary.right<=geometry.box.right+1&&geometry.body.top>=geometry.summary.bottom&&geometry.body.right<=geometry.box.right+1);await page.getByRole('region',{name:'Current research assessment',exact:true}).screenshot({path:`${out}/claim-${width}.png`});
  await page.getByRole('tab',{name:'Valuation',exact:true}).click();fx.setBenchmarkFails(true);const summary=page.getByText('Compare past returns with the benchmark',{exact:true});await summary.click();await page.getByText(/Benchmark request failed/).waitFor();await summary.click();fx.setBenchmarkFails(false);await summary.click();await page.getByText(/180 common sessions/).waitFor();fx.setSlowEssential(true);await page.getByRole('button',{name:'Refresh provider data',exact:true}).click();await sleep(650);await page.getByText(/180 common sessions/).waitFor();fx.setSlowEssential(false);
  for(const pressed of ['false','true']){
   await page.getByRole('button',{name:'Workspace',exact:true}).click();
   const toggle=page.getByRole('button',{name:'Detailed view',exact:true});
   assert.equal(await toggle.getAttribute('aria-pressed'),pressed);
   await toggle.click();
  }
  await page.goBack();await page.goForward();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(fx.errors,[]);
  await page.goto(`${base}/research-v8?ticker=5347&market=MY`);
  await claim.click();
  await disclosure.getByText(/Annual free cash flow: MYR -5 .*2025/).waitFor();
  assert.equal(await disclosure.getByRole('link',{name:'Yahoo Finance financials page · provider, not issuer filing ↗'}).getAttribute('href'),'https://finance.yahoo.com/quote/5347.KL/financials/');
  await page.goto(`${base}/main-v8`);
  await page.getByRole('region',{name:'Market assessment',exact:true}).waitFor();
  const replay=()=>fx.api.filter(r=>r.path.startsWith('/api/signals/replay'));
  assert.equal(replay().length,0,'archive waits until viewed');
  const indicators=page.getByRole('region',{name:'Explore indicators',exact:true});
  await indicators.scrollIntoViewIfNeeded();
  const inspector=await openIndicator(page,'vix');
  const history=inspector.getByRole('region',{name:'Indicator history',exact:true});
  await history.getByText(/Showing 12 archived readings/).waitFor();
  assert.equal(await history.getByRole('img',{name:/Archived raw readings/}).locator('circle').count(),12);
  assert.equal(replay().length,13,'one index and twelve snapshots');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Detailed( view)?$/ }).click();await page.getByRole('button',{name:'Contrarian',exact:true}).click();await page.getByRole('button',{name:'Momentum',exact:true}).click();await page.getByRole('button', { name: /^Detailed( view)?$/ }).click();await sleep(700);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:`${out}/market-${width}.png`,fullPage:false});assert.deepEqual(fx.errors,[]);report.scenarios.push({width,geometry,claims:'open/close/reopen, exact amount/currency/period/basis, absent SEC link',benchmark:'deferred, failure, retry, actual window, refresh settlement race',archive:'deferred, visible charts, interrupted mode changes',navigation:'Basic/Advanced, Back/Forward',overflow:false,consoleErrors:fx.errors});await fx.context.close();
 }
}finally{await browser.close();await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));}
console.log(JSON.stringify(report,null,2));
