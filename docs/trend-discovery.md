# Trend Discovery

Trend Discovery ranks price trends and available SEC business-quality evidence across 74 curated, liquid US-listed companies. The universe covers technology, communications, consumer, industrials, healthcare, energy, financials, materials, utilities and real estate.

## Eligibility

- USD price and daily chart observations within the preceding seven calendar days, at least 200 daily closes, usable 3M and 6M baselines, and sufficient data for the trading-risk checks
- Price of at least $5
- Average 20-day dollar volume of at least $20 million
- Trading risk score below 40
- Trending requires price above both the 50-day and 200-day averages and positive 3M and 6M momentum
- Recovery requires price above the 50-day average and positive 3M momentum, with price at or below the 200-day average or nonpositive 6M momentum

The Yahoo scan uses up to eight requests at once and allows one retry for a timeout, network failure or 5xx response within its 14-second phase. Symbols with missing price or trading inputs are excluded and listed under scan coverage. A complete price-provider outage produces a scan error so an empty ranking cannot replace the last usable scan. Partial results show both missing chart symbols and shortlisted symbols with incomplete SEC evidence.

In V9 Trending, open **Scan universe and coverage** and enter a ticker. The current scan explains missed thresholds, the 25-stock trend shortlist, unsupported financial profiles or the 20-place display cutoff. Older scans without `scanCoverage.unrankedReasons` retain their coverage status. Equal rounded scores keep trend order, then universe order. Early trends applies that order within each stage and shows overlap before filters and the gap to the stage’s 50-day distance limit in percentage points.

## Trend Score

The 0-100 trend score combines:

- Three-month momentum, capped at 30 points
- Six-month momentum, capped at 30 points
- Price above the 50-day average, 12 points
- Price above the 200-day average, 18 points
- Normal volume confirmation, up to 10 points
- A deduction equal to 35% of the risk score

## Risk Signals

Risk is a pattern warning, not a determination of manipulation:

- 20-day average share volume multiplied by the latest price below $20 million: 30 points
- Largest recent daily move above 18%: 25 points
- Peak volume in the latest 20 sessions above four times the 20-day average: 20 points
- Price more than 25% above its 50-day average: 15 points
- Annualized 60-day volatility above 70%: 20 points

Scores below 15 are `low`, scores from 15 through 39 are `moderate`, and scores of 40 or more are `high`.

The ring beside **Prices scanned** shows how many stocks in the scan universe had prices checked. The count stays visible on phones. A partial scan shows the number missing, and an unknown total shows no percentage. **Stocks ranked** counts the current list before filters, including collapsed contenders in Trending. Recovery is separate.

Financial coverage counts ranked stocks with all seven financial inputs and comparable cash and debt, before filters. A stock can have all five trading checks and still lack financial inputs. In **More filters**, **Trading checks & financial data** requires both sets for **Complete**. A completed check can still trigger a warning.

V9 **Trading risk checks** shows the warning count first. The second label shows how many checks are missing or, if none are missing, how many ran. Only completed checks count toward warnings. Hover, focus or tap the heading for all five thresholds. On Trending and Early trends, the underlined warning count shows which checks triggered, the observed values and any missing inputs. The stock profile in Trending explains its matching rule. Move away, press Escape or tap outside to dismiss the explanation. Selecting the ticker still opens Research. **No risk warnings** uses the low risk tier and can include partial checks. Preview and comparison list all five values, thresholds and gaps. Older scans without coverage metadata show estimated counts.

## Business Quality

Up to 25 Trending, 12 Early trends and 10 Recovery candidates enter a shared SEC EDGAR queue with three concurrent requests and a 12-second ranking budget. Candidates whose SEC data is unavailable retain their technical contribution and a missing-evidence disclosure. The 0-100 quality score allocates:

- Revenue growth: up to 25 points
- Gross margin: up to 15 points
- Operating margin: up to 20 points
- Positive free cash flow: 20 points
- Cash relative to debt: up to 10 points
- Stable or declining share count: up to 10 points

Candidates are labelled `quality compounder`, `cyclical acceleration`, `turnaround`, `momentum only`, or `fundamentally unsupported`. Missing SEC coverage is `unconfirmed`, never scored as poor quality. Fundamentally unsupported candidates are removed from the displayed top ten.

