# Signal Scoring Reference

This dashboard is a decision-support tool. It summarizes indicator agreement and market regime context; it does not measure forecast accuracy or produce financial advice.

## Current Score Meaning

### Discover stock rankings (version 3)

Discover ranks US stocks by 65% trend and 35% SEC business quality, rounding once
after adding the contributions. Quality uses up to 25 points for revenue growth,
15 for gross margin, 20 for operating margin, 20 for free cash flow, 10 for cash
relative to debt and 10 for share count change. Cash and debt must share a reporting
date, currency and compatible filing basis to earn balance-sheet points. Missing rules earn no points and their weight
stays unallocated. If no rule can be evaluated, quality is unavailable. With a
trend score of 80, both unavailable quality and measured zero give a total of 52.

The lists show the number of available inputs out of seven. Quick Peek and
comparison identify each input, its reporting periods and currency when supplied,
and the reason for any gap. Individually observed balances remain visible if the
cash-to-debt comparison is unavailable. Turnaround requires positive revenue growth, positive free
cash flow and an observed zero or negative operating margin. A stock with
negative growth or free cash flow is excluded as fundamentally unsupported only
when its quality score would still be below 25 with full points for every
missing rule. That upper bound is used only to decide exclusion.

Version 3 combines SEC balance and share provenance with explicit coverage and
preserves the scoring thresholds for complete, aligned records. History
comparisons, rank badges and leader cohort returns resume when a compatible
version 3 baseline exists. Earlier snapshots remain stored.

### Market composite

The composite score is a 0-100 sentiment and momentum index.

- `0-19`: extreme bearish pressure
- `20-39`: bearish pressure
- `40-64`: neutral or mixed
- `65-84`: bullish pressure
- `85-100`: extreme bullish pressure

Mode changes the interpretation:

- `standard`: high score supports momentum/trend-following.
- `contrarian`: high score means crowding/greed risk; low score means fear/opportunity risk.

The visible score-zone bar must stay mode-aware:

- `standard`: `0-39 Negative`, `40-64 Mixed`, `65-84 Positive`, `85-100 Strong positive`.
- `contrarian`: `0-39 Low risk`, `40-64 Elevated`, `65-84 Cautionary`, `85-100 Extreme risk`.

These are current model breakpoints only. They are not validated return thresholds and should not be treated as empirical forward-return claims until backtesting exists.

## Current Base Weights (Model v2.2.0)

US (baseline when `VIX <= 25`):

- VIX: 40%
- Put/call ratio: 20%
- AAII: 25%
- Social sentiment: 15% (omitted and redistributed proportionally when `enableSocial=false`)
- NAAIM manager exposure: 0% (retired from active scoring due to fragile source scraping; retained only as optional positioning context)
- BofA SSI: 0% (retired from active scoring until a live feed exists)

Malaysia:

- KLCI 52w Trend (`^KLSE` 52-week range position + daily momentum): 35%
- USD/MYR volatility proxy: 30%
- Bursa Stock Breadth (share of tracked MY blue-chip and active stocks advancing): 20%
- News sentiment (24h eligible news/Reddit blend): 15% (omitted and redistributed proportionally when `enableSocial=false`)
- AAII: 0% (US retail survey removed from MY scoring)

Missing provider data on enabled inputs contributes a 50-point neutral fallback so outages do not amplify surviving indicators. Explicit user opt-out (`enableSocial=false`) removes `social`/`news` from the configured denominator and redistributes its weight proportionally across active inputs instead of treating opt-out as missing evidence.

The V9 Current indicator evidence tile shows available provider status for missing US social sentiment and labels the neutral baseline when the score and weights can be reconciled. The fallback contributes to the composite while the social observation remains unavailable.

Beside the US social checkbox, Market Pulse shows the two scores the service calculated from the same inputs and interpretation mode. The selected value must match the current composite. When both settings round to the same score, the explanation says so. A completed response with no usable social reading explains the neutral fallback for an enabled source. Incomplete pairs and pending or failed requests have no numeric comparison.

## Smooth Volatility Stress Ramp (US)

For US signals, when VIX rises above `25`, VIX weight ramps smoothly from its baseline (`40%` with social enabled, or `47.1%` with social disabled) up to `60%` at `VIX >= 40`:

- `stress = clamp((VIX - 25) / 15, 0, 1)`
- `vixWeight = baseVixWeight + (0.60 - baseVixWeight) * stress`
- Daily options positioning (`put_call`) stays active throughout volatility stress; slower weekly surveys (`aaii`) taper gently by `1 - 0.35 * stress` rather than dropping to `0%`.

