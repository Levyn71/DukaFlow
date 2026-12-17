<#
.SYNOPSIS
  Removes the lab VM and (optionally) its disks, switch and NAT rule. Elevated.

.DESCRIPTION
  Default: stop and delete the VM, keep the VHDX so a rebuild is fast.
    -DeleteDisks   also delete the system + seed VHDX
    -DeleteNetwork also remove the dukaflow-nat switch and NAT rule (use when finished entirely)

.EXAMPLE
  .\scripts\vm\vm-teardown.ps1                 # delete the VM, keep disks
  .\scripts\vm\vm-teardown.ps1 -DeleteDisks -DeleteNetwork
#>
[CmdletBinding()]
param(
  [string]$VmName = 'dukaflow-lab',
  [string]$SwitchName = 'dukaflow-nat',
  [switch]$DeleteDisks,
  [switch]$DeleteNetwork
)

$ErrorActionPreference = 'Stop'
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Run this script from an elevated PowerShell.'
}

$vm = Get-VM -Name $VmName -ErrorAction SilentlyContinue
if ($vm) {
  if ($vm.State -ne 'Off') {
    Stop-VM -Name $VmName -TurnOff -Force
    "stopped $VmName"
  }
  Get-VMSnapshot -VMName $VmName -ErrorAction SilentlyContinue | Remove-VMSnapshot -Confirm:$false
  $disks = (Get-VMHardDiskDrive -VMName $VmName).Path
  Remove-VM -Name $VmName -Force
  "removed VM $VmName"
  if ($DeleteDisks) {
    foreach ($d in $disks) {
      if (Test-Path $d) { Remove-Item $d -Force; "deleted $d" }
    }
  } else {
    $disks | ForEach-Object { "kept $_" }
  }
} else {
  "VM '$VmName' not found"
}

if ($DeleteNetwork) {
  Get-NetNat -Name $SwitchName -ErrorAction SilentlyContinue | Remove-NetNat -Confirm:$false
  if (Get-VMSwitch -Name $SwitchName -ErrorAction SilentlyContinue) {
    Remove-VMSwitch -Name $SwitchName -Force
    "removed switch $SwitchName"
  }
}
