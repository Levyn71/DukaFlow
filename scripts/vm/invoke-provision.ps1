<#
.SYNOPSIS
  Builds the DukaFlow Hyper-V lab VM: Ubuntu 24.04, Gen 2, 2 vCPU, dynamic 1-4 GB, 12 GB disk,
  internal NAT switch, cloud-init seeded with the project SSH key. Elevated.

.DESCRIPTION
  Idempotent building blocks: installs qemu-img via winget if missing, converts the cloud image
  once, creates the switch/NAT/seed only when absent. Use -Recreate to rebuild the VM itself.

.PARAMETER VmName        VM name (default dukaflow-lab)
.PARAMETER Vcpus         Virtual processors (default 2)
.PARAMETER MinMB         Dynamic memory minimum (default 1024)
.PARAMETER StartupMB     Dynamic memory startup (default 2048)
.PARAMETER MaxMB         Dynamic memory maximum (default 4096)
.PARAMETER DiskGB        Virtual disk size (default 12)
.PARAMETER KeepMedia     Keep the 580 MB qcow2 after conversion
.PARAMETER Recreate      Remove an existing VM with the same name first

.EXAMPLE
  .\scripts\vm\invoke-provision.ps1
  .\scripts\vm\invoke-provision.ps1 -Vcpus 4 -MaxMB 6144 -DiskGB 20 -Recreate
#>
[CmdletBinding()]
param(
  [string]$VmName = 'dukaflow-lab',
  [string]$SwitchName = 'dukaflow-nat',
  [int]$Vcpus = 2,
  [int]$MinMB = 1024,
  [int]$StartupMB = 2048,
  [int]$MaxMB = 4096,
  [int]$DiskGB = 12,
  [string]$GuestAddress = '192.168.100.10',
  [string]$HostAddress = '192.168.100.1',
  [switch]$KeepMedia,
  [switch]$Recreate,
  # Attach the existing VHD as-is instead of copying it into a VHDX. Saves ~1.9 GB on a full
  # disk; the guest keeps the image's 3.5 GB disk (no Resize-VHD for VHD files).
  [switch]$UseVhdDirectly
)

$ErrorActionPreference = 'Stop'
function Step([string]$t) { ""; "== $t" }
function Info([string]$t) { "   $t" }

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Run this script elevated (Right-click PowerShell -> Run as administrator, then re-run)."
}

if ((Get-Service vmms).Status -ne 'Running') { throw 'Hyper-V Virtual Machine Management (vmms) is not running.' }

$mediaDir = 'C:\ProgramData\dukaflow-vm'
if (-not (Test-Path $mediaDir)) { New-Item -ItemType Directory -Force -Path $mediaDir | Out-Null }
$img = Join-Path $mediaDir 'noble-server-cloudimg-amd64.img'
$vhd = Join-Path $mediaDir "$VmName.vhdx"
$seed = Join-Path $mediaDir "$VmName-seed.vhdx"
$userData = Join-Path $mediaDir 'user-data'
$metaData = Join-Path $mediaDir 'meta-data'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$tplDir = Join-Path $repoRoot 'scripts\vm\cloud-init'

$freeGB = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2)
Step "Free disk: $freeGB GB"
$legacyVhd = Join-Path $mediaDir "$VmName.vhd"
if (-not (Test-Path $legacyVhd)) { $legacyVhd = Join-Path $mediaDir 'noble.vhd' }
# On a full disk, attach the VHD that already exists instead of writing a second 1.9 GB copy.
$direct = $UseVhdDirectly -or (($freeGB -lt 4) -and (Test-Path $legacyVhd))
$minFree = if ($direct) { 1.5 } else { 4 }
if ($freeGB -lt $minFree) { throw "Not enough free space ($freeGB GB, need $minFree GB). Run scripts/vm/disk-reclaim.ps1 first." }
if ($direct -and -not $UseVhdDirectly) {
  Info 'low disk: attaching the existing VHD directly instead of copying it to a VHDX'
}