This avoids a discontinuous score cliff at `VIX = 30` and prevents US readings from collapsing into a single-indicator VIX thermometer when social is turned off.

## AAII Interpretation

AAII is stored as bullish percentage, not bearish percentage. It is normalized as:

- 20% bullish = fear/low score
- 50% bullish = greed/high score

This is deliberately mode-aware:

- In `standard` mode, high AAII bullishness can confirm momentum, but extreme bullishness is also a crowding risk.
- In `contrarian` mode, high AAII bullishness is cautionary; low bullishness is a potential opportunity because fear can precede rebounds.

AAII is weekly. The survey date should be visible whenever AAII contributes to the signal.

## Put/Call Interpretation

The US put/call ratio is a daily tactical options-positioning input sourced from Cboe daily market statistics.

- Low put/call means call-heavy optimism or complacency and maps to a higher greed/momentum score.
- High put/call means fear or hedging and maps to a lower score.

This input can disagree with broader sentiment because options positioning may reflect hedging demand rather than pure directional conviction.

## NAAIM Interpretation

NAAIM manager exposure is a weekly positioning input. It measures reported equity exposure among active managers.

- Low exposure maps to fear/risk-off positioning.
- High exposure maps to greed/crowding or strong momentum participation.

It is retired from active US composite scoring due to fragile source scraping and retained only as optional weekly positioning context (not an intraday trigger).

## Buffett Indicator Backdrop

The Buffett Indicator is exposed as a non-scored valuation backdrop. It compares domestic nonfinancial corporate equity market value against GDP using FRED pages.

It is intentionally not part of the daily composite score because valuation moves slowly and should not override tactical evidence by itself.

## Main-page Macro Context

The Main page may show additional context that is deliberately excluded from the composite score:

- US 10Y–3M Treasury spread: daily medium-term curve context with an inversion state. It is not a standalone recession predictor.
- Chicago Fed NFCI: weekly financial-conditions context. Positive values are tighter than average; negative values are looser than average.
- Equal-weight versus cap-weight S&P 500 returns: a one-year breadth/concentration comparison, shown as relative return context rather than a score input.
- Malaysia native rates: BNM MGS 3Y/10Y curve, OPR, MYOR, and short-term bill readings. US curve and NFCI proxies are not applied to the MY view.

These cards must remain visibly labeled as context-only and include their report or refresh date and source links.

The US Research Index Test is also non-scored context. It compares a research ticker's one-year return with VOO using adjusted closes when available; it informs the manual `betterThanCashOrIndex` review question but does not alter signal scores or automatic research decisions.

## Intraday changes

Market Pulse → Today starts with the first observed score recorded for a market, interpretation mode and source setting on a UTC day. Later entries capture changes in the score or the inputs behind it, including changes that leave the rounded score unchanged. Capture time is when Signal recorded the calculation. Each provider input can have a different observation time.

The timeline compares consecutive captures within the same configuration. A VIX threshold explanation requires readings on opposite sides of 25 and evidence of the corresponding weight change. Missing observations, historical daily backfills and gaps between captures cannot establish the intraday path. The existing daily chart still shows one snapshot per date and configuration.

## V9 Market Pulse context

The current gauge describes the service's market regime separately from the selected
score tier. The regime uses volatility, index moves and the raw composite. Malaysia
uses US VIX for the regime when available, even when its scored volatility input is
the scaled USD/MYR proxy. The gauge names the fresh scored measure and flags the
US VIX fallback. When the proxy is scored, the separate US VIX observation date
is unavailable, so the regime timing is labelled unverified. Agreement counts included inputs matching the overall positive,
neutral or negative category equally. It requires at least two inputs and matching
service counts. It measures neither accuracy nor the size of each contribution.

An input contributes its weight times its distance from 50. The explanation shows
the largest positive and negative impacts when they offset. Category differences can
also occur when points move the same way. Momentum interprets high scores as strength
and Contrarian interprets them as crowding risk. Neither mode changes the arithmetic.
Saved and rewound views keep their own evidence and omit current interpretation.

The percentile is the rounded percentage of comparable daily scores at or below the
current score in the **preceding 30 UTC calendar days**, excluding the snapshot day.
At least 15 distinct days are required so at least half of the window is represented.
This is a display threshold, not statistical significance. Near-term change uses the
score seven days earlier, falling back to six then five days to allow for gaps.
These are recorded score changes, independent of the chart range and smoothing.
The snapshot must match an observed entry. Only unique observed dates in the same
market, mode and source setting with a matching model version qualify. News-enabled
Malaysia also requires matching news eligibility versions. Unknown versions,
reconstructions and recalculated values cannot supply comparisons. Historical input
coverage may differ, and the sample counts dates, not individual provider updates.

