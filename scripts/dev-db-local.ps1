<#
.SYNOPSIS
  Project-local PostgreSQL 19 cluster for development.

.DESCRIPTION
  Creates a self-contained cluster in .devdata/pg (gitignored) using the installed
  PostgreSQL 19 binaries and runs it on port 5440 as the current Windows user.
  Nothing about the existing PostgreSQL services or their data is touched.

  A random password is generated for the cluster superuser, stored in
  .devdata/credentials.txt, and written into backend/.env as DATABASE_URL and
  DATABASE_URL_TEST. Use this when the shared instance's superuser password is
  not available; scripts/setup-db.ps1 remains the option for the shared service.

.EXAMPLE
  .\scripts\dev-db-local.ps1 init
  .\scripts\dev-db-local.ps1 start
  .\scripts\dev-db-local.ps1 status
  .\scripts\dev-db-local.ps1 stop
#>
[CmdletBinding()]
param(
  [ValidateSet('init', 'start', 'stop', 'status')]
  [string]$Action = 'status',

  # 5440, not 5433: the shared PostgreSQL 19 service already owns 5433 on this machine, so an
  # isolated cluster must not claim it (the old default made `start`/`status` probe the service).
  [int]$Port = 5440,
  [string]$Superuser = 'dukaflow',
  [string]$Database = 'dukaflow_dev',
  [string]$TestDatabase = 'dukaflow_test'
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$pgBin = 'C:\Program Files\PostgreSQL\19\bin'
$dataRoot = Join-Path $repoRoot '.devdata'
$dataDir = Join-Path $dataRoot 'pg'
$logFile = Join-Path $dataRoot 'pg.log'
$credentialsFile = Join-Path $dataRoot 'credentials.txt'
$envFile = Join-Path $repoRoot 'backend\.env'

function Assert-Pg {
  if (-not (Test-Path (Join-Path $pgBin 'pg_ctl.exe'))) {
    throw "PostgreSQL 19 binaries not found at '$pgBin'. Install PostgreSQL 19 or edit `$pgBin."
  }
}

function New-RandomPassword {
  $alphabet = [char[]](48..57 + 65..90 + 97..122)
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $bytes = New-Object byte[] 32
    $rng.GetBytes($bytes)
    $chars = for ($i = 0; $i -lt 32; $i++) { $alphabet[$bytes[$i] % $alphabet.Length] }
    return -join $chars
  }
  finally { $rng.Dispose() }
}

function Update-DotEnv([string]$password) {
  if (-not (Test-Path -LiteralPath $envFile)) {
    throw 'backend/.env is missing. Run scripts/setup-env.ps1 first.'
  }

  $devUrl = 'postgresql://' + $Superuser + ':' + $password + '@127.0.0.1:' + $Port + '/' + $Database + '?schema=public'
  $testUrl = 'postgresql://' + $Superuser + ':' + $password + '@127.0.0.1:' + $Port + '/' + $TestDatabase + '?schema=public'

  $lines = Get-Content -LiteralPath $envFile
  $updated = foreach ($line in $lines) {
    if ($line -match '^DATABASE_URL=') { "DATABASE_URL=$devUrl" }
    elseif ($line -match '^DATABASE_URL_TEST=') { "DATABASE_URL_TEST=$testUrl" }
    else { $line }
  }
  Set-Content -LiteralPath $envFile -Value $updated -Encoding ascii
}

