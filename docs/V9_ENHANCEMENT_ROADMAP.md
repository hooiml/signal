# Signal V9 Enhancement & Refinement Reference (`/v9`)

**Workspace migration.** V9 and classic screens now use [shared components](ARCHITECTURE.md#shared-workspace-components). The [route inventory](LEGACY_ROUTE_RETIREMENT.md#what-can-retire-at-the-v9-boundary) records retired screens and features that still need their original entry points. Earlier file names and rollout proposals below describe their original baselines.

## Purpose

This document is the canonical, value-ranked reference for enhancements, workflow closures, and refinements targeting Signal's default **V9 Flagship Workspace (`/v9`)** across all workspace surfaces:

1. **Market Pulse** (`?view=market`)
2. **Portfolio** (`?view=portfolio`)
3. **Discover** (`?view=discover`)
4. **Stock Research & Watchlist** (`?view=research` / `?view=research&tab=watchlist`)
5. **Learn & Glossary** (`?view=learn`)
6. **Workspace Shell, Navigation & Platform** (`V9Workspace.tsx`, `⌘K`, `Settings`, PWA, Performance)

- **Original planning baseline** `d6cd648` (PR #95, 2026-11-27), updated on 2026-12-02 (`f42b628`) and synced on 2026-12-05 against `main` at [`6a7a809`](https://github.com/hooiml/signal/commit/6a7a809de2771b87e5681fbde34d20bd678c2c95) (PR #154). See [delivery and active work](#delivery-and-active-work) for PR-17 through PR-29, [the prior deliveries](#delivered-roadmap-pr-11-through-pr-16) for PR-11 through PR-16, [the post-PR-29 delivery status](#post-pr-29-delivery-status) for PR-30 through PR-43, and [the post-PR-43 candidate refinements](#post-pr-43-candidate-refinements-pr-44-through-pr-56b) for delivery status and remaining scope.
- **V9 Entry Point & Shell:** [`src/app/v9/page.tsx`](../src/app/v9/page.tsx) and [`src/components/v9/V9Workspace.tsx`](../src/components/v9/V9Workspace.tsx).
- **Related Roadmaps:**
  - [`ENHANCEMENT_ROADMAP.md`](ENHANCEMENT_ROADMAP.md) — classic V8 `E1`–`E28` history and platform-wide `E3`–`E7` gates.
  - [`NEXT_PRODUCT_ROADMAP.md`](NEXT_PRODUCT_ROADMAP.md) — product invariants ("Product Direction To Preserve") and Tasks 0–8.
  - [`docs/design-concepts/README.md`](design-concepts/README.md) — `v9.0` and `v9.0.1` flagship HTML specs and rollout history.

Every enhancement in this document must preserve the nine product rules in [`NEXT_PRODUCT_ROADMAP.md`](NEXT_PRODUCT_ROADMAP.md#product-direction-to-preserve): descriptive decision support (never trade execution or advice), explicit missing/stale evidence, zero silent mutations, strict privacy boundaries (no holdings/authored text in analytics), explicit browser-local vs. owner-persisted labels, strict currency separation (no combined USD + MYR totals without approved FX evidence), and explicit provider timestamps/provenance.

---

## V9 inventory before roadmap PR-1 (`d6cd648`)

| V9 Sidebar Module | Primary Files | Delivered Capabilities (up to PR #95) |
| :--- | :--- | :--- |
| **Market Pulse** (`?view=market`) | `V9MarketView.tsx`, `V9MarketSummaryRail.tsx`, `V9FearGreedCard.tsx`, `V9MarketInternals.tsx`, `V9MarketCompareStrip.tsx`, `V9MarketToday.tsx` | Luminous semi-circle score arc, 3-column Latest Market Brief, `V9FearGreedCard` under the score with 1Y modal chart and adaptive headlines rail (PR #95), `V9MarketCompareStrip` (US vs. MY & Momentum vs. Contrarian side-by-side, PR #94), Score Anatomy interactive input switches, VIX stress test, 3-check Cross-Market Internals grid (`/api/signals/internals`), and Intraday capture timeline (`What changed today?`). |
| **Portfolio** (`?view=portfolio`) | `V9PortfolioDiscoverViews.tsx`, `V9FactorExposureView.tsx`, `ResearchHoldings.tsx` | Holdings and Factor exposure use eligible saved-stock quotes. What-if & Scenarios illustrates changes to accepted holdings. Manage portfolio contains imports, reconciliation, covered attribution, and the income, FX and policy views. Owners also have the position-plan cockpit. |
| **Discover** (`?view=discover`) | `V9PortfolioDiscoverViews.tsx`, `ResearchDiscover.tsx`, `ResearchTrending.tsx`, `ResearchEarlyTrends.tsx`, `ResearchPicker.tsx`, `ResearchCalendar.tsx`, `ResearchAlerts.tsx` | Five embedded tabs: `Trending` (top 10 US Leaders + expandable 10 Contenders), `Early trends` (Emerging & Confirmed stages), `Stock Picker` (configurable rules + browser-local paper baskets measured against VOO), `Calendar` (30D/90D 6-week UTC grid for earnings, reviews & macro releases with `calendarTarget` deep links), and `Alerts` (on-demand `/api/research/alerts` scan + structured trigger coverage). |
| **Stock Research & Watchlist** (`?view=research`) | `V9ResearchView.tsx`, `V9ResearchDetails.tsx`, `ResearchValuationReasoningV9.tsx`, `V9WatchlistView.tsx`, `ResearchPeers.tsx`, `ResearchFilings.tsx`, `V9GuestResearchRecovery.tsx` | Interactive SVG `PriceChart` (`1M`/`3M`/`1Y`/`5Y`) with hover scrub, click/drag/keyboard `Measure` span, saved review diamond pins, and up to 2 rebased **Peer Overlays** (PR #94); `Then vs now` due-review banner; 5-item `Research readiness` summary; 4 key metric tiles; 5-year `Annual Financials` (Revenue vs. FCF bars); `Target Entry Guardrail` slider; guest note conflict recovery; inline owner tabs (`Review`, `Cited evidence`, `Monitoring rules`); `Valuation reasoning` scenario range plot; `Peers` table; `Filings` SEC discovery; and full `Watchlist` with `Due this week` queue. |
| **Learn & Glossary** (`?view=learn`) | `LearnDashboardV1.tsx`, `LearnShellV8.tsx`, `LearnMarketMetricLesson.tsx`, `MetricGlossary.tsx` | Embedded `LearnDashboardV1` supporting tracks v0.1 (Valuation), v0.2 (Business), v0.3 (Investment), v0.4 (Trading), and Market positioning lessons (`put-call`, `naaim`) via `?concept=` deep links. |
| **Workspace Shell & Controls** | `V9Workspace.tsx`, `v9-navigation.ts`, `CommandPalette.tsx`, `Settings.tsx` | Collapsible desktop sidebar, mobile bottom nav, sidebar quick watchlist (first 6 saved stocks), `⌘K` Quick Jump (7 static routes + ticker jump), Light/Dark toggle, unified Settings modal, Today return banner (`returnTo=today`). |

---

## Delivery status and follow-ups before PR-5

Roadmap PR-1 ([#98](https://github.com/hooiml/signal/pull/98)) through PR-4 ([#101](https://github.com/hooiml/signal/pull/101)) merged into `main`, followed by the [portfolio quote currency fix](https://github.com/hooiml/signal/pull/103), the [cross-market identity fix](https://github.com/hooiml/signal/pull/104) and the [guest search and Discover follow-up](https://github.com/hooiml/signal/pull/106). The original plan for PR-5 through PR-10 follows below. The [forward-validation gate](FORWARD_VALIDATION_V220.md#feasibility-and-registration-gate) still applies to prospective enrollment.

| Follow-up | Scope | Acceptance |
| --- | --- | --- |
| **PR-1a · Portfolio quote currency** | Require a confirmed match between the quote and holding currencies before valuing a holding. Apply the check in `useV9QuoteBatch` for Holdings and Factor exposure, and in Manage portfolio wherever V6 consumers build prices from `items`, including `PortfolioHoldingsImportV6`. | Exercise matching, missing and mismatched currencies in all three views, including owner and guest Manage portfolio. Only a matching quote contributes to market value, P/L, weights and factor exposure. Other holdings remain visible as unpriced. |
| **PR-3/4a · Cross-market identity** | Use a dedicated PR for `(market, symbol)` across `calendar-input.ts` and `ResearchCalendarV8`, and through `alert-request.ts`, the alert service and `research-alert.ts` response types. Carry that identity through `useV9AlertsScan`, `ResearchAlertsV8`, `V9AttentionPopover` and `V9WatchlistView`. | Save the same symbol in US and MY with distinct rules. Assert the actual Calendar request and returned events include both listings. Trigger only one rule and verify its market in the Alerts response, filtered Watchlist row and monitoring link. Reject duplicate copies of the same listing. |
| **PR-3/4b · Guest search and Discover badges** | Open a guest note match on the stock’s Overview, where the guest can read and edit it. Keep owner thesis matches linked to Review. Label the available Discover changes `1W rank` and `1D score`. | Select a search hit in each workspace. Show `New` only when a usable previous scan of the same ranked list omitted the stock. Test prior membership, a genuine new entrant, first scan and unavailable history. Omit the badge when the baseline is missing. |

## PR Bundle Grouping Rules

To ship faster without sacrificing reviewability or verification discipline under [`AGENTS.md`](../AGENTS.md):

1. **One surface / file cluster per PR:** Related items touching the same components, hooks, and browser QA matrix are combined into a cohesive PR. A cross-surface bundle is appropriate when it closes one navigation flow or uses the same data contract and verification matrix. The bundle tables record that shared scope.
2. **Isolate risk boundaries:** Scoring/provenance changes (`PR-5`) stay separate from Research UI (`PR-2`), Portfolio hydration (`PR-1`), and Discover (`PR-4`).
3. **Clean optional split points:** Larger bundles (`PR-6`, `PR-7`) note explicit `a`/`b` split boundaries if a diff grows too large during implementation.

---

## Section A: Ranked PR Implementation Plan (`PR-1` → `PR-10`, Highest Value First)

| PR | Value Tier | Combined Items | Bundle Title & Shared Scope | Shared Files | Effort | QA Lane |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **PR-1** | **P0 · Highest** | `V9-E1` + `V9-E8` (part 1) | **Live Portfolio, Factor Matrix & Watchlist Quote Hydration + Holdings Dedup** — Share bounded `POST /api/research/quotes` hydration across `Holdings`, `Factor exposure`, guest `Manage portfolio`, and `Watchlist` (unlocking 52W-high and daily-%-move sorts), and remove the duplicate currency-totals card on `Holdings`. | `V9Workspace.tsx`, `V9PortfolioDiscoverViews.tsx`, `ResearchHoldings.tsx`, `V9FactorExposureView.tsx`, `V9WatchlistView.tsx` | Medium | Standard |
| **PR-2** | **P0 · Highest** | `V9-E2` + `V9-E3` + `V9-E4` + `V9-E20` | **V9 Stock Research Overview Decision Upgrade** — Mount the upcoming Earnings Ticket (`R3`), wire owner `Position Plan` markers onto `Target Entry Guardrail` (`R5`), add `Margins %` and `Cushion & Shares` mode pills to `Annual Financials`, and wrap Overview metric tiles & `V9MarketInternals` labels in `MetricGlossary` (`G3`). | `V9ResearchView.tsx`, `V9MarketInternals.tsx` | Medium | Standard |
| **PR-3** | **P0 · Highest** | `V9-E5` + `V9-E6` | **V9 `⌘K` Universal Local Search & Topbar Attention Loop** — Add missing V9 routes, recent tickers, and local thesis/filings/triggers indexing to `⌘K`, add the `v9.0.1` Topbar Attention Popover (due reviews + on-demand alerts), add sidebar due-review dots, and add a Watchlist `Triggered rules` filter. | `V9Workspace.tsx`, `CommandPalette.tsx`, `V9WatchlistView.tsx` | Medium | Standard |
| **PR-4** | **P1 · High** | `V9-E10` + `V9-E11` + `V9-E12` | **V9 Discover Complete Upgrade** — Add sector/risk/hide-saved filters, `Saved` badges, rank deltas & Quick-Peek drawer to `Trending`/`Early trends`; batch Picker basket quotes via `POST /api/research/quotes` with saved local policies; fix Discover header subtitle, add Calendar event filters/trading-day rhythm/dividend overlay, and fix per-ticker trigger links in `ResearchAlertsV8`. | `V9PortfolioDiscoverViews.tsx`, `ResearchTrending.tsx`, `ResearchEarlyTrends.tsx`, `ResearchPicker.tsx`, `ResearchCalendar.tsx`, `ResearchAlerts.tsx` | Medium–Large | Standard |
| **PR-5** | **P1 · High (Trust)** | `V9-E15` + `V9-E18` (part 1: `E4`) | **Market Pulse Freshness Clock, Observation Dating & Forward-Validation Policy** — Add cadence-aware freshness clocks (`M5`) + verified 24h observation dating for fresh news/social aggregates, and author the `E4` Forward-Validation Lab discovery spec freezing `v2.2.0` (note: `E4` can also ship standalone as a tiny LIGHT doc PR). | `indicator-registry.ts`, `market-brief.ts`, `V9MarketView.tsx`, `docs/` | Small–Medium | Standard / High (if shared coverage dates change) |
| **PR-6** | **P1 · High** | `V9-E8` (part 2) + `V9-E9` | **V9 Portfolio Sandbox, Income, FX & Policy Guardrails** — Add the `What-if & Scenarios` tab (`PR-6a`) and expose `Dividend & Cash-Flow Plan`, `FX Currency Decomposition`, and `Policy Concentration Guardrails` (`PR-6b`) inside V9 Portfolio (`E6` Corporate Actions remains demand-gated). | `V9PortfolioDiscoverViews.tsx`, `src/lib/portfolio/*` | Medium–Large (splittable into `PR-6a`/`PR-6b`) | Standard |
| **PR-7** | **P2 · Medium–High** | `V9-E13` + `V9-E14` + `V9-E21` | **V9 Research Deep-Dive & Continuity (`Filings`, `Peers`, `Compare`, `Outcomes`, `Export`, `Backup`)** — Direct `"Cite this filing"` handoff, sector-synced Peer chart overlays & Side-by-Side Compare `W2` (`PR-7a`); plus Decision Outcomes Lab, Evidence Quality Map, Thesis Changes scanner, Decision Packet Export, AES-GCM Backup in `V8Settings`, and guest owner-preview hint (`PR-7b`). | `V9ResearchView.tsx`, `ResearchFilings.tsx`, `ResearchPeers.tsx`, `V9WatchlistView.tsx`, `Settings.tsx` | Medium–Large (splittable into `PR-7a`/`PR-7b`) | Standard |
| **PR-8** | **P2 · Medium** | `V9-E16` + `V9-E17` + `V9-E18` (part 2: `E5`) | **Market Pulse Visual Calibration, Snapshot Rewind & Prospective Validation** — Add Similar Days as Dots (`M4`) distribution strip, score history turning-point driver callouts + inline Snapshot Rewind (`M2`), and the `E5` Forward-Validation prospective cohort panel (gated on `E4` from `PR-5`). | `V9MarketView.tsx`, `MarketV8Outcomes` | Medium–Large | Standard |
| **PR-9** | **P2 · Medium** | `V9-E19` | **V9 `Learn & Glossary` Fixes, Token Alignment & Glossary Index** — Fix hidden `Market positioning` track in embedded `<select>`, verify embedded V9 palette routes, align embedded tokens with V9, and add a dedicated searchable Glossary index tab. | `LearnDashboardV1.tsx`, `learn-v8.module.css` | Small–Medium | Standard |
| **PR-10** | **P3 · Medium / Hygiene** | `V9-E22` + `V9-E7` | **V9 Platform Speed, `V9HomeView` Resolution, Offline & Accessibility** — Defer non-active US/MY `/api/signals/v2` fetches on Research/Portfolio/Discover/Learn (`Q2`), scope `V9FearGreedCard` cleanly on MY, decide offline reading lifetime (`Q3`), run 200% zoom + screen-reader chart audit (`Q1`), and mount or retire `V9HomeView.tsx`. | `V9Workspace.tsx`, `V9HomeView.tsx`, `V9FearGreedCard.tsx` | Small–Medium | Standard |

---

## Section B: Strict Value-Ranked Item Table (`Rank 1` → `Rank 22`)

Every enhancement sorted strictly from highest value (`Rank 1`) to lesser value (`Rank 22`):

| Rank | ID | PR Bundle | Module | Enhancement / Refinement | Value Tier | Effort | QA Lane |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **V9-E1** | `PR-1` | **Portfolio & Watchlist** | Shared live batch quote hydration (`POST /api/research/quotes`) across Holdings, Factor Exposure, Guest Manage Portfolio, and Watchlist price sorts | **P0 · Highest** | Small–Medium | Standard |
| **2** | **V9-E2** | `PR-2` | **Stock Research** | Upcoming Earnings Ticket in V9 Research quote header (`R3`) linked to V9 `Discover → Calendar` | **P0 · Highest** | Small | UI-LIGHT / Standard |
| **3** | **V9-E3** | `PR-2` | **Stock Research** | Connect V9 `Target Entry Guardrail` slider to owner's saved `Position Plan` (`R5`) | **P0 · Highest** | Small–Medium | Standard |
| **4** | **V9-E4** | `PR-2` | **Stock Research** | Multi-mode `Annual Financials` card on V9 Overview (`Revenue & FCF` \| `Margins %` \| `Cushion & Shares`) | **P0 · Highest** | Small–Medium | Standard |
| **5** | **V9-E5** | `PR-3` | **Workspace Shell (`⌘K`)** | Universal local research search in V9 `⌘K` palette (missing V9 routes, recent tickers, saved thesis notes, cited filings, monitoring rules) | **P0 · Highest** | Medium | Standard |
| **6** | **V9-E6** | `PR-3` | **Watchlist & Topbar** | Topbar Alerts & Due-Review popover + sidebar due-review dots + Watchlist `Triggered rules` filter | **P0 · Highest** | Medium | Standard |
| **7** | **V9-E8** | `PR-1` / `PR-6` | **Portfolio** | Deduplicate `Holdings` currency-totals cards (`PR-1`) + add `What-if & Scenarios` sandbox tab (`PR-6`) | **P0 · Highest** (dedup) / **P1** (sandbox) | Small–Medium | Standard |
| **8** | **V9-E10** | `PR-4` | **Discover (`Trending` & `Early`)** | Sector/risk/hide-saved filters, inline `"Saved"` badge, period-labeled rank and score deltas, and Quick-Peek candidate drawer | **P1 · High** | Medium | Standard |
| **9** | **V9-E15** | `PR-5` | **Market Pulse** | Cadence-aware indicator freshness clock (`M5`) + verified observation dating for fresh 24h news/social aggregates | **P1 · High (Trust)** | Small–Medium | Standard |
| **10** | **V9-E18** | `PR-5` / `PR-8` | **Market Pulse** | Forward-Validation Lab (`E4` frozen `v2.2.0` discovery spec in `PR-5` → `E5` V9 prospective cohort panel in `PR-8`) | **P1 · High (Trust)** | Medium | LIGHT → Standard |
| **11** | **V9-E11** | `PR-4` | **Discover (`Picker`)** | Batch `POST /api/research/quotes` for Picker basket refreshes, saved local Picker policies, and 1-click Watchlist handoff | **P1 · High** | Small–Medium | Standard |
| **12** | **V9-E12** | `PR-4` | **Discover (`Calendar` & `Alerts`)** | Fix Discover header subtitle (add Early trends & Alerts), add Calendar event-kind filters/trading-day rhythm/Dividend overlay, and fix per-ticker trigger links in `ResearchAlertsV8` | **P1 · High** | Small–Medium | Standard |
| **13** | **V9-E9** | `PR-6` | **Portfolio** | Port `Dividend & Cash-Flow Plan`, `FX Currency Decomposition`, and `Policy Concentration Guardrails` into V9 Portfolio (`E6` Corporate Actions demand-gated) | **P1 · High** | Medium–Large | Standard |
| **14** | **V9-E13** | `PR-7` | **Stock Research (`Filings` & `Peers`)** | Direct `"Cite this filing"` action from SEC rows, sector-aware chart peer suggestions synced with `Peers` tab, and Side-by-Side Stock Compare (`W2`) | **P2 · Medium–High** | Medium | Standard |
| **15** | **V9-E14** | `PR-7` | **Stock Research (`Outcomes` & `Changes`)** | Port `Decision Outcomes Lab`, `Evidence Quality Map`, `Thesis Changes` scanner, and Markdown/PDF `Decision Packet` export into V9 Research | **P2 · Medium–High** | Medium–Large | Standard |
| **16** | **V9-E19** | `PR-9` | **Learn & Glossary** | Dedicated searchable Glossary index tab, fix hidden `Market positioning` track option in embedded `<select>`, align embedded V9 tokens and verify palette routes | **P2 · Medium–High** | Small–Medium | Standard |
| **17** | **V9-E20** | `PR-2` | **Research & Market Polish** | Shared `MetricGlossary` popovers (`G3`) on V9 Overview metric tiles (`P/E`, `FCF Yield`, `Operating Margin`) and `V9MarketInternals` labels | **P2 · Medium** | Small | UI-LIGHT |
| **18** | **V9-E16** | `PR-8` | **Market Pulse** | Similar-score historical outcome bars for 7D and 30D (`M4`) | **P2 · Medium** | Medium | Standard |
| **19** | **V9-E17** | `PR-8` | **Market Pulse** | Score history turning-point driver callouts + one-click historical snapshot scrub rewind (`M2`) | **P2 · Medium** | Medium | Standard |
| **20** | **V9-E21** | `PR-7` | **Settings & Continuity** | Encrypted AES-GCM cross-device Backup/Restore in `V8Settings` + explicit guest-to-owner capability hint on locked owner tabs | **P2 · Medium** | Small–Medium | Standard |
| **21** | **V9-E22** | `PR-10` | **Platform & Performance** | Lazy/route-scoped US & MY signal loading (`Q2`), MY Fear & Greed scoping, offline reading lifetime and timestamps (`Q3`), and 200% zoom + chart screen-reader audit (`Q1`) | **P3 · Medium** | Small–Medium | Standard |
| **22** | **V9-E7** | `PR-10` | **Workspace Shell / Home** | Mount `V9HomeView` as an explicit Morning Briefing view (`?view=home`) or extract `SignalSlot` and retire unmounted 690-line code | **P3 · Medium / Hygiene** | Small–Medium | Standard |

---

## Detailed Module Specifications

These sections retain the original implementation specifications, including historical “Current V9 gap” descriptions. Read them with the delivery records below; they are not a new list of missing features. The [post-PR-29 plan](#post-pr-29-refinement-plan) records the remaining findings against the reviewed baseline.

### 1. Portfolio Module (`?view=portfolio`)

#### V9-E1 [PR-1] · Shared Live Batch Quote Hydration (`Holdings`, `Factor Exposure`, `Manage Portfolio`, `Watchlist`)

PR-1 merged shared, abortable batch quotes for Holdings, Factor exposure, Manage portfolio and Watchlist. The request includes at most 50 saved listing identities. Unmatched imported symbols, quantities, accounts and cost basis stay local. Holdings reports priced coverage per currency and Watchlist supports 52-week-high proximity and daily-move sorting. PR-1a closes the currency check across all valuation paths.

#### V9-E8 [PR-1 part 1 / PR-6 part 2] · Deduplicate `Holdings` Summary Cards + Add `What-if & Scenarios` Sandbox Tab

PR-1 merged the single summary per currency. In PR-6, owners and guests open the [What-if sandbox](portfolio-what-if-sandbox.md) at `/v9?view=portfolio&tab=what-if`. The tab reads accepted holdings and supports up to 20 session-only legs. Reset and reload clear the draft. Stress illustrations use only holdings with an eligible saved-stock quote in the holding currency. Unpriced holdings count toward missing coverage. The quote request contains only saved listings.

#### V9-E9 [PR-6] · Portfolio Income (`Dividends`), FX Attribution (`Currency`), Policy Guardrails & Corporate Actions (`E6`)

- **Portfolio scope** PR-6 brings three existing workflows into V9. Corporate-action resolution remains demand-gated.
  - **Dividend & Cash-Flow Plan** ([`docs/dividend-cashflow-calendar.md`](dividend-cashflow-calendar.md), `/api/research/dividends/[symbol]`)
  - **FX / Currency Return Decomposition** (`Currency` workspace — separates stock price return from USD/MYR FX impact for Malaysian investors holding US stocks)
  - **Policy Concentration Limits** (`Policy` workspace — single-name %, sector %, evidence coverage, and review-age advisory guardrails)
  - **Corporate-Action Resolution Assistant (`E6`)** (demand-gated additive split/reverse-split/symbol-change overlays for transaction reconciliation)
- **PR-6 entry points.** Open **Manage portfolio** and select **Dividends & Cash Flow**, **FX Impact**, or **Policy Checks**. Each view has a direct link under `/v9?view=portfolio&tab=manage` using `planning=dividends`, `planning=fx`, or `planning=policy`. E6 remains demand-gated under [the corporate-action roadmap](NEXT_PRODUCT_ROADMAP.md#task-7--corporate-action-resolution-assistant).
- **Coverage.** FX uses a saved plan cost and a quote in the same currency. Policy checks use saved planned allocations. Sector totals use an exact listing classification when available. For curated US stocks, a Discover group can supply the sector when it maps to a single sector. Other positive allocations remain visible as gaps in sector coverage.

---

### 2. Discover Module (`?view=discover`)

#### V9-E10 [PR-4] · Discover `Trending` & `Early trends`: Filters, Watchlist Status, Rank Deltas & Quick-Peek Drawer

PR-4 merged sector, low-risk and hide-saved filters, Saved badges, and the Quick-Peek drawer for Trending and Early trends. The drawer shows price, 3M/6M trend, quality and catalyst details, with actions to open research or save the stock. PR-3/4b corrects the badge periods and the evidence required to label a stock new.

#### V9-E11 [PR-4] · Discover `Stock Picker`: Batch Quotes, Saved Policies & Watchlist Handoff

PR-4 merged bounded `POST /api/research/quotes` basket refreshes, named browser-local Picker presets labeled “Saved on this device,” and per-row research and Watchlist actions.

#### V9-E12 [PR-4] · Discover `Calendar` & `Alerts` Polish

PR-4 merged the five-tab Discover subtitle, Calendar event filters, weekend/session cues, optional local dividend dates and per-trigger monitoring links. PR-3/4a covers same-symbol listings across US and MY in both Calendar and Alerts.

---

### 3. Stock Research & Watchlist Module (`?view=research`)

#### V9-E2 [PR-2] · Upcoming Earnings Ticket in V9 Research Quote Header (`R3`)

PR-2 merged the unconfirmed next-30-day US earnings ticket in the quote header. It opens the selected date in V9 Discover Calendar. MY listings show the coverage notice.

#### V9-E3 [PR-2] · Connect V9's `Target Entry Guardrail` to the Owner's Saved `Position Plan` (`R5`)

PR-2 merged same-currency planned entry, invalidation, average cost and current-price markers. Dragging previews distances, and “Reset to saved plan” restores the entry. Keep `targetBuyZone` as authored free text below the slider. Numeric pins cover only structured prices.

#### V9-E4 [PR-2] · Multi-Mode `Annual Financials` Card on V9 Overview (`Quality`, `Cushion` & `Dilution`)

PR-2 merged the `Revenue & FCF`, `Margins %` and `Cushion & Shares` modes in the Overview Annual Financials card.

#### V9-E13 [PR-7] · `Filings` Direct Citation, Synced `Peers` Overlay & Side-by-Side Stock Compare (`W2`)

PR-7a and PR-7b share a [local browser verification suite](TESTING.md#standard-verification).
In V9 Research, use Filings to start a citation, Peers to send a comparison to the
Overview chart, or Compare to read two saved stocks in their respective currencies.
Open Insights from the watchlist for changes, evidence quality and outcomes. Open
the decision packet from a saved stock. Owners can transfer encrypted research in
Settings → Backup and restore. Guests can preview owner tools from Overview.

Backup and restore identify each listing by market and symbol. A replacement
requires confirmation and refreshes the matching open editor. Add-only preserves
existing records and their drafts. An owner save includes the listing market.
Older PATCH requests without a market still work for unambiguous symbols. A
symbol-only PATCH or DELETE returns a conflict when both markets contain it.

- **Current V9 gap:**
  - In [`ResearchFilings.tsx`](../src/components/shared/ResearchFilings.tsx#L53-L56), each official SEC filing row links out to SEC EDGAR, but has no `"Cite this filing →"` button pre-filling accession number, form, filing date, and URL in the `Cited evidence` tab.
  - In [`V9ResearchView.tsx`](../src/components/v9/V9ResearchView.tsx#L825-L836), chart peer overlay suggestions fall back to a hardcoded list (`MSFT`, `NVDA`, `AAPL`, `VOO`) instead of preferring same-sector saved stocks, and the `Peers` tab (`ResearchPeersV8`) cannot pin a peer onto the Overview chart.
  - Users cannot view two stocks side-by-side across margins, balance-sheet cushion, and valuation multiples (`W2`).
- **Enhancement:**
  1. For an owner’s saved stock, “Cite this filing” opens `tab=evidence` with the selected SEC accession, form, filing date, title and source URL prefilled for explicit save. For an unsaved owner stock, offer Save stock first and preserve the filing selection. For a guest, keep the SEC link available and offer owner unlock with a return to the selected stock and filing.
  2. Prefer same-industry/sector watchlist peers for `PriceChart` overlays and add an `"Overlay on chart"` action inside `ResearchPeersV8`.
  3. Add a currency-safe 2-stock Side-by-Side Compare view (`W2`) inside Research.

#### V9-E14 [PR-7] · Port `Decision Outcomes`, `Evidence Quality Map`, `Thesis Changes` & `Decision Packet Export` into V9 Research

- **Current V9 gap:** Four high-trust Research workflows from V7 still require leaving `/v9` for legacy `/research`:
  - **Decision Outcomes Lab** (`Outcomes` — immutable review history resolution + act-or-pass 1M/3M/6M/1Y benchmark-relative cohorts)
  - **Evidence Quality Map** (`Evidence` — 7-rule field classification: supported / stale / conflicting / assumption / missing)
  - **Thesis Changes Scanner** (`Changes` — bounded 2-at-a-time scan comparing live Yahoo/SEC facts against frozen accepted evidence)
  - **Decision Packet Export** (`Export` — timestamped Markdown / Print-to-PDF snapshot of thesis + latest Market Pulse reading)
- **Enhancement:**
  - Add an `"Export decision packet"` action on saved stocks in `V9ResearchView`.
  - Add a compact `"Watchlist Health"` or `"Insights"` sub-tab on `V9WatchlistView` hosting `Thesis Changes`, `Evidence Quality`, and `Decision Outcomes` so the full investment review lifecycle stays inside `/v9`.

---

### 4. Market Pulse Module (`?view=market`)

#### V9-E15 [PR-5] · Cadence-Aware Indicator Freshness Clock (`M5`) & News/Social Observation Dating

Extend the frequency and stale thresholds in [the indicator registry](../src/lib/indicator-registry.ts) with verified release schedules for evidence rows and inspectors. Preserve item publication, retrieval and evaluation times separately.

Derive a news/social observation date only from the eligible articles or posts that contributed to that score within its 24-hour window. The raw `newest_published_at` spans all returned articles and `evaluated_at` records the evaluation clock. Neither alone verifies the aggregate. Test fresh, stale, future-dated, undated, mixed and empty inputs. Show unknown observation time whenever the scored evidence cannot support a date.

#### V9-E16 [PR-8] · Similar-score historical outcome bars (`M4`)

- Above the minimum sample threshold, each horizon shows how often the benchmark went up or stayed flat or fell after similar scores. The all-score rate and median provide a comparison. Expand the period count to see dates, returns and score origins when the individual records match the cohort counts.

#### V9-E17 [PR-8] · Score History Turning-Point Callouts & Historical Snapshot Scrub Rewind (`M2`)

- The 1M and 3M recorded charts mark up to two of the largest daily moves. A callout names a contributing indicator only when both dates have comparable archived inputs for the selected configuration.
- Click a recorded point, or select it with the arrow keys and press Enter, to rewind Market Pulse inline. The date banner identifies the score and configuration. Observed points read their archived breakdown through `/api/signals/replay`. Score-only dates show “Historical indicator records unavailable”. **Return to latest** restores the current assessment.

#### V9-E18 [PR-5 part 1: `E4` / PR-8 part 2: `E5`] · Forward-Validation Lab (`E4` Discovery Spec → `E5` V9 Calibration Panel)

- **Current V9 gap:** Historical calibration includes backfilled/gap-repaired rows and marks out-of-sample status unavailable ([`docs/signal-scoring.md`](signal-scoring.md#historical-calibration)).
- **Enhancement:**
  1. **PR-5 (E4)** The [v2.2.0 prospective evaluation policy](FORWARD_VALIDATION_V220.md) defines the four-input US cohort, volatility ramp, attempt window, source eligibility, benchmark and outcome rules. Its historical approval record identifies the earlier six-input scorer. The new policy awaits owner approval and source/benchmark feasibility evidence.
  2. **PR-8 (E5)** Require explicit sign-off on the v2.2.0 contract and commit it in-repo before enrolling observations. Register the approved configuration before its first observation. Keep prospective records distinct from backfills and historical calibration, and show immature or missing benchmark outcomes as unresolved. A model change starts a separate cohort. The historical dots and rewind can proceed independently. See [the forward-validation criteria](NEXT_PRODUCT_ROADMAP.md#task-6--forward-validation-lab).
  3. **Gate checked 2026-12-01.** E5 remains blocked. The four-input policy still needs owner approval at a named commit, an excluded multi-window source trial with a missing-input rejection, and a VOO benchmark trial that establishes entitlement, retention and comparable closing prices. Cohort registration, enrollment and the prospective panel await that evidence.

---

### 5. Learn & Glossary Module (`?view=learn`)

#### V9-E19 [PR-9] · V9 `Learn & Glossary` Integration Fixes & Dedicated Glossary Index

- The embedded Courses and Glossary tabs share the [term inventory](../src/lib/learn/glossary.ts). Glossary entries link to their V9 destinations, and switching back to Courses restores the selected track or lesson. The [browser verification guide](TESTING.md#v9-learn-and-glossary-qa) covers both Learn surfaces.
- Expose Market positioning in the embedded Track selector on ordinary entry and verify existing concept deep links. The `/main-v8` and `/research-v8` commands in `LearnDashboardV1` belong to standalone `LearnShellV8`. Test embedded navigation through the V9 command palette and check standalone Learn separately.
- Add a searchable Glossary tab with a term inventory covering market indicators, Market Internals, valuation ratios and Research/Portfolio terms. Share the existing popover IDs with the index, including `operating-margin`, `revenue-growth`, `internal-credit`, `internal-breadth`, `internal-safe-haven`, `internal-klci-trend`, `internal-myr-fx` and `internal-global-credit`. Preserve existing lesson IDs such as `pe` and `fcf-yield`. Verify each “Learn more” link selects the exact term, including Operating Margin, Revenue Growth and Market Internals, and that links back open the relevant V9 screen.
- Scope surface, border and accent token changes to embedded Learn. Check both themes and preserve the standalone presentation.

#### V9-E20 [PR-2] · Shared `MetricGlossary` Popovers (`G3`) Across V9 Research Overview & Internals

PR-2 merged shared glossary popovers on the Overview tiles and Market Internals. PR-9 owns exact-term destinations for Operating Margin, Revenue Growth and `V9MarketInternals` through the stable glossary IDs in V9-E19.

---

### 6. Workspace Shell, Cross-Module Continuity & Platform (`V9Workspace.tsx`)

#### V9-E5 [PR-3] · Universal Local Research Search in V9 `⌘K` Command Palette

PR-3 merged V9 destinations, browser-local recent tickers and bounded local search across loaded company names, research notes, accepted evidence, filings and monitoring rules. PR-3/4b corrects the destination for guest note matches.

#### V9-E6 [PR-3] · Topbar Alerts & Due-Review Popover + Sidebar Attention Badges

PR-3 merged the topbar attention popover, sidebar due-review dots and Watchlist `Triggered rules` filter with on-demand scans. PR-3/4a carries each listing’s market through alert evaluation, filtering and navigation.

#### V9-E7 [PR-10] · Resolve `V9HomeView` (`Morning Briefing` Hub vs. `Market Pulse` Default)

- **Decision.** Retire the unused Morning Briefing. A direct `?view=home` visit opens Market Pulse for the selected configuration. Navigating away and using Back restores that URL and market. The mobile Market button opens the same Market Pulse view.

#### V9-E21 [PR-7] · Encrypted Backup/Sync in `V8Settings` & Owner Capability Preview

- **Current V9 gap:** Copy/paste AES-GCM encrypted cross-device backup (`Backup` workspace) is only in V7 `/research`; `V8Settings` only offers guest JSON export/clear. Also, guests viewing `V9ResearchView` do not see what `Review`, `Cited evidence`, and `Monitoring rules` unlock in owner mode.
- Add encrypted Backup & Restore in Settings for unlocked owners and explain the owner-only tools to guests. Reuse `EncryptedResearchBackupV6`, including local preview, add-only default and explicit confirmation for replacement. Wire `onRestored` to refresh V9 records. Verify wrong-passphrase handling and that restored or replaced records appear in the open workspace.

#### V9-E22 [PR-10] · Platform Speed (`Q2`), Offline Cached Reading (`Q3`) & Accessibility Audit (`Q1`)

- **Q2 · Performance.** Add direct V9 Market and stock Research entries to [the performance baseline](../scripts/performance-baseline.mjs) and measure time to the first useful reading. Assert zero shell score requests on initial Research, Portfolio, Discover and Learn entry. Load the selected market on Market Pulse and request the comparison market or mode when opened. Cover retry, switching and the chosen Home behavior. On MY, clearly label CNN Fear & Greed as US context.
- **Q3 · Offline reading lifetime.** Retain the selected public reading in the open workspace and show its snapshot date. Reconnect refreshes the selected configuration. An offline reload opens the static fallback with connection context only. See [the PWA cache contract](pwa-offline-web-push.md).
- **Q1 · Accessibility.** At 200% zoom from a 1280px viewport, traverse sidebar and mobile navigation, command search, attention popover, research tabs, Quick Peek and glossary by keyboard. Verify visible focus, return focus on close and access to every control. With a screen reader, check the Market score/history and Fear & Greed charts, Research price/peer overlays and Annual Financials, and the portfolio factor matrix. Verify that values, dates and missing-data states are available as text or table data. Record and retest failures.

---

## Delivered roadmap PR-11 through PR-16

Seven enhancements shipped in six implementation PRs. Roadmap PR numbers identify work items independently of GitHub pull request numbers.

| Enhancement | Roadmap PR | Question users can answer | First deliverable and acceptance |
| --- | --- | --- | --- |
| **V9-E23 · Historical outcome comparison** | PR-11 · [#114](https://github.com/hooiml/signal/pull/114) | Did the fund rise more often after scores like this than it usually did? | Add a sentence beneath each outcome bar comparing the similar-score rate with the all-score rate for the same benchmark and horizon. For 69% versus 69%, say the displayed rates were the same. In the existing disclosure, show the 25th–75th percentile return range when the individual returns reconcile. Suppress comparisons with missing baselines and keep the existing sample and evidence labels. |
| **V9-E24 · Social setting and score** | PR-11 · [#114](https://github.com/hooiml/signal/pull/114) | What would my score be if I switched this setting? | Put the existing with-social and without-social scores beside the US checkbox. Explain whether social supplied a reading, used the neutral fallback, or had no effect on the rounded score. Compare the same snapshot and mode. Withhold the pair during a configuration change or when either value is unavailable. |
| **V9-E25 · Discover scan changes** | PR-12 · [#115](https://github.com/hooiml/signal/pull/115) | Which stocks entered, moved up, or left since my last comparable scan? | Add a list-level comparison with both scan dates and old/new ranks. Reuse the [ranked scan history](../src/lib/research/discovery-history.ts) behind the existing badges. Match market, ranked list, universe and filter settings. A partial scan, changed filter, or unknown prior membership must never produce a false exit. |
| **V9-E26 · Saved decision timeline** | PR-13 · [#118](https://github.com/hooiml/signal/pull/118) | What did I write at the time, what changed, and how did it turn out? | Extend Decision Outcomes with a timeline for one saved decision. Show the original dated reasoning, subsequent evidence or reviews, and stock versus benchmark return through the review date. Keep later edits distinguishable and show an unavailable outcome when comparable prices or the original record are missing. |
| **V9-E27 · Portfolio earnings exposure** | PR-14 · [#119](https://github.com/hooiml/signal/pull/119) | How much of my priced portfolio reports earnings in the next seven days? | On Holdings, show which companies are due to report in the next seven days and their combined share of priced holdings in each currency. Match existing Calendar events to eligible saved listings locally. A reader can open the events, see the denominator, and distinguish confirmed dates, estimates, and missing coverage. A missing quote or unsupported market cannot imply zero exposure. |
| **V9-E28 · Research valuation sensitivity** | PR-15 · [#117](https://github.com/hooiml/signal/pull/117) | How much does my valuation change when I vary growth or terminal P/E? | Next to the existing scenarios, show a three-by-three table varying earnings growth and terminal P/E around the selected case. Keep starting EPS, horizon and discount rate fixed. The centre cell reproduces the existing scenario value. A reader can see the effect of changing one assumption without editing a saved plan. Missing inputs keep the table unavailable. |
| **V9-E29 · Research peer margin trends** | PR-16 · [#116](https://github.com/hooiml/signal/pull/116) | Is the difference between two companies’ operating margins widening or narrowing? | Add three annual operating margins to the existing side-by-side comparison for two companies. Label fiscal year ends and show the percentage-point change for each company. A reader can distinguish a consistently higher margin from a recent improvement. Missing years stay blank, and different fiscal year ends remain visible. |

## Delivery and active work

Status checked on 2026-12-02 against `main` at [`f42b628`](https://github.com/hooiml/signal/commit/f42b628562105501227487873f12b1a7948f8a5e). Roadmap PR numbers are planning labels, distinct from GitHub pull request numbers. GitHub links identify the merged changes. The [post-PR-29 bundles](#post-pr-29-refinement-plan) below are proposed work, not delivered changes. The forward-validation lab retains its separate [source feasibility and registration gate](FORWARD_VALIDATION_V220.md#feasibility-and-registration-gate).

| Roadmap PR | Enhancement | Status |
| --- | --- | --- |
| PR-17 | E35 · Save valuation plans by market and ticker | Merged in [#121](https://github.com/hooiml/signal/pull/121) |
| PR-18 | E30, E39 · Compare Discover candidates before saving and inspect their rank history | Merged in [#122](https://github.com/hooiml/signal/pull/122) |
| PR-19 | E38, E37 · Group holdings by stock and show earnings coverage gaps | Merged in [#123](https://github.com/hooiml/signal/pull/123) |
| PR-20 | E32 · Weekly watchlist review session | Merged in [#124](https://github.com/hooiml/signal/pull/124) |
| PR-21 | E36, E40 · Clarify missing peer margins and compare profit with free cash flow | Merged in [#125](https://github.com/hooiml/signal/pull/125) |
| PR-22 | E31 · Post-earnings price context; questions and reminders remain deferred | Discovery / source feasibility. Reuse this item for the [bounded read-only follow-up](#pr-22--verified-post-earnings-price-context-existing-v9-e31). Demand for saved questions, reminders and written assessments remains unconfirmed. |
| PR-23 | E33 · Portfolio stress test by declared factor | Merged in [#128](https://github.com/hooiml/signal/pull/128) |
| PR-24 | E41 · Compare drivers behind matching historical market scores | Merged in [#126](https://github.com/hooiml/signal/pull/126) |
| PR-25 | E42 · Chart drawdown and recovery | Merged in [#129](https://github.com/hooiml/signal/pull/129) |
| PR-26 | E34 · Review a decision without hindsight | Merged in [#130](https://github.com/hooiml/signal/pull/130) |
| PR-27 | Market Pulse coverage accuracy | Merged in [#131](https://github.com/hooiml/signal/pull/131) |
| PR-28 | SEC cash-flow period matching | Merged in [#132](https://github.com/hooiml/signal/pull/132) |
| PR-29 | Discover score explanation | Merged in [#133](https://github.com/hooiml/signal/pull/133) |

### Information refinements

| Roadmap PR | First release and acceptance |
| --- | --- |
| PR-27 | Report confirmed input counts when coverage weights are unknown. Use the verified coverage calculation for the weighted total and the fresh/stale breakdown. Missing metadata must never imply 100% coverage, and an unknown observation date must never imply freshness. Verify zero, partial and full coverage. |
| PR-28 | Match currency and fiscal start and end dates before subtracting SEC capital expenditure from operating cash flow. Test two USD observations with the same end and different starts. Explain a verified mismatch, expose the inputs behind valid free cash flow when available, and preserve missing, zero and negative values. |
| PR-29 | Show how trend and quality contributed to each Discover score, preserving the existing rounding and ranking. A trend score of 80 with unavailable quality contributes 52 points. Distinguish this from a measured quality score of zero. |

**Assigned follow-up · Valuation EPS provenance.** The previously unassigned proposal is now **V9-E53 / [PR-36](#pr-36--valuation-eps-provenance)**. That specification includes reporting basis, source, currency, legacy plans and the distinction between quote observation and plan-edit dates.

### First-release acceptance

| Enhancement | Acceptance |
| --- | --- |
| **V9-E35 · Market-specific valuation plans** | Load and save by owner, market and ticker across valuation callers. Two listings sharing a ticker must reopen with distinct saved assumptions. Preserve legacy plans and legacy callers where the listing can be resolved unambiguously. An ambiguous legacy plan stays recoverable and requires explicit assignment before it can be overwritten. Exercise migration and rollback with disposable records. |
| **V9-E30 · Compare Discover candidates before saving** | Select two listings from a filtered scan and compare ranking evidence, 3M/6M trends, quality and catalysts using loaded scan data. Identify missing evidence. Save either stock explicitly and return to the same filters and scroll position. Opening Compare writes nothing. |
| **V9-E39 · Discover rank history** | Show up to five dated comparable scans for each candidate in Quick Peek and comparison. Match market, list, universe, ranking version and active filter semantics. Distinguish ranked, checked but unranked, and unknown coverage. Show fewer dates when history is sparse. |
| **V9-E38 · Holdings by stock** | Group accepted positions across accounts by market, symbol and currency. Show combined quantity, eligible priced value and expandable account rows. Per-currency totals reconcile to the account view. Missing prices stay visible and each position counts once. |
| **V9-E37 · Partial earnings coverage** | Put the count of listings with missing earnings coverage beside the seven-day exposure percentage for that currency. Keep the priced-holdings denominator visible and gap reasons expandable. Exercise complete, partial, loading and unavailable states, including one listing held in two accounts. |
| **V9-E32 · Weekly watchlist review session** | Start from the due list, show progress such as “2 of 5” and open each stock’s *Then vs now* view. Offer **Save and continue**, **Skip for now**, and **Finish**. Advance after a successful save. Keep the current draft on failure and leave skipped or unfinished reviews due. |
| **V9-E36 · Clear peer margin gaps** | For each company and fiscal year, show “No annual record” when a loaded history lacks that period and “Margin unavailable” when the period exists without a margin. Display a reported zero as 0%. Preserve fiscal dates, loading, retry and percentage-point changes. |
| **V9-E40 · Profit versus free cash flow** | Show annual net income and free cash flow side by side for up to three fiscal years. Label the reported currency and fiscal end date. Keep negative and zero amounts visible and identify missing or incompatible inputs. A reader can inspect the source for each available period. |
| **V9-E33 · Portfolio stress test by factor** | Select an existing factor and apply a hypothetical price decline only to holdings tagged as benefiting when it rises. Show included listings, the assumed decline and illustrated loss per currency. Identify unpriced and unassessed holdings. Preserve holdings and factor tags. |
| **V9-E41 · Same score, different drivers** | Compare two archived dates with the same rounded score, market, mode and scoring configuration. Show the largest differences in recorded indicator contributions and any coverage changes. If either date lacks comparable components, explain the gap and withhold the attribution. |
| **V9-E42 · Drawdown and recovery** | Within the selected chart window, mark the largest decline from an earlier closing peak to a later closing trough and the first later close at or above that peak. Show dates and decline percentage. Cover flat, rising and sparse series, and label an unrecovered decline “Unrecovered within this window.” |
| **V9-E34 · Review a decision without hindsight** | In the saved timeline, initially show only reasoning and evidence available on the original decision date. Let the reader record a session-only answer before revealing the linked review and stock versus benchmark returns. Keep outcome clues hidden until reveal and label missing comparisons. |

---

## Post-PR-29 refinement plan

### Scope and evidence

Status checked on 2026-12-05 against `main` at [`6a7a809`](https://github.com/hooiml/signal/commit/6a7a809de2771b87e5681fbde34d20bd678c2c95). All 14 post-PR-29 implementation bundles (**PR-30 through PR-43**, covering **V9-E43 through V9-E70**), along with the **PR-38b** latency baseline (`#153`) and local progressive prototype (`#154`), and the **PR-22** source feasibility study (`#152`), have merged into `main`. See [Post-PR-43 candidate refinements](#post-pr-43-candidate-refinements-pr-44-through-pr-56b) for progress since that release. The original 2026-12-02 scope notes and detailed bundle specs below are retained as the historical reference record.

The reviewed baseline for this wave was `f42b628`. Evidence consisted of source inspection, targeted synthetic checks, and desktop / 390px mobile spot checks of `/v9`. **Reproduced** below means a deterministic fixture exposed the behavior; it does not establish its frequency across production companies. **Observed** identifies inspected code or UI behavior. **[Inference]** marks an integration consequence that was not reproduced end to end. **Proposal** identifies a product refinement rather than a demonstrated defect. These reviews were not a full regression run, a performance benchmark or a usability study.

Existing capabilities remain the starting point: PR-27 already fixed coverage arithmetic, PR-28 already aligned cash-flow periods, PR-29 already explained score contributions in candidate comparison, PR-18 already supported Discover comparison and rank history, and PR-26 already supplied a replay modal. The items below closed specific remaining gaps without reopening those entire features, the retired Morning Briefing, or the gated forward-validation program.

### Post-PR-29 delivery status

| Roadmap PR | Items | Status on `main` (`6a7a809`) |
| --- | --- | --- |
| **PR-30 · Market assessment and reading hierarchy** | E43, E54, E56, E57 | Merged in [#135](https://github.com/hooiml/signal/pull/135); desktop toolbar order follow-up in [#147](https://github.com/hooiml/signal/pull/147) |
| **PR-31 · SEC financial input integrity** | E46, E61 | Merged in [#137](https://github.com/hooiml/signal/pull/137) |
| **PR-32 · Discover quality coverage** | E45 | Merged in [#137](https://github.com/hooiml/signal/pull/137) |
| **PR-33 · Comparable Market readings** | E47, E55 | Merged in [#139](https://github.com/hooiml/signal/pull/139) |
| **PR-34 · Research Overview evidence and entry clarity** | E44, E48, E49 | Merged in [#138](https://github.com/hooiml/signal/pull/138) |
| **PR-35 · Discover candidate explanations** | E50, E51, E52 | Merged in [#140](https://github.com/hooiml/signal/pull/140) |
| **PR-36 · Valuation EPS provenance** | E53 | Merged in [#142](https://github.com/hooiml/signal/pull/142) |
| **PR-37 · Discover rank and universe clarity** | E62, E63, E64 | Merged in [#141](https://github.com/hooiml/signal/pull/141) and [#145](https://github.com/hooiml/signal/pull/145) |
| **PR-38 · Discover scan refresh states** | E65 | Merged in [#143](https://github.com/hooiml/signal/pull/143); latency baseline in [#153](https://github.com/hooiml/signal/pull/153); PR-38b local progressive prototype in [#154](https://github.com/hooiml/signal/pull/154) (production rollout remains a separate decision) |
| **PR-39 · Research exploration continuity** | E58, E66 | Merged in [#149](https://github.com/hooiml/signal/pull/149); comparison snapshot follow-up in [#151](https://github.com/hooiml/signal/pull/151) |
| **PR-40 · Portfolio quote and stress explanation** | E60, E70 | Merged in [#144](https://github.com/hooiml/signal/pull/144) |
| **PR-41 · Decision outcome interpretation** | E67, E69 | Merged in [#148](https://github.com/hooiml/signal/pull/148) |
| **PR-42 · Blind replay entry** | E68 | Merged in [#146](https://github.com/hooiml/signal/pull/146) |
| **PR-43 · Instrument-aware Research** | E59 | Merged in [#150](https://github.com/hooiml/signal/pull/150) |
| **Existing PR-22 · Post-earnings price context** | Existing E31 | Feasibility recorded in [#152](https://github.com/hooiml/signal/pull/152) ([`PR22_EARNINGS_SOURCE_FEASIBILITY.md`](PR22_EARNINGS_SOURCE_FEASIBILITY.md)); general rollout held pending verified publication times and chart metadata |

### Combined implementation PRs

**P1** prioritizes evidence correctness and interpretation; **P2** improves exploration, continuity and presentation. Effort is a relative scoping estimate, not a delivery commitment. Implement the P1 corrections first; independent bundles can proceed in parallel. All implementation bundles use the **STANDARD** lane because they touch shared contracts, multiple components, responsive behavior, or state. Apply the additional source, persistence and verification requirements in [TESTING.md](TESTING.md#qa-lane-selection) where relevant. This documentation-only update uses **LIGHT**.

| Roadmap PR | Priority / effort | Combined items | Shared scope and reason to combine | Dependency or split boundary |
| --- | --- | --- | --- | --- |
| **PR-30 · Market assessment and reading hierarchy** | P1 / Medium | E43, E54, E56, E57 | Hero availability, daily versus smoothed readings, mobile order and historical-evidence wording share Market presentation and its responsive QA matrix. | Preserve score weights and historical arithmetic; comparison logic belongs to PR-33. |
| **PR-31 · SEC financial input integrity** | P1 / Medium | E46, E61 | Balance-sheet dates and DEI share facts share the SEC adapter, typed provenance and financial-display fixtures. | Keep outstanding-share valuation separate from annual dilution; retain PR-28 cash-flow checks. |
| **PR-32 · Discover quality coverage** | P1 / Medium | E45 | Component availability and evidence-supported categories require one consistent quality contract. | Version any changed eligibility/ranking meaning; keep separate from presentation-only PR-35. |
| **PR-33 · Comparable Market readings** | P1 / Medium | E47, E55 | History deltas and mode comparisons both need an explicit comparable input basis. | Split history and mode-snapshot work if the latter requires a new API contract. |
| **PR-34 · Research Overview evidence and entry clarity** | P1 / Medium | E44, E48, E49 | Entry exploration, assessment summary and metric-gap explanations share the Overview composition and fixtures. | Reuse current assessment eligibility; EPS persistence belongs to PR-36 and fund presentation to PR-43. |
| **PR-35 · Discover candidate explanations** | P1 / Small–Medium | E50, E51, E52 | Quick Peek, comparison and list labels should explain the same contribution math and screening criteria. | Reuse PR-29 helpers; consume PR-32 coverage when available without adding a second scorer. |
| **PR-36 · Valuation EPS provenance** | P1 / Medium | E53 | Input basis, saved provenance, legacy recovery and example presets form one valuation-plan contract. | Separate persistence/migration review; preserve PR-17 listing identity and PR-15 sensitivity. |
| **PR-37 · Discover rank and universe clarity** | P2 / Small–Medium | E62, E63, E64 | Falling ranks, hidden contenders and stage-first ordering belong to ranked-list interpretation. | Keep default scores, ranks and existing comparable-scan rules; respect PR-32 version changes. |
| **PR-38 · Discover scan refresh states** | P2 / Medium | E65 | Last completed result, cache age, explicit refresh and refresh failure share one request lifecycle. | Ship bounded refresh first; split optional enrichment delivery if it changes response/cache architecture. |
| **PR-39 · Research exploration continuity** | P2 / Medium | E58, E66 | Unsaved comparison and return to the originating filtered scan close one exploration flow through the shell. | URL/session state only; no automatic stock, note or plan saves. |
| **PR-40 · Portfolio quote and stress explanation** | P2 / Small–Medium | E60, E70 | Holdings dates, pricing gaps and stress denominators share accepted holdings and eligible quotes. | Preserve per-currency totals and PR-23's declared-factor rule. |
| **PR-41 · Decision outcome interpretation** | P2 / Medium | E67, E69 | Decision counts and price-date alignment share the outcome analytics model and explanations. | Define the session and aggregation policies before implementation; retain exact-date behavior. |
| **PR-42 · Blind replay entry** | P2 / Small–Medium | E68 | One focused entry-flow extension to the existing PR-26 replay. | Keep separate from outcome-return arithmetic; no persistence or history rewrite. |
| **PR-43 · Instrument-aware Research** | P2 / Medium | E59 | ETF identity and metric applicability require a coherent Research presentation. | Initial presentation uses verified existing fields; additional fund data remains source-gated. |
| **Existing PR-22 · Post-earnings price context** | P2 / Discovery | Existing E31 | Reuse the existing earnings follow-up item for a bounded read-only event comparison. | Verify release timing and stock/benchmark price coverage first; questions, reminders and persistence remain deferred. |

The combinations above follow shared components, data contracts or one user flow. Do not combine all “trust” findings into one PR: SEC inputs, Discover eligibility, Market comparisons and valuation persistence have different failure modes and rollback boundaries. Optional splits retain the parent roadmap number with `a` / `b` suffixes and the same acceptance criteria.

### PR-30 · Market assessment and reading hierarchy

**Items: V9-E43, V9-E54, V9-E56, V9-E57.** Extend the delivered coverage and historical-comparison work without changing the scoring model.

- **E43 · Make unavailable or limited assessment state visible. Reproduced:** a synthetic all-stale input set retained a score of 70 and a directional tier while `buildMarketBrief` returned unavailable; the V9 hero omitted that brief and still presented the tier. Drive the hero's interpretation from assessment availability as well as the calculated score. A dated calculated value may remain inspectable, but unavailable evidence must produce a neutral unavailable state, the reason and an appropriate next action. Limited evidence must remain visibly qualified. Do not turn missing coverage into zero or change weights to obtain a more convenient verdict.
- **E54 · Distinguish the current daily reading, the smoothed series and external context. Observed / proposal:** the daily score, selected rolling trend and CNN reading can legitimately differ. Label the daily endpoint and the line's rolling window beside their values; explain smoothing lag and keep external sentiment visibly separate. Preserve raw daily values, the daily-series option, saved smoothing preference, dates and US-context labeling on MY.
- **E56 · Put useful Market context first on mobile. Observed / proposal:** the 390px spot check placed controls and the gauge before the main chart, with external sentiment ahead of that chart. Prioritize assessment state, up to two supported reasons, the chart, indicator evidence, then external context/news. Compact secondary options without hiding them. Retain the existing palette and verify matching DOM/visual order, keyboard access and no overflow.
- **E57 · Describe historical sample evidence without implying predictive strength. Reproduced / proposal:** a 20-observation fixture containing five observed and 15 reconstructed rows met the existing “Established” label. Use sample-size/coverage wording rather than a predictive-confidence claim. Keep historical-frequency, overlapping-period and not-forward-validated explanations visible on desktop as well as mobile, with observed/reconstructed counts and the existing baseline comparison. This wording does not satisfy the E4/E5 enrollment gate.

**Acceptance:** cover current, limited, all-stale, undated, accounting-mismatch and unavailable states; daily/smoothed/external values with different dates; small and reconstruction-heavy historical samples; both themes at desktop and phone widths. The score, weights, historical rates and provenance must remain unchanged by presentation work.

**Owning files:** [V9MarketSummaryRail](../src/components/v9/V9MarketSummaryRail.tsx), [market-brief](../src/lib/market-brief.ts), [MarketView](../src/components/shared/MarketView.tsx), [MarketV8Outcomes](../src/components/shared/MarketOutcomes.tsx), [market-calibration](../src/lib/market-calibration.ts).

### PR-31 · SEC financial input integrity

**Items: V9-E46, V9-E61.** Apply the source-alignment principle established by PR-28 to the remaining balance-sheet and share inputs.

- **E46 · Align balance-sheet components before aggregation. Reproduced:** cash of 100 at one reporting date and debt of 80 at another produced net cash of 20 in a synthetic fixture. The adapter also selects current and noncurrent debt independently. Require compatible source basis, currency/unit and the same reported balance-sheet date before summing debt components or subtracting total debt from cash. If compatibility cannot be established, withhold the aggregate, show the available component values and their dates, and explain the gap. Preserve genuine zero and negative balances.
- **E61 · Read outstanding shares from the correct SEC namespace. Reproduced:** a Company Facts fixture containing `dei:EntityCommonStockSharesOutstanding` but no corresponding `us-gaap` fact lost the share count and dependent valuation ratios. Read supported DEI facts as well as the existing supported concepts, retain source, unit, date, form/accession and share basis, and define deterministic selection. Never add alternative representations together or blindly sum ambiguous share classes. Keep a dated outstanding count for valuation distinct from annual weighted-average/dilution series. The [SEC XBRL guide](https://www.sec.gov/file/xbrl-guide-2026-11-20#page=68) identifies the DEI concept; production incidence was not measured in this review.

**Acceptance:** fixtures for DEI-only, GAAP-only, both namespaces, multiple or ambiguous classes, missing dates/units, and valid zero/missing distinctions; matching and mismatched cash/debt dates; mismatched current/noncurrent debt; valid ratios with their exact share date and basis. Apply the alignment contract to downstream valuation, Overview, Compare and Discover calculations, not just display formatting. Withhold unsupported calculations and preserve annual-share comparability. If an older common balance-sheet date is selected, label that date rather than presenting it as the latest individual fact. Keep all PR-28 cash-flow start/end/currency regressions passing; do not substitute a quote or current fact into a historical period.

**Owning files:** [sec-edgar](../src/lib/research/sec-edgar.ts), [financial-display](../src/lib/research/financial-display.ts), [valuation](../src/lib/research/valuation.ts). Extend existing financial/provenance types only where needed to carry the verified inputs.

### PR-32 · Discover quality coverage

**Item: V9-E45.** Correct the distinction between unavailable quality inputs and measured weak fundamentals before expanding their presentation.

**Reproduced:** all seven missing checks produced a numeric zero; positive growth/FCF with an unknown operating margin could receive the same turnaround category as an observed negative margin. PR-29 already distinguishes a wholly unavailable quality score from measured zero in comparison; it does not repair component-level loss of meaning upstream.

**Acceptance:** expose available checks out of seven, each missing reason and available source period; require observed evidence for category predicates, particularly the margin condition for a turnaround. An entirely empty successful fundamentals response must remain unavailable rather than measured zero. Preserve valid zero and negative inputs and the documented 65% trend / 35% quality weights; do not silently redistribute missing weight. Fully populated fixtures must keep their existing scores unless an explicitly documented scoring change is intended. If category eligibility, ranking membership or score meaning changes, update the ranking version and prevent history comparisons across incompatible versions. Cover all-missing, partial, measured-zero, observed-loss and complete fundamentals through list, Quick Peek and comparison.

**Owning files:** [discovery-quality](../src/lib/research/discovery-quality.ts), [discovery-ranking](../src/lib/research/discovery-ranking.ts), [discovery](../src/lib/research/discovery.ts), [discovery-history](../src/lib/research/discovery-history.ts).

### PR-33 · Comparable Market readings

**Items: V9-E47, V9-E55.** Give every change or side-by-side value a consistent evidence basis.

- **E47 · Make longer-term change follow the selected history basis. Reproduced:** current 70, recorded baseline 20 and recalculated baseline 60 yielded a +50 longer-term comparison while the recalculated chart implied +10. Derive the delta and baseline from the active recorded/recalculated series, report the actual baseline date, and withhold incompatible model/configuration comparisons. Preserve observed/backfilled/gap labels and the distinction between raw daily values and smoothing.
- **E55 · Compare Momentum and Contrarian on matching evidence. Observed / [Inference]:** the strip fetches the other mode separately while describing the pair as the same tape; a real mismatch frequency was not measured. Prefer deriving both interpretations from one immutable input snapshot. Otherwise require matching component observations, source settings, effective weights, market and model version before claiming a same-evidence comparison. If that cannot be established, show the mismatch and withhold direct mode attribution. Driver explanations must use each mode's actual contributions, not apply one mode's weight pull to both labels.

**Acceptance:** switch history basis, window, mode and source settings; cover sparse baselines and incompatible versions. Reproduce the 70/20/60 case. For mode comparison, test matching snapshots, same dates with changed components, different observation dates/weights, partial responses and late requests. Reuse the same-response precedent from PR-11's social toggle where feasible. Do not let a late comparison overwrite the selected configuration.

**Owning files:** [v9-live-market-pulse](../src/lib/v9-live-market-pulse.ts), [MarketView](../src/components/shared/MarketView.tsx), [V9MarketCompareStrip](../src/components/v9/V9MarketCompareStrip.tsx).

### PR-34 · Research Overview evidence and entry clarity

**Items: V9-E44, V9-E48, V9-E49.** Help a reader understand the available evidence before saving a stock or constructing a plan.

- **E44 · Label hypothetical entry values by their origin. Observed:** without a saved entry, the slider defaults to 90% of the quote, clamped to the 52-week range, under “Your Calm Entry Target.” Distinguish no target selected, an explicitly labeled example, a temporary user selection and a saved position-plan target. Prefer an unselected start; if retaining the default, state its 10%-below-price rule and any clamping. “Saves nothing” alone does not explain its origin. Preserve same-currency saved-plan markers, explicit Save and reset behavior.
- **E48 · Add a compact evidence summary to Overview. Proposal:** reuse the existing current-assessment helper to show what supports the case, the main concern, material unknowns and a next check. Link each statement to its actual metric, period or source; retain existing eligibility and limited-evidence rules. Do not infer overall quality or a buy conclusion from an unsupported security or sparse evidence. Keep the summary above optional note-taking for an unsaved exploratory reader.
- **E49 · Explain missing metrics where they appear. Observed / proposal:** a bare N/A does not distinguish non-positive earnings, an absent provider field, incompatible periods/currencies or an inapplicable company metric. Put the reason beside or within an accessible disclosure on the tile, with the fiscal/observation date when available. Use existing gap codes where possible and say the reason is unavailable when the response cannot establish it; do not invent a provider outage or promise that retrying will recover a legitimately unavailable ratio.

**Acceptance:** unsaved owner, saved owner and guest flows; all four entry states; same- and different-currency plans; complete, partial, negative, zero and missing fundamentals; ineligible instruments. Overview statements must reconcile with detailed Financials/Valuation. Opening, dragging, reading explanations and changing tabs must not save notes, targets or plans.

**Owning files:** [V9ResearchView](../src/components/v9/V9ResearchView.tsx), [V9ResearchOverviewCards](../src/components/v9/V9ResearchOverviewCards.tsx), [current-assessment](../src/lib/research/current-assessment.ts), [financial-display](../src/lib/research/financial-display.ts).

### PR-35 · Discover candidate explanations

**Items: V9-E50, V9-E51, V9-E52.** Make existing screening outputs legible and appropriately scoped across the candidate surfaces.

- **E50 · Bring PR-29 contribution detail into Quick Peek. Observed:** comparison explains weighted contributions, while Quick Peek shows the headline values without that arithmetic. Reuse the same helper to show trend × 65%, quality × 35%, total and rounding, alongside quality coverage. Preserve the distinction between unavailable quality and measured zero; never implement a second scoring formula in the drawer.
- **E51 · Name the technical scope of the risk screen. Observed / proposal:** the low-risk label summarizes five technical/liquidity threshold checks. Use wording such as “Technical risk screen: no flags,” identify the checked conditions, and expose missing evidence. It must not imply low overall investment risk. Keep the underlying thresholds and ranking unchanged in this presentation PR.
- **E52 · Explain valuation-screen matches and conflicting evidence. Reproduced / proposal:** the existing OR thresholds could label P/E 17, negative FCF yield and P/S 20 “attractive,” while P/S 2 alone could be labeled “expensive.” Show which fixed rule matched, which available metrics conflict and which are missing. Prefer “matches a valuation screen” / “no screen match” and partial or mixed evidence over an unsupported comprehensive verdict. State that the screen is not adjusted for sector or growth. A new sector-relative fair-value model is outside this bundle.

**Acceptance:** reconcile list, drawer and comparison for complete, partial, missing and measured-zero quality; rounding boundaries; no/one/multiple technical flags; conflicting valuation metrics and no qualifying rule. Preserve numeric scores, ranks and filter semantics. Any desired threshold or eligibility change belongs in an explicitly versioned scoring change, not a copy update.

**Owning files:** [V9DiscoverQuickPeekDrawer](../src/components/v9/V9DiscoverQuickPeekDrawer.tsx), [DiscoveryCandidateComparison](../src/components/v9/DiscoveryCandidateComparison.tsx), [discovery-score](../src/lib/research/discovery-score.ts), [discovery-opportunity](../src/lib/research/discovery-opportunity.ts).

### PR-36 · Valuation EPS provenance

**Item: V9-E53.** Consolidates the previously unassigned EPS-provenance follow-up; it is not a second valuation-sensitivity or market-identity feature.

**Observed / proposal:** saved plans contain the EPS number and scenarios but do not retain its source, reporting basis, period or currency. The presentation can pair it with quote currency without establishing the EPS basis. Record whether EPS is annual, trailing, forward or normalized; the applicable fiscal period or forecast horizon; currency; source/reference; and capture time. Show the quote observation date separately from retrieval and plan-edit dates. Label preset horizon, discount, growth and terminal multiples as examples until explicitly chosen or saved by the user.

**Acceptance:** support explicit source entry/update without overwriting authored assumptions when quotes refresh. Validate currency and basis before presenting comparable derived values; an unknown EPS currency must not silently inherit quote currency. Older plans must say “Source not recorded,” preserve their EPS/scenarios and allow explicit completion; do not invent missing provenance from today's quote. Preserve owner + market + ticker identity, ambiguous-legacy recovery, save conflicts, guest session-only exploration and rollback. Verify parsing, saving, reloading, legacy assignment and the sensitivity centre cell after provenance changes. Any persisted contract or migration must be specified and reviewed before rollout; no historical plan backfill from current facts.

**Owning files:** [research-valuation-plan](../src/lib/research/research-valuation-plan.ts), [research-valuation-plan-store](../src/lib/research/research-valuation-plan-store.ts), [ResearchValuationReasoningV9](../src/components/v9/ResearchValuationReasoningV9.tsx).

### PR-37 · Discover rank and universe clarity

**Items: V9-E62, V9-E63, V9-E64.** Extend PR-12/PR-18 rather than rebuild their comparisons or history.

- **E62 · Include falling ranks in scan changes. Reproduced:** a comparable move from rank 2 to rank 8 yielded no change entry because only entries, upward moves and exits were represented. Add “Moved down” with old/new ranks and scan dates under the existing comparability rules. “No confirmed changes” must account for both directions. Preserve unknown membership and partial-scan safeguards; do not explain score-versus-peer causes unless the stored evidence supports that distinction.
- **E63 · Explain universe, filters and hidden contenders. Observed:** Trending uses a curated 40-stock universe and separates ten leaders from ten hidden-by-default contenders; filters apply to the visible pool. Show matches among leaders and contenders and provide a direct way to reveal matching contenders. Expose the supported universe and distinguish outside-universe, checked-but-unranked and unavailable-data states. Keep original rank numbers when filtering. A zero-match leaders view must not imply there are no matches in the checked universe.
- **E64 · Explain Early Trends ordering. Observed / proposal:** Emerging candidates precede Confirmed candidates, with score ordering within stage. Use stage groups or “Emerging first, then score” copy so the list does not appear incorrectly sorted. Keep the existing ordering and thresholds.

**Acceptance:** upward/downward/unchanged/entered/left cases; incomplete and incompatible scan histories; no leader match with matching hidden contenders; no match anywhere; outside-universe queries; both Early Trends stages with scores that cross. Compare filters and universe/ranking versions exactly, including any PR-32 version boundary.

**Owning files:** [discover-v9](../src/lib/research/discover-v9.ts), [discovery-history](../src/lib/research/discovery-history.ts), [discovery-universe](../src/lib/research/discovery-universe.ts), [DiscoveryScanChanges](../src/components/v9/DiscoveryScanChanges.tsx), [ResearchTrendingV8](../src/components/shared/ResearchTrending.tsx), [ResearchEarlyTrendsV8](../src/components/shared/ResearchEarlyTrends.tsx).

### PR-38 · Discover scan refresh states

**Item: V9-E65.** Improve the lifecycle of an existing cached scan before adding more data work.

**Observed / [Inference]:** the service awaits price, fundamentals, ownership and earnings work before returning; the UI does not expose a successful-result refresh path. The route already has a one-hour cache. These facts suggest a waiting/refresh opportunity, but the review did not measure provider latency or establish a performance gain.

**First slice:** render the last available completed scan promptly with its original completion/data dates. Keep it visible while checking for a newer result or recovering from a refresh failure. Add an explicit **Check for a newer scan** action and distinguish initial loading, no completed result, cached/unchanged result, new result and failed refresh. A request time is not a new scan date, and the action must not promise to bypass the server cache. Use the existing public cache/storage boundaries and bounded requests; do not add continuous polling or a scheduler.

**Optional split:** evaluate whether ownership/catalyst enrichment can settle independently without delaying core ranked results. If this requires response-schema, ranking-readiness, cache or storage changes, document and implement it as PR-38b after the bounded refresh slice. Preserve one identifiable scan and distinguish pending enrichment from missing evidence; do not fabricate completion timestamps or compare partly enriched snapshots as complete equivalents.

**PR-38b measurement.** In three local cold scans with live Yahoo and Nasdaq reads and unconfigured SEC, ownership and earnings added 0.36–2.65 seconds after Trending order was known. Cached reads reused the completed scan. Keep PR-38 delivery as shipped and scope any earlier delivery as a separate prototype with representative SEC, storage and cache conditions. [Measurements and reproduction](discover-scan-latency.md)

**PR-38b local prototype.** The V9 screen now requests ranked and completed frames on the normal route. The prototype retains the one-hour completed scan cache, one history save and the existing JSON response for other clients. See the [prototype results](discover-scan-latency.md#local-progressive-prototype) and [loopback reproduction steps](TESTING.md#standard-verification). Production rollout is a separate decision.

**Acceptance:** initial load, cached success, same cached response after checking, actual newer scan, refresh failure retaining the old result, partial enrichment, cancellation and late-response races. Measure first useful result and completion time before claiming a speed improvement.

**Owning files:** [ResearchDiscoverV8](../src/components/shared/ResearchDiscover.tsx), [discovery](../src/lib/research/discovery.ts), [discovery route](../src/app/api/research/discovery/route.ts).

### PR-39 · Research exploration continuity

**Items: V9-E58, V9-E66.** Treat comparison and returning to a scan as one read-only exploration flow.

- **E58 · Compare the current stock before saving it. Observed / proposal:** Research Compare currently draws from saved stocks and can fall back away from an unsaved subject. Seed comparison with the current market/ticker and allow a searched or supported suggested peer. Keep unsaved selections in session/URL state and offer explicit Save separately. Preserve currency, source-period and peer-margin-gap disclosures from PR-16/PR-21.
- **E66 · Restore the originating Discover context. [Inference]:** locally held filters and contender expansion are lost when their component unmounts, while the full Research handoff lacks a return origin. Reproduce the affected journey, then preserve the Discover tab, filters, contender expansion, selected listing and appropriate scroll/focus in bounded URL/session state. Offer a clear return to the filtered scan and handle browser Back/Forward. PR-18 already preserves the comparison-dialog return; extend continuity to full Research navigation and tab switches.

**Acceptance:** filtered leaders and expanded contenders → Quick Peek → Research → unsaved comparison → back to Discover; browser navigation; same symbol in different markets; reload/deep-link with no prior session; source failure and saved-stock refresh. Resolve listing identity exactly, ignore stale return state safely, and perform no research/plan mutations merely by exploring.

**Owning files:** [V9Workspace](../src/components/v9/V9Workspace.tsx), [V9ResearchCompare](../src/components/v9/V9ResearchCompare.tsx), [ResearchTrendingV8](../src/components/shared/ResearchTrending.tsx), [ResearchEarlyTrendsV8](../src/components/shared/ResearchEarlyTrends.tsx).

### PR-40 · Portfolio quote and stress explanation

**Items: V9-E60, V9-E70.** Make current holdings coverage and hypothetical loss denominators inspectable in the same units.

- **E60 · Show quote observation dates and unpriced reasons. Observed:** Holdings' “Live prices updated” message uses retrieval time. Present the latest available quote observation and age, with retrieval time separately if useful; a prior-session quote must not be described as a fresh market observation. Show why a holding is unpriced, such as no eligible saved-listing match, missing quote or currency mismatch. Retain the visible position and exclude it from priced totals until its quote is eligible.
- **E70 · Reconcile factor stress coverage and impact. Observed / proposal:** PR-23 already applies a uniform hypothetical decline to priced holdings declared to benefit when the factor rises. Add affected value as a percentage of priced holdings, and illustrated loss as a percentage of the same per-currency denominator. Explain the included declarations and dates/materiality where recorded; separately expose priced holdings excluded by direction, unassessed holdings and missing quotes. A mixed or opposite-direction declaration is not an automatic hedge offset, and the illustration is not an estimated causal sensitivity.

**Acceptance:** totals reconcile to accepted holdings without double-counting account rows. For an illustrative USD 10,000 priced portfolio with USD 3,000 included, show 30% exposure; a hypothetical 10% decline produces USD 300 loss / 3% of priced holdings. Keep USD and MYR separate; cover zero priced value, partial quotes, missing factor tags and all-excluded holdings. Percentages must identify their denominator and never imply coverage of the unpriced portfolio.

**Owning files:** [ResearchHoldingsV8](../src/components/shared/ResearchHoldings.tsx), [useV9QuoteBatch](../src/components/v9/useV9QuoteBatch.ts), [V9PortfolioScenarios](../src/components/v9/V9PortfolioScenarios.tsx).

### PR-41 · Decision outcome interpretation

**Items: V9-E67, V9-E69.** Clarify both the unit being counted and the dates being compared.

- **E67 · Offer an explicit available-session comparison policy. Observed / proposal:** current exact-UTC-date lookup intentionally withholds returns when a decision/review date lacks a matching close, including weekend dates. Preserve that exact-date mode as the default. Before adding an optional alternative, define the session convention, market timezone/cutoff and maximum permitted gap. A candidate policy is the latest completed common stock/benchmark session at or before each timestamp, only when completion can be established. Show original decision/review timestamps, actual priced dates, the chosen convention and any shift. Missing data alone must not be called a holiday, and no future close or arbitrary nearby bar may silently replace a required observation. Keep price-only / dividends-excluded disclosures.
- **E69 · Separate original decisions from review/assessment records. Observed / proposal:** the current summary can count each history entry as a saved decision and each linked reassessment as another assessed item. Report unique recorded decisions, decisions reviewed, pending decisions and assessment records separately. A review can assess an older decision and also record its own new decision; preserve both roles. Group assessments by exact listing and original decision identity. Define and disclose one aggregation rule, such as latest eligible assessment or a specified horizon, before producing decision-level rates. Retain all review history and do not call the counts predictive accuracy.

**Acceptance:** one original decision with three reassessments remains one original decision / three assessment records unless a later record itself contains a new decision; entries with `Not recorded` do not become authored decisions. Distinguish missing original snapshots/broken review links from a decision awaiting review. Test same symbols in different markets, multiple decisions, no review, missing prices, weekends, exchange holidays, different stock/benchmark sessions and intraday cutoffs. Both instruments use the same disclosed comparison convention with two valid, distinct endpoints. Keep the result unavailable when the required price/session evidence is absent. Any persistence/backfill proposal is a separate scope decision; the initial change should calculate and explain from retained records.

**Comparison convention.** Exact UTC dates remain the default retrospective comparison. Closing prices can postdate intraday entries. Both instruments must have valid closes on two distinct, ordered dates. Display the decision and review timestamps, actual priced dates and shifts. All returns use price only and exclude dividends.

- **Prior completed session** uses the latest common observed weekday strictly before each saved timestamp’s market-local date, up to four calendar days earlier. The timestamp must specify a time and UTC offset. The cutoff is the following local midnight, including after early closes, in `America/New_York` for US and `Asia/Kuala_Lumpur` for MY.
- Both daily series must contain a single positive close for that date. For each series, a later dated trading bar or direct provider confirmation establishes completion. Later bars supply no endpoint price. Withhold the comparison if the newest common date has invalid or ambiguous prices, completion is unconfirmed, or both endpoints resolve to one date. A gap alone does not establish an exchange closure.

**Counting convention.** Count each retained authored snapshot once by market, symbol and original review ID. A missing historical decision remains unrecorded. A review can also author a new decision.

- A decision is reviewed when a later assessment links to that original in the same listing, including an unresolved judgment. Other authored decisions are pending. Review coverage uses all authored decisions as its denominator.
- Count assessment records separately, including broken links. Disclose the number without a valid original, including judgments or assessment notes without an original ID.
- For decision-level judgments, checklist and schedule summaries, use the latest linked resolved assessment per original, breaking timestamp ties by descending assessment ID. An unresolved record remains in history and does not replace a resolved judgment. Recent assessments compare saved user-observed prices only when both specify the same currency.

**Owning files:** [outcome-analytics](../src/lib/research/outcome-analytics.ts), [ResearchOutcomeAnalyticsV6](../src/components/v6/ResearchOutcomeAnalyticsV6.tsx), [DecisionTimelineDetails](../src/components/v9/DecisionTimelineDetails.tsx).

### PR-42 · Blind replay entry

**Item: V9-E68.** Extend the shipped PR-26 replay to protect the journey before the modal opens.

**Observed / proposal:** the modal hides outcomes correctly, but its ordinary timeline entry can expose the review and returns before the reader chooses replay. Add a direct blind-replay entry before outcome-bearing timeline content is rendered or exposed. Let the reader select an eligible original decision using only information available then, give a session-only answer, and explicitly reveal the outcome.

**Acceptance:** no later assessment, return, date, color, option label or accessible text leaks before reveal in this entry flow. Selection and ordering use original-decision information; defer the price comparison until reveal. Switching decisions, closing and reopening must clear the answer/reveal state as appropriate; ordinary timeline reading remains available. Reuse the existing replay logic and missing-evidence behavior. Verify keyboard/focus and screen-reader output as well as visual hiding; create no saved answer or review mutation.

**Owning files:** [V9SavedDecisionTimeline](../src/components/v9/V9SavedDecisionTimeline.tsx), [DecisionTimelineDetails](../src/components/v9/DecisionTimelineDetails.tsx), and the existing PR-26 replay components.

### PR-43 · Instrument-aware Research

**Item: V9-E59.** Match Research content to verified security type before expanding provider coverage.

**Observed / proposal:** security classification already distinguishes ETFs, while the V9 Overview uses the company-oriented presentation. First identify the supported instrument type and explain why company earnings, corporate financials or valuation ratios are inapplicable where appropriate. Present the existing quote, price history and supported facts without treating inapplicable fields as provider failures. Unknown classifications must remain unknown; do not infer a fund's structure from its ticker.

**Acceptance:** supported equity, verified ETF and unknown identity; appropriate Overview/detail navigation, metric labels and assessment eligibility; missing source fields; same-symbol market separation. Preserve useful price/chart comparison and explicit save behavior.

**Later source-gated expansion:** benchmark, expense ratio, domicile, distribution policy and portfolio concentration/holdings can be useful only with verified definitions, source dates, units and permitted coverage. Confirm provider feasibility before promising those fields. This item does not add a new exchange, ETF look-through, tax advice or unsupported fund data by default.

**Owning files:** [security-classification](../src/lib/research/security-classification.ts), [V9ResearchView](../src/components/v9/V9ResearchView.tsx), [V9ResearchOverviewCards](../src/components/v9/V9ResearchOverviewCards.tsx).

### PR-22 · Verified post-earnings price context (existing V9-E31)

**Feasibility result, 2026-12-05.** The existing chart adapter reproduced both horizons for a verified after-close Apple release and a before-open ExxonMobil release against VOO. Hold general Research implementation until actual release timing and comparable completed closes can be verified per event. [Evidence, prices and eligibility rules](PR22_EARNINGS_SOURCE_FEASIBILITY.md)

**Finding 29 reuses the existing item. Status: discovery / source feasibility, not ready for implementation until the event and price contract is established.** The useful first slice is a read-only view of what the stock and its benchmark did after a verified earnings release. Saved questions, reminders and written follow-up assessments remain demand-gated.

**Proposed acceptance:** show the actual release date/time and certainty, an official release/filing link when available, the first eligible post-release session and a five-session price comparison for the stock and benchmark. Define the common reference close and each endpoint, including before-open/after-close releases, market timezone, weekends and holidays; display all actual price dates. Use an eligible comparable benchmark and disclose price-only returns. Distinguish not-yet-mature horizons from missing data. An estimated Calendar date is not evidence that results were published. If timing or price coverage cannot support attribution to the event window, withhold the comparison and explain what is missing. Describe price movement after the event without claiming that earnings caused it, and do not invent beat/miss labels without verified consensus evidence.

**Reuse and boundary:** extend the existing Research earnings ticket / Discover Calendar context and supported chart-history adapters after feasibility is documented. Keep this separate from PR-41's decision-date convention: a market reaction after publication and a saved-decision comparison answer different questions. Preserve the [original delivery-status entry](#delivery-and-active-work), existing estimated-date warnings and all currency/source boundaries.

---

## Post-PR-43 candidate refinements (`PR-44` through `PR-56b`)

The first seven workstreams landed by [`2bd6282`](https://github.com/hooiml/signal/commit/2bd62821a2e283cda4da6421cc000cb664c928b7). The table tracks subsequent work on **V9-E71 through V9-E93**. The nine [product rules](NEXT_PRODUCT_ROADMAP.md#product-direction-to-preserve) apply throughout. E5 Forward-Validation Lab, E6 Corporate Actions, Malaysia primary-source parity, PR-22 verified publication times and PR-38b production rollout retain their existing gates.

| Roadmap PR | Priority / effort | Items | Scope | QA lane | Status |
| --- | --- | --- | --- | --- | --- |
| PR-44 · Chart provenance | P1 / Small–Medium | V9-E71 | Carry provider and session metadata through to Research chart consumers. | Standard | On main |
| PR-45 · Factor stress and What-if | P1 / Medium | V9-E72, V9-E73 | Model both shock directions and extend the existing policy and factor preview. | Standard | On main |
| PR-46 · Portfolio research readiness | P2 / Small–Medium | V9-E74 | Weight review status by priced market value within each currency. Count excluded listings separately. | Standard | On main |
| PR-47 · Decision Packet and monitoring rule draft | P2 / Small–Medium | V9-E75, V9-E76 | Enrich the frozen packet, copy Markdown, compare exports and draft a currency-checked rule. | Standard | On main |
| PR-48 · Watchlist holdings filter and Compare | P2 / Small–Medium | V9-E77 | Add Held to existing filters and open two selected listings in Compare. | Standard | On main |
| PR-49 · Calendar, Alerts and Picker | P2 / Medium | V9-E78, V9-E79 | Filter checked listings locally, explain Picker rules and export a paper basket. | Standard | On main |
| PR-50 · Keyboard navigation | P3 / Small | V9-E80 | Add module shortcuts, a help sheet and a Settings switch to disable character shortcuts. | Standard | On main |
| PR-51 · Market Pulse layout and copy | P1 / Small–Medium | V9-E81, V9-E82, V9-E83 | Condense chart and outcome copy while preserving each market’s benchmark and baseline. | Standard | On main |
| PR-52 · Market divergence and brief | P2 / Small–Medium | V9-E84, V9-E85 | Compare matched US observations and copy the displayed Market snapshot. | Standard | On main |
| PR-53 · Weekly review | P2 / Small–Medium | V9-E86, V9-E87 | Track saves, skips and early finish in Watchlist and offer an earnings-date preset in the review draft. | Standard | On main |
| PR-54 · Pinned pairs and Learn | P2 / Small–Medium | V9-E88, V9-E89 | Pin comparison pairs on this device and carry metric context to lessons and glossary terms. | Standard | On main |
| PR-55 · Guest notes and device storage | P2 / Medium | V9-E90, V9-E91 | Import saved guest notes with conflict protection and clear confirmed device-local categories. | High | On main |
| PR-56a · Worktree-local TypeScript compiler | P3 / Small | V9-E93 | Resolve the local compiler in the three Learn harness scripts. Can ship first. | LIGHT | On main |
| PR-56b · V9 component extraction | P3 / Medium | V9-E92 | Extract each oversized component immediately before the feature that needs to change it. | Standard | Research View and Workspace on main. Overview Cards extraction planned |

### PR-44 · Chart response provenance & session metadata

**V9-E71.** Carry provider currency, exchange time zone, evidence of regular-session completion and dated split coverage from the [Yahoo adapter](../src/lib/research/yahoo-research.ts) through the [chart route](../src/app/api/research/chart/%5Bsymbol%5D/route.ts) and [client parser](../src/lib/research/snapshot-input.ts) to Research and PR-41 comparisons. The five-year chart requests split events. A well-formed split map establishes coverage within the dates of the returned closes. An omitted split map leaves coverage unknown.

**Acceptance.** Exercise a known split, a covered interval with no splits, and unknown coverage through the consumer. Check partial or absent currency, time zone and close evidence. Preserve existing price points and PR-41 session boundaries for legacy responses. [PR-22](PR22_EARNINGS_SOURCE_FEASIBILITY.md) still requires independent evidence of the actual earnings release time.

### PR-45 · Bidirectional factor stress & What-if guardrail preview

**V9-E72, V9-E73.** Add a direction control to [factor stress](../src/components/v9/V9PortfolioScenarios.tsx). A falling factor applies the hypothetical loss to holdings tagged Benefits when the factor rises. A rising factor applies it to holdings tagged Harmed when the factor rises. List Mixed as unmodeled. Extend the existing [What-if summary](../src/components/v6/PortfolioWhatIfSandboxV6.tsx) to show which policy limits a hypothetical trade crosses or clears and how declared factor exposure changes.

**Acceptance.** In each direction, verify the listings hit and the loss against the priced holdings denominator for that currency. Mixed and opposite declarations contribute no hedge offset. Compare before/after results for the same hypothetical legs and policy, keep USD and MYR separate, and discard edits when the session ends.

### PR-46 · Portfolio research-readiness rollup

**V9-E74.** In [Holdings](../src/components/shared/ResearchHoldings.tsx), divide each bucket’s priced market value by the total priced market value of saved holdings **in the same currency**. Use the existing [quote reconciliation](../src/lib/portfolio/holdings.ts), [completed-review marker](../src/lib/research/review-lifecycle.ts) and [due/stale rules](../src/lib/research/due-review.ts), with zero new fetches.

| Bucket | Assignment |
| --- | --- |
| Never reviewed | No completed personal review, including a listing with a scheduled first review. |
| Reviewed and due/stale | A completed review exists and at least one scheduled or age-based reason is due. |
| Reviewed and current | A completed review exists and neither reason is due. |

**Acceptance.** Follow PR-19’s stock grouping: sum account positions once per `(market, symbol, currency)`. Assign each priced listing to one bucket, even when both due reasons apply. Show separate listing counts for **unsaved** and **saved but unpriced**. Exclude both groups and cash from the denominator. For example, two accounts holding USD 600 and USD 300 of the same current listing plus a USD 100 due listing must give 90% current and 10% due. Reconcile MYR independently. Show **No priced holdings** for a zero denominator. Check owner, guest, empty and saved-record loading/failure states before classifying a listing as unsaved.

### PR-47 · Richer Decision Packet export & invalidation-rule handoff

**V9-E75, V9-E76.** Extend the shared [packet builder](../src/lib/research/decision-packet.ts) with the valuation 3×3 sensitivity table, available Position Plan / Entry Guardrail distances, and PR-36 EPS provenance. Freeze their sources, units and applicable dates at generation. [Packet export](../src/components/v9/V9DecisionPacketExport.tsx) uses that same packet for Copy Markdown, download and print. On re-export, compare against the previous frozen export for the same listing and workspace in this session. The first export has no comparison.

**Acceptance.** Check copy/download/print parity after the underlying inputs change and preserve missing-input and guest-record limits. In [Research](../src/components/v9/V9ResearchView.tsx), offer **Draft monitoring rule** only for a valid invalidation price with a known plan currency matching the listing’s price currency. Opening or canceling the draft leaves monitoring rules untouched. Only an explicit Save writes the rule.

### PR-48 · Watchlist holdings filter & direct two-stock Compare

**V9-E77.** Add **Held in portfolio** to the existing [Watchlist](../src/components/v9/V9WatchlistView.tsx) market, due-review and Triggered rules filters. Match accepted holdings locally. Add a two-row launcher using the existing Research Compare route parameters `compareFirst` and `comparePeer`.

**Acceptance.** Combine Held with each existing filter, then clear it independently. Select same-symbol US and MY listings and verify that both `(market, symbol)` identities reach the intended Compare columns. Filtering and comparison perform zero saves.

### PR-49 · Discover Calendar/Alerts portfolio scope & Stock Picker rule audit

**V9-E78, V9-E79.** Apply the new scopes to the saved listings already checked by [Calendar](../src/components/shared/ResearchCalendar.tsx) and [Alerts](../src/components/shared/ResearchAlerts.tsx), up to 50 distinct listings. **All saved** includes that checked set, **Held in portfolio** intersects it with accepted holdings by `(market, symbol)`, and **Watchlist only** shows the checked listings outside that intersection. Keep the existing request scope. Label the coverage limit so a portfolio-only or 51st listing is never reported as checked and clear.

**Acceptance.** Exercise the 50th and 51st listings, an unsaved holding, and a same-symbol listing from the other market. Extend the [Picker selection trace](../src/lib/research/picker.ts) to report passed, failed, missing input or not evaluated when an earlier rule stopped selection. Verify [Picker](../src/components/shared/ResearchPicker.tsx) preserves the shortlist and exports a timestamped Markdown basket labeled as a browser-local snapshot.

### PR-50 · Workspace keyboard navigation & shortcut sheet

**V9-E80.** In [Workspace](../src/components/v9/V9Workspace.tsx), add `?` for help and `g m/p/d/r/w/l` for module navigation. Add a [Settings](../src/components/shared/Settings.tsx) switch that disables all these printable-character shortcuts, including sequences, in line with [WCAG 2.1.4](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html). Keep the help sheet reachable through a visible control.

**Acceptance.** Test shortcuts enabled and disabled, with focus in inputs, textareas, selects and editable content, and with a modal open. Verify help announces itself and restores focus on close. Ctrl/Cmd+K, browser shortcuts and mobile navigation retain their existing behavior.

### PR-51 · Market Pulse copy & visual density cleanup

**V9-E81, V9-E82, V9-E83.** The 2026-12-05 audit covered desktop (1440×900) and mobile (390×844) on `/v9`. Include the shared [chart](../src/components/shared/MarketChart.tsx) and [turning-point cards](../src/components/shared/ScoreHistoryTurningPoints.tsx) in the layout checks.

- **V9-E81 · Chart chrome & single-row toolbar:** Keep the top toolbar to one row by moving the 2-line social fallback sentence into `About these settings` or an `unavailable` popover; collapse the 5 stacked pre-chart rows to 2–3 (remove redundant `0–100 composite · axis 10–80`, move smoothing-lag prose into the `i` tooltip, shorten legend labels and single-line active-date readout); tighten the post-chart interaction hint and turning-point cards so hero + chart + turning points fit cleanly above the desktop fold.
- **V9-E82 · Compact Historical Outcomes.** Show the active benchmark once in the [outcomes header](../src/components/shared/MarketOutcomes.tsx): VOO for US, FBM KLCI for MY. Keep the up rate, median return and comparable sample count alongside the all-score baseline and its sample size. Keep historical-frequency, observed/reconstructed counts and the not-forward-validated label visible. Move overlapping-period and transaction-cost detail into the footnote or disclosure.
- **V9-E83 · Deduplicate indicator, `What changed`, and unscored micro-copy:** Remove the duplicate missing-social sentence above the hero gauge (keeping `Limited evidence` + `Evidence coverage`), tuck `What changed`'s 28-word `"Since last visit"` explainer into `Complete accounting` when that mode is not active, shorten `"Within freshness limit · Next expected..."` on indicator cards to a compact freshness line with schedule details in a tooltip, and standardize external-context labels onto a uniform `"Unscored"` pill or shared section divider.

**Acceptance:** preserve all numeric scores, weights, coverage counts, observed/reconstructed sample disclosures, not-forward-validated wording, keyboard access, and both themes at desktop (`1440px`, `1280px`) and mobile (`390px`) widths; verify no overflow and increased SVG chart share of card height without hiding required provenance.

### PR-52 · Market Pulse divergence view & brief export

**V9-E84.** Compare the US Momentum composite with social excluded, using observed **As recorded** scores and CNN Fear & Greed readings on matching UTC dates. Show the model basis and signed gap (Signal minus CNN). The proposed display threshold for a notable divergence is an absolute gap of at least 20 points on the 0–100 scales. CNN remains unscored context. Skip unmatched dates, leave gaps visible and report when no comparable observations exist. Never interpolate or carry either value forward.

**V9-E85.** Build **Copy Market Brief (Markdown)** from the snapshot actually displayed by [Market Pulse](../src/components/shared/MarketView.tsx). Capture its date, market, mode, score, assessment availability, coverage and top drivers with their available timestamps. Missing historical fields stay unavailable. Include dated Cross-Market Internals only for the current live brief. Omit current-only internals from archived and saved briefs.

**Acceptance.** Rewind to date A while live data is on date B, then copy. Every exported assessment field must match A, including unavailable fields. Repeat with a saved snapshot and after returning to live B. Test a sparse date intersection, no overlap and gaps just below and at 20 points in both directions. A MY score never enters the US comparison.

### PR-53 · Weekly review recap & earnings-aware review cadence

**V9-E86, V9-E87.** Track successful saves, skips and early finish in [Watchlist](../src/components/v9/V9WatchlistView.tsx), which owns the session across listings. [Weekly Review](../src/components/v9/V9WeeklyReview.tsx) reports each action separately. On completion, show saved, skipped and remaining-due counts with links to skipped listings or Watchlist Insights. In the [review editor](../src/components/v6/ResearchEditorV6.tsx), offer an explicit preset for the UTC calendar day after the upcoming Calendar earnings date. Label an estimated earnings date and preview the resulting review date before Save.

**Acceptance.** Save one listing, skip another and finish before the last. A failed save leaves the listing pending. Skipped and unfinished listings retain their schedules. Check an estimated US date, missing or unsupported MY coverage, and canceling the populated draft. Only Save changes the recorded review date.

### PR-54 · Pinned comparison pairs & Learn live metric bridge

**V9-E88, V9-E89.** Pin both market-qualified listings in [Research Compare](../src/components/v9/V9ResearchCompare.tsx) and label the pair **Saved on this device**. Carry the selected [Research metric tile](../src/components/v9/V9ResearchKeyMetrics.tsx) to both Learn destinations: P/E and FCF Yield open [lessons](../src/components/learn/LearnDashboardV1.tsx), while Operating Margin opens a [glossary term](../src/components/learn/LearnWorkspaceV9.tsx). Show the clicked reading, its unit and relevant observation or reporting date alongside the explanation.

**Acceptance.** Reopen a pinned pair with the same symbol in different markets. Follow both Learn paths and return to the originating listing with the `Back to <TICKER>` link. Preserve unavailable and not-applicable states. Viewing metric context leaves saved research untouched.

### PR-55 · Guest-to-owner notes import & browser-local storage inspector

**V9-E90.** In [Settings](../src/components/shared/Settings.tsx), let an unlocked owner preview **saved guest notes** by `(market, symbol)`. Add-only creates missing listings with their saved notes and skips existing listings. For an existing listing, preview its owner note and require explicit confirmation to update **only that note** against the owner revision seen in the preview. If the revision changed, show the new conflict and require a fresh decision. Preserve all other owner fields, including thesis, monitoring rules, plan and review history. Keep the guest copy and unimported drafts after every outcome.

**V9-E91.** List device-local guest research, holdings snapshots, Picker presets/baskets, recent tickers and signal defaults. Show category counts and timestamps where recorded. Clearing requires per-category confirmation and the category’s own clear operation. Ranked Discover scan history lives in [PostgreSQL](../src/lib/research/discovery-store.ts) and is outside the device inspector.

**Acceptance (High).** Check add-only and retry, a confirmed note update, a concurrent owner edit after preview, partial failure and loss of owner access. Verify unchanged owner fields and intact guest data after each case. Exercise cancel and confirmed clear for one device category while preserving the others and server records. Check that analytics contains no holdings or authored text.

**Local verification.** Run [the PR-55 browser fixture](../scripts/v9-pr55-qa.mjs) with `SIGNAL_QA_URL=http://127.0.0.1:3291` against the production build. It checks the preview and import requests at 1280, 768 and 375 pixels, guest storage bytes through failures and retries, and each of the six device clears. The [PostgreSQL regression](../scripts/harness/research-backup-storage.mjs) runs the actual owner handlers against a disposable database and compares every stored column around a note update, including the other market’s listing. The browser fixture intercepts owner data and checks outbound requests during clears.

Both suites passed locally. A peer-tab clear invalidated an open note preview, an armed holdings import and the recent list in an open command palette. A delayed Picker quote left cleared baskets empty. All six confirmed clears issued zero outbound writes.

### PR-56a · Worktree-local TypeScript compiler

**V9-E93 · LIGHT.** This small harness change can ship first, independently of UI extraction. Resolve TypeScript from the current worktree’s installed dependencies in [Learn v0.2](../scripts/harness/check-learn-v0.2.ps1), [v0.3](../scripts/harness/check-learn-v0.3.ps1) and [v0.4](../scripts/harness/check-learn-v0.4.ps1).

**Acceptance.** Invoke the scripts from outside the worktree with dependencies installed, then with the local compiler missing. The first case runs the local compiler. A missing or partial install exits early with an install hint, even if a global compiler is available.

### PR-56b · V9 component extraction

**V9-E92 · Standard.** Extract each oversized component immediately before the feature PR that needs to touch it. Treat [Research View](../src/components/v9/V9ResearchView.tsx), [Research Overview Cards](../src/components/v9/V9ResearchOverviewCards.tsx) and [Workspace](../src/components/v9/V9Workspace.tsx) as separate steps. Keep each extraction behavior-preserving and bring its owner within the [450-line harness warning threshold](../scripts/harness/check-file-size.ps1).

**Acceptance.** Preserve component props, routes, test IDs, draft lifetime and navigation behavior. Run the affected suites after each extraction. The [market social-toggle regression](../scripts/harness/market-social-toggle-regression.mjs) reads `V9Workspace.tsx` and `V9MarketView.tsx` directly. When ownership moves, keep its route-backed toggle and request-setting assertions effective at the new owner.

### Implementation verification and release boundaries

- Each implementation PR must extend the owning deterministic fixtures for the specific failure or invariant above and run the affected checks in [TESTING.md](TESTING.md). Use the complete affected browser matrix for shared or responsive changes, including loading, partial, unavailable, retry, keyboard and focus states. Passing a synthetic fixture establishes that case, not live-provider coverage.
- Presentation bundles must preserve their stated numeric outputs. Changes to ranking meaning need versioned scan comparability; financial calculations need per-input dates/units; saved-plan changes need legacy and rollback verification. Record any expanded API or persistence scope before implementation.
- Keep the existing E4/E5 prospective-validation, Malaysia source-parity and corporate-action gates. Do not introduce providers, enrollment, background jobs or persisted user workflows through a wording/navigation PR. The scoped data and product gates above remain open until their evidence exists.

## Work after PR-56

| Roadmap item | Delivery to `main` | GitHub Actions |
| --- | --- | --- |
| PR-57 · New SEC filings since the last completed review | [`586092e`](https://github.com/hooiml/signal/commit/586092ed0a522e1ce68a24754c32738a2ae06956) | [Passed](https://github.com/hooiml/signal/actions/runs/47551662372) |
| PR-58 · Discover Calendar download | [`f6e04f2`](https://github.com/hooiml/signal/commit/f6e04f2edd59c1c51b7f929773b1171c3ce3acdd) | [Passed](https://github.com/hooiml/signal/actions/runs/47552085554) |

### PR-57 · New SEC filings since the last completed review

In V9 Research → Filings, compare the owner’s latest completed review with the recent SEC reports already displayed. Count distinct 10-K, 10-Q and 8-K filings dated after the review. Keep the accession-specific citation action on each filing.

EDGAR supplies filing dates. Show same-day filings separately because their order relative to the review is unknown. The reader returns up to ten reports across all supported forms. When that window cannot establish a complete count, show the known count as a lower bound or explain the gap. Reserve a confirmed zero for a successful comparison with sufficient coverage.

### PR-58 · Discover Calendar download

Download scheduled reviews and upcoming earnings as all-day iCalendar events for the selected 30- or 90-day window and listing scope. An overdue review retains its original due date. A Nasdaq earnings estimate carries tentative status and its source.

The download uses the Calendar data already loaded. Show the checked listing coverage and unavailable earnings alongside the download and carry that context into the file. Keep event identifiers stable across repeated downloads of the same dated events.
