<#
.SYNOPSIS
  Provisions the DukaFlow databases on the local PostgreSQL 19 instance.

.DESCRIPTION
  Creates a dedicated least-privilege role (`dukaflow`) and two databases
  (`dukaflow_dev`, `dukaflow_test`), then writes the connection strings into
  backend/.env (gitignored).

  The PostgreSQL superuser password is requested interactively (or read from the
  PGPASSWORD environment variable if you already set it in your session). It is
  never written to disk and never echoed.

  The generated application-role password is stored in .secrets/db-credentials.txt
  and backend/.env, both gitignored. The script is idempotent: running it again
  rotates the role password and reuses existing databases.

.EXAMPLE
  .\scripts\setup-db.ps1

.EXAMPLE
  $env:PGPASSWORD = 'superuser-password'
  .\scripts\setup-db.ps1
#>
[CmdletBinding()]
param(
  [string]$PgHost = '127.0.0.1',
  [int]$Port = 5433,
  [string]$Superuser = 'postgres',
  [string]$Role = 'dukaflow',
  [string]$Database = 'dukaflow_dev',
  [string]$TestDatabase = 'dukaflow_test'
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $repoRoot 'backend'
$envPath = Join-Path $backendDir '.env'
$secretsDir = Join-Path $repoRoot '.secrets'
$credentialsPath = Join-Path $secretsDir 'db-credentials.txt'

function Find-Psql {
  $command = Get-Command psql.exe -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }

  $candidates = @(
    'C:\Program Files\PostgreSQL\19\bin\psql.exe',
    'C:\Program Files\PostgreSQL\18\bin\psql.exe'
  )
  foreach ($candidate in $candidates) {
    if (Test-Path -LiteralPath $candidate) { return $candidate }
  }
  throw 'psql.exe was not found. Install PostgreSQL or add its bin directory to PATH.'
}

$psql = Find-Psql
$createdb = Join-Path (Split-Path -Parent $psql) 'createdb.exe'

function Get-PsqlScalar {
  param(
    [string]$Database,
    [string]$Sql
  )

  $output = & $psql -h $PgHost -p $Port -U $Superuser -d $Database -w -tAc $Sql
  if ($LASTEXITCODE -ne 0) {
    throw "psql query failed against database '$Database'."
  }
  # psql prints nothing for zero rows; stringify before Trim so $null never breaks.
  $text = "$output"
  return $text.Trim()
}

if ($Role -notmatch '^[a-z_][a-z0-9_]{0,62}$') {
  throw "Role name '$Role' must contain only lowercase letters, digits and underscores."
}

function New-RolePassword {
  # Alphanumeric only, so the password can be embedded in a connection URL without encoding.
  $alphabet = [char[]](48..57 + 65..90 + 97..122)
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $bytes = New-Object byte[] 32
    $rng.GetBytes($bytes)
    $chars = for ($i = 0; $i -lt 32; $i++) { $alphabet[$bytes[$i] % $alphabet.Length] }
    return -join $chars
  }
  finally {
    $rng.Dispose()
  }
}

function Set-EnvValue {
  param(
    [string[]]$Lines,
    [string]$Key,
    [string]$Value
  )

  $pattern = '^\s*' + [regex]::Escape($Key) + '='
  $found = $false
  $updated = foreach ($line in $Lines) {
    if ($line -match $pattern) {
      $found = $true
      "$Key=$Value"
    }
    else {
      $line
    }
  }
  if (-not $found) { $updated = @($updated) + "$Key=$Value" }
  return $updated
}

# ---------------------------------------------------------------------------
# 1. Ensure backend/.env exists (creates random JWT + seed passwords on first run)
# ---------------------------------------------------------------------------
if (-not (Test-Path -LiteralPath $envPath)) {
  & (Join-Path $PSScriptRoot 'setup-env.ps1')
}

# ---------------------------------------------------------------------------
# 2. Connect as the PostgreSQL superuser
# ---------------------------------------------------------------------------
$originalPgPassword = $env:PGPASSWORD
if ([string]::IsNullOrWhiteSpace($originalPgPassword)) {
  $secure = Read-Host "Password for PostgreSQL superuser '$Superuser' on ${PgHost}:$Port" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $superuserPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  }
  finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}
else {
  $superuserPassword = $originalPgPassword
}