Up to the first ten eligible candidates form the high-conviction `Leaders` list. Up to the next ten are returned as expandable `Contenders`, retaining their overall ranks and an explicit ranking reason such as a moderate risk deduction, missing SEC confirmation, or a lower combined score than the current leaders. Valuation remains visible as a separate guardrail rather than being presented as a ranking input. Contenders use the same add-to-research workflow but do not replace or dilute the Top 10.

The V8 Research page (`/research-v8`) has a `Discover` disclosure (`src/components/shared/ResearchDiscover.tsx`) with five views; the first three share one scan request:

- `Trending`: the same Leaders, read-only, with the ten Contenders behind `Show contenders` and the methodology behind `How this list is built`. Each row shows the institutional holder-filing balance (increases led, decreases led or mixed, with reported institutional ownership when available) as a delayed quarterly disclosure, never as current buying.
- `Early trends`: the scan's `emergingCandidates` (at most eight; `Emerging` before `Confirmed`, see Early Trends below) with stage, distance from the 50-day average, score, 3M/6M momentum and risk. Names also in the Top 20 are marked `also in Trending`.
- `Stock Picker`: the existing `src/lib/research/picker.ts` rules (horizon, risk profile, minimum score, pick count, sector cap, skip saved) applied to ranked Trending candidates. New Discover baskets use the same USD close for the picks and VOO at each endpoint from `/api/research/chart/[symbol]`. The closing session is the latest VOO trading date before the New York calendar date of the basket start or measurement deadline. If both dates share the same close, resolution waits for the first subsequent completed session. Missing or revised prices leave the outcome pending. The browser-local store (`signal-picker-runs-v1`) uses locked updates across Picker versions and keeps previous baskets and their recorded observations.
- `Calendar`: saved securities, macro releases and estimated earnings for the displayed Trending, Early trends and Recovery lists across the selected 30 or 90 days. A listing also on the watchlist appears once. Filtering out a saved listing retains its Discovery event in views that include Discovery earnings. Only saved events qualify for the personal calendar download.
- `Alerts`: `/api/research/alerts` for up to 50 saved securities of the current workspace. Market-condition alerts apply to every workspace; numeric review triggers exist only on owner records and are listed for owners, with editing left to the Research workspace.

V9 Stock Picker shows matched rules, trading risk and limitations beside each paper pick. **Why other stocks were left out** counts exclusions by the first failed rule. Open **Rule audit** for the ordered checks on any included or excluded stock. Checks after a rejection show **Not evaluated**. A rule that allows selection with an unverified input shows **Missing input**, including a Conservative pick with unavailable valuation. The measurement horizon sets the paper-basket outcome period.

The disclosure is open when no security is selected or when the URL has `discover=trending|early|picker|calendar|alerts`, fetches the scan only once opened, and choosing a stock opens its V8 reading and removes `discover` from the URL. While a security is being read, the closed `Change security` and `Discover` toggles share one row. The V8 Market page links to each view. Filters, saved views, strategies, and add-to-research remain in the Discovery workspace.

The Discovery workspace filters the current scan instantly by sector, risk, trend stage, and valuation guardrail. Filters use AND semantics, retain each ticker's original scan rank, apply to both Leaders and Contenders, and can be reset without fetching the upstream providers again.

Up to five named filter views and the most recent ranked visit are stored in the browser. A return visit compares the current Leaders and Contenders with that snapshot and surfaces new entrants, moves of at least three ranks, and changed risk, valuation, or earnings-catalyst state. This comparison is personal workspace state and does not trigger another provider scan.

Revenue jumps above 100% are flagged as potentially non-comparable periods. SEC concept-name changes are resolved by selecting the newest annual filing across the supported revenue tags.

The combined discovery score is 65% trend and 35% business quality. Preview and comparison show each weighted contribution and the sum before rounding. Unavailable quality leaves only the trend contribution, while a measured quality score of zero contributes zero points. Both retain the scan's quality coverage.

