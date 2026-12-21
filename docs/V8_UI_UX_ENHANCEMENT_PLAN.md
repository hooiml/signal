# Signal V8 UI/UX Enhancement Plan

Status: all seven UI batches implemented and verified; V8-16 plan currency implemented on 2026-10-19 (see its section).
Recorded: 2026-09-12.
Scope: connected `/main-v8` and `/research-v8` experiences.

This consolidates the original enhancement proposal and the decisions accepted in the planning conversation. It supersedes alternative treatments in that proposal. There are **17 stable enhancement IDs: 16 UI items across seven batches, and one deferred currency task**. Research chart-state retention belongs to V8-12, not an eighteenth item.

## Goal and boundaries

Refine V8 without another dashboard, portal, navigation concept, or redesign. Preserve the airy light-blue canvas, navy typography, restrained green accents, score-first Market hierarchy, indicator mini-charts, investigation tabs, contextual inspector, and selected-security Research workspace.

Preserve source evidence, uncertainty, freshness, coverage, observed/reconstructed distinctions, benchmark gaps, insufficient-sample handling, exact historical tables, and replay isolation. Never substitute current evidence for missing historical evidence or fabricate continuity across gaps. Preserve saved Research data separately from provider facts, the existing editing destination, readiness framework, tools directory, and explicit unavailable values.

No scoring-methodology changes, automatic FX conversion, new dependencies without demonstrated necessity, new scenario API, database-backed scenarios, or browser-storage persistence. Currency storage/API/editor work is deferred under V8-16. Existing currency warnings remain visible.

This document authorizes no commit, push, deployment, or implementation by itself. Execute a requested batch in its own focused task; preserve unrelated working-tree changes. Suggested execution setting from the planning discussion: Astra / High.

## Delivery batches and tracking

Work in the order below. Within each batch, inspect prerequisites, implement related changes, verify the affected behaviour, and record evidence before advancing. Tests belong to their batch, not a final deferred QA phase.

| Batch | Items | Purpose | Status |
| --- | --- | --- | --- |
| 1. Correctness and accessibility | V8-01, V8-07, V8-08, V8-11 | Semantic colours, outcome-date label, contrast, indicator units | Complete; see execution evidence |
| 2. Research continuity | V8-02, V8-06 | URL selection, Back/Forward, edit-return refresh | Complete; see execution evidence |
| 3. Loading resilience | V8-04 | Request ownership, timeout budgets, retry, partial history | Complete; see execution evidence |
| 4. Investigation continuity | V8-03, V8-12 | Inspector behaviour, retained state, scenario baseline | Complete; see execution evidence |
| 5. Historical evidence | V8-09, V8-10, V8-15 | Provenance, preview/replay separation, consistent history | Complete; see execution evidence |
| 6. Research hierarchy | V8-05, V8-17 | Compact security selector and actionable readiness | Complete; see execution evidence |
| 7. Presentation polish | V8-13, V8-14 | Warning copy, readable metadata, touch targets | Complete; see execution evidence |
| Separate task | V8-16 | Persist explicit valuation currency through editor/API | Implemented 2026-10-19; see V8-16 |

Evidence correctness is a priority: V8-11 ships in Batch 1; provenance and historical scope form a dedicated correctness batch, ahead of hierarchy and polish. Batch numbers represent delivery dependencies, not severity rankings.

### Batch prerequisites and exit evidence

| Batch | Required preflight | Evidence required to close the batch |
| --- | --- | --- |
| 1 | Confirm returned tier semantics, formatter ownership, date validation and backend horizon rules | Signed deltas/tier cases; date ordering and invalid-date cases; rendered contrast; card/inspector agreement |
| 2 | Trace URL parsing, existing editor destination, saved-record refresh and selection ownership | Choose security, reload/share, Back/Forward, edit/save/return, failed refresh, unknown ticker |
| 3 | Define request identities and state ownership using V8-12; record endpoint budgets below | Slow/failed/partial/aborted requests; stale responses including catch/finally; same-identity retention; bounded retry |
| 4 | Reuse Batch 3 identities; establish complete scenario baseline inputs and responsive inspector ownership | Reset matrix, newer-reading scenario flow, focus/scroll restoration and breakpoint transitions |
| 5 | Trace plotted provenance, archive availability and grouped history | Mouse/keyboard/touch preview versus replay; unavailable snapshot; gaps and return-context restoration |
| 6 | Reuse Batch 2 selection/refresh contract; verify actual assessment destination | 3, 10 and 30+ saved securities; search/filter stability; actionable readiness destination |
| 7 | Inventory remaining copy/size issues after behavioural changes | Preserved disclosures, mobile/desktop readability, touch/focus, zoom and overflow checks |

## Evidence status and implementation preflight