V10.2 applies the same comparison rules to the prior 365 UTC days. It shows
the sample size and requires at least 183 distinct comparable observations to
display a percentile. The existing history read returns up to 366 daily points
including the current reading. The US Momentum profile with social off retains
its full recorded and recalculated series.

In V10 Market Pulse, open **Largest move** or **Score change** for the waterfall.
It starts at the previous reported score and adds every recorded change in
weighted contributions, the change in neutral fallback and the rounding residual.
The intermediate totals illustrate the arithmetic in order of absolute input
impact. They are not observations over time. The current contribution relative
to 50 stays separate.

Both dates must match observed scores under compatible model and evidence rules.
Missing, reconstructed, ambiguous or inconsistent evidence shows **Incomplete**
with a reason. Two scores alone cannot identify a driver. Changes in coverage,
weights or observation timing retain the assessment's caveats.

Expected release windows describe the normal provider schedule. They do not
replace observation dates or change scores, confidence or fallback weights.

Opening policy dates adds ticks for the 2026 meeting end dates published by the
[Federal Reserve](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm)
and [Bank Negara Malaysia](https://www.bnm.gov.my/en/our-roles/monetary-stability/monetary-policy-committee/mpc-meeting-calendar/).
These are calendar annotations only, including dates between observations. They
do not explain price or score moves. The maintained list covers 2026 only and
appears on spans of up to 366 days. Other economic releases lack a maintained
historical list here. No event is inferred from a headline or a score movement.

## Comparing archived dates with the same score

In Market Pulse, select a date on the recorded score chart to rewind, then choose
another archived date with the same rounded score. Both dates use the selected
market, mode and social or news setting. The comparison checks the recorded model
version and, when MY news is included, its eligibility version.

For each indicator, the change in score points is its later recorded score times
its later weight, minus its earlier score times its earlier weight. The panel
shows up to three changes, largest absolute change first. Recorded weight can
change under the same model, for example when US volatility rises.

Coverage uses the weight of indicators recorded on each date. A date with a
missing input can still have a composite score through the neutral fallback.
The panel explains coverage changes and withholds the ranking when the component
records are missing, incomplete, incompatible or fail to reconcile.

## Historical calibration

The V9 Market condition score chart for US Standard (Momentum) with social off offers two views. **As recorded** shows the saved score for each date and identifies earlier backfills. **Recalculated with v2.2.0** applies one scoring method to the VIX, put/call and AAII readings retained for that date. NAAIM has zero weight. Missing inputs receive the model's neutral contribution and the reading is labelled partial. Dates with no usable inputs have no recalculated score.

The comparison is calculated when reading history. It preserves the saved scores, model versions and replay evidence. It does not add recalculated observations to calibration or forward-return statistics.

In V9, **Longer-term change** uses the first available daily score in the selected window and the snapshot day's score from the same chart series. The disclosure names the baseline date and the recorded or recalculated basis, including when the chart displays a rolling average. A missing endpoint or a window reaching only the previous reading leaves the longer-term change unavailable. Recorded endpoints must have matching scoring models and, for Malaysia with news enabled, matching news eligibility policies.

**Momentum vs. Contrarian** applies both interpretations to the normalized component observations in the selected score response. Signal first checks that the current model, market and source setting reproduce the supplied score, tier, component weights and coverage. Each lens shows its own indicator reading and signed contribution relative to 50. Incomplete or inconsistent comparison evidence leaves the alternative reading and driver table unavailable.

Persisted daily score snapshots are compared with subsequent VOO returns for US mode and FBM KLCI closes for Malaysia mode at approximately 7 and 30 calendar days. Results remain separated by market, Momentum or Contrarian mode, social-source setting, and the documented score zones. Directional alignment follows the tier saved for that mode; mixed snapshots have no directional hit-rate claim. Stored daily snapshots enter forward-return validation cohorts only when `scoring_model_version` matches the active model (`2.2.0`, alongside `my_news_eligibility_version: 1` for news-enabled MY snapshots); earlier-model observed snapshots remain untouched on the historical timeline as timeline-only records rather than being overwritten or mixed into v2.2.0 zone statistics.

For US dates before complete snapshot logging began, the calibration reconstructs current-model scores from stored VIX and social-sentiment readings. These partial reconstructions preserve the current model's neutral contribution for unavailable put/call and weekly institutional inputs. They are identified separately from observed snapshots, never replace an observed score on an overlapping date, and must retain their coverage note in the UI. Malaysia calibration currently uses observed snapshots only because the legacy rows do not contain the native historical inputs needed for a defensible reconstruction.

The visible US score history may also contain dates labelled Backfilled. Backfilling uses the latest source reading available on or before the target date, carries market-close readings across non-trading days, and never overwrites an observed snapshot. Retained historical social readings are used when present; otherwise social-enabled history uses raw sentiment `0` (normalized score `50`). Social-disabled history omits that driver and redistributes its configured weight proportionally across active inputs (matching model v2.2.0). Coverage notes must identify historical, carried, or unavailable sources. Backfilled remains distinct from observed in machine-readable provenance and calibration.

Calibration uses the newest 1,000 snapshots within the benchmark's ten-year window and an explicitly revalidated one-hour cache. This keeps the interactive signal response bounded while allowing completed forward-return observations to advance.

Under each V9 weekly and monthly outcome bar, the text compares the displayed whole-percent up rates for similar scores and all scores for that benchmark and horizon. The period disclosure gives the middle 50% of similar-score returns when the individual records reconcile with the cohort. The endpoints use linear interpolation at the 25th and 75th percentiles of the sorted returns.

The long-range US timeline may additionally include one limited reconstruction per week from 2020 onward. These rows use the historical VIX close with social and every unavailable positioning input held at the documented neutral contribution. They carry `long_range_reconstruction_version: 1`, `cadence: weekly`, and `validation_eligible: false` in snapshot metadata. They extend only the synchronized score-versus-VOO timeline; forward outcomes, score-zone statistics, mismatch cases, evidence levels, and the unconditional baseline must exclude them. The benchmark and snapshot lookup use a ten-year provider window so the `3Y`, `5Y`, and `All` timeline ranges can display the stored context.

The UI withholds outcome statistics until a zone has at least five eligible observations. A directional sample is not labelled established until it has at least 20 eligible outcomes including at least five observed scores; reconstruction-only evidence remains preliminary regardless of its row count. A concise current-zone summary shows one-week and one-month median return, positive-period frequency, sample size, observed-versus-reconstructed provenance, the all-period baseline, and the existing evidence level. The detailed Historical calibration area provides synchronized score and rebased-benchmark timelines, raw score-to-forward-return plots, one combined score-zone table, mechanically selected aligned and mismatched 30-day cases, and methodology. Raw plots distinguish observed from reconstructed scores and draw current-zone and all-score median references. The all-score baseline is calculated from the underlying forward returns, never by averaging zone medians, and its difference remains descriptive rather than a claimed predictive edge. Mismatch cases are ranked from all eligible observations by absolute subsequent move rather than curated manually; neutral cases require an absolute 30-day move of at least 5%. Observed provenance is explicitly not treated as out-of-sample validation, and the UI must keep out-of-sample status unavailable until a fixed-model holdout or rolling evaluation exists. These are overlapping historical observations without transaction costs, not a backtest or forecast, and the limitation must remain visible wherever the calibration is rendered.

## Signal Alignment Meaning

Signal alignment means indicator agreement only. It is not a probability that the read will be correct.

- High signal alignment: most active indicators agree.
- Moderate signal alignment: some agreement with meaningful disagreement or neutral components.
- Low signal alignment: few sources, low agreement, or unreliable coverage.

The dashboard may still use `confidence` as an internal data-field name for backward compatibility, but visible UI should describe this as signal alignment.

## Freshness Rules

Market Pulse uses the [indicator registry](../src/lib/indicator-registry.ts) to assess evidence against the snapshot date. US VIX and put/call readings become stale after four UTC calendar days to accommodate long weekends. A Friday observation stays within the limit through Tuesday and becomes stale on Wednesday. This fixed window applies on weekdays too. It affects the assessment and evidence labels without changing the score or its weights. Malaysia's volatility input retains its one-day limit and AAII retains its 14-day limit.

The service also retains its general 14-day component warning. The expected publisher schedule describes when another reading usually becomes available. Holiday schedules, delayed feeds and manually entered values can leave the next release time unknown. A retrieval by itself cannot reset an observation's age.

For US social and MY news, the observation instant is the newest publication among the items used for that score, provided every contributing sample has a verifiable timestamp within the 24 hours ending at evaluation. US social uses Reddit and sentiment-tagged StockTwits posts. US RSS headlines have a separate sentiment reading. MY news uses up to the first ten eligible headlines and the eligible Bursa-focused Reddit posts. The response records evaluation and retrieval separately. A fresh contextual headline, a later refresh or an older snapshot without this evidence leaves the aggregate observation unknown. Publication evidence can change freshness coverage while the same inputs retain their scoring weights.

### US headline sentiment

The US signal reads all entries returned by the three configured RSS feeds. After the personal-advice filter, it deduplicates by normalized link or title. Every remaining headline with a verified publication time between the evaluation instant minus 24 hours and the evaluation instant, inclusive, contributes once. The feed providers determine how many items they return. The six-article news preview and two-story Market Pulse display have independent limits.

Each title contributes +1, 0 or −1 according to the balance of positive and negative keywords. Ties and titles without matches contribute zero. Snippets are excluded. The weighted mean uses a four-hour half-life and is multiplied by the smaller of 1 and the eligible count divided by 5. Signal maps the result to 0–100 with 50 neutral. This is a simple estimate of headline language and can miss context, negation or overlapping reports.

The US response includes `metadata.news_evidence.headline_sentiment_score`, `within_24h_count` and `evaluated_at`. An empty window returns a null score. Older responses may omit it. This reading is independent of the social toggle, composite, history and validation.

## Article Feed Role

The article/feed section is reading context (`Context · not scored`). Fresh RSS headlines are returned for both US and Malaysia regardless of whether `enableSocial` includes social/news sentiment in the composite score; Reddit chatter remains gated behind `enableSocial=true`. Article cards themselves are never separately weighted as individual score components.

### Malaysia news eligibility, version 1

Malaysia news queries request Google News items from the past day. Returned entries are validated, deduplicated, ordered by publication date, and capped only after ordering. Only news with a valid publication timestamp from the previous 24 hours is eligible for MY sentiment; undated, malformed, older, and future-dated items do not contribute. Bursa-focused Reddit uses the same 24-hour window based on `created_utc`. Those freshness checks apply to the score inputs as well as the displayed eligibility counts.

The MY social sentiment component retains its 80% news / 20% Reddit blend. If one source has no eligible items, that source contributes no sentiment; the blend weights are not redistributed. The component is enabled only when at least one fresh source has eligible items. A Reddit post with a missing creation time stays undated and cannot qualify for the MY blend. US social can still score its content, but that input leaves the aggregate observation unknown. The retrieved RSS feed remains available as reading context.

New MY snapshots record `my_news_eligibility_version: 1` in metadata alongside the existing scoring model version. Previously stored snapshots are not rewritten; their scores and metadata remain as recorded and can be distinguished from snapshots using this eligibility rule.
`source_availability.news` reports `no-results` when neither source returned items and `no-fresh-evidence` when items arrived but none met the window; `news_evidence.evaluated_at` records the timestamp used for the shared cutoff.
MY news-enabled forward-return validation includes only snapshots carrying eligibility version 1. Earlier news-enabled snapshots remain on the historical score timeline as timeline-only records; their saved rows are unchanged. MY snapshots created with news/social disabled remain eligible because they did not use news inputs. US validation eligibility is unaffected.

### October 2026 provenance correction

The Malaysian volatility indicator now exposes the actual model input: USD/MYR daily-return
standard deviation multiplied by 4000 and clamped to 10–80, labelled **scaled model points**.
Previously the displayed value came from US VIX while the component score used the FX input.
If the FX proxy is unavailable, the existing US VIX fallback is explicitly labelled. A
US VIX failure does not prevent a Malaysian reading when a valid FX proxy is available.
The optional US VIX request is cancelled after three seconds in the Malaysian path.
If neither input is usable, the request fails without writing a signal snapshot; no
synthetic volatility value is substituted. The normalizer, weights and arithmetic for
available inputs are unchanged.
The VIX/proxy uses its provider observation time when supplied and retains retrieval time
separately. Missing observation time remains unavailable. Previously stored raw values
are not rewritten.
V8 raw volatility mini-charts exclude archived components with a different display name,
so old mislabeled values and fallback/proxy series are not joined to the corrected input.
Full archived records remain unchanged.

Cboe put/call and NAAIM exposure retain separate source report dates and retrieval
timestamps. Cboe uses the date control associated with the displayed daily statistics;
NAAIM uses the dated exposure row. An undated headline, malformed/future date or missing
date remains retrieval-only, so fetching the same reading again cannot establish a
new observation. Previously archived full timestamps for these two sources cannot
support an observation claim: replay and change comparisons retain their recorded
values and clocks but treat that ambiguous basis as unknown. Valid calendar report
dates remain observed. This changes provenance and freshness disclosure only, not
normalizers, weights, missing-input scoring or stored historical records.

Research free-cash-flow yield now converts the ratio to percent before rounding to two
decimal places. E.g. 0.40%, 3.46%, −0.40% no longer become 0%, 3%, 0%. This changes displayed
valuation precision, not the Market scoring model or raw cash-flow assessment inputs.
