# Signal V9 Enhancement & Refinement Reference (`/v9`)

## Purpose

This document is the canonical, value-ranked reference for enhancements, workflow closures, and refinements targeting Signal's default **V9 Flagship Workspace (`/v9`)** across all workspace surfaces:

1. **Market Pulse** (`?view=market`)
2. **Portfolio** (`?view=portfolio`)
3. **Discover** (`?view=discover`)
4. **Stock Research & Watchlist** (`?view=research` / `?view=research&tab=watchlist`)
5. **Learn & Glossary** (`?view=learn`)
6. **Workspace Shell, Navigation & Platform** (`V9Workspace.tsx`, `⌘K`, `Settings`, PWA, Performance)

- **Original planning baseline** `d6cd648` (PR #95, 2026-11-27). For the 2026-12-02 update, see [delivery and active work](#delivery-and-active-work) for roadmap PR-17 through PR-29 and [the prior deliveries](#delivered-roadmap-pr-11-through-pr-16) for PR-11 through PR-16.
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
| **Portfolio** (`?view=portfolio`) | `V9PortfolioDiscoverViews.tsx`, `V9FactorExposureView.tsx`, `ResearchHoldingsV8.tsx` | Holdings and Factor exposure use eligible saved-stock quotes. What-if & Scenarios illustrates changes to accepted holdings. Manage portfolio contains imports, reconciliation, covered attribution, and the income, FX and policy views. Owners also have the position-plan cockpit. |
| **Discover** (`?view=discover`) | `V9PortfolioDiscoverViews.tsx`, `ResearchDiscoverV8.tsx`, `ResearchTrendingV8.tsx`, `ResearchEarlyTrendsV8.tsx`, `ResearchPickerV8.tsx`, `ResearchCalendarV8.tsx`, `ResearchAlertsV8.tsx` | Five embedded tabs: `Trending` (top 10 US Leaders + expandable 10 Contenders), `Early trends` (Emerging & Confirmed stages), `Stock Picker` (configurable rules + browser-local paper baskets measured against VOO), `Calendar` (30D/90D 6-week UTC grid for earnings, reviews & macro releases with `calendarTarget` deep links), and `Alerts` (on-demand `/api/research/alerts` scan + structured trigger coverage). |
| **Stock Research & Watchlist** (`?view=research`) | `V9ResearchView.tsx`, `V9ResearchDetails.tsx`, `ResearchValuationReasoningV9.tsx`, `V9WatchlistView.tsx`, `ResearchPeersV8.tsx`, `ResearchFilingsV8.tsx`, `V9GuestResearchRecovery.tsx` | Interactive SVG `PriceChart` (`1M`/`3M`/`1Y`/`5Y`) with hover scrub, click/drag/keyboard `Measure` span, saved review diamond pins, and up to 2 rebased **Peer Overlays** (PR #94); `Then vs now` due-review banner; 5-item `Research readiness` summary; 4 key metric tiles; 5-year `Annual Financials` (Revenue vs. FCF bars); `Target Entry Guardrail` slider; guest note conflict recovery; inline owner tabs (`Review`, `Cited evidence`, `Monitoring rules`); `Valuation reasoning` scenario range plot; `Peers` table; `Filings` SEC discovery; and full `Watchlist` with `Due this week` queue. |
| **Learn & Glossary** (`?view=learn`) | `LearnDashboardV1.tsx`, `LearnShellV8.tsx`, `LearnMarketMetricLesson.tsx`, `MetricGlossary.tsx` | Embedded `LearnDashboardV1` supporting tracks v0.1 (Valuation), v0.2 (Business), v0.3 (Investment), v0.4 (Trading), and Market positioning lessons (`put-call`, `naaim`) via `?concept=` deep links. |
| **Workspace Shell & Controls** | `V9Workspace.tsx`, `v9-navigation.ts`, `V8CommandPalette.tsx`, `V8Settings.tsx` | Collapsible desktop sidebar, mobile bottom nav, sidebar quick watchlist (first 6 saved stocks), `⌘K` Quick Jump (7 static routes + ticker jump), Light/Dark toggle, unified Settings modal, Today return banner (`returnTo=today`). |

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

1. **One surface / file cluster per PR:** Related items touching the same components, hooks, and Playwright QA matrix are combined into one PR (`PR-1` through `PR-10`), so lint, production build, visual baselines, and browser suites run once per cohesive bundle instead of 22 separate times.
2. **Isolate risk boundaries:** Scoring/provenance changes (`PR-5`) stay separate from Research UI (`PR-2`), Portfolio hydration (`PR-1`), and Discover (`PR-4`).
3. **Clean optional split points:** Larger bundles (`PR-6`, `PR-7`) note explicit `a`/`b` split boundaries if a diff grows too large during implementation.

---

## Section A: Ranked PR Implementation Plan (`PR-1` → `PR-10`, Highest Value First)

| PR | Value Tier | Combined Items | Bundle Title & Shared Scope | Shared Files | Effort | QA Lane |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **PR-1** | **P0 · Highest** | `V9-E1` + `V9-E8` (part 1) | **Live Portfolio, Factor Matrix & Watchlist Quote Hydration + Holdings Dedup** — Share bounded `POST /api/research/quotes` hydration across `Holdings`, `Factor exposure`, guest `Manage portfolio`, and `Watchlist` (unlocking 52W-high and daily-%-move sorts), and remove the duplicate currency-totals card on `Holdings`. | `V9Workspace.tsx`, `V9PortfolioDiscoverViews.tsx`, `ResearchHoldingsV8.tsx`, `V9FactorExposureView.tsx`, `V9WatchlistView.tsx` | Medium | Standard |
| **PR-2** | **P0 · Highest** | `V9-E2` + `V9-E3` + `V9-E4` + `V9-E20` | **V9 Stock Research Overview Decision Upgrade** — Mount the upcoming Earnings Ticket (`R3`), wire owner `Position Plan` markers onto `Target Entry Guardrail` (`R5`), add `Margins %` and `Cushion & Shares` mode pills to `Annual Financials`, and wrap Overview metric tiles & `V9MarketInternals` labels in `MetricGlossary` (`G3`). | `V9ResearchView.tsx`, `V9MarketInternals.tsx` | Medium | Standard |
| **PR-3** | **P0 · Highest** | `V9-E5` + `V9-E6` | **V9 `⌘K` Universal Local Search & Topbar Attention Loop** — Add missing V9 routes, recent tickers, and local thesis/filings/triggers indexing to `⌘K`, add the `v9.0.1` Topbar Attention Popover (due reviews + on-demand alerts), add sidebar due-review dots, and add a Watchlist `Triggered rules` filter. | `V9Workspace.tsx`, `V8CommandPalette.tsx`, `V9WatchlistView.tsx` | Medium | Standard |
| **PR-4** | **P1 · High** | `V9-E10` + `V9-E11` + `V9-E12` | **V9 Discover Complete Upgrade** — Add sector/risk/hide-saved filters, `Saved` badges, rank deltas & Quick-Peek drawer to `Trending`/`Early trends`; batch Picker basket quotes via `POST /api/research/quotes` with saved local policies; fix Discover header subtitle, add Calendar event filters/trading-day rhythm/dividend overlay, and fix per-ticker trigger links in `ResearchAlertsV8`. | `V9PortfolioDiscoverViews.tsx`, `ResearchTrendingV8.tsx`, `ResearchEarlyTrendsV8.tsx`, `ResearchPickerV8.tsx`, `ResearchCalendarV8.tsx`, `ResearchAlertsV8.tsx` | Medium–Large | Standard |
| **PR-5** | **P1 · High (Trust)** | `V9-E15` + `V9-E18` (part 1: `E4`) | **Market Pulse Freshness Clock, Observation Dating & Forward-Validation Policy** — Add cadence-aware freshness clocks (`M5`) + verified 24h observation dating for fresh news/social aggregates, and author the `E4` Forward-Validation Lab discovery spec freezing `v2.2.0` (note: `E4` can also ship standalone as a tiny LIGHT doc PR). | `indicator-registry.ts`, `market-brief.ts`, `V9MarketView.tsx`, `docs/` | Small–Medium | Standard / High (if shared coverage dates change) |
| **PR-6** | **P1 · High** | `V9-E8` (part 2) + `V9-E9` | **V9 Portfolio Sandbox, Income, FX & Policy Guardrails** — Add the `What-if & Scenarios` tab (`PR-6a`) and expose `Dividend & Cash-Flow Plan`, `FX Currency Decomposition`, and `Policy Concentration Guardrails` (`PR-6b`) inside V9 Portfolio (`E6` Corporate Actions remains demand-gated). | `V9PortfolioDiscoverViews.tsx`, `src/lib/portfolio/*` | Medium–Large (splittable into `PR-6a`/`PR-6b`) | Standard |
| **PR-7** | **P2 · Medium–High** | `V9-E13` + `V9-E14` + `V9-E21` | **V9 Research Deep-Dive & Continuity (`Filings`, `Peers`, `Compare`, `Outcomes`, `Export`, `Backup`)** — Direct `"Cite this filing"` handoff, sector-synced Peer chart overlays & Side-by-Side Compare `W2` (`PR-7a`); plus Decision Outcomes Lab, Evidence Quality Map, Thesis Changes scanner, Decision Packet Export, AES-GCM Backup in `V8Settings`, and guest owner-preview hint (`PR-7b`). | `V9ResearchView.tsx`, `ResearchFilingsV8.tsx`, `ResearchPeersV8.tsx`, `V9WatchlistView.tsx`, `V8Settings.tsx` | Medium–Large (splittable into `PR-7a`/`PR-7b`) | Standard |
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
  - In [`ResearchFilingsV8.tsx`](../src/components/v8/ResearchFilingsV8.tsx#L53-L56), each official SEC filing row links out to SEC EDGAR, but has no `"Cite this filing →"` button pre-filling accession number, form, filing date, and URL in the `Cited evidence` tab.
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

- **Current V9 gap:** Historical calibration includes backfilled/gap-repaired rows and marks out-of-sample status unavailable ([`docs/signal-scoring.md`](signal-scoring.md#L121)).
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

Status checked on 2026-12-02 against `main` at `89289b7`. Roadmap PR numbers are planning labels. GitHub links identify the merged changes. “In development” covers local implementation and verification. The forward-validation lab retains its separate [source feasibility and registration gate](FORWARD_VALIDATION_V220.md#feasibility-and-registration-gate).

| Roadmap PR | Enhancement | Status |
| --- | --- | --- |
| PR-17 | E35 · Save valuation plans by market and ticker | Merged in [#121](https://github.com/hooiml/signal/pull/121) |
| PR-18 | E30, E39 · Compare Discover candidates before saving and inspect their rank history | Merged in [#122](https://github.com/hooiml/signal/pull/122) |
| PR-19 | E38, E37 · Group holdings by stock and show earnings coverage gaps | Merged in [#123](https://github.com/hooiml/signal/pull/123) |
| PR-20 | E32 · Weekly watchlist review session | Merged in [#124](https://github.com/hooiml/signal/pull/124) |
| PR-21 | E36, E40 · Clarify missing peer margins and compare profit with free cash flow | Merged in [#125](https://github.com/hooiml/signal/pull/125) |
| PR-22 | E31 · Pre-earnings question and follow-up | Discovery. Feedback supports seeing the price move after results. Demand for saving questions, reminders and written assessments remains unconfirmed. Defer persistence until that need is established. |
| PR-23 | E33 · Portfolio stress test by declared factor | In development on the merged PR-19 holdings work |
| PR-24 | E41 · Compare drivers behind matching historical market scores | Merged in [#126](https://github.com/hooiml/signal/pull/126) |
| PR-25 | E42 · Chart drawdown and recovery | In development |
| PR-26 | E34 · Review a decision without hindsight | In development |
| PR-27 | Market Pulse coverage accuracy | In development |
| PR-28 | SEC cash-flow period matching | In development on the merged PR-21 annual financials work |
| PR-29 | Discover score explanation | In development on the merged PR-18 comparison |

### Information refinements

| Roadmap PR | First release and acceptance |
| --- | --- |
| PR-27 | Report confirmed input counts when coverage weights are unknown. Use the verified coverage calculation for the weighted total and the fresh/stale breakdown. Missing metadata must never imply 100% coverage, and an unknown observation date must never imply freshness. Verify zero, partial and full coverage. |
| PR-28 | Match currency and fiscal start and end dates before subtracting SEC capital expenditure from operating cash flow. Test two USD observations with the same end and different starts. Explain a verified mismatch, expose the inputs behind valid free cash flow when available, and preserve missing, zero and negative values. |
| PR-29 | Show how trend and quality contributed to each Discover score, preserving the existing rounding and ranking. A trend score of 80 with unavailable quality contributes 52 points. Distinguish this from a measured quality score of zero. |

**Proposed follow-up · Valuation EPS provenance.** Let an owner record the reporting period and source of the earnings-per-share input and see the quote date separately. Older plans should identify unrecorded provenance. This idea has no assigned implementation PR.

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
