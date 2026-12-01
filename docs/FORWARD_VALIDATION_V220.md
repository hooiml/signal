# Prospective evaluation policy for Signal v2.2.0

**Status on 2026-12-01 — proposed for owner approval.** Policy ID `E4-v220-1` fixes the first cohort described below. Registration and collection require explicit approval of this document at a named commit, proof of source and benchmark feasibility, and a separate E5 implementation. The dashboard's current historical calibration includes reconstructed readings.

## Which model qualifies

The proposed cohort is US, standard mode, social enabled, with Reddit and StockTwits both contributing. The benchmark is VOO in USD. Contrarian, social-disabled and MY readings are excluded. A future MY cohort would need its own FBM KLCI closing-index series, exchange calendar, source contract and approval. The current historical US and MY lookups are documented in the [calibration service](../src/lib/market-calibration-service.ts).

| Input | Base weight | Evidence required at score commitment |
| --- | ---: | --- |
| VIX | 40% | Positive, finite primary VIX level, provider observation within 24 hours and the receipt for that value. Exclude proxy or fallback reads. |
| Cboe total put/call | 20% | Exact total ratio and publisher report date, at most two UTC calendar dates old. |
| AAII bullish sentiment | 25% | Bullish percentage and weekly survey date, at most 14 UTC calendar dates old. |
| US social | 15% | At least one scoring contribution from each specified provider, with the exact input selection, weights and item publication instants inside the 24 hours through evaluation. Freeze the provider flags and extraction rules at registration. |

Use the deployed v2.2.0 normalizers, rounding and tier cutoffs at 20, 40, 65 and 85. For VIX above 25, stress increases linearly to one at 40. VIX weight rises to 60%. Before distributing the remaining weight, multiply AAII's base weight by `1 − 0.35 × stress`; distribute the remainder in proportion to the resulting AAII, put/call and social weights. NAAIM and BofA SSI have zero configured weight. Keep their contextual readings outside eligibility. Pin the scorer, input adapters, thresholds, provider settings and policy digest alongside the exact deployed Git SHA. [Weight and normalization functions](../src/lib/market-score-v220.ts) · [Scorer](../src/lib/sentiment-calculator-v2.ts)

## Capture and corrections

- Register before the first scheduled window. Attempt one observation each Monday–Friday at 22:30 UTC. Allow retries through 23:00 UTC and accept at most one observation for that cohort and UTC date. Record missed windows, rejected attempts, reasons and any suspension. A restarted cohort segment declares its first future window in advance.
- For each accepted score, retain the source identity, input value and unit, publication or report date with precision, receipt time, evaluation and commitment instants, normalized score, effective weight, tier and configuration. Keep original receipts, or authorized verifiable references binding the exact values, within the provider's retention terms. Date-only inputs require pre-commit evidence of availability. Their observation time stays unknown.
- Reject a slot if any required input is missing, future, stale, unproven or available only through a neutral fallback. A current page retrieval cannot date a previous report. Use newly committed observations only. Keep calibration rows, reconstructions, backfills and pre-activation trials outside the cohort.
- Accepted scores and source receipts are immutable. Append identified source or outcome corrections with their reason, superseded version and receipt time. Report invalidated observations in coverage. On scorer, configuration, provider-selection, eligibility or benchmark-method drift, stop enrollment and register a separately approved cohort. Resolve existing observations under their original contract.

## Outcomes and reporting

1. Select the first NYSE Arca core session closing strictly after commitment. Starting from its `America/New_York` session date, add 7 and 30 calendar days separately. For each target use the first scheduled session on or after that date. Apply the exchange's holidays, early closes and DST. A missing bar leaves the selected session unresolved. [Exchange calendar](https://www.nyse.com/trade/hours-calendars)
2. Once the selected exit has closed, use comparable, positive VOO regular-session closes on a common split-adjusted, dividend-unadjusted basis. Record the two session dates, close boundaries, series, currency, adjustment basis, data vintage and receipt times. Calculate `100 × (exit / entry − 1)`. Distinguish an immature horizon, missing price or unresolved corporate action from a measured zero.
3. Per cohort, zone and horizon, show the date span, expected attempts, accepted and rejected/missed slots at cohort level, immature observations, resolved outcomes and reasons for unresolved outcomes. Report capture coverage as accepted / scheduled and resolution coverage as resolved / mature. An empty denominator has unknown coverage. Withhold zone summaries until 20 resolved outcomes in that group. Then report median price return and positive-return frequency alongside a same-cohort, same-horizon baseline computed from individual outcomes. Label the results preliminary and disclose overlapping periods, full-input selection, excluded costs and distributions.

## Feasibility and registration gate

The live scorer can emit raw VIX observations, Cboe report dates and social source counts. Stored AAII rows can lack original retrieval time. An aggregate publication date alone cannot reconstruct all its scored inputs. Before registration, an excluded multi-window trial must demonstrate timely, permitted receipts for every required input, the exact deployed provider configuration and reproducible scores, including one missing-input rejection. Source code establishes the capture paths. Deployment access and retention permissions still need evidence. [Signal assembly](../src/lib/signal.ts)

The historical Yahoo chart reader supplies date/close pairs. A VOO prospective trial must also document the session boundary and price basis. Massive's regular-session daily close and split-adjusted aggregates are a candidate source. Verify account entitlement, retention, raw/adjusted reconciliation and same-vintage entry/exit prices across a non-trading day or corporate action before registering. Record an unresolved outcome when comparability fails. [Daily ticker summary](https://massive.com/docs/rest/stocks/aggregates/daily-ticker-summary) · [Adjustment basis](https://massive.com/knowledge-base/article/is-massives-stock-data-adjusted-for-splits-or-dividends)

## Historical approval

The 2026-11-01 approval and date-report amendment applied to the earlier six-input US standard scorer at `d0f49d4`, including NAAIM and BofA and a step change above VIX 30. Its approval receipt and source contract remain with the original discovery work. The historical design's normalized SHA-256 is `8314e9e46d5239ee871bb8ce62f8a719431ae065967bb70f4efff6f36f00338e`; the date-report amendment's is `648b025e3d72aee85132124c60bcc7d00acbaffbb6fb8fa2ad14c2366892f0dc`. This policy has its own approval gate for the four-input scorer and continuous volatility ramp.