try {
  $env:PGPASSWORD = $superuserPassword

  try {
    $version = Get-PsqlScalar -Database postgres -Sql "select current_setting('server_version')"
  }
  catch {
    throw "Could not connect to PostgreSQL at ${PgHost}:$Port as '$Superuser'. Check the password and that the server is running."
  }
  if (-not $version.StartsWith('19.')) {
    Write-Warning "Connected server reports version $version. DukaFlow targets PostgreSQL 19."
  }
  Write-Host "Connected to PostgreSQL $version at ${PgHost}:$Port" -ForegroundColor Green

  # -------------------------------------------------------------------------
  # 3. Create or update the application role
  # -------------------------------------------------------------------------
  $rolePassword = New-RolePassword
  $roleExists = Get-PsqlScalar -Database postgres -Sql "select 1 from pg_roles where rolname = '$Role'"

  if ($roleExists -eq '1') {
    & $psql -h $PgHost -p $Port -U $Superuser -d postgres -w -v ON_ERROR_STOP=1 -c "ALTER ROLE `"$Role`" WITH LOGIN PASSWORD '$rolePassword' CREATEDB" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Failed to update role '$Role'." }
    Write-Host "Updated role '$Role' (password rotated)." -ForegroundColor Green
  }
  else {
    & $psql -h $PgHost -p $Port -U $Superuser -d postgres -w -v ON_ERROR_STOP=1 -c "CREATE ROLE `"$Role`" WITH LOGIN PASSWORD '$rolePassword' CREATEDB" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Failed to create role '$Role'." }
    Write-Host "Created role '$Role'." -ForegroundColor Green
  }

  # -------------------------------------------------------------------------
  # 4. Create the databases owned by the application role
  # -------------------------------------------------------------------------
  foreach ($dbName in @($Database, $TestDatabase)) {
    $dbExists = Get-PsqlScalar -Database postgres -Sql "select 1 from pg_database where datname = '$dbName'"

    if ($dbExists -eq '1') {
      Write-Host "Database '$dbName' already exists." -ForegroundColor DarkGray
      # A hand-created database may be owned by postgres; without ownership the app role
      # cannot create tables or public schema objects.
      & $psql -h $PgHost -p $Port -U $Superuser -d postgres -w -v ON_ERROR_STOP=1 -c "ALTER DATABASE `"$dbName`" OWNER TO `"$Role`"" | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "Failed to set ownership of '$dbName' to '$Role'." }
    }
    else {
      & $createdb -h $PgHost -p $Port -U $Superuser -O $Role -E UTF8 -T template0 $dbName
      if ($LASTEXITCODE -ne 0) { throw "createdb failed for '$dbName'." }
      Write-Host "Created database '$dbName' (owner: $Role)." -ForegroundColor Green
    }
  }

  # -------------------------------------------------------------------------
  # 5. Verify the application role can actually connect to both databases
  # -------------------------------------------------------------------------
  $env:PGPASSWORD = $rolePassword
  foreach ($dbName in @($Database, $TestDatabase)) {
    $probe = & $psql -h $PgHost -p $Port -U $Role -d $dbName -w -tAc 'select 1'
    $probeText = "$probe"
    if ($LASTEXITCODE -ne 0 -or $probeText.Trim() -ne '1') {
      throw "Application role '$Role' cannot connect to database '$dbName'."
    }
    Write-Host "Verified connection as '$Role' to '$dbName'." -ForegroundColor Green
  }

  # -------------------------------------------------------------------------
  # 6. Persist credentials (gitignored) and update backend/.env
  # -------------------------------------------------------------------------
  if (-not (Test-Path -LiteralPath $secretsDir)) {
    New-Item -ItemType Directory -Force -Path $secretsDir | Out-Null
  }

  @(
    '# DukaFlow local development database credentials (gitignored, development only)'
    "host=$PgHost"
    "port=$Port"
    "role=$Role"
    "password=$rolePassword"
    "database=$Database"
    "testDatabase=$TestDatabase"
  ) | Set-Content -LiteralPath $credentialsPath -Encoding utf8

  $devUrl = 'postgresql://' + $Role + ':' + $rolePassword + '@' + $PgHost + ':' + $Port + '/' + $Database + '?schema=public'
  $testUrl = 'postgresql://' + $Role + ':' + $rolePassword + '@' + $PgHost + ':' + $Port + '/' + $TestDatabase + '?schema=public'

  $lines = Get-Content -LiteralPath $envPath
  $lines = Set-EnvValue -Lines $lines -Key 'DATABASE_URL' -Value $devUrl
  $lines = Set-EnvValue -Lines $lines -Key 'DATABASE_URL_TEST' -Value $testUrl
  Set-Content -LiteralPath $envPath -Value $lines -Encoding ascii

  Write-Host ''
  Write-Host "Databases ready on ${PgHost}:$Port" -ForegroundColor Green
  Write-Host "  $Database, $TestDatabase (role: $Role)"
  Write-Host 'Connection strings written to backend/.env' -ForegroundColor DarkGray
  Write-Host 'Next: npm --prefix backend run db:migrate' -ForegroundColor Cyan
}
finally {
  if ([string]::IsNullOrWhiteSpace($originalPgPassword)) {
    Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
  }
  else {
    $env:PGPASSWORD = $originalPgPassword
  }
}

