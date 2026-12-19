$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$outRoot = Join-Path $repoRoot ".tmp\research-tests"
$runId = "$PID-$([guid]::NewGuid().ToString('N'))"
$outDir = Join-Path $outRoot $runId

New-Item -ItemType Directory -Force -Path $outDir | Out-Null

Push-Location $repoRoot
try {
    npx tsc --rewriteRelativeImportExtensions --target ES2022 --module CommonJS --moduleResolution node --esModuleInterop --skipLibCheck --strict --types node,next --rootDir . --outDir $outDir --noEmit false scripts/harness/research-regression.ts src/lib/market-alerts.ts src/lib/market-research-handoff.ts src/lib/portfolio/holdings.ts src/lib/research/calendar.ts src/lib/research/calendar-input.ts src/lib/research/calendar-response.ts src/lib/research/calendar-state.ts src/lib/research/discover-v9.ts src/lib/research/document-evidence.ts src/lib/research/notification-delivery.ts src/lib/research/alerts.ts src/lib/research/benchmark.ts src/lib/research/comparison.ts src/lib/research/decision.ts src/lib/research/decision-packet.ts src/lib/research/discovery-filters.ts src/lib/research/discovery-workspace.ts src/lib/research/discovery-history.ts src/lib/research/discovery-opportunity.ts src/lib/research/discovery-quality.ts src/lib/research/discovery-ranking.ts src/lib/research/discovery-score.ts src/lib/research/discovery-sectors.ts src/lib/research/input.ts src/lib/research/institutional-ownership.ts src/lib/research/outcome-analytics.ts src/lib/research/peer-benchmark.ts src/lib/research/picker.ts src/lib/research/picker-presets.ts src/lib/research/portfolio-analytics.ts src/lib/research/position-plan.ts src/lib/research/records.ts src/lib/research/sec-edgar.ts src/lib/research/sec-filings.ts src/lib/research/since-last-visit.ts src/lib/research/since-last-visit-input.ts src/lib/research/snapshot-input.ts src/lib/research/technical-outlook.ts src/lib/research/technical-series.ts src/lib/research/technicals.ts src/lib/research/url-state.ts src/lib/research/valuation.ts src/lib/research/yahoo-fundamentals.ts src/lib/research/yahoo-research.ts src/lib/types/market-replay.ts src/lib/types/portfolio-holdings.ts src/lib/types/research.ts src/lib/types/research-alert.ts src/lib/types/research-calendar.ts src/lib/types/research-discovery.ts src/lib/types/research-snapshot.ts src/lib/types/signal-v2.ts src/lib/types/source-health.ts
    if ($LASTEXITCODE -ne 0) { throw "TypeScript compilation failed with exit code $LASTEXITCODE" }

    $compiledEntry = Join-Path $outDir "scripts\harness\research-regression.js"
    node $compiledEntry
    if ($LASTEXITCODE -ne 0) { throw "Research regression failed with exit code $LASTEXITCODE" }

    node scripts/harness/research-read-regression.mjs
    if ($LASTEXITCODE -ne 0) { throw "Research read regression failed with exit code $LASTEXITCODE" }

    node scripts/harness/policy-meetings-regression.mjs
    if ($LASTEXITCODE -ne 0) { throw "Policy meeting year-rollover regression failed with exit code $LASTEXITCODE" }

    node scripts/harness/us-macro-schedule-regression.mjs
    if ($LASTEXITCODE -ne 0) { throw "US economic calendar regression failed with exit code $LASTEXITCODE" }

    node scripts/harness/since-review-regression.mjs
    if ($LASTEXITCODE -ne 0) { throw "Since your review regression failed with exit code $LASTEXITCODE" }

    node scripts/harness/research-depth-regression.mjs
    if ($LASTEXITCODE -ne 0) { throw "Research depth regression failed with exit code $LASTEXITCODE" }

    node scripts/harness/sec-class-shares-regression.mjs
    if ($LASTEXITCODE -ne 0) { throw "SEC class share regression failed with exit code $LASTEXITCODE" }

    node scripts/research-memory-phase9-check.mjs
    if ($LASTEXITCODE -ne 0) { throw "Valuation scenario regression failed with exit code $LASTEXITCODE" }

    node scripts/harness/discover-scan-storage-regression.mjs
    if ($LASTEXITCODE -ne 0) { throw "Discover scan storage regression failed with exit code $LASTEXITCODE" }

    node scripts/harness/discovery-scan-regression.mjs
    if ($LASTEXITCODE -ne 0) { throw "Discover scan regression failed with exit code $LASTEXITCODE" }
}
finally {
    Pop-Location
    if (Test-Path $outDir) { Remove-Item -LiteralPath $outDir -Recurse -Force }
}