Institutional ownership is separate supporting evidence and never changes the discovery score. For each displayed US candidate, Nasdaq institutional-holdings data supplies up to five disclosed position increases, the latest represented buyer-report date, aggregate increased-versus-decreased shares, and institutional ownership percentage when available. The UI labels the disclosed share balance as increases-led, mixed, or decreases-led: one side must exceed the other by more than 25% to lead; otherwise the label is mixed. It exposes the raw aggregate totals and dated holder details inside the candidate evidence row. These quarterly disclosures may be delayed, can include passive-manager activity, and must not be described as current buying or proof that an institution caused the price move. Individual ownership failures degrade to `Ownership unavailable` without removing the candidate.

## V10 sector heatmap

Open **Sector heatmap** below the group tabs in Trending or Early trends. Select a sector to narrow the stock tiles, then select a stock for Preview. The map uses the completed US scan and the active group's filtered rows. Sector selection affects only the map. The list, comparison picks and original ranks stay in place. Recovery has no ranks.

Switch between the scan's **3M** and **6M** price changes. The scan compares the latest quote with closes 63 and 126 observations back from the end of each stock's chart. The chart can lag the quote. Each quote must match the scan's New York session date and be no later than the scan. The response does not include individual baseline dates. The map cannot establish identical calendar start dates or a common closing time.

Each sector shows the arithmetic mean of measured changes and the measured count over the group members in that sector. These are filtered candidates, not whole-sector returns. Colour intensity stops increasing at ±30%. A missing session disables the map. Missing or mismatched quote dates, unavailable changes and older zero placeholders stay out of the mean. A measured zero counts. Opening the map and Preview needs no additional scan or saved data.

## History And Relative Strength

Each hourly snapshot stores the ordered Trending list (Leaders and Contenders), Early trends and Recovery lists, the symbols with usable Yahoo charts and the symbols with enough ranking evidence to confirm list absence. Each ranked entry records its symbol, rank, score and observed price. History signals use the same list and ranking version at the nearest eligible 1-day, 1-week and 1-month snapshots.

In V9, `1W rank` and `1D score` show the available nonzero changes. A stock earns `New to this list` when the immediately preceding comparable scan had enough ranking evidence for that symbol and omitted it from that list. The first scan, a failed read, or an uncovered symbol leaves the badge blank. Version 4 starts a new comparison history for the 74-symbol universe and eligibility rules.

Sector-relative strength compares each candidate's three-month momentum with the average for other scanned companies in its mapped industry group. Positive values indicate outperformance versus those peers, not a forecast.

The tracked-performance strip compares prior top-ten cohort prices with current scan prices after approximately 1 day, 1 week, and 1 month. It reports average return and positive-return coverage. This is observational validation of the discovery model, not a transaction-cost-adjusted backtest.

The Research Picker reuses this same live scan and Top-10 performance strip. It can apply one of the browser-local saved Discovery policies, then filter current candidates by a transparent risk profile, minimum score, existing-watchlist exclusion, maximum-per-sector constraint, and pick count. A saved policy reuses the disclosed eligibility and ranking adjustments from Discovery rather than creating another model.

The selected horizon is a measurement deadline. It selects the observational cohort shown beside the current picks and determines when a paper basket becomes due; it does not change the Discovery score or turn cohort history into a candidate-level probability. Paper baskets preserve the selected policy and entry observations in the browser. Every saved symbol refreshes independently through `/api/research/quote/[symbol]`, even after leaving the bounded Discovery list. On or after the deadline, the first available quote is frozen as the outcome observation. VOO is captured on the same basis when both its entry and due observations are available, so basket return and relative return remain visibly separate. These observations exclude fees, dividends, execution, and taxes and are not brokerage returns.

## Saved filters and explanations in V9 Discover

Stock Picker and Calendar show the price scan time and refresh action at every width. **Scan details** opens the cache information and the separate 90-day Discovery earnings check. A partial scan, stale data, pending checks and errors stay visible. **Save preset** opens the name field in Picker. Saved presets stay available when it is closed. Selection counts refer to ranked Trending stocks. **Why [ticker] was picked** lists the rule outcomes and missing trading checks. Warnings, unverified rules and gaps that affect risk points stay in the row.

