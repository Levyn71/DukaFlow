# One elevated entry point for the lab VM build.
#
# It exists because the provisioning run needs a single UAC approval and must be observable:
# everything is mirrored to a transcript file so the operator (or an agent) can follow along
# without watching the window. Any wedged winget from an earlier attempt is cleared first.
[CmdletBinding()]
param([string]$LogPath = (Join-Path $env:TEMP 'dukaflow-provision.log'))

$ErrorActionPreference = 'Continue'
Get-Process winget -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

$provision = Join-Path $PSScriptRoot 'invoke-provision.ps1'
& $provision *>&1 | Tee-Object -FilePath $LogPath
"provisioning exit code: $LASTEXITCODE"
