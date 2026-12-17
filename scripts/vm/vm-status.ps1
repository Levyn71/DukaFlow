<#
.SYNOPSIS
  Shows the lab VM's configuration and guest-reported IP (read-only).

.EXAMPLE
  .\scripts\vm\vm-status.ps1
#>
[CmdletBinding()]
param([string]$VmName = 'dukaflow-lab')

$vm = Get-VM -Name $VmName -ErrorAction SilentlyContinue
if (-not $vm) { "VM '$VmName' does not exist."; exit 1 }

"VM        : {0} ({1})" -f $vm.Name, $vm.State
"Uptime    : {0}" -f $vm.Uptime
"Generation: {0}" -f $vm.Generation
$cpu = Get-VMProcessor -VMName $VmName
"vCPU      : {0}" -f $cpu.Count
$mem = Get-VMMemory -VMName $VmName
"RAM       : dynamic={0} min={1} MB start={2} MB max={3} MB" -f $mem.DynamicMemoryEnabled, ($mem.Minimum / 1MB), ($mem.Startup / 1MB), ($mem.Maximum / 1MB)
Get-VMNetworkAdapter -VMName $VmName | ForEach-Object {
  "Network   : switch={0} status={1} ips={2}" -f $_.SwitchName, $_.Status, ($_.IPAddresses -join ',')
}
Get-VMHardDiskDrive -VMName $VmName | ForEach-Object {
  $vhd = Get-VHD -Path $_.Path -ErrorAction SilentlyContinue
  "Disk      : {0} file={1:N2} GB virtual={2:N2} GB" -f (Split-Path $_.Path -Leaf), ($vhd.FileSize / 1GB), ($vhd.Size / 1GB)
}
Get-VMSnapshot -VMName $VmName -ErrorAction SilentlyContinue | ForEach-Object { "Checkpoint: {0} ({1})" -f $_.Name, $_.CreationTime }

if ((Get-VMNetworkAdapter -VMName $VmName).IPAddresses -contains '192.168.100.10') {
  "SSH       : ssh -i `"$env:USERPROFILE\.ssh\dukaflow-vm`" ubuntu@192.168.100.10"
}
