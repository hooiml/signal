# Pre-Trade What-If Sandbox Contract

Signal provides a version-1, browser-session portfolio simulation over the accepted local holdings snapshot. It is an illustration and review aid, not a recommendation, optimizer, forecast, order ticket, brokerage connection, or execution system.

Owners and guests can open **What-if & Scenarios** at `/v9?view=portfolio&tab=what-if`. Both use the accepted holdings snapshot in their browser. The classic Portfolio workspace also has a sandbox.

## Inputs And Bounds

A scenario contains at most 20 explicit legs. Every leg requires:

- an exact account from the accepted holdings snapshot;
- a symbol using the holdings contract's normalized `A-Z`, `0-9`, `.`, and `-` rules;
- explicit `US` or `MY` market and `USD` or `MYR` currency;
- explicit `buy` or `sell`;
- finite positive quantity and assumed price.

Only one leg may target an account + market + symbol identity. Repeated buy, repeated sell, or conflicting buy/sell legs for the same identity are rejected as ambiguous. A sell requires an exact holding in the selected account and cannot exceed its quantity. Short positions are not supported.

The whole basket is atomic for illustration: if any leg is invalid, no leg is applied to the simulated result. Errors remain attached to their authored legs.

## Deterministic Calculation

The accepted holdings snapshot is parsed and copied before calculation. The simulator never mutates holdings, research records, watchlist items, position plans, policy settings, or remote state.

- Buy quantity is added. For an existing position, simulated average cost is `(existing quantity × existing average cost + buy quantity × assumed price) ÷ simulated quantity`.
- Partial sells retain the imported average cost. Full sells remove the simulated position.
- Cash effect is `quantity × assumed price`, negative for buys and positive for sells, inside the exact selected account and currency.
- Negative cash remains visible as a deficit warning. The simulator does not invent funding or block the scenario.
- No FX conversion is performed. No fee, tax, slippage, price, market, sector, currency, or account is inferred.
- Before values require an exact saved research listing and a quote in the holding's currency. A touched after-position uses its explicit assumed price. Other missing values remain unavailable. V9 uses the shared saved-listing quote batch, so importing a holding never makes its symbol eligible for a quote request.

V9 also shows fixed 10% and 20% price drops against the accepted snapshot. Each currency has its own priced subtotal and priced and missing holding counts. The illustrated loss equals the priced subtotal multiplied by the price drop. Cash, FX conversion, missing quotes, and hypothetical legs are excluded. If no holding in a currency has an eligible price, its priced value and stress results are unavailable.

In **Factor stress test**, select a declared factor, choose **Factor falls** or **Factor rises**, and enter a hypothetical price decline from 0% to 100%. A falling factor applies the decline uniformly to priced positions tagged **Benefits when factor rises**. A rising factor applies it to priced positions tagged **Harmed when factor rises**. The declaration’s materiality and evidence date provide context. Mixed declarations are unmodeled. Neither Mixed nor opposite declarations contribute a hedge offset.

Each currency uses its own priced holdings as the denominator, excluding cash and unpriced positions. For example, USD 3,000 included out of USD 10,000 priced gives 30% exposure. A 10% decline illustrates a USD 300 loss, or 3% of priced holdings. A currency with priced positions and no affected holdings shows zero included value and loss. A zero denominator leaves the shares unavailable. Without any eligible quotes the amounts for included value and loss are also unavailable.

Open **Holdings breakdown** to see affected listings, opposite declarations, unmodeled Mixed declarations, and holdings without a declaration for the selected factor. Unpriced listings appear under missing prices and contribute no amount to the denominator. Each listing combines its accepted account positions within that currency. The controls affect only the current session.

In **Holdings**, the quote date and age come from the latest dated quote used to price an accepted position. The account and stock views show the observation date or the reason a position is unpriced. A priced position whose provider omitted the date still contributes to its currency’s priced total.

## Coverage, Risk, And Policy

Research reconciliation uses exact normalized market + symbol only. Unmatched positions remain visible but have no inferred sector, research policy evidence, or invalidation evidence.

Each account + currency summary shows cash, known invested value, missing-value count, position weights where coverage is complete, largest position, exact-sector concentration, matched/unmatched coverage, defined downside, portfolio-at-risk, and policy breaches.

Defined downside includes only exact research matches with a finite valuation price and a valid saved invalidation below that price. Missing or invalid downside evidence is excluded and counted. Portfolio-at-risk is unavailable when the account/currency value denominator is incomplete.

The existing investment-policy evaluator is reused with simulated actual weights only where those weights are available. Sector limits are evaluated only for exact known sectors. Evidence coverage, review age, and Ready/DCA valuation rules continue to use the immutable saved research record. Every breach remains advisory.

The summary compares single-name and sector weights against the same policy before and after. It shows the weight and limit for concentrations that cross, clear, or remain above a limit. If a holding or sector has an unavailable weight on one side, the comparison labels that gap. With complete values, a full sale leaves zero weight for the removed listing and any sector with no remaining holdings.

For each declared factor, the summary shows priced values and shares by direction before and after, including Mixed as a separate category. Shares exclude cash and use the priced holdings within each account and currency. The summary counts excluded unpriced positions alongside the denominators.

## Privacy And Lifecycle

Scenario drafts are React session state only. They are not written to local storage, automatically resumed after reload, added to research backup or sync, sent to any API, or included in workflow analytics.

Reset clears only the draft. Optional CSV and Markdown exports contain the authored scenario plus deterministic before/after summaries, neutralize spreadsheet formula prefixes, and state that no orders were sent.

## Fresh-cash deployment

In V9 What-if & Scenarios, open **Fresh-cash deployment planner**. Choose an imported account, select USD or MYR, and enter a hypothetical deposit. Allocate positive amounts across two or three distinct held or saved watchlist listings. Each amount and the deposit use whole cents. The assumed price determines the buy quantity using the simulator’s eight-decimal holding precision. An allocation that cannot be represented to the cent is unavailable.

The preview starts from the accepted holdings, adds the deposit once to the selected account and currency, then deducts each purchase. For example, a 1,000 deposit with purchases of 600 and 300 leaves 100 of new cash. With 5,000 already in that account’s currency bucket, simulated cash becomes 5,100. Allocations above the deposit are rejected even when existing cash could cover the difference.

The planner uses the imported holding currency when available. A saved-only listing uses its reported quote currency or the saved plan currency when the quote omits it. Missing or incompatible denominations prevent a purchase. A missing quote is disclosed and an explicit assumed price is required. Saved target entries are compared in the same currency using the saved entry as denominator. The planner gives the account’s concentration and declared-factor previews with the same coverage rules as the sandbox. Clearing or leaving the view discards the draft; the planner has no storage, export or order action.

Run `node scripts/v9-portfolio-planning-qa.mjs --fresh-cash-only` with `SIGNAL_QA_URL` pointed at a local production server for the focused, fixture-backed V9 browser matrix.