Calendar shows the event count for the selected view. The **Download** button counts the saved earnings and scheduled reviews in the file. Changing the event type affects only the view. Changing the date range or saved listing scope also affects the file. **Export details** explains the scope and limits.

On phones, Early trends shows trading warnings before returns. Preview keeps the stage margin and stock-specific thresholds visible above **Ranking rules**. Alerts leads with active counts and keeps monitoring limits, partial coverage and warnings visible when they apply. **Check details** includes the check time and counts for every severity. **Search stocks** opens search from an empty Alerts or Watchlist view.

On phones up to 600 CSS pixels wide, **Details** expands the scan summary, earnings, methodology, score definitions and separate daily and scan histories. The scan time, ranked and scanned counts, financial coverage and important scan warnings remain visible when collapsed. **Coverage notes** groups repeated limitations among the stocks shown. A missing earnings date alone does not indicate a failed check.

On phones, open **Filters** to set **No risk warnings**, **Hide saved stocks** and the additional rules. **Apply filters** applies the selection and **Cancel** discards pending edits. Sector selection takes effect immediately. Remove individual active filters using the × beside their label. **Compare candidates** appears beside the number of stocks shown.

**Stocks scanned** counts stocks with price and trading data in the scan universe. The adjacent totals show the unfiltered ranked lists. Trending includes leaders and contenders, with Recovery counted separately. Early groups stocks by distance above the 50-day average and trend strength. A stock can appear on both lists. Its Trending rank includes collapsed contenders and stays fixed when filtered.

Financial and holder coverage use the current tab’s ranked stocks before filters. An hour-old scan is marked as potentially stale. Earnings coverage uses distinct stocks across all lists, including Recovery, and carries its own check time. Discover and Calendar label estimates as unconfirmed.

The coverage note applies only to the ranked rows on screen. It groups identical gaps and names the affected tickers when coverage differs. Filtering and expanding contenders recalculate the note. Individual exceptions and trading warnings stay on the rows. **Preview** retains each stock’s scan time, missing SEC inputs, score contributions and valuation reason. If the scan gives no reason, the cause remains unknown. Missing split history does not establish whether a split occurred.

Use Left and Right to move between Discover tabs, Home and End to reach the first and last tabs, and Enter or Space to open the focused tab. Tab continues into the active view.

**More filters** adds minimum Discovery and business quality scores, trend stage, evidence coverage, valuation category, earnings proximity and inclusive three- and six-month price change ranges. Full coverage requires all five trading checks, all seven financial inputs and comparable cash and debt. Missing coverage metadata remains unknown. A missing quality score, an unavailable ratio category, an absent earnings date or an unmeasured price move cannot satisfy its rule. Earnings dates are tentative and measured from the UTC scan day through day 20. Older zero returns without availability metadata remain unknown.

**Preview** starts with price, trend and the stock’s qualification or contender reason. It groups warnings and missing data above the full checks. **What could change this?** explains the thresholds to recheck. Save and research actions stay visible while the evidence scrolls. **Compare** keeps **Why it stands out** and **What to investigate** for each stock. Both use the loaded scan without additional requests.

Each ranked list keeps two distinct completed visits on this device under its own `signal-discover-visits-v1-` key. A visit records the scan time, ranking version, universe, checked symbols and each screen’s match status for ranked stocks. Trending includes collapsed contenders. The same scan on reload retains the earlier comparison. A new universe or ranking version starts a baseline. Hide saved stocks applies the current watchlist to both visits without storing it in the comparison. Only stocks ranked and checked on both visits with known filter inputs can newly match or stop matching. Stocks ranked once and missing observations appear separately. Older rank records lack the extra rule inputs, so **Scan changes** cannot compare advanced filters.

In Trending or Early trends, select **Saved filters** to name the applied filters. **Update** replaces a set with the applied filters and restarts its comparison. Both tabs can apply any of the 12 sets stored on this device under `signal-discover-filters-v1`. Names are unique ignoring case and limited to 40 characters. Applying a set changes only the current tab’s URL filters. **Reset** clears those filters and keeps saved sets. **Delete** removes one set. A missing sector disables Apply until that sector returns. Invalid storage requires an explicit reset of this list. When storage is blocked, manual filters still work. Picker rules and saved research use separate storage.