Evidence labels describe the reported problem, not completion: **source-confirmed**, **isolated-test-confirmed**, **browser-reproduced**, or **proposed improvement**. Planning source spot-checks found positional delta styling in `src/components/shared/market.module.css` and last-array-item date selection in `src/components/shared/MarketConnectedHistory.tsx`. Other claims below remain proposed improvements pending targeted verification. No full V8 browser audit was performed during consolidation.

Revalidate checkout, branch, dirty state, route owners, nearby patterns, tests and shared consumers before each batch. Current source is authoritative; initial owner paths are navigation hints, not permission to change every consumer. Follow [architecture](ARCHITECTURE.md), [scoring semantics](signal-scoring.md), [quality rules](QUALITY.md), and [testing requirements](TESTING.md).

If preflight exposes an incompatible backend contract or requires broader changes, report the specific conflict and re-scope that item. Do not silently expand the implementation or reopen settled layout choices without evidence.

## Enhancement specifications

### V8-01 — Semantic score and tier colours

Batch: 1. Evidence: source-confirmed positional delta styling; full tier/mode behaviour needs verification.

- Use readable neutral navy for positive, negative and zero deltas, with explicit signs and points. Colour does not encode delta direction.
- Style tier badges using the service's mode-specific returned interpretation; retain tier text and visible mode. Do not reverse Standard colours to manufacture Contrarian interpretation.
- Replace positional semantic styling with explicit state classes/tokens. Retain descriptive interpretation and non-colour cues.
- Acceptance: positive/negative/zero, all supported tiers, Standard and Contrarian are understandable; no delta becomes green solely because of its position. This supersedes the original requirement for distinct delta colours.

### V8-02 — Research URL selection

Batch: 2. Evidence: proposed improvement; verify current caller chain.

- URL owns ticker and supported main tab. Push history for explicit security changes; replace for tab changes. Preserve unrelated query parameters.
- Selecting MSFT updates the URL; reload and shared links restore that security and supported tab. Back/Forward updates the displayed selection.
- Unknown tickers produce an explicit message rather than silently selecting another company. Search/filter changes do not change selection.
- Acceptance: initial deep link, selection, reload, share, Back/Forward, unknown ticker and unrelated parameters. Pair with V8-06 in one acceptance journey; refresh creates no history entry.

### V8-03 — Contextual indicator inspector

Batch: 4. Evidence: proposed improvement; browser reproduction required.

- Desktop is non-modal, viewport-sticky with the actual header offset and bounded internal scrolling. Opening updates the panel without page jumps or automatically moving focus to Close.
- Keep focus on the originating control, announce a concise detail update, and provide a keyboard-accessible route into the inspector. Closing from inside restores focus to the trigger or a logical fallback.
- Mobile uses a modal with appropriate initial focus, contained keyboard focus, visible dismissal, Escape and focus restoration.
- Acceptance: open near page top and bottom; inspect while scrolling; keyboard entry/close; mobile dismissal; resize across both breakpoints while open. No hidden focused element, leftover inert state, scroll lock or focus trap on desktop.

### V8-04 — Loading, timeout and retry resilience

Batch: 3. Evidence: proposed improvement; timing and endpoint behaviour need measurement.

- Market identity includes market, mode, source settings and current/replay context; replay includes its selected snapshot. Research identity includes security and applicable request options.
- Only the active request generation may update data, errors or loading state, including obsolete catch/finally handlers. Cancel or ignore superseded work.
- Retain usable data only for the same identity, with original retrieval timestamp and refreshing state. Never display a different ticker's provider values during selection changes. Failed refresh retains prior same-identity data with failure/retry feedback.
- Current score loading is independent of archive loading. Publish successful archive segments incrementally, retaining gaps and distinguishing pending, loaded, failed and genuinely unavailable records. Mark partial history incomplete and preserve a still-valid selected point.
- Permit at most one automatic retry for eligible transient read failures. Cancellation, invalid payloads and market/security mismatches are not automatically retried. Provide deliberate manual retry.
- A background refresh must respect the scenario baseline contract in V8-12; it cannot silently change an edited simulation.

Before this batch is complete, fill the following record for **each actual endpoint/operation**, including current score, replay, archive reads and Research reads in scope. Values must be supported by measured requests or service limits, not browser-test timeouts.

