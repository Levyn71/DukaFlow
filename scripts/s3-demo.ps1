<#
.SYNOPSIS
  Exercise the DukaFlow assets bucket: upload, metadata, presigned read, anonymous denial, versions.

.DESCRIPTION
  Proves the storage configuration end to end with command-line tools only:
  private upload, encryption metadata, time-limited presigned retrieval, an anonymous
  request that is refused, version history after an overwrite, and a plain CLI download
  whose checksum matches the source file.

.PARAMETER Bucket
  Target bucket. Defaults to the bucket provisioned by infrastructure/modules/storage.

.PARAMETER Profile
  AWS profile used for signed calls. Defaults to `dukaflow`.

.PARAMETER Key
  Object key for the demo file.

.EXAMPLE
  npm run infra:s3-demo
  .\scripts\s3-demo.ps1 -Key demo/other.txt
#>
[CmdletBinding()]
param(
  [string]$Bucket = 'dukaflow-assets-792065180212-eu-north-1',
  [string]$Profile = 'dukaflow',
  [string]$Key = 'demo/sample.txt'
)

$ErrorActionPreference = 'Stop'

$awsCmd = Get-Command aws -ErrorAction SilentlyContinue
$aws = if ($awsCmd) { $awsCmd.Source } else {
  $fallback = "$env:LOCALAPPDATA\awscli\Amazon\AWSCLIV2\aws.exe"
  if (-not (Test-Path $fallback)) { throw 'AWS CLI not found.' }
  $fallback
}

$region = 'eu-north-1'
$failures = 0
$tempRoot = Join-Path $env:TEMP ('dukaflow-s3-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null

function Write-Step([string]$Message) {
  Write-Host ''
  Write-Host "== $Message" -ForegroundColor Cyan
}

function Assert-True([bool]$Condition, [string]$Message) {
  if ($Condition) {
    Write-Host "  PASS $Message" -ForegroundColor Green
  } else {
    Write-Host "  FAIL $Message" -ForegroundColor Red
    $script:failures++
  }
}

$source = Join-Path $tempRoot 'sample.txt'
$sourceHash = $null

try {
  Write-Step "Upload to s3://$Bucket/$Key"
  $content = @(
    'DukaFlow storage demo',
    "generated: $(Get-Date -Format o)",
    "host: $env:COMPUTERNAME"
  ) -join "`n"
  Set-Content -LiteralPath $source -Value $content -Encoding utf8 -NoNewline
  $sourceHash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLower()

  & $aws s3api put-object --profile $Profile --region $region --bucket $Bucket --key $Key `
    --body $source --content-type 'text/plain; charset=utf-8' --server-side-encryption AES256 `
    --metadata "origin=dukaflow-demo,sha256=$sourceHash" --no-cli-pager | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "put-object returned exit 0"

  Write-Step 'Object metadata (encryption + custom metadata)'
  $head = & $aws s3api head-object --profile $Profile --region $region --bucket $Bucket --key $Key --no-cli-pager --output json | ConvertFrom-Json
  Write-Host ("  size={0} type={1} sse={2} version={3}" -f $head.ContentLength, $head.ContentType, $head.ServerSideEncryption, $head.VersionId)
  Write-Host ("  metadata={0}" -f ($head.Metadata.PSObject.Properties | ForEach-Object { "$($_.Name)=$($_.Value)" }) -join ' ')
  Assert-True ($head.ServerSideEncryption -eq 'AES256') 'object is encrypted with AES256'
  Assert-True ($head.Metadata.sha256 -eq $sourceHash) 'custom sha256 metadata round-trips'

  Write-Step 'Presigned GET (300 s)'
  $url = (& $aws s3 presign "s3://$Bucket/$Key" --profile $Profile --region $region --expires-in 300 --no-cli-pager | Out-String).Trim()
  $presignedFile = Join-Path $tempRoot 'presigned.txt'
  $client = New-Object System.Net.WebClient
  $client.DownloadFile($url, $presignedFile)
  $presignedHash = (Get-FileHash -LiteralPath $presignedFile -Algorithm SHA256).Hash.ToLower()
  Write-Host ("  url host={0} signature=…{1}" -f ([uri]$url).Host, ($url.Substring($url.Length - 32)))
  Assert-True ($presignedHash -eq $sourceHash) 'presigned download matches the source checksum'

  Write-Step 'Anonymous GET (must be denied)'
  $anonymousUrl = "https://$Bucket.s3.$region.amazonaws.com/$Key"
  $anonymousStatus = 0
  try {
    $response = Invoke-WebRequest -Uri $anonymousUrl -UseBasicParsing -TimeoutSec 15
    $anonymousStatus = [int]$response.StatusCode
  } catch {
    if ($_.Exception.Response) { $anonymousStatus = [int]$_.Exception.Response.StatusCode }
  }
  Write-Host "  status=$anonymousStatus"
  Assert-True ($anonymousStatus -eq 403) 'anonymous access is refused with 403'

  Write-Step 'Versioning after overwrite'
  Set-Content -LiteralPath $source -Value ($content + "`nrevision: 2") -Encoding utf8 -NoNewline
  & $aws s3api put-object --profile $Profile --region $region --bucket $Bucket --key $Key `
    --body $source --content-type 'text/plain; charset=utf-8' --server-side-encryption AES256 --no-cli-pager | Out-Null
  $versions = & $aws s3api list-object-versions --profile $Profile --region $region --bucket $Bucket --prefix $Key --no-cli-pager --output json | ConvertFrom-Json
  $versionCount = @($versions.Versions).Count
  Write-Host "  versions=$versionCount"
  Assert-True ($versionCount -ge 2) 'overwrite created a second version'

  Write-Step 'Download with the CLI'
  $download = Join-Path $tempRoot 'download.txt'
  & $aws s3 cp "s3://$Bucket/$Key" $download --profile $Profile --region $region --only-show-errors --no-cli-pager | Out-Null
  $downloadHash = (Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash.ToLower()
  $expectedHash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLower()
  Assert-True ($downloadHash -eq $expectedHash) 'aws s3 cp download matches the latest content'
} finally {
  Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
if ($failures -eq 0) {
  Write-Host 'All storage checks passed.' -ForegroundColor Green
  exit 0
}
Write-Host "$failures storage check(s) failed." -ForegroundColor Red
exit 1