Hover, focus or tap an underlined heading to read its definition. Open **Preview** for the stock’s qualification, profile rule, score calculation and available SEC inputs. Seven reported inputs can support six quality checks. Cash and debt score together only when comparable. The row shows mismatched periods or currencies when supplied. The weekly rank and score changes use the same comparison period. They cannot establish which factor caused a move. Profiles describe current evidence. The underlying categories, rank order and score calculations are unchanged.

## Scan changes in V9 Discover

**Daily changes and warning history** compares the latest US quote session with the preceding date in the daily chart. An hourly refresh replaces the observation for that session in the comparison. Quotes must match the chart in New York time and be at most four calendar days old at scan time. A missing session, mismatched chart or legacy snapshot leaves a gap.

The existing hourly snapshot now records the five trading checks once per ranked listing. New and resolved warnings require opposite readings on the two dates. Persistent warnings count consecutive recorded sessions, stopping at a gap or a clear check. Resolved counts end on the previous date. Warning history follows the stock across ranked lists and requires complete trading checks on both dates. Incomplete SEC data limits daily rank comparisons only. Daily ranks stay specific to each list.

Open **Scan changes** in Trending or Early trends to compare the current scan with the previous recorded scan for the same US universe and ranking rules. Both timestamps are in UTC. Trending compares leaders and contenders together, including when contenders are collapsed. Early trends uses its own ranks.

Sector, No risk warnings and Hide saved stocks apply to both scans, using each scan's recorded sector and risk and the same current set of saved stocks. Ranks keep their original positions. A filter change cannot turn a stock that is still ranked into an exit. An entry requires evidence that the previous scan covered the stock. An exit requires a known previous rank and confirmed absence in the current scan. Partial coverage withholds exits. First scans and older history without comparable metadata show an unavailable comparison.

## Comparing candidates in V9

In Trending or Early trends, choose **Compare candidates** when at least two stocks match the visible scan. The two selectors use the active filters and include Trending contenders only when expanded. Compare shows the original list ranks, scores, trend and quality evidence, and available earnings dates from the loaded scan. **Save** adds only the selected listing to the watchlist. **Return to scan** restores the scan position and keeps the filters. With **Hide saved stocks** on, a newly saved stock drops out of the list on return.

The Discovery score row shows each candidate’s weighted trend and quality points. The scan rounds their sum once. A trend score of 80 contributes 52 points. When quality is unavailable, those 52 points are the whole score. A measured quality score of zero appears as **Quality 0 pts**.

In V10.2, **New since last visit** compares completed visits to the same list.
The scan must be newer and use the same universe and ranking version. Both
scans must have checked the stock. The browser keeps only public scan times,
ranking versions, universes, checked symbols and ranked symbols in local storage.
Blocked storage leaves ranking and preview available without the visit badge.
Preview separates current ranking evidence from the prior scan, names peers
whose order reversed, and shows the next estimated earnings date beside risk.

**Compare shortlist** opens a compact comparison of two explicit picks with
the full evidence available on demand. Returning from a listing restores the
filtered scan, selected row and in-tab picks. At the same viewport width the
selected row returns to its previous screen position. A missing row is reported
without clearing the original filters.

Preview and comparison show up to five earlier UTC scan times from the 35-day Discovery history window for the same market, universe, ranking version and list. Sector and risk use the values recorded for each scan. Hide saved stocks uses the watchlist when the detail was opened. A rank keeps its published position. **Checked but unranked** requires a usable list and evidence that the scan checked the listing under the active filters. **Outside active filters** identifies a known mismatch. **Unknown coverage** means the archive cannot establish the result. A scan with no comparable history shows no earlier dates.

## Early Trends

V9 shows **Early uptrend** (`emerging`) before **Uptrend** (`confirmed`), then orders each stage by score. Both require a positive six-month trend, price above both moving averages and a trading risk score below 40. Early uptrend requires at least 5% three-month momentum and a price up to 6% above the 50-day average. Uptrend requires at least 8% three-month momentum and a price more than 6% through 12% above that average. Moves above 35% in three months or more than 12% above the 50-day average are extended and excluded.