| Endpoint/operation | Identity | Attempt timeout | Max automatic attempts (at most 2) | Retryable conditions/delay | Total operation budget | Measurement/service-limit evidence |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/signals/v2` | market/mode/source/current | 15s | 2 | Network/timeout or HTTP 408/502/503/504; 250ms delay | 30s including delay | Local 200 read: 2321ms; earlier first read 4812ms |
| `/api/signals/replay` index and snapshot | configuration; snapshot adds date | 10s | 2 | Same transient policy | 20s per read | Local index 200: 122ms; snapshot reads passed integration scenarios |
| `/api/research/watchlist` | saved list | 10s | 2 | Same transient policy | 20s | Local 200: 130ms; retains previous 20s operation bound |
| `/api/research/symbol/:symbol` | security/market | 20s | 2 | Same transient policy | 30s | Local cached 200: 93ms; retains previous 30s operation bound |
| Overall archive operation | Configuration identity | Policies above; four reads at a time, up to 12 dates | At most 2 per read | Same transient policy | 60s including index, queue and reads | Three bounded waves; abort ends outstanding work and retains partial evidence |

Measurements are local development/cache samples, not production latency percentiles. Limits provide conservative headroom and explicit recovery; no service SLA is inferred. HTTP 429 is not automatically retried. JSON/identity validation and cancellation never trigger automatic retry.

State whether each deadline applies per attempt or to the whole operation. Attempts and retry delays must fit within the total budget.

Acceptance: normal/slow/timeout responses, partial success, failed archive record, successful record with no applicable evidence, failed provider refresh, cancellation, ticker/configuration switch during refresh, out-of-order completion and manual retry. Numeric policy and evidence are completion gates, not deferred notes.

### V8-05 — Selected-security Research hierarchy

Batch: 6. Evidence: proposed improvement; validate current layout.

- Use a compact selected-security header with identity, research status and next action, plus a searchable, expandable saved-securities section.
- A labelled control such as “Saved securities · 8” reveals the list and market filter. Preserve discovery without a new dashboard or virtualization feature.
- Expanding, searching and filtering never change the selected security; only explicit selection does.
- Acceptance: 3, 10 and 30+ securities; selected research remains readily reachable; filtered-out selection stays selected; keyboard and mobile selector remain usable.

### V8-06 — Edit and return continuity

Batch: 2. Evidence: proposed improvement; verify existing editor and refresh behaviour.

- Keep V8 read-only and use the existing Research editor. On returning/focus, perform throttled saved-record revalidation while preserving ticker, tab and practical scroll context.
- Focus is a revalidation trigger, not proof of a save. Render actual server data; failed refresh retains prior records and exposes recovery.
- Revalidation cannot select a different security, reset the tab or push history. Avoid duplicate overlapping refreshes and obsolete responses.
- Acceptance: edit MSFT, save, return and discover the update without Reload; return without saving; failed refresh; selection change during refresh. Exercise with V8-02.

### V8-07 — History outcome-window date

Batch: 1. Evidence: source-confirmed use of `observations.at(-1)`; backend semantics and actual displayed failure need verification.

- Derive the relevant latest date explicitly from valid applicable dates, independent of array order.
- Preflight must establish whether the label describes target horizon date or actual benchmark observation date, complete dataset or filtered cohort, and existing calendar/trading-day and non-trading-day handling. Label that meaning accurately.
- Disclose the count of dates excluded from label calculation; show unavailable only when no valid applicable date remains.
- Label exclusions do not authorize changes to statistics, sample counts, return calculations or backend eligibility. Preserve their contract.
- Trace upstream validation first: a component filter cannot recover a rejected response. Any necessary validation adjustment must be narrow and must not weaken the general payload boundary.
- Acceptance: ascending, descending, shuffled, single, empty, missing, impossible and mixed valid/invalid dates; all-invalid and insufficient-data cases; declared filtering scope. Same applicable data yields the same label regardless of ordering, with unchanged statistical methodology.

### V8-08 — Small-text contrast

Batch: 1. Evidence: proposed improvement; actual rendered combinations need measurement.

- Separate decorative accent green from accessible text green and soft backgrounds; adjust muted text tokens as needed. A darker existing green is a candidate, not proof of compliance.
- Measure text on its actual backgrounds, including tabs, badges, metadata, controls and interaction states. Meet applicable normal-text contrast requirements; preserve visible focus and non-colour cues.
- Acceptance: recorded rendered colour pairs and contrast results; normal text at least 4.5:1 where required. Recheck shared consumers if tokens are shared.

### V8-09 — Main-chart provenance

Batch: 5. Evidence: proposed improvement; verify existing history provenance model.

- Reuse authoritative observed/reconstructed provenance. Distinguish it with a restrained legend and line treatment that does not rely on colour alone or bridge missing evidence.
- Selected-point readout includes date, score and origin before replay. Do not infer origin from whether archive retrieval succeeded.
- Acceptance: observed, reconstructed, mixed and missing-history cases; pointer, keyboard and touch readouts agree with underlying records.

### V8-10 — Separate chart preview and replay

Batch: 5. Evidence: proposed improvement; verify input behaviour in browser.

- Hover may show a temporary readout without navigation. Click, tap or keyboard point selection selects a preview with date, score, provenance and snapshot availability.
- Only “Open historical snapshot” enters replay, using the selected point rather than the currently hovered point. Point selection never implicitly enters replay.
- Explain unavailable snapshots beside the action; a plotted point does not guarantee replay evidence. Never substitute current evidence.
- “Return to current conditions” restores the previous current-market investigation context using V8-12.
- Acceptance: equivalent mouse/keyboard/touch flow; hover differs from committed selection; unavailable snapshot; replay loading/failure/retry; return restores context.

### V8-11 — Indicator units and summary consistency

Batch: 1. Evidence: proposed improvement; verify formatter and data owners.

- Reuse the detailed unit-aware formatter in cards. Keep raw input separate from normalized score, for example raw 17.68 versus normalized 74/100; show percentage units where appropriate.
- Acceptance: card and inspector agree on raw value, units, date, normalized score and status, including unavailable/stale values. No scoring or unit conversion is invented in presentation.

### V8-12 — Investigation state and scenario baseline

Batch: 4; ownership contract also guides Batch 3. Evidence: proposed improvement; verify mounted state owners.

URL owns shareable navigation; fetched records/freshness belong to the data layer; page-level UI state owns temporary choices. Lift state only as needed to survive panel unmounting, rather than keeping every tab mounted. No durable storage.

| State | Investigation tab switch | Security/Market configuration change | Enter/leave replay | Full page reload |
| --- | --- | --- | --- | --- |
| Research ticker/main tab | Preserve | Change ticker; retain supported tab | Not applicable | Restore URL |
| Research chart range | Preserve | Retain range preference | Not applicable | Default |
| Research selected chart date | Preserve | Clear; select new security's latest point | Not applicable | Latest point |
| Market History subview/filters, including horizon and zone | Preserve | Reset on market/mode/source change | Restore prior current-view state | Defaults |
| Scenario assumptions | Preserve | Clear with reset notice | Suspend; restore original baseline | Clear |
| Market selected point/indicator | Preserve if applicable | Clear | Separate replay selection; restore current selection | Clear |

Once the user edits a scenario, retain the full baseline needed to reproduce it in memory: inputs, weights, reserve accounting and reference score. New data must not replace that baseline. Show “Newer reading available” and “Reset to latest reading”; reset clears assumptions and adopts the latest reading for the same configuration. Configuration changes clear the scenario as above. Do not add saved versions or a scenario API.

The reload column means browser page reload. In-page “Reload data,” saved-record revalidation and provider refresh retain same-identity investigation choices and pinned assumptions; they do not perform the full-page reset.

Acceptance: every matrix transition; tab unmount/remount; same-configuration refresh during an edited scenario; reset to latest; configuration change; replay round trip; reload clears temporary state. Reproducing a pinned simulation yields the same result despite background refresh.

### V8-13 — Warning hierarchy and plain-language copy

Batch: 7. Evidence: proposed improvement; inventory current repeated copy.

- Show a concise actionable quality summary, with expanded source-quality and technical evidence. Replace implementation terminology in primary UI with user-facing wording.
- Preserve distinctions among stale, missing, disabled, unavailable, neutral reserve, observed and reconstructed evidence. Preserve material warnings near the values they qualify.
- Acceptance: first sentence explains the issue; all prior meaningful evidence remains reachable; repetition is reduced without masking degraded coverage or changing financial meaning.

### V8-14 — Metadata and touch targets

Batch: 7. Evidence: proposed improvement; measure actual sizes and layout.

- Aim for essential metadata around 12–14px and common interactive targets around 44px where practical. These are design targets; verify applicable accessibility requirements separately.
- Prefer wrapping/disclosure over shrinking essential text. Keep timestamps, labels, tabs and segmented controls readable with visible focus.
- Acceptance: 320, 375, 390, 768, 1024 and 1440px, plus 200% zoom; no clipped labels or page-level horizontal overflow, usable tabs and touch controls. Follow the Visual QA Contract in TESTING.md.

### V8-15 — Consistent indicator history scope

Batch: 5. Evidence: proposed improvement; verify grouped history passed to each consumer.

- Preferred contract: pass all grouped segments to the inspector and retain gaps, matching card scope. Do not connect separated segments.
- If preflight establishes a constraint preventing that contract, explicitly re-scope before implementation; the alternative is a clearly labelled “Latest continuous history segment,” never an implication that all history is absent.
- Acceptance: earlier-only data, recent gaps, multiple segments and empty history; card and inspector accurately describe their scope, with no invented continuity.

### V8-16 — Explicit valuation currency

Batch: none; separately scoped data-contract task. Evidence: proposed improvement; persisted monetary fields require inspection.

- Cover actual existing monetary assumptions through the existing editor/API/storage model. Do not add an illustrative `fairValue` field without checking the actual model.
- New monetary assumptions record explicit currency. Legacy currency stays unknown until explicitly supplied; no inferred migration or automatic relabelling.
- Exclude FX conversion. Preserve the current unknown-currency disclosure throughout all seven UI batches.
- Separate acceptance: editor/API round trip and legacy compatibility, validation, affected consumers and appropriate migration/rollback proof. This task is not a condition for completing the 16 UI items.

Implementation (2026-10-19):

- Monetary assumptions inspected: the position plan's average cost, planned entry and invalidation price. The decision journal already records `observedCurrency` from the quote; free-text `targetBuyZone` is unchanged. There is no separate fair-value field.
- `positionPlan.currency` is optional (`string | null`) in `src/lib/types/research.ts`. Absent or `null` means not recorded. The API accepts a three-letter code; all-lowercase input is upper-cased, mixed-case provider units such as `GBp` are kept, and anything else is rejected with HTTP 400.
- The existing review editor has a "Price currency" field. For a plan with no saved prices, entering the first price suggests the current quote currency in that visible field. Legacy prices get no suggestion. Saving is blocked only when a price is new or changed without a currency, so unchanged legacy records still save.
- Consumers: the V8 Valuation panel and the editor summary show prices with their currency (or "currency not recorded") and warn when the plan and quote currencies differ; the decision packet adds a price-currency line; planned-entry memory triggers name the currency; currency performance withholds a result when the plan currency differs from the quote currency instead of converting it.
- Migration and rollback: the plan is stored in the existing `position_plan` JSONB column, so no schema migration is needed. Older code drops the unknown key on its next save of that record, which returns it to the unknown state, never to a wrong currency.
- Evidence: `runPositionPlanCurrencyTests` in `scripts/harness/research-regression.ts` covers parsing, rejection, stored round trip, legacy compatibility, editor save rules and the currency-performance mismatch.
- Not changed: FX conversion, portfolio simulation (which still uses plan prices with holding prices as before), and the Research memory trigger threshold value.

### V8-17 — Actionable Policy Guardrail readiness

Batch: 6. Evidence: proposed improvement; verify actual assessment route/capability.

- Distinguish actions available here from assessment required in the existing Research workspace. Provide a security-specific “Continue assessment” destination where supported.
- Do not imply V8 can resolve a requirement it cannot assess, or report missing assessment as a passed guardrail.
- Acceptance: every next research gap has a clear, valid action/destination; verify the destination actually supports the stated assessment and preserves security context. Do not invent a new assessment feature to satisfy the label.

## Verification and handoff

### Follow-up delivery (2026-09-12)

- User authorized committing and pushing the Research hierarchy, indicator-card and chart-colour follow-ups to `main`. Delivery scope is the five owning V8 production files, five V8 QA selector updates and this plan. Unrelated V6/V7 changes and untracked V8 exploration files are excluded.
- The local-only statements below describe the earlier implementation handoffs. Delivery uses `feat(v8): refine research hierarchy and chart colours`; the resulting commit and remote confirmation are reported in the task handoff. Lint, typecheck, harness and browser evidence below are retained; the final production build is checked again before committing. CI/deployment success requires separate evidence and is not inferred from push success.

### Indicator cards and Research chart colours (2026-09-12)

- Local follow-up in `MarketV8Connected.tsx`, `market-v8.module.css` and `ResearchV8ConnectedPanels.tsx`. Indicator cards stack name, raw value/units, full-width history, model interpretation and freshness. Three columns become two on mobile and one at 360px and below; units no longer split inside words. Following the approved colour correction, raw-history lines and points use green for current buy/strong-buy, red for sell/strong-sell, and true grey for neutral or unavailable interpretation. The returned component signal still supplies the labelled badge; the visible explanation states that colour describes the current interpretation, not historical signals. Disabled and missing interpretations are explicitly labelled.
- Research price lines and selected-point markers use green/red for the first-to-last returned close in the selected range, with a matching direction explanation. Flat or single-observation ranges use grey; missing history retains the existing empty state. No scoring, data eligibility, saved-record or currency changes.
- Passed full lint, typecheck, harness (including Research regressions), final production build and scoped diff check. Existing large-file harness warnings remain informational.
- One in-app Chromium session on `http://127.0.0.1:3000` checked Market cards at 1280/768/375/320px and all five Research tabs at 1280/768/375px. No document overflow; populated MAYBANK financial values fit mobile. Fresh desktop/tablet/mobile screenshots were visually reviewed against the supplied cramped-card screenshot. VIX changed from green buy in Momentum to red sell in Contrarian; stale/missing labels and archive gaps remained visible.
- Runtime price evidence: AAPL 3M 296.42 to 332.27 rendered green; MAYBANK 3M 10.92 to 10.38 rendered red. The 1M range recalculated, and keyboard Home selected the first dated close. MAYBANK provider refresh returned HTTP 200; captured warning/error logs were empty. Flat/single/empty branches were source-reviewed, not observed with live provider data. Financials has a reported-history table, not a price chart; its values remain neutral.
- Browser evidence is in this task's in-app screenshots and DOM/CDP results; local visual verdict: `.omx/state/v8-indicator-charts/ralph-progress.json`. Existing standalone browser scripts were not executed in this follow-up. Browser locator-evaluation timeouts were resolved using direct DOM reads and are not counted as passing assertions.
- Changes remain local and uncommitted/unpushed; no manual deployment. Existing unrelated work and the earlier Research hierarchy refinement are preserved. Development server remains running on port 3000; deployed behaviour is unverified.

