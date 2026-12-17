<#
.SYNOPSIS
  Create the monitoring secrets in SSM Parameter Store.

.DESCRIPTION
  The monitoring stack on the VM reads these under /dukaflow/monitoring/*:
    GRAFANA_ADMIN_PASSWORD  SecureString (generated if absent)
    SLACK_WEBHOOK_URL       SecureString (optional; alerts stay in the Alertmanager UI when unset)
    GRAFANA_ADMIN_USER      String, default "admin"

  The webhook is entered as a SecureString, sent straight to SSM and never printed or
  written to disk. Revoke and re-run if it is ever exposed.

.PARAMETER Force
  Overwrite existing parameters (rotates the Grafana password and re-writes the webhook).

.PARAMETER WebhookUrl
  Slack incoming webhook URL. Omit to be prompted securely.

.PARAMETER NoWebhook
  Skip the prompt and leave Slack disabled (alerts stay in the Alertmanager UI).

.EXAMPLE
  .\scripts\setup-monitoring-secrets.ps1
  .\scripts\setup-monitoring-secrets.ps1 -Force
  .\scripts\setup-monitoring-secrets.ps1 -NoWebhook
#>
[CmdletBinding()]
param(
  [switch]$Force,
  [switch]$NoWebhook,
  [string]$WebhookUrl,
  [string]$Prefix = '/dukaflow/monitoring',
  [string]$Region = 'eu-north-1'
)

$ErrorActionPreference = 'Stop'

$awsCmd = Get-Command aws -ErrorAction SilentlyContinue
$aws = if ($awsCmd) { $awsCmd.Source } else { "$env:LOCALAPPDATA\awscli\Amazon\AWSCLIV2\aws.exe" }

function New-Secret([int]$Length = 28) {
  $chars = [char[]](48..57 + 65..90 + 97..122)
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $bytes = New-Object byte[] $Length
  $rng.GetBytes($bytes)
  -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

function ConvertTo-Plain([System.Security.SecureString]$Secure) {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

if (-not $NoWebhook -and -not $WebhookUrl) {
  $secure = Read-Host -Prompt 'Slack incoming webhook URL (hidden, blank to skip)' -AsSecureString
  $WebhookUrl = ConvertTo-Plain $secure
}

$existing = @()
if (-not $Force) {
  $existing = (& $aws ssm describe-parameters --region $Region --parameter-filters "Key=Name,Option=BeginsWith,Values=$Prefix/" --query 'Parameters[].Name' --output text) -split '\s+' | Where-Object { $_ }
}

function Put-String([string]$Name, [string]$Value) {
  $full = "$Prefix/$Name"
  if ($existing -contains $full) { Write-Host "skip $full (exists)"; return }
  & $aws ssm put-parameter --region $Region --name $full --value $Value --type String --overwrite | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Failed to write $full" }
  Write-Host "stored $full"
}

function Put-Secret([string]$Name, [string]$Value) {
  $full = "$Prefix/$Name"
  if ($existing -contains $full) { Write-Host "skip $full (exists)"; return }
  & $aws ssm put-parameter --region $Region --name $full --value $Value --type SecureString --overwrite | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Failed to write $full" }
  Write-Host "stored $full (SecureString)"
}

Put-String 'GRAFANA_ADMIN_USER' 'admin'
Put-Secret 'GRAFANA_ADMIN_PASSWORD' (New-Secret 28)

if ($WebhookUrl) {
  if ($WebhookUrl -notmatch '^https://hooks\.slack\.com/') {
    Write-Warning 'URL does not look like a Slack incoming webhook; storing it anyway.'
  }
  Put-Secret 'SLACK_WEBHOOK_URL' $WebhookUrl
} else {
  Write-Host 'no webhook supplied: Slack alerts stay disabled (Alertmanager UI only)'
}

$all = & $aws ssm describe-parameters --region $Region --parameter-filters "Key=Name,Option=BeginsWith,Values=$Prefix/" --query 'Parameters[].[Name,Type]' --output text
Write-Host ''
Write-Host "parameters under ${Prefix}:"
Write-Host $all
Write-Host 'apply them on the VM with: docs/SRE.md#5-enabling-slack'
