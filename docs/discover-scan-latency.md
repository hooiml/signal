# PR-38b Discover scan latency

**Decision — keep the current delivery contract.** Three local cold scans with real Yahoo and Nasdaq responses spent 0.36, 0.48 and 2.65 seconds in ownership and earnings after Trending order was known. That is enough to justify a separate prototype for earlier ranked delivery on cache misses. It does not establish a production speedup or justify shipping a second response path yet. The median first visible rank was 1.63 seconds on a miss and 0.27 seconds on a hit.

Before adopting the split, compare a prototype against this baseline across representative cold and warm traffic with configured SEC and history storage. Measure the actual earlier visible row, final completion, cache-hit frequency and identical final ranks. A prototype would need one scan identity, an explicit pending enrichment state distinct from unavailable evidence, and a single completed snapshot eligible for history. A cached read or an older in-flight response must never advance that identity.

## Measurements on December 5, 2026

All times are milliseconds. Each pair used a restarted local production server with an empty Next data cache and two independent browser contexts. Each service trace matched the `generatedAt` in its cold, warm and explicit-check responses. Each pair produced one trace and one set of provider requests. Warm reads performed no new scan.

| Cold scan | Price batches | Shortlist, SEC and ranking | Trending ordered, elapsed | Ownership batch | Earnings batches | Service complete, elapsed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Provider 1 | 665.4 | 4.5 | 669.9 | 2435.5 | 211.1 | 3317.4 |
| Provider 2 | 699.0 | 3.3 | 702.3 | 239.5 | 122.3 | 1064.8 |
| Provider 3 | 675.6 | 2.8 | 678.4 | 233.0 | 247.9 | 1160.1 |
| Fixture 1 | 596.2 | 2129.4 | 2725.6 | 517.3 | 569.6 | 3813.3 |
| Fixture 2 | 629.3 | 2106.9 | 2736.2 | 518.6 | 573.0 | 3828.6 |
| Fixture 3 | 599.8 | 2114.5 | 2714.3 | 518.0 | 558.8 | 3792.0 |

| Pair | Scan identity (UTC, time on Dec 5) | Cold API request | Cold navigation to full API body | Cold navigation to visible rank | Cached API request | Cached navigation to visible rank |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Provider 1 | 05:24:38.199 | 3356 | 3790 | 3819 | 13 | 290 |
| Provider 2 | 05:26:05.452 | 1097 | 1473 | 1502 | 12 | 270 |
| Provider 3 | 05:26:59.829 | 1192 | 1603 | 1629 | 9 | 263 |
| Fixture 1 | 05:24:28.410 | 3841 | 4256 | 4277 | 10 | 288 |
| Fixture 2 | 05:25:56.017 | 3864 | 4301 | 4319 | 10 | 252 |
| Fixture 3 | 05:26:52.865 | 3826 | 4277 | 4306 | 11 | 278 |

**Provider coverage.** Each cold provider scan made 40 Yahoo chart, 20 Nasdaq ownership and 21 Nasdaq calendar requests, all HTTP 200. Each returned usable prices for 40 symbols, ownership for all 20 candidates requested and one earnings match. The SEC operator setting was absent, so the 25 shortlisted candidates took the existing unconfirmed path with zero SEC network calls. Only 15 of 40 symbols met the recorded ranking-coverage rule. The 2.8–4.5 ms column measures that fallback and rank construction. Fully confirmed live ranking latency remains unknown.

**Fixture coverage.** Fixed HTTP delays were 60 ms per Yahoo chart, 100 ms per SEC mapping, 120 ms per company-facts document, 500 ms per ownership request and 180 ms per calendar date. Each fixture executed 40 chart reads, 25 mapping and 25 facts reads, 20 ownership reads and 21 calendar reads, with all 40 symbols meeting ranking coverage. Batch wall times include local scheduling and parsing. Both modes returned 10 leaders, 10 contenders and 8 Early trends rows under ranking version 3.

**Uncertainty.** The variable ownership batch accounts for most of the slowest real scan. The enrichment sums are the observed serial waits, an upper bound on the wait removable by deferring only those calls. A split would still pay for transfer, validation, rendering and orchestration. Three closely spaced samples from one machine do not characterize upstream cache warmth, production percentiles or the mix of cache hits and misses. Empty history removes database latency and underrepresents responses with rank history. Headless Chromium sampled visibility once per animation frame at 1440 × 1000 on localhost, with service workers blocked, unrelated API requests isolated and owner state stubbed as a guest. The setup used Windows build 19045, Node 24.22.1, Next 16.2.12 and Playwright 1.60.0.