### Indicator line colour correction (2026-09-12)

- Updated only `MarketV8Connected.tsx` and this record: its local sparkline receives the current component signal, colours both paths and points, and retains historical values/gaps. Disabled or unavailable interpretation uses grey even when archive readings exist. Research chart behaviour is unchanged.
- UI-LIGHT verification: targeted ESLint, typecheck, full lint, harness and scoped diff check passed. In-app browser proof confirmed Momentum VIX green (0,99,68), Contrarian VIX red (151,38,63), neutral and unavailable historical readings grey (102,102,102). Fresh desktop/mobile screenshots and 375px overflow check passed; captured browser errors were empty. Existing strong-tier branches were source-reviewed. No full build was repeated for this isolated SVG colour/copy correction.
- Local changes remain uncommitted/unpushed. Original Momentum view restored; existing workspace server remains at `http://127.0.0.1:3000`. No deployment performed or verified.

### Research hierarchy refinement (2026-09-12)

User-approved follow-up to V8-05, V8-13 and V8-14 after reviewing the completed batches. This supersedes the full-width collapsed Research utility cards; the original seven batch delivery records remain historical evidence.

- Place labelled Saved securities and Tools buttons beside the company identity and Edit research action. Use a native modal panel on desktop and a full-width bottom sheet on mobile. Preserve search, market filtering, selected-security highlighting, counts and existing tool destinations. Selection closes the picker while retaining the current investigation tab. Escape and Close restore focus to the opening control; background scrolling is locked only while open.
- Remove duplicate company metadata and the generic introduction. Keep decision, price and valuation in one summary, with watchlist status explicitly labelled. Move checklist progress into the next-action context, provider freshness directly under the summary, and investigation tabs immediately after the compact next action. Keep material provider and unknown-currency warnings visible.
- Show two additional unresolved readiness items by default, excluding the primary next action. View all checks exposes all seven existing checks, with unresolved items first. Readiness methodology and destinations are unchanged.
- Owning files: `ResearchV8Connected.tsx` and `research-v8-connected.module.css`. Updated the five enhancement QA scripts that depended on the former disclosure controls. No data-contract changes, dependencies or currency implementation.
- Local verification: lint, typecheck, harness/Research regressions and production build; in-app Chromium at 1280, 768, 375 and 320px. Verified document/panel bounds, 44px header actions, picker input alignment within 1px, empty search without selection changes, MSFT/MAYBANK selection with retained tab, Escape/Close focus restoration, all-checks access and 22 ticker-specific tool links. Provider refresh returned HTTP 200 for `/api/research/symbol/MAYBANK?market=MY`; browser error/warning log was empty. Fresh mobile/tablet/desktop screenshots inspected against the preceding V8 hierarchy. Browser automation timeouts were recovered using the same tab; they are not passing assertions. Updated standalone browser scripts were not rerun in this follow-up; direct in-app checks supplied the interaction evidence.
- Runtime target: `http://127.0.0.1:3000`, existing workspace dev server retained. This follow-up is a local implementation; no additional commit, push or manual deployment. Unrelated changes remain untouched.