Stage priority applies when selecting candidates for SEC enrichment and again when ranking the final list. The list can have fewer than eight entries. Recovery is ordered by discovery score and returns up to eight candidates separately from the Trending ranks used by Picker and cohort performance.

## Valuation And Catalysts

Valuation guardrails use SEC annual fundamentals and the current Yahoo price to derive P/E, price-to-sales, and free-cash-flow yield. The scan takes the first matching rule in this order:

| Stored guardrail | Qualifying observation |
| --- | --- |
| `attractive` | Positive P/E ≤ 18× or FCF yield ≥ 5% |
| `fair` | Positive P/E ≤ 30× or FCF yield ≥ 3% |
| `expensive` | Positive P/E ≤ 50× or P/S ≤ 15× |
| `extreme` | At least one observation and no matching rule |
| `unavailable` | All three inputs missing |

The candidate screens show which threshold matched, where available metrics conflict and which inputs are missing. A P/S of 2× alone matches the P/S rule with partial coverage. A P/E of 17× alongside P/S of 20× and negative FCF yield matches the first rule with mixed evidence. These fixed thresholds have no sector or growth adjustment.

The valuation details explain when missing filings, shares or split evidence prevent a ratio.

### Filing-level share counts

Discovery and Research share the six-hour SEC fundamentals cache. When Company Facts lacks a positive outstanding count or its reporting date is more than 150 days old, three reviewed US listings can use the most recent Inline XBRL 10-Q or 10-K. This window allows for the annual filing delay. The report period must also be within 150 days. The fallback changes only current shares and their provenance. Annual trends, financial selection and Yahoo split evidence remain separate.