# ---------------------------------------------------------------- 1. system disk
Step 'System disk'
$bootDisk = $vhd
if (Test-Path $vhd) {
  Info "reusing existing disk $vhd"
} elseif (Test-Path $legacyVhd) {
  if ($direct) {
    $bootDisk = $legacyVhd
    Info "using $legacyVhd directly (no conversion copy; disk stays at the image size)"
  } else {
    # VirtualBox ships with this host and can read qcow2 offline, so a VHD produced with
    #   VBoxManage clonemedium <cloud.img> <out.vhd> --format VHD
    # is converted here instead of installing a 200 MB QEMU just for qemu-img.
    Step 'Converting the intermediate VHD into a dynamic VHDX'
    Convert-VHD -Path $legacyVhd -DestinationPath $vhd -VHDType Dynamic
    Remove-Item $legacyVhd -Force -ErrorAction SilentlyContinue
    Get-VHD -Path $vhd | ForEach-Object { Info ("created {0}: file {1:N2} GB, virtual {2:N2} GB" -f $_.Path, ($_.FileSize / 1GB), ($_.Size / 1GB)) }
  }
} else {
  if (-not (Test-Path $img)) { throw "No disk image: expected $vhd, $legacyVhd or $img." }
  Step 'qemu-img conversion (fallback)'
  $qemu = (Get-Command qemu-img -ErrorAction SilentlyContinue).Source
  if (-not $qemu) {
    foreach ($p in @("$env:ProgramFiles\qemu\qemu-img.exe", 'C:\Program Files\qemu\qemu-img.exe')) {
      if (Test-Path $p) { $qemu = $p; break }
    }
  }
  if (-not $qemu) {
    Info 'installing QEMU via winget (only when no VHD is available)'
    & winget install --id SoftwareFreedomConservancy.QEMU -e --silent --accept-package-agreements --accept-source-agreements | Out-Null
    foreach ($p in @("$env:ProgramFiles\qemu\qemu-img.exe", 'C:\Program Files\qemu\qemu-img.exe')) {
      if (Test-Path $p) { $qemu = $p; break }
    }
  }
  if (-not $qemu) { throw 'qemu-img missing; use VBoxManage clonemedium to produce noble.vhd and re-run.' }
  & $qemu convert -O vhdx -o subformat=dynamic "$img" "$vhd"
  if ($LASTEXITCODE -ne 0) { throw "qemu-img convert failed (exit $LASTEXITCODE)" }
}

$currentSize = (Get-VHD -Path $bootDisk).Size
if ($bootDisk -like '*.vhdx' -and $currentSize -lt ($DiskGB * 1GB)) {
  Step "Growing the virtual disk to $DiskGB GB (cloud-init growpart extends the filesystem on boot)"
  Resize-VHD -Path $bootDisk -SizeBytes ($DiskGB * 1GB)
} elseif ($bootDisk -like '*.vhd') {
  Info ("VHD attached as-is: {0:N2} GB virtual (resize needs a VHDX)" -f ($currentSize / 1GB))
}

if ((-not $KeepMedia) -and (Test-Path $img)) {
  Remove-Item $img -Force -ErrorAction SilentlyContinue
  Info 'removed the downloaded cloud image to reclaim ~580 MB'
}


# ---------------------------------------------------------------- 2. virtual network
Step "Virtual switch '$SwitchName' + NAT"
$sw = Get-VMSwitch -Name $SwitchName -ErrorAction SilentlyContinue
if (-not $sw) {
  New-VMSwitch -Name $SwitchName -SwitchType Internal | Out-Null
  Info "created an internal switch (no DHCP: the guest address is static)"
} else {
  Info "switch already exists ($($sw.SwitchType))"
}

$alias = "vEthernet ($SwitchName)"
if (-not (Get-NetIPAddress -InterfaceAlias $alias -IPAddress $HostAddress -ErrorAction SilentlyContinue)) {
  New-NetIPAddress -InterfaceAlias $alias -IPAddress $HostAddress -PrefixLength 24 | Out-Null
  Info "host address $HostAddress/24 on '$alias'"
}
Get-NetNat -Name $SwitchName -ErrorAction SilentlyContinue | Remove-NetNat -Confirm:$false
New-NetNat -Name $SwitchName -InternalIPInterfaceAddressPrefix '192.168.100.0/24' | Out-Null
Info 'NAT 192.168.100.0/24 gives the guest outbound access through the host'

# ---------------------------------------------------------------- 3. cloud-init seed
Step 'Cloud-init seed (CIDATA VHD)'
$pub = (Get-Content (Join-Path $env:USERPROFILE '.ssh\dukaflow-vm.pub') -Raw).Trim()
(Get-Content (Join-Path $tplDir 'user-data.tpl') -Raw).Replace('__SSH_AUTHORIZED_KEY__', $pub) |
  Set-Content -Path $userData -Encoding ASCII -NoNewline
Copy-Item (Join-Path $tplDir 'meta-data') $metaData -Force