### Execution evidence — Batch 1 (2026-09-12)

- Implemented explicit returned-tier classes, neutral signed deltas, darker shared text tokens, common card/inspector raw formatting, and order-independent outcome target labels.
- `market-calibration.ts:208` selects the first benchmark date on/after the calendar-day target. The label explicitly describes the full horizon dataset target, not the actual benchmark session or filtered sample. Existing parser validation and return statistics remain unchanged; malformed dates rejected upstream stay rejected. Defensive label tests also cover impossible/missing dates that reach the helper.
- Passed: `npm run lint`, `npm run typecheck`, `npm run harness`, `npm run build`, scoped `git diff --check`, and `node scripts/v8-enhancement-qa.mjs`.
- Browser evidence: `.tmp/v8-enhancement/batch1-1789189768937/report.json` and screenshots at 1280/768/375; real local Chromium with captured service responses and deterministic tier/mode/delta variants. All five tiers in both modes, raw-value agreement, tier/accent contrast, date edge cases and document overflow passed; no console errors or unexpected failed requests. Mobile screenshot inspected. These are local checks, not deployment proof.
- Local target: `http://127.0.0.1:3000`; task-owned dev server left running for following batches. Existing unrelated V6/V7 work and untracked V8 exploration files preserved.
- GitNexus incremental refresh failed on an inconsistent FTS index; current source and targeted searches supplied ownership evidence instead. No index repair or unrelated configuration changes performed.

