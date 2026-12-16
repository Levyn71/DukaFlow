<#
.SYNOPSIS
  Open a local port-forward to Grafana on the DukaFlow VM (no public exposure).

.DESCRIPTION
  Grafana listens on 127.0.0.1:3000 on the instance and the Security Group does not
  open that port. This uses SSM Session Manager port forwarding, so the only
  requirement is the Session Manager plugin plus AWS credentials.

  The session stays in the foreground; press Ctrl+C to close it.

.PARAMETER LocalPort
  Local port to bind (default 3000).

.PARAMETER InstanceId
  Override the target. By default the instance tagged Name=dukaflow-vm is used.
#>
[CmdletBinding()]
param(
  [int]$LocalPort = 3000,
  [string]$InstanceId,
  [string]$Region = 'eu-north-1'
)

$ErrorActionPreference = 'Stop'

$awsCmd = Get-Command aws -ErrorAction SilentlyContinue
$aws = if ($awsCmd) { $awsCmd.Source } else { "$env:LOCALAPPDATA\awscli\Amazon\AWSCLIV2\aws.exe" }

if (-not $InstanceId) {
  $InstanceId = (& $aws ec2 describe-instances --region $Region `
      --filters 'Name=tag:Name,Values=dukaflow-vm' 'Name=instance-state-name,Values=running' `
      --query 'Reservations[0].Instances[0].InstanceId' --output text)
  if (-not $InstanceId -or $InstanceId -eq 'None') { throw 'No running instance tagged Name=dukaflow-vm found.' }
}

Write-Host "forwarding localhost:$LocalPort -> $InstanceId`:3000 (Grafana)"
Write-Host "open http://localhost:$LocalPort once the session reports 'Port $LocalPort opened'"
Write-Host ''

& $aws ssm start-session --region $Region --target $InstanceId `
  --document-name AWS-StartPortForwardingSession `
  --parameters "{`"portNumber`":[`"3000`"],`"localPortNumber`":[`"$LocalPort`"]}"