if (Test-Path $seed) { Remove-Item $seed -Force }
New-VHD -Path $seed -SizeBytes 32MB -Fixed | Out-Null
$disk = Mount-VHD -Path $seed -Passthru
try {
  Initialize-Disk -Number $disk.DiskNumber -PartitionStyle MBR | Out-Null
  $part = New-Partition -DiskNumber $disk.DiskNumber -UseMaximumSize -AssignDriveLetter
  # FAT (FAT16) rather than FAT32: cloud-init only cares that the volume is vfat and the label
  # is CIDATA, and FAT32 refuses to format volumes this small.
  Format-Volume -Partition $part -FileSystem FAT -NewFileSystemLabel 'CIDATA' -Confirm:$false | Out-Null
  Copy-Item $userData (Join-Path "$($part.DriveLetter):\" 'user-data') -Force
  Copy-Item $metaData (Join-Path "$($part.DriveLetter):\" 'meta-data') -Force
  Info "seeded user-data ($((Get-Item $userData).Length) bytes; SSH key injected) + meta-data"
} finally {
  Dismount-VHD -Path $seed
}

# ---------------------------------------------------------------- 4. the VM
Step "VM '$VmName'"
$existing = Get-VM -Name $VmName -ErrorAction SilentlyContinue
if ($existing) {
  if (-not $Recreate) {
    throw "VM '$VmName' already exists (state $($existing.State)). Use -Recreate, or scripts/vm/vm-teardown.ps1."
  }
  if ($existing.State -ne 'Off') { Stop-VM -Name $VmName -TurnOff -Force }
  Remove-VM -Name $VmName -Force
  Info 'removed the previous VM (its disks are kept and reused)'
}

# Diskless create + explicit attachment. Two findings on this host:
#   1. passing -VHDPath to New-VM made VMMS roll the create job back (the VM was deleted 2 s later);
#   2. a Generation 2 (UEFI) guest power-cycled at boot even though the disk carries an EFI System
#      Partition, so the VM is built as Generation 1 (BIOS) - the cloud image is hybrid and boots.
New-VM -Name $VmName -Generation 1 -MemoryStartupBytes ($StartupMB * 1MB) -SwitchName $SwitchName -NoVHD | Out-Null
Set-VMProcessor -VMName $VmName -Count $Vcpus
Set-VMMemory -VMName $VmName -DynamicMemoryEnabled $true -MinimumBytes ($MinMB * 1MB) `
  -StartupBytes ($StartupMB * 1MB) -MaximumBytes ($MaxMB * 1MB) -Buffer 20
Set-VM -Name $VmName -AutomaticCheckpointsEnabled $false -CheckpointType Standard
Add-VMHardDiskDrive -VMName $VmName -ControllerType IDE -ControllerNumber 0 -ControllerLocation 0 -Path $bootDisk
Add-VMHardDiskDrive -VMName $VmName -ControllerType IDE -ControllerNumber 0 -ControllerLocation 1 -Path $seed
Set-VMBios -VMName $VmName -StartupOrder @('IDE', 'LegacyNetworkAdapter', 'Floppy')
Info "Gen2/UEFI, $Vcpus vCPU, dynamic RAM $MinMB-$MaxMB MB (start $StartupMB), $DiskGB GB disk, Secure Boot off"

Start-VM -Name $VmName
Info 'started; waiting for cloud-init to configure networking and SSH (up to 12 minutes)'

$ip = $null
for ($i = 0; $i -lt 72; $i++) {
  Start-Sleep -Seconds 10
  $addr = (Get-VMNetworkAdapter -VMName $VmName).IPAddresses |
    Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' -and $_ -ne $HostAddress } |
    Select-Object -First 1
  if ($addr -eq $GuestAddress) { $ip = $addr; break }
  if ($addr) { Info "guest reports $addr (expected $GuestAddress, still booting)" }
}

if (-not $ip) {
  Write-Warning "The guest did not report $GuestAddress. Open the console with: vmconnect.exe localhost '$VmName'"
  Write-Warning 'Inside the guest, inspect /var/log/cloud-init-output.log and `ip -br a`.'
  exit 1
}

Step 'SSH verification'
$keyPath = Join-Path $env:USERPROFILE '.ssh\dukaflow-vm'
& ssh -i "$keyPath" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 "ubuntu@$ip" `
  'echo "connected: $(whoami)@$(hostname)"; lsb_release -ds; nproc; free -m | head -2; df -h / | tail -1; systemd-detect-virt'

Step 'Summary'
Get-VM -Name $VmName | ForEach-Object { "VM {0}: state={1} uptime={2}" -f $_.Name, $_.State, $_.Uptime }
Get-VMProcessor -VMName $VmName | ForEach-Object { "vCPU: {0}" -f $_.Count }
Get-VMMemory -VMName $VmName | ForEach-Object { "RAM: dynamic={0} min={1}MB start={2}MB max={3}MB" -f $_.DynamicMemoryEnabled, ($_.Minimum / 1MB), ($_.Startup / 1MB), ($_.Maximum / 1MB) }
Get-VMNetworkAdapter -VMName $VmName | ForEach-Object { "NIC: switch={0} ip={1}" -f $_.SwitchName, ($_.IPAddresses -join ',') }
"SSH: ssh -i `"$keyPath`" ubuntu@$GuestAddress"