### Execution evidence — Batch 2 (2026-09-12)

- Batch 1 pushed and independently confirmed at `fee3438` on `origin/main`.
- Research now owns ticker/tab in the URL (push security, replace tab), preserves other parameters, handles Back/Forward and unknown selections, and throttles focus/visibility revalidation to five seconds. Revalidation retains saved records on failure and does not change navigation or selection.
- Passed full lint after correcting declaration ordering via targeted lint, typecheck, harness, production build and `node scripts/v8-continuity-qa.mjs`. Browser checks at 1280/768/375 covered URL/reload/history, tab continuity, unrelated parameters, simulated editor-save server response on return, failed refresh retention, unknown ticker and overflow. No live research writes were performed; actual persisted editor saving was not changed by this batch.
- Evidence: `.tmp/v8-enhancement/batch2-1789190106207/` plus the final rerun reported by the script. Local server remains `http://127.0.0.1:3000`; deployment is unverified.

### Execution evidence — Batch 3 (2026-09-12)

- Batch 2 pushed and remotely confirmed at `2845cc9`. Added shared bounded read recovery, incremental archive status/retention, explicit retries, same-security provider retention and a pinned in-memory scenario baseline during refresh. Cross-tab ownership follows in Batch 4.
- Passed lint, typecheck, harness, production build, scoped diff check and `node scripts/v8-loading-qa.mjs`. Evidence: `.tmp/v8-enhancement/batch3-1789190580819/report.json`.
- Direct helper tests cover retry limit, HTTP non-retry conditions, malformed JSON, operation deadline and cancellation. Chromium at 1280 covers held responses, mode/ticker switches, successful retry, invalid payload, one failed/one pending/one loaded archive record, incremental completion, provider refresh and failure retention. Provider requests used captured valid responses; no user records were mutated. Standard viewport coverage from preceding batches is retained; this batch changes async behaviour, not layout.
- Replay API returns no top-level configuration identity in a snapshot. Existing server query filters own market/mode/source matching; the UI validates the index identity, request ownership and snapshot date without inventing an API field.

