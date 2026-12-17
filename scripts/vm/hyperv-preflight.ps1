<#
.SYNOPSIS
  Read-only preflight for the Hyper-V lab VM: tells you whether this host can build it.

.DESCRIPTION
  Checks elevation, CPU/RAM, free disk against the gate, Hyper-V services and cmdlets, the
  qemu-img converter, the SSH key and any existing VM/switch with the same name.
  Changes nothing. Exit code 1 means "not ready" --- read the FAIL lines.

.EXAMPLE
  .\scripts\vm\hyperv-preflight.ps1
  .\scripts\vm\hyperv-preflight.ps1 -MinFreeGB 12
#>
[CmdletBinding()]
param(
  [int]$MinFreeGB = 10,
  [string]$VmName = 'dukaflow-lab',
  [string]$SwitchName = 'dukaflow-nat'
)

$ErrorActionPreference = 'Stop'
$rows = New-Object System.Collections.Generic.List[object]

function Add-Check([string]$Name, [bool]$Ok, [string]$Detail, [bool]$Blocking = $true) {
  $rows.Add([pscustomobject]@{ Check = $Name; Result = $(if ($Ok) { 'OK' } else { if ($Blocking) { 'FAIL' } else { 'WARN' } }); Detail = $Detail })
}

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Add-Check 'Elevated shell' $isAdmin $(if ($isAdmin) { 'administrator token' } else { 'run the provision script elevated' })

$cs = Get-CimInstance Win32_ComputerSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
Add-Check 'Logical processors' ($cs.NumberOfLogicalProcessors -ge 4) ("{0} threads" -f $cs.NumberOfLogicalProcessors)
Add-Check 'RAM' ($cs.TotalPhysicalMemory -ge 8GB) ("{0:N1} GB" -f ($cs.TotalPhysicalMemory / 1GB))

$freeGB = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 1)
Add-Check 'Free disk (C:)' ($freeGB -ge $MinFreeGB) ("{0:N1} GB free, gate {1} GB" -f $freeGB, $MinFreeGB)

$vmms = Get-Service vmms -ErrorAction SilentlyContinue
Add-Check 'Hyper-V service (vmms)' ($null -ne $vmms -and $vmms.Status -eq 'Running') ("{0}" -f $(if ($vmms) { $vmms.Status } else { 'missing' }))
Add-Check 'Hypervisor present' ([bool]$cs.HypervisorPresent) ("HypervisorPresent={0} (VBS/credential guard counts)" -f $cs.HypervisorPresent)

foreach ($cmd in 'New-VM', 'New-VMSwitch', 'New-NetNat', 'Resize-VHD', 'Mount-VHD', 'Optimize-VHD') {
  Add-Check "Cmdlet $cmd" ([bool](Get-Command $cmd -ErrorAction SilentlyContinue)) 'Hyper-V PowerShell module'
}

$qemu = (Get-Command qemu-img -ErrorAction SilentlyContinue).Source
Add-Check 'qemu-img (qcow2 --- vhdx)' ([bool]$qemu) $(if ($qemu) { $qemu } else { 'installed by the provision script (winget)' }) $false

$key = Join-Path $env:USERPROFILE '.ssh\dukaflow-vm.pub'
Add-Check 'SSH public key' (Test-Path $key) $key

$mediaDir = Join-Path $env:LOCALAPPDATA 'dukaflow-vm'
$img = Join-Path $mediaDir 'noble-server-cloudimg-amd64.img'
Add-Check 'Ubuntu cloud image' (Test-Path $img) $(if (Test-Path $img) { "{0:N0} MB" -f ((Get-Item $img).Length / 1MB) } else { $img }) $false

# Get-VM/Get-VMSwitch throw a permission error rather than "not found" on a UAC-filtered shell, so an
# unelevated run must not claim the VM is absent.
try {
  $existingVm = Get-VM -Name $VmName -ErrorAction Stop
  Add-Check "VM '$VmName'" $false ("exists, state={0} (use -Recreate or vm-teardown.ps1)" -f $existingVm.State) $false
} catch {
  if ($isAdmin) {
    Add-Check "VM '$VmName'" $true 'does not exist yet'
  } else {
    Add-Check "VM '$VmName'" $true 'unknown (needs an elevated shell)' $false
  }
}

try {
  $sw = Get-VMSwitch -Name $SwitchName -ErrorAction Stop
  Add-Check "Switch '$SwitchName'" $true ("exists, type={0}" -f $sw.SwitchType) $false
} catch {
  if ($isAdmin) {
    Add-Check "Switch '$SwitchName'" $true 'will be created'
  } else {
    Add-Check "Switch '$SwitchName'" $true 'unknown (needs an elevated shell)' $false
  }
}

$rows | ForEach-Object { '{0,-26} {1,-5} {2}' -f $_.Check, $_.Result, $_.Detail }
$failed = @($rows | Where-Object { $_.Result -eq 'FAIL' }).Count
""; "preflight: {0} failure(s)" -f $failed
if ($failed -gt 0) { exit 1 }
