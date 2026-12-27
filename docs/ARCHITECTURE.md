# Architecture

Signal is a Next.js App Router application for market signal dashboards. The app combines live market data, social/news sentiment, institutional indicators, and persisted snapshots into a decision-support UI.

## User-Facing Routes

- `/start`: guided daily journey from the latest US market score through current Discovery candidates and same-day market context into Research.
- `/` redirects to `/v10` with its query intact, including Today's return context.
- V9 and V10 load each workspace view separately. Navigation, draft state and market settings stay mounted. The Daily Brief keeps its dialog controls and offline state available while the detailed report loads.
- Stock Research owns its loading layout and styles. If a V10 deep link omits the market, the saved preference determines the first listing request. Market Pulse also resolves the market before requesting internals or a benchmark. The replay comparison loads on selection, with a focus target available while its code arrives.
- On a Market visit, the server streams navigation, controls and the dashboard while it reads saved pulses. The workspace keeps the gauge, history, calendar and indicator slots in place. It checks the saved market, mode, source and date before presenting a live replacement. A failed refresh preserves the dated reading and offers a retry.
- V10.2 prepares view code on pointer or keyboard intent and can warm Discover during desktop idle time after a Market reading. These imports skip offline, data-saver and reported slow connections. They never start a scan or stock lookup.
- On a V10 Market document, the browser can preload the public score when the URL specifies all settings or no stored preferences exist. The hint skips offline and prerendered documents. With ambiguous preferences the normal reader resolves the saved defaults.
- On V10, `instrumentation-client.ts` requests the selected public score, discovery scan or stock snapshot while the view loads. The score URL and credentials match the optional preload. Workspace navigation starts a read on a confirmed selection. `workspace-read.ts` hands the request to a matching page and API URL once. The normal readers still validate the response and handle cancellation, retry and refresh. Unclaimed requests expire after 30 seconds or on navigation. No owner or watchlist data uses this path.
- V10 Trending and Early trends use one scan summary through loading, ranked results and completion. A refresh keeps the previous completed rows and date visible while newer provisional ranks are available separately. Group counts reflect filters, Recovery stays unranked and financial coverage is shown beside Quality. Selecting a row opens Preview. Compare, Save and Research remain independent controls.
- `/v9` remains available as the Phase 1–11 fallback and opens Market Pulse. The workspace also has Research, Portfolio, Discover and Learn views. Older links with `view=home` open Market, and a ticker link without a view opens Research. Workspace links retain the market, interpretation mode and social setting. Market investigations and stock research tabs can be opened directly and restored on reload. The explicit return to an originating Today briefing uses its dedicated research workspace.
- `/v10` is the default V10.2 workspace and opens Market Pulse. Discover uses the same Picker rules and paper-basket storage, with rules in a desktop sidebar and a phone disclosure. Calendar offers a phone week strip and the existing multi-week grid. Trending estimates and session-tracked US listings have separate Calendar scopes. Only the Tracked earnings view requests dates for tracked symbols. The ICS file covers estimated earnings and scheduled reviews in the selected saved-listing scope and UTC date range. The selected day and event type only change the view.
- Research stores the most recent dated public observations for up to 24 market-qualified listings in tab session storage. An unavailable calendar read keeps the last complete check with its original time for up to 30 days. Comparisons flag price moves of at least 3% when split coverage and currency agree. Annual comparisons flag new periods, sign changes, moves of at least 5% in comparable amounts and operating margin changes of at least 2 percentage points. Missing evidence has its own state. Notes, valuation plans, review history and watchlist contents stay in their existing stores.
- V10 Alerts combines saved results and manually checked session-tracked market conditions in one queue. Listing scope, market and severity filter loaded results. Saved numeric monitoring rules keep their own coverage and waiting states. Tracked symbols retain their market and disappear on reload. Tracking sends no positions or review rules.
- On `/v10`, US social uses the existing signal config. Malaysia news uses a separate browser preference, falling back to the shared value until saved. Explicit signal URLs override defaults. Daily Brief uses the saved-listing quote batch and downloads a local Markdown snapshot.
- Named watchlists and favourites reference saved market and ticker identities in separate browser-local guest and owner stores. They are outside research backups. Guest clearing removes guest list metadata. Position edits use the existing device holdings snapshot. Matching a listing requires an explicit save before it can join the quote batch.
- V10 Watchlist shows overnight gaps for all saved listings under Quote coverage. The existing five-day quote read supplies the prior close and next open from adjacent daily bars for one listing in a known unit. The change is relative to that close, independent of the live price and daily move. Missing evidence, mismatched quote dates, opens older than four UTC days at retrieval, reported splits on the opening date and intervals over seven days are excluded. Dates come from the feed. No exchange calendar, separate corporate-action check, FX conversion, position upload or additional request is involved.
- In V10, Settings → Appearance → Compact Market cards reduces spacing in live scored indicators and cross-market internals. The default spacing also applies to pending and archived cards. Only the value `compact` is saved under `signal-v10-market-density-v1` in this browser. Switching off removes the preference. If storage fails, the change lasts for the current tab session until reload.
- On a direct Market Pulse visit, the server reads the latest observed score, chart and scored indicators from `signal_snapshots`. If a refresh fails, the last matching reading stays visible with its dates and a retry action. When a workspace switch skips the initial archive read, Pulse can recover the latest observed score from the replay index for the same market, mode and source setting. Replay indicators must match that score, tier, date and save time. Coverage uses only the weights stored with valid readings.
- The V9 Market hero takes its assessment status and leading evidence from `buildMarketBrief`. The chart shows a dated daily score and, when selected, the trailing average at that chart point. The browser remembers the chart presentation. Indicator evidence precedes external sentiment and news. Historical outcome cards report comparable, observed and reconstructed period counts alongside the all-score baseline.
- Market Pulse shows the saved reading’s UTC age and recorded score weight separately from refresh status. A failed request, timeout or rejected replacement leaves the last verified reading in place. Only reconciled comparisons explain a market move. A matching pair of recorded scores can show a dated point difference on its own. Malaysia’s USD/MYR volatility proxy uses model points. The US VIX fallback uses index points.
- **Brief** in the top bar and **All headlines** open the Daily market brief on demand. The dialog reuses Market Pulse’s signal and requests its own signal on other views only while open. Switching markets inside the dialog keeps the workspace settings intact. The old `signal-v9-daily-brief-day` dismissal key is ignored. A visible workspace checks MYT midnight and a backgrounded tab checks on return. Neither check opens a dialog.
- Market Pulse shows up to two stories. US Market Pulse also shows an independent [24-hour news sentiment reading](signal-scoring.md#us-headline-sentiment) from the full eligible sample. The brief orders headlines by publication time, excludes future stories and groups older or undated stories separately.
- **Needs your attention** shows up to three highlights for the selected market from the first 50 distinct saved listings. Risk alerts come first. Locally held listings take precedence within a priority level. The dialog reuses the manual alert scan and saved owner review deadlines. Opening the US brief requests one calendar batch for earnings-enabled listings and recent SEC reports for the first three US listings with completed owner reviews. It shows estimated earnings within seven UTC calendar days and 10-K, 10-Q or 8-K reports filed after the review day in Eastern time. Holdings never change the request list. Reopening reuses settled reads in the same workspace and document until the MYT or UTC date or requested listings change.
- In Market Pulse, opening Compare requests the other market. Switching the comparison to lenses requests the other mode for the selected market. Leaving the comparison or the route cancels its pending read.
- The sidebar previews up to eight saved stocks. **Open watchlist** opens `/v9?view=research&tab=watchlist`, where filtering and sorting use the loaded records. With no saved stocks, Quick Stocks, Watchlist and Alerts offer the same local ticker search as Ctrl/Cmd+K. Alerts checks saved listings on demand and excludes portfolio-only listings. Owners can open a scheduled review for its exact market and stock. Browsing the watchlist does not request a snapshot for a default ticker.
- In Compare, **Find another ticker** uses the existing company lookup or direct ticker entry to set the market-qualified `comparePeer`. On mobile the header names the active secondary destination and More links to Watchlist, Compare and Learn.
- Empty Portfolio offers the same CSV template as Manage portfolio. **Import holdings** focuses the existing local importer. Settings groups export and device storage under **Data and export**. Empty categories keep their counts, while unreadable categories retain the confirmed clear action.
- V9 stock pages retain the overview chart and offer Chart & technicals, Financials & valuation, and Sources & coverage. Stock prices show observation and retrieval times separately. The financial views use the same reporting periods, provider evidence and ratio inputs as V8. Guest note recovery is scoped to the device, workspace, market and stock. Saving a recovered draft to the watchlist is an explicit action.
- Unsaved owner reviews stay in V9 page memory by market and symbol across tab, listing and module changes. Cancel or a successful Save clears the draft. Reloading or closing the page loses it if the browser warning is accepted. Position risk uses average cost, then planned entry. A quote can supply a missing reference only when the quote and plan have matching recorded currencies.
- Stock Research Compare saves up to 12 explicit pins per browser profile in `signal.research-compare-pins.v1`. Each pin stores the two market and ticker identities in display order. Reversing a pair or using the same listing’s provider alias keeps the existing pin. Reopening uses the existing Compare URL and data reads. Pinning and removal use an exclusive Web Lock for that key. Removing the last pin clears that key alone. If pin storage is unavailable, Compare remains usable.
- In Stock Research → Valuation, the sensitivity table uses the selected Bear, Base or Bull scenario. Its rows vary annual EPS growth by two percentage points and its columns vary terminal P/E by two turns in either direction. Every cell uses the scenario calculator with the same starting EPS, forecast years and discount rate. The case selection stays local. Missing assumptions withhold the table, and cells beyond the model limits show as unavailable.
- `/main-v8` and `/research-v8`: connected V8 Market and Research; `?demo=1` opens their explicitly illustrative prototypes. Reading view / Advanced tools navigation preserves URL context. Market's retained tools live at `/market/tools`.
- `/research`: ordinary entry (including ticker, market and unknown safe parameters) redirects to `/research-v8`. Explicit task links retain the advanced workspace, implemented by [AdvancedResearchDashboard](../src/components/v6/ResearchDashboardV6.tsx) and the existing workspace owners. The exact task-key and fragment contract is in [LEGACY_ROUTE_RETIREMENT.md](LEGACY_ROUTE_RETIREMENT.md).
- Advanced Research uses the same [owner review draft state](../src/components/v6/useReviewDraft.ts) as V9 and V10. Each workspace retains edits by market and symbol in its own tab memory. Resume restores hidden edits and the current step. Cancel or a successful save clears that draft. Reloading or closing the document loses unsaved edits if the browser warning is accepted or suppressed. A stock bookmark alone has no personal review.
- `/research-v8?market=US&ticker=AAPL&tab=chart`: public Chart & technicals tab for guests and owners, independent of saved records. It lazy-loads the existing `ResearchChartV6` renderer and validated five-year `/api/research/chart/[symbol]` data; optional benchmark reads use VOO/US or KLCI/MY. The resolved V8 theme applies to canvas and controls. Guest storage and owner records remain separate; reading charts never saves either. The existing Overview price-history chart remains available.
- `/v9?view=learn` offers five tracks and a searchable Glossary (`tab=glossary`). Beginner links open the market score definition, Business foundations or the practice exercise (`track=v0.4&exercise=practice`). A `term` link opens that definition and its related V9 screen. Research metric links carry the originating ticker. Existing `concept` links open the corresponding interactive lesson.
- `/learn`: standalone financial education in the V8 Learn shell. The current v0.4 path teaches price structure, technical transforms, execution, risk sizing, expectancy, point-in-time trading replay, append-only trade review, and cost-aware strategy validation without producing trade signals. The v0.3 investment, v0.2 business, and v0.1 valuation paths remain selectable with separate progress contracts.
- `/demo`: isolated session-only guided example of Market, Research, and Portfolio. It uses fixed
  local fixtures, labels every surface as example/not live, and has no application API or
  persistence path.
- The twelve existing V2/V4/V5/V6/V7 and backup aliases are HTTP 307 redirects. Basic reading reaches V8; advanced Research reaches `/research`. There were no V3 aliases. `src/proxy.ts` owns the shared boundary and retains duplicate query values.
- `/market/tools` uses [MarketToolsDashboard](../src/components/v6/MarketDashboardV6.tsx) and `MarketBriefingV7` for saved alerts, exposure reviews and detailed evidence. Existing evidence anchors open the matching tools.
- Advanced Research and Market tools still use the V7 shell. The unused V6 presentation branches, static V7 prototype and pass-through Research page have been removed. The [route inventory](LEGACY_ROUTE_RETIREMENT.md#what-can-retire-at-the-v9-boundary) lists the behavior that still needs dedicated routes.

## Shared workspace components

[V9](../src/components/v9/V9WorkspaceFrame.tsx) owns the workspace layout and visual overrides. [Shared components](../src/components/shared) supply common Market panels, Discover, holdings, watchlist, research details, dialogs, data readers and base styles. Both V9 and classic screens import the same implementations. Some exports and persisted keys retain historical names for compatibility.

Keep classic-only pages and demo wiring in [V8](../src/components/v8). The [workspace regression](../scripts/harness/v9-workflows-regression.mjs) checks for direct imports back into that directory from V9 and shared files. Verify both consumers when changing shared behavior.

## Runtime Shape

V8 Market derives its Latest Market Brief in `src/lib/market-brief.ts` from the
current parsed signal, coverage diagnostics and service-scoped change reconciliation.
The brief qualifies the existing score without changing scoring, requests or storage.
It withholds conclusions for invalid accounting or no fresh dated evidence and limits
partial, retrieval-dated or concentrated evidence. Current US social and MY news
aggregates therefore normally limit live briefs. Snapshot date is the freshness
reference when supplied; otherwise the existing client response-received time is
explicitly labelled Retrieved, independently of snapshot persistence. Empty-component
responses keep the existing no-observations surface. See `MARKET_BRIEF_DESIGN.md`.

The connected Research Watchlist derives its review view from loaded records through
`src/lib/research/watchlist-review.ts`. It reuses R2's `dueReviewReasons`: scheduled
reviews include today, while authored-review age deadlines become stale the next UTC
day. The queue includes overdue records and explicit schedules through the current UTC
Sunday, oldest date first; an independent stale deadline takes precedence over a later
schedule. Unknown/invalid dates remain unscheduled. Sorting and filtering never write
records, complete reviews, or fetch quotes. Midnight and tab visibility refresh the day.

Search and market controls reuse the connected stock switcher's state; sort and queue
choices live only in the mounted home. Default saved order is retained, with symbol and
review-due alternatives and symbol/market tie breaking. Owner actions use the existing
exact-market editable Research handoff in a new tab. Guests have no schedules or review
actions. In classic V8 (`/research-v8`), price sorts and Holdings live valuation remain
cost-only and quote-free: `ResearchRecord` has no quotes, and classic V8 never fetches
`/api/research/quotes`. In V9 (`/v9`), `useV9QuoteBatch` shares one bounded (at most 50
saved-record symbols) `POST /api/research/quotes` hydration across Portfolio (`Holdings`,
`Factor exposure`, and `Manage portfolio`) and the V9 `Watchlist`, surfacing currency-matched
live market values, unrealized P/L, weights, value-weighted factor bars, optional
`fiftyTwoWeekHigh` metadata, and live `Closest to 52-week high` / `Biggest daily % move`
sorting without ever sending local holdings quantities, accounts, or unmatched symbols.
At desktop widths (861px and up), other V9 views request only the first eight saved
listings for the sidebar. Smaller screens skip that sidebar-only request. The quote
response may carry two to five positive, finite `recentCloses` from the existing
five-day provider response. No chart request is needed for the sidebar sparkline.
Portfolio valuation compares the reported quote currency with each holding's declared
currency, including when two accounts hold the same listing. Missing or conflicting
quote currencies leave the holding unpriced and its imported cost basis visible.
V9 Watchlist intersects its saved rows with accepted browser-local holdings by
market and symbol for **Held in portfolio**. The filter combines with market, due
reviews and Triggered rules. Selecting two saved rows opens Research Compare in
selection order using the market-qualified `compareFirst` and `comparePeer` parameters.

L2/T2/T3 keep connected V8 missing-data presentation local to existing responses.
Market exposure uses an inline Research action; empty historical outcomes retain both
horizon headings and the supplied sample threshold. Research omits the annual summary
tiles only when all three amounts and reported revenue growth are absent; partial and
zero values remain visible. Availability disclosures retain per-input reasons and source
notices, and unknown causes stay unknown. Empty filing-aligned valuation keeps capability
details and warnings in an expandable disclosure.

`researchPanelCoverage` in `src/lib/research/reading-display.ts` records the existing
US-only SEC filing discovery, SEC filing-aligned valuation and US earnings capabilities.
The same gates serve filing discovery and earnings; connected MY Research presents their
limits once above the tabs. This does not classify current MY financials, chart history or
prices as unsupported. The Filings tab retains the Bursa announcements action. Historical
valuation still reads its response capability statuses before describing missing filing
facts. There are no new reads, provider calls, storage formats or scoring changes.

R3 places `ResearchEarningsTicket` in connected Research's quote band. Its public
Calendar POST supplies only the selected symbol/market and null review fields, whether
saved or unsaved. The existing 30-day UTC Calendar window and earnings providers are reused;
MY earnings coverage remains unavailable. An earnings-only request skips macro reads,
and the chronological Nasdaq scan ends once every requested symbol has a result, with
an eight-second upstream deadline. Failed coverage stays distinct from no returned date.
Optional `earningsTiming` preserves structured provider timing; old responses have no
inferred timing. No issuer-confirmation field exists, so every ticket is unconfirmed
and has no countdown. The Calendar link opens a new tab to preserve open note drafts,
using validated ticker, market and `calendarDate` with `discover=calendar`. That Calendar
view reads the single public identity without requiring a saved stock or trend scan.
Dates remain UTC calendar dates; before-open/after-close are provider labels, not
converted clock times. Neither ticket nor handoff saves or changes research.

Discover Calendar builds review deadlines locally from checked saved listings. It requests macro dates
with an empty array and checks monitored US listings separately with `type=earnings`.
V9 shares the public scan's 90-day estimates across Discover. Recovery uses `discoverySymbols` with
an empty array, unrestricted market and ticker, and no saved data. Each read has its own retry and
a 15-second deadline through body parsing. Switching calendar ranges filters the public estimates locally
and replaces the saved and macro reads. The agenda starts on the next event day and shows
MYT alongside known source times. Date-only estimates stay on their supplied date.

Business Quality and Since Review allow a server retrieval clock up to ten minutes ahead. Quotes,
reporting periods and filing dates remain bounded by both retrieval and the current time. Saved
review and evidence timestamps retain their original chronology and freshness checks.

In V9 Discover Calendar, **Download calendar (.ics)** saves scheduled personal reviews and upcoming
estimated US earnings from the loaded 30- or 90-day window. The file follows the selected saved-listing
scope across the whole window, including weeks beyond the visible grid. The single-listing earnings
handoff exports only its loaded public earnings date. An overdue review keeps its original deadline.
Each date is an all-day event with a stable listing, event-kind and source-date identifier. Earnings
carry the provider name, an unconfirmed estimate label and tentative status. Coverage beside the
button and in the file identifies the checked scope and earnings gaps. Grid filters control the
on-screen agenda. Downloading creates a local file and uses the current workspace's loaded data.

Connected V8 Market and Research mount a separate first-visit orientation. The guarded
`src/lib/v8-first-visit.ts` store keeps only version, fixed stage and concurrency revision
in `signal-v8-first-visit-v1`. Web Locks and compare-and-set prevent stale completion after
skip/restart; same-tab and native storage events reread current bytes. Invalid data is
retained until explicit Settings restart, and failed persistence is shown separately from
the existing stock Save result. The tour issues no provider request, analytics, unlock or
research write. It observes current resolved readings and successful explicit stock saves;
already-saved stocks require acknowledgement. Settings preserves open Research drafts.
Demo routes and `/start` remain separate. See [`V8_FIRST_VISIT_DESIGN.md`](V8_FIRST_VISIT_DESIGN.md).

Connected V8 Market, Research and Learn share `V8Settings`, a modal that leaves the current
page mounted. `src/lib/signal-config.ts` owns validated reads and explicit writes of the existing
`signal-dashboard-config` contract, reused by the legacy config hook. V8 Market hydrates defaults
before mounting its provider-request view; an explicit valid URL market wins over the saved
market. Page controls stay temporary. Theme retains its independent key, API and boot script.
Guest export/clear use the existing guest store; successful clear emits a same-tab event and
native storage events refresh other tabs. The clear lock snapshots affected bytes, restores
partial removals on error where storage permits, and preserves the existing identity checks on
queued writes. No private data or secrets enter settings. See [`V8_SETTINGS_DESIGN.md`](V8_SETTINGS_DESIGN.md).

- Framework: Next.js 16 with React 19.
- Language: TypeScript with `strict` enabled.
- Styling: Tailwind CSS 4 through PostCSS.
- Database: Neon serverless Postgres through `@neondatabase/serverless`.
- Deployment target: Vercel, described by `vercel.json`.

## Main Boundaries

- `src/app`: routes, layouts, and API entry points.
- `src/app/api`: HTTP boundaries for signal reads, refreshes, admin setup, and diagnostics.
- `src/components`: dashboard UI components.
- `src/hooks`: browser-side state and dashboard configuration.
- `src/lib`: market-data clients, database access, orchestration, and scoring logic.
- `src/lib/types`: shared TypeScript contracts for signal payloads.
- `docs`: repository knowledge that agents should use as the system of record, with `docs/HARNESS.md` defining how those docs and checks evolve.
- `scripts/harness`: mechanical checks that keep the repo legible to agents.

## Signal Flow

1. `src/components/v2/SignalDashboard.tsx` reads dashboard config from `useSignalConfig`.
2. The dashboard calls `/api/signals/v2` with `market`, `mode`, and `enableSocial`.
3. `src/app/api/signals/v2/route.ts` validates request parameters and calls `getSmartSignal` through a 45-second, instance-local exact-configuration cache. Concurrent identical requests share one in-flight load; explicit validated `refresh=true` requests bypass a completed entry. Engine errors and readings without confirmed snapshot persistence are never cached, so a later request can retry storage immediately.
4. `src/lib/signal.ts` starts the interactive history and previous-score reads alongside market, sentiment and institutional providers. Concurrent modes share pending raw reads within a market. Completed raw reads are discarded. The snapshot write waits for the scored result and both database reads. Re-read the context if the UTC date changes while providers are pending.
5. `src/lib/sentiment-calculator-v2.ts` normalizes active indicators into a `MarketSignal`.
6. UI components render score, tier, confidence, source coverage, articles, and component details.
7. Vercel cron calls `/api/signals/refresh` daily to pre-warm the current V2 signal snapshots used by the dashboard. A target succeeds only when its snapshot write is confirmed. The response retains every target's result and returns HTTP 503 if any target fails; HTTP 200 means all required snapshots were persisted.

Current readings expose `metadata.snapshot_persistence` independently of provider availability:
`persisted` includes the daily snapshot date, while `unavailable` carries a null date and makes
no successful-save claim. A usable public reading still returns HTTP 200 when persistence
cannot be confirmed. History, score changes and calibration remain independently qualified;
failure to assemble optional history after a confirmed write does not undo that confirmation.

The V9/V10 score reader retains the displayed reading while it retries a demonstrably
older, otherwise complete response once with `refresh=true` within the original budget.
Missing data and mismatched settings do not trigger this bypass. The replacement must
pass the same score and chart checks. Inspect `performance.getEntriesByType('measure')`
for `signal:workspace` (initial V10 mount) and `signal:score:success`, `failure` or
`recovered` (reader duration, including any bypass). These timings stay in the document
and exclude symbols, account data and URLs. They do not measure time before the reader
starts, including any earlier score preload. In Server-Timing, overlapping database
and provider durations must not be added together.

## Data Sources

### Discover, Research and Portfolio in V10.109–V10.117

The Discover map uses the filtered rankings and preserves their published ranks.
Research derives the operating profit breakdown from quarterly reports. The
Bursa bank comparison uses shared reporting periods. The ringgit comparison
requests the existing Malaysia FX series on demand and pairs changes only when
the stock and currency have the same two observation dates.

Watchlist compares the owner's saved levels with dated quotes in the same
currency. Portfolio uses priced holdings for earnings windows and reverse
stress. Candidate comparisons reuse loaded risk history and add one chart.
Both baskets use the same intervals. Pulse replay verifies archived score
details before applying today's weights to the first shared close in the
period. These scenarios run in the browser. Chart requests carry listing
identifiers and market, while quantities and hypothetical weights stay local.

### Discover and Research updates in V10.101–V10.108

The scan can carry the observed three-month starting close, dates and endpoint
basis. Research checks the same listing, price and chart history before it
offers a matching window. The usual 66-point chart and ranking formulas stay
unchanged. Verified trading-session dates come from existing scan metadata.
Older scans remain readable without these fields. Financial gap explanations
and refresh feedback reuse the current scan.

Bursa checks both retrieval times at receipt and applies the larger positive
clock offset, bounded at 30 seconds, to price expiry. The quarterly summary,
drawdown markers and common-period comparisons reuse loaded snapshot data.
See [decisions](DESIGN_DECISIONS.md) and [checks](TESTING.md#v10101-through-v10108).

### Discover and Research updates in V10.88–V10.100

The US comparison intersects the current and year-ago dates in two loaded
snapshots. The quarterly trend opens its source figures without another
read. Reversals can prefill a quarterly question. The inbox can use an exact
older target from the same history and preserves reviewed outcomes.
Cash and earnings changes use equal spans. Sensitivity cells update the
valuation inputs while price and shares stay fixed.

Discover uses the current group for rule previews and sector contributions.
Exit explanations and consistency counts reuse the saved screen's bounded
scan history. Bursa restores the two listing identities and sector within a
tab. Its financial view reads up to three aligned years from the existing
pair of MYR histories. See the [design decisions](DESIGN_DECISIONS.md) and
[verification steps](TESTING.md#v1088-through-v10100).

### Discover and Research updates in V10.75–V10.87

Trending keeps the selected question with the listing on the return trip.
An explicit peer search can use other loaded leaders and contenders while
leaving filters intact. Rule previews and sector statistics use loaded rows.
Saved screen visits distinguish missing inputs from measured changes.
The Bursa comparison accepts two verified search results and preserves each
listing's search ticker when opening Research.

The existing SEC Company Facts response supplies standalone quarters for
the four-quarter strip, the annual comparison and cumulative cash analysis.
The earnings timeline keeps calendar estimates separate from filing dates.
Valuation scenarios reuse the implied growth calculation and its inputs.

Annual and quarterly questions stay in separate browser records. One manual
inbox refresh reads a listing for both. Each review freezes an outcome.
Carrying forward creates the next inbox baseline without editing the original
figures. See [quarterly evidence](V10_86.md) and [review history](V10_87.md).

### Discover and Research updates in V10.62–V10.74

Trending explains missing evidence separately from failed filters. Rank history
can retain comparable component values. Saved screens and pullback follow-ups
use bounded local observations. Peer checks and Bursa pair comparisons run on
request and reuse the Research snapshot reader.

US Research uses the existing SEC Company Facts response for standalone quarters,
closing balances and an optional sixth earnings baseline. Automatic balance warnings
require the same annual sales concept and matching filing evidence. Quarterly
and annual comparisons remain separate. Historical growth and per-share views
withhold comparisons without compatible periods, definitions or share bases.

Saved questions continue to use local v1 storage for the original rules. Threshold
and conversion rules use a separate v2 key. The inbox evaluates loaded evidence
and lets a guest refresh one listing at a time. Requests carry listing identifiers.
Notes and thresholds stay on the device. See [verification](TESTING.md#v1062-through-v1074).

V10.49–61 reuse the existing scan, symbol and filing readers. Discover keeps the
selected explanation on the browser history entry. Research validates current
listing evidence separately. An explicit `classification=retry` on the existing
symbol GET requests a bounded exact-listing check. A completed retry expires
the shared entry for that listing. The next ordinary read repopulates it.
See [V10.49](V10_49.md).

Ideas, near matches, price pullbacks and sector comparisons do not change
rankings or Signal scores. Bursa comparisons use a curated set and on-demand
reads. Annual statements carry optional SEC revenue start and accession metadata
for comparability and filing links. Questions are saved only on explicit request
in the guest browser. See [verification and coverage](TESTING.md#v1049-through-v1061).

V10.36–48 adds read-only context and local analysis. Malaysian rates use Bank Negara Malaysia CSVs. The on-demand `/api/signals/malaysia-trends` route accepts a fixed series name and reads public BNM and data.gov.my files. Concurrent identical downloads share one bounded read within a process. Neither panel changes Signal scores. The workspace shares successful complete quote batches briefly in memory.

SEC N-PORT and insider analysis use local quarterly extracts and explicit fund or issuer identity checks where available. Dated performance, supplemental company inputs and decision journals also use local files. These tools do not send imported files to the server. See `docs/V10_36.md` through `docs/V10_48.md` for individual data requirements and exclusions.

Malaysia Research also requests annual and quarterly `OrdinarySharesNumber` in the
existing Yahoo fundamentals time-series call. Its raw value is an integer share
count even though Yahoo labels these entries with the statement currency (`MYR`).
The adapter checks exact symbol, series, period, calendar date and value. Valuation
keeps `shareCount`, `shareDate` and `shareSource` separate from annual diluted
averages and the quote timestamp. Known later splits withhold the dated count;
unverified subsequent issuance and buybacks stay disclosed. A non-MYR quote cannot
be combined with MYR financials. No historical snapshots are rewritten.

Company logos remain unconfigured. The current Yahoo payloads have no validated
logo field. Logo.dev is a possible optional integration, but its documented ticker
API requires a publishable key; its free commercial tier requires attribution.
Before enabling it, verify actual US and `.KL` ticker coverage and preserve a ticker
fallback for missing images. Do not guess a company domain from its name or treat
a numeric Malaysia ticker as a US symbol. See
[ticker API](https://www.logo.dev/products/stock-ticker-logos) and
[pricing](https://www.logo.dev/pricing) (checked 22 October 2026).

- Yahoo Finance helpers provide VIX, indices, stocks, quotes, and Malaysia currency-volatility proxy data.
- Malaysian core reads isolate the optional US VIX fetch from the local USD/MYR volatility proxy. The optional VIX request has a three-second cancellation limit; a usable FX proxy can complete without VIX, while missing FX can use the explicitly labelled valid VIX fallback. If neither is usable, orchestration fails before signal snapshot persistence. Missing VIX stays null in raw data and optional context instead of becoming a synthetic reading. US VIX requests retain their existing required-source behavior.
- Cboe daily market statistics provide the US put/call options-positioning input.
- NAAIM provides weekly active-manager exposure for US positioning context.
- FRED pages provide the non-scored Buffett Indicator valuation backdrop, 10Y–3M yield spread, and Chicago Fed NFCI context.
- Yahoo Finance provides the one-year S&P 500 equal-weight (^SP500EW) versus cap-weight (^GSPC) breadth comparison.
- Bank Negara Malaysia's FMIP benchmark-yields page provides native MGS 3Y/10Y, OPR, MYOR, and short-term bill context when the market is MY.
- Live RSS feeds provide contextual news. Reddit retail sentiment is available only through configured application OAuth (`REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, and a truthful `REDDIT_USER_AGENT`); missing credentials leave that source explicitly unavailable without an anonymous fallback.
- StockTwits is disabled by default while its public API is under provider review. Operators with confirmed access can opt in with `STOCKTWITS_ENABLED=true`; access challenges trigger a bounded cooldown and the social score continues with available sources.
- Institutional data is loaded through `institutional-service`.
- Snapshot history is persisted through `src/lib/db.ts` when the signal route runs.
- User-authored watchlist, thesis, checklist, notes, accepted evidence provenance, decision-journal context, a narrow position plan (with an optional explicit price currency that is never inferred or converted), and a bounded 25-entry review history are persisted through `/api/research/watchlist`; provider/sample market data remains separate from these records. The server appends immutable review snapshots so clients can update the current draft without rewriting history.
- Backup export and decision-packet creation remain unavailable until `/api/research/watchlist` has successfully loaded, and both operate on persisted records rather than seeded client examples.
- `/api/research/symbol/[symbol]` combines cached Yahoo Finance daily OHLCV data with locally calculated technicals and bounded annual fundamentals. US snapshots normalize up to five SEC Company Facts periods; Malaysia snapshots normalize up to five Yahoo Finance annual periods because Bursa historical data products require separate licensing or subscription. Both retain per-metric gaps and provider provenance, and Malaysia explicitly asks users to confirm decision-critical values against issuer Bursa announcements. The research chart defaults to EMA20, EMA50, and SMA200; it also calculates RSI, MACD, ATR, ADX/DMI, Supertrend, and range-start anchored VWAP. Visible-range swing-anchor VWAP, daily-bar-estimated Volume Profile, and comparative-strength rebasing are presentation calculations over that validated chart data. US chart comparison uses VOO and Malaysia chart comparison uses the FBM KLCI Yahoo alias; these comparisons are evidence-only. Valuation metrics are derived from current Yahoo price plus the latest available annual inputs rather than copied from an opaque multiple, and missing inputs remain unavailable. US research snapshots also include a one-year VOO passive-baseline comparison using adjusted closes when available; benchmark failure degrades independently and does not change the composite signal. Malaysia research marks the US passive benchmark as not applicable.
- `/api/learn/replay/[symbol]` reuses the filing-aligned historical valuation boundary for US companies. `GET` returns one eligible annual observation while keeping the next observation server-side; `POST` reveals only the immediate next eligible observation after validating a bounded view, confidence, supporting evidence, contrary evidence, and invalidation commitment. Malaysia fails closed until an approved point-in-time fundamentals source exists. Learn progress, evidence-board drafts, thesis exercises, and reflections remain browser-local in v0.1 and do not enter Research persistence or analytics.
- `/api/learn/business-replay/[caseId]` serves curated v0.2 historical-pattern exercises. `GET` returns one known-as-of financial snapshot without the next report; `POST` validates a bounded business-driver commitment before returning the immediate next snapshot. Exercise values remain explicitly illustrative rather than public-issuer facts. v0.2 mastery uses a separate browser-local version-2 key and never migrates or overwrites v0.1 progress.
- `/api/learn/investment-replay/[caseId]` serves curated v0.3 investment-analysis cases. `GET` exposes only the financial, valuation, estimate, rate, macro, event, and narrative evidence known at the checkpoint. `POST` requires a bounded thesis, scenario, supporting evidence, contrary evidence, invalidation, and confidence before the server-only next checkpoint is revealed. v0.3 mastery and the append-only decision journal use validated, version-specific browser-local contracts and do not mutate Research records.
- `/api/learn/trading-replay/[caseId]` serves curated v0.4 candle cases. `GET` returns candles only through the replay checkpoint plus explicit spread, slippage, and fee assumptions. `POST` validates a complete trade or `No Trade` commitment and the current candle identity, then returns only the immediate next candle. Indicator calculations consume visible candles only; future candles remain in a server-only fixture. v0.4 has no brokerage, alert, order-routing, or live-execution path.
- SEC Company Facts payloads are fetched without raw Next.js data caching because large issuers can exceed the framework's per-entry cache limit. The service parses that payload immediately and caches only the compact normalized current values plus five annual periods for six hours. Yahoo annual time-series responses use the same bounded five-period output and a six-hour fetch cache.
- `GET /api/research/valuation-history/[symbol]` is a separate six-hour-cached, public-market-data boundary for at most eight US annual filing observations. It reuses the SEC Company Facts and Yahoo chart adapters but requires one accession, fiscal range, filed date, USD unit set, strictly post-filing close, and reconciled split basis per observation. It exposes P/E, price-to-sales, and FCF yield only when their exact inputs are safe. Malaysia and analyst estimate/revision history remain explicit unavailable capabilities. It receives no holdings or authored research and never mutates research state. See `docs/historical-valuation.md`.
- `/api/research/assist/[symbol]` turns the same validated Yahoo and SEC snapshot into a source-linked journal review queue. Starting a watchlist review automatically prepares this queue; users can accept individual findings and add or edit their own analysis before saving. When `KIMI_API_KEY` is configured, Kimi may synthesize drafts from those supplied facts only; invalid, unsupported, or unavailable AI output falls back to deterministic evidence findings. Findings never update a saved record until the user explicitly accepts and saves them; accepted findings retain a frozen copy of their source labels, links, values, and reporting periods in the current record and each subsequent review snapshot.
- `/api/research/discovery` ranks 74 curated US listings using the [Discovery rules](trend-discovery.md). It returns up to ten leaders, ten contenders, eight Early trends and eight Recovery stocks with separate coverage for chart inputs, SEC fundamentals, valuation, earnings and holder filings. Ranking version 4 separates the expanded universe from older scans. Only Trending feeds Picker and only leaders enter the performance cohort.
- V9 Market Pulse shares one 90-day calendar read with an empty saved list across pending, saved and refreshed readings. **Next up** under sentiment groups simultaneous releases by instant and shows known times in MYT. Expand for up to four time slots, individual release details and local US sector matches. Pending times stay separate. Replay hides the current calendar. Opening a release reads `/api/signals/event-history` for the market and optional US series. BLS supplies CPI and payrolls, while FRED supplies GDP and PCE. The two latest changes may be revised. Yahoo supplies index closes for a comparison around the prior scheduled date. Historical readings and prices can fail independently.
- The Research `Picker` workspace runs that same bounded Discovery scan only after explicit user action. It can reuse a saved transparent Discovery policy, apply risk, score, existing-watchlist, sector-cap, and pick-count constraints, and store up to twenty browser-local paper baskets. The selected horizon is a measurement deadline rather than a ranking input. Saved basket symbols refresh through the existing quote boundary independently of later Discovery membership; the first available observation on or after the deadline is frozen alongside an optional VOO observation. Picker does not mutate research records, place orders, or convert observational results into a candidate-specific forecast.
- `/api/research/alerts` evaluates the bounded monitoring contract in `docs/research-alerts.md` for the current research watchlist. It reuses validated research snapshots so technical and period-provenanced current valuation/fundamental rules share one evidence contract, and it degrades individual ticker or provider failures without blocking the remaining alerts.
- Version-1 structured thesis triggers extend the existing `monitoring_rules` JSON contract without a new column. Up to ten fixed-enum numeric rules are parsed and evaluated by the pure domain contract in `docs/structured-thesis-triggers.md`; malformed persisted extensions recover to an empty flagged set, settings saves retain optimistic revision safety, and later explicit reviews freeze the current rules in immutable history. Matches join Alerts and the privacy-bounded digest, while Queue creation remains an explicit browser-local action with stable per-rule deduplication.
- Version-1 primary-document evidence extends the existing `accepted_evidence` JSONB value inside the current version-3 evidence bundle without a new column. Version-2 bundles remain readable and migrate with an empty factor-assumption set. Up to 25 bounded exact excerpts retain fixed source metadata, an HTTPS citation, capture method, and deterministic content fingerprint; `mode: evidence` applies only that evidence set under the existing optimistic revision. Full reviews freeze citations in immutable history. The Filings workspace compares captured versions without interpreting prose, and `GET /api/research/filings/[symbol]` discovers bounded metadata from fixed official SEC origins only. It constructs official filing links, requires a configured operator contact, never proxies documents, and degrades independently. Malaysia remains explicit manual HTTPS capture with Bursa/issuer verification guidance. See `docs/primary-document-evidence.md`.
- `/api/research/calendar` validates a 30-day or 90-day POST body of up to 50 unique saved market and symbol pairs. The optional `discoverySymbols` query accepts up to 50 ticker symbols for US earnings. The UI sends only symbols from the public scan in this query. Calendar separates Discovery earnings from saved events and deduplicates visible dates by listing. Nasdaq and the Fizland fallback supply estimated US earnings. Partial feeds retain successful dates. A separate `macroEvents` collection aggregates Fed and BNM policy meetings, BLS CPI and employment, BEA GDP and personal income and outlays (PCE), and OpenDOSM inflation, employment and growth releases. The BLS fallback schedule is date-bounded and disclosed. An empty watchlist still receives market-wide dates.
- Discovery, Alerts and Calendar share six-hour caches keyed by Nasdaq date or Fizland week. Only complete, validated public responses enter the cache. The [earnings fallback](trend-discovery.md#earnings-coverage) uses the same eight-second deadline. Fetches skip raw response caching so stalled bodies cannot hold the route open for a background cache write. Each request filters the completed rows to its own symbols.
- `/api/research/notifications/deliver` is the authenticated scheduled delivery boundary for the same research attention state. It batches the full watchlist into a bounded signed webhook digest, uses a recoverable 15-minute delivery lease plus a receiver-visible idempotency key, and becomes a safe no-op when webhook configuration is absent.
- `/api/research/notifications/settings` persists the default user's enabled state, daily versus urgent-only mode, and optional UTC quiet hours without exposing webhook credentials. It also returns a bounded delivery-event history containing delivery IDs, item counts, status, and sanitized failure details. The scheduled delivery route applies these preferences before sending and records delivered, failed, and deduplicated outcomes.
- Signal is an installable PWA with a deliberately bounded offline shell. The versioned service-worker cache contains only the offline fallback, manifest, and repo-owned icons; navigations remain network-only and no API, research, auth, sync, analytics, or browser-local planning data enters Cache Storage. See `docs/pwa-offline-web-push.md`.
- Opt-in Web Push extends the authenticated scheduled research digest path under the existing private-sync bearer. Subscription capabilities are allowlisted, bounded, AES-256-GCM encrypted at rest, and owned by the single default user. Push payloads contain generic counts plus a same-origin Alerts path only, while delivery preserves per-subscription dedupe, leases, retry/backoff, and disable-on-404/410 behavior.
- Saved research is behind a single-owner access boundary (`src/lib/owner-access.ts`). Watchlist reads/writes, backup restore, notification settings, research memory, expectations, calibration, valuation plans and the inbox's saved-attention enrichment check an HttpOnly, SameSite=Lax `signal_owner` cookie in every handler before processing a body or touching storage/providers. A missing/invalid cookie returns `401`; an absent or invalid `OWNER_ACCESS_SECRET` returns typed `503 OWNER_ACCESS_UNCONFIGURED` (fail closed). `/unlock` posts the secret to `/api/owner/session`, which compares SHA-256 digests in constant time and issues a 30-day HMAC-SHA256-signed issue time; rotating the secret revokes every cookie. The secret is never stored in the browser. This is not multi-user identity; storage still uses the single `default` user. Bearer-protected sync, push and scheduled-delivery routes keep their own secrets. Client states distinguish an unlockable browser from an unconfigured deployment; unlock preserves a safe same-origin pathname, query and fragment. Private-panel Save failures preserve mounted drafts and offer explicitly labelled new-tab unlock, followed by another explicit Save. Memory's browser-local fallback is labelled and cannot automatically POST until a server read succeeds.
- `/api/research/sync` is an opt-in single-user ciphertext vault protected by the server-only `RESEARCH_SYNC_BEARER_SECRET`. The browser reuses the bounded AES-GCM backup envelope, the route structurally validates ciphertext without receiving its passphrase, and an expected remote revision prevents silent overwrite after a stale check. The access token and encryption passphrase remain mounted-page state only. This is not multi-user identity, account recovery, or automatic conflict merging.
- The Research `Outcomes` workspace calculates decision-learning summaries from the immutable review history already returned by `/api/research/watchlist`. It groups only explicitly resolved prior-review assessments by saved decision, confidence, and market; unresolved links remain visible, and observed-price changes are labeled as incomplete context rather than benchmarked returns.
- The Research `Portfolio` workspace aggregates saved position plans into allocation, concentration, defined-risk, and scenario views. It requests existing five-year chart endpoints for at most the twelve largest plans, calculates beta against VOO or FBM KLCI plus pairwise return correlations only with sufficient overlap, and keeps missing histories or invalid position-plan inputs out of covered totals.
- The same Portfolio workspace can restore and explicitly import a separate version-1 browser-local holdings snapshot described in `docs/portfolio-holdings-import.md`. The client parses a bounded canonical CSV, rejects ambiguous aliases and duplicate identities, previews add/skip/replace effects, and requires confirmation before local persistence. Exact market+symbol reconciliation may reuse an already hydrated research quote; unmatched holdings remain visible, mixed currencies are never combined without an explicit FX input, and missing market values stay unavailable. An exact match can explicitly enqueue one deduplicated browser-local thesis-challenge review without copying account, quantity, cost, currency, balance, or provenance data into the Queue. Workflow analytics may record only the fixed Portfolio-holdings Queue action and its later source-return, review-start, and completion steps. Holdings, cash, tickers, accounts, quantities, values, and provenance remain excluded from analytics, research records, encrypted research backup/sync, server APIs, and brokerage/order behavior.
- The Portfolio transaction importer stores a separate version-1 browser-local ledger described in `docs/portfolio-transaction-import.md`. Its canonical CSV uses the exact account label plus broker transaction ID as identity, validates type-specific security and quantity requirements, previews every accepted and rejected row, defaults to add-only, and requires a second acknowledgement before replacing exact matches. It does not retain raw CSV text, overwrite holdings, infer signs, calculate returns or tax lots, convert currencies, call a transaction API, or emit transaction content to analytics.
- The read-only transaction reconciliation surface described in `docs/portfolio-transaction-reconciliation.md` derives quantities from explicit buys and sells and derives cash from documented type directions, then compares those values with the independently stored holdings snapshot by exact account, security, and currency. It mutates neither source, keeps currencies separate, labels unexplained values as possible missing opening history, and treats corporate actions, transfers, reinvestment, gross/net ambiguity, FX, performance, and tax treatment as unsupported rather than inferred. A non-matching security row with an exact canonical or declared provider-symbol Research match can explicitly enqueue one deduplicated browser-local thesis-challenge review under the canonical ticker without copying account, quantity, difference, cost, currency, balance, transaction, or provenance data into the Queue. Workflow analytics may record only the fixed Portfolio-reconciliation Queue action and its later source-return, review-start, and completion steps.
- Covered attribution described in `docs/portfolio-covered-attribution.md` uses only exact reconciled holdings, their accepted snapshot average costs, and exact current watchlist prices to show currency-scoped unrealized price contribution. Explicit dividends, fees, and taxes remain separate. Uncovered holdings stay in coverage denominators, while realized contribution, FX, tax results, return percentages, and total-performance claims remain unavailable.
- Version-1 explicit factor assumptions extend the existing `accepted_evidence` JSONB bundle to version 3 without a new column or endpoint. A fixed ten-factor taxonomy records user-declared rise direction, materiality, evidence date, optional bounded note, and optional same-record evidence/citation link; `mode: factors` replaces only that set under the existing optimistic revision, while full reviews freeze it in immutable history. The Portfolio matrix joins assumptions to local holdings by exact market+symbol, separates every account and currency, weights only known current values, and reports value/count coverage plus unmatched, unpriced, and undeclared holdings. No sector, prose, AI, market score, or price behavior creates an assumption. See `docs/portfolio-factor-exposure.md`.
- The Calendar workspace restores a separate version-1 browser-local dividend and cash-flow plan described in `docs/dividend-cashflow-calendar.md`. Exact account and currency filters never aggregate or convert currencies. The server-side Nasdaq discovery boundary accepts only a validated exact matched US ticker and returns declared metadata with source and fetched-at evidence; confirmation, edits, quantities, illustrative arithmetic, notes, cash plans, revisions, and removals remain local. Queue handoff uses a stable per-event key, while the local since-last-visit event count receives only a date/type/symbol projection. Planning records never change actual holdings, cash, transactions, research, analytics, backup, sync, or signed delivery.
- The Portfolio pre-trade sandbox applies at most twenty explicit session-only legs to a copied holdings snapshot through the pure version-1 contract in `docs/portfolio-what-if-sandbox.md`. It rejects ambiguous or oversold baskets atomically, keeps cash and values isolated by account/currency, reuses exact research, position-risk, and policy contracts only where evidence is available, and never persists a draft or sends scenario content to an API or analytics event.
- The Portfolio saved-scenario library stores at most eight validated market, sector, or currency stresses in browser-local storage. Applying a scenario is deterministic and allocation-weighted; it never updates a research record and it labels results as illustrations rather than forecasts.
- In owner Watchlist Insights, open Decision Outcomes, view the timeline and outcomes, and expand **Decision journal breakdown**. Each original decision contributes once per table. Groups use all nine checklist answers and recorded 10-K, 10-Q or 8-K citations captured and published by the decision time, including manually recorded citations. These counts describe the owner's saved assessments. A percentage needs at least five resolved decisions with known evidence in that group, matching the Decision Review Lab threshold. Pending and unresolved decisions remain visible in the denominator counts but do not enter the correct share. Missing legacy answers or citation sets stay unknown, and invalid assessment links are counted separately. No provider request, telemetry event or persistent change is needed to open this view.
- The Outcomes Decision Review Lab stores at most 100 browser-local act-or-pass observations with a 1M, 3M, 6M, or 1Y measurement horizon. Once a horizon is due, it uses the validated five-year chart boundary to freeze the first available candidate and VOO or FBM KLCI session, maximum drawdown, maximum favorable move, benchmark-relative change, and the act-or-pass decision effect. Legacy records migrate to a three-month horizon, missing benchmark entries are backfilled from the first available session after recording, and frozen outcomes are never rewritten. Action, confidence, and horizon cohorts withhold statistics below five observations, label 5–19 as preliminary, and require 20 for established evidence. This browser-local review evidence remains separate from persisted research, holdings, orders, fees, dividends, and brokerage returns.
- The collapsed `Since last visit` utility waits for the canonical saved watchlist, then lazily composes existing market-signal, calendar, alert, investment-policy, inbox, and source-health boundaries into one briefing. A versioned browser-local checkpoint stores bounded record fingerprints and US/Malaysia posture snapshots only after explicit `Start tracking` or `Mark caught up`; it does not write research records. Independent provider failures remain visible as partial-briefing warnings while successful sections and the deterministic top-three action ranking remain usable.
- The Research `Today` workspace auto-loads that same non-mutating briefing contract and adds due browser-local Queue tasks. It exposes at most three deterministic immediate actions with their source and owning destination while retaining Queue, Alerts, Calendar, Changes, Filings, and Sources as directly addressable workspaces. Compact overdue-review, near-term-event, triggered-alert, incomplete-Queue, and degraded-source summaries are projections only; their owning workspaces remain authoritative.
- Today return context uses only the fixed `returnTo=today` query value. A version-1 browser-local continuation stores an allowlisted Market or Research destination, optional validated ticker, fixed detail tab, review-mode flag, and timestamp for at most 90 days; it stores no authored content and creates no network or analytics payload. Opening or returning from Today never acknowledges, completes, saves, or otherwise mutates the owning state. Watchlist remains the default `/research` workspace until the Task 0 real-use promotion gate passes.
- The research journal offers session-only Core, Quality compounder, Growth, Value, Income, and Turnaround templates. A selected template changes question-led narrative guidance and evidence priorities only; it never auto-fills claims, toggles checklist items, changes the calculated decision, or persists a strategy classification. Workflow templates may still narrow the visible narrative fields while the selected strategy lens guides those fields.
- The Research `Map` workspace builds a deterministic in-memory relationship graph from saved ticker records, current watchlist sectors, and accepted-evidence provider names. Edges exist only for a shared known sector or shared provider; market membership and text similarity do not create inferred links.
- The Backup workspace supports manual cross-device transfer by rendering the existing versioned AES-GCM envelope as copyable ciphertext and accepting the same ciphertext by paste. PBKDF2-SHA-256 key derivation, passphrase boundaries, payload validation, and explicit add-only or replace-matching import remain shared with file backup. A revision comparison is shown before import; the manual package path itself requires no sync server, account, or passphrase recovery.
- The Alerts workspace can request browser-native notification permission explicitly and store an enabled/risk-only preference in that browser. A stable digest suppresses unchanged active alerts, notification text is bounded, and disabled, denied, malformed, or unsupported states fail closed. These notifications require Signal to remain open; the signed webhook remains the background-delivery path.
- The Research `Peers` workspace loads the existing validated current symbol snapshots for one subject and up to five editable watchlist peers. Suggestions prefer matching industry and then sector; median and percentile calculations retain per-metric coverage. Historical filing observations live only in the selected ticker's Valuation tab and are not used as peer-distribution inputs.
- `/api/source-health` runs bounded, non-destructive probes for storage and selected external providers, then combines those results with configuration-only and normal-flow-only source states. The Research `Sources` workspace keeps healthy, degraded, unconfigured, and unchecked states distinct and lists cadence, coverage, and affected features without exposing secrets.
- `/api/signals/replay` reads the persisted `signal_snapshots` contract for one market, interpretation mode, and source-toggle state. The `Replay` workspace selects and compares full observed snapshots while keeping reconstructed score-only rows out of evidence replay; it never infers a ticker decision from a market posture.
- In Market Pulse, **What changed today?** opens the intraday timeline for the selected market, lens and source setting. A direct link can open it with `/v9?view=market&tab=today`. The read-only `/api/signals/intraday` endpoint compares adjacent recorded observations for that configuration within one UTC day. The daily replay and chart continue to use daily snapshots.
- The `Export` research workspace freezes the selected saved research revision into a timestamped Markdown decision packet. It may include the latest full observed market replay snapshot, records missing context explicitly, and creates a print-ready browser document for Save as PDF without a server-side PDF dependency.
- The `Usage` research workspace summarizes a bounded 180-day workflow-event log stored only in the current browser. The event contract accepts fixed workflow names and enum attributes plus an optional short-lived UUID workflow correlation ID, rejects unexpected fields, excludes symbols and authored research content, deduplicates development double-fires, caps history at 2,000 events, and supports local disable and clear controls without any analytics API or third-party destination. Pathways report openings, correlated completions, completion percentage, active days, and last use. The Today pathway additionally separates action opens from correlated destination reaches so the roadmap's open-to-detail gate can be measured without recording the destination ticker or authored content.
- The Market `Exposure map` joins the current signal's active scored drivers with the saved same-market watchlist. A pure rule layer maps driver families and explicit sector classifications to higher, moderate, lower, or unmapped connections; ownership and review age affect display priority only. The map does not estimate beta, holdings look-through, revenue geography, price sensitivity, or a security decision.
- V8 Market (`MarketV8Exposure`) reads the saved securities of the active workspace (guest device storage, or the owner watchlist after an owner-session check), classifies up to 20 same-market symbols by exact match through `/api/research/search`, and maps Yahoo sector names to the rule names with `normalizeExposureSector`. `MarketV8Outcomes` summarises `selectSimilarScoreOutcomes` for 7 and 30 days and links to the full History calibration.
- The Research `Changes` workspace runs a bounded, two-at-a-time scan over at most eight saved records using the existing assisted-research endpoint. It compares current source IDs, values, and reporting periods with frozen accepted evidence, keeps new, changed, and unchanged states distinct, and stores only a bounded local dismissal list. Staging a finding attaches its sourced evidence to an editable review without changing thesis text.
- The Research `Evidence` workspace derives a field-level quality map from saved thesis text and accepted evidence. Seven fixed rules classify each field as supported, stale, conflicting, assumption, or missing; reporting periods take precedence over acceptance time for freshness. Coverage can create a source-labelled Queue task, but it never changes thesis text, checklist state, or the saved decision.
- The Research `Policy` workspace evaluates saved plans and decisions against browser-local limits for single-name allocation, sector allocation, evidence coverage, review age, and optional Ready/DCA valuation state. Missing allocations are excluded from concentration totals, every breach remains advisory, and a breach may create a provenance-labelled Queue review without mutating research.
- The Research `Currency` workspace combines saved average cost or planned entry, hydrated current quotes, user-supplied entry/current USD/MYR assumptions, and browser-local dividend/fee adjustments. Price and FX contributions remain separate, missing inputs stay unavailable, and any comparison with a saved benchmark is labelled as potentially period-misaligned context.
- The Research `Filings` workspace compares structured accepted-evidence sources with the prior immutable review snapshot. It retains added, changed, removed, and unchanged states, groups navigation categories through disclosed label matching, and preserves provider citations. It explicitly does not claim to diff raw filing prose, guidance language, or management intent that the current provider contract does not expose.
- The Market `Score sensitivity simulator` recalculates active normalized indicator scores against the current configured weights and neutral missing-source reserve. It shows the simulated tier, weighted-point changes, current weight regime, and engine-equivalent alignment conflicts while keeping the live signal immutable. It deliberately does not change raw inputs or trigger a new VIX regime.
- The Research `Queue` workspace is the shared execution layer for manual reviews plus Thesis Changes, Calendar events, Alerts, Market Exposure prompts, and Portfolio review prompts. It stores at most 100 browser-local ticker/template/source/due-date tasks, keeps one pending connected task per ticker, template, and source, and synchronizes same-tab or cross-tab changes without a server write. Connected tasks expose a deterministic return action to their owning Market or Research workspace; manual tasks have no invented source destination. Source navigation does not alter the task or research record. Five fixed templates select a smaller narrative-field set in the existing review editor, while the full checklist, valuation and target-zone controls, position plan, decision journal, accepted evidence, optimistic revision check, and explicit save remain unchanged.
- The Research `Backup` workspace serializes only persisted research records, validates them against the normal record boundary, and encrypts/decrypts entirely in the browser with PBKDF2-SHA-256 plus AES-256-GCM. Imports are limited to 100 records and 2 MB, require a decrypted preview, default to add-only, and require a second explicit acknowledgement before replacing matches. `/api/research/backup` accepts plaintext only after that local approval, revalidates every record, never deletes unrelated records, preserves review history, and advances the stored revision on replacement.
- `AppNavV6` owns the shared Ctrl/Cmd+K command palette. Its fixed route/theme commands are extended by Market configuration actions or Research workspace/ticker/saved-view actions, and the palette contains no mutation command for saved research. On Research, `local-search.ts` builds a bounded in-memory index only from records already accepted by `parseResearchRecord` plus Queue tasks already accepted by `parseResearchWorkflowTasks`. It searches fixed ticker/company, authored thesis, accepted-evidence label/source, primary-document title/identifier, and Queue template/source fields; evidence values, filing excerpts/URLs, Queue dedupe keys, holdings, transactions, accounts, credentials, backup content, and unrelated state are excluded. Matching has deterministic per-owner caps, emits no request or analytics content, and routes to the exact Research Overview, Filings ticker, or Queue task without mutation. Saved-record and Queue-storage failures degrade independently. Research saved views are capped at eight in browser storage and capture workspace, watchlist query/filters, ticker, detail tab, and comfortable/compact density; applying a view uses the existing URL-state boundary and never edits a research record.
- First-run setup stores only the validated version-1 `signal-first-run-setup-v1` lifecycle,
  selected-market, fixed completion-step, and optional-monitoring enums. It derives watchlist or
  holdings, saved-review, scheduled-review, and structured-rule completion from the existing
  Research and Portfolio owners. A first-ever empty owner state opens setup automatically;
  existing Research, Portfolio, or Queue state is not changed or auto-replaced. Setup actions route
  to the existing watchlist add, Portfolio import, and Research review surfaces. Skip, restart, and
  malformed-progress recovery touch only the setup key. The `/demo` route is a separate mounted
  session with no setup, Research, Portfolio, Queue, analytics, backup, sync, or provider write.
- `StartGuideV6` independently requests the existing US signal and Discovery boundaries. It filters the signal article feed to the browser's current calendar date, excludes undated and older headlines, keeps those headlines labeled as market context, and links into existing Research workspaces without mutating research or portfolio state.
- Discovery supports up to five browser-local custom universe policies over the existing curated US provider scan. Sector, dollar-volume, risk, and extreme-valuation rules determine eligibility; up to three bounded preferences adjust a separate policy score. The default discovery score and rank remain visible and unchanged, every adjustment is explained, exclusions retain reasons, and unsupported Malaysia coverage is not implied.
- A scheduled refresh path precomputes the default V2 market/mode combinations once per day so the dashboard is less dependent on first-visitor refreshes.

## Architecture Rules

V8 Research home's Holdings tab reads the existing validated browser-local holdings snapshot.
It uses the shared reconciliation and summary helpers with no current quotes: cost and cash
stay separated by currency; current prices, market values and weights remain unavailable.
Exact saved market/symbol matches open V8 Research. The import/update link opens the existing
Portfolio workspace. Rendering and navigation never write or transmit holdings data.
When holdings and cash have different source labels or import times, the cash rows retain
their own attribution even for a single cash account. The overall snapshot update time does
not replace the original import time of a retained cash balance.

- Full Research initializes from persisted active records only. Demo watchlist values are
  never a fallback for loading, empty or failed saved-record reads. Deep-linked ticker
  selection is resolved only after that read succeeds.
- New Research review journals retain their observed quote currency. Decision calibration
  freezes original and later price currencies separately; legacy missing currencies remain
  explicit, and cross-currency or unknown-currency returns are withheld rather than inferred.
- V2 score requests omit unused Aura retrieval. Provider/institutional reads and independent
  snapshot/history reads overlap; snapshot persistence remains awaited. The full orchestration
  retains Aura by default for existing callers. Saved-record and archive-marker reads overlap.

- API routes must validate external parameters before calling services.
- Data parsing and normalization belong near the boundary where the data enters the app.
- Scoring rules belong in calculator/service modules, not in UI components.
- UI components should render typed signal payloads and avoid duplicating scoring logic.
- External clients should stay in `src/lib` and expose typed helper functions.
- Generated docs under `docs/generated` should be updated by scripts, not hand-edited for long-lived facts.

### Guided everyday Research

Research editing keeps one in-memory draft across three steps: Thesis, Evidence,
and Decision. The first step shows core narrative prompts; extra narrative,
strategy guidance, assistance, and position planning use native disclosures.
Step navigation and disclosure toggles never persist a record. Save review uses
the existing mutation and history path, and Cancel discards the draft. Workflow
handoffs keep their focused fields and expand the additional narrative section.
The optional assistant mounts only on first expansion and stays mounted while
switching steps. Review tools likewise mount on first opening and retain their
current panel when the outer disclosure closes.

The reading view consolidates readiness details, collapses fundamentals and
review history, and removes the duplicate checklist/decision card. V8 keeps one
primary next action and a single collapsed collection of all research checks;
provider coverage remains visible in one expandable notice. Version navigation
and every existing workspace destination remain unchanged.

## Reading-first Market and Research

The connected V8 pages default to a basic reading with an explicit Detailed view toggle (`aria-pressed`, one fixed label). The separate Reading view / Advanced tools links switch routes.
Research keeps Overview, Financials and Valuation available without authoring anything.
Advanced reveals Thesis, Review, saved decisions, optional research checks, and all existing
workspaces. The URL preserves Research depth (`advanced=1`); existing Thesis/Review deep links
open Advanced automatically. Switching back selects Overview if an advanced-only tab was active.
The legacy workspace identifies itself as advanced and links back to the same security's basic view.
Its decision tracking (confidence, review scheduling and outcomes) is an optional disclosure that
retains existing values. No user data is migrated or automatically completed.

`src/lib/research/current-assessment.ts` describes three reported annual inputs: revenue growth,
net income and free cash flow. A named source and valid, non-future reporting period are required.
Signs are described individually; there is no weighted investment score, inferred fair value,
trade decision, sector suitability claim or use of authored checklist/thesis fields. Fewer than
three usable inputs is partial coverage; no usable financial inputs means insufficient data.
Zero revenue growth is stable, not growth. Financial periods older than 548 days (approximately
18 months), and responses older than two days or with invalid/future retrieval dates, receive an
explicit limited assessment. These are display freshness conventions, not predictive thresholds.
Sources, reporting dates, provider errors and limitations remain accessible in basic view.
The function is read-only and never writes research records or marks them reviewed.

V9 Quick Peek explains how the next scan could change trend eligibility or trading flags.
For supported US stocks, the Research Overview disclosure uses the annual assessment findings
and shows coverage limits when evidence is missing or old. Both views reuse available earnings
estimates as unconfirmed checkpoints. Opening the disclosure makes no request.

Market retains its existing score calculation, data configuration and chart. Advanced reveals
Momentum/Contrarian and source controls, historical calibration/replay and scenarios. Returning
to basic leaves the current model/source configuration visible and unchanged, exits replay, and
hides advanced-only tabs; local scenario state is retained. Raw observations and source explanations
remain accessible, with normalization/weight details disclosed separately. Version switching is unchanged.

### Unsaved Research reading (October 2026)

The current assessment exposes available, partial, outdated, insufficient and unsupported
evidence states beside its conclusion, with source/reporting/retrieval dates and visible
limitations. Refresh compares only the previous successful response for the same mounted
market/security: identical returned financial inputs/source/period are labelled no new
financial evidence for the summary. Changed inputs, source/period, coverage and provider
notices are distinguished. Quote changes alone do not imply new financial evidence.
Failed or pending refreshes suppress the comparison; selection changes reset it. This
comparison is session-only and does not write research, generate decisions or change
assessment eligibility, freshness conventions or calculated values.

Market presents the largest-weight included supporting/conflicting observations beside
the existing score, with source status and access to the existing inspector. An unchanged
score is explicitly separate from unchanged inputs. Score semantics, configuration and
historical replay remain unchanged; the current summary is hidden during historical replay.

V8 accepts `ticker` and `market=US|MY` independently of the watchlist. The keyed
`market:symbol` reading starts provider work without waiting for saved records; aborted or
mismatched responses cannot populate a different selection. Missing watchlist access does
not remove provider evidence. A saved security's market is used for older links without a
market parameter; otherwise the existing MY aliases/numeric codes are recognized.

Saving is an explicit watchlist POST with `saveOnly: true`. It creates an empty bookmark,
with thesis strength `unknown`, decision `Not recorded`, confidence `unrecorded`, no notes,
no scheduled review and no review history. Legacy creation behavior is unchanged. The
existing non-null `last_reviewed_at` storage column still receives the creation date;
`src/lib/research/review-lifecycle.ts` treats a record with decision `Not recorded` and no review
history as unreviewed in the default lifecycle: readiness, decision packets and V8 never present the creation
date as a review, and the age-based `reviewAgeDays` countdown (since-last-visit, inbox, calendar,
alerts and scheduled delivery) starts only after a genuine review. An explicit `nextReviewAt`
schedule still applies to bookmarks. These bookmarks are excluded from outcome attribution until an actual
review exists. Legacy V6/V7 headers, journals and controls use the same personal-review
predicate, while calculated checklist status remains separate from the saved decision.
Structured research-age triggers and investment-policy checks use the same nullable
authored-review age. A bookmark has no age observation; its trigger is unavailable,
and its policy assessment requires a first review rather than claiming compliance
or inventing a stale-age violation.
Readiness, Policy and Market exposure display `Not reviewed` until an authored review
exists. A review-history entry counts even when its decision remains `Not recorded`;
legacy authored decisions remain supported. Settings and evidence-only saves do not
advance the review clock. The storage column and encrypted backup format are unchanged.
Decision Memory also requires an explicit saved decision for its decision-dependent
imports; `Not recorded` cannot become a dated `watch` decision. Evidence remains
available, and the primary journal retains reviews without recorded decisions.

Quote `observedAt` comes from Yahoo's `regularMarketTime` when the price comes from the
same quote; a fallback close retains its corresponding chart timestamp. Snapshot `fetchedAt` remains
retrieval time. Missing observation time stays unavailable. No source freshness thresholds
or scoring eligibility changed. Company assessment now requires the provider's `EQUITY`
instrument type. Funds, indices, unknown types and names matching bank/bancorp/financial/
insurance/assurance/REIT/investment-trust exclusions receive an explicit assessment limit.
This is a conservative name-based exclusion, not a comprehensive sector classifier:
unrecognized specialized companies remain a limitation. Facts and financial tables remain
available even when the assessment is withheld. Existing three-input, source, period and
age rules still apply. No sector/fund analytical models were added.

### Research security lookup

`ResearchSecurityLookup` owns transient query/result state and cancellation. `/api/research/search`
validates inputs; `security-search.ts` validates fixed-origin Yahoo responses and supported listing
identity. `security-classification.ts` independently resolves exact-ticker sector/industry metadata
for the snapshot, with a bounded-age cache. Current assessment eligibility consumes that metadata
and fails closed on missing/unsupported classification. Selection and search never mutate saved
Research. See WORKFLOWS.md for privacy, caching and stage-timing contracts.

## Review-driven corrections (October 2026)

- Public V8 Research checks the existing owner-session status, then uses either the protected owner watchlist or browser-local guest research. Visitors need no account or access code. Guest bookmarks and notes use the validated, bounded `signal.guest-research.v1` localStorage document; a random ID is created on first save and is never sent as authentication or used in SQL. Only security identity and notes are persisted. Owner and guest records are never merged or imported automatically. Separate browser profiles and origins have separate guest data; a shared browser profile shares its guest notes. Export and confirmed Clear affect only guest storage. Note saves compare the draft's original note with the latest stored value and reject detected conflicts. All guest mutations acquire an exclusive Web Lock before reading and writing storage, serializing changes across tabs; browsers without Web Locks can read but receive an explicit error on saving. Failed storage reloads mark the last loaded records unavailable and disable mutation without discarding a draft. Duplicate saved tickers across markets require an explicit market choice.
- Guest mode supports current provider readings, security bookmarks and personal notes. The full review journal, monitoring, backups and legacy editing tools remain owner-only. Owner cookies and route guards are unchanged. A failed owner-status check falls back to guest reading rather than exposing owner data. Storage failures remain visible and never report successful persistence. The owner workspace can be locked from V8 to return to guest mode.
- Market source metadata separately reports configured source availability and returned article publication coverage. Input weights, source eligibility and sentiment arithmetic are unchanged. Publication dates describe returned news items, not a newly observed indicator reading; missing dates remain unknown. Research presents annual amounts beside comparable annual changes and explains missing valuation inputs without changing assessment eligibility or valuation rules.

- V8 theme selection retains a session choice if browser storage fails, while successful persistence and relevant cross-tab changes continue to synchronize. The boot script resolves the OS theme independently of storage availability. The legacy root theme provider and PWA online-state initialization also tolerate denied storage; optional timestamp persistence cannot prevent in-memory reconnect state. The theme controls keep their separate attributes and preferences.
- The nested structured-trigger editor uses a container breakpoint rather than the viewport to decide when six columns fit. On narrow legacy Research screens, the selected ticker and quote share a row, while the mounted views/briefing utilities sit behind one keyboard-accessible disclosure. Pins, workspace navigation and the next action retain direct access.
- The V9 Research Overview chart can use the selected listing’s earliest or latest retained review as its percentage baseline. Anchor selection lives in the chart, is keyed by market and symbol, and reads the owner history and closing prices already present. An active overlay uses a close observed on the same date for every rendered series.
- Saved-review chart diamonds occupy a separate annotation row above the price plot and 52-week labels. The plot and date labels translate together, preserving the price scale and review-date positions; charts without review markers keep their original layout.
- SEC Company Facts summary metrics (revenue, growth, margins, net income, FCF) are taken from the latest annual revenue period's row of the aligned `history`. A metric missing from that period is unavailable rather than borrowed from an older year, so `reportingPeriod` describes every flow input. Debt, cash and shares remain the latest reported point-in-time balances.
- For each fiscal end, the SEC adapter selects the latest entity-wide annual USD revenue filing. Matching financial inputs must share its fiscal range, accession, form and filing day. Legacy observations without accessions only match other unkeyed observations of the same form and duration. Conflicting top readings leave a gap. Revenue growth requires fiscal ends 350–380 days apart. Current and [historical valuation](historical-valuation.md#supported-observation-contract) share the same revenue, earnings and capital spending priorities.
- Annual SEC free cash flow uses operating cash flow less capital spending from the same currency and fiscal start and end. Financials shows the two reported inputs for a matched pair. When both annual USD inputs end together but have different starts, it shows those starts and withholds the USD total. Older snapshots can omit the input detail.
- V8 Chart & technicals is available directly for the selected public security, whether saved or unsaved. The legacy owner Research workspace still requires a saved selection: an explicitly linked unsaved ticker resolves to no selection, names the ticker, and links back to its V8 reading instead of substituting another saved company.
- Market snapshots archive each component's `timestamp_basis` and `retrieved_at` beside `last_updated`. The VIX/FX-proxy input uses Yahoo's `regularMarketTime` (or the last returned FX close) as its observation time when supplied, keeping retrieval time in `metadata.retrieved_at`; snapshot time remains `snapshot_date`.
- `metadata.change_reconciliation` (`reconcileScoreChange` in `src/lib/signal-change.ts`) accounts for the whole composite delta between snapshots: per-input deltas split into score and weight effects, inputs that became available or unavailable, new versus same observations, the neutral-fallback delta for missing weight, model-version change, and an explicit rounding/clamp residual. Component, neutral and residual rows sum to the reported delta. Earlier snapshots without per-component score and weight report the accounting as unavailable with `change_reconciliation_note`.
- SEC snapshots retain individual balance-sheet facts, including their currency, reporting date, concept and filing. A reported debt total at least as recent as the component observations can stand alone. Summed debt requires compatible current and noncurrent definitions, the same currency, reporting date and filing accession. Net cash additionally requires unrestricted cash from the matching filing. A verified component pair can supply debt if a same-date direct total uses another currency or filing. Research and Discover use the same alignment check. A newer unmatched input leaves the current aggregate unavailable, while each annual row uses its own fiscal date.
- Current-price US valuation selects one entity-wide outstanding-share observation in shares with a valid date, form and accession. Within the newest reporting date the adapter prefers the DEI concept, then the supported GAAP concepts, then the latest filing for that concept. Conflicting counts at the same priority are unavailable. Research and Discover use it only when the Yahoo quote is dated on or after the SEC filing date and the split-enabled chart covers the share reporting date through the quote date without a later split. Annual dilution uses fiscal-year diluted averages or comparable GAAP fiscal-end outstanding counts. Discover ranking version 3 combines the corrected financial inputs with explicit quality coverage. [SEC Company Facts API](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)
- US Research and Discover first request five years of Yahoo daily bars with `events=splits`. When a verified USD equity chart omits the map, [the adapter](../src/lib/research/yahoo-research.ts) can request up to 14,600 days ending on that quote day. Explicit dates avoid the aggregated bars returned by `range=max`. Recovery requires a nonempty, valid event map, the same listing, exchange and first trade, positive daily closes, and an exact match for every original trading date through the quote. A malformed primary map never triggers replacement. Both reads use Yahoo Finance. Neither request certifies a listing with no explicit split history.
- The extra read has a two-second timeout and no retry. A process caches up to 100 results keyed by listing and trading dates, for six hours on success and 15 minutes for inconclusive responses. Discover limits this work to the unique shortlist, with four concurrent requests and a shared 6.5-second budget alongside SEC reads. Only the original trailing year supplies prices, technicals and current SEC valuation bounds. Business Quality, V9 Overview share changes and review comparisons use at most the original five-year window. Raw share counts and ranking inputs are unchanged.
- When both verified Yahoo reads omit the map, [Nasdaq's split calendar](../src/lib/research/nasdaq-splits.ts) can cover a recent interval for plain NYSE and Nasdaq equity symbols. The quote must be within four days of today's New York date. Two reads start one week apart. The later starts on day one of the month three months before the quote month. Nasdaq can silently truncate older events. Both responses must be current, below 500 rows, valid through both edges and have at least two execution dates per rolling week. The overlapping events must match by symbol, date and ratio. Yahoo must independently confirm two forward splits at least 45 days apart. A shared four-second deadline covers both calendars and controls. The process shares results for five minutes, or 30 seconds on failure.
- Calendar coverage starts at the first Yahoo trading day on or after the first overlapping execution and stops at the quote. Percentage stock distributions also count as events. Research chart details and Discover valuation evidence identify Nasdaq separately from Yahoo prices and SEC share counts. Calendar coverage cannot establish five years of evidence. Identical omissions in both calendar responses can escape detection.
- An explicit empty primary map can establish coverage within the first and last positive daily closes. Mismatched listing or range metadata, invalid split dates or factors, unordered bars, internal missing closes and gaps over seven calendar days leave coverage unknown. Neither close nor adjusted close proves the absence of a split. An intervening split or incomplete evidence withholds US market cap, P/E, P/S and FCF yield while retaining the SEC share fact. Annual share and review comparisons require coverage for their own dates and matching currencies.
- Market reconciliation and replay preserve explicit `observed`/`retrieved`/unknown basis, retrieval time and raw unit. A newer-observation claim requires a strictly later verified observation; same-time revisions, older observations and refetches remain distinct. Legacy metadata does not become observed by inference. Raw history includes only compatible named/unit series, and null values remain unavailable. Offsetting score and weight effects remain a changed row even with zero net contribution.
- Market's leading named evidence sits near the verdict, with chart-before-evidence DOM and visual order at every width. The archive panel owns local loading, empty, partial and failed/retry states. Change accounting uses separately labelled raw readings, model scores, weights and contribution points. Scenario/replay tier copy and colors share the descriptive display contract. Legacy Research's return link preserves the security market and maps financial/valuation tabs back to their V8 reading.
- V8 Research `Financials` and `Valuation` add three read-only decision-context enhancements without changing scoring, assessment eligibility or non-advice rules:
- V8 Research adds `Peers` and `Filings` tabs after the existing reading tabs. `ResearchPeersV8` loads up to five same-market peer snapshots (`benchmark=defer`), defaults to the first saved same-market securities until the set is edited, and renders `buildPeerBenchmark` medians and ranks beside per-peer values and `buildComparisonMetrics` price and trend rows. `ResearchFilingsV8` lists recent SEC EDGAR filings from `/api/research/filings/[symbol]` for US securities and shows the owner record's saved document citations read-only; capturing excerpts stays in the Research workspace.
  1. `ResearchFinancialSummary` renders a chronological multi-year trend strip (`annualHistorySeries` in `src/lib/research/financial-display.ts`) inside each metric's detail description whenever at least two consecutive comparable annual periods share the latest period's source and currency.
  2. In `Valuation` under Advanced tools, `PositionPlanComparison` (`src/components/shared/ResearchValuationContext.tsx`) renders a visual price ruler and signed percentage distance from the latest returned quote to saved `plannedEntryPrice`, `averageCost` and `invalidationPrice` (plus 52-week low/high when valid) only when both the saved plan and quote carry the exact same 3-letter currency code.
  3. `HistoricalValuationV8` (`src/components/shared/ResearchValuationContext.tsx`) exposes an on-demand `<details>` disclosure in V8 `Valuation` that lazy-loads `GET /api/research/valuation-history/[symbol]?market=US|MY`, validates the payload with `parseHistoricalValuationResponse`, compares the current snapshot's P/E, Price/sales and FCF yield against filing-aligned SEC 10-K low/median/high observations, and surfaces explicit capability and Malaysia boundary disclosures.
