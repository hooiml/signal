# Workflows

## Local Development

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`.

## Before Opening A Pull Request

Run `npm run check:pr` for typecheck and lint, then run the test for the area you
changed. For example, `npm run test:scoring` exercises scoring on Windows. For a
visual change, use the [visual test setup](VISUAL_CHECKS.md) and run a focused
comparison such as `npm run qa:visual -- --grep glossary --project=phone-light`.
Windows and the pinned Linux container have separate screenshot baselines.
Use the [verification lanes](TESTING.md) to choose any further local checks.

The GitHub Actions **Signal validation** workflow has one `validate` job. It runs
`npm run check:pr` for typecheck and lint on draft and ready PRs targeting `main`,
pushes to `main`, and manual runs. It also runs the production build for ready PRs,
pushes to `main`, and manual runs. Run the applicable harness, browser suites, and
screenshot comparisons locally. Keep the resulting diagnostics in `.tmp/`.

## Before Finishing A Change

```powershell
npm run lint
npm run typecheck
npm run harness
```

Run `npm run build` for route, framework, dependency, or deployment changes.

Legacy aliases are redirects, not rollback pages. For route changes, use
`npm run qa:legacy-routes` against the owned built server; keep duplicate query values,
fragments and the Today return flow. Advanced Research remains at `/research` and detailed
Market tools at `/market/tools`. Consult [LEGACY_ROUTE_RETIREMENT.md](LEGACY_ROUTE_RETIREMENT.md)
before retiring any shared owner. `NEXT_PUBLIC_SIGNAL_UI_VERSIONS` no longer enables a picker.

### Research read schema prerequisite

Before deploying the Research read-path optimization, run `node scripts/check-research-schema.mjs`
against the intended deployment's database. It loads the configured environment, checks required
Research columns/types/nullability in a read-only transaction, and returns nonzero on missing
schema or connection failure. It does not run setup and does not establish database/deployment
identity: verify that pairing separately. Never replace this preflight with a schema check on every request.

`listResearchState()` now executes only the two ordered SELECTs. The watchlist endpoint,
Research attention/inbox enrichment, and notification delivery share that read function.
Other mutation paths retain their existing setup behavior; this is not a removal of all runtime DDL.

Fresh provisioning definitions are in `schema.sql`. Existing databases are not upgraded by
`CREATE TABLE IF NOT EXISTS`; the protected `src/app/api/admin/setup-db/route.ts` already contains
the Research upgrades. If preflight fails, stop deployment and obtain authorization for the required
setup/migration. Do not invoke that endpoint merely to check readiness: it performs broader setup.
After any separately approved setup, rerun preflight before deploying the read-path change.
Rollback restores the prior application code and leaves additive schema/data intact; never drop
columns or overwrite newer research revisions. No setup or migration is part of the read-only preflight.

The watchlist GET emits `Server-Timing` for `records`, `archived`, `mapping`, and `watchlist`
(handler work before response serialization). Timings contain no symbols, records or connection details.

### Market-specific Research valuation plans

Provision the database before enabling the updated valuation editors. Fresh installs run
`schema.sql`. The protected database setup also runs the same atomic migration. To apply
only this migration, point PostgreSQL's connection settings at the intended database and run:

```powershell
node --input-type=module -e "import {readValuationPlanProvisioning as read} from './src/lib/research/valuation-plan-schema.mjs'; console.log(await read())" | psql -X -v ON_ERROR_STOP=1
```

The migration retains the original rows and timestamps in `research_valuation_plans_before_market`.
It copies a plan to its owner's sole matching Research listing. Zero or multiple matches
leave the original assumptions pending until the owner opens Valuation and assigns them
to the displayed listing. Changing the watchlist later cannot assign a pending plan.

The valuation endpoint accepts `?market=US` or `?market=MY`. A caller that omits the market
can still load or save when that owner's Research records and scoped plans identify a single market.
A pending plan returns HTTP 409 with its preview. Assignment takes a separate POST with an
explicit market and the body `{"assignLegacy":true}`. It moves the existing payload intact.
During a mixed-version rollout, **old server binaries** can read uniquely resolved plans through
the compatibility view. Their old SQL write fails. Route valuation traffic to the updated binary
before resuming saves.

For rollback, pause valuation traffic and run `psql -X -v ON_ERROR_STOP=1 -f scripts/sql/valuation-plans-down.sql`
before restoring the previous server. Its ticker-only table reopens at the pre-upgrade state.
Every scoped edit and pending plan remains in `research_listing_valuation_plans_rollback`.
Before upgrading again, reconcile those rows with any writes made after rollback, keeping
both market plans when a ticker has two. Provisioning refuses to run while the rollback
archive occupies that name. Retain a verified copy of each data set during reconciliation.

### Valuation EPS provenance

PR-36 adds `epsProvenance` to the existing listing-scoped `payload` JSONB. It stores a
source or reference (`source`, up to 500 characters), reporting `basis` (`annual`, `trailing`,
`forward`, or `normalized`), fiscal period or forecast horizon (`period`, up to 120 characters),
three-letter `currency`, and UTC `capturedAt`. Each field can be `null`. The editor records
capture time when the owner edits EPS or its provenance. The plan `updatedAt`, quote observation
date, and quote retrieval time each retain their own meaning. Quote comparisons require a
recorded basis and period, matching EPS and quote currency units, and a positive quote.

Existing plans load with unknown provenance and authored assumptions. A new unsaved plan
starts with example assumptions. An explicit save persists `assumptionsStatus` as `authored`.
Assignment of a pending legacy plan keeps the original payload intact. Review the additive
JSONB contract before rollout. Existing listing tables need no schema migration or backfill.

During rollout, direct valuation writes to the PR-36 server. The handler accepts older client
payloads for plans without recorded provenance. When a plan already has provenance, a save
with omitted or null `epsProvenance` returns HTTP 409 and asks the client to reload. Send an
explicit `epsProvenance` object to update it or clear its fields.

For an application rollback, keep the listing-scoped tables and pause valuation saves while a
pre-PR-36 server handles requests. The older server ignores the added fields on read and would
replace the entire payload on save. Restore a provenance-aware handler before resuming writes.
Reserve the database rollback procedure above for reverting the market-specific migration.

## Commit Messages

Every commit subject must use a scoped Conventional Commit:

```text
<type>(<scope>): <short summary>
```

Examples:

```text
feat(research): add encrypted decision backups
fix(provider): stop serving stale market context
docs(workflows): document deployment verification
```

Keep the type and scope lowercase. Choose the narrowest scope that describes the change; split unrelated work instead of using a generic subject such as `Implement requested project changes`.

Activate the repository hook once per clone:

```powershell
git config core.hooksPath .githooks
```

The dependency-free `commit-msg` hook rejects missing scopes and generic subjects before Git creates the commit. Do not bypass it with `--no-verify`.

For retained Market tools hierarchy, score evidence, responsive layout or controls at
`/market/tools`, run the reusable browser check:

```powershell
npm run qa:market
```

Use `--scenario`, `--viewport`, and `--no-screenshots` for focused reruns. See `docs/TESTING.md` for the fixture/live split and evidence contract.

## Updating Generated Repo Knowledge

When files, scripts, or route structure change, refresh the generated map:

```powershell
npm run harness:update-map
```

Then run:

```powershell
npm run harness
```

## Updating Harness Standards

1. Update the owning doc in `docs`.
2. Keep `AGENTS.md` as a short map to that doc.
3. Update `scripts/harness/check-docs.ps1` when a doc becomes required.
4. Refresh the generated repo map if file or script structure changed.
5. Run `npm run harness`.

See `docs/HARNESS.md` for check design, eval artifacts, and completion evidence rules.

## Adding A New API Route

1. Add the route under `src/app/api`.
2. Validate query/body values before service calls.
3. Keep data-fetching and scoring behavior in `src/lib`.
4. Add or update docs if the route changes repo behavior.
5. Run API smoke checks from `docs/TESTING.md` when the route depends on runtime data.

For historical valuation changes, also run `npm run test:research` and `npm run qa:historical-valuation`. Preserve the point-in-time and privacy contract in `docs/historical-valuation.md`.

## PWA and Web Push

For manifest, service-worker, offline, notification, subscription, or scheduled push changes, run:

```powershell
npm run test:pwa
npm run qa:pwa
```

Use the security, environment, migration, key-rotation, deployment, and rollback contract in `docs/pwa-offline-web-push.md`. Never add a private or user-specific URL to the service-worker precache. Local notification verification must use the service-worker message test and must not contact an external push service.

## Configuring Official SEC Requests

Set `SEC_USER_AGENT` to an operator identity with a monitored contact email or an HTTP(S) contact URL, following the SEC access policy. Signal fails closed when that value is absent or malformed; do not substitute placeholder contact data.

The Filings workspace requests only SEC filing metadata through fixed `sec.gov` endpoints. Manual Bursa/issuer links are browser-opened citations and must never be added to a server-side fetch path.

## Adding Or Changing Signal Logic

1. Update the relevant calculator or service in `src/lib`.
2. Keep `MarketSignal` types in sync when response shape changes.
3. Update `docs/signal-scoring.md` for score semantics, weights, confidence, or freshness rules.
4. Verify the dashboard still renders limited/degraded coverage clearly.

## Long-Range Market Timeline Backfill

Preview the daily US backfill or weekly long-range reconstruction without writing data:

```powershell
node --env-file=.env.local scripts/backfill-signal-history.mjs
node --env-file=.env.local scripts/backfill-signal-history.mjs --long-range
```

After reviewing the date range, candidate counts, source coverage, and observed-score validation, apply the updates (`origin = 'reconstructed'` across Momentum `standard` and Contrarian `contrarian`, social on and off):

```powershell
node --env-file=.env.local scripts/backfill-signal-history.mjs --apply
node --env-file=.env.local scripts/backfill-signal-history.mjs --long-range --apply
```

Both backfill profiles use active model `v2.2.0` math and never overwrite existing `origin = 'observed'` snapshots. The long-range profile uses weekly VIX closes, holds unavailable inputs neutral, writes `long_range_reconstruction_version: 1`, and sets `validation_eligible: false`. It must extend the timeline only. The rollback target is restricted to reconstructed US rows whose `metadata_snapshot->>'long_range_reconstruction_version'` equals `1`; never delete by date range alone.

## Scheduled Refresh

### Production access prerequisites

Configure two separate server-only secrets in the production environment:
`OWNER_ACCESS_SECRET` (32–256 visible ASCII characters, generated randomly) for
`/unlock`, and `CRON_SECRET` for Vercel's scheduled requests. Store them as secret
environment variables and keep the owner credential in a private password store.
Do not reuse a provider key or the cron secret as the owner credential.

Environment changes apply to a new deployment. After that deployment is ready,
check `/api/owner/session`: `configured` must be true, while an anonymous saved
research request must still return `401 OWNER_ACCESS_REQUIRED`. Verify a valid
owner unlock and a read of the saved list without creating or modifying records.
The owner secret must never appear in logs, screenshots, URLs or source control.

For stale AAII data, verify the provider's report date first, then run the
authorized institutional refresh and confirm its returned date and value. Follow
with the normal signal warm below and inspect both markets. A configured schedule
alone does not prove refresh success. Missing cron/admin configuration blocks the
refresh before fetching or writing; do not bypass that protection or relabel a
stale observation as fresh. A manual refresh proves that run, not future cron runs.

- `vercel.json` runs `/api/signals/refresh` once per day to warm the current V2 dashboard snapshots.
- Configure `CRON_SECRET` or `ADMIN_SECRET` in every environment that will call the protected refresh, admin, or diagnostic routes.
- The default scheduled refresh warms:
  - `US + standard + social on`
  - `US + contrarian + social on`
  - `MY + standard + social on`
  - `MY + contrarian + social on`
- For a fuller manual warm, call `/api/signals/refresh?includeSourceOff=true` with the same cron/admin authorization header so source-off variants are also refreshed.
- Refresh success requires a confirmed snapshot write for every target. Results include a
  `snapshotPersistence` status and date; a usable score alone does not establish a saved snapshot.
  The route continues through the remaining targets after a failure and returns HTTP 503 with
  the partial results when any target fails. Retry the failed warm after resolving the reported
  dependency issue; the existing daily upsert keeps repeated successful writes on the same key.
- AAII is refreshed every Thursday at 15:00 UTC, after its normal weekly publication window. The signal warm then consumes the newest stored institutional value.
- NAAIM is fetched without the framework data cache whenever a US signal is calculated, so the weekly table cannot remain pinned to an older cached page.

### Manual Full Refresh

With the local server running and `ADMIN_SECRET` or `CRON_SECRET` configured in `.env.local`, run:

```powershell
npm run data:refresh
```

The script reads the local secret from `.env.local` only when the target is localhost. A shell environment variable takes precedence.

For a deployed environment, also set the base URL:

```powershell
$env:SIGNAL_BASE_URL = 'https://your-signal-host.example'
$env:ADMIN_SECRET = '<configured deployment secret>'
npm run data:refresh
```

The command refreshes AAII first, then warms all eight market, mode, and source-toggle combinations. It fails rather than reporting success if either stage is incomplete. Never commit the secret to `.env` files or scripts.

## Market score request readiness

Before deploying a version that removes request-time snapshot schema maintenance, run
`node scripts/check-market-schema.mjs` against the intended deployment database. It uses a
read-only transaction to inspect snapshot columns, insert defaults and valid upsert/lookup
indexes. Match database identity to deployment configuration separately. If readiness fails,
stop and document the missing prerequisite; do not call the broad setup endpoint as a preflight.
`schema.sql` describes fresh provisioning; the existing protected setup route owns upgrades.
Requests no longer create or upgrade `signal_snapshots`. Application rollback does not require
removing schema or saved snapshots.

### Enable intraday recording

For an existing database with the daily snapshot schema, set `DATABASE_URL` to the intended
database and run `node scripts/setup-market-intraday.mjs` before deploying the Today view.
Then run `node scripts/check-market-schema.mjs` to check readiness. Fresh installations
use the definitions in `schema.sql`.

Recording starts on the next qualifying observed snapshot write after setup. Reapplying the
setup preserves existing observations. Reading the timeline never refreshes a provider or
inserts a capture. Rolling back the UI can leave the additive storage in place.

The V2 score response emits `Server-Timing` for providers, stored Aura analysis, institutional
data, snapshot previous/history reads and write, the whole snapshot operation, calibration,
cache lookup/wait/load, and handler work before serialization. Timings include network/client
overhead, not pure SQL execution time. Snapshot stages are nested inside `snapshot`, which is
nested inside `signal_cache` and `signal`; do not add them together. Calibration includes its
one-hour cache lookup and any cache-miss work. Score-cache hits and shared waiters report only
their own cache wait and handler time, without reusing the loader request's stage timings.
`X-Signal-Cache`, cache keys/TTL and awaited saving are preserved. A usable public reading
remains available when storage fails, with additive `metadata.snapshot_persistence` describing
whether its write was confirmed. Such unconfirmed readings are not cached. The protected warm
uses the stricter all-target persistence contract described under Scheduled Refresh above.

## Production bundler

`npm run build` explicitly uses Next.js Webpack. Vercel previews at `46616aa` failed in
Turbopack's Google font import mapping while clean CI builds passed. This reversible
workaround preserves fonts and package versions; validate preview builds before promotion.

## Security lookup and classification

V8 ticker-only legacy links resolve their market from the exact saved record, or established
Malaysian numeric/suffix/alias forms. Ambiguous tickers wait for saved research and require an
explicit market choice if no saved identity can be resolved, including failed list reads.
They never default to a US provider request. Explicit URL/lookup markets take precedence over
saved records; resolved legacy and default saved selections add their market to the URL.

`GET /api/research/search?q=...&market=US|MY` accepts an explicit company/ticker search,
1–80 characters. Only US exchange-listed equities/ETFs and Kuala Lumpur `.KL` listings
are returned, capped at eight. A result identifies company, ticker, exchange, market and
instrument; selecting opens a reading without saving. Direct ticker entry remains available.

The adapter uses the existing Yahoo provider at a fixed HTTPS origin with redirects disabled,
an eight-second deadline, bounded returned fields and no application logging of search text.
Only the explicitly submitted public company/ticker query is sent; saved notes and other
Research records are never included. No new credentials or dependencies are required. Browser
requests go through the same-origin API, use no-store, and are cancelled on query/market
changes and unmount; stale completions cannot replace new state. Provider failure is explicit.

Assessment classification is separately resolved server-side by exact provider ticker and
market, never trusted from a selected search result. Metadata is cached for 24 hours and its
retrieval date retained. Missing, conflicting, older-than-two-day or unknown classification
withholds the company assessment. Financial Services and REIT industries are excluded;
other recognized provider sectors with a supplied industry and matching EQUITY type are eligible.
This changes assessment eligibility; name matching is removed. Financial formulas are unchanged.
Classification is provider metadata, not an official issuer classification or a sector valuation model.

The symbol route emits privacy-safe `Server-Timing` stages: quote, fundamentals, benchmark
(when requested), classification, assembly and research. Independent providers start together;
the response still waits for all to settle. Classification includes its cache lookup/miss work;
provider stages overlap and must not be summed. `research` includes handler work before JSON
serialization. No speed improvement is claimed until comparable measurements establish one.
