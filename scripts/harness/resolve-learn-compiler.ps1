param ([Parameter(Mandatory = $true)][string]$RepoRoot)

$modules = Join-Path $RepoRoot "node_modules"
$compiler = Join-Path $modules "typescript\bin\tsc"
$installHint = "Run npm ci in '$RepoRoot' to install Signal Learn dependencies."
$requiredFiles = @($compiler, (Join-Path $modules "@types\node\index.d.ts"), (Join-Path $modules "next\index.d.ts"))

foreach ($file in $requiredFiles) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "Missing local dependency '$file'. $installHint"
    }
}

# A partial install can contain the launcher but lack the compiler it loads.
& {
    $ErrorActionPreference = "Continue"
    node $compiler --version 2>$null | Out-Null
}
if ($LASTEXITCODE -ne 0) {
    throw "Local TypeScript compiler could not start. $installHint"
}

$compiler