## What was measured

The target was V9 Discover → Trending on the PR-38 implementation at `80f82eaaf4b3f1691ef192c73e80eba8d3b81003`. A **first useful result** means the first ranked Leader's Read button intersects the browser viewport. An empty list has no first-result time. **Scan completion** is the service finishing its response after history handling. The browser also records when it receives the complete API body. Browser times start at document navigation. Service times start when the cache invokes `getTrendDiscovery`. These clocks have different origins.

The route awaits one completed result from its one-hour cache. On a miss, the service fetches the 40 Yahoo charts in batches of six, chooses the shortlists, reads SEC fundamentals in batches of three and ranks Trending by the existing combined scores and eligibility rules. It assigns `generatedAt` at that point. After reading history, it awaits the ownership batch, then earnings, constructs the ranked rows and Early trends list, computes history and comparison fields, and awaits the snapshot save. Only then can the route send its JSON and the client validate and render a new scan. The internal Trending order is a measurement boundary. It has no independently deliverable payload in this version.

The browser's explicit check can keep an already displayed row visible throughout the request. A clean document must fetch the completed response even when the server has it cached. Elapsed service time, resource timing and scan identity are recorded independently. [Service](../src/lib/research/discovery.ts) · [Route cache](../src/app/api/research/discovery/route.ts) · [Browser refresh](../src/components/v8/ResearchDiscoverV8.tsx)

## Reproduce

Run the commands from the repository root with Node, npm, Git, tar and Playwright Chromium available. Use an empty `work/pr38b` directory in a dedicated checkout. The preparation script inserts local monotonic clock reads in a disposable copy and replaces its history read/save with empty-history and no-write functions. It leaves the ranker, provider adapters, client, scan identity and Next cache implementation in place. Only the copied build should run with the measurement preload.

```powershell
$root = (Get-Location).Path
New-Item -ItemType Directory -Path work/pr38b
git archive 80f82eaaf4b3f1691ef192c73e80eba8d3b81003 -o work/pr38b-source.tar
tar -xf work/pr38b-source.tar -C work/pr38b
node scripts/prepare-discovery-latency.mjs
Copy-Item scripts/discovery-latency-browser.mjs work/pr38b/scripts/
Set-Location work/pr38b
npm ci
$env:DATABASE_URL = 'postgresql://fixture:fixture@127.0.0.1:1/fixture'
$env:NEXT_TELEMETRY_DISABLED = '1'
npm run build
```

Start the server from the copied build. Use port 3148 for the fixture. For a provider sample, set the mode to `provider`, use port 3149, and use the environment's actual SEC operator setting if configured. Remove the fixture contact from the environment before starting provider mode. The preload's provider mode passes real adapter requests through. Fixture mode supplies delayed synthetic HTTP responses below the Next fetch cache. Each `SIGNAL_DISCOVERY_FETCH` line records a base fetch through headers. Each `SIGNAL_DISCOVERY_SCAN` line records cumulative service milliseconds including adapter parsing, plus candidate and enrichment counts.

```powershell
$env:SIGNAL_DISCOVERY_SAMPLE = 'fixture'
$env:SEC_USER_AGENT = 'Signal latency fixture fixture@example.invalid'
node --require "$root/scripts/discovery-latency-providers.cjs" node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3148
```

In a second shell, run the following from `work/pr38b` before any other discovery request. Set the URL to the selected port. Set the ranked expectation for the deterministic fixture. Leave it unset for provider observations so an empty list remains measurable. The script prints the cold and warm document timings and the retained row and timestamp during an explicit check. The explicit request is deliberately held to observe the pending state, so its duration is excluded from latency comparisons.

```powershell
$env:SIGNAL_QA_URL = 'http://127.0.0.1:3148'
$env:SIGNAL_QA_EXPECT_RANKED = '1'
node scripts/discovery-latency-browser.mjs
```

For each independent cold pair, start a new server process with an empty local Next data cache. A separate copy of the build without `.next/cache` works. Alternatively, stop the disposable server and move its `.next/cache/fetch-cache` to a unique task-local directory before restarting. Opening a new browser context alone leaves the service cache warm. Verify one service trace per cold/warm/check sequence, the same returned `generatedAt` across all three reads, and the absence of additional provider calls on the warm reads.