switch ($Action) {
  'init' {
    Assert-Pg

    if (Test-Path (Join-Path $dataDir 'PG_VERSION')) {
      Write-Host "Cluster already exists at $dataDir. Use 'start' or 'status'." -ForegroundColor Yellow
      return
    }

    New-Item -ItemType Directory -Force -Path $dataRoot | Out-Null
    $password = New-RandomPassword
    $passwordFile = Join-Path $dataRoot 'init-password.tmp'

    try {
      Set-Content -LiteralPath $passwordFile -Value $password -NoNewline -Encoding ascii
      Write-Host "Initialising project-local cluster at $dataDir ..." -ForegroundColor Cyan
      & (Join-Path $pgBin 'initdb.exe') -D $dataDir -U $Superuser --pwfile=$passwordFile `
        --auth-local=scram-sha-256 --auth-host=scram-sha-256 -E UTF8 | Out-Null
      if ($LASTEXITCODE -ne 0) { throw 'initdb failed.' }
    }
    finally {
      Remove-Item -LiteralPath $passwordFile -ErrorAction SilentlyContinue
    }

    @(
      '# DukaFlow project-local PostgreSQL cluster (gitignored, development only)'
      "host=127.0.0.1 port=$Port superuser=$Superuser"
      "password=$password"
    ) | Set-Content -LiteralPath $credentialsFile -Encoding utf8

    & (Join-Path $pgBin 'pg_ctl.exe') -D $dataDir -o "-p $Port" -l $logFile -w start | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl failed to start. See $logFile." }

    $env:PGPASSWORD = $password
    try {
      foreach ($db in @($Database, $TestDatabase)) {
        $exists = & (Join-Path $pgBin 'psql.exe') -h 127.0.0.1 -p $Port -U $Superuser -d postgres `
          -w -tAc "select 1 from pg_database where datname = '$db'"
        $existsText = "$exists"
        if ($existsText.Trim() -ne '1') {
          & (Join-Path $pgBin 'createdb.exe') -h 127.0.0.1 -p $Port -U $Superuser -w -O $Superuser -E UTF8 -T template0 $db
          if ($LASTEXITCODE -ne 0) { throw "createdb failed for '$db'. See $logFile." }
        }

        $probe = & (Join-Path $pgBin 'psql.exe') -h 127.0.0.1 -p $Port -U $Superuser -d $db -w -tAc 'select 1'
        $probeText = "$probe"
        if ($probeText.Trim() -ne '1') { throw "Database '$db' is not reachable after creation." }
        Write-Host "  database ready: $db" -ForegroundColor DarkGray
      }
    }
    finally {
      Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
    }

    Update-DotEnv $password
    Write-Host "Cluster ready on 127.0.0.1:$Port; backend/.env updated." -ForegroundColor Green
    Write-Host 'Next: npm --prefix backend run db:migrate; npm --prefix backend run db:seed' -ForegroundColor Cyan
  }

  'start' {
    Assert-Pg
    if (-not (Test-Path (Join-Path $dataDir 'PG_VERSION'))) {
      throw "No project-local cluster found. Run: .\scripts\dev-db-local.ps1 init"
    }

    $probe = New-Object System.Net.Sockets.TcpClient
    $running = $false
    try { $probe.Connect('127.0.0.1', $Port); $running = $true } catch { } finally { $probe.Dispose() }

    if ($running) {
      Write-Output "PostgreSQL already running on port $Port."
      return
    }

    & (Join-Path $pgBin 'pg_ctl.exe') -D $dataDir -o "-p $Port" -l $logFile -w start
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl failed to start. See $logFile." }
  }

  'stop' {
    Assert-Pg
    if (-not (Test-Path (Join-Path $dataDir 'PG_VERSION'))) {
      Write-Host 'No project-local cluster yet.' -ForegroundColor Yellow
      return
    }
    & (Join-Path $pgBin 'pg_ctl.exe') -D $dataDir -m fast -w stop
  }

  'status' {
    Assert-Pg
    if (-not (Test-Path (Join-Path $dataDir 'PG_VERSION'))) {
      Write-Host 'No project-local cluster yet. Run: .\scripts\dev-db-local.ps1 init' -ForegroundColor Yellow
      return
    }

    & (Join-Path $pgBin 'pg_ctl.exe') -D $dataDir status
    $password = (Get-Content -LiteralPath $credentialsFile | Where-Object { $_ -match '^password=' } | Select-Object -First 1) -replace '^password=', ''
    $env:PGPASSWORD = $password
    try {
      & (Join-Path $pgBin 'psql.exe') -h 127.0.0.1 -p $Port -U $Superuser -d $Database -w -tAc `
        "select 'connected to ' || current_database() || ' as ' || current_user"
    }
    catch {
      Write-Host 'Cluster is not running. Start it with: .\scripts\dev-db-local.ps1 start' -ForegroundColor Yellow
    }
    finally {
      Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
    }
  }
}
