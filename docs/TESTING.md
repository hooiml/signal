# Testing And Verification

Run the smallest verification set that proves the change, then expand when shared behavior or API contracts changed.

GitHub Actions runs typecheck and lint through `npm run check:pr` and adds a
production build for ready PRs, pushes to `main`, and manual runs. Run the
applicable harness, browser suites, and screenshot comparisons locally. See
[Workflows](WORKFLOWS.md#before-opening-a-pull-request) for the GitHub job.

## Standard Verification

For [Learn games](learn-games.md), run `npm run check:pr`, `npm run harness`,
the production build and a post-build typecheck. On the same local production
server, set `SIGNAL_QA_URL` to the server origin and run `node scripts/learn-games-qa.mjs`,
the embedded Learn and Glossary checks, `npm run qa:learn`, `npm run qa:learn-v0.2`,
`npm run qa:learn-v0.3`, `npm run qa:learn-v0.4` and `npm run qa:learn-metric-links`.
Pass `-- --base-url <origin>` to the npm browser suites on a non-default port.
Use `SIGNAL_QA_OUTPUT_DIR` to redirect game screenshots from `work/learn-games-qa/`.

### V10 workspace

With `SIGNAL_QA_URL` set to the loopback production origin, run `node scripts/v10-refinements-qa.mjs` for phone and desktop keyboard focus, score refresh and retry, daily brief dates, guest note states, Watchlist search, Learn and Settings. Run `node scripts/v10-portfolio-states-qa.mjs` for Watchlist matching, quote failure and recovery, guest review context and gains at the 600 px breakpoint.

Verify that `/` redirects to `/v10` with the full query intact and that `/v9` still opens the Phase 1–11 fallback directly.
With `SIGNAL_QA_URL` pointing at a loopback production build, run
`node scripts/v9-pr4-discover-qa.mjs --v10` for the V10 matrix and the same command without flags for V9.
The V10 run covers both themes at 320, 375, 768, 900 and 1280 px. Check the captures in
`.tmp/v9-pr4/v10-*.png` for legible ranks, prices, risk, latest changes and touch controls.
Switching groups should keep filters and comparison selections, preserve original ranks and avoid a scan request.
Recovery has no ranking. Only changes for current group members appear in the highlights.
Complete changes and exits remain in the history dialog. Tracking from Preview lasts until workspace reload.
Check that Research returns to the selected row and that global search opens a separate visit.

For the V10 workspace layout, also run `node scripts/v1050-qa.mjs`, `node scripts/v1062-qa.mjs`,
`node scripts/v102-pulse-qa.mjs` and `node scripts/v1090-journey-qa.mjs` against the same build.
Check **View rankings** and the separate count explanation. Expand the extra ideas on a phone,
open one and return. Check the input count and score weight under the gauge. In Stock Research,
compare the first lines of wrapped labels and values at 375, 390 and 1280 px. Follow each available
summary shortcut and return. Open **Add note**, type and erase a draft, then verify the editor stays
open. Check that a saved stock keeps its personal tools available and the earnings link still works.

### V10.109 through V10.117

Run `npm run harness`, `npm run build` and then `npm run check:pr`. Set
`SIGNAL_QA_URL` to the bare loopback origin of that production build. Run the
workspace checks above, then exercise the nine new views with fixture data.

```powershell
foreach ($version in 109..117) {
    node "scripts/v10$version-qa.mjs"
    if ($LASTEXITCODE) { throw "V10.$version browser checks failed" }
}
```

- In [Discover](V10_109.md), open a plotted listing and return to the same filtered list. Check missing coordinates and keyboard selection.
- For [quarterly profit](V10_110.md), check signed values and incomplete periods. Inspect the [Bursa bank comparison](V10_113.md) across shared dates and the [ringgit comparison](V10_117.md) with mismatched observations.
- Check [earnings windows](V10_111.md) and [Watchlist plan distances](V10_112.md) with incomplete coverage and mismatched currencies. Verify guests cannot see owner plans.
- Exercise [candidate fit](V10_114.md), [reverse stress](V10_115.md) and [historical replay](V10_116.md) with synthetic holdings. Inspect the history requests and verify that no quantities, weights or private notes leave the browser. Check unavailable data as well as successful results.

### V10.101 through V10.108

Run `npm run harness`, `npm run build` and `npm run check:pr`. Point
`SIGNAL_QA_URL` at the bare loopback origin of that build. Run the V10
workspace checks above, the previous quarterly journey and these guest cases.

```powershell
foreach ($version in 101..108) {
    node "scripts/v10$version-qa.mjs"
    if ($LASTEXITCODE) { throw "V10.$version browser checks failed" }
}
```

- At 375, 768 and 1280 px in both themes, check [Bursa clock differences](V10_101.md), [matching chart dates](V10_102.md) and the return to filtered ranks. Verify switching years and dates uses loaded data.
- Check [refresh](V10_103.md) after expiry, failure and an unchanged result. Open [financial gaps](V10_104.md) without opening Preview. Compare [session counts](V10_105.md) with older history that has no session dates.
- Open both [quarterly figures](V10_106.md), close their dialogs and verify focus. Check [drawdown recovery](V10_107.md) and [common quarters](V10_108.md) including missing and nonconsecutive periods.

### V10.88 through V10.100

Run `npm run harness`, `npm run build`, then `npm run check:pr`. Set
`SIGNAL_QA_URL` to the bare loopback origin of that production build.
Use the existing guest fixtures for the following checks.

```powershell
node scripts/v1090-journey-qa.mjs
if ($LASTEXITCODE) { throw "Filtered scan to quarterly question failed" }
foreach ($version in 88..100) {
    node "scripts/v10$version-qa.mjs"
    if ($LASTEXITCODE) { throw "V10.$version browser checks failed" }
}
```

- Compare the [same quarter](V10_88.md), open the [source amounts](V10_89.md) without a request, save a [next-quarter question](V10_90.md) and return to the same filtered rank. Check the no-overlap path and annual fallback.
- Check the [exit explanation](V10_91.md), [limiting rules](V10_92.md), [two-rule preview](V10_93.md), [scan history](V10_94.md) and [sector contributors](V10_95.md). Verify missing evidence, original ranks and cancellation.
- Check [late results](V10_96.md), [cash versus earnings](V10_97.md) and [valuation assumptions](V10_98.md). Preserve frozen reviews, comparable spans and the selected horizon.
- [Restore the Bursa pair](V10_99.md) and switch [matched financial years](V10_100.md). Confirm exact listings and no automatic refresh. The fixtures do not measure live coverage.

### V10.75 through V10.87

Run `npm run harness`, `npm run build`, then `npm run check:pr`. Set
`SIGNAL_QA_URL` to the bare loopback origin of the built app and run
the guest journeys with the repository's fixture data.

```powershell
foreach ($version in 75..87) {
    node "scripts/v10$version-qa.mjs"
    if ($LASTEXITCODE) { throw "V10.$version browser checks failed" }
}
```

- [Additional ideas](V10_75.md), [peers outside filters](V10_76.md) and [quarter versus year](V10_77.md). Open a second question on the same stock. Return to the filtered scan, compare a peer and verify the filing links.
- [Rule preview](V10_78.md), [sector breadth](V10_79.md), [new matches](V10_80.md) and [Bursa pairs](V10_81.md). Confirm preview and cancel leave ranks and saved filters intact. Check incomplete readings, sector samples and issuer mismatches.
- [Quarterly trends](V10_82.md), [cash and earnings](V10_83.md), [filing timeline](V10_84.md) and [valuation scenarios](V10_85.md). Check missing quarters, fiscal spans, calendar estimates and unsupported valuations.
- [Quarterly questions](V10_86.md) and [inbox reviews](V10_87.md). Try a new observation, a revision, reload, undo, clear and blocked storage. Verify no saved text enters a request or URL.

### V10.62 through V10.74

Use `npm run harness` for the offline cases. Run `npm run build` and
then `npm run check:pr`. Set `SIGNAL_QA_URL` to the bare loopback origin
of the production build and run the following fixture journeys.

```powershell
foreach ($version in 62..74) {
    node "scripts/v10$version-qa.mjs"
    if ($LASTEXITCODE) { throw "V10.$version browser checks failed" }
}
```

- [Idea gaps](V10_62.md), [reported quarters](V10_63.md) and [closing balances](V10_64.md). Try a new guest, a partial filing and an unavailable period. Check the source dates and accessions.
- [Rank moves](V10_65.md), [rule crossings](V10_66.md), [peer alternatives](V10_67.md), [pullback follow-up](V10_68.md) and [Bursa comparisons](V10_69.md). Check partial history, mismatched identities and narrow layouts.
- [Per-share growth](V10_70.md), [historical growth](V10_71.md), [filing changes](V10_72.md), [idea tests](V10_73.md) and [research inbox](V10_74.md). Verify exact share bases, signed changes and missing years. Follow an idea into a saved question, reload, refresh only selected listings, check that question text never enters requests and clear the saved data.

### V10.49 through V10.61

Run `npm run harness` for offline regression checks. Run `npm run build` then
`npm run check:pr` so the typecheck sees the completed route types. Set
`SIGNAL_QA_URL` to the bare loopback origin of the production server.
Use fixture data for the following browser checks.

```powershell
foreach ($version in 49..61) {
    node "scripts/v10$version-qa.mjs"
    if ($LASTEXITCODE) { throw "V10.$version browser checks failed" }
}
```

| Workflow | Data, limits and focused checks |
| --- | --- |
| Discover to Research | [Listing checks](V10_49.md), [Ideas](V10_50.md), [Evidence](V10_51.md) |
| Discover | [Rank history](V10_52.md), [Near matches](V10_53.md), [Pullbacks](V10_54.md), [Sector breadth](V10_55.md), [Malaysia](V10_56.md) |
| Stock Research | [Earnings](V10_57.md), [Warnings](V10_58.md), [Implied growth](V10_59.md), [Compare](V10_60.md), [Saved questions](V10_61.md) |

Check that an idea opens the matching US listing, its question and the
underlying evidence. Verify scan date, source gaps, a failed identity check,
retry, return to the filtered row and absence of background rescans. Check
both themes and keyboard access on desktop and phone. Use a synthetic guest
question to check that saving is explicit, survives reload, stays isolated
by listing and never appears in requests. Clear it before exiting the test.

### V10.36 through V10.48

Use synthetic holdings, filings and decisions. Run `npm run harness` for the
offline checks. Run `npm run build` and then `npm run check:pr` so the typecheck
uses the finished route types. Set `SIGNAL_QA_URL` to the bare loopback origin
of the production build. Run the affected script, or run all 13 in PowerShell.

```powershell
foreach ($version in 36..48) {
    node "scripts/v10$version-qa.mjs"
    if ($LASTEXITCODE) { throw "V10.$version browser checks failed" }
}
```

| Area | Feature and fixture guide |
| --- | --- |
| Market | [Source reliability](V10_36.md), [Malaysia trends](V10_37.md), [Regime comparisons](V10_38.md) |
| Portfolio | [Performance](V10_39.md), [Stress tests](V10_40.md), [Dividend income](V10_41.md), [Fund holdings](V10_42.md) |
| Research | [Insider activity](V10_43.md), [Financial quality](V10_44.md), [Peer comparison](V10_45.md) |
| Workspace | [Decision journal](V10_46.md), [Daily Brief](V10_47.md), [Loading and controls](V10_48.md) |

Confirm imports and scenarios leave saved holdings unchanged. Check that
private file contents never appear in requests. Inspect public data access
separately from fixtures, including the dates of underlying observations.
Verify missing or stale series remain distinguishable from zero. Run the
earlier browser checks below for the views touched by the change.

### V10.23 through V10.35

Run `npm run harness` for the offline regressions. Build once and run
`npm run check:pr` after the build has finished regenerating route types.
Set `SIGNAL_QA_URL` to the bare origin of your loopback production server.
Run the affected version's browser script or use the full set together.

```powershell
foreach ($version in 23..35) {
    node "scripts/v10$version-qa.mjs"
    if ($LASTEXITCODE) { throw "V10.$version browser checks failed" }
}
```

| Area | Feature and fixture guide |
| --- | --- |
| Portfolio | [Currency](V10_23.md), [Risk](V10_24.md), [ETF overlap](V10_25.md), [Allocation](V10_32.md) |
| Research | [Financial health](V10_26.md), [Earnings history](V10_27.md), [Filing highlights](V10_31.md) |
| Discover | [Decision files](V10_28.md), [Screening](V10_30.md) |
| Market | [Malaysia](V10_29.md), [Validation coverage](V10_33.md), [Refresh](V10_35.md) |
| Workspace | [Layout and chart preferences](V10_34.md) |

Use synthetic inputs for import and privacy tests. Check that loading an
earnings or decision file sends no file contents to the server. Inspect
public FX and inflation responses separately when checking provider access.
Retrospective calibration does not start prospective collection.

### V10 follow-up checks

Use the loopback production build and `SIGNAL_QA_URL` from the V10 checks above.
The focused scripts intercept provider and account data with local fixtures.

- `node scripts/v9-pr4-discover-qa.mjs --v10 --screens-only` checks keyboard
  removal of both range bounds on desktop and individual bounds on phones,
  applying a starter screen and saving a first comparable visit.
  Check the filter captures under `.tmp/v9-pr4/` and confirm no new scan.
- `node scripts/v1016-chart-qa.mjs` checks keyboard selection, cancellation,
  duplicate dates, a delayed five-year response, full screen, PNG downloads,
  cross-stock view settings and synchronized peer and volume inspection.
- `node scripts/v10-financial-evidence-qa.mjs` exercises comparable US and MY
  annual figures, negative values, revenue and margin tables and the Bursa
  handoff. It also checks Explore Malaysia, including an explicit MY search,
  local filtering, absence of US scans and navigation to the selected listing.
  Inspect `.tmp/v10-financial-evidence/` at desktop, tablet and phone sizes.
- Run `node scripts/v9-workspace-qa.mjs --daily-brief-only` and
  `node scripts/v9-workspace-qa.mjs --workflows-only` for expanded highlights
  and the V10 stocks sidebar. The brief fixture verifies thesis, calendar and
  opening gap links and follows the gap to Research. Check keyboard focus.
- Run `node scripts/v9-pr1-quotes-qa.mjs`, `node scripts/research-earnings-qa.mjs`
  and `node scripts/v9-pr2-overview-qa.mjs` for factor exposure, account stress
  and earnings. The journey script checks all three dated rank windows and
  compares the confirmed download with the review preview. Pulse checks
  score bands, simulation, invalid inputs, reset and both navigation layouts.

The harness includes the offline follow-up regressions. Use the cold Market
procedure below for end-to-end diagnostics. Each normal hit or miss should
record one score read. Recovery should record exactly two reads, with a
nonnegative gap before the single bypass.

For overlapping Market internals requests, run
`node --test scripts/v10-internals-refresh.test.mjs`. This fixture counts
chart reads by market and exercises expiry, partial data and recovery.
The browser Pulse fixture intercepts those requests and cannot measure them.

The [validation replay](../scripts/harness/forward-validation-regression.ts)
and [earnings history](../scripts/harness/v1018-earnings-history-regression.mjs)
regressions use synthetic data only. They exercise corrections, interruptions,
dated estimates and post-release prices. They do not enable collection or
establish live historical results. The [prospective evaluation policy](FORWARD_VALIDATION_V220.md)
remains subject to separate approval.

To inspect the synthetic validation summary and earnings comparisons directly, run

```powershell
node node_modules/typescript/bin/tsc --rewriteRelativeImportExtensions --target ES2022 --module CommonJS --moduleResolution node --esModuleInterop --skipLibCheck --strict --types "node,next" --rootDir . --outDir .tmp/v1020-fixtures --noEmitOnError scripts/harness/forward-validation-regression.ts
node .tmp/v1020-fixtures/scripts/harness/forward-validation-regression.js --summary
node scripts/harness/v1018-earnings-history-regression.mjs
```

### V10.2 loading and research checks

Run the V10.2 scripts against a loopback production build with `SIGNAL_QA_URL`
set to its origin. The scripts use fixture reads and separate Chromium contexts
at 1280, 768 and 375 pixels in light and dark mode.

- `node scripts/v102-pulse-qa.mjs` checks a full year of recorded history, a
  reconciled waterfall, expected releases, pointer tooltips, touch scrubbing and
  focus during a delayed replay comparison. It also switches Compact Market cards
  on and off with the keyboard, checks saved and reset spacing, and compares live
  indicator text and dimensions. It checks the score, benchmark and
  market internals requests with stored defaults and explicit URL overrides.
  Inspect the dated running totals, neutral fallback and rounding under Largest
  move. A reconstructed endpoint must show Incomplete without a waterfall.
- `node scripts/v102-journey-qa.mjs` checks a saved market, an explicit
  listing override, a guest's Research summary, retry,
  statements link, valuation sensitivity and a dated price change. It checks
  Discover's retry, rank evidence, scan and price dates, missing financial inputs,
  direct links to Research statements, shortlist, comparison, return position and
  a newly ranked listing. Inspect both mobile and desktop captures.
- For `node scripts/v102-loading-qa.mjs`, start a second build process using
  the PR-52 saved Market fixture below with `SIGNAL_QA_SLOW_ARCHIVE=1` in
  that server process. Point `SIGNAL_QA_URL` at this server. It delays the
  saved score by 1,250 ms. The browser separately holds the current score
  while checking the pending and saved screens, then releases it, fails a
  refresh and retries. Navigation, gauge, score history, calendar and indicator
  grid positions and widths must agree within 2 px through the benchmark and
  late turning-point response. Check the inner plot position and height too.
  Verify one date label for one saved point, distinct chart endpoints once
  current data arrives and one score request per normal load, refresh and retry.
  An older complete reading allows one additional `refresh=true` request.
  Check the workspace and score performance entries including recovery and failure.
  Inspect the reports and screenshots under `.tmp/v102-*`. Use `QA_MODE=baseline`
  only when capturing the original generic screen for comparison.

Use the regular production build without the delayed archive for benchmark runs.

### V10.1 comparison checks

Use `/v10` and the regular fixture build. Compare 1280, 768 and 375 px in both themes.
In Trending and Early trends, verify the default pair belongs to the active group, a
single ranked match cannot compare two unrelated leaders, and explicit cross-group
picks survive a tab change. Check 3M / 6M and the SEC coverage cue separately from risk.
Open both sides of a US/MY pair after Swap. Return through both Research actions and
verify both market-qualified symbols and order, including equal tickers on different markets.
Check saved status, the chart ranges and CSV on a phone.

In Picker, expand Rules, change a preset and verify the shortlist and paper-basket action.
Navigate Calendar weeks and the full month. Verify Trending, Tracked and saved scopes,
the export window and count. Track from Preview and run a tracked check from Alerts.
Check market, severity and listing filters, waiting rules, empty states and coverage.
Create a named list and favourite a saved stock. Reload, rename and delete the list.
Clearing guest data must remove guest list preferences and leave owner preferences intact.
In Portfolio, verify the correct account, quantity and cost before and after editing a
device holding. Cancel a quote match and confirm no silent watchlist write.

Check Market section highlighting after scrolling. From Research save opposite US and
Malaysia source defaults, verify the active listing stays unchanged, then enter Market
and switch regions. Check explicit links separately. In the brief check quote dates,
Source health and the downloaded Markdown against the selected market. Check dark,
light and automatic theme choices, More, keyboard focus and the fixed mobile footer.
In Learn, complete a lesson, check four-track progress, resume the next unfinished
lesson and check the new glossary destinations from search and Learn.

### Existing workspace workflows

For V9 first-use workflows, run `node scripts/harness/v9-workflows-regression.mjs`.
Set `SIGNAL_QA_URL` to the isolated production preview, then run
`node scripts/v9-workspace-qa.mjs --workflows-only` and `node scripts/v9-learn-glossary-qa.mjs`.
Check Quick Stocks, empty Alerts with and without portfolio holdings, market-qualified
Compare, mobile More and Back, and the beginner task links at 1280, 768 and 375 pixels
in both themes. Inspect `.tmp/v9-workspace/` and `.tmp/v9-learn-glossary/`.
The portfolio check downloads the existing template and previews it without saving.
The V10 first-use check opens Search and Discover from an empty Watchlist, verifies
filters and comparison after listings are saved, and previews the template's holding
and cash rows from Portfolio at 1280 and 375 pixels.
Check Settings with both empty and populated data using `node scripts/v9-pr55-qa.mjs`
for cancel, confirmed clear, import and access changes. Use `node scripts/v9-pr49-scope-qa.mjs`
for saved-listing filters, exclusions and partial coverage.
For invalid alert counts, run that scope suite and `node scripts/v9-pr3-qa.mjs`.
The bell and Discover must reject counts outside the request size and allow retry.
Check the What-if form with every field filled and the price still focused at zero.
Check that Search finds What-if from “Test a trade”, P/E and PE find only the P/E
entry in Learn, and P/S and P/B return no results while those entries are absent.
Open Valuation for an ETF by URL and check the unavailable section indicator.

For Discovery and upcoming events, run the research harness for scan deadlines,
classification, partial calendar responses, release timing and historical comparisons.
For focused history checks, run `node scripts/harness/discover-scan-storage-regression.mjs`
and `node scripts/harness/discovery-scan-regression.mjs`. They simulate cold setup,
transient failures, a lost save acknowledgement, timed-out reads and writes,
and a shared refresh across JSON and streaming readers without a live database.
The storage check also runs the SEC directory fixture. It checks independent
workers, lookup failures, per-issuer URLs, queue order, class pacing and reuse of
normalized Company Facts across Discovery and Research. On a cold fixture server,
compare directory requests with Company Facts requests, check both scan frames
and verify that opening a ranked stock reuses its fundamentals.
Use `node scripts/harness/us-macro-schedule-regression.mjs --live` to check public feeds.
Run `node scripts/harness/earnings-ticket-regression.mjs` for earnings provider failures,
date and source validation, caching and download scope. Add `--live` to simulate a stalled
Nasdaq batch and check public Fizland weeks with fixed US tickers and no saved data.
Check elapsed time, coverage and returned estimates. Provider dates and availability can change.
Set `SIGNAL_QA_URL` to the isolated production preview and run
`node scripts/v9-pr4-discover-qa.mjs --events-only` or the full Discover suite.
Check **Next up** under sentiment before scrolling at 375px. Verify one anonymous 90-day
read, simultaneous releases, MYT countdown and expiry, pending times, past data, retry,
Full calendar, Recovery and Quick Peek at 1280, 768 and 375 pixels in both themes.
Rewind and confirm the schedule disappears. Return to latest without a second calendar read.
In the same events suite, check recovery from a partial scan, a day-44 Fizland estimate across
Trending, Early trends, Picker and Quick Peek, and the linked Calendar date. A failed earnings
refresh should retain the date. Only explicit refresh and retry should repeat the public read.
Verify no extra ranking request and no saved symbols in the anonymous request body.
Check the price ring against scanned and total counts before and after filtering.
At 390px, choose Hide saved stocks inside Filters, rotate to 844px and apply there.
The desktop toggle must be active. Return to portrait and check the selection.
Selecting only a sector must leave the Filters button without a count.
Compare complete, partial and unknown coverage separately from trading warnings and
financial inputs. At 320px, 390px, 435px and desktop widths, check Preview focus
above the footer and the line break between earnings timing and source. In Market
Pulse, check all seven ranges, the selected date and the benchmark axis with the
benchmark on and off. Check both themes and repeat keyboard navigation at 200% zoom.
Run `node scripts/v9-calendar-download-qa.mjs`
for saved versus Discovery events, overlapping listings and personal download scope.
Compare zero, one and several eligible events with the file contents. Confirm that the Macro filter leaves the export count alone and that applicable coverage warnings stay outside **Export details**.
At 390px and desktop, check Picker and Calendar with **Scan details** closed and open. Verify the separate price and earnings refresh controls, partial scan notices, keyboard focus when saving a preset, and the missing check in **Why [ticker] was picked**. Compare the risk and return order on phones and open **Ranking rules** in Preview. Verify active and empty Alerts on both sides of the 600px breakpoint and open **Search stocks** from both empty states.
Check the same-day GDP and PCE agenda, MYT and ET labels, filters, and the 30-to-90-day switch.
During the delayed earnings read, verify that macro events and saved reviews remain available
and that retry leaves the macro request count unchanged. Run `node scripts/v9-pr2-overview-qa.mjs`
for MSFT timeout, retry and navigation to MY. Run `node scripts/v9-pr7-qa.mjs watchlist-guest`
for the empty watchlist. The earnings, research-depth and since-review regression scripts
cover stalled response bodies, clock skew and evidence cutoffs.

For V9.9, run `node scripts/harness/v9-9-portfolio-regression.mjs` or the full harness.
Set `SIGNAL_QA_URL=http://127.0.0.1:3199` for the production preview, then run
`node scripts/v9-5-insights-qa.mjs --portfolio-intelligence` for the V9.5 and V9.9 matrices.
Inspect `.tmp/v9-9/` and `.tmp/v9-5/` at 1280, 768 and 375 pixels in both themes.
Verify the replacement import, reload, price coverage, account currencies, cash flows,
dated links, manual scan, no private holdings in requests and no research writes.
Decision Outcomes shows a direction only when at least 80% of five or more distinct
listings moved the same way within one action, market, currency and review horizon.
Use the newest comparable pair per listing there. The V9.5 median still counts originals.
Run the quote, planning and Insights checks below plus `node scripts/v9-pr14-earnings-qa.mjs`,
`node scripts/v9-pr7-qa.mjs watchlist-owner watchlist-guest` and
`node scripts/v9-research-ports-qa.mjs --weekly-only`. While the owner list is pending,
select MY, verify empty results, then release the read and start the MY weekly review.

For V9.6 Discover, set `SIGNAL_QA_URL` to the isolated production preview and run
`node scripts/v9-pr4-discover-qa.mjs --screens-only` or the full Discover suite.
Inspect `screen-controls-*`, `screen-changes-*` and the Quick Peek captures in
`.tmp/v9-pr4/` at 1280, 768 and 375 pixels in both themes. Check arrow, Home and
End focus, Enter and Space activation, mobile controls, the two lists, validation,
saved rule edits, distinct scans, reload and deletion. The research harness covers
missing observations, date boundaries, coverage gaps, version changes and stale scans.

See [saved filters and explanations](trend-discovery.md#saved-filters-and-explanations-in-v9-discover)
for the comparison boundaries and local storage behavior.

For V9.1 trust checks, use the PR-52 saved Market fixture below on port 3191. Run
`node scripts/v9-trust-qa.mjs` against that loopback build. Check the owner review
through tab, stock, module and history navigation, reload cancellation, failed save,
explicit Save and Cancel. Check a guest note separately. A MYR 90 invalidation
with 10% allocation and no cost or entry must withhold risk for a USD 100 quote.
At 1280, 768 and 375 pixels in both themes, verify the dated archive after a
timeout, source and chart mismatches, retry into newer evidence, a failed refresh and a configuration with
no archive. Match saved coverage against the archived weights and keep refresh failure separate from age.
The report and captures go to `.tmp/v91-qa/`.

For action icons, point `SIGNAL_QA_URL` at the local production preview and run
`node scripts/v9-pr4-discover-qa.mjs --icons-only`. Verify the accessible name,
hover title, icon alignment, request after refresh and keyboard dismissal of Settings.

For Discover readability, set `SIGNAL_QA_URL` to the production preview and run
`node scripts/v9-pr4-discover-qa.mjs --readability-only` and
`node scripts/v9-pr4-discover-qa.mjs --picker-audit-only`. Check both themes at
375, 768, 1024, 1200, 1280 and 1440 pixels. Inspect the `readability-*` and
`picker-match-*` captures under `.tmp/v9-pr4/`. Check long names, full prices,
coverage after filtering and expanding contenders, unchanged warnings, Early
distance and Trending rank, matched rules and incomplete checks. At 200% zoom
verify that prices, warning help and Peek remain usable.

For V9.3 Discover, point `SIGNAL_QA_URL` at the local production server and run
`node scripts/v9-pr4-discover-qa.mjs --clarity-only`. The synthetic checks cover both ranked lists,
header help, Quick Peek, comparison, named filters, missing sectors and storage failures.
Check that the five risk thresholds are listed, stock warnings separate measured values
from missing inputs and hover, keyboard and touch dismissal leave the scan in place.
Run the full Discover suite without flags for scan history, coverage, scoring and navigation.
Inspect the 1280, 768 and 375 pixel captures under `.tmp/v9-pr4/` in both themes.

For V9.5 run `node scripts/harness/v9-5-insights-regression.mjs` or the full harness.
With the production build on `http://127.0.0.1:3195`, run `node scripts/v9-5-insights-qa.mjs`.
Inspect the keyboard disclosures and screenshots under `.tmp/v9-5/` at 1280, 768 and
375 pixels in both themes. Also run the Portfolio quote and planning suites below
and `node scripts/v9-pr7-qa.mjs insights` with `SIGNAL_QA_URL` set to that server.

Holdings groups accounts once per market, ticker and currency. Shares exclude cash
and unpriced listings. Each contribution is priced value less imported cost, using
the same rounded account amounts as the currency totals. Decision Outcomes compares
each action to the inclusive median across all actions in its market, currency and
UTC calendar-day range. Only the latest resolved review per original is eligible.
Verify the five-pair minimum, missing currencies, zero starting price, repeat reviews
and the 30/31 and 90/91 day boundaries. Saved trailing benchmark percentages have
different windows and are excluded. The timeline's historical close comparison
and paper simulations stay separate.

For a focused V9 daily brief check, set `SIGNAL_QA_URL` to the local production build
and run `node scripts/v9-workspace-qa.mjs --daily-brief-only`. This scenario also runs
in the workspace suite. Verify that a direct visit, reload and MYT midnight leave the dialog closed.
Check **Brief** with Enter and Space, Escape and return focus, dated news, market isolation
and blocked storage. The focused command also checks **Needs your attention**
with synthetic watchlists and local holdings at 1280, 768 and 375 pixels in both themes.
Verify listing-specific destinations, owner and guest isolation, manual alert scans,
bounded earnings and SEC reads, and stale or unavailable evidence. Inspect the
`brief-attention-*.png` captures in `.tmp/v9-workspace/`.

For Phase 8, run `node scripts/v9-pr3-qa.mjs` as well. Check the icon-only
Daily market brief trigger with hover, Tab and Escape. Open the brief from
More at phone width, close it with Escape and reopen immediately from the
icon. Check that focus returns to each opening control. Confirm that the
brief identifies which market is shown and which stocks are checked. In
Reviews and alerts, verify separate alert and stock counts, a matched rule
reported twice, missing quotes, unavailable rules, failed requests and
retry. Verify the price count against the request size. Keep partial
results visible and limit zero-alert claims to available data.

For V9 phases 9–11, check Search with empty, recent, matched and unmatched
queries. Use the arrow keys through the first and last results. Confirm
Learn stays reachable with the sidebar collapsed and More still opens the
daily brief on mobile. In Settings, jump to Quick tour and Data and export,
checking that the heading and Close remain visible. Open `/v9?tour=1` in
a fresh browser profile. Verify the first two steps, skip and restart,
then clear an empty glossary search and check focus. Inspect the market
score, event link and evidence notices at 320px and 375px. Check both
themes and keyboard navigation at 200% zoom with the suites below.

For PR-50, run `node scripts/v9-workspace-qa.mjs --shortcuts-only` with
`SIGNAL_QA_URL` pointing to the local production server. Check all six module
sequences, editable fields and selections, modifiers, sequence resets, and the
help dialog's accessible name and return focus. Turn off **Enable character
shortcuts** in Settings, reload, and check that the visible help button, command
palette and mobile navigation still work.

For the PR-38b prototype, start a production build on loopback with an empty local Next data cache. Set `SIGNAL_DISCOVERY_SAMPLE=fixture`, `SIGNAL_DISCOVERY_SLOW_FIXTURE=1`, `SEC_USER_AGENT=Signal latency fixture fixture@example.invalid` and `DATABASE_URL=postgresql://fixture:fixture@db.discovery.invalid/fixture` in the server process. Start it with `node --require ./scripts/discovery-latency-providers.cjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3158`. The preload supplies public provider fixtures and an in-memory discovery history at the specified dummy database address.

Before the first scan, run `node scripts/discovery-progressive-qa.mjs` with `SIGNAL_QA_URL=http://127.0.0.1:3158`. Check the browser's pending and settled rows, the two stream frames, the single matching history save in the server log, and a subsequent cache hit. The script records the fixture stream and screenshots in `.tmp/pr38b-evidence/`. Run the PR-38 refresh and PR-39 continuity checks below as well.

To time the normal route with real public providers, stop the fixture server. Start with an empty local Next data cache, use `SIGNAL_DISCOVERY_SAMPLE=provider`, keep the isolated database address above and clear the fixture SEC contact. A configured operator can use their genuine SEC contact. Start the same built application on port 3160 and run `node scripts/discovery-provider-timing.mjs` with `SIGNAL_QA_URL=http://127.0.0.1:3160`. This records visible ranked and completed rows from cold and warm documents. When comparing multiple fresh runs, restart the disposable server with a clean local data cache for each pair.

For a repeatable browser demonstration, keep this provider-mode environment and run `node --require ./scripts/discovery-latency-providers.cjs scripts/replay-discovery-stream.mjs`. Open `http://127.0.0.1:3159/v9?view=discover&discover=trending` and reload to replay the two captured fixture frames five seconds apart. The replay handler serves the capture directly and leaves the normal route's cache alone.

For PR-39, run `node scripts/v9-pr4-discover-qa.mjs` and `node scripts/v9-pr7-qa.mjs peers` with `SIGNAL_QA_URL` pointing to the local production server. Use `--continuity-only` on the Discover suite for a focused rerun. From a filtered Trending or Early trends scan, open a listing in Research, compare it with a peer, and use **Return to filtered scan**. Check the original tab, filters, contender expansion and keyboard focus through Back, Forward and reload. Direct Research entry should start Compare on the requested market and ticker. Verify that guest records stay intact and that exploration sends no stock, note or plan mutations.

Run `node scripts/v9-pr2-overview-qa.mjs` for the instrument checks. In Research Compare, pair a verified equity with an ETF or unclassified listing and check that both prices retain their currencies. Only the equity should show corporate margins, annual periods, balance-sheet amounts and valuation ratios. Exercise the ETF and unclassified listing in both columns with populated financial fixtures so an empty provider response cannot mask a regression.

For V9-E88, run `node scripts/v9-pr7-qa.mjs pins-owner pins-guest` against the local production server. At 1280, 768 and 375 pixels, pin the same ticker in US and MY, reopen it from another listing and reload. Check both currencies and original column order, reversed-pair deduplication, keyboard access, remove focus, and malformed or blocked storage. A failed write leaves the pair unpinned and retryable. Removing the final pair clears only pin storage. Verify guest notes stay intact and pin actions issue no Research mutations.

For PR-48, run `node scripts/v9-pr7-qa.mjs watchlist-owner watchlist-guest` against the local production server. At 1280, 768 and 375 pixels, combine **Held in portfolio** with the market, due-review and Triggered rules filters and clear Held independently. Check same-ticker listings in different markets, multi-account holdings, an unsaved holding, and empty or invalid holdings. Select two saved rows by keyboard and verify the Compare columns retain selection order, market and currency. Verify the alert check keeps its existing request scope and that the workflow sends no saves or changes to saved research or holdings.

For PR-38, run `node scripts/v9-pr4-discover-qa.mjs --refresh-only` against the local production server at `SIGNAL_QA_URL`. At 1280, 768 and 375 pixels, check initial loading, a first failure and retry, and the last completed public scan while a check is pending or fails. Only a later `generatedAt` replaces the displayed scan. Check a result with missing enrichment, an older response, and a canceled request when leaving Discover. Within the open document, returning to a scan view restores the last result while the existing one-hour server cache is checked.

The refresh suite also opens Compare candidates in Trending and Early trends while a newer scan is pending. The open comparison retains its scan time, choices, and rank history. Reopening shows the newer evidence and timestamp and reapplies Hide saved to any watchlist saves made in the dialog.

Run `node scripts/v9-pr4-discover-qa.mjs --contenders-only` against the local production server for the E63 Trending filter regression. Its partial scan covers hidden matches, original ranks, comparison after reveal, and a ranked shortlist with zero matches.

The Picker rule audit fixture checks ordered picks, keyboard access, missing valuation on a selected listing and skipped rules after a rejection across the Discover readability widths. It also checks an unavailable watchlist as it resolves to an empty list. Changing Picker rules updates the audit without another scan or a write.

Run `node scripts/v9-pr4-discover-qa.mjs --picker-basket-only` on the same server for V9 paper baskets. Create a basket with a shared entry close for all picks and VOO, reload, and download it using the keyboard. The export keeps the original order, closing prices and rules. Reopen after a one-day deadline and check that later bars do not replace the historical outcome close. Run the same script with `--discover-audit-only` for the Trending and Early Trends disclosures, Picker candidate count, and Calendar macro events with an empty watchlist.

For PR-49 Calendar and Alerts scopes, run `node scripts/v9-pr49-scope-qa.mjs` against the local production build. The browser checks **All saved**, **Held in portfolio**, and **Watchlist only** at 1280, 768, and 375 pixels. It verifies the 50-listing request boundary, a portfolio-only listing, matching US and MY symbols, each scope's review and trigger results, and unchanged requests while filtering. It also checks partial Alerts coverage and unreadable holdings. Calendar's scope applies to saved earnings and reviews. Macro releases, Trending earnings, and optional local dividends retain their event-kind filters.

For V9 Discover Calendar downloads, run `node scripts/v9-calendar-download-qa.mjs` against the production server at `SIGNAL_QA_URL`. Inspect the downloaded file across listing scopes and both ranges. Verify the original deadlines of overdue reviews, tentative Nasdaq estimates, coverage limits, and the absence of new requests or storage changes on download. The earnings ticket harness also checks iCalendar escaping, UTF-8 folding and all-day dates.

For PR-37, run the full Discover suite (`node scripts/v9-pr4-discover-qa.mjs`) on the same production build. Check both directions in Scan changes, including the previous and current ranks and scan dates. In **Scan universe and coverage**, check a ranked ticker, a checked but unranked ticker, an in-universe ticker with missing ranking inputs, and an outside ticker. Lookup uses the full scan even when filters hide a row. In Early trends, check that a lower-scoring Emerging candidate appears ahead of a higher-scoring Confirmed candidate. The research harness also checks current coverage on a first scan and partial scan, legacy responses, and ranking-version boundaries.

For the combined V9 Research deep-dive and continuity workflows (PR-7a and PR-7b),
run `node scripts/v9-pr7-qa.mjs` with `SIGNAL_QA_URL` pointing to the local
production server. The Chromium suite uses synthetic owner and guest workspaces at
1280, 768 and 375 pixels. It covers the SEC citation handoff, chart overlays, saved
stock comparison, Watchlist insights, decision packet export, guest previews and
encrypted backup. The backup scenarios exercise browser encryption, wrong-passphrase
rejection, local preview, an add-only import and confirmed replacement. Check the open
review editor after restore. The import response and provider readings are fixtures.
Results and restore screenshots are written to `.tmp/v9-pr7/`. For a focused rerun,
append a scenario name (`citation-owner`, `citation-guest`, `peers`, `insights`,
`backup`, `owner-preview` or `guest-export`).

For V9.8 Stock Research, run `node scripts/harness/research-depth-regression.mjs`
and the V9.4 checks below. Set `SIGNAL_QA_URL` to the loopback production server
and run `node scripts/v9-pr7-qa.mjs depth-owner depth-guest review-confirmation`.
Inspect the `depth-*.png` captures under `.tmp/v9-pr7/` at 1280, 768 and 375 pixels
in both themes. Verify annual amounts and dates, disclosure by keyboard, the
in-memory checklist reset, guest drafts and the explicit owner review PATCH.

Business quality uses up to five consecutive annual rows from one provider and
currency. Share change needs matching counts and Yahoo split coverage. Selecting
5Y on the chart can extend coverage. Net debt uses the same annual balance sheet.
The optional checks are independent of the saved investment checklist and reset
on leaving Overview. Only explicit V9 owner review saves can add versioned
`reviewFinancials` to that review in the existing history JSON. No earlier review
is backfilled. P/E uses observed prices and annual net income. Earnings here means
reported annual net income. Same-year differences can reflect revisions.
SEC annual cash flow and income have no filing identifiers in the snapshot.
Preserve available SEC balance and share accessions in the disclosure.

For V9.4 Stock Research, run `node scripts/harness/since-review-regression.mjs` and
`node scripts/v9-pr7-qa.mjs since-review-owner since-review-guest` with `SIGNAL_QA_URL`
pointing to a local production build. Inspect **Since your review** on Overview
at 1280, 768 and 375 pixels in both themes. Open **Review evidence** by keyboard.
Check the newest completed review, journal price, quote observation, separate chart
anchor, accepted facts, frozen price conditions and saved factor edits. A bookmark
has no baseline. Missing or conflicting currencies, a split or incomplete split
coverage must withhold the price change. Annual revenue growth and operating margin
use the same source and matching or consecutive fiscal ends at saved precision.
Other accepted values remain visible as context. Verify no writes and no owner
review section in the guest workspace. Captures go to `.tmp/v9-pr7/`.

For the V9 Filings review count, run `node scripts/v9-pr7-qa.mjs filing-count-owner filing-count-guest citation-owner citation-guest` against the local production server. Check the exact count and zero, mixed-form and same-day lower bounds, empty history, guest and unavailable states, and Malaysia coverage. Opening Filings should issue one US filing request, none for Malaysia, and no writes. Follow the existing citation action to verify the selected accession.

For PR-47, run `node scripts/v9-pr7-qa.mjs owner-export guest-export`. Copy,
download and print preserve the current frozen Markdown after the fixture
inputs change. A subsequent packet shows changes from the previous one for
that listing and workspace while the page is open. The owner packet uses the
saved Base valuation sensitivity, EPS provenance and saved entry target.
Check the same symbol in both markets, mismatched plan and quote currencies,
unassigned and failed valuation reads, and the switch from owner to guest records.

Run `node scripts/v9-pr7-qa.mjs monitoring-owner monitoring-guest` against the
local production build for the PR-47 rule handoff. Open a saved listing in
Research and select **Monitoring rules**. Check that **Draft monitoring rule**
prefills the saved invalidation price only when its currency matches the quote.
Check listing switches, missing currencies, Cancel, and guest access. Verify that
only **Save structured rules** sends a settings update with the listing's revision,
preserves existing rules, and surfaces a conflict when that revision is stale.

PR-13 extends the `insights` scenario with a saved decision timeline. Select a
dated decision and check its original reasoning, linked review edits and price
returns at all three widths. The comparison uses stock and benchmark closing
prices on both UTC dates (VOO for US listings and FBM KLCI for MY). Missing
history, a missing close and a decision awaiting review have explicit gaps.

For PR-41, run the same `insights` scenario at all three widths. Check the four
decision and assessment counts, switch from exact UTC dates to prior completed
sessions by keyboard, and check the actual dates, shifts and both returns.
Switching conventions reuses the loaded charts. Exercise a failed chart read,
retry, and an incomplete pair. In blind replay, check the comparison control,
results and chart requests stay absent through answer entry and appear on reveal.
The research harness covers repeated assessments, broken links, market-local
midnight, a weekend and a holiday, differing series, unconfirmed closes and
the four-calendar-day limit. See the [PR-41 conventions](V9_ENHANCEMENT_ROADMAP.md#pr-41--decision-outcome-interpretation).

For PR-44, run `node scripts/harness/research-improvements-regression.mjs`
and `node scripts/v9-pr7-qa.mjs chart-provenance insights` against the local production build.
Open **Chart data source** on Research Overview and check a reported split, a
covered interval without a split, and unknown coverage with visible prices.
Check that the prior-session comparison can use direct provider evidence of
both latest closes while an unconfirmed close still withholds the result.

For V9-E68, enter **Decision Outcomes** and open **Blind replay** with the keyboard.
Check the page accessibility tree and markup before opening replay, after selecting an
original, and after closing. The ordinary timeline and analytics appear only after
**View timeline and outcomes**. Verify original-only choice ordering across multiple
assessments, focus on reveal and return, and zero comparison requests before reveal.
Switching and reopening clear the answer. Browser storage and saved records stay intact.

The same `insights` scenario checks V9-E34. Open **Replay decision**, read the
reasoning and evidence captured by the original decision date, and enter an
answer before choosing **Reveal outcome**. Check every replay option and the
page accessibility tree for later evidence, dates, assessments and returns.
Switch decisions and reopen the replay to check that the answer and reveal state
reset. The ordinary timeline retains its selection, and replay actions leave
saved decisions untouched.

The `peers` scenario also compares operating margins over the three calendar years
ending with the newest fiscal year end in either listing's annual history. At all
three widths it checks exact fiscal dates, positive, negative and flat year-on-year
changes in percentage points, and switching to a peer with a missing year and
a reported period without a margin. For PR-21, the same scenario exercises peer
loading, failed reads and retry, and distinguishes **No annual record**,
**Margin unavailable** and a reported **0%**. In Financials it uses the same
annual fixtures to check the three newest fiscal ends, signed net income and free
cash flow, each period’s reported currency and source link, and empty history.
Check that an incompatible observation shows its own currency and amount, even
when it is the only observation for that date. SEC operating cash and capital
spending in different currencies must leave free cash flow unavailable. Run
`node scripts/v9-pr7-qa.mjs peers` against the local production build with
`SIGNAL_QA_URL` set. The Research harness also exercises the source adapters.

For PR-28, the same `peers` scenario uses SEC Company Facts with two USD
cash-flow inputs ending December 31 but starting a month apart. Check that
Financials shows both starts and withholds the total. For matching annual
spans, check operating cash flow and capital spending beside the negative
and zero totals. The source regression also checks the latest filing for the
matching span when a newer filing covers a different span.

For PR-31, the research provenance and Discover scan regressions exercise the SEC adapter through snapshot valuation and candidate scoring. The fixtures include DEI and GAAP share facts, ambiguous counts, different balance dates, currencies and filing bases, and genuine zero and negative balances. Run the same `peers` browser scenario for Financials, Overview, Compare and Valuation. Check the individual amounts and reporting dates when net cash is unavailable, a matched peer’s net cash, and the exact share fact supporting its multiple. The scenario also retains the PR-28 cash-flow checks.

The SEC earnings-per-share growth fixture requires net income and diluted shares to cover the same fiscal start and end dates in each year. It covers a shortened income period and a legacy record with an unknown start.
Run `node scripts/harness/research-provenance-regression.mjs`, `node scripts/harness/research-improvements-regression.mjs` and `npm run test:research` for split evidence. The symbol route and chart parser fixtures exercise missing, explicit empty, malformed and out-of-range maps, interior gaps, split boundaries, stale share counts and missing quote dates. An older split can establish a valid five-year interval while the price chart, technicals and SEC valuation retain their one-year window. Discovery checks request counts and equal scores across valuation gaps. Research depth and saved reviews cover invalid intervals, intervening splits and unaffected cash amounts.

For a public sample, compare the [one-year PANW chart](https://query1.finance.yahoo.com/v8/finance/chart/PANW?interval=1d&range=1y&events=splits) with the [five-year response](https://query1.finance.yahoo.com/v8/finance/chart/PANW?interval=1d&range=5y&events=splits). Repeat for PLTR and HON. Check the actual returned dates and maps each time. On 2026-12-19 the longer request supplied maps for five of the 21 missing maps in the audit shortlist (PANW, AMZN, AVGO, TSLA and GE). PLTR still lacked a map. This sample tests split availability only. A multiple also needs compatible SEC facts and a dated quote. In the production preview, compare the stock valuation with Discover Peek, confirm Business Quality and Since your review suppress changes across splits, and check cold-scan coverage against the existing deadline.

For the secondary read, compare the five-year dates with the matching tail of the [MSFT daily response](https://query1.finance.yahoo.com/v8/finance/chart/MSFT?interval=1d&period1=536198400&period2=1797638400&includeAdjustedClose=false&events=splits). Repeat for MA and PLTR. The sample ends on 2026-12-18. Check the dated events against [Microsoft investor relations](https://www.microsoft.com/en-us/investor/faq) and [Mastercard's split history](https://investor.mastercard.com/stock-information/stock-splits/default.aspx). PLTR omitted the map on both reads and must stay unavailable without new evidence. Yahoo [describes chart events](https://help.yahoo.com/kb/finance-for-web/show-events-tknproductfinancename-web-charts-sln5686.html) but does not guarantee this response format. Check that a missing day, changed listing, invalid factor or failed second read leaves coverage unknown. In V9 Overview, verify that Cushion & Shares retains reported counts while withholding unsupported SEC changes.

For recent split recovery, the provenance regression checks overlapping calendars, truncated and inconsistent rows, New York dates, positive controls, cancellation, share-date bounds and source labels. Run `node scripts/harness/discovery-scan-regression.mjs` for shortlist attribution and score stability. Test PLTR, AMT and UPS against live public charts. Compare [Nasdaq from August 25](https://api.nasdaq.com/api/calendar/splits?date=2026-08-25) and [September 1](https://api.nasdaq.com/api/calendar/splits?date=2026-09-01). On December 19, 2026 the 364 overlapping events matched, including [APH on September 3](https://query1.finance.yahoo.com/v8/finance/chart/APH?interval=1d&range=1y&events=splits) and [SITM on December 7](https://query1.finance.yahoo.com/v8/finance/chart/SITM?interval=1d&range=1y&events=splits). The [January request](https://api.nasdaq.com/api/calendar/splits?date=2026-01-01) started in June. Recalculate the windows and controls for the current quote. Check the Nasdaq label and actual interval on both chart ranges, with no annual dilution change inferred from this interval. In Discover Peek, check the split source alongside an eligible valuation.

Run `node scripts/harness/research-backup-storage.mjs` to exercise owner writes and
restore against disposable PostgreSQL. Set `SIGNAL_TEST_PG_BIN` to the PostgreSQL
bin directory when its commands are outside PATH. The test uses the repository
schema and synthetic records. It checks that the same ticker can occur in both US
and MY, repeat imports report the correct counts, and a stale or ambiguous request
leaves both listings intact.

For V9 Portfolio PR-6, run `node scripts/v9-portfolio-planning-qa.mjs` against the
local production server at `SIGNAL_QA_URL`. The combined owner and guest fixtures
exercise the What-if deep link, draft reset and reload, stress coverage,
and the dividend, FX and advisory policy views under Manage. Run
`node scripts/v9-pr1-quotes-qa.mjs` on the same build for Portfolio and Watchlist
quotes. On V10 it checks the overnight disclosure in both themes at 1280, 768 and
375 px, including partial coverage, price dates, keyboard toggling, saved-only
requests and unchanged device holdings. Inspect `.tmp/v9-pr1/overnight-*.png`.
The research improvements harness checks adjacent bars, missing units, identity,
splits and malformed optional gap data. The portfolio regression checks saved
invalidation scenarios with matching, unknown and incompatible quote currencies.

For the Phase 7 Portfolio layout, check both import links with a keyboard. The
Import holdings heading should receive focus below the sticky header without
opening the file picker. Check that the CSV controls precede saved rows. Confirm
that priced cost and gain use the same holdings and that all costs remain
available when quotes are missing. Add a test trade at phone width and check
Account focus, Tab to Symbol, validation on blur, and Reset after the fields.
In Factor exposure, compare positions with assumptions to unique factors across
all levels and verify the per-account pricing basis and missing-price counts.

The Portfolio planning suite also covers the V9-E33 factor stress test. Check the
decline against each currency's priced beneficiaries, duplicate positions across
accounts, same-symbol listings in different markets, missing quotes, and empty
factor coverage. Changing the factor or decline must leave the imported snapshot
and saved research assumptions intact.

For PR-40, run the Portfolio planning and quote suites above. In the factor
breakdown, reconcile USD 3,000 included against USD 10,000 priced, then check
the USD 300 loss at a 10% decline. Cover mixed and opposite directions,
unassessed positions, missing quotes, all-excluded priced positions and a
zero denominator. In Holdings, compare the observation date with the
retrieval date and check pricing gaps in both account and stock views.

For PR-45, run the same two suites and `npm run qa:portfolio-what-if -- --base-url <local production URL>`.
Switch both shock directions by keyboard and confirm the affected listings,
the USD and MYR priced denominators, and the separate unmodeled Mixed group.
Complete a What-if buy and full sale against a custom saved policy. Verify
crossed and cleared limits, the before/after factor split and priced shares,
unchanged MYR exposure, and reload clearing the draft. The research harness
also checks that incomplete baseline weights cannot imply a policy crossing.

For PR-14, run `node scripts/v9-pr14-earnings-qa.mjs` on the local production server
using `SIGNAL_QA_URL`. The Holdings fixtures exercise the seven-day UTC window,
same-symbol listings across markets, multiple accounts, unpriced positions,
currency denominators, Calendar links and retry at desktop, tablet and phone widths.
Switch between By account and By stock and expand the stock rows to reconcile
quantities and priced values by listing and currency. The same suite checks
missing earnings coverage beside each currency's share, including a listing
held in two accounts, a pending Calendar request and a failed batch.

For PR-46, run `node scripts/v9-pr46-readiness-qa.mjs` on the local production
server at `SIGNAL_QA_URL`. In **Research readiness**, verify that USD 600 and
USD 300 in the same current listing give 90% current against the USD 100 due
listing. The fixture covers both due reasons, a scheduled first review,
history-only review evidence, separate MYR values, and deduplicated excluded
listing counts. At desktop, tablet and phone widths, switch to By stock and
check that the rollup and existing quote and Calendar request counts stay the
same. The suite also covers guest notes, delayed and unavailable saved research,
pending quotes, an empty saved list, zero market value and cash-only holdings.

For V9.7 Market Pulse, run `node scripts/harness/market-assessment-regression.mjs` for
saved coverage, refresh status, MY model points, US VIX fallback and unavailable observations.
Run `node scripts/harness/v9-market-pulse-regression.mjs` and
`node scripts/v9-7-pulse-qa.mjs` with `SIGNAL_QA_URL` set to the local production server
on port 3197. Inspect `.tmp/v9-7/` for US and Malaysia at 1280, 768 and 375 pixels
in both themes. Check the keyboard disclosures, seven-day comparison, 30-day rank,
opposing contributions, source links, rewind, and a switch to Contrarian with sparse
history. Run the compact density, history, workspace and enhancements suites below.

For PR-8 Market Pulse history, run the full harness, lint, production build and
post-build typecheck. Run `node scripts/v9-pr8-history-qa.mjs`,
`node scripts/v9-workspace-qa.mjs` and `node scripts/v9-enhancements-qa.mjs`
against the same local production server via `SIGNAL_QA_URL`. The PR-8 fixtures
exercise both up versus flat-or-down bars, the individual-period disclosure, archived turning-point
contributions and inline rewind across chart ranges and screen sizes. Check
score-only dates, selection changes during a replay request, and return to the
latest evidence. Captures and the request report are under `.tmp/v9-pr8-qa/`.
The current gauge shows the change from the previous reading. Expand **History
and comparison details** for the longer-term change and its comparison date.
Check that recorded 1M and 3M turning points appear inside this disclosure,
can open a snapshot and leave the score panel compact when expanded.
The `--density` matrix requires visible score context and evidence coverage.
It measures their gap with both disclosures closed, then with the score context
and history expanded separately by keyboard. Each gap must be between 0 and
32 CSS pixels. The workspace suite checks the
full palette once per theme and rendered controls at each viewport.
These checks use historical fixtures. Prospective registration requires the
separate [v2.2.0 approval and feasibility evidence](FORWARD_VALIDATION_V220.md#feasibility-and-registration-gate).

For PR-33, the same history suite compares a current score of 70 with recorded and recalculated baselines of 20 and 60. Switch the chart basis and window and check the signed change and baseline date. The mode fixtures check the two interpretations of one score response, a changed component, date or weight, incomplete evidence, and switching settings while a request is pending. The Market Pulse and Market request harness checks cover missing endpoints, model and news-policy changes, and effective weights.

For PR-52, run `node scripts/harness/v9-market-pulse-regression.mjs` and start the local production build with `DATABASE_URL=postgresql://fixture:fixture@db.market-brief.invalid/signal` and `node --require ./scripts/market-brief-saved-fixture.cjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3274`. Then run `node scripts/v9-pr52-market-qa.mjs` with `SIGNAL_QA_URL` set to the loopback server. Copy the brief on live date B, rewind to A, check the archived driver times and unavailable assessment, and return to B. Copy a saved score-only snapshot before its live replacement. Check clipboard Markdown for dated internals on live B and their absence from A and the saved snapshot. Under the CNN card, open the comparison by keyboard from a different US score setting and check that it uses observed US Momentum scores with social off. Check gaps, no overlap, −20 and +20 marked notable, and ±19.9 without the label. Malaysia continues to display CNN as unscored US context.

For PR-24, the same history suite checks **Same score, different drivers** at
1280, 768 and 375 pixels. Rewind to a recorded score, choose another archived
date with the same rounded score, and verify the three largest changes in
weighted score points from earlier to later. The fixtures cover a score-only
date, an unavailable detail, a scoring-model change and missing AAII coverage.
Each gap must remove the contribution ranking.

For V9 Market Pulse freshness, run `npm run test:scoring`, `npm run test:social-sentiment`,
the full harness, and `node scripts/harness/market-score-anatomy-regression.mjs`.
The fixture checks cover the scored 24-hour window, missing publication times, older
snapshots and the independent evaluation and retrieval clocks. Run the V9 workspace
and enhancements browser suites against the production build. Check the same US
and MY inputs in the evidence row and inspector, including a retrieval-only reading.
Run `node scripts/v9-enhancements-qa.mjs --social-only` to check the enabled, missing
and disabled US social readings, the neutral weight, card alignment and keyboard details.

For PR-27, the V9 workspace suite checks the Market Pulse evidence coverage card.
Run `node scripts/v9-workspace-qa.mjs --coverage-only` for the focused fixtures
against the production build at `SIGNAL_QA_URL`. Missing or invalid weight totals
must keep the input count visible. Conflicting component weights must also
withhold the percentage. With verified weights and unknown observation dates,
check the scored and fallback totals and the unavailable freshness breakdown.
Cover zero inputs and verify the full and partial bar widths at 1280, 768 and 375 pixels.

For PR-30, run `node scripts/v9-workspace-qa.mjs --assessment-only` against
the local production build using `SIGNAL_QA_URL`. Check fresh, limited, stale,
undated, conflicting-weight and empty responses. A calculated 70 with all inputs
stale must show a neutral unavailable assessment with its reason, snapshot date
and a working link to indicator evidence. Bullish cross-market internals remain
inspectable as context when the assessment is unavailable. Fresh and limited
assessments still show how the internals compare with the score. Compare the dated
daily score with the selected rolling average and CNN’s separate US reading.
Switch to daily scores with the keyboard and reload to check the saved preference. Verify the
assessment, chart, indicators and external context appear in that order on
phones and fit at 1280, 768, 390 and 375 pixels in both themes.
The Market controls precede the score and chart on desktop. At 960px and below,
the score and chart precede the controls. The assessment suite checks both visual
and DOM order and exercises the phone’s Market settings link with the keyboard.

Run the PR-8 history suite for the sample-size wording on both horizons and in
the linked calibration view. The 20-period fixture includes five observed and
15 reconstructed periods. Check the small sample, origin counts, all-score
baseline and visible explanation of overlapping periods and forward validation.

For PR-11, the same history and social browser suites check the explanations at 1280, 768 and 375 pixels. In the history suite, compare each bar with its own all-score baseline and open the period disclosure to check the middle 50% of returns. The scoring fixtures cover rates that round to the same percentage and missing baselines. The social suite checks both checkbox positions, equal rounded scores, missing evidence, incomplete pairs and a setting change with a pending request.

For cross-market Calendar and Alerts, run `node scripts/v9-pr3-qa.mjs` and
`node scripts/v9-pr4-discover-qa.mjs` against the local production server at
`SIGNAL_QA_URL`. The dual-listing fixture checks both Calendar request entries,
event destinations, distinct monitoring rules, the MY-only Watchlist result and
links from the attention popover and Discover. The full harness exercises both
POST routes with isolated providers, including duplicate rejection.

The same V9 suites cover guest note search and Discover history badges. Select
a guest note and edit it on Overview, then select an owner thesis and edit it
on Review. Verify the market and symbol in both destinations. In Trending and
Early trends, check the visible `1W rank` and `1D score` periods. Only show
`New` when the previous scan covered the stock and omitted it from that list.
Cover first scans and unavailable history in the research harness.

For PR-12, run the full harness, lint, production build and post-build typecheck.
The research fixtures compare dated Trending and Early trends ranks, including
unknown membership, partial coverage, changed universes and active filters.
Run `node scripts/v9-pr4-discover-qa.mjs` against the local production server
using `SIGNAL_QA_URL`. At 1280, 768 and 375 pixels, open Scan changes, check
the two UTC scan times and rank columns, then change filters and switch lists.
Check that Discover has one rounded panel and that the full Trend and Quality
values fit inside each score cell on both lists, including with the sidebar open.

For V9-E30 and V9-E39, the Discover browser suite above also exercises filtered
candidate comparison, explicit watchlist saves and return to the scan at the same
scroll position. Check Quick Peek and comparison on both lists with sparse
history, partial coverage and missing evidence. The research harness exercises
archive compatibility, filter semantics and the five-scan limit.

For PR-29, the same Discover suite checks weighted points at 1280, 768 and 375 pixels
in both themes. Switch candidates to compare a trend score of 80 with unavailable
quality and with measured zero quality. Both totals are 52. The research harness
also checks that fractional trend and quality points are added before rounding.

For PR-32, run the same Discover suite against the production build. At 1280,
768 and 375 pixels, check the quality score and input count in Trending, Early
trends, Quick Peek and comparison for empty, partial, measured-zero, observed-loss
and complete fundamentals. Expand check details for reporting periods, reported
currencies and missing reasons. Check the separate cash and debt amounts when
their currencies differ and the absence of balance-sheet points. The research
harness exercises the SEC parser, fixed scoring weights, category eligibility,
response validation and the version 3 boundary against versions 1, 2 and unversioned scans.

For PR-35, run the same Discover browser suite on the production build. Compare
the weighted points and rounded total in Quick Peek and comparison, including
missing and measured-zero quality. Check the technical flags and missing
observations, the P/E match with conflicting P/S and FCF yield, and the partial
P/S-only match. The research harness covers threshold boundaries, recorded
scores and filters, and the independent version 3 scan coverage rules.

For PR-15 Research valuation sensitivity, the research harness checks the nine
present values, exact agreement with each scenario, missing inputs and model limits.
Run `node scripts/v9-enhancements-qa.mjs` against the local production server
via `SIGNAL_QA_URL` for case selection, responsive table layout and read-only exploration.

For PR-34, run `node scripts/v9-pr2-overview-qa.mjs` with `SIGNAL_QA_URL` pointing
to a local production server. At 1280, 768 and 375 pixels, check the saved owner's
entry markers and reset, then explore a clamped example as an unsaved owner and
guest. Follow the evidence to Financials and reconcile the annual loss and missing
cash flow with the dated Overview tiles. Inspect the request log and guest storage
before and after explicit Save. Reload to check which fields were saved. The suite
also covers zero earnings, a different-currency plan and an ineligible fund.

For V9 Research Assessment, run `node scripts/harness/research-provenance-regression.mjs`.
The Overview suite above holds the earnings request open for the FLOW fixture.
Inspect `cash-flow-evidence-*.png` in `.tmp/v9-pr2-overview/`. Three accounting
checks can coexist with unavailable valuation ratios and a pending earnings date.
Verify that rising profit and falling positive free cash flow leave the sign checks
unchanged. Follow **Cash-flow bridge** by keyboard and compare both years of operating
cash flow and capital spending. The header and assessment share one calendar read.
For Malaysia, verify the coverage note and absence of a US calendar request.

The same suite covers PR-43. Check the Overview, Financials and Valuation links
for a verified equity, an ETF and an unclassified listing. The equity keeps its
company metrics. The ETF and unknown listing show closing-price and volume data,
explain company assessment eligibility, and retain the chart and explicit save.
The same symbol in US and MY must use each listing’s own classification.
In Sources & coverage, check that raw company notices are explained separately
from price coverage. Owners can open their personal valuation assumptions for an
unclassified listing. Opening them must leave the saved plan untouched.

For V9-E35, run `node scripts/harness/valuation-plan-storage.mjs` with PostgreSQL's
bin directory on PATH or in `SIGNAL_TEST_PG_BIN`. This creates a disposable cluster
and calls the owner valuation route against its migrated tables. Check independent US
and MY assumptions, ticker-only callers, ambiguous and orphaned rows, assignment,
inbox reminders and rollback retention. The production browser checks use fixture APIs.
Run `node scripts/v9-enhancements-qa.mjs --valuation-scope-only` and
`node scripts/research-owner-panels-qa.mjs` against the owned server via
`SIGNAL_QA_URL`. Check save and reopen, the read-only legacy preview, the assignment
request and guest exploration. See [valuation plan rollout and rollback](WORKFLOWS.md#market-specific-research-valuation-plans).

For PR-36, the valuation domain checks in `scripts/research-memory-phase9-check.mjs`
cover the four EPS reporting bases, missing periods and currencies, differing
quote units (including GBP and GBp), and each sensitivity table's centre cell.
The disposable PostgreSQL suite above verifies saved provenance after reload,
legacy assignment without backfill and conflicts with older writers. In the
browser, run `node scripts/research-valuation-v9-qa.mjs` and both
`--valuation-scope-only` and `--valuation-visual-only` modes of
`scripts/v9-enhancements-qa.mjs` against the local production server.
Enter and edit a source, check the distinct capture,
quote observation, retrieval and plan-edit times, and reopen the listing.
Check standalone scenario values and the absence of market comparisons when
the EPS basis or currency is unknown or the currencies differ.

For V9 workspace changes, run `node scripts/v9-workspace-qa.mjs` against the local
production server at `SIGNAL_QA_URL` (default `http://127.0.0.1:3000`). It exercises
workspace navigation with fixture data and captures Market Pulse and its intraday timeline at 1280, 768
and 375 pixels in both themes under `.tmp/v9-workspace/`.

For the PR-56b Workspace extraction, the same suite collapses the desktop sidebar
and opens Portfolio by keyboard. It checks focus on the active navigation button,
the market, mode and social setting in the URL, and the collapsed state after Back.
Reloading starts with the sidebar expanded.

The 200% keyboard audit waits for Quick Jump to report closed before opening
Attention. On both `243bce3` and the extracted workspace, opening Attention
before Quick Jump's close handler finishes can move focus from the close button
back to the Attention trigger.

Run `node scripts/v9-pr10-qa.mjs` against the same production server for initial score request counts, market and lens comparison, retry, the Home alias and offline reading. The offline scenario allows the service worker and checks the fallback and its exact cache contents after reload.

Run `node scripts/v9-enhancements-qa.mjs --accessibility` for the PR-10 keyboard and chart audit. It uses native Chromium zoom from a 1280px viewport. At 200%, verify mobile navigation, visible keyboard focus, and return focus from Quick Jump, Attention, Quick Peek and glossary controls. The chart checks cover dated Market and Fear & Greed readings, price and same-date peer returns, annual financial tables, and factor cells with missing assessments. Inspect screen-reader announcements separately from the browser accessibility tree.

For a manual NVDA pass in Chromium, focus each history slider and use Home, End and the arrow keys. Use NVDA+Tab to repeat the focused date, value and any unavailable state. In Research, turn on a peer overlay and try a date without a matching peer observation. Expand **View chart data** in Annual Financials, then use `T` and Down Arrow in browse mode to read its captions, fiscal dates and cells. In Factor exposure, use Ctrl+Alt+arrow keys from a populated cell to check the holding, factor, evidence date in the detail, and an empty cell. Open Quick Jump, move to the next result and press Escape to test the edit field, result announcement and focus return. PR-10 exercised these readings with portable NVDA 2026.3.1 on isolated local fixtures, including an unavailable free-cash-flow cell and an unmatched holding with no factor assessment.

The 200% keyboard retest confirmed that Quick Peek contains focus and restores its opener, Attention focuses its close control, and Quick Jump exposes the selected result. The chart retest confirmed date-matched peer returns, a data table for each Annual Financials mode, and row and column identities for unassessed factor cells.

After integrating the parallel roadmap changes, repeat the zero-score request checks on PR-6's Portfolio planning tabs, PR-7's Research Compare and Watchlist outcomes, and PR-9's embedded Learn tracks and glossary index. Recheck PR-7 peer returns and PR-9 palette-to-glossary keyboard focus at 200% zoom.

Run `node scripts/v9-pr2-overview-qa.mjs` to check responsive Research navigation.
Check the full desktop strip and the sticky compact row after scrolling.
Keep More available in the single-column layout through 1023px, including for guests.
At 320px check Overview and Technicals, and at 375px check Financials too for
equities. Open **More** and verify the active section, owner links, ETF exclusions,
keyboard selection, Escape, focus return and unchanged scroll position. Rotate
with the sheet open and check that the scroll position holds in landscape and
back in portrait. Reload Valuation and check its name with the sheet closed.
At 320px switch all three Annual Financials modes without horizontal page scrolling.
Only Quick Tickers should scroll sideways above the cards.

Run `node scripts/v9-research-ports-qa.mjs` against the same local server for the
Research ports. Check the six-stock sidebar preview against a larger watchlist, owner
review links, guest filters, company-name search and direct ticker entry. Check
the **Search** button on desktop and the **Search stocks** icon through 600px.
Confirm Enter and the button use the selected market, and that the quote,
earnings and refresh action remain readable on a 320px phone. Selecting
a result must retain its market and stay in V9. Check guest note recovery after
switching stock and reloading, including a stock that has never been saved. Confirm
that a guest can keep a draft after a second tab saves the stock, and that a later
edit in that tab still requires another conflict check. Reading and recovering
notes must cause no owner writes. Open Chart & technicals and
Financials & valuation, exercise an optional benchmark, and check a missing quote
observation against a known retrieval time in Sources & coverage. Use fixture data
for both US and MY so these checks never need production records.

On V9 Research Overview the owner can choose the earliest or latest retained completed
review in **Chart baseline**. The selected range defines coverage. The first closing
date on or after the UTC review date supplies the baseline. Earlier reviews and
invalid baseline closes are unavailable. With a peer overlay, the first common
observed close on or after the review supplies zero for every compared series.
The view discloses any shift from the first trading close and excludes peers that
lack adequate overlap. Switching listings resets the selection. Run
`node scripts/harness/peer-overlay-regression.mjs` for the date and return
calculations and `node scripts/v9-research-ports-qa.mjs --review-anchor-only`
against a local server for the owner flow and zero-write assertion.

On V9 Research Overview, **Largest closing decline** uses only the stock's daily
closes in the selected window. For each close, the chart measures the percentage
drop from the highest preceding close in that window. The largest drop wins,
with ties going to the earliest peak, then the earliest trough.
Recovery is the first observed close after that
trough at or above the peak. Missing sessions are never interpolated.
Run `node scripts/v9-research-ports-qa.mjs --closing-decline-only` against the
local production server via `SIGNAL_QA_URL` for the rendered markers, dates,
range changes and chart interactions. The research reading harness also covers
tied declines, sparse dates and a trough at zero.

Run `node scripts/v9-pr7-qa.mjs review-confirmation` against the local production
server for single-stock review saves. After a failed save, retry and verify one
new history entry. The existing live region should show **Review saved** after
the editor closes. Starting another edit or changing the market or listing clears
the confirmation. The classic Research editor is covered by `scripts/research-provenance-qa.mjs`.

The Research ports suite also covers the owner’s weekly session in Watchlist. Open **Due this week**
and choose **Start weekly review**. Each listing opens its **Then vs now** comparison
and review editor in the displayed order. **Save and continue** completes the
current week's appointment unless the owner enters another date in Decision.
An age-based review keeps an appointment scheduled beyond this week.
A failed save keeps the current step and draft available for retry.
Check that **Skip for now** and **Finish** return unsaved listings to the due list
without a write. Include the same symbol in two markets and check the saved market
and revision in the request. A failed current-data read offers a retry or a review
without that reading. Use `--weekly-only` for a focused rerun.

For PR-53, check the recap after a failed save, a successful retry, a skip and
an early finish. Count remaining due listings from the session's original queue
using their current schedules. Verify the skipped listing's market and Review
destination, the Watchlist Insights link, and a fresh count on the next session.
In Decision, open **Optional decision tracking** and apply the day-after-earnings
preset. Check the estimated event date and the next UTC calendar day across a
year boundary. Cancel and reopen to confirm the original schedule, then save an
explicit selection. Check missing US coverage, unsupported MY coverage and guest access.

For the intraday timeline, the full harness includes
`node scripts/harness/signal-intraday-reader-regression.mjs`. Verify recording separately
with `node scripts/harness/market-intraday-storage.mjs` against disposable local PostgreSQL.
If its binaries are outside PATH, set `SIGNAL_TEST_PG_BIN` to the PostgreSQL bin directory.
The browser suite covers the Home alias and Market Pulse → Today. Use the actual storage
test for write ordering and deduplication. Browser response fixtures only exercise presentation.

For the Latest Market Brief (E28), run lint, full harness, build and post-build
typecheck. `market-brief-regression.mjs` in the harness uses the real scorer and
reconciler for eligibility, provenance, mode-correct change direction and immutable
selection. Run `node scripts/market-brief-qa.mjs` against one owned production server
at `SIGNAL_QA_URL` (default `http://127.0.0.1:3000`), plus affected Market display,
phone-section and presentation suites. Inspect light/dark 1280/768/375/320px evidence
under `.tmp/market-brief/`; review intended Market visual changes before updating
platform-specific baselines. Fixture proof does not establish live provider health.

For L4/W1 Watchlist sorting and review queue, run lint, full harness, production build
and post-build typecheck. Run `node scripts/watchlist-review-qa.mjs` on the single owned
production server at `SIGNAL_QA_URL=http://127.0.0.1:3000`; `--before` captures the former
populated list. Owner US/MY and guest fixtures cover saved/symbol/review ordering,
search/market combinations, overdue/today/upcoming/absent schedules, refresh, empty and
failed/loading states, keyboard and exact new-tab review links. They reject writes and
quote fan-out; unavailable price sorts are disabled rather than given synthetic values.
Light/dark captures and control/row geometry cover 1280/768/375/320px. Evidence is in
`.tmp/watchlist-review/`. Review the before/after screenshots; do not update visual goldens.
`scripts/harness/watchlist-review-regression.ts` protects current UTC week boundaries,
Calendar/R2 age semantics, invalid dates, deterministic ties and immutable calculations.
Run the affected due-review, display, presentation, unsaved/guest and Holdings suites,
plus `npm run qa:visual`. Use the same disposable owner secret for server and guest QA.
Fixtures establish local workflow/request/storage behavior, not live provider or deployment
proof. Price magnitude sorting cannot be exercised without a future Watchlist quote contract.

For L2/T2/T3 data-gap clarity, run lint, the full harness, production build and
post-build typecheck. Set `SIGNAL_QA_URL=http://127.0.0.1:3000` for all commands
against one owned production server (the earnings script otherwise defaults to port 3113).
Run `node scripts/v8-data-gaps-qa.mjs`,
`node scripts/market-mobile-sections-qa.mjs`, `node scripts/v8-display-qa.mjs`,
and `node scripts/research-earnings-qa.mjs`. Use the existing V8.1 presentation,
unsaved Research and visual comparison suites for affected shared consumers.
The focused gap fixtures check MY/US coverage, owner/guest reading, missing versus
partial/zero/growth financials, historical capability/error states and keyboard access
to retained details. Screenshots and geometry cover light/dark desktop and phone widths.
Evidence lives in `.tmp/v8-data-gaps/`, `.tmp/market-mobile-sections/`, and
`.tmp/display-clarity/`. Fixtures establish local UI behavior, not provider health or
deployment. Review screenshots before changing any platform-specific visual baseline.

For R2 Then vs now, run `node scripts/research-due-review-qa.mjs` against one owned
production server (`SIGNAL_QA_URL`, default `http://127.0.0.1:3213`). Owner/guest fixtures
cover due/overdue/not-due and independent stale deadlines, missing history/price/currency,
current reading gaps, exact US/MY review handoffs, draft preservation, visit dismissal,
stock switching and keyboard use. Light/dark geometry and screenshots cover
1280/768/375/320px, including long-thesis disclosure; artifacts live in `.tmp/research-due-review/`.
`--scenario=guest-suites` reuses the guest workspace/recovery matrices in the same browser
process when those paths need verification. The local unsaved suite also runs those matrices.
Fixtures verify read-only UI/storage/request behavior, not live-provider data or deployment.
`scripts/harness/due-review-regression.ts` runs within the Research harness and protects
UTC boundaries, immutable snapshot selection, legacy gaps and calculation purity.

For R3 earnings tickets, run `node scripts/research-earnings-qa.mjs` against the owned
production server at `SIGNAL_QA_URL`. The isolated browser fixtures cover the selected
US symbol, unsaved and owner reading, exact read-only Calendar POST payloads, missing
and failed data, identity mismatches, rapid switching, unconfirmed dates, unknown times,
Malaysia's unavailable coverage, keyboard new-tab handoff and the selected Calendar day.
Light/dark geometry and screenshots cover 1280/768/375/320px. Evidence lives under
`.tmp/research-earnings/`. The harness executes the real Calendar route with isolated
providers in `earnings-ticket-regression.mjs`, including bounded scans and UTC dates.
Run lint, full harness, production build and post-build typecheck. These fixtures do not
establish live Nasdaq availability, issuer confirmation, or deployment.

For G8 shared V8 primitives, run lint, build, post-build typecheck and the full harness.
Against one owned production server on port 3000, run `market-mobile-sections-qa.mjs`,
`research-holdings-qa.mjs`, `research-tabs-qa.mjs`, `research-unsaved-qa.mjs`,
`v81-ui-qa.mjs`, `v81-presentation-qa.mjs` and `npm run qa:visual`. These existing matrices
cover phone disclosures, automatic Research Home versus manual Market investigation tabs,
pressed controls, empty/loading/error states, retained dates, panel associations, responsive
geometry and request safety. Authenticated fixtures require matching disposable server
`OWNER_ACCESS_SECRET` and test `SIGNAL_QA_OWNER_SECRET` values of at least 32 visible ASCII
characters, with the documented placeholder DB URL. No real owner records or provider
credentials are needed. Inspect fresh screenshots against G7's Windows baselines locally.
Use the pinned container for any local Linux comparison. Do not update either
set of baselines for a behavior-preserving extraction. The API and ownership
contract is in `DESIGN.md`.

For G7 screenshot regression checks, run `npm run qa:visual` against the owned
production server on port 3000. Twenty fixture images cover Market, Research,
Holdings, Settings and glossary at desktop/phone in light/dark. See
[Visual comparisons](VISUAL_CHECKS.md) for the Windows and pinned Linux baselines,
local diff artifacts, and explicit baseline review and update.

For G6/E22 route retirement, run `npm run qa:legacy-routes` against the owned production
server after build and post-build typecheck. Set `SIGNAL_QA_URL` to the owned loopback origin if port 3000 is busy. The suite intercepts application APIs
with fixtures and checks all twelve aliases plus root, raw HTTP 307s, duplicate/unknown
parameters, fragments, back/history, explicit MY, the actual Today client-router round trip,
and canonical portfolio import/Queue actions. In advanced Calendar, check that a saved-list
failure leaves the schedule at full width and retry preserves the selected range.
The route and shared component import checks also run in `npm run harness`.
Navigation checks cover 1280/768/375px, keyboard/focus, current-view semantics, target geometry,
and rendered/middle-click fragment destinations after an in-page evidence jump.
Run affected Settings and provenance checks, and `qa:market` for retained Market tools.
Historical V7 interaction suites now target `/market/tools` and advanced `/research`;
their old-alias assertions expect redirects. Run `npm run qa:legacy-routes` only once.
`v8-version-navigation-qa.mjs` is a compatibility alias for that same suite.
See [LEGACY_ROUTE_RETIREMENT.md](LEGACY_ROUTE_RETIREMENT.md) for coverage and
the explicit boundary between retiring aliases and migrating advanced jobs.

For G5/E21 first visit, run `npm run qa:v8-first-visit` against the owned production
server at `SIGNAL_QA_URL` (default `http://127.0.0.1:3000`). One Chromium process covers
first entry, skip/reload/resume, guest/owner explicit Save, failure/retry, saved-stock
acknowledgement, unavailable/mismatched reading, corrupt/blocked storage, Settings restart
with dirty notes, cross-tab state and delayed-Save restart. Light/dark keyboard and geometry
checks cover 1280/768/375/320px. Use `-- --scenario=<name>` for focused reruns. Evidence is
in `.tmp/v8-first-visit/`. The harness includes `v8-first-visit-regression.mjs`
for schema privacy, guarded writes, subscriptions,
skip/restart/clear races and numeric bounds. Fixtures prove local UI/storage/request
boundaries, not live-provider availability or deployment.

For G4 shared V8 Settings, run `npm run qa:v8-settings` against the owned production server
(`SIGNAL_QA_URL`, default `http://127.0.0.1:3000`). Its fixture scenarios cover first-request
preference hydration and explicit URL precedence, corrupt/blocked storage, explicit saving,
theme, draft-preserving modal interaction, saved-only export, confirmed guest clear, isolation,
and safe owner unlock links at 1280/768/375/320px in light and dark. Artifacts are saved under
`.tmp/v8-settings/`. The harness includes preference contract and guest-clear
rollback/queued-write regressions. The affected Learn, metric-link, Research
reading/unsaved and theme suites open Settings to change theme or manage guest data. Fixtures
establish local UI/storage behavior only, not live providers or deployment.

For E18 read-only V8 Holdings, run `node scripts/research-holdings-qa.mjs` against one owned
production server (`SIGNAL_QA_URL`, default `http://127.0.0.1:3000`). Local API/storage fixtures
cover guest and owner research matches, USD/MYR costs and cash, missing quotes, empty/invalid/
unavailable storage, watchlist loading/failure and external snapshot refresh. The light/dark
1280/768/375/320px matrix checks keyboard tabs, overflow and stock handoffs. Holdings never
writes its snapshot or requests a quote. Evidence is saved in `.tmp/research-holdings/`;
`--before` captures the previous home.
This proves local UI behavior, not deployment.
Retained-cash scenarios use the real import/merge helpers: a newer holdings-only import must
keep a single older cash account's source and import date visible through reload. Cases also
cover the same source label with an older import time, zero cash, and USD/MYR balances under
one account, while a genuinely shared source remains compact.

For G2 metric-to-Learn handoffs and G3 shared definitions, run `node scripts/learn-metric-links-qa.mjs` against one owned
production server (`SIGNAL_QA_URL`, default `http://127.0.0.1:3000`). The controlled API fixtures
exercise five metric destinations, new-tab isolation, allowlisted concept URLs, lesson navigation,
reload/history, existing course progress, and the V8 theme at 1280/768/375/320px. `--before`
captures the earlier screens; `--scenario=boundary` runs the focused desktop/light flow.
The NAAIM handoff uses the Market demo, where that historical indicator remains visible.
The current Market scenario selector excludes the retired input.
Screenshots and console/request evidence live in `.tmp/learn-metric-links/`. This verifies local
UI behavior, not provider health or deployment. Saved research and scoring remain untouched.
`npm run qa:learn-metric-links` is the package command for this local suite. The existing
four Learn QA suites use the V8 theme radios and continue to cover each course's progress.
G3 adds tap/focus, Tab/Escape/Close/outside dismissal, single-popover behavior, viewport bounds,
repeated definitions in peers/chart/history and Market/demo labels, and unchanged research storage.
Market metric buttons show the definition before the explicit View indicator action. Native
select options and accounting summaries keep their original control semantics; glossary controls
sit beside the selected metric or inside the opened disclosure. The five supported metrics and
exact vocabulary boundary are documented in DESIGN.md.

For L1 Market phone disclosures, run `node scripts/market-mobile-sections-qa.mjs` against one
owned production server (`SIGNAL_QA_URL`, default `http://127.0.0.1:3000`). The US/MY light/dark
matrix covers 1280/768/375/320px, summaries, keyboard toggles, investigation handoffs, resize and
reload, focused desktop-to-phone controls, data gaps, exposure loading/error/empty/saved states,
valid unmapped versus failed/malformed classifications, numeric summaries, overflow and request safety.
Use `--before` for baseline captures, or `--scenario=core` and the named boundary scenarios in
the script for focused reruns. Evidence goes to `.tmp/market-mobile-sections/`. All API responses
are controlled local fixtures; this establishes UI behavior, not live-provider or deployment health.

For L3 stock-page tab navigation, run `node scripts/research-tabs-qa.mjs` against one owned
production server (`SIGNAL_QA_URL`, default `http://127.0.0.1:3000`). The local read-only fixture
matrix covers 1280/768/375/320px, light/dark, six public and eight saved-stock Advanced tabs,
scroll controls, keyboard/URL/history restoration, resizing, panel association and overflow.
Scroll controls must cause no selection, API or saved-record changes. Geometry, screenshots
and console/request evidence are saved in `.tmp/research-tabs/after/`; `--before` captures the
old tab strip without expecting the new controls. This is local UI proof, not live-provider
or deployment verification.

For the V8 Overview chart's R1 measurement, run `node scripts/research-reading-qa.mjs`
against one owned production server (`SIGNAL_QA_URL`, default `http://127.0.0.1:3000`).
The same Chromium session covers normal inspection, forward/reverse drag, two-tap touch,
Shift + arrows, clear/Escape/outside, range/snapshot/reload resets, currency, sparse/flat/zero/
single/empty history, and no extra API calls. The 1280/768/375/320px matrix records span and
readout geometry, console/request failures, and fresh light/dark measurement screenshots at
1280/768/375px in `.tmp/research-reading/after/`. Fixtures intercept all API reads and reject
mutations; this proves local interaction, not live provider availability or deployment.
The harness includes chronological span arithmetic and invalid-input checks in
`scripts/harness/research-reading-regression.mjs`.

For V8 Financials grouping and the public Chart & technicals tab, run
`node scripts/research-chart-v8-qa.mjs` against one owned production server
(`SIGNAL_QA_URL`, default `http://127.0.0.1:3000`). The browser matrix uses labelled
provider/owner fixtures to check lazy chart loading, chart controls, grouped
Financials, error/retry and empty/incorrect-identity responses, URL/tab keyboard
behaviour, stale selection, and guest/owner note separation. Fresh guest contexts
then read real AAPL/US and 5347/MY provider data without API interception. Public
chart payloads and screenshots are saved under `.tmp/chart-real-data/`; fixture
results are under `.tmp/research-chart-v8-qa/`. No real owner records are used.
The chart uses the existing indicator calculation and renderer; missing history
remains unavailable and shorter snapshot history stays visible when the extended
history request fails. A chart read never saves a security or note.
For a capture-only Financials follow-up, set `SIGNAL_QA_FINANCIALS_ONLY=1` with
the same command. This checks populated synthetic cards and real-provider states
at 1440/390px, with labels positioned below the sticky tabs.

Guest recovery and saved-only export checks run inside `research-unsaved-qa.mjs`
using `guest-recovery-qa.mjs`, the same Chromium process and local server. The
1440/1280/768/390/375px matrix covers export cancel/continue, explicit restore,
save/discard, closed-page recovery, owner isolation, stale-save conflicts,
quota errors, clear, and Basic-view social/news request toggles. Evidence is in
`.tmp/guest-recovery/`. These are controlled API fixtures with real browser
storage and downloads, not live provider or deployment proof.

Guest draft backups use separate `signal.guest-research.v1.draft.<guestId>.<id>`
local-storage keys, bounded to 200 versions and 1 MB total. Each editor has its
own version; recovery preserves the original expected-note baseline. Restoring
does not save a note or merge with owner data. Clearing guest research also
clears backups. Saved-only export warns when open or recoverable drafts exist.
Browser storage remains device/profile/site-specific and can be cleared or blocked.

For MY news and dated ordinary-share changes, run `node scripts/my-data-quality-qa.mjs`
against an owned production server (`SIGNAL_QA_URL`, default `http://127.0.0.1:3101`).
It requires real Yahoo responses for Tenaga, Maybank and Petronas Chemicals, verifies
the exact market-cap arithmetic, and captures Research at 1440/1280/768/390/375px.
The missing-share and Market eligibility states are explicitly labelled browser
fixtures. Artifacts, public provider payloads and the scenario ledger are saved in
`.tmp/my-data-quality/`; no owner records are read or written. Run the existing
Research reading, display, V8.1 presentation and unsaved/guest matrices alongside it.
The repository harness covers MY publication-date eligibility, normalization,
source counts and unavailable states, plus dated-share parsing and split rejection.

The same `research-unsaved-qa.mjs` browser process also runs `guest-workspace-qa.mjs`
at 1440×1000 and 390×844. It checks local persistence, separate browser profiles,
cross-tab draft conflicts, export, quota/corrupt-storage states, confirmed clear,
and guest/owner separation. Set the local server's `OWNER_ACCESS_SECRET` and the
test process's `SIGNAL_QA_OWNER_SECRET` to the same disposable test value to exercise
real signed owner-session cookies and unauthorized private-route requests. Provider
and owner-record reads use labelled test fixtures; no real saved records are changed.
Guest evidence is saved in `.tmp/guest-workspace/`. The harness runs storage validation
and Market source/publication metadata regressions as well.
Run `node scripts/market-coverage-qa.mjs` for the focused US/MY coverage and source-detail
check at 1440, 390 and 375px. It asserts that the legend stays beside the ring, checks
source/publication explanations, and saves screenshots in `.tmp/market-coverage/`.

For current-assessment and unsaved Research changes, run `node scripts/research-unsaved-qa.mjs`
against an owned local production server (`SIGNAL_QA_URL`, default port 3101). The synthetic
API matrix covers 1280px, 768px and 375px, US/Malaysia unsaved readings, explicit save/error/retry,
rapid selection, partial/missing/old/unsupported data, changed/unchanged refresh evidence,
visible limitations, Market summary keyboard inspection, control geometry and overflow.
Evidence is saved under `.tmp/current-assessment/browser/`. The local fixture matrix uses
a placeholder DB URL and requires no secrets. Live providers and the database are verified
separately.
Live US fundamentals still require the operator's valid `SEC_USER_AGENT` configuration.

The same matrix checks delayed/failed saved-list reads for ticker-only legacy links, exact
saved-market resolution, explicit-market precedence, unresolved-market choice, canonical URL
reloads, and newer selections plus Back/Forward while saved records arrive. It asserts that
ambiguous links never issue a guessed US provider request. The harness also renders the actual
Market assessment in momentum and contrarian modes via
`node scripts/harness/market-assessment-regression.mjs` to keep score explanations mode-specific.
It also parses real route-shaped payloads before rendering the Market headline: unavailable
previous scores must not produce a ghost pin or accessible prior-score claim, even when a
reported delta exists. Supplied zero/boundary scores and unchanged comparisons stay distinct.

The harness also verifies price-unit formatting, preservation of currency in new review
snapshots, and explicit missing currency for legacy records via
`node scripts/harness/research-currency-regression.mjs`. This also executes the real PATCH,
parser and store against isolated SQL to reject new/changed plan prices without currency
and removal of a known currency while prices remain. Unchanged legacy plans remain savable,
but unknown or mismatched cost currencies never produce performance. Mixed-case user codes
normalize to uppercase; explicit provider minor units such as GBp retain their scale.
The existing Research provenance browser matrix also verifies unknown-currency performance,
mixed-case compatibility, and repeated invalid Saves after clearing a known currency at
1280/768/375px. Run the currency and Market headline regressions and the affected browser
matrices locally. Market and Research read fixtures assert independent reads
start together and snapshot writes still wait for their inputs.
For live-watchlist changes, verify slow loading, failed-read retry, an empty saved list,
archived exclusions and a deep-linked selected ticker without any demo securities appearing.

```powershell
npm run lint
npm run typecheck
npm run harness
```

`npm run harness` already runs the research regression suite. Use `npm run test:research` separately only for focused research iteration; do not add it after `npm run harness` or run both against the same task in parallel. Research compilation uses a unique `.tmp/research-tests/<run-id>/` directory so separately invoked runs cannot remove each other's artifacts.

For docs-only or harness-metadata changes, `npm run harness` is the minimum proof. Run the full standard set when TypeScript, routes, shared contracts, or runtime behavior changed.

### Point-in-time outcome fixtures

`npm run test:research` and `npm run harness` run the
[offline outcome checks](../scripts/harness/forward-validation-regression.ts).
They use synthetic schedules, receipts and prices only. The older approval covered
the six-input model. The four-input [E4-v220-1 proposal](FORWARD_VALIDATION_V220.md)
still requires approval at a named commit, permitted source and benchmark access,
deployment parity and an excluded multi-window trial. These tests authorize no collection.

- [Score replay](../scripts/harness/forward-score.ts) uses the US standard scorer with both
  social providers. It checks dated inputs, receipt and item clocks, provider failures and
  discrepancies against the supplied score. Agreement measures indicator alignment.
  One terminal attempt per completed weekday window is modelled for a single fixture
  interval. The four existing Market calibration zones are provisional groupings.
  At 20 resolved observations per zone and horizon, compare the median and positive
  frequency with individual outcomes across all scores in the same interval and horizon.
  Periods overlap. Full-input selection limits interpretation. Price returns exclude
  distributions and costs. The display floor establishes no predictive accuracy.
- [Session and ranking checks](../scripts/harness/forward-outcomes.ts) require an explicit
  calendar fragment and the first close strictly after commitment. Add 7 or 30 New York
  calendar dates and roll through explicit closures only. Missing bars never move the
  endpoints. Unknown calendar coverage is counted separately from mature unresolved
  prices. Trending and Early trends retain their recorded ranks. A same-session VOO
  comparison is an illustrative diagnostic only. Recovery remains unranked.

The fixtures assume the declared units, provider contributions, receipt references,
calendar and price basis. They cannot verify originals, rights, live provider health,
correction history or a registered cohort. Historical calibration, current-quote
comparisons and paper decisions remain separate.

## QA Lane Selection

Use the smallest lane that proves the change:

- `LIGHT`: docs, scripts, package scripts, harness metadata, or other tooling-only changes. Inspect the diff, run the relevant syntax/lint check, execute the targeted command, and run `npm run harness` when repo guidance or harness files change. Skip the full build and visual reviewer unless application behavior changed.
- `UI-LIGHT`: isolated non-shared UI changes. Run one browser session at a representative desktop and mobile width, including overflow, the changed interaction, and console/request checks. Use the targeted header command for shared-header assertions.
- `STANDARD`: shared components, multiple routes, responsive layout, API or async state, persistence, or visual-reference work. Run the complete affected browser matrix and the standard verification set.

After a failure, rerun the failed scenario plus one smoke check. Rerun the complete affected matrix only when shared behavior or the verification tooling itself changed. Escalate rather than weakening checks when authentication, authorization, security, payments, persistence, or external contracts are involved.

## Build Verification

Run this before completing framework, route, dependency, or deployment-related changes:

```powershell
npm run build
```

The root layout uses bundled Source Sans 3 and Roboto Mono variable WOFF2 files via
`next/font/local`; builds must not require Google Fonts. Provenance, font versions and
SIL licenses are in `src/app/fonts/README.md`. For font changes, compare loaded text
metrics at each supported weight and fresh Market/Research screenshots at
1280/768/375px. Check that font requests are same-origin and successful, no Google
Fonts requests occur, and claim disclosures and controls retain their geometry.
An empty `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` module may be used for a local build
check: any remaining Google-font loader invocation then fails instead of fetching.
This is a test-process override, not deployment configuration.

## Browser Verification

For UI changes:

```powershell
npm run dev
```

Then open `http://localhost:3000` and check:

- dashboard loads without runtime console errors
- market toggle still changes the signal request
- mode toggle still changes interpretation
- social toggle still affects the signal request
- desktop and mobile layouts do not overlap text or controls

V9 and V10 stream the dashboard while the server reads the latest observed score
and history. Verify the saved score, chart and archive timestamp with a fresh browser
and a delayed live response. A failed refresh must keep the matching saved record
visible. Changing views keeps workspace navigation mounted. After `domcontentloaded`, server markup can
be visible before React hydrates it, and a hidden streamed copy can briefly sit
beside it. Before typing, filling, pressing shortcuts or counting elements, wait
for the target to hydrate (see `waitForHydration` in
`scripts/learn-metric-links-qa.mjs`) and scope test-id lookups to visible
elements. To reproduce slower hydration locally, use Chromium CPU throttling
(`Emulation.setCPUThrottlingRate` at 4x).

### Reproducible Performance Baseline

#### V10 cold Market regression

Use a dedicated loopback port and the PR-52 saved Market preload. Leave
`SIGNAL_QA_SLOW_ARCHIVE` unset. In a disposable shell run

```powershell
$env:DATABASE_URL = 'postgresql://fixture:fixture@db.market-brief.invalid/signal'
npm run build
node --require ./scripts/market-brief-saved-fixture.cjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 41957
```

In another shell, collect a baseline and then repeat against the candidate
build on the same machine. Run one benchmark at a time. Choose the allowed
median increase in milliseconds before comparing. The example uses 100 ms.

```powershell
npm run qa:performance -- --v10-cold --base-url http://127.0.0.1:41957 --runs 5 --output-dir .tmp/cold-before
npm run qa:performance -- --v10-cold --base-url http://127.0.0.1:41957 --runs 5 --compare .tmp/cold-before/report.json --tolerance-ms 100 --output-dir .tmp/cold-after
```

Each round opens six fresh Chromium contexts. Desktop (1280 × 900) and touch
mobile (375 × 812) each exercise a miss, a primed hit and an older hit requiring
one bypass. The proxy uses the real score route with isolated providers and SQL,
adds 25 ms for hits and 600 ms otherwise, and dates the recovery hit before the
saved record. The current response includes 366 daily observations.
The page uses US Momentum with social off to match the preload.
These timings cannot be compared directly with deployed V10.2.1 network timings.

`report.json` records milliseconds from navigation to the painted Market sentiment
panel, first visible dated score, current dated score, first rendered chart and
current chart with matching date and score. The miss must show the saved reading.
The shift sum excludes recent input and includes 500 ms after the current chart.
This measurement covers initial load only. A sum above 0.1,
horizontal overflow, missing milestones, wrong cache sequence, browser errors or
refresh failures fail the command. The default deadline is 60 seconds per visit.
Failed visits retain their partial readings and HTTP/cache sequence and are
excluded from the per-device, per-profile medians and ranges. Comparison requires
matching fixture, browser version, run count and timeout and a failure-free baseline.

#### V10 workspace profiles

For the V10 workspace run the following against a local production build with
an isolated database and no saved market pulses. Use the same server settings,
hardware and fixture script for both builds. Run one benchmark at a time.

```powershell
npm run qa:performance -- --v10-fixture --base-url http://127.0.0.1:3000 --runs 5
```

This option uses a temporary loopback proxy. The browser reads real Next documents
and assets, including the root redirect for Market. API responses use local fixtures.
Cold means a fresh browser with 600 ms of simulated primary response time and, for
Discover, a further 900 ms until the complete stream frame. Warm means a fresh browser
with a 25 ms response. Repeat reopens the same URL in that warm browser with its HTTP
cache enabled. These profiles model data latency and do not establish live cache hits.
Desktop runs at 1280 × 900. The 375 × 812 profile uses 4× CPU slowdown, 80 ms latency
and 500,000 bytes/s down. Use `--no-throttle` for desktop only or `--route discover`,
`--route market` or `--route research` for one view.

Compare medians and ranges in `.tmp/signal-performance/<timestamp>/report.json`.
`first` measures a readable rank with price and score above the footer, the matching
US score with snapshot date, or a dated AAPL quote in USD. `settled` additionally
requires completed earnings checks, the score chart or the price chart and assessment.
Request counts and transfers cover the period through that milestone. A missing
reading, wrong score, duplicate primary request or page error fails the run.
Use the PR-38b slow provider fixture described above to check the real server stream separately.

`node scripts/harness/workspace-read-regression.mjs` checks the effective market,
source and listing, excluded views, one-time handoff, competing reads, cancellation
and the deadline for a completed stream that stays open. It runs in `npm run harness`.
In the browser, switch from Market to Discover to Research. Check for one primary
read per selection while chunks load, then check that reselecting the active view
does not send another request. Open and dismiss the Daily Brief while its detailed
content is delayed. Check offline help and the saved-to-live score transition separately.

For V10 Discover, check that the initial placeholder, ranked rows and completed scan
share one layout. Test delayed earnings, refresh with older rows retained, first-load
failure, retry and failure after success. Verify one completed history write, visible
financial gaps by Quality, row preview from the price, keyboard focus return and
independent Save, Compare and Research controls. Check V9 separately as described above.

For shared route, bundle, or request-hydration performance work, build the
production app, start one owned production server, and run:

```powershell
npm run qa:performance -- --base-url http://127.0.0.1:3000
```

The probe uses two cold Chromium contexts per route, disables browser and
service-worker caches, applies the same bounded 3G-like network and 4x CPU
profile, and records JavaScript transfer, request count, API request paths,
opposite-route prefetches, LCP, and same-origin request failures. Evidence is
written under `.tmp/signal-performance/<timestamp>/report.json`.

The routes include `/main-v8`, `/research-v8?ticker=AAPL&market=US`, V9 Market Pulse, and V9 Stock Research.
Use `--v9-fixture` for a deterministic local run of both V9 entries. It records time to the first visible market score or stock quote and the number of score requests.
Use `--route research` to isolate the classic Research
read path. In addition to LCP, the report records validated saved-selection readiness, provider
settlement, available-quote readiness, API durations/statuses, and `Server-Timing`/application-cache
headers. A missing quote remains null, not a successful price measurement. Navigation output keeps
`responseStart` and `finalResponseHeadersStart` separately; early response headers may be interim.
Empty/invalid data or a missed readiness deadline is reported as a failed performance scenario.

For a production-build browser check without database or provider access:

```powershell
node scripts/performance-baseline.mjs --research-fixture --no-throttle --runs 5
node scripts/research-read-qa.mjs
```

Both require an already verified local server at `http://127.0.0.1:3000` (the performance probe
accepts `--base-url`; read QA accepts `SIGNAL_QA_URL`). Fixture mode intercepts all API traffic,
executes the real Research read handler against synthetic SQL rows, and blocks other API calls.
`--baseline-schema` allows the old handler's DDL only inside that SQL spy when measuring an old
checkout; it never executes database DDL. The harness includes a zero-DDL, output and error
regression via `scripts/harness/research-read-regression.mjs`.

Capture the instrumented baseline before removing schema calls, then compare with the same UI
build, fixtures, viewport, runs and throttle settings. Fixture timings establish local behavior,
not database latency or production improvement. Real before/after latency needs the same approved
environment and database, sufficient repetitions, and explicit cache/provider conditions. The old
watchlist GET executes schema statements and Market GET can persist snapshots: do not run a live
baseline under a no-migrations/no-writes boundary. Schema preflight and rollout are in `docs/WORKFLOWS.md`.

Use `--no-throttle` only for a separate fast diagnostic. Before/after claims
must use the same build, route data, viewport, cache state, run count, settle
time, and throttle profile. Two baseline runs should remain within 10% for
JavaScript transfer and request count; investigate instability before using
the measurement as an optimization gate.

### Targeted Market QA

`node scripts/harness/market-request-regression.mjs` executes the real score orchestration,
scoring, persistence and route with isolated raw providers, SQL, institutional and calibration
fixtures. It checks all market/mode/social combinations, validation, dependency failures and
cache hit/bypass/shared behavior. The full harness includes this regression.
Scheduled-refresh cases execute the real protected route and require confirmed snapshot writes:
total and partial write failures return unsuccessful target results and HTTP 503, and retries
can recover. Public reads remain usable during storage failure without caching unconfirmed
persistence. Optional history/calibration failures after a successful write must preserve its
confirmation. Fixtures use synthetic providers and SQL, never production credentials or data.

For a behavior-preserving optimization, capture the old instrumented implementation before
editing with `--capture-baseline --output .tmp/market-optimization/before-matrix.json`, then run
the new implementation with `--compare .tmp/market-optimization/before-matrix.json --output
.tmp/market-optimization/after-matrix.json`. Baseline DDL is intercepted by the SQL spy; no
database or provider traffic is permitted. Matched payloads and SQL counts establish behavior
and removed work, not production latency gains. Schema readiness is checked separately using
`node scripts/check-market-schema.mjs`; never invoke the score GET as a read-only preflight.
`--baseline-source <file>` with `--capture-baseline` can execute an archived original `signal.ts`
against the same fixture when validating a revised dataset. Keep the initial baseline evidence
and identify the source revision. The fixture also validates successful payloads with the V8 parser.

For Market V6 hierarchy, score-evidence, responsive layout, or control wiring, use the deterministic one-session check:

```powershell
npm run qa:market
```

By default the command intercepts `/api/signals/v2` with deterministic US and Malaysia fixtures, checks the score-evidence hierarchy at 1280px, 768px, and 375px, exercises market/mode/source controls once, captures the affected score section, and writes a unique report under `.tmp/signal-market-qa/<timestamp>-<pid>/`. It reuses `SIGNAL_QA_URL`, an explicit `--base-url`, or an available local port 3000 server; otherwise it starts port 3107 and stops only that owned process in cleanup.

Use focused scenarios after a failure or for proportionate verification:

```powershell
npm run qa:market -- --scenario score-evidence --viewport 375 --no-screenshots
npm run qa:market -- --scenario controls --no-screenshots
```

Available scenarios are `all`, `score-evidence`, `controls`, and `smoke`. Pass `--full-page` only when the overall page shell is the subject; section captures are the default to avoid full-page stitching artifacts. Pass `--live` for a separate live-data smoke instead of coupling visual assertions to external Reddit, StockTwits, or provider availability.

### V7 Phase 1 Interaction QA

For the approved Market and Research Phase 1 interaction contract, run the consolidated deterministic Chromium check against one owned local server:

```powershell
npm run qa:v7-phase1 -- --base-url http://127.0.0.1:3000
```

The check covers the `1280px`, `768px`, and `375px` light/dark matrix; first-reading evidence and Research handoff; advanced-evidence disclosure and Back restoration; Market pending, success, failure, retry, retained-data, and stale-response states; Research URL, history, hidden-selection, zero-result, partial-quote, saved-view, and mutation-safety behavior; command-palette focus/inert/scroll-lock behavior; reduced motion; rollback-route compatibility; document overflow; request privacy; and fresh screenshots under `.tmp/v7-phase1-interaction-qa/`.

### V7 Phase 2 Interaction QA

For the approved Market score-history explorer, Research chart explorer, and mobile ticker and Chart controls, run the focused deterministic Chromium check against one owned local server:

```powershell
npm run qa:v7-phase2 -- --base-url http://127.0.0.1:3000
```

The check covers the `1280px`, `768px`, and `375px` light/dark matrix; Market range, pointer, keyboard, touch-equivalent, and persistent-readout behavior; Research OHLCV and active-indicator readouts; pointer, keyboard, touch-equivalent, range, setup, indicator, comparison, and anchored-VWAP state; chronological table equivalence; mobile previous/next and picker navigation; URL, reload, unknown-parameter, and Back/Forward restoration; retained short-range data, empty history, provider/history/comparison failure and retry; reduced motion; V6 rollback isolation; request and mutation privacy; document overflow; blocking console/page/request failures; and fresh affected-surface screenshots under `.tmp/v7-phase2-interaction-qa/`.

### V9 Learn and Glossary QA

For embedded Learn and the Glossary, run `node scripts/v9-learn-glossary-qa.mjs`
against the local production server at `SIGNAL_QA_URL`. Check ordinary Track
selection, search and empty results, exact Research and US/MY Market Internals
links, return destinations, and both Learn palettes. From the Research overview,
open the P/E and FCF Yield lessons and the Operating Margin definition. Check the
displayed unit, fiscal period and applicable quote date after reload. Verify that
missing readings retain their status and that returning to the same market and
ticker leaves saved research untouched. Inspect the light and dark
1280/768/375px captures under `.tmp/v9-learn-glossary/`. Run the V9 workspace,
standalone Learn v0.1–v0.4 and metric-link suites against the same server.

### Signal Learn v0.1 QA

For the Learn concept, current-evidence, comparison, historical-replay, commitment, reflection, and mastery loop, run the deterministic responsive check against one owned local server:

```powershell
npm run qa:learn -- --base-url http://127.0.0.1:3000
```

The check covers `1280px`, `768px`, and `375px`; shared navigation; P/E calculation and non-positive EPS handling; current-data provenance and unavailable estimates; two-company comparison without an automatic winner; future-data locking before replay commitment; bounded commitment payloads; immutable original reasoning; reflection and mastery persistence; theme switching; document overflow; and blocking console/page errors. Mocked Research and replay APIs keep the acceptance checks deterministic; live provider availability is not treated as visual proof.

Use `--viewport 768` (or `1280` / `375`) for a focused failed-scenario rerun; omitting it
retains the complete matrix. Failure summaries include the failed checks, last completed check
and blocking error. A bounded viewport screenshot is attempted before browser cleanup even
when `SIGNAL_QA_SCREENSHOTS=0` disables success captures. Find the JSON reports and
screenshots under `.tmp/signal-learn-v0.1-qa/` and `.tmp/signal-learn-v0.2-qa/`.

### Signal Learn domain checks

The Learn v0.2, v0.3 and v0.4 PowerShell domain checks use the TypeScript
compiler installed in the worktree that contains the scripts. If the local
compiler or required types are missing, run `npm ci` in that worktree.

### Signal Learn v0.2 QA

For the business-fundamentals modules, Financials Lab, historical business replay, current-company application, and independent mastery contract, run:

```powershell
npm run qa:learn-v0.2 -- --base-url http://127.0.0.1:3000
```

The check covers `1280px`, `768px`, and `375px`; the nine-module path; statement manipulation; all six Financials Lab views; row explanations; reported, derived, and unavailable labels; formula inputs; income-versus-cash interpretation; structural comparison warnings; server-side future locking; two replay commitments and reflections; current-company application; independent v0.2 persistence; v0.1 reachability; theme switching; overflow; and blocking browser errors. Mocked current Research and replay responses make the behavior deterministic.

The same `--viewport` filter and failure-report/screenshot contract as v0.1 applies.

### Signal Learn v0.3 QA

For the investment-analysis modules, Valuation Lens, Macro Context, unified Research workspace, scenarios, portfolio exposure, append-only journal, point-in-time replay, and current exercise, run:

```powershell
npm run qa:learn-v0.3 -- --base-url http://127.0.0.1:3000
```

The check covers `1280px`, `768px`, and `375px`; all fourteen modules; alternative-metric applicability; earnings/multiple return decomposition; fact/change/interpretation/uncertainty macro framing; linked supporting and contrary evidence; the complete thesis contract; explicit scenario provenance and non-normalized probabilities; opt-in weighted value; factor concentration; immutable journal originals and appended updates across navigation and reload; server-side future locking with macro and event context; the eleven-field current exercise; deterministic reasoning challenges without recommendations; v0.1/v0.2 reachability; theme switching; overflow; and blocking browser errors. Replay responses are mocked for deterministic browser proof; the route regression and build verify the real boundary.

### Signal Learn v0.4 QA

For the short-term trading modules, chart lab, trade construction, sizing, expectancy, candle replay, strategy validation, trade journal, and observe-only current practice, run:

```powershell
npm run qa:learn-v0.4 -- --base-url http://127.0.0.1:3000
```

The check covers `1280px`, `768px`, and `375px`; all sixteen modules; mobile-readable candles and volume; structure classification before reveal; adjustable SMA/EMA and contextual VWAP; momentum and ATR limitations; spread/slippage examples; complete trade construction; immediate size recalculation and long/short stop validation; expectancy independent of win rate; a valid `No Trade` replay commitment; server-side future-candle locking and one-candle advancement; replay state across panels; process-not-P&L debrief; next-bar backtest outputs, costs, drawdown, warnings, and parameter sensitivity; immutable pre-trade journal persistence; observe-only practice; v0.1-v0.3 reachability; theme switching; overflow; and blocking browser errors. Replay responses are mocked for deterministic browser proof; domain regression and production build verify the real timestamp boundary.

### Targeted Header QA

For shared header or responsive navigation changes, use the deterministic one-session check instead of rebuilding an ad hoc browser probe:

```powershell
npm run qa:header
```

The command checks `/start`, `/main-v7`, and `/research` at 1280px, 768px, and 375px. It waits for the header and navigation to be visible after `domcontentloaded`, so it does not wait for unrelated upstream API requests. It measures the shared inner width, bottom hairline, navigation clipping, document overflow, command and theme control target sizes, and toggle behavior, and writes a fresh report plus header captures under `.tmp/signal-header-qa/<timestamp>/`.

The homepage and old aliases redirect through the shared G6 boundary. `npm run qa:legacy-routes`
checks HTTP and browser redirects, retained canonical tools, query/fragment continuity and
Reading view / Advanced tools navigation. The old `v8-version-navigation-qa.mjs` command
forwards to it; no version-picker environment flag is needed. Run `node scripts/v8-connected-qa.mjs`
for connected Market, `node scripts/v8-research-connected-qa.mjs` for saved Research, and
`node scripts/v8-exploration-qa.mjs` for labelled demos. All accept `SIGNAL_QA_URL`; connected
suites require populated existing local read APIs. They intercept boundary cases without
changing saved records and save evidence under `.tmp/`.

Without a local database, run `node scripts/v8-connected-qa.mjs --fixture` for the
connected Market scenarios using isolated readings. Only the default command
verifies the unmocked service. Run `node scripts/v8-history-qa.mjs` for the
five-date replay fixture, including gaps in the indicator inspector. Archived
VIX readings need a matching display name and unit to be comparable.

Set `SIGNAL_QA_URL` or pass `--base-url` when the local server uses another port.

### Targeted Start Guide QA

For the guided daily-start route, run the deterministic responsive check against a local Signal server:

```powershell
npm run qa:start
```

The check intercepts current US market conditions and Discovery with dated fixtures, verifies the score-to-candidate-to-news-to-research sequence, confirms that a prior-day headline is excluded, exercises candidate selection, checks the shared Start navigation state, and captures the page without horizontal overflow at 1280px, 768px, and 375px. Set `SIGNAL_QA_URL` when the server uses another port.

When a failure identifies one affected surface, rerun only that scenario:

```powershell
npm run qa:header -- --route /research --viewport 375
```

Use `--no-screenshots` for a fast assertion-only pass. Same-origin console errors, page errors, failed requests, and HTTP responses remain blocking; aborted cleanup requests and external upstream failures are recorded as non-blocking evidence.

### Targeted Research Calendar QA

Run `node scripts/harness/policy-meetings-regression.mjs` for the maintained policy dates and
30/90-day UTC year-rollover regression. It runs within the Research harness and verifies
historical dates, the revised tentative FOMC schedule, strategy-only meetings, and missing
year/provider coverage without network access. Research continues to fetch the live Fed calendar.

For the Calendar workspace, run the deterministic consolidated check against a local Signal server:

```powershell
npm run qa:research-calendar -- --base-url http://127.0.0.1:3000
```

The command covers direct `/research?workspace=calendar` restoration, 30-day and 90-day range changes, list and compact-calendar presentations, official macro cards and source links, market/ticker/event-type filtering, explicit request failure and retry, degraded earnings coverage, review-workflow and Events-tab destinations, keyboard-operable controls, document overflow, and blocking console/page/request failures at 1280px, 768px, and 375px.

Pass `--theme light` or `--theme dark` for a targeted theme-specific visual run. Use `--screenshot-dir <path>` to keep that run's captures separate from the default temporary screenshot directory.

Use a focused viewport only while iterating on a failure:

```powershell
npm run qa:research-calendar -- --base-url http://127.0.0.1:3000 --viewport 375 --no-screenshots
```

### Targeted Research Picker QA

For the trace-driven Picker journey, deterministic funnel counts, responsive stage layout, and
existing paper-basket boundary, run against a local Signal server:

```powershell
npm run qa:research-picker -- --base-url http://127.0.0.1:3000
```

The command covers setup, loading, selected candidate briefs, confirmed/partial/unconfirmed evidence,
exact saved-policy adjustments, collapsed fixed-reason rejection disclosure, methodology disclosure,
storage-unavailable paper-basket feedback, request failure and retry, no-match state, stage semantics,
selection order, disclosure mutation safety, exact Discovery request count, document overflow,
blocking console/request errors, and shortlist screenshots at
1280px, 768px, and 375px. Use `--viewport 375` only for a focused rerun after a failure.

### Targeted V8 Discover, Peers, Filings and Market Modules QA

For the V8 Discover views (Trending, Early trends, Stock Picker, Calendar, Alerts), the Research Peers and
Filings tabs, and the Market outcomes and exposure map, run against a local Signal server:

```powershell
$env:SIGNAL_QA_URL = 'http://127.0.0.1:3000'; npm run qa:v8-modules
```

The script reads discovery, one snapshot, one quote and the US signal once to seed fixtures, then
pins every asserted value and runs as a guest with browser-local records. It covers deep links,
Leaders first with Contenders on request, holder-filing labels and the collapsed caveat, Early trends stages,
MA50 distance and Top 20 overlap, Picker selection and paper-basket
save/remove, saved and Top 20 earnings, alert selection leaving Discover, default and edited peer
sets with median and rank, SEC filing links and the no-Retry configuration failure, outcome
horizons and the History link, sector normalisation in the exposure map, no owner-route writes,
no browser errors, and document and Discover-tab overflow at 1280px and 375px. Screenshots go to
`.tmp/v8-modules/`.

### Targeted Research Readiness QA

For the ticker-level saved-state readiness strip and its owner navigation, run against a local
Signal server:

```powershell
npm run qa:research-readiness -- --base-url http://127.0.0.1:3000
```

The deterministic command covers the fixed next-gap precedence, collapsed seven-signal detail,
selected-ticker handoff to Evidence and Policy, Valuation/Alerts/Calendar destinations, no Research
mutation, first-viewport placement, document and strip overflow, blocking console/request errors,
and responsive captures at 1280px, 768px, and 375px. Bookmark cases must show `Not
reviewed` in readiness and Policy, preserve explicit next-review schedules, and avoid
a numeric review-age or compliant-review claim before the first authored review.
The mobile case uses 375×812 even when selected with `--viewport 375`. Its next action
must remain inside the first viewport. Views and briefing stay mounted behind a mobile
disclosure; verify Enter/Space access to the existing density controls and briefing,
with pins, workspace navigation and the basic-view return link still visible. Each run
writes its measured action position and semantic results beside the screenshots.

### Targeted Research Continuity QA

For encrypted sync-vault and native-notification boundaries, run:

```powershell
npm run qa:research-continuity -- --base-url http://127.0.0.1:3000
```

The deterministic harness covers ciphertext-only push, mounted-page-only secrets, local pull/decryption, add-only import preview, stale-revision conflict handling, explicit notification permission, risk-only filtering, stable deduplication after reload, disable behavior, settings-service degradation, research mutation safety, document overflow, and blocking console/page/request failures at 1280px, 768px, and 375px.

### Targeted First-Run Setup And Guided Demo QA

For the browser-local setup lifecycle and isolated demonstration boundary, run:

```powershell
npm run qa:first-run -- --base-url http://127.0.0.1:3000
```

The consolidated deterministic check covers a first-ever empty launch, existing Research,
Portfolio, and Queue preservation, owner-backed setup completion, exact add/import/review
destinations, one saved review with a scheduled next review, optional monitoring skip, explicit
setup skip, reload/resume and idempotency, malformed setup recovery, corrupt Portfolio coexistence,
setup-only restart, analytics/request privacy, and document overflow at 1280px, 768px, and 375px.
It also exercises pointer and keyboard demo navigation across Market, Research, and Portfolio,
checks example/not-live labels on every demo panel, proves restart is session-only, and fails if
the demo makes an application API request or writes setup, Portfolio, or Queue state.

### Targeted Structured Thesis-Trigger QA

For structured rule authoring, revision safety, Alerts coverage, Queue handoff, and privacy boundaries, run:

```powershell
npm run qa:research-structured-triggers -- --base-url http://127.0.0.1:3000
```

The deterministic one-session check covers author/save/reload, settings-only payload preservation, stale-revision conflict feedback, matched/unavailable/disabled Alerts states, provider-degraded wording, deterministic per-rule Queue deduplication, browser-analytics privacy, keyboard-reachable controls, blocking console/page/request failures, and document overflow at 1280px, 768px, and 375px.

Use `--viewport 375` only for a focused rerun after a failure.

### Targeted Portfolio Import QA

Run `node scripts/v9-pr1-quotes-qa.mjs` against the local production server at
`SIGNAL_QA_URL` to check owner and guest quote currency handling in V9 Holdings,
Factor exposure and Manage portfolio. The fixtures cover matching, missing and
mismatched quote currencies and verify which listing identities leave the browser.

For the read-only local portfolio import boundary, run:

```powershell
npm run qa:portfolio-import -- --base-url http://127.0.0.1:3000
```

The deterministic one-session check covers empty and restored snapshots, canonical template download, malformed and partial CSV previews, row-level errors, formula-like text display, add-only conflict preview, separately acknowledged exact replacement, explicit save, reload persistence, exact and unmatched research reconciliation, missing market values, actual-versus-planned separation, storage unavailability, keyboard focus, research-mutation safety, document overflow, and blocking console/page/request failures at 1280px, 768px, and 375px. The desktop flow also proves that one deduplicated Queue handoff records only fixed holdings-workflow actions through source return, review start, and completion, with no private portfolio content.

Use `--viewport 375` or `--screenshot-dir <path>` only for a focused rerun after a failure.

### Targeted Portfolio Transaction Import QA

For the browser-local transaction ledger and its privacy boundary, run:

```powershell
npm run qa:portfolio-transactions -- --base-url http://127.0.0.1:3000
```

The deterministic one-session check covers empty and restored ledgers, canonical template download, partial preview, formula-like input rejection, add-only conflict handling, separately acknowledged exact replacement, reload persistence, holdings immutability, raw-CSV and request privacy, storage unavailability, keyboard focus, document overflow, and blocking console/page/request failures at 1280px, 768px, and 375px.

Use `--viewport 375` or `--screenshot-dir <path>` only for a focused rerun after a failure.

### Targeted Portfolio Transaction Reconciliation QA

For the read-only comparison between browser-local transactions and holdings, run:

```powershell
npm run qa:portfolio-reconciliation -- --base-url http://127.0.0.1:3000
```

The deterministic one-session check covers exact quantity matches, quantity and cash differences, missing opening history, transaction-only and closed activity, account/currency separation, empty and one-sided source states, invalid and unavailable storage, same-tab refresh, holdings and transaction immutability, request privacy, document overflow, and blocking console/page/request failures at 1280px, 768px, and 375px. It also verifies that only non-matching exact Research securities expose an explicit Queue action, repeated account-level prompts deduplicate by ticker, Queue storage failures remain local and visible, the destination preserves `Portfolio reconciliation` provenance, one fixed reconciliation-workflow event is recorded without private content, and no account, quantity, difference, cost, currency, balance, transaction, or provenance data enters the task or analytics.

Use `--viewport 375` or `--screenshot-dir <path>` only for a focused rerun after a failure.

### Targeted Covered Portfolio Attribution QA

For evidence-limited, browser-local contribution reporting, run:

```powershell
npm run qa:portfolio-attribution -- --base-url http://127.0.0.1:3000
```

The deterministic check covers exact covered holdings, incomplete transaction history, unavailable prices, currency-scoped dividends/fees/taxes, unavailable realized and FX contribution, empty and invalid source states, source immutability, request privacy, document overflow, and blocking console/page/request failures at 1280px, 768px, and 375px.

### Targeted Portfolio What-If QA

For the session-only pre-trade sandbox, run:

```powershell
npm run qa:portfolio-what-if -- --base-url http://127.0.0.1:3000
```

The deterministic one-session check seeds an accepted holdings snapshot, exercises empty, incomplete, invalid, unmatched, missing-price, oversell, cash-deficit, valid, export, reset, storage-unavailable, and reload/no-resume states, and asserts the snapshot and research records are never mutated. It also checks keyboard access, document overflow, blocking console/page/request failures, and absence of authored scenario markers in network requests at 1280px, 768px, and 375px.

Use `--viewport 375` or `--screenshot-dir <path>` only for a focused rerun after a failure.

### Targeted Dividend And Cash-Flow QA

For browser-local dividend/cash planning, official provider discovery, revision safety, and privacy boundaries, run:

```powershell
npm run qa:dividend-cashflow -- --base-url http://127.0.0.1:3000
```

The consolidated deterministic check covers loading, empty holdings, exact account/currency separation, successful provider confirmation, unavailable and failed provider symbols, manual entry, edit, removal, reload, illustrative arithmetic, unsupported/unmatched holdings, stale local revision conflicts, Queue deduplication, storage unavailability, holdings/cash immutability, analytics privacy, request privacy, blocking console/page/request failures, and document overflow at 1280px, 768px, and 375px.

Use `--viewport 375` or `--screenshot-dir <path>` only for a focused rerun after a failure. Run `npm run qa:research-calendar` in the same final gate because the dividend surface extends the existing Calendar workspace and must preserve its research, macro, filtering, navigation, and responsive contracts.

### Visual QA Contract

Treat any UI request involving a screenshot, alignment, spacing, layout, visual polish, or “looks off” feedback as standard visual verification rather than a compile-only check.

For those changes, use a real Chromium browser and verify the affected surface at 1280px, 768px, and 375px widths. Inspect a fresh screenshot after the change and measure both the parent containers and the nested elements that establish the visual relationship. For aligned controls, compare the actual label and input/button/select top positions, heights, gaps, and shared baselines with a small pixel tolerance; do not verify only the outer panel rectangles.

Also verify the relevant interaction state, document-level overflow, overlap, console errors, and failed network requests. A visual change is not complete until the geometry assertions and browser checks pass. Report the result as a short scenario ledger with the tested widths and any skipped state named explicitly.

For Market V6, when the US payload includes `valuation_backdrop`, confirm the Buffett Indicator disclosure starts collapsed, opens by click and keyboard, is visibly labeled non-scored, and shows its report date and source links when expanded; Malaysia mode must not leave an empty valuation placeholder. When `market_context` is present, confirm its disclosure also starts collapsed and US shows the 10Y–3M, NFCI, and breadth cards without changing the score, while MY shows BNM-native MGS/OPR/MYOR context and no US proxy cards.

## API Smoke Checks

Use these when touching API routes or signal services:

```powershell
Invoke-RestMethod "http://localhost:3000/api/signals/v2?market=US&mode=standard&enableSocial=true"
Invoke-RestMethod "http://localhost:3000/api/signals/v2?market=MY&mode=contrarian&enableSocial=false"
```

Invalid request parameters should return a structured error instead of falling into service code.

Research journal API smoke checks should cover list, create, patch, invalid input, and delete through `/api/research/watchlist`.

Free-source research smoke checks should cover a US symbol with derived valuation and a one-year VOO Index Test, a Malaysia symbol with unavailable valuation and a not-applicable US benchmark, and an invalid market through `/api/research/symbol/[symbol]`. For the US response, verify candidate return, VOO return, relative return, and adjusted-close basis when both provider series expose it. Configure `SEC_USER_AGENT` with an app name and contact email before testing SEC EDGAR.

Research chart smoke checks should open the Chart tab at 1280px, 768px, and 375px; verify Clean shows EMA20, EMA50, SMA200, volume, RSI, and symmetric 1.5× ATR volatility-reference levels; verify Trend shows Supertrend and ADX/DMI; verify Levels shows selectable range-start/swing anchored VWAP plus the explicitly labeled daily-bar-estimated Volume Profile. The indicator guide must sit collapsed beneath the chart legend, expand by pointer and keyboard, explain every displayed indicator in plain language, and remain readable without horizontal overflow. Confirm relative strength rebases to 100 for VOO on US tickers and FBM KLCI on Malaysia tickers, range changes recalculate visible-range tools, controls remain keyboard reachable, the document has no horizontal overflow, and console/page/same-origin request failures remain blocking. ATR references are not entry-aware, directional, or trailing stops.

For a large SEC filer such as MSFT, call the symbol route twice and confirm both responses retain SEC fundamentals without a `Failed to set Next.js data cache` terminal error. Raw Company Facts responses must remain uncached; the normalized fundamentals cache owns the six-hour reuse window.

Trend discovery smoke checks should verify `/api/research/discovery` returns no more than ten leaders, ten contenders, and eight early trends; excludes high-risk and fundamentally unsupported results; preserves unconfirmed SEC coverage; reports scan, history, and institutional-ownership coverage; returns nullable cohort performance, catalysts, and ownership evidence; and renders score, sector, valuation, upcoming-earnings evidence, dated top-buyer details, the ownership causation caveat, contender reasons, and the collapsed/expanded states at desktop and mobile widths. Sector, risk, trend-stage, and valuation filters should combine with AND semantics, preserve original ranks, update the visible count, filter Contenders, and restore the full scan when reset.

Picker smoke checks should restore `workspace=picker`, retain setup until Run picker is activated, and reuse the validated Discovery response without generating another score. Exercise conservative and balanced profiles, every minimum-score, pick-count, and maximum-per-sector boundary, existing-watchlist exclusion, loading, provider error/retry, no-match, and result states. Seed a saved Discovery policy and verify the Picker preserves its disclosed rank adjustments and freezes its policy snapshot in a new basket. Start, reload, inspect, and remove a browser-local paper basket; verify its timestamp, measurement horizon, strategy, entry prices, sectors, scores, and independent quote refresh even when a selected symbol is absent from the latest Discovery response. At and after the due time, verify available candidate and VOO observations freeze once, basket and benchmark outcomes remain separate, partial coverage stays explicit, and a subsequent quote does not rewrite a resolved outcome. Confirm no Research record mutation, no candidate-specific probability or buy language, local table scrolling, and no document overflow at 1280px, 768px, and 375px.

Decision Review Lab checks should migrate legacy browser-local paper decisions to a three-month horizon and the market-appropriate VOO or FBM KLCI benchmark, while keeping US and Malaysia history keys separate. Verify 1M, 3M, 6M, and 1Y due dates; freeze the first available candidate and benchmark sessions on or after the due date; backfill a missing benchmark entry from the first session after recording; calculate maximum drawdown, maximum favorable move, benchmark-relative change, and act-or-pass decision effect; and never rewrite a resolved outcome. Cohort statistics must remain unavailable below five observations, become preliminary at five, and become established at twenty. In the browser, restore `workspace=outcomes`, record and reload a decision, exercise automatic success plus one independently degraded ticker, retain a due manual fallback, render evidence-gated action/confidence/horizon cohorts, emit no Research mutation, and avoid console/request failures or document overflow at 1280px, 768px, and 375px.

Since-last-visit and Today checks should reject malformed and cross-market signal payloads, unsafe alert symbols, invalid source-health entries, unknown checkpoint versions, duplicate record or market identities, and malformed, stale, unexpected-field, or unsupported-destination continuation records. Verify new and revised records, accepted-evidence fingerprints, overdue reviews, due Queue tasks, stronger/weaker market tiers, degraded sources affecting active workflows, and the source → risk → policy → overdue → Queue → earnings → evidence → market priority order with a strict top-three cap and identical priorities for identical inputs. In the browser, open the collapsed utility only after saved records are ready; restore `workspace=today` to verify automatic loading, the dominant top-three list, secondary local-only Continue action, compact overdue/upcoming/Alerts/Queue/Sources summaries, source/destination labels, and exact owning links with `returnTo=today`; prove success plus independently loading, partial, empty, and failed provider states; follow both Research and Market returns; save a checkpoint and reload to confirm stable zero-change comparison; emit no research, alert, Queue, or workflow mutation on load or navigation; keep authored/private content out of URLs, requests, logs, and analytics; and avoid settled console/request failures or document overflow at 1280px, 768px, and 375px. Direct `/research` without a workspace must continue to restore Watchlist until the Task 0 promotion gate passes.

Fundamental-history checks should combine concept-name transitions into distinct SEC annual periods, calculate revenue and share-count changes against the preceding comparable period, join Yahoo metric series by annual date, retain missing metrics as `null`, reject malformed periods or currencies, and cap output at five newest periods. Live API verification should prove one US ticker returns SEC USD history and one Malaysia ticker returns Yahoo MYR history without a false Bursa-source claim. In the browser, open both Fundamentals tabs, verify provider attribution, currency formatting, contained horizontal table scrolling, a partial-metric Malaysia state, and the saved-research fallback when the snapshot provider fails; confirm no settled console/request failures or document overflow at 1280px, 768px, and 375px.

Research workspace navigation checks should show exactly seven primary sections at desktop widths, expose Picker under Discovery, preserve every direct `workspace` query-string destination, and use separate section and workspace selectors on narrow screens. Exercise primary and secondary keyboard navigation, confirm the active states follow direct links, and verify no horizontal document overflow at 1280px, 768px, and 375px.

Research alert smoke checks should POST valid US and Malaysia ticker inputs, reject an invalid symbol with `400`, and render risk/opportunity/watch conditions at desktop and mobile widths.

Structured thesis-trigger checks should migrate missing legacy extensions to an empty version-1 set, recover malformed persisted extensions without losing the record, reject invalid enums/bounds/operator combinations/duplicates/more than ten rules, and cover every supported match and non-match including equality boundaries. Missing, stale, provider-degraded, disabled, and removed rules must be deterministic. Settings saves must preserve thesis text, decisions, and checklist fields; explicit reviews must freeze the rule set in immutable history. Browser checks must cover successful save/reload, `409` conflict, matched/unavailable/disabled/empty states, explicit Queue creation and per-rule deduplication, digest privacy/idempotency, keyboard use, console/request failures, and overflow at 1280px, 768px, and 375px.

Background notification checks should authenticate `/api/research/notifications/deliver`, verify unauthenticated requests fail, and run `?dryRun=true` to inspect the bounded `signal.research.digest.v1` payload without delivery. Pure regression coverage must reject plaintext or credential-bearing webhook URLs, keep the HMAC signature stable, send the digest key to the receiver, and cover successful, duplicate, and released-on-failure lifecycle paths. A configured database/webhook integration should additionally prove the 15-minute lease, persisted delivered state, and route-level duplicate response.

Persistent alert-center checks should reject malformed preference modes and UTC hours, apply overnight quiet hours correctly, filter urgent-only delivery to action items, and retain a bounded delivered/failed/duplicate history without returning webhook credentials. In the browser, restore the Alerts workspace, show server-persisted Research and device-local Market rule counts, save and reload delivery preferences, render configured and unconfigured webhook states, exercise empty delivery history, and keep active alerts usable when the settings API degrades.

Owner access checks (`research-regression.ts`, `research-read-regression.mjs`) must prove that saved-research routes fail closed without `OWNER_ACCESS_SECRET`, return `401` without a valid signed cookie before any storage query, reject tampered, expired, future-dated and rotated-secret cookies, and accept the configured secret only by exact match. The read fixture supplies a fixture-only secret and cookie.

`node scripts/review-fixes-qa.mjs` (fixture-only, owned local production server at `SIGNAL_QA_URL`, default port 3101) checks the unsaved-security chart handoff, the unsaved-ticker Research workspace state, locked saved-research links, the Market change accounting and the unlock page at 1280px and 375px. Live-server V8 QA scripts unlock through `scripts/qa-owner-access.mjs` when `SIGNAL_QA_OWNER_SECRET` is set to that server's `OWNER_ACCESS_SECRET`.

Private sync checks should fail closed when `RESEARCH_SYNC_BEARER_SECRET` is absent or shorter than 32 characters, reject non-Bearer and incorrect credentials with no database access, use constant-time digest comparison, validate the existing bounded encrypted-backup envelope, and reject invalid or negative expected revisions. A configured integration must prove initial revision zero, monotonic remote revisions, parameterized ciphertext storage, `Cache-Control: no-store`, and a `409` response when the checked revision is stale. The browser must never place the access token, encryption passphrase, or research plaintext in local storage or the uploaded envelope.

Native notification checks should fail closed on malformed browser-local settings, preserve explicit permission and disable actions, keep risk-only and all-alert modes distinct, bound displayed text, and produce an order-stable digest. Browser verification must show one permission-test notification, one notification for a changed matching alert after reload, no duplicate for unchanged state, and no notification after disable. These checks must not claim service-worker or closed-tab delivery.

Research inbox smoke checks should POST valid watchlist inputs with per-ticker monitoring rules, reject malformed review dates and out-of-range thresholds, group repeated conditions under one ticker-level summary and Manage workflow, and render deterministic risk/opportunity, upcoming US earnings, stale reviews, and a distance-to-trigger label for every item. The default preview should show one ticker on mobile and two at wider widths, while Show more reveals every ticker group. Preserve provider warnings without blocking Research; switch between All, Action needed, Upcoming, and Snoozed without another request; and open the selected ticker from every visible item at desktop and mobile widths. Mark one ticker's conditions seen, snooze them, reload to prove the browser-local states persist, wake the snoozed ticker, and verify a changed condition becomes unread with a prior-to-current comparison while the first check establishes a quiet baseline. From Manage, save an optional quick note with Reviewed today and verify it appends a server-owned snapshot, advances the review date, and removes the stale item. Change and restore monitoring thresholds with `mode: settings`, then verify the values persist without changing review history or `lastReviewedAt`. After two saved reviews, verify Saved thesis names the materially changed fields; before that, it must state that no prior comparison exists.

Research calendar smoke checks should POST zero to fifty validated record summaries to `/api/research/calendar`, default to an inclusive 30-day UTC window, accept the 90-day window, and reject unknown ranges, markets, tickers, event types, malformed dates, duplicate symbols, and unsafe destinations. Verify stable event IDs, chronological ordering, provider deduplication, exact day-30/day-90 inclusion, and exclusion beyond the boundary. FOMC parsing uses the decision day, BLS preserves its official Eastern release time, OpenDOSM retains only inflation/employment/growth releases, and macro relevance includes same-market tracked symbols without claiming ticker-specific sensitivity. Provider failures must remain isolated: a Nasdaq failure retains journal and macro events, while a macro failure retains journal and earnings events with a warning. In the browser, verify list and compact calendar views, macro cards and official source links, all client-side filters, changed-date disclosure from browser-local prior state, explicit source-date/time labels, local generated time, loading/empty/error/retry states, direct URL restoration, deep links to Events and the editable review workflow, and no saved-record mutation from opening an event.

Research strategy-template checks should keep six unique templates: Core, Quality compounder, Growth, Value, Income, and Turnaround. Every template must guide all seven narrative fields with question-led prompts and expose at least three evidence priorities. Unknown identifiers fall back to Core. In the browser, switch between at least two strategy lenses, verify the prompts and evidence focus change while narrative values and checklist state remain byte-for-byte unchanged, then Cancel and confirm the editor returns to its collapsed read-only state. Confirm no research mutation request, blocking console/network error, or document overflow at 1280px, 768px, and 375px.

Market alert smoke checks should add a threshold condition, persist it across a reload, show whether it is monitoring or currently triggered, manually refresh market conditions and update the last-checked time, remove the condition, and keep rules separated by market, interpretation mode, and social-source setting. Rapid configuration changes must not allow an older response to replace the latest selection. These alerts are browser-local and are evaluated when market conditions refresh; they do not imply background push delivery.

Research comparison smoke checks should select one, two, and three watchlist securities; disable a fourth selection; render live metrics and explicit unavailable states; open a compared ticker back in Research; and keep the table inside its own scroller without document-level overflow at desktop and mobile widths. The research journal should open as read-only details exposing the persisted bear case plus buy and sell triggers; Submit review should reveal editable fields, and Cancel should discard unsaved changes.

Decision-journal smoke checks should capture the server-calculated decision plus client-observed price, available benchmark return, confidence, and next-review date in an immutable snapshot. The server must canonicalize the immediately preceding review link, prevent settings updates from changing journal fields, and reject a stale integer row revision with `409`. A later review resets its outcome assessment to unresolved when it begins. Position-plan checks should reject allocation above 100%, calculate portfolio-at-risk only from a valid lower invalidation price, aggregate owned-sector allocations, preserve legacy `{}` JSON defaults, and remain explicitly separate from transactions or brokerage balances.

Run `node scripts/v9-pr7-qa.mjs journal-owner journal-guest` against the local production server for the V9 Watchlist decision journal. The fixtures exercise the opt-in keyboard disclosure, complete and unclassifiable records, pending and assessed counts, withheld percentages, owner read-only access and guest restrictions at 1280, 768 and 375 pixels. The research regression also checks the four/five observation boundary, repeat assessments and frozen evidence after later edits.

Decision-outcome analytics checks should count only later reviews with a valid canonical prior-review link, keep unresolved assessments separate from resolved outcome totals, group the assessed decision and confidence rather than the later review state, and derive observed-price change only when both linked reviews contain valid positive prices. In the browser, restore `workspace=outcomes`, switch every breakdown, open a recent assessment back into Research, verify the empty state with no linked history, and keep tables locally scrollable without document overflow at 1280px, 768px, and 375px.

Portfolio cockpit checks should aggregate only positive planned allocations, report unallocated or overallocated capacity, exclude incomplete invalidation inputs from defined risk, and disclose risk-covered allocation. History calculations require at least 20 overlapping daily returns for beta and correlation, use VOO for US and FBM KLCI for Malaysia, and degrade per position without hiding partial coverage. In the browser, restore `workspace=portfolio`, change the user-defined shock, verify allocation-weighted scenario changes, open a position back into Research, exercise empty and partial-history states, and keep exposure, metric, and correlation tables locally scrollable without document overflow at 1280px, 768px, and 375px.

Saved portfolio scenario checks should reject malformed or targetless scoped entries, clamp shocks to -100% through 100%, replace duplicate identities, cap the library at eight, and report targeted allocation coverage. Browser verification should save, reload, and remove a scenario, confirm the allocation-weighted result and browser-local payload, emit no research-record mutation, and avoid document overflow at 1280px, 768px, and 375px.

Paper-decision checks should reject malformed or non-positive observed prices, normalize ticker symbols, bound rationales and retained history, preserve act versus pass, and calculate only the later market move. Browser verification should record, resolve, reload, and remove an entry, confirm the browser-local payload, avoid research-record mutations, and check 1280px, 768px, and 375px for document overflow.

Relationship-graph checks should deduplicate nodes and provider names, create edges only for a shared known sector or accepted-evidence provider, expose every explicit reason, and avoid treating shared market membership as a link. Browser verification should restore `workspace=relationships`, focus a ticker, filter sector and provider links, navigate through a connected ticker, and avoid document overflow at 1280px, 768px, and 375px.

Manual cross-device transfer checks inherit all encrypted-backup tests: no plaintext in the envelope, AES-GCM authenticated decryption, wrong-passphrase rejection, strict payload validation, record and file-size bounds, and explicit conflict policy. Also classify incoming records as new, incoming newer, local newer, or the same revision. Browser verification should generate a package, confirm the envelope exposes no research plaintext, paste and decrypt it locally, review revision counts without importing, and avoid document overflow at 1280px, 768px, and 375px.

Peer-benchmark checks should calculate medians from available peers only, preserve per-metric coverage, reverse percentile direction for lower-is-better valuation and leverage metrics, and leave subject or peer metrics unavailable rather than substituting zero. In the browser, restore `workspace=peers`, change the subject, add and remove peers up to the five-peer limit, verify same-industry/same-sector/custom reasons, retain usable peers when one snapshot fails, and keep the benchmark table locally scrollable without document overflow at 1280px, 768px, and 375px.

Source-health checks should keep healthy, degraded, unconfigured, and unchecked states distinct; never infer provider health from configuration alone; bound every live network probe; avoid sending notification or model requests; and omit secrets and raw provider payloads. In the browser, restore `workspace=health`, filter every status, rerun checks, preserve a prior report when refresh fails, render the initial error state, and verify no document overflow at 1280px, 768px, and 375px.

Historical replay checks should validate market, mode, source-toggle, and exact ISO date parameters; return no more than 180 summaries; expose full evidence only for observed rows with persisted components; and exclude reconstructed score-only rows from replay selection. Snapshot comparison must report score, agreement, tier, and changed-component differences from stored values only. In the browser, restore `workspace=replay`, change configuration, select and compare observed dates, exercise no-full-snapshot and detail-error states, and keep component tables locally scrollable without document overflow at 1280px, 768px, and 375px.

Decision-packet checks should freeze a supplied timestamp and saved research revision, preserve decision confidence, review date, checklist state, accepted evidence links, limitations, and optional persisted market context, and use a sanitized deterministic filename. In the browser, restore `workspace=packets`, generate with and without market context, verify the Markdown download filename and content, open the print-ready document, exercise the empty-record state, and confirm no document overflow at 1280px, 768px, and 375px.

Workflow-analytics checks should reject unknown names, sources, attributes, malformed workflow UUIDs, unexpected keys, and free-form event properties; prune events older than 180 days; cap retained history at 2,000 events; deduplicate event IDs; keep failed review saves out of completion totals; and calculate active days, sessions, meaningful actions, workspace adoption, pathway openings, correlated Today destination reaches, reach percentage, correlated completions, completion percentage, pathway active days and last use, and filled daily windows. Repeated destination events for one Today workflow must count once, and destination events without a matching opened workflow must not count. Browser checks should restore `workspace=usage`, prove events remain in local storage with no analytics network request, exercise the 7/30/90-day ranges, immediate disable, two-step history removal, and event generation from Today to both Research and Market destinations, Calendar, Alerts, Queue start/completion, Research review save, and the existing meaningful-action entry points. Verify local history never contains symbols, company names, thesis or note text, evidence, URLs, accounts, holdings, quantities, amounts, or provider payloads and confirm no document overflow at 1280px, 768px, and 375px.

Market-to-watchlist exposure checks should prove that only same-market names are included, owned names are prioritized without changing connection strength, active driver direction is preserved, cyclical/defensive/ETF rules are deterministic, and unknown sectors stay explicitly unmapped. Browser verification should cover saved-watchlist success, built-in fallback, empty-market, and active-driver-unavailable states; each Review link must retain the bounded market handoff and open the selected ticker's editable review. Confirm the disclosure does not imply beta, price sensitivity, holdings look-through, or a recommendation, and check local horizontal scrollers plus document overflow at 1280px, 768px, and 375px.

Thesis-change inbox checks should distinguish unseen, changed, and identical accepted evidence by source identity, value, and reporting period; reject source-less findings through the existing assistant boundary; and preserve the frozen source snapshot when staging. Browser verification should restore `workspace=changes`, cover bounded loading, partial-provider, total-error, pending-empty, dismissed, and unchanged-visible states, and prove that Stage evidence opens the intended editable review with the evidence attached while every thesis textarea remains byte-for-byte unchanged until the user edits it. Cancellation must discard the draft, and the workspace must not overflow at 1280px, 768px, or 375px.

Evidence-coverage checks should classify empty fields as missing, unsourced saved analysis as assumptions, current sourced analysis as supported, aged reporting periods as stale, and mixed positive/risk findings as conflicting. Reporting periods must take precedence over recently accepted old evidence, and empty thesis text must remain missing even when evidence is attached. Browser verification should restore `workspace=evidence`, switch tickers, display all five states and explicit freshness rules, open Research without entering edit mode, queue a deduplicated evidence review with provenance, emit no research-record mutation, and avoid document overflow at 1280px, 768px, and 375px.

Investment-policy checks should reject malformed limits, aggregate positive planned allocations by sector, detect single-name and sector breaches, enforce the configured evidence and review-age rules, and apply the optional cheap/fair valuation requirement only to Ready/DCA decisions. Browser verification should restore `workspace=policy`, edit and persist each setting, reload the policy, show compliant and breached records, queue a deduplicated policy review with provenance, preserve every saved decision, emit no research-record mutation, and avoid document overflow at 1280px, 768px, and 375px.

Authored-review lifecycle checks must distinguish creation-only bookmarks, legacy
authored decisions and review history with decision `Not recorded`. A first explicit
review starts the clock; settings and evidence-only updates preserve it. Unreviewed
records have null policy age and unavailable structured research-age observations;
they cannot satisfy the review-age guardrail or acquire a fabricated numeric breach.
Show an incomplete review assessment separately from real policy violations.
Preserve explicit schedules and the
same semantics through encrypted backup/restore without a schema change.
Decision Memory must retain bookmark evidence without inventing a dated thesis or
`watch` decision, and keep explicit legacy decisions eligible for import.

Currency-performance checks should reject malformed FX assumptions and adjustments, separate local security return from FX contribution, compound price and FX before dividend/fee adjustments, handle MYR and USD base directions correctly, and preserve unavailable states when cost basis or current price is missing. Browser verification should restore `workspace=currency`, change and persist base/FX assumptions plus one ticker adjustment, reload the settings, show both calculated and unavailable records, open Research without editing, emit no research-record mutation, and avoid document overflow at 1280px, 768px, and 375px.

Filing-evidence diff checks should use the second-newest immutable review as the baseline, detect added, changed, removed, and unchanged source versions, preserve reporting periods and citations, categorize only through deterministic labels, and disclose when no prior baseline exists. Browser verification should restore `workspace=filings`, switch to a record with evidence, exercise change/category/unchanged filters, open a citation, queue a deduplicated post-event review with `Filing evidence` provenance, emit no research-record mutation, and avoid document overflow at 1280px, 768px, and 375px.

Primary-document evidence checks should migrate legacy evidence arrays to an empty version-1 citation set, visibly recover malformed persisted sets, enforce the 25-citation and 2,000-character excerpt bounds, preserve literal markup as text, require credential-free HTTPS URLs, enforce record ownership, and reject mismatched fingerprints. Evidence-only saves must leave thesis, checklist, accepted provider evidence, monitoring rules, decision journal, position plan, and review history unchanged while still using optimistic revisions. Full reviews must freeze citations. Diff tests cover added, changed, removed, and unchanged captures; Queue tests use stable digest deduplication; analytics fixtures must contain no symbol, URL, title, excerpt, location, or digest.

Explicit factor-exposure checks should migrate missing sets to empty, visibly recover malformed persisted sets, reject custom factors, invalid enums/dates, duplicate factors, more than ten assumptions, notes over 500 characters, and evidence IDs not owned by the current record. Factor-only saves must leave thesis, checklist, decision journal, position plan, monitoring rules, accepted evidence, document citations, and review history byte-for-byte unchanged under optimistic revision protection; full reviews must freeze the current factor set. Portfolio calculations must use exact market+symbol reconciliation, isolate every account/currency, weight only known current values, retain missing-price/unmatched/no-assumption counts, keep value coverage separate from direction share and holding-count coverage, and avoid input mutation. Browser QA at 1280px, 768px, and 375px covers empty/add/edit/remove, evidence-link unavailable, save/reload/conflict, malformed recovery, no holdings, storage unavailable, unmatched, missing quote, undeclared, partial/populated, filters, Queue deduplication, keyboard focus, local table overflow, console/page/network failures, analytics privacy, and proof that blanks remain `Not declared` rather than inferred neutral.

Run the deterministic browser lane against an owned local server:

```powershell
npm run qa:research-factor-exposure
```

SEC discovery tests must prove configured operator contact, fixed `www.sec.gov` and `data.sec.gov` origins, redirect rejection, bounded timeouts/cache/result counts, supported-form filtering, CIK/accession/path validation, deterministic official URLs, malformed/upstream degradation, and absence of browser-supplied fetch targets. Missing `SEC_USER_AGENT` must fail closed. Browser QA at 1280px, 768px, and 375px covers loading, result, empty, and degraded SEC states; manual Malaysia capture; text-only preview; explicit save/reload/edit/confirmed-remove/conflict; immutable revision comparison; Queue deduplication; keyboard and source-link operation; document overflow; and blocking console/page/same-origin request failures.

Run the deterministic browser lane against an owned local server:

```powershell
npm run qa:research-primary-documents
```

Market score sensitivity checks should reproduce the live coverage-aware composite at unchanged inputs, preserve neutral reserve and configured weights, clamp normalized overrides to 0–100, apply Momentum and Contrarian tier thresholds, and identify simulated alignment conflicts by the same positive/neutral/negative grouping as the engine. Browser verification should exercise both ±15 presets, one direct slider boundary, reset, a tier transition, current weight-regime disclosure, no-driver state, and the privacy-safe local event. Confirm the live score remains unchanged and there is no overflow at 1280px, 768px, or 375px.

Research workflow queue checks should reject malformed tasks and source labels, migrate older tasks to manual provenance, cap local history at 100, replace by task ID, keep pending tasks ahead of completed work, deduplicate pending connected tasks by ticker/template/source while retaining the earliest due date, and preserve each fixed template's field list. Every connected source must resolve to its owning Market or Research workspace, while manual tasks must have no invented destination. Browser verification should create an overdue task, reload to prove local persistence, complete/reopen/remove tasks, and start at least Earnings update and Valuation refresh. Queue a review from Thesis Changes, Calendar, Alerts, Market Exposure, an exact Portfolio holdings match, and an exact non-matching Portfolio reconciliation row; confirm the appropriate template, source badge, due date, same-tab update, duplicate response, and source-return action. Portfolio Queue tasks must exclude account, quantity, difference, cost, currency, balance, transaction, and provenance data, while unmatched or non-actionable rows must not expose the action. The focused editor must show only the template's narrative fields while retaining checklist, thesis strength, valuation, target zone, position plan, decision journal, accepted evidence, cancel, and Save review. Confirm queue actions and source navigation never mutate Queue tasks or research records and check document overflow at 1280px, 768px, and 375px.

For the consolidated source-navigation browser check, run:

```powershell
npm run qa:research-queue -- --base-url http://127.0.0.1:3000
```

Encrypted-backup checks should prove that research plaintext is absent from the envelope, AES-GCM round-trips a fully validated record and review history, the wrong passphrase fails, duplicate copies of the same market/symbol pair and malformed records are rejected, and only `add-only` or `replace-existing` conflict policies cross the restore boundary. Browser verification should restore `workspace=backup`, download a `.signal-backup`, decrypt it locally, show the timestamp/record/symbol preview, reject a wrong passphrase and files over 2 MB, keep add-only as the default, require the explicit replacement acknowledgement, and verify import counts. Add-only must leave matching records untouched; replacement must preserve imported review history and advance the server revision without deleting unrelated records. Confirm no passphrase or encrypted-file upload occurs before the explicit import, and check document overflow at 1280px, 768px, and 375px.

Command-palette, universal local-search, and saved-view checks should reject malformed workspace, ticker, tab, filter, and density values; deduplicate names case-insensitively; cap storage at eight views; and fall back to comfortable density. Local-search regression must build only from validated saved records and parsed Queue tasks; cover Ticker, Research, Evidence, Filings, and Queue groups; enforce the two-character/80-character query bounds plus eight-results-per-owner cap; exclude evidence values, source URLs, filing excerpts/digests, Queue dedupe keys, and unrelated private state; preserve inputs byte-for-byte; and resolve the exact owning destination. Browser verification should open the palette with Ctrl/Cmd+K from both Market and Research, filter commands, use Arrow keys/Enter/Escape, restore focus, and cover loading, empty, large-result, saved-record-error, and Queue-storage-unavailable states. Select representative authored Research, filing-identifier, and Queue-task results; verify the exact ticker/workspace/tab/task, preserve unrelated URL parameters, and confirm no search request, query/content analytics capture, Research mutation, or Queue mutation. Run the matrix at 1280px, 768px, and 375px with focus visibility, contained palette scrolling, snippets/destination labels, and no document overflow. Existing command and saved-view coverage still runs representative Market configuration, Research workspace, ticker, and saved-view commands; save, replace, apply, reload, and remove a named Research view and verify its workspace, query/filter, ticker, detail tab, and density state.

First-run setup checks should accept only the version-1 fixed lifecycle, US/MY, completion-step,
and optional-monitoring enums; reject duplicates, unknown fields, unsupported versions, and
malformed timestamps; preserve input owner records; derive completion only from validated saved
Research, review history, next-review dates, structured rules, and accepted Portfolio presence;
and keep reconciliation deterministic and idempotent. In the browser, confirm an empty first
launch opens setup while existing owner state does not, every setup action reaches its existing
owner, skip and restart change only setup state, corrupt setup remains recoverable without
clearing corrupt or valid owner state, direct `/research` still restores Watchlist, and `/demo`
remains fixed, clearly labelled, request-free, mutation-free, keyboard operable, and responsive.

Discovery-universe policy checks should preserve default rank and score with the default policy, apply eligibility before preferences, retain exclusion reasons, limit preferences to three unique values, cap saved policies at five, and show default rank plus exact adjustment reasons after reranking. Browser verification should create and save a sector/liquidity/risk policy, reload and explicitly apply it, exercise a policy that yields no eligible candidates, reset to default, remove the saved policy, and prove the US-only coverage disclosure. Confirm existing Discovery filters still act after policy eligibility and check document overflow at 1280px, 768px, and 375px.

Discovery workspace checks should seed a prior visit, verify new entrants plus material rank/risk/valuation/catalyst changes, save a named filtered view, reload and restore it without another provider request, remove it, and preserve no-overflow behavior at 1280px, 768px, and 375px.

Market calibration checks should cover 7-day and 30-day average and median forward returns, positive-period frequency, observed range, Momentum and Contrarian directional alignment, all four score zones, missing future outcomes, and the five-observation disclosure threshold. Each horizon baseline must use every eligible score-snapshot outcome in the same calibration dataset, retain observed/reconstructed provenance, calculate its median from underlying returns rather than zone aggregates, and retain the validated raw score-to-return observations used by the visualization. The synchronized timeline may also include tagged weekly limited-history rows, must rebase the benchmark from the first visible close after every range change, retain tier/origin/model/coverage metadata, and never relabel stored reconstructed rows as observed. Rows with `validation_eligible: false` must remain visible in the timeline while being absent from every horizon baseline, cohort, observation plot, evidence level, and mismatch case. The timeline's `1M`, `3M`, `6M`, `1Y`, `3Y`, `5Y`, and `All` controls must filter by the latest available snapshot date, report visible versus total snapshots, and remain locally scrollable on narrow screens. Mechanically selected validation cases must classify 30-day directional misses and aligned periods from the stored tier, rank them by absolute move, and disclose neutral-tier moves at or above 5%. US reconstruction checks must prove that stored VIX/social inputs use the current scorer, source-toggle and mode semantics are preserved, invalid rows are excluded, observed dates take precedence, and partial provenance remains visible. Browser assertions must place the concise current-zone outcomes before Why this score, open detailed calibration on the timeline, exercise the range controls and all five tabs, render accessible one-week and one-month score-to-return plots, retain the unconditional baseline row, disclose mismatch selection, state that out-of-sample evidence is not yet available, keep all tables inside local scrollers, reuse insufficient/preliminary/established evidence levels, keep malformed or missing horizons unavailable, and retain the overlapping-observation and non-prediction limitation. The same dedicated current-zone summary must not also render inside Historical calibration.

Assisted research smoke checks should generate findings for a US symbol, show whether synthesis is AI-assisted or evidence-based, retain source links and reporting periods, accept one finding into its intended journal field without overwriting existing text, dismiss another finding, refresh the queue, and save the accepted draft. After reload, the accepted-evidence section must retain the finding and source links, while Review history must show a new timestamped snapshot and identify fields changed from the preceding review. Removing evidence before save must remove its provenance without silently deleting the journal text. With `KIMI_API_KEY` unavailable, the evidence-based fallback must remain usable. Malformed or source-less findings, unsafe source URLs, oversized evidence collections, and client-supplied review-history rewrites must be rejected or ignored at the boundary. The Index Test should remain evidence-only and must not automatically toggle the persisted `betterThanCashOrIndex` checklist field.

Historical valuation checks must keep historical prices, period-correct filing fundamentals, and analyst estimate/revision history as three separate capabilities. Deterministic fixtures cover accession-only fact selection, fiscal-period/current-frame selection, exact duplicates, conflicting duplicates, `10-K/A` changed inputs, USD units, strict post-filing price selection, non-trading days, later stock splits, formula outputs, negative earnings, missing capex, currency mismatch, source links, partial/provider failure, unsupported Malaysia coverage, unavailable analyst revisions, client response bounds, and the eight-observation/4,000-price-row limits. The implementation must never use a same-day close, current fundamentals, cross-accession facts, or proxy analyst signals.

Browser QA at 1280px, 768px, and 375px covers delayed loading, complete success, partial coverage, total provider error with retry, empty/unsupported output, capability cards, metric controls, discrete chart semantics, accessible table, formula/source details, local table scrolling, and document overflow. It asserts the historical endpoint is a body-free `GET` containing only symbol and market, no watchlist mutation occurs, and browser-local holdings/account/cash/factor markers never enter request URLs or bodies.

Run the deterministic browser lane against an owned local server:

```powershell
npm run qa:historical-valuation
```

## Current Test Gap

There is no dedicated unit test runner configured yet. Until one is added, lint, typecheck, build, harness checks, API smoke tests, and browser checks are the available verification surfaces.

## PWA and Web Push

Run deterministic manifest, cache, auth, validation, encryption, payload, and delivery-policy checks:

```powershell
npm run test:pwa
```

The regression covers manifest/install metadata, the exact static precache allowlist, API/research/admin deny rules, obsolete cache cleanup, network-only navigation fallback, explicit update confirmation, direct-gesture permission gating, unsupported/denied/misconfigured states, bearer and same-origin mutation protection, endpoint HTTPS/provider allowlisting, body/key/count/expiration bounds, idempotent ownership, AES-GCM encryption and tamper rejection, private-field redaction, same-origin click paths, dedupe tags, retry/backoff, fifth-attempt disable, 404/410 cleanup, and no endpoint material in source logging or analytics.

Run the production-runtime browser lane:

```powershell
npm run qa:pwa
```

Use an owned localhost production server and one service-worker-enabled Chromium session. Cover install metadata, registered scope, exact Cache Storage contents, online/offline/reconnect fallback, last-online disclosure, waiting-update confirmation, direct-gesture subscription mocks without external push traffic, denied/unsupported/misconfigured/error/subscribed/unsubscribed states, the local-only notification message path, safe notification navigation, console/network/privacy assertions, and document overflow at 1280, 768, and 375 pixels. Lifecycle notices must remain in document flow without covering interactive content; install, retry, and update actions must be keyboard operable, at least 40px tall, and the optional install invitation must expose an explicit deferral action.

## Harness And Eval Evidence

Follow `docs/HARNESS.md` for harness design. Future Codex or agent evals should keep raw traces and run artifacts under `.tmp/`, use deterministic checks first, and promote curated fixtures only when they are stable enough to review.

### Guided Research review QA

At desktop, tablet and mobile widths, verify `/research?workspace=research&ticker=MAYBANK`
and the `review=edit` deep link. Check that only one of Thesis, Evidence, Decision
is visible, Continue/Back and step buttons retain draft values, the active step
is announced and its heading receives focus, and Save review appears on Decision.
Open every optional disclosure; check hidden position values and accepted evidence
remain intact. Cancel must restore the saved record. A failed save must retain the
draft and error; a successful save must use the existing review/history API once.
Use isolated test data for mutations, never alter authored production records for QA.
Check the normal and workflow-template handoffs, collapsed advanced tools (including
reopening without losing an unsaved scenario), and keyboard disclosure controls.
On `/research-v8`, verify the single next action, all seven collapsed research checks,
provider notices, saved-security selection and every tab. Version switching must be
unchanged. Record actual tested viewport widths and any unavailable browser capability;
never report an unrun responsive or persistence scenario as passed.

### Reading-first and Advanced QA

The research regression includes sourced/missing/partial/non-finite/zero/negative annual input
cases, old and future dates, provider warnings, and immutable provider data for the current-data
assessment. A price change alone must not change the financial assessment. The assessment never
consumes authored checklist or decision fields.

At 1280, 768 and 375 pixels verify basic Research has Overview/Financials/Valuation and no completion
warnings or mandatory authoring. Check the assessment loading, unavailable and retained-error
states; the Financials disclosures, valuation benchmark, price ranges and source notices; then
Advanced, Thesis/Review deep links, browser Back, saved-security changes, every workspace link,
and return to basic. The editor's Optional decision tracking must preserve hidden values.
`/research` and ticker-only links enter basic; explicit workspace/review/tab/setup links retain
the original workspace. Use isolated fixtures for saves, never authored production records.

On Market verify all basic tabs and indicator details, Advanced model/source controls, History
and Scenarios, replay exit, retained scenarios, and return to basic without changing the live
model or source setting. Test keyboard navigation/disclosures and document overflow. Never
report unrun responsive widths, provider fixtures or persistence scenarios as passed.

### Unsaved Research and trust corrections

`node scripts/harness/research-trust-regression.mjs` covers real MY proxy/fallback orchestration,
yield precision, company-assessment applicability, missing inputs, observation metadata,
MY symbol suffixes, and bookmark authorship. It uses isolated providers/SQL. `--baseline`
reproduces the original two defects at `8b492fa` and requires that revision in local git history.
The normal check is included in the harness.

`node scripts/harness/market-request-regression.mjs` also runs provider-failure cases
through the real core/raw market orchestration, with
only external providers and SQL isolated. Verify a Malaysian FX-proxy result survives
a rejected or timed-out VIX request, missing FX uses an explicitly labelled valid VIX fallback, and
two unavailable inputs reject without writing a signal snapshot. Reject non-finite or
non-positive volatility readings, preserve unavailable raw/context values, and keep
successful scoring arithmetic and US failure behavior unchanged. A fixture that replaces
`fetchRawMarketData` cannot establish this failure-isolation contract.
The held-provider case must prove the optional three-second MY timeout reaches the
actual Yahoo fetch as an abort signal; a timed-out input remains unavailable.

Against a production local server run `node scripts/research-unsaved-qa.mjs`.
`SIGNAL_QA_URL` overrides localhost:3101; `CHROME_PATH` can point to an installed Chrome binary.
The 1280/768/375px matrix intercepts all APIs: US/MY supported readings, partial/missing data,
ETF/bank/unknown applicability, mismatched/late responses, saved-list failure, explicit saving
and failed-save retry, delayed-list/save races, unrecorded authorship, geometry and overflow.
It also checks the Malaysian Market fallback label and observation-date limitation. Evidence goes to
`.tmp/bounded-slice/browser/`. These are fixture checks, not live SEC/Yahoo or database proof.
Live supported US fundamentals require a legitimate configured `SEC_USER_AGENT`; never replace
it with invented operator contact details. Report a blocked supported US case as incomplete.

`node scripts/research-reading-timing.mjs after 3102` records three controlled fixture runs
per saved/unsaved journey against a local production server. `CHROME_PATH` is optional.
See `docs/research-trust-implementation-2026-10-03.md` for the measured baseline, live
provider boundaries, corrections affecting results/eligibility and remaining acceptance gaps.

### Company lookup and eligibility

`node scripts/harness/security-search-regression.mjs` checks provider allowlists, malformed
responses, bounded results, exact-symbol classification, missing/stale/unsupported sectors,
route validation, generic provider errors and parallel snapshot timing. It isolates network
boundaries. `research-unsaved-qa.mjs` also verifies name search, explicit keyboard selection,
US/MY result identity, empty/failure/retry states, late searches, direct lookup and no save on search
at 1280/768/375 widths. Search screenshots are included in the existing browser artifact.

`node scripts/research-provider-probe.mjs` is a read-only live-provider diagnostic for fixed
public companies. Its output is separate from fixture proof. Success/failure is reported per
query; its process success alone is not evidence that every provider case passed.

### Current evidence and optional reads

The full harness includes `node scripts/harness/research-improvements-regression.mjs`.
It verifies nonadjacent annual endpoints, diluted-average versus outstanding shares,
dated common-session benchmark alignment, missing sessions, short listings, and deferred
snapshot work using isolated provider fixtures. `node scripts/research-improvements-qa.mjs`
uses an owned local production server (`SIGNAL_QA_URL`) and intercepts every API. It checks
claim disclosures, optional benchmark retries, delayed/interrupted archive loading,
Basic/Advanced navigation, and responsive overflow; it records two cold fixture samples
per route with API response bytes, request counts and assessment visibility timing.
These bounded local measurements do not establish live-provider or database latency.

Yahoo annual revenue and diluted-average-share changes require endpoints 350–380 days
apart (including 52/53-week fiscal years); skipped years retain endpoints with null growth.
Malaysia current-price ratios require positive quote outstanding shares; annual diluted
averages are labelled and never substituted. US SEC valuation uses the dated outstanding-share selection described under PR-31 above.
Benchmarks use common dated positive observations on the same adjusted-close basis when
coverage allows, otherwise common closes. They require 20 common sessions, 30 calendar
days and at least 80% of approximate weekday coverage. These are conservative display
eligibility rules: roughly one trading month avoids conclusions from a few sessions,
and the coverage floor rejects sparse series while allowing holidays and occasional
missing sessions. They are not an exchange-calendar model, a statistical significance
claim or an investment threshold. The tests include 19/20 sessions and 29/30 days.
The display shows actual endpoints;
`period: 1Y` remains the requested Yahoo range for compatibility, not an actual-window claim.
Legacy undated histories cannot generate a comparison. Basic score calculation is unchanged.
Market archive work starts when indicators enter the viewport or Advanced opens; the score
request remains independent. Research V8 requests essential snapshots with `benchmark=defer`
and loads optional US comparison through `/api/research/benchmark/[symbol]` on disclosure.
That optional request refetches dated candidate history and VOO and performs no database work.
Basic claims reveal annual amounts/currency, reporting dates and comparison basis. Yahoo links
are explicitly provider pages; SEC document links are shown only when a source URL is supplied,
with no guessed issuer identity or filing. The separate save and SEC configuration blockers remain.


### Signal V8.1 evidence and hierarchy

Run `SIGNAL_QA_URL=http://127.0.0.1:3000 node scripts/v8-theme-saved-state-qa.mjs`
against the production local server for theme and saved-state acceptance. Use isolated
saved-record fixtures at 1280, 768 and 375 pixels in light and dark. Verify saved-review
chart markers, pinned navigation, pin limits/reload/malformed storage, and overdue
Calendar badges derived only from loaded records. V8 theme selection and the independent
legacy cockpit theme must be reported as separate controls.

Capture Market in each theme at every width. Saved-review markers must match the two
expected dates exactly, stay within the chart and avoid price/date/range text; containment
alone does not catch annotation overlap. Measure the actual body/action/semantic-badge
token pairs against their intended backgrounds at 4.5:1. This is a targeted contrast check,
not a complete accessibility audit.

Theme failure cases must cover `getItem`, `setItem` and `removeItem` errors, global
storage denial, Auto/Light/Dark selector-to-DOM agreement, OS changes, normal reload
persistence and relevant cross-tab changes. Execute the actual boot script separately
so hydration cannot mask a failed system-theme first paint. Failed persistence keeps a
choice for the current page session; it cannot promise persistence through reload.
Reports and captures are written under `.tmp/v8-theme-saved-state-qa/`.

Structured-trigger browser checks must measure the editor and every visible input,
select and button against horizontal clipping ancestors before and after adding,
focusing, saving, reloading and showing a conflict. The editor switches columns using
its own available width; viewport width alone is insufficient inside Inbox. The final
Alerts page overflow check does not establish editor containment.

Run these checks locally with the affected readiness, provenance, and Market
provider regressions. The browser suites write JSON reports and PNG captures under `.tmp/`.

`npm run qa:v81-evidence` runs the deterministic Market data contract suite without providers or database. It asserts the exclusive configured-weight partition (fresh/stale/fallback), unknown dates, non-scored context-only inputs, weight mismatches, missing aggregates, and high-volatility weight overrides. This suite also runs within `npm run harness`. Score-tier reference lines come from `src/lib/market-score-thresholds.ts`; these are **score tiers**, not the independent breadth/VIX-informed market-regime classifier. Historical coverage percentages must come from historical snapshots, never today's configuration.

For responsive connected Market/Research review, verify 1280px, 768px and 375px widths, plus 1440px and 390px reference captures. Check the unified Market assessment (the "since your visit" tag on the score line appears only after this browser has seen an earlier snapshot for the same market and mode, and only when the score or an input moved; impact chips are `(score − 50) × weight` points that, with the neutral 50, rebuild the composite; the coverage ring legend opens each included input), named leading evidence and coverage limitations near the verdict, chart/evidence alignment on desktop, chart-first DOM and visual order at every width, and all configured inputs: observed inputs as rows (Show all when more than three) and unavailable inputs as one row of buttons that open each input's detail. Raw indicator history lives in its inspector rather than repeated mini-charts in every row. Opening details must retain the main chart, contain mobile focus, and restore the originating control and scroll on close. Missing snapshot dates must not acquire retrieval-time freshness, and context-only inputs must not be called scored model readings.

For the compact V9 Market Pulse, run `node scripts/v9-pr8-history-qa.mjs --density` against the owned loopback build. The suite checks the settled chart and toolbar at 1669, 1440, 1280, 768, 390 and 375 pixels in both themes for US and Malaysia. For comparison, point `SIGNAL_QA_URL` at the baseline server and add `--before`. The reports and captures go under `.tmp/pr51-market-density/`. Check each market's benchmark, comparable and baseline counts, return metrics, observation origins, and the visible **Not forward-validated** label. Open the settings, model and return disclosures by keyboard. Run the History suite without flags for rewind, retry and partial archives, and `node scripts/v9-enhancements-qa.mjs --social-only` for missing and available social inputs through settings changes. Indicator cards show freshness beside the observation date. The release schedule is available from the card's hover tooltip and the indicator detail reached by keyboard or touch.

In Research, selected identity leads; Change security exposes the existing search. The compact financial assessment status remains above the primary tabs, with detailed assessment only in Overview. Verify price history independently of financial availability (mouse hover shows a crosshair and read-out without changing the selected close; 1Y/All include the provider 52-week band in the scale, 1M/3M show only 52-week lines in view; saved reviews in range appear as markers and as a text list), quote observation versus retrieval dates, a compact user-authored saved decision, and optional checks after the investigation. Financials, Valuation, Thesis, Review, workspaces and editing links remain reachable. Market navigation must preserve US/MY context. These approved hierarchy changes supersede older V8 layout expectations in the legacy connected screenshot scripts; use `research-unsaved-qa.mjs`, `v81-ui-qa.mjs` and `v81-presentation-qa.mjs` for the current connected layout.

`v81-ui-qa.mjs` includes absent snapshot-date and zero-weight context-input cases. `research-unsaved-qa.mjs` covers populated/partial/missing/old/unsupported states, saves with isolated fixtures, late reads, refresh failures, and deep-link restoration. The production UI continues to call the existing APIs; fixture interception belongs only to test scripts. Do not claim visual QA from lint, typecheck or build alone.

`node scripts/v81-presentation-qa.mjs` checks the presentation refinements against an existing local server (`SIGNAL_QA_URL`). It uses isolated provider/SQL fixtures and the real calculator with identical inputs across Momentum/Contrarian and Basic/Advanced. It verifies score/normalized-value bindings, tier wording, agreement, preserved unknown freshness, chart Home/End/arrow/Enter/Space behavior, marker bounds, focus geometry, single-line tabs, UTC dates, omission of unverified raw headlines, and the consolidated Research review entry at 1440/390/380/1280/768/375px. Use `--before` on the baseline source to record defects without asserting the refinements. `SIGNAL_PRESENTATION_OUTPUT` selects the screenshot/report directory; captures are local controlled evidence, not deployment proof.

### Owner access, review authorship and provenance follow-up

The harness additionally executes `owner-access-regression.mjs`,
`research-provenance-regression.mjs` and `market-provenance-regression.mjs`.
These exercise actual route/domain code with isolated persistence/provider boundaries:
all 17 personal-data handlers deny before body, params or storage access; valid owner
cookies still reach their handlers; typed configuration errors do not trigger transport
retries; unlock return paths preserve full reading context and reject outside origins.
Research cases cover authored versus calculated decisions, review-history-only records,
null versus zero change, quote currency/observation/retrieval, annual alignment and
exact/mixed/unknown balance periods. Market cases cover old archives with unknown basis,
retrieval versus observed clocks, newer/same/older/revised observations, incompatible
units, null raw values and score/weight changes that offset to a zero net contribution.
Provider-parser cases carry Cboe/NAAIM source dates through the real signal calculator,
archive serialization and change comparison. Re-fetching the same report must not
advance its observation date; missing or invalid dates must remain retrieval-only,
and legacy full-timestamp observation claims must become unknown in replay and
reconciliation. Scoring arithmetic must remain unchanged.

Structured-trigger regressions separately age snapshot retrieval, quote observation
and the latest dated chart value. Freshly fetched old quotes, missing/invalid/future
dates, stale or mismatched technical rows and provider failure must be unavailable.
Price-based valuation explanations must retain the current quote date and annual
reporting period. A no-change refetch must retain the same notification detail and
digest identity. The browser matrix uses explicitly dated fixtures and verifies
the observation-date wording in Alerts.

Run these fixture-only browser suites against an owned local production server through
`SIGNAL_QA_URL` (localhost only); `CHROME_PATH` can select an installed Chromium binary:

```bash
node scripts/review-fixes-qa.mjs
node scripts/research-owner-panels-qa.mjs
node scripts/research-provenance-qa.mjs
node scripts/market-clarity-qa.mjs
```

Use 1280px, 768px and 375px. Verify locked/unconfigured/transient states, return URL,
expired Save and draft retention, no automatic denied Memory writes, bookmarks without
review claims, quote units/dates, mixed balance periods and the legacy chart error state.
In Advanced Research, reselect Overview and check that the same editor stays open.
Change sections, stocks and workspaces, then resume the correct listing and check the
exact text, decision step and position plan. Verify Back and Forward, dismiss reload
and exit warnings, and cancel without a write. Check first-review links for owner
bookmarks, saved links for authored and legacy reviews, and guest note isolation.
Stage evidence for two untouched reviews and verify that each listing has its own
unsaved draft. Delay one review save, resume the other draft, and verify its contents,
evidence and edit URL after the first save completes. Check that the demo's setup link
opens Advanced Research through a document navigation.
Market checks include narrow-screen accounting, explicit raw and score units, offsetting
effects, descriptive scenario/replay tiers, loading/empty/partial/failed archive states
with local retry, legacy unknown provenance, keyboard order and modal return focus.
They also verify that a null previous score stays unavailable in both the headline spectrum
and comparison detail while the reported delta link remains usable at all three widths.
Inspect fresh screenshots and geometry; script completion is not visual inspection.
Continue running the existing current-layout matrices above. None of these fixtures
establish live provider availability, production cookie configuration or hardware
assistive-technology behavior.

The current assessment matrix (`node scripts/research-unsaved-qa.mjs`) also checks
stacked mobile financial labels, amounts and explanations, readable Market contributor
names above their bars and deltas, and contribution versus alignment wording. Its
guest suite checks the visible saved-security selector,
keyboard selection, cross-market lookup state and Back/Forward without guest-record
mutations or owner requests. Set `SIGNAL_QA_OWNER_SECRET` to the disposable local
server secret to exercise real signed-session isolation; provider and owner records
remain labelled synthetic fixtures. Guest storage and authentication are unchanged.
Guest drafts stay in page memory per market/security across selection and Back/Forward;
Save remains explicit. The matrix checks leave/reload cancellation for visible and
hidden drafts, cross-tab conflict baselines after switching, identity replacement,
and a queued Web Lock save that must retain newer typing after remount. Native
beforeunload warnings are browser-dependent and cannot guarantee recovery after
an OS kill; drafts are not persisted or sent to owner storage.
The same matrix checks Market identity colours in light/dark themes, ring/legend/
leading-evidence agreement, textual freshness, and Research compact summaries with
exact amounts retained in disclosures and UTC reporting dates. Guest scenarios run
at 1440/390px; Market and Research scenarios run at 1440/1280/768/390/375px.
Queued mutations also validate the guest identity inside the write lock, so an old
operation cannot modify a replacement workspace. The guest harness covers note,
remove and bookmark identity races, while the browser suite covers a fresh draft
after Clear and a new explicit Save.
MY score comparisons disclose recorded news eligibility versions separately from the
scoring model version; missing historical version metadata stays unknown. The
market-assessment regression covers same, changed and unknown versions without
changing score arithmetic or inferring a news-rule change from snapshot dates.

The same guest matrix checks per-market unsaved markers in the quick selector and
saved-securities panel, the unsaved-note count, and returning to a hidden draft from
Financials. Markers clear after Save or conflict reload and never cause storage writes.
Overview, Financials and annual assessment explanations share percentage precision
(at most two decimals); exact monetary endpoints and calculation rules are unchanged.
Market checks distinguish an indicator's category from the overall reading and show
MY article eligibility separately from the aggregate observation timestamp. Unknown
counts and observation dates remain unknown; no source or scoring changes are inferred.

