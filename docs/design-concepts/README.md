# Signal V9 Design Concepts

Signal opens the V9 workspace at `/v9`. Its default view is Market Pulse. The older
`?view=home` link also opens Market Pulse. For UI work, start with the
[workspace component](../../src/components/v9/V9Workspace.tsx) and its
[stylesheet](../../src/components/v9/v9-workspace.module.css). The [route guide](../ARCHITECTURE.md#user-facing-routes)
describes the available views, and [`docs/V9_ENHANCEMENT_ROADMAP.md`](../V9_ENHANCEMENT_ROADMAP.md)
tracks the prioritized V9 enhancements and refinements. The HTML prototypes below record earlier design decisions.

## Current workspace

Market Pulse pairs a segmented score gauge with the trend chart and an input breakdown.
The arc follows the selected Momentum or Contrarian interpretation. The VIX scenario
uses the current signal and leaves its saved score unchanged. Index moves and historical
outcomes are separate from the assessment. Index moves and headlines follow the
indicators. CNN Fear & Greed sits beside the cross-market checks and does not affect the score.

V9 uses a mint logo and a high-contrast neutral selection for the active workspace,
market and interpretation. The sidebar links to Watchlist and Compare stocks within
Research. The compact menu offers the same destinations on phones.
The illustrations in `public/v9-art` are decorative. The metric determines the
engraving, including the distinction between scaled FX volatility and a US VIX fallback.
Unavailable readings and narrow phone layouts omit the engravings.
Score history always shows daily values. The optional trailing average uses a
window matched to the selected range. The model information explains observed
and reconstructed readings, while the chart key follows the interpretation lens.
Expand **History and comparison details** in the 1M or 3M recorded view to see
turning points and replay their snapshots. Each shows the score change and the
leading indicator’s contribution change separately. The evidence control shows input count and weight together.
Green and red distinguish directional data, while amber flags incomplete coverage.
Score history uses neutral slate axes. The daily curve changes colour at the
gauge boundaries. In Momentum, scores below 40 are red, 40–64 are amber and
65 or above are mint. Contrarian reverses the low and high colours. The selected
value, marker and key use the same colours. The dashed average stays neutral
and the blue benchmark sits above the fading fill. Reconstructed observations
retain their dash pattern. CNN Fear & Greed uses its own reported ratings for
the historical line and remains outside the score. The put/call chart
plots archived ratios with a dashed neutral guide at 0.90. AAII charts each
dated weekly survey once and shades 32–38% bullish as the neutral range.
The mini charts show the change across the displayed window for comparable
raw values. The descriptions retain the first and last ratios and the two
latest survey readings. Both lines curve through the recorded points
without overshooting them. The signed score points measure score impact.
Source details identify model versions. Outcomes compare rounded up rates in
percentage points with the all-score baseline. Discover uses continuous indigo meters for
scores, slate for scan coverage and a mint underline for the selected tab.

In Stock Research the price marker tracks the latest observation. The price
badge and closing decline exclude provisional readings. Peer overlays use a percentage axis with
a zero reference. In Annual Financials, hover, focus or tap a fiscal year to
inspect its values. The chart data table remains available for exact comparisons.
Sidebar sparklines mark the last close and use the change from the first
displayed close. The percentage alongside them remains the daily change.

The Market Pulse badges show whether an input agrees with the reading and name
its own tier. The contribution below the chart uses the neutral baseline of 50.
The daily brief and inline summary share the score, comparable changes, index
moves and evidence limits. Small screens keep all Discover tabs visible and
condense completed scans. Research Assessment pairs reported figures with
year-over-year changes and keeps explanations in Evidence details. Empty
portfolios offer a CSV import before showing any research readiness results.

On first load, placeholders follow the layout of the incoming data. A matching
saved market reading remains visible with its timestamp while the live check runs.

Discover, Stock Research, Portfolio, Watchlist, Learn and the workspace dialogs
share light and dark themes. The desktop sidebar pairs up to eight saved listings
with quotes and recent closes when available. Symbols without a local mark use
initials. Mobile keeps the Signal home action and moves secondary pages into More.

In Discover, name what a count measures and what the denominator represents.
The scan counts stocks with complete financial inputs. Each stock shows trading
checks separately from warnings. The coverage filter combines both kinds of checks.
Keep missing and estimated evidence visible in lists, Preview and comparisons.
Use a visible label that stays above a named filter's input after typing.

Stock Research
pairs the price with the assessment, aligns volume with price history and compares
reported levels with the current price. Portfolio and Watchlist show coverage next
to exposure and review information. Market Pulse keeps Scenarios and Copy Market
Brief beside the assessment, with separate views for calibration and replay.

## Archived Versions

| Version | File | Summary |
| :--- | :--- | :--- |
| **v9.0** | [`signal-v9.0-flagship.html`](./signal-v9.0-flagship.html) | Frozen flagship baseline introducing elevated surfaces, ambient posture lighting, luminous semi-circle arc gauge, smooth gradient area charts, brand ticker squircles, Discover & Compare, and Quick-Peek drawer. |
| **v9.0.1** | [`signal-v9.0.1-flagship.html`](./signal-v9.0.1-flagship.html) | Complete V9 design specification: WCAG AA/AAA text contrast overhaul (Light & Dark), softened Calm Monochrome chrome (zero OLED glare), hairline-divided lists replacing nested boxes, live `Momentum`/`Contrarian` + `Include Social` + Partial Data (`65%`) states, Chart Review Pins + click-to-measure range, Financials `Quality` tab (share count/buybacks, cash-vs-debt cushion, 5Y P/E range), collapsible Decision Journal, Portfolio `USD`/`MYR` toggle, top-bar Alerts popover & unified Settings drawer, and `0px`-overflow `390px` mobile layouts with stacked bottom-nav icons. |

## Rollout history

1. **Phase 1 (Merged in PR #68):** Archived `v9.0` + `v9.0.1` specs; upgraded V8 tokens to `v9.0.1` Calm Monochrome + WCAG AA/AAA contrast; added `⌘K` Quick Jump palette; upgraded Market Hero with luminous semi-circle arc gauge, ambient posture lighting, 3-column Latest Market Brief grid, segmented coverage bar, hover-scrubbing score chart, and local What-If VIX Stress Test.
2. **Phase 2 (`feat/v9-main-workspace`):** Live-data V9.0.1 Flagship Workspace at `/v9` (set as the default route for `/`), featuring the collapsible desktop sidebar, mobile icon-over-text bottom navigation, Morning Briefing Home hub (live US/MY pulse cards, Daily Brief, Today’s Focus, Watchlist Pulse, saved portfolio summary), Market Pulse, Portfolio, Discover, and Stock Research (interactive hover-scrub SVG price chart, key metrics, Target Entry Guardrail, inline guest notes, and annual financials). Classic `/main-v8` and `/research-v8` remain intact alongside `/v9`.

### Quick jump actions

Open Quick jump with Ctrl+K or Cmd+K in V9. Enter `compare AAPL MSFT` to open
Research Compare. Saved and recently visited listings supply market matches.
If several pairs match, choose the intended pair with the arrow keys and Enter,
or specify markets directly (for example, `compare US:DUAL MY:DUAL`). For an
unrecognized listing, four-digit codes and .KL symbols default to MY, and
other symbols default to US. Incomplete commands still use ordinary search.

`due` opens the Watchlist due-this-week filter. Guest bookmarks have no review
schedule. `unpriced` shows only holdings without a usable market value, with
the existing quote evidence per position. `stress` opens the factor stress
test in What-if & Scenarios. These routes survive reload and browser history.
Commands navigate without changing saved research, holdings or scenarios.

Run `node scripts/v9-pr7-qa.mjs palette-owner palette-guest` against a local
server with `SIGNAL_QA_URL` for the owner and guest browser fixture matrix.
