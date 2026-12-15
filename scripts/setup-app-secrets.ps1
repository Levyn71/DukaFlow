<#
.SYNOPSIS
  Create the application secrets and settings in SSM Parameter Store.

.DESCRIPTION
  The deploy pipeline writes these into /opt/dukaflow/.env on the VM; the instance role
  can read only /dukaflow/*. Secret values are generated locally and never printed.

.PARAMETER Force
  Overwrite existing parameters (rotates secrets on the next deploy).

.EXAMPLE
  .\scripts\setup-app-secrets.ps1
  .\scripts\setup-app-secrets.ps1 -Force
#>
[CmdletBinding()]
param(
  [switch]$Force,
  [string]$Prefix = '/dukaflow/dev',
  [string]$Region = 'eu-north-1',
  [string]$PublicIp = '51.21.136.85'
)

$ErrorActionPreference = 'Stop'

$awsCmd = Get-Command aws -ErrorAction SilentlyContinue
$aws = if ($awsCmd) { $awsCmd.Source } else { "$env:LOCALAPPDATA\awscli\Amazon\AWSCLIV2\aws.exe" }

function New-Secret([int]$Length = 40) {
  $chars = [char[]](48..57 + 65..90 + 97..122)
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $bytes = New-Object byte[] $Length
  $rng.GetBytes($bytes)
  -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

$plain = [ordered]@{
  'POSTGRES_USER'   = 'dukaflow'
  'POSTGRES_DB'     = 'dukaflow'
  'JWT_EXPIRES_IN'  = '8h'
  'LOG_LEVEL'       = 'info'
  'FRONTEND_PORT'   = '8080'
  'COOKIE_SECURE'   = 'false'
  'FRONTEND_URL'    = "http://$PublicIp`:8080"
  'SEED_ADMIN_NAME' = 'DukaFlow Administrator'
  'SEED_ADMIN_EMAIL' = 'admin@dukaflow.local'
  'SEED_STAFF_NAME' = 'DukaFlow Staff'
  'SEED_STAFF_EMAIL' = 'staff@dukaflow.local'
}

$secrets = [ordered]@{
  'POSTGRES_PASSWORD'   = New-Secret 32
  'JWT_SECRET'          = New-Secret 48
  'SEED_ADMIN_PASSWORD' = New-Secret 24
  'SEED_STAFF_PASSWORD' = New-Secret 24
}

$existing = @()
if (-not $Force) {
  $existing = (& $aws ssm describe-parameters --region $Region --parameter-filters "Key=Name,Option=BeginsWith,Values=$Prefix/" --query 'Parameters[].Name' --output text) -split '\s+' | Where-Object { $_ }
}

$created = 0
foreach ($entry in $plain.GetEnumerator()) {
  $name = "$Prefix/$($entry.Key)"
  if ($existing -contains $name) { Write-Host "skip $name (exists)"; continue }
  & $aws ssm put-parameter --region $Region --name $name --value $entry.Value --type String --overwrite | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Failed to write $name" }
  $created++
}

foreach ($entry in $secrets.GetEnumerator()) {
  $name = "$Prefix/$($entry.Key)"
  if ($existing -contains $name) { Write-Host "skip $name (exists)"; continue }
  & $aws ssm put-parameter --region $Region --name $name --value $entry.Value --type SecureString --overwrite | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Failed to write $name" }
  Write-Host "stored $name (SecureString)"
  $created++
}

$all = (& $aws ssm describe-parameters --region $Region --parameter-filters "Key=Name,Option=BeginsWith,Values=$Prefix/" --query 'Parameters[].[Name,Type]' --output text)
Write-Host ''
Write-Host "parameters under ${Prefix}:"
Write-Host $all
Write-Host "created $created parameter(s)"
