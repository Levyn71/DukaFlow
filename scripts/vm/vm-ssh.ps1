<#
.SYNOPSIS
  SSH into the lab VM using the project key; resolves the guest IP from Hyper-V.

.EXAMPLE
  .\scripts\vm\vm-ssh.ps1
  .\scripts\vm\vm-ssh.ps1 -Command 'systemd-detect-virt; nproc; free -m'
#>
[CmdletBinding()]
param(
  [string]$VmName = 'dukaflow-lab',
  [string]$User = 'ubuntu',
  [string[]]$Command
)

$vm = Get-VM -Name $VmName -ErrorAction SilentlyContinue
if (-not $vm) { throw "VM '$VmName' does not exist." }
if ($vm.State -ne 'Running') { throw "VM '$VmName' is $($vm.State); start it with Start-VM -Name $VmName." }

$ip = (Get-VMNetworkAdapter -VMName $VmName).IPAddresses |
  Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' -and $_ -ne '192.168.100.1' } |
  Select-Object -First 1
if (-not $ip) { throw 'The guest has no IPv4 yet; check scripts/vm/vm-status.ps1.' }

$key = Join-Path $env:USERPROFILE '.ssh\dukaflow-vm'
$sshArgs = @('-i', $key, '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=15', "$User@$ip")

if ($Command) {
  & ssh @sshArgs ($Command -join '; ')
} else {
  & ssh @sshArgs
}
