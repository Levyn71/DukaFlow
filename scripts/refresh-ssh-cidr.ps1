<#
.SYNOPSIS
  Refresh the SSH allow-list with the current public IP.

.DESCRIPTION
  Mobile carriers rotate public addresses, which silently breaks SSH while HTTP keeps
  working. This script detects the current IP, rewrites ssh_cidrs in terraform.tfvars,
  and applies only the security group so SSH (ports 22 and 443) is reachable again.

  Without -Cidr it replaces every stale /32 entry with your current IP and keeps wider
  ranges. With -Cidr it appends that CIDR (e.g. a reviewer's address) without removing
  anything. Credentials come from `aws login`; nothing is written outside the repo.

.PARAMETER Cidr
  CIDR to add instead of the auto-detected IP, e.g. 203.0.113.10/32.

.PARAMETER Show
  Print the configured CIDRs and the live rules, then exit without changing anything.

.PARAMETER DryRun
  Rewrite terraform.tfvars but skip `terraform apply`.

.EXAMPLE
  .\scripts\refresh-ssh-cidr.ps1
  .\scripts\refresh-ssh-cidr.ps1 -Cidr 203.0.113.10/32
  .\scripts\refresh-ssh-cidr.ps1 -Show
#>
[CmdletBinding()]
param(
  [string]$Cidr,
  [switch]$Show,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$infraDir = Join-Path $repoRoot 'infrastructure\envs\dev'
$tfvarsPath = Join-Path $infraDir 'terraform.tfvars'

function Resolve-Tool([string]$Name, [string[]]$Fallbacks) {
  $cmd = Get-Command $Name -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($path in $Fallbacks) {
    if (Test-Path $path) { return $path }
  }
  throw "Could not find '$Name'. Install it or add it to PATH."
}

$aws = Resolve-Tool 'aws' @("$env:LOCALAPPDATA\awscli\Amazon\AWSCLIV2\aws.exe")
$tf = Resolve-Tool 'terraform' @(
  (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter 'terraform.exe' -Recurse -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty FullName)
)

function Get-PublicIp {
  foreach ($url in @('https://checkip.amazonaws.com', 'https://api.ipify.org')) {
    try {
      $value = (Invoke-RestMethod $url -TimeoutSec 10)
      if ($value -is [string]) { return $value.Trim() }
      if ($value.ip) { return $value.ip.Trim() }
    } catch { continue }
  }
  throw 'Could not determine the public IP.'
}

function Assert-Cidr([string]$Value) {
  $parts = $Value.Split('/')
  if ($parts.Count -ne 2) { throw "'$Value' is not a CIDR block (expected a.b.c.d/nn)." }
  $octets = $parts[0].Split('.')
  if ($octets.Count -ne 4) { throw "'$Value' is not a valid IPv4 CIDR block." }
  foreach ($o in $octets) {
    $n = 0
    if (-not [int]::TryParse($o, [ref]$n) -or $n -lt 0 -or $n -gt 255) { throw "'$Value' is not a valid IPv4 CIDR block." }
  }
  $prefix = 0
  if (-not [int]::TryParse($parts[1], [ref]$prefix) -or $prefix -lt 0 -or $prefix -gt 32) {
    throw "'$Value' has an invalid prefix length."
  }
}

function Test-IpInCidr([string]$Cidr, [string]$Ip) {
  $parts = $Cidr.Split('/')
  $bits = [int]$parts[1]
  $net = [System.Net.IPAddress]::Parse($parts[0]).GetAddressBytes()
  $addr = [System.Net.IPAddress]::Parse($Ip).GetAddressBytes()
  $full = [math]::Floor($bits / 8)
  for ($i = 0; $i -lt $full; $i++) {
    if ($net[$i] -ne $addr[$i]) { return $false }
  }
  $rem = $bits % 8
  if ($rem -gt 0) {
    $mask = [byte](256 - [math]::Pow(2, 8 - $rem))
    if (($net[$full] -band $mask) -ne ($addr[$full] -band $mask)) { return $false }
  }
  return $true
}

if (-not (Test-Path $tfvarsPath)) { throw "terraform.tfvars not found at '$tfvarsPath'." }

$raw = Get-Content -LiteralPath $tfvarsPath -Raw
$blockPattern = '(?ms)^\s*ssh_cidrs\s*=\s*\[(.*?)\]'
$block = [regex]::Match($raw, $blockPattern)
if (-not $block.Success) { throw 'Could not find an ssh_cidrs block in terraform.tfvars.' }

$existing = @([regex]::Matches($block.Groups[1].Value, '"([^"]+)"') | ForEach-Object { $_.Groups[1].Value })

if ($Show) {
  Write-Host "Configured CIDRs: $($existing -join ', ')" -ForegroundColor Cyan
  & $aws ec2 describe-security-groups --filters 'Name=tag:Project,Values=dukaflow' `
    --query 'SecurityGroups[0].IpPermissions[?FromPort==`22` || FromPort==`443`].{port:FromPort,cidrs:IpRanges[].CidrIp}' `
    --output table
  return
}

if ($Cidr) {
  Assert-Cidr $Cidr
  $targets = $existing
  if ($targets -notcontains $Cidr) { $targets += $Cidr }
  Write-Host "Adding $Cidr to the SSH allow-list." -ForegroundColor Cyan
} else {
  $ip = Get-PublicIp
  $newCidr = "$ip/32"
  Assert-Cidr $newCidr
  $covered = $false
  foreach ($entry in $existing) {
    if (Test-IpInCidr $entry $ip) { $covered = $true; break }
  }
  if ($covered) {
    $targets = $existing
    Write-Host "Current public IP $ip is already allowed by an existing entry." -ForegroundColor Green
  } else {
    $targets = @($existing | Where-Object { $_ -notmatch '/32$' })
    if ($targets -notcontains $newCidr) { $targets += $newCidr }
    Write-Host "Current public IP is $ip." -ForegroundColor Cyan
  }
}

$rendered = ($targets | ForEach-Object { '"' + $_ + '"' }) -join ', '
$updated = [regex]::Replace($raw, $blockPattern, [System.Text.RegularExpressions.MatchEvaluator] {
    param($m)
    $m.Value -replace '\[(.*?)\]', "[$rendered]"
  }, 1)

if ($updated -ne $raw) {
  [IO.File]::WriteAllText($tfvarsPath, $updated)
  Write-Host "ssh_cidrs = [$rendered]" -ForegroundColor Green
} else {
  Write-Host 'terraform.tfvars already matches; nothing to change.'
}

if ($DryRun) {
  Write-Host 'Dry run: skipping terraform apply.' -ForegroundColor Yellow
  return
}

# Prefer the scoped [dukaflow] profile; fall back to the `aws login` session cache.
$saved = @{
  AWS_ACCESS_KEY_ID     = $env:AWS_ACCESS_KEY_ID
  AWS_SECRET_ACCESS_KEY = $env:AWS_SECRET_ACCESS_KEY
  AWS_SESSION_TOKEN     = $env:AWS_SESSION_TOKEN
  AWS_PROFILE           = $env:AWS_PROFILE
}

Remove-Item Env:\AWS_ACCESS_KEY_ID, Env:\AWS_SECRET_ACCESS_KEY, Env:\AWS_SESSION_TOKEN, Env:\AWS_PROFILE -ErrorAction SilentlyContinue

$profileKey = & $aws configure get aws_access_key_id --profile dukaflow 2>$null
if ($profileKey) {
  $env:AWS_PROFILE = 'dukaflow'
  Write-Host 'Using AWS profile [dukaflow].' -ForegroundColor Cyan
} else {
  $creds = (& $aws configure export-credentials --format process --profile default | ConvertFrom-Json)
  if (-not $creds.AccessKeyId) { throw 'No AWS credentials. Run `aws login` or `scripts/setup-aws-profile.ps1`.' }
  $env:AWS_ACCESS_KEY_ID = $creds.AccessKeyId
  $env:AWS_SECRET_ACCESS_KEY = $creds.SecretAccessKey
  $env:AWS_SESSION_TOKEN = $creds.SessionToken
  Write-Host 'Using the aws login session.' -ForegroundColor Cyan
}

try {
  Push-Location $infraDir
  try {
    & $tf apply -no-color -input=false -auto-approve '-target=aws_security_group.web'
    if ($LASTEXITCODE -ne 0) { throw "terraform apply failed with exit code $LASTEXITCODE." }

    $publicIp = (& $tf output -raw public_ip).Trim()
    Write-Host ''
    Write-Host "SSH (port 22):  ssh -i ~/.ssh/dukaflow-vm ubuntu@$publicIp" -ForegroundColor Green
    Write-Host "SSH (port 443): ssh -p 443 -i ~/.ssh/dukaflow-vm ubuntu@$publicIp" -ForegroundColor Green
  } finally {
    Pop-Location
  }
} finally {
  foreach ($key in $saved.Keys) {
    if ($null -eq $saved[$key]) { Remove-Item "Env:\$key" -ErrorAction SilentlyContinue }
    else { Set-Item "Env:\$key" $saved[$key] }
  }
}
