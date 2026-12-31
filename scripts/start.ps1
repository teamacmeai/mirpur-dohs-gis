<#
Prerequisites before using -Lan:
  1. Set the Wi-Fi/Ethernet network profile to Private (Settings -> Network & internet).
  2. Allow inbound TCP on the app port (default 3000) in Windows Firewall (Admin PowerShell):
     New-NetFirewallRule -DisplayName "Mirpur DOHS GIS (LAN)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
  3. Ensure client devices are on the same local subnet (ignore virtual WSL/Hyper-V adapters).
#>
[CmdletBinding()]
param(
    [switch]$Lan,
    [switch]$NoBuild,
    [int]$Port = 0,
    [string]$CreateAdmin = "",
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

function New-RandomHex {
    param([int]$ByteCount = 32)
    $bytes = New-Object byte[] $ByteCount
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

function Get-EnvValue {
    param(
        [string]$Path,
        [string]$Key,
        [string]$Default = ""
    )
    if (-not (Test-Path -LiteralPath $Path)) {
        return $Default
    }
    foreach ($line in Get-Content -LiteralPath $Path) {
        if ($line -match "^\s*#") { continue }
        if ($line -match ("^\s*" + [regex]::Escape($Key) + "=(.*)$")) {
            return $Matches[1].Trim()
        }
    }
    return $Default
}

function Get-LanIPv4Addresses {
    $ips = @()
    if (Get-Command Get-NetIPAddress -ErrorAction SilentlyContinue) {
        $addrs = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object {
                $_.IPAddress -ne '127.0.0.1' -and
                $_.IPAddress -notlike '169.254.*' -and
                $_.PrefixOrigin -ne 'WellKnown'
            }
        foreach ($a in $addrs) {
            if ($ips -notcontains $a.IPAddress) {
                $ips += $a.IPAddress
            }
        }
    }
    return $ips
}

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$EnvFile = Join-Path $RepoRoot '.env'
$EnvExample = Join-Path $RepoRoot '.env.example'

Push-Location $RepoRoot
try {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw "Docker CLI was not found. Install and start Docker Desktop, then retry."
    }

    if ($DryRun) {
        Write-Host "[DryRun] Would verify Docker daemon with: docker info"
    } else {
        docker info *> $null
        if ($LASTEXITCODE -ne 0) {
            throw "Docker daemon is not running. Start Docker Desktop and wait until it is ready."
        }
    }

    if (-not (Test-Path -LiteralPath $EnvFile)) {
        if (-not (Test-Path -LiteralPath $EnvExample)) {
            throw "Missing .env.example in repository root."
        }
        if ($DryRun) {
            Write-Host "[DryRun] Would create .env from .env.example with randomly generated JWT_SECRET and POSTGRES_PASSWORD (values not printed)."
        } else {
            $dbPass = New-RandomHex -ByteCount 24
            $jwtSecret = New-RandomHex -ByteCount 32
            $content = Get-Content -LiteralPath $EnvExample -Raw
            $content = $content -replace 'POSTGRES_PASSWORD=change-me-in-local-env', ("POSTGRES_PASSWORD=" + $dbPass)
            $content = $content -replace 'change-me-in-local-env', $dbPass
            $content = $content -replace 'JWT_SECRET=dev-insecure-change-me', ("JWT_SECRET=" + $jwtSecret)
            Set-Content -LiteralPath $EnvFile -Value $content -Encoding ASCII -NoNewline
            Write-Host "Created .env from .env.example with generated secrets (values hidden)."
        }
    } else {
        $rawEnv = Get-Content -LiteralPath $EnvFile -Raw
        if ($rawEnv -match 'change-me-in-local-env' -or $rawEnv -match 'dev-insecure-change-me') {
            throw "Placeholder secrets found in .env. Replace POSTGRES_PASSWORD, DATABASE_URL, and JWT_SECRET before starting."
        }
    }

    $effectivePort = if ($Port -gt 0) { "$Port" } else { Get-EnvValue -Path $EnvFile -Key 'APP_PORT' -Default '3000' }
    if ($Port -gt 0) {
        $env:APP_PORT = $effectivePort
    }

    if ($Lan) {
        $env:APP_BIND = '0.0.0.0'
        $env:COOKIE_SECURE = 'false'
        Write-Host "LAN mode enabled for this run: APP_BIND=0.0.0.0, COOKIE_SECURE=false."
    }

    $composeArgs = @('compose', 'up', '-d')
    if (-not $NoBuild) {
        $composeArgs += '--build'
    }

    if ($DryRun) {
        if ($Port -gt 0) {
            Write-Host ("[DryRun] Would set APP_PORT=" + $effectivePort)
        }
        if ($Lan) {
            Write-Host "[DryRun] Would set APP_BIND=0.0.0.0 and COOKIE_SECURE=false for this run"
        }
        Write-Host ("[DryRun] Would run: docker " + ($composeArgs -join ' '))
        Write-Host "[DryRun] Would wait for db, backend, and frontend containers to report healthy."
        Write-Host ("[DryRun] Would print URL: http://localhost:" + $effectivePort)
        if ($Lan) {
            $lanIps = Get-LanIPv4Addresses
            foreach ($ip in $lanIps) {
                Write-Host ("[DryRun] Would print LAN URL: http://" + $ip + ":" + $effectivePort)
            }
        }
        if ($CreateAdmin -ne "") {
            Write-Host ("[DryRun] Would run: docker compose exec backend python -m app.cli create-admin " + $CreateAdmin)
        }
        return
    }

    & docker @composeArgs
    if ($LASTEXITCODE -ne 0) {
        Write-Host "docker compose failed. Recent status:"
        docker compose ps
        throw "Failed to start containers."
    }

    $timeoutSec = 180
    $deadline = (Get-Date).AddSeconds($timeoutSec)
    $required = @('db', 'backend', 'frontend')
    $allHealthy = $false

    Write-Host "Waiting for services to become healthy (timeout ${timeoutSec}s)..."
    while ((Get-Date) -lt $deadline) {
        $allHealthy = $true
        foreach ($svc in $required) {
            $cid = (docker compose ps -q $svc 2>$null)
            if (-not $cid) {
                $allHealthy = $false
                break
            }
            $health = (docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $cid 2>$null)
            if ($health -ne 'healthy') {
                $allHealthy = $false
                break
            }
        }
        if ($allHealthy) { break }
        Start-Sleep -Seconds 3
    }

    if (-not $allHealthy) {
        Write-Host "Timed out waiting for healthy services. Current status:"
        docker compose ps
        Write-Host "Recent backend logs:"
        docker compose logs --tail=30 backend
        throw "Services did not become healthy within ${timeoutSec}s."
    }

    Write-Host ""
    Write-Host ("Application is running at: http://localhost:" + $effectivePort)
    if ($Lan) {
        $lanIps = Get-LanIPv4Addresses
        if ($lanIps.Count -gt 0) {
            Write-Host "LAN URL(s):"
            foreach ($ip in $lanIps) {
                Write-Host ("  http://" + $ip + ":" + $effectivePort)
            }
            Write-Host ""
            Write-Host "LAN checklist (if other devices cannot connect):"
            Write-Host "  1. Use your real Wi-Fi/Ethernet IP (ignore virtual WSL/Hyper-V adapters)."
            Write-Host "  2. Set this PC's network profile to Private in Windows Settings."
            Write-Host ("  3. Allow TCP port " + $effectivePort + " inbound in Windows Firewall (Admin PowerShell):")
            Write-Host ("     New-NetFirewallRule -DisplayName ""Mirpur DOHS GIS (LAN)"" -Direction Inbound -Protocol TCP -LocalPort " + $effectivePort + " -Action Allow -Profile Private")
            Write-Host "  4. Confirm client devices are on the same subnet (no router AP/client isolation)."
        } else {
            Write-Host "LAN mode enabled, but no non-loopback IPv4 address was detected."
        }
    }

    if ($CreateAdmin -ne "") {
        Write-Host ("Creating admin user: " + $CreateAdmin)
        docker compose exec backend python -m app.cli create-admin $CreateAdmin
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to create admin user."
        }
    } else {
        $pgUser = Get-EnvValue -Path $EnvFile -Key 'POSTGRES_USER' -Default 'dohs_app'
        $pgDb = Get-EnvValue -Path $EnvFile -Key 'POSTGRES_DB' -Default 'mirpur_dohs'
        $adminCount = (docker compose exec -T db psql -U $pgUser -d $pgDb -tAc "SELECT count(*) FROM admin_user;" 2>$null)
        if ($adminCount -and $adminCount.Trim() -eq '0') {
            Write-Host ""
            Write-Host "No admin account exists yet. Create the first admin with:"
            Write-Host "  docker compose exec backend python -m app.cli create-admin <username>"
        }
    }
} finally {
    Pop-Location
}