### Execution evidence — Batch 4 (2026-09-12)

- Batch 3 pushed and remotely confirmed at `0a4f0f4`.
- Lifted scenario assumptions/full baseline and History controls to Market page state; Research range to page state and selected date to the security owner. Tabs can unmount without erasing those values. Configuration/reload resets and replay suspension/restoration follow the reset matrix.
- Desktop inspector remains non-modal and sticky with focus retained on its trigger, keyboard access and concise live announcement. Mobile modal restores focus; responsive transitions release scroll lock. Runtime QA caught and fixed a scroll jump from the new access control; that control now appears out of document flow on keyboard focus.
- Passed lint, typecheck, harness, production build and `node scripts/v8-investigation-qa.mjs`; final evidence `.tmp/v8-enhancement/batch4-1789191032617/report.json`. Chromium scenarios cover 1280/768/375 inspectors, modal-to-desktop transition, scenario refresh/reset, History tabs/replay round trip/configuration reset, Research chart date/range retention and reload defaults. Inspected fresh mobile/tablet screenshot. Local server remains on port 3000.
- Independent review completed: corrected replay overwriting the current selected point; two refresh/reset findings were withdrawn after confirming the full-page reload contract. Final rerun: `.tmp/v8-enhancement/batch4-1789191196279/report.json`. Browser responses are controlled copies of live reads; provider writes and deployment are not part of this proof.

### Execution evidence — Batch 5 (2026-09-12)

- Batch 4 pushed and remotely confirmed at `99051c0`.
- Main history retains authoritative origin with solid/dashed segments and explicit readout/legend. Pointer, touch and keyboard select a preview; only the explicit snapshot action enters replay. Snapshot availability comes from the archive index; changing preview never changes the current/replay score. Returning restores prior current selection and investigation state, even after a second replay selection.
- Cards and inspector receive all loaded grouped archive segments and render isolated observations as points; missing snapshots/components break the path. Demo chart confirmation remains separate from connected preview semantics.
- Passed lint, typecheck, harness, production build, scoped diff check, and `node scripts/v8-history-qa.mjs`. Evidence: `.tmp/v8-enhancement/batch5-1789191465977/report.json` plus fresh screenshots at 1280/768/375. Tests use controlled observed/reconstructed records, missing replay, two separated raw-history points, keyboard/mouse/touch input, and two replay selections followed by return. No page errors or document overflow. Updated prior investigation QA to delegate replay availability tests to this script.
- Independent review approved with zero findings. Local server remains on port 3000; deployment unverified.

