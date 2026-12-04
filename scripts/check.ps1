# 本地一键检查。代码未落地时自动跳过对应部分。
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$failed = $false

if (Test-Path "backend/pyproject.toml") {
    Push-Location backend

    Write-Host "== ruff ==" -ForegroundColor Cyan
    python -m ruff check app tests
    if ($LASTEXITCODE -ne 0) { $failed = $true }

    Write-Host "== pytest ==" -ForegroundColor Cyan
    python -m pytest -q
    if ($LASTEXITCODE -ne 0) { $failed = $true }

    if (Test-Path "app/data/validate.py") {
        Write-Host "== data validate ==" -ForegroundColor Cyan
        python -m app.data.validate
        if ($LASTEXITCODE -ne 0) { $failed = $true }
    }

    Pop-Location
} else {
    Write-Host "backend not ready; skip" -ForegroundColor Yellow
}

if (Test-Path "frontend/package.json") {
    Write-Host "== tsc ==" -ForegroundColor Cyan
    pnpm -C frontend exec tsc --noEmit
    if ($LASTEXITCODE -ne 0) { $failed = $true }
} else {
    Write-Host "frontend not ready; skip" -ForegroundColor Yellow
}

if ($failed) {
    Write-Host "CHECK FAILED" -ForegroundColor Red
    exit 1
}
Write-Host "CHECK OK" -ForegroundColor Green
