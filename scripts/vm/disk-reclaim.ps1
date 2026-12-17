<#
.SYNOPSIS
  Reclaim disk on C: so the lab VM has room. Elevated (Hyper-V/DISM need admin).

.DESCRIPTION
  Order of operations, cheapest and least destructive first:
    1. Docker Desktop: prune unused images/build cache, then compact docker_data.vhdx
    2. Windows Update cache + %TEMP% + C:\Windows\Temp
    3. Optional (---Deep): DISM component cleanup /ResetBase  (~1---3 GB, slow, drops update rollback)

.PARAMETER TargetFreeGB
  Desired free space. The script reports whether it reached the target; it does not fail hard.

.PARAMETER Deep
  Also run DISM StartComponentCleanup /ResetBase.

.EXAMPLE
  .\scripts\vm\disk-reclaim.ps1                # safe pass
  .\scripts\vm\disk-reclaim.ps1 -Deep          # add DISM component cleanup
#>
[CmdletBinding()]
param(
  [int]$TargetFreeGB = 10,
  [switch]$Deep
)

$ErrorActionPreference = 'Continue'

function Get-FreeGB { [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2) }
function Step([string]$Text) { ""; "== $Text" }

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Run this script from an elevated PowerShell (Hyper-V and DISM require admin).'
}

$before = Get-FreeGB
"free before: $before GB (target $TargetFreeGB GB)"

Step 'Docker Desktop: prune, then compact the data disk'
$docker = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe'
$app = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'
$vhdx = Join-Path $env:LOCALAPPDATA 'Docker\wsl\disk\docker_data.vhdx'

if ((Test-Path $docker) -and (Test-Path $app)) {
  Start-Process -FilePath $app -ErrorAction SilentlyContinue | Out-Null
  $ready = $false
  for ($i = 0; $i -lt 36; $i++) {
    & $docker info *> $null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 5
  }

  if ($ready) {
    & $docker system prune -a -f --filter 'until=24h' | Out-Null
    & $docker builder prune -f | Out-Null
    & $docker system df
  } else {
    'WARN: Docker engine did not start; skipping prune'
  }

  # Stop the engine so the vhdx is not locked, then shrink it.
  & $docker desktop stop *> $null
  Start-Sleep -Seconds 5
  Get-Process 'Docker Desktop', 'com.docker.backend' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  & wsl --shutdown *> $null
  Start-Sleep -Seconds 5

  if (Test-Path $vhdx) {
    $sizeBefore = (Get-Item $vhdx).Length / 1GB
    try {
      Optimize-VHD -Path $vhdx -Mode Full -ErrorAction Stop
      "compacted docker_data.vhdx: {0:N2} GB -> {1:N2} GB on disk" -f $sizeBefore, ((Get-Item $vhdx).Length / 1GB)
    } catch {
      "WARN: Optimize-VHD failed ($($_.Exception.Message)); free space after prune is still counted"
    }
  }
} else {
  "WARN: Docker Desktop not found at $app; skipping"
}

Step 'Windows Update cache, temp folders'
Stop-Service wuauserv -Force -ErrorAction SilentlyContinue
foreach ($p in @((Join-Path $env:SystemRoot 'SoftwareDistribution\Download'), (Join-Path $env:SystemRoot 'Temp'), $env:TEMP)) {
  if (Test-Path $p) {
    Get-ChildItem $p -Force -ErrorAction SilentlyContinue |
      Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    "cleared $p"
  }
}
Start-Service wuauserv -ErrorAction SilentlyContinue

if ($Deep) {
  Step 'DISM component cleanup (slow)'
  & dism.exe /Online /Cleanup-Image /StartComponentCleanup /ResetBase /Quiet
  "dism exit code: $LASTEXITCODE"
}

$after = Get-FreeGB
""; "free after:  $after GB  (gained {0:N2} GB)" -f ($after - $before)
if ($after -lt $TargetFreeGB) {
  "NOTE: target $TargetFreeGB GB not reached. Provisioning needs ~3 GB (580 MB image + ~2 GB dynamic VHDX),"
  "      and the image is deleted after conversion. Re-run with -Deep for another 1-3 GB."
}