### Execution evidence — Batch 6 (2026-09-12)

- Batch 5 pushed and remotely confirmed at `9646bd9`.
- Added selected-security identity/status/edit action ahead of a collapsed searchable saved-security section, with bounded expanded list height. Search/filter changes never change selection. Empty/error states remain discoverable outside the collapsed list.
- Policy readiness explicitly requires the existing Research assessment and retains the ticker-specific policy destination; no assessment/compliance result is fabricated.
- Passed lint, typecheck, harness, production build, scoped diff check and `node scripts/v8-hierarchy-qa.mjs`. Evidence: `.tmp/v8-enhancement/batch6-1789191821325/report.json` and 1280/768/375 screenshots. Tested 3, 10 and 35 records, stable collapsed research position, no-match/market filtering, keyboard expansion, selection and actual existing policy workspace rendering. Fresh mobile screenshot inspected.
- Updated continuity/loading/investigation scripts to open the new selector before choosing a security; reran those scenarios to protect earlier batches. Controlled QA records are response fixtures, not saved user data. Local server remains port 3000; deployment unverified.


### Execution evidence — Batch 7 (2026-09-12)

- Batch 6 pushed and remotely confirmed at `8ad6d6b`.
- Simplified primary warning copy and collapsed technical details while keeping the first material quality/provider warning, stale/missing counts, neutral reserve accounting and currency caveat visible. Raised small metadata to 12px, common controls and tools links to 44px, and enabled wrapping without breaking mode labels.
- Changed `MarketV8Coverage.tsx`, `MarketV8ConnectedPanels.tsx`, `ResearchV8Connected.tsx` and their five existing Market/Research CSS modules; added `scripts/v8-polish-qa.mjs`. No dependencies, scoring changes, persistence changes or currency implementation.
- Passed full lint, typecheck, harness (including Research regressions), production build and scoped diff checks. Existing harness large-file warnings are informational. The six earlier batch scripts also passed after the shared presentation changes, protecting navigation, request ownership, retained state, provenance and selector behaviour.
- Final browser evidence: `.tmp/v8-enhancement/batch7-1789192690295/report.json` and screenshots. Local Chromium checked both connected routes at 320, 375, 390, 768, 1024, 1280 and 1440px, all investigation tabs, expanded warnings/saved selector/tools, 12px metadata, 44px controls, and no document overflow or unexpected console/request failures. Tested 200% document zoom/reflow; browser-chrome zoom preferences were not separately tested. Fresh mobile and zoom screenshots visually inspected; visual verdict passed.
- Responsive checks used live local GET responses; separate controlled warning variants verified that material limitations remain visible when details are collapsed. Earlier edge-case suites use captured/controlled responses. No live saved Research mutations were performed; persisted editor saving and deployed provider behaviour are not newly proven here.
- Independent review findings were resolved: primary quality warning visibility, provider warning visibility, mobile checkbox height and tool-link height. Final re-review reported no remaining actionable findings.
- Local target remains `http://127.0.0.1:3000`; the task-owned development server is left running. Unrelated modified/untracked V6/V7 and V8 exploration work is preserved. No manual deployment; remote CI/deployment and production runtime remain unverified.
- Delivery uses seven separate scoped commits. Earlier batches: `fee3438`, `2845cc9`, `0a4f0f4`, `99051c0`, `9646bd9`, `8ad6d6b`. This evidence belongs to the final `feat(v8): improve warning clarity and touch readability` commit; its resulting hash and remote confirmation are reported at handoff.

Select the risk lane from actual scope under AGENTS.md and [TESTING.md](TESTING.md); batch grouping does not lower risk. Shared routes, responsive, async and state changes require the applicable standard checks and affected browser proof. Escalate for contract or other higher-risk changes. Use deterministic edge-case tests for behavioural logic and direct browser/request evidence for interaction claims; static checks alone do not prove them.

Use required lint, typecheck, harness and build checks as applicable under those owning policies. Do not assume older V6/V7 QA scripts cover V8 routes without checking their targets. Use one verified workspace server/session, report the tested URL, role/data conditions and whether it remains running. Consolidate responsive/visual checks according to the repo Visual QA Contract.

At each batch handoff record:

- Completed IDs and remaining acceptance gaps.
- Changed files and any shared consumers affected.
- Tests/commands, browser scenarios and evidence locations; distinguish simulated from live provider proof.
- Pre-existing failures, blockers, implementation prerequisites resolved and any scoped decisions.
- Delivery state separately: local, committed, pushed or deployed; never infer one from another.

Mark a batch complete only when its required checks pass and its acceptance criteria are proven or a specific blocking gap is reported without claiming completion. The seven UI batches complete the UI scope; V8-16 remains explicitly deferred.
