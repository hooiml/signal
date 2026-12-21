# PR-22 · Can Research show prices after earnings?

**Decision, 5 December 2026.** The comparison is feasible for the two verified US releases below. Hold a general read-only Research rollout. Signal can retrieve comparable daily prices and chart provenance where Yahoo supplies it. The earnings ticket still has no source for verified historical publication times, and historical exchange schedules and price coverage must be checked for each eligible listing and release. The two examples establish neither broader US coverage nor Malaysia coverage.

## What Signal reads today

| Reader | Source and data | What it establishes |
| --- | --- | --- |
| Research earnings ticket → Discover Calendar | The ticket posts the selected market and ticker to `/api/research/calendar?range=30&type=earnings&market=…&ticker=…`. The Calendar service scans upcoming Nasdaq dates for eligible US symbols. It retains a date, a timing bucket and optional fiscal quarter and EPS forecast. The ticket picks the earliest matching event and opens Calendar on that date. | A scheduled estimate. The timing bucket, forecast and passage of the date do not verify publication. An empty result and a provider failure already have different displays. [Ticket](../src/components/shared/ResearchEarningsTicket.tsx) · [Selection](../src/lib/research/earnings-ticket.ts) · [Calendar service](../src/lib/research/calendar.ts) · [Nasdaq reader](../src/lib/research/catalysts.ts) |
| SEC filing discovery | EDGAR submissions yield issuer, form, accession, filing date, reporting period and document link. The parser does not retain an actual earnings publication timestamp. | A filing can corroborate the issuer, results and period. Even an exact EDGAR acceptance time can follow an earlier public release. [SEC reader](../src/lib/research/sec-filings.ts) |
| Research chart | `GET /api/research/chart/[symbol]?market=US` calls `fetchYahooResearchChart(symbol, 'US', '5y')`. It pairs daily OHLC fields by timestamp, omits incomplete bars and uses the UTC date and regular `quote.close` field. The chart includes provider currency, exchange time zone, evidence for a matching latest regular session and dated split coverage when available. | Split coverage requires a valid split map on a split-enabled request and applies within the dates of the returned closes. Direct session evidence is limited to the latest matching candle whose provider observation reaches its regular-session end. A current quote, its observation time, `fetchedAt` and an adjusted close are separate inputs. A missing bar alone cannot identify a holiday. [Chart route](../src/app/api/research/chart/%5Bsymbol%5D/route.ts) · [Yahoo adapter](../src/lib/research/yahoo-research.ts) |
| US benchmark | Research uses VOO, the Vanguard S&P 500 ETF. Its existing one-year comparison can select adjusted prices and applies longer-window coverage rules. | Reuse the benchmark identity and daily chart adapter. Compute the event window separately from both the one-year comparison and PR-41's saved-decision date alignment. [Benchmark](../src/lib/research/benchmark.ts) · [Decision conventions](../src/lib/research/outcome-analytics.ts) |

V9 Research shows the ticket for covered equities and an explicit coverage note for Malaysia equities. Following the ticket into Discover Calendar triggers another read of the same scoped service. It cannot independently confirm a release. The general Calendar can also show an upcoming catalyst from a Discover scan. [V9 Research](../src/components/v9/V9ResearchView.tsx) · [Discover Calendar](../src/components/shared/ResearchCalendar.tsx) · [Calendar route](../src/app/api/research/calendar/route.ts)

## Two verified releases

| US listing and actual reporting period | Public release time | Evidence and certainty |
| --- | --- | --- |
| AAPL · Apple fiscal Q2 ended 29 March 2025 | Thu 1 May 2025, **16:30 EDT** (20:30 UTC), after the 16:00 close | Apple's dated results identify the period and diluted EPS of $1.65. Its release distributed via Business Wire carries the publication minute. EDGAR accepted the Item 2.02 filing with the earnings exhibit at 16:30:21 EDT. The separate conference call was later. [Apple results](https://www.apple.com/newsroom/2025/05/apple-reports-second-quarter-results/) · [Timestamped wire copy](https://kvoa.marketminute.com/article/bizwire-2025-5-1-apple-reports-second-quarter-results) · [SEC filing](https://www.sec.gov/Archives/edgar/data/320193/000032019325000055/0000320193-25-000055-index.htm) |
| XOM · Exxon Mobil Q1 2025 | Fri 2 May 2025, **06:30 EDT** (10:30 UTC), before the 09:30 open | The issuer timestamps its actual results at 05:30 CDT and reports diluted earnings of $1.76 per share. The exchange's copy of the release independently displays the same publication minute in Eastern time. [ExxonMobil results](https://investor.exxonmobil.com/company-information/press-releases/detail/1184/exxonmobil-announces-first-quarter-2025-results) · [Nasdaq wire copy](https://www.nasdaq.com/press-release/exxonmobil-announces-first-quarter-2025-results-2025-05-02) |

