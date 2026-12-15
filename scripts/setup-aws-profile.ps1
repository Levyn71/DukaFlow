<#
.SYNOPSIS
  Create a scoped IAM deploy user and write its keys to the `dukaflow` AWS profile.

.DESCRIPTION
  Root/console credentials should not drive Terraform. This script creates (or reuses)
  the IAM user `dukaflow-deployer`, creates or updates the managed policies from
  infrastructure/policies/ (deployer-policy.json, state-policy.json), attaches them,
  creates an access key only when the user has none, and stores it in
  ~/.aws/credentials under [dukaflow]. Secret values are never written to the console.

  It must be run with working AWS credentials that may manage IAM (e.g. an active
  `aws login` session).

.PARAMETER Rotate
  Create a new access key and replace the stored one (deactivates the previous key).

.EXAMPLE
  .\scripts\setup-aws-profile.ps1
  .\scripts\setup-aws-profile.ps1 -Rotate
#>
[CmdletBinding()]
param(
  [switch]$Rotate
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$policyPath = Join-Path $repoRoot 'infrastructure\policies\deployer-policy.json'
$userName = 'dukaflow-deployer'
$profileName = 'dukaflow'
$region = 'eu-north-1'

if (-not (Test-Path $policyPath)) { throw "Policy file not found: $policyPath" }

$awsCmd = Get-Command aws -ErrorAction SilentlyContinue
$aws = if ($awsCmd) { $awsCmd.Source } else {
  $fallback = "$env:LOCALAPPDATA\awscli\Amazon\AWSCLIV2\aws.exe"
  if (-not (Test-Path $fallback)) { throw 'AWS CLI not found. Install it or add it to PATH.' }
  $fallback
}

$saved = @{
  AWS_ACCESS_KEY_ID     = $env:AWS_ACCESS_KEY_ID
  AWS_SECRET_ACCESS_KEY = $env:AWS_SECRET_ACCESS_KEY
  AWS_SESSION_TOKEN     = $env:AWS_SESSION_TOKEN
  AWS_PROFILE           = $env:AWS_PROFILE
}

try {
  Remove-Item Env:\AWS_PROFILE -ErrorAction SilentlyContinue
  $rawCredentials = (& $aws configure export-credentials --format process --profile default 2>$null | Out-String)
  if ($LASTEXITCODE -ne 0 -or -not $rawCredentials.Trim()) {
    throw 'No base credentials. Run `aws login` first (the session may have expired).'
  }
  $bootstrap = $rawCredentials | ConvertFrom-Json
  if (-not $bootstrap.AccessKeyId) { throw 'No base credentials. Run `aws login` first.' }
  $env:AWS_ACCESS_KEY_ID = $bootstrap.AccessKeyId
  $env:AWS_SECRET_ACCESS_KEY = $bootstrap.SecretAccessKey
  $env:AWS_SESSION_TOKEN = $bootstrap.SessionToken

  $existingUser = $null
  try { $existingUser = & $aws iam get-user --user-name $userName --query 'User.Arn' --output text 2>$null } catch { }
  if (-not $existingUser) {
    & $aws iam create-user --user-name $userName --tags Key=Project,Value=dukaflow Key=Purpose,Value=terraform | Out-Null
    Write-Host "Created IAM user $userName." -ForegroundColor Green
  } else {
    Write-Host "Using existing IAM user $userName." -ForegroundColor Cyan
  }

  # Managed policies: user inline policies cap at 2048 characters, managed ones at 6144.
  $policies = @(
    @{ Name = 'dukaflow-deploy'; Path = (Join-Path $repoRoot 'infrastructure\policies\deployer-policy.json') },
    @{ Name = 'dukaflow-state'; Path = (Join-Path $repoRoot 'infrastructure\policies\state-policy.json') },
    @{ Name = 'dukaflow-cicd'; Path = (Join-Path $repoRoot 'infrastructure\policies\cicd-policy.json') }
  )

  foreach ($policy in $policies) {
    if (-not (Test-Path $policy.Path)) { throw "Policy file missing: $($policy.Path)" }

    $policyName = $policy.Name
    $policyDocument = "file://$($policy.Path -replace '\\', '/')"

    $policyArn = (& $aws iam list-policies --scope Local --query "Policies[?PolicyName=='$policyName'].Arn | [0]" --output text 2>$null)
    if ($policyArn -eq 'None' -or -not $policyArn) { $policyArn = '' }

    if (-not $policyArn) {
      $policyArn = (& $aws iam create-policy --policy-name $policyName --policy-document $policyDocument --description 'DukaFlow deploy scope' --query 'Policy.Arn' --output text)
      if ($LASTEXITCODE -ne 0) {
        # Another run may have created it between the lookup and the create.
        $policyArn = (& $aws iam list-policies --scope Local --query "Policies[?PolicyName=='$policyName'].Arn | [0]" --output text)
        if (-not $policyArn -or $policyArn -eq 'None') { throw "Failed to create $policyName." }
      } else {
        Write-Host "Created managed policy $policyName." -ForegroundColor Green
      }
    } else {
      # Keep the newest document as default; IAM allows five versions.
      $versions = (& $aws iam list-policy-versions --policy-arn $policyArn --no-cli-pager --output json | ConvertFrom-Json).Versions
      $old = @($versions | Where-Object { -not $_.IsDefaultVersion } | Sort-Object CreateDate)
      if ($old.Count -ge 4) {
        & $aws iam delete-policy-version --policy-arn $policyArn --version-id $old[0].VersionId | Out-Null
      }
      & $aws iam create-policy-version --policy-arn $policyArn --policy-document $policyDocument --set-as-default | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "Failed to add a new version to $policyName." }
      Write-Host "Updated managed policy $policyName (new default version)." -ForegroundColor Green
    }

    & $aws iam attach-user-policy --user-name $userName --policy-arn $policyArn | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Failed to attach $policyName." }
    Write-Host "Attached $policyArn" -ForegroundColor Green

    # Remove a legacy inline policy with the same name if an earlier run created one.
    $inlineNames = @(& $aws iam list-user-policies --user-name $userName --query 'PolicyNames' --output text)
    if ($inlineNames -contains $policyName) {
      & $aws iam delete-user-policy --user-name $userName --policy-name $policyName | Out-Null
      Write-Host "Removed the legacy inline policy $policyName." -ForegroundColor Yellow
    }
  }

  $keys = @(& $aws iam list-access-keys --user-name $userName --query 'AccessKeyMetadata[].AccessKeyId' --output text)
  if ($keys.Count -gt 0 -and -not $Rotate) {
    Write-Host "Access key already present ($($keys[0])); use -Rotate to replace it." -ForegroundColor Yellow
  } else {
    if ($Rotate) {
      foreach ($old in $keys) {
        & $aws iam update-access-key --user-name $userName --access-key-id $old --status Inactive | Out-Null
        & $aws iam delete-access-key --user-name $userName --access-key-id $old | Out-Null
      }
      Write-Host 'Previous access keys deleted.' -ForegroundColor Yellow
    }

    $created = (& $aws iam create-access-key --user-name $userName --output json | ConvertFrom-Json).AccessKey
    $credPath = Join-Path $env:USERPROFILE '.aws\credentials'
    $text = if (Test-Path $credPath) { [IO.File]::ReadAllText($credPath) } else { '' }
    $text = [regex]::Replace($text, "(?ms)^\[$profileName\]\r?\n.*?(?=^\[|\z)", '')
    $text = $text.Trim()
    $block = "[$profileName]`r`naws_access_key_id = $($created.AccessKeyId)`r`naws_secret_access_key = $($created.SecretAccessKey)`r`n"
    $final = if ($text) { $text + "`r`n`r`n" + $block } else { $block }
    [IO.File]::WriteAllText($credPath, $final, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "Created access key $($created.AccessKeyId.Substring(0,8))… and wrote profile [$profileName]." -ForegroundColor Green
  }

  $configPath = Join-Path $env:USERPROFILE '.aws\config'
  $configText = if (Test-Path $configPath) { [IO.File]::ReadAllText($configPath) } else { '' }
  $configText = [regex]::Replace($configText, "(?ms)^\[profile $profileName\]\r?\n.*?(?=^\[|\z)", '')
  $configText = $configText.Trim()
  $profileBlock = "[profile $profileName]`r`nregion = $region`r`n"
  $configFinal = if ($configText) { $configText + "`r`n`r`n" + $profileBlock } else { $profileBlock }
  [IO.File]::WriteAllText($configPath, $configFinal, (New-Object System.Text.UTF8Encoding($false)))

  Start-Sleep -Seconds 3
  # Environment credentials take precedence over --profile, so clear them for the check.
  Remove-Item Env:\AWS_ACCESS_KEY_ID, Env:\AWS_SECRET_ACCESS_KEY, Env:\AWS_SESSION_TOKEN -ErrorAction SilentlyContinue
  $who = & $aws sts get-caller-identity --profile $profileName --output json | ConvertFrom-Json
  if (-not $who.Arn) { throw 'Profile verification failed.' }
  Write-Host "Profile [$profileName] authenticated as $($who.Arn)" -ForegroundColor Green
  Write-Host 'Note: unset AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_SESSION_TOKEN when using this profile.' -ForegroundColor Yellow
} finally {
  foreach ($key in $saved.Keys) {
    if ($null -eq $saved[$key]) { Remove-Item "Env:\$key" -ErrorAction SilentlyContinue }
    else { Set-Item "Env:\$key" $saved[$key] }
  }
}
