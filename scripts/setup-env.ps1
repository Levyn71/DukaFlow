<#
.SYNOPSIS
  Creates backend/.env from the template and generates local secrets.

.DESCRIPTION
  Copies backend/.env.example to backend/.env (never committed) and replaces the
  CHANGE_ME placeholders for JWT_SECRET and the demo account passwords with
  cryptographically random values.

  The generated values are written only to backend/.env. Open that file to read the
  demo credentials after running this script.

.PARAMETER Force
  Overwrite backend/.env even if it already exists (rotates local secrets).

.EXAMPLE
  .\scripts\setup-env.ps1
#>
[CmdletBinding()]
param(
  [switch]$Force
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$templatePath = Join-Path $repoRoot 'backend\.env.example'
$envPath = Join-Path $repoRoot 'backend\.env'

function New-RandomSecret {
  param([int]$ByteCount = 32)

  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $buffer = New-Object byte[] $ByteCount
    $rng.GetBytes($buffer)
    return [Convert]::ToBase64String($buffer).TrimEnd('=').Replace('+', '-').Replace('/', '_')
  }
  finally {
    $rng.Dispose()
  }
}

if (-not (Test-Path -LiteralPath $templatePath)) {
  throw "Template not found: $templatePath"
}

if ((Test-Path -LiteralPath $envPath) -and -not $Force) {
  Write-Host 'backend/.env already exists. Use -Force to rotate the local secrets.' -ForegroundColor Yellow
  return
}

$content = Get-Content -LiteralPath $templatePath -Raw

$content = $content.Replace('JWT_SECRET=CHANGE_ME_32_BYTES_BASE64', "JWT_SECRET=$(New-RandomSecret 48)")
$content = $content.Replace('SEED_ADMIN_PASSWORD=CHANGE_ME', "SEED_ADMIN_PASSWORD=$(New-RandomSecret 18)")
$content = $content.Replace('SEED_STAFF_PASSWORD=CHANGE_ME', "SEED_STAFF_PASSWORD=$(New-RandomSecret 18)")

Set-Content -LiteralPath $envPath -Value $content -Encoding ascii -NoNewline

Write-Host 'Created backend/.env with generated JWT_SECRET and demo account passwords.' -ForegroundColor Green
Write-Host 'Demo credentials are stored in backend/.env (gitignored).' -ForegroundColor DarkGray
Write-Host 'Next: run scripts/setup-db.ps1 to create the databases and fill DATABASE_URL.' -ForegroundColor Cyan
