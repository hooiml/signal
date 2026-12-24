# Legacy route retirement (G6 / E22)

## Route contract

The older aliases redirect to active reading or advanced views. The default workspace is V10.1. The previous workspace remains available directly at `/v9`.
`src/proxy.ts` applies the pure `src/lib/legacy-routes.ts` contract before rendering.
Redirects are temporary HTTP 307 responses with fixed local destinations.

| Entry | Destination |
| --- | --- |
| `/` | `/v10` |
| `/main-v2`, `/main-v4`, `/main-v5`, `/main-v6`, `/main-v7`, `/backup/main` | `/main-v8` |
| `/research-v2`, `/research-v4`, `/research-v5`, `/research-v6`, `/research-v7`, `/backup/research` | `/research-v8` for ordinary reading; `/research` for advanced task links |
| `/research` | `/research-v8` for ordinary reading; existing shared Research controller for advanced task links |
| `/market/tools` | Retained detailed Market engine, including alerts and queued exposure reviews |

No V3 route existed. Unrelated routes are not matched. V8 demo routes remain isolated.
Advanced Research intent is the presence of `workspace`, `tab`, `review`, `query`,
`decision`, `density`, `setup`, `queueTask`, `returnTo`, or a `context*` key. Retaining
even empty or invalid explicit task values leaves validation and fallback behavior with
the existing owner. Ticker, market and unknown parameters alone remain ordinary reading.
In particular, an old `tab=fundamentals` or saved-chart link keeps its existing semantics.

The redirect changes only the pathname, retaining query values, repeated keys and unknown
parameters. Consumers retain their own validation; duplicate scalar selectors use the first
value, consistent with `URLSearchParams.get`. An unknown query value is never a redirect target.
Fragments are not sent in HTTP requests: browsers and Next client navigation retain them.
Known old Market anchors (drivers, limitations, sensitivity, calibration, alerts, macro context,
watchlist exposure and score evidence) continue from V8 to `/market/tools` with the query and
fragment intact; the matching disclosure opens and receives focus. An explicit Reading view
selection clears that tool-only fragment to avoid returning immediately to tools. Other
fragments remain intact when switching views.

`WorkspaceNavigation` replaces the version bar with Reading view and Advanced tools links.
It preserves URL context, including fragments in rendered links, and transfers the current
Market configuration. The retained Market controls update that URL when the user changes
configuration. No old version picker or build-time version-picker flag remains active.

## What can retire at the V9 boundary

The only live callers of the two dashboards were the advanced Research entry and
Market tools. Both already selected the same V7 presentation on every visit.
The pages now mount `AdvancedResearchDashboard` and `MarketToolsDashboard`
directly inside their loading boundaries. The alternate V6 page branches, old
Research header, pass-through page, unmounted V7 static examples and example-only
styles have no remaining callers. The V7 shell still owns commands and theme,
`MarketBriefingV7` still handles evidence history, and `ResearchReviewToolsV12`
still mounts the decision-memory dock. Stored keys and route selectors are unchanged.

The advanced Research heading now includes the return link and omits the extra
instructions row. Only the watchlist needs a desktop row for its empty state.
Other workspaces stack the saved-list error above their content so that a failed
watchlist read cannot take the available width from the Calendar schedule.

### Why the V8 entries still resolve

These are source comparisons against the V9 workspace at `b87bba1`. Each row
describes a contract a replacement must cover before changing a destination.

| Entry or handoff | Coverage and remaining difference |
| --- | --- |
| `/main-v8?demo=1`, `/research-v8?demo=1` | Both pages independently select illustrative fixtures. The V9 page opens connected views. The guided `/demo` is a separate session-only flow. |
| `/main-v8?market=MY&mode=contrarian&enableSocial=false#drivers-title` | V9 shares configuration parsing and embeds Market investigations. The standalone `MarketV8Connected` entry forwards all eight known hashes to `/market/tools` with the original query. `EmbeddedMarketView` skips this entry step. The reading/tools switch must also clear a tool-only hash on explicit return. |
| `/research-v8` and `/research-v8?ticker=ABC` | `ResearchV8Connected` offers lookup and a saved-list home without a ticker. With no explicit market it checks the saved listing, recognizes Malaysia-specific symbols and can ask the user to resolve ambiguity. `V9Workspace` uses the configured market and can select a default stock. A blind redirect can select a different listing. |
| `/research-v8?ticker=AAPL&market=US&tab=chart` or `tab=thesis&advanced=1` | V9 shares chart and financial panels but calls its technical view `technicals`. The V8 owner Thesis tab and Detailed view do not map directly to V9's Review tab. The V8 owner dialog also links to all 22 advanced workspaces. Keep `/research?tab=...` on its distinct advanced tab parser. |
| `/research-v8?discover=calendar&market=US&ticker=AAPL&calendarDate=2026-12-01` | Both use `parseEarningsCalendarTarget`. The V9 calendar requires `view=discover`. Copying the query alone selects Research when a ticker exists and Market otherwise. |

