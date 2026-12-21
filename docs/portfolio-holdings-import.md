# Read-Only Portfolio Import

Signal accepts a browser-local holdings snapshot for portfolio context. This is not a brokerage ledger, transaction history, tax-lot system, or order-entry surface.

## Canonical CSV

Download the template from Research → Portfolio. The canonical columns are:

```text
account_label,row_type,symbol,market,quantity,average_cost,currency,cash_balance
```

- `row_type` is `holding` or `cash`. A missing `row_type` is treated as `holding` only when the canonical holding fields are present.
- Holding rows require `account_label`, `symbol`, `market`, `quantity`, `average_cost`, and `currency`.
- Cash rows require `account_label`, `row_type=cash`, `currency`, and `cash_balance`; holding-only cells stay blank.
- `market` must be explicit `US` or `MY`. `currency` must be explicit `USD` or `MYR`.
- Symbols use the existing 1–20 character uppercase `A-Z`, `0-9`, `.`, and `-` contract. Provider-qualified symbols such as `1155.KL` are preserved, not rewritten.
- The only aliases accepted are `account`/`account_name`, `type`, `ticker`, `shares`/`units`, `avg_cost`/`average_price`, `ccy`, and `cash`. Two columns resolving to the same canonical field are rejected as ambiguous.

The client rejects files over 1,000,000 bytes or 500 data rows, non-finite or negative numbers, zero holding quantities, unsupported columns, malformed quoted fields, invalid market/currency values, and duplicate exact identities. Duplicate rows are rejected as a group. Spreadsheet exports neutralize cells beginning with `=`, `+`, `-`, `@`, tab, or carriage return.

## Preview And Save Contract

The complete preview shows valid holdings, valid cash rows, rejected rows, duplicate identities, and the exact add/skip/replace effect. Saving requires explicit confirmation.

- `Add only` is the default. Existing matches are skipped.
- `Replace exact matches` requires a separate acknowledgement when any match exists.
- A holding identity is case-normalized account label + exact market + exact normalized symbol.
- A cash identity is case-normalized account label + exact currency.
- Unrelated holdings and cash balances are never deleted by an import.

Each confirmed save writes the validated version-1 snapshot and at most one previous accepted snapshot in the same local storage entry. Older readers ignore the optional `previous` field. An invalid, equal-time or newer baseline is ignored. A failed write leaves the old entry intact. Clearing holdings removes both snapshots. Signal keeps each row’s provenance label and import time and discards the raw file and filename.

## V9.9 Portfolio health

Compare the two accepted states by normalized account and currency. Compare quantities within each market and symbol. New accounts and changed listing currencies have no comparable baseline. Omitted rows carry forward. The comparison describes the saved mix and cannot identify sales, trades or corporate actions.

For each position, multiply both quantities by the **same** current matched price and round each amount to cents. Sum the differences once per position. The largest absolute difference leads. Each weight divides by the corresponding covered total in the same account and currency. Cash is separate. Missing or mismatched quotes, unknown or future observation times and observations older than four UTC days are excluded from both sides. This stricter subset can differ from the ordinary priced totals. Coverage counts describe both mixes at today's prices. Historical quote coverage was never recorded.

The ledger shows recorded deposits less withdrawals on complete calendar days strictly between import dates, independently of cash balance changes. Transaction dates lack times. Planned cash flows, dividends, fees, buys and sells are excluded from external flows. Missing records do not establish zero flows. Import timestamps are save times. The current contracts supply neither verified opening and closing account valuations at statement boundaries nor a complete external-flow and transfer history. Signal therefore withholds performance net of contributions. Unrealized P/L remains a comparison against imported cost.

The quote contract can identify a fund but supplies no dated constituent identifiers, weights, source or completeness evidence. Signal counts direct holdings only. It cannot report issuer overlap or treat a missing constituent as zero. Look-through would require replacing each fund’s covered allocation with its underlying positions at a common date, keeping residual coverage separate.

Upcoming events uses the same earnings read as Holdings, scheduled and overdue journal reviews, and ex-dividend and payment dates in the local plan for matching positions. It links to Calendar, Review and the dividend plan. An explicit alert check reuses the workspace scan of up to 50 saved listings. Matching happens locally and a structured rule reported as both an alert and a match counts once. The check date describes that scan. A scan outside the current UTC day, undated, or more than one minute in the future needs a new check.

## Portfolio Meaning And Limits

Imported actual holdings remain separate from research position plans. Exact market+symbol matches may reuse the current research quote; unmatched rows stay visible and are never guessed. Cost basis and cash are totaled by currency. Signal does not invent an FX rate or combine USD and MYR totals. A missing price leaves market value and actual weight unavailable rather than treating it as zero.

V9 Holdings shows upcoming events and earnings for 7, 14 or 30 days including today in UTC. Switching windows reuses the same 30-day Calendar read for monitored US watchlist listings in batches of up to 50. Holdings match locally by market and symbol. Watchlist-only listings count separately and carry no weight. Each company links to its earliest estimate from Nasdaq or Fizland. Dates lack issuer confirmation.

Company and sector weights use all priced holdings in the same currency as the denominator, excluding cash. Each account contributes once. Sectors use quote classifications or the existing US Discovery mapping where available. Missing prices and Calendar gaps remain visible and prevent a misleading zero total. The Calendar link opens the full schedule. Select **Macro** to compare release dates as broad market context. Individual stock effects are uncertain.

Research readiness groups accounts by market, symbol and currency. Each percentage uses the priced market value of saved holdings in that currency, excluding cash. A listing with no completed personal review counts as never reviewed, including one with a first review scheduled. Listings with a completed review are due or stale when a scheduled review is due or the review age exceeds its configured limit under the existing UTC rules. All other reviewed listings count as current. The view counts unsaved and saved but unpriced listings separately and waits for the saved list before classifying either. The rollup reuses the saved list and quotes that Holdings already loads.

An exact research match can explicitly create a browser-local `Thesis challenge` Queue task due today. Repeated holdings for the same symbol deduplicate to one pending `Portfolio holdings` task. The task contains only the ticker, template, source, and due date already supported by the Queue; account labels, quantities, costs, currencies, balances, and provenance never enter the task. Unmatched holdings cannot create a Queue item, and queuing never changes a research record.

This release is local-only. Holdings are excluded from research backups, the encrypted remote research vault, plaintext APIs, analytics events, and all provider requests. There is no brokerage OAuth/API connection, credential storage, live trading, order placement, tax-lot accounting, or transaction history.