- [Mastercard](https://www.sec.gov/Archives/edgar/data/1141391/000114139123000020/exb429-12312022.htm) and [UPS](https://www.sec.gov/Archives/edgar/data/1090727/000109072725000041/ups2024ars.pdf#page=208) have equal per-share dividend rights across A and B despite different voting rights. Require exactly one positive DEI count per class on the same date. Preserve both amounts and use their sum at the listed price.
- [Visa Note 15](https://www.sec.gov/Archives/edgar/data/1403161/000140316126000134/v-20260930.htm) reports Class A equivalents including preferred stock. Use only the undimensioned, rounded as-converted total in millions. Verify the common and preferred rows for that period and allow for rounding. Label the resulting estimate separately and exclude it from saved ordinary-share P/E comparisons.

The server checks ticker and CIK, filing identity, unit, contexts, dimensions and numeric format using the existing SAX XML parser. The recovery path spaces SEC requests at least 510 ms apart per process, shares pending reads and requires `SEC_USER_AGENT`. It adds at most one submissions read (512,000 bytes) and one primary document (5,000,000 bytes) under one five-second deadline. Unsupported, amended, ambiguous or unavailable evidence leaves current shares unavailable. The quote must still be dated on or after filing and have complete split coverage. Run `node scripts/harness/sec-class-shares-regression.mjs` for offline checks.

## Earnings coverage

Trending, Early trends, Recovery, Picker and Calendar share the next estimated earnings date through day 90 inclusive. The completed scan adds `nextEarnings` to each row. The legacy `catalyst` field, scoring preference and earnings filter still stop at day 20 from the UTC scan day. Preview opens the linked date in the 90-day Calendar. Research tickets use 30 days, Calendar displays 30 or 90 days and Alerts checks 90 days.

V9 reuses complete estimates across tabs and filters the Calendar window locally. For an older response without `nextEarnings`, a new UTC day or incomplete coverage, V9 checks the public Calendar once with the distinct ranked symbols and an empty array. Refresh and retry use this same earnings-only request independently of the hourly scan, saved listings and macro releases. A partial result retains valid estimates for uncovered symbols. A failed read keeps available estimates and offers a retry. The status lists earlier estimates with their own check times. A single-stock link can reuse a complete matching estimate from the same UTC day for up to one hour. Otherwise it requests that listing separately. A complete empty result clears prior estimates. Public dates stay out of personal downloads unless the saved listing has its own event or the user opens a single-stock ticket.

The shared reader checks Nasdaq in chronological batches of seven dates. A wholly failed batch or a stalled date stops further batches. For missing dates it reads [Fizland's US calendar](https://fizland.com/digests/upcoming-us-earnings-and-macro-calendar) by Monday start date, with at most 14 weeks, seven concurrent reads and one eight-second deadline across providers. Only public dates go upstream. The reader checks the returned dates, freshness, failure flags, sessions and exact symbols. Only complete days from Nasdaq and complete weeks from Fizland enter the six-hour caches. A failed week can still contribute valid days. Remaining gaps give partial coverage, or unavailable when no requested day succeeded.

Each listing keeps its earliest supplied Nasdaq date. Fizland can supply a missing listing on an uncovered day. Estimates can differ between providers and are always unconfirmed. On 19 December 2026, [Fizland's week of 25 January](https://fizland.com/api/report-calendar?start=2027-01-25) listed MSFT for 26 January 2027 with unknown timing, while [Nasdaq](https://api.nasdaq.com/api/calendar/earnings?date=2027-01-27) listed 27 January. Neither date belongs in that day's 30-day ticket.

Fizland documents its keyless weekly GET in the [OpenAPI schema](https://fizland.com/openapi.json). Follow its [usage guidance](https://fizland.com/docs/ai#rules) and [terms](https://fizland.com/terms) for attributed research access. Calendar links the source and the personal download includes the provider and tentative status. Signal does not offer bulk feed exports.

## Runtime

Discovery reuses a successfully read SEC ticker directory for the rest of the scan.
The first workers can read it independently so a slow request cannot hold up the
other listings. Missing or invalid entries get a separate lookup. Each company still
uses its own CIK and Company Facts, with the same six-hour fundamentals cache as
Research. A release that changes the cache callback can require one refill per symbol.

The Company Facts reader admits up to ten SEC requests per rolling second in each
process. Class recovery also keeps its 510 ms spacing. The [SEC request limit](https://www.sec.gov/about/developer-resources)
applies across machines. This local queue does not coordinate separate processes
or other services using the same operator identity.

V9 Discover requests `application/x-ndjson` from the discovery route. On a fresh lookup the first `ranked` frame contains all three ordered lists after price, SEC quality and history calculations. The screen can display prices, scores and ranks immediately. Holder filings and earnings remain pending until the `complete` frame arrives. Both frames use the same `generatedAt` and ranking version. Missing provider evidence is reported after settlement. If the stream ends early, the first scan offers a retry. A check with a completed scan already on screen keeps that scan visible.

When a newer rank arrives during a check, Trending and Early trends show its unfiltered rankings separately. The active filters and any open comparison stay attached to the completed list. Picker can show its first shortlist early. It enables paper baskets and cohort history after completion and keeps the previous completed picks visible on refresh. Calendar can load saved events and macro dates while waiting for Discovery listings.

Only the completed result enters the one-hour cache, the document's last-completed state and the existing hourly history write. A cache hit can return a single `complete` frame. Overlapping callers on one running server share the scan, including callers using the original JSON response. A disconnected reader stops receiving updates. Other readers can finish. The process-local behavior and timing were verified on loopback. [Prototype verification](discover-scan-latency.md)

The history read starts alongside price checks. It has an eight-second request deadline and can hold up ready rankings for at most 2.5 seconds. The database returns up to 841 hourly snapshots across 35 days, including both partial hours. A failed read leaves comparisons unavailable but still allows the completed scan to save. A failed or unconfirmed save leaves previous comparisons and their snapshot count visible. Cached responses keep the warnings from that scan. A cache hit never retries a save.

The completed scan has three seconds to save. One SQL statement removes snapshots older than 90 days and stores the latest scan per UTC hour. A missing table triggers setup. Otherwise, a transient connection or database failure can retry once within the same deadline. An equal or older timestamp cannot overwrite the saved scan. The database requests bypass the fetch cache.

`/api/research/discovery` deduplicates up to 36 displayed candidates across the three lists for earnings and Nasdaq ownership reads. At most eight ownership reads run concurrently. The scan reports gaps in prices, fundamentals, earnings, ownership and history independently.