The 12 shipped aliases still point at their existing owners. Learn, the unlock
guest link and the reading/tools switch also reach V8 directly. The Start and demo
headers and demo exit link now go straight to the same ordinary Research destination.
Setup, watchlist management, review and task links retain their explicit context.

## Jobs retained and migration still outstanding

| Job | V8 coverage | Preserved owner |
| --- | --- | --- |
| Holdings | G1 cost-only read-only view | `/research?workspace=portfolio`: CSV import, transaction import/reconciliation, covered attribution, what-if, allocation and risk tools |
| Research work | Basic company reading, charts, saved context and selected newer modules | `/research`: Today, Queue, alerts, calendar, changes, currency, outcomes, replay, backup, policy, packets, evidence and other workspace jobs |
| Score sensitivity | V8 Scenarios uses the same pure simulator | `/market/tools`: existing sensitivity controls and exact evidence anchors |
| Historical calibration | V8 History has timeline, forward outcomes, score zones, cases and method | `/market/tools`: retained full calibration evidence and raw outcome plots |
| Macro context | V8 Context shows US yield/financial conditions/breadth and Malaysia rates | `/market/tools`: existing disclosure and source-link layout |
| Market alerts | No matching V8 saved-rule editor | `/market/tools`: existing `signal-market-alerts-v6` rules and evaluation |
| Watchlist exposure | V8 shows saved-stock connections | `/market/tools`: existing queued market-context review action; Queue's source action returns to this section |

G1 is not full portfolio parity. Retiring the aliases does not authorize removal of these
owners or their shared components. A later migration needs explicit feature acceptance.

## Today continuity

The real chain is Today in `/research?workspace=today` → client router navigation to
`/?returnTo=today` → `/v10?returnTo=today`. V10.1 records the existing Market continuation
and exposes Back to Today. It does not mutate ticker decisions or introduce a new storage
schema. The same return action remains available when Market data is unavailable.

## Verification and rollback

`npm run harness` includes the table-driven route contract and exercises the
actual proxy with Next requests, including the matcher, encoded values, duplicates,
demo links and advanced tasks. `npm run qa:legacy-routes`
uses a built local server and intercepted API fixtures to check raw HTTP redirects,
browser URLs, repeated/unknown values, fragments, history, explicit markets, the actual
Today router chain, advanced portfolio/Queue actions, and the calendar's width
and selected range through a failed saved-list read and retry. The previous
`scripts/v8-version-navigation-qa.mjs` command forwards to this suite. Existing Market,
Settings, header, provenance and V7 interaction checks target the retained owners or the
new redirects. See [TESTING.md](TESTING.md) for the full required gate.

Local verification on 2026-10-25 passed the production build, post-build typecheck, lint,
full harness, independent review and 93 route-browser checks at 1280/768/375px. The latter
includes rendered fragment links after in-page evidence navigation, keyboard activation,
focus, current-view semantics, target geometry and middle-click destinations, with zero
console/page errors, request failures or unintended API mutations. Settings, first visit,
provenance, Queue and retained Market checks also passed; see E22 in the roadmap for the
scenario ledger and evidence paths. Remote CI and deployment are separate delivery steps.

Rollback is an application-code revert restoring the old page entries and version bar.
There is no database migration, dependency change or storage rewrite. The framework redirect
mechanism is documented in [Next.js Proxy](https://nextjs.org/docs/app/api-reference/file-conventions/proxy).
