$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$checks = @("check-learn-v0.2.ps1", "check-learn-v0.3.ps1", "check-learn-v0.4.ps1")
$fixture = Join-Path $repoRoot ".tmp\learn-compiler-$([guid]::NewGuid().ToString('N'))"
$fixtureScripts = Join-Path $fixture "scripts\harness"

function Assert-InstallHint($scenario) {
    foreach ($check in $checks) {
        try {
            & (Join-Path $fixtureScripts $check)
        }
        catch {
            if ($_.Exception.Message -notlike "*Run npm ci in '$fixture'*") { throw }
            continue
        }
        throw "$check accepted $scenario."
    }

    if (Test-Path -LiteralPath (Join-Path $fixture ".tmp")) {
        throw "Learn checks created compilation output for $scenario."
    }
}

Push-Location (Split-Path -Parent $repoRoot)
try {
    foreach ($check in $checks) {
        & (Join-Path $PSScriptRoot $check)
    }

    New-Item -ItemType Directory -Path $fixtureScripts -Force | Out-Null
    foreach ($script in ($checks + "resolve-learn-compiler.ps1")) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $script) -Destination $fixtureScripts
    }
    Assert-InstallHint "a missing install"

    # Copy only the entry points so the launcher is present and its compiler is missing.
    foreach ($entry in @("typescript\bin\tsc", "@types\node\index.d.ts", "next\index.d.ts")) {
        $destination = Join-Path (Join-Path $fixture "node_modules") $entry
        New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path (Join-Path $repoRoot "node_modules") $entry) -Destination $destination
    }
    Assert-InstallHint "a partial install"
    Write-Host "Learn compiler checks passed from outside the worktree, including missing and partial installs."
}
finally {
    Pop-Location
    if (Test-Path -LiteralPath $fixture) {
        $resolvedFixture = (Resolve-Path -LiteralPath $fixture).Path
        if ($resolvedFixture -ne $fixture) { throw "Unexpected Learn fixture path '$resolvedFixture'." }
        Remove-Item -LiteralPath $resolvedFixture -Recurse -Force
    }
}
