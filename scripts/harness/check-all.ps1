$ErrorActionPreference = "Stop"

$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")

Write-Host "Running repo harness checks..."

& (Join-Path $PSScriptRoot "check-docs.ps1")
& (Join-Path $PSScriptRoot "check-commit-message.ps1")
& (Join-Path $PSScriptRoot "generate-repo-map.ps1") -Check
# Runtime-generated files must not make the committed map platform-dependent.
$profileFixture = Join-Path $root ("StartupProfileData-HarnessFixture-" + [guid]::NewGuid().ToString("N"))
try {
    [System.IO.File]::WriteAllText($profileFixture, "Temporary map-invariance fixture.")
    & (Join-Path $PSScriptRoot "generate-repo-map.ps1") -Check
}
finally {
    if (Test-Path -LiteralPath $profileFixture) { Remove-Item -LiteralPath $profileFixture }
}
& (Join-Path $PSScriptRoot "generate-repo-map.ps1") -Check
Write-Host "Map excludes temporary PowerShell startup profile files."
& (Join-Path $PSScriptRoot "check-file-size.ps1")
& (Join-Path $PSScriptRoot "check-learn-compiler.ps1")
node (Join-Path $PSScriptRoot "learn-games-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Learn games regression failed with exit code $LASTEXITCODE" }
& (Join-Path $PSScriptRoot "check-research.ps1")
node (Join-Path $PSScriptRoot "earnings-ticket-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Earnings ticket regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "research-currency-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Research currency regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "owner-access-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Owner access regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "research-provenance-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Research provenance regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "market-request-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Market request regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "signal-intraday-reader-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Intraday timeline regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "v9-market-pulse-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Saved Market Pulse regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "workspace-read-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Workspace read regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "v10-listing-visit-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Listing visit regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "market-assessment-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Market assessment regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "market-social-toggle-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Market social/news toggle regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "market-provenance-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Market provenance regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "market-last-visit-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Market last-visit regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "v81-evidence-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "V8.1 evidence coverage regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "market-brief-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Market brief regression failed with exit code $LASTEXITCODE" }

node (Join-Path $PSScriptRoot "research-trust-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Research trust regression failed with exit code $LASTEXITCODE" }

node (Join-Path $PSScriptRoot "security-search-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Security search regression failed with exit code $LASTEXITCODE" }

node (Join-Path $PSScriptRoot "research-improvements-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Research improvements regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "v9-5-insights-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Portfolio and recorded price regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "v9-9-portfolio-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Portfolio intelligence regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "v9-workflows-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "V9 workflow regression failed with exit code $LASTEXITCODE" }

node (Join-Path $PSScriptRoot "display-clarity-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Display clarity regression failed with exit code $LASTEXITCODE" }

node (Join-Path $PSScriptRoot "research-reading-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Research reading regression failed with exit code $LASTEXITCODE" }

node (Join-Path $PSScriptRoot "market-data-clarity-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Market data clarity regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "guest-workspace-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Guest workspace regression failed with exit code $LASTEXITCODE" }
node (Join-Path $PSScriptRoot "v8-settings-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "V8 settings regression failed with exit code $LASTEXITCODE" }

node (Join-Path $PSScriptRoot "v8-first-visit-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "V8 first-visit regression failed with exit code $LASTEXITCODE" }

node (Join-Path $PSScriptRoot "legacy-routes-regression.mjs")
if ($LASTEXITCODE -ne 0) { throw "Legacy route regression failed with exit code $LASTEXITCODE" }

foreach ($check in @(
    "discover-timeline-regression.mjs",
    "v1011-financial-comparisons.mjs",
    "v1012-pulse-regression.mjs",
    "v1013-brief-review-regression.mjs",
    "v1014-account-exposure-regression.mjs",
    "v1018-earnings-history-regression.mjs",
    "v1019-malaysia-discovery-regression.mjs",
    "v1021-workspace-layout-regression.mjs",
    "../v10-internals-refresh.test.mjs",
    "statement-trend-regression.mjs",
    "v10-score-regime-history-regression.mjs",
    "v1014-portfolio-exposure-regression.mjs",
    "discover-research-origin-regression.mjs",
    "v1017-discovery-filters-regression.mjs",
    "v1019-malaysia-coverage-regression.mjs",
    "v1023-account-valuation-regression.mjs",
    "v1024-portfolio-risk-regression.mjs",
    "v1025-etf-regression.mjs",
    "v1026-financial-health-regression.mjs",
    "v1027-earnings-regression.mjs",
    "v1028-review-file-regression.mjs",
    "v1029-malaysia-inflation-regression.mjs",
    "v1030-discovery-screen-regression.mjs",
    "v1031-filings-regression.mjs",
    "v1032-rebalance-regression.mjs",
    "v1033-regression.mjs",
    "v1034-chart-view-regression.mjs",
    "../v1035-internals.test.mjs",
    "v1036-account-regression.mjs",
    "v1036-bnm-regression.mjs",
    "v1036-malaysia-csv-regression.mjs",
    "v1037-malaysia-trends-regression.mjs",
    "v1038-regimes-regression.mjs",
    "v1039-performance-regression.mjs",
    "v1040-combined-shocks-regression.mjs",
    "v1041-income-regression.mjs",
    "v1042-nport-regression.mjs",
    "v1043-insider-regression.mjs",
    "v1044-financial-quality-regression.mjs",
    "v1045-peer-percentiles.mjs",
    "v1046-journal-regression.mjs",
    "v1047-personal-brief-regression.mjs",
    "v1048-quotes-regression.mjs",
    "v1049-research-regression.mjs",
    "v1050-ideas-regression.mjs",
    "v1051-research-idea-regression.mjs",
    "v1052-rank-consistency.mjs",
    "v1053-almost-matched-regression.mjs",
    "v1054-pullbacks-regression.mjs",
    "v1055-sector-breadth-regression.mjs",
    "v1056-bursa-regression.mjs",
    "v1057-earnings-regression.mjs",
    "v1058-financial-warnings-regression.mjs",
    "v1059-implied-growth.mjs",
    "v1060-trade-offs.mjs",
    "v1061-questions-regression.mjs",
    "v1062-regression.mjs",
    "v1063-regression.mjs",
    "v1064-regression.mjs",
    "v1065-regression.mjs",
    "v1066-regression.mjs",
    "v1067-regression.mjs",
    "v1068-regression.mjs",
    "v1069-regression.mjs",
    "v1070-regression.mjs",
    "v1071-regression.mjs",
    "v1072-regression.mjs",
    "v1073-regression.mjs",
    "v1074-regression.mjs",
    "v1075-regression.mjs",
    "v1076-regression.mjs",
    "v1077-regression.mjs",
    "v1078-regression.mjs",
    "v1079-regression.mjs",
    "v1080-regression.mjs",
    "v1081-regression.mjs",
    "v1082-regression.mjs",
    "v1083-regression.mjs",
    "v1084-regression.mjs",
    "v1085-regression.mjs",
    "v1086-regression.mjs",
    "v1087-regression.mjs",
    "v1088-regression.mjs",
    "v1089-regression.mjs",
    "v1090-regression.mjs",
    "v1091-regression.mjs",
    "v1092-regression.mjs",
    "v1093-regression.mjs",
    "v1094-regression.mjs",
    "v1095-regression.mjs",
    "v1096-regression.mjs",
    "v1097-regression.mjs",
    "v1098-regression.mjs",
    "v1099-regression.mjs",
    "v10100-regression.mjs",
    "v10101-regression.mjs",
    "v10102-regression.mjs",
    "v10103-regression.mjs",
    "v10104-regression.mjs",
    "v10105-regression.mjs",
    "v10106-regression.mjs",
    "v10107-regression.mjs",
    "v10108-regression.mjs",
    "v10109-regression.mjs",
    "v10110-regression.mjs",
    "v10111-regression.mjs",
    "v10112-regression.mjs",
    "v10113-regression.mjs",
    "v10114-regression.mjs",
    "v10115-regression.mjs",
    "v10116-regression.mjs",
    "v10117-regression.mjs",
    "../v10-cold-score.test.mjs"
)) {
    node (Join-Path $PSScriptRoot $check)
    if ($LASTEXITCODE -ne 0) { throw "$check failed with exit code $LASTEXITCODE" }
}

Write-Host "Repo harness checks passed."