Both releases occurred between the same Thursday close and Friday open. VOO provides a broad US equity comparison in USD for both listings. All three provider series reported USD and `America/New_York`. The exchange calendar and regular hours establish the expected sessions independently of the bars. [NYSE 2025 calendar](https://www.nyse.com/publicdocs/ICE_NYSE_2025_Yearly_Trading_Calendar.pdf) · [Exchange hours](https://www.nyse.com/trade/hours-calendars) · [Vanguard fund profile](https://investor.vanguard.com/investment-products/etfs/profile/voo)

### Observed regular-session closes (USD per share)

| Session | Exchange date | AAPL | XOM | VOO |
| --- | --- | ---: | ---: | ---: |
| Common reference | Thu 2025-05-01 | 213.32 | 105.78 | 513.35 |
| First | Fri 2025-05-02 | 205.35 | 106.21 | 520.71 |
| Second | Mon 2025-05-05 | 198.89 | 103.27 | 517.99 |
| Third | Tue 2025-05-06 | 198.51 | 104.71 | 513.58 |
| Fourth | Wed 2025-05-07 | 196.25 | 104.61 | 515.90 |
| Fifth | Thu 2025-05-08 | 197.49 | 106.07 | 519.34 |

| Price-only return from the 1 May close | Through first close, 2 May | Through fifth close, 8 May |
| --- | ---: | ---: |
| AAPL | −3.74% | −7.42% |
| XOM | +0.41% | +0.27% |
| VOO | +1.43% | +1.17% |

**Reproduction.** At baseline `80f82ea`, the live five-year adapter returned one daily point for every date above for each symbol. A second, fixed-window read of the same provider reproduced all 18 closes and returned no dividend or split entries in the window. To repeat, match each timestamp by index to `indicators.quote[0].close` in the linked responses. Compute each return as `100 × (endpoint close / reference close − 1)` before rounding. The fixed-window read checks the adapter mapping against Yahoo's payload. Both reads share one price source. [AAPL daily bars](https://query1.finance.yahoo.com/v8/finance/chart/AAPL?interval=1d&period1=1746057600&period2=1746748800&events=div%2Csplits) · [XOM daily bars](https://query1.finance.yahoo.com/v8/finance/chart/XOM?interval=1d&period1=1746057600&period2=1746748800&events=div%2Csplits) · [VOO daily bars](https://query1.finance.yahoo.com/v8/finance/chart/VOO?interval=1d&period1=1746057600&period2=1746748800&events=div%2Csplits)

These returns exclude dividends, reinvestment, fees and FX. The two windows overlap, so the benchmark observations are shared. The numbers describe price movement after publication. They cannot establish how much of it earnings caused. A beat/miss label would require comparable consensus evidence captured before the release.

## Eligibility for a read-only Research view

1. **Confirm the release.** Match issuer, market, ticker and fiscal period to actual results. Retain the official results link, the timestamp source, timezone and precision. Withhold timing-dependent comparisons for forecasts, date-only releases, conflicting times, or a filing timestamp with uncertain earlier publication. Keep the existing upcoming ticket's unconfirmed-date wording.
2. **Choose the dates before reading prices.** Use the listing's historical exchange schedule, including daylight saving, holidays, exceptional closures and early closes. The reference is the last completed regular close before publication. For a before-open release, session one is that day's session. For an after-close, weekend or holiday release, it is the next regular session. Count five scheduled sessions inclusively from session one. For intraday publication or an ambiguous opening/closing auction boundary, withhold the daily-bar comparison. Daily bars cannot isolate the pre-release part of such a session.
3. **Validate the pair.** Require the expected stock and comparable benchmark, matching trading dates and currency, confirmed completed closes and a consistent price basis across the window. Withhold an affected horizon for an invalid or missing required close, ambiguous duplicate, unsupported benchmark or unresolved split basis. Never advance to the next available bar to fill a gap. A missing reference invalidates both horizons. The samples support US equities against VOO. A Malaysian chart or KLCI alias alone supplies no verified Malaysian earnings event.
4. **Report each horizon separately.** Before the session closes, label it pending and give its expected date. Once it has closed, missing or unconfirmed stock or benchmark data means unavailable, with the affected symbol and date. For example, after the 2 May close a verified first-session pair can be shown while 8 May is pending. After the 8 May close, a missing VOO close on that date would withhold only the fifth-session pair. Preserve actual price dates, source links and the price-only label whenever a pair is shown.

The remaining implementation gate is a repeatable source for the release timestamp and a way to validate these session and price fields for the supported universe. Saved questions, reminders and written assessments remain demand-gated under V9-E31.
