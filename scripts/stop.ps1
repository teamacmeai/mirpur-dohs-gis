[CmdletBinding()]
param(
    [switch]$RemoveData,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')

Push-Location $RepoRoot
try {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw "Docker CLI was not found. Install and start Docker Desktop, then retry."
    }

    if ($RemoveData) {
        if ($DryRun) {
            Write-Host "[DryRun] Would prompt user to type DELETE before removing containers and volumes."
            Write-Host "[DryRun] Would run: docker compose down -v"
            return
        }
        Write-Host "WARNING: This will permanently delete the PostgreSQL database volume and all stored data."
        $confirm = Read-Host "Type DELETE to confirm"
        if ($confirm -cne 'DELETE') {
            Write-Host "Aborted. No data was removed."
            return
        }
        docker compose down -v
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to stop containers and remove volumes."
        }
        Write-Host "Application stopped and data volumes removed."
    } else {
        if ($DryRun) {
            Write-Host "[DryRun] Would run: docker compose down"
            return
        }
        docker compose down
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to stop containers."
        }
        Write-Host "Application stopped. Database data was preserved."
    }
} finally {
    Pop-Location
}
